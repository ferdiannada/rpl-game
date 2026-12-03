export type GameType = 'robot_path' | 'bug_hunter';
export type RoomStatus = 'OPEN' | 'LOCKED' | 'CLOSED';
export type RobotCommand = 'F' | 'L' | 'R';
export type Direction = 'N' | 'E' | 'S' | 'W';

export interface Point {
  x: number;
  y: number;
}

export interface LevelSubmission {
  level: number;
  commands?: RobotCommand[];
  selected_block?: string;
  selected_fix?: string;
  failed_attempts: number;
  duration_ms: number;
}

export interface VerifiedLevelScore {
  level: number;
  base_points: number;
  speed_bonus: number;
  penalty_points: number;
  final_score: number;
  effective_seconds: number;
  failed_attempts: number;
}

export interface PublicRoomInfo {
  code: string;
  game_type: GameType;
  class_name: string;
  status: RoomStatus;
  time_limit_sec: number;
  sync_start: boolean;
  game_started: boolean;
  remaining_ms: number;
  joined_count: number;
  finished_count: number;
}

export interface JoinRoomResponse {
  participant_id: string;
  participant_token: string;
  room_code: string;
  class_name: string;
  game_type: GameType;
  time_limit_sec: number;
  sync_start: boolean;
  game_started: boolean;
  remaining_ms: number;
  name: string;
  server_time: string;
}

export interface StartGameResponse {
  already_finished?: boolean;
  waiting_for_admin?: boolean;
  participant_id?: string;
  room_code: string;
  sync_start: boolean;
  game_started: boolean;
  joined_count?: number;
  started_at?: string;
  time_limit_sec: number;
  remaining_ms: number;
}

export interface FinishGameResponse {
  already_finished: boolean;
  timed_out?: boolean;
  room_code: string;
  score: number;
  duration_ms: number;
  completed_levels: number;
  total_attempts: number;
  rank: number;
  level_breakdown?: VerifiedLevelScore[];
}

export interface LeaderboardRow {
  rank: number;
  name: string;
  score: number;
  completed_levels: number;
  duration_ms: number;
  total_attempts: number;
  is_me: boolean;
}

export interface MyLeaderboardEntry {
  name: string;
  score: number;
  completed_levels: number;
  duration_ms: number;
  total_attempts: number;
  finished: boolean;
  rank: number | null;
}

export interface LeaderboardResponse {
  room_code: string;
  class_name: string;
  game_type: GameType;
  room_status: RoomStatus;
  time_limit_sec: number;
  joined_count: number;
  finished_count: number;
  total_participants: number;
  top_10: LeaderboardRow[];
  my_entry: MyLeaderboardEntry | null;
}

export interface PersistedStudentSession {
  roomCode: string;
  className: string;
  participantId: string;
  participantToken: string;
  name: string;
  gameType: GameType;
  timeLimitSec: number;
  syncStart: boolean;
  joinedAfterStart?: boolean;
  hasStarted: boolean;
  deadlineAtMs: number | null;
  currentLevel: number;
  currentLevelAttempts: number;
  levelStartedAt: number;
  commandQueue: RobotCommand[];
  bugDraftSelection?: { blockId: string; fixId: string } | null;
  completedSubmissions: LevelSubmission[];
  pendingFinish: boolean;
  pendingTimedOut?: boolean;
  finishedSummary?: {
    score: number;
    completedLevels: number;
    durationMs: number;
    rank: number | null;
    totalAttempts: number;
    breakdown?: VerifiedLevelScore[];
    closedNotice?: string;
    timeoutNotice?: string;
  } | null;
}

export interface AdminRoomSummary {
  id: number;
  code: string;
  game_type: GameType;
  class_name: string;
  status: RoomStatus;
  time_limit_sec: number;
  sync_start: boolean;
  game_started: boolean;
  game_started_at: string | null;
  remaining_ms: number | null;
  joined_count: number;
  finished_count: number;
  created_at: string;
}

export interface AdminStartRoomResponse {
  code: string;
  status: RoomStatus;
  sync_start: boolean;
  game_started: boolean;
  game_started_at: string;
  time_limit_sec: number;
  remaining_ms: number;
}

export interface AdminParticipantRow {
  id: string;
  name: string;
  status: 'FINISHED' | 'PLAYING' | 'TUTORIAL';
  rank: number | null;
  score: number;
  completed_levels: number;
  total_attempts: number;
  duration_ms: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}
