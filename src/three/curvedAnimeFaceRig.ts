import * as THREE from 'three';
import type { FaceTypeId } from '../story/characterPresetCatalog';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';

// ============================================================================
// 3-LAYER ORTHOGRAPHIC CURVED ANIME FACE ENGINE
// Contracts enforced:
// 1. Orthographic Front-Projection over cropped face window (x in ±0.68 Rx, y in [-0.62..+0.58] Ry)
//    with all eye corners, winged lashes, brow tails & grins strictly inside |nx| <= 0.54 safe zone.
// 2. 3-Layer Split (all depthWrite=false, excluded from outline pass, deterministic renderOrder):
//    - Layer 1 (Base 1024x1024, +0.0035, renderOrder=1): Brows, nose hint, cheek/weary marks.
//    - Layer 2 (Eyes 512x256,  +0.0048, renderOrder=2): Sclera, irises, pupils, moving lids, lashes.
//    - Layer 3 (Mouth 512x256, +0.0044, renderOrder=3): Mood x Viseme mouth + alpha crossfade.
// 3. Finalized 10-Mood Enum + Eye Control Table (FREE / LOCKED_SHUT / LOCKED_OPEN) + default fallback.
// 4. 220ms transition blend: parametric brows/lids + canvas alpha-crossfaded mouths.
// 5. Hair ribbons/cap keep depthWrite=true so bangs cleanly occlude all 3 face layers.
// ============================================================================

export type CanonicalFaceMood =
  | 'neutral'
  | 'focused'
  | 'happy'
  | 'smirk'
  | 'angry'
  | 'shocked'
  | 'exhausted'
  | 'eureka'
  | 'strained'
  | 'derp';

export type EyeControlRule = 'FREE' | 'LOCKED_SHUT' | 'LOCKED_OPEN';
export type MouthViseme = 'closed' | 'small_o' | 'wide_ah' | 'wide_ee';
export type FaceRendererMode = 'curved_anime' | 'legacy_3d';

const INK = '#16121e';
const SCLERA = '#ffffff';
const MOUTH_CAVITY = '#3d1020';
const MOUTH_TONGUE = '#f4728a';
const BLUSH_PINK = 'rgba(251, 113, 133, 0.42)';
const BLUSH_SOFT = 'rgba(251, 113, 133, 0.28)';

const CROP_X = 0.68;
const BASE_Y_MIN = -0.62;
const BASE_Y_MAX = 0.58;
const EYE_Y_MIN = -0.10;
const EYE_Y_MAX = 0.36;
const MOUTH_Y_MIN = -0.56;
const MOUTH_Y_MAX = -0.12;

const MOOD_BLEND_DURATION = 0.22; // 220ms smooth release/transition blend

const warnedUnknownMoods = new Set<string>();

/**
 * Normalizes any expression string (FaceExpressionId, ScientistExpression, E1..E10, locomotion hints)
 * to the finalized 10-value CanonicalFaceMood enum. Logs a one-time deduplicated warning on unknown hints.
 */
export function resolveCanonicalFaceMood(hint: string | undefined | null): CanonicalFaceMood {
  const raw = (hint ?? '').trim().toLowerCase();
  if (!raw || raw === 'auto') return 'neutral';

  switch (raw) {
    case 'neutral':
    case 'e1':
    case 'idle':
    case 'normal':
    case 'calm':
    case 'blank':
    case 'thinking':
    case 'friendly':
      return 'neutral';

    case 'focused':
    case 'serious':
    case 'determined':
    case 'stern':
    case 'e3':
    case 'e10':
    case 'stare':
      return 'focused';

    case 'happy':
    case 'e9':
    case 'e1_wide':
    case 'hyped':
    case 'laugh':
    case 'smile':
    case 'joy':
      return 'happy';

    case 'smirk':
    case 'smug':
    case 'e8':
    case 'proud':
    case 'confident':
      return 'smirk';

    case 'angry':
    case 'furious':
    case 'glare':
    case 'mad':
    case 'intense':
    case 'unimpressed':
    case 'fired_up':
      return 'angry';

    case 'shocked':
    case 'e4':
    case 'drop_jaw':
    case 'surprised':
    case 'panic':
    case 'startled':
    case 'tense':
      return 'shocked';

    case 'exhausted':
    case 'e5':
    case 'e5_light':
    case 'worried':
    case 'tired':
    case 'sad':
    case 'over_it':
      return 'exhausted';

    case 'eureka':
    case 'e7':
    case 'excited':
    case 'idea':
    case 'spark':
      return 'eureka';

    case 'strained':
    case 'wince':
    case 'grimace':
    case 'effort':
      return 'strained';

    case 'derp':
    case 'e2':
    case 'e6':
    case 'dizzy':
    case 'goofy':
      return 'derp';

    default: {
      if (!warnedUnknownMoods.has(raw)) {
        warnedUnknownMoods.add(raw);
        console.warn(`[CurvedAnimeFaceRig] Unknown expression hint "${hint}" -> defaulting to "neutral".`);
      }
      return 'neutral';
    }
  }
}

// ============================================================================
// CONTRACT 3: BLINK VS. EXPRESSION EYE CONTROL TABLE (ALL 10 MOODS x 4 TYPES)
// Default rule for any unmapped entry: 'FREE'
// ============================================================================
const EYE_CONTROL_TABLE: Record<FaceTypeId, Record<CanonicalFaceMood, EyeControlRule>> = {
  sharp_anime: {
    neutral: 'FREE',
    focused: 'FREE',
    happy: 'FREE',
    smirk: 'FREE',
    angry: 'FREE',
    shocked: 'LOCKED_OPEN',
    exhausted: 'FREE',
    eureka: 'LOCKED_OPEN',
    strained: 'FREE',
    derp: 'FREE',
  },
  feminine_lash: {
    neutral: 'FREE',
    focused: 'FREE',
    happy: 'LOCKED_SHUT',
    smirk: 'FREE',
    angry: 'FREE',
    shocked: 'LOCKED_OPEN',
    exhausted: 'FREE',
    eureka: 'LOCKED_OPEN',
    strained: 'LOCKED_SHUT',
    derp: 'FREE',
  },
  deadpan_comedy: {
    neutral: 'FREE',
    focused: 'FREE',
    happy: 'FREE',
    smirk: 'FREE',
    angry: 'FREE',
    shocked: 'LOCKED_OPEN',
    exhausted: 'FREE',
    eureka: 'LOCKED_OPEN',
    strained: 'FREE',
    derp: 'FREE',
  },
  classic_toon: {
    neutral: 'FREE',
    focused: 'FREE',
    happy: 'LOCKED_SHUT',
    smirk: 'FREE',
    angry: 'FREE',
    shocked: 'LOCKED_OPEN',
    exhausted: 'FREE',
    eureka: 'LOCKED_OPEN',
    strained: 'LOCKED_SHUT',
    derp: 'FREE',
  },
};

export function getEyeControlRule(
  faceType: FaceTypeId,
  mood: CanonicalFaceMood,
): EyeControlRule {
  return EYE_CONTROL_TABLE[faceType]?.[mood] ?? 'FREE';
}

