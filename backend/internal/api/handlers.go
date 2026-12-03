package api

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math/big"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"rpl-game-mvp/backend/internal/game"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/limiter"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	roomAlphabet        = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
	roomCodeLength      = 5
	maxParticipantsRoom = 60
	defaultTimeLimitSec = 300
	minTimeLimitSec     = 60
	maxTimeLimitSec     = 3600
)

type Server struct {
	db       *pgxpool.Pool
	adminKey string

	failMu     sync.Mutex
	failedAuth map[string][]time.Time
}

func NewServer(db *pgxpool.Pool, adminKey string) *Server {
	return &Server{
		db:         db,
		adminKey:   adminKey,
		failedAuth: make(map[string][]time.Time),
	}
}

func (s *Server) RegisterRoutes(app *fiber.App) {
	apiGroup := app.Group("/api")

	apiGroup.Get("/health", func(c *fiber.Ctx) error {
		ctx, cancel := context.WithTimeout(c.Context(), 2*time.Second)
		defer cancel()
		if err := s.db.Ping(ctx); err != nil {
			return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{
				"status":   "unhealthy",
				"database": "disconnected",
			})
		}
		return c.JSON(fiber.Map{
			"status":   "ok",
			"database": "connected",
		})
	})

	// High enough for 35+ students sharing one classroom Wi-Fi / CGNAT IP,
	// paired with per-room capacity cap and normalized unique name constraint.
	joinLimiter := limiter.New(limiter.Config{
		Max:        60,
		Expiration: 1 * time.Minute,
		LimitReached: func(c *fiber.Ctx) error {
			return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
				"error":   "RATE_LIMITED",
				"message": "Terlalu banyak permintaan masuk bersamaan. Tunggu beberapa detik lalu coba lagi.",
			})
		},
	})

	apiGroup.Get("/rooms/:code", s.handleGetRoomPublic)
	apiGroup.Post("/rooms/:code/join", joinLimiter, s.handleJoinRoom)
	apiGroup.Post("/participants/:id/start", s.handleStartGame)
	apiGroup.Post("/participants/:id/finish", s.handleFinishGame)
	apiGroup.Get("/rooms/:code/leaderboard", s.handleGetLeaderboard)

	admin := apiGroup.Group("/admin", s.adminAuthMiddleware)
	admin.Get("/verify", func(c *fiber.Ctx) error {
		return c.JSON(fiber.Map{"valid": true})
	})
	admin.Get("/rooms", s.handleAdminListRooms)
	admin.Post("/rooms", s.handleAdminCreateRoom)
	admin.Get("/rooms/:code/participants", s.handleAdminRoomParticipants)
	admin.Post("/rooms/:code/start", s.handleAdminStartRoom)
	admin.Patch("/rooms/:code/status", s.handleAdminUpdateRoomStatus)
	admin.Patch("/rooms/:code/timer", s.handleAdminUpdateRoomTimer)
	admin.Delete("/rooms/:code", s.handleAdminDeleteRoom)
	admin.Delete("/participants/:id", s.handleAdminDeleteParticipant)
}

func (s *Server) adminAuthMiddleware(c *fiber.Ctx) error {
	ip := c.IP()
	now := time.Now()

	s.failMu.Lock()
	recent := s.failedAuth[ip][:0]
	for _, ts := range s.failedAuth[ip] {
		if now.Sub(ts) < time.Minute {
			recent = append(recent, ts)
		}
	}
	s.failedAuth[ip] = recent
	if len(recent) >= 5 {
		s.failMu.Unlock()
		return c.Status(fiber.StatusTooManyRequests).JSON(fiber.Map{
			"error":   "ADMIN_RATE_LIMITED",
			"message": "Terlalu banyak percobaan PIN salah. Tunggu 1 menit sebelum mencoba kembali.",
		})
	}
	s.failMu.Unlock()

	provided := strings.TrimSpace(c.Get("X-Admin-Key"))
	if provided == "" || subtle.ConstantTimeCompare([]byte(provided), []byte(s.adminKey)) != 1 {
		s.failMu.Lock()
		s.failedAuth[ip] = append(s.failedAuth[ip], now)
		s.failMu.Unlock()
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"error":   "UNAUTHORIZED",
			"message": "PIN Admin tidak sesuai.",
		})
	}

	return c.Next()
}

func cleanRoomCode(raw string) string {
	return strings.ToUpper(strings.TrimSpace(raw))
}

