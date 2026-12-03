import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ApiError,
  adminCreateRoom,
  adminDeleteParticipant,
  adminDeleteRoom,
  adminFetchParticipants,
  adminListRooms,
  adminStartRoom,
  adminUpdateRoomStatus,
  adminUpdateRoomTimer,
  adminVerifyKey,
  fetchLeaderboard,
} from '../lib/api';
import { getAdminPin, setAdminPin } from '../lib/storage';
import {
  AdminParticipantRow,
  AdminRoomSummary,
  GameType,
  LeaderboardRow,
  RoomStatus,
} from '../types';
import { formatClockMMSS, formatMinutesLabel } from './GameBriefingTutorial';
import { formatDuration, gameTypeName, roomStatusLabel } from './LeaderboardPanel';

const DURATION_PRESETS_MIN = [3, 5, 7, 10];

export const AdminPortal: React.FC = () => {
  const [adminKey, setAdminKeyState] = useState<string>(() => getAdminPin());
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [authLoading, setAuthLoading] = useState<boolean>(() => Boolean(getAdminPin()));
  const [authError, setAuthError] = useState<string | null>(null);

  const [rooms, setRooms] = useState<AdminRoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState<boolean>(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  const [classNameInput, setClassNameInput] = useState<string>('');
  const [selectedGameType, setSelectedGameType] = useState<GameType>('robot_path');
  const [durationMinutes, setDurationMinutes] = useState<number>(5);
  const [syncStartMode, setSyncStartMode] = useState<boolean>(true);
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'leaderboard' | 'participants'>('leaderboard');

  const [activeRoomMeta, setActiveRoomMeta] = useState<AdminRoomSummary | null>(null);
  const [top10, setTop10] = useState<LeaderboardRow[]>([]);
  const [participants, setParticipants] = useState<AdminParticipantRow[]>([]);
  const [monitorLoading, setMonitorLoading] = useState<boolean>(false);
  const [monitorError, setMonitorError] = useState<string | null>(null);

  const [lockOnSyncStart, setLockOnSyncStart] = useState<boolean>(false);
  const [startingSyncRoom, setStartingSyncRoom] = useState<boolean>(false);
  const [adminDeadlineMs, setAdminDeadlineMs] = useState<number | null>(null);
  const [adminRemainingSec, setAdminRemainingSec] = useState<number>(0);

  const [statusUpdating, setStatusUpdating] = useState<boolean>(false);
  const [timerUpdating, setTimerUpdating] = useState<boolean>(false);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const [kickingId, setKickingId] = useState<string | null>(null);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState<boolean>(false);
  const [deletingRoom, setDeletingRoom] = useState<boolean>(false);

  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);
  const [qrSvgMarkup, setQrSvgMarkup] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  useEffect(() => {
    if (!adminKey) {
      setAuthLoading(false);
      return;
    }
    let cancelled = false;
    setAuthLoading(true);
    adminVerifyKey(adminKey)
      .then(() => {
        if (!cancelled) {
          setAuthenticated(true);
          setAuthError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAdminPin('');
          setAdminKeyState('');
          setAuthenticated(false);
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [adminKey]);

  const loadRooms = useCallback(
    async (showSpinner = false) => {
      if (!adminKey) return;
      if (showSpinner) setRoomsLoading(true);
      try {
        const res = await adminListRooms(adminKey);
        setRooms(res.rooms);
        setRoomsError(null);
        setActiveRoomCode((prev) => prev ?? (res.rooms[0]?.code || null));
      } catch (err) {
        setRoomsError(err instanceof ApiError ? err.message : 'Gagal memuat daftar room.');
      } finally {
        if (showSpinner) setRoomsLoading(false);
      }
    },
    [adminKey]
  );

  useEffect(() => {
    if (authenticated) {
      void loadRooms(true);
    }
  }, [authenticated, loadRooms]);

  const loadActiveRoomDetails = useCallback(
    async (isInitial = false) => {
      if (!authenticated || !adminKey || !activeRoomCode) return;
      if (isInitial) setMonitorLoading(true);
      try {
        const [boardRes, partRes] = await Promise.all([
          fetchLeaderboard(activeRoomCode),
          adminFetchParticipants(adminKey, activeRoomCode),
        ]);
        setTop10(boardRes.top_10);
        setActiveRoomMeta(partRes.room);
        setParticipants(partRes.participants);
        setMonitorError(null);

        if (partRes.room.game_started && partRes.room.remaining_ms !== null) {
          setAdminDeadlineMs(Date.now() + partRes.room.remaining_ms);
          setAdminRemainingSec(Math.max(0, Math.ceil(partRes.room.remaining_ms / 1000)));
        } else {
          setAdminDeadlineMs(null);
          setAdminRemainingSec(partRes.room.time_limit_sec);
        }

        setRooms((prev) =>
          prev.map((r) => (r.code === partRes.room.code ? partRes.room : r))
        );
      } catch (err) {
        setMonitorError(
          err instanceof ApiError ? err.message : 'Gagal memuat data pemantauan kelas.'
        );
      } finally {
        if (isInitial) setMonitorLoading(false);
      }
    },
    [authenticated, adminKey, activeRoomCode]
  );

  useEffect(() => {
    if (!authenticated || !activeRoomCode) return;
    void loadActiveRoomDetails(true);

    const poll = () => {
      if (document.visibilityState === 'visible') {
        void loadActiveRoomDetails(false);
      }
    };
    const id = window.setInterval(poll, 5000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void loadActiveRoomDetails(false);
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [authenticated, activeRoomCode, loadActiveRoomDetails]);

  const joinUrl = activeRoomCode
    ? `${window.location.origin}/?room=${encodeURIComponent(activeRoomCode)}`
    : '';

  useEffect(() => {
    if (!joinUrl) {
      setQrSvgMarkup('');
      return;
    }
    QRCode.toString(joinUrl, {
      type: 'svg',
      margin: 1,
      width: 240,
      color: {
        dark: '#141B24',
        light: '#FFFFFF',
      },
    })
      .then((svg) => setQrSvgMarkup(svg))
      .catch(() => setQrSvgMarkup(''));
  }, [joinUrl]);

  useEffect(() => {
    setConfirmDeleteRoom(false);
    setConfirmKickId(null);
    setLockOnSyncStart(false);
    setAdminDeadlineMs(null);
  }, [activeRoomCode]);

  useEffect(() => {
    if (!activeRoomMeta?.game_started || !adminDeadlineMs) return;
    const tick = () => {
      setAdminRemainingSec(Math.max(0, Math.ceil((adminDeadlineMs - Date.now()) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [activeRoomMeta?.game_started, adminDeadlineMs]);

  useEffect(() => {
    if (!qrModalOpen && !confirmDeleteRoom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (qrModalOpen) setQrModalOpen(false);
        else if (confirmDeleteRoom) setConfirmDeleteRoom(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [qrModalOpen, confirmDeleteRoom]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) {
      setAuthError('Masukkan PIN Admin terlebih dahulu.');
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      await adminVerifyKey(cleaned);
      setAdminPin(cleaned);
      setAdminKeyState(cleaned);
      setAuthenticated(true);
      setPinInput('');
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Verifikasi PIN gagal.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    setAdminPin('');
    setAdminKeyState('');
    setAuthenticated(false);
    setRooms([]);
    setActiveRoomCode(null);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmed = classNameInput.trim();
    if (trimmed.length < 2) {
      setCreateError('Isi nama kelas minimal 2 karakter (contoh: SMPN 1 - 9A).');
      return;
    }
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 60) {
      setCreateError('Durasi waktu bermain harus antara 1 sampai 60 menit.');
      return;
    }
    setCreatingRoom(true);
    try {
      const created = await adminCreateRoom(
        adminKey,
        selectedGameType,
        trimmed,
        Math.round(durationMinutes * 60),
        syncStartMode
      );
      setClassNameInput('');
      setRooms((prev) => [created, ...prev]);
      setActiveRoomCode(created.code);
      setActiveRoomMeta(created);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Gagal membuat room.');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleForceStartRoom = async () => {
    if (!activeRoomCode || startingSyncRoom) return;
    setStartingSyncRoom(true);
    setMonitorError(null);
    try {
      const res = await adminStartRoom(adminKey, activeRoomCode, lockOnSyncStart);
      setAdminDeadlineMs(Date.now() + res.remaining_ms);
      setAdminRemainingSec(Math.max(0, Math.ceil(res.remaining_ms / 1000)));
      await loadActiveRoomDetails(false);
    } catch (err) {
      setMonitorError(
        err instanceof ApiError ? err.message : 'Gagal memulai permainan serentak.'
      );
    } finally {
      setStartingSyncRoom(false);
    }
  };

  const handleStatusChange = async (nextStatus: RoomStatus) => {
    if (!activeRoomCode || statusUpdating) return;
    setStatusUpdating(true);
    try {
      await adminUpdateRoomStatus(adminKey, activeRoomCode, nextStatus);
      await loadActiveRoomDetails(false);
    } catch (err) {
      setMonitorError(err instanceof ApiError ? err.message : 'Gagal mengubah status room.');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleTimerPresetChange = async (minutes: number) => {
    if (!activeRoomCode || timerUpdating) return;
    setTimerUpdating(true);
    try {
      await adminUpdateRoomTimer(adminKey, activeRoomCode, minutes * 60);
      await loadActiveRoomDetails(false);
    } catch (err) {
      setMonitorError(
        err instanceof ApiError ? err.message : 'Gagal mengubah durasi waktu room.'
      );
    } finally {
      setTimerUpdating(false);
    }
  };

  const handleKickParticipant = async (participantId: string) => {
    setKickingId(participantId);
    try {
      await adminDeleteParticipant(adminKey, participantId);
      setConfirmKickId(null);
      await loadActiveRoomDetails(false);
    } catch (err) {
      setMonitorError(err instanceof ApiError ? err.message : 'Gagal menghapus peserta.');
    } finally {
      setKickingId(null);
    }
  };

  const handleDeleteRoom = async () => {
    if (!activeRoomCode || deletingRoom) return;
    const targetCode = activeRoomCode;
    setDeletingRoom(true);
    try {
      await adminDeleteRoom(adminKey, targetCode);
      setConfirmDeleteRoom(false);
      setQrModalOpen(false);
      setMonitorError(null);

      const remaining = rooms.filter((r) => r.code !== targetCode);
      setRooms(remaining);
      const nextCode = remaining[0]?.code ?? null;
      setActiveRoomCode(nextCode);
      if (!nextCode) {
        setActiveRoomMeta(null);
        setTop10([]);
        setParticipants([]);
      }
    } catch (err) {
      setMonitorError(err instanceof ApiError ? err.message : 'Gagal menghapus room.');
    } finally {
      setDeletingRoom(false);
    }
  };

  const handleCopyJoinLink = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setQrModalOpen(true);
    }
  };

  if (authLoading) {
    return (
      <div className="w-full max-w-md mx-auto workbench-panel p-6 text-center" role="status">
        <p className="font-bold">Memverifikasi sesi Guru...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="w-full max-w-md mx-auto workbench-panel p-5 sm:p-6 space-y-5">
        <div className="space-y-1">
          <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded bg-tray border border-edge inline-block">
            PANEL KENDALI GURU / INSTRUKTUR
          </span>
          <h1 className="text-2xl font-extrabold">Masuk Panel Admin</h1>
          <p className="text-sm text-muted">
            Masukkan PIN Admin yang dikonfigurasi di server untuk membuat room kelas, mengatur
            waktu hitung mundur, dan memantau peringkat langsung.
          </p>
        </div>

        <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="admin-pin-input" className="block text-sm font-bold">
              PIN Admin (Header X-Admin-Key)
            </label>
            <input
              id="admin-pin-input"
              type="password"
              autoComplete="current-password"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setAuthError(null);
              }}
              placeholder="Masukkan PIN Admin"
              className="input-workshop font-mono"
              required
            />
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-fault-soft border-2 border-fault text-fault-text text-sm font-semibold"
            >
              {authError}
            </div>
          )}

          <button type="submit" className="btn-signal w-full text-base">
            Buka Panel Kendali Kelas
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full max-w-5xl mx-auto space-y-5">
      <div className="workbench-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold">Panel Kendali Kelas RPL</h1>
          <p className="text-xs text-muted">
            Buat room per kelas, atur durasi hitung mundur siswa, tampilkan QR Code, atau kelola
            peserta.
          </p>
        </div>
        <button type="button" onClick={handleLogout} className="btn-tactile text-xs sm:text-sm">
          Keluar Sesi Guru
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Create Room + Room Selector List */}
        <div className="lg:col-span-5 space-y-5">
          <section className="workbench-panel p-4 sm:p-5 space-y-4" aria-label="Buat Room Kelas Baru">
            <h2 className="text-base font-extrabold">Buat Room Kelas Baru</h2>
            <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-3.5" noValidate>
              <div className="space-y-1.5">
                <label htmlFor="class-name-input" className="block text-xs font-bold">
                  Nama Sekolah / Kelas
                </label>
                <input
                  id="class-name-input"
                  type="text"
                  maxLength={80}
                  value={classNameInput}
                  onChange={(e) => {
                    setClassNameInput(e.target.value);
                    setCreateError(null);
                  }}
                  placeholder="Contoh: SMPN 1 - Kelas 9A"
                  className="input-workshop text-sm"
                  required
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold mb-1">Pilih Modul Permainan</legend>
                <label
                  className={`flex items-start gap-2.5 p-3 rounded-lg border-2 cursor-pointer ${
                    selectedGameType === 'robot_path'
                      ? 'border-telemetry bg-telemetry-soft'
                      : 'border-edge bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="game_type"
                    value="robot_path"
                    checked={selectedGameType === 'robot_path'}
                    onChange={() => setSelectedGameType('robot_path')}
                    className="mt-1 w-4 h-4"
                  />
                  <div className="text-xs sm:text-sm">
                    <div className="font-extrabold">Arahkan si Robot (Grid 5x5)</div>
                    <div className="text-muted text-xs">
                      Termasuk demo latihan 3x3 interaktif di awal sebelum waktu mulai.
                    </div>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3 rounded-lg border-2 cursor-pointer ${
                    selectedGameType === 'bug_hunter'
                      ? 'border-telemetry bg-telemetry-soft'
                      : 'border-edge bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="game_type"
                    value="bug_hunter"
                    checked={selectedGameType === 'bug_hunter'}
                    onChange={() => setSelectedGameType('bug_hunter')}
                    className="mt-1 w-4 h-4"
                  />
                  <div className="text-xs sm:text-sm">
                    <div className="font-extrabold">Detektif Bug: Kantin Error</div>
                    <div className="text-muted text-xs">
                      Menganalisis dan memperbaiki 5 kasus salah logika JIKA/MAKA di kasir kantin.
                    </div>
                  </div>
                </label>
              </fieldset>

              {/* Countdown Duration Selector */}
              <div className="space-y-2">
                <label htmlFor="duration-minutes-input" className="block text-xs font-bold">
                  Waktu Hitung Mundur Siswa (Menit)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {DURATION_PRESETS_MIN.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDurationMinutes(m)}
                      className={`min-h-[44px] rounded-md border-2 font-mono text-xs font-extrabold transition-colors ${
                        durationMinutes === m
                          ? 'bg-telemetry text-white border-frame'
                          : 'bg-surface text-ink border-edge hover:bg-tray'
                      }`}
                    >
                      {m} Menit
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="duration-minutes-input"
                    type="number"
                    min={1}
                    max={60}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="input-workshop font-mono text-sm"
                  />
                  <span className="text-xs text-muted shrink-0 font-semibold">
                    menit durasi bermain
                  </span>
                </div>
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-bold mb-1">Aturan Waktu Mulai</legend>
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border-2 cursor-pointer ${
                    syncStartMode
                      ? 'border-telemetry bg-telemetry-soft'
                      : 'border-edge bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="sync_start"
                    checked={syncStartMode}
                    onChange={() => setSyncStartMode(true)}
                    className="mt-1 w-4 h-4"
                  />
                  <div className="text-xs">
                    <div className="font-extrabold">Mulai Serentak oleh Guru (Disarankan)</div>
                    <div className="text-muted">
                      Semua siswa menunggu di lobi tutorial, lalu mulai bersamaan saat Guru menekan
                      tombol mulai.
                    </div>
                  </div>
                </label>
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border-2 cursor-pointer ${
                    !syncStartMode
                      ? 'border-telemetry bg-telemetry-soft'
                      : 'border-edge bg-surface'
                  }`}
                >
                  <input
                    type="radio"
                    name="sync_start"
                    checked={!syncStartMode}
                    onChange={() => setSyncStartMode(false)}
                    className="mt-1 w-4 h-4"
                  />
                  <div className="text-xs">
                    <div className="font-extrabold">Mulai Mandiri per Siswa</div>
                    <div className="text-muted">
                      Waktu hitung mundur berjalan masing-masing segera setelah siswa selesai baca
                      tutorial.
                    </div>
                  </div>
                </label>
              </fieldset>

              {createError && (
                <div
                  role="alert"
                  className="p-2.5 rounded bg-fault-soft border border-fault text-fault-text text-xs font-semibold"
                >
                  {createError}
                </div>
              )}

              <button
                type="submit"
                disabled={creatingRoom}
                className="btn-signal w-full text-sm sm:text-base"
              >
                {creatingRoom ? 'Membuat Kode Room...' : 'Buat Room Kelas'}
              </button>
            </form>
          </section>

          {/* Existing Rooms List */}
          <section className="workbench-panel p-4 sm:p-5 space-y-3" aria-label="Daftar Room Kelas">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">Daftar Room ({rooms.length})</h2>
              <button
                type="button"
                onClick={() => void loadRooms(true)}
                className="text-xs font-bold underline text-muted hover:text-ink min-h-[44px] px-2.5 inline-flex items-center"
              >
                Segarkan
              </button>
            </div>

            {roomsLoading && rooms.length === 0 ? (
              <p className="text-sm text-muted py-4 text-center" role="status">
                Memuat daftar room yang pernah dibuat...
              </p>
            ) : roomsError ? (
              <div className="p-3 rounded bg-fault-soft border border-fault text-fault-text text-xs space-y-2">
                <p className="font-bold">{roomsError}</p>
                <button
                  type="button"
                  onClick={() => void loadRooms(true)}
                  className="btn-tactile text-xs"
                >
                  Muat Ulang Daftar
                </button>
              </div>
            ) : rooms.length === 0 ? (
              <div className="p-5 rounded-lg bg-tray border-2 border-dashed border-edge text-center text-xs sm:text-sm text-muted">
                Belum ada room kelas. Buat room pertama Anda pada formulir di atas untuk mendapatkan
                kode 5 karakter dan QR Code.
              </div>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {rooms.map((rm) => {
                  const isSelected = rm.code === activeRoomCode;
                  return (
                    <button
                      key={rm.id}
                      type="button"
                      onClick={() => setActiveRoomCode(rm.code)}
                      className={`w-full text-left p-3 rounded-lg border-2 transition-colors min-h-[56px] ${
                        isSelected
                          ? 'border-telemetry bg-telemetry-soft'
                          : 'border-edge bg-surface hover:bg-tray'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-extrabold">{rm.code}</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-tray border border-edge/60">
                            {formatMinutesLabel(rm.time_limit_sec || 300)}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                              rm.status === 'OPEN'
                                ? 'bg-verified-soft text-verified-text'
                                : rm.status === 'LOCKED'
                                ? 'bg-tray text-ink'
                                : 'bg-fault-soft text-fault-text'
                            }`}
                          >
                            {roomStatusLabel(rm.status)}
                          </span>
                        </div>
                      </div>
                      <div className="font-bold text-sm mt-0.5 truncate">{rm.class_name}</div>
                      <div className="text-xs text-muted flex items-center justify-between mt-1">
                        <span>
                          {rm.game_type === 'bug_hunter' ? 'Detektif Bug' : 'Robot 5x5'} |{' '}
                          {rm.sync_start
                            ? rm.game_started
                              ? 'Serentak (Mulai)'
                              : 'Serentak (Lobi)'
                            : 'Mandiri'}
                        </span>
                        <span className="font-mono">
                          {rm.finished_count}/{rm.joined_count} selesai
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Active Room Live Monitor */}
        <section
          aria-label="Monitor Room Aktif"
          className="lg:col-span-7 workbench-panel p-4 sm:p-5 space-y-4"
        >
          {!activeRoomCode ? (
            <div className="py-12 text-center space-y-2 text-muted">
              <p className="font-bold text-base text-ink">Belum Ada Room yang Dipilih</p>
              <p className="text-sm">
                Pilih salah satu room di daftar sebelah kiri atau buat room kelas baru untuk mulai
                memantau.
              </p>
            </div>
          ) : monitorLoading && !activeRoomMeta ? (
            <div className="py-12 text-center" role="status">
              <p className="font-bold">Memuat data pemantauan room {activeRoomCode}...</p>
            </div>
          ) : activeRoomMeta ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b-2 border-edge/40">
                <div>
                  <div className="text-xs font-bold text-muted">KODE ROOM SISWA</div>
                  <div className="font-mono text-3xl sm:text-4xl font-extrabold tracking-wider text-telemetry-text">
                    {activeRoomMeta.code}
                  </div>
                  <div className="font-bold text-base mt-0.5">{activeRoomMeta.class_name}</div>
                  <div className="text-xs text-muted">
                    {gameTypeName(activeRoomMeta.game_type)} | Durasi Hitung Mundur:{' '}
                    <strong>{formatMinutesLabel(activeRoomMeta.time_limit_sec || 300)}</strong>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setQrModalOpen(true)}
                    className="btn-tactile text-xs sm:text-sm"
                  >
                    Tampilkan QR Code
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyJoinLink()}
                    className="btn-tactile text-xs sm:text-sm"
                  >
                    {copiedLink ? 'Tautan Tersalin!' : 'Salin Tautan Siswa'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRoom((v) => !v)}
                    aria-expanded={confirmDeleteRoom}
                    className="min-h-[48px] px-3.5 py-2 rounded-lg border-2 border-b-4 border-fault text-fault-text hover:bg-fault-soft font-bold text-xs sm:text-sm transition-colors"
                  >
                    Hapus Room
                  </button>
                </div>
              </div>

              {confirmDeleteRoom && (
                <div
                  role="alertdialog"
                  aria-label="Konfirmasi Hapus Room"
                  className="p-4 rounded-lg bg-fault-soft border-2 border-fault space-y-3"
                >
                  <div className="space-y-1">
                    <p className="font-extrabold text-sm text-fault-text">
                      Hapus permanen Room {activeRoomMeta.code} ({activeRoomMeta.class_name})?
                    </p>
                    <p className="text-xs text-ink font-medium">
                      Seluruh data di room ini ({activeRoomMeta.joined_count} peserta terdaftar dan{' '}
                      {activeRoomMeta.finished_count} skor selesai) akan ikut terhapus dan tidak
                      dapat dikembalikan.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={deletingRoom}
                      onClick={() => void handleDeleteRoom()}
                      className="min-h-[44px] px-4 py-2 rounded-md bg-fault text-white font-bold text-xs sm:text-sm"
                    >
                      {deletingRoom ? 'Menghapus Room...' : 'Ya, Hapus Permanen'}
                    </button>
                    <button
                      type="button"
                      disabled={deletingRoom}
                      onClick={() => setConfirmDeleteRoom(false)}
                      className="min-h-[44px] px-4 py-2 rounded-md border-2 border-edge bg-surface text-ink font-bold text-xs sm:text-sm"
                    >
                      Batal (Esc)
                    </button>
                  </div>
                </div>
              )}

              {/* Synchronized Classroom Force-Start / Live Class Clock */}
              <div
                className={`p-3.5 rounded-lg border-2 space-y-2.5 ${
                  activeRoomMeta.game_started
                    ? 'bg-verified-soft border-verified'
                    : 'bg-telemetry-soft border-telemetry'
                }`}
              >
                {activeRoomMeta.game_started ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-extrabold text-verified-text">
                        PERMAINAN SERENTAK SEDANG BERJALAN
                      </div>
                      <p className="text-xs text-ink">
                        Seluruh siswa memiliki batas waktu selesai yang seragam di server.
                      </p>
                    </div>
                    <div className="font-mono text-lg sm:text-xl font-extrabold px-3 py-1.5 rounded-md bg-surface border-2 border-verified text-verified-text">
                      {adminRemainingSec > 0
                        ? `SISA ${formatClockMMSS(adminRemainingSec)}`
                        : 'WAKTU HABIS (00:00)'}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-extrabold text-telemetry-text">
                          {activeRoomMeta.sync_start
                            ? 'LOBI SERENTAK (MENUNGGU ABA-ABA GURU)'
                            : 'MODE MANDIRI (BISA DIPAKSA SERENTAK)'}
                        </div>
                        <p className="text-xs text-ink mt-0.5">
                          {activeRoomMeta.joined_count} peserta sudah masuk room (
                          {participants.filter((p) => p.status === 'TUTORIAL').length} sedang di
                          lobi tutorial).
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-surface border border-edge">
                        Durasi: {formatMinutesLabel(activeRoomMeta.time_limit_sec)}
                      </span>
                    </div>

                    <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={lockOnSyncStart}
                        onChange={(e) => setLockOnSyncStart(e.target.checked)}
                        className="w-4 h-4"
                      />
                      <span>
                        Sekaligus kunci pendaftar baru (LOCKED) begitu permainan dimulai
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={startingSyncRoom || activeRoomMeta.status === 'CLOSED'}
                      onClick={() => void handleForceStartRoom()}
                      className="btn-signal w-full text-sm sm:text-base"
                    >
                      {startingSyncRoom
                        ? 'Memulai Kelas Serentak...'
                        : `Mulai Permainan Serentak Sekarang (${activeRoomMeta.joined_count} Peserta)`}
                    </button>
                  </>
                )}
              </div>

              {/* Room Status + Timer Adjuster */}
              <div className="p-3 rounded-lg bg-tray border-2 border-edge space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>STATUS AKSES ROOM:</span>
                    <span className="font-mono">{roomStatusLabel(activeRoomMeta.status)}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={statusUpdating || activeRoomMeta.status === 'OPEN'}
                      onClick={() => void handleStatusChange('OPEN')}
                      className={`min-h-[44px] px-3 py-2 rounded-md border-2 font-bold text-xs transition-colors ${
                        activeRoomMeta.status === 'OPEN'
                          ? 'bg-verified text-white border-verified'
                          : 'bg-surface text-ink border-edge hover:bg-verified-soft'
                      }`}
                    >
                      OPEN (Buka Penuh)
                    </button>
                    <button
                      type="button"
                      disabled={statusUpdating || activeRoomMeta.status === 'LOCKED'}
                      onClick={() => void handleStatusChange('LOCKED')}
                      className={`min-h-[44px] px-3 py-2 rounded-md border-2 font-bold text-xs transition-colors ${
                        activeRoomMeta.status === 'LOCKED'
                          ? 'bg-telemetry text-white border-frame'
                          : 'bg-surface text-ink border-edge hover:bg-telemetry-soft'
                      }`}
                    >
                      LOCKED (Kunci Masuk)
                    </button>
                    <button
                      type="button"
                      disabled={statusUpdating || activeRoomMeta.status === 'CLOSED'}
                      onClick={() => void handleStatusChange('CLOSED')}
                      className={`min-h-[44px] px-3 py-2 rounded-md border-2 font-bold text-xs transition-colors ${
                        activeRoomMeta.status === 'CLOSED'
                          ? 'bg-fault text-white border-fault'
                          : 'bg-surface text-ink border-edge hover:bg-fault-soft'
                      }`}
                    >
                      CLOSED (Tutup Semua)
                    </button>
                  </div>
                </div>

                <div className="pt-2 border-t border-edge/40 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold">
                    UBAH DURASI HITUNG MUNDUR ({formatMinutesLabel(activeRoomMeta.time_limit_sec)}):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {DURATION_PRESETS_MIN.map((m) => {
                      const active = activeRoomMeta.time_limit_sec === m * 60;
                      return (
                        <button
                          key={m}
                          type="button"
                          disabled={timerUpdating || active}
                          onClick={() => void handleTimerPresetChange(m)}
                          className={`min-h-[44px] px-2.5 py-1 rounded border-2 font-mono text-xs font-bold ${
                            active
                              ? 'bg-telemetry text-white border-frame'
                              : 'bg-surface text-ink border-edge hover:bg-canvas'
                          }`}
                        >
                          {m}m
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {monitorError && (
                <div
                  role="alert"
                  className="p-3 rounded bg-fault-soft border border-fault text-fault-text text-xs font-semibold flex items-center justify-between"
                >
                  <span>{monitorError}</span>
                  <button
                    type="button"
                    onClick={() => void loadActiveRoomDetails(false)}
                    className="underline font-bold px-2.5 py-1 min-h-[44px] inline-flex items-center"
                  >
                    Muat ulang
                  </button>
                </div>
              )}

              <div className="flex gap-2 border-b-2 border-edge/40 pb-2" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'leaderboard'}
                  onClick={() => setActiveTab('leaderboard')}
                  className={`min-h-[44px] px-3.5 py-2 rounded-md font-bold text-xs sm:text-sm border-2 ${
                    activeTab === 'leaderboard'
                      ? 'bg-telemetry text-white border-frame'
                      : 'bg-tray text-ink border-edge'
                  }`}
                >
                  Top 10 Kelas ({activeRoomMeta.finished_count} Selesai)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'participants'}
                  onClick={() => setActiveTab('participants')}
                  className={`min-h-[44px] px-3.5 py-2 rounded-md font-bold text-xs sm:text-sm border-2 ${
                    activeTab === 'participants'
                      ? 'bg-telemetry text-white border-frame'
                      : 'bg-tray text-ink border-edge'
                  }`}
                >
                  Semua Peserta & Moderasi ({participants.length})
                </button>
              </div>

              {activeTab === 'leaderboard' ? (
                top10.length === 0 ? (
                  <div className="p-6 rounded-lg bg-tray border-2 border-dashed border-edge text-center space-y-1">
                    <p className="font-bold text-sm">Belum ada skor yang masuk di Top 10.</p>
                    <p className="text-xs text-muted">
                      Bagikan kode <strong>{activeRoomMeta.code}</strong> ke siswa. Saat siswa
                      menyelesaikan permainan, peringkatnya muncul otomatis di sini.
                    </p>
                  </div>
                ) : (
                  <ol className="space-y-2">
                    {top10.map((row) => (
                      <li
                        key={`${row.rank}-${row.name}`}
                        className="p-3 rounded-lg border-2 border-edge bg-surface flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded font-mono text-xs font-extrabold flex items-center justify-center shrink-0 border ${
                              row.rank === 1
                                ? 'bg-signal text-white border-[#7C2D12]'
                                : 'bg-tray text-ink border-edge'
                            }`}
                          >
                            #{row.rank}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-sm truncate">{row.name}</div>
                            <div className="font-mono text-xs text-muted">
                              Level: {row.completed_levels}/5 | Durasi:{' '}
                              {formatDuration(row.duration_ms)}
                            </div>
                          </div>
                        </div>
                        <div className="font-mono text-base font-extrabold shrink-0">
                          {row.score} poin
                        </div>
                      </li>
                    ))}
                  </ol>
                )
              ) : participants.length === 0 ? (
                <div className="p-6 rounded-lg bg-tray border-2 border-dashed border-edge text-center space-y-1">
                  <p className="font-bold text-sm">Belum ada siswa yang bergabung ke room ini.</p>
                  <p className="text-xs text-muted">
                    Minta siswa membuka tautan QR atau mengetik kode{' '}
                    <strong>{activeRoomMeta.code}</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[440px] overflow-y-auto pr-1">
                  {participants.map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg border-2 border-edge bg-surface flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm">{p.name}</span>
                          <span
                            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                              p.status === 'FINISHED'
                                ? 'bg-verified-soft text-verified-text'
                                : p.status === 'PLAYING'
                                ? 'bg-telemetry-soft text-telemetry-text'
                                : 'bg-tray text-muted'
                            }`}
                          >
                            {p.status === 'FINISHED'
                              ? `SELESAI (#${p.rank ?? '-'} | ${p.completed_levels}/5)`
                              : p.status === 'PLAYING'
                              ? 'SEDANG BERMAIN'
                              : 'DI TUTORIAL'}
                          </span>
                        </div>
                        <div className="font-mono text-xs text-muted mt-0.5">
                          {p.status === 'FINISHED'
                            ? `Skor: ${p.score} poin | Waktu: ${formatDuration(p.duration_ms)}`
                            : p.status === 'PLAYING'
                            ? 'Waktu hitung mundur sedang berjalan'
                            : 'Sedang membaca panduan latihan awal'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {confirmKickId === p.id ? (
                          <>
                            <button
                              type="button"
                              disabled={kickingId === p.id}
                              onClick={() => void handleKickParticipant(p.id)}
                              className="min-h-[44px] px-3 py-1.5 rounded-md bg-fault text-white font-bold text-xs"
                            >
                              {kickingId === p.id ? 'Menghapus...' : 'Ya, Hapus'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmKickId(null)}
                              className="min-h-[44px] px-3 py-1.5 rounded-md border border-edge bg-tray font-bold text-xs"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmKickId(p.id)}
                            className="min-h-[44px] px-3 py-1.5 rounded-md border-2 border-fault text-fault-text hover:bg-fault-soft font-bold text-xs"
                          >
                            Hapus (Kick)
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </section>
      </div>

      {qrModalOpen && activeRoomMeta && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="qr-dialog-title"
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            className="workbench-panel max-w-sm w-full p-5 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <span className="font-mono text-xs font-bold text-muted">
                {activeRoomMeta.class_name} ({formatMinutesLabel(activeRoomMeta.time_limit_sec)})
              </span>
              <h2 id="qr-dialog-title" className="text-xl font-extrabold">
                Scan Masuk Room {activeRoomMeta.code}
              </h2>
            </div>

            <div className="mx-auto w-60 h-60 p-3 bg-white rounded-lg border-2 border-frame flex items-center justify-center">
              {qrSvgMarkup ? (
                <div
                  className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                  dangerouslySetInnerHTML={{ __html: qrSvgMarkup }}
                />
              ) : (
                <p className="text-xs text-black font-mono">Menyiapkan QR Code...</p>
              )}
            </div>

            <div className="p-2.5 rounded bg-tray border border-edge font-mono text-xs break-all select-all">
              {joinUrl}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-tactile text-sm"
              >
                Cetak QR
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="btn-signal text-sm"
              >
                Tutup (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
