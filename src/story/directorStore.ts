import {
  CinematicMoveConfig,
  DEFAULT_CINEMATIC_MOVE,
  DEFAULT_LOOKDEV_CONFIG,
  LookdevConfig,
  QaPacingProfileId,
  sanitizeCinematicMoveConfig,
  sanitizeLookdevConfig,
} from './cinemaGrammar';

export type EditableObjectId = string;

export type PenicillinEditableObjectId =
  | 'scientist'
  | 'heroDish'
  | 'stackGroup'
  | 'scopeGroup'
  | 'penicillinGroup'
  | 'signLondon'
  | 'wallCalendar'
  | 'benchGroup';

export interface ObjectTransformOverride {
  posDelta: [number, number, number];
  rotXDelta?: number;
  rotYDelta: number;
  rotZDelta?: number;
  scaleMul: number;
  scaleXYZ?: [number, number, number];
}

export type PunchInFocusMode = 'head' | 'chest' | 'prop' | 'target';
export type PunchInEaseMode = 'cut' | 'impact' | 'smooth';
export type CameraMoveEaseMode = 'smooth' | 'linear' | 'easeOut' | 'whip';
export type CameraKeyframeMode = 'offset' | 'absolute';

export interface CameraSceneOverride {
  posDelta: [number, number, number];
  targetDelta: [number, number, number];
  fovDelta: number;
  rollDelta: number;
  punchInScale: number;
  punchInFocus: PunchInFocusMode;
  punchInEase: PunchInEaseMode;
  punchInAtMs: number;
  // Camera movement keyframes (Start -> End across scene)
  posEndDelta?: [number, number, number];
  targetEndDelta?: [number, number, number];
  moveEase?: CameraMoveEaseMode;
  keyframeMode?: CameraKeyframeMode;
  absStartPos?: [number, number, number];
  absStartTarget?: [number, number, number];
  absEndPos?: [number, number, number];
  absEndTarget?: [number, number, number];
  // 22-Move Deterministic Cinema Grammar (replaces default trajectory when moveId !== 'auto')
  cinematicMove?: CinematicMoveConfig;
}

export interface LightingSceneOverride {
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  keyIntensityMul: number;
  ambientIntensityMul: number;
  shaftOpacityMul: number;
  rimIntensityMul?: number; // 0..3.0 (default 1.0)
  fogDensityMul?: number; // 0..2.5 (default 1.0)
  freezeDesatMul?: number; // 0..2.5 (default 1.0)
  keyColorTint?: string; // '' = auto/scripted, or '#rrggbb' tint override
}

export type CharacterPosePreset =
  | 'auto'
  | 'idle'
  | 'walk'
  | 'rush'
  | 'think_walk'
  | 'arms_crossed'
  | 'wave'
  | 'raise_hand'
  | 'cheer'
  | 'chat_talk'
  | 'point'
  | 'point_up'
  | 'facepalm'
  | 'drop_jaw'
  | 'sit'
  | 'crouch'
  | 'crouch_tie'
  | 'lean_back'
  | 'nervous_guard'
  | 'deep_inhale'
  | 'exhale_relief'
  | 'boxer_shadow'
  | 'boxer_clash_gloves'
  | 'boxer_charge_hook'
  | 'referee_halt'
  | 'dance_ragdoll'
  | 'ragdoll_flop';

export type MotionStyleId = 'anime_snappy' | 'cinema_smooth' | 'stepped_comic' | 'raw';

export type KeyframeEasingId =
  | 'anime_snap'
  | 'anticipate_overshoot'
  | 'ease_in_out'
  | 'linear'
  | 'hold';

export type MotionClipId =
  | 'anime_punch_combo'
  | 'dramatic_turn'
  | 'stealth_walk'
  | 'power_charge'
  | 'shock_recoil_snap'
  | 'arms_cross_snap'
  | 'victory_bounce'
  | 'crouch_inspect';

export interface ActorClipItem {
  id: string;
  clipId: MotionClipId;
  startU: number; // 0..1 within scene
  endU: number; // 0..1 within scene
  weight: number; // 0..1
  speed: number; // 0.4..2.5
  layer: 'full_body' | 'upper_body';
  fadeInU: number; // 0..0.4
  fadeOutU: number; // 0..0.4
}

export interface ActorKeyframe {
  id: string;
  u: number; // 0..1 normalized within scene
  easing: KeyframeEasingId;
  posDelta?: [number, number, number];
  rotYDelta?: number;
  posePreset?: CharacterPosePreset;
  expressionOverride?: string;
  spinePitchDelta?: number;
  headYawDelta?: number;
  headPitchDelta?: number;
  armRaiseL?: number;
  armRaiseR?: number;
}

export interface IkTargetBinding {
  enabled: boolean;
  mode: 'object' | 'world';
  targetObjectId?: EditableObjectId;
  worldPos: [number, number, number];
  offset: [number, number, number];
  weight: number; // 0..1
}

export interface HeadLookAtBinding {
  enabled: boolean;
  mode: 'camera' | 'object' | 'world';
  targetObjectId?: EditableObjectId;
  worldPos: [number, number, number];
  weight: number; // 0..1
}

export interface CharacterAnimOverride {
  posePreset: CharacterPosePreset;
  expressionOverride: string; // 'auto' | V2 face mood ('neutral','focused','smirk','happy','angry','shocked','strained','thinking','proud','exhausted','eureka','talking','derp') | legacy 'E1'..'E10'
  ragdollEnabled: boolean; // false = deterministic animation, true = physics-based ragdoll
  ragdollImpulseNonce: number; // increments when user clicks "Push / Drop!" physics impulse
  ragdollMul: number; // 0..2.5 (default 1.0)
  animSpeed: number; // 0.2..3.0 (default 1.0)
  moveEndDelta: [number, number, number]; // animated Start(0) -> End(moveEndDelta) across scene
  endRotYDelta: number; // radians animated Start(0) -> End(endRotYDelta) across scene
  headYawDelta: number; // radians
  headPitchDelta: number; // radians
  headRollDelta: number; // radians
  spinePitchDelta: number; // radians
  armRaiseL: number; // -1..1 (quick shoulder raise)
  armRaiseR: number; // -1..1 (quick shoulder raise)
  // Full Free Arm Joint Controls (radians)
  lShoulderXDelta: number;
  lShoulderYDelta: number;
  lShoulderZDelta: number;
  lElbowXDelta: number;
  rShoulderXDelta: number;
  rShoulderYDelta: number;
  rShoulderZDelta: number;
  rElbowXDelta: number;
  hidden: boolean;
  // V2 Character Model & Appearance Overrides ('auto' = episode default)
  faceTypeOverride?: string;
  bodyTypeOverride?: string;
  hairStyleOverride?: string;
  hairBangsOverride?: string;
  hairColorOverride?: string;
  outfitStyleOverride?: string;
  outfitColorOverride?: string;
  clothGarmentOverride?: string;
  clothFabricOverride?: string;
  lowPolyModelOverride?: string; // 'auto' | 'lowpoly_gwen' | 'lowpoly_scholar'
  randomSeedNonce?: number; // > 0 deterministically randomizes actor model/look
  // Anime Motion Engine (Second-Order Springs, Auto-Locomotion, Keyframes, Clips, Arm IK & Head Look-At)
  motionStyle?: MotionStyleId;
  snappiness?: number; // 0.35..2.2 (default 1.15)
  overshootAmount?: number; // 0..1.5 (default 0.72)
  autoLocomotion?: boolean; // velocity-driven zero-slide foot IK
  keyframes?: ActorKeyframe[];
  clips?: ActorClipItem[];
  leftHandIK?: IkTargetBinding;
  rightHandIK?: IkTargetBinding;
  headLookAt?: HeadLookAtBinding;
}