func sanitizeParticipantName(raw string) (string, string, error) {
	collapsed := strings.Join(strings.Fields(raw), " ")
	length := utf8.RuneCountInString(collapsed)
	if length < 2 || length > 30 {
		return "", "", errors.New("Nama harus terdiri dari 2 sampai 30 karakter.")
	}
	for _, r := range collapsed {
		if unicode.IsLetter(r) || unicode.IsNumber(r) || r == ' ' || r == '-' || r == '.' || r == '\'' || r == '(' || r == ')' {
			continue
		}
		return "", "", errors.New("Nama hanya boleh berisi huruf, angka, spasi, tanda hubung (-), atau titik.")
	}
	return collapsed, strings.ToLower(collapsed), nil
}

func generateRoomCode() (string, error) {
	b := make([]byte, roomCodeLength)
	maxIdx := big.NewInt(int64(len(roomAlphabet)))
	for i := 0; i < roomCodeLength; i++ {
		n, err := rand.Int(rand.Reader, maxIdx)
		if err != nil {
			return "", err
		}
		b[i] = roomAlphabet[n.Int64()]
	}
	return string(b), nil
}

func generateSessionToken() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf), nil
}

func isValidRoomStatus(st string) bool {
	return st == "OPEN" || st == "LOCKED" || st == "CLOSED"
}

func looksLikeUUID(v string) bool {
	if len(v) != 36 {
		return false
	}
	for i, ch := range v {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			if ch != '-' {
				return false
			}
			continue
		}
		if !((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
			return false
		}
	}
	return true
}

func (s *Server) handleGetRoomPublic(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	if code == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Kode room wajib diisi."})
	}

	var (
		gameType      string
		className     string
		status        string
		timeLimitSec  int
		syncStart     bool
		gameStartedAt *time.Time
		remainingMs   int64
		joinedCount   int
		finishedCount int
	)

	err := s.db.QueryRow(c.Context(), `
		SELECT r.game_type, r.class_name, r.status, r.time_limit_sec, r.sync_start, r.game_started_at,
		       CASE
		         WHEN r.game_started_at IS NOT NULL THEN
		           GREATEST(0, (r.time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - r.game_started_at)) * 1000)::BIGINT)
		         ELSE
		           (r.time_limit_sec::BIGINT * 1000)
		       END AS remaining_ms,
		       COUNT(p.id) AS joined_count,
		       COUNT(p.id) FILTER (WHERE p.finished_at IS NOT NULL) AS finished_count
		FROM rooms r
		LEFT JOIN participants p ON p.room_id = r.id
		WHERE r.code = $1
		GROUP BY r.id
	`, code).Scan(
		&gameType, &className, &status, &timeLimitSec, &syncStart, &gameStartedAt,
		&remainingMs, &joinedCount, &finishedCount,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error":   "ROOM_NOT_FOUND",
			"message": "Kode room tidak ditemukan. Periksa kembali 5 karakter kode dari Guru.",
		})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat data room."})
	}

	return c.JSON(fiber.Map{
		"code":           code,
		"game_type":      gameType,
		"class_name":     className,
		"status":         status,
		"time_limit_sec": timeLimitSec,
		"sync_start":     syncStart,
		"game_started":   gameStartedAt != nil,
		"remaining_ms":   remainingMs,
		"joined_count":   joinedCount,
		"finished_count": finishedCount,
	})
}

type joinRoomRequest struct {
	Name string `json:"name"`
}

