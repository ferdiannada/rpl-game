package game

import (
	"errors"
	"fmt"
)

type LevelSubmission struct {
	Level          int      `json:"level"`
	Commands       []string `json:"commands,omitempty"`
	SelectedBlock  string   `json:"selected_block,omitempty"`
	SelectedFix    string   `json:"selected_fix,omitempty"`
	FailedAttempts int      `json:"failed_attempts"`
	DurationMs     int64    `json:"duration_ms"`
}

type VerifiedLevelScore struct {
	Level             int   `json:"level"`
	BasePoints        int   `json:"base_points"`
	SpeedBonus        int   `json:"speed_bonus"`
	PenaltyPoints     int   `json:"penalty_points"`
	FinalScore        int   `json:"final_score"`
	EffectiveSeconds  int   `json:"effective_seconds"`
	FailedAttempts    int   `json:"failed_attempts"`
}

type VerificationResult struct {
	TotalScore     int                  `json:"total_score"`
	CompletedCount int                  `json:"completed_levels"`
	TotalAttempts  int                  `json:"total_attempts"`
	LevelBreakdown []VerifiedLevelScore `json:"level_breakdown"`
}

func turnLeft(d Direction) Direction {
	switch d {
	case DirNorth:
		return DirWest
	case DirWest:
		return DirSouth
	case DirSouth:
		return DirEast
	default:
		return DirNorth
	}
}

func turnRight(d Direction) Direction {
	switch d {
	case DirNorth:
		return DirEast
	case DirEast:
		return DirSouth
	case DirSouth:
		return DirWest
	default:
		return DirNorth
	}
}

func stepForward(p Point, d Direction) Point {
	switch d {
	case DirNorth:
		return Point{X: p.X, Y: p.Y - 1}
	case DirEast:
		return Point{X: p.X + 1, Y: p.Y}
	case DirSouth:
		return Point{X: p.X, Y: p.Y + 1}
	default:
		return Point{X: p.X - 1, Y: p.Y}
	}
}

func isObstacle(obstacles []Point, p Point) bool {
	for _, obs := range obstacles {
		if obs.X == p.X && obs.Y == p.Y {
			return true
		}
	}
	return false
}

// SimulateRobotLevel executes the full command queue and requires the robot to
// end directly on an unlocked target tile so spamming extra Forward commands fails.
func SimulateRobotLevel(lvl RobotLevel, commands []string) error {
	if len(commands) == 0 {
		return fmt.Errorf("level %d: antrean perintah kosong", lvl.Level)
	}
	if len(commands) > lvl.MaxSteps {
		return fmt.Errorf("level %d: jumlah perintah (%d) melebihi batas memori (%d)", lvl.Level, len(commands), lvl.MaxSteps)
	}

	pos := lvl.Start
	dir := lvl.StartDir
	hasKey := lvl.Key == nil

	for idx, cmd := range commands {
		switch cmd {
		case "L":
			dir = turnLeft(dir)
		case "R":
			dir = turnRight(dir)
		case "F":
			next := stepForward(pos, dir)
			if next.X < 0 || next.X >= lvl.GridSize || next.Y < 0 || next.Y >= lvl.GridSize {
				return fmt.Errorf("level %d langkah %d: keluar batas papan", lvl.Level, idx+1)
			}
			if isObstacle(lvl.Obstacles, next) {
				return fmt.Errorf("level %d langkah %d: menabrak rintangan di (%d,%d)", lvl.Level, idx+1, next.X, next.Y)
			}
			pos = next
			if lvl.Key != nil && pos.X == lvl.Key.X && pos.Y == lvl.Key.Y {
				hasKey = true
			}
		default:
			return fmt.Errorf("level %d langkah %d: perintah tidak dikenal %q", lvl.Level, idx+1, cmd)
		}
	}

	if pos.X != lvl.Target.X || pos.Y != lvl.Target.Y {
		return fmt.Errorf("level %d: robot berhenti di (%d,%d), bukan di target (%d,%d)", lvl.Level, pos.X, pos.Y, lvl.Target.X, lvl.Target.Y)
	}
	if !hasKey {
		return fmt.Errorf("level %d: gerbang target masih terkunci karena kunci akses belum diambil", lvl.Level)
	}
	return nil
}

