import * as THREE from 'three';
import type {
  ActorClipItem,
  ActorKeyframe,
  CharacterPosePreset,
  KeyframeEasingId,
  MotionClipId,
  MotionStyleId,
} from '../story/directorStore';
import {
  createLocomotionPoseOutput,
  evaluateGroundedLocomotion,
  type LocomotionPoseOutput,
} from './locomotionEngine';

// ─────────────────────────────────────────────────────────────────────────────
// 1. Anime Easing Curves (Anticipation -> Explosive Snap -> Calibrated Overshoot)
// ─────────────────────────────────────────────────────────────────────────────

export const KEYFRAME_EASING_OPTIONS: Array<{
  id: KeyframeEasingId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'anime_snap', label: 'Anime Snap (Overshoot)', shortLabel: 'Snap' },
  { id: 'anticipate_overshoot', label: 'Anticipate + Overshoot', shortLabel: 'Antic.' },
  { id: 'ease_in_out', label: 'Smooth Ease In/Out', shortLabel: 'Smooth' },
  { id: 'linear', label: 'Linear Constant', shortLabel: 'Linear' },
  { id: 'hold', label: 'Stepped Hold (Instant)', shortLabel: 'Hold' },
];

export function evalAnimeEasing(u: number, easing: KeyframeEasingId): number {
  const x = Math.max(0, Math.min(1, u));
  switch (easing) {
    case 'hold':
      return x >= 0.999 ? 1 : 0;
    case 'linear':
      return x;
    case 'ease_in_out':
      return x * x * (3 - 2 * x);
    case 'anime_snap': {
      // Fast anime snappiness: quick launch -> slight overshoot -> crisp settle
      const c1 = 1.95;
      const c3 = c1 + 1;
      const t = x - 1;
      return 1 + c3 * t * t * t + c1 * t * t;
    }
    case 'anticipate_overshoot': {
      // Pull back briefly (anticipation), explode across middle, overshoot & settle
      const c1 = 1.85;
      const c2 = c1 * 1.48;
      return x < 0.5
        ? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2
        : (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2;
    }
    default:
      return x * x * (3 - 2 * x);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Rig Pose Snapshot & Second-Order Anime Spring Dynamics Filter
// ─────────────────────────────────────────────────────────────────────────────

export const RIG_DOF_COUNT = 27;

/**
 * Compact flat float buffer capturing the 27 animated degrees of freedom of a Stickman3DRig:
 *  0..2: hipPos (x, y, z)
 *  3..5: hipRot (x, y, z)
 *  6..8: torsoRot (x, y, z)
 *  9..11: neckRot (x, y, z)
 * 12..14: headRot (x, y, z)
 * 15..17: lArmUpper (x, y, z)
 * 18:     lArmLowerX
 * 19..21: rArmUpper (x, y, z)
 * 22:     rArmLowerX
 * 23:     lLegUpperX
 * 24:     lLegLowerX
 * 25:     rLegUpperX
 * 26:     rLegLowerX
 */
export type RigPoseBuffer = Float32Array;

export function createRigPoseBuffer(): RigPoseBuffer {
  return new Float32Array(RIG_DOF_COUNT);
}

/**
 * Second-order spring dynamics (f, zeta, r) inspired by anime key-pose interpolation:
 *  - Drives crisp anticipation (negative r or tuned lead), snappy launch, and calibrated overshoot
 *  - Applies subtle hierarchical follow-through lag down the chain (hips -> torso -> neck/head -> arms)
 *  - Automatically snaps cleanly on timeline scrub, scene cut, or large dt discontinuities
 */
export class SecondOrderSpringRigFilter {
  private initialized = false;
  private lastT = -999;
  private lastStepTime = -999;
  private readonly y = createRigPoseBuffer();
  private readonly yd = createRigPoseBuffer();
  private readonly xp = createRigPoseBuffer();
  private readonly steppedHold = createRigPoseBuffer();

  public reset(): void {
    this.initialized = false;
    this.lastT = -999;
    this.lastStepTime = -999;
    this.yd.fill(0);
  }

  /**
   * Filters `target` pose into `out` in-place (zero allocations).
   */
  public filter(
    target: RigPoseBuffer,
    t: number,
    style: MotionStyleId,
    snappiness: number,
    overshootAmount: number,
    frozen: boolean,
    out: RigPoseBuffer,
  ): void {
    if (style === 'raw' || frozen) {
      out.set(target);
      this.y.set(target);
      this.xp.set(target);
      this.yd.fill(0);
      this.initialized = true;
      this.lastT = t;
      return;
    }

    const dt = t - this.lastT;
    // Detect first frame, scrub jump, rewind, or scene cut -> snap cleanly without spring explosion
    if (!this.initialized || !Number.isFinite(dt) || dt <= 0.0001 || dt > 0.14) {
      this.y.set(target);
      this.xp.set(target);
      this.yd.fill(0);
      this.steppedHold.set(target);
      out.set(target);
      this.initialized = true;
      this.lastT = t;
      this.lastStepTime = t;
      return;
    }

    this.lastT = t;
    const snap = Math.max(0.35, Math.min(2.2, snappiness || 1.15));
    const over = Math.max(0, Math.min(1.5, overshootAmount ?? 0.72));

    // Base frequency f (Hz), damping zeta, initial response r
    let baseFreq = 3.8 * snap;
    let baseZeta = Math.max(0.34, 0.84 - over * 0.34); // underdamped -> subtle anime overshoot!
    let baseR = 0.45 + over * 0.65;

    if (style === 'cinema_smooth') {
      baseFreq = 2.6 * snap;
      baseZeta = Math.max(0.72, 1.05 - over * 0.18);
      baseR = 0.15;
    } else if (style === 'stepped_comic') {
      baseFreq = 5.2 * snap;
      baseZeta = Math.max(0.30, 0.75 - over * 0.35);
      baseR = 0.9;
    }

    // Sub-step integration for guaranteed stability at any framerate
    const subSteps = dt > 0.025 ? 2 : 1;
    const h = dt / subSteps;

    for (let i = 0; i < RIG_DOF_COUNT; i++) {
      // Hierarchical follow-through: legs & hips stay crispest; torso lags slightly; head & arms trail with expressive overshoot
      let freqMul = 1.0;
      let zetaMul = 1.0;
      if (i <= 2) {
        // Hip position: stay tight to prevent ground float
        freqMul = 1.45;
        zetaMul = 1.25;
      } else if (i >= 23) {
        // Legs: stay very tight to preserve foot-plant lock!
        freqMul = 1.65;
        zetaMul = 1.3;
      } else if (i >= 6 && i <= 8) {
        // Torso follow-through
        freqMul = 0.95;
        zetaMul = 0.95;
      } else if (i >= 9 && i <= 14) {
        // Neck & Head: classic anime secondary settle
        freqMul = 0.86;
        zetaMul = 0.88;
      } else if (i >= 15 && i <= 22) {
        // Arms: snappy whip with controlled overshoot
        freqMul = 1.12;
        zetaMul = 0.9;
      }

      const f = baseFreq * freqMul;
      const z = Math.min(1.4, baseZeta * zetaMul);
      const omega = 2 * Math.PI * f;
      const k1 = z / (Math.PI * f);
      const k2 = 1 / (omega * omega);
      const k3 = (baseR * z) / omega;

      const x = target[i];
      const xd = (x - this.xp[i]) / dt;
      this.xp[i] = x;

      // Clamp k2 to maintain semi-implicit Euler stability
      const k2Stable = Math.max(k2, (h * h) / 2 + (h * k1) / 2, h * k1);

      let yi = this.y[i];
      let ydi = this.yd[i];
      for (let s = 0; s < subSteps; s++) {
        yi += h * ydi;
        const accel = (x + k3 * xd - yi - k1 * ydi) / k2Stable;
        ydi += h * accel;
        // Clamp velocity to avoid extreme angle whipping
        if (ydi > 28) ydi = 28;
        else if (ydi < -28) ydi = -28;
      }

      // Clamp overshoot deviation to safe anatomical bounds around target
      const maxDev = i <= 2 ? 0.12 : 0.62;
      if (yi > x + maxDev) yi = x + maxDev;
      else if (yi < x - maxDev) yi = x - maxDev;

      this.y[i] = yi;
      this.yd[i] = ydi;
    }

    if (style === 'stepped_comic') {
      // Sample-and-hold on 12fps (on 2s) while spring keeps simmering cleanly underneath
      const stepPeriod = 1 / 12;
      if (t - this.lastStepTime >= stepPeriod || t < this.lastStepTime) {
        this.steppedHold.set(this.y);
        this.lastStepTime = t;
      }
      out.set(this.steppedHold);
    } else {
      out.set(this.y);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. Curated Reusable Anime Motion Clip Library & Layered Sequencer
// ─────────────────────────────────────────────────────────────────────────────

export interface MotionClipMeta {
  id: MotionClipId;
  label: string;
  defaultLayer: 'full_body' | 'upper_body';
  tagline: string;
}

export const MOTION_CLIP_CATALOG: MotionClipMeta[] = [
  {
    id: 'anime_punch_combo',
    label: 'Anime Punch Combo',
    defaultLayer: 'upper_body',
    tagline: 'Coiled wind-up -> crisp jab -> cross hook with torso snap',
  },
  {
    id: 'dramatic_turn',
    label: 'Dramatic Head Turn',
    defaultLayer: 'upper_body',
    tagline: 'Anticipation dip -> sharp anime whip-turn + shoulder set',
  },
  {
    id: 'stealth_walk',
    label: 'Stealth Creep Stride',
    defaultLayer: 'full_body',
    tagline: 'Low crouched tiptoe with balanced trailing arms',
  },
  {
    id: 'power_charge',
    label: 'Power-Up Charge',
    defaultLayer: 'full_body',
    tagline: 'Deep squat inhale -> clenched fists -> explosive flare',
  },
  {
    id: 'shock_recoil_snap',
    label: 'Shock Recoil Snap',
    defaultLayer: 'full_body',
    tagline: 'Sudden anime lean-back + flinch hands + recover hold',
  },
  {
    id: 'arms_cross_snap',
    label: 'Arms Cross Snap',
    defaultLayer: 'upper_body',
    tagline: 'Crisp anime fold into confident arms-crossed hold',
  },
  {
    id: 'victory_bounce',
    label: 'Victory Fist Pump',
    defaultLayer: 'full_body',
    tagline: 'Squash anticipation -> punch skyward -> bouncy settle',
  },
  {
    id: 'crouch_inspect',
    label: 'Crouch & Inspect',
    defaultLayer: 'full_body',
    tagline: 'Controlled drop to knee + inquisitive chin-tap',
  },
];

interface ClipAdditiveDelta {
  hipY: number;
  hipPitch: number;
  hipYaw: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  lArmX: number;
  lArmY: number;
  lArmZ: number;
  lElbowX: number;
  rArmX: number;
  rArmY: number;
  rArmZ: number;
  rElbowX: number;
  lLegX: number;
  lKneeX: number;
  rLegX: number;
  rKneeX: number;
}

const _clipScratch: ClipAdditiveDelta = {
  hipY: 0,
  hipPitch: 0,
  hipYaw: 0,
  torsoPitch: 0,
  torsoYaw: 0,
  torsoRoll: 0,
  headPitch: 0,
  headYaw: 0,
  headRoll: 0,
  lArmX: 0,
  lArmY: 0,
  lArmZ: 0,
  lElbowX: 0,
  rArmX: 0,
  rArmY: 0,
  rArmZ: 0,
  rElbowX: 0,
  lLegX: 0,
  lKneeX: 0,
  rLegX: 0,
  rKneeX: 0,
};

function zeroClipDelta(d: ClipAdditiveDelta): void {
  d.hipY = 0;
  d.hipPitch = 0;
  d.hipYaw = 0;
  d.torsoPitch = 0;
  d.torsoYaw = 0;
  d.torsoRoll = 0;
  d.headPitch = 0;
  d.headYaw = 0;
  d.headRoll = 0;
  d.lArmX = 0;
  d.lArmY = 0;
  d.lArmZ = 0;
  d.lElbowX = 0;
  d.rArmX = 0;
  d.rArmY = 0;
  d.rArmZ = 0;
  d.rElbowX = 0;
  d.lLegX = 0;
  d.lKneeX = 0;
  d.rLegX = 0;
  d.rKneeX = 0;
}

function evalSingleClip(clipId: MotionClipId, phase: number, out: ClipAdditiveDelta): void {
  zeroClipDelta(out);
  const p = ((phase % 1) + 1) % 1;

  switch (clipId) {
    case 'anime_punch_combo': {
      // 0..0.22 coil, 0.22..0.46 left jab, 0.46..0.64 coil right, 0.64..0.90 power right hook, 0.90..1.0 recover
      if (p < 0.22) {
        const k = evalAnimeEasing(p / 0.22, 'ease_in_out');
        out.torsoYaw = -0.35 * k;
        out.torsoPitch = 0.14 * k;
        out.lArmX = -0.75 * k;
        out.lElbowX = -1.45 * k;
        out.rArmX = -0.65 * k;
        out.rElbowX = -1.55 * k;
      } else if (p < 0.46) {
        const k = evalAnimeEasing((p - 0.22) / 0.24, 'anime_snap');
        out.torsoYaw = THREE.MathUtils.lerp(-0.35, 0.48, k);
        out.torsoPitch = THREE.MathUtils.lerp(0.14, 0.22, k);
        out.lArmX = THREE.MathUtils.lerp(-0.75, -1.58, k);
        out.lElbowX = THREE.MathUtils.lerp(-1.45, -0.14, k);
        out.rArmX = -0.72;
        out.rElbowX = -1.65;
        out.headYaw = -0.25 * k;
      } else if (p < 0.64) {
        const k = evalAnimeEasing((p - 0.46) / 0.18, 'ease_in_out');
        out.torsoYaw = THREE.MathUtils.lerp(0.48, -0.56, k);
        out.torsoPitch = 0.18;
        out.lArmX = THREE.MathUtils.lerp(-1.58, -0.82, k);
        out.lElbowX = THREE.MathUtils.lerp(-0.14, -1.52, k);
        out.rArmX = THREE.MathUtils.lerp(-0.72, 0.35, k);
        out.rArmZ = -0.35 * k;
        out.rElbowX = -1.35;
      } else if (p < 0.9) {
        const k = evalAnimeEasing((p - 0.64) / 0.26, 'anime_snap');
        out.torsoYaw = THREE.MathUtils.lerp(-0.56, 0.68, k);
        out.torsoPitch = THREE.MathUtils.lerp(0.18, 0.28, k);
        out.lArmX = -0.85;
        out.lElbowX = -1.55;
        out.rArmX = THREE.MathUtils.lerp(0.35, -1.65, k);
        out.rArmY = 0.36 * k;
        out.rArmZ = THREE.MathUtils.lerp(-0.35, 0.22, k);
        out.rElbowX = THREE.MathUtils.lerp(-1.35, -0.22, k);
        out.headYaw = -0.34 * k;
      } else {
        const k = evalAnimeEasing((p - 0.9) / 0.1, 'ease_in_out');
        out.torsoYaw = THREE.MathUtils.lerp(0.68, 0, k);
        out.torsoPitch = THREE.MathUtils.lerp(0.28, 0, k);
        out.rArmX = THREE.MathUtils.lerp(-1.65, 0, k);
        out.lArmX = THREE.MathUtils.lerp(-0.85, 0, k);
      }
      break;
    }

    case 'dramatic_turn': {
      // Quick chin dip anticipation -> whip head + shoulders -> clean anime hold
      if (p < 0.25) {
        const k = evalAnimeEasing(p / 0.25, 'ease_in_out');
        out.headPitch = 0.24 * k;
        out.headYaw = -0.18 * k;
        out.torsoYaw = -0.1 * k;
      } else {
        const k = evalAnimeEasing(Math.min(1, (p - 0.25) / 0.45), 'anime_snap');
        out.headPitch = THREE.MathUtils.lerp(0.24, -0.08, k);
        out.headYaw = THREE.MathUtils.lerp(-0.18, 0.66, k);
        out.torsoYaw = THREE.MathUtils.lerp(-0.1, 0.32, k);
        out.torsoRoll = -0.06 * k;
        out.rArmX = -0.35 * k;
        out.rElbowX = -0.65 * k;
      }
      break;
    }

    case 'stealth_walk': {
      const s = Math.sin(p * Math.PI * 2);
      const c = Math.cos(p * Math.PI * 2);
      out.hipY = -0.14 + Math.abs(s) * 0.04;
      out.torsoPitch = 0.34 + c * 0.04;
      out.headPitch = -0.24;
      out.torsoYaw = -s * 0.16;
      out.lArmX = -0.55 - s * 0.32;
      out.lArmZ = 0.24;
      out.lElbowX = -1.05;
      out.rArmX = -0.55 + s * 0.32;
      out.rArmZ = -0.24;
      out.rElbowX = -1.05;
      out.lLegX = -0.35 + s * 0.45;
      out.lKneeX = 0.58 + Math.max(0, -c) * 0.45;
      out.rLegX = -0.35 - s * 0.45;
      out.rKneeX = 0.58 + Math.max(0, c) * 0.45;
      break;
    }

    case 'power_charge': {
      if (p < 0.55) {
        const k = evalAnimeEasing(p / 0.55, 'ease_in_out');
        const vibe = Math.sin(p * 55) * 0.025 * k;
        out.hipY = -0.15 * k;
        out.torsoPitch = 0.26 * k + vibe;
        out.headPitch = 0.18 * k;
        out.lArmX = -0.55 * k;
        out.lArmZ = 0.32 * k;
        out.lElbowX = -1.42 * k;
        out.rArmX = -0.55 * k;
        out.rArmZ = -0.32 * k;
        out.rElbowX = -1.42 * k;
        out.lLegX = -0.34 * k;
        out.lKneeX = 0.62 * k;
        out.rLegX = -0.34 * k;
        out.rKneeX = 0.62 * k;
      } else {
        const k = evalAnimeEasing(Math.min(1, (p - 0.55) / 0.28), 'anime_snap');
        out.hipY = THREE.MathUtils.lerp(-0.15, 0.04, k);
        out.torsoPitch = THREE.MathUtils.lerp(0.26, -0.22, k);
        out.headPitch = THREE.MathUtils.lerp(0.18, -0.28, k);
        out.lArmX = THREE.MathUtils.lerp(-0.55, 0.42, k);
        out.lArmZ = THREE.MathUtils.lerp(0.32, 0.65, k);
        out.lElbowX = THREE.MathUtils.lerp(-1.42, -0.68, k);
        out.rArmX = THREE.MathUtils.lerp(-0.55, 0.42, k);
        out.rArmZ = THREE.MathUtils.lerp(-0.32, -0.65, k);
        out.rElbowX = THREE.MathUtils.lerp(-1.42, -0.68, k);
      }
      break;
    }

    case 'shock_recoil_snap': {
      const k =
        p < 0.32
          ? evalAnimeEasing(p / 0.32, 'anime_snap')
          : 1 - evalAnimeEasing(Math.max(0, (p - 0.68) / 0.32), 'ease_in_out');
      out.hipY = -0.07 * k;
      out.torsoPitch = -0.32 * k;
      out.headPitch = -0.2 * k;
      out.lArmX = -1.18 * k;
      out.lArmZ = 0.52 * k;
      out.lElbowX = -1.05 * k;
      out.rArmX = -1.18 * k;
      out.rArmZ = -0.52 * k;
      out.rElbowX = -1.05 * k;
      out.lLegX = -0.18 * k;
      out.lKneeX = 0.32 * k;
      out.rLegX = 0.14 * k;
      break;
    }

    case 'arms_cross_snap': {
      const k = evalAnimeEasing(Math.min(1, p / 0.42), 'anticipate_overshoot');
      out.torsoPitch = -0.06 * k;
      out.headPitch = -0.04 * k;
      out.lArmX = -0.78 * k;
      out.lArmY = -0.58 * k;
      out.lArmZ = -0.18 * k;
      out.lElbowX = -1.48 * k;
      out.rArmX = -0.82 * k;
      out.rArmY = 0.58 * k;
      out.rArmZ = 0.18 * k;
      out.rElbowX = -1.48 * k;
      break;
    }

    case 'victory_bounce': {
      if (p < 0.22) {
        const k = evalAnimeEasing(p / 0.22, 'ease_in_out');
        out.hipY = -0.12 * k;
        out.torsoPitch = 0.16 * k;
        out.lLegX = -0.28 * k;
        out.lKneeX = 0.54 * k;
        out.rLegX = -0.28 * k;
        out.rKneeX = 0.54 * k;
      } else {
        const k = evalAnimeEasing(Math.min(1, (p - 0.22) / 0.38), 'anime_snap');
        const bounce = Math.sin(Math.max(0, p - 0.55) * Math.PI * 6) * 0.035;
        out.hipY = THREE.MathUtils.lerp(-0.12, 0.08, k) + bounce;
        out.torsoPitch = THREE.MathUtils.lerp(0.16, -0.1, k);
        out.headPitch = -0.12 * k;
        out.rArmX = -2.55 * k;
        out.rArmZ = -0.24 * k;
        out.rElbowX = -0.22 * k;
        out.lArmX = -0.45 * k;
        out.lArmZ = 0.36 * k;
        out.lElbowX = -1.1 * k;
      }
      break;
    }

    case 'crouch_inspect': {
      const k = evalAnimeEasing(Math.min(1, p / 0.36), 'anime_snap');
      const tap = Math.sin(p * Math.PI * 8) * 0.08 * k;
      out.hipY = -0.26 * k;
      out.torsoPitch = 0.36 * k;
      out.headPitch = -0.18 * k + tap * 0.4;
      out.headYaw = Math.sin(p * Math.PI * 2) * 0.16 * k;
      out.rArmX = -1.08 * k + tap;
      out.rArmY = 0.26 * k;
      out.rElbowX = -1.62 * k;
      out.lArmX = -0.58 * k;
      out.lElbowX = -0.82 * k;
      out.lLegX = -0.78 * k;
      out.lKneeX = 1.38 * k;
      out.rLegX = -0.72 * k;
      out.rKneeX = 1.32 * k;
      break;
    }
  }
}

/**
 * Evaluates active clips on an actor and blends them additively/layered into a `RigPoseBuffer`.
 * Supports `full_body` and `upper_body` masks with smooth fade-in / fade-out envelopes.
 */
export function applyClipSequencerToPose(
  clips: readonly ActorClipItem[] | undefined,
  sceneU: number,
  pose: RigPoseBuffer,
): void {
  if (!clips || clips.length === 0) return;

  for (const clip of clips) {
    if (sceneU < clip.startU || sceneU > clip.endU) continue;
    const span = Math.max(0.02, clip.endU - clip.startU);
    const localU = Math.max(0, Math.min(1, (sceneU - clip.startU) / span));

    // Smooth crossfade envelope
    let env = 1.0;
    if (clip.fadeInU > 0.001 && localU < clip.fadeInU) {
      env *= THREE.MathUtils.smoothstep(localU / clip.fadeInU, 0, 1);
    }
    if (clip.fadeOutU > 0.001 && localU > 1 - clip.fadeOutU) {
      env *= THREE.MathUtils.smoothstep((1 - localU) / clip.fadeOutU, 0, 1);
    }

    const w = Math.max(0, Math.min(1, clip.weight * env));
    if (w <= 0.001) continue;

    evalSingleClip(clip.clipId, localU * Math.max(0.4, clip.speed || 1), _clipScratch);

    // Upper body channels (always applied)
    pose[6] += _clipScratch.torsoPitch * w;
    pose[7] += _clipScratch.torsoYaw * w;
    pose[8] += _clipScratch.torsoRoll * w;
    pose[12] += _clipScratch.headPitch * w;
    pose[13] += _clipScratch.headYaw * w;
    pose[14] += _clipScratch.headRoll * w;

    pose[15] = THREE.MathUtils.lerp(pose[15], _clipScratch.lArmX, w);
    pose[16] += _clipScratch.lArmY * w;
    pose[17] += _clipScratch.lArmZ * w;
    pose[18] = THREE.MathUtils.lerp(pose[18], _clipScratch.lElbowX, w);

    pose[19] = THREE.MathUtils.lerp(pose[19], _clipScratch.rArmX, w);
    pose[20] += _clipScratch.rArmY * w;
    pose[21] += _clipScratch.rArmZ * w;
    pose[22] = THREE.MathUtils.lerp(pose[22], _clipScratch.rElbowX, w);

    // Lower body channels (only on full_body clips)
    if (clip.layer === 'full_body') {
      pose[1] += _clipScratch.hipY * w;
      pose[3] += _clipScratch.hipPitch * w;
      pose[4] += _clipScratch.hipYaw * w;
      pose[23] = THREE.MathUtils.lerp(pose[23], _clipScratch.lLegX, w);
      pose[24] = THREE.MathUtils.lerp(pose[24], _clipScratch.lKneeX, w);
      pose[25] = THREE.MathUtils.lerp(pose[25], _clipScratch.rLegX, w);
      pose[26] = THREE.MathUtils.lerp(pose[26], _clipScratch.rKneeX, w);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. Velocity-Driven Zero-Foot-Slide Locomotion Tracker
// ─────────────────────────────────────────────────────────────────────────────

export interface VelocityLocomotionSample {
  speedMps: number;
  blendWeight: number; // 0 = stationary, 1 = full stride
  stridePhase: number; // radians, distance-locked to ground travel!
  forwardSign: number; // +1 forward, -1 backpedal
  leanPitch: number; // forward acceleration lean (rad)
  turnBankRoll: number; // anime cornering lean (rad)
  loco: LocomotionPoseOutput | null;
}

/**
 * Tracks an actor's real world-space `(x, z, yaw, t)` across frames and converts real ground
 * displacement directly into a distance-locked stride cycle (`evaluateGroundedLocomotion`) so
 * feet plant solidly with ZERO ice-skating or walking-in-place.
 */
export class VelocityLocomotionTracker {
  private initialized = false;
  private lastT = -999;
  private lastX = 0;
  private lastZ = 0;
  private lastYaw = 0;
  private smoothedSpeed = 0;
  private smoothedForwardSign = 1;
  private smoothedYawRate = 0;
  private strideCycles = 0;
  private readonly locoOut: LocomotionPoseOutput = createLocomotionPoseOutput();

  // Ring buffer for live 3D motion path trail visualization
  private readonly trailPoints: THREE.Vector3[] = Array.from(
    { length: 28 },
    () => new THREE.Vector3(),
  );
  private trailCount = 0;
  private trailHead = 0;
  private lastTrailX = 0;
  private lastTrailZ = 0;

  public reset(): void {
    this.initialized = false;
    this.lastT = -999;
    this.smoothedSpeed = 0;
    this.smoothedYawRate = 0;
    this.trailCount = 0;
    this.trailHead = 0;
  }

  public getTrailWorldPoints(out: THREE.Vector3[]): number {
    out.length = 0;
    if (this.trailCount === 0) return 0;
    const start = (this.trailHead - this.trailCount + this.trailPoints.length) % this.trailPoints.length;
    for (let i = 0; i < this.trailCount; i++) {
      const idx = (start + i) % this.trailPoints.length;
      out.push(this.trailPoints[idx]);
    }
    return this.trailCount;
  }

  private pushTrail(x: number, y: number, z: number): void {
    const dx = x - this.lastTrailX;
    const dz = z - this.lastTrailZ;
    if (this.trailCount > 0 && dx * dx + dz * dz < 0.008) return;
    this.trailPoints[this.trailHead].set(x, y + 0.018, z);
    this.trailHead = (this.trailHead + 1) % this.trailPoints.length;
    if (this.trailCount < this.trailPoints.length) this.trailCount++;
    this.lastTrailX = x;
    this.lastTrailZ = z;
  }

  public sample(
    worldX: number,
    worldY: number,
    worldZ: number,
    worldYaw: number,
    t: number,
    scaleMul: number,
    frozen: boolean,
  ): VelocityLocomotionSample {
    const dt = t - this.lastT;
    const jumped = !this.initialized || !Number.isFinite(dt) || dt <= 0.0001 || dt > 0.16;

    if (jumped) {
      // Check if this is a huge spatial teleport (cut) vs small scrub
      const distSq = (worldX - this.lastX) ** 2 + (worldZ - this.lastZ) ** 2;
      if (!this.initialized || distSq > 1.8 || dt < -0.05) {
        this.trailCount = 0;
        this.trailHead = 0;
      }
      this.initialized = true;
      this.lastT = t;
      this.lastX = worldX;
      this.lastZ = worldZ;
      this.lastYaw = worldYaw;
      this.smoothedSpeed = 0;
      this.smoothedYawRate = 0;
      this.pushTrail(worldX, worldY, worldZ);
      return {
        speedMps: 0,
        blendWeight: 0,
        stridePhase: this.strideCycles * Math.PI * 2,
        forwardSign: 1,
        leanPitch: 0,
        turnBankRoll: 0,
        loco: null,
      };
    }

    if (frozen) {
      this.lastT = t;
      this.lastX = worldX;
      this.lastZ = worldZ;
      this.lastYaw = worldYaw;
      return {
        speedMps: 0,
        blendWeight: 0,
        stridePhase: this.strideCycles * Math.PI * 2,
        forwardSign: this.smoothedForwardSign,
        leanPitch: 0,
        turnBankRoll: 0,
        loco: null,
      };
    }

    const dx = worldX - this.lastX;
    const dz = worldZ - this.lastZ;
    const dist = Math.hypot(dx, dz);

    // Shortest signed angle difference for yaw rate
    let dyaw = worldYaw - this.lastYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;

    this.lastT = t;
    this.lastX = worldX;
    this.lastZ = worldZ;
    this.lastYaw = worldYaw;

    // Teleport guard inside a single frame
    if (dist > 1.2) {
      this.smoothedSpeed = 0;
      this.trailCount = 0;
      this.trailHead = 0;
      this.pushTrail(worldX, worldY, worldZ);
      return {
        speedMps: 0,
        blendWeight: 0,
        stridePhase: this.strideCycles * Math.PI * 2,
        forwardSign: 1,
        leanPitch: 0,
        turnBankRoll: 0,
        loco: null,
      };
    }

    this.pushTrail(worldX, worldY, worldZ);

    const instSpeed = dist / dt;
    const alpha = 1 - Math.exp(-dt * 14);
    this.smoothedSpeed = THREE.MathUtils.lerp(this.smoothedSpeed, instSpeed, alpha);
    this.smoothedYawRate = THREE.MathUtils.lerp(
      this.smoothedYawRate,
      THREE.MathUtils.clamp(dyaw / dt, -5, 5),
      alpha,
    );

    if (dist > 0.0012) {
      // Facing direction of Stickman3DRig in world space is (+sin(yaw), +cos(yaw))
      const fwdX = Math.sin(worldYaw);
      const fwdZ = Math.cos(worldYaw);
      const dot = (dx * fwdX + dz * fwdZ) / dist;
      const sign = dot < -0.25 ? -1 : 1;
      this.smoothedForwardSign = THREE.MathUtils.lerp(this.smoothedForwardSign, sign, 0.35);

      // Lock stride cycle directly to real meters traveled (zero foot sliding!)
      const stepScale = Math.max(0.65, scaleMul || 1);
      const metersPerCycle = (instSpeed > 1.7 ? 0.96 : 0.72) * stepScale;
      this.strideCycles += (dist / metersPerCycle) * (sign >= 0 ? 1 : -1);
    }

    const blendWeight = THREE.MathUtils.smoothstep(this.smoothedSpeed, 0.08, 0.36);
    if (blendWeight <= 0.005) {
      return {
        speedMps: this.smoothedSpeed,
        blendWeight: 0,
        stridePhase: this.strideCycles * Math.PI * 2,
        forwardSign: this.smoothedForwardSign >= 0 ? 1 : -1,
        leanPitch: 0,
        turnBankRoll: 0,
        loco: null,
      };
    }

    const normalizedSpeed = THREE.MathUtils.clamp(this.smoothedSpeed / 1.35, 0.18, 1.55);
    const loco = evaluateGroundedLocomotion(
      {
        speed: normalizedSpeed,
        cycle: this.strideCycles,
        strideScale: THREE.MathUtils.clamp(0.85 + this.smoothedSpeed * 0.14, 0.85, 1.15),
        bounceScale: 1.0,
        timeSec: t,
        heightScale: Math.max(0.75, scaleMul || 1),
      },
      this.locoOut,
    );

    const leanPitch = THREE.MathUtils.clamp(this.smoothedSpeed * 0.085, 0, 0.28) * blendWeight;
    const turnBankRoll =
      THREE.MathUtils.clamp(-this.smoothedYawRate * 0.065 * Math.min(1.5, this.smoothedSpeed), -0.18, 0.18) *
      blendWeight;

    return {
      speedMps: this.smoothedSpeed,
      blendWeight,
      stridePhase: this.strideCycles * Math.PI * 2,
      forwardSign: this.smoothedForwardSign >= 0 ? 1 : -1,
      leanPitch,
      turnBankRoll,
      loco,
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. Analytic 2-Bone Arm IK Solver (Law of Cosines + Anatomical Elbow Pole)
// ─────────────────────────────────────────────────────────────────────────────

const _ikShoulderToTarget = new THREE.Vector3();
const _ikParentInvQuat = new THREE.Quaternion();
const _ikLocalTarget = new THREE.Vector3();
const _ikDir = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikBendAxis = new THREE.Vector3();
const _ikPerp = new THREE.Vector3();
const _ikUpperDir = new THREE.Vector3();
const _ikLowerDir = new THREE.Vector3();
const _ikDown = new THREE.Vector3(0, -1, 0);
const _ikSideAxis = new THREE.Vector3();
const _ikFwdAxis = new THREE.Vector3();
const _ikBasis = new THREE.Matrix4();
const _ikQuatUpper = new THREE.Quaternion();
const _ikQuatCurrent = new THREE.Quaternion();
const _ikEulerOut = new THREE.Euler(0, 0, 0, 'XYZ');
const _ikLocalElbow = new THREE.Vector3();

export interface ArmIKSolveResult {
  solved: boolean;
  clampedDistance: number;
  elbowWorld: THREE.Vector3;
  handWorld: THREE.Vector3;
}

/**
 * Closed-form 2-bone analytic Arm IK directly in `torsoPivot` local space.
 * Zero jitter, zero iterative drift, anatomically safe outward/backward elbow pole,
 * and automatic `99.2%` reach clamp so elbows never snap straight into singularity.
 */
export function solveTwoBoneArmIK(
  torsoPivot: THREE.Object3D,
  upperPivot: THREE.Object3D,
  lowerPivot: THREE.Object3D,
  targetWorldPos: THREE.Vector3,
  side: 'left' | 'right',
  upperLenLocal: number,
  lowerLenLocal: number,
  weight: number,
  outElbowWorld: THREE.Vector3,
  outHandWorld: THREE.Vector3,
): boolean {
  const w = Math.max(0, Math.min(1, weight));
  if (w <= 0.001) return false;

  torsoPivot.updateWorldMatrix(true, false);
  // Convert world target into torsoPivot's local space (same parent space as upperPivot!)
  _ikLocalTarget.copy(targetWorldPos);
  torsoPivot.worldToLocal(_ikLocalTarget);

  // Vector from shoulder pivot (upperPivot.position in torsoPivot space) to target
  _ikShoulderToTarget.copy(_ikLocalTarget).sub(upperPivot.position);

  const l1 = Math.max(0.05, upperLenLocal);
  const l2 = Math.max(0.05, lowerLenLocal);
  const rawDist = _ikShoulderToTarget.length();
  if (rawDist < 0.0001) return false;

  const maxReach = (l1 + l2) * 0.992;
  const minReach = Math.abs(l1 - l2) + 0.035;
  const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

  _ikDir.copy(_ikShoulderToTarget).divideScalar(rawDist);

  // Anatomical elbow pole in torso local space:
  // Character faces +Z, right shoulder is -X or +X depending on rig (`leftArm.position.x = -0.185`, `rightArm.position.x = +0.185` -> verify by upperPivot.position.x sign!)
  const sideSign = upperPivot.position.x >= 0 ? 1 : -1;
  _ikPole.set(sideSign * 0.72, -0.35, -0.82).normalize();

  // Compute bend plane orthonormal vectors
  _ikBendAxis.crossVectors(_ikDir, _ikPole);
  if (_ikBendAxis.lengthSq() < 0.0001) {
    _ikPole.set(sideSign, -0.8, 0.1).normalize();
    _ikBendAxis.crossVectors(_ikDir, _ikPole);
  }
  _ikBendAxis.normalize();
  // Direction perpendicular to target line pointing toward pole (elbow bend direction)
  _ikPerp.crossVectors(_ikBendAxis, _ikDir).normalize();
  if (_ikPerp.dot(_ikPole) < 0) {
    _ikPerp.negate();
  }

  // Law of cosines for shoulder angle alpha and elbow interior angle beta
  const cosAlpha = THREE.MathUtils.clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const cosBeta = THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
  // Exterior bend angle (0 = straight arm, negative = elbow flexes forward/up along -X in Stickman3DRig)
  const elbowBendAngle = Math.PI - Math.acos(cosBeta);

  // Upper arm direction in torso local space
  _ikUpperDir
    .copy(_ikDir)
    .multiplyScalar(cosAlpha)
    .addScaledVector(_ikPerp, sinAlpha)
    .normalize();

  // Compute elbow position in torso local space
  _ikLocalElbow.copy(upperPivot.position).addScaledVector(_ikUpperDir, l1);

  // Desired forearm direction from elbow to clamped target
  _ikLowerDir
    .copy(upperPivot.position)
    .addScaledVector(_ikDir, d)
    .sub(_ikLocalElbow)
    .normalize();

  // Build orientation matrix for upperPivot where:
  //   local -Y points along _ikUpperDir (since capsule & lowerPivot hang along -Y!)
  //   local +Z points forward into the bend plane so rotating lowerPivot.rotation.x < 0 bends forearm toward _ikLowerDir!
  const yAxis = _ikDown.copy(_ikUpperDir).negate().normalize(); // local +Y
  // Forearm bend direction projected orthogonal to yAxis -> desired local +Z
  _ikFwdAxis.copy(_ikLowerDir).addScaledVector(yAxis, -_ikLowerDir.dot(yAxis));
  if (_ikFwdAxis.lengthSq() < 0.0001) {
    _ikFwdAxis.set(0, 0, 1);
    _ikFwdAxis.addScaledVector(yAxis, -_ikFwdAxis.dot(yAxis));
  }
  _ikFwdAxis.normalize();
  _ikSideAxis.crossVectors(yAxis, _ikFwdAxis).normalize();
  _ikFwdAxis.crossVectors(_ikSideAxis, yAxis).normalize();

  _ikBasis.makeBasis(_ikSideAxis, yAxis, _ikFwdAxis);
  _ikQuatUpper.setFromRotationMatrix(_ikBasis);

  // Blend smoothly from current FK pose to solved IK pose via quaternion slerp
  _ikQuatCurrent.setFromEuler(upperPivot.rotation);
  _ikQuatCurrent.slerp(_ikQuatUpper, w);
  _ikEulerOut.setFromQuaternion(_ikQuatCurrent, 'XYZ');
  upperPivot.rotation.copy(_ikEulerOut);

  // Lower pivot bends around local X: in Stickman3DRig, negative rotation.x swings -Y limb toward +Z!
  const targetElbowX = -elbowBendAngle;
  lowerPivot.rotation.x = THREE.MathUtils.lerp(lowerPivot.rotation.x, targetElbowX, w);
  lowerPivot.rotation.y = THREE.MathUtils.lerp(lowerPivot.rotation.y, 0, w);
  lowerPivot.rotation.z = THREE.MathUtils.lerp(lowerPivot.rotation.z, 0, w);

  // Output world debug points for live viewport visualizer
  outElbowWorld.copy(_ikLocalElbow);
  torsoPivot.localToWorld(outElbowWorld);

  outHandWorld.copy(upperPivot.position).addScaledVector(_ikDir, d);
  torsoPivot.localToWorld(outHandWorld);

  // Avoid unused param lint warning while keeping clear API signature
  void side;
  void _ikParentInvQuat;
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// 6. Clamped Head, Spine & Eye Look-At Solver
// ─────────────────────────────────────────────────────────────────────────────

const _lookHeadWorld = new THREE.Vector3();
const _lookLocalTarget = new THREE.Vector3();

/**
 * Splits a world-space gaze target naturally across torso yaw (18%), head yaw/pitch (62%),
 * and returns a horizontal `eyeLookX` hint (-1..1) for crisp anime eye-darting!
 * Clamped safely so characters never twist their heads 180 degrees like owls.
 */
export function solveHeadAndSpineLookAt(
  root: THREE.Object3D,
  torsoPivot: THREE.Object3D,
  headPivot: THREE.Object3D,
  targetWorldPos: THREE.Vector3,
  weight: number,
  outHeadWorld: THREE.Vector3,
): { eyeLookX: number; applied: boolean } {
  const w = Math.max(0, Math.min(1, weight));
  if (w <= 0.001) return { eyeLookX: 0, applied: false };

  root.updateWorldMatrix(true, true);
  headPivot.getWorldPosition(_lookHeadWorld);
  outHeadWorld.copy(_lookHeadWorld);

  // Convert target into root local space (character forward is +Z, up is +Y)
  _lookLocalTarget.copy(targetWorldPos);
  root.worldToLocal(_lookLocalTarget);

  // Convert head position into root local space as well
  const headLocal = _ikShoulderToTarget.copy(_lookHeadWorld);
  root.worldToLocal(headLocal);

  const dx = _lookLocalTarget.x - headLocal.x;
  const dy = _lookLocalTarget.y - headLocal.y;
  const dz = _lookLocalTarget.z - headLocal.z;
  const horiz = Math.hypot(dx, dz);
  if (horiz < 0.001 && Math.abs(dy) < 0.001) {
    return { eyeLookX: 0, applied: false };
  }

  // Yaw: 0 = straight ahead (+Z), + = turn left (+X), - = turn right (-X)
  const rawYaw = Math.atan2(dx, dz);
  // If target is almost directly behind character, softly fade look-at weight to avoid awkward snapping
  const behindFade = THREE.MathUtils.smoothstep(Math.cos(rawYaw), -0.82, -0.35);
  const effW = w * behindFade;
  if (effW <= 0.001) return { eyeLookX: 0, applied: false };

  const clampedYaw = THREE.MathUtils.clamp(rawYaw, -1.18, 1.18);
  // Pitch: negative rotation.x pitches head UP in Three.js (+Z forward), positive pitches DOWN
  const rawPitch = -Math.atan2(dy, Math.max(0.08, horiz));
  const clampedPitch = THREE.MathUtils.clamp(rawPitch, -0.58, 0.65);

  const torsoYawTarget = clampedYaw * 0.24;
  const headYawTarget = clampedYaw * 0.68;
  const headPitchTarget = clampedPitch * 0.84;

  torsoPivot.rotation.y = THREE.MathUtils.lerp(torsoPivot.rotation.y, torsoYawTarget, effW * 0.72);
  headPivot.rotation.y = THREE.MathUtils.lerp(headPivot.rotation.y, headYawTarget, effW);
  headPivot.rotation.x = THREE.MathUtils.lerp(headPivot.rotation.x, headPitchTarget, effW);

  const eyeLookX = THREE.MathUtils.clamp((clampedYaw / 0.85) * effW, -1, 1);
  return { eyeLookX, applied: true };
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. Scene-Local Keyframe Evaluator (Normalized u ∈ [0, 1])
// ─────────────────────────────────────────────────────────────────────────────

export interface EvaluatedActorKeyframe {
  hasKeyframes: boolean;
  posDelta: [number, number, number];
  rotYDelta: number;
  posePreset?: CharacterPosePreset;
  expressionOverride?: string;
  spinePitchDelta: number;
  headYawDelta: number;
  headPitchDelta: number;
  armRaiseL: number;
  armRaiseR: number;
}

export function evaluateActorKeyframes(
  keyframes: readonly ActorKeyframe[] | undefined,
  u: number,
): EvaluatedActorKeyframe {
  if (!keyframes || keyframes.length === 0) {
    return {
      hasKeyframes: false,
      posDelta: [0, 0, 0],
      rotYDelta: 0,
      spinePitchDelta: 0,
      headYawDelta: 0,
      headPitchDelta: 0,
      armRaiseL: 0,
      armRaiseR: 0,
    };
  }

  const clampedU = Math.max(0, Math.min(1, u));
  if (keyframes.length === 1) {
    const k = keyframes[0];
    return {
      hasKeyframes: true,
      posDelta: k.posDelta ? [...k.posDelta] : [0, 0, 0],
      rotYDelta: k.rotYDelta ?? 0,
      posePreset: k.posePreset,
      expressionOverride: k.expressionOverride,
      spinePitchDelta: k.spinePitchDelta ?? 0,
      headYawDelta: k.headYawDelta ?? 0,
      headPitchDelta: k.headPitchDelta ?? 0,
      armRaiseL: k.armRaiseL ?? 0,
      armRaiseR: k.armRaiseR ?? 0,
    };
  }

  // Find surrounding keyframe pair [a, b]
  let a = keyframes[0];
  let b = keyframes[keyframes.length - 1];
  if (clampedU <= a.u) {
    b = a;
  } else if (clampedU >= b.u) {
    a = b;
  } else {
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (clampedU >= keyframes[i].u && clampedU <= keyframes[i + 1].u) {
        a = keyframes[i];
        b = keyframes[i + 1];
        break;
      }
    }
  }

  const span = b.u - a.u;
  const rawAlpha = span > 0.0001 ? (clampedU - a.u) / span : 1;
  const eased = evalAnimeEasing(rawAlpha, b.easing ?? 'anime_snap');

  const pa = a.posDelta ?? [0, 0, 0];
  const pb = b.posDelta ?? [0, 0, 0];

  return {
    hasKeyframes: true,
    posDelta: [
      THREE.MathUtils.lerp(pa[0], pb[0], eased),
      THREE.MathUtils.lerp(pa[1], pb[1], eased),
      THREE.MathUtils.lerp(pa[2], pb[2], eased),
    ],
    rotYDelta: THREE.MathUtils.lerp(a.rotYDelta ?? 0, b.rotYDelta ?? 0, eased),
    posePreset: rawAlpha >= 0.99 ? (b.posePreset ?? a.posePreset) : (a.posePreset ?? b.posePreset),
    expressionOverride:
      rawAlpha >= 0.99
        ? (b.expressionOverride ?? a.expressionOverride)
        : (a.expressionOverride ?? b.expressionOverride),
    spinePitchDelta: THREE.MathUtils.lerp(a.spinePitchDelta ?? 0, b.spinePitchDelta ?? 0, eased),
    headYawDelta: THREE.MathUtils.lerp(a.headYawDelta ?? 0, b.headYawDelta ?? 0, eased),
    headPitchDelta: THREE.MathUtils.lerp(a.headPitchDelta ?? 0, b.headPitchDelta ?? 0, eased),
    armRaiseL: THREE.MathUtils.lerp(a.armRaiseL ?? 0, b.armRaiseL ?? 0, eased),
    armRaiseR: THREE.MathUtils.lerp(a.armRaiseR ?? 0, b.armRaiseR ?? 0, eased),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 8. Live 3D Viewport Motion & IK Telemetry Snapshot
// ─────────────────────────────────────────────────────────────────────────────

export interface RigMotionDebugSnapshot {
  actorId: string;
  visible: boolean;
  speedMps: number;
  leftFootWorld: THREE.Vector3;
  rightFootWorld: THREE.Vector3;
  leftFootGrounded: boolean;
  rightFootGrounded: boolean;
  leftHandIKActive: boolean;
  leftHandTargetWorld: THREE.Vector3;
  leftHandWorld: THREE.Vector3;
  leftElbowWorld: THREE.Vector3;
  rightHandIKActive: boolean;
  rightHandTargetWorld: THREE.Vector3;
  rightHandWorld: THREE.Vector3;
  rightElbowWorld: THREE.Vector3;
  headLookAtActive: boolean;
  headWorld: THREE.Vector3;
  headLookAtTargetWorld: THREE.Vector3;
  trailPoints: THREE.Vector3[];
}

export function createRigMotionDebugSnapshot(actorId: string): RigMotionDebugSnapshot {
  return {
    actorId,
    visible: true,
    speedMps: 0,
    leftFootWorld: new THREE.Vector3(),
    rightFootWorld: new THREE.Vector3(),
    leftFootGrounded: true,
    rightFootGrounded: true,
    leftHandIKActive: false,
    leftHandTargetWorld: new THREE.Vector3(),
    leftHandWorld: new THREE.Vector3(),
    leftElbowWorld: new THREE.Vector3(),
    rightHandIKActive: false,
    rightHandTargetWorld: new THREE.Vector3(),
    rightHandWorld: new THREE.Vector3(),
    rightElbowWorld: new THREE.Vector3(),
    headLookAtActive: false,
    headWorld: new THREE.Vector3(),
    headLookAtTargetWorld: new THREE.Vector3(),
    trailPoints: [],
  };
}
