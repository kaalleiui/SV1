import type { CameraMoveEaseMode } from './directorStore';
import type { ModularLightMood } from './studioTypes';

// ============================================================================
// 22-MOVE DETERMINISTIC CINEMA CAMERA GRAMMAR (Adapted from cinematic-skills)
// ============================================================================

export type CinematicMoveId =
  | 'auto'
  | 'slow_push_in'
  | 'crash_zoom'
  | 'pull_back_reveal'
  | 'dolly_zoom_vertigo'
  | 'crane_rise'
  | 'crane_drop'
  | 'pedestal_up'
  | 'pedestal_down'
  | 'orbit_180'
  | 'arc_hero'
  | 'whip_pan_left'
  | 'whip_pan_right'
  | 'tracking_parallel'
  | 'lead_follow'
  | 'dutch_tilt_roll'
  | 'low_angle_hero_rise'
  | 'high_angle_drop'
  | 'jib_diagonal_sweep'
  | 'top_down_insert'
  | 'over_the_shoulder_hold'
  | 'lock_off_tableau'
  | 'handheld_breath';

export type CinematicMoveCategory =
  | 'push_pull'
  | 'vertical_crane'
  | 'orbit_arc'
  | 'tracking_whip'
  | 'dramatic_motion'
  | 'compositional_hold';

export type CinematicLockTarget = 'auto' | 'head' | 'chest' | 'prop' | 'center';

export interface CinematicMoveSpec {
  id: Exclude<CinematicMoveId, 'auto'>;
  name: string;
  category: CinematicMoveCategory;
  grammarType: 'trajectory' | 'hold';
  defaultLockTarget: Exclude<CinematicLockTarget, 'auto'>;
  defaultEase: CameraMoveEaseMode;
  isCloseupOrInsert: boolean;
  ruleSummary: string;
}

export interface CinematicMoveConfig {
  moveId: CinematicMoveId;
  intensity: number; // 0.25 .. 2.0
  ease: CameraMoveEaseMode;
  lockTarget: CinematicLockTarget;
}

export const DEFAULT_CINEMATIC_MOVE: CinematicMoveConfig = {
  moveId: 'auto',
  intensity: 1.0,
  ease: 'smooth',
  lockTarget: 'auto',
};

export const CINEMATIC_MOVE_CATEGORIES: { id: CinematicMoveCategory; label: string }[] = [
  { id: 'push_pull', label: 'Push & Pull' },
  { id: 'vertical_crane', label: 'Crane & Vertical' },
  { id: 'orbit_arc', label: 'Orbit & Arc' },
  { id: 'tracking_whip', label: 'Tracking & Whip' },
  { id: 'dramatic_motion', label: 'Dramatic Motion' },
  { id: 'compositional_hold', label: 'Holds & Micro' },
];