export type CustomBlockKind =
  | 'building'
  | 'wall'
  | 'pillar'
  | 'platform'
  | 'box'
  | 'sphere'
  | 'tree'
  | 'desk'
  | 'stickman';

export type CustomStickmanAnim = 'idle' | 'wave' | 'dance_ragdoll' | 'walk' | 'cheer';

export interface CustomBlockItem {
  id: string;
  name: string;
  kind: CustomBlockKind;
  position: [number, number, number];
  rotY: number;
  size: [number, number, number]; // [width X, height/extrude Y, depth Z] in meters
  color: string;
  accentColor: string;
  sceneScope: 'all' | number;
  stickmanAnim?: CustomStickmanAnim;
}

export type StickmanStylePresetId =
  | 'classic'
  | 'plan_b_wire'
  | 'plan_b_jacket'
  | 'plan_b_lanky'
  | 'plan_b_chibi'
  | 'plan_b_hero'
  // Backwards-compatible aliases
  | 'plan_b_halftone'
  | 'plan_a_vinyl'
  | 'plan_c_clay'
  | 'plan_d_expressive3d'
  | 'plan_e_rimlit'
  | 'signature_mix';

export type StickmanBodyShape =
  | 'wire_teardrop'
  | 'cropped_jacket'
  | 'lanky_lean'
  | 'bell_tunic'
  | 'v_triangle_hero';

export type StickmanBodyArchetype =
  | 'auto'
  | 'standard'
  | 'tall_lanky'
  | 'chibi_compact'
  | 'broad_stocky';

export type StickmanComicEmote =
  | 'auto'
  | 'none'
  | 'sweat'
  | 'anger_vein'
  | 'lightbulb'
  | 'sparks'
  | 'dizzy';

export interface StickmanStyleConfig {
  preset: StickmanStylePresetId;
  bodyShape: StickmanBodyShape;
  limbThickness: number; // 0.42 (razor thin ink) .. 1.15 (thick cartoon)
  steppedFps: number; // 8, 12, 16, or 60
  curvedLimbs: boolean;
  expressive3DFace: boolean;
  chunkyFootwearAndMittens: boolean;
  comicEmotes3D: boolean;
  bodyArchetype: StickmanBodyArchetype;
  comicEmoteOverride: StickmanComicEmote;
  steppedAnimation: boolean;
}

export interface StickmanStylePresetMeta {
  id: StickmanStylePresetId;
  code: string;
  name: string;
  tagline: string;
  accentHex: string;
  defaults: StickmanStyleConfig;
}

export const STICKMAN_STYLE_PRESETS: StickmanStylePresetMeta[] = [
  {
    id: 'classic',
    code: 'Classic',
    name: 'Classic Toon Stickman',
    tagline: 'Original capsule limbs, flat painted expressions, smooth 60fps.',
    accentHex: '#94a3b8',
    defaults: {
      preset: 'classic',
      bodyShape: 'wire_teardrop',
      limbThickness: 1.0,
      steppedFps: 60,
      curvedLimbs: false,
      expressive3DFace: false,
      chunkyFootwearAndMittens: false,
      comicEmotes3D: false,
      bodyArchetype: 'standard',
      comicEmoteOverride: 'auto',
      steppedAnimation: false,
    },
  },
  {
    id: 'plan_b_wire',
    code: 'B1 · Wire',
    name: 'Plan B · Ink Wire Teardrop',
    tagline: 'Ultra-thin nimble ink arms & legs, tapered teardrop torso, snappy 12fps halftone.',
    accentHex: '#38bdf8',
    defaults: {
      preset: 'plan_b_wire',
      bodyShape: 'wire_teardrop',
      limbThickness: 0.54,
      steppedFps: 12,
      curvedLimbs: true,
      expressive3DFace: true,
      chunkyFootwearAndMittens: false,
      comicEmotes3D: true,
      bodyArchetype: 'standard',
      comicEmoteOverride: 'auto',
      steppedAnimation: true,
    },
  },
  {
    id: 'plan_b_jacket',
    code: 'B2 · Jacket',
    name: 'Plan B · Cropped Street Jacket',
    tagline: 'Slim ink limbs, A-line boxy cropped jacket with collar & hem, boiling comic outlines.',
    accentHex: '#f59e0b',
    defaults: {
      preset: 'plan_b_jacket',
      bodyShape: 'cropped_jacket',
      limbThickness: 0.64,
      steppedFps: 12,
      curvedLimbs: true,
      expressive3DFace: true,
      chunkyFootwearAndMittens: true,
      comicEmotes3D: true,
      bodyArchetype: 'standard',
      comicEmoteOverride: 'auto',
      steppedAnimation: true,
    },
  },
  {
    id: 'plan_b_lanky',
    code: 'B3 · Lanky',
    name: 'Plan B · Tall Lanky Sketch',
    tagline: 'Long razor-thin noodle arms & legs, lean tapered torso & scarf, ultra-bouncy 12fps.',
    accentHex: '#a78bfa',
    defaults: {
      preset: 'plan_b_lanky',
      bodyShape: 'lanky_lean',
      limbThickness: 0.48,
      steppedFps: 12,
      curvedLimbs: true,
      expressive3DFace: true,
      chunkyFootwearAndMittens: false,
      comicEmotes3D: true,
      bodyArchetype: 'tall_lanky',
      comicEmoteOverride: 'auto',
      steppedAnimation: true,
    },
  },
  {
    id: 'plan_b_chibi',
    code: 'B4 · Bell',
    name: 'Plan B · Chibi Bell Tunic',
    tagline: 'Unified sculpted bell-shaped tunic (no stacked balls!), thin limbs & chunky sneakers.',
    accentHex: '#fb7185',
    defaults: {
      preset: 'plan_b_chibi',
      bodyShape: 'bell_tunic',
      limbThickness: 0.60,
      steppedFps: 12,
      curvedLimbs: true,
      expressive3DFace: true,
      chunkyFootwearAndMittens: true,
      comicEmotes3D: true,
      bodyArchetype: 'chibi_compact',
      comicEmoteOverride: 'auto',
      steppedAnimation: true,
    },
  },
  {
    id: 'plan_b_hero',
    code: 'B5 · V-Hero',
    name: 'Plan B · Sharp V-Triangle',
    tagline: 'Broad-shoulder V-taper comic vest down to a tight waist, slim tapered limbs & spikes.',
    accentHex: '#10b981',
    defaults: {
      preset: 'plan_b_hero',
      bodyShape: 'v_triangle_hero',
      limbThickness: 0.66,
      steppedFps: 12,
      curvedLimbs: true,
      expressive3DFace: true,
      chunkyFootwearAndMittens: true,
      comicEmotes3D: true,
      bodyArchetype: 'broad_stocky',
      comicEmoteOverride: 'auto',
      steppedAnimation: true,
    },
  },
];

