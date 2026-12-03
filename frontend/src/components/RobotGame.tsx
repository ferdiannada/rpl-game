import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ROBOT_LEVELS,
  RobotTraceFrame,
  compileRobotRun,
  coordLabel,
  initialHeadingDeg,
} from '../data/robotLevels';
import { Direction, LevelSubmission, RobotCommand } from '../types';

interface RobotGameProps {
  currentLevel: number;
  initialQueue: RobotCommand[];
  initialAttempts: number;
  levelStartedAt: number;
  onSyncDraft: (queue: RobotCommand[], attempts: number) => void;
  onLevelComplete: (submission: LevelSubmission) => void;
  isSubmittingFinal: boolean;
}

const COLS = ['A', 'B', 'C', 'D', 'E'];

function dirLabelId(dir: Direction): string {
  if (dir === 'N') return 'Utara (Atas)';
  if (dir === 'E') return 'Timur (Kanan)';
  if (dir === 'S') return 'Selatan (Bawah)';
  return 'Barat (Kiri)';
}

function cmdShortLabel(cmd: RobotCommand): string {
  if (cmd === 'F') return 'Maju';
  if (cmd === 'L') return 'Belok Kiri';
  return 'Belok Kanan';
}

export const RobotGame: React.FC<RobotGameProps> = ({
  currentLevel,
  initialQueue,
  initialAttempts,
  levelStartedAt,
  onSyncDraft,
  onLevelComplete,
  isSubmittingFinal,
}) => {
  const levelCfg = useMemo(
    () => ROBOT_LEVELS.find((l) => l.level === currentLevel) ?? ROBOT_LEVELS[0],
    [currentLevel]
  );

  const [queue, setQueue] = useState<RobotCommand[]>(initialQueue);
  const [failedAttempts, setFailedAttempts] = useState<number>(initialAttempts);
  const [speedFast, setSpeedFast] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() - levelStartedAt) / 1000))
  );

  const [runState, setRunState] = useState<'idle' | 'running' | 'failed' | 'cleared'>('idle');
  const [currentFrame, setCurrentFrame] = useState<RobotTraceFrame>(() => ({
    stepIndex: -1,
    x: levelCfg.start.x,
    y: levelCfg.start.y,
    dir: levelCfg.startDir,
    headingDeg: initialHeadingDeg(levelCfg.startDir),
    hasKey: !levelCfg.key,
    action: 'init',
  }));
  const [trailPoints, setTrailPoints] = useState<Array<{ x: number; y: number }>>([
    levelCfg.start,
  ]);
  const [failedStepIdx, setFailedStepIdx] = useState<number | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [clearStats, setClearStats] = useState<{
    durationMs: number;
    base: number;
    bonus: number;
    penalty: number;
    total: number;
  } | null>(null);

  const timerRef = useRef<number | null>(null);

  // Reset visual board whenever level changes.
  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setQueue(initialQueue);
    setFailedAttempts(initialAttempts);
    setRunState('idle');
    setCurrentFrame({
      stepIndex: -1,
      x: levelCfg.start.x,
      y: levelCfg.start.y,
      dir: levelCfg.startDir,
      headingDeg: initialHeadingDeg(levelCfg.startDir),
      hasKey: !levelCfg.key,
      action: 'init',
    });
    setTrailPoints([levelCfg.start]);
    setFailedStepIdx(null);
    setFeedbackMsg(null);
    setClearStats(null);
  }, [levelCfg, currentLevel]);

  // Live elapsed timer for transparency on speed bonus.
  useEffect(() => {
    if (runState === 'cleared') return;
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - levelStartedAt) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [levelStartedAt, runState]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const resetRobotPoseToStart = useCallback(() => {
    setRunState('idle');
    setCurrentFrame({
      stepIndex: -1,
      x: levelCfg.start.x,
      y: levelCfg.start.y,
      dir: levelCfg.startDir,
      headingDeg: initialHeadingDeg(levelCfg.startDir),
      hasKey: !levelCfg.key,
      action: 'init',
    });
    setTrailPoints([levelCfg.start]);
    setFailedStepIdx(null);
    setFeedbackMsg(null);
  }, [levelCfg]);

  const appendCommand = useCallback(
    (cmd: RobotCommand) => {
      if (runState === 'running' || runState === 'cleared') return;
      if (queue.length >= levelCfg.maxSteps) {
        setFeedbackMsg(
          `Memori penuh (${levelCfg.maxSteps}/${levelCfg.maxSteps} perintah). Hapus salah satu langkah jika ingin mengubah rute.`
        );
        return;
      }
      if (runState === 'failed') {
        resetRobotPoseToStart();
      } else {
        setFeedbackMsg(null);
      }
      const next = [...queue, cmd];
      setQueue(next);
      onSyncDraft(next, failedAttempts);
    },
    [runState, queue, levelCfg.maxSteps, resetRobotPoseToStart, onSyncDraft, failedAttempts]
  );

  const removeStepAt = useCallback(
    (idx: number) => {
      if (runState === 'running' || runState === 'cleared') return;
      if (runState === 'failed') resetRobotPoseToStart();
      const next = queue.filter((_, i) => i !== idx);
      setQueue(next);
      onSyncDraft(next, failedAttempts);
    },
    [runState, queue, resetRobotPoseToStart, onSyncDraft, failedAttempts]
  );

  const undoLast = useCallback(() => {
    if (runState === 'running' || runState === 'cleared' || queue.length === 0) return;
    if (runState === 'failed') resetRobotPoseToStart();
    const next = queue.slice(0, -1);
    setQueue(next);
    onSyncDraft(next, failedAttempts);
  }, [runState, queue, resetRobotPoseToStart, onSyncDraft, failedAttempts]);

  const clearQueue = useCallback(() => {
    if (runState === 'running' || runState === 'cleared') return;
    resetRobotPoseToStart();
    setQueue([]);
    onSyncDraft([], failedAttempts);
  }, [runState, resetRobotPoseToStart, onSyncDraft, failedAttempts]);

  const runSimulation = useCallback(() => {
    if (runState === 'running' || runState === 'cleared') return;
    if (queue.length === 0) {
      setFeedbackMsg('Susun minimal satu perintah sebelum menekan Jalankan Program.');
      return;
    }

    const compiled = compileRobotRun(levelCfg, queue);
    const stepMs = speedFast ? 145 : 285;

    setRunState('running');
    setFailedStepIdx(null);
    setFeedbackMsg(null);
    setCurrentFrame(compiled.frames[0]);
    setTrailPoints([levelCfg.start]);

    let frameCursor = 1;

    const playNext = () => {
      if (frameCursor >= compiled.frames.length) {
        if (compiled.success) {
          const durMs = Math.max(1000, Date.now() - levelStartedAt);
          const sec = Math.floor(durMs / 1000);
          const bonus = Math.max(0, Math.min(100, 100 - sec));
          const penalty = failedAttempts * 10;
          const total = Math.max(50, Math.min(200, 100 + bonus - penalty));
          setRunState('cleared');
          setFeedbackMsg(compiled.reason);
          setClearStats({
            durationMs: durMs,
            base: 100,
            bonus,
            penalty,
            total,
          });
        } else {
          const nextFails = failedAttempts + 1;
          setFailedAttempts(nextFails);
          onSyncDraft(queue, nextFails);
          setRunState('failed');
          setFailedStepIdx(compiled.failedStepIndex);
          setFeedbackMsg(compiled.reason);
        }
        return;
      }

      const frame = compiled.frames[frameCursor];
      setCurrentFrame(frame);
      if (frame.action === 'move') {
        setTrailPoints((prev) => [...prev, { x: frame.x, y: frame.y }]);
      }
      frameCursor += 1;
      timerRef.current = window.setTimeout(playNext, stepMs);
    };

    timerRef.current = window.setTimeout(playNext, 80);
  }, [runState, queue, levelCfg, speedFast, levelStartedAt, failedAttempts, onSyncDraft]);

  // Keyboard shortcuts for accessibility without interfering with inputs.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (runState === 'running' || runState === 'cleared') return;

      if (e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        appendCommand('F');
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        appendCommand('L');
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        appendCommand('R');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        undoLast();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appendCommand, undoLast, runState]);

  const handleConfirmNext = () => {
    if (!clearStats) return;
    onLevelComplete({
      level: levelCfg.level,
      commands: queue,
      failed_attempts: failedAttempts,
      duration_ms: clearStats.durationMs,
    });
  };

  const stepDurationMs = speedFast ? 135 : 265;
  const gateUnlocked = currentFrame.hasKey;

  const polylinePoints = useMemo(() => {
    return trailPoints
      .map((pt) => `${pt.x * 20 + 10},${pt.y * 20 + 10}`)
      .join(' ');
  }, [trailPoints]);

  const estSpeedBonus = Math.max(0, 100 - elapsedSec);

  return (
    <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* Left / Top Column: Mission & 5x5 Cutting-Mat Telemetry Stage */}
      <section
        aria-label={`Papan Simulasi Level ${levelCfg.level}`}
        className="lg:col-span-7 workbench-panel p-3.5 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b-2 border-edge/40">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-telemetry text-white">
                LEVEL {levelCfg.level}/5
              </span>
              <span className="text-xs font-bold text-muted">{levelCfg.conceptTag}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold mt-1 leading-tight">
              {levelCfg.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs sm:text-sm">
            <div
              className="px-2.5 py-1 rounded bg-tray border border-edge font-semibold"
              title="Bonus kecepatan saat ini"
            >
              Waktu: {elapsedSec}d (Bonus +{estSpeedBonus})
            </div>
            <div
              className="px-2.5 py-1 rounded bg-tray border border-edge font-semibold"
              title="Jumlah percobaan gagal di level ini"
            >
              Salah: {failedAttempts}
            </div>
          </div>
        </div>

        <p className="text-sm text-muted leading-relaxed mb-3.5">{levelCfg.instruction}</p>

        {/* Coordinate Header + 5x5 Stage */}
        <div className="max-w-[380px] mx-auto select-none">
          <div className="grid grid-cols-[24px_1fr] gap-1.5 items-center">
            <div />
            <div className="grid grid-cols-5 text-center font-mono text-xs font-bold text-muted">
              {COLS.map((col) => (
                <span key={col}>{col}</span>
              ))}
            </div>

            <div className="grid grid-rows-5 h-full text-center font-mono text-xs font-bold text-muted items-center">
              {[1, 2, 3, 4, 5].map((rowNum) => (
                <span key={rowNum} className="leading-none">
                  {rowNum}
                </span>
              ))}
            </div>

            {/* Interactive 5x5 Cutting-Mat Board */}
            <div className="relative aspect-square w-full rounded-lg border-2 border-frame bg-tray overflow-hidden shadow-inner">
              {/* Static 25 Grid Cells */}
              <div className="grid grid-cols-5 grid-rows-5 w-full h-full">
                {Array.from({ length: 25 }).map((_, idx) => {
                  const x = idx % 5;
                  const y = Math.floor(idx / 5);
                  const isAlt = (x + y) % 2 === 1;
                  const isStart = levelCfg.start.x === x && levelCfg.start.y === y;
                  const isTarget = levelCfg.target.x === x && levelCfg.target.y === y;
                  const isKey = levelCfg.key?.x === x && levelCfg.key?.y === y;
                  const isObs = levelCfg.obstacles.some((o) => o.x === x && o.y === y);

                  return (
                    <div
                      key={`${x}-${y}`}
                      style={{
                        backgroundColor: isAlt ? 'var(--board-tile-alt)' : 'var(--board-tile)',
                      }}
                      className="relative border border-edge/35 flex items-center justify-center"
                    >
                      {/* Subtle coordinate watermark */}
                      <span className="absolute top-0.5 left-1 font-mono text-[9px] font-semibold text-muted/60 pointer-events-none">
                        {COLS[x]}
                        {y + 1}
                      </span>

                      {isStart && !isObs && (
                        <div className="w-7 h-7 rounded-full border-2 border-dashed border-telemetry-text/55 flex items-center justify-center">
                          <span className="font-mono text-[9px] font-bold text-telemetry-text">
                            AWAL
                          </span>
                        </div>
                      )}

                      {/* Industrial Hazard Block Obstacle */}
                      {isObs && (
                        <svg
                          viewBox="0 0 64 64"
                          className="w-[84%] h-[84%] drop-shadow-sm"
                          aria-label={`Rintangan di ${COLS[x]}${y + 1}`}
                        >
                          <rect
                            x="4"
                            y="6"
                            width="56"
                            height="54"
                            rx="8"
                            fill="#111827"
                            opacity="0.35"
                          />
                          <rect
                            x="4"
                            y="4"
                            width="56"
                            height="52"
                            rx="8"
                            fill="var(--board-obstacle)"
                            stroke="#94A3B8"
                            strokeWidth="2.5"
                          />
                          <path
                            d="M12 48 L48 12 M26 50 L52 24 M12 32 L32 12"
                            stroke="#F59E0B"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            opacity="0.7"
                          />
                          <circle cx="13" cy="13" r="2.5" fill="#CBD5E1" />
                          <circle cx="51" cy="13" r="2.5" fill="#CBD5E1" />
                          <circle cx="13" cy="47" r="2.5" fill="#CBD5E1" />
                          <circle cx="51" cy="47" r="2.5" fill="#CBD5E1" />
                        </svg>
                      )}

                      {/* Access Keycard Prop (Level 4 & 5) */}
                      {isKey && (
                        <div
                          className={`w-[78%] h-[78%] flex items-center justify-center transition-all duration-300 ${
                            gateUnlocked ? 'scale-0 opacity-0' : 'scale-100 opacity-100'
                          }`}
                          aria-label={`Kunci Akses di ${COLS[x]}${y + 1}`}
                        >
                          <svg viewBox="0 0 64 64" className="w-full h-full">
                            <rect
                              x="8"
                              y="14"
                              width="48"
                              height="36"
                              rx="7"
                              fill="#D97706"
                              stroke="#78350F"
                              strokeWidth="3"
                            />
                            <rect x="14" y="21" width="14" height="11" rx="2" fill="#FEF3C7" />
                            <path
                              d="M34 28 H48 M34 36 H44"
                              stroke="#FFFBEB"
                              strokeWidth="3.5"
                              strokeLinecap="round"
                            />
                            <text
                              x="32"
                              y="46"
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="800"
                              fill="#FFFBEB"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              KUNCI
                            </text>
                          </svg>
                        </div>
                      )}

                      {/* Target Station with Mechanical Blast Shutters */}
                      {isTarget && (
                        <div
                          className={`w-[86%] h-[86%] relative flex items-center justify-center ${
                            runState === 'cleared' ? 'animate-celebrate' : ''
                          }`}
                          aria-label={
                            gateUnlocked
                              ? `Target Terbuka di ${COLS[x]}${y + 1}`
                              : `Target Terkunci di ${COLS[x]}${y + 1}`
                          }
                        >
                          <svg viewBox="0 0 64 64" className="w-full h-full overflow-hidden rounded-md">
                            {/* Glowing Safety Orange Target Pad */}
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
                              cy="29"
                              r="14"
                              fill="none"
                              stroke="#FFEDD5"
                              strokeWidth="3"
                              strokeDasharray="6 4"
                            />
                            <circle cx="32" cy="29" r="6" fill="#FFFFFF" />
                            <text
                              x="32"
                              y="54"
                              textAnchor="middle"
                              fontSize="8.5"
                              fontWeight="800"
                              fill="#FFFFFF"
                              fontFamily="IBM Plex Mono, monospace"
                            >
                              TARGET
                            </text>

                            {/* Left & Right Mechanical Blast Shutters when Locked */}
                            <g
                              style={{
                                transform: gateUnlocked ? 'translateX(-30px)' : 'translateX(0px)',
                                transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            >
                              <rect
                                x="4"
                                y="4"
                                width="28"
                                height="56"
                                fill="#334155"
                                stroke="#0F172A"
                                strokeWidth="2"
                              />
                              <line x1="26" y1="10" x2="26" y2="54" stroke="#94A3B8" strokeWidth="2" />
                            </g>
                            <g
                              style={{
                                transform: gateUnlocked ? 'translateX(30px)' : 'translateX(0px)',
                                transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            >
                              <rect
                                x="32"
                                y="4"
                                width="28"
                                height="56"
                                fill="#334155"
                                stroke="#0F172A"
                                strokeWidth="2"
                              />
                              <line x1="38" y1="10" x2="38" y2="54" stroke="#94A3B8" strokeWidth="2" />
                            </g>

                            {!gateUnlocked && (
                              <g>
                                <rect
                                  x="22"
                                  y="23"
                                  width="20"
                                  height="16"
                                  rx="3"
                                  fill="#F59E0B"
                                  stroke="#78350F"
                                  strokeWidth="2"
                                />
                                <path
                                  d="M27 23 V18 A5 5 0 0 1 37 18 V23"
                                  fill="none"
                                  stroke="#FDE68A"
                                  strokeWidth="2.8"
                                />
                              </g>
                            )}
                          </svg>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* SVG Breadcrumb Telemetry Trail Overlay */}
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                {trailPoints.length > 1 && (
                  <polyline
                    points={polylinePoints}
                    fill="none"
                    stroke="var(--color-telemetry-text)"
                    strokeWidth="2.1"
                    strokeDasharray="3.2 2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.85"
                  />
                )}
                {trailPoints.map((pt, i) => (
                  <circle
                    key={`${pt.x}-${pt.y}-${i}`}
                    cx={pt.x * 20 + 10}
                    cy={pt.y * 20 + 10}
                    r={i === 0 ? 1.8 : 1.5}
                    fill="var(--color-telemetry-text)"
                    opacity="0.75"
                  />
                ))}

                {/* Collision Spark Burst on Impact Edge */}
                {currentFrame.action === 'bump' && currentFrame.impactPoint && (
                  <g
                    transform={`translate(${currentFrame.impactPoint.x * 20 + 10}, ${
                      currentFrame.impactPoint.y * 20 + 10
                    })`}
                  >
                    <g className="animate-spark">
                      <circle cx="0" cy="0" r="5.5" fill="#EF4444" opacity="0.35" />
                      <path
                        d="M-6 -6 L6 6 M-6 6 L6 -6 M0 -8 L0 8 M-8 0 L8 0"
                        stroke="#DC2626"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </g>
                  </g>
                )}
              </svg>

              {/* Articulated 2.5D Vector Robot Layer */}
              <div
                style={{
                  width: '20%',
                  height: '20%',
                  transform: `translate3d(${currentFrame.x * 100}%, ${currentFrame.y * 100}%, 0)`,
                  transition:
                    currentFrame.stepIndex === -1
                      ? 'none'
                      : `transform ${stepDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                }}
                className="absolute top-0 left-0 z-10 pointer-events-none flex items-center justify-center p-0.5"
              >
                <div
                  className={`w-full h-full ${
                    currentFrame.action === 'bump' && currentFrame.bumpDir
                      ? `recoil-${currentFrame.bumpDir}`
                      : ''
                  }`}
                >
                  <div
                    style={{
                      transform: `rotate(${currentFrame.headingDeg}deg)`,
                      transition:
                        currentFrame.stepIndex === -1
                          ? 'none'
                          : `transform ${stepDurationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                    }}
                    className="w-full h-full"
                  >
                    <svg
                      viewBox="-12 -24 104 112"
                      className="w-full h-full overflow-visible drop-shadow"
                      aria-label="Robot Pelatihan RPL"
                    >
                      {/* Directional Headlight Beam Cone projecting ahead of the nose */}
                      <polygon
                        points="22,-2 58,-2 72,-22 8,-22"
                        fill={runState === 'failed' ? '#EF4444' : '#38BDF8'}
                        opacity={runState === 'failed' ? '0.28' : '0.26'}
                      />
                      {/* Front Direction Nose Chevron */}
                      <polygon
                        points="40,-15 49,-5 31,-5"
                        fill={runState === 'failed' ? '#DC2626' : '#C2410C'}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />

                      {/* Left & Right Articulated Caterpillar Treads */}
                      <rect
                        x="4"
                        y="10"
                        width="11"
                        height="58"
                        rx="4"
                        fill="#1E293B"
                        stroke="#0F172A"
                        strokeWidth="2"
                      />
                      <line
                        x1="9.5"
                        y1="14"
                        x2="9.5"
                        y2="64"
                        stroke="#94A3B8"
                        strokeWidth="5"
                        strokeDasharray="4 4"
                        className={runState === 'running' ? 'animate-tread' : ''}
                      />
                      <rect
                        x="65"
                        y="10"
                        width="11"
                        height="58"
                        rx="4"
                        fill="#1E293B"
                        stroke="#0F172A"
                        strokeWidth="2"
                      />
                      <line
                        x1="70.5"
                        y1="14"
                        x2="70.5"
                        y2="64"
                        stroke="#94A3B8"
                        strokeWidth="5"
                        strokeDasharray="4 4"
                        className={runState === 'running' ? 'animate-tread' : ''}
                      />

                      {/* Robot Armored Chassis */}
                      <rect
                        x="13"
                        y="6"
                        width="54"
                        height="64"
                        rx="14"
                        fill={
                          runState === 'failed'
                            ? '#B91C1C'
                            : runState === 'cleared'
                            ? '#15803D'
                            : '#164E87'
                        }
                        stroke="#FFFFFF"
                        strokeWidth="3"
                      />

                      {/* Front Visor Screen (Non-color accessible expressions) */}
                      <rect
                        x="20"
                        y="13"
                        width="40"
                        height="19"
                        rx="6"
                        fill="#0F172A"
                        stroke="#BAE6FD"
                        strokeWidth="1.8"
                      />
                      {runState === 'failed' ? (
                        <g stroke="#FCA5A5" strokeWidth="3" strokeLinecap="round">
                          <path d="M27 19 L33 26 M33 19 L27 26" />
                          <path d="M47 19 L53 26 M53 19 L47 26" />
                        </g>
                      ) : runState === 'cleared' ? (
                        <g
                          fill="none"
                          stroke="#4ADE80"
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M26 25 L30 19 L34 25" />
                          <path d="M46 25 L50 19 L54 25" />
                        </g>
                      ) : runState === 'running' ? (
                        <g fill="#38BDF8">
                          <polygon points="30,17 35,26 25,26" />
                          <polygon points="50,17 55,26 45,26" />
                        </g>
                      ) : (
                        <g fill="#E0F2FE">
                          <rect x="27" y="19" width="6" height="8" rx="1.5" />
                          <rect x="47" y="19" width="6" height="8" rx="1.5" />
                        </g>
                      )}

                      {/* Rear Cargo Deck + Collected Key Badge */}
                      <rect
                        x="24"
                        y="39"
                        width="32"
                        height="22"
                        rx="5"
                        fill="#0F172A"
                        opacity="0.45"
                      />
                      {levelCfg.key && currentFrame.hasKey ? (
                        <rect
                          x="28"
                          y="43"
                          width="24"
                          height="14"
                          rx="3"
                          fill="#F59E0B"
                          stroke="#FEF3C7"
                          strokeWidth="2"
                        />
                      ) : (
                        <circle
                          cx="40"
                          cy="50"
                          r="5"
                          fill={runState === 'running' ? '#38BDF8' : '#94A3B8'}
                        />
                      )}
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Live Orientation Telemetry Bar below board */}
          <div className="mt-2.5 pl-7 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted">
            <span>
              Posisi: <strong className="font-mono text-ink">{coordLabel(currentFrame)}</strong>
            </span>
            <span>
              Hadap: <strong className="text-ink">{dirLabelId(currentFrame.dir)}</strong>
            </span>
            {levelCfg.key && (
              <span
                className={`font-mono font-bold px-2 py-0.5 rounded ${
                  gateUnlocked
                    ? 'bg-verified-soft text-verified-text'
                    : 'bg-tray text-ink border border-edge'
                }`}
              >
                {gateUnlocked ? 'KUNCI: TERAMBIL' : 'KUNCI: BELUM'}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Right / Bottom Column: Command Queue Debugger & Tactile Control Pad */}
      <section
        aria-label="Panel Program Robot"
        className="lg:col-span-5 workbench-panel p-3.5 sm:p-5 flex flex-col gap-4"
      >
        {/* Memory Slot Header + Speed Toggle */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold">Antrean Perintah</h3>
            <p className="text-xs text-muted">
              Ketuk langkah di dalam daftar jika ingin menghapusnya.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSpeedFast((v) => !v)}
              className="px-2.5 py-1.5 min-h-[44px] min-w-[52px] rounded-md border-2 border-edge bg-tray font-mono text-xs font-bold"
              aria-pressed={speedFast}
              title="Ubah kecepatan animasi simulasi"
            >
              {speedFast ? '2x Cepat' : '1x Normal'}
            </button>
            <span
              className={`font-mono text-sm font-extrabold px-2.5 py-1.5 rounded-md border-2 ${
                queue.length >= levelCfg.maxSteps
                  ? 'border-fault bg-fault-soft text-fault-text'
                  : 'border-edge bg-tray text-ink'
              }`}
            >
              {queue.length}/{levelCfg.maxSteps}
            </span>
          </div>
        </div>

        {/* Command Queue Slot Tray */}
        <div
          aria-live="polite"
          className="min-h-[124px] p-3 rounded-lg bg-tray border-2 border-edge flex flex-wrap content-start gap-2"
        >
          {queue.length === 0 ? (
            <p className="text-sm text-muted m-auto text-center py-4">
              Antrean masih kosong. Tekan tombol <strong>Maju</strong>,{' '}
              <strong>Belok Kiri</strong>, atau <strong>Belok Kanan</strong> di bawah.
            </p>
          ) : (
            queue.map((cmd, idx) => {
              const isExecuting = runState === 'running' && currentFrame.stepIndex === idx;
              const isFailedHere = runState === 'failed' && failedStepIdx === idx;

              return (
                <button
                  key={`${idx}-${cmd}`}
                  type="button"
                  disabled={runState === 'running' || runState === 'cleared'}
                  onClick={() => removeStepAt(idx)}
                  aria-label={`Hapus langkah ${idx + 1}: ${cmdShortLabel(cmd)}`}
                  className={`min-h-[44px] px-2.5 py-1.5 rounded-md border-2 font-mono text-xs font-bold flex items-center gap-1.5 transition-transform ${
                    isFailedHere
                      ? 'bg-fault-soft border-fault text-fault-text scale-105'
                      : isExecuting
                      ? 'bg-telemetry text-white border-frame scale-105'
                      : 'bg-surface border-edge text-ink hover:bg-fault-soft hover:border-fault'
                  }`}
                >
                  <span className="opacity-75">{idx + 1}.</span>
                  <span>{cmdShortLabel(cmd)}</span>
                  {isFailedHere && <span aria-hidden="true">[!]</span>}
                </button>
              );
            })
          )}
        </div>

        {/* Specific Diagnostic Feedback Banner */}
        {feedbackMsg && (
          <div
            role="status"
            aria-live="assertive"
            className={`p-3 rounded-lg border-2 text-sm font-semibold leading-snug ${
              runState === 'cleared'
                ? 'bg-verified-soft border-verified text-verified-text'
                : 'bg-fault-soft border-fault text-fault-text'
            }`}
          >
            <div className="flex items-start gap-2">
              <span className="font-mono font-extrabold shrink-0">
                {runState === 'cleared' ? '[BERHASIL]' : '[CEK BUG]'}
              </span>
              <span>{feedbackMsg}</span>
            </div>
          </div>
        )}

        {/* Level Cleared Score Breakdown Card */}
        {runState === 'cleared' && clearStats ? (
          <div className="p-4 rounded-lg bg-surface border-2 border-verified space-y-3">
            <h4 className="font-extrabold text-base text-verified-text">
              Rincian Skor Level {levelCfg.level}
            </h4>
            <dl className="grid grid-cols-2 gap-y-1.5 text-sm font-medium">
              <dt className="text-muted">Poin Dasar Selesai</dt>
              <dd className="text-right font-mono font-bold">+{clearStats.base}</dd>
              <dt className="text-muted">Bonus Kecepatan</dt>
              <dd className="text-right font-mono font-bold text-verified-text">
                +{clearStats.bonus}
              </dd>
              <dt className="text-muted">Penalti Percobaan Salah ({failedAttempts}x)</dt>
              <dd className="text-right font-mono font-bold text-fault-text">
                -{clearStats.penalty}
              </dd>
              <dt className="pt-2 border-t border-edge/40 font-extrabold text-ink">
                Estimasi Skor Level
              </dt>
              <dd className="pt-2 border-t border-edge/40 text-right font-mono text-base font-extrabold text-ink">
                {clearStats.total} poin
              </dd>
            </dl>
            <button
              type="button"
              onClick={handleConfirmNext}
              disabled={isSubmittingFinal}
              className="btn-signal w-full text-base"
            >
              {isSubmittingFinal
                ? 'Mengirim Skor ke Server...'
                : levelCfg.level < 5
                ? `Lanjut ke Level ${levelCfg.level + 1}`
                : 'Kirim Solusi & Lihat Peringkat'}
            </button>
          </div>
        ) : (
          /* Tactile Thumb Deck */
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => appendCommand('L')}
                disabled={runState === 'running' || queue.length >= levelCfg.maxSteps}
                className="btn-tactile flex-col py-2.5 text-xs sm:text-sm"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M9 14L4 9l5-5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M20 20v-7a4 4 0 0 0-4-4H4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Belok Kiri</span>
              </button>

              <button
                type="button"
                onClick={() => appendCommand('F')}
                disabled={runState === 'running' || queue.length >= levelCfg.maxSteps}
                className="btn-tactile flex-col py-2.5 text-xs sm:text-sm border-telemetry"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M12 19V5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M5 12l7-7 7 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Maju 1 Petak</span>
              </button>

              <button
                type="button"
                onClick={() => appendCommand('R')}
                disabled={runState === 'running' || queue.length >= levelCfg.maxSteps}
                className="btn-tactile flex-col py-2.5 text-xs sm:text-sm"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M15 14l5-5-5-5" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M4 20v-7a4 4 0 0 1 4-4h12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>Belok Kanan</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={undoLast}
                disabled={runState === 'running' || queue.length === 0}
                className="btn-tactile text-xs sm:text-sm"
              >
                Hapus Terakhir
              </button>
              <button
                type="button"
                onClick={clearQueue}
                disabled={runState === 'running' || (queue.length === 0 && runState === 'idle')}
                className="btn-tactile text-xs sm:text-sm"
              >
                Reset Posisi & Antrean
              </button>
            </div>

            <button
              type="button"
              onClick={runSimulation}
              disabled={runState === 'running' || queue.length === 0}
              className="btn-signal w-full text-base"
            >
              {runState === 'running' ? 'Menjalankan Robot...' : 'Jalankan Program'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
