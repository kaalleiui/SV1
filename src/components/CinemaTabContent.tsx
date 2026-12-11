import React, { useMemo, useRef, useState } from 'react';
import {
  Aperture,
  Clapperboard,
  Film,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  CINEMATIC_MOVE_CATEGORIES,
  CINEMATIC_MOVE_MAP,
  CINEMATIC_MOVES,
  CinematicLockTarget,
  CinematicMoveCategory,
  CinematicMoveConfig,
  CinematicMoveId,
  ColorGradePresetId,
  DEFAULT_CINEMATIC_MOVE,
  DEFAULT_LOOKDEV_CONFIG,
  LOOKDEV_GRADE_PRESETS,
  LookdevConfig,
  RackFocusMode,
} from '../story/cinemaGrammar';
import {
  CameraMoveEaseMode,
  CameraSceneOverride,
} from '../story/directorStore';
import {
  analyzeDecomposedShotsWithAi,
  BlueprintTimingMode,
  createBlueprintProjectFromBreakdown,
  DecomposedShot,
  detectCutsFromProfile,
  extractShotMotionStrips,
  profileReferenceVideo,
  ReferenceBreakdownResult,
  VideoFrameAnalysisProfile,
} from '../export/videoShotDecomposer';
import type { ShortProject } from '../story/studioTypes';

export interface CinemaTabContentProps {
  sceneId: number;
  sceneTitle: string;
  camOv: CameraSceneOverride;
  lookdev: LookdevConfig;
  bloomEnabled: boolean;
  bloomStrength: number;
  animaticMode: boolean;
  isSoftwareGl: boolean;
  onUpdateCameraOverride: (sceneId: number, next: CameraSceneOverride) => void;
  onUpdateLookdev: (next: LookdevConfig) => void;
  onToggleBloom: () => void;
  onChangeBloomStrength: (strength: number) => void;
  onToggleAnimaticMode: () => void;
  onCreateBlueprintProject?: (project: ShortProject) => void;
}

type CinemaSubView = 'direct' | 'decomposer';

