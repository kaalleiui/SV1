import * as THREE from 'three';
import { getSceneAtTime, SceneBeat } from '../story/penicillinData';
import {
  CameraMoveEaseMode,
  CameraSceneOverride,
  DirectorOverrides,
  getCameraOverride,
  PunchInEaseMode,
  PunchInFocusMode,
} from '../story/directorStore';
import { findBeatBinary } from './timingLookup';
import { evaluateSchoolNilaiNolCamera } from './schoolNilaiNolWorld';
import { evaluateMarathon421Camera } from './marathon421World';
import { evaluateSuperpowerTime4380Camera } from './superpowerTime4380World';
import { evaluateBankRobberyQueueCamera } from './bankRobberyQueueWorld';
import { evaluateBoxingTimeFreezeCamera } from './boxingTimeFreezeWorld';
import { evaluateDentistClinicCamera } from './dentistClinicWorld';
import {
  CINEMATIC_MOVE_MAP,
  CinematicLockTarget,
  CinematicMoveConfig,
  CinematicMoveId,
} from '../story/cinemaGrammar';

export interface CameraFocusContext {
  headPos?: THREE.Vector3;
  chestPos?: THREE.Vector3;
  propPos?: THREE.Vector3;
  /** Optional active focal subject collider ID so camera occlusion raycasts exempt the subject itself. */
  subjectColliderId?: string;
  /** Optional human-readable label for framing diagnostics (e.g. 'Protagonist', 'Champion'). */
  subjectLabel?: string;
  /** Optional editable object ID for Click-to-Inspect selection in Director Mode. */
  subjectEditableId?: string;
  /** Optional head radius in meters for tight 9:16 NDC edge margin calculation (defaults to 0.22). */
  headRadius?: number;
  /** When true (e.g. close-up prop insert shot), skip character head-framing checks and target propPos. */
  isPropInsert?: boolean;
}

export interface CameraEval {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollRad: number;
  scene: SceneBeat;
  u: number;
  eqReadout: string;
  hardSnap?: boolean;
  punchSnapKey?: string;
  punchInActiveScale?: number;
  activeMoveId?: CinematicMoveId;
}

function smootherstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function whipCurve(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 4);
}

function evalMoveEase(u: number, mode: CameraMoveEaseMode | undefined): number {
  const c = Math.max(0, Math.min(1, u));
  switch (mode) {
    case 'linear':
      return c;
    case 'easeOut':
      return easeOutCubic(c);
    case 'whip':
      return whipCurve(c);
    case 'smooth':
    default:
      return smootherstep(c);
  }
}

function hasManualCameraEdit(camOv: CameraSceneOverride | undefined): boolean {
  if (!camOv) return false;
  if (camOv.keyframeMode === 'absolute' && (camOv.absStartPos || camOv.absEndPos)) return true;
  const pe = camOv.posEndDelta ?? [0, 0, 0];
  const te = camOv.targetEndDelta ?? [0, 0, 0];
  return (
    camOv.posDelta[0] !== 0 ||
    camOv.posDelta[1] !== 0 ||
    camOv.posDelta[2] !== 0 ||
    camOv.targetDelta[0] !== 0 ||
    camOv.targetDelta[1] !== 0 ||
    camOv.targetDelta[2] !== 0 ||
    pe[0] !== 0 ||
    pe[1] !== 0 ||
    pe[2] !== 0 ||
    te[0] !== 0 ||
    te[1] !== 0 ||
    te[2] !== 0 ||
    camOv.fovDelta !== 0
  );
}

function applyCameraOverrideMotion(
  pos: THREE.Vector3,
  target: THREE.Vector3,
  fov: number,
  rollDeg: number,
  u: number,
  camOv: CameraSceneOverride | undefined,
): { fov: number; rollDeg: number } {
  if (!camOv) return { fov, rollDeg };
  const e = evalMoveEase(u, camOv.moveEase);

  if (camOv.keyframeMode === 'absolute' && (camOv.absStartPos || camOv.absEndPos)) {
    const sp = camOv.absStartPos ?? camOv.absEndPos!;
    const ep = camOv.absEndPos ?? sp;
    const st = camOv.absStartTarget ?? camOv.absEndTarget ?? [target.x, target.y, target.z];
    const et = camOv.absEndTarget ?? st;
    pos.set(
      THREE.MathUtils.lerp(sp[0], ep[0], e),
      THREE.MathUtils.lerp(sp[1], ep[1], e),
      THREE.MathUtils.lerp(sp[2], ep[2], e),
    );
    target.set(
      THREE.MathUtils.lerp(st[0], et[0], e),
      THREE.MathUtils.lerp(st[1], et[1], e),
      THREE.MathUtils.lerp(st[2], et[2], e),
    );
  }

  const posEnd = camOv.posEndDelta ?? [0, 0, 0];
  const tgtEnd = camOv.targetEndDelta ?? [0, 0, 0];
  const hasEndPos = posEnd[0] !== 0 || posEnd[1] !== 0 || posEnd[2] !== 0;
  const hasEndTgt = tgtEnd[0] !== 0 || tgtEnd[1] !== 0 || tgtEnd[2] !== 0;

  // Offset Start -> Offset End (when End is zero, stays static at posDelta; when End is set, interpolates smoothly!)
  if (hasEndPos) {
    pos.x += THREE.MathUtils.lerp(camOv.posDelta[0], camOv.posDelta[0] + posEnd[0], e);
    pos.y += THREE.MathUtils.lerp(camOv.posDelta[1], camOv.posDelta[1] + posEnd[1], e);
    pos.z += THREE.MathUtils.lerp(camOv.posDelta[2], camOv.posDelta[2] + posEnd[2], e);
  } else {
    pos.x += camOv.posDelta[0];
    pos.y += camOv.posDelta[1];
    pos.z += camOv.posDelta[2];
  }

  if (hasEndTgt) {
    target.x += THREE.MathUtils.lerp(camOv.targetDelta[0], camOv.targetDelta[0] + tgtEnd[0], e);
    target.y += THREE.MathUtils.lerp(camOv.targetDelta[1], camOv.targetDelta[1] + tgtEnd[1], e);
    target.z += THREE.MathUtils.lerp(camOv.targetDelta[2], camOv.targetDelta[2] + tgtEnd[2], e);
  } else {
    target.x += camOv.targetDelta[0];
    target.y += camOv.targetDelta[1];
    target.z += camOv.targetDelta[2];
  }

  return {
    fov: THREE.MathUtils.clamp(fov + camOv.fovDelta, 20, 68),
    rollDeg: THREE.MathUtils.clamp(rollDeg + camOv.rollDelta, -30, 30),
  };
}

// Reusable scratch objects (zero GC in 60fps loop)
const _pos = new THREE.Vector3();
const _target = new THREE.Vector3();
const _viewDir = new THREE.Vector3();
const _corner = new THREE.Vector3();
const _secCenter = new THREE.Vector3();
const _punchDir = new THREE.Vector3();
const _punchFocus = new THREE.Vector3();
const _punchShift = new THREE.Vector3();
const _cmAnchor = new THREE.Vector3();
const _cmBaseOffset = new THREE.Vector3();
const _cmFwd = new THREE.Vector3();
const _cmRight = new THREE.Vector3();
const _cmUp = new THREE.Vector3(0, 1, 0);
const _testCam = new THREE.PerspectiveCamera(44, 9 / 16, 0.1, 60);

function resolveCinemaAnchor(
  lockTarget: CinematicLockTarget,
  defaultLock: Exclude<CinematicLockTarget, 'auto'>,
  baseTarget: THREE.Vector3,
  focusCtx?: CameraFocusContext,
): THREE.Vector3 {
  const mode = lockTarget === 'auto' ? defaultLock : lockTarget;
  if (mode === 'head') {
    if (focusCtx?.headPos) return _cmAnchor.copy(focusCtx.headPos);
    if (focusCtx?.chestPos) return _cmAnchor.copy(focusCtx.chestPos).setY(focusCtx.chestPos.y + 0.32);
    return _cmAnchor.copy(baseTarget);
  }
  if (mode === 'chest') {
    if (focusCtx?.chestPos) return _cmAnchor.copy(focusCtx.chestPos);
    if (focusCtx?.headPos) return _cmAnchor.copy(focusCtx.headPos).setY(Math.max(0.45, focusCtx.headPos.y - 0.3));
    return _cmAnchor.copy(baseTarget);
  }
  if (mode === 'prop') {
    if (focusCtx?.propPos) return _cmAnchor.copy(focusCtx.propPos);
    if (focusCtx?.chestPos) return _cmAnchor.copy(focusCtx.chestPos);
    return _cmAnchor.copy(baseTarget);
  }
  return _cmAnchor.copy(baseTarget);
}

/**
 * Deterministic 22-Move Cinema Camera Grammar evaluator.
 * Replaces the beat's base camera trajectory relative to the resolved subject anchor
 * and base viewing orientation. Never uses Math.random().
 */
