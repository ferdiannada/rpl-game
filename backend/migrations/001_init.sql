-- Skema inisialisasi PostgreSQL 16 (juga dijalankan otomatis saat server Go menyala)

CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    code VARCHAR(10) UNIQUE NOT NULL,
    game_type VARCHAR(50) NOT NULL CHECK (game_type IN ('robot_path', 'bug_hunter')),
    class_name VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'LOCKED', 'CLOSED')),
    time_limit_sec INT NOT NULL DEFAULT 300 CHECK (time_limit_sec >= 60 AND time_limit_sec <= 3600),
    sync_start BOOLEAN NOT NULL DEFAULT TRUE,
    game_started_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id INT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name VARCHAR(30) NOT NULL,
    normalized_name VARCHAR(30) NOT NULL,
    session_token VARCHAR(64) NOT NULL,
    score INT NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 1000),
    completed_levels INT NOT NULL DEFAULT 0 CHECK (completed_levels >= 0 AND completed_levels <= 5),
    total_attempts INT NOT NULL DEFAULT 0 CHECK (total_attempts >= 0),
    duration_ms BIGINT NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
    solutions_json JSONB,
    started_at TIMESTAMP WITH TIME ZONE,
    finished_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_participants_room_norm_name UNIQUE (room_id, normalized_name)
);

CREATE INDEX IF NOT EXISTS idx_participants_room_leaderboard
ON participants (room_id, score DESC, duration_ms ASC, finished_at ASC, id ASC)
WHERE finished_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_participants_room_created
ON participants (room_id, created_at DESC);