// ============================================================================
// CONTRACT 1: ORTHOGRAPHIC FRONT-PROJECTION ELLIPSOID SURFACE GEOMETRY
// ============================================================================
function createOrthographicFaceBandGeometry(
  headRx: number,
  headRy: number,
  headRz: number,
  xSpanNorm: number,
  yMinNorm: number,
  yMaxNorm: number,
  radialOffset: number,
  segX = 20,
  segY = 14,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  const uv = geom.getAttribute('uv');

  const outRx = headRx + radialOffset;
  const outRy = headRy + radialOffset;
  const outRz = headRz + radialOffset;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i); // 0..1 left->right
    const v = uv.getY(i); // 0..1 bottom->top
    const nx = (u - 0.5) * 2 * xSpanNorm;
    const ny = yMinNorm + v * (yMaxNorm - yMinNorm);
    const nz = Math.sqrt(Math.max(0.08, 1 - nx * nx - ny * ny));

    pos.setXYZ(i, nx * outRx, ny * outRy, nz * outRz);

    // Analytic outward normal of the ellipsoid surface
    const gx = nx / Math.max(1e-4, headRx);
    const gy = ny / Math.max(1e-4, headRy);
    const gz = nz / Math.max(1e-4, headRz);
    const gLen = Math.hypot(gx, gy, gz) || 1;
    norm.setXYZ(i, gx / gLen, gy / gLen, gz / gLen);
  }

  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geom.computeBoundingSphere();
  return geom;
}

// Coordinate mappers from normalized safe-zone coords (nx in [-0.68..0.68], ny in [yMin..yMax]) to canvas px
function nxToPx(nx: number, canvasW: number): number {
  return ((nx / CROP_X) * 0.5 + 0.5) * canvasW;
}

function nyToPx(ny: number, yMin: number, yMax: number, canvasH: number): number {
  // Canvas Y=0 is top (yMax), Canvas Y=canvasH is bottom (yMin)
  const v = (ny - yMin) / (yMax - yMin);
  return (1 - v) * canvasH;
}

// ============================================================================
// PARAMETRIC BROW & LID POSE DESCRIPTORS (INTERPOLATED OVER 220ms)
// ============================================================================
interface BrowLidPose {
  lBrowY: number;
  rBrowY: number;
  lBrowTilt: number; // + = outer up / inner down (fierce); - = inner up (worried)
  rBrowTilt: number;
  browArch: number; // positive = arched upward
  lidDrop: number; // 0 = wide open, 0.5 = half-lidded, 1 = fully closed
  lidAngle: number; // + = fierce inner slant down
  pupilScale: number;
  eyeScaleY: number;
}

function getTargetBrowLidPose(faceType: FaceTypeId, mood: CanonicalFaceMood): BrowLidPose {
  const isSharp = faceType === 'sharp_anime';
  const isFem = faceType === 'feminine_lash';
  const isDeadpan = faceType === 'deadpan_comedy';

  // Base resting pose per face type
  const base: BrowLidPose = isSharp
    ? {
        lBrowY: 0.305,
        rBrowY: 0.305,
        lBrowTilt: 0.24,
        rBrowTilt: 0.24,
        browArch: 0.04,
        lidDrop: 0.26,
        lidAngle: 0.22,
        pupilScale: 0.92,
        eyeScaleY: 0.80,
      }
    : isFem
      ? {
          lBrowY: 0.335,
          rBrowY: 0.335,
          lBrowTilt: 0.02,
          rBrowTilt: 0.02,
          browArch: 0.24,
          lidDrop: 0.08,
          lidAngle: 0.04,
          pupilScale: 1.08,
          eyeScaleY: 1.0,
        }
      : isDeadpan
        ? {
            lBrowY: 0.315,
            rBrowY: 0.315,
            lBrowTilt: 0.0,
            rBrowTilt: 0.0,
            browArch: 0.0,
            lidDrop: 0.44,
            lidAngle: 0.0,
            pupilScale: 0.78,
            eyeScaleY: 0.88,
          }
        : {
            // classic_toon
            lBrowY: 0.355,
            rBrowY: 0.355,
            lBrowTilt: -0.02,
            rBrowTilt: -0.02,
            browArch: 0.22,
            lidDrop: 0.0,
            lidAngle: 0.0,
            pupilScale: 1.0,
            eyeScaleY: 1.0,
          };

  switch (mood) {
    case 'focused':
      return {
        ...base,
        lBrowY: base.lBrowY - 0.025,
        rBrowY: base.rBrowY - 0.025,
        lBrowTilt: isDeadpan ? 0.14 : isSharp ? 0.34 : 0.26,
        rBrowTilt: isDeadpan ? 0.14 : isSharp ? 0.34 : 0.26,
        browArch: isFem ? 0.08 : 0.02,
        lidDrop: isDeadpan ? 0.46 : isSharp ? 0.30 : 0.16,
        lidAngle: isSharp ? 0.28 : isDeadpan ? 0.08 : 0.14,
        pupilScale: base.pupilScale * 0.95,
      };
    case 'angry':
      return {
        ...base,
        lBrowY: base.lBrowY - 0.042,
        rBrowY: base.rBrowY - 0.042,
        lBrowTilt: isDeadpan ? 0.26 : 0.48,
        rBrowTilt: isDeadpan ? 0.26 : 0.48,
        browArch: -0.04,
        lidDrop: isDeadpan ? 0.50 : isSharp ? 0.36 : 0.26,
        lidAngle: isDeadpan ? 0.18 : 0.36,
        pupilScale: base.pupilScale * 0.84,
      };
    case 'smirk':
      return {
        ...base,
        lBrowY: base.lBrowY - 0.012,
        rBrowY: base.rBrowY + 0.032,
        lBrowTilt: isSharp ? 0.30 : 0.16,
        rBrowTilt: -0.14,
        browArch: 0.22,
        lidDrop: isDeadpan ? 0.44 : isSharp ? 0.28 : 0.16,
        lidAngle: isSharp ? 0.18 : 0.06,
      };
    case 'happy':
      return {
        ...base,
        lBrowY: base.lBrowY + 0.028,
        rBrowY: base.rBrowY + 0.028,
        lBrowTilt: -0.06,
        rBrowTilt: -0.06,
        browArch: 0.34,
        lidDrop: isDeadpan ? 0.34 : isSharp ? 0.24 : 0.0,
        lidAngle: 0.0,
      };
    case 'shocked':
      return {
        ...base,
        lBrowY: Math.min(0.415, base.lBrowY + 0.065),
        rBrowY: Math.min(0.415, base.rBrowY + 0.065),
        lBrowTilt: -0.16,
        rBrowTilt: -0.16,
        browArch: 0.44,
        lidDrop: 0.0,
        lidAngle: 0.0,
        pupilScale: isSharp ? 0.62 : isDeadpan ? 0.56 : 0.52,
        eyeScaleY: 1.18,
      };
    case 'eureka':
      return {
        ...base,
        lBrowY: Math.min(0.415, base.lBrowY + 0.055),
        rBrowY: Math.min(0.415, base.rBrowY + 0.055),
        lBrowTilt: -0.10,
        rBrowTilt: -0.10,
        browArch: 0.40,
        lidDrop: 0.0,
        lidAngle: 0.0,
        pupilScale: 1.05,
        eyeScaleY: 1.14,
      };
    case 'exhausted':
      return {
        ...base,
        lBrowY: base.lBrowY - 0.015,
        rBrowY: base.rBrowY - 0.015,
        lBrowTilt: -0.32,
        rBrowTilt: -0.32,
        browArch: 0.08,
        lidDrop: isDeadpan ? 0.58 : 0.46,
        lidAngle: -0.16,
        pupilScale: base.pupilScale * 0.88,
      };
    case 'strained':
      return {
        ...base,
        lBrowY: base.lBrowY - 0.036,
        rBrowY: base.rBrowY - 0.036,
        lBrowTilt: 0.42,
        rBrowTilt: 0.42,
        browArch: 0.0,
        lidDrop: isDeadpan ? 0.54 : 0.40,
        lidAngle: 0.30,
        pupilScale: base.pupilScale * 0.78,
      };
    case 'derp':
      return {
        ...base,
        lBrowY: base.lBrowY + 0.035,
        rBrowY: base.rBrowY - 0.022,
        lBrowTilt: -0.22,
        rBrowTilt: 0.24,
        browArch: 0.16,
        lidDrop: isDeadpan ? 0.38 : 0.08,
        lidAngle: 0.0,
        pupilScale: 0.74,
      };
    case 'neutral':
    default:
      return base;
  }
}