func (s *Server) handleJoinRoom(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	var req joinRoomRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Format data pendaftaran tidak valid."})
	}

	cleanName, normName, err := sanitizeParticipantName(req.Name)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error":   "INVALID_NAME",
			"message": err.Error(),
		})
	}

	var (
		roomID        int
		gameType      string
		className     string
		status        string
		timeLimitSec  int
		syncStart     bool
		gameStartedAt *time.Time
		remainingMs   int64
		joinedCount   int
	)
	err = s.db.QueryRow(c.Context(), `
		SELECT r.id, r.game_type, r.class_name, r.status, r.time_limit_sec, r.sync_start, r.game_started_at,
		       CASE
		         WHEN r.game_started_at IS NOT NULL THEN
		           GREATEST(0, (r.time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - r.game_started_at)) * 1000)::BIGINT)
		         ELSE
		           (r.time_limit_sec::BIGINT * 1000)
		       END,
		       (SELECT COUNT(*) FROM participants p WHERE p.room_id = r.id)
		FROM rooms r
		WHERE r.code = $1
	`, code).Scan(
		&roomID, &gameType, &className, &status, &timeLimitSec, &syncStart, &gameStartedAt,
		&remainingMs, &joinedCount,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error":   "ROOM_NOT_FOUND",
			"message": "Kode room tidak ditemukan. Pastikan kode sesuai dengan yang dibagikan Guru.",
		})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memeriksa status room."})
	}

	if status == "LOCKED" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error":   "ROOM_LOCKED",
			"message": "Pendaftaran peserta baru di room ini sudah dikunci oleh Guru.",
		})
	}
	if status != "OPEN" {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error":   "ROOM_CLOSED",
			"message": "Waktu permainan di room ini sudah berakhir.",
		})
	}
	if syncStart && gameStartedAt != nil && remainingMs <= 0 {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error":   "ROOM_CLOSED",
			"message": "Waktu hitung mundur kelas di room ini sudah habis.",
		})
	}
	if joinedCount >= maxParticipantsRoom {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error":   "ROOM_FULL",
			"message": "Kapasitas room sudah penuh (maksimal 60 peserta).",
		})
	}

	token, err := generateSessionToken()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menyiapkan sesi peserta."})
	}

	var initialStartedAt *time.Time
	if syncStart && gameStartedAt != nil {
		initialStartedAt = gameStartedAt
	}

	var (
		participantID string
		createdAt     time.Time
	)
	err = s.db.QueryRow(c.Context(), `
		INSERT INTO participants (room_id, name, normalized_name, session_token, started_at)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id::text, created_at
	`, roomID, cleanName, normName, token, initialStartedAt).Scan(&participantID, &createdAt)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{
				"error":   "NAME_TAKEN",
				"message": "Nama ini sudah dipakai di room tersebut. Tambahkan nomor absen (contoh: Raka - 14) atau minta Guru mereset jika salah ketik.",
			})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal mendaftarkan peserta."})
	}

	alreadyRunning := syncStart && gameStartedAt != nil
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"participant_id":    participantID,
		"participant_token": token,
		"room_code":         code,
		"class_name":        className,
		"game_type":         gameType,
		"time_limit_sec":    timeLimitSec,
		"sync_start":        syncStart,
		"game_started":      alreadyRunning,
		"remaining_ms":      remainingMs,
		"name":              cleanName,
		"server_time":       createdAt,
	})
}

// handleStartGame starts a self-paced participant's timer, or in sync_start mode
// verifies that the teacher has triggered Mulai Serentak and returns the shared remaining_ms.
func (s *Server) handleStartGame(c *fiber.Ctx) error {
	participantID := strings.TrimSpace(c.Params("id"))
	if !looksLikeUUID(participantID) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "ID peserta tidak valid."})
	}

	token := strings.TrimSpace(c.Get("X-Participant-Token"))
	if token == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Token sesi peserta tidak ditemukan."})
	}

	var (
		roomID        int
		roomCode      string
		roomStatus    string
		timeLimitSec  int
		syncStart     bool
		gameStartedAt *time.Time
		storedToken   string
		finishedAt    *time.Time
		joinedCount   int
	)
	err := s.db.QueryRow(c.Context(), `
		SELECT r.id, r.code, r.status, r.time_limit_sec, r.sync_start, r.game_started_at,
		       p.session_token, p.finished_at,
		       (SELECT COUNT(*) FROM participants p2 WHERE p2.room_id = r.id)
		FROM participants p
		JOIN rooms r ON r.id = p.room_id
		WHERE p.id = $1::uuid
	`, participantID).Scan(
		&roomID, &roomCode, &roomStatus, &timeLimitSec, &syncStart, &gameStartedAt,
		&storedToken, &finishedAt, &joinedCount,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error":   "PARTICIPANT_NOT_FOUND",
			"message": "Sesi peserta tidak ditemukan atau room telah dihapus oleh Guru.",
		})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memeriksa sesi peserta."})
	}

	if subtle.ConstantTimeCompare([]byte(token), []byte(storedToken)) != 1 {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Token sesi peserta tidak cocok."})
	}
	if roomStatus == "CLOSED" {
		return c.Status(fiber.StatusGone).JSON(fiber.Map{
			"error":     "ROOM_CLOSED",
			"room_code": roomCode,
			"message":   "Waktu habis. Guru sudah menutup room ini.",
		})
	}
	if finishedAt != nil {
		return c.JSON(fiber.Map{
			"already_finished": true,
			"room_code":        roomCode,
			"sync_start":       syncStart,
			"game_started":     true,
			"time_limit_sec":   timeLimitSec,
			"remaining_ms":     int64(0),
		})
	}

	// In synchronized classroom mode, students cannot start before the teacher triggers Mulai Serentak.
	if syncStart && gameStartedAt == nil {
		return c.Status(fiber.StatusAccepted).JSON(fiber.Map{
			"waiting_for_admin": true,
			"participant_id":    participantID,
			"room_code":         roomCode,
			"sync_start":        true,
			"game_started":      false,
			"joined_count":      joinedCount,
			"time_limit_sec":    timeLimitSec,
			"remaining_ms":      int64(timeLimitSec) * 1000,
		})
	}

	var (
		startedAt   time.Time
		remainingMs int64
	)
	if syncStart {
		err = s.db.QueryRow(c.Context(), `
			UPDATE participants p
			SET started_at = COALESCE(p.started_at, r.game_started_at)
			FROM rooms r
			WHERE p.id = $1::uuid AND r.id = p.room_id
			RETURNING r.game_started_at,
			          GREATEST(0, (r.time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - r.game_started_at)) * 1000)::BIGINT)
		`, participantID).Scan(&startedAt, &remainingMs)
	} else {
		err = s.db.QueryRow(c.Context(), `
			UPDATE participants p
			SET started_at = COALESCE(p.started_at, NOW())
			FROM rooms r
			WHERE p.id = $1::uuid AND r.id = p.room_id
			RETURNING p.started_at,
			          GREATEST(0, (r.time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - COALESCE(p.started_at, NOW()))) * 1000)::BIGINT)
		`, participantID).Scan(&startedAt, &remainingMs)
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memulai pencatat waktu permainan."})
	}

	return c.JSON(fiber.Map{
		"waiting_for_admin": false,
		"participant_id":    participantID,
		"room_code":         roomCode,
		"sync_start":        syncStart,
		"game_started":      true,
		"started_at":        startedAt,
		"time_limit_sec":    timeLimitSec,
		"remaining_ms":      remainingMs,
	})
}

