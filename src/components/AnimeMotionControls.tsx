import React, { useState } from 'react';
import { Activity, Crosshair, Eye, Film, Plus, Trash2, Zap } from 'lucide-react';
import {
  type ActorClipItem,
  type CharacterAnimOverride,
  DEFAULT_HEAD_LOOK_AT,
  DEFAULT_IK_TARGET,
  type EditableObjectId,
  type HeadLookAtBinding,
  type IkTargetBinding,
  type MotionClipId,
  type MotionStyleId,
} from '../story/directorStore';
import { MOTION_CLIP_CATALOG } from '../three/animeAnimationEngine';
import { SceneKeyframeTrack } from './SceneKeyframeTrack';

interface AnimeMotionControlsProps {
  sceneId: number;
  sceneU: number;
  sceneStartSec: number;
  sceneDurationSec: number;
  actorId: EditableObjectId;
  charOv: CharacterAnimOverride;
  objectEntries: { id: string; label: string }[];
  showMotionOverlay: boolean;
  onToggleMotionOverlay: () => void;
  onChange: (next: CharacterAnimOverride) => void;
  onSeekToTime?: (timeSec: number) => void;
}

const MOTION_STYLE_CHOICES: Array<{ id: MotionStyleId; label: string }> = [
  { id: 'anime_snappy', label: 'Anime Snappy' },
  { id: 'cinema_smooth', label: 'Cinema Smooth' },
  { id: 'stepped_comic', label: '12fps Stepped' },
  { id: 'raw', label: 'Raw Direct' },
];