export const DEFAULT_STICKMAN_STYLE: StickmanStyleConfig = {
  ...STICKMAN_STYLE_PRESETS[0].defaults,
};

export function isPlanBStylePreset(preset: StickmanStylePresetId): boolean {
  return (
    preset === 'plan_b_wire' ||
    preset === 'plan_b_jacket' ||
    preset === 'plan_b_lanky' ||
    preset === 'plan_b_chibi' ||
    preset === 'plan_b_hero' ||
    preset === 'plan_b_halftone'
  );
}

export function getStickmanStylePresetConfig(preset: StickmanStylePresetId): StickmanStyleConfig {
  const normalized: StickmanStylePresetId =
    preset === 'plan_b_halftone' ? 'plan_b_jacket' : preset;
  const found = STICKMAN_STYLE_PRESETS.find((p) => p.id === normalized);
  return found ? { ...found.defaults } : { ...DEFAULT_STICKMAN_STYLE };
}

export interface DirectorOverrides {
  objects: Record<number, Partial<Record<EditableObjectId, ObjectTransformOverride>>>;
  cameras: Record<number, CameraSceneOverride>;
  lights: Record<number, LightingSceneOverride>;
  characters?: Record<number, Partial<Record<EditableObjectId, CharacterAnimOverride>>>;
  customBlocks?: CustomBlockItem[];
  stickmanStyle?: StickmanStyleConfig;
  lookdev?: LookdevConfig;
  qaIgnoredPairs?: string[];
  qaPacingProfile?: QaPacingProfileId;
}

export type SubtitleDisplayMode = 'word' | 'phrase_2' | 'phrase_4' | 'sentence';
export type SubtitleCaseMode = 'original' | 'uppercase';

export interface SubtitlePreferences {
  bottomPct: number;
  fontScale: number;
  outlineWidth: number;
  textColor: string;
  emphasisColor: string;
  outlineColor: string;
  backdropOpacity: number;
  displayMode: SubtitleDisplayMode;
  caseMode: SubtitleCaseMode;
  popAnimation: boolean;
}

export const DEFAULT_SUBTITLE_PREFERENCES: SubtitlePreferences = {
  bottomPct: 18,
  fontScale: 1,
  outlineWidth: 7,
  textColor: '#ffffff',
  emphasisColor: '#ffffff',
  outlineColor: '#09090b',
  backdropOpacity: 0,
  displayMode: 'word',
  caseMode: 'original',
  popAnimation: true,
};

export interface AppPreferences {
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  showSafeGuides: boolean;
  subtitleStyle?: SubtitlePreferences;
}

export interface SavedSettingsBundle {
  version: 1;
  savedAt: string;
  overrides: DirectorOverrides;
  preferences: AppPreferences;
}

export const EDITABLE_OBJECT_LABELS: Record<EditableObjectId, string> = {
  scientist: 'Scientist (2.5D Rig)',
  heroDish: 'Hero Petri Dish',
  stackGroup: 'Dish Stack (7x)',
  scopeGroup: 'Brass Microscope',
  penicillinGroup: 'Penicillin Bottle',
  signLondon: 'London 1928 Sign',
  wallCalendar: 'Wall Calendar',
  benchGroup: 'Lab Workbench',
};

export const DEFAULT_OBJECT_OVERRIDE: ObjectTransformOverride = {
  posDelta: [0, 0, 0],
  rotXDelta: 0,
  rotYDelta: 0,
  rotZDelta: 0,
  scaleMul: 1,
  scaleXYZ: [1, 1, 1],
};

export const DEFAULT_CAMERA_OVERRIDE: CameraSceneOverride = {
  posDelta: [0, 0, 0],
  targetDelta: [0, 0, 0],
  fovDelta: 0,
  rollDelta: 0,
  punchInScale: 1,
  punchInFocus: 'head',
  punchInEase: 'cut',
  punchInAtMs: 0,
  posEndDelta: [0, 0, 0],
  targetEndDelta: [0, 0, 0],
  moveEase: 'smooth',
  keyframeMode: 'offset',
  cinematicMove: { ...DEFAULT_CINEMATIC_MOVE },
};

export const DEFAULT_LIGHTING_OVERRIDE: LightingSceneOverride = {
  keyAzimuthDeg: 35,
  keyElevationDeg: 52,
  keyIntensityMul: 1,
  ambientIntensityMul: 1,
  shaftOpacityMul: 1,
  rimIntensityMul: 1,
  fogDensityMul: 1,
  freezeDesatMul: 1,
  keyColorTint: '',
};

export const DEFAULT_IK_TARGET: IkTargetBinding = {
  enabled: false,
  mode: 'object',
  targetObjectId: undefined,
  worldPos: [0, 1.1, 0],
  offset: [0, 0, 0],
  weight: 1.0,
};

export const DEFAULT_HEAD_LOOK_AT: HeadLookAtBinding = {
  enabled: false,
  mode: 'camera',
  targetObjectId: undefined,
  worldPos: [0, 1.5, 0],
  weight: 0.85,
};

export const DEFAULT_CHARACTER_OVERRIDE: CharacterAnimOverride = {
  posePreset: 'auto',
  expressionOverride: 'auto',
  ragdollEnabled: false,
  ragdollImpulseNonce: 0,
  ragdollMul: 1.0,
  animSpeed: 1.0,
  moveEndDelta: [0, 0, 0],
  endRotYDelta: 0,
  headYawDelta: 0,
  headPitchDelta: 0,
  headRollDelta: 0,
  spinePitchDelta: 0,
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
  hidden: false,
  faceTypeOverride: 'auto',
  bodyTypeOverride: 'auto',
  hairStyleOverride: 'auto',
  hairBangsOverride: 'auto',
  hairColorOverride: 'auto',
  outfitStyleOverride: 'auto',
  outfitColorOverride: 'auto',
  clothGarmentOverride: 'auto',
  clothFabricOverride: 'auto',
  lowPolyModelOverride: 'auto',
  randomSeedNonce: 0,
  motionStyle: 'anime_snappy',
  snappiness: 1.15,
  overshootAmount: 0.72,
  autoLocomotion: true,
  keyframes: [],
  clips: [],
  leftHandIK: { ...DEFAULT_IK_TARGET, worldPos: [0, 1.1, 0], offset: [0, 0, 0] },
  rightHandIK: { ...DEFAULT_IK_TARGET, worldPos: [0, 1.1, 0], offset: [0, 0, 0] },
  headLookAt: { ...DEFAULT_HEAD_LOOK_AT, worldPos: [0, 1.5, 0] },
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  showSubtitles: true,
  bloomEnabled: true,
  bloomStrength: 0.44,
  showSafeGuides: true,
  subtitleStyle: { ...DEFAULT_SUBTITLE_PREFERENCES },
};

const STORAGE_KEY = 'penicillin_director_overrides_v1';
const PREFS_STORAGE_KEY = 'penicillin_app_prefs_v1';
const CHECKPOINT_STORAGE_KEY = 'penicillin_saved_checkpoint_v1';