type finishGameRequest struct {
	Submissions []game.LevelSubmission `json:"submissions"`
	TimedOut    bool                   `json:"timed_out"`
}

func (s *Server) computeParticipantRank(ctx *fiber.Ctx, roomID int, score int, durationMs int64, finishedAt time.Time, participantID string) (int, error) {
	var rank int
	err := s.db.QueryRow(ctx.Context(), `
		SELECT 1 + COUNT(*)
		FROM participants
		WHERE room_id = $1
		  AND finished_at IS NOT NULL
		  AND (
		      score > $2
		      OR (score = $2 AND duration_ms < $3)
		      OR (score = $2 AND duration_ms = $3 AND finished_at < $4)
		      OR (score = $2 AND duration_ms = $3 AND finished_at = $4 AND id < $5::uuid)
		  )
	`, roomID, score, durationMs, finishedAt, participantID).Scan(&rank)
	return rank, err
}

func (s *Server) handleFinishGame(c *fiber.Ctx) error {
	participantID := strings.TrimSpace(c.Params("id"))
	if !looksLikeUUID(participantID) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "ID peserta tidak valid."})
	}

	token := strings.TrimSpace(c.Get("X-Participant-Token"))
	if token == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Token sesi peserta tidak ditemukan."})
	}

	var (
		roomID        int
		roomCode      string
		gameType      string
		roomStatus    string
		timeLimitSec  int
		syncStart     bool
		gameStartedAt *time.Time
		storedToken   string
		existingScore int
		existingComp  int
		existingDur   int64
		existingAtt   int
		finishedAt    *time.Time
		elapsedMs     int64
	)
	err := s.db.QueryRow(c.Context(), `
		SELECT r.id, r.code, r.game_type, r.status, r.time_limit_sec, r.sync_start, r.game_started_at,
		       p.session_token, p.score, p.completed_levels, p.duration_ms, p.total_attempts, p.finished_at,
		       GREATEST(1000, (EXTRACT(EPOCH FROM (NOW() - COALESCE(r.game_started_at, p.started_at, p.created_at))) * 1000)::BIGINT)
		FROM participants p
		JOIN rooms r ON r.id = p.room_id
		WHERE p.id = $1::uuid
	`, participantID).Scan(
		&roomID, &roomCode, &gameType, &roomStatus, &timeLimitSec, &syncStart, &gameStartedAt,
		&storedToken, &existingScore, &existingComp, &existingDur, &existingAtt, &finishedAt,
		&elapsedMs,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error":   "PARTICIPANT_NOT_FOUND",
			"message": "Sesi peserta tidak ditemukan atau telah dihapus oleh Guru.",
		})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat data peserta."})
	}

	if subtle.ConstantTimeCompare([]byte(token), []byte(storedToken)) != 1 {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"message": "Token sesi peserta tidak cocok."})
	}

	if finishedAt != nil {
		rank, _ := s.computeParticipantRank(c, roomID, existingScore, existingDur, *finishedAt, participantID)
		return c.JSON(fiber.Map{
			"already_finished": true,
			"room_code":        roomCode,
			"score":            existingScore,
			"duration_ms":      existingDur,
			"total_attempts":   existingAtt,
			"completed_levels": existingComp,
			"rank":             rank,
		})
	}

	if roomStatus == "CLOSED" {
		return c.Status(fiber.StatusGone).JSON(fiber.Map{
			"error":     "ROOM_CLOSED",
			"room_code": roomCode,
			"message":   "Waktu habis. Guru sudah menutup pengumpulan skor untuk room ini.",
		})
	}

	if syncStart && gameStartedAt == nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error":   "NOT_STARTED",
			"message": "Permainan belum dimulai oleh Guru.",
		})
	}

	var req finishGameRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Format jawaban level tidak valid."})
	}

	limitMs := int64(timeLimitSec) * 1000
	isTimeout := req.TimedOut || elapsedMs > (limitMs+10_000)

	verified, err := game.EvaluateGameFinish(gameType, req.Submissions, elapsedMs, isTimeout)
	if err != nil {
		return c.Status(fiber.StatusUnprocessableEntity).JSON(fiber.Map{
			"error":   "INVALID_SOLUTION",
			"message": err.Error(),
		})
	}

	solutionsBytes, err := json.Marshal(req.Submissions)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menyimpan rincian solusi."})
	}

	var (
		savedScore      int
		savedDurationMs int64
		savedFinishedAt time.Time
	)
	err = s.db.QueryRow(c.Context(), `
		UPDATE participants p
		SET score = $1,
		    completed_levels = $2,
		    total_attempts = $3,
		    duration_ms = LEAST(
		        $6::BIGINT,
		        GREATEST(1000, (EXTRACT(EPOCH FROM (NOW() - COALESCE(r.game_started_at, p.started_at, p.created_at))) * 1000)::BIGINT)
		    ),
		    solutions_json = $4,
		    started_at = COALESCE(r.game_started_at, p.started_at, p.created_at),
		    finished_at = NOW()
		FROM rooms r
		WHERE p.id = $5::uuid AND r.id = p.room_id AND p.finished_at IS NULL
		RETURNING p.score, p.duration_ms, p.finished_at
	`, verified.TotalScore, verified.CompletedCount, verified.TotalAttempts, solutionsBytes, participantID, limitMs).Scan(
		&savedScore, &savedDurationMs, &savedFinishedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"message": "Skor sudah tersimpan sebelumnya."})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menyimpan skor akhir."})
	}

	if isTimeout && verified.CompletedCount < game.TotalLevels {
		savedDurationMs = limitMs
		_, _ = s.db.Exec(c.Context(), `UPDATE participants SET duration_ms = $1 WHERE id = $2::uuid`, limitMs, participantID)
	}

	rank, _ := s.computeParticipantRank(c, roomID, savedScore, savedDurationMs, savedFinishedAt, participantID)

	return c.JSON(fiber.Map{
		"already_finished": false,
		"timed_out":        isTimeout && verified.CompletedCount < game.TotalLevels,
		"room_code":        roomCode,
		"score":            savedScore,
		"duration_ms":      savedDurationMs,
		"completed_levels": verified.CompletedCount,
		"total_attempts":   verified.TotalAttempts,
		"rank":             rank,
		"level_breakdown":  verified.LevelBreakdown,
	})
}