export const AnimeMotionControls: React.FC<AnimeMotionControlsProps> = ({
  sceneId,
  sceneU,
  sceneStartSec,
  sceneDurationSec,
  actorId,
  charOv,
  objectEntries,
  showMotionOverlay,
  onToggleMotionOverlay,
  onChange,
  onSeekToTime,
}) => {
  const [newClipId, setNewClipId] = useState<MotionClipId>('anime_punch_combo');
  const clips = charOv.clips ?? [];
  const leftIK: IkTargetBinding = charOv.leftHandIK ?? { ...DEFAULT_IK_TARGET };
  const rightIK: IkTargetBinding = charOv.rightHandIK ?? { ...DEFAULT_IK_TARGET };
  const lookAt: HeadLookAtBinding = charOv.headLookAt ?? { ...DEFAULT_HEAD_LOOK_AT };

  const targetCandidates = objectEntries.filter((e) => e.id !== actorId);

  const handleAddClip = () => {
    const meta = MOTION_CLIP_CATALOG.find((m) => m.id === newClipId);
    const startU = Number(Math.max(0, Math.min(0.75, sceneU)).toFixed(2));
    const endU = Number(Math.min(1, startU + 0.35).toFixed(2));
    const item: ActorClipItem = {
      id: `clip_${Date.now().toString(36)}`,
      clipId: newClipId,
      startU,
      endU: Math.max(startU + 0.08, endU),
      weight: 0.92,
      speed: 1.0,
      layer: meta?.defaultLayer ?? 'upper_body',
      fadeInU: 0.08,
      fadeOutU: 0.1,
    };
    onChange({ ...charOv, clips: [...clips, item] });
  };

  const updateClip = (id: string, patch: Partial<ActorClipItem>) => {
    onChange({
      ...charOv,
      clips: clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const removeClip = (id: string) => {
    onChange({
      ...charOv,
      clips: clips.filter((c) => c.id !== id),
    });
  };

  const renderHandIkRow = (
    label: string,
    accentClass: string,
    binding: IkTargetBinding,
    field: 'leftHandIK' | 'rightHandIK',
  ) => {
    const patch = (next: Partial<IkTargetBinding>) =>
      onChange({ ...charOv, [field]: { ...binding, ...next } });

    return (
      <div className="space-y-1.5 rounded-lg border border-zinc-800/90 bg-zinc-950/60 p-2">
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-200 cursor-pointer">
            <input
              type="checkbox"
              checked={binding.enabled}
              onChange={(e) => patch({ enabled: e.target.checked })}
              className="accent-cyan-400 cursor-pointer"
            />
            <span className={accentClass}>{label}</span>
          </label>
          {binding.enabled && (
            <span className="font-mono-tabular text-[10px] text-zinc-400">
              W {Math.round(binding.weight * 100)}%
            </span>
          )}
        </div>

        {binding.enabled && (
          <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={binding.mode}
                onChange={(e) => patch({ mode: e.target.value as 'object' | 'world' })}
                className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10.5px] text-zinc-200"
              >
                <option value="object">Lock to Prop / Actor</option>
                <option value="world">World Coordinates</option>
              </select>

              {binding.mode === 'object' ? (
                <select
                  value={binding.targetObjectId ?? targetCandidates[0]?.id ?? ''}
                  onChange={(e) => patch({ targetObjectId: e.target.value || undefined })}
                  className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10.5px] text-zinc-200"
                >
                  {targetCandidates.map((obj) => (
                    <option key={obj.id} value={obj.id}>
                      {obj.label}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-center justify-end font-mono-tabular text-[10px] text-zinc-400">
                  ({binding.worldPos.map((n) => n.toFixed(1)).join(', ')})
                </div>
              )}
            </div>

            {binding.mode === 'world' ? (
              <div className="grid grid-cols-3 gap-1.5 text-[10px] text-zinc-400">
                {(['X', 'Y', 'Z'] as const).map((ax, idx) => (
                  <label key={ax} className="flex flex-col gap-0.5">
                    <span>
                      {ax} <strong className="font-mono-tabular text-zinc-300">{binding.worldPos[idx].toFixed(2)}</strong>
                    </span>
                    <input
                      type="range"
                      min={idx === 1 ? 0 : -3.5}
                      max={idx === 1 ? 2.6 : 3.5}
                      step={0.05}
                      value={binding.worldPos[idx]}
                      onChange={(e) => {
                        const nextPos: [number, number, number] = [...binding.worldPos];
                        nextPos[idx] = Number(e.target.value);
                        patch({ worldPos: nextPos });
                      }}
                      className="w-full accent-cyan-400"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 text-[10px] text-zinc-400">
                <label className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>IK Weight</span>
                    <span className="font-mono-tabular text-zinc-300">
                      {Math.round(binding.weight * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={binding.weight}
                    onChange={(e) => patch({ weight: Number(e.target.value) })}
                    className="w-full accent-cyan-400"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="flex justify-between">
                    <span>Height Offset</span>
                    <span className="font-mono-tabular text-zinc-300">
                      {binding.offset[1].toFixed(2)}m
                    </span>
                  </span>
                  <input
                    type="range"
                    min={-0.8}
                    max={0.8}
                    step={0.04}
                    value={binding.offset[1]}
                    onChange={(e) =>
                      patch({ offset: [binding.offset[0], Number(e.target.value), binding.offset[2]] })
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-zinc-900/75 p-3">
      {/* Header + Live 3D Visualizer Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
          <Zap className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>Anime Motion &amp; IK Engine</span>
        </div>
        <button
          type="button"
          onClick={onToggleMotionOverlay}
          title="Toggle live 3D Motion Paths, Foot Contact Rings, Arm IK Pins, and Head Look-At Rays"
          className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
            showMotionOverlay
              ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
              : 'border-zinc-700 bg-zinc-950 text-zinc-400 hover:text-white'
          }`}
        >
          <Activity className="h-3 w-3" />
          <span>{showMotionOverlay ? '3D IK Gizmo On' : 'Show 3D IK'}</span>
        </button>
      </div>

      {/* Motion Feel Profile & Spring Sliders */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-1">
          {MOTION_STYLE_CHOICES.map((st) => {
            const active = (charOv.motionStyle ?? 'anime_snappy') === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onChange({ ...charOv, motionStyle: st.id })}
                className={`rounded-md border px-2 py-1 text-[10.5px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                    : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-white'
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
          <label className="flex flex-col gap-0.5">
            <span className="flex justify-between">
              <span>Snappiness</span>
              <span className="font-mono-tabular text-zinc-200">
                {(charOv.snappiness ?? 1.15).toFixed(2)}×
              </span>
            </span>
            <input
              type="range"
              min={0.35}
              max={2.2}
              step={0.05}
              value={charOv.snappiness ?? 1.15}
              onChange={(e) => onChange({ ...charOv, snappiness: Number(e.target.value) })}
              className="w-full accent-emerald-400"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="flex justify-between">
              <span>Overshoot</span>
              <span className="font-mono-tabular text-zinc-200">
                {Math.round((charOv.overshootAmount ?? 0.72) * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1.4}
              step={0.04}
              value={charOv.overshootAmount ?? 0.72}
              onChange={(e) => onChange({ ...charOv, overshootAmount: Number(e.target.value) })}
              className="w-full accent-emerald-400"
            />
          </label>
        </div>

        <label className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-2.5 py-1.5 text-[10.5px] text-zinc-300 cursor-pointer">
          <span>Velocity Auto-Locomotion (Zero Foot-Slide)</span>
          <input
            type="checkbox"
            checked={charOv.autoLocomotion !== false}
            onChange={(e) => onChange({ ...charOv, autoLocomotion: e.target.checked })}
            className="accent-emerald-400 cursor-pointer"
          />
        </label>
      </div>

      {/* Scene Keyframe Track */}
      <SceneKeyframeTrack
        sceneId={sceneId}
        sceneU={sceneU}
        sceneStartSec={sceneStartSec}
        sceneDurationSec={sceneDurationSec}
        charOv={charOv}
        onChange={onChange}
        onSeekToTime={onSeekToTime}
      />

      {/* Reusable Animation Clip Sequencer */}
      <div className="space-y-2 border-t border-zinc-800/90 pt-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-200">
          <span className="flex items-center gap-1.5">
            <Film className="h-3 w-3 text-cyan-400" />
            <span>Motion Clip Sequencer</span>
          </span>
          <span className="font-mono-tabular text-[10px] font-normal text-zinc-400">
            {clips.length} active
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={newClipId}
            onChange={(e) => setNewClipId(e.target.value as MotionClipId)}
            className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200 focus:border-cyan-400 focus:outline-none"
          >
            {MOTION_CLIP_CATALOG.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddClip}
            className="flex items-center gap-1 rounded-md border border-cyan-400/50 bg-cyan-500/15 px-2 py-1 text-[10.5px] font-medium text-cyan-200 hover:bg-cyan-500/25 whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            <span>Add Clip</span>
          </button>
        </div>

        {clips.length > 0 && (
          <div className="space-y-1.5">
            {clips.map((c) => {
              const meta = MOTION_CLIP_CATALOG.find((m) => m.id === c.clipId);
              return (
                <div
                  key={c.id}
                  className="space-y-1.5 rounded-lg border border-zinc-800 bg-zinc-950/70 p-2 text-[10px]"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-semibold text-zinc-200 truncate">
                      {meta?.label ?? c.clipId}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateClip(c.id, {
                            layer: c.layer === 'upper_body' ? 'full_body' : 'upper_body',
                          })
                        }
                        className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[9.5px] text-cyan-200 hover:border-cyan-400 cursor-pointer whitespace-nowrap"
                      >
                        {c.layer === 'upper_body' ? 'Upper Body' : 'Full Body'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeClip(c.id)}
                        className="rounded border border-zinc-700 p-0.5 text-zinc-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-zinc-400">
                    <label className="flex flex-col gap-0.5">
                      <span className="font-mono-tabular">
                        In {Math.round(c.startU * 100)}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={0.92}
                        step={0.02}
                        value={c.startU}
                        onChange={(e) => {
                          const s = Number(e.target.value);
                          updateClip(c.id, { startU: s, endU: Math.max(s + 0.06, c.endU) });
                        }}
                        className="w-full accent-cyan-400"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="font-mono-tabular">
                        Out {Math.round(c.endU * 100)}%
                      </span>
                      <input
                        type="range"
                        min={0.08}
                        max={1}
                        step={0.02}
                        value={c.endU}
                        onChange={(e) => {
                          const end = Number(e.target.value);
                          updateClip(c.id, { endU: Math.max(c.startU + 0.06, end) });
                        }}
                        className="w-full accent-cyan-400"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="font-mono-tabular">
                        W {Math.round(c.weight * 100)}%
                      </span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={c.weight}
                        onChange={(e) => updateClip(c.id, { weight: Number(e.target.value) })}
                        className="w-full accent-emerald-400"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Arm IK & Head Look-At Targeting */}
      <div className="space-y-2 border-t border-zinc-800/90 pt-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
          <Crosshair className="h-3 w-3 text-amber-400" />
          <span>2-Bone Arm IK &amp; Head Look-At</span>
        </div>

        {renderHandIkRow('Left Hand IK', 'text-cyan-300', leftIK, 'leftHandIK')}
        {renderHandIkRow('Right Hand IK', 'text-amber-300', rightIK, 'rightHandIK')}

        {/* Head Look-At */}
        <div className="space-y-1.5 rounded-lg border border-zinc-800/90 bg-zinc-950/60 p-2">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-violet-300 cursor-pointer">
              <input
                type="checkbox"
                checked={lookAt.enabled}
                onChange={(e) =>
                  onChange({ ...charOv, headLookAt: { ...lookAt, enabled: e.target.checked } })
                }
                className="accent-violet-400 cursor-pointer"
              />
              <Eye className="h-3 w-3" />
              <span>Head &amp; Eye Look-At</span>
            </label>
            {lookAt.enabled && (
              <span className="font-mono-tabular text-[10px] text-zinc-400">
                W {Math.round(lookAt.weight * 100)}%
              </span>
            )}
          </div>

          {lookAt.enabled && (
            <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={lookAt.mode}
                  onChange={(e) =>
                    onChange({
                      ...charOv,
                      headLookAt: {
                        ...lookAt,
                        mode: e.target.value as 'camera' | 'object' | 'world',
                      },
                    })
                  }
                  className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10.5px] text-zinc-200"
                >
                  <option value="camera">Look at Camera</option>
                  <option value="object">Look at Actor / Prop</option>
                  <option value="world">World Point</option>
                </select>
                {lookAt.mode === 'object' && (
                  <select
                    value={lookAt.targetObjectId ?? targetCandidates[0]?.id ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...charOv,
                        headLookAt: { ...lookAt, targetObjectId: e.target.value || undefined },
                      })
                    }
                    className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10.5px] text-zinc-200"
                  >
                    {targetCandidates.map((obj) => (
                      <option key={obj.id} value={obj.id}>
                        {obj.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                <span className="flex justify-between">
                  <span>Gaze Weight</span>
                  <span className="font-mono-tabular text-zinc-300">
                    {Math.round(lookAt.weight * 100)}%
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={lookAt.weight}
                  onChange={(e) =>
                    onChange({
                      ...charOv,
                      headLookAt: { ...lookAt, weight: Number(e.target.value) },
                    })
                  }
                  className="w-full accent-violet-400"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
