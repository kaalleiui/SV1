import * as THREE from 'three';

/**
 * Exact leg segment constants matching Stickman3DRig.buildLimb(0.043, 0.215, 0.045, 0.041, 0.215, ...)
 */
export const STICKMAN_LEG_L1 = 0.215 + 0.043 * 1.4; // 0.2752
export const STICKMAN_LEG_L2 = 0.215 + 0.041 * 1.4; // 0.2724
export const STICKMAN_LEG_MAX_REACH = STICKMAN_LEG_L1 + STICKMAN_LEG_L2; // 0.5476
export const STICKMAN_ANKLE_GROUND_Y = 0.013; // endPivot height when shoe sole sits flush on y = 0

export interface LocomotionParams {
  /**
   * Continuous speed blendspace value:
   * 0.00 = Living Idle
   * 0.45 = Casual Walk
   * 0.80 = Brisk / Confident Walk
   * 1.15 = Athletic Jog
   * 1.50 = Dynamic Anime Sprint
   */
  speed: number;
  /** Continuous cycle phase in [0, +inf), where 1.0 = one full L+R stride cycle */
  cycle: number;
  /** Stride length multiplier (default 1.0) */
  strideScale?: number;
  /** Vertical bounce & energy multiplier (default 1.0) */
  bounceScale?: number;
  /** Arm pump amplitude multiplier (default 1.0) */
  armScale?: number;
  /** Ambient time in seconds (for idle breathing when speed approaches 0) */
  timeSec?: number;
  /** Character height multiplier (root.scale.y) so groundSpeedMps matches scaled stride! */
  heightScale?: number;
}

export interface FootIKResult {
  hipRotX: number;
  kneeRotX: number;
  ankleRotX: number;
  /** Foot position relative to character root (for contact shadow grounding!) */
  footZ: number;
  footY: number;
  /** 1.0 when foot is firmly planted on floor, 0.0 when airborne */
  grounded: number;
}

export interface LocomotionPoseOutput {
  hipPosX: number;
  hipPosY: number;
  hipPosZ: number;
  hipRotX: number;
  hipRotY: number;
  hipRotZ: number;

  torsoRotX: number;
  torsoRotY: number;
  torsoRotZ: number;
  torsoScaleX: number;
  torsoScaleY: number;
  torsoScaleZ: number;

  headRotX: number;
  headRotY: number;
  headRotZ: number;

  leftLeg: FootIKResult;
  rightLeg: FootIKResult;

  leftArmUpperX: number;
  leftArmUpperY: number;
  leftArmUpperZ: number;
  leftArmLowerX: number;
  leftArmLowerZ: number;

  rightArmUpperX: number;
  rightArmUpperY: number;
  rightArmUpperZ: number;
  rightArmLowerX: number;
  rightArmLowerZ: number;

  ponytailPitch: number;
  /** Exact world ground velocity (m/s) matching the planted stance foot so floor never slides! */
  groundSpeedMps: number;
  /** Recommended cadence in full L+R stride cycles per second */
  cadenceHz: number;
  /** Normalized run blend (0 = walk/idle, 1 = full run/sprint) */
  runBlend: number;
}

/**
 * Reusable zero-GC scratch output for per-frame updates.
 */