type leaderboardRow struct {
	Rank            int    `json:"rank"`
	Name            string `json:"name"`
	Score           int    `json:"score"`
	CompletedLevels int    `json:"completed_levels"`
	DurationMs      int64  `json:"duration_ms"`
	TotalAttempts   int    `json:"total_attempts"`
	IsMe            bool   `json:"is_me"`
}

type myLeaderboardEntry struct {
	Name            string `json:"name"`
	Score           int    `json:"score"`
	CompletedLevels int    `json:"completed_levels"`
	DurationMs      int64  `json:"duration_ms"`
	TotalAttempts   int    `json:"total_attempts"`
	Finished        bool   `json:"finished"`
	Rank            *int   `json:"rank"`
}

func (s *Server) handleGetLeaderboard(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	queryPID := strings.ToLower(strings.TrimSpace(c.Query("participant_id")))
	if !looksLikeUUID(queryPID) {
		queryPID = ""
	}

	var (
		roomID        int
		className     string
		gameType      string
		roomStatus    string
		timeLimitSec  int
		joinedCount   int
		finishedCount int
	)
	err := s.db.QueryRow(c.Context(), `
		SELECT r.id, r.class_name, r.game_type, r.status, r.time_limit_sec,
		       COUNT(p.id) AS joined_count,
		       COUNT(p.id) FILTER (WHERE p.finished_at IS NOT NULL) AS finished_count
		FROM rooms r
		LEFT JOIN participants p ON p.room_id = r.id
		WHERE r.code = $1
		GROUP BY r.id
	`, code).Scan(&roomID, &className, &gameType, &roomStatus, &timeLimitSec, &joinedCount, &finishedCount)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error":   "ROOM_NOT_FOUND",
			"message": "Room tidak ditemukan.",
		})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat papan peringkat."})
	}

	rows, err := s.db.Query(c.Context(), `
		SELECT id::text, name, score, completed_levels, duration_ms, total_attempts
		FROM participants
		WHERE room_id = $1 AND finished_at IS NOT NULL
		ORDER BY score DESC, duration_ms ASC, finished_at ASC, id ASC
		LIMIT 10
	`, roomID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat Top 10."})
	}
	defer rows.Close()

	top10 := make([]leaderboardRow, 0, 10)
	rankIdx := 1
	for rows.Next() {
		var (
			rowID string
			item  leaderboardRow
		)
		if err := rows.Scan(&rowID, &item.Name, &item.Score, &item.CompletedLevels, &item.DurationMs, &item.TotalAttempts); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal membaca baris peringkat."})
		}
		item.Rank = rankIdx
		item.IsMe = queryPID != "" && strings.EqualFold(rowID, queryPID)
		top10 = append(top10, item)
		rankIdx++
	}

	var myEntry *myLeaderboardEntry
	if queryPID != "" {
		var (
			pName     string
			pScore    int
			pComp     int
			pDur      int64
			pAtt      int
			pFinished *time.Time
		)
		err := s.db.QueryRow(c.Context(), `
			SELECT name, score, completed_levels, duration_ms, total_attempts, finished_at
			FROM participants
			WHERE id = $1::uuid AND room_id = $2
		`, queryPID, roomID).Scan(&pName, &pScore, &pComp, &pDur, &pAtt, &pFinished)
		if err == nil {
			entry := &myLeaderboardEntry{
				Name:            pName,
				Score:           pScore,
				CompletedLevels: pComp,
				DurationMs:      pDur,
				TotalAttempts:   pAtt,
				Finished:        pFinished != nil,
			}
			if pFinished != nil {
				if r, rErr := s.computeParticipantRank(c, roomID, pScore, pDur, *pFinished, queryPID); rErr == nil {
					entry.Rank = &r
				}
			}
			myEntry = entry
		}
	}

	return c.JSON(fiber.Map{
		"room_code":          code,
		"class_name":         className,
		"game_type":          gameType,
		"room_status":        roomStatus,
		"time_limit_sec":     timeLimitSec,
		"joined_count":       joinedCount,
		"finished_count":     finishedCount,
		"total_participants": joinedCount,
		"top_10":             top10,
		"my_entry":           myEntry,
	})
}