export function createEmptyOverrides(): DirectorOverrides {
  return {
    objects: {},
    cameras: {},
    lights: {},
    characters: {},
    customBlocks: [],
    stickmanStyle: { ...DEFAULT_STICKMAN_STYLE },
    lookdev: { ...DEFAULT_LOOKDEV_CONFIG },
    qaIgnoredPairs: [],
    qaPacingProfile: 'standard',
  };
}

const VALID_PUNCH_FOCUS = new Set<PunchInFocusMode>(['head', 'chest', 'prop', 'target']);
const VALID_PUNCH_EASE = new Set<PunchInEaseMode>(['cut', 'impact', 'smooth']);
const VALID_CAM_MOVE_EASE = new Set<CameraMoveEaseMode>(['smooth', 'linear', 'easeOut', 'whip']);
const VALID_CAM_KF_MODE = new Set<CameraKeyframeMode>(['offset', 'absolute']);
const VALID_POSE_PRESETS = new Set<CharacterPosePreset>([
  'auto',
  'idle',
  'walk',
  'rush',
  'think_walk',
  'arms_crossed',
  'wave',
  'raise_hand',
  'cheer',
  'chat_talk',
  'point',
  'point_up',
  'facepalm',
  'drop_jaw',
  'sit',
  'crouch',
  'crouch_tie',
  'lean_back',
  'nervous_guard',
  'deep_inhale',
  'exhale_relief',
  'boxer_shadow',
  'boxer_clash_gloves',
  'boxer_charge_hook',
  'referee_halt',
  'dance_ragdoll',
  'ragdoll_flop',
]);
const VALID_BLOCK_KINDS = new Set<CustomBlockKind>([
  'building',
  'wall',
  'pillar',
  'platform',
  'box',
  'sphere',
  'tree',
  'desk',
  'stickman',
]);
const VALID_STICKMAN_ANIMS = new Set<CustomStickmanAnim>([
  'idle',
  'wave',
  'dance_ragdoll',
  'walk',
  'cheer',
]);
const VALID_STYLE_PRESETS = new Set<StickmanStylePresetId>([
  'classic',
  'plan_b_wire',
  'plan_b_jacket',
  'plan_b_lanky',
  'plan_b_chibi',
  'plan_b_hero',
  'plan_b_halftone',
  'plan_a_vinyl',
  'plan_c_clay',
  'plan_d_expressive3d',
  'plan_e_rimlit',
  'signature_mix',
]);
const VALID_BODY_SHAPES = new Set<StickmanBodyShape>([
  'wire_teardrop',
  'cropped_jacket',
  'lanky_lean',
  'bell_tunic',
  'v_triangle_hero',
]);
const VALID_BODY_ARCHETYPES = new Set<StickmanBodyArchetype>([
  'auto',
  'standard',
  'tall_lanky',
  'chibi_compact',
  'broad_stocky',
]);
const VALID_COMIC_EMOTES = new Set<StickmanComicEmote>([
  'auto',
  'none',
  'sweat',
  'anger_vein',
  'lightbulb',
  'sparks',
  'dizzy',
]);

export function sanitizeStickmanStyleConfig(
  raw: Partial<StickmanStyleConfig> | null | undefined,
): StickmanStyleConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_STICKMAN_STYLE };
  const rawPreset = raw.preset as StickmanStylePresetId;
  const preset: StickmanStylePresetId = VALID_STYLE_PRESETS.has(rawPreset)
    ? rawPreset === 'plan_b_halftone'
      ? 'plan_b_jacket'
      : rawPreset
    : 'classic';
  const base = getStickmanStylePresetConfig(preset);
  const rawThick = typeof raw.limbThickness === 'number' && Number.isFinite(raw.limbThickness)
    ? Math.max(0.4, Math.min(1.2, raw.limbThickness))
    : base.limbThickness;
  const rawFps = typeof raw.steppedFps === 'number' && Number.isFinite(raw.steppedFps)
    ? Math.max(6, Math.min(60, Math.round(raw.steppedFps)))
    : base.steppedFps;
  return {
    preset,
    bodyShape: VALID_BODY_SHAPES.has(raw.bodyShape as StickmanBodyShape)
      ? (raw.bodyShape as StickmanBodyShape)
      : base.bodyShape,
    limbThickness: rawThick,
    steppedFps: rawFps,
    curvedLimbs: typeof raw.curvedLimbs === 'boolean' ? raw.curvedLimbs : base.curvedLimbs,
    expressive3DFace:
      typeof raw.expressive3DFace === 'boolean' ? raw.expressive3DFace : base.expressive3DFace,
    chunkyFootwearAndMittens:
      typeof raw.chunkyFootwearAndMittens === 'boolean'
        ? raw.chunkyFootwearAndMittens
        : base.chunkyFootwearAndMittens,
    comicEmotes3D:
      typeof raw.comicEmotes3D === 'boolean' ? raw.comicEmotes3D : base.comicEmotes3D,
    bodyArchetype: VALID_BODY_ARCHETYPES.has(raw.bodyArchetype as StickmanBodyArchetype)
      ? (raw.bodyArchetype as StickmanBodyArchetype)
      : base.bodyArchetype,
    comicEmoteOverride: VALID_COMIC_EMOTES.has(raw.comicEmoteOverride as StickmanComicEmote)
      ? (raw.comicEmoteOverride as StickmanComicEmote)
      : base.comicEmoteOverride,
    steppedAnimation:
      typeof raw.steppedAnimation === 'boolean' ? raw.steppedAnimation : base.steppedAnimation,
  };
}

