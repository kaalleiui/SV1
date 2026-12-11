import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Boxes,
  Building2,
  Camera,
  Check,
  Clapperboard,
  Copy,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  History,
  Move,
  Music,
  Orbit,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  ShieldCheck,
  Shuffle,
  Sliders,
  Sparkles,
  Subtitles,
  Sun,
  Trash2,
  UserRound,
  Video,
} from 'lucide-react';
import type { ClippingIssue, ColliderCoverageSummary } from '../three/clippingDebugger';
import type { EpisodeQaReport, QaCheckIssue } from '../three/sceneQaAuditor';
import { AnimeMotionControls } from './AnimeMotionControls';
import { CinemaTabContent } from './CinemaTabContent';
import { QaTabContent } from './QaTabContent';
import { LookdevConfig, QaPacingProfileId } from '../story/cinemaGrammar';
import {
  CameraMoveEaseMode,
  CameraSceneOverride,
  CharacterAnimOverride,
  CharacterPosePreset,
  CustomBlockItem,
  CustomBlockKind,
  CustomStickmanAnim,
  DEFAULT_CAMERA_OVERRIDE,
  DEFAULT_CHARACTER_OVERRIDE,
  DEFAULT_LIGHTING_OVERRIDE,
  DEFAULT_OBJECT_OVERRIDE,
  DEFAULT_STICKMAN_STYLE,
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
  EDITABLE_OBJECT_LABELS,
  EditableObjectId,
  getCameraOverride,
  getCharacterOverride,
  getLightingOverride,
  getLookdevConfig,
  getObjectOverride,
  getStickmanStylePresetConfig,
  LightingSceneOverride,
  ObjectTransformOverride,
  PunchInEaseMode,
  PunchInFocusMode,
  sanitizeStickmanStyleConfig,
  STICKMAN_STYLE_PRESETS,
  StickmanBodyArchetype,
  StickmanComicEmote,
  StickmanStyleConfig,
  StickmanStylePresetId,
  SubtitleCaseMode,
  SubtitleDisplayMode,
  SubtitlePreferences,
} from '../story/directorStore';
import { SCENES } from '../story/penicillinData';
import { BGM_OPTIONS, PROP_ASSETS, SFX_OPTIONS } from '../story/assetCatalog';
import { BgmPresetId, PropAssetId, SfxPresetId, ShortProject } from '../story/studioTypes';
import {
  BANGS_TYPE_PRESETS,
  BODY_TYPE_PRESETS,
  CLOTHING_PRESETS,
  FACE_TYPE_PRESETS,
  HAIR_COLOR_PRESETS,
  HAIR_TYPE_PRESETS,
  OUTFIT_COLOR_SWATCHES,
} from '../story/characterPresetCatalog';
import {
  CLOTH_FABRIC_PRESETS,
  VERLET_CLOTH_GARMENT_LIST,
} from '../three/verletClothSystem';

interface DirectorPanelProps {
  projectId?: string;
  colliderCoverage?: ColliderCoverageSummary | null;
  sceneId: number;
  sceneTitle: string;
  sceneU?: number;
  sceneStartSec?: number;
  sceneDurationSec?: number;
  sceneCount?: number;
  objectEntries?: { id: string; label: string }[];
  overrides: DirectorOverrides;
  selectedObjectId: EditableObjectId | null;
  gizmoMode: 'translate' | 'rotate' | 'scale';
  freeOrbit: boolean;
  showSafeGuides: boolean;
  showClippingDebug: boolean;
  showMotionOverlay?: boolean;
  clippingIssues?: ClippingIssue[];
  onSelectObject: (id: EditableObjectId | null) => void;
  onChangeGizmoMode: (mode: 'translate' | 'rotate' | 'scale') => void;
  onToggleFreeOrbit: () => void;
  onToggleSafeGuides: () => void;
  onToggleClippingDebug: () => void;
  onToggleMotionOverlay?: () => void;
  onUpdateObjectOverride: (
    sceneId: number,
    objId: EditableObjectId,
    next: ObjectTransformOverride,
  ) => void;
  onApplyObjectToAllScenes: (
    objId: EditableObjectId,
    next: ObjectTransformOverride,
  ) => void;
  onUpdateCameraOverride: (sceneId: number, next: CameraSceneOverride) => void;
  onCaptureCameraKeyframe?: (sceneId: number, slot: 'start' | 'end') => void;
  onUpdateCharacterOverride?: (
    sceneId: number,
    objId: EditableObjectId,
    next: CharacterAnimOverride,
  ) => void;
  onApplyCharacterToAllScenes?: (
    objId: EditableObjectId,
    next: CharacterAnimOverride,
  ) => void;
  onAddCustomBlock?: (kind: CustomBlockKind, sceneId: number) => void;
  onUpdateCustomBlock?: (id: string, next: CustomBlockItem) => void;
  onDeleteCustomBlock?: (id: string) => void;
  onDuplicateCustomBlock?: (id: string) => void;
  onUpdateLightingOverride: (sceneId: number, next: LightingSceneOverride) => void;
  onApplyLightingToAllScenes?: (next: LightingSceneOverride) => void;
  onSaveSettings: () => void;
  onRestoreCheckpoint: () => void;
  hasSavedCheckpoint: boolean;
  lastSavedAt: string | null;
  onExportSettingsFile: () => void;
  onImportSettingsFile: (file: File) => void;
  bloomEnabled: boolean;
  bloomStrength: number;
  onToggleBloom: () => void;
  onChangeBloomStrength: (val: number) => void;
  bgmTrackId?: BgmPresetId;
  bgmVolume?: number;
  sfxVolume?: number;
  sceneSfxId?: SfxPresetId;
  sceneImpactSfxId?: SfxPresetId;
  hasSceneImpact?: boolean;
  onChangeBgmTrack?: (bgm: BgmPresetId) => void;
  onChangeBgmVolume?: (vol: number) => void;
  onChangeSfxVolume?: (vol: number) => void;
  onChangeSceneSfx?: (sceneId: number, sfxId: SfxPresetId) => void;
  onChangeSceneImpactSfx?: (sceneId: number, sfxId: SfxPresetId) => void;
  onPreviewSfx?: (sfxId: SfxPresetId) => void;
  showSubtitles?: boolean;
  onToggleSubtitles?: () => void;
  subtitlePrefs?: SubtitlePreferences;
  onUpdateSubtitlePrefs?: (next: SubtitlePreferences) => void;
  rigVersion?: 'v1' | 'v2';
  onChangeRigVersion?: (v: 'v1' | 'v2') => void;
  onAddPropAsset?: (propId: PropAssetId) => void;
  onRemovePropAsset?: (objectId: EditableObjectId) => void;
  onUpdateStickmanStyle?: (next: StickmanStyleConfig) => void;
  onOpenStickmanLab?: () => void;
  animaticMode?: boolean;
  isSoftwareGl?: boolean;
  onToggleAnimaticMode?: () => void;
  onUpdateLookdev?: (next: LookdevConfig) => void;
  onToggleQaIgnorePair?: (pairId: string) => void;
  onChangeQaPacingProfile?: (profileId: QaPacingProfileId) => void;
  onSeekToTime?: (timeSec: number) => void;
  onInspectQaIssue?: (issue: QaCheckIssue, opts?: { orbitAtFocus?: boolean }) => void;
  onClearQaInspect?: () => void;
  onRunQaSweep?: (
    pacingProfileId: QaPacingProfileId,
    signal: AbortSignal,
    onProgress: (currentBeat: number, totalBeats: number, beatTitle: string) => void,
  ) => Promise<EpisodeQaReport>;
  onCreateBlueprintProject?: (project: ShortProject) => void;
  onResetScene: (sceneId: number) => void;
  onResetAll: () => void;
}

type TabKey =
  | 'objects'
  | 'anim'
  | 'build'
  | 'camera'
  | 'lighting'
  | 'audio'
  | 'subtitles'
  | 'cinema'
  | 'qa';

const OBJECT_IDS: EditableObjectId[] = [
  'scientist',
  'stackGroup',
  'heroDish',
  'penicillinGroup',
  'scopeGroup',
  'signLondon',
  'wallCalendar',
  'benchGroup',
];

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300">{label}</span>
        <span className="font-mono-tabular text-zinc-400">
          {value.toFixed(step < 0.1 ? 2 : 1)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-emerald-400"
      />
    </label>
  );
}