function applyCinematicMove(
  pos: THREE.Vector3,
  target: THREE.Vector3,
  baseFov: number,
  baseRollDeg: number,
  u: number,
  sceneId: number,
  cfg: CinematicMoveConfig | undefined,
  focusCtx?: CameraFocusContext,
): { fov: number; rollDeg: number; hardSnap: boolean; activeMoveId: CinematicMoveId } {
  if (!cfg || cfg.moveId === 'auto') {
    return { fov: baseFov, rollDeg: baseRollDeg, hardSnap: false, activeMoveId: 'auto' };
  }

  const spec = CINEMATIC_MOVE_MAP[cfg.moveId];
  if (!spec) {
    return { fov: baseFov, rollDeg: baseRollDeg, hardSnap: false, activeMoveId: 'auto' };
  }

  const anchor = resolveCinemaAnchor(cfg.lockTarget, spec.defaultLockTarget, target, focusCtx);
  const k = THREE.MathUtils.clamp(cfg.intensity, 0.25, 2.0);
  const e = evalMoveEase(u, cfg.ease ?? spec.defaultEase);

  // Derive stable horizontal forward/right basis from base camera -> anchor
  _cmBaseOffset.subVectors(pos, anchor);
  const rawDist = _cmBaseOffset.length();
  const baseDist = THREE.MathUtils.clamp(rawDist > 0.35 ? rawDist : 2.85, 1.45, 7.5);

  _cmFwd.set(_cmBaseOffset.x, 0, _cmBaseOffset.z);
  if (_cmFwd.lengthSq() < 1e-4) {
    _cmFwd.set(0, 0, 1);
  } else {
    _cmFwd.normalize();
  }
  // Right vector looking from camera toward anchor
  _cmRight.crossVectors(_cmUp, _cmFwd).normalize();

  const baseElev = THREE.MathUtils.clamp(_cmBaseOffset.y, -0.45, 2.2);
  let fov = baseFov;
  let rollDeg = 0;
  let hardSnap = false;

  switch (cfg.moveId) {
    case 'slow_push_in': {
      const startD = baseDist * (1 + 0.16 * k);
      const endD = Math.max(0.95, baseDist * (1 - 0.3 * k));
      const d = THREE.MathUtils.lerp(startD, endD, e);
      pos.copy(anchor).addScaledVector(_cmFwd, d).addScaledVector(_cmUp, Math.max(0.08, baseElev * (1 - 0.2 * e)));
      target.copy(anchor);
      fov = baseFov - 4.5 * k * e;
      break;
    }
    case 'crash_zoom': {
      const punch = whipCurve(Math.min(1, u * 1.45));
      hardSnap = u > 0.04 && u < 0.18;
      const startD = baseDist * 1.08;
      const endD = Math.max(0.78, baseDist * (1 - 0.44 * Math.min(1.5, k)));
      const d = THREE.MathUtils.lerp(startD, endD, punch);
      pos.copy(anchor).addScaledVector(_cmFwd, d).addScaledVector(_cmUp, baseElev * (1 - 0.35 * punch));
      target.copy(anchor);
      fov = baseFov - 13 * Math.min(1.4, k) * punch;
      rollDeg = 2.6 * k * Math.sin(punch * Math.PI);
      break;
    }
    case 'pull_back_reveal': {
      const startD = Math.max(1.05, baseDist * (1 - 0.24 * Math.min(1.4, k)));
      const endD = baseDist * (1 + 0.48 * k);
      const d = THREE.MathUtils.lerp(startD, endD, e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, d)
        .addScaledVector(_cmUp, baseElev + 0.45 * k * e);
      target.copy(anchor).addScaledVector(_cmUp, 0.06 * e);
      fov = baseFov + 5.5 * k * e;
      break;
    }
    case 'dolly_zoom_vertigo': {
      // Exact Vertigo invariant: d * tan(fov/2) stays constant so subject fills identical screen height
      const fovStart = THREE.MathUtils.clamp(baseFov - 7 * k, 22, 48);
      const fovEnd = THREE.MathUtils.clamp(baseFov + 13 * k, 34, 66);
      fov = THREE.MathUtils.lerp(fovStart, fovEnd, e);
      const halfTanBase = Math.tan(THREE.MathUtils.degToRad(baseFov * 0.5));
      const halfTanNow = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
      const d = THREE.MathUtils.clamp(baseDist * (halfTanBase / Math.max(0.12, halfTanNow)), 0.9, 9.5);
      pos.copy(anchor).addScaledVector(_cmFwd, d).addScaledVector(_cmUp, baseElev * 0.65);
      target.copy(anchor);
      rollDeg = 1.6 * k * Math.sin(e * Math.PI);
      break;
    }
    case 'crane_rise': {
      const d = THREE.MathUtils.lerp(baseDist * 0.96, baseDist * (1 + 0.22 * k), e);
      const yOff = THREE.MathUtils.lerp(Math.max(0.05, baseElev * 0.6), baseElev + 1.55 * k, e);
      pos.copy(anchor).addScaledVector(_cmFwd, d).addScaledVector(_cmUp, yOff);
      target.copy(anchor).addScaledVector(_cmUp, 0.1 * e);
      fov = baseFov + 3 * k * e;
      break;
    }
    case 'crane_drop': {
      const d = THREE.MathUtils.lerp(baseDist * (1 + 0.2 * k), baseDist * 0.92, e);
      const yOff = THREE.MathUtils.lerp(baseElev + 1.55 * k, Math.max(0.06, baseElev * 0.65), e);
      pos.copy(anchor).addScaledVector(_cmFwd, d).addScaledVector(_cmUp, yOff);
      target.copy(anchor);
      fov = baseFov - 2.5 * k * e;
      break;
    }
    case 'pedestal_up': {
      const yStart = Math.max(-anchor.y + 0.35, -0.45 * k);
      const yEnd = 0.52 * k;
      const yOff = THREE.MathUtils.lerp(yStart, yEnd, e);
      pos.copy(anchor).addScaledVector(_cmFwd, baseDist).addScaledVector(_cmUp, yOff);
      target.copy(anchor).addScaledVector(_cmUp, THREE.MathUtils.lerp(-0.28 * k, 0.14 * k, e));
      break;
    }
    case 'pedestal_down': {
      const yStart = 0.65 * k;
      const yEnd = Math.max(-anchor.y + 0.35, -0.35 * k);
      const yOff = THREE.MathUtils.lerp(yStart, yEnd, e);
      pos.copy(anchor).addScaledVector(_cmFwd, baseDist * 0.94).addScaledVector(_cmUp, yOff);
      target.copy(anchor).addScaledVector(_cmUp, THREE.MathUtils.lerp(0.18 * k, -0.22 * k, e));
      break;
    }
    case 'orbit_180': {
      const sweep = Math.PI * Math.min(1.15, k);
      const theta = -sweep * 0.5 + sweep * e;
      const r = baseDist * 0.98;
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, Math.cos(theta) * r)
        .addScaledVector(_cmRight, Math.sin(theta) * r)
        .addScaledVector(_cmUp, baseElev + 0.16 * Math.sin(e * Math.PI));
      target.copy(anchor);
      rollDeg = 1.8 * k * Math.sin(e * Math.PI);
      break;
    }
    case 'arc_hero': {
      const sweep = THREE.MathUtils.degToRad(48 * k);
      const theta = -sweep * 0.5 + sweep * e;
      const r = THREE.MathUtils.lerp(baseDist * 1.04, baseDist * 0.9, e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, Math.cos(theta) * r)
        .addScaledVector(_cmRight, Math.sin(theta) * r)
        .addScaledVector(_cmUp, baseElev + 0.08 * e);
      target.copy(anchor);
      fov = baseFov - 2.5 * k * e;
      rollDeg = -1.4 * k * Math.sin(e * Math.PI);
      break;
    }
    case 'whip_pan_left': {
      const wh = whipCurve(u);
      hardSnap = u < 0.2;
      const lateral = THREE.MathUtils.lerp(1.75 * k, 0, wh);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, baseDist * 0.96)
        .addScaledVector(_cmRight, lateral)
        .addScaledVector(_cmUp, baseElev);
      target.copy(anchor).addScaledVector(_cmRight, lateral * 0.55);
      fov = baseFov + 5.5 * k * Math.sin(Math.min(1, u * 3.2) * Math.PI);
      rollDeg = 3.4 * k * (1 - wh);
      break;
    }
    case 'whip_pan_right': {
      const wh = whipCurve(u);
      hardSnap = u < 0.2;
      const lateral = THREE.MathUtils.lerp(-1.75 * k, 0, wh);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, baseDist * 0.96)
        .addScaledVector(_cmRight, lateral)
        .addScaledVector(_cmUp, baseElev);
      target.copy(anchor).addScaledVector(_cmRight, lateral * 0.55);
      fov = baseFov + 5.5 * k * Math.sin(Math.min(1, u * 3.2) * Math.PI);
      rollDeg = -3.4 * k * (1 - wh);
      break;
    }
    case 'tracking_parallel': {
      const span = 1.45 * k;
      const lateral = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, baseDist)
        .addScaledVector(_cmRight, lateral)
        .addScaledVector(_cmUp, baseElev);
      target.copy(anchor).addScaledVector(_cmRight, lateral * 0.48);
      break;
    }
    case 'lead_follow': {
      const d = THREE.MathUtils.lerp(baseDist * 0.88, baseDist * (1 + 0.24 * k), e);
      const side = THREE.MathUtils.lerp(0.65 * k, 0.25 * k, e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, d)
        .addScaledVector(_cmRight, side)
        .addScaledVector(_cmUp, baseElev * 0.88 + 0.08 * Math.sin(e * Math.PI));
      target.copy(anchor).addScaledVector(_cmRight, 0.06 * (1 - e));
      break;
    }
    case 'dutch_tilt_roll': {
      const d = THREE.MathUtils.lerp(baseDist * 1.04, Math.max(0.95, baseDist * (1 - 0.22 * k)), e);
      pos.copy(anchor).addScaledVector(_cmFwd, d).addScaledVector(_cmUp, baseElev * 0.8);
      target.copy(anchor);
      fov = baseFov - 4.0 * k * e;
      rollDeg = -13.0 * k * e;
      break;
    }
    case 'low_angle_hero_rise': {
      const d = THREE.MathUtils.lerp(baseDist * 1.04, Math.max(1.0, baseDist * (1 - 0.16 * k)), e);
      const lowY = Math.max(-anchor.y + 0.28, -0.68 * k);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, d)
        .addScaledVector(_cmUp, THREE.MathUtils.lerp(lowY, lowY + 0.22 * k, e));
      target.copy(anchor).addScaledVector(_cmUp, 0.18 * k);
      fov = baseFov + 3.0 * k * (1 - 0.4 * e);
      rollDeg = 1.6 * k * e;
      break;
    }
    case 'high_angle_drop': {
      const d = THREE.MathUtils.lerp(baseDist * 1.08, Math.max(1.05, baseDist * (1 - 0.18 * k)), e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, d * 0.85)
        .addScaledVector(_cmUp, baseElev + 1.35 * k);
      target.copy(anchor).addScaledVector(_cmUp, -0.08 * e);
      fov = baseFov - 2.5 * k * e;
      break;
    }
    case 'jib_diagonal_sweep': {
      const lateral = THREE.MathUtils.lerp(-1.15 * k, 1.15 * k, e);
      const elev = THREE.MathUtils.lerp(Math.max(-anchor.y + 0.35, baseElev - 0.35 * k), baseElev + 1.1 * k, e);
      const d = THREE.MathUtils.lerp(baseDist * 1.05, baseDist * 0.92, e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, d)
        .addScaledVector(_cmRight, lateral)
        .addScaledVector(_cmUp, elev);
      target.copy(anchor);
      rollDeg = 2.2 * k * (0.5 - e);
      break;
    }
    case 'top_down_insert': {
      const yHeight = THREE.MathUtils.lerp(2.15, Math.max(1.05, 2.15 - 0.55 * k), e);
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, 0.42)
        .addScaledVector(_cmUp, yHeight);
      target.copy(anchor);
      fov = baseFov - 4.0 * k * e;
      rollDeg = -1.5 * k * e;
      break;
    }
    case 'over_the_shoulder_hold': {
      const drift = Math.sin(u * Math.PI * 2 + sceneId * 1.3) * 0.035 * k;
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, Math.max(1.2, baseDist * 0.86))
        .addScaledVector(_cmRight, -0.62 * k + drift)
        .addScaledVector(_cmUp, baseElev * 0.7 + 0.12 + drift * 0.5);
      target.copy(anchor).addScaledVector(_cmRight, 0.12);
      fov = baseFov - 3.0;
      rollDeg = -1.1 * k;
      break;
    }
    case 'lock_off_tableau': {
      // Pure deadpan tripod lock-off: constant position & framing for the entire beat
      pos.copy(anchor).addScaledVector(_cmFwd, baseDist).addScaledVector(_cmUp, baseElev);
      target.copy(anchor);
      fov = baseFov;
      rollDeg = 0;
      break;
    }
    case 'handheld_breath': {
      // Deterministic seeded multi-frequency harmonic sway (reproducible at any seek time u)
      const phase = sceneId * 2.317;
      const sx =
        (Math.sin(u * 5.2 + phase) * 0.6 + Math.sin(u * 11.7 + phase * 1.7) * 0.4) * 0.065 * k;
      const sy =
        (Math.cos(u * 3.8 + phase * 0.9) * 0.65 + Math.sin(u * 9.3 + phase * 2.1) * 0.35) * 0.05 * k;
      const sr = Math.sin(u * 4.4 + phase * 1.3) * 1.35 * k;
      pos
        .copy(anchor)
        .addScaledVector(_cmFwd, baseDist)
        .addScaledVector(_cmRight, sx)
        .addScaledVector(_cmUp, baseElev + sy);
      target.copy(anchor).addScaledVector(_cmRight, sx * 0.35).addScaledVector(_cmUp, sy * 0.35);
      rollDeg = sr;
      break;
    }
  }

  return {
    fov: THREE.MathUtils.clamp(fov, 20, 68),
    rollDeg: THREE.MathUtils.clamp(rollDeg, -30, 30),
    hardSnap,
    activeMoveId: cfg.moveId,
  };
}