export function sanitizeCameraOverride(
  raw: Partial<CameraSceneOverride> | null | undefined,
): CameraSceneOverride {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_CAMERA_OVERRIDE,
      posDelta: [0, 0, 0],
      targetDelta: [0, 0, 0],
      posEndDelta: [0, 0, 0],
      targetEndDelta: [0, 0, 0],
    };
  }
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const vec3 = (
    arr: unknown,
    fb: [number, number, number],
    lim = 25,
  ): [number, number, number] =>
    Array.isArray(arr) && arr.length === 3
      ? [
          clamp(arr[0], -lim, lim, fb[0]),
          clamp(arr[1], -lim, lim, fb[1]),
          clamp(arr[2], -lim, lim, fb[2]),
        ]
      : [...fb];
  const optVec3 = (arr: unknown, lim = 45): [number, number, number] | undefined =>
    Array.isArray(arr) && arr.length === 3
      ? [
          clamp(arr[0], -lim, lim, 0),
          clamp(arr[1], -lim, lim, 0),
          clamp(arr[2], -lim, lim, 0),
        ]
      : undefined;

  return {
    posDelta: vec3(raw.posDelta, DEFAULT_CAMERA_OVERRIDE.posDelta, 15),
    targetDelta: vec3(raw.targetDelta, DEFAULT_CAMERA_OVERRIDE.targetDelta, 15),
    fovDelta: clamp(raw.fovDelta, -30, 30, DEFAULT_CAMERA_OVERRIDE.fovDelta),
    rollDelta: clamp(raw.rollDelta, -35, 35, DEFAULT_CAMERA_OVERRIDE.rollDelta),
    punchInScale: clamp(raw.punchInScale, 1, 2.25, DEFAULT_CAMERA_OVERRIDE.punchInScale),
    punchInFocus: VALID_PUNCH_FOCUS.has(raw.punchInFocus as PunchInFocusMode)
      ? (raw.punchInFocus as PunchInFocusMode)
      : DEFAULT_CAMERA_OVERRIDE.punchInFocus,
    punchInEase: VALID_PUNCH_EASE.has(raw.punchInEase as PunchInEaseMode)
      ? (raw.punchInEase as PunchInEaseMode)
      : DEFAULT_CAMERA_OVERRIDE.punchInEase,
    punchInAtMs: clamp(raw.punchInAtMs, 0, 3000, DEFAULT_CAMERA_OVERRIDE.punchInAtMs),
    posEndDelta: vec3(raw.posEndDelta, [0, 0, 0], 15),
    targetEndDelta: vec3(raw.targetEndDelta, [0, 0, 0], 15),
    moveEase: VALID_CAM_MOVE_EASE.has(raw.moveEase as CameraMoveEaseMode)
      ? (raw.moveEase as CameraMoveEaseMode)
      : 'smooth',
    keyframeMode: VALID_CAM_KF_MODE.has(raw.keyframeMode as CameraKeyframeMode)
      ? (raw.keyframeMode as CameraKeyframeMode)
      : 'offset',
    absStartPos: optVec3(raw.absStartPos),
    absStartTarget: optVec3(raw.absStartTarget),
    absEndPos: optVec3(raw.absEndPos),
    absEndTarget: optVec3(raw.absEndTarget),
    cinematicMove: sanitizeCinematicMoveConfig(raw.cinematicMove),
  };
}

export function sanitizeObjectOverride(
  raw: Partial<ObjectTransformOverride> | null | undefined,
): ObjectTransformOverride {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_OBJECT_OVERRIDE, posDelta: [0, 0, 0], scaleXYZ: [1, 1, 1] };
  }
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const posDelta: [number, number, number] =
    Array.isArray(raw.posDelta) && raw.posDelta.length === 3
      ? [
          clamp(raw.posDelta[0], -20, 20, 0),
          clamp(raw.posDelta[1], -20, 20, 0),
          clamp(raw.posDelta[2], -20, 20, 0),
        ]
      : [0, 0, 0];
  const scaleXYZ: [number, number, number] =
    Array.isArray(raw.scaleXYZ) && raw.scaleXYZ.length === 3
      ? [
          clamp(raw.scaleXYZ[0], 0.2, 6.0, 1),
          clamp(raw.scaleXYZ[1], 0.2, 6.0, 1),
          clamp(raw.scaleXYZ[2], 0.2, 6.0, 1),
        ]
      : [1, 1, 1];
  return {
    posDelta,
    rotXDelta: clamp(raw.rotXDelta, -360, 360, 0),
    rotYDelta: clamp(raw.rotYDelta, -360, 360, DEFAULT_OBJECT_OVERRIDE.rotYDelta),
    rotZDelta: clamp(raw.rotZDelta, -360, 360, 0),
    scaleMul: clamp(raw.scaleMul, 0.25, 4.0, DEFAULT_OBJECT_OVERRIDE.scaleMul),
    scaleXYZ,
  };
}

export function sanitizeLightingOverride(
  raw: Partial<LightingSceneOverride> | null | undefined,
): LightingSceneOverride {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_LIGHTING_OVERRIDE };
  }
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  return {
    keyAzimuthDeg: clamp(raw.keyAzimuthDeg, -180, 180, DEFAULT_LIGHTING_OVERRIDE.keyAzimuthDeg),
    keyElevationDeg: clamp(raw.keyElevationDeg, 10, 85, DEFAULT_LIGHTING_OVERRIDE.keyElevationDeg),
    keyIntensityMul: clamp(raw.keyIntensityMul, 0, 3.0, DEFAULT_LIGHTING_OVERRIDE.keyIntensityMul),
    ambientIntensityMul: clamp(
      raw.ambientIntensityMul,
      0,
      3.0,
      DEFAULT_LIGHTING_OVERRIDE.ambientIntensityMul,
    ),
    shaftOpacityMul: clamp(raw.shaftOpacityMul, 0, 2.5, DEFAULT_LIGHTING_OVERRIDE.shaftOpacityMul),
    rimIntensityMul: clamp(raw.rimIntensityMul, 0, 3.0, 1.0),
    fogDensityMul: clamp(raw.fogDensityMul, 0, 2.5, 1.0),
    freezeDesatMul: clamp(raw.freezeDesatMul, 0, 2.5, 1.0),
    keyColorTint: isHex(raw.keyColorTint) ? raw.keyColorTint : '',
  };
}

