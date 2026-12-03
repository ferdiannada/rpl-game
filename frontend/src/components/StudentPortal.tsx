import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  fetchPublicRoom,
  joinRoom,
  startGameTimer,
  submitGameFinish,
} from '../lib/api';
import {
  clearActiveSession,
  getFinishedRooms,
  loadActiveSession,
  markRoomFinished,
  removeFinishedRoom,
  saveActiveSession,
} from '../lib/storage';
import {
  LevelSubmission,
  PersistedStudentSession,
  PublicRoomInfo,
  RobotCommand,
} from '../types';
import { BugHunterGame } from './BugHunterGame';
import {
  GameBriefingTutorial,
  formatClockMMSS,
  formatMinutesLabel,
} from './GameBriefingTutorial';
import { LeaderboardPanel, gameTypeName, roomStatusLabel } from './LeaderboardPanel';
import { RobotGame } from './RobotGame';

function getRoomParamFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') || '').trim().toUpperCase();
}

function normalizeStoredSession(raw: PersistedStudentSession | null): PersistedStudentSession | null {
  if (!raw) return null;
  return {
    ...raw,
    timeLimitSec: raw.timeLimitSec || 300,
    syncStart: raw.syncStart ?? true,
    hasStarted: raw.hasStarted ?? true,
    deadlineAtMs: raw.deadlineAtMs ?? null,
  };
}