type adminRoomSummary struct {
	ID            int        `json:"id"`
	Code          string     `json:"code"`
	GameType      string     `json:"game_type"`
	ClassName     string     `json:"class_name"`
	Status        string     `json:"status"`
	TimeLimitSec  int        `json:"time_limit_sec"`
	SyncStart     bool       `json:"sync_start"`
	GameStarted   bool       `json:"game_started"`
	GameStartedAt *time.Time `json:"game_started_at"`
	RemainingMs   *int64     `json:"remaining_ms"`
	JoinedCount   int        `json:"joined_count"`
	FinishedCount int        `json:"finished_count"`
	CreatedAt     time.Time  `json:"created_at"`
}

func (s *Server) handleAdminListRooms(c *fiber.Ctx) error {
	rows, err := s.db.Query(c.Context(), `
		SELECT r.id, r.code, r.game_type, r.class_name, r.status, r.time_limit_sec,
		       r.sync_start, r.game_started_at,
		       CASE
		         WHEN r.game_started_at IS NOT NULL THEN
		           GREATEST(0, (r.time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - r.game_started_at)) * 1000)::BIGINT)
		         ELSE NULL
		       END,
		       COUNT(p.id) AS joined_count,
		       COUNT(p.id) FILTER (WHERE p.finished_at IS NOT NULL) AS finished_count,
		       r.created_at
		FROM rooms r
		LEFT JOIN participants p ON p.room_id = r.id
		GROUP BY r.id
		ORDER BY r.created_at DESC
	`)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat daftar room."})
	}
	defer rows.Close()

	rooms := make([]adminRoomSummary, 0)
	for rows.Next() {
		var r adminRoomSummary
		if err := rows.Scan(
			&r.ID, &r.Code, &r.GameType, &r.ClassName, &r.Status, &r.TimeLimitSec,
			&r.SyncStart, &r.GameStartedAt, &r.RemainingMs,
			&r.JoinedCount, &r.FinishedCount, &r.CreatedAt,
		); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal membaca data room."})
		}
		r.GameStarted = r.GameStartedAt != nil
		rooms = append(rooms, r)
	}
	return c.JSON(fiber.Map{"rooms": rooms})
}

type createRoomRequest struct {
	GameType     string `json:"game_type"`
	ClassName    string `json:"class_name"`
	TimeLimitSec int    `json:"time_limit_sec"`
	SyncStart    *bool  `json:"sync_start"`
}

func normalizeTimeLimitSec(sec int) (int, error) {
	if sec == 0 {
		return defaultTimeLimitSec, nil
	}
	if sec < minTimeLimitSec || sec > maxTimeLimitSec {
		return 0, errors.New("Batas waktu harus antara 1 menit (60 detik) sampai 60 menit (3600 detik).")
	}
	return sec, nil
}

