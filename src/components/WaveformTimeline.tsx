import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AudioSourceSpec, StudioSceneBeat } from '../story/studioTypes';
import { decodeAudioBlob, extractRmsPeaks } from '../audio/rmsSync';

interface WaveformTimelineProps {
  projectId: string;
  audioSource: AudioSourceSpec;
  resolvedAudioUrl: string;
  durationSec: number;
  currentTime: number;
  scenes: StudioSceneBeat[];
  onSeek: (timeSec: number) => void;
  onAdjustBoundary?: (boundaryIndex: number, newTimeSec: number) => void;
}

const PEAK_BINS = 112;
const peaksCache = new Map<string, number[]>();

export const WaveformTimeline: React.FC<WaveformTimelineProps> = ({
  projectId,
  audioSource,
  resolvedAudioUrl,
  durationSec,
  currentTime,
  scenes,
  onSeek,
  onAdjustBoundary,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cacheKey =
    audioSource.kind === 'url' ? `${projectId}:${audioSource.url}` : `${projectId}:blob:${resolvedAudioUrl}`;

  const [peaks, setPeaks] = useState<number[]>(() => peaksCache.get(cacheKey) ?? []);
  const [draggingBoundary, setDraggingBoundary] = useState<{
    idx: number;
    time: number;
  } | null>(null);
  const [hoveredBoundary, setHoveredBoundary] = useState<number | null>(null);

  useEffect(() => {
    const cached = peaksCache.get(cacheKey);
    if (cached) {
      setPeaks(cached);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        let blob: Blob;
        if (audioSource.kind === 'blob') {
          blob = audioSource.blob;
        } else {
          const resp = await fetch(audioSource.url);
          if (!resp.ok) return;
          blob = await resp.blob();
        }
        const buf = await decodeAudioBlob(blob);
        if (cancelled) return;
        const computed = extractRmsPeaks(buf, PEAK_BINS);
        peaksCache.set(cacheKey, computed);
        setPeaks(computed);
      } catch {
        // Fallback flat envelope if audio decode unavailable
        if (!cancelled) {
          setPeaks(
            Array.from({ length: PEAK_BINS }, (_, i) =>
              Number((0.28 + Math.abs(Math.sin(i * 0.43)) * 0.44).toFixed(2)),
            ),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [audioSource, cacheKey]);

  const safeDuration = Math.max(0.5, durationSec);
  const progressPct = Math.max(0, Math.min(100, (currentTime / safeDuration) * 100));

  const timeFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return ratio * safeDuration;
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).dataset.boundaryHandle === '1') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeek(timeFromClientX(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1 || draggingBoundary) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      onSeek(timeFromClientX(e.clientX));
    }
  };

  const handleBoundaryPointerDown = (
    boundaryIdx: number,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!onAdjustBoundary) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingBoundary({ idx: boundaryIdx, time: scenes[boundaryIdx].start });
  };

  const handleBoundaryPointerMove = (
    boundaryIdx: number,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!draggingBoundary || draggingBoundary.idx !== boundaryIdx || !onAdjustBoundary) return;
    e.stopPropagation();
    const prevScene = scenes[boundaryIdx - 1];
    const currScene = scenes[boundaryIdx];
    if (!prevScene || !currScene) return;
    const minT = prevScene.start + 0.45;
    const maxT = currScene.end - 0.45;
    if (minT >= maxT) return;
    const nextT = Number(Math.max(minT, Math.min(maxT, timeFromClientX(e.clientX))).toFixed(2));
    setDraggingBoundary({ idx: boundaryIdx, time: nextT });
    onAdjustBoundary(boundaryIdx, nextT);
  };

  const handleBoundaryPointerUp = (
    boundaryIdx: number,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (draggingBoundary?.idx === boundaryIdx) {
      e.stopPropagation();
      setDraggingBoundary(null);
    }
  };

  const bars = useMemo(() => {
    if (peaks.length > 0) return peaks;
    return Array.from({ length: PEAK_BINS }, () => 0.22);
  }, [peaks]);

  return (
    <div
      ref={trackRef}
      onPointerDown={handleTrackPointerDown}
      onPointerMove={handleTrackPointerMove}
      role="slider"
      aria-label="Audio waveform and beat timeline"
      aria-valuemin={0}
      aria-valuemax={Number(safeDuration.toFixed(2))}
      aria-valuenow={Number(currentTime.toFixed(2))}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onSeek(Math.max(0, currentTime - 0.5));
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onSeek(Math.min(safeDuration, currentTime + 0.5));
        }
      }}
      className="relative h-9 flex-1 select-none overflow-hidden rounded-lg border border-zinc-800 bg-[#0d1018] cursor-pointer"
    >
      {/* RMS Energy Bars */}
      <div className="pointer-events-none flex h-full w-full items-center gap-[1.5px] px-1">
        {bars.map((amp, i) => {
          const barPct = ((i + 0.5) / bars.length) * 100;
          const isPlayed = barPct <= progressPct;
          const hPct = Math.max(12, Math.round(amp * 84));
          return (
            <div
              key={i}
              className={`flex-1 rounded-[1px] ${
                isPlayed ? 'bg-emerald-400/85' : 'bg-zinc-700/75'
              }`}
              style={{ height: `${hPct}%` }}
            />
          );
        })}
      </div>

      {/* Scene Cut Dividers & Draggable Handles */}
      {scenes.map((sc, idx) => {
        if (idx === 0) return null;
        const cutPct = Math.max(0.5, Math.min(99.5, (sc.start / safeDuration) * 100));
        const isDragging = draggingBoundary?.idx === idx;
        const isHovered = hoveredBoundary === idx;
        return (
          <button
            key={sc.id}
            type="button"
            data-boundary-handle="1"
            title={`${scenes[idx - 1]?.title ?? ''} | ${sc.title} (${sc.start.toFixed(2)}s · drag to adjust)`}
            onPointerDown={(e) => handleBoundaryPointerDown(idx, e)}
            onPointerMove={(e) => handleBoundaryPointerMove(idx, e)}
            onPointerUp={(e) => handleBoundaryPointerUp(idx, e)}
            onMouseEnter={() => setHoveredBoundary(idx)}
            onMouseLeave={() => setHoveredBoundary((prev) => (prev === idx ? null : prev))}
            className="group absolute inset-y-0 z-10 w-2 -translate-x-1/2 cursor-ew-resize focus:outline-none"
            style={{ left: `${cutPct}%` }}
            aria-label={`Adjust cut before ${sc.title}`}
          >
            <span
              className={`mx-auto block h-full w-px transition-colors ${
                isDragging
                  ? 'bg-amber-400'
                  : isHovered
                    ? 'bg-zinc-200'
                    : 'bg-zinc-600/70'
              }`}
            />
          </button>
        );
      })}

      {/* Drag Time Readout Chip */}
      {draggingBoundary && (
        <div
          className="pointer-events-none absolute top-0.5 z-20 -translate-x-1/2 rounded bg-zinc-950/90 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-amber-300 border border-amber-500/40"
          style={{
            left: `${Math.max(8, Math.min(92, (draggingBoundary.time / safeDuration) * 100))}%`,
          }}
        >
          {draggingBoundary.time.toFixed(2)}s
        </div>
      )}

      {/* Playhead Line */}
      <div
        className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)]"
        style={{ left: `${progressPct}%` }}
      />
    </div>
  );
};