export function createLocomotionPoseOutput(): LocomotionPoseOutput {
  return {
    hipPosX: 0,
    hipPosY: 0.555,
    hipPosZ: 0,
    hipRotX: 0,
    hipRotY: 0,
    hipRotZ: 0,
    torsoRotX: 0,
    torsoRotY: 0,
    torsoRotZ: 0,
    torsoScaleX: 1,
    torsoScaleY: 1,
    torsoScaleZ: 1,
    headRotX: 0,
    headRotY: 0,
    headRotZ: 0,
    leftLeg: { hipRotX: 0, kneeRotX: 0, ankleRotX: 0, footZ: 0, footY: 0, grounded: 1 },
    rightLeg: { hipRotX: 0, kneeRotX: 0, ankleRotX: 0, footZ: 0, footY: 0, grounded: 1 },
    leftArmUpperX: 0,
    leftArmUpperY: 0,
    leftArmUpperZ: -0.18,
    leftArmLowerX: -0.22,
    leftArmLowerZ: 0,
    rightArmUpperX: 0,
    rightArmUpperY: 0,
    rightArmUpperZ: 0.18,
    rightArmLowerX: -0.22,
    rightArmLowerZ: 0,
    ponytailPitch: 0.1,
    groundSpeedMps: 0,
    cadenceHz: 0,
    runBlend: 0,
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Returns the natural stride cadence (full L+R cycles per second) for a given continuous speed [0..1.6].
 */
export function getLocomotionCadenceHz(speed: number): number {
  const s = THREE.MathUtils.clamp(speed, 0, 1.8);
  if (s <= 0.001) return 0;
  // Walk: ~0.78 -> 1.12 cycles/s; Jog/Sprint: ~1.25 -> 1.78 cycles/s
  const walkCad = THREE.MathUtils.lerp(0.68, 1.14, THREE.MathUtils.clamp(s / 0.85, 0, 1));
  const runT = smoothstep(0.75, 1.55, s);
  return THREE.MathUtils.lerp(walkCad, 1.72 + Math.max(0, s - 1.5) * 0.45, runT);
}

/**
 * Exact 2-bone analytic sagittal leg IK solver (hip + knee + world-aligned ankle pitch).
 * Coordinate convention: +Z forward, +Y up, limb hangs along -Y.
 * Positive rotation around +X bends shin BACKWARD; negative rotation swings thigh FORWARD.
 */
function solveSagittalLegIK(
  dz: number,
  dy: number,
  worldFootPitch: number,
  hipRotX: number,
  out: FootIKResult,
): void {
  const l1 = STICKMAN_LEG_L1;
  const l2 = STICKMAN_LEG_L2;
  const maxReach = (l1 + l2) * 0.996;
  const minReach = 0.08;

  let dist = Math.hypot(dz, dy);
  let targetZ = dz;
  let targetY = dy;
  if (dist > maxReach && dist > 1e-5) {
    const scale = maxReach / dist;
    targetZ *= scale;
    targetY *= scale;
    dist = maxReach;
  } else if (dist < minReach) {
    dist = minReach;
    targetY = -minReach;
    targetZ = 0;
  }

  // Ray angle from straight down (0, -1) to target (targetZ, targetY)
  const alpha = Math.atan2(-targetZ, -targetY);

  // Law of cosines for knee flexion (theta2 >= 0 bends shin backward)
  const cosKnee = THREE.MathUtils.clamp(
    (dist * dist - l1 * l1 - l2 * l2) / (2 * l1 * l2),
    -1,
    1,
  );
  const kneeRotX = Math.acos(cosKnee);

  // Law of cosines for hip forward offset angle beta >= 0
  const cosBeta = THREE.MathUtils.clamp(
    (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist),
    -1,
    1,
  );
  const beta = Math.acos(cosBeta);

  const hipRotXLocal = alpha - beta;
  const ankleRotX = worldFootPitch - (hipRotX + hipRotXLocal + kneeRotX);

  out.hipRotX = hipRotXLocal;
  out.kneeRotX = kneeRotX;
  out.ankleRotX = ankleRotX;
}

/**
 * Computes one foot's grounded stance / swing trajectory in character-root space.
 * During stance (u < duty), footZ travels backward at exact constant ground speed (ZERO foot-sliding!).
 */
function sampleFootTrajectory(
  uRaw: number,
  duty: number,
  strideHalfZ: number,
  stepHeight: number,
  heelStrikeRad: number,
  toeOffRad: number,
  runBlend: number,
  moveBlend: number,
  hipY: number,
  hipZ: number,
  hipRotX: number,
  out: FootIKResult,
): void {
  const u = ((uRaw % 1) + 1) % 1;
  let footZ = 0;
  let footY = 0;
  let worldFootPitch = 0;
  let grounded = 1;

  if (u < duty) {
    // STANCE PHASE: locked to moving ground with constant backward velocity!
    const s = u / Math.max(0.05, duty);
    footZ = strideHalfZ * (1 - 2 * s);

    // Subtle heel-strike -> flat-plant -> toe-off ankle roll
    const heelEnd = THREE.MathUtils.lerp(0.18, 0.12, runBlend);
    const pushStart = THREE.MathUtils.lerp(0.74, 0.64, runBlend);
    if (s < heelEnd) {
      const k = 1 - smoothstep(0, heelEnd, s);
      worldFootPitch = -heelStrikeRad * k;
      footY = 0.008 * k * moveBlend;
    } else if (s > pushStart) {
      const k = smoothstep(pushStart, 1.0, s);
      worldFootPitch = toeOffRad * k;
      // Slight ankle pivot rise as the heel lifts onto the ball of the foot
      footY = 0.022 * k * k * moveBlend;
    } else {
      worldFootPitch = 0;
      footY = 0;
    }
    grounded = s > pushStart ? 1 - 0.35 * smoothstep(pushStart, 1.0, s) : 1;
  } else {
    // SWING PHASE: crisp knee-drive recovery arc with realistic pre-touchdown retraction!
    const w = (u - duty) / Math.max(0.05, 1 - duty);
    // Slight forward overshoot at w ~ 0.90 before retracting smoothly onto landing at w = 1.0
    const easeZ = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, w * 1.04));
    const retractOvershoot = Math.sin(Math.PI * w) * 0.085 * smoothstep(0.55, 0.96, w) * (1 - w) * 4.5;
    footZ = THREE.MathUtils.lerp(-strideHalfZ, strideHalfZ, easeZ) + strideHalfZ * retractOvershoot;

    // Asymmetric lift curve: crisp early heel pick-up, smooth touchdown
    const liftPhase = Math.pow(w, THREE.MathUtils.lerp(0.88, 0.76, runBlend));
    footY = Math.sin(liftPhase * Math.PI) * stepHeight;

    // Pitch transitions smoothly from toe-off -> relaxed mid-swing -> heel-strike prep
    if (w < 0.35) {
      const k = smoothstep(0, 0.35, w);
      worldFootPitch = THREE.MathUtils.lerp(toeOffRad, 0.12 * runBlend, k);
    } else {
      const k = smoothstep(0.35, 1.0, w);
      worldFootPitch = THREE.MathUtils.lerp(0.12 * runBlend, -heelStrikeRad, k);
    }
    grounded = 0;
  }

  // Blend smoothly into relaxed planted idle feet as speed approaches 0
  footZ *= moveBlend;
  footY *= moveBlend;
  worldFootPitch *= moveBlend;
  grounded = THREE.MathUtils.lerp(1, grounded, moveBlend);

  const ankleTargetY = STICKMAN_ANKLE_GROUND_Y + footY;
  const dz = footZ - hipZ;
  const dy = ankleTargetY - hipY;

  solveSagittalLegIK(dz, dy, worldFootPitch, hipRotX, out);
  out.footZ = footZ;
  out.footY = footY;
  out.grounded = grounded;
}

