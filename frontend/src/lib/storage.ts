import { PersistedStudentSession } from '../types';

const ACTIVE_SESSION_KEY = 'rpl_lab_active_session_v1';
const FINISHED_ROOMS_KEY = 'rpl_lab_finished_rooms_v1';
const THEME_KEY = 'rpl_lab_theme_v1';
const ADMIN_KEY_SESSION = 'rpl_lab_admin_pin_v1';

export interface FinishedRoomRecord {
  roomCode: string;
  participantId: string;
  name: string;
  score: number;
  durationMs: number;
  finishedAt: number;
}

export function loadActiveSession(): PersistedStudentSession | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedStudentSession;
    if (!parsed.roomCode || !parsed.participantId || !parsed.participantToken) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveActiveSession(session: PersistedStudentSession): void {
  try {
    localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore quota errors on restricted mobile browsers.
  }
}

export function clearActiveSession(): void {
  try {
    localStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

export function getFinishedRooms(): Record<string, FinishedRoomRecord> {
  try {
    const raw = localStorage.getItem(FINISHED_ROOMS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, FinishedRoomRecord>;
  } catch {
    return {};
  }
}

export function markRoomFinished(record: FinishedRoomRecord): void {
  try {
    const map = getFinishedRooms();
    map[record.roomCode.toUpperCase()] = record;
    localStorage.setItem(FINISHED_ROOMS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors.
  }
}

export function removeFinishedRoom(roomCode: string): void {
  try {
    const map = getFinishedRooms();
    const key = roomCode.trim().toUpperCase();
    if (key in map) {
      delete map[key];
      localStorage.setItem(FINISHED_ROOMS_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage errors.
  }
}

export function getSavedTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setSavedTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage errors.
  }
}

export function getAdminPin(): string {
  try {
    return sessionStorage.getItem(ADMIN_KEY_SESSION) || '';
  } catch {
    return '';
  }
}

export function setAdminPin(pin: string): void {
  try {
    if (!pin) {
      sessionStorage.removeItem(ADMIN_KEY_SESSION);
    } else {
      sessionStorage.setItem(ADMIN_KEY_SESSION, pin);
    }
  } catch {
    // Ignore storage errors.
  }
}