function lerpBrowLid(a: BrowLidPose, b: BrowLidPose, t: number, out: BrowLidPose): void {
  out.lBrowY = a.lBrowY + (b.lBrowY - a.lBrowY) * t;
  out.rBrowY = a.rBrowY + (b.rBrowY - a.rBrowY) * t;
  out.lBrowTilt = a.lBrowTilt + (b.lBrowTilt - a.lBrowTilt) * t;
  out.rBrowTilt = a.rBrowTilt + (b.rBrowTilt - a.rBrowTilt) * t;
  out.browArch = a.browArch + (b.browArch - a.browArch) * t;
  out.lidDrop = a.lidDrop + (b.lidDrop - a.lidDrop) * t;
  out.lidAngle = a.lidAngle + (b.lidAngle - a.lidAngle) * t;
  out.pupilScale = a.pupilScale + (b.pupilScale - a.pupilScale) * t;
  out.eyeScaleY = a.eyeScaleY + (b.eyeScaleY - a.eyeScaleY) * t;
}

// ============================================================================
// LAYER 1 DRAWING: BROWS, NOSE HINT, CHEEK BLUSH & WEARY LINES (1024x1024)
// Strictly stays inside |nx| <= 0.54, ny in [-0.48..+0.44] safe zone!
// ============================================================================
function drawBaseLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  faceType: FaceTypeId,
  mood: CanonicalFaceMood,
  pose: BrowLidPose,
  noBlush: boolean,
): void {
  ctx.clearRect(0, 0, w, h);

  const eyeCenterX = faceType === 'classic_toon' ? 0.245 : 0.255;
  const browHalfSpan = faceType === 'sharp_anime' ? 0.175 : faceType === 'feminine_lash' ? 0.165 : 0.155;
  // Safe-zone clamp ensures brow tails never exceed |nx| <= 0.54
  const clampedHalfSpan = Math.min(browHalfSpan, 0.52 - eyeCenterX);

  const browThickness =
    faceType === 'sharp_anime'
      ? 22
      : faceType === 'feminine_lash'
        ? 11
        : faceType === 'deadpan_comedy'
          ? 15
          : 19;

  ctx.save();
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawSingleBrow = (side: -1 | 1) => {
    const cx = side * eyeCenterX;
    const cy = Math.min(0.42, Math.max(0.22, side === -1 ? pose.lBrowY : pose.rBrowY));
    const tilt = side === -1 ? pose.lBrowTilt : pose.rBrowTilt;
    const arch = pose.browArch;

    // Inner edge is toward x=0, outer edge is toward side * 0.52
    const innerX = cx - side * clampedHalfSpan * 0.92;
    const outerX = cx + side * clampedHalfSpan;
    const dyTilt = tilt * 0.088;

    const innerY = cy - dyTilt * 0.65;
    const outerY = cy + dyTilt * 0.55;
    const ctrlX = cx + side * clampedHalfSpan * 0.08;
    const ctrlY = (innerY + outerY) * 0.5 + arch * 0.095;

    const p0x = nxToPx(innerX, w);
    const p0y = nyToPx(innerY, BASE_Y_MIN, BASE_Y_MAX, h);
    const pcx = nxToPx(ctrlX, w);
    const pcy = nyToPx(ctrlY, BASE_Y_MIN, BASE_Y_MAX, h);
    const p1x = nxToPx(outerX, w);
    const p1y = nyToPx(outerY, BASE_Y_MIN, BASE_Y_MAX, h);

    if (faceType === 'sharp_anime') {
      // Tapered sharp anime brow blade (thicker near inner brow, tapering crisp at outer tail)
      ctx.beginPath();
      ctx.moveTo(p0x, p0y - browThickness * 0.58);
      ctx.quadraticCurveTo(pcx, pcy - browThickness * 0.52, p1x, p1y - browThickness * 0.16);
      ctx.lineTo(p1x, p1y + browThickness * 0.18);
      ctx.quadraticCurveTo(pcx, pcy + browThickness * 0.42, p0x, p0y + browThickness * 0.52);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.lineWidth = browThickness;
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.quadraticCurveTo(pcx, pcy, p1x, p1y);
      ctx.stroke();
    }
  };

  drawSingleBrow(-1);
  drawSingleBrow(1);

  // Subtle stylized anime nose dot/shadow (keeps face grounded & readable in 3/4 view)
  if (faceType === 'sharp_anime' || faceType === 'feminine_lash') {
    const noseX = nxToPx(0.012, w);
    const noseY = nyToPx(-0.075, BASE_Y_MIN, BASE_Y_MAX, h);
    ctx.strokeStyle = 'rgba(22, 18, 30, 0.58)';
    ctx.lineWidth = faceType === 'sharp_anime' ? 7 : 5.5;
    ctx.beginPath();
    ctx.moveTo(noseX, noseY - 9);
    ctx.lineTo(noseX - 5, noseY + 7);
    ctx.stroke();
  }

  // Tired under-eye shadow strokes for Exhausted mood (especially signature on Deadpan & Sharp)
  if (mood === 'exhausted' || mood === 'strained') {
    ctx.strokeStyle = 'rgba(30, 27, 46, 0.42)';
    ctx.lineWidth = 6.5;
    for (const side of [-1, 1] as const) {
      const ex = nxToPx(side * eyeCenterX, w);
      const ey = nyToPx(-0.018, BASE_Y_MIN, BASE_Y_MAX, h);
      ctx.beginPath();
      ctx.moveTo(ex - 42, ey - 2);
      ctx.quadraticCurveTo(ex, ey + 14, ex + 42, ey - 2);
      ctx.stroke();
    }
  }

  // Cheek blush: rosy ovals for Classic Toon, delicate diagonal blush marks for Feminine happy
  if (!noBlush) {
    if (faceType === 'classic_toon' && (mood === 'happy' || mood === 'eureka' || mood === 'shocked')) {
      ctx.fillStyle = BLUSH_PINK;
      for (const side of [-1, 1] as const) {
        const bx = nxToPx(side * 0.405, w);
        const by = nyToPx(-0.105, BASE_Y_MIN, BASE_Y_MAX, h);
        ctx.beginPath();
        ctx.ellipse(bx, by, 44, 24, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (faceType === 'feminine_lash' && (mood === 'happy' || mood === 'eureka')) {
      ctx.fillStyle = BLUSH_SOFT;
      for (const side of [-1, 1] as const) {
        const bx = nxToPx(side * 0.395, w);
        const by = nyToPx(-0.085, BASE_Y_MIN, BASE_Y_MAX, h);
        ctx.beginPath();
        ctx.ellipse(bx, by, 38, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.36)';
        ctx.lineWidth = 4;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(bx + k * 14 - 4, by + 7);
          ctx.lineTo(bx + k * 14 + 4, by - 7);
          ctx.stroke();
        }
      }
    }
  }

  ctx.restore();
}

// ============================================================================
// LAYER 2 DRAWING: DYNAMIC EYES, PUPILS, LIDS, WINGED LASHES & BLINKS (512x256)
// Cropped strictly to eye band y in [-0.10..+0.36] Ry -> huge sharp pixel density!
// ============================================================================
function drawEyesLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  faceType: FaceTypeId,
  mood: CanonicalFaceMood,
  eyeRule: EyeControlRule,
  pose: BrowLidPose,
  blinkVal: number,
  gazeX: number,
  gazeY: number,
): void {
  ctx.clearRect(0, 0, w, h);

  const eyeCenterX = faceType === 'classic_toon' ? 0.245 : 0.255;
  const eyeCenterY = 0.115;

  const isClosedShut = eyeRule === 'LOCKED_SHUT' || (eyeRule === 'FREE' && blinkVal > 0.86);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const side of [-1, 1] as const) {
    const cx = nxToPx(side * eyeCenterX, w);
    const cy = nyToPx(eyeCenterY, EYE_Y_MIN, EYE_Y_MAX, h);

    // 1. LOCKED_SHUT OR FULL BLINK -> Crisp curved closed-eye arcs (NEVER squashed eyeballs!)
    if (isClosedShut) {
      ctx.strokeStyle = INK;
      if (eyeRule === 'LOCKED_SHUT' && mood === 'strained') {
        // Comic wince "> <"
        ctx.lineWidth = faceType === 'feminine_lash' ? 10 : 12;
        const dir = -side; // points inward toward nose
        ctx.beginPath();
        ctx.moveTo(cx - dir * 32, cy - 28);
        ctx.lineTo(cx + dir * 24, cy);
        ctx.lineTo(cx - dir * 32, cy + 28);
        ctx.stroke();
      } else if (eyeRule === 'LOCKED_SHUT' && mood === 'happy') {
        if (faceType === 'feminine_lash') {
          // Graceful upturned feminine happy arc + winged lash flick
          ctx.lineWidth = 10.5;
          ctx.beginPath();
          ctx.moveTo(cx - 38, cy + 12);
          ctx.quadraticCurveTo(cx, cy - 30, cx + 38, cy + 12);
          ctx.stroke();
          // Winged outer corner flick (stays strictly inside safe zone!)
          ctx.lineWidth = 8.5;
          ctx.beginPath();
          ctx.moveTo(cx + side * 34, cy + 9);
          ctx.lineTo(cx + side * 49, cy - 5);
          ctx.stroke();
        } else {
          // Classic Toon joyful "^ ^" arch
          ctx.lineWidth = 12.5;
          ctx.beginPath();
          ctx.moveTo(cx - 34, cy + 18);
          ctx.quadraticCurveTo(cx, cy - 36, cx + 34, cy + 18);
          ctx.stroke();
        }
      } else {
        // Signature closed-eye blink matching each Face Type!
        if (faceType === 'sharp_anime') {
          ctx.lineWidth = 12;
          ctx.beginPath();
          ctx.moveTo(cx - 42, cy + 2);
          ctx.quadraticCurveTo(cx, cy + 15, cx + 42, cy - 3);
          ctx.stroke();
        } else if (faceType === 'feminine_lash') {
          ctx.lineWidth = 10.5;
          ctx.beginPath();
          ctx.moveTo(cx - 38, cy + 2);
          ctx.quadraticCurveTo(cx, cy + 19, cx + 38, cy + 2);
          ctx.stroke();
          // Outer winged lash tip
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.moveTo(cx + side * 34, cy + 3);
          ctx.lineTo(cx + side * 48, cy - 8);
          ctx.stroke();
        } else if (faceType === 'deadpan_comedy') {
          ctx.lineWidth = 11;
          ctx.beginPath();
          ctx.moveTo(cx - 40, cy + 6);
          ctx.lineTo(cx + 40, cy + 6);
          ctx.stroke();
        } else {
          // classic_toon soft downward curve blink
          ctx.lineWidth = 11;
          ctx.beginPath();
          ctx.moveTo(cx - 34, cy + 4);
          ctx.quadraticCurveTo(cx, cy + 18, cx + 34, cy + 4);
          ctx.stroke();
        }
      }
      continue;
    }

    // 2. OPEN / PARTIALLY BLINKING EYES (DISTINCT GEOMETRY PER FACE TYPE)
    const effectiveBlink = eyeRule === 'FREE' ? blinkVal : 0;
    const openFrac = Math.max(0.12, 1 - effectiveBlink);

    // Derp subtle eye asymmetry
    const derpScale = mood === 'derp' ? (side === -1 ? 1.12 : 0.84) : 1.0;
    const derpShiftX = mood === 'derp' ? side * 14 : 0;
    const derpShiftY = mood === 'derp' ? side * 9 : 0;

    const gxPx = gazeX * 22 + derpShiftX;
    const gyPx = -gazeY * 14 + derpShiftY;

    if (faceType === 'sharp_anime') {
      // SHARP SERIOUS: Angled narrow almond anime eye with thick slanted dark upper lash bar
      const rx = 46;
      const ry = 42 * pose.eyeScaleY * openFrac * derpScale;
      const slant = side * (pose.lidAngle * 18); // inner corner lower, outer corner sharp

      // Clipping region for crisp almond eye aperture
      ctx.save();
      ctx.beginPath();
      const topLidY = cy - ry + ry * 1.15 * Math.min(0.68, pose.lidDrop + effectiveBlink * 0.55);
      const botY = cy + ry * 0.92;
      ctx.moveTo(cx - rx, topLidY - slant * 0.65);
      ctx.quadraticCurveTo(cx, topLidY - 12, cx + rx, topLidY + slant * 0.65);
      ctx.quadraticCurveTo(cx + rx * 0.72, botY, cx, botY + 2);
      ctx.quadraticCurveTo(cx - rx * 0.72, botY, cx - rx, topLidY - slant * 0.65);
      ctx.closePath();

      ctx.fillStyle = SCLERA;
      ctx.fill();
      ctx.clip();

      // Subtle upper lid shadow cast across top of sclera
      ctx.fillStyle = 'rgba(22, 18, 30, 0.12)';
      ctx.fillRect(cx - rx - 4, topLidY - 14, rx * 2 + 8, 22);

      // Piercing dark iris + deeper core pupil + sharp tiny catchlight
      const irisR = 22 * pose.pupilScale;
      const px = cx + gxPx * 0.85;
      const py = cy + 3 + gyPx * 0.75;
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.ellipse(px, py, irisR * 0.94, irisR * 1.06, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(px, py, irisR * 0.56, 0, Math.PI * 2);
      ctx.fill();

      // Crisp anime catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px - irisR * 0.34, py - irisR * 0.34, Math.max(3.5, irisR * 0.25), 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Thick angled upper lash bar + crisp thin lower rim
      ctx.strokeStyle = INK;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(cx - rx - 2, topLidY - slant * 0.65);
      ctx.quadraticCurveTo(cx, topLidY - 12, cx + rx + 2, topLidY + slant * 0.65);
      ctx.stroke();

      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.68, botY - 4);
      ctx.quadraticCurveTo(cx, botY + 3, cx + rx * 0.68, botY - 4);
      ctx.stroke();
    } else if (faceType === 'feminine_lash') {
      // FEMININE WINGED: Tall glossy anime eye + sweeping winged eyeliner flick + lower lash tick
      const rx = 44;
      const ry = 54 * pose.eyeScaleY * openFrac * derpScale;
      const topDrop = ry * 1.15 * Math.min(0.65, pose.lidDrop + effectiveBlink * 0.6);
      const topY = cy - ry + topDrop;
      const botY = cy + ry * 0.88;
      const slant = side * pose.lidAngle * 14;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy + 4);
      ctx.quadraticCurveTo(cx - rx * 0.5, topY - 14 - slant, cx, topY - 12);
      ctx.quadraticCurveTo(cx + rx * 0.5, topY - 14 + slant, cx + rx, cy + 4);
      ctx.quadraticCurveTo(cx, botY + 10, cx - rx, cy + 4);
      ctx.closePath();

      ctx.fillStyle = SCLERA;
      ctx.fill();
      ctx.clip();

      // Soft upper lash shadow band
      ctx.fillStyle = 'rgba(30, 22, 48, 0.11)';
      ctx.fillRect(cx - rx - 4, topY - 18, rx * 2 + 8, 26);

      // Large glossy iris with rich upper-to-lower depth + dual anime catchlights
      const irisRx = 26 * pose.pupilScale;
      const irisRy = 31 * pose.pupilScale;
      const px = cx + gxPx * 0.8;
      const py = cy + 4 + gyPx * 0.7;

      const grad = ctx.createLinearGradient(px, py - irisRy, px, py + irisRy);
      grad.addColorStop(0, '#161224');
      grad.addColorStop(0.55, '#2d2446');
      grad.addColorStop(1, '#5b4b7a');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(px, py, irisRx, irisRy, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(px, py - 1, irisRx * 0.52, irisRy * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dual glossy catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(px - irisRx * 0.38, py - irisRy * 0.36, 7.5, 9, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px + irisRx * 0.32, py + irisRy * 0.36, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Sweeping winged upper eyeliner curve
      ctx.strokeStyle = INK;
      ctx.lineWidth = 12.5;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.96, cy + 4);
      ctx.quadraticCurveTo(cx - rx * 0.48, topY - 15 - slant, cx, topY - 12);
      ctx.quadraticCurveTo(cx + rx * 0.48, topY - 15 + slant, cx + rx * 0.98, cy + 2);
      ctx.stroke();

      // Upturned outer winged eyeliner flick (kept inside safe zone!)
      ctx.fillStyle = INK;
      const outerCornerX = cx + side * rx * 0.95;
      ctx.beginPath();
      ctx.moveTo(outerCornerX - side * 6, cy - 6);
      ctx.quadraticCurveTo(outerCornerX + side * 12, cy - 8, outerCornerX + side * 20, cy - 18);
      ctx.quadraticCurveTo(outerCornerX + side * 10, cy + 5, outerCornerX - side * 4, cy + 6);
      ctx.closePath();
      ctx.fill();

      // Delicate lower lash rim
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.55, botY - 1);
      ctx.quadraticCurveTo(cx, botY + 5, cx + rx * 0.55, botY - 1);
      ctx.stroke();
    } else if (faceType === 'deadpan_comedy') {
      // DEADPAN DRY: Heavy flat horizontal half-lid slicing cleanly across oval sclera
      const rx = 44;
      const ry = 46 * pose.eyeScaleY * openFrac * derpScale;
      const halfLidY =
        mood === 'shocked' || mood === 'eureka'
          ? cy - ry - 4
          : cy - ry + ry * 1.82 * Math.min(0.84, pose.lidDrop + effectiveBlink * 0.55);
      const slant = side * pose.lidAngle * 14;

      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = SCLERA;
      ctx.fill();
      ctx.clip();

      // Compact deadpan centered pupil
      const pupilR = 13.5 * pose.pupilScale;
      const px = cx + gxPx * 0.85;
      const py = Math.max(halfLidY + pupilR * 0.5, cy + 6 + gyPx * 0.7);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(px, py, pupilR, 0, Math.PI * 2);
      ctx.fill();

      // Clear above the flat half-lid so the head's own halftone shading shows right down to the lid line!
      if (mood !== 'shocked' && mood !== 'eureka') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.moveTo(cx - rx - 10, cy - ry - 20);
        ctx.lineTo(cx + rx + 10, cy - ry - 20);
        ctx.lineTo(cx + rx + 10, halfLidY + slant);
        ctx.lineTo(cx - rx - 10, halfLidY - slant);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Crisp lower/side outline + heavy straight flat lid stroke
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8.5;
      if (mood === 'shocked' || mood === 'eureka') {
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Draw lower arc below half-lid cleanly
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx - rx - 10, halfLidY - slant);
        ctx.lineTo(cx + rx + 10, halfLidY + slant);
        ctx.lineTo(cx + rx + 10, cy + ry + 20);
        ctx.lineTo(cx - rx - 10, cy + ry + 20);
        ctx.closePath();
        ctx.clip();
        ctx.beginPath();
        ctx.ellipse(cx, cy + 2, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Signature heavy deadpan flat horizontal upper lid line
        ctx.lineWidth = 11.5;
        ctx.beginPath();
        ctx.moveTo(cx - rx - 4, halfLidY - slant);
        ctx.lineTo(cx + rx + 4, halfLidY + slant);
        ctx.stroke();
      }
    } else {
      // CLASSIC TOON: Lively tall ink-oval eyes (or big ringed comic sclera on Shocked / Eureka!)
      const useBigSclera = mood === 'shocked' || mood === 'eureka' || mood === 'exhausted' || mood === 'derp';
      if (useBigSclera) {
        const rx = 43;
        const ry = 55 * pose.eyeScaleY * openFrac * derpScale;
        ctx.fillStyle = SCLERA;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const px = cx + gxPx * 0.8;
        const py = cy + gyPx * 0.7;
        if (mood === 'eureka') {
          // 4-point comic spark highlight inside eye
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(px, py, 21, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const r = k % 2 === 0 ? 15 : 5.5;
            const a = (k / 8) * Math.PI * 2;
            const sx = px + Math.cos(a) * r;
            const sy = py + Math.sin(a) * r;
            if (k === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.arc(px, py, 14 * pose.pupilScale, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px - 5, py - 5, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Classic lively solid-ink oval toon eye with crisp glossy catchlight
        const rx = 28 * derpScale;
        const ry = 46 * pose.eyeScaleY * openFrac * derpScale;
        const px = cx + gxPx * 0.65;
        const py = cy + gyPx * 0.55;

        ctx.save();
        ctx.beginPath();
        ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = INK;
        ctx.fill();

        // Glossy cartoon shine
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(px - rx * 0.34, py - ry * 0.32, 8.5, 11, -0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px + rx * 0.25, py + ry * 0.28, 4, 0, Math.PI * 2);
        ctx.fill();

        // Top lid cut for angry/focused/smirk
        if (pose.lidDrop > 0.12) {
          const cutY = py - ry + ry * 1.4 * pose.lidDrop;
          const slant = side * pose.lidAngle * 18;
          ctx.globalCompositeOperation = 'destination-out';
          ctx.beginPath();
          ctx.moveTo(px - rx - 10, py - ry - 10);
          ctx.lineTo(px + rx + 10, py - ry - 10);
          ctx.lineTo(px + rx + 10, cutY + slant);
          ctx.lineTo(px - rx - 10, cutY - slant);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  ctx.restore();
}

// ============================================================================
// LAYER 3 DRAWING: COMPLETE 10-MOOD x 4-VISEME MOUTH RENDERER (512x256)
// Supports alpha crossfading between outgoing & incoming moods during 220ms blend!
// ============================================================================
function drawSingleMouth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  faceType: FaceTypeId,
  mood: CanonicalFaceMood,
  viseme: MouthViseme,
  alpha: number,
): void {
  if (alpha <= 0.01) return;

  const cx = nxToPx(0, w);
  const cy = nyToPx(-0.31, MOUTH_Y_MIN, MOUTH_Y_MAX, h);
  const isSharp = faceType === 'sharp_anime';
  const isFem = faceType === 'feminine_lash';
  const isDeadpan = faceType === 'deadpan_comedy';
  const strokeW = isFem ? 8.5 : isSharp ? 10 : 10.5;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = INK;
  ctx.lineWidth = strokeW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawOpenCavity = (
    rx: number,
    ry: number,
    opts?: {
      topCurve?: number; // positive = arch up (smile), negative = frown/angry
      teeth?: boolean;
      tongue?: boolean;
      gritted?: boolean;
      skewY?: number;
    },
  ) => {
    const topC = opts?.topCurve ?? 0;
    const skew = opts?.skewY ?? 0;
    ctx.save();
    ctx.beginPath();
    if (opts?.gritted) {
      // Stylized anime clenched teeth box with rounded corners
      const r = Math.min(14, ry * 0.45);
      ctx.roundRect(cx - rx, cy - ry, rx * 2, ry * 2, r);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.stroke();
      // Vertical tooth dividers + horizontal bite line
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(cx - rx + 4, cy);
      ctx.lineTo(cx + rx - 4, cy);
      for (const tx of [-0.52, -0.18, 0.18, 0.52]) {
        ctx.moveTo(cx + rx * tx, cy - ry + 3);
        ctx.lineTo(cx + rx * tx, cy + ry - 3);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.moveTo(cx - rx, cy - skew);
    ctx.quadraticCurveTo(cx, cy - ry * 0.65 - topC, cx + rx, cy + skew);
    ctx.quadraticCurveTo(cx, cy + ry * 1.35 - topC * 0.3, cx - rx, cy - skew);
    ctx.closePath();

    ctx.fillStyle = MOUTH_CAVITY;
    ctx.fill();

    ctx.save();
    ctx.clip();
    if (opts?.teeth) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - rx - 6, cy - ry - 12, rx * 2 + 12, ry * 0.72 + 10);
    }
    if (opts?.tongue) {
      ctx.fillStyle = MOUTH_TONGUE;
      ctx.beginPath();
      ctx.ellipse(cx, cy + ry * 0.92, rx * 0.62, ry * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.stroke();
    ctx.restore();
  };

  // Switch cleanly across ALL 10 canonical moods × 4 visemes
  switch (mood) {
    case 'happy': {
      if (viseme === 'closed') {
        // True upturned anime smile arc
        const span = isFem ? 44 : isSharp ? 42 : 52;
        const drop = isFem ? 28 : isSharp ? 20 : 34;
        ctx.beginPath();
        ctx.moveTo(cx - span, cy - 10);
        ctx.quadraticCurveTo(cx, cy + drop, cx + span, cy - 10);
        ctx.stroke();
      } else if (viseme === 'small_o') {
        drawOpenCavity(26, 22, { topCurve: -6, tongue: true });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(58, 30, { topCurve: -12, teeth: true, tongue: true });
      } else {
        // wide_ah: Bright anime D-grin with white teeth bar & coral tongue!
        drawOpenCavity(isDeadpan ? 36 : 56, isDeadpan ? 26 : 44, {
          topCurve: -14,
          teeth: !isDeadpan,
          tongue: true,
        });
      }
      break;
    }

    case 'smirk': {
      if (viseme === 'closed') {
        // Asymmetric cocky smirk pulled up on right corner + tiny lower lip accent
        const span = isSharp ? 46 : 42;
        ctx.beginPath();
        ctx.moveTo(cx - span * 0.78, cy + 12);
        ctx.quadraticCurveTo(cx + 8, cy + 16, cx + span, cy - 18);
        ctx.stroke();
        if (isSharp || isFem) {
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(cx - 8, cy + 25);
          ctx.lineTo(cx + 12, cy + 23);
          ctx.stroke();
        }
      } else if (viseme === 'small_o') {
        drawOpenCavity(26, 18, { skewY: -10 });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(48, 22, { skewY: -12, teeth: true });
      } else {
        drawOpenCavity(46, 30, { skewY: -12, teeth: true, tongue: true });
      }
      break;
    }

    case 'angry': {
      if (viseme === 'closed') {
        // Sharp downturned snarl
        const span = isDeadpan ? 40 : 46;
        ctx.beginPath();
        ctx.moveTo(cx - span, cy + 16);
        ctx.quadraticCurveTo(cx, cy - 22, cx + span, cy + 14);
        ctx.stroke();
      } else if (viseme === 'small_o') {
        drawOpenCavity(28, 22, { topCurve: 14 });
      } else if (viseme === 'wide_ee') {
        // Clenched gritted anime teeth box
        drawOpenCavity(52, 22, { gritted: true });
      } else {
        // Fierce angular shout with bared upper teeth
        drawOpenCavity(54, 42, { topCurve: 20, teeth: true, tongue: true });
      }
      break;
    }

    case 'shocked': {
      if (viseme === 'closed') {
        if (isDeadpan) {
          // Tiny deadpan shocked 'o'
          ctx.fillStyle = MOUTH_CAVITY;
          ctx.beginPath();
          ctx.ellipse(cx, cy + 4, 15, 19, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (isSharp) {
          // Compact tense gasp
          drawOpenCavity(28, 24, { topCurve: 10 });
        } else {
          // Classic Toon / Feminine startled open gasp
          drawOpenCavity(34, isFem ? 34 : 52, { topCurve: 8, tongue: true });
        }
      } else if (viseme === 'small_o') {
        drawOpenCavity(24, 30, { topCurve: 6 });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(46, 36, { topCurve: 10, teeth: true });
      } else {
        drawOpenCavity(42, isDeadpan ? 28 : 56, { topCurve: 10, tongue: true });
      }
      break;
    }

    case 'exhausted': {
      if (viseme === 'closed') {
        // Wavy drooping sigh line
        ctx.beginPath();
        ctx.moveTo(cx - 42, cy + 12);
        ctx.bezierCurveTo(cx - 18, cy - 8, cx + 18, cy + 18, cx + 42, cy + 2);
        ctx.stroke();
      } else if (viseme === 'small_o') {
        drawOpenCavity(24, 18, { topCurve: 8 });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(44, 18, { topCurve: 6 });
      } else {
        drawOpenCavity(42, 30, { topCurve: 12, tongue: true });
      }
      break;
    }

    case 'eureka': {
      if (viseme === 'closed') {
        drawOpenCavity(42, 28, { topCurve: -10, teeth: true, tongue: true });
      } else if (viseme === 'small_o') {
        drawOpenCavity(26, 26, { tongue: true });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(54, 28, { topCurve: -10, teeth: true, tongue: true });
      } else {
        drawOpenCavity(54, 44, { topCurve: -12, teeth: true, tongue: true });
      }
      break;
    }

    case 'strained': {
      if (viseme === 'closed' || viseme === 'wide_ee') {
        drawOpenCavity(52, 21, { gritted: true });
      } else if (viseme === 'small_o') {
        drawOpenCavity(26, 20, { topCurve: 12 });
      } else {
        drawOpenCavity(52, 36, { topCurve: 16, teeth: true, tongue: true });
      }
      break;
    }

    case 'derp': {
      if (viseme === 'closed') {
        // Goofy lopsided wiggle
        ctx.beginPath();
        ctx.moveTo(cx - 40, cy + 6);
        ctx.quadraticCurveTo(cx - 14, cy + 22, cx, cy + 4);
        ctx.quadraticCurveTo(cx + 18, cy - 12, cx + 42, cy + 10);
        ctx.stroke();
      } else if (viseme === 'small_o') {
        drawOpenCavity(24, 22, { skewY: 10 });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(48, 24, { skewY: 8, teeth: true });
      } else {
        drawOpenCavity(44, 38, { skewY: 8, tongue: true });
      }
      break;
    }

    case 'focused': {
      if (viseme === 'closed') {
        // Crisp composed determined line with tiny downward-corner tension
        const span = isSharp ? 42 : 36;
        ctx.beginPath();
        ctx.moveTo(cx - span, cy + 4);
        ctx.quadraticCurveTo(cx, cy - 4, cx + span, cy + 4);
        ctx.stroke();
      } else if (viseme === 'small_o') {
        drawOpenCavity(24, 18, { topCurve: 4 });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(44, 20, { topCurve: 2, teeth: true });
      } else {
        drawOpenCavity(44, 32, { topCurve: 4, teeth: true, tongue: true });
      }
      break;
    }

    case 'neutral':
    default: {
      if (viseme === 'closed') {
        if (isDeadpan) {
          // Bone-dry flat deadpan line
          ctx.beginPath();
          ctx.moveTo(cx - 38, cy + 2);
          ctx.lineTo(cx + 38, cy + 2);
          ctx.stroke();
        } else if (isFem) {
          // Soft delicate neutral smile hint
          ctx.beginPath();
          ctx.moveTo(cx - 32, cy - 2);
          ctx.quadraticCurveTo(cx, cy + 12, cx + 32, cy - 2);
          ctx.stroke();
        } else {
          // Clean composed anime neutral line
          ctx.beginPath();
          ctx.moveTo(cx - 34, cy);
          ctx.quadraticCurveTo(cx, cy + 8, cx + 34, cy);
          ctx.stroke();
        }
      } else if (viseme === 'small_o') {
        drawOpenCavity(22, 20, { tongue: true });
      } else if (viseme === 'wide_ee') {
        drawOpenCavity(42, 19, { teeth: true });
      } else {
        drawOpenCavity(42, 32, { teeth: true, tongue: true });
      }
      break;
    }
  }

  ctx.restore();
}

// ============================================================================
// MAIN CLASS: CurvedAnimeFaceRig (3-LAYER ZERO-STUTTER RIG)
// ============================================================================
export interface CurvedAnimeFaceUpdateOpts {
  noBlush?: boolean;
  naturalEyes?: boolean;
  sharpSerious?: boolean;
  wingedLashes?: boolean;
  faceType?: FaceTypeId;
  mouthOpenAmount?: number;
  eyeLookY?: number;
}

export class CurvedAnimeFaceRig {
  public readonly group: THREE.Group;

  // Layer 1: Base brows/nose/cheeks (1024x1024, +0.0035, renderOrder=1)
  private readonly baseCanvas: ReturnType<typeof create2dCanvas>;
  private readonly baseCtx: CanvasRenderingContext2D;
  private readonly baseTex: THREE.CanvasTexture;
  private readonly baseMesh: THREE.Mesh;

  // Layer 2: Dynamic eyes/lids/lashes (512x256, +0.0048, renderOrder=2)
  private readonly eyeCanvas: ReturnType<typeof create2dCanvas>;
  private readonly eyeCtx: CanvasRenderingContext2D;
  private readonly eyeTex: THREE.CanvasTexture;
  private readonly eyeMesh: THREE.Mesh;

  // Layer 3: Dynamic mouth band (512x256, +0.0044, renderOrder=3)
  private readonly mouthCanvas: ReturnType<typeof create2dCanvas>;
  private readonly mouthCtx: CanvasRenderingContext2D;
  private readonly mouthTex: THREE.CanvasTexture;
  private readonly mouthMesh: THREE.Mesh;

  private readonly disposables: Array<{ dispose(): void }> = [];

  // Smooth transition & dirty-cache state (zero GC in update loop!)
  private activeMood: CanonicalFaceMood = 'neutral';
  private prevMood: CanonicalFaceMood = 'neutral';
  private moodBlend = 1.0;
  private readonly fromPose: BrowLidPose;
  private readonly toPose: BrowLidPose;
  private readonly curPose: BrowLidPose;
  private dampedBlink = 0;
  private dampedGazeX = 0;
  private dampedGazeY = 0;

  private lastBaseKey = '';
  private lastEyeKey = '';
  private lastMouthKey = '';

  constructor(headRx = 0.26, headRy = 0.245, headRz = 0.23) {
    this.group = new THREE.Group();
    this.group.name = 'curved_anime_face_rig';

    // Initialize pose scratch buffers
    this.fromPose = getTargetBrowLidPose('sharp_anime', 'neutral');
    this.toPose = getTargetBrowLidPose('sharp_anime', 'neutral');
    this.curPose = getTargetBrowLidPose('sharp_anime', 'neutral');

    // Layer 1: Base (1024x1024)
    this.baseCanvas = create2dCanvas(1024, 1024);
    this.baseCtx = get2dContext(this.baseCanvas) as CanvasRenderingContext2D;
    this.baseTex = createCanvasTexture(this.baseCanvas);
    this.baseTex.colorSpace = THREE.SRGBColorSpace;
    this.baseTex.generateMipmaps = false;
    this.baseTex.minFilter = THREE.LinearFilter;
    this.baseTex.magFilter = THREE.LinearFilter;

    const baseGeo = createOrthographicFaceBandGeometry(
      headRx,
      headRy,
      headRz,
      CROP_X,
      BASE_Y_MIN,
      BASE_Y_MAX,
      0.0035,
      20,
      18,
    );
    const baseMat = new THREE.MeshBasicMaterial({
      map: this.baseTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.baseMesh = new THREE.Mesh(baseGeo, baseMat);
    this.baseMesh.renderOrder = 1;
    this.baseMesh.castShadow = false;
    this.baseMesh.receiveShadow = false;

    // Layer 2: Dynamic Eyes/Lids (512x256, eye band)
    this.eyeCanvas = create2dCanvas(512, 256);
    this.eyeCtx = get2dContext(this.eyeCanvas) as CanvasRenderingContext2D;
    this.eyeTex = createCanvasTexture(this.eyeCanvas);
    this.eyeTex.colorSpace = THREE.SRGBColorSpace;
    this.eyeTex.generateMipmaps = false;
    this.eyeTex.minFilter = THREE.LinearFilter;
    this.eyeTex.magFilter = THREE.LinearFilter;

    const eyeGeo = createOrthographicFaceBandGeometry(
      headRx,
      headRy,
      headRz,
      CROP_X,
      EYE_Y_MIN,
      EYE_Y_MAX,
      0.0048,
      20,
      10,
    );
    const eyeMat = new THREE.MeshBasicMaterial({
      map: this.eyeTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.eyeMesh = new THREE.Mesh(eyeGeo, eyeMat);
    this.eyeMesh.renderOrder = 2;
    this.eyeMesh.castShadow = false;
    this.eyeMesh.receiveShadow = false;

    // Layer 3: Dynamic Mouth Band (512x256, mouth band)
    this.mouthCanvas = create2dCanvas(512, 256);
    this.mouthCtx = get2dContext(this.mouthCanvas) as CanvasRenderingContext2D;
    this.mouthTex = createCanvasTexture(this.mouthCanvas);
    this.mouthTex.colorSpace = THREE.SRGBColorSpace;
    this.mouthTex.generateMipmaps = false;
    this.mouthTex.minFilter = THREE.LinearFilter;
    this.mouthTex.magFilter = THREE.LinearFilter;

    const mouthGeo = createOrthographicFaceBandGeometry(
      headRx,
      headRy,
      headRz,
      CROP_X,
      MOUTH_Y_MIN,
      MOUTH_Y_MAX,
      0.0044,
      18,
      10,
    );
    const mouthMat = new THREE.MeshBasicMaterial({
      map: this.mouthTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2.5,
      polygonOffsetUnits: -2.5,
    });
    this.mouthMesh = new THREE.Mesh(mouthGeo, mouthMat);
    this.mouthMesh.renderOrder = 3;
    this.mouthMesh.castShadow = false;
    this.mouthMesh.receiveShadow = false;

    this.group.add(this.baseMesh, this.eyeMesh, this.mouthMesh);
    this.disposables.push(
      baseGeo,
      baseMat,
      this.baseTex,
      eyeGeo,
      eyeMat,
      this.eyeTex,
      mouthGeo,
      mouthMat,
      this.mouthTex,
    );
  }

  public update(
    exprHint: string,
    isTalking: boolean,
    blink: boolean,
    timeSec: number,
    dt: number,
    eyeLookX = 0,
    faceOpts?: CurvedAnimeFaceUpdateOpts,
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const faceType: FaceTypeId =
      faceOpts?.faceType ??
      (faceOpts?.wingedLashes
        ? 'feminine_lash'
        : faceOpts?.sharpSerious
          ? 'sharp_anime'
          : 'classic_toon');

    const targetMood = resolveCanonicalFaceMood(exprHint);
    const noBlush = Boolean(faceOpts?.noBlush) || faceType === 'sharp_anime' || faceType === 'deadpan_comedy';

    // Detect mood change -> start smooth 220ms parametric brow/lid + alpha-crossfade mouth transition
    if (targetMood !== this.activeMood) {
      this.prevMood = this.activeMood;
      this.activeMood = targetMood;
      Object.assign(this.fromPose, this.curPose);
      Object.assign(this.toPose, getTargetBrowLidPose(faceType, targetMood));
      this.moodBlend = 0;
    } else {
      // Keep target synced if faceType switched while mood name stayed same
      Object.assign(this.toPose, getTargetBrowLidPose(faceType, targetMood));
    }

    if (this.moodBlend < 1) {
      this.moodBlend = Math.min(1, this.moodBlend + safeDt / MOOD_BLEND_DURATION);
    }
    const easeT = 1 - Math.pow(1 - this.moodBlend, 3);
    lerpBrowLid(this.fromPose, this.toPose, easeT, this.curPose);

    // Contract 3: Blink vs. Expression Eye Control Rule
    const eyeRule = getEyeControlRule(faceType, this.activeMood);
    const targetBlink = eyeRule === 'FREE' ? (blink ? 1 : 0) : 0;
    const blinkRate = blink ? 28 : 20;
    this.dampedBlink = THREE.MathUtils.damp(this.dampedBlink, targetBlink, blinkRate, safeDt);
    if (Math.abs(this.dampedBlink - targetBlink) < 0.015) this.dampedBlink = targetBlink;

    // Smooth damped gaze tracking
    const targetGX = THREE.MathUtils.clamp(eyeLookX, -1, 1);
    const targetGY = THREE.MathUtils.clamp(faceOpts?.eyeLookY ?? 0, -1, 1);
    this.dampedGazeX = THREE.MathUtils.damp(this.dampedGazeX, targetGX, 12, safeDt);
    this.dampedGazeY = THREE.MathUtils.damp(this.dampedGazeY, targetGY, 12, safeDt);
    if (Math.abs(this.dampedGazeX - targetGX) < 0.008) this.dampedGazeX = targetGX;
    if (Math.abs(this.dampedGazeY - targetGY) < 0.008) this.dampedGazeY = targetGY;

    // Contract 4: Talking Viseme Channel (Mouth Only — never overrides eyes/brows!)
    let viseme: MouthViseme = 'closed';
    if (faceOpts?.mouthOpenAmount !== undefined) {
      const m = THREE.MathUtils.clamp(faceOpts.mouthOpenAmount, 0, 1);
      viseme = m < 0.14 ? 'closed' : m < 0.44 ? 'small_o' : m < 0.74 ? 'wide_ee' : 'wide_ah';
    } else if (isTalking) {
      // Rhythmic 4-viseme speech cadence (~6-7 syllables/sec)
      const wave = Math.sin(timeSec * 15.5) * 0.62 + Math.sin(timeSec * 24.3 + 0.9) * 0.38;
      if (wave < -0.28) viseme = 'closed';
      else if (wave < 0.15) viseme = 'small_o';
      else if (wave < 0.52) viseme = 'wide_ee';
      else viseme = 'wide_ah';
    }

    // ---- LAYER 1 (BASE 1024x1024): Brows, Nose, Cheeks (ZERO redraws during speech/blink/gaze!) ----
    const blendBucket = Math.round(easeT * 12);
    const baseKey = `${faceType}|${this.activeMood}|${blendBucket}|${noBlush ? 1 : 0}`;
    if (baseKey !== this.lastBaseKey) {
      this.lastBaseKey = baseKey;
      drawBaseLayer(
        this.baseCtx,
        this.baseCanvas.width,
        this.baseCanvas.height,
        faceType,
        this.activeMood,
        this.curPose,
        noBlush,
      );
      this.baseTex.needsUpdate = true;
    }

    // ---- LAYER 2 (DYNAMIC EYES 512x256): Sclera, Pupils, Lids, Lashes ----
    const qBlink = Math.round(this.dampedBlink * 16);
    const qGx = Math.round(this.dampedGazeX * 50); // 0.02 quantization
    const qGy = Math.round(this.dampedGazeY * 50);
    const eyeKey = `${faceType}|${this.activeMood}|${eyeRule}|${blendBucket}|${qBlink}|${qGx}|${qGy}`;
    if (eyeKey !== this.lastEyeKey) {
      this.lastEyeKey = eyeKey;
      drawEyesLayer(
        this.eyeCtx,
        this.eyeCanvas.width,
        this.eyeCanvas.height,
        faceType,
        this.activeMood,
        eyeRule,
        this.curPose,
        qBlink / 16,
        qGx / 50,
        qGy / 50,
      );
      this.eyeTex.needsUpdate = true;
    }

    // ---- LAYER 3 (DYNAMIC MOUTH 512x256): Mood x Viseme + Alpha Crossfade ----
    const fadeBucket = Math.round(easeT * 12);
    const mouthKey = `${faceType}|${this.activeMood}|${this.prevMood}|${viseme}|${fadeBucket}`;
    if (mouthKey !== this.lastMouthKey) {
      this.lastMouthKey = mouthKey;
      this.mouthCtx.clearRect(0, 0, this.mouthCanvas.width, this.mouthCanvas.height);
      const t = fadeBucket / 12;
      if (t < 0.99 && this.prevMood !== this.activeMood) {
        drawSingleMouth(
          this.mouthCtx,
          this.mouthCanvas.width,
          this.mouthCanvas.height,
          faceType,
          this.prevMood,
          viseme,
          1 - t,
        );
      }
      drawSingleMouth(
        this.mouthCtx,
        this.mouthCanvas.width,
        this.mouthCanvas.height,
        faceType,
        this.activeMood,
        viseme,
        t,
      );
      this.mouthTex.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