export const CinemaTabContent: React.FC<CinemaTabContentProps> = ({
  sceneId,
  sceneTitle,
  camOv,
  lookdev,
  bloomEnabled,
  bloomStrength,
  animaticMode,
  isSoftwareGl,
  onUpdateCameraOverride,
  onUpdateLookdev,
  onToggleBloom,
  onChangeBloomStrength,
  onToggleAnimaticMode,
  onCreateBlueprintProject,
}) => {
  const [subView, setSubView] = useState<CinemaSubView>('direct');
  const [catFilter, setCatFilter] = useState<'all' | CinematicMoveCategory>('all');

  // Reference Video Decomposer state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [profile, setProfile] = useState<VideoFrameAnalysisProfile | null>(null);
  const [sensitivitySigma, setSensitivitySigma] = useState(1.65);
  const [minShotSec, setMinShotSec] = useState(0.45);
  const [breakdown, setBreakdown] = useState<ReferenceBreakdownResult | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [busyRatio, setBusyRatio] = useState(0);
  const [decompError, setDecompError] = useState<string | null>(null);
  const [timingMode, setTimingMode] = useState<BlueprintTimingMode>('keep_reference');
  const [targetDurSec, setTargetDurSec] = useState(30);
  const [blueprintTitle, setBlueprintTitle] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const cmCfg: CinematicMoveConfig = camOv.cinematicMove ?? DEFAULT_CINEMATIC_MOVE;
  const activeMoveSpec =
    cmCfg.moveId !== 'auto' ? CINEMATIC_MOVE_MAP[cmCfg.moveId] : undefined;

  const filteredMoves = useMemo(
    () =>
      catFilter === 'all'
        ? CINEMATIC_MOVES
        : CINEMATIC_MOVES.filter((m) => m.category === catFilter),
    [catFilter],
  );

  // Instant in-memory cut re-thresholding whenever sensitivity or minShotSec moves
  const liveSpans = useMemo(() => {
    if (!profile) return [];
    return detectCutsFromProfile(profile, sensitivitySigma, minShotSec);
  }, [profile, sensitivitySigma, minShotSec]);

  const updateCinematicMove = (patch: Partial<CinematicMoveConfig>) => {
    onUpdateCameraOverride(sceneId, {
      ...camOv,
      cinematicMove: {
        ...cmCfg,
        ...patch,
      },
    });
  };

  const applyGradePreset = (presetId: ColorGradePresetId) => {
    const meta = LOOKDEV_GRADE_PRESETS.find((p) => p.id === presetId);
    if (!meta) return;
    onUpdateLookdev({
      ...lookdev,
      gradePreset: meta.id,
      ...meta.values,
    });
  };

  const handleUploadReferenceVideo = async (file: File) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setVideoFile(file);
    setProfile(null);
    setBreakdown(null);
    setDecompError(null);
    setBlueprintTitle(file.name.replace(/\.[^.]+$/, ''));
    setBusyRatio(0.05);
    setBusyLabel('Profiling reference video at 10 fps...');

    try {
      const prof = await profileReferenceVideo(file, ctrl.signal, (ratio, label) => {
        setBusyRatio(ratio);
        setBusyLabel(label);
      });
      setProfile(prof);
      setTargetDurSec(Math.max(10, Math.min(60, Math.round(prof.durationSec))));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setDecompError(err instanceof Error ? err.message : 'Failed to profile reference video.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleExtractAndAnalyze = async (withAi: boolean) => {
    if (!videoFile || !profile || liveSpans.length === 0) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setDecompError(null);
    setBusyRatio(0.05);
    setBusyLabel('Extracting 3-frame motion strips...');

    try {
      const { shots, truncatedFromTotal } = await extractShotMotionStrips(
        videoFile,
        liveSpans,
        ctrl.signal,
        (ratio, label) => {
          setBusyRatio(withAi ? ratio * 0.45 : ratio);
          setBusyLabel(label);
        },
      );

      if (!withAi) {
        setBreakdown({
          videoTitle: videoFile.name,
          durationSec: profile.durationSec,
          truncatedFromTotal,
          shots,
        });
        return;
      }

      const aiResult = await analyzeDecomposedShotsWithAi(
        shots,
        videoFile.name,
        profile.durationSec,
        ctrl.signal,
        (ratio, label) => {
          setBusyRatio(0.45 + ratio * 0.55);
          setBusyLabel(label);
        },
      );
      setBreakdown({
        ...aiResult,
        truncatedFromTotal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setDecompError(err instanceof Error ? err.message : 'Shot breakdown failed.');
    } finally {
      setBusyLabel(null);
    }
  };

  const handleSpawnBlueprint = () => {
    if (!breakdown || !onCreateBlueprintProject) return;
    const project = createBlueprintProjectFromBreakdown(breakdown, {
      title: blueprintTitle || breakdown.videoTitle,
      timingMode,
      targetDurationSec: targetDurSec,
    });
    onCreateBlueprintProject(project);
  };

  return (
    <div className="space-y-4">
      {/* Segmented Sub-View Switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-900/90 p-1">
        <button
          type="button"
          onClick={() => setSubView('direct')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subView === 'direct'
              ? 'bg-zinc-800 text-amber-200'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Clapperboard className="h-3.5 w-3.5 shrink-0" />
          <span>Direct &amp; Lookdev</span>
        </button>
        <button
          type="button"
          onClick={() => setSubView('decomposer')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subView === 'decomposer'
              ? 'bg-zinc-800 text-cyan-200'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Film className="h-3.5 w-3.5 shrink-0" />
          <span>Ref Decomposer</span>
        </button>
      </div>

      {subView === 'direct' ? (
        <div className="space-y-4">
          {/* Animatic Timing Mode (Preview-Only) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                <Layers className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>Animatic Timing Mode</span>
              </div>
              <button
                type="button"
                onClick={onToggleAnimaticMode}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  animaticMode
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                }`}
              >
                {animaticMode ? 'Clay Active' : 'Enable Clay'}
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-zinc-400">
              Preview-only flat matte clay + beat timing HUD synced to voiceover. Bypasses post-FX for fast timing checks and never bakes into MP4 export.
            </p>
          </div>

          {/* 22-Move Deterministic Cinema Camera Grammar */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white">
                  Cinema Camera Grammar (22 Moves)
                </div>
                <div className="text-[10.5px] text-zinc-400 truncate">
                  Beat #{sceneId} · {sceneTitle}
                </div>
              </div>
              {cmCfg.moveId !== 'auto' && (
                <button
                  type="button"
                  onClick={() => updateCinematicMove({ ...DEFAULT_CINEMATIC_MOVE })}
                  className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10.5px] text-zinc-300 hover:text-white shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Auto</span>
                </button>
              )}
            </div>

            {/* Category filter bar */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                  catFilter === 'all'
                    ? 'bg-zinc-700 text-white'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                All (22)
              </button>
              {CINEMATIC_MOVE_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                    catFilter === c.id
                      ? 'bg-zinc-700 text-white'
                      : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Move selector grid */}
            <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-0.5">
              <button
                type="button"
                onClick={() => updateCinematicMove({ moveId: 'auto' })}
                className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                  cmCfg.moveId === 'auto'
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-100 font-semibold'
                    : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-white'
                }`}
              >
                Auto (Stage Default)
              </button>
              {filteredMoves.map((mv) => {
                const selected = cmCfg.moveId === mv.id;
                return (
                  <button
                    key={mv.id}
                    type="button"
                    onClick={() =>
                      updateCinematicMove({
                        moveId: mv.id as CinematicMoveId,
                        ease: mv.defaultEase,
                        lockTarget: 'auto',
                      })
                    }
                    className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                      selected
                        ? 'border-amber-400/70 bg-amber-500/15 text-amber-100 font-semibold'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700 hover:text-white'
                    }`}
                  >
                    <div className="truncate">{mv.name}</div>
                    <div className="text-[9.5px] text-zinc-500 uppercase">
                      {mv.grammarType === 'hold' ? 'Hold' : 'Trajectory'}
                    </div>
                  </button>
                );
              })}
            </div>

            {activeMoveSpec && (
              <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 py-2 space-y-2.5">
                <div className="text-[11px] text-amber-200/90 leading-snug">
                  {activeMoveSpec.ruleSummary}
                </div>

                {/* Intensity Slider */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">Move Intensity</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {cmCfg.intensity.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={2.0}
                    step={0.05}
                    value={cmCfg.intensity}
                    onChange={(e) => updateCinematicMove({ intensity: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>

                {/* Ease & Lock Target */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[10.5px] text-zinc-400">
                    <span>Easing Curve</span>
                    <select
                      value={cmCfg.ease}
                      onChange={(e) =>
                        updateCinematicMove({ ease: e.target.value as CameraMoveEaseMode })
                      }
                      className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100"
                    >
                      <option value="smooth">Smooth (S-Curve)</option>
                      <option value="easeOut">Ease Out</option>
                      <option value="whip">Whip (Fast)</option>
                      <option value="linear">Linear</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-[10.5px] text-zinc-400">
                    <span>Lock Anchor</span>
                    <select
                      value={cmCfg.lockTarget}
                      onChange={(e) =>
                        updateCinematicMove({
                          lockTarget: e.target.value as CinematicLockTarget,
                        })
                      }
                      className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100"
                    >
                      <option value="auto">Auto ({activeMoveSpec.defaultLockTarget})</option>
                      <option value="head">Head</option>
                      <option value="chest">Chest</option>
                      <option value="prop">Hero Prop</option>
                      <option value="center">Scene Center</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Three.js Post-Processing Lookdev (DoF, Rack Focus, Bloom, Grade) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Aperture className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                <span>Post-FX &amp; Color Grading</span>
              </div>
              <button
                type="button"
                onClick={() => onUpdateLookdev({ ...DEFAULT_LOOKDEV_CONFIG })}
                className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10.5px] text-zinc-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>

            {isSoftwareGl && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-2 text-[10.5px] leading-snug text-amber-200">
                Software WebGL detected: DoF &amp; Bloom skip live preview for responsive scrubbing, and run at full quality during offline MP4 export. Color grading previews live.
              </div>
            )}

            {/* Depth of Field + Rack Focus */}
            <div className="space-y-2 border-b border-zinc-800 pb-3">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-zinc-200">
                  Depth of Field (Bokeh)
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateLookdev({ ...lookdev, dofEnabled: !lookdev.dofEnabled })}
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    lookdev.dofEnabled
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  {lookdev.dofEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {lookdev.dofEnabled && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1 text-[10.5px] text-zinc-400">
                      <span>Rack Focus</span>
                      <select
                        value={lookdev.rackFocusMode}
                        onChange={(e) =>
                          onUpdateLookdev({
                            ...lookdev,
                            rackFocusMode: e.target.value as RackFocusMode,
                          })
                        }
                        className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-100"
                      >
                        <option value="off">Off (Steady Focus)</option>
                        <option value="near_to_far">Near -&gt; Far</option>
                        <option value="far_to_near">Far -&gt; Near</option>
                        <option value="head_to_prop">Head -&gt; Prop</option>
                      </select>
                    </label>
                    <label className="flex items-center justify-between rounded-md border border-zinc-800 bg-zinc-950/60 px-2 py-1 text-[10.5px] text-zinc-300 mt-4 cursor-pointer">
                      <span>Auto-Focus</span>
                      <input
                        type="checkbox"
                        checked={lookdev.dofAutoFocus}
                        disabled={lookdev.rackFocusMode !== 'off'}
                        onChange={(e) =>
                          onUpdateLookdev({ ...lookdev, dofAutoFocus: e.target.checked })
                        }
                        className="accent-cyan-400"
                      />
                    </label>
                  </div>

                  {lookdev.rackFocusMode === 'off' && !lookdev.dofAutoFocus && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px]">
                        <span className="text-zinc-400">Focus Distance</span>
                        <span className="font-mono-tabular text-zinc-200">
                          {lookdev.dofFocusDist.toFixed(1)}m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.8}
                        max={16}
                        step={0.1}
                        value={lookdev.dofFocusDist}
                        onChange={(e) =>
                          onUpdateLookdev({ ...lookdev, dofFocusDist: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  )}

                  {(lookdev.rackFocusMode === 'near_to_far' ||
                    lookdev.rackFocusMode === 'far_to_near') && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-zinc-400">Near</span>
                          <span className="font-mono-tabular text-zinc-200">
                            {lookdev.rackFocusNearDist.toFixed(1)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={10}
                          step={0.1}
                          value={lookdev.rackFocusNearDist}
                          onChange={(e) =>
                            onUpdateLookdev({
                              ...lookdev,
                              rackFocusNearDist: Number(e.target.value),
                            })
                          }
                          className="w-full accent-cyan-400"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px]">
                          <span className="text-zinc-400">Far</span>
                          <span className="font-mono-tabular text-zinc-200">
                            {lookdev.rackFocusFarDist.toFixed(1)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.0}
                          max={20}
                          step={0.1}
                          value={lookdev.rackFocusFarDist}
                          onChange={(e) =>
                            onUpdateLookdev({
                              ...lookdev,
                              rackFocusFarDist: Number(e.target.value),
                            })
                          }
                          className="w-full accent-cyan-400"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-zinc-400">Aperture</span>
                        <span className="font-mono-tabular text-zinc-200">
                          {(lookdev.dofAperture * 1000).toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.0005}
                        max={0.008}
                        step={0.0002}
                        value={lookdev.dofAperture}
                        onChange={(e) =>
                          onUpdateLookdev({ ...lookdev, dofAperture: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-400"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-zinc-400">Max Blur</span>
                        <span className="font-mono-tabular text-zinc-200">
                          {(lookdev.dofMaxBlur * 1000).toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.002}
                        max={0.02}
                        step={0.001}
                        value={lookdev.dofMaxBlur}
                        onChange={(e) =>
                          onUpdateLookdev({ ...lookdev, dofMaxBlur: Number(e.target.value) })
                        }
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bloom */}
            <div className="space-y-2 border-b border-zinc-800 pb-3">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-zinc-200">Unreal Bloom</span>
                <button
                  type="button"
                  onClick={onToggleBloom}
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    bloomEnabled
                      ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  {bloomEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              {bloomEnabled && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[10.5px]">
                    <span className="text-zinc-400">Bloom Strength</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {bloomStrength.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    value={bloomStrength}
                    onChange={(e) => onChangeBloomStrength(Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>
              )}
            </div>

            {/* Color Grade Presets */}
            <div className="space-y-2">
              <div className="text-[11.5px] font-medium text-zinc-200">Color Grade Preset</div>
              <div className="grid grid-cols-2 gap-1.5">
                {LOOKDEV_GRADE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyGradePreset(preset.id)}
                    className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                      lookdev.gradePreset === preset.id
                        ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100 font-semibold'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Fine-tune Grading Sliders */}
              <div className="space-y-2 pt-1">
                {(
                  [
                    { key: 'exposure', label: 'Exposure', min: 0.7, max: 1.4, step: 0.02 },
                    { key: 'contrast', label: 'Contrast', min: 0.75, max: 1.45, step: 0.02 },
                    { key: 'saturation', label: 'Saturation', min: 0.0, max: 1.6, step: 0.04 },
                    { key: 'warmth', label: 'Warmth / Cool', min: -0.35, max: 0.35, step: 0.02 },
                    { key: 'vignette', label: 'Lens Vignette', min: 0.0, max: 0.85, step: 0.02 },
                  ] as const
                ).map((s) => (
                  <div key={s.key} className="space-y-0.5">
                    <div className="flex justify-between text-[10.5px]">
                      <span className="text-zinc-400">{s.label}</span>
                      <span className="font-mono-tabular text-zinc-200">
                        {lookdev[s.key].toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={lookdev[s.key]}
                      onChange={(e) =>
                        onUpdateLookdev({
                          ...lookdev,
                          [s.key]: Number(e.target.value),
                        })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Reference Video Shot Decomposer Sub-View */
        <div className="space-y-3">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-2.5">
            <div className="text-xs font-semibold text-white">
              Reference Video Shot Decomposer
            </div>
            <p className="text-[11px] leading-relaxed text-zinc-400">
              Upload an H.264 MP4 or WebM clip (up to 90s / 100 MB). Runs 10 fps cut detection with flash rejection locally, then extracts 3-frame motion strips for Gemini cinematography notes.
            </p>

            <label className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 bg-zinc-950/70 px-3 py-4 text-center hover:border-cyan-500/60 transition-colors cursor-pointer">
              <Upload className="h-4 w-4 text-cyan-300" />
              <span className="text-[11.5px] font-medium text-zinc-200">
                {videoFile ? videoFile.name : 'Choose Reference MP4 / WebM'}
              </span>
              <span className="text-[10px] text-zinc-500">
                {profile
                  ? `${profile.durationSec.toFixed(1)}s · ${profile.width}×${profile.height} · ${profile.frames.length} frames scanned`
                  : 'Client-side scan · Max 90s · Max 100 MB'}
              </span>
              <input
                type="file"
                accept="video/mp4,video/webm,.mp4,.webm"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadReferenceVideo(f);
                  e.target.value = '';
                }}
              />
            </label>

            {busyLabel && (
              <div className="space-y-1.5 rounded-lg border border-cyan-500/35 bg-cyan-950/25 p-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-cyan-200">
                  <span className="flex items-center gap-1.5 truncate">
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    <span className="truncate">{busyLabel}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="rounded px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-zinc-800 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded bg-zinc-800">
                  <div
                    className="h-full bg-cyan-400 transition-all"
                    style={{ width: `${Math.round(busyRatio * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {decompError && (
              <div className="rounded-lg border border-rose-500/45 bg-rose-950/35 px-2.5 py-2 text-[11px] text-rose-200">
                {decompError}
              </div>
            )}
          </div>

          {/* Instant In-Memory Cut Sensitivity Tuning */}
          {profile && (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">Detected Cuts</span>
                <span className="font-mono-tabular text-[11px] text-cyan-300">
                  {liveSpans.length} shots · avg{' '}
                  {(profile.durationSec / Math.max(1, liveSpans.length)).toFixed(2)}s
                </span>
              </div>

              <div className="space-y-2">
                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10.5px]">
                    <span className="text-zinc-400">Cut Threshold (Lower = More Cuts)</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {sensitivitySigma.toFixed(2)}σ
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={2.8}
                    step={0.05}
                    value={sensitivitySigma}
                    onChange={(e) => setSensitivitySigma(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="space-y-0.5">
                  <div className="flex justify-between text-[10.5px]">
                    <span className="text-zinc-400">Minimum Shot Length</span>
                    <span className="font-mono-tabular text-zinc-200">
                      {minShotSec.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1.8}
                    step={0.05}
                    value={minShotSec}
                    onChange={(e) => setMinShotSec(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || liveSpans.length === 0}
                  onClick={() => void handleExtractAndAnalyze(false)}
                  className="flex items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-[11px] font-medium text-zinc-200 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>Local Strips Only</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyLabel) || liveSpans.length === 0}
                  onClick={() => void handleExtractAndAnalyze(true)}
                  className="flex items-center justify-center gap-1 rounded-lg bg-cyan-500 px-2.5 py-2 text-[11px] font-semibold text-zinc-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Analyze with AI</span>
                </button>
              </div>
            </div>
          )}

          {/* Breakdown Strip Results + Re-Timing & Blueprint Creation */}
          {breakdown && (
            <div className="space-y-3">
              {breakdown.truncatedFromTotal && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1.5 text-[10.5px] text-amber-200">
                  Capped at first 48 shots (detected {breakdown.truncatedFromTotal} total). Raise Cut Threshold or Min Shot Length to cover longer edits.
                </div>
              )}

              {breakdown.overallStyleSummary && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/55 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-cyan-200">AI Cinematography Summary</span>
                    <span className="font-mono-tabular text-zinc-400">
                      {breakdown.pacingFeel ?? 'standard'} · {breakdown.recommendedGradePreset ?? 'clean_toon'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-300">
                    {breakdown.overallStyleSummary}
                  </p>
                </div>
              )}

              {/* Re-Timing & Spawn Blueprint Card */}
              {onCreateBlueprintProject && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-3 space-y-2.5">
                  <div className="text-xs font-semibold text-emerald-200">
                    Create Starting-Point Blueprint Episode
                  </div>
                  <p className="text-[10.5px] leading-snug text-zinc-300">
                    Builds an editable beat timeline with matched 22-move camera grammar, per-shot lighting mood, and grade preset ready for your new voiceover.
                  </p>
                  <input
                    type="text"
                    value={blueprintTitle}
                    onChange={(e) => setBlueprintTitle(e.target.value)}
                    placeholder="Blueprint episode title"
                    className="w-full rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11.5px] text-white"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTimingMode('keep_reference')}
                      className={`rounded-md border px-2 py-1.5 text-[10.5px] font-medium cursor-pointer ${
                        timingMode === 'keep_reference'
                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      Keep Ref Pacing ({breakdown.durationSec.toFixed(1)}s)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimingMode('fit_duration')}
                      className={`rounded-md border px-2 py-1.5 text-[10.5px] font-medium cursor-pointer ${
                        timingMode === 'fit_duration'
                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      Fit to Target Duration
                    </button>
                  </div>
                  {timingMode === 'fit_duration' && (
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-[10.5px]">
                        <span className="text-zinc-300">Target VO Duration</span>
                        <span className="font-mono-tabular text-emerald-200">{targetDurSec}s</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={60}
                        step={1}
                        value={targetDurSec}
                        onChange={(e) => setTargetDurSec(Number(e.target.value))}
                        className="w-full accent-emerald-400"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleSpawnBlueprint}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-[11.5px] font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Create Blueprint Episode ({breakdown.shots.length} Beats)</span>
                  </button>
                </div>
              )}

              {/* 3-Frame Shot Strip List */}
              <div className="space-y-2">
                {breakdown.shots.map((sh: DecomposedShot) => (
                  <div
                    key={sh.shotIndex}
                    className="overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950/75"
                  >
                    <img
                      src={sh.stripDataUrl}
                      alt={`Shot ${sh.shotIndex} Start Mid End`}
                      className="h-20 w-full object-cover"
                    />
                    <div className="p-2 space-y-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-mono-tabular font-semibold text-zinc-100">
                          #{sh.shotIndex} · {sh.startSec.toFixed(2)}s–{sh.endSec.toFixed(2)}s ({sh.durationSec.toFixed(2)}s)
                        </span>
                        <span className="font-mono-tabular text-zinc-400">
                          M:{sh.motionScore.toFixed(2)} Z:{sh.zoomDelta >= 0 ? '+' : ''}
                          {sh.zoomDelta.toFixed(2)}
                        </span>
                      </div>
                      {sh.cameraMoveId && (
                        <div className="text-[10.5px] text-amber-200/90">
                          {sh.shotSize ? `${sh.shotSize} · ` : ''}
                          {sh.cameraMoveId !== 'auto'
                            ? CINEMATIC_MOVE_MAP[sh.cameraMoveId]?.name ?? sh.cameraMoveId
                            : 'Auto'}
                          {sh.lightMood ? ` · ${sh.lightMood.replace(/_/g, ' ')}` : ''}
                        </div>
                      )}
                      {sh.directorNote && (
                        <div className="text-[10.5px] text-zinc-400 leading-snug">
                          {sh.directorNote}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