export const CINEMATIC_MOVES: CinematicMoveSpec[] = [
  // 1–4: Push & Pull
  {
    id: 'slow_push_in',
    name: 'Slow Push-In',
    category: 'push_pull',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Start wide -> glide steadily closer -> lock tight on subject',
  },
  {
    id: 'crash_zoom',
    name: 'Crash Zoom',
    category: 'push_pull',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'whip',
    isCloseupOrInsert: true,
    ruleSummary: 'Start medium -> whip FOV & dolly punch -> hard stop on reaction',
  },
  {
    id: 'pull_back_reveal',
    name: 'Pull-Back Reveal',
    category: 'push_pull',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'easeOut',
    isCloseupOrInsert: false,
    ruleSummary: 'Start tight -> dolly backward + slight rise -> reveal full stage',
  },
  {
    id: 'dolly_zoom_vertigo',
    name: 'Dolly Zoom (Vertigo)',
    category: 'push_pull',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Track forward while widening FOV -> subject stays locked, backdrop warps',
  },
  // 5–8: Vertical & Crane
  {
    id: 'crane_rise',
    name: 'Crane Rise',
    category: 'vertical_crane',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Start eye-level -> sweep upward & back -> high establishing settle',
  },
  {
    id: 'crane_drop',
    name: 'Crane Drop',
    category: 'vertical_crane',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'easeOut',
    isCloseupOrInsert: false,
    ruleSummary: 'Start elevated -> descend smoothly into action -> eye-level lock',
  },
  {
    id: 'pedestal_up',
    name: 'Pedestal Up',
    category: 'vertical_crane',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Vertical elevator rise from waist to eye line -> clean upright settle',
  },
  {
    id: 'pedestal_down',
    name: 'Pedestal Down',
    category: 'vertical_crane',
    grammarType: 'trajectory',
    defaultLockTarget: 'prop',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Vertical elevator descent from face down to table/prop level',
  },
  // 9–10: Orbit & Arc
  {
    id: 'orbit_180',
    name: 'Orbit 180°',
    category: 'orbit_arc',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Sweep half-circle around anchored subject at constant hero radius',
  },
  {
    id: 'arc_hero',
    name: 'Hero Arc (45°)',
    category: 'orbit_arc',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Smooth 45-degree curved dolly across front three-quarter profile',
  },
  // 11–14: Tracking & Whip
  {
    id: 'whip_pan_left',
    name: 'Whip Pan Left',
    category: 'tracking_whip',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'whip',
    isCloseupOrInsert: false,
    ruleSummary: 'Snap sweep from right flank -> rapid deceleration -> lock dead-center',
  },
  {
    id: 'whip_pan_right',
    name: 'Whip Pan Right',
    category: 'tracking_whip',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'whip',
    isCloseupOrInsert: false,
    ruleSummary: 'Snap sweep from left flank -> rapid deceleration -> lock dead-center',
  },
  {
    id: 'tracking_parallel',
    name: 'Parallel Track',
    category: 'tracking_whip',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'linear',
    isCloseupOrInsert: false,
    ruleSummary: 'Constant-speed lateral truck glide parallel to subject plane',
  },
  {
    id: 'lead_follow',
    name: 'Lead-Follow Drift',
    category: 'tracking_whip',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Front-quarter backward glide leading subject forward momentum',
  },
  // 15–19: Dramatic Motion & Inserts
  {
    id: 'dutch_tilt_roll',
    name: 'Dutch Tilt Ramp',
    category: 'dramatic_motion',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'easeOut',
    isCloseupOrInsert: false,
    ruleSummary: 'Push closer while rolling horizon 0° -> -13° for unease/tension',
  },
  {
    id: 'low_angle_hero_rise',
    name: 'Low-Angle Hero Rise',
    category: 'dramatic_motion',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Start low looking upward -> slight forward push -> heroic silhouette',
  },
  {
    id: 'high_angle_drop',
    name: 'High-Angle Pressure',
    category: 'dramatic_motion',
    grammarType: 'trajectory',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Start looking down at 35° -> tighten closer to emphasize vulnerability',
  },
  {
    id: 'jib_diagonal_sweep',
    name: 'Jib Diagonal Sweep',
    category: 'dramatic_motion',
    grammarType: 'trajectory',
    defaultLockTarget: 'chest',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Low-left to high-right diagonal boom sweep across full scene',
  },
  {
    id: 'top_down_insert',
    name: 'Top-Down Insert',
    category: 'dramatic_motion',
    grammarType: 'trajectory',
    defaultLockTarget: 'prop',
    defaultEase: 'smooth',
    isCloseupOrInsert: true,
    ruleSummary: 'Overhead bird-eye framing over hero prop -> gentle vertical push-in',
  },
  // 20–22: Compositional Holds & Deterministic Micro-Motion
  {
    id: 'over_the_shoulder_hold',
    name: 'Over-The-Shoulder Hold',
    category: 'compositional_hold',
    grammarType: 'hold',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Hold: Anchored OTS framing with subtle deterministic breathing drift',
  },
  {
    id: 'lock_off_tableau',
    name: 'Lock-Off Tableau',
    category: 'compositional_hold',
    grammarType: 'hold',
    defaultLockTarget: 'center',
    defaultEase: 'linear',
    isCloseupOrInsert: false,
    ruleSummary: 'Hold: Zero camera translation — deadpan tripod framing for comedy/action',
  },
  {
    id: 'handheld_breath',
    name: 'Handheld Breath',
    category: 'compositional_hold',
    grammarType: 'hold',
    defaultLockTarget: 'head',
    defaultEase: 'smooth',
    isCloseupOrInsert: false,
    ruleSummary: 'Hold: Deterministic seeded multi-sine documentary sway (reproducible)',
  },
];

export const CINEMATIC_MOVE_MAP: Record<Exclude<CinematicMoveId, 'auto'>, CinematicMoveSpec> =
  CINEMATIC_MOVES.reduce(
    (acc, spec) => {
      acc[spec.id] = spec;
      return acc;
    },
    {} as Record<Exclude<CinematicMoveId, 'auto'>, CinematicMoveSpec>,
  );

export const VALID_CINEMATIC_MOVE_IDS = new Set<CinematicMoveId>([
  'auto',
  ...CINEMATIC_MOVES.map((m) => m.id),
]);

const VALID_LOCK_TARGETS = new Set<CinematicLockTarget>([
  'auto',
  'head',
  'chest',
  'prop',
  'center',
]);