export interface PunchInResult {
  fov: number;
  hardSnap: boolean;
  activeScale: number;
  triggered: boolean;
}

/**
 * Exact Coordinated FOV + Dolly Jump-Cut Punch-In solver (α = 0.40 FOV / 0.60 Dolly).
 * Ensures slider scale s produces s× screen magnification (±0.02×) while clamping FOV
 * inside [20°, 65°] and camera distance >= 0.75m.
 */
export function calculatePunchInTransform(
  pos: THREE.Vector3,
  target: THREE.Vector3,
  baseFov: number,
  scale: number,
  easeMode: PunchInEaseMode,
  sceneElapsedSec: number,
  punchAtSec: number,
  focusMode: PunchInFocusMode,
  focusCtx?: CameraFocusContext,
): PunchInResult {
  if (scale <= 1.001 || sceneElapsedSec < punchAtSec) {
    return { fov: baseFov, hardSnap: false, activeScale: 1, triggered: false };
  }

  const sinceTrigger = sceneElapsedSec - punchAtSec;
  let effectiveScale = scale;
  let hardSnap = false;

  if (easeMode === 'cut') {
    effectiveScale = scale;
    hardSnap = true;
  } else if (easeMode === 'impact') {
    if (sinceTrigger < 0.035) {
      effectiveScale = 1 + (scale - 1) * 1.05;
    } else if (sinceTrigger < 0.075) {
      effectiveScale = 1 + (scale - 1) * 0.98;
    } else {
      effectiveScale = scale;
    }
    hardSnap = true;
  } else {
    const p = easeOutCubic(Math.min(1, sinceTrigger / 0.35));
    effectiveScale = THREE.MathUtils.lerp(1, scale, p);
    hardSnap = false;
  }

  if (effectiveScale <= 1.001) {
    return { fov: baseFov, hardSnap, activeScale: 1, triggered: true };
  }

  if (focusMode !== 'target') {
    if (focusMode === 'head') {
      if (focusCtx?.headPos) {
        _punchFocus.copy(focusCtx.headPos);
      } else {
        _punchFocus.set(target.x, Math.max(target.y, 1.44), target.z);
      }
    } else if (focusMode === 'chest') {
      if (focusCtx?.chestPos) {
        _punchFocus.copy(focusCtx.chestPos);
      } else {
        _punchFocus.set(target.x, Math.max(target.y, 1.08), target.z);
      }
    } else if (focusMode === 'prop') {
      if (focusCtx?.propPos) {
        _punchFocus.copy(focusCtx.propPos);
      } else {
        _punchFocus.copy(target);
      }
    }
    const focusWeight = Math.min(1, (effectiveScale - 1) / 0.14);
    _punchShift.subVectors(_punchFocus, target);
    target.addScaledVector(_punchShift, focusWeight);
    pos.addScaledVector(_punchShift, focusWeight * 0.55);
  }

  _punchDir.subVectors(pos, target);
  const d0 = Math.max(0.75, _punchDir.length());
  _punchDir.normalize();

  const alpha = 0.40;
  const sFov = Math.pow(effectiveScale, alpha);
  const halfTan0 = Math.tan(THREE.MathUtils.degToRad(baseFov * 0.5));
  const thetaRawDeg = THREE.MathUtils.radToDeg(2 * Math.atan(halfTan0 / sFov));
  const thetaClamped = THREE.MathUtils.clamp(thetaRawDeg, 20, 65);
  const sFovActual = halfTan0 / Math.tan(THREE.MathUtils.degToRad(thetaClamped * 0.5));
  const sDollyNeeded = effectiveScale / Math.max(0.001, sFovActual);
  const dNext = Math.max(0.75, d0 / sDollyNeeded);

  pos.copy(target).addScaledVector(_punchDir, dNext);

  return {
    fov: thetaClamped,
    hardSnap,
    activeScale: effectiveScale,
    triggered: true,
  };
}

// Multi-floor spore crane Catmull-Rom curve (VisualStage 7: Basement y=-2.85 -> Upstairs Lab y=1.55)
const _craneCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(1.1, -2.85, 3.25),
  new THREE.Vector3(1.9, -1.65, 3.05),
  new THREE.Vector3(1.6, -0.1, 2.9),
  new THREE.Vector3(0.85, 1.55, 2.6),
]);

const _craneTargetCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.15, -3.15, 0.1),
  new THREE.Vector3(0.45, -1.65, 0.1),
  new THREE.Vector3(0.35, 0.1, 0.05),
  new THREE.Vector3(0.0, 1.05, 0.08),
]);

/**
 * Ensures active 3D bounding boxes project cleanly inside the 9:16 safe area
 * (dodging left/right edge clipping and bottom subtitle band) by subtly pulling back
 * along the camera ray or widening FOV within room limits.
 */
export function clampCameraToSafeBoxes(
  pos: THREE.Vector3,
  target: THREE.Vector3,
  fov: number,
  aspect: number,
  boxes: THREE.Box3[],
  clampIndoorRoom = true,
): { fov: number } {
  if (boxes.length === 0) return { fov };

  let currentFov = fov;
  for (let pass = 0; pass < 3; pass++) {
    _testCam.fov = currentFov;
    _testCam.aspect = aspect;
    _testCam.position.copy(pos);
    _testCam.lookAt(target);
    _testCam.updateMatrixWorld();
    _testCam.updateProjectionMatrix();

    let maxAbsX = 0;
    let maxY = -1;
    let minY = 1;

    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            _corner.set(
              ix === 0 ? box.min.x : box.max.x,
              iy === 0 ? box.min.y : box.max.y,
              iz === 0 ? box.min.z : box.max.z,
            );
            _corner.project(_testCam);
            if (_corner.z < 1) {
              maxAbsX = Math.max(maxAbsX, Math.abs(_corner.x));
              maxY = Math.max(maxY, _corner.y);
              minY = Math.min(minY, _corner.y);
            }
          }
        }
      }
    }

    const overX = Math.max(0, maxAbsX - 0.86);
    const overTop = Math.max(0, maxY - 0.88);
    const overBot = Math.max(0, -0.78 - minY);
    const overflow = Math.max(overX, overTop, overBot);

    if (overflow <= 0.005) break;

    // Pull camera back gently along view ray (clamped inside enclosed room bounds when indoors)
    _viewDir.subVectors(pos, target);
    const dist = _viewDir.length();
    if (dist > 0.1) {
      _viewDir.normalize();
      const pullback = Math.min(0.65, overflow * 0.9);
      pos.addScaledVector(_viewDir, pullback);
      if (clampIndoorRoom) {
        pos.x = THREE.MathUtils.clamp(pos.x, -3.75, 3.75);
        pos.y = THREE.MathUtils.clamp(pos.y, -3.8, 4.65);
        pos.z = THREE.MathUtils.clamp(pos.z, -2.0, 3.85);
      }
    }
    currentFov = Math.min(56, currentFov + overflow * 6.0);
  }

  return { fov: currentFov };
}

