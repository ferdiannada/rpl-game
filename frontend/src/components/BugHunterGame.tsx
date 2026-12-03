import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BUG_HUNTER_LEVELS } from '../data/bugHunterLevels';
import { LevelSubmission } from '../types';

interface BugHunterGameProps {
  currentLevel: number;
  initialSelection: { blockId: string; fixId: string } | null;
  initialAttempts: number;
  levelStartedAt: number;
  onSyncDraft: (selection: { blockId: string; fixId: string } | null, attempts: number) => void;
  onLevelComplete: (submission: LevelSubmission) => void;
  isSubmittingFinal: boolean;
}

export const BugHunterGame: React.FC<BugHunterGameProps> = ({
  currentLevel,
  initialSelection,
  initialAttempts,
  levelStartedAt,
  onSyncDraft,
  onLevelComplete,
  isSubmittingFinal,
}) => {
  const levelCfg = useMemo(
    () => BUG_HUNTER_LEVELS.find((l) => l.level === currentLevel) ?? BUG_HUNTER_LEVELS[0],
    [currentLevel]
  );

  const [inspectedBlockId, setInspectedBlockId] = useState<string | null>(
    initialSelection?.blockId ?? null
  );
  const [appliedPatch, setAppliedPatch] = useState<{ blockId: string; fixId: string } | null>(
    initialSelection
  );
  const [failedAttempts, setFailedAttempts] = useState<number>(initialAttempts);
  const [elapsedSec, setElapsedSec] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() - levelStartedAt) / 1000))
  );

  const [simState, setSimState] = useState<'idle' | 'tracing' | 'failed' | 'cleared'>('idle');
  const [activeTraceIndex, setActiveTraceIndex] = useState<number>(-1);
  const [simResult, setSimResult] = useState<{
    actualOutput: string;
    reason: string;
  } | null>(null);
  const [clearStats, setClearStats] = useState<{
    durationMs: number;
    base: number;
    bonus: number;
    penalty: number;
    total: number;
  } | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setInspectedBlockId(initialSelection?.blockId ?? null);
    setAppliedPatch(initialSelection);
    setFailedAttempts(initialAttempts);
    setSimState('idle');
    setActiveTraceIndex(-1);
    setSimResult(null);
    setClearStats(null);
  }, [levelCfg, currentLevel]);

  useEffect(() => {
    if (simState === 'cleared') return;
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - levelStartedAt) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [levelStartedAt, simState]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const inspectedBlock = useMemo(
    () => levelCfg.blocks.find((b) => b.id === inspectedBlockId) ?? null,
    [levelCfg, inspectedBlockId]
  );

  const selectBlockToInspect = (blockId: string) => {
    if (simState === 'tracing' || simState === 'cleared') return;
    setInspectedBlockId(blockId);
    if (simState === 'failed') {
      setSimState('idle');
      setActiveTraceIndex(-1);
    }
  };

  const choosePatchOption = (blockId: string, fixId: string) => {
    if (simState === 'tracing' || simState === 'cleared') return;
    const nextPatch = { blockId, fixId };
    setAppliedPatch(nextPatch);
    setSimState('idle');
    setSimResult(null);
    setActiveTraceIndex(-1);
    onSyncDraft(nextPatch, failedAttempts);
  };

  const clearPatch = () => {
    if (simState === 'tracing' || simState === 'cleared') return;
    setAppliedPatch(null);
    setSimState('idle');
    setSimResult(null);
    setActiveTraceIndex(-1);
    onSyncDraft(null, failedAttempts);
  };

  const runBugTrace = () => {
    if (simState === 'tracing' || simState === 'cleared') return;
    if (!appliedPatch) {
      setSimState('failed');
      setSimResult({
        actualOutput: levelCfg.defaultBuggyOutput,
        reason: 'Ketuk salah satu baris kode yang dicurigai bug lalu pilih 1 perbaikan sebelum menguji.',
      });
      return;
    }

    setSimState('tracing');
    setSimResult(null);
    setActiveTraceIndex(0);

    const patchedBlock = levelCfg.blocks.find((b) => b.id === appliedPatch.blockId);
    const chosenOpt = patchedBlock?.options.find((o) => o.id === appliedPatch.fixId);
    const isCorrect =
      appliedPatch.blockId === levelCfg.buggyBlockId &&
      appliedPatch.fixId === levelCfg.correctFixId;

    let cursor = 0;
    const stepNext = () => {
      cursor += 1;
      if (cursor < levelCfg.blocks.length) {
        setActiveTraceIndex(cursor);
        timerRef.current = window.setTimeout(stepNext, 260);
        return;
      }

      if (isCorrect) {
        const durMs = Math.max(1000, Date.now() - levelStartedAt);
        const sec = Math.floor(durMs / 1000);
        const bonus = Math.max(0, Math.min(100, 100 - sec));
        const penalty = failedAttempts * 10;
        const total = Math.max(50, Math.min(200, 100 + bonus - penalty));
        setSimState('cleared');
        setSimResult({
          actualOutput: levelCfg.expectedOutput,
          reason: 'Bug berhasil diperbaiki! Aliran data menghasilkan output kasir yang akurat.',
        });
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
        onSyncDraft(appliedPatch, nextFails);
        setSimState('failed');
        setSimResult({
          actualOutput: chosenOpt?.simulatedOutput ?? levelCfg.defaultBuggyOutput,
          reason:
            chosenOpt?.failureReason ??
            'Perbaikan tersebut belum mengatasi sumber bug utama pada kasus kantin ini.',
        });
      }
    };

    timerRef.current = window.setTimeout(stepNext, 260);
  };

  const handleConfirmNext = () => {
    if (!clearStats || !appliedPatch) return;
    onLevelComplete({
      level: levelCfg.level,
      selected_block: appliedPatch.blockId,
      selected_fix: appliedPatch.fixId,
      failed_attempts: failedAttempts,
      duration_ms: clearStats.durationMs,
    });
  };

  const estSpeedBonus = Math.max(0, 100 - elapsedSec);

  return (
    <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* Left Column: Case Brief & Animated Logic Pipeline */}
      <section
        aria-label={`Kasus Bug Level ${levelCfg.level}`}
        className="lg:col-span-7 workbench-panel p-3.5 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b-2 border-edge/40">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-telemetry text-white">
                KASUS {levelCfg.level}/5
              </span>
              <span className="text-xs font-bold text-muted">{levelCfg.conceptTag}</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold mt-1 leading-tight">
              {levelCfg.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 font-mono text-xs sm:text-sm">
            <div className="px-2.5 py-1 rounded bg-tray border border-edge font-semibold">
              Waktu: {elapsedSec}d (+{estSpeedBonus})
            </div>
            <div className="px-2.5 py-1 rounded bg-tray border border-edge font-semibold">
              Salah: {failedAttempts}
            </div>
          </div>
        </div>

        <p className="text-sm text-muted leading-relaxed mb-3">{levelCfg.story}</p>

        {/* Data Test Packet Header */}
        <div className="p-2.5 rounded-lg bg-tray border-2 border-edge mb-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span className="font-bold text-ink">DATA UJI: {levelCfg.testInputBadge}</span>
          <span className="font-bold text-verified-text">
            TARGET: {levelCfg.expectedOutput}
          </span>
        </div>

        {/* Interactive Logic Blocks with Animated Data Packet Trace */}
        <div className="relative space-y-2.5" role="list" aria-label="Susunan Blok Logika Program">
          {levelCfg.blocks.map((blk, idx) => {
            const isInspected = inspectedBlockId === blk.id;
            const isPatched = appliedPatch?.blockId === blk.id;
            const patchedOpt = isPatched
              ? blk.options.find((o) => o.id === appliedPatch?.fixId)
              : null;
            const isPacketHere = simState === 'tracing' && activeTraceIndex === idx;
            const isFailedAtBug =
              simState === 'failed' && appliedPatch && blk.id === appliedPatch.blockId;

            return (
              <div key={blk.id} role="listitem" className="relative">
                {idx > 0 && (
                  <div className="flex justify-center -my-1.5 pointer-events-none" aria-hidden="true">
                    <div
                      className={`w-1 h-3 transition-colors duration-200 ${
                        simState === 'tracing' && activeTraceIndex >= idx
                          ? 'bg-telemetry'
                          : 'bg-edge/50'
                      }`}
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={simState === 'tracing' || simState === 'cleared'}
                  onClick={() => selectBlockToInspect(blk.id)}
                  className={`w-full text-left p-3 rounded-lg border-2 transition-all min-h-[56px] ${
                    isPacketHere
                      ? 'border-telemetry bg-telemetry-soft scale-[1.01]'
                      : isFailedAtBug
                      ? 'border-fault bg-fault-soft recoil-E'
                      : isPatched
                      ? 'border-verified bg-verified-soft'
                      : isInspected
                      ? 'border-frame bg-tray'
                      : 'border-edge bg-surface hover:bg-tray/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-xs font-extrabold text-muted">
                      BARIS {blk.lineNumber}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isPacketHere && (
                        <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-telemetry text-white">
                          PAKET DATA LEWAT
                        </span>
                      )}
                      {isPatched && (
                        <span className="font-mono text-[11px] font-extrabold px-2 py-0.5 rounded bg-verified text-white">
                          DIPERBAIKI
                        </span>
                      )}
                      {!isPatched && isInspected && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded border border-edge bg-surface">
                          DIPILIH
                        </span>
                      )}
                    </div>
                  </div>

                  {patchedOpt ? (
                    <div className="space-y-1">
                      <div className="font-mono text-xs line-through text-muted opacity-80">
                        {blk.originalCode}
                      </div>
                      <div className="font-mono text-sm font-bold text-verified-text">
                        {patchedOpt.code}
                      </div>
                    </div>
                  ) : (
                    <div className="font-mono text-sm font-bold text-ink">{blk.originalCode}</div>
                  )}

                  {isPacketHere && (
                    <div className="mt-1.5 text-xs font-medium text-telemetry-text">
                      Telusur: {blk.traceNote}
                    </div>
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Simulated Output Terminal */}
        <div className="mt-3.5 p-3 rounded-lg border-2 border-edge bg-tray text-xs sm:text-sm space-y-1">
          <div className="flex items-center justify-between font-mono font-bold">
            <span>HASIL SIMULASI KASIR:</span>
            <span
              className={
                simState === 'cleared'
                  ? 'text-verified-text'
                  : simState === 'failed'
                  ? 'text-fault-text'
                  : 'text-muted'
              }
            >
              {simState === 'tracing'
                ? 'MENELUSURI BLOK...'
                : simState === 'cleared'
                ? '[SESUAI TARGET]'
                : simState === 'failed'
                ? '[MASIH ERROR]'
                : '[BELUM DIUJI]'}
            </span>
          </div>
          <p className="font-mono font-bold text-ink">
            {simResult ? simResult.actualOutput : levelCfg.defaultBuggyOutput}
          </p>
        </div>
      </section>

      {/* Right Column: Patch Inspector & Run Button */}
      <section
        aria-label="Panel Perbaikan Kode"
        className="lg:col-span-5 workbench-panel p-3.5 sm:p-5 flex flex-col gap-4"
      >
        <div>
          <h3 className="text-base font-extrabold">Meja Inspeksi Kode</h3>
          <p className="text-xs text-muted mt-0.5">
            1. Ketuk baris yang dicurigai bug di sebelah kiri. 2. Pilih pengganti yang benar lalu tekan{' '}
            <strong>Uji Perbaikan</strong>.
          </p>
        </div>

        {!inspectedBlock ? (
          <div className="p-5 rounded-lg bg-tray border-2 border-dashed border-edge text-center text-sm text-muted">
            Belum ada baris yang dipilih. Ketuk <strong>Baris 1, 2, 3, atau 4</strong> pada susunan logika untuk melihat pilihan perbaikan.
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-extrabold text-telemetry-text">
                OPSI PENGGANTI BARIS {inspectedBlock.lineNumber}
              </span>
              {appliedPatch && (
                <button
                  type="button"
                  onClick={clearPatch}
                  disabled={simState === 'tracing' || simState === 'cleared'}
                  className="text-xs font-bold underline text-muted hover:text-ink min-h-[44px] px-2.5 inline-flex items-center"
                >
                  Batalkan Pilihan
                </button>
              )}
            </div>

            {inspectedBlock.options.map((opt) => {
              const selected =
                appliedPatch?.blockId === inspectedBlock.id && appliedPatch?.fixId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={simState === 'tracing' || simState === 'cleared'}
                  onClick={() => choosePatchOption(inspectedBlock.id, opt.id)}
                  className={`w-full text-left p-3 rounded-lg border-2 min-h-[52px] font-mono text-xs sm:text-sm font-bold transition-colors ${
                    selected
                      ? 'border-verified bg-verified-soft text-verified-text'
                      : 'border-edge bg-surface text-ink hover:bg-tray'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span className="shrink-0">{selected ? '[x]' : '[ ]'}</span>
                    <span>{opt.code}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {simResult && (
          <div
            role="status"
            aria-live="assertive"
            className={`p-3 rounded-lg border-2 text-sm font-semibold leading-snug ${
              simState === 'cleared'
                ? 'bg-verified-soft border-verified text-verified-text'
                : 'bg-fault-soft border-fault text-fault-text'
            }`}
          >
            <span className="font-mono font-extrabold mr-1.5">
              {simState === 'cleared' ? '[BERHASIL]' : '[ANALISIS]'}
            </span>
            {simResult.reason}
          </div>
        )}

        {simState === 'cleared' && clearStats ? (
          <div className="p-4 rounded-lg bg-surface border-2 border-verified space-y-3">
            <h4 className="font-extrabold text-base text-verified-text">
              Rincian Skor Kasus {levelCfg.level}
            </h4>
            <dl className="grid grid-cols-2 gap-y-1.5 text-sm font-medium">
              <dt className="text-muted">Poin Dasar Selesai</dt>
              <dd className="text-right font-mono font-bold">+{clearStats.base}</dd>
              <dt className="text-muted">Bonus Kecepatan</dt>
              <dd className="text-right font-mono font-bold text-verified-text">
                +{clearStats.bonus}
              </dd>
              <dt className="text-muted">Penalti Uji Gagal ({failedAttempts}x)</dt>
              <dd className="text-right font-mono font-bold text-fault-text">
                -{clearStats.penalty}
              </dd>
              <dt className="pt-2 border-t border-edge/40 font-extrabold text-ink">
                Estimasi Skor Kasus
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
                ? `Lanjut ke Kasus ${levelCfg.level + 1}`
                : 'Kirim Solusi & Lihat Peringkat'}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={runBugTrace}
            disabled={simState === 'tracing'}
            className="btn-signal w-full text-base"
          >
            {simState === 'tracing' ? 'Menguji Aliran Data...' : 'Uji Perbaikan'}
          </button>
        )}
      </section>
    </div>
  );
};
