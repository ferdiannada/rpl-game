import {
  AdminParticipantRow,
  AdminRoomSummary,
  AdminStartRoomResponse,
  FinishGameResponse,
  GameType,
  JoinRoomResponse,
  LeaderboardResponse,
  LevelSubmission,
  PublicRoomInfo,
  RoomStatus,
  StartGameResponse,
} from '../types';

export class ApiError extends Error {
  status: number;
  code?: string;
  roomCode?: string;

  constructor(message: string, status: number, code?: string, roomCode?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.roomCode = roomCode;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      'Tidak dapat terhubung ke server. Periksa sinyal internet Anda lalu coba lagi.',
      0,
      'NETWORK_ERROR'
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response fallback.
  }

  if (!res.ok) {
    const msg =
      typeof data.message === 'string' && data.message
        ? data.message
        : `Permintaan gagal (kode ${res.status}).`;
    const errCode = typeof data.error === 'string' ? data.error : undefined;
    const roomCode = typeof data.room_code === 'string' ? data.room_code : undefined;
    throw new ApiError(msg, res.status, errCode, roomCode);
  }

  return data as T;
}

export function fetchPublicRoom(code: string): Promise<PublicRoomInfo> {
  return requestJson<PublicRoomInfo>(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}`);
}

export function joinRoom(code: string, name: string): Promise<JoinRoomResponse> {
  return requestJson<JoinRoomResponse>(
    `/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`,
    {
      method: 'POST',
      body: JSON.stringify({ name }),
    }
  );
}

export function startGameTimer(
  participantId: string,
  participantToken: string
): Promise<StartGameResponse> {
  return requestJson<StartGameResponse>(
    `/api/participants/${encodeURIComponent(participantId)}/start`,
    {
      method: 'POST',
      headers: {
        'X-Participant-Token': participantToken,
      },
    }
  );
}

export function submitGameFinish(
  participantId: string,
  participantToken: string,
  submissions: LevelSubmission[],
  timedOut = false
): Promise<FinishGameResponse> {
  return requestJson<FinishGameResponse>(
    `/api/participants/${encodeURIComponent(participantId)}/finish`,
    {
      method: 'POST',
      headers: {
        'X-Participant-Token': participantToken,
      },
      body: JSON.stringify({ submissions, timed_out: timedOut }),
    }
  );
}

export function fetchLeaderboard(
  code: string,
  participantId?: string
): Promise<LeaderboardResponse> {
  const qs = participantId ? `?participant_id=${encodeURIComponent(participantId)}` : '';
  return requestJson<LeaderboardResponse>(
    `/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/leaderboard${qs}`
  );
}

export function adminVerifyKey(adminKey: string): Promise<{ valid: boolean }> {
  return requestJson<{ valid: boolean }>('/api/admin/verify', {
    headers: { 'X-Admin-Key': adminKey },
  });
}

export function adminListRooms(adminKey: string): Promise<{ rooms: AdminRoomSummary[] }> {
  return requestJson<{ rooms: AdminRoomSummary[] }>('/api/admin/rooms', {
    headers: { 'X-Admin-Key': adminKey },
  });
}

export function adminCreateRoom(
  adminKey: string,
  gameType: GameType,
  className: string,
  timeLimitSec: number,
  syncStart: boolean
): Promise<AdminRoomSummary> {
  return requestJson<AdminRoomSummary>('/api/admin/rooms', {
    method: 'POST',
    headers: { 'X-Admin-Key': adminKey },
    body: JSON.stringify({
      game_type: gameType,
      class_name: className,
      time_limit_sec: timeLimitSec,
      sync_start: syncStart,
    }),
  });
}

export function adminFetchParticipants(
  adminKey: string,
  code: string
): Promise<{ room: AdminRoomSummary; participants: AdminParticipantRow[] }> {
  return requestJson<{ room: AdminRoomSummary; participants: AdminParticipantRow[] }>(
    `/api/admin/rooms/${encodeURIComponent(code)}/participants`,
    {
      headers: { 'X-Admin-Key': adminKey },
    }
  );
}

export function adminStartRoom(
  adminKey: string,
  code: string,
  lockJoin: boolean
): Promise<AdminStartRoomResponse> {
  return requestJson<AdminStartRoomResponse>(
    `/api/admin/rooms/${encodeURIComponent(code)}/start`,
    {
      method: 'POST',
      headers: { 'X-Admin-Key': adminKey },
      body: JSON.stringify({ lock_join: lockJoin }),
    }
  );
}

export function adminUpdateRoomStatus(
  adminKey: string,
  code: string,
  status: RoomStatus
): Promise<{ code: string; status: RoomStatus }> {
  return requestJson<{ code: string; status: RoomStatus }>(
    `/api/admin/rooms/${encodeURIComponent(code)}/status`,
    {
      method: 'PATCH',
      headers: { 'X-Admin-Key': adminKey },
      body: JSON.stringify({ status }),
    }
  );
}

export function adminUpdateRoomTimer(
  adminKey: string,
  code: string,
  timeLimitSec: number
): Promise<{ code: string; time_limit_sec: number }> {
  return requestJson<{ code: string; time_limit_sec: number }>(
    `/api/admin/rooms/${encodeURIComponent(code)}/timer`,
    {
      method: 'PATCH',
      headers: { 'X-Admin-Key': adminKey },
      body: JSON.stringify({ time_limit_sec: timeLimitSec }),
    }
  );
}

export function adminDeleteRoom(
  adminKey: string,
  code: string
): Promise<{ deleted: boolean; code: string }> {
  return requestJson<{ deleted: boolean; code: string }>(
    `/api/admin/rooms/${encodeURIComponent(code)}`,
    {
      method: 'DELETE',
      headers: { 'X-Admin-Key': adminKey },
    }
  );
}

export function adminDeleteParticipant(
  adminKey: string,
  participantId: string
): Promise<{ deleted: boolean; id: string }> {
  return requestJson<{ deleted: boolean; id: string }>(
    `/api/admin/participants/${encodeURIComponent(participantId)}`,
    {
      method: 'DELETE',
      headers: { 'X-Admin-Key': adminKey },
    }
  );
}