export const DirectorPanel: React.FC<DirectorPanelProps> = ({
  projectId = '',
  colliderCoverage = null,
  sceneId,
  sceneTitle,
  sceneU = 0,
  sceneStartSec = 0,
  sceneDurationSec = 2,
  sceneCount = SCENES.length,
  objectEntries,
  overrides,
  selectedObjectId,
  gizmoMode,
  freeOrbit,
  showSafeGuides,
  showClippingDebug,
  showMotionOverlay = false,
  clippingIssues = [],
  onSelectObject,
  onChangeGizmoMode,
  onToggleFreeOrbit,
  onToggleSafeGuides,
  onToggleClippingDebug,
  onToggleMotionOverlay,
  onUpdateObjectOverride,
  onApplyObjectToAllScenes,
  onUpdateCameraOverride,
  onCaptureCameraKeyframe,
  onUpdateCharacterOverride,
  onApplyCharacterToAllScenes,
  onAddCustomBlock,
  onUpdateCustomBlock,
  onDeleteCustomBlock,
  onDuplicateCustomBlock,
  onUpdateLightingOverride,
  onApplyLightingToAllScenes,
  onSaveSettings,
  onRestoreCheckpoint,
  hasSavedCheckpoint,
  lastSavedAt,
  onExportSettingsFile,
  onImportSettingsFile,
  bloomEnabled,
  bloomStrength,
  onToggleBloom,
  onChangeBloomStrength,
  bgmTrackId = 'none',
  bgmVolume = 0.28,
  sfxVolume = 0.78,
  sceneSfxId = 'none',
  sceneImpactSfxId = 'none',
  hasSceneImpact = false,
  onChangeBgmTrack,
  onChangeBgmVolume,
  onChangeSfxVolume,
  onChangeSceneSfx,
  onChangeSceneImpactSfx,
  onPreviewSfx,
  showSubtitles = true,
  onToggleSubtitles,
  subtitlePrefs = DEFAULT_SUBTITLE_PREFERENCES,
  onUpdateSubtitlePrefs,
  rigVersion = 'v2',
  onChangeRigVersion,
  onAddPropAsset,
  onRemovePropAsset,
  onUpdateStickmanStyle,
  onOpenStickmanLab,
  animaticMode = false,
  isSoftwareGl = false,
  onToggleAnimaticMode,
  onUpdateLookdev,
  onToggleQaIgnorePair,
  onChangeQaPacingProfile,
  onSeekToTime,
  onInspectQaIssue,
  onClearQaInspect,
  onRunQaSweep,
  onCreateBlueprintProject,
  onResetScene,
  onResetAll,
}) => {
  const [tab, setTab] = useState<TabKey>('objects');
  const [justSaved, setJustSaved] = useState(false);
  const [propToAdd, setPropToAdd] = useState<PropAssetId>(
    PROP_ASSETS[0]?.propId ?? 'weight_bench',
  );

  const items =
    objectEntries && objectEntries.length > 0
      ? objectEntries
      : OBJECT_IDS.map((id) => ({ id, label: EDITABLE_OBJECT_LABELS[id] ?? id }));
  const activeObjId =
    selectedObjectId && items.some((it) => it.id === selectedObjectId)
      ? selectedObjectId
      : items[0]?.id ?? 'scientist';
  const activeObjLabel = items.find((it) => it.id === activeObjId)?.label ?? activeObjId;
  const objOv = getObjectOverride(overrides, sceneId, activeObjId);
  const charOv = getCharacterOverride(overrides, sceneId, activeObjId);
  const camOv = getCameraOverride(overrides, sceneId);
  const lightOv = getLightingOverride(overrides, sceneId);
  const customBlocks = overrides.customBlocks ?? [];
  const selectedBlock =
    customBlocks.find((b) => b.id === selectedObjectId) ?? customBlocks[0] ?? null;

  const handleSaveClick = () => {
    onSaveSettings();
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  return (
    <aside className="flex h-full max-h-[calc(100vh-148px)] w-full md:w-[380px] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151e] text-zinc-100">
      {/* Header */}
      <div className="border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white truncate">
              Director Mode
            </h2>
            <p className="text-[11px] text-emerald-400 truncate">{sceneTitle}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSaveClick}
              title={lastSavedAt ? `Last saved ${new Date(lastSavedAt).toLocaleTimeString()}` : 'Save current settings'}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {justSaved ? <Check className="h-3 w-3 text-emerald-300" /> : <Save className="h-3 w-3" />}
              <span>{justSaved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSafeGuides}
              title="Toggle 9:16 Safe-Frame Guides"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showSafeGuides
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              {showSafeGuides ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>Guides</span>
            </button>

            <button
              type="button"
              onClick={onToggleClippingDebug}
              title="Highlight floor and equipment clipping areas with red bounding boxes"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showClippingDebug
                  ? 'border-rose-500/70 bg-rose-500/20 text-rose-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              <AlertTriangle className="h-3 w-3" />
              <span>Clips</span>
              {showClippingDebug && clippingIssues.length > 0 && (
                <span className="ml-0.5 rounded bg-rose-500/35 px-1 font-mono-tabular text-[10px] text-rose-100">
                  {clippingIssues.length}
                </span>
              )}
            </button>

            {onToggleMotionOverlay && (
              <button
                type="button"
                onClick={onToggleMotionOverlay}
                title="Toggle live 3D Motion Paths, Foot Contact Rings, Arm IK Pins, and Head Look-At Rays"
                className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showMotionOverlay
                    ? 'border-emerald-500/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                <Activity className="h-3 w-3" />
                <span>IK</span>
              </button>
            )}
          </div>
        </div>

        {/* Preset Backup / Restore Row */}
        <div className="mt-2 flex items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            {hasSavedCheckpoint && (
              <button
                type="button"
                onClick={onRestoreCheckpoint}
                title="Restore your last saved settings checkpoint"
                className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
              >
                <History className="h-3 w-3" />
                <span>Restore Saved</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExportSettingsFile}
              title="Download settings preset (.json)"
              className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3 w-3" />
              <span>Preset .json</span>
            </button>
            <label className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer">
              <FolderOpen className="h-3 w-3" />
              <span>Load</span>
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportSettingsFile(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* 2-Row Clean Studio Tab Strip */}
        <div className="mt-2.5 space-y-1 rounded-lg bg-zinc-900/90 p-1">
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => setTab('objects')}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'objects' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sliders className="h-3 w-3 shrink-0" />
              <span>Objects</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('anim')}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'anim' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <UserRound className="h-3 w-3 shrink-0" />
              <span>Anim</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('build')}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'build' ? 'bg-zinc-800 text-cyan-300' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Building2 className="h-3 w-3 shrink-0" />
              <span>Build</span>
              {customBlocks.length > 0 && (
                <span className="rounded bg-cyan-500/25 px-1 font-mono-tabular text-[9px] text-cyan-200">
                  {customBlocks.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('camera')}
              className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'camera' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Camera className="h-3 w-3 shrink-0" />
              <span>Camera</span>
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              onClick={() => setTab('lighting')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'lighting' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Sun className="h-3 w-3 shrink-0" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('subtitles')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'subtitles' ? 'bg-zinc-800 text-amber-200' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Subtitles className="h-3 w-3 shrink-0" />
              <span>Subs</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('audio')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'audio' ? 'bg-zinc-800 text-rose-200' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Music className="h-3 w-3 shrink-0" />
              <span>Audio</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('cinema')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'cinema' ? 'bg-zinc-800 text-amber-200' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Clapperboard className="h-3 w-3 shrink-0" />
              <span>Cinema</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('qa')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'qa' ? 'bg-zinc-800 text-emerald-300' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span>QA</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {showClippingDebug && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-200">
                <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                <span>
                  {clippingIssues.length > 0
                    ? `${clippingIssues.length} Clipping ${clippingIssues.length === 1 ? 'Area' : 'Areas'} Highlighted`
                    : 'No Clipping Detected'}
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleClippingDebug}
                className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
              >
                Hide
              </button>
            </div>
            {clippingIssues.length === 0 ? (
              <p className="text-[11px] text-emerald-300/90">
                Characters and props are clear of the floor and equipment in this frame.
              </p>
            ) : (
              <div className="max-h-32 space-y-1 overflow-y-auto pr-0.5">
                {clippingIssues.map((issue) => {
                  const canSelect = Boolean(
                    issue.editableId && items.some((it) => it.id === issue.editableId),
                  );
                  return (
                    <button
                      key={issue.id}
                      type="button"
                      disabled={!canSelect}
                      onClick={() => {
                        if (issue.editableId) {
                          setTab('objects');
                          onSelectObject(issue.editableId);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border border-rose-500/25 bg-zinc-950/60 px-2.5 py-1.5 text-left text-[11px] ${
                        canSelect
                          ? 'hover:border-rose-400/60 hover:bg-rose-500/10 cursor-pointer'
                          : 'cursor-default opacity-90'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-zinc-100">{issue.label}</div>
                        <div className="text-[10px] text-rose-300/90">{issue.detail}</div>
                      </div>
                      <span className="shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-rose-200">
                        {issue.kind === 'floor' ? 'Floor' : 'Overlap'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'objects' && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-medium text-emerald-300/90">
                  Scene {sceneId} Objects ({items.length}) · Click 3D or pick
                </span>
                {selectedObjectId && (
                  <button
                    type="button"
                    onClick={() => onSelectObject(null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Detach Gizmo
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {items.map((item) => {
                  const selected = selectedObjectId === item.id;
                  const canRemove = Boolean(onRemovePropAsset && item.id.startsWith('prop_'));
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center rounded-lg border transition-colors ${
                        selected
                          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectObject(item.id)}
                        className="min-w-0 flex-1 px-2.5 py-1.5 text-left text-[11px] font-medium truncate hover:text-white cursor-pointer"
                      >
                        {item.label}
                      </button>
                      {canRemove && (
                        <button
                          type="button"
                          onClick={() => onRemovePropAsset?.(item.id)}
                          title={`Remove ${item.label} from stage`}
                          className="mr-1 rounded p-1 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {onAddPropAsset && (
                <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-2">
                  <select
                    value={propToAdd}
                    onChange={(e) => setPropToAdd(e.target.value as PropAssetId)}
                    className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-200 focus:border-emerald-500/70 focus:outline-none"
                  >
                    {PROP_ASSETS.map((p) =>
                      p.propId ? (
                        <option key={p.id} value={p.propId}>
                          {p.name}
                        </option>
                      ) : null,
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => onAddPropAsset(propToAdd)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Asset</span>
                  </button>
                </div>
              )}
            </div>

            {onChangeRigVersion && (
              <div className="space-y-1.5 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-zinc-200">Character Rig Engine</span>
                  <span className="font-mono-tabular text-[10px] text-emerald-300">
                    {rigVersion === 'v2' ? '3D Hybrid + Toon' : 'Legacy 2D Card'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeRigVersion('v2')}
                    className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      rigVersion === 'v2'
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    3D Hybrid (v2)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeRigVersion('v1')}
                    className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      rigVersion === 'v1'
                        ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    2D Card (v1)
                  </button>
                </div>
              </div>
            )}

            {/* 3D Gizmo Mode */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-400">
                3D Gizmo Mode (shortcuts: G / R / S)
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('translate')}
                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    gizmoMode === 'translate'
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('rotate')}
                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    gizmoMode === 'rotate'
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('scale')}
                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    gizmoMode === 'scale'
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Scaling className="h-3.5 w-3.5" />
                  <span>Scale</span>
                </button>
              </div>
            </div>

            {/* Fine Numeric Sliders */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate">
                  {activeObjLabel}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {onUpdateCharacterOverride && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCharacterOverride(sceneId, activeObjId, {
                          ...charOv,
                          hidden: !charOv.hidden,
                        })
                      }
                      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium cursor-pointer ${
                        charOv.hidden
                          ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {charOv.hidden ? (
                        <EyeOff className="h-3 w-3" />
                      ) : (
                        <Eye className="h-3 w-3" />
                      )}
                      <span>{charOv.hidden ? 'Hidden' : 'Visible'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onUpdateObjectOverride(sceneId, activeObjId, DEFAULT_OBJECT_OVERRIDE)}
                    className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Reset Item
                  </button>
                </div>
              </div>
              <SliderRow
                label="Offset X (Left / Right)"
                value={objOv.posDelta[0]}
                min={-2.5}
                max={2.5}
                step={0.02}
                unit="m"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    posDelta: [v, objOv.posDelta[1], objOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Offset Y (Down / Up)"
                value={objOv.posDelta[1]}
                min={-1.5}
                max={1.5}
                step={0.02}
                unit="m"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    posDelta: [objOv.posDelta[0], v, objOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Offset Z (Back / Forward)"
                value={objOv.posDelta[2]}
                min={-2.0}
                max={2.0}
                step={0.02}
                unit="m"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    posDelta: [objOv.posDelta[0], objOv.posDelta[1], v],
                  })
                }
              />
              <SliderRow
                label="Rotation X (Pitch / Tilt)"
                value={((objOv.rotXDelta ?? 0) * 180) / Math.PI}
                min={-180}
                max={180}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    rotXDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Rotation Y (Yaw / Spin)"
                value={(objOv.rotYDelta * 180) / Math.PI}
                min={-180}
                max={180}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    rotYDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Rotation Z (Roll / Flip)"
                value={((objOv.rotZDelta ?? 0) * 180) / Math.PI}
                min={-180}
                max={180}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    rotZDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Asset Size (Scale)"
                value={objOv.scaleMul}
                min={0.25}
                max={3.0}
                step={0.05}
                unit="x"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    scaleMul: v,
                  })
                }
              />
              <div className="grid grid-cols-4 gap-1.5">
                {[0.5, 1.0, 1.5, 2.0].map((presetScale) => (
                  <button
                    key={presetScale}
                    type="button"
                    onClick={() =>
                      onUpdateObjectOverride(sceneId, activeObjId, {
                        ...objOv,
                        scaleMul: presetScale,
                      })
                    }
                    className={`rounded-md border py-1 font-mono-tabular text-[10.5px] font-medium cursor-pointer ${
                      Math.abs(objOv.scaleMul - presetScale) < 0.03
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {presetScale.toFixed(1)}×
                  </button>
                ))}
              </div>
              {/* Non-uniform Extrude / Stretch X / Y / Z */}
              <div className="border-t border-zinc-800 pt-2.5 space-y-2">
                <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-400">
                  Extrude / Stretch Axis (X / Y / Z)
                </span>
                <SliderRow
                  label="Width Stretch (X)"
                  value={objOv.scaleXYZ?.[0] ?? 1}
                  min={0.25}
                  max={4.0}
                  step={0.05}
                  unit="x"
                  onChange={(v) =>
                    onUpdateObjectOverride(sceneId, activeObjId, {
                      ...objOv,
                      scaleXYZ: [v, objOv.scaleXYZ?.[1] ?? 1, objOv.scaleXYZ?.[2] ?? 1],
                    })
                  }
                />
                <SliderRow
                  label="Height Extrude (Y)"
                  value={objOv.scaleXYZ?.[1] ?? 1}
                  min={0.25}
                  max={4.0}
                  step={0.05}
                  unit="x"
                  onChange={(v) =>
                    onUpdateObjectOverride(sceneId, activeObjId, {
                      ...objOv,
                      scaleXYZ: [objOv.scaleXYZ?.[0] ?? 1, v, objOv.scaleXYZ?.[2] ?? 1],
                    })
                  }
                />
                <SliderRow
                  label="Depth Extrude (Z)"
                  value={objOv.scaleXYZ?.[2] ?? 1}
                  min={0.25}
                  max={4.0}
                  step={0.05}
                  unit="x"
                  onChange={(v) =>
                    onUpdateObjectOverride(sceneId, activeObjId, {
                      ...objOv,
                      scaleXYZ: [objOv.scaleXYZ?.[0] ?? 1, objOv.scaleXYZ?.[1] ?? 1, v],
                    })
                  }
                />
              </div>

              <button
                type="button"
                onClick={() => onApplyObjectToAllScenes(activeObjId, objOv)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-800/80 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                Apply Position &amp; Size to All {sceneCount} Scenes
              </button>
            </div>
          </>
        )}

        {tab === 'anim' && (
          <div className="space-y-3">
            {/* Switchable Plan B Stickman Model Style Preset (Classic & 5 Plan B Designs) */}
            {onUpdateStickmanStyle && (() => {
              const curStyle = sanitizeStickmanStyleConfig(overrides.stickmanStyle ?? DEFAULT_STICKMAN_STYLE);
              const setPreset = (presetId: StickmanStylePresetId) => {
                const nextCfg = getStickmanStylePresetConfig(presetId);
                onUpdateStickmanStyle({
                  ...nextCfg,
                  comicEmoteOverride: curStyle.comicEmoteOverride,
                });
              };
              const toggleStyleFlag = (
                key:
                  | 'curvedLimbs'
                  | 'expressive3DFace'
                  | 'chunkyFootwearAndMittens'
                  | 'comicEmotes3D',
              ) => {
                onUpdateStickmanStyle({
                  ...curStyle,
                  [key]: !curStyle[key],
                });
              };
              return (
                <div className="space-y-2.5 rounded-xl border border-amber-400/35 bg-zinc-900/65 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                      <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span>Plan B Stickman Style</span>
                    </div>
                    {onOpenStickmanLab && (
                      <button
                        type="button"
                        onClick={onOpenStickmanLab}
                        className="rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-200 hover:bg-amber-400/25 cursor-pointer whitespace-nowrap"
                      >
                        Open Plan B Lab
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {STICKMAN_STYLE_PRESETS.map((preset) => {
                      const isActive = curStyle.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setPreset(preset.id)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[10.5px] font-semibold transition cursor-pointer truncate ${
                            isActive
                              ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                              : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700 hover:text-white'
                          }`}
                          title={preset.tagline}
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: preset.accentHex }}
                          />
                          <span className="truncate">{preset.code}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-1 border-t border-zinc-800/80 text-[10.5px] text-zinc-300">
                    {(
                      [
                        ['expressive3DFace', '3D Pop-Out Face'],
                        ['curvedLimbs', 'Bendy Noodle Limbs'],
                        ['chunkyFootwearAndMittens', 'Chunky Kicks/Hands'],
                        ['comicEmotes3D', '3D Comic Emotes'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={curStyle[key]}
                          onChange={() => toggleStyleFlag(key)}
                          className="accent-amber-400 cursor-pointer"
                        />
                        <span className="truncate">{label}</span>
                      </label>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-zinc-800/80">
                    <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                      <span>Limb Thickness</span>
                      <select
                        value={
                          curStyle.limbThickness <= 0.5
                            ? '0.45'
                            : curStyle.limbThickness <= 0.68
                              ? '0.58'
                              : curStyle.limbThickness <= 0.88
                                ? '0.76'
                                : '1'
                        }
                        onChange={(e) =>
                          onUpdateStickmanStyle({
                            ...curStyle,
                            limbThickness: Number(e.target.value),
                          })
                        }
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200 focus:border-amber-400 focus:outline-none"
                      >
                        <option value="0.45">Ultra-Thin Ink</option>
                        <option value="0.58">Slim Stick</option>
                        <option value="0.76">Medium</option>
                        <option value="1">Classic Thick</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                      <span>Snappy Framerate</span>
                      <select
                        value={String(curStyle.steppedAnimation ? curStyle.steppedFps : 60)}
                        onChange={(e) => {
                          const nextFps = Number(e.target.value);
                          onUpdateStickmanStyle({
                            ...curStyle,
                            steppedFps: nextFps,
                            steppedAnimation: nextFps < 60,
                          });
                        }}
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200 focus:border-amber-400 focus:outline-none"
                      >
                        <option value="8">8 fps (Ultra Snappy)</option>
                        <option value="12">12 fps (Plan B Snappy)</option>
                        <option value="16">16 fps (Crisp)</option>
                        <option value="60">60 fps (Smooth)</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                      <span>Body Variety</span>
                      <select
                        value={curStyle.bodyArchetype}
                        onChange={(e) =>
                          onUpdateStickmanStyle({
                            ...curStyle,
                            bodyArchetype: e.target.value as StickmanBodyArchetype,
                          })
                        }
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200 focus:border-amber-400 focus:outline-none"
                      >
                        <option value="auto">Variety Mix</option>
                        <option value="standard">Standard</option>
                        <option value="tall_lanky">Tall / Lanky</option>
                        <option value="chibi_compact">Chibi / Compact</option>
                        <option value="broad_stocky">Broad / Stocky</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                      <span>3D Emote Icon</span>
                      <select
                        value={curStyle.comicEmoteOverride}
                        onChange={(e) =>
                          onUpdateStickmanStyle({
                            ...curStyle,
                            comicEmoteOverride: e.target.value as StickmanComicEmote,
                          })
                        }
                        className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200 focus:border-amber-400 focus:outline-none"
                      >
                        <option value="auto">Auto by Expr</option>
                        <option value="sweat">Sweat Drops</option>
                        <option value="anger_vein">Anger Vein</option>
                        <option value="lightbulb">Idea Bulb</option>
                        <option value="sparks">Comic Sparks</option>
                        <option value="dizzy">Dizzy Stars</option>
                        <option value="none">Off</option>
                      </select>
                    </label>
                  </div>
                </div>
              );
            })()}

            {/* Character Picker */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Pick Character / Actor</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, DEFAULT_CHARACTER_OVERRIDE)
                  }
                  className="text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset Anim
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {items.map((item) => {
                  const selected = activeObjId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectObject(item.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium truncate cursor-pointer ${
                        selected
                          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pose & Ragdoll Preset */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white truncate">
                  {activeObjLabel}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      hidden: !charOv.hidden,
                    })
                  }
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                    charOv.hidden
                      ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                      : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  {charOv.hidden ? 'Hidden' : 'Visible'}
                </button>
              </div>

              {/* Deterministic vs Physics Ragdoll Toggle */}
              <div className="space-y-1.5 rounded-lg border border-amber-500/30 bg-amber-500/8 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-200">
                    Physics Mode (Ragdoll)
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    {charOv.ragdollEnabled ? 'Live Physics' : 'Deterministic'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCharacterOverride?.(sceneId, activeObjId, {
                        ...charOv,
                        ragdollEnabled: false,
                      })
                    }
                    className={`rounded-md border px-2 py-1.5 text-[10.5px] font-semibold transition cursor-pointer ${
                      !charOv.ragdollEnabled
                        ? 'border-emerald-400/80 bg-emerald-500/20 text-emerald-100'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    Deterministic
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCharacterOverride?.(sceneId, activeObjId, {
                        ...charOv,
                        ragdollEnabled: true,
                      })
                    }
                    className={`rounded-md border px-2 py-1.5 text-[10.5px] font-semibold transition cursor-pointer ${
                      charOv.ragdollEnabled
                        ? 'border-amber-400/80 bg-amber-500/25 text-amber-100'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    Ragdoll Physics
                  </button>
                </div>
                {charOv.ragdollEnabled && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCharacterOverride?.(sceneId, activeObjId, {
                        ...charOv,
                        ragdollEnabled: true,
                        ragdollImpulseNonce: (charOv.ragdollImpulseNonce || 0) + 1,
                      })
                    }
                    className="w-full rounded-md border border-rose-400/60 bg-rose-500/20 py-1.5 text-[10.5px] font-semibold text-rose-100 hover:bg-rose-500/30 transition cursor-pointer"
                  >
                    Push / Drop Ragdoll!
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">Action / Pose Override</span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'idle', label: 'Idle' },
                      { id: 'walk', label: 'Walk' },
                      { id: 'rush', label: 'Sprint' },
                      { id: 'think_walk', label: 'Stroll' },
                      { id: 'arms_crossed', label: 'Arms Cross' },
                      { id: 'wave', label: 'Wave' },
                      { id: 'cheer', label: 'Cheer' },
                      { id: 'chat_talk', label: 'Talk' },
                      { id: 'point', label: 'Point' },
                      { id: 'raise_hand', label: 'Raise Hand' },
                      { id: 'facepalm', label: 'Facepalm' },
                      { id: 'drop_jaw', label: 'Drop Jaw' },
                      { id: 'crouch_tie', label: 'Crouch' },
                      { id: 'sit', label: 'Sit' },
                      { id: 'nervous_guard', label: 'Guard' },
                      { id: 'deep_inhale', label: 'Inhale' },
                      { id: 'exhale_relief', label: 'Exhale' },
                      { id: 'boxer_shadow', label: 'Shadow Box' },
                      { id: 'boxer_clash_gloves', label: 'Clash' },
                      { id: 'boxer_charge_hook', label: 'Hook Wind' },
                      { id: 'referee_halt', label: 'Ref Halt' },
                      { id: 'dance_ragdoll', label: 'Rag Dance' },
                      { id: 'ragdoll_flop', label: 'Rag Flop' },
                    ] as { id: CharacterPosePreset; label: string }[]
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          posePreset: p.id,
                          ragdollEnabled:
                            p.id === 'dance_ragdoll' || p.id === 'ragdoll_flop'
                              ? true
                              : charOv.ragdollEnabled,
                        })
                      }
                      className={`rounded-md border px-1.5 py-1 text-[10px] font-medium truncate cursor-pointer ${
                        charOv.posePreset === p.id
                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">Facial Expression (V2 &amp; Classic)</span>
                <select
                  value={charOv.expressionOverride}
                  onChange={(e) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      expressionOverride: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="auto">Auto (Scene Script)</option>
                  <optgroup label="V2 Studio Expressions">
                    <option value="neutral">Neutral / Calm</option>
                    <option value="focused">Focused / Serious</option>
                    <option value="smirk">Smirk / Confident</option>
                    <option value="happy">Happy / Bright Grin</option>
                    <option value="angry">Angry / Fierce</option>
                    <option value="strained">Strained / Gritted</option>
                    <option value="shocked">Shocked / Wide Eyes</option>
                    <option value="thinking">Thinking / Suspicious</option>
                    <option value="exhausted">Exhausted / KO Tired</option>
                    <option value="eureka">Eureka / Spark</option>
                    <option value="talking">Talking (Lip Sync)</option>
                    <option value="derp">Derp / Blank Comedy</option>
                  </optgroup>
                  <optgroup label="Legacy School Codes">
                    <option value="E1">E1 · Proud / Calm</option>
                    <option value="E1_wide">E1 Wide · Big Grin</option>
                    <option value="E2">E2 · Innocent / Derp</option>
                    <option value="E3">E3 · Curious</option>
                    <option value="E4">E4 · Shocked</option>
                    <option value="E5">E5 · Worried</option>
                    <option value="E6">E6 · Blank Stunned</option>
                    <option value="E7">E7 · Focused Thinking</option>
                    <option value="E8">E8 · Knowing Smirk</option>
                    <option value="E9">E9 · Holding Laugh</option>
                    <option value="E10">E10 · Tired Eyes</option>
                  </optgroup>
                </select>
              </label>

              <SliderRow
                label={charOv.ragdollEnabled ? 'Ragdoll Floppiness (Limpness)' : 'Ragdoll Floppiness'}
                value={charOv.ragdollMul}
                min={0.1}
                max={2.5}
                step={0.05}
                unit="×"
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    ragdollMul: v,
                  })
                }
              />
              <SliderRow
                label="Animation Speed"
                value={charOv.animSpeed}
                min={0.2}
                max={3.0}
                step={0.1}
                unit="×"
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    animSpeed: v,
                  })
                }
              />

              {/* V2 Character Model & Look Customization */}
              <div className="space-y-2 border-t border-zinc-800 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-200">
                    Actor Model &amp; Look (V2)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          randomSeedNonce: Math.floor(Math.random() * 899999) + 100,
                          faceTypeOverride: 'auto',
                          bodyTypeOverride: 'auto',
                          hairStyleOverride: 'auto',
                          hairBangsOverride: 'auto',
                          hairColorOverride: 'auto',
                          outfitStyleOverride: 'auto',
                          outfitColorOverride: 'auto',
                        })
                      }
                      className="flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-400/25 cursor-pointer"
                    >
                      <Shuffle className="h-3 w-3" />
                      <span>Randomize</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          randomSeedNonce: 0,
                          lowPolyModelOverride: 'auto',
                          faceTypeOverride: 'auto',
                          bodyTypeOverride: 'auto',
                          hairStyleOverride: 'auto',
                          hairBangsOverride: 'auto',
                          hairColorOverride: 'auto',
                          outfitStyleOverride: 'auto',
                          outfitColorOverride: 'auto',
                        })
                      }
                      className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Face Style</span>
                    <select
                      value={charOv.faceTypeOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          faceTypeOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {FACE_TYPE_PRESETS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Body Build</span>
                    <select
                      value={charOv.bodyTypeOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          bodyTypeOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {BODY_TYPE_PRESETS.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Hair Style</span>
                    <select
                      value={charOv.hairStyleOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          hairStyleOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {HAIR_TYPE_PRESETS.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Bangs</span>
                    <select
                      value={charOv.hairBangsOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          hairBangsOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {BANGS_TYPE_PRESETS.map((bg) => (
                        <option key={bg.id} value={bg.id}>
                          {bg.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Hair Color</span>
                    <select
                      value={charOv.hairColorOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          hairColorOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {HAIR_COLOR_PRESETS.map((hc) => (
                        <option key={hc.id} value={hc.id}>
                          {hc.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Outfit Style</span>
                    <select
                      value={charOv.outfitStyleOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          outfitStyleOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {CLOTHING_PRESETS.map((cl) => (
                        <option key={cl.id} value={cl.id}>
                          {cl.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="col-span-2 flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Outfit Color Palette</span>
                    <select
                      value={charOv.outfitColorOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          outfitColorOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default Palette</option>
                      {OUTFIT_COLOR_SWATCHES.map((sw) => (
                        <option key={sw.id} value={sw.id}>
                          {sw.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Cloth Physics</span>
                    <select
                      value={charOv.clothGarmentOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          clothGarmentOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Auto (Outfit Match)</option>
                      {VERLET_CLOTH_GARMENT_LIST.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-0.5 text-[10px] text-zinc-400">
                    <span>Cloth Fabric</span>
                    <select
                      value={charOv.clothFabricOverride ?? 'auto'}
                      onChange={(e) =>
                        onUpdateCharacterOverride?.(sceneId, activeObjId, {
                          ...charOv,
                          clothFabricOverride: e.target.value,
                        })
                      }
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
                    >
                      <option value="auto">Default</option>
                      {Object.values(CLOTH_FABRIC_PRESETS).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              {onApplyCharacterToAllScenes && (
                <button
                  type="button"
                  onClick={() => onApplyCharacterToAllScenes(activeObjId, charOv)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-800/80 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                >
                  Apply Actor Settings to All {sceneCount} Scenes
                </button>
              )}
            </div>

            {/* Core Anime Motion Engine (Spring Dynamics, Keyframe Track, Clips, Arm IK & Look-At) */}
            <AnimeMotionControls
              sceneId={sceneId}
              sceneU={sceneU}
              sceneStartSec={sceneStartSec}
              sceneDurationSec={sceneDurationSec}
              actorId={activeObjId}
              charOv={charOv}
              objectEntries={items}
              showMotionOverlay={showMotionOverlay}
              onToggleMotionOverlay={() => onToggleMotionOverlay?.()}
              onChange={(next) => onUpdateCharacterOverride?.(sceneId, activeObjId, next)}
              onSeekToTime={onSeekToTime}
            />

            {/* Character Movement Path (Start -> End across scene) */}
            <div className="space-y-2.5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-cyan-200">
                  Character Movement Path (Scene {sceneId})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      moveEndDelta: [0, 0, 0],
                      endRotYDelta: 0,
                    })
                  }
                  className="text-[10.5px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Clear Path
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { label: 'Walk Fwd', pos: [0, 0, 1.4] as [number, number, number], rot: 0 },
                  { label: 'Walk Back', pos: [0, 0, -1.4] as [number, number, number], rot: 0 },
                  { label: 'Slide Left', pos: [-1.4, 0, 0] as [number, number, number], rot: 0 },
                  { label: 'Slide Right', pos: [1.4, 0, 0] as [number, number, number], rot: 0 },
                  { label: 'Jump Up', pos: [0, 0.8, 0] as [number, number, number], rot: 0 },
                  { label: 'Turn 180°', pos: [0, 0, 0] as [number, number, number], rot: Math.PI },
                ].map((mp) => (
                  <button
                    key={mp.label}
                    type="button"
                    onClick={() =>
                      onUpdateCharacterOverride?.(sceneId, activeObjId, {
                        ...charOv,
                        posePreset: mp.pos[2] !== 0 || mp.pos[0] !== 0 ? 'walk' : charOv.posePreset,
                        moveEndDelta: mp.pos,
                        endRotYDelta: mp.rot,
                      })
                    }
                    className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-zinc-300 hover:border-cyan-400/50 hover:text-white cursor-pointer"
                  >
                    {mp.label}
                  </button>
                ))}
              </div>
              <SliderRow
                label="End Move X (Left / Right)"
                value={charOv.moveEndDelta[0]}
                min={-4.0}
                max={4.0}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    moveEndDelta: [v, charOv.moveEndDelta[1], charOv.moveEndDelta[2]],
                  })
                }
              />
              <SliderRow
                label="End Move Y (Jump / Drop)"
                value={charOv.moveEndDelta[1]}
                min={-2.0}
                max={3.0}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    moveEndDelta: [charOv.moveEndDelta[0], v, charOv.moveEndDelta[2]],
                  })
                }
              />
              <SliderRow
                label="End Move Z (Back / Forward)"
                value={charOv.moveEndDelta[2]}
                min={-4.0}
                max={4.0}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    moveEndDelta: [charOv.moveEndDelta[0], charOv.moveEndDelta[1], v],
                  })
                }
              />
              <SliderRow
                label="End Turn Rotation"
                value={(charOv.endRotYDelta * 180) / Math.PI}
                min={-360}
                max={360}
                step={5}
                unit="°"
                onChange={(deg) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    endRotYDelta: (deg * Math.PI) / 180,
                  })
                }
              />
            </div>

            {/* Fine Pose Joint Overrides */}
            <div className="space-y-2.5 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Fine Head, Torso &amp; Arm Angles
              </span>
              <SliderRow
                label="Head Turn (Yaw)"
                value={(charOv.headYawDelta * 180) / Math.PI}
                min={-75}
                max={75}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    headYawDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Head Nod (Pitch)"
                value={(charOv.headPitchDelta * 180) / Math.PI}
                min={-55}
                max={55}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    headPitchDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Head Tilt (Roll)"
                value={(charOv.headRollDelta * 180) / Math.PI}
                min={-45}
                max={45}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    headRollDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Torso Lean"
                value={(charOv.spinePitchDelta * 180) / Math.PI}
                min={-45}
                max={45}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    spinePitchDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Quick Left Arm Raise"
                value={charOv.armRaiseL}
                min={-0.6}
                max={1.0}
                step={0.05}
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    armRaiseL: v,
                  })
                }
              />
              <SliderRow
                label="Quick Right Arm Raise"
                value={charOv.armRaiseR}
                min={-0.6}
                max={1.0}
                step={0.05}
                onChange={(v) =>
                  onUpdateCharacterOverride?.(sceneId, activeObjId, {
                    ...charOv,
                    armRaiseR: v,
                  })
                }
              />
            </div>

            {/* Free Arm Joint Controls (Left & Right Shoulder + Elbow) */}
            <div className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-200">
                  Free Arm Joints (Left &amp; Right)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      armRaiseL: 0,
                      armRaiseR: 0,
                      lShoulderXDelta: 0,
                      lShoulderYDelta: 0,
                      lShoulderZDelta: 0,
                      lElbowXDelta: 0,
                      rShoulderXDelta: 0,
                      rShoulderYDelta: 0,
                      rShoulderZDelta: 0,
                      rElbowXDelta: 0,
                    })
                  }
                  className="text-[10.5px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset Arms
                </button>
              </div>

              <div className="space-y-2 border-t border-zinc-800/80 pt-2">
                <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-400">
                  Left Arm (Shoulder &amp; Elbow)
                </span>
                <SliderRow
                  label="L Shoulder Forward / Up (X)"
                  value={(charOv.lShoulderXDelta * 180) / Math.PI}
                  min={-180}
                  max={180}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      lShoulderXDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
                <SliderRow
                  label="L Shoulder Out / In (Z)"
                  value={(charOv.lShoulderZDelta * 180) / Math.PI}
                  min={-140}
                  max={140}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      lShoulderZDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
                <SliderRow
                  label="L Shoulder Twist (Y)"
                  value={(charOv.lShoulderYDelta * 180) / Math.PI}
                  min={-120}
                  max={120}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      lShoulderYDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
                <SliderRow
                  label="L Elbow Bend"
                  value={(charOv.lElbowXDelta * 180) / Math.PI}
                  min={-135}
                  max={150}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      lElbowXDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
              </div>

              <div className="space-y-2 border-t border-zinc-800/80 pt-2">
                <span className="block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-400">
                  Right Arm (Shoulder &amp; Elbow)
                </span>
                <SliderRow
                  label="R Shoulder Forward / Up (X)"
                  value={(charOv.rShoulderXDelta * 180) / Math.PI}
                  min={-180}
                  max={180}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      rShoulderXDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
                <SliderRow
                  label="R Shoulder Out / In (Z)"
                  value={(charOv.rShoulderZDelta * 180) / Math.PI}
                  min={-140}
                  max={140}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      rShoulderZDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
                <SliderRow
                  label="R Shoulder Twist (Y)"
                  value={(charOv.rShoulderYDelta * 180) / Math.PI}
                  min={-120}
                  max={120}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      rShoulderYDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
                <SliderRow
                  label="R Elbow Bend"
                  value={(charOv.rElbowXDelta * 180) / Math.PI}
                  min={-135}
                  max={150}
                  step={3}
                  unit="°"
                  onChange={(deg) =>
                    onUpdateCharacterOverride?.(sceneId, activeObjId, {
                      ...charOv,
                      rElbowXDelta: (deg * Math.PI) / 180,
                    })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {tab === 'build' && (
          <div className="space-y-3">
            {/* Spawn 3D Structures & Objects */}
            <div className="space-y-2 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-cyan-200">
                  <Boxes className="h-3.5 w-3.5" />
                  <span>Add &amp; Extrude 3D Objects</span>
                </span>
                <span className="text-[10px] text-zinc-400">Live + MP4</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { kind: 'building', label: '+ Building' },
                    { kind: 'wall', label: '+ Wall' },
                    { kind: 'pillar', label: '+ Pillar' },
                    { kind: 'platform', label: '+ Platform' },
                    { kind: 'box', label: '+ Crate/Box' },
                    { kind: 'sphere', label: '+ Sphere' },
                    { kind: 'tree', label: '+ Tree' },
                    { kind: 'desk', label: '+ Desk' },
                    { kind: 'stickman', label: '+ Stickman' },
                  ] as { kind: CustomBlockKind; label: string }[]
                ).map((item) => (
                  <button
                    key={item.kind}
                    type="button"
                    onClick={() => onAddCustomBlock?.(item.kind, sceneId)}
                    className="rounded-lg border border-zinc-700/80 bg-zinc-900 py-1.5 text-[10.5px] font-semibold text-zinc-200 hover:border-cyan-400/70 hover:bg-cyan-500/15 hover:text-cyan-100 cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Spawned Blocks List */}
            {customBlocks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 p-4 text-center text-[11px] text-zinc-400">
                Click any button above to spawn a building, wall, prop, or extra ragdoll stickman — then extrude its width, height, and depth live!
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400">
                    Spawned 3D Objects ({customBlocks.length})
                  </span>
                  <div className="max-h-32 space-y-1 overflow-y-auto pr-0.5">
                    {customBlocks.map((blk) => {
                      const active = selectedBlock?.id === blk.id;
                      return (
                        <div
                          key={blk.id}
                          className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${
                            active
                              ? 'border-cyan-400/70 bg-cyan-500/15 text-cyan-100'
                              : 'border-zinc-800 bg-zinc-900/70 text-zinc-300'
                          }`}
                        >
                          <span
                            className="h-3 w-3 shrink-0 rounded-sm border border-black/40"
                            style={{ backgroundColor: blk.color }}
                          />
                          <button
                            type="button"
                            onClick={() => onSelectObject(blk.id)}
                            className="min-w-0 flex-1 text-left text-[11px] font-medium truncate cursor-pointer"
                          >
                            {blk.name}{' '}
                            <span className="text-[9.5px] text-zinc-400">
                              ({blk.sceneScope === 'all' ? 'All' : `S${blk.sceneScope}`})
                            </span>
                          </button>
                          <button
                            type="button"
                            title="Duplicate object"
                            onClick={() => onDuplicateCustomBlock?.(blk.id)}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            title="Delete object"
                            onClick={() => onDeleteCustomBlock?.(blk.id)}
                            className="rounded p-1 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Custom Block Live Extruder */}
                {selectedBlock && (
                  <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={selectedBlock.name}
                        onChange={(e) =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            name: e.target.value,
                          })
                        }
                        className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            sceneScope:
                              selectedBlock.sceneScope === 'all' ? sceneId : 'all',
                          })
                        }
                        className="shrink-0 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-cyan-200 hover:bg-zinc-800 cursor-pointer"
                      >
                        {selectedBlock.sceneScope === 'all'
                          ? 'All Scenes'
                          : `Scene ${selectedBlock.sceneScope} Only`}
                      </button>
                    </div>

                    {/* Quick Extrude Presets */}
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            size: [
                              selectedBlock.size[0],
                              Math.min(20, Number((selectedBlock.size[1] + 1.5).toFixed(2))),
                              selectedBlock.size[2],
                            ],
                          })
                        }
                        className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-emerald-300 hover:border-emerald-500/50 cursor-pointer"
                      >
                        +1.5m Up
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            size: [
                              Math.min(16, Number((selectedBlock.size[0] + 1.0).toFixed(2))),
                              selectedBlock.size[1],
                              selectedBlock.size[2],
                            ],
                          })
                        }
                        className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-cyan-300 hover:border-cyan-500/50 cursor-pointer"
                      >
                        +1m Wide
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            size: [2.4, 7.5, 2.4],
                          })
                        }
                        className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                      >
                        Tower
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            size: [4.0, 0.35, 3.0],
                          })
                        }
                        className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
                      >
                        Floor Slab
                      </button>
                    </div>

                    <SliderRow
                      label="Extrude Width (X)"
                      value={selectedBlock.size[0]}
                      min={0.2}
                      max={16.0}
                      step={0.1}
                      unit="m"
                      onChange={(v) =>
                        onUpdateCustomBlock?.(selectedBlock.id, {
                          ...selectedBlock,
                          size: [v, selectedBlock.size[1], selectedBlock.size[2]],
                        })
                      }
                    />
                    <SliderRow
                      label="Extrude Height (Y)"
                      value={selectedBlock.size[1]}
                      min={0.2}
                      max={20.0}
                      step={0.1}
                      unit="m"
                      onChange={(v) =>
                        onUpdateCustomBlock?.(selectedBlock.id, {
                          ...selectedBlock,
                          size: [selectedBlock.size[0], v, selectedBlock.size[2]],
                        })
                      }
                    />
                    <SliderRow
                      label="Extrude Depth (Z)"
                      value={selectedBlock.size[2]}
                      min={0.2}
                      max={16.0}
                      step={0.1}
                      unit="m"
                      onChange={(v) =>
                        onUpdateCustomBlock?.(selectedBlock.id, {
                          ...selectedBlock,
                          size: [selectedBlock.size[0], selectedBlock.size[1], v],
                        })
                      }
                    />

                    <div className="border-t border-zinc-800 pt-2 space-y-2">
                      <SliderRow
                        label="Position X"
                        value={selectedBlock.position[0]}
                        min={-16}
                        max={16}
                        step={0.1}
                        unit="m"
                        onChange={(v) =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            position: [v, selectedBlock.position[1], selectedBlock.position[2]],
                          })
                        }
                      />
                      <SliderRow
                        label="Position Y (Ground)"
                        value={selectedBlock.position[1]}
                        min={-3}
                        max={10}
                        step={0.05}
                        unit="m"
                        onChange={(v) =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            position: [selectedBlock.position[0], v, selectedBlock.position[2]],
                          })
                        }
                      />
                      <SliderRow
                        label="Position Z"
                        value={selectedBlock.position[2]}
                        min={-16}
                        max={16}
                        step={0.1}
                        unit="m"
                        onChange={(v) =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            position: [selectedBlock.position[0], selectedBlock.position[1], v],
                          })
                        }
                      />
                      <SliderRow
                        label="Yaw Rotation"
                        value={(selectedBlock.rotY * 180) / Math.PI}
                        min={-180}
                        max={180}
                        step={3}
                        unit="°"
                        onChange={(deg) =>
                          onUpdateCustomBlock?.(selectedBlock.id, {
                            ...selectedBlock,
                            rotY: (deg * Math.PI) / 180,
                          })
                        }
                      />
                    </div>

                    {selectedBlock.kind === 'stickman' && (
                      <label className="block space-y-1 border-t border-zinc-800 pt-2">
                        <span className="text-[11px] text-zinc-400">Ragdoll Stickman Action</span>
                        <select
                          value={selectedBlock.stickmanAnim ?? 'dance_ragdoll'}
                          onChange={(e) =>
                            onUpdateCustomBlock?.(selectedBlock.id, {
                              ...selectedBlock,
                              stickmanAnim: e.target.value as CustomStickmanAnim,
                            })
                          }
                          className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="dance_ragdoll">Ragdoll Dance (Funny)</option>
                          <option value="wave">Wave Hello</option>
                          <option value="cheer">Jump &amp; Cheer</option>
                          <option value="walk">Walk in Place</option>
                          <option value="idle">Chill Idle</option>
                        </select>
                      </label>
                    )}

                    {/* Colors */}
                    <div className="flex items-center justify-between gap-3 border-t border-zinc-800 pt-2 text-[11px]">
                      <label className="flex items-center gap-1.5 text-zinc-300">
                        <span>Main Color</span>
                        <input
                          type="color"
                          value={selectedBlock.color}
                          onChange={(e) =>
                            onUpdateCustomBlock?.(selectedBlock.id, {
                              ...selectedBlock,
                              color: e.target.value,
                            })
                          }
                          className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 text-zinc-300">
                        <span>Accent</span>
                        <input
                          type="color"
                          value={selectedBlock.accentColor}
                          onChange={(e) =>
                            onUpdateCustomBlock?.(selectedBlock.id, {
                              ...selectedBlock,
                              accentColor: e.target.value,
                            })
                          }
                          className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'camera' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={onToggleFreeOrbit}
              className={`flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                freeOrbit
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Orbit className="h-4 w-4" />
              <span>
                {freeOrbit
                  ? 'Free 360° Orbit Active (Drag Viewport)'
                  : 'Enable Free 360° Orbit Preview'}
              </span>
            </button>

            {/* Capture Orbit View as Start / End Camera Keyframes */}
            <div className="space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
                  <Video className="h-3.5 w-3.5" />
                  <span>Camera Movement Keyframes</span>
                </span>
                {camOv.keyframeMode === 'absolute' && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCameraOverride(sceneId, {
                        ...camOv,
                        keyframeMode: 'offset',
                        absStartPos: undefined,
                        absStartTarget: undefined,
                        absEndPos: undefined,
                        absEndTarget: undefined,
                      })
                    }
                    className="text-[10.5px] text-rose-300 hover:text-rose-200 cursor-pointer"
                  >
                    Clear Path
                  </button>
                )}
              </div>
              <p className="text-[10.5px] text-zinc-400">
                Orbit freely in 3D, then capture Start &amp; End frames to create your own animated camera movement!
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onCaptureCameraKeyframe?.(sceneId, 'start')}
                  className="rounded-lg border border-emerald-500/60 bg-emerald-500/15 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  {camOv.absStartPos ? '✓ Update Start' : 'Capture Start'}
                </button>
                <button
                  type="button"
                  onClick={() => onCaptureCameraKeyframe?.(sceneId, 'end')}
                  className="rounded-lg border border-cyan-500/60 bg-cyan-500/15 py-1.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                >
                  {camOv.absEndPos ? '✓ Update End' : 'Capture End'}
                </button>
              </div>

              {/* Quick Motion Presets */}
              <div className="space-y-1">
                <span className="text-[10.5px] text-zinc-400">Quick Camera Motion Presets</span>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { label: 'Dolly In', pe: [0, 0, -1.2] as [number, number, number], te: [0, 0, 0] as [number, number, number] },
                    { label: 'Dolly Out', pe: [0, 0, 1.4] as [number, number, number], te: [0, 0, 0] as [number, number, number] },
                    { label: 'Pan Left', pe: [-1.2, 0, 0] as [number, number, number], te: [-0.8, 0, 0] as [number, number, number] },
                    { label: 'Pan Right', pe: [1.2, 0, 0] as [number, number, number], te: [0.8, 0, 0] as [number, number, number] },
                    { label: 'Crane Up', pe: [0, 1.3, 0.4] as [number, number, number], te: [0, 0.3, 0] as [number, number, number] },
                    { label: 'Static', pe: [0, 0, 0] as [number, number, number], te: [0, 0, 0] as [number, number, number] },
                  ].map((mp) => (
                    <button
                      key={mp.label}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          posEndDelta: mp.pe,
                          targetEndDelta: mp.te,
                        })
                      }
                      className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-zinc-300 hover:border-emerald-400/50 hover:text-white cursor-pointer"
                    >
                      {mp.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Motion Easing */}
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'smooth', label: 'Smooth' },
                    { id: 'linear', label: 'Linear' },
                    { id: 'easeOut', label: 'EaseOut' },
                    { id: 'whip', label: 'Whip' },
                  ] as { id: CameraMoveEaseMode; label: string }[]
                ).map((em) => (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() =>
                      onUpdateCameraOverride(sceneId, {
                        ...camOv,
                        moveEase: em.id,
                      })
                    }
                    className={`rounded-md border py-1 text-[10px] font-medium cursor-pointer ${
                      (camOv.moveEase ?? 'smooth') === em.id
                        ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {em.label}
                  </button>
                ))}
              </div>

              <SliderRow
                label="End Move X (Pan / Orbit)"
                value={camOv.posEndDelta?.[0] ?? 0}
                min={-3.5}
                max={3.5}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posEndDelta: [v, camOv.posEndDelta?.[1] ?? 0, camOv.posEndDelta?.[2] ?? 0],
                  })
                }
              />
              <SliderRow
                label="End Move Y (Crane)"
                value={camOv.posEndDelta?.[1] ?? 0}
                min={-2.5}
                max={3.0}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posEndDelta: [camOv.posEndDelta?.[0] ?? 0, v, camOv.posEndDelta?.[2] ?? 0],
                  })
                }
              />
              <SliderRow
                label="End Move Z (Dolly In/Out)"
                value={camOv.posEndDelta?.[2] ?? 0}
                min={-3.5}
                max={3.5}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posEndDelta: [camOv.posEndDelta?.[0] ?? 0, camOv.posEndDelta?.[1] ?? 0, v],
                  })
                }
              />
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Scene {sceneId} Camera Framing
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateCameraOverride(sceneId, DEFAULT_CAMERA_OVERRIDE)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset Camera
                </button>
              </div>
              <SliderRow
                label="Camera X Offset"
                value={camOv.posDelta[0]}
                min={-2.2}
                max={2.2}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posDelta: [v, camOv.posDelta[1], camOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Camera Y Offset"
                value={camOv.posDelta[1]}
                min={-1.5}
                max={1.8}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posDelta: [camOv.posDelta[0], v, camOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Camera Z Pullback"
                value={camOv.posDelta[2]}
                min={-1.5}
                max={2.2}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posDelta: [camOv.posDelta[0], camOv.posDelta[1], v],
                  })
                }
              />
              <SliderRow
                label="Target Aim X"
                value={camOv.targetDelta[0]}
                min={-1.5}
                max={1.5}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    targetDelta: [v, camOv.targetDelta[1], camOv.targetDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Target Aim Y"
                value={camOv.targetDelta[1]}
                min={-1.2}
                max={1.2}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    targetDelta: [camOv.targetDelta[0], v, camOv.targetDelta[2]],
                  })
                }
              />
              <SliderRow
                label="FOV Adjustment"
                value={camOv.fovDelta}
                min={-14}
                max={18}
                step={0.5}
                unit="°"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    fovDelta: v,
                  })
                }
              />
              <SliderRow
                label="Dutch Roll"
                value={camOv.rollDelta}
                min={-12}
                max={12}
                step={0.5}
                unit="°"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    rollDelta: v,
                  })
                }
              />
            </div>

            {/* Jump-Cut Punch-In Override */}
            <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-amber-200">
                    Jump-Cut Punch-In
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    Coordinated FOV + Dolly Magnification
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCameraOverride(sceneId, {
                      ...camOv,
                      punchInScale: 1,
                      punchInFocus: 'head',
                      punchInEase: 'cut',
                      punchInAtMs: 0,
                    })
                  }
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset
                </button>
              </div>

              {/* Quick Magnification Chips */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Off', val: 1 },
                  { label: '1.25×', val: 1.25 },
                  { label: '1.50×', val: 1.5 },
                  { label: '1.75×', val: 1.75 },
                ].map((chip) => {
                  const active = Math.abs((camOv.punchInScale ?? 1) - chip.val) < 0.02;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          punchInScale: chip.val,
                        })
                      }
                      className={`rounded-lg border py-1 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'border-amber-400/70 bg-amber-400/20 text-amber-100'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <SliderRow
                label="Scale / FOV Factor"
                value={camOv.punchInScale ?? 1}
                min={1.0}
                max={2.0}
                step={0.05}
                unit="×"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    punchInScale: v,
                  })
                }
              />

              {/* Instant Snap Toggle + Ease Curve */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-300">Instant Snap on Timer</span>
                  <button
                    type="button"
                    onClick={() => {
                      const isInstant = (camOv.punchInEase ?? 'cut') !== 'smooth';
                      onUpdateCameraOverride(sceneId, {
                        ...camOv,
                        punchInEase: isInstant ? 'smooth' : 'cut',
                      });
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                      (camOv.punchInEase ?? 'cut') !== 'smooth'
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {(camOv.punchInEase ?? 'cut') !== 'smooth' ? 'SNAP: ON' : 'SMOOTH'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'cut', label: '0-Frame Cut' },
                      { id: 'impact', label: 'Impact Pop' },
                      { id: 'smooth', label: 'Smooth Ease' },
                    ] as { id: PunchInEaseMode; label: string }[]
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          punchInEase: mode.id,
                        })
                      }
                      className={`rounded-lg border py-1 text-[10.5px] font-medium cursor-pointer ${
                        (camOv.punchInEase ?? 'cut') === mode.id
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Focus Anchor Selector */}
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-300">Punch-In Focus Target</span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'head', label: 'Head' },
                      { id: 'chest', label: 'Chest' },
                      { id: 'prop', label: 'Prop' },
                      { id: 'target', label: 'Frame' },
                    ] as { id: PunchInFocusMode; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          punchInFocus: f.id,
                        })
                      }
                      className={`rounded-lg border py-1 text-[11px] font-medium cursor-pointer ${
                        (camOv.punchInFocus ?? 'head') === f.id
                          ? 'border-cyan-400/70 bg-cyan-400/15 text-cyan-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <SliderRow
                label="Trigger Delay (Scene Timer)"
                value={camOv.punchInAtMs ?? 0}
                min={0}
                max={1500}
                step={50}
                unit="ms"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    punchInAtMs: v,
                  })
                }
              />
            </div>
          </div>
        )}

        {tab === 'lighting' && (
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Scene {sceneId} Atmosphere &amp; Lighting
              </span>
              <button
                type="button"
                onClick={() => onUpdateLightingOverride(sceneId, DEFAULT_LIGHTING_OVERRIDE)}
                className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
              >
                Reset Light
              </button>
            </div>

            {/* Quick Lighting Mood Presets */}
            <div className="space-y-1">
              <span className="text-[10.5px] text-zinc-400">Quick Mood Presets</span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    {
                      label: 'Warm Arena',
                      cfg: {
                        keyAzimuthDeg: 32,
                        keyElevationDeg: 58,
                        keyIntensityMul: 1.25,
                        ambientIntensityMul: 1.05,
                        rimIntensityMul: 1.35,
                        shaftOpacityMul: 1.3,
                        fogDensityMul: 0.9,
                        freezeDesatMul: 0.5,
                        keyColorTint: '#ffe8b8',
                      },
                    },
                    {
                      label: 'Cold Freeze',
                      cfg: {
                        keyAzimuthDeg: -24,
                        keyElevationDeg: 64,
                        keyIntensityMul: 1.15,
                        ambientIntensityMul: 1.15,
                        rimIntensityMul: 1.5,
                        shaftOpacityMul: 1.6,
                        fogDensityMul: 1.2,
                        freezeDesatMul: 1.55,
                        keyColorTint: '#8cd3ff',
                      },
                    },
                    {
                      label: 'Dramatic Rim',
                      cfg: {
                        keyAzimuthDeg: -65,
                        keyElevationDeg: 42,
                        keyIntensityMul: 1.35,
                        ambientIntensityMul: 0.6,
                        rimIntensityMul: 2.1,
                        shaftOpacityMul: 1.8,
                        fogDensityMul: 1.35,
                        freezeDesatMul: 1.1,
                        keyColorTint: '#ffd89b',
                      },
                    },
                    {
                      label: 'Bright Studio',
                      cfg: {
                        keyAzimuthDeg: 28,
                        keyElevationDeg: 54,
                        keyIntensityMul: 1.3,
                        ambientIntensityMul: 1.55,
                        rimIntensityMul: 1.25,
                        shaftOpacityMul: 0.5,
                        fogDensityMul: 0.2,
                        freezeDesatMul: 0.4,
                        keyColorTint: '#ffffff',
                      },
                    },
                    {
                      label: 'Dark Noir',
                      cfg: {
                        keyAzimuthDeg: 72,
                        keyElevationDeg: 36,
                        keyIntensityMul: 1.1,
                        ambientIntensityMul: 0.35,
                        rimIntensityMul: 1.7,
                        shaftOpacityMul: 2.0,
                        fogDensityMul: 1.65,
                        freezeDesatMul: 1.8,
                        keyColorTint: '#cbd5e1',
                      },
                    },
                    {
                      label: 'Default',
                      cfg: DEFAULT_LIGHTING_OVERRIDE,
                    },
                  ] as { label: string; cfg: LightingSceneOverride }[]
                ).map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => onUpdateLightingOverride(sceneId, preset.cfg)}
                    className="rounded-md border border-zinc-800 bg-zinc-900 py-1 text-[10px] font-medium text-zinc-300 hover:border-amber-400/60 hover:text-white cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
              label="Key Light Azimuth"
              value={lightOv.keyAzimuthDeg}
              min={-180}
              max={180}
              step={2}
              unit="°"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, keyAzimuthDeg: v })
              }
            />
            <SliderRow
              label="Key Light Elevation"
              value={lightOv.keyElevationDeg}
              min={10}
              max={85}
              step={2}
              unit="°"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, keyElevationDeg: v })
              }
            />
            <SliderRow
              label="Key Light Power"
              value={lightOv.keyIntensityMul}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, keyIntensityMul: v })
              }
            />
            <SliderRow
              label="Ambient Fill Level"
              value={lightOv.ambientIntensityMul}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, ambientIntensityMul: v })
              }
            />
            <SliderRow
              label="Rim & Kicker Lights"
              value={lightOv.rimIntensityMul ?? 1}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, rimIntensityMul: v })
              }
            />
            <SliderRow
              label="Volumetric Beams / Shafts"
              value={lightOv.shaftOpacityMul}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, shaftOpacityMul: v })
              }
            />
            <SliderRow
              label="Fog / Atmosphere Haze"
              value={lightOv.fogDensityMul ?? 1}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, fogDensityMul: v })
              }
            />
            <SliderRow
              label="Time-Freeze Desat / Tint"
              value={lightOv.freezeDesatMul ?? 1}
              min={0}
              max={2.5}
              step={0.05}
              unit="×"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, freezeDesatMul: v })
              }
            />

            {/* Key Light Color Tint Swatches */}
            <div className="space-y-1.5 pt-1 border-t border-zinc-800/80">
              <div className="flex items-center justify-between text-[10.5px] text-zinc-400">
                <span>Key Color Tint</span>
                <span className="font-mono text-[10px] text-zinc-500">
                  {lightOv.keyColorTint || 'Auto'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {[
                  { hex: '', label: 'Auto', bg: 'linear-gradient(135deg,#fde68a,#7dd3fc)' },
                  { hex: '#ffffff', label: 'Neutral', bg: '#ffffff' },
                  { hex: '#ffe4b5', label: 'Warm', bg: '#ffe4b5' },
                  { hex: '#8cd3ff', label: 'Ice', bg: '#8cd3ff' },
                  { hex: '#fda4af', label: 'Rose', bg: '#fda4af' },
                  { hex: '#86efac', label: 'Mint', bg: '#86efac' },
                ].map((sw) => {
                  const active = (lightOv.keyColorTint ?? '') === sw.hex;
                  return (
                    <button
                      key={sw.label}
                      type="button"
                      title={sw.label}
                      onClick={() =>
                        onUpdateLightingOverride(sceneId, { ...lightOv, keyColorTint: sw.hex })
                      }
                      className={`h-6 flex-1 rounded-md border transition cursor-pointer ${
                        active
                          ? 'border-emerald-400 ring-1 ring-emerald-400/70'
                          : 'border-zinc-700 hover:border-zinc-500'
                      }`}
                      style={{ background: sw.bg }}
                    />
                  );
                })}
              </div>
            </div>

            {onApplyLightingToAllScenes && (
              <button
                type="button"
                onClick={() => onApplyLightingToAllScenes(lightOv)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-800/80 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                Apply Lighting to All {sceneCount} Scenes
              </button>
            )}

            <div className="mt-2 border-t border-zinc-800 pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Bloom Post-Glow</span>
                <button
                  type="button"
                  onClick={onToggleBloom}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                    bloomEnabled
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  {bloomEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <SliderRow
                label="Bloom Strength"
                value={bloomStrength}
                min={0}
                max={1.5}
                step={0.02}
                onChange={onChangeBloomStrength}
              />
            </div>
          </div>
        )}

        {tab === 'audio' && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Project Background Music (BGM)
                </span>
                <span className="font-mono-tabular text-[10px] text-rose-300">
                  Synced Live + MP4
                </span>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">BGM Track Preset</span>
                <select
                  value={bgmTrackId}
                  onChange={(e) => onChangeBgmTrack?.(e.target.value as BgmPresetId)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {BGM_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label} · {b.mood}
                    </option>
                  ))}
                </select>
              </label>

              <SliderRow
                label="BGM Underscore Volume"
                value={bgmVolume}
                min={0}
                max={0.8}
                step={0.02}
                onChange={(v) => onChangeBgmVolume?.(v)}
              />

              <SliderRow
                label="Tension SFX Volume"
                value={sfxVolume}
                min={0}
                max={1.2}
                step={0.02}
                onChange={(v) => onChangeSfxVolume?.(v)}
              />
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Scene {sceneId} Dramatic Sound Effects
              </span>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Scene Enter SFX</span>
                  {sceneSfxId !== 'none' && onPreviewSfx && (
                    <button
                      type="button"
                      onClick={() => onPreviewSfx(sceneSfxId)}
                      className="flex items-center gap-1 text-emerald-300 hover:text-emerald-200 cursor-pointer"
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                      <span>Test</span>
                    </button>
                  )}
                </div>
                <select
                  value={sceneSfxId}
                  onChange={(e) => onChangeSceneSfx?.(sceneId, e.target.value as SfxPresetId)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {SFX_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} · {s.mood}
                    </option>
                  ))}
                </select>
              </div>

              {hasSceneImpact && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Shock / Impact Cue SFX</span>
                    {sceneImpactSfxId !== 'none' && onPreviewSfx && (
                      <button
                        type="button"
                        onClick={() => onPreviewSfx(sceneImpactSfxId)}
                        className="flex items-center gap-1 text-amber-300 hover:text-amber-200 cursor-pointer"
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        <span>Test</span>
                      </button>
                    )}
                  </div>
                  <select
                    value={sceneImpactSfxId}
                    onChange={(e) => onChangeSceneImpactSfx?.(sceneId, e.target.value as SfxPresetId)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    {SFX_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} · {s.mood}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'subtitles' && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Subtitles Overlay</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateSubtitlePrefs?.({ ...DEFAULT_SUBTITLE_PREFERENCES })}
                    className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSubtitles?.()}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                      showSubtitles
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {showSubtitles ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Quick Style Presets */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">Quick Style Presets</span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...DEFAULT_SUBTITLE_PREFERENCES,
                      })
                    }
                    className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-600 cursor-pointer"
                  >
                    Classic
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        displayMode: 'phrase_2',
                        caseMode: 'uppercase',
                        bottomPct: 22,
                        fontScale: 1.05,
                        outlineWidth: 8,
                        textColor: '#ffffff',
                        emphasisColor: '#fb7185',
                        outlineColor: '#09090b',
                        backdropOpacity: 0,
                        popAnimation: true,
                      })
                    }
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                  >
                    Thriller Pop
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        displayMode: 'phrase_4',
                        caseMode: 'original',
                        bottomPct: 16,
                        fontScale: 0.85,
                        outlineWidth: 3,
                        textColor: '#ffffff',
                        emphasisColor: '#facc15',
                        outlineColor: '#09090b',
                        backdropOpacity: 0.62,
                        popAnimation: false,
                      })
                    }
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    Clean Box
                  </button>
                </div>
              </div>

              {/* Grouping Display Mode */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">Display Grouping</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'word', label: '1 Word (Pop)' },
                      { id: 'phrase_2', label: '2–3 Words' },
                      { id: 'phrase_4', label: 'Short Chunk' },
                      { id: 'sentence', label: 'Full Beat Line' },
                    ] as { id: SubtitleDisplayMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, displayMode: opt.id })
                      }
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium cursor-pointer ${
                        subtitlePrefs.displayMode === opt.id
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Case & Pop Motion */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Text Case</span>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'original', label: 'Aa' },
                        { id: 'uppercase', label: 'AA' },
                      ] as { id: SubtitleCaseMode; label: string }[]
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          onUpdateSubtitlePrefs?.({ ...subtitlePrefs, caseMode: c.id })
                        }
                        className={`rounded-md border py-1 text-[11px] font-semibold cursor-pointer ${
                          subtitlePrefs.caseMode === c.id
                            ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Pop Animation</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        popAnimation: !subtitlePrefs.popAnimation,
                      })
                    }
                    className={`w-full rounded-md border py-1 text-[11px] font-semibold cursor-pointer ${
                      subtitlePrefs.popAnimation
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {subtitlePrefs.popAnimation ? 'Pop Bounce: ON' : 'Static: OFF'}
                  </button>
                </div>
              </div>
            </div>

            {/* Position, Scale, Outline & Backdrop */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Position &amp; Typography
              </span>
              <SliderRow
                label="Vertical Position (from Bottom)"
                value={subtitlePrefs.bottomPct}
                min={6}
                max={76}
                step={1}
                unit="%"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, bottomPct: v })
                }
              />
              <SliderRow
                label="Font Size Scale"
                value={subtitlePrefs.fontScale}
                min={0.65}
                max={1.55}
                step={0.05}
                unit="x"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, fontScale: v })
                }
              />
              <SliderRow
                label="Outline Stroke Width"
                value={subtitlePrefs.outlineWidth}
                min={0}
                max={14}
                step={0.5}
                unit="px"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, outlineWidth: v })
                }
              />
              <SliderRow
                label="Background Box Opacity"
                value={subtitlePrefs.backdropOpacity * 100}
                min={0}
                max={85}
                step={5}
                unit="%"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, backdropOpacity: v / 100 })
                }
              />
            </div>

            {/* Color Controls */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Caption Colors
              </span>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Main Text</span>
                <div className="flex items-center gap-1.5">
                  {['#ffffff', '#fef08a', '#67e8f9', '#e4e4e7'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set subtitle color ${hex}`}
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, textColor: hex })
                      }
                      className={`h-5 w-5 rounded-md border cursor-pointer ${
                        subtitlePrefs.textColor.toLowerCase() === hex
                          ? 'border-emerald-400 ring-1 ring-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={subtitlePrefs.textColor}
                    onChange={(e) =>
                      onUpdateSubtitlePrefs?.({ ...subtitlePrefs, textColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Emphasis Word</span>
                <div className="flex items-center gap-1.5">
                  {['#ffffff', '#facc15', '#fb7185', '#34d399', '#38bdf8'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set emphasis color ${hex}`}
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, emphasisColor: hex })
                      }
                      className={`h-5 w-5 rounded-md border cursor-pointer ${
                        subtitlePrefs.emphasisColor.toLowerCase() === hex
                          ? 'border-emerald-400 ring-1 ring-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={subtitlePrefs.emphasisColor}
                    onChange={(e) =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        emphasisColor: e.target.value,
                      })
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Outline Color</span>
                <div className="flex items-center gap-1.5">
                  {['#09090b', '#0f172a', '#4c0519', '#27272a'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set outline color ${hex}`}
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, outlineColor: hex })
                      }
                      className={`h-5 w-5 rounded-md border cursor-pointer ${
                        subtitlePrefs.outlineColor.toLowerCase() === hex
                          ? 'border-emerald-400 ring-1 ring-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={subtitlePrefs.outlineColor}
                    onChange={(e) =>
                      onUpdateSubtitlePrefs?.({ ...subtitlePrefs, outlineColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'cinema' && (
          <CinemaTabContent
            sceneId={sceneId}
            sceneTitle={sceneTitle}
            camOv={camOv}
            lookdev={getLookdevConfig(overrides)}
            bloomEnabled={bloomEnabled}
            bloomStrength={bloomStrength}
            animaticMode={animaticMode}
            isSoftwareGl={isSoftwareGl}
            onUpdateCameraOverride={onUpdateCameraOverride}
            onUpdateLookdev={(next) => onUpdateLookdev?.(next)}
            onToggleBloom={onToggleBloom}
            onChangeBloomStrength={onChangeBloomStrength}
            onToggleAnimaticMode={() => onToggleAnimaticMode?.()}
            onCreateBlueprintProject={onCreateBlueprintProject}
          />
        )}

        {tab === 'qa' && (
          <QaTabContent
            projectId={projectId}
            colliderCoverage={colliderCoverage}
            pacingProfileId={overrides.qaPacingProfile ?? 'standard'}
            ignoredPairs={overrides.qaIgnoredPairs ?? []}
            freeOrbit={freeOrbit}
            onChangePacingProfile={(p) => onChangeQaPacingProfile?.(p)}
            onToggleIgnorePair={(pairId) => onToggleQaIgnorePair?.(pairId)}
            onSeekToTime={(t) => onSeekToTime?.(t)}
            onInspectIssue={onInspectQaIssue}
            onClearInspect={onClearQaInspect}
            onRunQaSweep={onRunQaSweep}
          />
        )}
      </div>

      {/* Footer Reset Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-zinc-800 px-4 py-2.5">
        <button
          type="button"
          onClick={() => onResetScene(sceneId)}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Scene {sceneId}</span>
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Reset All
        </button>
      </div>
    </aside>
  );
};