/**
 * Evaluates a complete, grounded, phase-offset biomechanical pose for any continuous speed [0..1.6].
 * Writes directly into `out` with ZERO heap allocations!
 */
export function evaluateGroundedLocomotion(
  params: LocomotionParams,
  out: LocomotionPoseOutput,
): LocomotionPoseOutput {
  const speed = THREE.MathUtils.clamp(params.speed, 0, 1.8);
  const strideScale = params.strideScale ?? 1.0;
  const bounceScale = params.bounceScale ?? 1.0;
  const armScale = params.armScale ?? 1.0;
  const timeSec = params.timeSec ?? 0;
  const heightScale = params.heightScale ?? 1.0;

  const moveBlend = smoothstep(0.02, 0.22, speed);
  const walkIntensity = smoothstep(0.05, 0.78, speed);
  const runBlend = smoothstep(0.82, 1.24, speed);
  const sprintBlend = smoothstep(1.18, 1.56, speed);

  const cadenceHz = getLocomotionCadenceHz(speed);

  // Duty factor: walking has double-support (> 0.50); running has airborne flight (< 0.48)!
  const duty = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(0.62, 0.53, walkIntensity),
    THREE.MathUtils.lerp(0.42, 0.34, sprintBlend),
    runBlend,
  );

  // Stride half-length & swing lift height (scaled safely to leg reach 0.5476m)
  const baseStrideHalfZ =
    THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.14, 0.245, walkIntensity),
      THREE.MathUtils.lerp(0.305, 0.365, sprintBlend),
      runBlend,
    ) * strideScale;
  const strideHalfZ = Math.min(0.41, baseStrideHalfZ) * moveBlend;

  const stepHeight =
    THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.055, 0.105, walkIntensity),
      THREE.MathUtils.lerp(0.175, 0.235, sprintBlend),
      runBlend,
    ) *
    THREE.MathUtils.lerp(0.85, 1.15, THREE.MathUtils.clamp(bounceScale, 0.5, 1.5)) *
    moveBlend;

  const heelStrikeRad = THREE.MathUtils.lerp(0.24, 0.16, runBlend) * moveBlend;
  const toeOffRad = THREE.MathUtils.lerp(0.32, 0.52, runBlend) * moveBlend;

  // Cycle phase in radians (0 = left foot heel-strike, PI = right foot heel-strike)
  const uLeft = ((params.cycle % 1) + 1) % 1;
  const uRight = (uLeft + 0.5) % 1;
  const phaseRad = uLeft * Math.PI * 2;

  // Double-frequency COM vertical bob:
  // Walk = inverted pendulum (highest at mid-stance u=0.25/0.75, lowest at contact u=0/0.5)
  // Run  = spring-mass pogo (lowest at mid-stance compression u=0.18/0.68, highest in flight u=0.45/0.95)
  const walkBob = -Math.cos(phaseRad * 2) * 0.017 * walkIntensity * (1 - runBlend);
  const runBob = -Math.sin(phaseRad * 2 - 0.15) * (0.036 + sprintBlend * 0.014) * runBlend;
  const idleBreath = Math.sin(timeSec * 2.4) * 0.006 * (1 - moveBlend);

  // Base hip height lowers slightly as stride widens so legs stay naturally bent & never hyper-extend
  const baseHipY = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(0.556, 0.532, walkIntensity),
    THREE.MathUtils.lerp(0.515, 0.495, sprintBlend),
    runBlend,
  );

  // Max safe hip height so planted foot at extreme stride Z can still reach y=0 without popping
  const maxSafeHipY =
    STICKMAN_ANKLE_GROUND_Y +
    Math.sqrt(
      Math.max(0.04, STICKMAN_LEG_MAX_REACH * STICKMAN_LEG_MAX_REACH * 0.965 - strideHalfZ * strideHalfZ * 0.72),
    );

  const rawHipY = baseHipY + (walkBob + runBob) * bounceScale + idleBreath;
  // During flight phase in run/sprint, feet are off ground so allow full airborne height
  const flightAllow = runBlend * Math.max(0, runBob) * 1.15;
  const hipPosY = Math.min(rawHipY, maxSafeHipY + flightAllow);

  // Lateral weight shift over stance foot (peaks during mid-stance of each leg)
  const stanceShiftWave = Math.sin(phaseRad); // +1 at left mid-stance (u=0.25), -1 at right mid-stance (u=0.75)
  const hipPosX = -stanceShiftWave * THREE.MathUtils.lerp(0.024, 0.012, runBlend) * moveBlend;
  const hipPosZ = Math.cos(phaseRad * 2) * 0.012 * runBlend * bounceScale;

  // Pelvis roll (drops slightly toward swinging leg) & yaw (twists forward with reaching leg)
  const hipRotZ = -stanceShiftWave * THREE.MathUtils.lerp(0.048, 0.068, runBlend) * moveBlend;
  const hipRotY = Math.cos(phaseRad) * THREE.MathUtils.lerp(0.075, 0.15, runBlend) * moveBlend;
  const hipRotX = (0.015 * walkIntensity + 0.055 * runBlend + 0.04 * sprintBlend) * moveBlend;

  // Solve both legs with exact 2-bone analytic IK + world-aligned foot roll!
  sampleFootTrajectory(
    uLeft,
    duty,
    strideHalfZ,
    stepHeight,
    heelStrikeRad,
    toeOffRad,
    runBlend,
    moveBlend,
    hipPosY,
    hipPosZ,
    hipRotX,
    out.leftLeg,
  );
  sampleFootTrajectory(
    uRight,
    duty,
    strideHalfZ,
    stepHeight,
    heelStrikeRad,
    toeOffRad,
    runBlend,
    moveBlend,
    hipPosY,
    hipPosZ,
    hipRotX,
    out.rightLeg,
  );

  // Overlapping Upper-Body Spine & Chest Counter-Rotation (phase-lagged behind pelvis by ~0.32 rad!)
  const chestLagCos = Math.cos(phaseRad - 0.32);
  const chestLagSin = Math.sin(phaseRad - 0.32);

  const forwardLean =
    (THREE.MathUtils.lerp(0.035, 0.09, walkIntensity) * (1 - runBlend) +
      THREE.MathUtils.lerp(0.19, 0.34, sprintBlend) * runBlend) *
    moveBlend;
  const pitchBob = Math.cos(phaseRad * 2 - 0.55) * (0.018 + 0.028 * runBlend) * bounceScale * moveBlend;

  const torsoRotX = forwardLean + pitchBob + Math.sin(timeSec * 2.4) * 0.015 * (1 - moveBlend);
  const torsoRotY = -chestLagCos * THREE.MathUtils.lerp(0.11, 0.25, runBlend) * moveBlend;
  const torsoRotZ = chestLagSin * THREE.MathUtils.lerp(0.035, 0.055, runBlend) * moveBlend;

  // Subtle volume-preserving impact squash & push-off stretch on torso!
  const impactWave = Math.sin(phaseRad * 2 - 0.25); // positive at landing compression
  const squashAmt = impactWave * (0.012 * walkIntensity + 0.036 * runBlend) * bounceScale * moveBlend;
  const torsoScaleY = 1 - squashAmt;
  const torsoScaleXZ = 1 + squashAmt * 0.52;

  // Head Counter-Stabilization (lagged behind torso so eyes stay steady on horizon!)
  const headRotX =
    -forwardLean * 0.68 +
    Math.cos(phaseRad * 2 - 1.05) * (0.022 + 0.03 * runBlend) * moveBlend +
    Math.sin(timeSec * 2.4 - 0.6) * 0.018 * (1 - moveBlend);
  const headRotY = -(torsoRotY + hipRotY) * 0.72;
  const headRotZ = -torsoRotZ * 0.55 + Math.sin(phaseRad - 0.7) * 0.025 * moveBlend;

  // Dynamic Arm Swing with Lagged Forearm Follow-Through (opposite to legs!)
  const armPhase = phaseRad - 0.22;
  const forearmPhase = phaseRad - 0.68;
  const armSwing = Math.cos(armPhase); // +1 when left foot is forward -> right arm forward, left arm back!
  const forearmLag = Math.cos(forearmPhase);

  const armAmp =
    THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(0.26, 0.52, walkIntensity),
      THREE.MathUtils.lerp(0.82, 1.18, sprintBlend),
      runBlend,
    ) *
    armScale *
    moveBlend;

  // Left arm swings opposite to left leg (positive rotX = back, negative rotX = forward)
  const leftArmUpperX = 0.06 + armSwing * armAmp - 0.08 * runBlend;
  const rightArmUpperX = 0.06 - armSwing * armAmp - 0.08 * runBlend;

  // Athletic elbow flare out slightly during jog/sprint + inward cross-body pump on forward drive
  const baseAbduct = THREE.MathUtils.lerp(0.17, 0.24, runBlend);
  const leftArmUpperZ = -(baseAbduct + Math.max(0, -armSwing) * 0.08 * runBlend);
  const rightArmUpperZ = baseAbduct + Math.max(0, armSwing) * 0.08 * runBlend;
  const leftArmUpperY = Math.max(0, -armSwing) * 0.16 * runBlend;
  const rightArmUpperY = -Math.max(0, armSwing) * 0.16 * runBlend;

  // Forearm flexion: gentle relaxed bend in walk, crisp 90-115° fold in jog/sprint with lagged whip!
  const baseElbowBend = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(-0.22, -0.34, walkIntensity),
    THREE.MathUtils.lerp(-1.25, -1.62, sprintBlend),
    runBlend,
  );
  const leftArmLowerX =
    baseElbowBend -
    Math.max(0, -forearmLag) * THREE.MathUtils.lerp(0.28, 0.42, runBlend) * moveBlend +
    Math.max(0, forearmLag) * THREE.MathUtils.lerp(0.12, 0.24, runBlend) * moveBlend;
  const rightArmLowerX =
    baseElbowBend -
    Math.max(0, forearmLag) * THREE.MathUtils.lerp(0.28, 0.42, runBlend) * moveBlend +
    Math.max(0, -forearmLag) * THREE.MathUtils.lerp(0.12, 0.24, runBlend) * moveBlend;
  const leftArmLowerZ = 0.08 + 0.14 * runBlend;
  const rightArmLowerZ = -(0.08 + 0.14 * runBlend);

  // Exact world ground velocity (m/s) synced strictly to planted foot travel!
  const groundSpeedMps =
    moveBlend > 0.01 && cadenceHz > 0
      ? ((2 * strideHalfZ * cadenceHz) / Math.max(0.1, duty)) * heightScale
      : 0;

  out.hipPosX = hipPosX;
  out.hipPosY = hipPosY;
  out.hipPosZ = hipPosZ;
  out.hipRotX = hipRotX;
  out.hipRotY = hipRotY;
  out.hipRotZ = hipRotZ;

  out.torsoRotX = torsoRotX;
  out.torsoRotY = torsoRotY;
  out.torsoRotZ = torsoRotZ;
  out.torsoScaleX = torsoScaleXZ;
  out.torsoScaleY = torsoScaleY;
  out.torsoScaleZ = torsoScaleXZ;

  out.headRotX = headRotX;
  out.headRotY = headRotY;
  out.headRotZ = headRotZ;

  out.leftArmUpperX = leftArmUpperX;
  out.leftArmUpperY = leftArmUpperY;
  out.leftArmUpperZ = leftArmUpperZ;
  out.leftArmLowerX = leftArmLowerX;
  out.leftArmLowerZ = leftArmLowerZ;

  out.rightArmUpperX = rightArmUpperX;
  out.rightArmUpperY = rightArmUpperY;
  out.rightArmUpperZ = rightArmUpperZ;
  out.rightArmLowerX = rightArmLowerX;
  out.rightArmLowerZ = rightArmLowerZ;

  out.ponytailPitch = 0.12 + 0.16 * walkIntensity + 0.34 * runBlend + Math.abs(Math.sin(phaseRad)) * 0.14;
  out.groundSpeedMps = groundSpeedMps;
  out.cadenceHz = cadenceHz;
  out.runBlend = runBlend;

  return out;
}