export const StudentPortal: React.FC = () => {
  const [session, setSession] = useState<PersistedStudentSession | null>(() => {
    const saved = normalizeStoredSession(loadActiveSession());
    const urlRoom = getRoomParamFromUrl();
    if (saved && urlRoom && saved.roomCode !== urlRoom && saved.finishedSummary) {
      clearActiveSession();
      return null;
    }
    return saved;
  });

  const [roomInput, setRoomInput] = useState<string>(() => {
    const fromUrl = getRoomParamFromUrl();
    return fromUrl || '';
  });
  const [nameInput, setNameInput] = useState<string>('');
  const [roomPreview, setRoomPreview] = useState<PublicRoomInfo | null>(null);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [joinLoading, setJoinLoading] = useState<boolean>(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [startingTimer, setStartingTimer] = useState<boolean>(false);
  const [startTimerError, setStartTimerError] = useState<string | null>(null);

  const [lobbyRoomStarted, setLobbyRoomStarted] = useState<boolean>(false);
  const [lobbyJoinedCount, setLobbyJoinedCount] = useState<number | null>(null);

  const [remainingSec, setRemainingSec] = useState<number>(() => {
    const saved = normalizeStoredSession(loadActiveSession());
    if (saved?.deadlineAtMs) {
      return Math.max(0, Math.ceil((saved.deadlineAtMs - Date.now()) / 1000));
    }
    return saved?.timeLimitSec || 300;
  });

  const [submittingFinish, setSubmittingFinish] = useState<boolean>(false);
  const [finishNetworkError, setFinishNetworkError] = useState<string | null>(null);

  const timeoutTriggeredRef = useRef<boolean>(false);
  const autoStartLaunchedRef = useRef<boolean>(false);

  const [viewingBoardRoom, setViewingBoardRoom] = useState<{
    roomCode: string;
    participantId?: string;
    notice?: string;
  } | null>(() => {
    const urlRoom = getRoomParamFromUrl();
    if (!urlRoom) return null;
    const finishedMap = getFinishedRooms();
    const prev = finishedMap[urlRoom];
    if (prev) {
      return {
        roomCode: prev.roomCode,
        participantId: prev.participantId,
      };
    }
    return null;
  });

  const updateAndSaveSession = useCallback((next: PersistedStudentSession | null) => {
    setSession(next);
    if (next) {
      saveActiveSession(next);
    } else {
      clearActiveSession();
    }
  }, []);

  // Live preview whenever room code reaches 4+ characters on the Join screen.
  useEffect(() => {
    if (session || viewingBoardRoom) return;
    const cleaned = roomInput.trim().toUpperCase();
    if (cleaned.length < 4) {
      setRoomPreview(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const info = await fetchPublicRoom(cleaned);
        if (!cancelled) {
          setRoomPreview(info);
          setPreviewError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setRoomPreview(null);
          setPreviewError(err instanceof ApiError ? err.message : 'Gagal memeriksa room.');
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [roomInput, session, viewingBoardRoom]);

  const handleStartCountdown = useCallback(async () => {
    if (!session || startingTimer) return;
    setStartingTimer(true);
    setStartTimerError(null);
    try {
      const res = await startGameTimer(session.participantId, session.participantToken);
      if (res.waiting_for_admin) {
        setLobbyRoomStarted(false);
        if (typeof res.joined_count === 'number') {
          setLobbyJoinedCount(res.joined_count);
        }
        setRemainingSec(Math.max(0, Math.ceil(res.remaining_ms / 1000)));
        return;
      }

      const now = Date.now();
      const deadline = now + res.remaining_ms;
      setRemainingSec(Math.max(0, Math.ceil(res.remaining_ms / 1000)));
      timeoutTriggeredRef.current = false;

      const startedSession: PersistedStudentSession = {
        ...session,
        timeLimitSec: res.time_limit_sec,
        syncStart: res.sync_start,
        hasStarted: true,
        deadlineAtMs: deadline,
        levelStartedAt: now,
      };
      updateAndSaveSession(startedSession);
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'ROOM_CLOSED' || err.status === 410)) {
        updateAndSaveSession(null);
        setViewingBoardRoom({
          roomCode: session.roomCode,
          notice: 'Guru baru saja menutup room ini.',
        });
      } else if (err instanceof ApiError && err.status === 404) {
        updateAndSaveSession(null);
        setJoinError(err.message);
      } else {
        setStartTimerError(
          err instanceof ApiError ? err.message : 'Gagal memulai waktu permainan. Coba lagi.'
        );
      }
    } finally {
      setStartingTimer(false);
    }
  }, [session, startingTimer, updateAndSaveSession]);

  // Verify stored room still exists & sync authoritative server countdown on page reload.
  useEffect(() => {
    const activeCode = session?.roomCode;
    if (!activeCode) return;
    let cancelled = false;

    fetchPublicRoom(activeCode)
      .then((info) => {
        if (cancelled) return;
        setSession((prev) => {
          if (!prev || prev.roomCode !== activeCode) return prev;
          if (prev.timeLimitSec === info.time_limit_sec && prev.syncStart === info.sync_start) {
            return prev;
          }
          const next = {
            ...prev,
            timeLimitSec: info.time_limit_sec,
            syncStart: info.sync_start,
          };
          saveActiveSession(next);
          return next;
        });
      })
      .catch((err) => {
        if (!cancelled && err instanceof ApiError && err.status === 404) {
          removeFinishedRoom(activeCode);
          updateAndSaveSession(null);
          setJoinError(
            `Room ${activeCode} sudah dihapus oleh Guru. Silakan masukkan kode room kelas yang aktif.`
          );
        }
      });

    if (session?.hasStarted && !session.finishedSummary && !session.pendingFinish) {
      startGameTimer(session.participantId, session.participantToken)
        .then((res) => {
          if (cancelled || res.waiting_for_admin) return;
          const syncedDeadline = Date.now() + res.remaining_ms;
          setSession((prev) => {
            if (!prev) return null;
            const next: PersistedStudentSession = {
              ...prev,
              timeLimitSec: res.time_limit_sec,
              syncStart: res.sync_start,
              deadlineAtMs: syncedDeadline,
            };
            saveActiveSession(next);
            return next;
          });
        })
        .catch(() => {
          // Offline fallback continues using saved local deadlineAtMs.
        });
    }

    return () => {
      cancelled = true;
    };
  }, [session?.roomCode, session?.hasStarted, session?.participantId]);

  // Poll room status every 2s while waiting in Tutorial/Lobby for Admin's Mulai Serentak.
  useEffect(() => {
    if (!session || session.hasStarted || session.finishedSummary || session.pendingFinish) {
      autoStartLaunchedRef.current = false;
      return;
    }

    let cancelled = false;
    const pollLobby = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const info = await fetchPublicRoom(session.roomCode);
        if (cancelled) return;

        setLobbyJoinedCount(info.joined_count);
        setLobbyRoomStarted(info.game_started);

        if (info.status === 'CLOSED') {
          updateAndSaveSession(null);
          setViewingBoardRoom({
            roomCode: session.roomCode,
            notice: 'Guru menutup room ini sebelum permainan dimulai.',
          });
          return;
        }

        const syncedDeadline = info.game_started ? Date.now() + info.remaining_ms : null;
        if (syncedDeadline) {
          setRemainingSec(Math.max(0, Math.ceil(info.remaining_ms / 1000)));
        } else {
          setRemainingSec(info.time_limit_sec);
        }

        setSession((prev) => {
          if (!prev || prev.roomCode !== info.code) return prev;
          if (
            prev.timeLimitSec === info.time_limit_sec &&
            prev.syncStart === info.sync_start &&
            prev.deadlineAtMs === syncedDeadline
          ) {
            return prev;
          }
          const next = {
            ...prev,
            timeLimitSec: info.time_limit_sec,
            syncStart: info.sync_start,
            deadlineAtMs: syncedDeadline ?? prev.deadlineAtMs,
          };
          saveActiveSession(next);
          return next;
        });

        // Auto-launch simultaneously when Guru clicks Mulai Serentak while student is in lobby!
        if (info.sync_start && info.game_started && !session.joinedAfterStart && !autoStartLaunchedRef.current) {
          autoStartLaunchedRef.current = true;
          void handleStartCountdown();
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 404) {
          removeFinishedRoom(session.roomCode);
          updateAndSaveSession(null);
          setJoinError(`Room ${session.roomCode} sudah dihapus oleh Guru.`);
        }
      }
    };

    void pollLobby();
    const id = window.setInterval(() => void pollLobby(), 2000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void pollLobby();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [
    session?.roomCode,
    session?.hasStarted,
    session?.finishedSummary,
    session?.pendingFinish,
    session?.joinedAfterStart,
    updateAndSaveSession,
    handleStartCountdown,
  ]);

  const transmitFinalSubmissions = useCallback(
    async (targetSession: PersistedStudentSession, timedOut = false) => {
      setSubmittingFinish(true);
      setFinishNetworkError(null);
      try {
        const res = await submitGameFinish(
          targetSession.participantId,
          targetSession.participantToken,
          targetSession.completedSubmissions,
          timedOut
        );
        const solvedCount = res.completed_levels ?? targetSession.completedSubmissions.length;
        const updated: PersistedStudentSession = {
          ...targetSession,
          pendingFinish: false,
          pendingTimedOut: false,
          finishedSummary: {
            score: res.score,
            completedLevels: solvedCount,
            durationMs: res.duration_ms,
            rank: res.rank,
            totalAttempts: res.total_attempts,
            breakdown: res.level_breakdown,
            timeoutNotice:
              timedOut && solvedCount < 5
                ? `Waktu bermain habis! Skor dari ${solvedCount} level yang berhasil kamu selesaikan (${res.score} poin) sudah tersimpan otomatis.`
                : undefined,
          },
        };
        markRoomFinished({
          roomCode: targetSession.roomCode,
          participantId: targetSession.participantId,
          name: targetSession.name,
          score: res.score,
          durationMs: res.duration_ms,
          finishedAt: Date.now(),
        });
        updateAndSaveSession(updated);
      } catch (err) {
        if (err instanceof ApiError && (err.code === 'ROOM_CLOSED' || err.status === 410)) {
          const closedUpdated: PersistedStudentSession = {
            ...targetSession,
            pendingFinish: false,
            pendingTimedOut: false,
            finishedSummary: {
              score: 0,
              completedLevels: targetSession.completedSubmissions.length,
              durationMs: 0,
              rank: null,
              totalAttempts: 0,
              closedNotice:
                'Waktu Habis: Guru telah menutup pengumpulan skor sesaat sebelum jawaban terkirim.',
            },
          };
          updateAndSaveSession(closedUpdated);
        } else if (err instanceof ApiError && err.status === 404) {
          updateAndSaveSession(null);
          setJoinError(err.message);
        } else {
          const msg =
            err instanceof ApiError
              ? err.message
              : 'Koneksi seluler terputus saat mengirim skor. Jawaban Anda tetap aman tersimpan.';
          setFinishNetworkError(msg);
          updateAndSaveSession({
            ...targetSession,
            pendingFinish: true,
            pendingTimedOut: timedOut,
          });
        }
      } finally {
        setSubmittingFinish(false);
      }
    },
    [updateAndSaveSession]
  );

  // Live 1s countdown ticker on Tutorial screen for latecomers joining mid-session.
  useEffect(() => {
    if (!session || session.hasStarted || !lobbyRoomStarted || !session.deadlineAtMs) return;
    const tick = () => {
      const msLeft = (session.deadlineAtMs ?? Date.now()) - Date.now();
      setRemainingSec(Math.max(0, Math.ceil(msLeft / 1000)));
      if (msLeft <= 0 && !timeoutTriggeredRef.current) {
        timeoutTriggeredRef.current = true;
        startGameTimer(session.participantId, session.participantToken)
          .then((res) => {
            if (res.remaining_ms > 1500) {
              timeoutTriggeredRef.current = false;
              updateAndSaveSession({
                ...session,
                timeLimitSec: res.time_limit_sec,
                deadlineAtMs: Date.now() + res.remaining_ms,
              });
              return;
            }
            const timedOutSession: PersistedStudentSession = {
              ...session,
              pendingFinish: true,
              pendingTimedOut: true,
            };
            updateAndSaveSession(timedOutSession);
            void transmitFinalSubmissions(timedOutSession, true);
          })
          .catch(() => {
            const timedOutSession: PersistedStudentSession = {
              ...session,
              pendingFinish: true,
              pendingTimedOut: true,
            };
            updateAndSaveSession(timedOutSession);
            void transmitFinalSubmissions(timedOutSession, true);
          });
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [
    session?.hasStarted,
    session?.deadlineAtMs,
    lobbyRoomStarted,
    session,
    updateAndSaveSession,
    transmitFinalSubmissions,
  ]);

  // Live countdown ticker while actively playing; auto-submits solved levels on 00:00.
  useEffect(() => {
    if (
      !session ||
      !session.hasStarted ||
      !session.deadlineAtMs ||
      session.finishedSummary ||
      session.pendingFinish
    ) {
      timeoutTriggeredRef.current = false;
      return;
    }

    const tick = () => {
      const msLeft = (session.deadlineAtMs ?? Date.now()) - Date.now();
      const secLeft = Math.max(0, Math.ceil(msLeft / 1000));
      setRemainingSec(secLeft);

      if (msLeft <= 0 && !timeoutTriggeredRef.current) {
        timeoutTriggeredRef.current = true;
        startGameTimer(session.participantId, session.participantToken)
          .then((res) => {
            if (res.remaining_ms > 1500) {
              timeoutTriggeredRef.current = false;
              const extended: PersistedStudentSession = {
                ...session,
                timeLimitSec: res.time_limit_sec,
                deadlineAtMs: Date.now() + res.remaining_ms,
              };
              updateAndSaveSession(extended);
              return;
            }
            const timedOutSession: PersistedStudentSession = {
              ...session,
              pendingFinish: true,
              pendingTimedOut: true,
            };
            updateAndSaveSession(timedOutSession);
            void transmitFinalSubmissions(timedOutSession, true);
          })
          .catch(() => {
            const timedOutSession: PersistedStudentSession = {
              ...session,
              pendingFinish: true,
              pendingTimedOut: true,
            };
            updateAndSaveSession(timedOutSession);
            void transmitFinalSubmissions(timedOutSession, true);
          });
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [session, updateAndSaveSession, transmitFinalSubmissions]);

  // Auto-retry pending finish when mobile connection comes back online.
  useEffect(() => {
    if (!session?.pendingFinish || submittingFinish) return;
    const onOnline = () => {
      void transmitFinalSubmissions(session, Boolean(session.pendingTimedOut));
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [session, submittingFinish, transmitFinalSubmissions]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);

    const code = roomInput.trim().toUpperCase();
    const trimmedName = nameInput.trim();
    if (code.length < 4) {
      setJoinError('Masukkan 5 karakter Kode Room dari Guru.');
      return;
    }
    if (trimmedName.length < 2 || trimmedName.length > 30) {
      setJoinError('Nama harus diisi antara 2 sampai 30 karakter.');
      return;
    }

    const finishedMap = getFinishedRooms();
    if (finishedMap[code]) {
      setViewingBoardRoom({
        roomCode: code,
        participantId: finishedMap[code].participantId,
      });
      return;
    }

    setJoinLoading(true);
    try {
      const joined = await joinRoom(code, trimmedName);
      const limitSec = joined.time_limit_sec || 300;
      const alreadyLive = Boolean(joined.sync_start && joined.game_started);
      const initialDeadline = alreadyLive ? Date.now() + joined.remaining_ms : null;

      setLobbyRoomStarted(alreadyLive);
      setRemainingSec(
        alreadyLive ? Math.max(0, Math.ceil(joined.remaining_ms / 1000)) : limitSec
      );

      const newSession: PersistedStudentSession = {
        roomCode: joined.room_code,
        className: joined.class_name,
        participantId: joined.participant_id,
        participantToken: joined.participant_token,
        name: joined.name,
        gameType: joined.game_type,
        timeLimitSec: limitSec,
        syncStart: joined.sync_start,
        joinedAfterStart: alreadyLive,
        hasStarted: false,
        deadlineAtMs: initialDeadline,
        currentLevel: 1,
        currentLevelAttempts: 0,
        levelStartedAt: Date.now(),
        commandQueue: [],
        bugDraftSelection: null,
        completedSubmissions: [],
        pendingFinish: false,
        pendingTimedOut: false,
        finishedSummary: null,
      };
      updateAndSaveSession(newSession);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ROOM_CLOSED') {
        setViewingBoardRoom({
          roomCode: code,
          notice:
            'Waktu permainan di room ini sudah ditutup oleh Guru. Berikut papan peringkat akhirnya.',
        });
      } else {
        setJoinError(
          err instanceof ApiError ? err.message : 'Gagal bergabung ke room. Coba lagi.'
        );
      }
    } finally {
      setJoinLoading(false);
    }
  };

  const handleSyncRobotDraft = useCallback((queue: RobotCommand[], attempts: number) => {
    setSession((prev) => {
      if (!prev) return null;
      const next: PersistedStudentSession = {
        ...prev,
        commandQueue: queue,
        currentLevelAttempts: attempts,
      };
      saveActiveSession(next);
      return next;
    });
  }, []);

  const handleSyncBugDraft = useCallback(
    (selection: { blockId: string; fixId: string } | null, attempts: number) => {
      setSession((prev) => {
        if (!prev) return null;
        const next: PersistedStudentSession = {
          ...prev,
          bugDraftSelection: selection,
          currentLevelAttempts: attempts,
        };
        saveActiveSession(next);
        return next;
      });
    },
    []
  );

  const handleLevelComplete = useCallback(
    (submission: LevelSubmission) => {
      if (!session) return;
      const mergedSubs = [
        ...session.completedSubmissions.filter((s) => s.level !== submission.level),
        submission,
      ];

      if (session.currentLevel < 5) {
        const nextSession: PersistedStudentSession = {
          ...session,
          currentLevel: session.currentLevel + 1,
          currentLevelAttempts: 0,
          levelStartedAt: Date.now(),
          commandQueue: [],
          bugDraftSelection: null,
          completedSubmissions: mergedSubs,
        };
        updateAndSaveSession(nextSession);
      } else {
        const readyToFinish: PersistedStudentSession = {
          ...session,
          completedSubmissions: mergedSubs,
          pendingFinish: true,
          pendingTimedOut: false,
        };
        updateAndSaveSession(readyToFinish);
        void transmitFinalSubmissions(readyToFinish, false);
      }
    },
    [session, updateAndSaveSession, transmitFinalSubmissions]
  );

  const handleExitRoom = () => {
    updateAndSaveSession(null);
    setViewingBoardRoom(null);
    setFinishNetworkError(null);
    setStartTimerError(null);
    setLobbyRoomStarted(false);
    setLobbyJoinedCount(null);
  };

  // 1. Finished Game -> Live Leaderboard + Score Summary
  if (session?.finishedSummary) {
    return (
      <LeaderboardPanel
        roomCode={session.roomCode}
        participantId={session.participantId}
        localBreakdown={session.finishedSummary.breakdown}
        closedNotice={session.finishedSummary.closedNotice}
        timeoutNotice={session.finishedSummary.timeoutNotice}
        onBackToJoin={handleExitRoom}
      />
    );
  }

  // 2. Pending Final Submission Recovery Screen (Flaky Cellular Resilience)
  if (session?.pendingFinish) {
    return (
      <div className="w-full max-w-lg mx-auto workbench-panel p-5 space-y-4 text-center">
        <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded bg-telemetry text-white">
          ROOM {session.roomCode} | {session.completedSubmissions.length}/5 LEVEL TERCATAT
        </span>
        <h1 className="text-xl font-extrabold">
          {submittingFinish ? 'Mengirim Skor Akhir...' : 'Menunggu Koneksi Pengiriman Skor'}
        </h1>
        <p className="text-sm text-muted">
          Jawaban atas nama <strong>{session.name}</strong> sudah tersimpan aman di perangkat ini.
        </p>
        {finishNetworkError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-fault-soft border-2 border-fault text-fault-text text-sm font-semibold text-left"
          >
            {finishNetworkError}
          </div>
        )}
        <button
          type="button"
          disabled={submittingFinish}
          onClick={() => void transmitFinalSubmissions(session, Boolean(session.pendingTimedOut))}
          className="btn-signal w-full text-base"
        >
          {submittingFinish ? 'Menghubungi Server...' : 'Kirim Ulang Skor Sekarang'}
        </button>
      </div>
    );
  }

  // 3. Interactive Tutorial & Synchronized Lobby BEFORE Countdown Starts
  if (session && !session.hasStarted) {
    return (
      <GameBriefingTutorial
        roomCode={session.roomCode}
        className={session.className}
        studentName={session.name}
        gameType={session.gameType}
        timeLimitSec={session.timeLimitSec}
        syncStart={session.syncStart}
        roomGameStarted={lobbyRoomStarted}
        lobbyJoinedCount={lobbyJoinedCount}
        liveRemainingSec={remainingSec}
        starting={startingTimer}
        startError={startTimerError}
        onStartCountdown={() => void handleStartCountdown()}
        onExitRoom={handleExitRoom}
      />
    );
  }

  // 4. Active 5-Level Gameplay Arena with Live Admin Countdown Bar
  if (session) {
    const progressPct = Math.max(
      0,
      Math.min(100, (remainingSec / Math.max(1, session.timeLimitSec)) * 100)
    );
    const isCritical = remainingSec <= 15;
    const isWarning = !isCritical && remainingSec <= 60;

    return (
      <div className="space-y-4">
        <div className="w-full max-w-4xl mx-auto workbench-panel px-3.5 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span className="font-mono font-extrabold px-2 py-0.5 rounded bg-tray border border-edge">
                {session.roomCode}
              </span>
              <span className="font-bold">{session.className}</span>
              <span className="text-muted">|</span>
              <span className="font-semibold text-telemetry-text">{session.name}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div
                role="timer"
                aria-label="Sisa waktu permainan"
                className={`font-mono text-xs sm:text-sm font-extrabold px-3 py-1 rounded-md border-2 flex items-center gap-1.5 ${
                  isCritical
                    ? 'bg-fault-soft border-fault text-fault-text'
                    : isWarning
                    ? 'bg-surface border-signal text-ink'
                    : 'bg-telemetry-soft border-telemetry text-telemetry-text'
                }`}
              >
                <span>SISA WAKTU:</span>
                <span className="text-sm sm:text-base">{formatClockMMSS(remainingSec)}</span>
                {isCritical && <span>[SEGERA HABIS]</span>}
              </div>

              <div
                className="flex items-center gap-1"
                aria-label={`Progres Level ${session.currentLevel} dari 5`}
              >
                {[1, 2, 3, 4, 5].map((lv) => (
                  <span
                    key={lv}
                    className={`w-6 h-6 rounded font-mono text-xs font-extrabold flex items-center justify-center border ${
                      lv < session.currentLevel
                        ? 'bg-verified text-white border-verified'
                        : lv === session.currentLevel
                        ? 'bg-signal text-white border-[#7C2D12]'
                        : 'bg-tray text-muted border-edge'
                    }`}
                  >
                    {lv}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={handleExitRoom}
                className="text-xs font-bold underline text-muted hover:text-ink min-h-[44px] px-2 inline-flex items-center"
              >
                Ganti Room
              </button>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-tray overflow-hidden border border-edge/50">
            <div
              style={{ width: `${progressPct}%` }}
              className={`h-full transition-all duration-300 ${
                isCritical ? 'bg-fault' : isWarning ? 'bg-signal' : 'bg-telemetry'
              }`}
            />
          </div>
        </div>

        {session.gameType === 'bug_hunter' ? (
          <BugHunterGame
            currentLevel={session.currentLevel}
            initialSelection={session.bugDraftSelection ?? null}
            initialAttempts={session.currentLevelAttempts}
            levelStartedAt={session.levelStartedAt}
            onSyncDraft={handleSyncBugDraft}
            onLevelComplete={handleLevelComplete}
            isSubmittingFinal={submittingFinish}
          />
        ) : (
          <RobotGame
            currentLevel={session.currentLevel}
            initialQueue={session.commandQueue}
            initialAttempts={session.currentLevelAttempts}
            levelStartedAt={session.levelStartedAt}
            onSyncDraft={handleSyncRobotDraft}
            onLevelComplete={handleLevelComplete}
            isSubmittingFinal={submittingFinish}
          />
        )}
      </div>
    );
  }

  // 5. Direct Leaderboard View
  if (viewingBoardRoom) {
    return (
      <LeaderboardPanel
        roomCode={viewingBoardRoom.roomCode}
        participantId={viewingBoardRoom.participantId}
        closedNotice={viewingBoardRoom.notice}
        onBackToJoin={() => setViewingBoardRoom(null)}
      />
    );
  }

  // 6. Default Join Room Screen
  const cleanedRoomCode = roomInput.trim().toUpperCase();
  const alreadyDoneRecord = cleanedRoomCode ? getFinishedRooms()[cleanedRoomCode] : undefined;
  const syncTimedOut = Boolean(
    roomPreview && roomPreview.sync_start && roomPreview.game_started && roomPreview.remaining_ms <= 0
  );

  return (
    <div className="w-full max-w-md mx-auto space-y-4">
      <section className="workbench-panel p-5 sm:p-6 space-y-5">
        <div className="space-y-1.5">
          <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded bg-tray border border-edge inline-block">
            PELATIHAN LOGIKA & ALGORITMA RPL
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight">Masuk Room Kelas</h1>
          <p className="text-sm text-muted">
            Masukkan 5 karakter kode room dari Guru dan nama panggilan beserta nomor absenmu.
            Tersedia panduan latihan singkat sebelum waktu dimulai.
          </p>
        </div>

        {alreadyDoneRecord && (
          <div className="p-3.5 rounded-lg bg-verified-soft border-2 border-verified space-y-2">
            <p className="text-xs sm:text-sm font-bold text-verified-text">
              Perangkat ini sudah menyelesaikan Room {alreadyDoneRecord.roomCode} sebagai{' '}
              {alreadyDoneRecord.name} ({alreadyDoneRecord.score} poin).
            </p>
            <button
              type="button"
              onClick={() =>
                setViewingBoardRoom({
                  roomCode: alreadyDoneRecord.roomCode,
                  participantId: alreadyDoneRecord.participantId,
                })
              }
              className="btn-tactile w-full text-sm"
            >
              Buka Papan Peringkat Room {alreadyDoneRecord.roomCode}
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleJoinSubmit(e)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="room-code-input" className="block text-sm font-bold">
              Kode Room (5 Karakter)
            </label>
            <input
              id="room-code-input"
              type="text"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={10}
              value={roomInput}
              onChange={(e) => {
                setRoomInput(e.target.value.toUpperCase());
                setJoinError(null);
              }}
              placeholder="Contoh: RPL4K"
              className="input-workshop font-mono text-lg tracking-widest uppercase"
              required
            />

            {previewLoading && (
              <p className="text-xs font-mono text-muted" role="status">
                Memeriksa kode room...
              </p>
            )}
            {!previewLoading && roomPreview && (
              <div className="p-2.5 rounded-md bg-tray border border-edge text-xs space-y-1">
                <div className="flex items-center justify-between font-bold">
                  <span>{roomPreview.class_name}</span>
                  <span
                    className={`font-mono ${
                      roomPreview.status === 'OPEN' && !syncTimedOut
                        ? 'text-verified-text'
                        : 'text-fault-text'
                    }`}
                  >
                    [{syncTimedOut ? 'WAKTU HABIS' : roomStatusLabel(roomPreview.status)}]
                  </span>
                </div>
                <div className="text-muted flex flex-wrap items-center justify-between gap-1">
                  <span>
                    Misi: <strong>{gameTypeName(roomPreview.game_type)}</strong>
                  </span>
                  <span className="font-mono font-bold text-ink">
                    Waktu: {formatMinutesLabel(roomPreview.time_limit_sec || 300)}
                  </span>
                </div>
                {roomPreview.sync_start && (
                  <div className="font-mono text-[11px] font-semibold text-telemetry-text">
                    {roomPreview.game_started
                      ? syncTimedOut
                        ? 'Sesi kelas serentak telah selesai.'
                        : 'Mode Serentak: Kelas sudah dimulai (ikut sisa waktu bersama).'
                      : 'Mode Serentak: Menunggu aba-aba mulai dari Guru.'}
                  </div>
                )}
              </div>
            )}
            {!previewLoading && previewError && cleanedRoomCode.length >= 5 && (
              <p className="text-xs font-semibold text-fault-text">{previewError}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="student-name-input" className="block text-sm font-bold">
              Nama Panggilan & Nomor Absen
            </label>
            <input
              id="student-name-input"
              type="text"
              autoComplete="name"
              maxLength={30}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                setJoinError(null);
              }}
              placeholder="Contoh: Raka - 14"
              className="input-workshop"
              required
            />
            <p className="text-xs text-muted">
              Sertakan nomor absen agar namamu tidak bentrok dengan teman sekelas.
            </p>
          </div>

          {joinError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-fault-soft border-2 border-fault text-fault-text text-sm font-semibold"
            >
              {joinError}
            </div>
          )}

          <button
            type="submit"
            disabled={
              joinLoading ||
              (roomPreview !== null && (roomPreview.status !== 'OPEN' || syncTimedOut))
            }
            className="btn-signal w-full text-base"
          >
            {joinLoading ? 'Mendaftarkan Sesi...' : 'Lanjut ke Panduan Singkat'}
          </button>

          {roomPreview && (
            <button
              type="button"
              onClick={() => setViewingBoardRoom({ roomCode: roomPreview.code })}
              className="btn-tactile w-full text-sm"
            >
              Lihat Live Leaderboard {roomPreview.code}
            </button>
          )}
        </form>
      </section>
    </div>
  );
};