export function evaluateCamera(
  t: number,
  overrides?: DirectorOverrides,
  activeBoxes?: THREE.Box3[],
  focusCtx?: CameraFocusContext,
): CameraEval {
  const scene = getSceneAtTime(t);
  const span = Math.max(0.01, scene.end - scene.start);
  const u = Math.max(0, Math.min(1, (t - scene.start) / span));
  const s = smootherstep(u);
  const eo = easeOutCubic(u);
  const wh = whipCurve(u);

  let fov = 44;
  let rollDeg = 0;
  let hardSnap = false;

  let shakeX = 0;
  let shakeY = 0;
  if (scene.impactAt !== undefined && t >= scene.impactAt) {
    const dt = t - scene.impactAt;
    if (dt < 0.55) {
      const env = Math.exp(-7.5 * dt);
      shakeX = env * Math.cos(52 * dt) * 0.05;
      shakeY = env * Math.sin(44 * dt) * 0.04;
    }
  }

  switch (scene.id) {
    case 1: {
      // 01. Hook: Dutch Wide Lab Establish
      const theta = 0.28 - 0.32 * s;
      const r = 3.72 - 0.55 * eo;
      _pos.set(Math.sin(theta) * r - 0.14, 1.94 - 0.24 * s, Math.cos(theta) * r);
      _target.set(-0.46, 1.46 - 0.08 * s, -0.5);
      fov = 47 - 3 * eo;
      rollDeg = 1.6 * Math.sin(u * Math.PI);
      break;
    }
    case 2: {
      // 02. Jump-Cut Punch-In on Scientist & Brass Microscope
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.34 + 0.08 * lu, 1.56, 2.78 - 0.16 * lu);
        _target.set(-0.56, 1.38, -0.45);
        fov = 44;
        rollDeg = -0.8 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(-0.56 + 0.06 * lu, 1.46, 2.02 - 0.14 * lu);
        _target.set(-0.62, 1.34, -0.35);
        fov = 36.5;
        rollDeg = 2.1;
      }
      break;
    }
    case 3: {
      // 03. Low Window & London Big Ben Silhouette Pull-Up
      _pos.set(-0.18 + 0.1 * eo, 1.28 + 0.22 * eo, 2.86 - 0.2 * eo);
      _target.set(-0.24, 1.72, -1.85);
      fov = 42 - 3 * eo;
      rollDeg = -1.4 * eo;
      break;
    }
    case 4: {
      // 04. Packing Haste Fast Whip-Pan Across Workbench
      hardSnap = u < 0.24;
      _pos.set(-0.85 + 1.85 * wh, 1.66 + 0.06 * Math.sin(u * Math.PI), 2.95 - 0.25 * wh);
      _target.set(-0.1 + 0.72 * wh, 1.32, -0.45);
      fov = 46 + 4.2 * Math.sin(Math.min(1, u * 3.2) * Math.PI);
      rollDeg = 2.8 * (1 - wh) - 1.5 * wh;
      break;
    }
    case 5: {
      // 05. Dish Tower Spiral Climb
      const angle = 1.22 - 0.56 * s;
      const radius = 2.85 - 0.42 * s;
      _pos.set(
        0.72 + Math.cos(angle) * radius * 0.65,
        1.38 + 0.52 * s,
        0.72 + Math.sin(angle) * radius * 0.85,
      );
      _target.set(0.66, 1.24 + 0.08 * s, -0.35);
      fov = 44 - 2.5 * s;
      rollDeg = -1.9 * s;
      break;
    }
    case 6: {
      // 06. Comedic Fast Whip-Pan to Lab Door
      hardSnap = u < 0.25;
      _pos.set(-0.18 - 1.28 * wh, 1.64 + 0.06 * u, 3.22 - 0.34 * wh);
      _target.set(-0.88 - 1.68 * wh, 1.35, -1.15);
      fov = 45 + 4.8 * Math.sin(Math.min(1, u * 3.0) * Math.PI);
      rollDeg = 2.8 * Math.sin(u * Math.PI);
      break;
    }
    case 7: {
      // 07. Flash Cut -> Sep 3 Calendar + Returning Scientist
      _pos.set(0.18 + 0.24 * eo, 1.72 - 0.08 * eo, 3.45 - 0.58 * eo);
      _target.set(0.12 + 0.22 * eo, 1.56 - 0.1 * eo, -0.95);
      fov = 47 - 4.2 * eo;
      rollDeg = -1.8 * Math.sin(eo * Math.PI * 0.75);
      break;
    }
    case 8: {
      // 08. Shocked Scientist + Blue-Green Mold Stack Dolly-Zoom
      _pos.set(0.28 + 0.28 * eo, 1.62 - 0.08 * s, 2.95 - 0.78 * eo);
      _target.set(0.08 + 0.22 * eo, 1.32 - 0.08 * s, -0.42);
      fov = 46 - 6.5 * eo;
      rollDeg = 2.4 * eo;
      break;
    }
    case 9: {
      // 09. Top-Down Overhead Macro Insert on Petri Halo
      _pos.set(0.18 - 0.24 * eo, 2.55 - 0.32 * eo, 1.15 - 0.18 * eo);
      _target.set(0.0, 1.04, 0.08);
      fov = 40 - 2 * eo;
      rollDeg = -1.6 * eo;
      break;
    }
    case 10: {
      // 10. Polar Orbital Macro Glide Over Clear Inhibition Ring
      const theta = -0.5 + u * 1.35;
      const rad = 1.92 - 0.22 * Math.sin(u * Math.PI);
      _pos.set(Math.sin(theta) * rad * 0.72, 2.26 - 0.28 * s, 0.2 + Math.cos(theta) * rad);
      _target.set(0.0, 1.04, 0.08);
      fov = 42 - 2.5 * s;
      rollDeg = 2.1 * Math.cos(u * Math.PI);
      break;
    }
    case 11: {
      // 11. Thinking Scratch Close-Up
      _pos.set(-0.58 + 0.16 * s, 1.62, 2.28 - 0.18 * s);
      _target.set(-0.46, 1.54, -0.98);
      fov = 40;
      rollDeg = -2.1 * s;
      break;
    }
    case 12: {
      // 12. Snap Eureka Jump-Cut Close-Up
      hardSnap = true;
      _pos.set(-0.32 + 0.08 * eo, 1.68, 1.98 - 0.16 * eo);
      _target.set(-0.44, 1.56, -0.98);
      fov = 35.5;
      rollDeg = 3.2;
      break;
    }
    case 13: {
      // 13. Radial Dish Shockwave Push
      _pos.set(0.16 * eo, 2.1 - 0.18 * eo, 2.38 - 0.48 * eo);
      _target.set(0.0, 1.08, 0.02);
      fov = 44 - 4 * eo;
      rollDeg = 2.4 * Math.sin(eo * Math.PI * 0.7);
      break;
    }
    case 14: {
      // 14. 2-Floor Vertical Crane Following Spore Helix
      _craneCurve.getPoint(s, _pos);
      _craneTargetCurve.getPoint(s, _target);
      fov = 46 - 4 * Math.sin(s * Math.PI);
      rollDeg = 2.6 * Math.sin(s * Math.PI * 2);
      break;
    }
    case 15: {
      // 15. 18°C Ice-Blue Cool Zone Left Cut
      _pos.set(-1.32 + 0.24 * s, 1.76, 2.48 - 0.18 * s);
      _target.set(-0.18, 1.15, -0.15);
      fov = 42 - 1.5 * s;
      rollDeg = 2.1;
      break;
    }
    case 16: {
      // 16. Fast Whip-Pan to 37°C Amber Warm Zone
      hardSnap = u < 0.25;
      _pos.set(-1.08 + 2.46 * wh, 1.78 + 0.08 * Math.sin(u * Math.PI), 2.52 - 0.18 * wh);
      _target.set(-0.18 + 0.36 * wh, 1.18, -0.15);
      fov = 43 + 4.8 * Math.sin(Math.min(1, u * 3.0) * Math.PI);
      rollDeg = -2.4 * wh;
      break;
    }
    case 17: {
      // 17. 68° Overhead Battle Setup
      _pos.set(0.08 - 0.22 * eo, 2.58 - 0.24 * eo, 1.24 - 0.18 * eo);
      _target.set(0.0, 1.04, 0.08);
      fov = 43 - 2 * eo;
      rollDeg = 1.6 * eo;
      break;
    }
    case 18: {
      // 18. Mold Shield Jump-Cut Punch-In
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.42 + 0.22 * lu, 2.18, 2.15 - 0.15 * lu);
        _target.set(0.0, 1.04, 0.08);
        fov = 42;
        rollDeg = -1.2 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(0.18 * lu, 1.88, 1.62 - 0.16 * lu);
        _target.set(0.0, 1.04, 0.08);
        fov = 36;
        rollDeg = 2.4;
      }
      break;
    }
    case 19: {
      // 19. Low-Rim Perimeter Orbit Around Dish
      const theta = -0.35 + 0.85 * s;
      const r = 2.12 - 0.22 * s;
      _pos.set(Math.sin(theta) * r * 0.7, 1.94 - 0.18 * s, 0.15 + Math.cos(theta) * r);
      _target.set(0.0, 1.04, 0.08);
      fov = 42;
      rollDeg = -2.0 * Math.sin(u * Math.PI);
      break;
    }
    case 20:
    default: {
      // 20. Heroic Low-Angle + Golden Rx Reveal
      _pos.set(-0.16 + 0.26 * eo, 1.38 + 0.24 * eo, 3.18 - 0.34 * eo);
      _target.set(0.02, 1.38 + 0.04 * s, -0.25);
      fov = 45 - 4 * eo;
      rollDeg = 2.2 * eo;
      break;
    }
  }

  // Apply automated 9:16 bounding-box frustum check when no manual camera override is active
  const camOv: CameraSceneOverride | undefined = overrides
    ? getCameraOverride(overrides, scene.id)
    : undefined;

  const hasManualCam = hasManualCameraEdit(camOv);
  const hasCinemaMove = Boolean(camOv?.cinematicMove && camOv.cinematicMove.moveId !== 'auto');
  const hasPunchIn = Boolean(camOv && camOv.punchInScale > 1.001);

  let activeMoveId: CinematicMoveId = 'auto';
  if (hasCinemaMove && camOv?.cinematicMove) {
    const cmRes = applyCinematicMove(
      _pos,
      _target,
      fov,
      rollDeg,
      u,
      scene.id,
      camOv.cinematicMove,
      focusCtx,
    );
    fov = cmRes.fov;
    rollDeg = cmRes.rollDeg;
    if (cmRes.hardSnap) hardSnap = true;
    activeMoveId = cmRes.activeMoveId;
  }

  if (
    activeBoxes &&
    activeBoxes.length > 0 &&
    !hasManualCam &&
    !hasCinemaMove &&
    !hasPunchIn &&
    (scene.visualStage ?? scene.id) !== 7 &&
    scene.id !== 14
  ) {
    const clamped = clampCameraToSafeBoxes(_pos, _target, fov, 9 / 16, activeBoxes);
    fov = clamped.fov;
  }

  let punchSnapKey: string | undefined;
  let punchInActiveScale = 1;
  if (camOv && hasPunchIn) {
    const punchRes = calculatePunchInTransform(
      _pos,
      _target,
      fov,
      camOv.punchInScale,
      camOv.punchInEase,
      t - scene.start,
      camOv.punchInAtMs / 1000,
      camOv.punchInFocus,
      focusCtx,
    );
    fov = punchRes.fov;
    punchInActiveScale = punchRes.activeScale;
    if (punchRes.hardSnap) {
      hardSnap = true;
    }
    if (punchRes.triggered) {
      punchSnapKey = `${scene.id}:${camOv.punchInEase}:${camOv.punchInScale.toFixed(2)}:${camOv.punchInAtMs}`;
    }
  }

  if (camOv) {
    const adj = applyCameraOverrideMotion(_pos, _target, fov, rollDeg, u, camOv);
    fov = adj.fov;
    rollDeg = adj.rollDeg;
  }

  _pos.x += shakeX;
  _pos.y += shakeY;

  const punchTag = punchInActiveScale > 1.001 ? ` · Punch ${punchInActiveScale.toFixed(2)}x` : '';
  const moveTag = activeMoveId !== 'auto' ? ` · ${CINEMATIC_MOVE_MAP[activeMoveId]?.name ?? activeMoveId}` : '';
  const eqReadout = `P(${_pos.x.toFixed(2)}, ${_pos.y.toFixed(2)}, ${_pos.z.toFixed(2)}) · FOV ${fov.toFixed(1)}° · Roll ${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°${moveTag}${punchTag}`;

  return {
    pos: _pos,
    target: _target,
    fov,
    rollRad: THREE.MathUtils.degToRad(rollDeg),
    scene,
    u,
    eqReadout,
    hardSnap,
    punchSnapKey,
    punchInActiveScale,
    activeMoveId,
  };
}

export function getBeatAtTime<T extends { start: number }>(beats: T[], t: number): T {
  return findBeatBinary(beats, t);
}