func VerifyBugHunterLevel(lvl BugHunterLevel, selectedBlock, selectedFix string) error {
	if selectedBlock != lvl.BuggyBlockID || selectedFix != lvl.CorrectFixID {
		return fmt.Errorf("level %d: perbaikan bug belum tepat", lvl.Level)
	}
	return nil
}

// EvaluateGameFinish validates submitted level solutions and computes the official score.
// When allowPartial is true (countdown timeout), contiguous solved levels 1..K (0 <= K <= 5) are scored.
func EvaluateGameFinish(gameType string, submissions []LevelSubmission, serverDurationMs int64, allowPartial bool) (*VerificationResult, error) {
	count := len(submissions)
	if !allowPartial && count != TotalLevels {
		return nil, fmt.Errorf("wajib menyelesaikan %d level secara lengkap", TotalLevels)
	}
	if count > TotalLevels {
		return nil, fmt.Errorf("jumlah level melebihi batas (%d)", TotalLevels)
	}
	if count == 0 {
		return &VerificationResult{
			TotalScore:     0,
			CompletedCount: 0,
			TotalAttempts:  0,
			LevelBreakdown: []VerifiedLevelScore{},
		}, nil
	}

	byLevel := make(map[int]LevelSubmission, count)
	for _, sub := range submissions {
		if sub.Level < 1 || sub.Level > count {
			return nil, fmt.Errorf("urutan nomor level tidak berurutan atau tidak valid: %d", sub.Level)
		}
		if _, exists := byLevel[sub.Level]; exists {
			return nil, fmt.Errorf("duplikasi data pada level %d", sub.Level)
		}
		if sub.FailedAttempts < 0 || sub.FailedAttempts > 500 {
			return nil, fmt.Errorf("jumlah percobaan gagal tidak valid pada level %d", sub.Level)
		}
		byLevel[sub.Level] = sub
	}

	switch gameType {
	case GameTypeRobotPath:
		levels := GetRobotLevels()
		for i := 0; i < count; i++ {
			lvl := levels[i]
			sub := byLevel[lvl.Level]
			if err := SimulateRobotLevel(lvl, sub.Commands); err != nil {
				return nil, err
			}
		}
	case GameTypeBugHunter:
		levels := GetBugHunterLevels()
		for i := 0; i < count; i++ {
			lvl := levels[i]
			sub := byLevel[lvl.Level]
			if err := VerifyBugHunterLevel(lvl, sub.SelectedBlock, sub.SelectedFix); err != nil {
				return nil, err
			}
		}
	default:
		return nil, errors.New("jenis game tidak didukung")
	}

	effectiveMs := make([]int64, count)
	var claimedSum int64
	for i := 0; i < count; i++ {
		dur := byLevel[i+1].DurationMs
		if dur < 1000 {
			dur = 1000
		}
		effectiveMs[i] = dur
		claimedSum += dur
	}

	// Reconcile full 5-level runs against server elapsed time (with 3s network grace).
	const graceMs int64 = 3000
	if count == TotalLevels && serverDurationMs > graceMs && serverDurationMs-graceMs > claimedSum {
		deficit := (serverDurationMs - graceMs) - claimedSum
		for i := 0; i < count; i++ {
			share := (deficit * effectiveMs[i]) / claimedSum
			effectiveMs[i] += share
		}
	}

	res := &VerificationResult{
		CompletedCount: count,
		LevelBreakdown: make([]VerifiedLevelScore, 0, count),
	}

	for i := 0; i < count; i++ {
		sub := byLevel[i+1]
		sec := int(effectiveMs[i] / 1000)
		speedBonus := 100 - sec
		if speedBonus < 0 {
			speedBonus = 0
		}
		if speedBonus > 100 {
			speedBonus = 100
		}
		penalty := 10 * sub.FailedAttempts
		raw := 100 + speedBonus - penalty
		if raw < 50 {
			raw = 50
		}
		if raw > 200 {
			raw = 200
		}

		res.TotalScore += raw
		res.TotalAttempts += 1 + sub.FailedAttempts
		res.LevelBreakdown = append(res.LevelBreakdown, VerifiedLevelScore{
			Level:            i + 1,
			BasePoints:       100,
			SpeedBonus:       speedBonus,
			PenaltyPoints:    penalty,
			FinalScore:       raw,
			EffectiveSeconds: sec,
			FailedAttempts:   sub.FailedAttempts,
		})
	}

	return res, nil
}