func (s *Server) handleAdminCreateRoom(c *fiber.Ctx) error {
	var req createRoomRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Format input tidak valid."})
	}

	req.GameType = strings.TrimSpace(req.GameType)
	if !game.ValidGameType(req.GameType) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Pilih jenis permainan yang tersedia."})
	}

	className := strings.Join(strings.Fields(req.ClassName), " ")
	if utf8.RuneCountInString(className) < 2 || utf8.RuneCountInString(className) > 80 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Nama kelas harus antara 2 sampai 80 karakter."})
	}

	limitSec, err := normalizeTimeLimitSec(req.TimeLimitSec)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}

	syncStart := true
	if req.SyncStart != nil {
		syncStart = *req.SyncStart
	}

	for attempt := 0; attempt < 10; attempt++ {
		code, err := generateRoomCode()
		if err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal membuat kode room."})
		}

		var created adminRoomSummary
		err = s.db.QueryRow(c.Context(), `
			INSERT INTO rooms (code, game_type, class_name, status, time_limit_sec, sync_start)
			VALUES ($1, $2, $3, 'OPEN', $4, $5)
			RETURNING id, code, game_type, class_name, status, time_limit_sec, sync_start, created_at
		`, code, req.GameType, className, limitSec, syncStart).Scan(
			&created.ID, &created.Code, &created.GameType, &created.ClassName,
			&created.Status, &created.TimeLimitSec, &created.SyncStart, &created.CreatedAt,
		)
		if err == nil {
			return c.Status(fiber.StatusCreated).JSON(created)
		}

		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			continue
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menyimpan room baru."})
	}

	return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menghasilkan kode unik room, silakan coba lagi."})
}

type adminParticipantRow struct {
	ID              string     `json:"id"`
	Name            string     `json:"name"`
	Status          string     `json:"status"`
	Rank            *int       `json:"rank"`
	Score           int        `json:"score"`
	CompletedLevels int        `json:"completed_levels"`
	TotalAttempts   int        `json:"total_attempts"`
	DurationMs      int64      `json:"duration_ms"`
	CreatedAt       time.Time  `json:"created_at"`
	StartedAt       *time.Time `json:"started_at"`
	FinishedAt      *time.Time `json:"finished_at"`
}

func (s *Server) handleAdminRoomParticipants(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	var room adminRoomSummary
	err := s.db.QueryRow(c.Context(), `
		SELECT r.id, r.code, r.game_type, r.class_name, r.status, r.time_limit_sec,
		       r.sync_start, r.game_started_at,
		       CASE
		         WHEN r.game_started_at IS NOT NULL THEN
		           GREATEST(0, (r.time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - r.game_started_at)) * 1000)::BIGINT)
		         ELSE NULL
		       END,
		       COUNT(p.id) AS joined_count,
		       COUNT(p.id) FILTER (WHERE p.finished_at IS NOT NULL) AS finished_count,
		       r.created_at
		FROM rooms r
		LEFT JOIN participants p ON p.room_id = r.id
		WHERE r.code = $1
		GROUP BY r.id
	`, code).Scan(
		&room.ID, &room.Code, &room.GameType, &room.ClassName, &room.Status, &room.TimeLimitSec,
		&room.SyncStart, &room.GameStartedAt, &room.RemainingMs,
		&room.JoinedCount, &room.FinishedCount, &room.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Room tidak ditemukan."})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat detail room."})
	}
	room.GameStarted = room.GameStartedAt != nil

	rows, err := s.db.Query(c.Context(), `
		SELECT id::text, name, score, completed_levels, total_attempts, duration_ms, created_at, started_at, finished_at
		FROM participants
		WHERE room_id = $1
		ORDER BY
		  (finished_at IS NULL) ASC,
		  score DESC,
		  duration_ms ASC,
		  finished_at ASC,
		  created_at DESC
	`, room.ID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memuat daftar peserta."})
	}
	defer rows.Close()

	participants := make([]adminParticipantRow, 0)
	nextRank := 1
	for rows.Next() {
		var p adminParticipantRow
		if err := rows.Scan(&p.ID, &p.Name, &p.Score, &p.CompletedLevels, &p.TotalAttempts, &p.DurationMs, &p.CreatedAt, &p.StartedAt, &p.FinishedAt); err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal membaca peserta."})
		}
		if p.FinishedAt != nil {
			p.Status = "FINISHED"
			r := nextRank
			p.Rank = &r
			nextRank++
		} else if p.StartedAt != nil || room.GameStarted {
			p.Status = "PLAYING"
		} else {
			p.Status = "TUTORIAL"
		}
		participants = append(participants, p)
	}

	return c.JSON(fiber.Map{
		"room":         room,
		"participants": participants,
	})
}

