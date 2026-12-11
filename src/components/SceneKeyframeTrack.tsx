import React, { useMemo, useState } from 'react';
import { Diamond, Plus, Trash2 } from 'lucide-react';
import type {
  ActorKeyframe,
  CharacterAnimOverride,
  KeyframeEasingId,
} from '../story/directorStore';
import { KEYFRAME_EASING_OPTIONS } from '../three/animeAnimationEngine';

interface SceneKeyframeTrackProps {
  sceneId: number;
  sceneU: number;
  sceneStartSec: number;
  sceneDurationSec: number;
  charOv: CharacterAnimOverride;
  onChange: (next: CharacterAnimOverride) => void;
  onSeekToTime?: (timeSec: number) => void;
}

export const SceneKeyframeTrack: React.FC<SceneKeyframeTrackProps> = ({
  sceneId,
  sceneU,
  sceneStartSec,
  sceneDurationSec,
  charOv,
  onChange,
  onSeekToTime,
}) => {
  const keyframes = useMemo(
    () => [...(charOv.keyframes ?? [])].sort((a, b) => a.u - b.u),
    [charOv.keyframes],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedKey = useMemo(
    () => keyframes.find((k) => k.id === selectedId) ?? keyframes[0] ?? null,
    [keyframes, selectedId],
  );

  const clampedU = Math.max(0, Math.min(1, sceneU));

  const seekToU = (u: number) => {
    if (!onSeekToTime) return;
    const targetSec = sceneStartSec + Math.max(0, Math.min(1, u)) * Math.max(0.05, sceneDurationSec);
    onSeekToTime(targetSec);
  };

  const handleCaptureKey = () => {
    const uRounded = Number(clampedU.toFixed(3));
    const existingIdx = keyframes.findIndex((k) => Math.abs(k.u - uRounded) < 0.025);
    const id = existingIdx >= 0 ? keyframes[existingIdx].id : `kf_${Date.now().toString(36)}`;
    const captured: ActorKeyframe = {
      id,
      u: uRounded,
      easing: existingIdx >= 0 ? keyframes[existingIdx].easing : 'anime_snap',
      posDelta:
        existingIdx >= 0 && keyframes[existingIdx].posDelta
          ? [...keyframes[existingIdx].posDelta!]
          : [
              Number((charOv.moveEndDelta[0] * clampedU).toFixed(2)),
              Number((charOv.moveEndDelta[1] * clampedU).toFixed(2)),
              Number((charOv.moveEndDelta[2] * clampedU).toFixed(2)),
            ],
      rotYDelta:
        existingIdx >= 0 && keyframes[existingIdx].rotYDelta !== undefined
          ? keyframes[existingIdx].rotYDelta
          : Number((charOv.endRotYDelta * clampedU).toFixed(2)),
      posePreset: charOv.posePreset !== 'auto' ? charOv.posePreset : undefined,
      expressionOverride:
        charOv.expressionOverride !== 'auto' ? charOv.expressionOverride : undefined,
      spinePitchDelta: Number(charOv.spinePitchDelta.toFixed(2)),
      headYawDelta: Number(charOv.headYawDelta.toFixed(2)),
      headPitchDelta: Number(charOv.headPitchDelta.toFixed(2)),
      armRaiseL: Number(charOv.armRaiseL.toFixed(2)),
      armRaiseR: Number(charOv.armRaiseR.toFixed(2)),
    };

    const nextKeys =
      existingIdx >= 0
        ? keyframes.map((k, idx) => (idx === existingIdx ? captured : k))
        : [...keyframes, captured].sort((a, b) => a.u - b.u);

    onChange({ ...charOv, keyframes: nextKeys });
    setSelectedId(id);
  };

  const updateKey = (id: string, patch: Partial<ActorKeyframe>) => {
    const nextKeys = keyframes
      .map((k) => (k.id === id ? { ...k, ...patch } : k))
      .sort((a, b) => a.u - b.u);
    onChange({ ...charOv, keyframes: nextKeys });
  };

  const deleteKey = (id: string) => {
    const nextKeys = keyframes.filter((k) => k.id !== id);
    onChange({ ...charOv, keyframes: nextKeys });
    if (selectedId === id) setSelectedId(nextKeys[0]?.id ?? null);
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const clickU = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekToU(clickU);
  };

  return (
    <div className="space-y-2 border-t border-zinc-800/90 pt-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
          <Diamond className="h-3 w-3 text-amber-400 shrink-0" />
          <span>Scene {sceneId} Keyframe Track</span>
          <span className="font-mono-tabular text-[10px] font-normal text-zinc-400">
            {keyframes.length} keys · {Math.round(clampedU * 100)}%
          </span>
        </div>
        <button
          type="button"
          onClick={handleCaptureKey}
          className="flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10.5px] font-medium text-amber-200 hover:bg-amber-400/25 whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          <span>Add Key</span>
        </button>
      </div>

      {/* Interactive normalized scene rail (0% .. 100%) */}
      <div
        onClick={handleTrackClick}
        title="Click rail to scrub within scene; click diamonds to edit keyframe"
        className="relative h-8 w-full rounded-lg border border-zinc-800 bg-zinc-950/90 cursor-pointer select-none overflow-hidden"
      >
        {/* Quarter tick hairlines */}
        {[25, 50, 75].map((pct) => (
          <div
            key={pct}
            style={{ left: `${pct}%` }}
            className="pointer-events-none absolute top-0 bottom-0 w-px bg-zinc-800/80"
          />
        ))}

        {/* Horizontal center guide */}
        <div className="pointer-events-none absolute left-2 right-2 top-1/2 h-px bg-zinc-800" />

        {/* Live playhead bar */}
        <div
          style={{ left: `${clampedU * 100}%` }}
          className="pointer-events-none absolute top-0 bottom-0 w-0.5 -translate-x-1/2 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
        />

        {/* Keyframe diamond markers */}
        {keyframes.map((kf) => {
          const isSel = selectedKey?.id === kf.id;
          return (
            <button
              key={kf.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedId(kf.id);
                seekToU(kf.u);
              }}
              style={{ left: `${kf.u * 100}%` }}
              title={`Key @ ${Math.round(kf.u * 100)}% (${kf.easing})`}
              className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-transform cursor-pointer ${
                isSel
                  ? 'scale-125 border-amber-200 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]'
                  : 'border-emerald-200/80 bg-emerald-500 hover:scale-110'
              }`}
            />
          );
        })}
      </div>

      {/* Selected Keyframe Editor */}
      {selectedKey ? (
        <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/70 p-2">
          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <span className="font-mono-tabular text-amber-300">
              Key @ {Math.round(selectedKey.u * 100)}% (
              {(sceneStartSec + selectedKey.u * sceneDurationSec).toFixed(2)}s)
            </span>
            <div className="flex items-center gap-1.5">
              <select
                value={selectedKey.easing}
                onChange={(e) =>
                  updateKey(selectedKey.id, { easing: e.target.value as KeyframeEasingId })
                }
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-200 focus:border-amber-400 focus:outline-none"
              >
                {KEYFRAME_EASING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => deleteKey(selectedKey.id)}
                title="Delete selected keyframe"
                className="rounded border border-zinc-700 p-1 text-zinc-400 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 text-[10px] text-zinc-400">
            {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
              const val = selectedKey.posDelta?.[idx] ?? 0;
              return (
                <label key={axis} className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>Pos {axis}</span>
                    <span className="font-mono-tabular text-zinc-300">{val.toFixed(2)}m</span>
                  </span>
                  <input
                    type="range"
                    min={-4}
                    max={4}
                    step={0.05}
                    value={val}
                    onChange={(e) => {
                      const nextPos: [number, number, number] = [
                        ...(selectedKey.posDelta ?? [0, 0, 0]),
                      ];
                      nextPos[idx] = Number(e.target.value);
                      updateKey(selectedKey.id, { posDelta: nextPos });
                    }}
                    className="w-full accent-amber-400"
                  />
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[10px] text-zinc-400">
            <label className="flex flex-col gap-0.5">
              <span className="flex justify-between">
                <span>Time Position</span>
                <span className="font-mono-tabular text-zinc-300">
                  {Math.round(selectedKey.u * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={selectedKey.u}
                onChange={(e) => {
                  const nextU = Number(e.target.value);
                  updateKey(selectedKey.id, { u: nextU });
                  seekToU(nextU);
                }}
                className="w-full accent-cyan-400"
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="flex justify-between">
                <span>Turn Yaw</span>
                <span className="font-mono-tabular text-zinc-300">
                  {Math.round(((selectedKey.rotYDelta ?? 0) * 180) / Math.PI)}°
                </span>
              </span>
              <input
                type="range"
                min={-3.14}
                max={3.14}
                step={0.05}
                value={selectedKey.rotYDelta ?? 0}
                onChange={(e) =>
                  updateKey(selectedKey.id, { rotYDelta: Number(e.target.value) })
                }
                className="w-full accent-amber-400"
              />
            </label>
          </div>
        </div>
      ) : (
        <p className="text-[10.5px] text-zinc-500">
          Scrub anywhere in Scene {sceneId} and click <span className="text-zinc-300">Add Key</span>{' '}
          to animate actor positions, turns, and poses with anime anticipation &amp; overshoot.
        </p>
      )}
    </div>
  );
};