export function sanitizeCinematicMoveConfig(
  raw: Partial<CinematicMoveConfig> | null | undefined,
): CinematicMoveConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CINEMATIC_MOVE };
  const moveId: CinematicMoveId = VALID_CINEMATIC_MOVE_IDS.has(raw.moveId as CinematicMoveId)
    ? (raw.moveId as CinematicMoveId)
    : 'auto';
  const intensity =
    typeof raw.intensity === 'number' && Number.isFinite(raw.intensity)
      ? Math.max(0.25, Math.min(2.0, raw.intensity))
      : 1.0;
  const ease: CameraMoveEaseMode =
    raw.ease === 'linear' || raw.ease === 'easeOut' || raw.ease === 'whip' || raw.ease === 'smooth'
      ? raw.ease
      : 'smooth';
  const lockTarget: CinematicLockTarget = VALID_LOCK_TARGETS.has(
    raw.lockTarget as CinematicLockTarget,
  )
    ? (raw.lockTarget as CinematicLockTarget)
    : 'auto';
  return { moveId, intensity, ease, lockTarget };
}

// ============================================================================
// LOOKDEV & THREE.JS POST-PROCESSING CONFIGURATION
// ============================================================================

export type ColorGradePresetId =
  | 'clean_toon'
  | 'warm_cinema'
  | 'cool_mystery'
  | 'sunset_gold'
  | 'noir_contrast';

export type RackFocusMode = 'off' | 'near_to_far' | 'far_to_near' | 'head_to_prop';

export interface LookdevConfig {
  // Depth-of-Field (BokehPass)
  dofEnabled: boolean;
  dofAutoFocus: boolean;
  dofFocusDist: number; // meters (0.8 .. 18)
  dofAperture: number; // 0.0005 .. 0.008
  dofMaxBlur: number; // 0.002 .. 0.02
  rackFocusMode: RackFocusMode;
  rackFocusNearDist: number; // meters
  rackFocusFarDist: number; // meters
  // Single-Pass Color Grading & Vignette
  gradePreset: ColorGradePresetId;
  exposure: number; // 0.7 .. 1.4 (1.0 = neutral)
  contrast: number; // 0.75 .. 1.45 (1.0 = neutral)
  saturation: number; // 0.0 .. 1.6 (1.0 = neutral)
  warmth: number; // -0.35 .. +0.35 (0.0 = neutral)
  vignette: number; // 0.0 .. 0.85 (0.0 = neutral)
}

export const DEFAULT_LOOKDEV_CONFIG: LookdevConfig = {
  dofEnabled: false,
  dofAutoFocus: true,
  dofFocusDist: 3.2,
  dofAperture: 0.0022,
  dofMaxBlur: 0.008,
  rackFocusMode: 'off',
  rackFocusNearDist: 1.6,
  rackFocusFarDist: 5.5,
  gradePreset: 'clean_toon',
  exposure: 1.0,
  contrast: 1.0,
  saturation: 1.0,
  warmth: 0.0,
  vignette: 0.0,
};

export interface LookdevGradePresetMeta {
  id: ColorGradePresetId;
  label: string;
  description: string;
  isDarkGrade: boolean;
  values: Pick<LookdevConfig, 'exposure' | 'contrast' | 'saturation' | 'warmth' | 'vignette'>;
}

export const LOOKDEV_GRADE_PRESETS: LookdevGradePresetMeta[] = [
  {
    id: 'clean_toon',
    label: 'Clean Toon',
    description: 'Neutral identity pass matching direct render',
    isDarkGrade: false,
    values: { exposure: 1.0, contrast: 1.0, saturation: 1.0, warmth: 0.0, vignette: 0.0 },
  },
  {
    id: 'warm_cinema',
    label: 'Warm Cinema',
    description: 'Golden highlights, gentle punch & subtle lens vignette',
    isDarkGrade: false,
    values: { exposure: 1.03, contrast: 1.08, saturation: 1.08, warmth: 0.12, vignette: 0.22 },
  },
  {
    id: 'cool_mystery',
    label: 'Cool Mystery',
    description: 'Crisp slate-blue shadows for thriller & detective beats',
    isDarkGrade: true,
    values: { exposure: 0.96, contrast: 1.14, saturation: 0.9, warmth: -0.16, vignette: 0.34 },
  },
  {
    id: 'sunset_gold',
    label: 'Sunset Gold',
    description: 'Rich amber midtones with vibrant comic saturation',
    isDarkGrade: false,
    values: { exposure: 1.04, contrast: 1.1, saturation: 1.2, warmth: 0.22, vignette: 0.26 },
  },
  {
    id: 'noir_contrast',
    label: 'Noir Contrast',
    description: 'High-contrast desaturated dramatic monochrome mood',
    isDarkGrade: true,
    values: { exposure: 0.94, contrast: 1.32, saturation: 0.28, warmth: -0.05, vignette: 0.48 },
  },
];

