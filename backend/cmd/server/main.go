package main

import (
	"bufio"
	"context"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"rpl-game-mvp/backend/internal/api"
	"rpl-game-mvp/backend/internal/db"

	"github.com/gofiber/fiber/v2"
	"github.com/gofiber/fiber/v2/middleware/cors"
	"github.com/gofiber/fiber/v2/middleware/recover"
)

func loadDotEnv(paths ...string) {
	for _, p := range paths {
		f, err := os.Open(p)
		if err != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			idx := strings.IndexByte(line, '=')
			if idx <= 0 {
				continue
			}
			key := strings.TrimSpace(line[:idx])
			val := strings.Trim(strings.TrimSpace(line[idx+1:]), `"'`)
			if os.Getenv(key) == "" {
				_ = os.Setenv(key, val)
			}
		}
		_ = f.Close()
		break
	}
}

func envOrDefault(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func main() {
	loadDotEnv(".env", "../.env")

	port := envOrDefault("PORT", "3000")
	dbURL := envOrDefault("DATABASE_URL", "postgres://rpl_user:rpl_secret_2026@localhost:5433/rpl_game_db?sslmode=disable")
	adminKey := envOrDefault("ADMIN_KEY", "GURU-RPL-2026")
	frontendDist := envOrDefault("FRONTEND_DIST", "../frontend/dist")
	allowedOrigins := envOrDefault("ALLOWED_ORIGINS", "*")
	trustProxy := strings.EqualFold(os.Getenv("TRUST_PROXY"), "true")

	if adminKey == "GURU-RPL-2026" {
		log.Printf("WARNING: ADMIN_KEY still uses the default value; set a custom ADMIN_KEY in .env before public deployment")
	}

	ctx := context.Background()
	pool, err := db.ConnectAndMigrate(ctx, dbURL)
	if err != nil {
		log.Fatalf("database initialization failed: %v", err)
	}
	defer pool.Close()

	fiberCfg := fiber.Config{
		AppName:      "Lab Logika RPL API",
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 10 * time.Second,
		BodyLimit:    256 * 1024,
	}
	if trustProxy {
		fiberCfg.ProxyHeader = fiber.HeaderXForwardedFor
	}

	app := fiber.New(fiberCfg)
	app.Use(recover.New())
	app.Use(cors.New(cors.Config{
		AllowOrigins: allowedOrigins,
		AllowMethods: "GET,POST,PATCH,DELETE,OPTIONS",
		AllowHeaders: "Origin,Content-Type,Accept,X-Admin-Key,X-Participant-Token",
	}))

	srv := api.NewServer(pool, adminKey)
	srv.RegisterRoutes(app)

	candidateDists := []string{frontendDist, "frontend/dist", "../frontend/dist"}
	for _, distDir := range candidateDists {
		indexFile := filepath.Join(distDir, "index.html")
		if info, statErr := os.Stat(indexFile); statErr == nil && !info.IsDir() {
			assetsDir := filepath.Join(distDir, "assets")
			if aInfo, aErr := os.Stat(assetsDir); aErr == nil && aInfo.IsDir() {
				app.Static("/assets", assetsDir, fiber.Static{
					Compress: true,
					MaxAge:   604800,
				})
			}
			app.Static("/", distDir, fiber.Static{
				Compress: true,
			})
			app.Get("/*", func(c *fiber.Ctx) error {
				if strings.HasPrefix(c.Path(), "/api/") {
					return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"message": "Endpoint tidak ditemukan."})
				}
				c.Set("Cache-Control", "no-cache")
				return c.SendFile(indexFile)
			})
			break
		}
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("Lab Logika RPL server listening on :%s", port)
		errCh <- app.Listen(":" + port)
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	select {
	case sig := <-sigCh:
		log.Printf("received %v, shutting down", sig)
		_ = app.ShutdownWithTimeout(5 * time.Second)
	case listenErr := <-errCh:
		if listenErr != nil {
			log.Fatalf("server exited: %v", listenErr)
		}
	}
}