export function evaluateCameraForProject(
  project: {
    stageTheme: string;
    scenes: (SceneBeat & { cameraPreset?: string; beatEffect?: string })[];
  },
  t: number,
  overrides?: DirectorOverrides,
  activeBoxes?: THREE.Box3[],
  focusCtx?: CameraFocusContext,
): CameraEval {
  if (project.stageTheme === 'penicillin_lab') {
    return evaluateCamera(t, overrides, activeBoxes, focusCtx);
  }

  if (
    project.stageTheme === 'school_nilai_nol' ||
    project.stageTheme === 'marathon_421' ||
    project.stageTheme === 'superpower_time_4380' ||
    project.stageTheme === 'bank_robbery_queue' ||
    project.stageTheme === 'boxing_time_freeze' ||
    project.stageTheme === 'dentist_clinic_scared'
  ) {
    const scene = getBeatAtTime(project.scenes, t);
    const span = Math.max(0.01, scene.end - scene.start);
    const u = Math.max(0, Math.min(1, (t - scene.start) / span));
    const res =
      project.stageTheme === 'dentist_clinic_scared'
        ? evaluateDentistClinicCamera(scene, u, t)
        : project.stageTheme === 'boxing_time_freeze'
          ? evaluateBoxingTimeFreezeCamera(scene, u, t)
          : project.stageTheme === 'bank_robbery_queue'
            ? evaluateBankRobberyQueueCamera(scene, u, t)
            : project.stageTheme === 'superpower_time_4380'
              ? evaluateSuperpowerTime4380Camera(scene, u, t)
              : project.stageTheme === 'marathon_421'
                ? evaluateMarathon421Camera(scene, u, t)
                : evaluateSchoolNilaiNolCamera(scene, u, t);

    _pos.copy(res.pos);
    _target.copy(res.target);
    let fov = res.fov;
    let rollDeg = res.rollDeg;
    let hardSnap = res.hardSnap;

    const camOv: CameraSceneOverride | undefined = overrides
      ? getCameraOverride(overrides, scene.id)
      : undefined;

    let activeMoveId: CinematicMoveId = 'auto';
    if (camOv?.cinematicMove && camOv.cinematicMove.moveId !== 'auto') {
      const cmRes = applyCinematicMove(
        _pos,
        _target,
        fov,
        rollDeg,
        u,
        scene.id,
        camOv.cinematicMove,
        focusCtx,
      );
      fov = cmRes.fov;
      rollDeg = cmRes.rollDeg;
      if (cmRes.hardSnap) hardSnap = true;
      activeMoveId = cmRes.activeMoveId;
    }

    let punchSnapKey: string | undefined;
    let punchInActiveScale = 1;
    if (camOv && camOv.punchInScale > 1.001) {
      const punchRes = calculatePunchInTransform(
        _pos,
        _target,
        fov,
        camOv.punchInScale,
        camOv.punchInEase,
        t - scene.start,
        camOv.punchInAtMs / 1000,
        camOv.punchInFocus,
        focusCtx,
      );
      fov = punchRes.fov;
      punchInActiveScale = punchRes.activeScale;
      if (punchRes.hardSnap) hardSnap = true;
      if (punchRes.triggered) {
        punchSnapKey = `${scene.id}:${camOv.punchInEase}:${camOv.punchInScale.toFixed(2)}:${camOv.punchInAtMs}`;
      }
    }

    if (camOv) {
      const adj = applyCameraOverrideMotion(_pos, _target, fov, rollDeg, u, camOv);
      fov = adj.fov;
      rollDeg = adj.rollDeg;
    }

    const punchTag = punchInActiveScale > 1.001 ? ` · Punch ${punchInActiveScale.toFixed(2)}x` : '';
    const moveTag = activeMoveId !== 'auto' ? ` · ${CINEMATIC_MOVE_MAP[activeMoveId]?.name ?? activeMoveId}` : '';
    const eqReadout = `P(${_pos.x.toFixed(2)}, ${_pos.y.toFixed(2)}, ${_pos.z.toFixed(2)}) · FOV ${fov.toFixed(1)}° · Roll ${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°${moveTag}${punchTag}`;
    return {
      pos: _pos,
      target: _target,
      fov,
      rollRad: THREE.MathUtils.degToRad(rollDeg),
      scene,
      u,
      eqReadout,
      hardSnap,
      punchSnapKey,
      punchInActiveScale,
      activeMoveId,
    };
  }

  const scene = getBeatAtTime(project.scenes, t);
  const span = Math.max(0.01, scene.end - scene.start);
  const u = Math.max(0, Math.min(1, (t - scene.start) / span));
  const s = smootherstep(u);
  const eo = easeOutCubic(u);
  const wh = whipCurve(u);

  let fov = 45;
  let rollDeg = 0;
  let hardSnap = false;

  let shakeX = 0;
  let shakeY = 0;
  if (scene.impactAt !== undefined && t >= scene.impactAt) {
    const dt = t - scene.impactAt;
    if (dt < 0.55) {
      const env = Math.exp(-7.5 * dt);
      shakeX = env * Math.cos(52 * dt) * 0.045;
      shakeY = env * Math.sin(44 * dt) * 0.035;
    }
  }

  const preset = scene.cameraPreset ?? 'dutch_sweep';
  switch (preset) {
    case 'jump_punch_in': {
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.34 + 0.14 * lu, 1.62, 3.12 - 0.14 * lu);
        _target.set(-0.1, 1.24, -0.25);
        fov = 46;
        rollDeg = -0.8 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(-0.46 + 0.08 * lu, 1.52, 2.16 - 0.16 * lu);
        _target.set(-0.22, 1.38, -0.35);
        fov = 36;
        rollDeg = 2.4;
      }
      break;
    }
    case 'whip_pan_fast': {
      hardSnap = u < 0.25;
      _pos.set(-1.32 + 2.28 * wh, 1.66 + 0.08 * Math.sin(u * Math.PI), 2.86 - 0.24 * wh);
      _target.set(-0.45 + 0.65 * wh, 1.26, -0.25);
      fov = 45 + 5.5 * Math.sin(Math.min(1, u * 3.4) * Math.PI);
      rollDeg = 3.2 * (1 - wh) - 1.2 * wh;
      break;
    }
    case 'tight_over_shoulder': {
      _pos.set(-0.92 + 0.22 * s, 1.62 - 0.06 * s, 2.15 - 0.35 * s);
      _target.set(0.16, 1.28, -1.65);
      fov = 40 - 2 * s;
      rollDeg = -1.6 * s;
      break;
    }
    case 'top_down_insert': {
      _pos.set(0.28 - 0.42 * s, 2.75 - 0.35 * s, 1.35 - 0.22 * s);
      _target.set(0.0, 0.45, -0.15);
      fov = 42 - 3 * s;
      rollDeg = 2.2 * Math.sin(u * Math.PI);
      break;
    }
    case 'orbital_glide': {
      const theta = -0.55 + u * 1.15;
      const rad = 3.25 - 0.3 * Math.sin(u * Math.PI);
      _pos.set(Math.sin(theta) * rad * 0.72, 1.88 - 0.22 * s, 0.15 + Math.cos(theta) * rad);
      _target.set(-0.08, 1.16, -0.25);
      fov = 45 - 2 * s;
      rollDeg = 1.8 * Math.cos(u * Math.PI);
      break;
    }
    case 'dolly_zoom': {
      _pos.set(0.12 + 0.36 * s, 1.62 - 0.08 * s, 3.65 - 0.95 * eo);
      _target.set(-0.05 + 0.2 * s, 1.28 - 0.08 * s, -0.25);
      fov = 48 - 6 * eo;
      rollDeg = -2.0 * Math.sin(eo * Math.PI * 0.75);
      break;
    }
    case 'crane_rise': {
      _pos.set(0.35 - 0.45 * s, 1.02 + 1.25 * s, 3.35 - 0.35 * s);
      _target.set(0.0, 1.12 + 0.12 * s, -0.2);
      fov = 46 - 2 * Math.sin(s * Math.PI);
      rollDeg = 1.6 * Math.sin(s * Math.PI);
      break;
    }
    case 'pendulum_arc': {
      const swing = Math.sin((u - 0.5) * Math.PI);
      _pos.set(swing * 1.35, 1.72 + 0.12 * Math.cos(u * Math.PI), 2.95 - 0.18 * Math.abs(swing));
      _target.set(swing * 0.16, 1.18, -0.2);
      fov = 45;
      rollDeg = -2.2 * swing;
      break;
    }
    case 'reaction_closeup': {
      _pos.set(-0.46 + 0.24 * s, 1.56, 2.45 - 0.25 * s);
      _target.set(-0.36, 1.48, -0.68);
      fov = 41 - 1.5 * s;
      rollDeg = -1.6 * s;
      break;
    }
    case 'hero_low_angle': {
      _pos.set(-0.18 + 0.28 * s, 1.28 + 0.28 * s, 3.25 - 0.28 * s);
      _target.set(0.0, 1.35 + 0.05 * s, -0.22);
      fov = 46 - 3 * s;
      rollDeg = 2.0 * s;
      break;
    }
    case 'dutch_sweep':
    default: {
      const theta = 0.26 - 0.36 * s;
      const r = 3.55 - 0.72 * s;
      _pos.set(Math.sin(theta) * r - 0.12, 1.85 - 0.28 * s, Math.cos(theta) * r);
      _target.set(-0.22, 1.28 - 0.08 * s, -0.35);
      fov = 46 - 4 * s;
      rollDeg = 1.8 * Math.sin(u * Math.PI);
      break;
    }
  }

  const camTarget = (scene as { cameraTarget?: string }).cameraTarget;
  if (camTarget === 'bg_lifter') {
    // Tight hero frame on the back-row Olympic barbell lifter (-0.02, 0.88, -2.28) + neighboring lat_pulldown
    _pos.set(0.46 - 0.22 * s, 1.38 - 0.04 * s, -0.38 - 0.22 * s);
    _target.set(-0.08, 0.90, -2.30);
    fov = 41 - 2.0 * s;
    rollDeg = -1.2 * Math.sin(u * Math.PI);
  } else if (camTarget === 'bg_runner') {
    // Dynamic 3/4 cardio frame on the back-row treadmill runner (1.12, 0.96, -2.44) + elliptical beside
    _pos.set(1.62 - 0.36 * s, 1.44, -0.55 - 0.24 * s);
    _target.set(1.22, 0.94, -2.44);
    fov = 42 - 2.0 * s;
    rollDeg = 1.4 * s;
  } else if (camTarget === 'bg_fountain') {
    // Inside Taman Kota park plaza: frames Ibu Air Mancur ([-7.45, 0.045, -6.4]) + cobblestone Fountain ([-9.6, 0.045, -7.1])
    _pos.set(-5.25 + 0.15 * s, 1.42, -5.95 - 0.18 * s);
    _target.set(-8.25, 0.95, -6.68);
    fov = 47 - 2.0 * s;
    rollDeg = -1.2 * Math.sin(u * Math.PI);
  } else if (camTarget === 'bg_bread') {
    // Bakery Pavement Terrace across road: frames Bread Guy ([3.75, 0.04, -3.1]) + awning & bistro umbrella behind
    _pos.set(1.35 + 0.1 * s, 1.38, -2.65 - 0.15 * s);
    _target.set(3.95, 1.0, -3.08);
    fov = 42 - 2.0 * s;
    rollDeg = 1.4 * s;
  } else if (camTarget === 'bg_mayor') {
    // City Hall ("BALAI KOTA") granite steps: frames Mayor ([4.95, 0.05, -8.2]) + white columns & sign
    _pos.set(2.75 + 0.12 * s, 1.35, -6.55 - 0.2 * s);
    _target.set(5.15, 1.15, -8.2);
    fov = 44 - 2.0 * s;
    rollDeg = -1.1 * s;
  } else if (camTarget === 'bg_lookup') {
    // Dramatic low-angle upward shot of sidewalk citizen staring UP at twilight sky ([-3.15, 0.04, -1.35])
    _pos.set(-1.75 + 0.16 * s, 0.72 + 0.08 * s, 0.28 - 0.18 * s);
    _target.set(-3.15, 1.52 + 0.28 * s, -1.38);
    fov = 44 - 2.0 * s;
    rollDeg = -2.2 + 1.0 * s;
  } else if (camTarget === 'bg_stare_face') {
    // Scene 4 ("atau wajah orang lain,"): tight profile/3-4 shot of two citizens caught staring face-to-face!
    _pos.set(-0.65 + 0.16 * s, 1.26, -1.12 - 0.1 * s);
    _target.set(-3.45, 1.04, -1.18);
    fov = 48 - 2.0 * s;
    rollDeg = -1.6 + 0.8 * s;
  } else if (camTarget === 'bg_powerbox') {
    // Scene 10: Charred, blown-open, smoking City Shock Control Box beside Left Sidewalk ([-5.55, 0.04, -1.85])
    _pos.set(-3.45 + 0.2 * s, 1.32, 0.15 - 0.18 * s);
    _target.set(-5.48, 0.96, -1.82);
    fov = 43 - 2.0 * s;
    rollDeg = -1.2 * Math.sin(u * Math.PI);
  } else if (camTarget === 'bg_chat_a') {
    // Scene 11: Face-to-face normal conversation on Foreground Left Sidewalk ([-3.6, 0.04, 0.72..1.68])
    _pos.set(-0.35 + 0.18 * s, 1.38, 1.24 - 0.14 * s);
    _target.set(-3.6, 0.96, 1.2);
    fov = 50 - 1.5 * s;
    rollDeg = 0.8 * Math.sin(u * Math.PI);
  } else if (camTarget === 'bg_chat_b') {
    // Scene 15: Different pair chatting casually beside Right Bakery Bistro Umbrella Terrace ([4.12,-2.05] & [4.78,-1.08])
    _pos.set(1.75 + 0.14 * s, 1.56, -0.35 - 0.18 * s);
    _target.set(4.45, 0.96, -1.56);
    fov = 50 - 1.5 * s;
    rollDeg = -1.0 * Math.sin(u * Math.PI);
  } else if (camTarget === 'space_earth') {
    // Scene 21: Planet Earth in outer space ("ditonton seluruh dunia") with glowing broadcast rings & satellites
    _pos.set(0.24 - 0.32 * s, 1.32 + 0.08 * s, 7.15 - 0.65 * eo);
    _target.set(0.0, 1.05, 0.0);
    fov = 48 - 2.0 * eo;
    rollDeg = 1.8 * Math.sin(u * Math.PI);
  } else if (camTarget === 'bg_shock') {
    // Diagonal crosswalk shot: frames electrocuted victim ([-0.22, 0, 0.4]) AND startled left-sidewalk crowd turning toward him
    _pos.set(1.65 - 0.25 * s, 1.58, 3.65 - 0.25 * s);
    _target.set(-0.65, 1.02, -0.45);
    fov = 50 - 2.0 * s;
    rollDeg = 3.0 - 1.5 * Math.sin(u * Math.PI);
  } else if (camTarget === 'side_tracking') {
    // Smooth lateral tracking dolly right beside Bima along the rotated Z-axis crosswalk/boulevard
    const cx = focusCtx?.chestPos?.x ?? 0.0;
    const cz = focusCtx?.chestPos?.z ?? 0.4;
    if (preset === 'hero_low_angle') {
      _pos.set(cx + 0.48 - 0.16 * s, 1.04 + 0.08 * s, cz + 2.45 - 0.2 * s);
      _target.set(cx, 1.04, cz);
      fov = 44 - 1.5 * s;
      rollDeg = 1.6 * s;
    } else {
      _pos.set(cx - 0.55 + 0.25 * s, 1.42, cz + 2.75);
      _target.set(cx + 0.12, 1.02, cz);
      fov = 45;
      rollDeg = -1.2 * Math.sin(u * Math.PI);
    }
  } else if (camTarget === 'cctv_bima') {
    // Scene 19: High building-rooftop over-the-CCTV shot recording the BACK of Bima walking away down -Z (no trees!)
    const cx = focusCtx?.chestPos?.x ?? -1.15;
    const cz = focusCtx?.chestPos?.z ?? -2.2;
    _pos.set(-6.55 + 0.04 * s, 5.25 - 0.04 * s, 2.55);
    _target.set(cx, 0.96, Math.min(-1.0, cz));
    fov = 46 - 1.5 * s;
    rollDeg = -1.4;
  } else if (camTarget === 'living_room_tv') {
    // Cozy indoor living room: single loveseat viewer on left AND full TV screen on right cleanly inside 9:16 frame
    if (preset === 'hero_low_angle') {
      _pos.set(-0.12 + 0.12 * s, 1.44 + 0.08 * s, 3.88 - 0.2 * s);
      _target.set(-0.12, 0.88, -0.95);
      fov = 51 - 1.5 * s;
      rollDeg = 0.5 * s;
    } else {
      _pos.set(-0.16 + 0.14 * s, 1.56 - 0.08 * s, 3.92 - 0.22 * s);
      _target.set(-0.12, 0.88, -0.95);
      fov = 51 - 1.5 * Math.sin(s * Math.PI);
      rollDeg = 0.4 * Math.sin(u * Math.PI);
    }
  } else if (camTarget === 'bg_tv') {
    // Fallback street TV push (kept inside enclosed city plaza)
    _pos.set(-0.35 + 0.55 * s, 1.45 + 0.28 * s, 1.05 - 0.3 * s);
    _target.set(0.12, 1.55, -2.65);
    fov = 47 - 2.5 * s;
    rollDeg = 1.2 * Math.sin(u * Math.PI);
  } else if (camTarget === 'bg_row') {
    if (project.stageTheme === 'city_street') {
      if (scene.id === 1) {
        // Scene 1 Front-Facing Boulevard Establishing Shot: flanking buildings Left & Right, walking citizens on both sidewalks, starry sky!
        _pos.set(0.0, 2.85 - 0.5 * s, 11.2 - 2.6 * s);
        _target.set(0.0, 1.85, -16.0);
        fov = 58 - 3.0 * s;
        rollDeg = 0;
      } else if (preset === 'crane_rise') {
        _pos.set(0.45 - 0.75 * s, 1.25 + 1.35 * s, 5.6 - 0.9 * s);
        _target.set(0.0, 1.18, -7.5);
        fov = 52 - 2.0 * s;
        rollDeg = 1.0 * Math.sin(s * Math.PI);
      } else if (preset === 'pendulum_arc') {
        const swing = Math.sin((u - 0.5) * Math.PI);
        _pos.set(swing * 1.15, 1.72, 4.8 - 0.3 * Math.abs(swing));
        _target.set(0.0, 1.08, -5.5);
        fov = 50;
        rollDeg = -1.4 * swing;
      } else {
        // Mid-avenue Dutch sweep across both sidewalks and park entrance
        _pos.set(0.75 - 1.25 * s, 1.82, 4.4 - 0.45 * s);
        _target.set(-0.25, 1.15, -6.5);
        fov = 51 - 2.0 * Math.sin(s * Math.PI);
        rollDeg = 1.2 * Math.sin(u * Math.PI);
      }
    } else {
      const sweep = (s - 0.5) * 1.45;
      _pos.set(sweep * 0.65, 1.58, 0.85 - 0.22 * s);
      _target.set(sweep * 0.95, 0.92, -2.25);
      fov = 50 - 2.0 * Math.sin(s * Math.PI);
      rollDeg = 1.0 * Math.sin(u * Math.PI);
    }
  } else if (camTarget === 'ep3_press_low') {
    // Scene 01: Low-angle MCU waist-high looking up at Klien pressing barbell overhead, dolly-in 100% -> 112%
    _pos.set(0.58 + 0.06 * s, 0.86 + 0.06 * s, 2.38 - 0.34 * s);
    _target.set(0.56, 1.24 + 0.16 * s, 0.08);
    fov = 44 - 3.5 * s;
    rollDeg = -1.2 * s;
  } else if (camTarget === 'ep3_wide_squat') {
    // Scene 02: Wide eye-level 3/4 orbit 15° from front-right (Trainer LEFT, Klien RIGHT + back gym)
    const theta = 0.26 - 0.26 * s;
    const r = 3.72 - 0.18 * s;
    _pos.set(Math.sin(theta) * r + 0.05, 1.42, Math.cos(theta) * r);
    _target.set(0.02, 1.08, -0.25);
    fov = 49 - 1.5 * s;
    rollDeg = 0.6 * Math.sin(u * Math.PI);
  } else if (camTarget === 'ep3_ecu_bicep') {
    // Scene 03: Sub-A (u<0.5) ECU flexing arm/bicep -> Sub-B (u>=0.5) fast tilt-up to sweating chest & face
    if (u < 0.5) {
      const lu = smootherstep(u / 0.5);
      _pos.set(0.96 - 0.08 * lu, 0.98, 1.38 - 0.12 * lu);
      _target.set(0.64, 0.98, 0.12);
      fov = 34 - 2.0 * lu;
      rollDeg = -1.8 * lu;
    } else {
      const lu = smootherstep((u - 0.5) / 0.5);
      _pos.set(0.88 - 0.18 * lu, 1.02 + 0.32 * lu, 1.32 + 0.42 * lu);
      _target.set(0.58, 1.02 + 0.34 * lu, 0.12);
      fov = 34 + 5.0 * lu;
      rollDeg = -1.8 * (1 - lu);
    }
  } else if (camTarget === 'ep3_profile_pant') {
    // Scene 04: Clean unobstructed 90° side profile MCU panting with gentle handheld shake (no steel poles!)
    const hhX = Math.sin(t * 9.5) * 0.018;
    const hhY = Math.cos(t * 7.8) * 0.015;
    _pos.set(1.88 + hhX, 1.22 + hhY, 0.44 - 0.14 * s);
    _target.set(0.58, 1.16, 0.12);
    fov = 40 - 1.5 * s;
    rollDeg = Math.sin(t * 6.5) * 0.9;
  } else if (camTarget === 'ep3_final_rep') {
    // Scene 05: Low-angle wide framing Trainer LEFT cheering + Klien RIGHT locking final rep & drop
    _pos.set(-0.08 + 0.14 * s, 0.88 + 0.12 * s, 3.38 - 0.24 * s);
    _target.set(0.08, 1.18 + 0.08 * s, 0.02);
    fov = 48 - 2.0 * s;
    rollDeg = 1.2 * Math.sin(u * Math.PI);
  } else if (camTarget === 'ep3_trainer_cu') {
    // Scene 06: Smooth close-up centered cleanly on Trainer's FACE/EYES (never zooming up into cap!)
    _pos.set(-0.56 - 0.04 * eo, 1.22, 2.12 - 0.48 * eo);
    _target.set(-0.62, 1.20, 0.18);
    fov = 40 - 4.0 * eo;
    rollDeg = -0.8 * eo;
  } else if (camTarget === 'ep3_trainer_pov') {
    // Scene 07: Intense tight close-up on Klien's super-serious face (no golden aura clutter)
    _pos.set(0.30 + 0.18 * s, 1.24, 1.72 - 0.34 * s);
    _target.set(0.58, 1.24, 0.08);
    fov = 38 - 4.5 * s;
    rollDeg = 0.8 * s;
  } else if (camTarget === 'ep3_pushup_crane') {
    // Scene 08: Low side-3/4 floor angle clearly showing Klien's full push-up silhouette on open floor + amazed extras behind
    _pos.set(0.68 - 0.36 * s, 0.82 + 0.34 * s, 2.58 + 0.24 * s);
    _target.set(-0.08, 0.44, -0.32);
    fov = 48 - 1.0 * s;
    rollDeg = -0.6 * s;
  } else if (camTarget === 'ep3_bubble_supp') {
    // Scene 09 (Angle 1): Front-left 3/4 across white-skinned Trainer up to compact Supplement Bubble
    _pos.set(-0.88 + 0.18 * s, 1.44 + 0.14 * s, 2.74 - 0.26 * s);
    _target.set(-0.18 + 0.26 * s, 1.54 + 0.18 * s, 0.24);
    fov = 45 - 2.5 * s;
    rollDeg = 0.8 * s;
  } else if (camTarget === 'ep3_bubble_diet') {
    // Scene 10 (Angle 2): Distinct right-side diagonal framing compact Diet Meal Plate Bubble cleanly
    _pos.set(1.08 - 0.16 * s, 1.74, 1.88 - 0.20 * s);
    _target.set(-0.24, 1.84, 0.36);
    fov = 40 - 2.5 * s;
    rollDeg = -0.7 * Math.sin(u * Math.PI);
  } else if (camTarget === 'ep3_bubble_super') {
    // Scene 11 (Angle 3): Low dramatic diagonal upward push-in on compact Super-Barbell Bubble -> wide thumbs-up
    if (u < 0.55) {
      const lu = smootherstep(u / 0.55);
      _pos.set(-0.52 + 0.26 * lu, 1.40 + 0.18 * lu, 1.92 - 0.24 * lu);
      _target.set(0.22, 1.86, 0.36);
      fov = 40 - 2.5 * lu;
      rollDeg = 1.2 * Math.sin(lu * Math.PI);
    } else {
      const lu = smootherstep((u - 0.55) / 0.45);
      _pos.set(-0.12 + 0.12 * lu, 1.46 - 0.12 * lu, 2.15 + 1.48 * lu);
      _target.set(0.02, 1.42 - 0.32 * lu, -0.08);
      fov = 42 + 8.0 * lu;
      rollDeg = 0;
    }
  } else if (camTarget === 'ep3_bench_track') {
    // Scene 12: Warm medium 2-shot framing Trainer standing right beside Klien patting his shoulder
    _pos.set(0.32 + 0.16 * s, 1.24, 2.86 - 0.24 * s);
    _target.set(0.42, 1.06, 0.24);
    fov = 45 - 1.5 * s;
    rollDeg = -0.5 * s;
  } else if (camTarget === 'ep3_ots_clipboard') {
    // Scene 13: Clean unobstructed OTS behind Trainer's right shoulder looking squarely at white clipboard paper!
    _pos.set(0.48 - 0.16 * s, 1.38 - 0.04 * s, 1.26 - 0.18 * s);
    _target.set(-0.62, 1.12, 0.16);
    fov = 41 - 3.0 * s;
    rollDeg = -0.8 * s;
  } else if (camTarget === 'ep3_bubble_water') {
    // Scene 14: Clean 3/4 front-right close-up showing Klien's mouth & full side profile of clear water bottle pouring in
    _pos.set(1.54 - 0.14 * s, 1.20, 1.56 - 0.16 * s);
    _target.set(0.76, 1.12, 0.28);
    fov = 40 - 2.0 * s;
    rollDeg = 0.5 * Math.sin(u * Math.PI);
  } else if (camTarget === 'ep3_bubble_shaker') {
    // Scene 15: Different front-left 3/4 high angle framing Klien drinking the "P" protein tumbler!
    _pos.set(-0.34 + 0.18 * s, 1.34, 1.88 - 0.22 * s);
    _target.set(0.76, 1.10, 0.28);
    fov = 40 - 3.0 * s;
    rollDeg = -1.0 * eo;
  } else if (camTarget === 'ep3_whip_pivot') {
    // Scene 16: Pulled back wider (not too close!) clearly showing Trainer stopping writing & slowly turning
    _pos.set(-0.22 + 0.34 * s, 1.24, 3.68 - 0.18 * s);
    _target.set(0.08, 1.08, 0.24);
    fov = 50;
    rollDeg = 5.0 * s;
  } else if (camTarget === 'ep3_trainer_jaw') {
    // Scene 17 (User loved this shot!): Trainer front ECU jaw-drop + falling clipboard + shocked E4 behind
    _pos.set(-0.62, 1.32, 1.92 - 0.52 * eo);
    _target.set(-0.62, 1.28, 0.18);
    fov = 40 - 6.0 * eo;
    rollDeg = -2.2 * eo;
  } else if (camTarget === 'ep3_soda_caught') {
    // Scene 18: TWIST dramatic red spotlight on Klien caught chugging 2L soda pouring into his mouth
    _pos.set(0.76, 1.18, 2.26 - 0.44 * eo);
    _target.set(0.76, 1.10, 0.28);
    fov = 43 - 4.5 * eo;
    rollDeg = 1.8 * eo;
  } else if (camTarget === 'ep3_soda_orbit') {
    // Scene 19: 90° orbit from left around to front on wild ragdoll 2L soda chugging
    const theta = -1.22 + 1.28 * s;
    const r = 2.38 - 0.42 * s;
    _pos.set(0.76 + Math.sin(theta) * r, 1.18, 0.28 + Math.cos(theta) * r);
    _target.set(0.76, 1.08, 0.28);
    fov = 43 - 2.5 * s;
    rollDeg = -1.6 * Math.sin(u * Math.PI);
  } else if (camTarget === 'ep3_soda_2l') {
    // Scene 20: Different unobstructed front-right angle on Klien still chugging showing "2 LITER" bottle label!
    _pos.set(1.62 - 0.18 * s, 1.14, 1.82 + 0.26 * s);
    _target.set(0.76, 1.12, 0.28);
    fov = 41 + 2.5 * s;
    rollDeg = -1.0 * s;
  } else if (camTarget === 'ep3_panic_trainer') {
    // Scene 21: Dutch angle -10° + frantic handheld shake + fast dolly-in on green-pale panicked Trainer
    const hhX = Math.sin(t * 24) * 0.032;
    const hhY = Math.cos(t * 21) * 0.028;
    _pos.set(-0.62 + hhX, 1.32 + hhY, 2.15 - 0.58 * eo);
    _target.set(-0.62, 1.30, 0.18);
    fov = 42 - 5.0 * eo;
    rollDeg = -9.5 + Math.sin(t * 16) * 2.2;
  } else if (camTarget === 'ep3_bubble_stomach') {
    // Scene 22: Clean medium shot on pale-green bloated Klien clutching stomach (normal background!)
    _pos.set(0.68 + Math.sin(t * 11) * 0.02, 1.12, 2.22 - 0.24 * s);
    _target.set(0.62, 1.02, 0.18);
    fov = 43 - 2.0 * s;
    rollDeg = -6.0 + Math.sin(t * 8) * 1.2;
  } else if (camTarget === 'ep3_bubble_sugar') {
    // Scene 23: Clean side-3/4 shot showing Klien hunched vomiting green stream into bucket + sugar cubes behind
    _pos.set(1.64 - 0.20 * s, 1.08, 1.52 - 0.16 * s);
    _target.set(0.18, 0.66, 0.34);
    fov = 45 - 1.5 * s;
    rollDeg = -2.2 * s;
  } else if (camTarget === 'ep3_bottle_floor') {
    // Scene 24: Sub-A ground ECU on clean open-floor 2L bottle (0.12, 0.26, 0.82) -> Sub-B tilt-up to calm Klien
    if (u < 0.5) {
      const lu = smootherstep(u / 0.5);
      _pos.set(0.08, 0.34, 1.92 - 0.18 * lu);
      _target.set(0.12, 0.28, 0.82);
      fov = 39;
      rollDeg = 0;
    } else {
      const lu = smootherstep((u - 0.5) / 0.5);
      _pos.set(0.08 + 0.22 * lu, 0.34 + 0.90 * lu, 1.74 + 0.88 * lu);
      _target.set(0.12 + 0.24 * lu, 0.28 + 0.88 * lu, 0.82 - 0.48 * lu);
      fov = 39 + 7.0 * lu;
      rollDeg = 0;
    }
  } else if (camTarget === 'ep3_refreshed') {
    // Scene 25: Sub-A MCU refreshed grinning Klien -> Sub-B zoomed-out wide showing Klien + Trainer + shocked extras!
    if (u < 0.5) {
      const lu = smootherstep(u / 0.5);
      _pos.set(0.58, 1.32, 1.92 - 0.20 * lu);
      _target.set(0.58, 1.26, 0.12);
      fov = 40 - 2.5 * lu;
      rollDeg = -0.8 * lu;
    } else {
      const lu = smootherstep((u - 0.5) / 0.5);
      _pos.set(0.58 - 0.58 * lu, 1.32 + 0.14 * lu, 1.72 + 2.25 * lu);
      _target.set(0.58 - 0.52 * lu, 1.26 - 0.16 * lu, 0.12 - 0.55 * lu);
      fov = 38 + 14.0 * lu;
      rollDeg = 0;
    }
  } else if (camTarget === 'ep3_finale') {
    // Scene 26: Zoomed-out wide orbit clearly showing rapid barbell press, wobbly fire aura, Trainer & shocked extras!
    const theta = 0.26 - 0.32 * s;
    const r = 4.65 - 0.22 * s;
    _pos.set(Math.sin(theta) * r + 0.05, 1.54 + 0.10 * s, Math.cos(theta) * r);
    _target.set(0.04, 1.18 + 0.06 * s, -0.45);
    fov = 54 - 1.5 * s;
    rollDeg = 1.6 * Math.sin(u * Math.PI);
  } else if (camTarget === 'secondary' && activeBoxes && activeBoxes.length > 0) {
    activeBoxes[0].getCenter(_secCenter);
    const isInCorridor = _secCenter.z < -1.8;
    if (isInCorridor) {
      // Episode 1 outer hallway stalker behind glass door (z ≈ -2.95)
      _target.set(_secCenter.x * 0.85, Math.max(1.08, _secCenter.y + 0.14), _secCenter.z);
      if (preset === 'jump_punch_in') {
        if (u < 0.45) {
          const lu = smootherstep(u / 0.45);
          _pos.set(-0.32 + 0.22 * lu, 1.58, 0.28 - 0.2 * lu);
          fov = 44;
          rollDeg = -1.0 * lu;
        } else {
          const lu = (u - 0.45) / 0.55;
          hardSnap = true;
          _pos.set(-0.18 + 0.18 * lu, 1.54, -0.68 - 0.28 * lu);
          fov = 35;
          rollDeg = 2.2;
        }
      } else if (preset === 'whip_pan_fast') {
        hardSnap = u < 0.25;
        _pos.set(-0.85 + 1.65 * wh, 1.56, -0.35 - 0.25 * wh);
        fov = 43 + 4 * Math.sin(Math.min(1, u * 3.4) * Math.PI);
        rollDeg = -2.4 * wh;
      } else if (preset === 'tight_over_shoulder') {
        _pos.set(-0.52 + 0.24 * s, 1.56, 0.48 - 0.28 * s);
        _target.set(_secCenter.x * 0.85, Math.max(1.1, _secCenter.y + 0.14), _secCenter.z);
        fov = 39 - 2 * s;
        rollDeg = -1.4 * s;
      } else if (preset === 'top_down_insert') {
        _pos.set(0.18 - 0.28 * s, 2.24 - 0.24 * s, -0.82 - 0.25 * s);
        fov = 41 - 2.5 * s;
        rollDeg = 1.6 * Math.sin(u * Math.PI);
      } else if (preset === 'reaction_closeup') {
        _pos.set(-0.2 + 0.34 * s, 1.52, -0.45 - 0.45 * s);
        fov = 37 - 2.5 * s;
        rollDeg = -1.4 * s;
      } else if (preset === 'dolly_zoom') {
        _pos.set(0.12 - 0.18 * s, 1.56 - 0.06 * s, 0.25 - 0.85 * eo);
        fov = 44 - 5 * eo;
        rollDeg = 1.6 * Math.sin(eo * Math.PI * 0.75);
      } else {
        _pos.set(-0.38 + 0.58 * s, 1.52, 0.1 - 0.35 * s);
        fov = 42 - 2 * s;
        rollDeg = 1.2 * Math.sin(u * Math.PI);
      }
    } else {
      // Secondary actor inside the main gym room — always shoot from +Z front/3/4 showing face, body & center mat context
      const aimX = THREE.MathUtils.clamp(_secCenter.x * 0.52, -0.8, 0.8);
      const aimY = Math.max(0.84, _secCenter.y + 0.04);
      const aimZ = _secCenter.z * 0.65 - 0.12;
      _target.set(aimX, aimY, aimZ);

      if (preset === 'jump_punch_in') {
        if (u < 0.45) {
          const lu = smootherstep(u / 0.45);
          _pos.set(_secCenter.x * 0.35 - 0.38 + 0.22 * lu, 1.48, _secCenter.z + 2.75 - 0.18 * lu);
          fov = 45;
          rollDeg = -0.8 * lu;
        } else {
          const lu = (u - 0.45) / 0.55;
          hardSnap = true;
          _pos.set(_secCenter.x * 0.45 - 0.18 + 0.14 * lu, 1.42, _secCenter.z + 2.15 - 0.15 * lu);
          _target.set(_secCenter.x * 0.78, Math.max(1.06, _secCenter.y + 0.12), _secCenter.z);
          fov = 40;
          rollDeg = 1.6;
        }
      } else if (preset === 'reaction_closeup') {
        _pos.set(_secCenter.x * 0.45 - 0.28 + 0.32 * s, 1.44, _secCenter.z + 2.35 - 0.2 * s);
        _target.set(_secCenter.x * 0.75, Math.max(1.02, _secCenter.y + 0.1), _secCenter.z * 0.9);
        fov = 41 - 1.5 * s;
        rollDeg = -1.2 * s;
      } else if (preset === 'tight_over_shoulder') {
        const sideSign = _secCenter.x >= 0 ? 1 : -1;
        _pos.set(_secCenter.x + sideSign * 0.55, 1.48, Math.max(1.45, _secCenter.z + 2.25));
        _target.set(0.0, 0.72, -0.1);
        fov = 44 - 2 * s;
        rollDeg = -1.2 * sideSign * s;
      } else {
        _pos.set(_secCenter.x * 0.35 - 0.35 + 0.55 * s, 1.54, Math.max(1.85, _secCenter.z + 2.65 - 0.25 * s));
        fov = 44 - 2 * s;
        rollDeg = 1.0 * Math.sin(u * Math.PI);
      }
    }
  } else if (focusCtx?.chestPos) {
    const chest = focusCtx.chestPos;
    if (chest.y < 0.65) {
      // Elevated 3/4 lateral camera so horizontal log_roll / pack_mat shows full silhouette + back-row gym context (never head-on sphere)
      const sideSign = _pos.x < -0.12 ? -1 : 1;
      _pos.x = sideSign * Math.max(1.62, Math.abs(_pos.x));
      _pos.y = Math.max(_pos.y, 1.72);
      _pos.z = Math.max(_pos.z, chest.z + 2.45);
      _target.set(
        THREE.MathUtils.clamp(chest.x * 0.65, -0.78, 0.78),
        THREE.MathUtils.clamp(chest.y + 0.18, 0.44, 0.68),
        THREE.MathUtils.clamp(chest.z * 0.65 - 0.18, -0.55, 0.35),
      );
      fov = Math.max(fov, 46);
    } else if (project.stageTheme === 'city_street') {
      if (scene.id === 9) {
        // Scene 9: Diagonal 3/4 street angle past Bima in foreground-left showing zombie crowd walking on sidewalks behind him
        const swing = Math.sin((u - 0.5) * Math.PI);
        _pos.set(-2.02 + swing * 0.36, 1.44, 3.05);
        _target.set(0.15, 1.04, -2.25);
        fov = 50;
        rollDeg = -1.2 * swing;
      } else {
        // Anchor street character shots cleanly to Bima's chest/head along the Z-axis boulevard
        _target.set(
          THREE.MathUtils.lerp(_target.x, chest.x, 0.9),
          THREE.MathUtils.lerp(_target.y, chest.y + 0.1, 0.8),
          THREE.MathUtils.lerp(_target.z, chest.z, 0.85),
        );
        _pos.x = THREE.MathUtils.lerp(_pos.x, chest.x + (_pos.x - _target.x) * 0.35, 0.55);
        _pos.z = Math.max(_pos.z, chest.z + (scene.beatEffect === 'lightning' ? 3.25 : 2.35));
        if (scene.beatEffect === 'lightning') {
          _target.y = Math.max(_target.y, 1.38);
          fov = Math.max(fov, 48);
        }
      }
    } else if (
      project.stageTheme === 'gym' &&
      (preset === 'reaction_closeup' || preset === 'jump_punch_in' || preset === 'dolly_zoom')
    ) {
      _target.set(
        THREE.MathUtils.lerp(_target.x, chest.x, 0.85),
        THREE.MathUtils.lerp(_target.y, chest.y + 0.12, 0.7),
        THREE.MathUtils.lerp(_target.z, chest.z, 0.75),
      );
      _pos.z = Math.max(_pos.z, chest.z + 2.15);
    }
  }

  const camOv: CameraSceneOverride | undefined = overrides
    ? getCameraOverride(overrides, scene.id)
    : undefined;

  const hasManualCam = hasManualCameraEdit(camOv);
  const hasCinemaMove = Boolean(camOv?.cinematicMove && camOv.cinematicMove.moveId !== 'auto');
  const hasPunchIn = Boolean(camOv && camOv.punchInScale > 1.001);

  let activeMoveId: CinematicMoveId = 'auto';
  if (hasCinemaMove && camOv?.cinematicMove) {
    const cmRes = applyCinematicMove(
      _pos,
      _target,
      fov,
      rollDeg,
      u,
      scene.id,
      camOv.cinematicMove,
      focusCtx,
    );
    fov = cmRes.fov;
    rollDeg = cmRes.rollDeg;
    if (cmRes.hardSnap) hardSnap = true;
    activeMoveId = cmRes.activeMoveId;
  }

  if (activeBoxes && activeBoxes.length > 0 && !hasManualCam && !hasCinemaMove && !hasPunchIn) {
    const clamped = clampCameraToSafeBoxes(
      _pos,
      _target,
      fov,
      9 / 16,
      activeBoxes,
      project.stageTheme !== 'city_street',
    );
    fov = clamped.fov;
  }

  let punchSnapKey: string | undefined;
  let punchInActiveScale = 1;
  if (camOv && hasPunchIn) {
    const punchRes = calculatePunchInTransform(
      _pos,
      _target,
      fov,
      camOv.punchInScale,
      camOv.punchInEase,
      t - scene.start,
      camOv.punchInAtMs / 1000,
      camOv.punchInFocus,
      focusCtx,
    );
    fov = punchRes.fov;
    punchInActiveScale = punchRes.activeScale;
    if (punchRes.hardSnap) {
      hardSnap = true;
    }
    if (punchRes.triggered) {
      punchSnapKey = `${scene.id}:${camOv.punchInEase}:${camOv.punchInScale.toFixed(2)}:${camOv.punchInAtMs}`;
    }
  }

  if (camOv) {
    const adj = applyCameraOverrideMotion(_pos, _target, fov, rollDeg, u, camOv);
    fov = adj.fov;
    rollDeg = adj.rollDeg;
  }

  _pos.x += shakeX;
  _pos.y += shakeY;

  const punchTag = punchInActiveScale > 1.001 ? ` · Punch ${punchInActiveScale.toFixed(2)}x` : '';
  const moveTag = activeMoveId !== 'auto' ? ` · ${CINEMATIC_MOVE_MAP[activeMoveId]?.name ?? activeMoveId}` : '';
  const eqReadout = `P(${_pos.x.toFixed(2)}, ${_pos.y.toFixed(2)}, ${_pos.z.toFixed(2)}) · FOV ${fov.toFixed(1)}° · Roll ${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°${moveTag}${punchTag}`;

  return {
    pos: _pos,
    target: _target,
    fov,
    rollRad: THREE.MathUtils.degToRad(rollDeg),
    scene,
    u,
    eqReadout,
    hardSnap,
    punchSnapKey,
    punchInActiveScale,
    activeMoveId,
  };
}
