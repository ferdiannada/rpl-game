import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Direction, GameType } from '../types';

interface GameBriefingTutorialProps {
  roomCode: string;
  className: string;
  studentName: string;
  gameType: GameType;
  timeLimitSec: number;
  syncStart: boolean;
  roomGameStarted: boolean;
  lobbyJoinedCount: number | null;
  liveRemainingSec: number;
  starting: boolean;
  startError: string | null;
  onStartCountdown: () => void;
  onExitRoom: () => void;
}

export function formatMinutesLabel(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (rem === 0) return `${mins} Menit`;
  return `${mins}m ${rem}d`;
}

export function formatClockMMSS(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface MiniPose {
  x: number;
  y: number;
  dir: Direction;
  headingDeg: number;
  bumped: boolean;
  caption: string;
}

const INITIAL_DEMO_POSE: MiniPose = {
  x: 0,
  y: 2,
  dir: 'N',
  headingDeg: 0,
  bumped: false,
  caption: 'Posisi awal di A3 menghadap Atas. Petak A2 di depan terhalang balok!',
};

function rotateDirLeft(d: Direction): Direction {
  if (d === 'N') return 'W';
  if (d === 'W') return 'S';
  if (d === 'S') return 'E';
  return 'N';
}

function rotateDirRight(d: Direction): Direction {
  if (d === 'N') return 'E';
  if (d === 'E') return 'S';
  if (d === 'S') return 'W';
  return 'N';
}

export const GameBriefingTutorial: React.FC<GameBriefingTutorialProps> = ({
  roomCode,
  className,
  studentName,
  gameType,
  timeLimitSec,
  syncStart,
  roomGameStarted,
  lobbyJoinedCount,
  liveRemainingSec,
  starting,
  startError,
  onStartCountdown,
  onExitRoom,
}) => {
  // 3x3 interactive robot mini-sandbox state: Obstacle at (0,1), Target at (1,1).
  const [pose, setPose] = useState<MiniPose>(INITIAL_DEMO_POSE);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);
  const [demoStepBadge, setDemoStepBadge] = useState<string>('DEMO SIAP');

  // Bug hunter mini-demo state.
  const [bugFixedDemo, setBugFixedDemo] = useState<boolean>(false);

  const timersRef = useRef<number[]>([]);

  const clearDemoTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const playGuidedRobotDemo = useCallback(() => {
    clearDemoTimers();
    setAutoPlaying(true);
    setPose(INITIAL_DEMO_POSE);
    setDemoStepBadge('CONTOH OTOMATIS');

    const schedule = (delayMs: number, fn: () => void) => {
      const id = window.setTimeout(fn, delayMs);
      timersRef.current.push(id);
    };

    schedule(550, () => {
      setDemoStepBadge('1. BELOK KANAN');
      setPose({
        x: 0,
        y: 2,
        dir: 'E',
        headingDeg: 90,
        bumped: false,
        caption:
          'Langkah 1 (Belok Kanan): Robot hanya berputar 90 derajat di tempat ke arah Kanan.',
      });
    });

    schedule(1450, () => {
      setDemoStepBadge('2. MAJU 1 PETAK');
      setPose({
        x: 1,
        y: 2,
        dir: 'E',
        headingDeg: 90,
        bumped: false,
        caption: 'Langkah 2 (Maju): Robot berpindah 1 petak mengikuti sorot lampu depan ke B3.',
      });
    });

    schedule(2350, () => {
      setDemoStepBadge('3. BELOK KIRI');
      setPose({
        x: 1,
        y: 2,
        dir: 'N',
        headingDeg: 0,
        bumped: false,
        caption: 'Langkah 3 (Belok Kiri): Moncong robot kembali menghadap Atas ke arah Target B2.',
      });
    });

    schedule(3250, () => {
      setDemoStepBadge('4. MAJU -> TARGET!');
      setPose({
        x: 1,
        y: 1,
        dir: 'N',
        headingDeg: 0,
        bumped: false,
        caption:
          'Langkah 4 (Maju): Robot berhenti tepat di TARGET B2! Sekarang coba sendiri tombol di bawah.',
      });
      setAutoPlaying(false);
    });
  }, [clearDemoTimers]);

  // Run the guided 4-step demo once on mount so students immediately see how Turn vs Move works.
  useEffect(() => {
    if (gameType === 'robot_path') {
      playGuidedRobotDemo();
    }
    return () => clearDemoTimers();
  }, [gameType, playGuidedRobotDemo, clearDemoTimers]);

  const handleManualRobotStep = (cmd: 'L' | 'R' | 'F') => {
    clearDemoTimers();
    setAutoPlaying(false);

    setPose((prev) => {
      if (cmd === 'L') {
        const nextDir = rotateDirLeft(prev.dir);
        setDemoStepBadge('LATIHAN: BELOK KIRI');
        return {
          ...prev,
          dir: nextDir,
          headingDeg: prev.headingDeg - 90,
          bumped: false,
          caption: 'Belok Kiri memutar arah hadap robot 90 derajat berlawanan jarum jam di tempat.',
        };
      }
      if (cmd === 'R') {
        const nextDir = rotateDirRight(prev.dir);
        setDemoStepBadge('LATIHAN: BELOK KANAN');
        return {
          ...prev,
          dir: nextDir,
          headingDeg: prev.headingDeg + 90,
          bumped: false,
          caption: 'Belok Kanan memutar arah hadap robot 90 derajat searah jarum jam di tempat.',
        };
      }

      const dx = prev.dir === 'E' ? 1 : prev.dir === 'W' ? -1 : 0;
      const dy = prev.dir === 'S' ? 1 : prev.dir === 'N' ? -1 : 0;
      const nx = prev.x + dx;
      const ny = prev.y + dy;

      if (nx < 0 || nx > 2 || ny < 0 || ny > 2) {
        setDemoStepBadge('MENTOK TEPI');
        return {
          ...prev,
          bumped: true,
          caption: 'Mentok tepi papan latihan! Putar arah robot dengan Belok Kiri atau Belok Kanan.',
        };
      }
      if (nx === 0 && ny === 1) {
        setDemoStepBadge('ADA RINTANGAN');
        return {
          ...prev,
          bumped: true,
          caption: 'Petak A2 dihalangi balok! Robot tidak bisa menembus rintangan.',
        };
      }

      const reached = nx === 1 && ny === 1;
      setDemoStepBadge(reached ? 'TARGET TERCAPAI!' : 'LATIHAN: MAJU');
      return {
        x: nx,
        y: ny,
        dir: prev.dir,
        headingDeg: prev.headingDeg,
        bumped: false,
        caption: reached
          ? 'Berhasil! Kamu sudah paham cara mengemudikan robot ke Target.'
          : 'Maju menggerakkan robot 1 petak searah sorot lampu depannya.',
      };
    });
  };

  const resetPracticePad = () => {
    clearDemoTimers();
    setAutoPlaying(false);
    setDemoStepBadge('POSISI AWAL');
    setPose(INITIAL_DEMO_POSE);
  };

  const onDemoTarget = pose.x === 1 && pose.y === 1;
  const cols3 = ['A', 'B', 'C'];

  return (
    <div className="w-full max-w-3xl mx-auto space-y-4">
      <section className="workbench-panel p-4 sm:p-6 space-y-5">
        {/* Top Reassurance Banner: Timer NOT started yet */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b-2 border-edge/40">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-mono text-xs font-extrabold px-2.5 py-1 rounded text-white ${
                  syncStart && roomGameStarted ? 'bg-signal' : 'bg-verified'
                }`}
              >
                {syncStart
                  ? roomGameStarted
                    ? 'KELAS SUDAH MULAI (SIAP MASUK)'
                    : 'LOBI SERENTAK (MENUNGGU GURU)'
                  : 'PANDUAN SINGKAT (WAKTU BELUM JALAN)'}
              </span>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-tray border border-edge">
                ROOM {roomCode}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold pt-1">
              Halo, {studentName}! Pelajari Cara Mainnya Dulu
            </h1>
            <p className="text-xs sm:text-sm text-muted">
              Kelas: <strong>{className}</strong> |{' '}
              {syncStart && roomGameStarted ? (
                <>
                  Sisa Waktu Kelas:{' '}
                  <strong className="font-mono text-ink">
                    {formatClockMMSS(liveRemainingSec)}
                  </strong>
                </>
              ) : (
                <>
                  Batas Waktu dari Guru:{' '}
                  <strong className="font-mono text-ink">
                    {formatMinutesLabel(timeLimitSec)} ({formatClockMMSS(timeLimitSec)})
                  </strong>
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            onClick={onExitRoom}
            className="text-xs font-bold underline text-muted hover:text-ink min-h-[44px] px-2 inline-flex items-center"
          >
            Batal / Ganti Room
          </button>
        </div>

        {gameType === 'robot_path' ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            {/* Interactive 3x3 Live Demo Stage */}
            <div className="md:col-span-6 p-3.5 rounded-xl bg-tray border-2 border-edge space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-extrabold text-telemetry-text">
                  [{demoStepBadge}]
                </span>
                <button
                  type="button"
                  onClick={playGuidedRobotDemo}
                  className="min-h-[44px] px-2.5 py-1 rounded-md border-2 border-edge bg-surface font-mono text-xs font-bold hover:bg-canvas"
                >
                  Putar Ulang Demo
                </button>
              </div>

              {/* 3x3 Mini Grid */}
              <div className="max-w-[230px] mx-auto select-none">
                <div className="grid grid-cols-[20px_1fr] gap-1 items-center">
                  <div />
                  <div className="grid grid-cols-3 text-center font-mono text-[11px] font-bold text-muted">
                    {cols3.map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                  </div>

                  <div className="grid grid-rows-3 h-full text-center font-mono text-[11px] font-bold text-muted items-center">
                    {[1, 2, 3].map((r) => (
                      <span key={r}>{r}</span>
                    ))}
                  </div>

                  <div className="relative aspect-square w-full rounded-lg border-2 border-frame bg-surface overflow-hidden">
                    <div className="grid grid-cols-3 grid-rows-3 w-full h-full">
                      {Array.from({ length: 9 }).map((_, idx) => {
                        const x = idx % 3;
                        const y = Math.floor(idx / 3);
                        const isObs = x === 0 && y === 1;
                        const isTarget = x === 1 && y === 1;
                        const isStart = x === 0 && y === 2;

                        return (
                          <div
                            key={`${x}-${y}`}
                            style={{
                              backgroundColor:
                                (x + y) % 2 === 1 ? 'var(--board-tile-alt)' : 'var(--board-tile)',
                            }}
                            className="relative border border-edge/35 flex items-center justify-center"
                          >
                            <span className="absolute top-0.5 left-1 font-mono text-[9px] font-semibold text-muted/65">
                              {cols3[x]}
                              {y + 1}
                            </span>

                            {isStart && (
                              <span className="font-mono text-[9px] font-bold text-telemetry-text opacity-70">
                                AWAL
                              </span>
                            )}

                            {isObs && (
                              <svg
                                viewBox="0 0 64 64"
                                className="w-[80%] h-[80%]"
                                aria-label="Contoh Rintangan di A2"
                              >
                                <rect
                                  x="4"
                                  y="4"
                                  width="56"
                                  height="56"
                                  rx="8"
                                  fill="var(--board-obstacle)"
                                  stroke="#94A3B8"
                                  strokeWidth="3"
                                />
                                <path
                                  d="M14 48 L48 14 M28 50 L50 28"
                                  stroke="#F59E0B"
                                  strokeWidth="4"
                                  strokeLinecap="round"
                                />
                              </svg>
                            )}

                            {isTarget && (
                              <div
                                className={`w-[82%] h-[82%] ${
                                  onDemoTarget ? 'animate-celebrate' : ''
                                }`}
                              >
                                <svg viewBox="0 0 64 64" className="w-full h-full">
                                  <rect
                                    x="4"
                                    y="4"
                                    width="56"
                                    height="56"
                                    rx="9"
                                    fill="#C2410C"
                                    stroke="#7C2D12"
                                    strokeWidth="3"
                                  />
                                  <circle
                                    cx="32"
                                    cy="28"
                                    r="12"
                                    fill="none"
                                    stroke="#FFEDD5"
                                    strokeWidth="3"
                                    strokeDasharray="5 4"
                                  />
                                  <circle cx="32" cy="28" r="5" fill="#FFFFFF" />
                                  <text
                                    x="32"
                                    y="54"
                                    textAnchor="middle"
                                    fontSize="9"
                                    fontWeight="800"
                                    fill="#FFFFFF"
                                    fontFamily="IBM Plex Mono, monospace"
                                  >
                                    TARGET
                                  </text>
                                </svg>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Floating Articulated Demo Robot */}
                    <div
                      style={{
                        width: '33.3333%',
                        height: '33.3333%',
                        transform: `translate3d(${pose.x * 100}%, ${pose.y * 100}%, 0)`,
                        transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                      className="absolute top-0 left-0 z-10 pointer-events-none p-1"
                    >
                      <div
                        className={`w-full h-full ${pose.bumped ? `recoil-${pose.dir}` : ''}`}
                      >
                        <div
                          style={{
                            transform: `rotate(${pose.headingDeg}deg)`,
                            transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                          className="w-full h-full"
                        >
                          <svg viewBox="-12 -24 104 112" className="w-full h-full overflow-visible">
                            <polygon
                              points="22,-2 58,-2 72,-22 8,-22"
                              fill="#38BDF8"
                              opacity="0.3"
                            />
                            <polygon
                              points="40,-15 49,-5 31,-5"
                              fill="#C2410C"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                            />
                            <rect x="4" y="10" width="11" height="58" rx="4" fill="#1E293B" />
                            <rect x="65" y="10" width="11" height="58" rx="4" fill="#1E293B" />
                            <rect
                              x="13"
                              y="6"
                              width="54"
                              height="64"
                              rx="14"
                              fill={onDemoTarget ? '#15803D' : '#164E87'}
                              stroke="#FFFFFF"
                              strokeWidth="3"
                            />
                            <rect x="20" y="13" width="40" height="19" rx="6" fill="#0F172A" />
                            <rect x="27" y="19" width="6" height="8" rx="1.5" fill="#E0F2FE" />
                            <rect x="47" y="19" width="6" height="8" rx="1.5" fill="#E0F2FE" />
                          </svg>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Caption Box */}
              <p
                role="status"
                aria-live="polite"
                className={`p-2.5 rounded-lg border text-xs font-semibold min-h-[52px] flex items-center ${
                  onDemoTarget
                    ? 'bg-verified-soft border-verified text-verified-text'
                    : 'bg-surface border-edge text-ink'
                }`}
              >
                {pose.caption}
              </p>

              {/* Interactive Sandbox Mini Controls */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-muted text-center">
                  COBA SENDIRI TOMBOL DI BAWAH (BEBAS TANPA PENALTI):
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleManualRobotStep('L')}
                    className="btn-tactile px-2 py-2 text-xs"
                  >
                    Kiri
                  </button>
                  <button
                    type="button"
                    onClick={() => handleManualRobotStep('F')}
                    className="btn-tactile px-2 py-2 text-xs border-telemetry"
                  >
                    Maju
                  </button>
                  <button
                    type="button"
                    onClick={() => handleManualRobotStep('R')}
                    className="btn-tactile px-2 py-2 text-xs"
                  >
                    Kanan
                  </button>
                  <button
                    type="button"
                    onClick={resetPracticePad}
                    disabled={autoPlaying}
                    className="btn-tactile px-2 py-2 text-xs"
                  >
                    Ulang
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: 3 Golden Rules */}
            <div className="md:col-span-6 space-y-3">
              <h2 className="text-base sm:text-lg font-extrabold">
                3 Hal Penting Sebelum Mulai
              </h2>

              <div className="p-3 rounded-lg bg-surface border-2 border-edge space-y-1">
                <div className="font-extrabold text-sm text-telemetry-text">
                  1. Belok = Putar di Tempat, Maju = Pindah Petak
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  Lihat arah <strong>cahaya lampu depan</strong> di moncong robot. Saat di game
                  asli, kamu menyusun daftar perintah lebih dulu lalu menekan{' '}
                  <strong>Jalankan Program</strong>.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-surface border-2 border-edge space-y-1">
                <div className="font-extrabold text-sm text-telemetry-text">
                  2. Berhenti Pas di TARGET & Perhatikan KUNCI
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  Robot wajib berhenti tepat di atas petak <strong>TARGET</strong> saat daftar
                  perintah habis. Pada level bergembok, lewati petak <strong>KUNCI</strong> dulu
                  agar pintu Target terbuka.
                </p>
              </div>

              <div className="p-3 rounded-lg bg-surface border-2 border-edge space-y-1">
                <div className="font-extrabold text-sm text-telemetry-text">
                  3. Waktu Hitung Mundur {formatMinutesLabel(timeLimitSec)}
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  {syncStart
                    ? `Seluruh kelas akan memulai hitungan ${formatClockMMSS(timeLimitSec)} secara serentak ketika Guru menekan tombol mulai di layar Guru.`
                    : `Begitu tombol mulai ditekan, waktu hitung mundur ${formatClockMMSS(timeLimitSec)} berjalan untuk menyelesaikan 5 level.`}{' '}
                  Jika waktu habis di tengah jalan, skor level yang sudah tamat tetap dikirim
                  otomatis!
                </p>
              </div>
            </div>
          </div>
        ) : (
          /* Interactive Quick Demo for Detektif Bug: Kantin Error */
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
            <div className="md:col-span-6 p-4 rounded-xl bg-tray border-2 border-edge space-y-3">
              <div className="font-mono text-xs font-extrabold text-telemetry-text">
                [CONTOH CARA MEMPERBAIKI BUG]
              </div>
              <p className="text-xs text-muted">
                Kasus contoh: Syarat lulus KKM adalah nilai minimal 75. Budi mendapat nilai{' '}
                <strong>75</strong>, tetapi program menyatakan Tidak Lulus.
              </p>

              <div className="p-3 rounded-lg bg-surface border-2 border-edge font-mono text-xs space-y-1">
                <div className="text-muted">BARIS KODE SAAT INI:</div>
                <div
                  className={
                    bugFixedDemo ? 'line-through text-muted' : 'font-bold text-fault-text'
                  }
                >
                  JIKA nilai &gt; 75 MAKA "Lulus"
                </div>
                {bugFixedDemo && (
                  <div className="font-bold text-verified-text">
                    JIKA nilai &gt;= 75 MAKA "Lulus"
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setBugFixedDemo((v) => !v)}
                className="btn-tactile w-full text-xs sm:text-sm"
              >
                {bugFixedDemo
                  ? 'Contoh Berhasil! (Klik untuk lihat bug awal)'
                  : 'Coba Pilih Perbaikan: nilai >= 75'}
              </button>
            </div>

            <div className="md:col-span-6 space-y-3">
              <h2 className="text-base sm:text-lg font-extrabold">
                Cara Bermain Detektif Bug (5 Kasus)
              </h2>
              <div className="p-3 rounded-lg bg-surface border-2 border-edge text-xs text-muted space-y-1">
                <div className="font-extrabold text-sm text-ink">1. Baca Cerita & Data Uji</div>
                <p>Bandingkan hasil kasir yang error dengan hasil target yang seharusnya.</p>
              </div>
              <div className="p-3 rounded-lg bg-surface border-2 border-edge text-xs text-muted space-y-1">
                <div className="font-extrabold text-sm text-ink">
                  2. Ketuk Baris Kode & Pilih Pengganti
                </div>
                <p>
                  Pilih 1 dari 4 baris logika yang mengandung kesalahan, pilih kode penggantinya,
                  lalu tekan <strong>Uji Perbaikan</strong>.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-surface border-2 border-edge text-xs text-muted space-y-1">
                <div className="font-extrabold text-sm text-ink">
                  3. Waktu Hitung Mundur {formatMinutesLabel(timeLimitSec)}
                </div>
                <p>
                  {syncStart
                    ? `Permainan dimulai serentak dengan durasi ${formatClockMMSS(timeLimitSec)} saat Guru menekan tombol mulai.`
                    : `Waktu ${formatClockMMSS(timeLimitSec)} baru mulai berjalan saat kamu menekan tombol mulai di bawah.`}
                </p>
              </div>
            </div>
          </div>
        )}

        {startError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-fault-soft border-2 border-fault text-fault-text text-sm font-semibold"
          >
            {startError}
          </div>
        )}

        {syncStart && !roomGameStarted ? (
          <div
            role="status"
            aria-live="polite"
            className="p-4 rounded-xl bg-telemetry-soft border-2 border-telemetry flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <div className="font-extrabold text-sm sm:text-base text-telemetry-text">
                Menunggu Guru Memulai Permainan Serentak...
              </div>
              <p className="text-xs text-ink">
                Sambil menunggu aba-aba Guru, kamu bebas mencoba tombol latihan di atas.{' '}
                {lobbyJoinedCount !== null && (
                  <strong className="font-mono">({lobbyJoinedCount} peserta di room)</strong>
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={starting}
              onClick={onStartCountdown}
              className="btn-tactile text-xs sm:text-sm shrink-0"
            >
              {starting ? 'Memeriksa...' : 'Cek Status Mulai'}
            </button>
          </div>
        ) : (
          <div className="pt-1">
            <button
              type="button"
              disabled={starting}
              onClick={onStartCountdown}
              className="btn-signal w-full text-base sm:text-lg py-3.5"
            >
              {starting
                ? 'Memulai Waktu Permainan...'
                : syncStart && roomGameStarted
                ? `Masuk ke Permainan Sekarang (Sisa ${formatClockMMSS(liveRemainingSec)})`
                : `Mengerti! Mulai Permainan (${formatClockMMSS(timeLimitSec)})`}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