const VALID_GRADE_PRESETS = new Set<ColorGradePresetId>(LOOKDEV_GRADE_PRESETS.map((p) => p.id));
const VALID_RACK_MODES = new Set<RackFocusMode>([
  'off',
  'near_to_far',
  'far_to_near',
  'head_to_prop',
]);

export function isLookdevNeutral(cfg: LookdevConfig | undefined): boolean {
  if (!cfg) return true;
  return (
    !cfg.dofEnabled &&
    Math.abs(cfg.exposure - 1.0) < 0.004 &&
    Math.abs(cfg.contrast - 1.0) < 0.004 &&
    Math.abs(cfg.saturation - 1.0) < 0.004 &&
    Math.abs(cfg.warmth) < 0.004 &&
    cfg.vignette < 0.004
  );
}

export function sanitizeLookdevConfig(raw: Partial<LookdevConfig> | null | undefined): LookdevConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LOOKDEV_CONFIG };
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const gradePreset: ColorGradePresetId = VALID_GRADE_PRESETS.has(
    raw.gradePreset as ColorGradePresetId,
  )
    ? (raw.gradePreset as ColorGradePresetId)
    : 'clean_toon';
  const rackFocusMode: RackFocusMode = VALID_RACK_MODES.has(raw.rackFocusMode as RackFocusMode)
    ? (raw.rackFocusMode as RackFocusMode)
    : 'off';

  return {
    dofEnabled: typeof raw.dofEnabled === 'boolean' ? raw.dofEnabled : false,
    dofAutoFocus: typeof raw.dofAutoFocus === 'boolean' ? raw.dofAutoFocus : true,
    dofFocusDist: clamp(raw.dofFocusDist, 0.5, 24, DEFAULT_LOOKDEV_CONFIG.dofFocusDist),
    dofAperture: clamp(raw.dofAperture, 0.0004, 0.01, DEFAULT_LOOKDEV_CONFIG.dofAperture),
    dofMaxBlur: clamp(raw.dofMaxBlur, 0.001, 0.025, DEFAULT_LOOKDEV_CONFIG.dofMaxBlur),
    rackFocusMode,
    rackFocusNearDist: clamp(raw.rackFocusNearDist, 0.5, 16, DEFAULT_LOOKDEV_CONFIG.rackFocusNearDist),
    rackFocusFarDist: clamp(raw.rackFocusFarDist, 0.8, 28, DEFAULT_LOOKDEV_CONFIG.rackFocusFarDist),
    gradePreset,
    exposure: clamp(raw.exposure, 0.7, 1.4, DEFAULT_LOOKDEV_CONFIG.exposure),
    contrast: clamp(raw.contrast, 0.75, 1.45, DEFAULT_LOOKDEV_CONFIG.contrast),
    saturation: clamp(raw.saturation, 0.0, 1.6, DEFAULT_LOOKDEV_CONFIG.saturation),
    warmth: clamp(raw.warmth, -0.35, 0.35, DEFAULT_LOOKDEV_CONFIG.warmth),
    vignette: clamp(raw.vignette, 0.0, 0.85, DEFAULT_LOOKDEV_CONFIG.vignette),
  };
}

// ============================================================================
// QA PACING PROFILES & LIGHT MOOD HELPERS
// ============================================================================

export type QaPacingProfileId = 'standard' | 'fast_viral' | 'story_doc';

export interface QaPacingProfile {
  id: QaPacingProfileId;
  label: string;
  minSec: number;
  maxSec: number;
  summary: string;
}

export const QA_PACING_PROFILES: QaPacingProfile[] = [
  {
    id: 'standard',
    label: 'Standard Shorts',
    minSec: 1.2,
    maxSec: 4.0,
    summary: '1.2s–4.0s per beat',
  },
  {
    id: 'fast_viral',
    label: 'Fast Viral Cuts',
    minSec: 0.5,
    maxSec: 2.5,
    summary: '0.5s–2.5s per beat',
  },
  {
    id: 'story_doc',
    label: 'Story / Doc',
    minSec: 2.0,
    maxSec: 6.5,
    summary: '2.0s–6.5s per beat',
  },
];

export const VALID_LIGHT_MOODS: ModularLightMood[] = [
  'morning_day',
  'golden_hour',
  'cool_mystery',
  'cyber_glow',
  'sunset_drama',
  'spotlight_hero',
];