export function sanitizeCharacterOverride(
  raw: Partial<CharacterAnimOverride> | null | undefined,
): CharacterAnimOverride {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CHARACTER_OVERRIDE, moveEndDelta: [0, 0, 0] };
  }
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const strOrAuto = (v: unknown) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : 'auto';
  const moveEndDelta: [number, number, number] =
    Array.isArray(raw.moveEndDelta) && raw.moveEndDelta.length === 3
      ? [
          clamp(raw.moveEndDelta[0], -12, 12, 0),
          clamp(raw.moveEndDelta[1], -6, 6, 0),
          clamp(raw.moveEndDelta[2], -12, 12, 0),
        ]
      : [0, 0, 0];
  const validMotionStyles = new Set<MotionStyleId>([
    'anime_snappy',
    'cinema_smooth',
    'stepped_comic',
    'raw',
  ]);
  const validEasings = new Set<KeyframeEasingId>([
    'anime_snap',
    'anticipate_overshoot',
    'ease_in_out',
    'linear',
    'hold',
  ]);
  const validClips = new Set<MotionClipId>([
    'anime_punch_combo',
    'dramatic_turn',
    'stealth_walk',
    'power_charge',
    'shock_recoil_snap',
    'arms_cross_snap',
    'victory_bounce',
    'crouch_inspect',
  ]);

  const vec3Or = (
    arr: unknown,
    fb: [number, number, number],
    lim = 20,
  ): [number, number, number] =>
    Array.isArray(arr) && arr.length === 3
      ? [
          clamp(arr[0], -lim, lim, fb[0]),
          clamp(arr[1], -lim, lim, fb[1]),
          clamp(arr[2], -lim, lim, fb[2]),
        ]
      : [...fb];

  const sanitizeIk = (ik: Partial<IkTargetBinding> | null | undefined): IkTargetBinding => ({
    enabled: Boolean(ik?.enabled),
    mode: ik?.mode === 'world' ? 'world' : 'object',
    targetObjectId:
      typeof ik?.targetObjectId === 'string' && ik.targetObjectId.trim().length > 0
        ? ik.targetObjectId.trim()
        : undefined,
    worldPos: vec3Or(ik?.worldPos, [0, 1.1, 0], 30),
    offset: vec3Or(ik?.offset, [0, 0, 0], 5),
    weight: clamp(ik?.weight, 0, 1, 1.0),
  });

  const sanitizeLookAt = (
    la: Partial<HeadLookAtBinding> | null | undefined,
  ): HeadLookAtBinding => ({
    enabled: Boolean(la?.enabled),
    mode: la?.mode === 'object' || la?.mode === 'world' ? la.mode : 'camera',
    targetObjectId:
      typeof la?.targetObjectId === 'string' && la.targetObjectId.trim().length > 0
        ? la.targetObjectId.trim()
        : undefined,
    worldPos: vec3Or(la?.worldPos, [0, 1.5, 0], 30),
    weight: clamp(la?.weight, 0, 1, 0.85),
  });

  const keyframes: ActorKeyframe[] = Array.isArray(raw.keyframes)
    ? raw.keyframes
        .filter((k): k is ActorKeyframe => Boolean(k && typeof k === 'object'))
        .map((k, idx) => ({
          id: typeof k.id === 'string' && k.id.trim() ? k.id.trim() : `kf_${idx + 1}`,
          u: clamp(k.u, 0, 1, 0),
          easing: validEasings.has(k.easing) ? k.easing : 'anime_snap',
          posDelta: k.posDelta ? vec3Or(k.posDelta, [0, 0, 0], 15) : undefined,
          rotYDelta:
            typeof k.rotYDelta === 'number' && Number.isFinite(k.rotYDelta)
              ? clamp(k.rotYDelta, -Math.PI * 2, Math.PI * 2, 0)
              : undefined,
          posePreset:
            k.posePreset && VALID_POSE_PRESETS.has(k.posePreset) ? k.posePreset : undefined,
          expressionOverride:
            typeof k.expressionOverride === 'string' && k.expressionOverride.trim()
              ? k.expressionOverride.trim()
              : undefined,
          spinePitchDelta:
            typeof k.spinePitchDelta === 'number' && Number.isFinite(k.spinePitchDelta)
              ? clamp(k.spinePitchDelta, -1.0, 1.0, 0)
              : undefined,
          headYawDelta:
            typeof k.headYawDelta === 'number' && Number.isFinite(k.headYawDelta)
              ? clamp(k.headYawDelta, -1.6, 1.6, 0)
              : undefined,
          headPitchDelta:
            typeof k.headPitchDelta === 'number' && Number.isFinite(k.headPitchDelta)
              ? clamp(k.headPitchDelta, -1.2, 1.2, 0)
              : undefined,
          armRaiseL:
            typeof k.armRaiseL === 'number' && Number.isFinite(k.armRaiseL)
              ? clamp(k.armRaiseL, -1, 1, 0)
              : undefined,
          armRaiseR:
            typeof k.armRaiseR === 'number' && Number.isFinite(k.armRaiseR)
              ? clamp(k.armRaiseR, -1, 1, 0)
              : undefined,
        }))
        .sort((a, b) => a.u - b.u)
    : [];

  const clips: ActorClipItem[] = Array.isArray(raw.clips)
    ? raw.clips
        .filter((c): c is ActorClipItem => Boolean(c && typeof c === 'object'))
        .map((c, idx) => {
          const startU = clamp(c.startU, 0, 0.98, 0);
          const endU = Math.max(startU + 0.02, clamp(c.endU, 0.02, 1, 1));
          return {
            id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `clip_${idx + 1}`,
            clipId: validClips.has(c.clipId) ? c.clipId : 'anime_punch_combo',
            startU,
            endU,
            weight: clamp(c.weight, 0, 1, 0.9),
            speed: clamp(c.speed, 0.4, 2.5, 1.0),
            layer: c.layer === 'upper_body' ? 'upper_body' : 'full_body',
            fadeInU: clamp(c.fadeInU, 0, 0.4, 0.08),
            fadeOutU: clamp(c.fadeOutU, 0, 0.4, 0.1),
          };
        })
    : [];

  return {
    posePreset: VALID_POSE_PRESETS.has(raw.posePreset as CharacterPosePreset)
      ? (raw.posePreset as CharacterPosePreset)
      : 'auto',
    expressionOverride: strOrAuto(raw.expressionOverride),
    ragdollEnabled: Boolean(raw.ragdollEnabled),
    ragdollImpulseNonce: clamp(raw.ragdollImpulseNonce, 0, 100000, 0),
    ragdollMul: clamp(raw.ragdollMul, 0, 2.5, 1.0),
    animSpeed: clamp(raw.animSpeed, 0.2, 3.0, 1.0),
    moveEndDelta,
    endRotYDelta: clamp(raw.endRotYDelta, -Math.PI * 2, Math.PI * 2, 0),
    headYawDelta: clamp(raw.headYawDelta, -1.6, 1.6, 0),
    headPitchDelta: clamp(raw.headPitchDelta, -1.2, 1.2, 0),
    headRollDelta: clamp(raw.headRollDelta, -1.0, 1.0, 0),
    spinePitchDelta: clamp(raw.spinePitchDelta, -1.0, 1.0, 0),
    armRaiseL: clamp(raw.armRaiseL, -1, 1, 0),
    armRaiseR: clamp(raw.armRaiseR, -1, 1, 0),
    lShoulderXDelta: clamp(raw.lShoulderXDelta, -Math.PI, Math.PI, 0),
    lShoulderYDelta: clamp(raw.lShoulderYDelta, -Math.PI, Math.PI, 0),
    lShoulderZDelta: clamp(raw.lShoulderZDelta, -Math.PI, Math.PI, 0),
    lElbowXDelta: clamp(raw.lElbowXDelta, -2.6, 2.6, 0),
    rShoulderXDelta: clamp(raw.rShoulderXDelta, -Math.PI, Math.PI, 0),
    rShoulderYDelta: clamp(raw.rShoulderYDelta, -Math.PI, Math.PI, 0),
    rShoulderZDelta: clamp(raw.rShoulderZDelta, -Math.PI, Math.PI, 0),
    rElbowXDelta: clamp(raw.rElbowXDelta, -2.6, 2.6, 0),
    hidden: Boolean(raw.hidden),
    faceTypeOverride: strOrAuto(raw.faceTypeOverride),
    bodyTypeOverride: strOrAuto(raw.bodyTypeOverride),
    hairStyleOverride: strOrAuto(raw.hairStyleOverride),
    hairBangsOverride: strOrAuto(raw.hairBangsOverride),
    hairColorOverride: strOrAuto(raw.hairColorOverride),
    outfitStyleOverride: strOrAuto(raw.outfitStyleOverride),
    outfitColorOverride: strOrAuto(raw.outfitColorOverride),
    clothGarmentOverride: strOrAuto(raw.clothGarmentOverride),
    clothFabricOverride: strOrAuto(raw.clothFabricOverride),
    lowPolyModelOverride: strOrAuto(raw.lowPolyModelOverride),
    randomSeedNonce: clamp(raw.randomSeedNonce, 0, 1000000, 0),
    motionStyle: validMotionStyles.has(raw.motionStyle as MotionStyleId)
      ? (raw.motionStyle as MotionStyleId)
      : 'anime_snappy',
    snappiness: clamp(raw.snappiness, 0.35, 2.2, 1.15),
    overshootAmount: clamp(raw.overshootAmount, 0, 1.5, 0.72),
    autoLocomotion: typeof raw.autoLocomotion === 'boolean' ? raw.autoLocomotion : true,
    keyframes,
    clips,
    leftHandIK: sanitizeIk(raw.leftHandIK),
    rightHandIK: sanitizeIk(raw.rightHandIK),
    headLookAt: sanitizeLookAt(raw.headLookAt),
  };
}