type adminStartRoomRequest struct {
	LockJoin bool `json:"lock_join"`
}

// handleAdminStartRoom launches all waiting students in the room simultaneously
// with an identical server start timestamp (rooms.game_started_at).
func (s *Server) handleAdminStartRoom(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	var req adminStartRoomRequest
	_ = c.BodyParser(&req)

	tx, err := s.db.Begin(c.Context())
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal membuka transaksi mulai serentak."})
	}
	defer func() { _ = tx.Rollback(c.Context()) }()

	var (
		roomID        int
		status        string
		timeLimitSec  int
		gameStartedAt time.Time
		remainingMs   int64
	)
	err = tx.QueryRow(c.Context(), `
		UPDATE rooms
		SET game_started_at = COALESCE(game_started_at, NOW()),
		    sync_start = TRUE,
		    status = CASE
		      WHEN $2::BOOLEAN THEN 'LOCKED'
		      WHEN status = 'CLOSED' THEN 'OPEN'
		      ELSE status
		    END
		WHERE code = $1
		RETURNING id, status, time_limit_sec, game_started_at,
		          GREATEST(0, (time_limit_sec::BIGINT * 1000) - (EXTRACT(EPOCH FROM (NOW() - COALESCE(game_started_at, NOW()))) * 1000)::BIGINT)
	`, code, req.LockJoin).Scan(&roomID, &status, &timeLimitSec, &gameStartedAt, &remainingMs)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Room tidak ditemukan."})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memulai permainan serentak."})
	}

	_, err = tx.Exec(c.Context(), `
		UPDATE participants
		SET started_at = COALESCE(started_at, $2)
		WHERE room_id = $1 AND finished_at IS NULL
	`, roomID, gameStartedAt)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menyinkronkan waktu mulai peserta."})
	}

	if err := tx.Commit(c.Context()); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menyimpan status mulai serentak."})
	}

	return c.JSON(fiber.Map{
		"code":            code,
		"status":          status,
		"sync_start":      true,
		"game_started":    true,
		"game_started_at": gameStartedAt,
		"time_limit_sec":  timeLimitSec,
		"remaining_ms":    remainingMs,
	})
}

type updateStatusRequest struct {
	Status string `json:"status"`
}

func (s *Server) handleAdminUpdateRoomStatus(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	var req updateStatusRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Format status tidak valid."})
	}
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if !isValidRoomStatus(status) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Status room harus OPEN, LOCKED, atau CLOSED."})
	}

	var updatedCode string
	err := s.db.QueryRow(c.Context(), `
		UPDATE rooms SET status = $1 WHERE code = $2 RETURNING code
	`, status, code).Scan(&updatedCode)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Room tidak ditemukan."})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal mengubah status room."})
	}

	return c.JSON(fiber.Map{
		"code":   updatedCode,
		"status": status,
	})
}

type updateTimerRequest struct {
	TimeLimitSec int `json:"time_limit_sec"`
}

func (s *Server) handleAdminUpdateRoomTimer(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	var req updateTimerRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Format durasi tidak valid."})
	}
	limitSec, err := normalizeTimeLimitSec(req.TimeLimitSec)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": err.Error()})
	}

	var updatedCode string
	err = s.db.QueryRow(c.Context(), `
		UPDATE rooms SET time_limit_sec = $1 WHERE code = $2 RETURNING code
	`, limitSec, code).Scan(&updatedCode)
	if errors.Is(err, pgx.ErrNoRows) {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Room tidak ditemukan."})
	}
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal memperbarui batas waktu room."})
	}

	return c.JSON(fiber.Map{
		"code":           updatedCode,
		"time_limit_sec": limitSec,
	})
}

func (s *Server) handleAdminDeleteRoom(c *fiber.Ctx) error {
	code := cleanRoomCode(c.Params("code"))
	if code == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "Kode room tidak valid."})
	}

	tag, err := s.db.Exec(c.Context(), `DELETE FROM rooms WHERE code = $1`, code)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menghapus room."})
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Room tidak ditemukan atau sudah dihapus."})
	}

	return c.JSON(fiber.Map{"deleted": true, "code": code})
}

func (s *Server) handleAdminDeleteParticipant(c *fiber.Ctx) error {
	participantID := strings.TrimSpace(c.Params("id"))
	if !looksLikeUUID(participantID) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"message": "ID peserta tidak valid."})
	}

	tag, err := s.db.Exec(c.Context(), `DELETE FROM participants WHERE id = $1::uuid`, participantID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"message": "Gagal menghapus peserta."})
	}
	if tag.RowsAffected() == 0 {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Peserta sudah tidak ada di daftar."})
	}

	return c.JSON(fiber.Map{"deleted": true, "id": participantID})
}
