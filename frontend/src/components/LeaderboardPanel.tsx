import React, { useCallback, useEffect, useState } from 'react';
import { ApiError, fetchLeaderboard } from '../lib/api';
import { LeaderboardResponse, VerifiedLevelScore } from '../types';
import { formatMinutesLabel } from './GameBriefingTutorial';

interface LeaderboardPanelProps {
  roomCode: string;
  participantId?: string;
  localBreakdown?: VerifiedLevelScore[];
  closedNotice?: string;
  timeoutNotice?: string;
  onBackToJoin?: () => void;
}

export function formatDuration(ms: number): string {
  if (!ms || ms <= 0) return '0.0d';
  const totalSec = ms / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(1)}d`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.floor(totalSec % 60);
  return `${mins}m ${remSec}d`;
}

export function gameTypeName(gt: string): string {
  return gt === 'bug_hunter' ? 'Detektif Bug: Kantin Error' : 'Arahkan si Robot';
}

export function roomStatusLabel(st: string): string {
  if (st === 'OPEN') return 'BUKA';
  if (st === 'LOCKED') return 'DIKUNCI BARU';
  return 'DITUTUP';
}

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  roomCode,
  participantId,
  localBreakdown,
  closedNotice,
  timeoutNotice,
  onBackToJoin,
}) => {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const loadBoard = useCallback(
    async (isInitial = false) => {
      if (isInitial) setLoading(true);
      try {
        const res = await fetchLeaderboard(roomCode, participantId);
        setData(res);
        setErrorMsg(null);
        const now = new Date();
        setLastSyncedAt(
          now.toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : 'Gagal memuat papan peringkat. Periksa jaringan seluler Anda.';
        setErrorMsg(msg);
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [roomCode, participantId]
  );

  useEffect(() => {
    void loadBoard(true);

    const poll = () => {
      if (document.visibilityState === 'visible') {
        void loadBoard(false);
      }
    };

    const intervalId = window.setInterval(poll, 5000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadBoard(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadBoard]);

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">
      {closedNotice && (
        <div
          role="alert"
          className="workbench-panel p-4 border-fault bg-fault-soft text-fault-text font-semibold text-sm"
        >
          <span className="font-mono font-extrabold mr-2">[ROOM DITUTUP]</span>
          {closedNotice}
        </div>
      )}

      {timeoutNotice && !closedNotice && (
        <div
          role="status"
          className="workbench-panel p-4 border-telemetry bg-telemetry-soft text-ink font-semibold text-sm"
        >
          <span className="font-mono font-extrabold text-telemetry-text mr-2">
            [WAKTU HITUNG MUNDUR HABIS]
          </span>
          {timeoutNotice}
        </div>
      )}

      {/* Room Summary Header */}
      <section className="workbench-panel p-4 sm:p-5">
        {loading && !data ? (
          <div className="py-6 text-center space-y-2" role="status" aria-live="polite">
            <p className="font-bold text-base">Memuat papan peringkat kelas...</p>
            <p className="text-xs text-muted">Menghubungi server untuk room {roomCode}.</p>
          </div>
        ) : errorMsg && !data ? (
          <div className="py-5 text-center space-y-3" role="alert">
            <p className="font-bold text-fault-text">{errorMsg}</p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button type="button" onClick={() => void loadBoard(true)} className="btn-signal">
                Muat Ulang Peringkat
              </button>
              {onBackToJoin && (
                <button type="button" onClick={onBackToJoin} className="btn-tactile">
                  Kembali ke Beranda
                </button>
              )}
            </div>
          </div>
        ) : data ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b-2 border-edge/40">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-extrabold px-2.5 py-1 rounded bg-telemetry text-white">
                    ROOM {data.room_code}
                  </span>
                  <span
                    className={`font-mono text-xs font-extrabold px-2.5 py-1 rounded border ${
                      data.room_status === 'OPEN'
                        ? 'bg-verified-soft text-verified-text border-verified'
                        : data.room_status === 'LOCKED'
                        ? 'bg-tray text-ink border-edge'
                        : 'bg-fault-soft text-fault-text border-fault'
                    }`}
                  >
                    STATUS: {roomStatusLabel(data.room_status)}
                  </span>
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-tray border border-edge">
                    DURASI: {formatMinutesLabel(data.time_limit_sec || 300)}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold mt-2">{data.class_name}</h1>
                <p className="text-xs sm:text-sm text-muted font-medium">
                  Permainan: {gameTypeName(data.game_type)}
                </p>
              </div>

              <div className="text-left sm:text-right font-mono text-xs text-muted space-y-1">
                <div>
                  Selesai: <strong className="text-ink">{data.finished_count}</strong> dari{' '}
                  <strong className="text-ink">{data.joined_count}</strong> peserta
                </div>
                {lastSyncedAt && <div>Update: {lastSyncedAt} (tiap 5d)</div>}
              </div>
            </div>

            {errorMsg && (
              <div
                role="status"
                className="p-2.5 rounded bg-fault-soft border border-fault text-fault-text text-xs font-semibold flex items-center justify-between gap-2"
              >
                <span>Sinkronisasi tertunda: {errorMsg}</span>
                <button
                  type="button"
                  onClick={() => void loadBoard(false)}
                  className="underline font-bold px-2.5 py-1 min-h-[44px] inline-flex items-center"
                >
                  Coba lagi
                </button>
              </div>
            )}

            {/* Personal Rank Highlight Card (even if outside Top 10) */}
            {data.my_entry && (
              <div className="p-4 rounded-lg border-2 border-telemetry bg-telemetry-soft space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-extrabold text-telemetry-text">
                    HASIL PRIBADI ANDA
                  </span>
                  <span className="font-mono text-xs font-bold text-muted">
                    {data.my_entry.name} ({data.my_entry.completed_levels}/5 Level)
                  </span>
                </div>
                {data.my_entry.finished ? (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="p-2.5 rounded bg-surface border border-edge">
                      <div className="text-[11px] text-muted font-semibold">Peringkat</div>
                      <div className="font-mono text-xl font-extrabold text-telemetry-text">
                        #{data.my_entry.rank ?? '-'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-surface border border-edge">
                      <div className="text-[11px] text-muted font-semibold">Skor Akhir</div>
                      <div className="font-mono text-xl font-extrabold text-ink">
                        {data.my_entry.score}
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-surface border border-edge">
                      <div className="text-[11px] text-muted font-semibold">Total Waktu</div>
                      <div className="font-mono text-base sm:text-xl font-extrabold text-ink">
                        {formatDuration(data.my_entry.duration_ms)}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm font-semibold text-ink">
                    Skor belum tercatat karena sesi permainan belum diselesaikan sebelum room ditutup.
                  </p>
                )}
              </div>
            )}

            {/* Optional Per-Level Score Breakdown from Finish Response */}
            {localBreakdown && localBreakdown.length > 0 && (
              <details className="rounded-lg border-2 border-edge bg-tray p-3">
                <summary className="cursor-pointer font-bold text-sm min-h-[44px] flex items-center justify-between">
                  <span>Lihat Rincian Skor Level Anda ({localBreakdown.length} Level)</span>
                  <span className="font-mono text-xs text-muted">[Buka/Tutup]</span>
                </summary>
                <div className="mt-3 space-y-1.5 text-xs font-mono">
                  {localBreakdown.map((item) => (
                    <div
                      key={item.level}
                      className="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-surface border border-edge/60"
                    >
                      <span className="font-bold">Level {item.level}</span>
                      <span className="text-muted">
                        Dasar {item.base_points} + Cepat {item.speed_bonus} - Salah{' '}
                        {item.penalty_points}
                      </span>
                      <span className="font-extrabold text-ink">{item.final_score} poin</span>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* Top 10 Class Leaderboard */}
            <div className="space-y-2.5">
              <h2 className="text-base font-extrabold">Top 10 Peringkat Kelas</h2>

              {data.top_10.length === 0 ? (
                <div className="p-6 rounded-lg bg-tray border-2 border-dashed border-edge text-center space-y-1">
                  <p className="font-bold text-sm text-ink">
                    Belum ada peserta yang menyelesaikan permainan.
                  </p>
                  <p className="text-xs text-muted">
                    Daftar ini otomatis diperbarui setiap 5 detik begitu ada skor masuk.
                  </p>
                </div>
              ) : (
                <ol className="space-y-2">
                  {data.top_10.map((row) => (
                    <li
                      key={`${row.rank}-${row.name}`}
                      className={`p-3 rounded-lg border-2 flex items-center justify-between gap-3 ${
                        row.is_me
                          ? 'border-telemetry bg-telemetry-soft'
                          : row.rank === 1
                          ? 'border-signal bg-surface'
                          : 'border-edge bg-surface'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-md font-mono text-sm font-extrabold flex items-center justify-center shrink-0 border-2 ${
                            row.rank === 1
                              ? 'bg-signal text-white border-[#7C2D12]'
                              : row.rank <= 3
                              ? 'bg-telemetry text-white border-frame'
                              : 'bg-tray text-ink border-edge'
                          }`}
                        >
                          #{row.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="font-bold text-sm sm:text-base truncate">
                            {row.name}{' '}
                            {row.is_me && (
                              <span className="font-mono text-xs text-telemetry-text">(Anda)</span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-muted">
                            Level: {row.completed_levels}/5 | Waktu: {formatDuration(row.duration_ms)}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono text-lg font-extrabold text-ink">
                          {row.score}
                        </div>
                        <div className="font-mono text-[11px] text-muted">poin</div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {onBackToJoin && (
              <div className="pt-2 flex justify-end">
                <button type="button" onClick={onBackToJoin} className="btn-tactile text-sm">
                  Masuk ke Room Kelas Lain
                </button>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
};