export function sanitizeCustomBlock(
  raw: Partial<CustomBlockItem> | null | undefined,
  fallbackIndex = 1,
): CustomBlockItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
  const kind: CustomBlockKind = VALID_BLOCK_KINDS.has(raw.kind as CustomBlockKind)
    ? (raw.kind as CustomBlockKind)
    : 'building';
  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim()
      : `custom_${fallbackIndex}`;
  const name =
    typeof raw.name === 'string' && raw.name.trim().length > 0
      ? raw.name.trim()
      : `Block ${fallbackIndex}`;
  const position: [number, number, number] =
    Array.isArray(raw.position) && raw.position.length === 3
      ? [
          clamp(raw.position[0], -30, 30, 0),
          clamp(raw.position[1], -6, 20, 0),
          clamp(raw.position[2], -30, 30, 0),
        ]
      : [0, 0, -1];
  const size: [number, number, number] =
    Array.isArray(raw.size) && raw.size.length === 3
      ? [
          clamp(raw.size[0], 0.15, 20, 1.4),
          clamp(raw.size[1], 0.15, 24, 2.2),
          clamp(raw.size[2], 0.15, 20, 1.4),
        ]
      : [1.4, 2.2, 1.4];
  const sceneScope: 'all' | number =
    raw.sceneScope === 'all'
      ? 'all'
      : typeof raw.sceneScope === 'number' && Number.isFinite(raw.sceneScope)
        ? Math.max(1, Math.round(raw.sceneScope))
        : 'all';
  return {
    id,
    name,
    kind,
    position,
    rotY: clamp(raw.rotY, -Math.PI * 2, Math.PI * 2, 0),
    size,
    color: isHex(raw.color) ? raw.color : '#60a5fa',
    accentColor: isHex(raw.accentColor) ? raw.accentColor : '#facc15',
    sceneScope,
    stickmanAnim: VALID_STICKMAN_ANIMS.has(raw.stickmanAnim as CustomStickmanAnim)
      ? (raw.stickmanAnim as CustomStickmanAnim)
      : 'dance_ragdoll',
  };
}

export function removeAndShiftPropOverrides(
  overrides: DirectorOverrides,
  removedOneBasedIndex: number,
): DirectorOverrides {
  const nextObjects: DirectorOverrides['objects'] = {};
  for (const [sceneKey, sceneMap] of Object.entries(overrides.objects)) {
    if (!sceneMap) continue;
    const nextSceneMap: Partial<Record<EditableObjectId, ObjectTransformOverride>> = {};
    for (const [objId, ov] of Object.entries(sceneMap)) {
      if (!ov) continue;
      if (objId.startsWith('prop_')) {
        const idx = Number(objId.slice(5));
        if (Number.isInteger(idx) && idx >= 1) {
          if (idx === removedOneBasedIndex) continue;
          const targetId = idx > removedOneBasedIndex ? `prop_${idx - 1}` : objId;
          nextSceneMap[targetId] = ov;
          continue;
        }
      }
      nextSceneMap[objId] = ov;
    }
    if (Object.keys(nextSceneMap).length > 0) {
      nextObjects[Number(sceneKey)] = nextSceneMap;
    }
  }
  return {
    ...overrides,
    objects: nextObjects,
  };
}

export function sanitizeOverrides(
  parsed: Partial<DirectorOverrides> | null | undefined,
): DirectorOverrides {
  if (!parsed || typeof parsed !== 'object') return createEmptyOverrides();
  const rawCameras =
    parsed.cameras && typeof parsed.cameras === 'object' ? parsed.cameras : {};
  const cameras: Record<number, CameraSceneOverride> = {};
  for (const [k, v] of Object.entries(rawCameras)) {
    const id = Number(k);
    if (Number.isFinite(id)) {
      cameras[id] = sanitizeCameraOverride(v as Partial<CameraSceneOverride>);
    }
  }
  const objects: DirectorOverrides['objects'] = {};
  if (parsed.objects && typeof parsed.objects === 'object') {
    for (const [sceneKey, sceneMap] of Object.entries(parsed.objects)) {
      const sId = Number(sceneKey);
      if (!Number.isFinite(sId) || !sceneMap || typeof sceneMap !== 'object') continue;
      const sanitizedScene: Partial<Record<EditableObjectId, ObjectTransformOverride>> = {};
      for (const [objId, ov] of Object.entries(sceneMap)) {
        if (ov) sanitizedScene[objId] = sanitizeObjectOverride(ov);
      }
      objects[sId] = sanitizedScene;
    }
  }
  const characters: NonNullable<DirectorOverrides['characters']> = {};
  if (parsed.characters && typeof parsed.characters === 'object') {
    for (const [sceneKey, sceneMap] of Object.entries(parsed.characters)) {
      const sId = Number(sceneKey);
      if (!Number.isFinite(sId) || !sceneMap || typeof sceneMap !== 'object') continue;
      const sanitizedScene: Partial<Record<EditableObjectId, CharacterAnimOverride>> = {};
      for (const [objId, ov] of Object.entries(sceneMap)) {
        if (ov) sanitizedScene[objId] = sanitizeCharacterOverride(ov);
      }
      if (Object.keys(sanitizedScene).length > 0) {
        characters[sId] = sanitizedScene;
      }
    }
  }
  const customBlocks: CustomBlockItem[] = [];
  if (Array.isArray(parsed.customBlocks)) {
    parsed.customBlocks.forEach((blk, idx) => {
      const clean = sanitizeCustomBlock(blk, idx + 1);
      if (clean) customBlocks.push(clean);
    });
  }
  const qaIgnoredPairs = Array.isArray(parsed.qaIgnoredPairs)
    ? parsed.qaIgnoredPairs.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];
  const qaPacingProfile: QaPacingProfileId =
    parsed.qaPacingProfile === 'fast_viral' ||
    parsed.qaPacingProfile === 'story_doc' ||
    parsed.qaPacingProfile === 'standard'
      ? parsed.qaPacingProfile
      : 'standard';
  const lights: Record<number, LightingSceneOverride> = {};
  if (parsed.lights && typeof parsed.lights === 'object') {
    for (const [k, v] of Object.entries(parsed.lights)) {
      const id = Number(k);
      if (Number.isFinite(id) && v) {
        lights[id] = sanitizeLightingOverride(v as Partial<LightingSceneOverride>);
      }
    }
  }
  return {
    objects,
    cameras,
    lights,
    characters,
    customBlocks,
    stickmanStyle: sanitizeStickmanStyleConfig(parsed.stickmanStyle),
    lookdev: sanitizeLookdevConfig(parsed.lookdev),
    qaIgnoredPairs,
    qaPacingProfile,
  };
}

