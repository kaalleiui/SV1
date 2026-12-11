import * as THREE from 'three';
import type { CharacterAppearance, HeadgearStyle, HeldPropId } from '../story/studioTypes';
import type { StickmanStyleConfig } from '../story/directorStore';
import { Any2DCanvas, create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import { Stickman3DRig } from './stickman3DRig';
import {
  type LowPolyCharacterId,
  LowPolyCharacterRig,
  type LowPolyExpressionId,
  type LowPolyPoseId,
} from './lowPolyCharacterRig';

export type ScientistExpression =
  | 'focused'
  | 'happy'
  | 'shocked'
  | 'thinking'
  | 'eureka'
  | 'proud'
  | 'strained'
  | 'hyped'
  | 'exhausted';

export type ScientistPose =
  | 'inspect'
  | 'stack'
  | 'rush'
  | 'drop_jaw'
  | 'scratch'
  | 'point_up'
  | 'present'
  | 'lift'
  | 'bench_press'
  | 'deadlift'
  | 'punch'
  | 'stretch'
  | 'cardio_run'
  | 'yoga_bend'
  | 'phone_check'
  | 'sneak_photo'
  | 'look_around'
  | 'flee_run'
  | 'walk'
  | 'shoulder_roll'
  | 'leg_stretch'
  | 'log_roll'
  | 'pack_mat'
  | 'head_shake'
  | 'lat_pulldown'
  | 'elliptical_stride'
  | 'pec_fly'
  | 'phone_zombie_walk'
  | 'collar_shock'
  | 'lightning_strike'
  | 'smug_stroll'
  | 'reveal_laugh'
  | 'sit_sofa'
  | 'look_sky'
  | 'chat_talk'
  | 'chat_listen'
  | 'face_stare'
  | 'overhead_press'
  | 'squat_heavy'
  | 'spot_barbell'
  | 'pushup'
  | 'chug_soda'
  | 'panic_head'
  | 'stomach_ache'
  | 'sit_bench_pant'
  | 'write_clipboard'
  | 'blown_back'
  | 'arms_crossed'
  | 'thumbs_up'
  | 'wave_casual'
  | 'lazy_lounge'
  | 'shield_eyes'
  | 'flex_bicep'
  | 'pat_shoulder'
  | 'vomit_bucket'
  | 'chug_soda_wild'
  | 'wand_cast'
  | 'grimoire_channel'
  | 'magic_beam_clash'
  | 'arcane_levitate'
  | 'nervous_guard'
  | 'deep_inhale'
  | 'think_walk'
  | 'crouch_tie'
  | 'pour_water'
  | 'exhale_relief'
  | 'test_bicep_ouch'
  | 'boxer_shadow'
  | 'boxer_clash_gloves'
  | 'boxer_charge_hook'
  | 'boxer_whiff_slip'
  | 'boxer_ko_faceplant'
  | 'referee_halt';

export interface ScientistDrawState {
  expression: ScientistExpression;
  pose: ScientistPose;
  blink: boolean;
  hat: boolean;
  prop: HeldPropId;
  walkPhase: number;
  headTilt: number;
  talkPulse: number;
  facingYaw: number;
  squashY: number;
  torsoLean: number;
  relYaw?: number;
  eyeLookX?: number;
  appearance?: CharacterAppearance;
  wetShirt?: boolean;
  skinTint?: string;
  bicepPump?: number;
  magicElement?: 'fire' | 'water' | 'wind' | 'earth' | 'lightning';
  magicCastBoost?: number;
}

const INK = '#241726';
const DEFAULT_APPEARANCE: CharacterAppearance = {
  id: 'scientist_classic',
  name: 'Dr. Fleming (Lab Coat)',
  skinColor: '#fbf9f5',
  hairColor: '#6b4c3b',
  coatColor: '#f3f5f8',
  coatShadeColor: '#d4dde8',
  vestColor: '#1e7874',
  tieColor: '#d9483b',
  headgear: 'boater',
  hatColor: '#f0c669',
  hatBandColor: '#c93b3b',
  glasses: false,
  mustache: true,
};

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function drawInkStroke(
  ctx: CanvasRenderingContext2D,
  width = 13,
  color = INK,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function applyHeadGradientShading(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  sideSign: number,
  isDarkHair: boolean,
) {
  const keyX = sideSign >= 0 ? rx * 0.36 : -rx * 0.36;
  const keyY = -ry * 0.4;
  const rad = ctx.createRadialGradient(keyX, keyY, rx * 0.12, 0, ry * 0.08, rx * 1.28);
  if (isDarkHair) {
    rad.addColorStop(0, 'rgba(255, 246, 224, 0.22)');
    rad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    rad.addColorStop(0.82, 'rgba(20, 14, 30, 0.16)');
    rad.addColorStop(1, 'rgba(20, 14, 30, 0.32)');
  } else {
    rad.addColorStop(0, 'rgba(255, 253, 246, 0.45)');
    rad.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
    rad.addColorStop(0.78, 'rgba(165, 176, 202, 0.18)');
    rad.addColorStop(1, 'rgba(130, 144, 176, 0.34)');
  }
  ctx.fillStyle = rad;
  ctx.fillRect(-rx * 1.25, -ry * 1.25, rx * 2.5, ry * 2.5);

  ctx.fillStyle = isDarkHair ? 'rgba(24, 16, 32, 0.18)' : 'rgba(168, 178, 202, 0.22)';
  const shadowShift = sideSign > 0 ? -rx * 0.28 : rx * 0.32;
  ctx.beginPath();
  ctx.ellipse(shadowShift, ry * 0.42, rx * 0.96, ry * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();

  const rimGrad = ctx.createLinearGradient(keyX, -ry, -keyX, ry);
  rimGrad.addColorStop(0, isDarkHair ? 'rgba(255, 245, 220, 0.22)' : 'rgba(255, 255, 255, 0.35)');
  rimGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0)');
  rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(-rx * 1.2, -ry * 1.2, rx * 2.4, ry * 2.4);
}

function applySurfaceGradientShading(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  sideSign: number,
  highlightAlpha = 0.24,
  shadowAlpha = 0.2,
) {
  const xStart = sideSign >= 0 ? x + w : x;
  const xEnd = sideSign >= 0 ? x : x + w;
  const grad = ctx.createLinearGradient(xStart, y, xEnd, y + h);
  grad.addColorStop(0, `rgba(255, 251, 240, ${highlightAlpha})`);
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(1, `rgba(22, 18, 36, ${shadowAlpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
}

function traceBeanHeadPath(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  sideSign: number,
  turn: number,
) {
  // Subtle directional jawline taper as head turns toward 3/4 or profile
  const chinShift = sideSign * turn * rx * 0.08;
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.bezierCurveTo(
    rx * (0.92 + sideSign * turn * 0.05),
    -ry,
    rx * 1.04,
    -ry * 0.12,
    rx * 0.96 + chinShift * 0.4,
    ry * 0.35,
  );
  ctx.bezierCurveTo(rx * 0.86 + chinShift, ry * 0.88, rx * 0.38 + chinShift, ry, chinShift, ry);
  ctx.bezierCurveTo(
    -rx * 0.38 + chinShift,
    ry,
    -rx * 0.86 + chinShift,
    ry * 0.88,
    -rx * 0.96 + chinShift * 0.4,
    ry * 0.35,
  );
  ctx.bezierCurveTo(
    -rx * 1.04,
    -ry * 0.12,
    -rx * (0.92 - sideSign * turn * 0.05),
    -ry,
    0,
    -ry,
  );
  ctx.closePath();
}

function drawBeanHead(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tilt: number,
  sideSign: number,
  turn: number,
  isBack: boolean,
  appearance: CharacterAppearance,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);

  const showBackHairFill =
    isBack && appearance.hairStyle !== 'ponytail' && appearance.hairStyle !== 'bald';
  traceBeanHeadPath(ctx, rx, ry, sideSign, turn);
  ctx.fillStyle = showBackHairFill ? appearance.hairColor : appearance.skinColor;
  ctx.fill();

  // Subtle directional gradient lighting + cel shadow crescent clipped inside head contour
  ctx.save();
  ctx.clip();
  applyHeadGradientShading(ctx, rx, ry, sideSign, showBackHairFill);
  ctx.restore();

  // Re-trace bean-head contour before stroking (ctx.restore does not restore paths)
  traceBeanHeadPath(ctx, rx, ry, sideSign, turn);
  drawInkStroke(ctx, 14);
  ctx.stroke();

  ctx.restore();
}

function drawHeadgearShape(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  sideSign: number,
  turn: number,
  headgear: HeadgearStyle,
  hatColor: string,
  bandColor: string,
) {
  const brimTilt = -0.05 + sideSign * turn * 0.04;
  drawInkStroke(ctx, 12);

  if (headgear === 'boater') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.ellipse(sideSign * turn * 10, -ry * 0.78, rx * 1.22, ry * 0.22, brimTilt, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-rx * 0.72, -ry * 0.8);
    ctx.lineTo(-rx * 0.64, -ry * 1.3);
    ctx.quadraticCurveTo(0, -ry * 1.4, rx * 0.64, -ry * 1.3);
    ctx.lineTo(rx * 0.72, -ry * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bandColor;
    ctx.fillRect(-rx * 0.67, -ry * 0.98, rx * 1.34, ry * 0.18);
    ctx.strokeRect(-rx * 0.67, -ry * 0.98, rx * 1.34, ry * 0.18);
  } else if (headgear === 'detective') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.ellipse(sideSign * turn * 8, -ry * 0.72, rx * 1.28, ry * 0.22, brimTilt, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-rx * 0.76, -ry * 0.74);
    ctx.quadraticCurveTo(-rx * 0.52, -ry * 1.42, 0, -ry * 1.28);
    ctx.quadraticCurveTo(rx * 0.52, -ry * 1.42, rx * 0.76, -ry * 0.74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bandColor;
    ctx.fillRect(-rx * 0.7, -ry * 0.9, rx * 1.4, ry * 0.14);
    ctx.strokeRect(-rx * 0.7, -ry * 0.9, rx * 1.4, ry * 0.14);
  } else if (headgear === 'cap') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(0, -ry * 0.56, rx * 0.9, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cap bill pointing along turnaround facing side
    const billDir = sideSign || 1;
    ctx.fillStyle = bandColor;
    ctx.beginPath();
    ctx.ellipse(billDir * rx * 0.58, -ry * 0.58, rx * 0.68, ry * 0.15, brimTilt * 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (headgear === 'chef') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(-rx * 0.42, -ry * 1.18, rx * 0.45, 0, Math.PI * 2);
    ctx.arc(rx * 0.42, -ry * 1.18, rx * 0.45, 0, Math.PI * 2);
    ctx.arc(0, -ry * 1.32, rx * 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(-rx * 0.68, -ry * 1.04, rx * 1.36, ry * 0.36);
    ctx.strokeRect(-rx * 0.68, -ry * 1.04, rx * 1.36, ry * 0.36);
  } else if (headgear === 'bandana') {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(0, -ry * 0.48, rx * 0.92, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = bandColor;
    ctx.fillRect(-rx * 0.92, -ry * 0.62, rx * 1.84, ry * 0.18);
    ctx.strokeRect(-rx * 0.92, -ry * 0.62, rx * 1.84, ry * 0.18);
  } else if (headgear === 'visor') {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.beginPath();
    ctx.roundRect(-rx * 0.94 + sideSign * turn * 22, -ry * 0.34, rx * 1.88, ry * 0.52, 26);
    ctx.fill();
    ctx.stroke();
  } else if (headgear === 'heart_headband') {
    ctx.fillStyle = hatColor;
    ctx.fillRect(-rx * 0.92, -ry * 0.62, rx * 1.84, ry * 0.22);
    ctx.strokeRect(-rx * 0.92, -ry * 0.62, rx * 1.84, ry * 0.22);
    const hx = sideSign * turn * rx * 0.55;
    const hy = -ry * 0.52;
    const hs = rx * 0.22;
    ctx.beginPath();
    ctx.moveTo(hx, hy + hs * 0.85);
    ctx.bezierCurveTo(hx + hs * 0.7, hy + hs * 0.25, hx + hs, hy - hs * 0.35, hx, hy - hs * 0.2);
    ctx.bezierCurveTo(hx - hs, hy - hs * 0.35, hx - hs * 0.7, hy + hs * 0.25, hx, hy + hs * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawHairAndHat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tilt: number,
  hat: boolean,
  sideSign: number,
  turn: number,
  isBack: boolean,
  appearance: CharacterAppearance,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);

  const showCustomHeadgear =
    (hat || (appearance.headgear !== 'none' && appearance.headgear !== 'boater')) &&
    appearance.headgear !== 'none';

  if (showCustomHeadgear && appearance.headgear !== 'visor') {
    drawHeadgearShape(
      ctx,
      rx,
      ry,
      sideSign,
      turn,
      appearance.headgear,
      appearance.hatColor,
      appearance.hatBandColor,
    );
  }

  if (!isBack) {
    if (appearance.hairStyle === 'bald') {
      // Clean bald head: no hair tuft
    } else if (appearance.hairStyle === 'ponytail') {
      // Sleek parted brown hair cap clipped strictly to the upper bean head contour (zero top gap)
      ctx.save();
      traceBeanHeadPath(ctx, rx, ry, sideSign, turn);
      ctx.clip();

      ctx.fillStyle = appearance.hairColor;
      const partX = sideSign * turn * rx * 0.24;
      ctx.beginPath();
      ctx.moveTo(-rx * 1.15, -ry * 1.25);
      ctx.lineTo(rx * 1.15, -ry * 1.25);
      ctx.lineTo(rx * 1.12, -ry * 0.24);
      ctx.quadraticCurveTo(partX + rx * 0.36, -ry * 0.66, partX, -ry * 0.56);
      ctx.quadraticCurveTo(partX - rx * 0.36, -ry * 0.66, -rx * 1.12, -ry * 0.24);
      ctx.closePath();
      ctx.fill();

      // Subtle directional crown gradient lighting on parted hair
      applySurfaceGradientShading(ctx, -rx * 1.15, -ry * 1.25, rx * 2.3, ry * 1.1, sideSign, 0.2, 0.22);

      // Subtle hairline stroke inside clipped head
      drawInkStroke(ctx, 9);
      ctx.beginPath();
      ctx.moveTo(-rx * 1.04, -ry * 0.24);
      ctx.quadraticCurveTo(partX - rx * 0.36, -ry * 0.66, partX, -ry * 0.56);
      ctx.quadraticCurveTo(partX + rx * 0.36, -ry * 0.66, rx * 1.04, -ry * 0.24);
      ctx.stroke();
      ctx.restore();

      // Re-stroke head outline cleanly over clipped hair edge
      traceBeanHeadPath(ctx, rx, ry, sideSign, turn);
      drawInkStroke(ctx, 14);
      ctx.stroke();
    } else {
      // Swept character hair tuft + back-side wrap during 3/4 and profile turnarounds
      ctx.fillStyle = appearance.hairColor;
      drawInkStroke(ctx, 11);
      const backSide = -sideSign;
      const backWrap = turn * 0.45;
      const traceTuft = () => {
        ctx.beginPath();
        ctx.moveTo(-rx * 0.84, -ry * 0.34);
        ctx.bezierCurveTo(-rx * 0.75, -ry * 1.06, -rx * 0.05, -ry * 1.1, rx * 0.34, -ry * 0.94);
        ctx.bezierCurveTo(rx * 0.7, -ry * 1.03, rx * 0.92, -ry * 0.62, rx * 0.8, -ry * 0.34);
        if (backWrap > 0.15) {
          ctx.quadraticCurveTo(
            rx * (0.65 * backSide + 0.15 * sideSign),
            -ry * (0.45 - backWrap * 0.45),
            rx * (0.85 * backSide),
            ry * (backWrap * 0.35),
          );
          ctx.quadraticCurveTo(
            rx * (0.45 * backSide),
            -ry * 0.55,
            -rx * 0.84,
            -ry * 0.34,
          );
        } else {
          ctx.bezierCurveTo(rx * 0.32, -ry * 0.68, -rx * 0.35, -ry * 0.65, -rx * 0.84, -ry * 0.34);
        }
        ctx.closePath();
      };
      traceTuft();
      ctx.fill();
      ctx.save();
      traceTuft();
      ctx.clip();
      applySurfaceGradientShading(ctx, -rx, -ry * 1.15, rx * 2, ry * 1.5, sideSign, 0.24, 0.2);
      ctx.restore();
      traceTuft();
      ctx.stroke();
    }

    if (appearance.headgear === 'visor') {
      drawHeadgearShape(
        ctx,
        rx,
        ry,
        sideSign,
        turn,
        'visor',
        appearance.hatColor,
        appearance.hatBandColor,
      );
    }
  } else if (appearance.hairStyle === 'ponytail') {
    // Back view: full brown hair dome clipped strictly to upper head contour + pink scrunchie + flowing ponytail
    ctx.save();
    traceBeanHeadPath(ctx, rx, ry, sideSign, turn);
    ctx.clip();

    ctx.fillStyle = appearance.hairColor;
    ctx.beginPath();
    ctx.moveTo(-rx * 1.18, -ry * 1.25);
    ctx.lineTo(rx * 1.18, -ry * 1.25);
    ctx.lineTo(rx * 1.12, ry * 0.24);
    ctx.quadraticCurveTo(0, ry * 0.48, -rx * 1.12, ry * 0.24);
    ctx.closePath();
    ctx.fill();

    // Subtle directional gradient sheen + soft cel shadow along lower back hair dome
    applySurfaceGradientShading(ctx, -rx * 1.18, -ry * 1.25, rx * 2.36, ry * 1.75, sideSign, 0.2, 0.22);
    ctx.fillStyle = 'rgba(36, 23, 38, 0.14)';
    ctx.beginPath();
    ctx.ellipse(-sideSign * rx * 0.25, ry * 0.15, rx * 0.9, ry * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Curved nape hairline stroke
    drawInkStroke(ctx, 10);
    ctx.beginPath();
    ctx.moveTo(-rx * 1.06, ry * 0.24);
    ctx.quadraticCurveTo(0, ry * 0.48, rx * 1.06, ry * 0.24);
    ctx.stroke();
    ctx.restore();

    // Re-stroke head outline cleanly over clipped hair dome
    traceBeanHeadPath(ctx, rx, ry, sideSign, turn);
    drawInkStroke(ctx, 14);
    ctx.stroke();

    // Long tapering ponytail + pink scrunchie
    const tailOffsetX = -sideSign * turn * 26;
    ctx.fillStyle = appearance.hairColor;
    drawInkStroke(ctx, 11);
    ctx.beginPath();
    ctx.moveTo(tailOffsetX - 22, -ry * 0.26);
    ctx.bezierCurveTo(
      tailOffsetX - 48,
      ry * 0.36,
      tailOffsetX - 38,
      ry * 1.05,
      tailOffsetX - 5,
      ry * 1.48,
    );
    ctx.bezierCurveTo(
      tailOffsetX + 24,
      ry * 1.02,
      tailOffsetX + 44,
      ry * 0.34,
      tailOffsetX + 22,
      -ry * 0.26,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pink hair tie scrunchie
    ctx.fillStyle = appearance.hatBandColor || '#f472b6';
    drawInkStroke(ctx, 8);
    ctx.beginPath();
    ctx.ellipse(tailOffsetX, -ry * 0.28, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawFace(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  state: ScientistDrawState,
  sideSign: number,
  turn: number,
  appearance: CharacterAppearance,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.headTilt);

  // Shift entire facial plane along spherical bean-head contour
  const faceShiftX = sideSign * turn * rx * 0.46;
  ctx.translate(faceShiftX, 0);

  const eyeY = -ry * 0.06;
  const eyeSpread = rx * 0.27 * (1 - turn * 0.28);
  const { expression, blink, talkPulse } = state;

  // Eye foreshortening weights: left eye (-eyeSpread) vs right eye (+eyeSpread)
  const leftScale = sideSign > 0 ? Math.max(0.18, 1 - turn * 0.88) : Math.max(0.78, 1 - turn * 0.14);
  const rightScale = sideSign < 0 ? Math.max(0.18, 1 - turn * 0.88) : Math.max(0.78, 1 - turn * 0.14);
  const showLeft = !(turn > 0.82 && sideSign > 0);
  const showRight = !(turn > 0.82 && sideSign < 0);

  // Brows
  drawInkStroke(ctx, 9);
  if (expression === 'focused' || expression === 'thinking') {
    ctx.beginPath();
    if (showLeft) {
      ctx.moveTo(-eyeSpread - 22 * leftScale, eyeY - 34);
      ctx.lineTo(-eyeSpread + 15 * leftScale, eyeY - 26);
    }
    if (showRight) {
      ctx.moveTo(eyeSpread - 15 * rightScale, eyeY - 26);
      ctx.lineTo(eyeSpread + 22 * rightScale, eyeY - 36);
    }
    ctx.stroke();
  } else if (expression === 'strained' || expression === 'hyped') {
    ctx.beginPath();
    if (showLeft) {
      ctx.moveTo(-eyeSpread - 24 * leftScale, eyeY - 40);
      ctx.lineTo(-eyeSpread + 16 * leftScale, eyeY - 20);
    }
    if (showRight) {
      ctx.moveTo(eyeSpread - 16 * rightScale, eyeY - 20);
      ctx.lineTo(eyeSpread + 24 * rightScale, eyeY - 40);
    }
    ctx.stroke();
  } else if (expression === 'exhausted') {
    ctx.beginPath();
    if (showLeft) {
      ctx.moveTo(-eyeSpread - 20 * leftScale, eyeY - 24);
      ctx.lineTo(-eyeSpread + 16 * leftScale, eyeY - 36);
    }
    if (showRight) {
      ctx.moveTo(eyeSpread - 16 * rightScale, eyeY - 36);
      ctx.lineTo(eyeSpread + 20 * rightScale, eyeY - 24);
    }
    ctx.stroke();
  } else if (expression === 'shocked' || expression === 'eureka') {
    ctx.beginPath();
    if (showLeft) {
      ctx.moveTo(-eyeSpread - 20 * leftScale, eyeY - 46);
      ctx.quadraticCurveTo(-eyeSpread, eyeY - 58, -eyeSpread + 16 * leftScale, eyeY - 44);
    }
    if (showRight) {
      ctx.moveTo(eyeSpread - 16 * rightScale, eyeY - 44);
      ctx.quadraticCurveTo(eyeSpread, eyeY - 58, eyeSpread + 20 * rightScale, eyeY - 46);
    }
    ctx.stroke();
  } else {
    ctx.beginPath();
    if (showLeft) {
      ctx.moveTo(-eyeSpread - 16 * leftScale, eyeY - 38);
      ctx.quadraticCurveTo(-eyeSpread, eyeY - 45, -eyeSpread + 15 * leftScale, eyeY - 38);
    }
    if (showRight) {
      ctx.moveTo(eyeSpread - 15 * rightScale, eyeY - 38);
      ctx.quadraticCurveTo(eyeSpread, eyeY - 45, eyeSpread + 16 * rightScale, eyeY - 38);
    }
    ctx.stroke();
  }

  // Eyes (NO noses, crisp RicksClips3000 style)
  if (blink) {
    drawInkStroke(ctx, 9);
    ctx.beginPath();
    if (showLeft) {
      ctx.moveTo(-eyeSpread - 14 * leftScale, eyeY);
      ctx.lineTo(-eyeSpread + 14 * leftScale, eyeY);
    }
    if (showRight) {
      ctx.moveTo(eyeSpread - 14 * rightScale, eyeY);
      ctx.lineTo(eyeSpread + 14 * rightScale, eyeY);
    }
    ctx.stroke();
  } else if (expression === 'strained') {
    // Tightly scrunched > < effort eyes
    drawInkStroke(ctx, 10);
    if (showLeft) {
      ctx.beginPath();
      ctx.moveTo(-eyeSpread - 16 * leftScale, eyeY - 12);
      ctx.lineTo(-eyeSpread + 12 * leftScale, eyeY);
      ctx.lineTo(-eyeSpread - 16 * leftScale, eyeY + 12);
      ctx.stroke();
    }
    if (showRight) {
      ctx.beginPath();
      ctx.moveTo(eyeSpread + 16 * rightScale, eyeY - 12);
      ctx.lineTo(eyeSpread - 12 * rightScale, eyeY);
      ctx.lineTo(eyeSpread + 16 * rightScale, eyeY + 12);
      ctx.stroke();
    }
  } else if (expression === 'exhausted') {
    // Half-lid droopy tired eyes
    drawInkStroke(ctx, 8);
    if (showLeft) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-eyeSpread, eyeY + 4, 16 * leftScale, 13, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-eyeSpread, eyeY + 8, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (showRight) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(eyeSpread, eyeY + 4, 16 * rightScale, 13, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(eyeSpread, eyeY + 8, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (expression === 'happy' || expression === 'proud') {
    drawInkStroke(ctx, 9);
    if (showLeft) {
      ctx.beginPath();
      ctx.ellipse(-eyeSpread, eyeY + 6, 15 * leftScale, 15, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    if (showRight) {
      ctx.beginPath();
      ctx.ellipse(eyeSpread, eyeY + 6, 15 * rightScale, 15, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  } else if (expression === 'shocked' || expression === 'eureka' || expression === 'hyped') {
    drawInkStroke(ctx, 8);
    if (showLeft) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-eyeSpread, eyeY, 22 * leftScale, 25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(-eyeSpread + 2 * sideSign, eyeY + 2, expression === 'hyped' ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (showRight) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(eyeSpread, eyeY, 22 * rightScale, 25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(eyeSpread + 2 * sideSign, eyeY + 2, expression === 'hyped' ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = INK;
    if (showLeft) {
      ctx.beginPath();
      ctx.ellipse(-eyeSpread, eyeY, Math.max(5, 11 * leftScale), 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (showRight) {
      ctx.beginPath();
      ctx.ellipse(eyeSpread, eyeY, Math.max(5, 11 * rightScale), 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Optional Round Glasses
  if (appearance.glasses) {
    drawInkStroke(ctx, 7);
    ctx.fillStyle = 'rgba(224, 242, 254, 0.25)';
    if (showLeft) {
      ctx.beginPath();
      ctx.ellipse(-eyeSpread, eyeY, Math.max(12, 26 * leftScale), 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (showRight) {
      ctx.beginPath();
      ctx.ellipse(eyeSpread, eyeY, Math.max(12, 26 * rightScale), 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (showLeft && showRight) {
      ctx.beginPath();
      ctx.moveTo(-eyeSpread + 24 * leftScale, eyeY - 2);
      ctx.lineTo(eyeSpread - 24 * rightScale, eyeY - 2);
      ctx.stroke();
    }
  }

  // Mustache (optional & foreshortens smoothly across turnaround)
  if (appearance.mustache) {
    const stacheScale = 1 - turn * 0.35;
    ctx.fillStyle = appearance.hairColor;
    drawInkStroke(ctx, 7);
    ctx.beginPath();
    ctx.moveTo(0, ry * 0.25);
    ctx.quadraticCurveTo(-30 * stacheScale, ry * 0.16, -40 * stacheScale, ry * 0.36);
    ctx.quadraticCurveTo(-16 * stacheScale, ry * 0.42, 0, ry * 0.31);
    ctx.quadraticCurveTo(16 * stacheScale, ry * 0.42, 40 * stacheScale, ry * 0.36);
    ctx.quadraticCurveTo(30 * stacheScale, ry * 0.16, 0, ry * 0.25);
    ctx.fill();
    ctx.stroke();
  }

  // Mouth (animated subtly with talkPulse)
  const mouthY = ry * 0.56;
  const mouthW = 1 - turn * 0.32;
  drawInkStroke(ctx, 9);
  if (expression === 'shocked') {
    ctx.fillStyle = '#3a1a24';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 6, 19 * mouthW, 25 + talkPulse * 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'strained') {
    // Clenched gritted teeth mouth
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(-28 * mouthW, mouthY - 8, 56 * mouthW, 22, 8);
    ctx.fill();
    ctx.stroke();
    drawInkStroke(ctx, 5);
    ctx.beginPath();
    ctx.moveTo(-24 * mouthW, mouthY + 3);
    ctx.lineTo(24 * mouthW, mouthY + 3);
    ctx.moveTo(-10 * mouthW, mouthY - 8);
    ctx.lineTo(-10 * mouthW, mouthY + 14);
    ctx.moveTo(10 * mouthW, mouthY - 8);
    ctx.lineTo(10 * mouthW, mouthY + 14);
    ctx.stroke();
  } else if (expression === 'hyped') {
    // Big pumped shouting/cheering grin
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 4, 30 * mouthW, 24 + talkPulse * 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-18 * mouthW, mouthY - 14, 36 * mouthW, 10);
  } else if (expression === 'exhausted') {
    // Panting mouth with tongue
    ctx.fillStyle = '#3a1a24';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 8, 22 * mouthW, 18 + talkPulse * 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 18, 12 * mouthW, 9, 0, 0, Math.PI);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'eureka' || expression === 'proud') {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-32 * mouthW, mouthY - 4);
    ctx.quadraticCurveTo(0, mouthY + 36 + talkPulse * 8, 32 * mouthW, mouthY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'happy') {
    ctx.beginPath();
    ctx.ellipse(0, mouthY - 6, 22 * mouthW, 20, 0, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (expression === 'thinking') {
    ctx.beginPath();
    ctx.moveTo(-18 * mouthW, mouthY + 4);
    ctx.quadraticCurveTo(0, mouthY - 4, 20 * mouthW, mouthY + 6);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-16 * mouthW, mouthY);
    ctx.quadraticCurveTo(0, mouthY + 8 + talkPulse * 10, 16 * mouthW, mouthY);
    ctx.stroke();
  }

  // Sweat drop(s) when shocked, strained, or exhausted
  if (expression === 'shocked' || expression === 'strained' || expression === 'exhausted') {
    ctx.fillStyle = '#67e8f9';
    drawInkStroke(ctx, 6);
    const sx = -sideSign * rx * 0.55;
    ctx.beginPath();
    ctx.moveTo(sx, -ry * 0.42);
    ctx.quadraticCurveTo(sx + 18, -ry * 0.18, sx, -ry * 0.12);
    ctx.quadraticCurveTo(sx - 18, -ry * 0.18, sx, -ry * 0.42);
    ctx.fill();
    ctx.stroke();
    if (expression === 'exhausted') {
      const sx2 = sideSign * rx * 0.62;
      ctx.beginPath();
      ctx.moveTo(sx2, -ry * 0.28);
      ctx.quadraticCurveTo(sx2 + 14, -ry * 0.08, sx2, -ry * 0.02);
      ctx.quadraticCurveTo(sx2 - 14, -ry * 0.08, sx2, -ry * 0.28);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawProp(
  ctx: CanvasRenderingContext2D,
  prop: ScientistDrawState['prop'],
  hx: number,
  hy: number,
  sideSign: number,
) {
  if (prop === 'none') return;
  ctx.save();
  ctx.translate(hx, hy);
  drawInkStroke(ctx, 10);

  if (prop === 'magnifier') {
    ctx.rotate(-0.45 * (sideSign >= 0 ? 1 : -1));
    ctx.strokeStyle = '#6b4c3b';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -64);
    ctx.stroke();

    ctx.fillStyle = 'rgba(165, 243, 252, 0.72)';
    drawInkStroke(ctx, 11);
    ctx.beginPath();
    ctx.arc(0, -104, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(-10, -114, 17, Math.PI * 1.1, Math.PI * 1.55);
    ctx.stroke();
  } else if (prop === 'suitcase') {
    ctx.fillStyle = '#9a5b32';
    ctx.beginPath();
    ctx.roundRect(-58, 8, 116, 86, 14);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 8, 20, Math.PI, 0);
    ctx.stroke();

    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-38, 30, 14, 42);
    ctx.fillRect(24, 30, 14, 42);
  } else if (prop === 'mug') {
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect(-24, -24, 48, 54, 8);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(24, 2, 14, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    // Little steam curls
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-8, -32);
    ctx.quadraticCurveTo(-16, -46, -6, -58);
    ctx.moveTo(8, -32);
    ctx.quadraticCurveTo(16, -46, 6, -58);
    ctx.stroke();
  } else if (prop === 'penicillin') {
    // Glowing golden penicillin apothecary bottle
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.roundRect(-32, -82, 64, 84, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.roundRect(-15, -104, 30, 24, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-22, -58, 44, 32);
    ctx.strokeRect(-22, -58, 44, 32);

    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RX', 0, -37);
  } else if (prop === 'laptop') {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-48, -58, 96, 62, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-38, -48, 76, 42);
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.roundRect(-56, 4, 112, 16, 6);
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'spyglass') {
    ctx.rotate(-0.32 * (sideSign >= 0 ? 1 : -1));
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.roundRect(-12, -92, 24, 92, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.ellipse(0, -96, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'microphone') {
    ctx.rotate(-0.2 * (sideSign >= 0 ? 1 : -1));
    ctx.fillStyle = '#27272a';
    ctx.fillRect(-9, -68, 18, 68);
    ctx.strokeRect(-9, -68, 18, 68);
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(0, -84, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'flashlight') {
    ctx.rotate(-0.4 * (sideSign >= 0 ? 1 : -1));
    ctx.fillStyle = '#475569';
    ctx.fillRect(-12, -72, 24, 72);
    ctx.strokeRect(-12, -72, 24, 72);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(-14, -72);
    ctx.lineTo(-22, -96);
    ctx.lineTo(22, -96);
    ctx.lineTo(14, -72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (prop === 'dumbbell') {
    ctx.rotate(-0.25 * (sideSign >= 0 ? 1 : -1));
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-34, -9, 68, 18);
    ctx.strokeRect(-34, -9, 68, 18);
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-52, -26, 22, 52, 6);
    ctx.roundRect(30, -26, 22, 52, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-48, -22, 5, 44);
    ctx.fillRect(43, -22, 5, 44);
  } else if (prop === 'smartphone') {
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(-24, -46, 48, 84, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(-18, -36, 36, 62);
    // Camera lens bump on back/edge
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, -40, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (prop === 'barbell') {
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-130, -7, 260, 14);
    ctx.strokeRect(-130, -7, 260, 14);
    for (const sx of [-102, 102]) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(sx - 12, -36, 24, 72, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(sx + (sx < 0 ? -24 : 10), -28, 14, 56, 4);
      ctx.fill();
      ctx.stroke();
    }
  } else if (prop === 'rolled_mat') {
    ctx.rotate(-0.32 * (sideSign >= 0 ? 1 : -1));
    ctx.fillStyle = '#0d9488';
    ctx.beginPath();
    ctx.roundRect(-20, -108, 40, 128, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5eead4';
    ctx.beginPath();
    ctx.ellipse(0, -104, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-20, -76, 40, 10);
    ctx.fillRect(-20, -24, 40, 10);
  }

  ctx.restore();
}

function drawYogaBendPose(
  ctx: CanvasRenderingContext2D,
  state: ScientistDrawState,
  cx: number,
  soleY: number,
  relYaw: number,
) {
  const appearance = state.appearance ?? DEFAULT_APPEARANCE;
  const isGymCrop = appearance.outfitStyle === 'gym_crop';
  const isGymTank = appearance.outfitStyle === 'gym_tank';
  const hasPonytail = appearance.hairStyle === 'ponytail';

  const cosYaw = Math.cos(relYaw); // +1 front, 0 side, -1 back
  const sinYaw = Math.sin(relYaw); // +1 bending right, -1 bending left
  const sideSign = sinYaw >= 0 ? 1 : -1;
  const sideAmt = Math.abs(sinYaw); // 0 front/back, 1 pure side
  const frontness = Math.max(0, cosYaw);
  const backness = Math.max(0, -cosYaw);

  const breathe = Math.sin(state.walkPhase * 0.7);
  // Taller standing legs & compact head so upper body arches cleanly without hitting the floor
  const hipY = soleY - 385 + breathe * 3;
  const footCenterX = cx - sinYaw * 58;
  const hipX = footCenterX;

  const shoulderX = footCenterX + sinYaw * 162;
  const shoulderY = hipY + 72 + sideAmt * 42 + backness * 20 + breathe * 5;

  const headX = shoulderX + sinYaw * 16;
  const headY = shoulderY + 86 + backness * 12 + breathe * 6;
  const headRx = 82;
  const headRy = 80;

  // 1. Straight Vertical Stick Legs & Sneakers
  const footSpread = 46 * (1 - sideAmt * 0.68);
  const hipSpread = 34 * (1 - sideAmt * 0.65);
  const leftFootX = footCenterX - footSpread;
  const rightFootX = footCenterX + footSpread;
  const leftHipX = hipX - hipSpread;
  const rightHipX = hipX + hipSpread;
  const kneeY = (hipY + soleY) * 0.5;

  const drawLegs = () => {
    drawInkStroke(ctx, 17);
    ctx.beginPath();
    ctx.moveTo(leftHipX, hipY);
    ctx.lineTo(leftFootX, soleY);
    ctx.moveTo(rightHipX, hipY);
    ctx.lineTo(rightFootX, soleY);
    ctx.stroke();

    // Subtle back-of-knee joint tick in back view
    if (backness > 0.55) {
      drawInkStroke(ctx, 7);
      ctx.beginPath();
      ctx.moveTo((leftHipX + leftFootX) * 0.5 - 8, kneeY);
      ctx.lineTo((leftHipX + leftFootX) * 0.5 + 8, kneeY);
      ctx.moveTo((rightHipX + rightFootX) * 0.5 - 8, kneeY);
      ctx.lineTo((rightHipX + rightFootX) * 0.5 + 8, kneeY);
      ctx.stroke();
    }
  };

  const drawShoes = () => {
    const shoeDir = sideAmt > 0.35 ? sideSign : 0;
    if (isGymCrop) {
      const drawSneaker = (fx: number, fy: number, footSign: number) => {
        ctx.save();
        ctx.translate(fx + (shoeDir !== 0 ? shoeDir * 12 : footSign * 8), fy);
        const dir = shoeDir !== 0 ? shoeDir : footSign;
        const w = sideAmt > 0.4 ? 36 : 27;

        const traceUpper = () => {
          ctx.beginPath();
          ctx.moveTo(-w * 0.85, 0);
          ctx.quadraticCurveTo(-w * 0.9, -26, -w * 0.25, -28);
          ctx.quadraticCurveTo(w * 0.45, -26, w * 0.95, -6);
          ctx.lineTo(w * 0.95, 6);
          ctx.lineTo(-w * 0.85, 6);
          ctx.closePath();
        };

        ctx.fillStyle = '#f8fafc';
        drawInkStroke(ctx, 7);
        traceUpper();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = appearance.coatColor || '#f472b6';
        ctx.fillRect(-w * 0.85, -3, w * 1.8, 10);
        ctx.strokeRect(-w * 0.85, -3, w * 1.8, 10);
        ctx.beginPath();
        ctx.roundRect(dir >= 0 ? -w * 0.82 : w * 0.24, -20, w * 0.56, 17, 6);
        ctx.fill();
        ctx.stroke();

        drawInkStroke(ctx, 4.5);
        ctx.beginPath();
        ctx.moveTo(dir * 2, -18);
        ctx.lineTo(dir * 12, -15);
        ctx.moveTo(dir * 5, -11);
        ctx.lineTo(dir * 15, -8);
        ctx.stroke();
        ctx.restore();
      };
      drawSneaker(leftFootX, soleY, -1);
      drawSneaker(rightFootX, soleY, 1);
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(leftFootX + (shoeDir !== 0 ? shoeDir * 14 : -10), soleY, 26, 11, 0, 0, Math.PI * 2);
      ctx.ellipse(rightFootX + (shoeDir !== 0 ? shoeDir * 14 : 10), soleY, 26, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // 2. Athletic Shorts (tilted subtly when viewed from 3/4 or side)
  const drawShorts = () => {
    const sW = 62 * (1 - sideAmt * 0.34);
    const sTop = -44;
    const sBot = 36;
    const traceShorts = () => {
      ctx.beginPath();
      ctx.moveTo(-sW * 0.84, sTop);
      ctx.quadraticCurveTo(0, sTop - 8, sW * 0.84, sTop);
      ctx.lineTo(sW, sBot);
      ctx.lineTo(8 * (1 - sideAmt * 0.5), sBot);
      ctx.lineTo(0, 14);
      ctx.lineTo(-8 * (1 - sideAmt * 0.5), sBot);
      ctx.lineTo(-sW, sBot);
      ctx.closePath();
    };

    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(sinYaw * 0.16);
    ctx.fillStyle = appearance.vestColor || (isGymCrop ? '#ec4899' : '#14161c');
    drawInkStroke(ctx, 11);
    traceShorts();
    ctx.fill();

    ctx.save();
    traceShorts();
    ctx.clip();
    applySurfaceGradientShading(ctx, -sW - 10, sTop - 14, sW * 2 + 20, 95, sideSign, 0.22, 0.24);
    ctx.fillStyle = appearance.coatShadeColor || '#db2777';
    if (sideSign >= 0) {
      ctx.fillRect(-sW - 10, sTop - 14, sW * 0.72, 95);
    } else {
      ctx.fillRect(sW * 0.28, sTop - 14, sW * 0.85, 95);
    }
    if (isGymCrop) {
      ctx.fillStyle = '#ffffff';
      if (sideAmt < 0.45) {
        ctx.fillRect(-sW + 4, sTop - 4, 10, 88);
        ctx.fillRect(sW - 14, sTop - 4, 10, 88);
      } else {
        ctx.fillRect(sideSign * 5 - 5, sTop - 4, 10, 88);
      }
    }
    ctx.restore();

    // Re-trace shorts perimeter cleanly before stroking
    traceShorts();
    drawInkStroke(ctx, 11);
    ctx.stroke();

    if (backness > 0.55) {
      drawInkStroke(ctx, 6);
      ctx.beginPath();
      ctx.moveTo(0, sTop + 8);
      ctx.lineTo(0, 14);
      ctx.stroke();
    }
    ctx.restore();
  };

  // 3. Arched Forward-Fold Torso (Front crop arch OR Side/3-4 curved midriff + crop top)
  const drawArchedTorso = () => {
    if (frontness > 0.72 && sideAmt < 0.36) {
      // Panel 1: Pink arched crop-top torso behind the head
      const topW = 48;
      const botW = 62;
      const topY = hipY - 98;
      const botY = shoulderY + 12;
      const traceBackTop = () => {
        ctx.beginPath();
        ctx.moveTo(cx - topW, topY + 14);
        ctx.quadraticCurveTo(cx, topY - 12, cx + topW, topY + 14);
        ctx.lineTo(cx + botW, botY);
        ctx.lineTo(cx - botW, botY);
        ctx.closePath();
      };

      ctx.save();
      ctx.fillStyle = appearance.coatColor || '#f472b6';
      traceBackTop();
      ctx.fill();

      ctx.save();
      traceBackTop();
      ctx.clip();
      applySurfaceGradientShading(ctx, cx - botW - 8, topY - 12, botW * 2 + 16, 160, sideSign, 0.24, 0.22);
      ctx.fillStyle = appearance.coatShadeColor || '#db2777';
      ctx.fillRect(cx - botW - 8, topY + 42, botW * 2 + 16, 120);
      ctx.restore();

      traceBackTop();
      drawInkStroke(ctx, 11);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (backness > 0.55) {
      // In straight back view, shorts & shoulders cover the torso cleanly
      return;
    }

    // 3/4 & Side views (Panels 2 & 3): curved midriff + arched pink crop top
    const startX = hipX - sinYaw * 8;
    const startY = hipY - 18;
    const ctrlX = (startX + shoulderX) * 0.5 + sinYaw * 12;
    const ctrlY = hipY - 62;

    const evalPt = (t: number) => {
      const omt = 1 - t;
      return {
        x: omt * omt * startX + 2 * omt * t * ctrlX + t * t * shoulderX,
        y: omt * omt * startY + 2 * omt * t * ctrlY + t * t * shoulderY,
      };
    };
    const evalNorm = (t: number) => {
      const dx = 2 * (1 - t) * (ctrlX - startX) + 2 * t * (shoulderX - ctrlX);
      const dy = 2 * (1 - t) * (ctrlY - startY) + 2 * t * (shoulderY - ctrlY);
      const len = Math.max(1, Math.hypot(dx, dy));
      return { x: -dy / len, y: dx / len };
    };

    const buildRibbonPath = (t0: number, t1: number, halfW0: number, halfW1: number) => {
      const steps = 6;
      const topPts: { x: number; y: number }[] = [];
      const botPts: { x: number; y: number }[] = [];
      for (let i = 0; i <= steps; i++) {
        const frac = i / steps;
        const t = t0 + (t1 - t0) * frac;
        const hw = halfW0 + (halfW1 - halfW0) * frac;
        const p = evalPt(t);
        const n = evalNorm(t);
        // Ensure n.y <= 0 points outward/upward consistently regardless of sinYaw sign
        const flip = sideSign < 0 ? -1 : 1;
        topPts.push({ x: p.x + n.x * hw * flip, y: p.y + n.y * hw * flip });
        botPts.push({ x: p.x - n.x * hw * flip, y: p.y - n.y * hw * flip });
      }
      ctx.beginPath();
      ctx.moveTo(topPts[0].x, topPts[0].y);
      for (let i = 1; i < topPts.length; i++) {
        ctx.lineTo(topPts[i].x, topPts[i].y);
      }
      for (let i = botPts.length - 1; i >= 0; i--) {
        ctx.lineTo(botPts[i].x, botPts[i].y);
      }
      ctx.closePath();
    };

    // White midriff band (t = 0.0 -> 0.34)
    if (isGymCrop) {
      ctx.fillStyle = appearance.skinColor;
      drawInkStroke(ctx, 10);
      buildRibbonPath(0, 0.34, 28, 30);
      ctx.fill();
      ctx.stroke();
    }

    // Pink crop top (t = 0.34 -> 1.0)
    const cropStartT = isGymCrop ? 0.34 : 0.0;
    ctx.fillStyle = appearance.coatColor || '#f472b6';
    drawInkStroke(ctx, 11);
    buildRibbonPath(cropStartT, 1.0, 32, 30);
    ctx.fill();
    ctx.stroke();

    // Small dumbbell logo on crop top side
    if (isGymCrop) {
      const pMid = evalPt(0.68);
      const angle = Math.atan2(shoulderY - startY, shoulderX - startX);
      ctx.save();
      ctx.translate(pMid.x, pMid.y + 8);
      ctx.rotate(angle);
      drawInkStroke(ctx, 4.5);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.fillRect(-13, -6, 4.5, 12);
      ctx.fillRect(8.5, -6, 4.5, 12);
      ctx.restore();
    }
  };

  // 4. Inverted Hanging Head + Brown Hair Crown + Hanging Ponytail
  const drawInvertedHead = () => {
    // Back view (Panel 4): brown hair dome peeking cleanly behind top of shorts + ponytail tip between knees
    if (backness > 0.55) {
      ctx.save();
      ctx.translate(cx, hipY - 38);
      ctx.fillStyle = appearance.hairColor;
      drawInkStroke(ctx, 11);
      ctx.beginPath();
      ctx.ellipse(0, 8, headRx * 0.92, headRy * 0.58, 0, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (hasPonytail) {
        ctx.save();
        ctx.translate(cx, hipY + 26);
        ctx.fillStyle = appearance.hairColor;
        drawInkStroke(ctx, 10);
        ctx.beginPath();
        ctx.moveTo(-22, -6);
        ctx.quadraticCurveTo(-16, 76, 0, 134);
        ctx.quadraticCurveTo(16, 76, 22, -6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    // Front view (Panel 1): brown hair crown circle + pink hair tie + straight vertical ponytail between shins
    if (frontness > 0.72 && sideAmt < 0.36) {
      ctx.save();
      ctx.translate(cx, headY - 8);
      const traceCrown = () => {
        ctx.beginPath();
        ctx.ellipse(0, 0, headRx, headRy, 0, 0, Math.PI * 2);
      };
      ctx.fillStyle = appearance.hairColor;
      traceCrown();
      ctx.fill();

      ctx.save();
      traceCrown();
      ctx.clip();
      applyHeadGradientShading(ctx, headRx, headRy, sideSign, true);
      ctx.restore();

      // Re-trace crown before stroking (never stroke the inner shadow!)
      traceCrown();
      drawInkStroke(ctx, 11);
      ctx.stroke();

      if (hasPonytail) {
        const sway = breathe * 5;
        ctx.fillStyle = appearance.hairColor;
        drawInkStroke(ctx, 10);
        ctx.beginPath();
        ctx.moveTo(-18, 12);
        ctx.bezierCurveTo(-32, 74, -22, 148, sway, 196);
        ctx.bezierCurveTo(22, 148, 32, 74, 18, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = appearance.hatBandColor || '#f472b6';
        drawInkStroke(ctx, 7);
        ctx.beginPath();
        ctx.ellipse(0, 8, 15, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // 3/4 Front & Side views (Panels 2 & 3):
    // Hair dome sits on the bend side / upper-outer half; white face sits on lower / leg-facing half!
    ctx.save();
    ctx.translate(headX, headY);

    // Angle of the hair crown normal (in Canvas2D coords: -PI/2 is UP, 0 is RIGHT, PI is LEFT)
    // Bending left (sideSign=-1): 3/4 has hair at top-left (-132°), Side has hair at left (-168°).
    const hairNormalAngle =
      sideSign < 0
        ? -Math.PI * (0.72 + (1 - frontness) * 0.24)
        : -Math.PI * (0.28 - (1 - frontness) * 0.24);

    // Draw ponytail curving smoothly from the hair-crown edge straight down
    if (hasPonytail) {
      const attachX = Math.cos(hairNormalAngle - sideSign * 0.28) * (headRx * 0.88);
      const attachY = Math.sin(hairNormalAngle - sideSign * 0.28) * (headRy * 0.88);
      const sway = breathe * 5;

      ctx.fillStyle = appearance.hairColor;
      drawInkStroke(ctx, 10);
      ctx.beginPath();
      ctx.moveTo(attachX - 12, attachY);
      ctx.bezierCurveTo(
        attachX + sideSign * 36 + sway,
        attachY + 46,
        attachX + sideSign * 28 + sway,
        attachY + 126,
        attachX + sideSign * 12 + sway,
        attachY + 178,
      );
      ctx.bezierCurveTo(
        attachX - sideSign * 10 + sway,
        attachY + 124,
        attachX - sideSign * 12,
        attachY + 46,
        attachX + 12,
        attachY,
      );
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = appearance.hatBandColor || '#f472b6';
      drawInkStroke(ctx, 7);
      ctx.beginPath();
      ctx.ellipse(attachX, attachY, 14, 10, hairNormalAngle, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Circular/bean hanging head base
    const traceHeadCircle = () => {
      ctx.beginPath();
      ctx.ellipse(0, 0, headRx, headRy, 0, 0, Math.PI * 2);
    };
    ctx.fillStyle = appearance.skinColor;
    traceHeadCircle();
    ctx.fill();

    // Clip brown hair cap onto the hairNormalAngle half of the head
    ctx.save();
    traceHeadCircle();
    ctx.clip();

    // Subtle directional gradient lighting + facial cel shadow
    applyHeadGradientShading(ctx, headRx, headRy, sideSign, false);

    // Hair cap rotated to hairNormalAngle (covers top/hair half cleanly)
    ctx.save();
    ctx.rotate(hairNormalAngle + Math.PI / 2);
    ctx.fillStyle = appearance.hairColor;
    ctx.beginPath();
    ctx.moveTo(-headRx * 1.25, -headRy * 1.25);
    ctx.lineTo(headRx * 1.25, -headRy * 1.25);
    ctx.lineTo(headRx * 1.2, headRy * 0.16);
    ctx.quadraticCurveTo(0, -headRy * 0.12, -headRx * 1.2, headRy * 0.16);
    ctx.closePath();
    ctx.fill();
    applySurfaceGradientShading(ctx, -headRx * 1.25, -headRy * 1.25, headRx * 2.5, headRy * 1.45, sideSign, 0.22, 0.2);

    drawInkStroke(ctx, 9);
    ctx.beginPath();
    ctx.moveTo(-headRx * 1.1, headRy * 0.16);
    ctx.quadraticCurveTo(0, -headRy * 0.12, headRx * 1.1, headRy * 0.16);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Closed/relaxed focused eyes on the white face half (opposite hairNormalAngle)
    ctx.save();
    ctx.rotate(hairNormalAngle + Math.PI / 2);
    const eyeY = headRy * 0.42;
    drawInkStroke(ctx, 7.5);
    ctx.beginPath();
    ctx.moveTo(-26, eyeY + 4);
    ctx.lineTo(-8, eyeY);
    ctx.moveTo(8, eyeY);
    ctx.lineTo(26, eyeY + 4);
    ctx.stroke();
    ctx.restore();

    // Outer head ink stroke (clean, never strokes inner shadows)
    traceHeadCircle();
    drawInkStroke(ctx, 11);
    ctx.stroke();
    ctx.restore();
  };

  // 5. Straight Vertical Hanging Arms & White Outlined Hands
  const drawArms = (which: 'all' | 'back' | 'front') => {
    const handY = soleY - 54 + breathe * 4;
    if (backness > 0.55) {
      // Panel 4: subtle curved arms tucked along outer sides of shorts down beside thighs
      drawInkStroke(ctx, 14);
      ctx.beginPath();
      ctx.moveTo(cx - 56, hipY - 30);
      ctx.quadraticCurveTo(cx - 76, hipY + 35, cx - 54, hipY + 128);
      ctx.moveTo(cx + 56, hipY - 30);
      ctx.quadraticCurveTo(cx + 76, hipY + 35, cx + 54, hipY + 128);
      ctx.stroke();
      return;
    }

    const drawSingleArm = (axSign: number) => {
      const sx =
        frontness > 0.72 && sideAmt < 0.36
          ? cx + axSign * 78
          : shoulderX + axSign * 14 * (1 - sideAmt);
      const sy =
        frontness > 0.72 && sideAmt < 0.36
          ? shoulderY - 56
          : shoulderY + 10;
      const hx = sx + axSign * (frontness > 0.65 ? 14 : 4);

      drawInkStroke(ctx, 14);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + hx) * 0.5 + axSign * 4, (sy + handY) * 0.5, hx, handY);
      ctx.stroke();

      if (isGymCrop || isGymTank) {
        ctx.fillStyle = appearance.skinColor;
        drawInkStroke(ctx, 8);
        ctx.beginPath();
        ctx.arc(hx, handY, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(hx, handY, 13, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    if (which === 'all') {
      drawSingleArm(-1);
      drawSingleArm(1);
    } else if (which === 'back') {
      drawSingleArm(-sideSign);
    } else {
      drawSingleArm(sideSign);
    }
  };

  // Depth-ordered painter assembly
  drawLegs();
  drawShoes();

  if (backness > 0.55) {
    drawInvertedHead();
    drawShorts();
    drawArms('all');
  } else if (sideAmt > 0.34) {
    drawArms('back');
    drawShorts();
    drawArchedTorso();
    drawInvertedHead();
    drawArms('front');
  } else {
    drawArchedTorso();
    drawInvertedHead();
    drawArms('all');
  }
}

function drawLogRollPose(
  ctx: CanvasRenderingContext2D,
  state: ScientistDrawState,
  cx: number,
  soleY: number,
) {
  const appearance = state.appearance ?? DEFAULT_APPEARANCE;
  const roll = state.walkPhase;
  const rollCos = Math.cos(roll);
  const bodyY = soleY - 96;
  const headX = cx - 185;
  const hipX = cx + 65;
  const footX = cx + 220;

  ctx.save();
  // Stiff straight legs lying flat
  drawInkStroke(ctx, 18);
  ctx.beginPath();
  ctx.moveTo(hipX, bodyY - 12);
  ctx.lineTo(footX, bodyY - 10 + Math.sin(roll) * 8);
  ctx.moveTo(hipX, bodyY + 12);
  ctx.lineTo(footX, bodyY + 10 - Math.sin(roll) * 8);
  ctx.stroke();

  // Horizontal stiff torso log
  ctx.fillStyle = appearance.coatColor || '#0d9488';
  drawInkStroke(ctx, 12);
  ctx.beginPath();
  ctx.roundRect(headX + 55, bodyY - 42, hipX - headX - 45, 84, 24);
  ctx.fill();
  ctx.stroke();

  // Rolling stripe / shorts band around hips
  ctx.fillStyle = appearance.vestColor || '#0f172a';
  ctx.beginPath();
  ctx.roundRect(hipX - 24, bodyY - 40, 48, 80, 14);
  ctx.fill();
  ctx.stroke();

  // Arms pinned straight along torso spinning with roll angle
  const armOffsetY = Math.sin(roll) * 28;
  drawInkStroke(ctx, 15);
  ctx.beginPath();
  ctx.moveTo(headX + 75, bodyY + armOffsetY);
  ctx.lineTo(hipX - 10, bodyY + armOffsetY * 0.85);
  ctx.stroke();

  // Head rolling horizontally
  ctx.fillStyle = '#ffffff';
  drawInkStroke(ctx, 13);
  ctx.beginPath();
  ctx.arc(headX, bodyY, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating facial band when facing toward viewer
  if (rollCos > -0.25) {
    ctx.save();
    ctx.translate(headX, bodyY + Math.sin(roll) * 24);
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(-8, -14, 7, 0, Math.PI * 2);
    ctx.arc(14, -14, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawScientistToCanvas(
  canvas: Any2DCanvas,
  state: ScientistDrawState,
) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Draw in a spacious 660x1000 virtual coordinate space scaled cleanly to canvas
  const vW = 660;
  const vH = 1000;
  ctx.save();
  ctx.scale(W / vW, H / vH);

  const relYaw = normalizeAngle(state.relYaw ?? 0);
  const absYaw = Math.abs(relYaw);
  const sideSign = relYaw >= 0 ? 1 : -1;
  const isBack = absYaw > Math.PI * 0.62;
  const turn = isBack
    ? Math.max(0, (Math.PI - absYaw) / (Math.PI * 0.38))
    : Math.min(1, absYaw / (Math.PI * 0.5));

  const cx = vW * 0.5;
  const soleY = vH * 0.945;

  // Apply elastic squash & stretch pivoted cleanly at soles
  const squashY = state.squashY || 1;
  const squashX = 1 / Math.sqrt(Math.max(0.75, squashY));
  ctx.translate(cx, soleY);
  ctx.scale(squashX, squashY);
  ctx.translate(-cx, -soleY);

  if (state.pose === 'yoga_bend') {
    drawYogaBendPose(ctx, state, cx, soleY, relYaw);
    ctx.restore();
    return;
  }
  if (state.pose === 'log_roll') {
    drawLogRollPose(ctx, state, cx, soleY);
    ctx.restore();
    return;
  }

  const bob = Math.abs(Math.sin(state.walkPhase)) * 18;
  const hipY = soleY - 220 - bob;
  const effectiveLean =
    state.pose === 'sneak_photo'
      ? 0.28 * (sideSign >= 0 ? 1 : -1)
      : state.pose === 'flee_run'
        ? 0.34 * (sideSign >= 0 ? 1 : -1)
        : state.torsoLean;
  const leanOffsetX = Math.sin(effectiveLean) * 185;
  const shoulderY =
    state.pose === 'sneak_photo'
      ? hipY - 168
      : hipY - 200;
  const shoulderX = cx + leanOffsetX;
  const headY = shoulderY - 142;
  const headX = shoulderX + leanOffsetX * 0.35;

  // 1. Articulated Two-Segment Stick Legs (with turnaround stride projection)
  const strideScale = 0.65 + 0.55 * turn;
  const stride = Math.sin(state.walkPhase) * 48 * strideScale;
  const hipSpread = 28 * (1 - turn * 0.65);
  const footSpread = 42 * (1 - turn * 0.65);

  const leftFootX = cx - footSpread - stride;
  const rightFootX = cx + footSpread + stride;
  const leftFootY = soleY - Math.max(0, -Math.cos(state.walkPhase) * 26);
  const rightFootY = soleY - Math.max(0, Math.cos(state.walkPhase) * 26);

  const kneeBias = sideSign * (14 + turn * 26);
  const leftKneeX = (cx - hipSpread + leftFootX) * 0.5 + kneeBias;
  const rightKneeX = (cx + hipSpread + rightFootX) * 0.5 + kneeBias;
  const leftKneeY = (hipY + leftFootY) * 0.5 - 12;
  const rightKneeY = (hipY + rightFootY) * 0.5 - 12;

  drawInkStroke(ctx, 18);
  ctx.beginPath();
  ctx.moveTo(cx - hipSpread, hipY);
  ctx.quadraticCurveTo(leftKneeX, leftKneeY, leftFootX, leftFootY);
  ctx.moveTo(cx + hipSpread, hipY);
  ctx.quadraticCurveTo(rightKneeX, rightKneeY, rightFootX, rightFootY);
  ctx.stroke();

  const appearance = state.appearance ?? DEFAULT_APPEARANCE;
  const isGymCrop = appearance.outfitStyle === 'gym_crop';
  const isGymTank = appearance.outfitStyle === 'gym_tank';
  const hasPonytail = appearance.hairStyle === 'ponytail';

  // Background ponytail behind head/shoulders when viewed from front, 3/4, or side
  if (hasPonytail && !isBack) {
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(state.headTilt);
    const tailDir = turn < 0.22 ? 1 : -sideSign;
    const tailOut = 0.42 + turn * 0.68;
    const sway = Math.sin(state.walkPhase * 0.8) * 10;

    ctx.fillStyle = appearance.hairColor;
    drawInkStroke(ctx, 11);
    ctx.beginPath();
    ctx.moveTo(tailDir * 102 * tailOut, -54);
    ctx.bezierCurveTo(
      tailDir * (175 + turn * 32) + sway,
      -10,
      tailDir * (186 + turn * 26) + sway,
      145,
      tailDir * (132 + turn * 20) + sway,
      215,
    );
    ctx.bezierCurveTo(
      tailDir * (112 + turn * 18) + sway * 0.6,
      140,
      tailDir * (118 + turn * 12),
      40,
      tailDir * 82 * tailOut,
      -26,
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (turn > 0.25) {
      ctx.fillStyle = appearance.hatBandColor || '#f472b6';
      drawInkStroke(ctx, 7);
      ctx.beginPath();
      ctx.ellipse(tailDir * 106 * tailOut, -44, 15, 19, tailDir * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Shoes / Feet oriented along turnaround direction
  const shoeDir = turn > 0.45 ? sideSign : 0;
  if (isGymCrop) {
    const drawSneaker = (fx: number, fy: number, footSign: number) => {
      ctx.save();
      ctx.translate(fx + (shoeDir !== 0 ? shoeDir * 12 : footSign * 8), fy);
      const dir = shoeDir !== 0 ? shoeDir : footSign;
      const w = turn > 0.45 ? 36 : 30;

      // White sneaker upper
      ctx.fillStyle = '#f8fafc';
      drawInkStroke(ctx, 7);
      ctx.beginPath();
      ctx.moveTo(-w * 0.85, 0);
      ctx.quadraticCurveTo(-w * 0.9, -28, -w * 0.25, -30);
      ctx.quadraticCurveTo(w * 0.45, -28, w * 0.95, -6);
      ctx.lineTo(w * 0.95, 6);
      ctx.lineTo(-w * 0.85, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pink sole & heel accent
      ctx.fillStyle = appearance.coatColor || '#f472b6';
      ctx.fillRect(-w * 0.85, -3, w * 1.8, 10);
      ctx.strokeRect(-w * 0.85, -3, w * 1.8, 10);
      ctx.beginPath();
      ctx.roundRect(dir >= 0 ? -w * 0.82 : w * 0.24, -22, w * 0.56, 19, 6);
      ctx.fill();
      ctx.stroke();

      // Lace ticks
      drawInkStroke(ctx, 4.5);
      ctx.beginPath();
      ctx.moveTo(dir * 2, -20);
      ctx.lineTo(dir * 12, -17);
      ctx.moveTo(dir * 5, -13);
      ctx.lineTo(dir * 15, -10);
      ctx.stroke();
      ctx.restore();
    };
    drawSneaker(leftFootX, leftFootY, -1);
    drawSneaker(rightFootX, rightFootY, 1);
  } else if (isGymTank) {
    // Classic clean curved stickman feet matching reference turnaround
    const drawStickFoot = (fx: number, fy: number, footSign: number) => {
      const dir = shoeDir !== 0 ? shoeDir : footSign;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(fx + dir * 15, fy + 2, 26, 9, dir * 0.08, 0, Math.PI * 2);
      ctx.fill();
    };
    drawStickFoot(leftFootX, leftFootY, -1);
    drawStickFoot(rightFootX, rightFootY, 1);
  } else {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(leftFootX + (shoeDir !== 0 ? shoeDir * 14 : -10), leftFootY, 26, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(rightFootX + (shoeDir !== 0 ? shoeDir * 14 : 10), rightFootY, 26, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Torso & Outfit (Lab Coat OR Pink Gym Crop Tank + Striped Shorts OR Sleeveless Gym Tank + Black Shorts)
  const torsoWidthScale = 1 - turn * 0.28;
  const shoulderHalfW = (isGymCrop || isGymTank ? 60 : 72) * torsoWidthScale;
  const hemHalfW = (isGymCrop || isGymTank ? 68 : 90) * torsoWidthScale;
  const chestCenterShift = sideSign * turn * 24;

  if (isGymCrop) {
    // 2A. Midriff waist connecting crop tank and shorts
    const waistW = 46 * torsoWidthScale;
    ctx.fillStyle = appearance.skinColor;
    drawInkStroke(ctx, 11);
    ctx.beginPath();
    ctx.moveTo(shoulderX - waistW, shoulderY + 114);
    ctx.lineTo(shoulderX + waistW, shoulderY + 114);
    ctx.lineTo(cx + waistW * 1.06, hipY - 22);
    ctx.lineTo(cx - waistW * 1.06, hipY - 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!isBack) {
      drawInkStroke(ctx, 5);
      ctx.beginPath();
      ctx.arc(cx + chestCenterShift * 0.35, hipY - 40, 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 2B. Hot-pink athletic gym shorts with crisp white side stripe
    const shortsTopW = 54 * torsoWidthScale;
    const shortsLegW = 68 * torsoWidthScale;
    ctx.save();
    ctx.fillStyle = appearance.vestColor || '#ec4899';
    drawInkStroke(ctx, 12);
    ctx.beginPath();
    ctx.moveTo(cx - shortsTopW, hipY - 28);
    ctx.lineTo(cx + shortsTopW, hipY - 28);
    ctx.lineTo(cx + shortsLegW, hipY + 46);
    ctx.lineTo(cx + 8 * torsoWidthScale, hipY + 46);
    ctx.lineTo(cx, hipY + 22);
    ctx.lineTo(cx - 8 * torsoWidthScale, hipY + 46);
    ctx.lineTo(cx - shortsLegW, hipY + 46);
    ctx.closePath();
    ctx.fill();

    // Subtle directional gradient lighting + cel shading on shorts
    ctx.save();
    ctx.clip();
    applySurfaceGradientShading(ctx, cx - shortsLegW - 8, hipY - 30, shortsLegW * 2 + 16, 90, sideSign, 0.22, 0.22);
    ctx.fillStyle = appearance.coatShadeColor || '#db2777';
    if (sideSign >= 0) {
      ctx.fillRect(cx - shortsLegW - 8, hipY - 30, shortsLegW * 0.72, 90);
    } else {
      ctx.fillRect(cx + shortsLegW * 0.25, hipY - 30, shortsLegW * 0.85, 90);
    }
    // White athletic side stripes
    ctx.fillStyle = '#ffffff';
    drawInkStroke(ctx, 4);
    if (turn < 0.45) {
      ctx.fillRect(cx - shortsLegW + 2, hipY - 24, 10, 68);
      ctx.fillRect(cx + shortsLegW - 12, hipY - 24, 10, 68);
    } else {
      const stripeX = cx + sideSign * 6;
      ctx.fillRect(stripeX - 5, hipY - 24, 10, 68);
    }
    ctx.restore();
    ctx.stroke();
    ctx.restore();

    // 2C. Bright pink crop tank top with straps & chest dumbbell icon
    ctx.save();
    ctx.fillStyle = appearance.coatColor || '#f472b6';
    drawInkStroke(ctx, 12);
    ctx.beginPath();
    ctx.moveTo(shoulderX - shoulderHalfW, shoulderY + 6);
    ctx.lineTo(shoulderX - shoulderHalfW * 0.56, shoulderY + 6);
    if (!isBack) {
      ctx.quadraticCurveTo(shoulderX + chestCenterShift * 0.4, shoulderY + 44, shoulderX + shoulderHalfW * 0.56, shoulderY + 6);
    } else {
      ctx.quadraticCurveTo(shoulderX, shoulderY + 26, shoulderX + shoulderHalfW * 0.56, shoulderY + 6);
    }
    ctx.lineTo(shoulderX + shoulderHalfW, shoulderY + 6);
    ctx.quadraticCurveTo(shoulderX + shoulderHalfW * 0.88, shoulderY + 56, shoulderX + waistW * 1.08, shoulderY + 122);
    ctx.quadraticCurveTo(shoulderX, shoulderY + 130, shoulderX - waistW * 1.08, shoulderY + 122);
    ctx.quadraticCurveTo(shoulderX - shoulderHalfW * 0.88, shoulderY + 56, shoulderX - shoulderHalfW, shoulderY + 6);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.clip();
    applySurfaceGradientShading(ctx, shoulderX - shoulderHalfW - 8, shoulderY, shoulderHalfW * 2 + 16, 140, sideSign, 0.24, 0.22);
    ctx.fillStyle = appearance.coatShadeColor || '#db2777';
    if (sideSign >= 0) {
      ctx.fillRect(shoulderX - shoulderHalfW - 8, shoulderY, shoulderHalfW * 0.7, 140);
    } else {
      ctx.fillRect(shoulderX + shoulderHalfW * 0.3, shoulderY, shoulderHalfW * 0.8, 140);
    }
    ctx.restore();
    ctx.stroke();

    // Tiny black dumbbell emblem on front chest
    if (!isBack && turn < 0.8) {
      const dbX = shoulderX + chestCenterShift * 0.55;
      const dbY = shoulderY + 76;
      const dbS = Math.max(0.45, 1 - turn * 0.45);
      ctx.fillStyle = INK;
      drawInkStroke(ctx, 5);
      ctx.beginPath();
      ctx.moveTo(dbX - 18 * dbS, dbY);
      ctx.lineTo(dbX + 18 * dbS, dbY);
      ctx.stroke();
      ctx.fillRect(dbX - 22 * dbS, dbY - 11, 7 * dbS, 22);
      ctx.fillRect(dbX + 15 * dbS, dbY - 11, 7 * dbS, 22);
    }
    ctx.restore();
  } else if (isGymTank) {
    // 2D. Rounded black athletic shorts/trunks directly below sleeveless tank top
    const shortsW = 66 * torsoWidthScale;
    ctx.save();
    ctx.fillStyle = appearance.vestColor || '#14161c';
    drawInkStroke(ctx, 12);
    ctx.beginPath();
    ctx.moveTo(cx - shortsW * 0.94, hipY - 34);
    ctx.lineTo(cx + shortsW * 0.94, hipY - 34);
    ctx.quadraticCurveTo(cx + shortsW * 1.12, hipY + 12, cx + shortsW * 0.78, hipY + 34);
    ctx.quadraticCurveTo(cx, hipY + 46, cx - shortsW * 0.78, hipY + 34);
    ctx.quadraticCurveTo(cx - shortsW * 1.12, hipY + 12, cx - shortsW * 0.94, hipY - 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 2E. Sleeveless athletic tank top with scoop neckline & crisp armhole cutouts
    const tankW = 64 * torsoWidthScale;
    const hemW = 68 * torsoWidthScale;
    ctx.save();
    ctx.fillStyle = appearance.coatColor || '#4b8fb3';
    drawInkStroke(ctx, 12);
    ctx.beginPath();
    ctx.moveTo(shoulderX - tankW * 0.88, shoulderY + 4);
    ctx.lineTo(shoulderX - tankW * 0.48, shoulderY + 4);
    // Scoop neckline
    if (!isBack) {
      ctx.quadraticCurveTo(
        shoulderX + chestCenterShift * 0.45,
        shoulderY + 56,
        shoulderX + tankW * 0.48,
        shoulderY + 4,
      );
    } else {
      ctx.quadraticCurveTo(shoulderX, shoulderY + 32, shoulderX + tankW * 0.48, shoulderY + 4);
    }
    ctx.lineTo(shoulderX + tankW * 0.88, shoulderY + 4);
    ctx.quadraticCurveTo(shoulderX + tankW * 0.96, shoulderY + 62, cx + hemW, hipY - 28);
    ctx.lineTo(cx - hemW, hipY - 28);
    ctx.quadraticCurveTo(shoulderX - tankW * 0.96, shoulderY + 62, shoulderX - tankW * 0.88, shoulderY + 4);
    ctx.closePath();
    ctx.fill();

    // Subtle directional gradient lighting + cel shading on tank top
    ctx.save();
    ctx.clip();
    applySurfaceGradientShading(ctx, shoulderX - hemW - 10, shoulderY - 4, hemW * 2 + 20, hipY - shoulderY, sideSign, 0.24, 0.22);
    ctx.fillStyle = appearance.coatShadeColor || '#377292';
    if (sideSign >= 0) {
      ctx.fillRect(shoulderX - hemW - 10, shoulderY - 4, hemW * 0.65, hipY - shoulderY);
    } else {
      ctx.fillRect(shoulderX + hemW * 0.35, shoulderY - 4, hemW * 0.75, hipY - shoulderY);
    }
    ctx.restore();
    ctx.stroke();

    // Skin cutout inside scoop neckline
    ctx.fillStyle = appearance.skinColor;
    drawInkStroke(ctx, 10);
    ctx.beginPath();
    ctx.moveTo(shoulderX - tankW * 0.48, shoulderY + 4);
    if (!isBack) {
      ctx.quadraticCurveTo(
        shoulderX + chestCenterShift * 0.45,
        shoulderY + 56,
        shoulderX + tankW * 0.48,
        shoulderY + 4,
      );
    } else {
      ctx.quadraticCurveTo(shoulderX, shoulderY + 32, shoulderX + tankW * 0.48, shoulderY + 4);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisp sleeveless armhole cutouts showing white shoulder slivers
    drawInkStroke(ctx, 9);
    ctx.fillStyle = appearance.skinColor;
    if (turn < 0.62) {
      // Left & right front/back armholes
      ctx.beginPath();
      ctx.ellipse(shoulderX - tankW * 0.88, shoulderY + 34, 11, 24, 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(shoulderX + tankW * 0.88, shoulderY + 34, 11, 24, -0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      // Side profile single prominent armhole loop
      ctx.beginPath();
      ctx.ellipse(shoulderX + sideSign * 6, shoulderY + 36, 16, 28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else {
    ctx.save();
    drawInkStroke(ctx, 14);
    ctx.fillStyle = appearance.coatColor;
    ctx.beginPath();
    ctx.moveTo(shoulderX - shoulderHalfW, shoulderY + 12);
    ctx.quadraticCurveTo(shoulderX, shoulderY - 10, shoulderX + shoulderHalfW, shoulderY + 12);
    ctx.lineTo(cx + hemHalfW, hipY + 34);
    ctx.quadraticCurveTo(cx, hipY + 54, cx - hemHalfW, hipY + 34);
    ctx.closePath();
    ctx.fill();

    // Subtle directional gradient lighting + side cel shading on lab coat
    ctx.save();
    ctx.clip();
    applySurfaceGradientShading(ctx, shoulderX - hemHalfW - 10, shoulderY - 15, hemHalfW * 2 + 20, hipY - shoulderY + 85, sideSign, 0.26, 0.18);
    ctx.fillStyle = appearance.coatShadeColor;
    if (sideSign >= 0) {
      ctx.fillRect(shoulderX - hemHalfW - 10, shoulderY - 15, hemHalfW * 0.85, hipY - shoulderY + 85);
    } else {
      ctx.fillRect(shoulderX + hemHalfW * 0.2, shoulderY - 15, hemHalfW * 0.9, hipY - shoulderY + 85);
    }
    ctx.restore();
    ctx.stroke();

    if (!isBack) {
      // Vest + Bowtie inside coat V (shifted with turnaround)
      const lapelX = shoulderX + chestCenterShift;
      const lapelW = 34 * (1 - turn * 0.35);
      ctx.fillStyle = appearance.vestColor;
      ctx.beginPath();
      ctx.moveTo(lapelX - lapelW, shoulderY + 8);
      ctx.lineTo(lapelX + lapelW, shoulderY + 8);
      ctx.lineTo(lapelX + chestCenterShift * 0.2, shoulderY + 140);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = appearance.tieColor;
      drawInkStroke(ctx, 7);
      const tieW = 22 * (1 - turn * 0.35);
      ctx.beginPath();
      ctx.moveTo(lapelX, shoulderY + 26);
      ctx.lineTo(lapelX - tieW, shoulderY + 14);
      ctx.lineTo(lapelX - tieW, shoulderY + 38);
      ctx.closePath();
      ctx.moveTo(lapelX, shoulderY + 26);
      ctx.lineTo(lapelX + tieW, shoulderY + 14);
      ctx.lineTo(lapelX + tieW, shoulderY + 38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pocket + Pen detail (hidden if turned sharply away)
      if (turn < 0.75 || sideSign < 0) {
        drawInkStroke(ctx, 7);
        const px = shoulderX + 24 * torsoWidthScale + chestCenterShift * 0.4;
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(px, shoulderY + 84, 30 * torsoWidthScale, 36);
        ctx.strokeRect(px, shoulderY + 84, 30 * torsoWidthScale, 36);
        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(px + 7, shoulderY + 68, 8, 17);
      }
    } else {
      // Back seam on coat when seen from behind
      drawInkStroke(ctx, 8);
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY + 10);
      ctx.lineTo(cx, hipY + 42);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Neck Stem & Collar Shadow Anchor (prevents floating head look)
  drawInkStroke(ctx, 14);
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY + (isGymCrop || isGymTank ? 24 : 2));
  ctx.lineTo(headX, headY + 95);
  ctx.stroke();

  if (!isGymCrop && !isGymTank) {
    ctx.fillStyle = 'rgba(36, 23, 38, 0.18)';
    ctx.beginPath();
    ctx.ellipse(shoulderX + chestCenterShift * 0.3, shoulderY + 6, 36 * torsoWidthScale, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Articulated Two-Segment Stick Arms & Props
  const armSwing = Math.sin(state.walkPhase) * 55;
  let lHand = { x: shoulderX - 102 * torsoWidthScale, y: hipY - 22 - armSwing * 0.3 };
  let rHand = { x: shoulderX + 118 * torsoWidthScale, y: hipY - 22 + armSwing * 0.3 };
  let lElbow = { x: (shoulderX - shoulderHalfW + lHand.x) * 0.5 - 24, y: (shoulderY + lHand.y) * 0.5 + 14 };
  let rElbow = { x: (shoulderX + shoulderHalfW + rHand.x) * 0.5 + 24, y: (shoulderY + rHand.y) * 0.5 + 14 };

  if (state.pose === 'inspect') {
    lHand = { x: shoulderX - 96 * torsoWidthScale, y: hipY - 12 };
    rHand = { x: shoulderX + 124 + sideSign * turn * 32, y: shoulderY + 18 };
    rElbow = { x: shoulderX + 128, y: shoulderY + 96 };
  } else if (state.pose === 'stack') {
    const reachDir = sideSign || 1;
    lHand = { x: shoulderX + reachDir * 82, y: shoulderY + 18 };
    rHand = { x: shoulderX + reachDir * 145, y: shoulderY + 8 };
    lElbow = { x: shoulderX + reachDir * 48, y: shoulderY + 82 };
    rElbow = { x: shoulderX + reachDir * 95, y: shoulderY + 80 };
  } else if (state.pose === 'rush') {
    lHand = { x: shoulderX - 115 - armSwing * 0.65, y: shoulderY + 15 };
    rHand = { x: shoulderX + 108 + armSwing * 0.55, y: hipY - 18 };
    lElbow = { x: shoulderX - 88, y: shoulderY + 75 };
    rElbow = { x: shoulderX + 78, y: shoulderY + 90 };
  } else if (state.pose === 'drop_jaw') {
    lHand = { x: headX - 102, y: headY + 62 };
    lElbow = { x: shoulderX - 128, y: shoulderY + 25 };
    rHand = { x: shoulderX + 122, y: shoulderY + 14 };
    rElbow = { x: shoulderX + 115, y: shoulderY + 92 };
  } else if (state.pose === 'scratch') {
    lHand = { x: shoulderX - 94, y: hipY - 12 };
    rHand = { x: headX + 74, y: headY - 72 };
    rElbow = { x: shoulderX + 146, y: shoulderY - 35 };
  } else if (state.pose === 'point_up' || state.pose === 'present') {
    lHand = { x: shoulderX - 106, y: hipY - 32 };
    rHand = { x: shoulderX + 138, y: shoulderY - 58 };
    rElbow = { x: shoulderX + 135, y: shoulderY + 35 };
  } else if (state.pose === 'lift') {
    // Rhythmic bicep curl / overhead dumbbell press
    const curl = Math.sin(state.walkPhase) * 0.5 + 0.5;
    lHand = { x: shoulderX - 116 * torsoWidthScale, y: shoulderY + 125 - curl * 135 };
    rHand = { x: shoulderX + 116 * torsoWidthScale, y: shoulderY + 125 - curl * 135 };
    lElbow = { x: shoulderX - 108 * torsoWidthScale, y: shoulderY + 108 };
    rElbow = { x: shoulderX + 108 * torsoWidthScale, y: shoulderY + 108 };
  } else if (state.pose === 'punch') {
    // Boxing guard + alternating jab extension
    const jab = Math.sin(state.walkPhase);
    const rExt = Math.max(0, jab) * 95;
    const lExt = Math.max(0, -jab) * 75;
    lHand = { x: shoulderX - 75 + lExt * 0.4, y: shoulderY - 12 - lExt * 0.35 };
    rHand = { x: shoulderX + 82 + rExt * 0.85, y: shoulderY - 18 - rExt * 0.25 };
    lElbow = { x: shoulderX - 98, y: shoulderY + 56 };
    rElbow = { x: shoulderX + 96 + rExt * 0.35, y: shoulderY + 52 };
  } else if (state.pose === 'stretch') {
    // Overhead V-stretch warm-up
    const sway = Math.sin(state.walkPhase * 0.7) * 24;
    lHand = { x: shoulderX - 125 + sway, y: headY - 76 };
    rHand = { x: shoulderX + 125 + sway, y: headY - 76 };
    lElbow = { x: shoulderX - 115 + sway * 0.5, y: shoulderY - 38 };
    rElbow = { x: shoulderX + 115 + sway * 0.5, y: shoulderY - 38 };
  } else if (state.pose === 'cardio_run') {
    // Athletic sprint arm pump
    lHand = { x: shoulderX - 112 - armSwing * 0.75, y: shoulderY + 34 + armSwing * 0.45 };
    rHand = { x: shoulderX + 112 + armSwing * 0.75, y: shoulderY + 34 - armSwing * 0.45 };
    lElbow = { x: shoulderX - 118, y: shoulderY + 86 };
    rElbow = { x: shoulderX + 118, y: shoulderY + 86 };
  } else if (state.pose === 'phone_check') {
    // Holding phone up near face while gasping with free hand
    const reachDir = sideSign || 1;
    lHand = { x: headX - 88, y: headY + 72 };
    lElbow = { x: shoulderX - 108, y: shoulderY + 46 };
    rHand = { x: shoulderX + reachDir * 105, y: headY + 46 };
    rElbow = { x: shoulderX + reachDir * 118, y: shoulderY + 76 };
  } else if (state.pose === 'sneak_photo') {
    // Creepy hunched photo snap holding smartphone aimed straight out
    const reachDir = sideSign || 1;
    lHand = { x: shoulderX - reachDir * 68, y: hipY - 14 };
    lElbow = { x: shoulderX - reachDir * 86, y: shoulderY + 62 };
    rHand = { x: shoulderX + reachDir * 145, y: headY + 26 };
    rElbow = { x: shoulderX + reachDir * 112, y: shoulderY + 42 };
  } else if (state.pose === 'look_around') {
    // Looking left & right suspiciously checking if coast is clear
    const peek = Math.sin(state.walkPhase * 1.1) * 26;
    lHand = { x: shoulderX - 98, y: hipY - 12 };
    lElbow = { x: shoulderX - 104, y: shoulderY + 64 };
    rHand = { x: headX + 64 + peek * 0.4, y: headY + 64 };
    rElbow = { x: shoulderX + 122, y: shoulderY + 46 };
  } else if (state.pose === 'flee_run') {
    // Panicked fast escape run
    const sprint = Math.sin(state.walkPhase * 1.45) * 78;
    lHand = { x: shoulderX - 118 - sprint * 0.7, y: shoulderY + 12 + sprint * 0.45 };
    rHand = { x: shoulderX + 122 + sprint * 0.7, y: shoulderY + 8 - sprint * 0.45 };
    lElbow = { x: shoulderX - 128, y: shoulderY + 76 };
    rElbow = { x: shoulderX + 128, y: shoulderY + 76 };
  } else if (state.pose === 'walk') {
    // Natural upright walking swing
    const stride = Math.sin(state.walkPhase * 0.9) * 44;
    lHand = { x: shoulderX - 96 - stride * 0.5, y: hipY + 12 + stride * 0.25 };
    rHand = { x: shoulderX + 96 + stride * 0.5, y: hipY + 12 - stride * 0.25 };
    lElbow = { x: shoulderX - 102, y: shoulderY + 76 };
    rElbow = { x: shoulderX + 102, y: shoulderY + 76 };
  } else if (state.pose === 'deadlift') {
    const pull = 0.5 - 0.5 * Math.cos(state.walkPhase);
    const drop = (1 - pull) * 112;
    lHand = { x: shoulderX - 72 * torsoWidthScale, y: hipY + 26 + drop };
    rHand = { x: shoulderX + 72 * torsoWidthScale, y: hipY + 26 + drop };
    lElbow = { x: shoulderX - 80 * torsoWidthScale, y: shoulderY + 110 + drop * 0.55 };
    rElbow = { x: shoulderX + 80 * torsoWidthScale, y: shoulderY + 110 + drop * 0.55 };
  } else if (state.pose === 'bench_press') {
    const press = 0.5 - 0.5 * Math.cos(state.walkPhase);
    const liftY = press * 118;
    // Draw bench cushion behind character
    ctx.fillStyle = '#1e293b';
    drawInkStroke(ctx, 10);
    ctx.beginPath();
    ctx.roundRect(cx - 120, hipY - 22, 240, 32, 8);
    ctx.fill();
    ctx.stroke();

    lHand = { x: shoulderX - 84 * torsoWidthScale, y: shoulderY + 18 - liftY };
    rHand = { x: shoulderX + 84 * torsoWidthScale, y: shoulderY + 18 - liftY };
    lElbow = { x: shoulderX - 118 * torsoWidthScale, y: shoulderY + 62 - liftY * 0.4 };
    rElbow = { x: shoulderX + 118 * torsoWidthScale, y: shoulderY + 62 - liftY * 0.4 };
  } else if (state.pose === 'shoulder_roll') {
    const cxO = Math.sin(state.walkPhase) * 32;
    const cyO = Math.cos(state.walkPhase) * 32;
    lHand = { x: shoulderX - 112 + cxO, y: shoulderY + 10 + cyO };
    rHand = { x: shoulderX + 112 - cxO, y: shoulderY + 10 - cyO };
    lElbow = { x: shoulderX - 122 + cxO * 0.6, y: shoulderY + 56 + cyO * 0.6 };
    rElbow = { x: shoulderX + 122 - cxO * 0.6, y: shoulderY + 56 - cyO * 0.6 };
  } else if (state.pose === 'leg_stretch') {
    const reach = Math.sin(state.walkPhase * 0.7) * 26;
    lHand = { x: shoulderX - 86 + reach, y: hipY + 72 };
    rHand = { x: shoulderX + 86 + reach, y: hipY + 72 };
    lElbow = { x: shoulderX - 92, y: shoulderY + 112 };
    rElbow = { x: shoulderX + 92, y: shoulderY + 112 };
  } else if (state.pose === 'pack_mat') {
    const tuck = Math.sin(state.walkPhase * 2) * 18;
    lHand = { x: shoulderX - 52 + tuck, y: hipY + 118 };
    rHand = { x: shoulderX + 52 - tuck, y: hipY + 118 };
    lElbow = { x: shoulderX - 66, y: shoulderY + 130 };
    rElbow = { x: shoulderX + 66, y: shoulderY + 130 };
  } else if (state.pose === 'head_shake') {
    const wobble = Math.sin(state.walkPhase * 2.5) * 14;
    lHand = { x: shoulderX - 118, y: shoulderY + 34 + wobble };
    rHand = { x: shoulderX + 118, y: shoulderY + 34 - wobble };
    lElbow = { x: shoulderX - 116, y: shoulderY + 94 };
    rElbow = { x: shoulderX + 116, y: shoulderY + 94 };
  } else if (state.pose === 'lat_pulldown') {
    const pull = (Math.sin(state.walkPhase) * 0.5 + 0.5) * 85;
    lHand = { x: shoulderX - 108, y: headY - 82 + pull };
    rHand = { x: shoulderX + 108, y: headY - 82 + pull };
    lElbow = { x: shoulderX - 118, y: shoulderY - 10 + pull * 0.45 };
    rElbow = { x: shoulderX + 118, y: shoulderY - 10 + pull * 0.45 };
  } else if (state.pose === 'elliptical_stride') {
    const swing = Math.sin(state.walkPhase) * 32;
    lHand = { x: shoulderX - 96, y: shoulderY + 12 + swing };
    rHand = { x: shoulderX + 96, y: shoulderY + 12 - swing };
    lElbow = { x: shoulderX - 104, y: shoulderY + 72 };
    rElbow = { x: shoulderX + 104, y: shoulderY + 72 };
  } else if (state.pose === 'pec_fly') {
    const squeeze = (Math.sin(state.walkPhase) * 0.5 + 0.5) * 62;
    lHand = { x: shoulderX - 112 + squeeze, y: shoulderY + 18 };
    rHand = { x: shoulderX + 112 - squeeze, y: shoulderY + 18 };
    lElbow = { x: shoulderX - 124 + squeeze * 0.45, y: shoulderY + 46 };
    rElbow = { x: shoulderX + 124 - squeeze * 0.45, y: shoulderY + 46 };
  }

  drawInkStroke(ctx, 16);
  ctx.beginPath();
  ctx.moveTo(shoulderX - shoulderHalfW + 8, shoulderY + 26);
  ctx.quadraticCurveTo(lElbow.x, lElbow.y, lHand.x, lHand.y);
  ctx.moveTo(shoulderX + shoulderHalfW - 8, shoulderY + 26);
  ctx.quadraticCurveTo(rElbow.x, rElbow.y, rHand.x, rHand.y);
  ctx.stroke();

  // Draw prop at right hand (or midpoint for two-hand barbell) before hand dot
  if (state.prop === 'barbell') {
    drawProp(ctx, 'barbell', (lHand.x + rHand.x) * 0.5, (lHand.y + rHand.y) * 0.5, sideSign);
  } else {
    drawProp(ctx, state.prop, rHand.x, rHand.y, sideSign);
  }

  // Hands (white outlined fists/palms for athletic outfits, classic ink dots otherwise)
  if (isGymCrop || isGymTank) {
    ctx.fillStyle = appearance.skinColor;
    drawInkStroke(ctx, 9);
    ctx.beginPath();
    ctx.arc(lHand.x, lHand.y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rHand.x, rHand.y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(lHand.x, lHand.y, 16, 0, Math.PI * 2);
    ctx.arc(rHand.x, rHand.y, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Bean Head + Turnaround Face + Hair/Hat
  const headRx = 132;
  const headRy = 124;
  drawBeanHead(ctx, headX, headY, headRx, headRy, state.headTilt, sideSign, turn, isBack, appearance);
  if (!isBack) {
    drawFace(ctx, headX, headY, headRx, headRy, state, sideSign, turn, appearance);
  }
  drawHairAndHat(ctx, headX, headY, headRx, headRy, state.headTilt, state.hat, sideSign, turn, isBack, appearance);

  ctx.restore();
}

export function drawMicrobeCard(
  canvas: Any2DCanvas,
  kind: 'bacteria' | 'mold' | 'question' | 'eureka',
  mood: 'smug' | 'panicked' | 'chill' | 'glow',
) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H / 2;

  drawInkStroke(ctx, 12);

  if (kind === 'bacteria') {
    ctx.fillStyle = mood === 'panicked' ? '#fde047' : '#f59e0b';
    ctx.beginPath();
    ctx.arc(cx, cy, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 88, cy + Math.sin(a) * 88);
      ctx.lineTo(cx + Math.cos(a) * 112, cy + Math.sin(a) * 112);
      ctx.stroke();
    }

    if (mood === 'panicked') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 28, cy - 12, 20, 0, Math.PI * 2);
      ctx.arc(cx + 28, cy - 12, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(cx - 28, cy - 12, 6, 0, Math.PI * 2);
      ctx.arc(cx + 28, cy - 12, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, cy + 32, 18, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(cx - 26, cy - 10, 10, 0, Math.PI * 2);
      ctx.arc(cx + 26, cy - 10, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 44, cy - 30);
      ctx.lineTo(cx - 12, cy - 18);
      ctx.moveTo(cx + 44, cy - 30);
      ctx.lineTo(cx + 12, cy - 18);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy + 16, 22, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
    }
  } else if (kind === 'mold') {
    ctx.fillStyle = '#10b981';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(cx, cy, 66, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.fillRect(cx - 52, cy - 22, 42, 24);
    ctx.fillRect(cx + 10, cy - 22, 42, 24);
    ctx.fillRect(cx - 10, cy - 14, 20, 6);

    ctx.beginPath();
    ctx.arc(cx, cy + 18, 24, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  } else if (kind === 'question') {
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = 'bold 108px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy + 6);
  } else {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx, cy, 76, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = 'bold 96px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', cx, cy + 6);
  }
}

export class ScientistCardRig {
  public readonly group: THREE.Group;
  public readonly mesh: THREE.Mesh;
  public readonly shadowMesh: THREE.Mesh;
  public readonly v2Rig: Stickman3DRig;
  private readonly canvas: Any2DCanvas;
  private readonly texture: THREE.CanvasTexture;
  private appearance?: CharacterAppearance;
  private rigVersion: 'v1' | 'v2';
  private lastKey = '';
  private lowPolyRig: LowPolyCharacterRig | null = null;
  private lowPolyModelId: 'none' | LowPolyCharacterId = 'none';
  private lastLowPolyState: ScientistDrawState | null = null;

  constructor(appearance?: CharacterAppearance, rigVersion: 'v1' | 'v2' = 'v2') {
    this.appearance = appearance;
    this.rigVersion = rigVersion;
    this.group = new THREE.Group();

    this.v2Rig = new Stickman3DRig(appearance);
    this.v2Rig.root.visible = rigVersion === 'v2';
    this.group.userData.v2RigRef = this.v2Rig;
    this.group.add(this.v2Rig.root);

    this.canvas = create2dCanvas(440, 667);

    this.texture = createCanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    // 2.25m tall card pivoted at bottom-center (soles at y = 0)
    const cardW = 1.485;
    const cardH = 2.25;
    const geom = new THREE.PlaneGeometry(cardW, cardH);
    geom.translate(0, cardH / 2 - 0.12, 0);

    const mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geom, mat);
    this.mesh.castShadow = false;
    this.mesh.visible = rigVersion === 'v1';
    this.group.add(this.mesh);

    // Contact shadow blob on ground
    const shadowCanvas = create2dCanvas(128, 128);
    const sctx = get2dContext(shadowCanvas) as CanvasRenderingContext2D;
    const grad = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    grad.addColorStop(0, 'rgba(18, 12, 28, 0.58)');
    grad.addColorStop(0.6, 'rgba(18, 12, 28, 0.22)');
    grad.addColorStop(1, 'rgba(18, 12, 28, 0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 128, 128);

    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowGeom = new THREE.PlaneGeometry(1.15, 0.65);
    shadowGeom.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    this.shadowMesh.position.y = 0.015;
    this.group.add(this.shadowMesh);
  }

  public setRigVersion(rigVersion: 'v1' | 'v2') {
    if (this.rigVersion === rigVersion) return;
    this.rigVersion = rigVersion;
    this.mesh.visible = rigVersion === 'v1';
    this.v2Rig.root.visible = rigVersion === 'v2';
    this.lastKey = '';
  }

  public getRigVersion(): 'v1' | 'v2' {
    return this.rigVersion;
  }

  public setLowPolyModel(modelId: 'none' | LowPolyCharacterId) {
    if (this.lowPolyModelId === modelId) return;
    this.lowPolyModelId = modelId;
    if (this.lowPolyRig) {
      this.group.remove(this.lowPolyRig.root);
      this.lowPolyRig.dispose();
      this.lowPolyRig = null;
    }
    if (modelId !== 'none') {
      this.lowPolyRig = new LowPolyCharacterRig(modelId, true);
      this.group.add(this.lowPolyRig.root);
      this.v2Rig.root.visible = false;
      this.mesh.visible = false;
    } else {
      this.mesh.visible = this.rigVersion === 'v1';
      this.v2Rig.root.visible = this.rigVersion === 'v2';
    }
  }

  public getLowPolyModel(): 'none' | LowPolyCharacterId {
    return this.lowPolyModelId;
  }

  public setAppearance(appearance?: CharacterAppearance, rigVersion?: 'v1' | 'v2') {
    this.appearance = appearance;
    this.v2Rig.setAppearance(appearance);
    if (rigVersion) {
      this.setRigVersion(rigVersion);
    }
    this.lastKey = '';
  }

  public applyDirectorJointOverrides(
    charOv: import('../story/directorStore').CharacterAnimOverride,
    timeSec: number,
    style?: StickmanStyleConfig,
    bodyOverride?: import('../story/characterPresetCatalog').BodyTypePreset,
  ) {
    if (this.rigVersion === 'v2') {
      this.v2Rig.applyDirectorJointOverrides(charOv, timeSec, style, bodyOverride);
    }
  }

  public applyAnimeMotionPipeline(
    opts: Parameters<Stickman3DRig['applyAnimeMotionPipeline']>[0],
  ): void {
    if (this.rigVersion === 'v2') {
      this.v2Rig.applyAnimeMotionPipeline(opts);
    }
  }

  public getMotionDebugSnapshot(
    actorId?: string,
  ): import('./animeAnimationEngine').RigMotionDebugSnapshot {
    return this.v2Rig.getMotionDebugSnapshot(actorId);
  }

  public getArmMidpointWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    if (this.rigVersion === 'v2') {
      return this.v2Rig.getArmMidpointWorldPosition(side, out);
    }
    return this.getChestWorldPosition(out);
  }

  public getHandWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    if (this.rigVersion === 'v2') {
      return this.v2Rig.getHandWorldPosition(side, out);
    }
    return this.getPropWorldPosition(out);
  }

  public getFootWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    if (this.rigVersion === 'v2') {
      return this.v2Rig.getFootWorldPosition(side, out);
    }
    this.group.updateWorldMatrix(true, false);
    return this.group.getWorldPosition(out);
  }

  public getHeadWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.rigVersion === 'v2') {
      return this.v2Rig.getHeadWorldPosition(out);
    }
    this.group.updateWorldMatrix(true, false);
    this.group.getWorldPosition(out);
    out.y += 1.44 * this.group.scale.y;
    return out;
  }

  public getChestWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.rigVersion === 'v2') {
      return this.v2Rig.getChestWorldPosition(out);
    }
    this.group.updateWorldMatrix(true, false);
    this.group.getWorldPosition(out);
    out.y += 1.05 * this.group.scale.y;
    return out;
  }

  public getPropWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.rigVersion === 'v2') {
      return this.v2Rig.getPropWorldPosition(out);
    }
    this.group.updateWorldMatrix(true, false);
    this.group.getWorldPosition(out);
    out.y += 1.02 * this.group.scale.y;
    return out;
  }

  public syncBillboardYaw(cameraPos: THREE.Vector3) {
    if (this.rigVersion !== 'v1') return;
    const dx = cameraPos.x - this.group.position.x;
    const dz = cameraPos.z - this.group.position.z;
    this.mesh.rotation.y = Math.atan2(dx, dz);
  }

  public update(state: ScientistDrawState, cameraPos: THREE.Vector3) {
    this.lastLowPolyState = state;
    if (this.lowPolyRig) {
      this.mesh.visible = false;
      this.v2Rig.root.visible = false;
      this.lowPolyRig.root.visible = true;
      return;
    }
    if (this.rigVersion === 'v2') {
      this.mesh.visible = false;
      this.v2Rig.root.visible = true;
      this.v2Rig.update({
        ...state,
        appearance: state.appearance ?? this.appearance,
      });
      return;
    }

    this.mesh.visible = true;
    this.v2Rig.root.visible = false;

    // Yaw billboard card toward camera while computing relative turnaround angle vs character facingYaw
    const dx = cameraPos.x - this.group.position.x;
    const dz = cameraPos.z - this.group.position.z;
    const camYaw = Math.atan2(dx, dz);
    this.mesh.rotation.y = camYaw;

    const rawRelYaw = normalizeAngle(camYaw - (state.facingYaw + this.group.rotation.y));

    const qWalk = Math.round(state.walkPhase * 6) / 6;
    const qTilt = Math.round(state.headTilt * 10) / 10;
    const qTalk = state.talkPulse > 0.45 ? 1 : 0;
    const qRelYaw = Math.round(rawRelYaw * 8) / 8;
    const qSquash = Math.round((state.squashY || 1) * 20) / 20;
    const qLean = Math.round((state.torsoLean || 0) * 16) / 16;
    const activeApp = state.appearance ?? this.appearance;
    const appKey = activeApp
      ? `${activeApp.id}:${activeApp.headgear}:${activeApp.glasses}:${activeApp.coatColor}:${activeApp.vestColor}:${activeApp.outfitStyle ?? 'coat'}:${activeApp.hairStyle ?? 'short'}:${activeApp.neckCollar ?? 'none'}`
      : 'default';

    const key = `${appKey}|${state.expression}|${state.pose}|${state.blink ? 1 : 0}|${state.hat ? 1 : 0}|${state.prop}|${qWalk}|${qTilt}|${qTalk}|${qRelYaw}|${qSquash}|${qLean}`;

    if (key !== this.lastKey) {
      this.lastKey = key;
      drawScientistToCanvas(this.canvas, {
        ...state,
        appearance: activeApp,
        walkPhase: qWalk,
        headTilt: qTilt,
        talkPulse: qTalk,
        relYaw: qRelYaw,
        squashY: qSquash,
        torsoLean: qLean,
      });
      this.texture.needsUpdate = true;
    }
  }

  public applyStickmanStyle(
    style: StickmanStyleConfig,
    timeSec: number,
    dt: number,
    exprHint: string,
    isTalking: boolean,
    blink: boolean,
    seedIndex = 0,
    extraOpts?: Parameters<Stickman3DRig['applyStickmanStyle']>[7],
  ) {
    if (this.lowPolyRig) {
      const st = this.lastLowPolyState;
      const poseStr = st?.pose ?? 'inspect';
      let lpPose: LowPolyPoseId =
        this.lowPolyModelId === 'lowpoly_scholar' ? 'scholar_present' : 'hands_on_hips';
      if (poseStr === 'walk' || poseStr === 'think_walk' || poseStr === 'smug_stroll' || poseStr === 'phone_zombie_walk') {
        lpPose = 'confident_walk';
      } else if (poseStr === 'rush' || poseStr === 'flee_run' || poseStr === 'cardio_run') {
        lpPose = 'fast_run';
      } else if (poseStr === 'arms_crossed') {
        lpPose = 'arms_crossed';
      } else if (poseStr === 'wave_casual' || poseStr === 'thumbs_up' || poseStr === 'point_up') {
        lpPose = 'wave_hi';
      } else if (poseStr === 'drop_jaw' || poseStr === 'panic_head' || poseStr === 'blown_back' || poseStr === 'collar_shock') {
        lpPose = 'shock_recoil';
      } else if (poseStr === 'chat_talk' || poseStr === 'present') {
        lpPose = 'talk_gesture';
      } else if (poseStr === 'punch' || poseStr === 'boxer_shadow' || poseStr === 'boxer_charge_hook' || poseStr === 'wand_cast') {
        lpPose = 'hero_ready';
      } else if (poseStr === 'inspect' || poseStr === 'chat_listen') {
        lpPose = 'living_idle';
      }

      let lpExpr: LowPolyExpressionId = 'confident';
      if (exprHint === 'happy' || exprHint === 'eureka') lpExpr = 'happy';
      else if (exprHint === 'shocked' || exprHint === 'exhausted') lpExpr = 'shocked';
      else if (exprHint === 'smug' || exprHint === 'smirk' || exprHint === 'proud') lpExpr = 'smirk';
      else if (exprHint === 'thinking' || exprHint === 'derp') lpExpr = 'thinking';
      else if (exprHint === 'angry' || exprHint === 'strained' || exprHint === 'focused') lpExpr = 'focused';

      this.lowPolyRig.update({
        timeSec,
        dt,
        pose: lpPose,
        expression: lpExpr,
        walkPhase: st?.walkPhase,
        talkPulse: isTalking ? Math.max(0.45, st?.talkPulse ?? 0.65) : (st?.talkPulse ?? 0),
        blink,
        facingYaw: st?.facingYaw ?? 0,
        headTilt: st?.headTilt ?? 0,
        torsoLean: st?.torsoLean ?? 0,
        eyeLookX: st?.eyeLookX ?? 0,
        windStrength: 0.4,
      });
      return;
    }

    if (this.rigVersion === 'v2') {
      this.v2Rig.applyStickmanStyle(
        style,
        timeSec,
        dt,
        exprHint,
        isTalking,
        blink,
        seedIndex,
        extraOpts,
      );
    }
  }

  public dispose() {
    if (this.lowPolyRig) {
      this.lowPolyRig.dispose();
      this.lowPolyRig = null;
    }
    this.v2Rig.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.texture.dispose();
    this.shadowMesh.geometry.dispose();
    (this.shadowMesh.material as THREE.Material).dispose();
  }
}