export function sanitizeSubtitlePreferences(
  parsed: Partial<SubtitlePreferences> | null | undefined,
): SubtitlePreferences {
  if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SUBTITLE_PREFERENCES };
  const clampNum = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const validDisplay: Set<SubtitleDisplayMode> = new Set([
    'word',
    'phrase_2',
    'phrase_4',
    'sentence',
  ]);
  const validCase: Set<SubtitleCaseMode> = new Set(['original', 'uppercase']);
  const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

  return {
    bottomPct: clampNum(parsed.bottomPct, 6, 78, DEFAULT_SUBTITLE_PREFERENCES.bottomPct),
    fontScale: clampNum(parsed.fontScale, 0.65, 1.55, DEFAULT_SUBTITLE_PREFERENCES.fontScale),
    outlineWidth: clampNum(parsed.outlineWidth, 0, 14, DEFAULT_SUBTITLE_PREFERENCES.outlineWidth),
    textColor: isHex(parsed.textColor) ? parsed.textColor : DEFAULT_SUBTITLE_PREFERENCES.textColor,
    emphasisColor: isHex(parsed.emphasisColor)
      ? parsed.emphasisColor
      : DEFAULT_SUBTITLE_PREFERENCES.emphasisColor,
    outlineColor: isHex(parsed.outlineColor)
      ? parsed.outlineColor
      : DEFAULT_SUBTITLE_PREFERENCES.outlineColor,
    backdropOpacity: clampNum(
      parsed.backdropOpacity,
      0,
      0.85,
      DEFAULT_SUBTITLE_PREFERENCES.backdropOpacity,
    ),
    displayMode: validDisplay.has(parsed.displayMode as SubtitleDisplayMode)
      ? (parsed.displayMode as SubtitleDisplayMode)
      : DEFAULT_SUBTITLE_PREFERENCES.displayMode,
    caseMode: validCase.has(parsed.caseMode as SubtitleCaseMode)
      ? (parsed.caseMode as SubtitleCaseMode)
      : DEFAULT_SUBTITLE_PREFERENCES.caseMode,
    popAnimation:
      typeof parsed.popAnimation === 'boolean'
        ? parsed.popAnimation
        : DEFAULT_SUBTITLE_PREFERENCES.popAnimation,
  };
}

function sanitizePreferences(parsed: Partial<AppPreferences> | null | undefined): AppPreferences {
  if (!parsed || typeof parsed !== 'object') {
    return {
      ...DEFAULT_APP_PREFERENCES,
      subtitleStyle: { ...DEFAULT_SUBTITLE_PREFERENCES },
    };
  }
  const rawStrength =
    typeof parsed.bloomStrength === 'number' && Number.isFinite(parsed.bloomStrength)
      ? Math.max(0, Math.min(2, parsed.bloomStrength))
      : DEFAULT_APP_PREFERENCES.bloomStrength;
  return {
    showSubtitles:
      typeof parsed.showSubtitles === 'boolean'
        ? parsed.showSubtitles
        : DEFAULT_APP_PREFERENCES.showSubtitles,
    bloomEnabled:
      typeof parsed.bloomEnabled === 'boolean'
        ? parsed.bloomEnabled
        : DEFAULT_APP_PREFERENCES.bloomEnabled,
    bloomStrength: rawStrength,
    showSafeGuides:
      typeof parsed.showSafeGuides === 'boolean'
        ? parsed.showSafeGuides
        : DEFAULT_APP_PREFERENCES.showSafeGuides,
    subtitleStyle: sanitizeSubtitlePreferences(parsed.subtitleStyle),
  };
}

export function loadDirectorOverrides(): DirectorOverrides {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyOverrides();
    return sanitizeOverrides(JSON.parse(raw) as Partial<DirectorOverrides>);
  } catch {
    return createEmptyOverrides();
  }
}

export function saveDirectorOverrides(overrides: DirectorOverrides): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw) as Partial<AppPreferences>);
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function saveSettingsCheckpoint(
  overrides: DirectorOverrides,
  preferences: AppPreferences,
): SavedSettingsBundle {
  const bundle: SavedSettingsBundle = {
    version: 1,
    savedAt: new Date().toISOString(),
    overrides,
    preferences,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    window.localStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return bundle;
}

export function loadSettingsCheckpoint(): SavedSettingsBundle | null {
  try {
    const raw = window.localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSettingsBundle>;
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      overrides: sanitizeOverrides(parsed.overrides),
      preferences: sanitizePreferences(parsed.preferences),
    };
  } catch {
    return null;
  }
}

export function parseSettingsBundleJson(rawJson: string): SavedSettingsBundle | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    // Accept either full SavedSettingsBundle or legacy raw DirectorOverrides JSON
    if ('overrides' in parsed) {
      return {
        version: 1,
        savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
        overrides: sanitizeOverrides(parsed.overrides as Partial<DirectorOverrides>),
        preferences: sanitizePreferences(parsed.preferences as Partial<AppPreferences>),
      };
    }

    if (
      'objects' in parsed ||
      'cameras' in parsed ||
      'lights' in parsed ||
      'characters' in parsed ||
      'customBlocks' in parsed
    ) {
      return {
        version: 1,
        savedAt: new Date().toISOString(),
        overrides: sanitizeOverrides(parsed as Partial<DirectorOverrides>),
        preferences: { ...DEFAULT_APP_PREFERENCES },
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function countOverrideChanges(overrides: DirectorOverrides): number {
  let count = 0;
  for (const sceneMap of Object.values(overrides.objects)) {
    if (sceneMap) count += Object.keys(sceneMap).length;
  }
  if (overrides.characters) {
    for (const sceneMap of Object.values(overrides.characters)) {
      if (sceneMap) count += Object.keys(sceneMap).length;
    }
  }
  count += Object.keys(overrides.cameras).length;
  count += Object.keys(overrides.lights).length;
  count += overrides.customBlocks?.length ?? 0;
  return count;
}

export function getObjectOverride(
  overrides: DirectorOverrides,
  sceneId: number,
  objId: EditableObjectId,
): ObjectTransformOverride {
  const ov = overrides.objects[sceneId]?.[objId];
  return ov ? sanitizeObjectOverride(ov) : DEFAULT_OBJECT_OVERRIDE;
}

export function getCameraOverride(
  overrides: DirectorOverrides,
  sceneId: number,
): CameraSceneOverride {
  const ov = overrides.cameras[sceneId];
  return ov ? sanitizeCameraOverride(ov) : DEFAULT_CAMERA_OVERRIDE;
}

export function getLightingOverride(
  overrides: DirectorOverrides,
  sceneId: number,
): LightingSceneOverride {
  const ov = overrides.lights[sceneId];
  return ov ? sanitizeLightingOverride(ov) : DEFAULT_LIGHTING_OVERRIDE;
}

export function getCharacterOverride(
  overrides: DirectorOverrides | undefined,
  sceneId: number,
  objId: EditableObjectId,
): CharacterAnimOverride {
  const ov = overrides?.characters?.[sceneId]?.[objId];
  return ov ? sanitizeCharacterOverride(ov) : DEFAULT_CHARACTER_OVERRIDE;
}

export function getLookdevConfig(overrides: DirectorOverrides | undefined): LookdevConfig {
  return overrides?.lookdev ? sanitizeLookdevConfig(overrides.lookdev) : DEFAULT_LOOKDEV_CONFIG;
}
