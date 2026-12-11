import * as THREE from 'three';
import { addScreenSpaceOutline } from './shaders';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import type { StickmanStyleConfig, StickmanStylePresetId } from '../story/directorStore';
import {
  ArticulatedMittenParts,
  buildArticulatedMitten,
  buildChunkySneaker,
  ChunkySneakerParts,
  ComicEmotes3DRig,
  createStyledStickmanMaterial,
  enforceArmSelfClearance,
  Expressive3DFaceRig,
  getBodyArchetypeProfile,
  getBodyShapeMetrics,
  resolveAutoComicEmote,
  RubberHoseLimbMesh,
} from './stickmanStyleEngine';

export type SchoolExpressionId =
  | 'E1' // Bangga-tenang
  | 'E1_wide' // Bangga terlalu lebar (Adegan 02)
  | 'E2' // Polos-palsu
  | 'E3' // Tegang-penasaran
  | 'E4' // Terkejut
  | 'E5' // Cemas-menelan
  | 'E5_light' // Semangat tapi gugup tanpa keringat (Adegan 03)
  | 'E6' // Bengong
  | 'E7' // Curiga-sadar
  | 'E8' // Paham-geli
  | 'E9' // Tahan tawa
  | 'E10'; // Lelah-berpikir

export type SchoolHairStyle =
  | 'cepak'
  | 'belah'
  | 'poni'
  | 'kuncir'
  | 'bob'
  | 'botak_tipis'
  | 'raka_quiff'
  | 'principal_side';

export type SchoolRole =
  | 'student_male'
  | 'student_female'
  | 'teacher_raka'
  | 'principal';

export type SchoolHeldItem =
  | 'none'
  | 'pencil'
  | 'chalk'
  | 'red_pen'
  | 'paper_zero'
  | 'paper_two'
  | 'pointer_stick'
  | 'yellow_folder'
  | 'sling_bag';

export interface SchoolCharacterSpec {
  id: string;
  name: string;
  role: SchoolRole;
  heightMeters: number; // 1.60 student, 1.75 Raka, 1.68 principal
  widthScale?: number; // 0.92 - 1.08
  headScale?: number; // 0.96 - 1.06
  skinColor: string;
  hairColor: string;
  hairStyle: SchoolHairStyle;
  hijabVariant?: 0 | 1 | 2 | 3; // 0 = none, 1..3 = hijab styles
  glassesStyle?: 0 | 1 | 2 | 3; // 0 = none, 1 = round thin, 2 = classic dark, 3 = half-rim
  mustache?: boolean;
  bellyFactor?: number;
  hasOutline?: boolean;
  backpackColor?: string;
}

export interface SchoolPoseParams {
  seated?: boolean;
  pelvisY?: number;
  spinePitch?: number;
  spineYaw?: number;
  spineRoll?: number;
  headYaw?: number;
  headPitch?: number;
  headRoll?: number;
  lShoulderX?: number;
  lShoulderZ?: number;
  lShoulderY?: number;
  lElbowX?: number;
  rShoulderX?: number;
  rShoulderZ?: number;
  rShoulderY?: number;
  rElbowX?: number;
  lHipX?: number;
  lHipZ?: number;
  lKneeX?: number;
  rHipX?: number;
  rHipZ?: number;
  rKneeX?: number;
  breathScaleY?: number;
  shoulderShake?: number;
  expression?: SchoolExpressionId;
  blink?: boolean;
  talkOpen?: number; // 0..1 mouth open override (for principal speaking)
  idleTalk?: boolean; // procedural subtle talking mouth chatter during idle (default true)
  heldRight?: SchoolHeldItem;
  heldLeft?: SchoolHeldItem;
  showSlingBag?: boolean;
  ragdollStrength?: number; // 0 = rigid, 1 = funny comedy ragdoll default, up to 2.5 = chaos flop!
  ragdollTime?: number; // continuous clock for playful micro-wobble
}

const INK_COLOR = 0x16121e;
const HEAD_RX = 0.245;
const HEAD_RY = 0.23;
const HEAD_RZ = 0.215;

// ============================================================================
// SHARED PROCEDURAL STICKMAN FACE ATLAS (4 x 3 = 12 Expressions) & BATIK
// ============================================================================
const ATLAS_COLS = 4;
const ATLAS_ROWS = 3;

const EXPR_ATLAS_CELL: Record<SchoolExpressionId, [number, number]> = {
  E1: [0, 0],
  E1_wide: [1, 0],
  E2: [2, 0],
  E3: [3, 0],
  E4: [0, 1],
  E5: [1, 1],
  E5_light: [2, 1],
  E6: [3, 1],
  E7: [0, 2],
  E8: [1, 2],
  E9: [2, 2],
  E10: [3, 2],
};

let cachedFaceAtlasTex: THREE.CanvasTexture | null = null;
let cachedFaceBlinkTex: THREE.CanvasTexture | null = null;
let cachedFaceTalkAtlasTex: THREE.CanvasTexture | null = null;
let cachedFaceTalkBlinkTex: THREE.CanvasTexture | null = null;
let cachedBatikTex: THREE.CanvasTexture | null = null;
let cachedPaperZeroTex: THREE.CanvasTexture | null = null;
let cachedPaperNeatTex: THREE.CanvasTexture | null = null;

function drawFaceCell(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  col: number,
  row: number,
  cellSize: number,
  expr: SchoolExpressionId,
  forceBlink: boolean,
  hideMouth = false,
): void {
  const ox = col * cellSize;
  const oy = row * cellSize;
  const cx = ox + cellSize * 0.5;
  const cy = oy + cellSize * 0.5;
  const s = cellSize / 256;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const eyeLX = cx - 44 * s;
  const eyeRX = cx + 44 * s;
  const eyeY = cy - 12 * s;

  // Blush / puffed cheeks for E9 (tahan tawa)
  if (expr === 'E9') {
    ctx.fillStyle = 'rgba(244, 114, 114, 0.52)';
    ctx.beginPath();
    ctx.ellipse(cx - 66 * s, cy + 20 * s, 28 * s, 19 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 66 * s, cy + 20 * s, 28 * s, 19 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sweat drop for E5 (cemas-menelan)
  if (expr === 'E5') {
    const sx = cx + 84 * s;
    const sy = cy - 42 * s;
    ctx.fillStyle = '#67e8f9';
    ctx.strokeStyle = '#16121e';
    ctx.lineWidth = 4.2 * s;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 20 * s);
    ctx.quadraticCurveTo(sx + 14 * s, sy + 2 * s, sx, sy + 16 * s);
    ctx.quadraticCurveTo(sx - 14 * s, sy + 2 * s, sx, sy - 20 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const drawOvalEye = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    pupilShiftX = 0,
    pupilShiftY = 0,
    whiteSclera = false,
    pupilScale = 1,
    bigHighlight = false,
  ) => {
    if (whiteSclera) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#16121e';
      ctx.lineWidth = 6.2 * s;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#16121e';
      ctx.beginPath();
      ctx.ellipse(
        x + pupilShiftX * s,
        y + pupilShiftY * s,
        rx * 0.45 * pupilScale,
        ry * 0.45 * pupilScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      const hr = (bigHighlight ? 6.5 : 4.2) * s;
      ctx.beginPath();
      ctx.arc(x + (pupilShiftX - 4) * s, y + (pupilShiftY - 5) * s, hr, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#16121e';
      ctx.beginPath();
      ctx.ellipse(x + pupilShiftX * s, y + pupilShiftY * s, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      const hr = (bigHighlight ? 6.8 : 4.4) * s;
      ctx.beginPath();
      ctx.arc(
        x + (pupilShiftX - rx * 0.25) * s,
        y + (pupilShiftY - ry * 0.28) * s,
        hr,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  };

  if (forceBlink) {
    ctx.strokeStyle = '#16121e';
    ctx.lineWidth = 8.5 * s;
    for (const ex of [eyeLX, eyeRX]) {
      ctx.beginPath();
      ctx.moveTo(ex - 18 * s, eyeY + 2 * s);
      ctx.quadraticCurveTo(ex, eyeY + 10 * s, ex + 18 * s, eyeY + 2 * s);
      ctx.stroke();
    }
  } else {
    switch (expr) {
      case 'E1':
      case 'E1_wide':
        drawOvalEye(eyeLX, eyeY, 15 * s, 19 * s);
        drawOvalEye(eyeRX, eyeY, 15 * s, 19 * s);
        break;
      case 'E2':
        // Hilarious big blank goofy eyes (polos-palsu)
        drawOvalEye(eyeLX, eyeY, 23 * s, 25 * s, -2, -3, true, 0.92, true);
        drawOvalEye(eyeRX, eyeY, 23 * s, 25 * s, 2, -3, true, 0.92, true);
        break;
      case 'E3':
        drawOvalEye(eyeLX, eyeY, 20 * s, 22 * s, 5, 0, true, 0.85, false);
        drawOvalEye(eyeRX, eyeY, 20 * s, 22 * s, 5, 0, true, 0.85, false);
        break;
      case 'E4':
        // Huge stickman shock eyes with tiny dot pupils!
        drawOvalEye(eyeLX, eyeY, 26 * s, 29 * s, 0, 0, true, 0.44, false);
        drawOvalEye(eyeRX, eyeY, 26 * s, 29 * s, 0, 0, true, 0.44, false);
        break;
      case 'E5':
      case 'E5_light':
        drawOvalEye(eyeLX, eyeY, 19 * s, 21 * s, 6, 2, true, 0.82, false);
        drawOvalEye(eyeRX, eyeY, 19 * s, 21 * s, 6, 2, true, 0.82, false);
        break;
      case 'E6':
        drawOvalEye(eyeLX, eyeY, 22 * s, 22 * s, 0, 0, true, 0.56, false);
        drawOvalEye(eyeRX, eyeY, 22 * s, 22 * s, 0, 0, true, 0.56, false);
        break;
      case 'E7':
        drawOvalEye(eyeLX, eyeY + 2 * s, 16 * s, 12 * s, 3, 0, false);
        drawOvalEye(eyeRX, eyeY + 2 * s, 16 * s, 12 * s, 3, 0, false);
        ctx.strokeStyle = '#16121e';
        ctx.lineWidth = 6 * s;
        ctx.beginPath();
        ctx.moveTo(eyeLX - 21 * s, eyeY - 8 * s);
        ctx.lineTo(eyeLX + 20 * s, eyeY - 5 * s);
        ctx.moveTo(eyeRX - 20 * s, eyeY - 5 * s);
        ctx.lineTo(eyeRX + 21 * s, eyeY - 8 * s);
        ctx.stroke();
        break;
      case 'E8':
        ctx.strokeStyle = '#16121e';
        ctx.lineWidth = 8.5 * s;
        for (const ex of [eyeLX, eyeRX]) {
          ctx.beginPath();
          ctx.arc(ex, eyeY + 8 * s, 17 * s, Math.PI * 1.12, Math.PI * 1.88);
          ctx.stroke();
        }
        break;
      case 'E9':
        ctx.strokeStyle = '#16121e';
        ctx.lineWidth = 8.5 * s;
        ctx.beginPath();
        ctx.moveTo(eyeLX - 19 * s, eyeY - 6 * s);
        ctx.lineTo(eyeLX + 15 * s, eyeY + 3 * s);
        ctx.lineTo(eyeLX - 15 * s, eyeY + 12 * s);
        ctx.moveTo(eyeRX + 19 * s, eyeY - 6 * s);
        ctx.lineTo(eyeRX - 15 * s, eyeY + 3 * s);
        ctx.lineTo(eyeRX + 15 * s, eyeY + 12 * s);
        ctx.stroke();
        break;
      case 'E10':
        drawOvalEye(eyeLX, eyeY + 5 * s, 15 * s, 13 * s, 0, 2, false);
        drawOvalEye(eyeRX, eyeY + 5 * s, 15 * s, 13 * s, 0, 2, false);
        ctx.strokeStyle = '#16121e';
        ctx.lineWidth = 7 * s;
        ctx.beginPath();
        ctx.moveTo(eyeLX - 21 * s, eyeY - 5 * s);
        ctx.lineTo(eyeLX + 21 * s, eyeY - 3 * s);
        ctx.moveTo(eyeRX - 21 * s, eyeY - 3 * s);
        ctx.lineTo(eyeRX + 21 * s, eyeY - 5 * s);
        ctx.stroke();
        break;
    }
  }

  // BOLD STICKMAN EYEBROWS
  ctx.strokeStyle = '#16121e';
  ctx.lineWidth = 8.5 * s;
  const browY = eyeY - 36 * s;
  switch (expr) {
    case 'E1':
    case 'E1_wide':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 20 * s, browY + 3 * s);
      ctx.quadraticCurveTo(eyeLX, browY - 6 * s, eyeLX + 20 * s, browY + 1 * s);
      ctx.moveTo(eyeRX - 20 * s, browY + 1 * s);
      ctx.quadraticCurveTo(eyeRX, browY - 6 * s, eyeRX + 20 * s, browY + 3 * s);
      ctx.stroke();
      break;
    case 'E2':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 20 * s, browY - 4 * s);
      ctx.quadraticCurveTo(eyeLX, browY - 19 * s, eyeLX + 18 * s, browY - 13 * s);
      ctx.moveTo(eyeRX - 18 * s, browY - 13 * s);
      ctx.quadraticCurveTo(eyeRX, browY - 19 * s, eyeRX + 20 * s, browY - 4 * s);
      ctx.stroke();
      break;
    case 'E3':
    case 'E4':
    case 'E6':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 20 * s, browY - 9 * s);
      ctx.quadraticCurveTo(eyeLX, browY - 22 * s, eyeLX + 20 * s, browY - 9 * s);
      ctx.moveTo(eyeRX - 20 * s, browY - 9 * s);
      ctx.quadraticCurveTo(eyeRX, browY - 22 * s, eyeRX + 20 * s, browY - 9 * s);
      ctx.stroke();
      break;
    case 'E5':
    case 'E5_light':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 22 * s, browY + 8 * s);
      ctx.lineTo(eyeLX + 18 * s, browY - 11 * s);
      ctx.moveTo(eyeRX - 18 * s, browY - 11 * s);
      ctx.lineTo(eyeRX + 22 * s, browY + 8 * s);
      ctx.stroke();
      break;
    case 'E7':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 21 * s, browY + 7 * s);
      ctx.lineTo(eyeLX + 19 * s, browY + 11 * s);
      ctx.moveTo(eyeRX - 19 * s, browY - 9 * s);
      ctx.quadraticCurveTo(eyeRX, browY - 21 * s, eyeRX + 21 * s, browY - 6 * s);
      ctx.stroke();
      break;
    case 'E8':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 19 * s, browY + 1 * s);
      ctx.quadraticCurveTo(eyeLX, browY - 9 * s, eyeLX + 19 * s, browY - 1 * s);
      ctx.moveTo(eyeRX - 19 * s, browY - 4 * s);
      ctx.quadraticCurveTo(eyeRX, browY - 14 * s, eyeRX + 20 * s, browY - 1 * s);
      ctx.stroke();
      break;
    case 'E9':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 20 * s, browY + 7 * s);
      ctx.lineTo(eyeLX + 18 * s, browY - 2 * s);
      ctx.moveTo(eyeRX - 18 * s, browY - 2 * s);
      ctx.lineTo(eyeRX + 20 * s, browY + 7 * s);
      ctx.stroke();
      break;
    case 'E10':
      ctx.beginPath();
      ctx.moveTo(eyeLX - 21 * s, browY + 9 * s);
      ctx.lineTo(eyeLX + 20 * s, browY + 9 * s);
      ctx.moveTo(eyeRX - 20 * s, browY + 9 * s);
      ctx.lineTo(eyeRX + 21 * s, browY + 9 * s);
      ctx.stroke();
      break;
  }

  // BOLD STICKMAN MOUTH (skipped when hideMouth=true so 3D animated talking mouth never creates a double mouth!)
  if (!hideMouth) {
    const mouthY = cy + 38 * s;
    ctx.strokeStyle = '#16121e';
    ctx.fillStyle = '#16121e';
    ctx.lineWidth = 7.6 * s;
    switch (expr) {
    case 'E1':
      ctx.beginPath();
      ctx.moveTo(cx - 28 * s, mouthY - 4 * s);
      ctx.quadraticCurveTo(cx, mouthY + 22 * s, cx + 28 * s, mouthY - 4 * s);
      ctx.stroke();
      break;
    case 'E1_wide':
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx - 42 * s, mouthY - 8 * s);
      ctx.quadraticCurveTo(cx, mouthY + 38 * s, cx + 42 * s, mouthY - 8 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'E2':
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + 4 * s, 10 * s, 12 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'E3':
      ctx.beginPath();
      ctx.moveTo(cx - 24 * s, mouthY + 4 * s);
      ctx.lineTo(cx + 24 * s, mouthY + 2 * s);
      ctx.stroke();
      break;
    case 'E4':
      ctx.fillStyle = '#3b1520';
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + 8 * s, 18 * s, 24 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'E5':
    case 'E5_light':
      ctx.beginPath();
      ctx.moveTo(cx - 26 * s, mouthY + 6 * s);
      ctx.bezierCurveTo(
        cx - 10 * s,
        mouthY - 6 * s,
        cx + 10 * s,
        mouthY + 16 * s,
        cx + 26 * s,
        mouthY + 2 * s,
      );
      ctx.stroke();
      break;
    case 'E6':
      ctx.fillStyle = '#3b1520';
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + 7 * s, 14 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case 'E7':
      ctx.beginPath();
      ctx.moveTo(cx - 24 * s, mouthY + 8 * s);
      ctx.quadraticCurveTo(cx + 4 * s, mouthY + 4 * s, cx + 26 * s, mouthY - 6 * s);
      ctx.stroke();
      break;
    case 'E8':
      ctx.beginPath();
      ctx.moveTo(cx - 26 * s, mouthY + 4 * s);
      ctx.quadraticCurveTo(cx + 8 * s, mouthY + 18 * s, cx + 32 * s, mouthY - 9 * s);
      ctx.stroke();
      break;
    case 'E9':
      ctx.beginPath();
      ctx.moveTo(cx - 30 * s, mouthY + 4 * s);
      ctx.bezierCurveTo(
        cx - 13 * s,
        mouthY - 8 * s,
        cx + 13 * s,
        mouthY + 16 * s,
        cx + 30 * s,
        mouthY + 4 * s,
      );
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx - 34 * s, mouthY + 3 * s, 4 * s, 0, Math.PI * 2);
      ctx.arc(cx + 34 * s, mouthY + 3 * s, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 'E10':
      ctx.beginPath();
      ctx.moveTo(cx - 22 * s, mouthY + 9 * s);
      ctx.quadraticCurveTo(cx, mouthY + 1 * s, cx + 22 * s, mouthY + 9 * s);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function getFaceAtlasTexture(blink: boolean, hideMouth = false): THREE.CanvasTexture {
  if (!hideMouth && !blink && cachedFaceAtlasTex) return cachedFaceAtlasTex;
  if (!hideMouth && blink && cachedFaceBlinkTex) return cachedFaceBlinkTex;
  if (hideMouth && !blink && cachedFaceTalkAtlasTex) return cachedFaceTalkAtlasTex;
  if (hideMouth && blink && cachedFaceTalkBlinkTex) return cachedFaceTalkBlinkTex;

  const cellSize = 256;
  const c = create2dCanvas(cellSize * ATLAS_COLS, cellSize * ATLAS_ROWS);
  const ctx = get2dContext(c);
  ctx.clearRect(0, 0, c.width, c.height);

  (Object.keys(EXPR_ATLAS_CELL) as SchoolExpressionId[]).forEach((expr) => {
    const [col, row] = EXPR_ATLAS_CELL[expr];
    drawFaceCell(ctx, col, row, cellSize, expr, blink, hideMouth);
  });

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1 / ATLAS_COLS, 1 / ATLAS_ROWS);
  tex.userData.isSharedResource = true;
  if (hideMouth) {
    if (blink) {
      cachedFaceTalkBlinkTex = tex;
    } else {
      cachedFaceTalkAtlasTex = tex;
    }
  } else if (blink) {
    cachedFaceBlinkTex = tex;
  } else {
    cachedFaceAtlasTex = tex;
  }
  return tex;
}

export function getPrincipalBatikTexture(): THREE.CanvasTexture {
  if (cachedBatikTex) return cachedBatikTex;
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#7A4B2A';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#d4a359';
  ctx.fillStyle = '#e2b96f';
  ctx.lineWidth = 3;
  const step = 32;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const cx = x + step * 0.5;
      const cy = y + step * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 11, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 11, cy);
      ctx.closePath();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  tex.userData.isSharedResource = true;
  cachedBatikTex = tex;
  return tex;
}

export function getExamPaperZeroTexture(): THREE.CanvasTexture {
  if (cachedPaperZeroTex) return cachedPaperZeroTex;
  const c = create2dCanvas(256, 360);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#fbfaf5';
  ctx.fillRect(0, 0, 256, 360);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 344);

  ctx.fillStyle = '#475569';
  ctx.fillRect(24, 28, 108, 9);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(24, 46, 82, 6);

  for (let i = 0; i < 8; i++) {
    const y = 104 + i * 28;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(24, y, 160, 4);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(24, y - 9, 118 + ((i * 19) % 32), 5);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(202, y - 10);
    ctx.lineTo(220, y + 4);
    ctx.moveTo(220, y - 10);
    ctx.lineTo(202, y + 4);
    ctx.stroke();
  }

  // Giant bold red "0" circled in top-right corner
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.ellipse(194, 58, 24, 32, -0.08, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(162, 96);
  ctx.lineTo(234, 88);
  ctx.stroke();

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.isSharedResource = true;
  cachedPaperZeroTex = tex;
  return tex;
}

export function getExamPaperNeatLinesTexture(): THREE.CanvasTexture {
  if (cachedPaperNeatTex) return cachedPaperNeatTex;
  const c = create2dCanvas(256, 360);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#fdfcf8';
  ctx.fillRect(0, 0, 256, 360);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 344);

  for (let i = 0; i < 10; i++) {
    const y = 78 + i * 26;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(22, y + 4, 170, 2);
    ctx.fillStyle = '#334155';
    ctx.fillRect(24, y - 6, 152, 5);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(204, y - 8);
    ctx.lineTo(224, y + 6);
    ctx.moveTo(224, y - 8);
    ctx.lineTo(204, y + 6);
    ctx.stroke();
  }

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(198, 42, 18, 24, -0.05, 0, Math.PI * 2);
  ctx.stroke();

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.isSharedResource = true;
  cachedPaperNeatTex = tex;
  return tex;
}

function createPleatedSkirtGeometry(topR: number, botR: number, height: number): THREE.BufferGeometry {
  const radialSegs = 36;
  const heightSegs = 4;
  const geo = new THREE.CylinderGeometry(topR, botR, height, radialSegs, heightSegs, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.02) {
      const ang = Math.atan2(z, x);
      const t = THREE.MathUtils.clamp((height * 0.5 - y) / height, 0, 1);
      const pleat = 1 + Math.sin(ang * 12) * 0.075 * t;
      pos.setX(i, x * pleat);
      pos.setZ(i, z * pleat);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// LIGHTWEIGHT SECOND-ORDER SPRING FOR COMEDY RAGDOLL FLOPPY PHYSICS
// ============================================================================
class RagdollSpring {
  public value = 0;
  public velocity = 0;
  private initialized = false;

  public step(target: number, dt: number, stiffness: number, damping: number, impulse = 0): number {
    if (!this.initialized) {
      this.value = target;
      this.velocity = 0;
      this.initialized = true;
      return this.value;
    }
    const force = (target - this.value) * stiffness - this.velocity * damping + impulse;
    this.velocity += force * dt;
    this.velocity = THREE.MathUtils.clamp(this.velocity, -22, 22);
    this.value += this.velocity * dt;
    return this.value;
  }

  public snap(val: number): void {
    this.value = val;
    this.velocity = 0;
    this.initialized = true;
  }
}

// ============================================================================
// 3D STICKMAN RIG WITH EPISODE OUTFIT COLORS + COMEDY RAGDOLL PHYSICS
// ============================================================================
export class SchoolCharacterRig {
  public readonly group: THREE.Group;
  public readonly spec: SchoolCharacterSpec;

  public readonly pelvisPivot: THREE.Group;
  public readonly spinePivot: THREE.Group;
  public readonly neckPivot: THREE.Group;
  public readonly headGroup: THREE.Group;
  public readonly torsoMesh: THREE.Mesh;
  public readonly headMesh: THREE.Mesh;

  public readonly lShoulderPivot: THREE.Group;
  public readonly lElbowPivot: THREE.Group;
  public readonly lHandGrip: THREE.Group;

  public readonly rShoulderPivot: THREE.Group;
  public readonly rElbowPivot: THREE.Group;
  public readonly rHandGrip: THREE.Group;

  public readonly lHipPivot: THREE.Group;
  public readonly lKneePivot: THREE.Group;
  public readonly rHipPivot: THREE.Group;
  public readonly rKneePivot: THREE.Group;

  public readonly headScale: number;
  public readonly widthScale: number;
  public readonly baseScaleY: number;
  public isSeatedPose = false;
  public isTalkingNow = false;
  public ragdollPhysicsMode = false;
  public ragdollPhysicsStrength = 1.0;

  private readonly faceMat: THREE.MeshBasicMaterial;
  private readonly faceMesh: THREE.Mesh;
  private readonly faceTexNormal: THREE.CanvasTexture;
  private readonly faceTexBlink: THREE.CanvasTexture;
  private readonly faceTexTalk: THREE.CanvasTexture;
  private readonly faceTexTalkBlink: THREE.CanvasTexture;
  private readonly talkMouthMesh: THREE.Mesh;

  // References for live Plan A–E Style Preset upgrades (lazy-mounted, zero cost in Classic mode)
  private readonly pelvisMesh: THREE.Mesh;
  private readonly skirtMesh: THREE.Mesh | null = null;
  private readonly neckMesh: THREE.Mesh;
  private readonly rigidLimbMeshes: THREE.Mesh[] = [];
  private readonly simpleHandMeshes: THREE.Mesh[] = [];
  private readonly simpleFootMeshes: THREE.Mesh[] = [];
  private readonly defaultSkinMat: THREE.Material;
  private readonly defaultShirtMat: THREE.Material;
  private readonly defaultPantsMat: THREE.Material;
  private readonly defaultInkMat: THREE.Material;
  private readonly baseSkinColor: string;
  private readonly baseShirtColor: string;
  private readonly basePantsColor: string;
  private readonly styleAccentColor: string;
  private readonly styleSeedIndex: number;
  private readonly baseTorsoHalfX: number;
  private readonly baseTorsoFrontZ: number;
  private readonly baseTorsoCenterY = 0.23;
  private readonly baseShoulderYOffset: number;
  private readonly baseNeckYOffset: number;
  private readonly armSpanLen = 0.2254;
  private readonly legSpanLen = 0.286;
  private lastAppliedExpr: SchoolExpressionId = 'E1';
  private lastBlinkState = false;
  private activeStylePreset: StickmanStylePresetId = 'classic';
  private styleMats: THREE.Material[] = [];
  private styleInkMat: THREE.Material | null = null;
  private styleFace3D: Expressive3DFaceRig | null = null;
  private styleEmotes3D: ComicEmotes3DRig | null = null;
  private styleArmHoseL: RubberHoseLimbMesh | null = null;
  private styleArmHoseR: RubberHoseLimbMesh | null = null;
  private styleLegHoseL: RubberHoseLimbMesh | null = null;
  private styleLegHoseR: RubberHoseLimbMesh | null = null;
  private styleMittenL: ArticulatedMittenParts | null = null;
  private styleMittenR: ArticulatedMittenParts | null = null;
  private styleSneakerL: ChunkySneakerParts | null = null;
  private styleSneakerR: ChunkySneakerParts | null = null;
  private readonly _hoseA = new THREE.Vector3();
  private readonly _hoseB = new THREE.Vector3();
  private readonly _hoseC = new THREE.Vector3();

  // Secondary spring chains (ponytail, tie tip, hijab tail)
  private readonly secondarySeg1: THREE.Object3D | null = null;
  private readonly secondarySeg2: THREE.Object3D | null = null;
  private secAngle1 = 0;
  private secVel1 = 0;
  private secAngle2 = 0;
  private secVel2 = 0;

  // Comedy Ragdoll Floppy Springs (bobblehead, wobbly torso, noodle stick arms, bouncy pelvis)
  private readonly spHeadPitch = new RagdollSpring();
  private readonly spHeadYaw = new RagdollSpring();
  private readonly spHeadRoll = new RagdollSpring();
  private readonly spSpinePitch = new RagdollSpring();
  private readonly spSpineRoll = new RagdollSpring();
  private readonly spLShoulderX = new RagdollSpring();
  private readonly spRShoulderX = new RagdollSpring();
  private readonly spLElbowX = new RagdollSpring();
  private readonly spRElbowX = new RagdollSpring();
  private readonly spPelvisSquash = new RagdollSpring();

  // Full Physics-Based Articulated Ragdoll State (gravity, bounce, pendulum joints, impulse shove)
  private ragdollActiveInit = false;
  private lastImpulseNonce = 0;
  private ragPelvisY = 0.62;
  private ragPelvisVy = 0;
  private ragPelvisOffX = 0;
  private ragPelvisOffZ = 0;
  private ragPelvisVx = 0;
  private ragPelvisVz = 0;
  private ragSpinePitch = 0;
  private ragSpinePitchV = 0;
  private ragSpineRoll = 0;
  private ragSpineRollV = 0;
  private ragHeadPitch = 0;
  private ragHeadPitchV = 0;
  private ragHeadRoll = 0;
  private ragHeadRollV = 0;
  private ragHeadYaw = 0;
  private ragHeadYawV = 0;
  private ragLShX = 0;
  private ragLShXV = 0;
  private ragLShZ = 0.14;
  private ragLShZV = 0;
  private ragLElb = 0.14;
  private ragLElbV = 0;
  private ragRShX = 0;
  private ragRShXV = 0;
  private ragRShZ = -0.14;
  private ragRShZV = 0;
  private ragRElb = 0.14;
  private ragRElbV = 0;
  private ragLHipX = 0;
  private ragLHipXV = 0;
  private ragLKnee = 0;
  private ragLKneeV = 0;
  private ragRHipX = 0;
  private ragRHipXV = 0;
  private ragRKnee = 0;
  private ragRKneeV = 0;

  private prevWorldX = 0;
  private prevWorldY = 0;
  private prevWorldZ = 0;
  private prevRotY = 0;
  private prevExpr: SchoolExpressionId = 'E1';
  private springInit = false;
  private elapsedRagdollTime = 0;
  private readonly ragdollSeed: number;

  // Held prop meshes on right & left hands + sling bag
  private readonly rightProps: Partial<Record<SchoolHeldItem, THREE.Object3D>> = {};
  private readonly leftProps: Partial<Record<SchoolHeldItem, THREE.Object3D>> = {};
  private readonly slingBagGroup: THREE.Group | null = null;

  private readonly disposables: { dispose: () => void }[] = [];
  private readonly standingPelvisY: number;
  private readonly _worldPos = new THREE.Vector3();

  constructor(spec: SchoolCharacterSpec, toonGrad: THREE.DataTexture) {
    this.spec = spec;
    this.group = new THREE.Group();
    this.group.name = `school_char_${spec.id}`;

    // Deterministic seed for playful organic ragdoll wobble phase
    let hash = 17;
    for (let i = 0; i < spec.id.length; i++) {
      hash = (hash * 31 + spec.id.charCodeAt(i)) & 0xffff;
    }
    this.ragdollSeed = (hash % 1000) * 0.013;
    this.styleSeedIndex = hash % 16;

    // Reference stickman height = 1.60m -> scaled cleanly to spec.heightMeters
    this.baseScaleY = spec.heightMeters / 1.60;
    const widthScale = THREE.MathUtils.clamp(spec.widthScale ?? 1.0, 0.92, 1.08);
    const headScale = THREE.MathUtils.clamp(spec.headScale ?? 1.0, 0.94, 1.08);
    this.widthScale = widthScale;
    this.headScale = headScale;
    this.group.scale.set(widthScale * this.baseScaleY, this.baseScaleY, widthScale * this.baseScaleY);

    const useOutline = spec.hasOutline !== false;
    const outlineWidth = useOutline ? 2.4 : 1.7;

    const mkToon = (
      color: THREE.ColorRepresentation,
      extra?: Partial<THREE.MeshToonMaterialParameters>,
    ) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGrad, ...extra });
      this.disposables.push(m);
      return m;
    };

    // Natural diverse skin tone for stickman head & hands!
    const skinColorHex = spec.skinColor || '#eab68c';
    const skinMat = mkToon(skinColorHex);
    const inkLimbMat = mkToon(INK_COLOR);
    const hairMat = mkToon(spec.hairColor);
    const shoeMat = mkToon(spec.role === 'teacher_raka' ? '#5c3a21' : '#16121e');
    const sockMat = mkToon('#f8fafc');

    const isFemale = spec.role === 'student_female';
    const isRaka = spec.role === 'teacher_raka';
    const isPrincipal = spec.role === 'principal';

    // Keep exact episode outfit colors!
    const shirtColor = isRaka ? '#7FA6D6' : isPrincipal ? '#ffffff' : '#F4F1EA';
    const shirtMat = isPrincipal
      ? mkToon('#ffffff', { map: getPrincipalBatikTexture() })
      : mkToon(shirtColor);
    const pantsColor = isRaka ? '#3b4252' : isPrincipal ? '#18181b' : '#8A8F98';
    const pantsMat = mkToon(pantsColor);
    const tieMat = mkToon(isRaka ? '#8E2F3C' : '#6b7280');
    const beltMat = mkToon('#16121e');

    this.defaultSkinMat = skinMat;
    this.defaultShirtMat = shirtMat;
    this.defaultPantsMat = pantsMat;
    this.defaultInkMat = inkLimbMat;
    this.baseSkinColor = skinColorHex;
    this.baseShirtColor = shirtColor;
    this.basePantsColor = pantsColor;
    this.styleAccentColor = isRaka
      ? '#38bdf8'
      : isPrincipal
        ? '#f59e0b'
        : spec.backpackColor || '#ef4444';

    // Standing stickman hip height = 0.62m (stickman legs: upper 0.29 + lower 0.29 + foot 0.04)
    this.standingPelvisY = 0.62;

    this.pelvisPivot = new THREE.Group();
    this.pelvisPivot.position.set(0, this.standingPelvisY, 0);
    this.group.add(this.pelvisPivot);

    // Stickman Pelvis Capsule (matches Stickman3DRig shorts/pants silhouette)
    const hipW = isFemale ? 0.145 : isPrincipal ? 0.175 : 0.142;
    const pelvisGeo = new THREE.CapsuleGeometry(hipW, 0.05, 8, 16);
    pelvisGeo.scale(1.04, 0.85, 0.88);
    this.disposables.push(pelvisGeo);
    const pelvisMesh = new THREE.Mesh(pelvisGeo, pantsMat);
    pelvisMesh.castShadow = useOutline;
    pelvisMesh.receiveShadow = true;
    addScreenSpaceOutline(pelvisMesh, outlineWidth, INK_COLOR);
    this.pelvisPivot.add(pelvisMesh);
    this.pelvisMesh = pelvisMesh;

    // Pleated skirt shell for female students (keeps episode uniform color #8A8F98)
    if (isFemale) {
      const skirtGeo = createPleatedSkirtGeometry(hipW * 1.02, hipW * 1.48, 0.28);
      this.disposables.push(skirtGeo);
      const skirtMesh = new THREE.Mesh(skirtGeo, pantsMat);
      skirtMesh.position.set(0, -0.10, 0);
      skirtMesh.castShadow = useOutline;
      addScreenSpaceOutline(skirtMesh, outlineWidth, INK_COLOR);
      this.pelvisPivot.add(skirtMesh);
      this.skirtMesh = skirtMesh;
    }

    if (!isFemale && !isPrincipal) {
      const beltGeo = new THREE.TorusGeometry(hipW * 0.98, 0.016, 8, 22);
      beltGeo.rotateX(Math.PI / 2);
      this.disposables.push(beltGeo);
      const beltMesh = new THREE.Mesh(beltGeo, beltMat);
      beltMesh.position.y = 0.05;
      this.pelvisPivot.add(beltMesh);
    }

    // SPINE & STICKMAN CAPSULE TORSO (matching Stickman3DRig chunky capsule body!)
    this.spinePivot = new THREE.Group();
    this.spinePivot.position.set(0, 0.04, 0);
    this.pelvisPivot.add(this.spinePivot);

    const torsoR = isPrincipal ? 0.185 : isRaka ? 0.155 : 0.148;
    const torsoH = 0.42;
    const torsoDepthScale = isPrincipal ? 0.96 : 0.86;
    this.baseTorsoHalfX = torsoR * 1.05;
    this.baseTorsoFrontZ = torsoR * torsoDepthScale;
    this.baseShoulderYOffset = torsoH - 0.045 - this.baseTorsoCenterY;
    this.baseNeckYOffset = torsoH - this.baseTorsoCenterY;

    const torsoGeo = new THREE.CapsuleGeometry(torsoR, 0.20, 8, 18);
    torsoGeo.scale(1.05, 1.0, torsoDepthScale);
    this.disposables.push(torsoGeo);
    const torsoMesh = new THREE.Mesh(torsoGeo, shirtMat);
    torsoMesh.position.y = this.baseTorsoCenterY;
    torsoMesh.castShadow = useOutline;
    torsoMesh.receiveShadow = true;
    addScreenSpaceOutline(torsoMesh, outlineWidth, INK_COLOR);
    this.spinePivot.add(torsoMesh);
    this.torsoMesh = torsoMesh;

    // Floppy Tie for Pak Raka (maroon #8E2F3C) or Female students (short grey) — no collar flaps!
    if (isRaka || isFemale) {
      const tieLen = isRaka ? 0.26 : 0.16;
      const tieKnotGeo = new THREE.SphereGeometry(0.024, 10, 8);
      this.disposables.push(tieKnotGeo);
      const tieKnot = new THREE.Mesh(tieKnotGeo, tieMat);
      tieKnot.position.set(0, torsoH - 0.03, torsoR * 0.86);
      this.spinePivot.add(tieKnot);

      const tieSeg1Pivot = new THREE.Group();
      tieSeg1Pivot.position.set(0, torsoH - 0.04, torsoR * 0.88);
      const tieBlade1Geo = new THREE.CapsuleGeometry(0.017, tieLen * 0.45, 6, 10);
      tieBlade1Geo.scale(1.25, 1, 0.35);
      this.disposables.push(tieBlade1Geo);
      const tieBlade1 = new THREE.Mesh(tieBlade1Geo, tieMat);
      tieBlade1.position.y = -tieLen * 0.28;
      if (useOutline) addScreenSpaceOutline(tieBlade1, 1.5, INK_COLOR);
      tieSeg1Pivot.add(tieBlade1);

      const tieSeg2Pivot = new THREE.Group();
      tieSeg2Pivot.position.y = -tieLen * 0.52;
      const tieBlade2Geo = new THREE.ConeGeometry(0.026, tieLen * 0.48, 8);
      tieBlade2Geo.rotateX(Math.PI);
      tieBlade2Geo.scale(1.15, 1, 0.35);
      this.disposables.push(tieBlade2Geo);
      const tieBlade2 = new THREE.Mesh(tieBlade2Geo, tieMat);
      tieBlade2.position.y = -tieLen * 0.24;
      if (useOutline) addScreenSpaceOutline(tieBlade2, 1.5, INK_COLOR);
      tieSeg2Pivot.add(tieBlade2);

      tieSeg1Pivot.add(tieSeg2Pivot);
      this.spinePivot.add(tieSeg1Pivot);

      if (isRaka) {
        this.secondarySeg1 = tieSeg1Pivot;
        this.secondarySeg2 = tieSeg2Pivot;
      }
    }

    // Raka's brown sling bag across stickman torso
    if (isRaka) {
      const bagGroup = new THREE.Group();
      const bagMat = mkToon('#6b4226');
      const strapGeo = new THREE.TorusGeometry(0.22, 0.016, 8, 26);
      strapGeo.scale(0.84, 1.05, 0.72);
      this.disposables.push(strapGeo);
      const strap = new THREE.Mesh(strapGeo, bagMat);
      strap.position.set(0, 0.23, 0);
      strap.rotation.set(0.1, 0.12, -0.58);
      bagGroup.add(strap);

      const pouchGeo = new THREE.CapsuleGeometry(0.10, 0.14, 8, 14);
      pouchGeo.rotateZ(Math.PI / 2);
      pouchGeo.scale(1.0, 1.15, 0.42);
      this.disposables.push(pouchGeo);
      const pouch = new THREE.Mesh(pouchGeo, bagMat);
      pouch.position.set(-0.20, 0.02, 0.03);
      pouch.rotation.y = Math.PI / 2;
      addScreenSpaceOutline(pouch, 1.9, INK_COLOR);
      bagGroup.add(pouch);

      const flapGeo = new THREE.CapsuleGeometry(0.065, 0.15, 6, 12);
      flapGeo.rotateZ(Math.PI / 2);
      flapGeo.scale(1.0, 0.85, 0.36);
      this.disposables.push(flapGeo);
      const flap = new THREE.Mesh(flapGeo, mkToon('#52311b'));
      flap.position.set(-0.215, 0.08, 0.03);
      flap.rotation.y = Math.PI / 2;
      bagGroup.add(flap);

      this.spinePivot.add(bagGroup);
      this.slingBagGroup = bagGroup;
    }

    // Clean skin-toned stickman neck (normal, proportional, zero dark ring artifacts!)
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, torsoH, 0);
    this.spinePivot.add(this.neckPivot);

    const neckGeo = new THREE.CapsuleGeometry(0.038, 0.095, 6, 12);
    this.disposables.push(neckGeo);
    const neckMesh = new THREE.Mesh(neckGeo, skinMat);
    neckMesh.position.y = 0.068;
    neckMesh.castShadow = useOutline;
    if (useOutline) addScreenSpaceOutline(neckMesh, 1.6, INK_COLOR);
    this.neckPivot.add(neckMesh);
    this.neckMesh = neckMesh;

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.255, 0);
    this.headGroup.scale.setScalar(headScale);
    this.neckPivot.add(this.headGroup);

    const headGeo = new THREE.SphereGeometry(1, useOutline ? 26 : 16, useOutline ? 20 : 12);
    headGeo.scale(HEAD_RX, HEAD_RY, HEAD_RZ);
    this.disposables.push(headGeo);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = useOutline;
    headMesh.receiveShadow = true;
    addScreenSpaceOutline(headMesh, outlineWidth, INK_COLOR);
    this.headGroup.add(headMesh);
    this.headMesh = headMesh;

    // CURVED STICKMAN FACE PATCH (offset cleanly in front of oval stickman head!)
    const facePatchGeo = new THREE.SphereGeometry(
      1.015,
      18,
      12,
      Math.PI * 0.25,
      Math.PI * 0.50,
      Math.PI * 0.26,
      Math.PI * 0.48,
    );
    facePatchGeo.scale(HEAD_RX, HEAD_RY, HEAD_RZ);
    this.disposables.push(facePatchGeo);

    this.faceTexNormal = getFaceAtlasTexture(false, false).clone();
    this.faceTexNormal.needsUpdate = true;
    this.faceTexBlink = getFaceAtlasTexture(true, false).clone();
    this.faceTexBlink.needsUpdate = true;
    this.faceTexTalk = getFaceAtlasTexture(false, true).clone();
    this.faceTexTalk.needsUpdate = true;
    this.faceTexTalkBlink = getFaceAtlasTexture(true, true).clone();
    this.faceTexTalkBlink.needsUpdate = true;
    this.disposables.push(
      this.faceTexNormal,
      this.faceTexBlink,
      this.faceTexTalk,
      this.faceTexTalkBlink,
    );

    this.faceMat = new THREE.MeshBasicMaterial({
      map: this.faceTexNormal,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.disposables.push(this.faceMat);
    const faceMesh = new THREE.Mesh(facePatchGeo, this.faceMat);
    faceMesh.userData.isNonSolid = true;
    this.headGroup.add(faceMesh);
    this.faceMesh = faceMesh;

    // Dynamic speaking & idle chatter mouth (replaces static expression mouth cleanly — zero double mouth!)
    const talkRimGeo = new THREE.SphereGeometry(0.032, 12, 10);
    talkRimGeo.scale(1.24, 0.94, 0.28);
    const talkRimMat = new THREE.MeshBasicMaterial({ color: INK_COLOR });
    const talkGeo = new THREE.SphereGeometry(0.026, 12, 10);
    talkGeo.scale(1.20, 0.88, 0.30);
    const talkMat = new THREE.MeshBasicMaterial({ color: 0x3a1420 });
    this.disposables.push(talkRimGeo, talkRimMat, talkGeo, talkMat);

    this.talkMouthMesh = new THREE.Mesh(talkRimGeo, talkRimMat);
    this.talkMouthMesh.position.set(0, -0.056, HEAD_RZ + 0.006);
    this.talkMouthMesh.visible = false;
    this.talkMouthMesh.userData.isNonSolid = true;

    const talkInner = new THREE.Mesh(talkGeo, talkMat);
    talkInner.position.set(0, 0, 0.003);
    talkInner.userData.isNonSolid = true;
    this.talkMouthMesh.add(talkInner);

    const tongueGeo = new THREE.SphereGeometry(0.015, 8, 8);
    tongueGeo.scale(1.15, 0.62, 0.28);
    const tongueMat = new THREE.MeshBasicMaterial({ color: 0xe15b64 });
    this.disposables.push(tongueGeo, tongueMat);
    const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
    tongueMesh.position.set(0, -0.008, 0.006);
    tongueMesh.userData.isNonSolid = true;
    this.talkMouthMesh.add(tongueMesh);
    this.headGroup.add(this.talkMouthMesh);

    // HAIR / HIJAB (cleanly fitted to oval stickman head, zero open-mesh black outline glitches!)
    if (spec.hijabVariant && spec.hijabVariant > 0) {
      // Soft closed scarf dome + clean shoulder wrap (no open LatheGeometry backface black band!)
      const hijabColors = ['#dfd3c3', '#cfdbe8', '#e6d3d0'];
      const hijabMat = mkToon(hijabColors[(spec.hijabVariant - 1) % 3]);
      const hCapGeo = new THREE.SphereGeometry(1, 22, 16);
      hCapGeo.scale(HEAD_RX + 0.014, HEAD_RY + 0.014, HEAD_RZ + 0.014);
      this.disposables.push(hCapGeo);
      const hCap = new THREE.Mesh(hCapGeo, hijabMat);
      hCap.position.set(0, 0.006, -0.022);
      if (useOutline) addScreenSpaceOutline(hCap, outlineWidth * 0.85, INK_COLOR);
      this.headGroup.add(hCap);

      // Closed smooth scarf wrap around lower head/shoulders (front-closed sphere, no black neck band)
      const wrapGeo = new THREE.SphereGeometry(0.195, 18, 12);
      wrapGeo.scale(1.06, 0.68, 0.92);
      this.disposables.push(wrapGeo);
      const wrapMesh = new THREE.Mesh(wrapGeo, hijabMat);
      wrapMesh.position.set(0, -0.20, -0.025);
      if (useOutline) addScreenSpaceOutline(wrapMesh, outlineWidth * 0.75, INK_COLOR);
      this.headGroup.add(wrapMesh);
    } else if (spec.hairStyle === 'principal_side') {
      const tuftGeo = new THREE.CapsuleGeometry(0.042, 0.11, 6, 10);
      this.disposables.push(tuftGeo);
      const tuftL = new THREE.Mesh(tuftGeo, hairMat);
      tuftL.position.set(-HEAD_RX + 0.015, 0.02, -0.03);
      tuftL.rotation.set(0.25, 0, 0.15);
      const tuftR = new THREE.Mesh(tuftGeo, hairMat);
      tuftR.position.set(HEAD_RX - 0.015, 0.02, -0.03);
      tuftR.rotation.set(0.25, 0, -0.15);
      const backGeo = new THREE.SphereGeometry(0.21, 14, 10, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.35);
      this.disposables.push(backGeo);
      const backRim = new THREE.Mesh(backGeo, hairMat);
      backRim.position.set(0, 0.01, -0.05);
      this.headGroup.add(tuftL, tuftR, backRim);
    } else if (spec.hairStyle === 'raka_quiff') {
      // Redesigned sleek modern side-parted swept hair for Pak Raka!
      const crownGeo = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
      crownGeo.scale(HEAD_RX + 0.014, HEAD_RY + 0.016, HEAD_RZ + 0.015);
      this.disposables.push(crownGeo);
      const crownMesh = new THREE.Mesh(crownGeo, hairMat);
      crownMesh.position.set(0, 0.012, -0.012);
      crownMesh.rotation.x = -0.24;
      crownMesh.castShadow = useOutline;
      if (useOutline) addScreenSpaceOutline(crownMesh, outlineWidth * 0.9, INK_COLOR);
      this.headGroup.add(crownMesh);

      // Stylish swept-side fringe / bangs across upper forehead (leaves brows clear!)
      const sweepGeo = new THREE.CapsuleGeometry(0.046, 0.17, 8, 12);
      sweepGeo.scale(1.0, 1.0, 0.62);
      this.disposables.push(sweepGeo);
      const sweepMain = new THREE.Mesh(sweepGeo, hairMat);
      sweepMain.position.set(0.045, 0.168, HEAD_RZ * 0.68);
      sweepMain.rotation.set(0.22, 0.18, 1.32);
      if (useOutline) addScreenSpaceOutline(sweepMain, 1.9, INK_COLOR);

      const sweepAccent = new THREE.Mesh(sweepGeo, hairMat);
      sweepAccent.scale.set(0.78, 0.72, 0.72);
      sweepAccent.position.set(-0.085, 0.155, HEAD_RZ * 0.66);
      sweepAccent.rotation.set(0.18, -0.26, -1.28);
      if (useOutline) addScreenSpaceOutline(sweepAccent, 1.8, INK_COLOR);

      // Clean back-of-head tapered hair layer + neat sideburns
      const backHairGeo = new THREE.SphereGeometry(0.215, 16, 12);
      backHairGeo.scale(1.05, 0.92, 0.72);
      this.disposables.push(backHairGeo);
      const backHair = new THREE.Mesh(backHairGeo, hairMat);
      backHair.position.set(0, 0.025, -0.092);
      if (useOutline) addScreenSpaceOutline(backHair, 1.9, INK_COLOR);

      const sideburnGeo = new THREE.CapsuleGeometry(0.024, 0.08, 5, 8);
      this.disposables.push(sideburnGeo);
      const sbL = new THREE.Mesh(sideburnGeo, hairMat);
      sbL.position.set(-HEAD_RX + 0.008, 0.045, 0.015);
      sbL.rotation.z = 0.12;
      const sbR = new THREE.Mesh(sideburnGeo, hairMat);
      sbR.position.set(HEAD_RX - 0.008, 0.045, 0.015);
      sbR.rotation.z = -0.12;

      this.headGroup.add(sweepMain, sweepAccent, backHair, sbL, sbR);
    } else if (spec.hairStyle === 'kuncir') {
      // Stickman high crown cap + swinging ponytail (matches Stickman3DRig ponytail!)
      const hairDomeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.44);
      hairDomeGeo.scale(HEAD_RX + 0.011, HEAD_RY + 0.011, HEAD_RZ + 0.011);
      this.disposables.push(hairDomeGeo);
      const hairDome = new THREE.Mesh(hairDomeGeo, hairMat);
      hairDome.rotation.x = -0.26;
      addScreenSpaceOutline(hairDome, outlineWidth * 0.9, INK_COLOR);
      this.headGroup.add(hairDome);

      const bandGeo = new THREE.TorusGeometry(0.042, 0.016, 8, 14);
      this.disposables.push(bandGeo);
      const band = new THREE.Mesh(bandGeo, mkToon('#e11d48'));
      band.position.set(0, 0.05, -HEAD_RZ - 0.01);
      this.headGroup.add(band);

      const pSeg1 = new THREE.Group();
      pSeg1.position.set(0, 0.05, -HEAD_RZ - 0.015);
      const pGeo1 = new THREE.CapsuleGeometry(0.052, 0.13, 6, 10);
      this.disposables.push(pGeo1);
      const pMesh1 = new THREE.Mesh(pGeo1, hairMat);
      pMesh1.position.set(0, -0.08, -0.03);
      pMesh1.rotation.x = 0.28;
      addScreenSpaceOutline(pMesh1, outlineWidth * 0.85, INK_COLOR);
      pSeg1.add(pMesh1);

      const pSeg2 = new THREE.Group();
      pSeg2.position.set(0, -0.17, -0.06);
      const pGeo2 = new THREE.ConeGeometry(0.050, 0.16, 10);
      pGeo2.rotateX(Math.PI);
      this.disposables.push(pGeo2);
      const pMesh2 = new THREE.Mesh(pGeo2, hairMat);
      pMesh2.position.set(0, -0.075, 0);
      addScreenSpaceOutline(pMesh2, outlineWidth * 0.85, INK_COLOR);
      pSeg2.add(pMesh2);

      pSeg1.add(pSeg2);
      this.headGroup.add(pSeg1);
      this.secondarySeg1 = pSeg1;
      this.secondarySeg2 = pSeg2;
    } else if (spec.hairStyle === 'bob') {
      const capGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
      capGeo.scale(HEAD_RX + 0.012, HEAD_RY + 0.012, HEAD_RZ + 0.012);
      this.disposables.push(capGeo);
      const capMesh = new THREE.Mesh(capGeo, hairMat);
      capMesh.rotation.x = -0.22;
      addScreenSpaceOutline(capMesh, outlineWidth * 0.9, INK_COLOR);
      const sideGeo = new THREE.CapsuleGeometry(0.05, 0.18, 6, 10);
      this.disposables.push(sideGeo);
      const sL = new THREE.Mesh(sideGeo, hairMat);
      sL.position.set(-HEAD_RX + 0.01, -0.02, -0.04);
      const sR = new THREE.Mesh(sideGeo, hairMat);
      sR.position.set(HEAD_RX - 0.01, -0.02, -0.04);
      this.headGroup.add(capMesh, sL, sR);
    } else {
      // Classic Stickman crown hair tufts (well above brow line, matching Stickman3DRig!)
      const tuftConfigs: [number, number, number, number][] =
        spec.hairStyle === 'belah'
          ? [
              [-0.075, 0.215, 0.03, 0.088],
              [0.025, 0.235, 0.02, 0.102],
              [0.105, 0.205, 0.01, 0.082],
              [-0.01, 0.18, -0.11, 0.13],
            ]
          : spec.hairStyle === 'botak_tipis'
            ? [
                [0.0, 0.225, -0.02, 0.068],
                [-0.04, 0.215, -0.05, 0.060],
              ]
            : [
                [-0.06, 0.21, 0.01, 0.082],
                [0.02, 0.225, -0.01, 0.092],
                [0.09, 0.20, 0.0, 0.076],
              ];
      tuftConfigs.forEach(([x, y, z, r]) => {
        const g = new THREE.SphereGeometry(r, 12, 10);
        this.disposables.push(g);
        const s = new THREE.Mesh(g, hairMat);
        s.position.set(x, y, z);
        s.scale.set(1.12, 0.78, 0.96);
        s.castShadow = useOutline;
        if (useOutline) addScreenSpaceOutline(s, 2.0, INK_COLOR);
        this.headGroup.add(s);
      });
    }

    // 3D STICKMAN ROUND GLASSES (matches Stickman3DRig)
    if (spec.glassesStyle && spec.glassesStyle > 0) {
      const gColor = spec.glassesStyle === 1 ? '#1e293b' : spec.glassesStyle === 2 ? '#0f172a' : '#475569';
      const gMat = mkToon(gColor);
      const rimR = spec.glassesStyle === 1 ? 0.054 : 0.058;
      const rimTube = spec.glassesStyle === 1 ? 0.0085 : 0.0105;
      const rimGeo = new THREE.TorusGeometry(rimR, rimTube, 8, 20);
      const bridgeGeo = new THREE.BoxGeometry(0.032, 0.013, 0.012);
      const lensGeo = new THREE.CircleGeometry(rimR * 0.9, 16);
      const lensMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      });
      this.disposables.push(rimGeo, bridgeGeo, lensGeo, lensMat);

      const gGroup = new THREE.Group();
      gGroup.position.set(0, 0.018, HEAD_RZ + 0.014);
      const rimL = new THREE.Mesh(rimGeo, gMat);
      rimL.position.x = -0.068;
      const rimRMesh = new THREE.Mesh(rimGeo, gMat);
      rimRMesh.position.x = 0.068;
      const bridge = new THREE.Mesh(bridgeGeo, gMat);
      const lensL = new THREE.Mesh(lensGeo, lensMat);
      lensL.position.set(-0.068, 0, -0.002);
      const lensR = new THREE.Mesh(lensGeo, lensMat);
      lensR.position.set(0.068, 0, -0.002);
      gGroup.add(rimL, rimRMesh, bridge, lensL, lensR);
      this.headGroup.add(gGroup);
    }

    // 2.5D SCULPTED MUSTACHE (Kepala Sekolah)
    if (spec.mustache) {
      const mGeo = new THREE.CapsuleGeometry(0.020, 0.052, 5, 10);
      this.disposables.push(mGeo);
      const mGroup = new THREE.Group();
      mGroup.position.set(0, -0.044, HEAD_RZ + 0.014);
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(mGeo, hairMat);
        wing.rotation.z = side * 1.25;
        wing.position.set(side * 0.038, -0.004, 0);
        addScreenSpaceOutline(wing, 1.8, INK_COLOR);
        mGroup.add(wing);
      }
      this.headGroup.add(mGroup);
    }

    // ========================================================================
    // STICKMAN PURE BLACK-INK CAPSULE ARMS + SKIN-COLORED ROUND HANDS (NO SLEEVES!)
    // ========================================================================
    const armSegLen = 0.175;
    const armSpan = armSegLen + 0.036 * 1.4; // ~0.225m per segment
    const upperArmGeo = new THREE.CapsuleGeometry(0.036, armSegLen, 6, 10);
    const foreArmGeo = new THREE.CapsuleGeometry(0.034, armSegLen, 6, 10);
    const jointBallGeo = new THREE.SphereGeometry(0.038, 10, 8);
    const handGeo = new THREE.SphereGeometry(0.052, 12, 10);
    this.disposables.push(upperArmGeo, foreArmGeo, jointBallGeo, handGeo);

    const buildStickArm = (side: -1 | 1) => {
      const shoulderPivot = new THREE.Group();
      const initShoulderX = this.baseTorsoHalfX + 0.036 * 0.82 + 0.014;
      shoulderPivot.position.set(side * initShoulderX, torsoH - 0.045, 0);
      this.spinePivot.add(shoulderPivot);

      const shoulderCap = new THREE.Mesh(jointBallGeo, inkLimbMat);
      shoulderCap.castShadow = useOutline;
      shoulderPivot.add(shoulderCap);
      this.rigidLimbMeshes.push(shoulderCap);

      const upperMesh = new THREE.Mesh(upperArmGeo, inkLimbMat);
      upperMesh.position.y = -armSpan * 0.5;
      upperMesh.castShadow = useOutline;
      shoulderPivot.add(upperMesh);
      this.rigidLimbMeshes.push(upperMesh);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(0, -armSpan, 0);
      shoulderPivot.add(elbowPivot);

      const elbowBall = new THREE.Mesh(jointBallGeo, inkLimbMat);
      elbowPivot.add(elbowBall);
      this.rigidLimbMeshes.push(elbowBall);

      const foreMesh = new THREE.Mesh(foreArmGeo, inkLimbMat);
      foreMesh.position.y = -armSpan * 0.5;
      foreMesh.castShadow = useOutline;
      elbowPivot.add(foreMesh);
      this.rigidLimbMeshes.push(foreMesh);

      const handGrip = new THREE.Group();
      handGrip.position.set(0, -armSpan, 0);
      elbowPivot.add(handGrip);

      const handMesh = new THREE.Mesh(handGeo, skinMat);
      handMesh.castShadow = useOutline;
      addScreenSpaceOutline(handMesh, 2.0, INK_COLOR);
      handGrip.add(handMesh);
      this.simpleHandMeshes.push(handMesh);

      return { shoulderPivot, elbowPivot, handGrip };
    };

    const leftArm = buildStickArm(-1);
    const rightArm = buildStickArm(1);
    this.lShoulderPivot = leftArm.shoulderPivot;
    this.lElbowPivot = leftArm.elbowPivot;
    this.lHandGrip = leftArm.handGrip;
    this.rShoulderPivot = rightArm.shoulderPivot;
    this.rElbowPivot = rightArm.elbowPivot;
    this.rHandGrip = rightArm.handGrip;

    // ========================================================================
    // STICKMAN BLACK-INK CAPSULE LEGS + CLASSIC CAPSULE SHOES
    // ========================================================================
    const legSegLen = 0.23;
    const legSpan = legSegLen + 0.040 * 1.4; // ~0.286m per segment -> 0.57m + 0.05m foot = 0.62m standing
    const thighGeo = new THREE.CapsuleGeometry(0.041, legSegLen, 6, 10);
    const shinGeo = new THREE.CapsuleGeometry(0.039, legSegLen, 6, 10);
    const kneeBallGeo = new THREE.SphereGeometry(0.043, 10, 8);
    const shoeGeo = new THREE.SphereGeometry(0.042, 12, 10);
    shoeGeo.scale(1.0, 0.72, 1.9);
    this.disposables.push(thighGeo, shinGeo, kneeBallGeo, shoeGeo);

    const buildStickLeg = (side: -1 | 1) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * 0.086, -0.02, 0);
      this.pelvisPivot.add(hipPivot);

      const hipCap = new THREE.Mesh(kneeBallGeo, inkLimbMat);
      hipPivot.add(hipCap);
      this.rigidLimbMeshes.push(hipCap);

      const thighMesh = new THREE.Mesh(thighGeo, inkLimbMat);
      thighMesh.position.y = -legSpan * 0.5;
      thighMesh.castShadow = useOutline;
      hipPivot.add(thighMesh);
      this.rigidLimbMeshes.push(thighMesh);

      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -legSpan, 0);
      hipPivot.add(kneePivot);

      const kneeBall = new THREE.Mesh(kneeBallGeo, inkLimbMat);
      kneePivot.add(kneeBall);
      this.rigidLimbMeshes.push(kneeBall);

      const shinMesh = new THREE.Mesh(shinGeo, inkLimbMat);
      shinMesh.position.y = -legSpan * 0.5;
      shinMesh.castShadow = useOutline;
      kneePivot.add(shinMesh);
      this.rigidLimbMeshes.push(shinMesh);

      // Cute white school sock band near ankle for students
      if (!isRaka && !isPrincipal) {
        const sockGeo = new THREE.CylinderGeometry(0.042, 0.041, 0.065, 10);
        this.disposables.push(sockGeo);
        const sockMesh = new THREE.Mesh(sockGeo, sockMat);
        sockMesh.position.y = -legSpan + 0.048;
        kneePivot.add(sockMesh);
      }

      const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
      shoeMesh.position.set(0, -legSpan + 0.01, 0.038);
      shoeMesh.castShadow = useOutline;
      kneePivot.add(shoeMesh);
      this.simpleFootMeshes.push(shoeMesh);

      return { hipPivot, kneePivot };
    };

    const leftLeg = buildStickLeg(-1);
    const rightLeg = buildStickLeg(1);
    this.lHipPivot = leftLeg.hipPivot;
    this.lKneePivot = leftLeg.kneePivot;
    this.rHipPivot = rightLeg.hipPivot;
    this.rKneePivot = rightLeg.kneePivot;

    // HERO HELD PROPS
    if (useOutline) {
      this.buildHeldPropSet(this.rHandGrip, this.rightProps, mkToon);
      this.buildHeldPropSet(this.lHandGrip, this.leftProps, mkToon);
    }

    this.applyExpression('E1', false);
  }

  private buildHeldPropSet(
    grip: THREE.Group,
    map: Partial<Record<SchoolHeldItem, THREE.Object3D>>,
    mkToon: (c: THREE.ColorRepresentation, extra?: Partial<THREE.MeshToonMaterialParameters>) => THREE.MeshToonMaterial,
  ): void {
    // 1. Pencil
    const pencil = new THREE.Group();
    const pBodyGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.22, 8);
    const pTipGeo = new THREE.ConeGeometry(0.008, 0.034, 8);
    this.disposables.push(pBodyGeo, pTipGeo);
    const pBody = new THREE.Mesh(pBodyGeo, mkToon('#eab308'));
    pBody.rotation.x = Math.PI * 0.42;
    pBody.position.set(0, -0.01, 0.055);
    const pTip = new THREE.Mesh(pTipGeo, mkToon('#16121e'));
    pTip.rotation.x = Math.PI * 0.42;
    pTip.position.set(0, -0.03, 0.165);
    pencil.add(pBody, pTip);
    pencil.visible = false;
    grip.add(pencil);
    map.pencil = pencil;

    // 2. Chalk
    const chalk = new THREE.Group();
    const cGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.11, 8);
    this.disposables.push(cGeo);
    const cMesh = new THREE.Mesh(cGeo, mkToon('#f8fafc'));
    cMesh.rotation.x = Math.PI * 0.5;
    cMesh.position.set(0, 0, 0.055);
    addScreenSpaceOutline(cMesh, 1.8, INK_COLOR);
    chalk.add(cMesh);
    chalk.visible = false;
    grip.add(chalk);
    map.chalk = chalk;

    // 3. Red Pen
    const redPen = new THREE.Group();
    const rpGeo = new THREE.CylinderGeometry(0.008, 0.007, 0.20, 8);
    this.disposables.push(rpGeo);
    const rpMesh = new THREE.Mesh(rpGeo, mkToon('#dc2626'));
    rpMesh.rotation.x = Math.PI * 0.45;
    rpMesh.position.set(0, -0.01, 0.06);
    redPen.add(rpMesh);
    redPen.visible = false;
    grip.add(redPen);
    map.red_pen = redPen;

    // 4. Exam Paper with Red "0" (facing cleanly forward so camera sees the big red "0"!)
    const paperZero = new THREE.Group();
    const pzGeo = new THREE.PlaneGeometry(0.27, 0.38);
    const pzMat = new THREE.MeshBasicMaterial({
      map: getExamPaperZeroTexture(),
      side: THREE.DoubleSide,
    });
    this.disposables.push(pzGeo, pzMat);
    const pzMesh = new THREE.Mesh(pzGeo, pzMat);
    pzMesh.position.set(0, 0.16, 0.045);
    paperZero.add(pzMesh);
    paperZero.visible = false;
    grip.add(paperZero);
    map.paper_zero = paperZero;

    // 5. Two Neat Exam Papers (Scene 15A)
    const paperTwo = new THREE.Group();
    const ptMat = new THREE.MeshBasicMaterial({
      map: getExamPaperNeatLinesTexture(),
      side: THREE.DoubleSide,
    });
    this.disposables.push(ptMat);
    const pt1 = new THREE.Mesh(pzGeo, ptMat);
    pt1.position.set(-0.075, 0.17, 0.045);
    pt1.rotation.z = 0.08;
    const pt2 = new THREE.Mesh(pzGeo, ptMat);
    pt2.position.set(0.085, 0.16, 0.06);
    pt2.rotation.z = -0.07;
    paperTwo.add(pt1, pt2);
    paperTwo.visible = false;
    grip.add(paperTwo);
    map.paper_two = paperTwo;

    // 6. Pointer Stick
    const pointer = new THREE.Group();
    const stickGeo = new THREE.CylinderGeometry(0.007, 0.011, 0.72, 8);
    this.disposables.push(stickGeo);
    const stickMesh = new THREE.Mesh(stickGeo, mkToon('#b45309'));
    stickMesh.rotation.x = Math.PI * 0.5;
    stickMesh.position.set(0, 0, 0.34);
    pointer.add(stickMesh);
    pointer.visible = false;
    grip.add(pointer);
    map.pointer_stick = pointer;

    // 7. Yellow Contract Folder
    const folder = new THREE.Group();
    const fGeo = new THREE.BoxGeometry(0.28, 0.38, 0.024);
    this.disposables.push(fGeo);
    const fMesh = new THREE.Mesh(fGeo, mkToon('#eab308'));
    fMesh.position.set(0, 0.06, 0.06);
    addScreenSpaceOutline(fMesh, 2.0, INK_COLOR);
    folder.add(fMesh);
    folder.visible = false;
    grip.add(folder);
    map.yellow_folder = folder;
  }

  public applyExpression(expr: SchoolExpressionId, blink = false, hideMouth = false): void {
    this.lastAppliedExpr = expr;
    this.lastBlinkState = blink;
    const [col, row] = EXPR_ATLAS_CELL[expr] ?? EXPR_ATLAS_CELL.E1;
    const tex = hideMouth
      ? blink
        ? this.faceTexTalkBlink
        : this.faceTexTalk
      : blink
        ? this.faceTexBlink
        : this.faceTexNormal;
    if (this.faceMat.map !== tex) {
      this.faceMat.map = tex;
      this.faceMat.needsUpdate = true;
    }
    tex.offset.set(col / ATLAS_COLS, 1 - (row + 1) / ATLAS_ROWS);
  }

  private updateHoseSegment(
    hose: RubberHoseLimbMesh,
    parentSpace: THREE.Group,
    rootJoint: THREE.Group,
    midJoint: THREE.Group,
    endOffsetY: number,
    radiusMul: number,
    endAnchor?: THREE.Object3D,
  ): void {
    this._hoseA.copy(rootJoint.position);
    midJoint.getWorldPosition(this._hoseB);
    parentSpace.worldToLocal(this._hoseB);
    if (endAnchor) {
      endAnchor.getWorldPosition(this._hoseC);
      parentSpace.worldToLocal(this._hoseC);
    } else {
      this._hoseC.set(0, endOffsetY, 0);
      midJoint.localToWorld(this._hoseC);
      parentSpace.worldToLocal(this._hoseC);
    }
    hose.updateCurve(
      this._hoseA.x,
      this._hoseA.y,
      this._hoseA.z,
      this._hoseB.x,
      this._hoseB.y,
      this._hoseB.z,
      this._hoseC.x,
      this._hoseC.y,
      this._hoseC.z,
      radiusMul,
    );
  }

  /**
   * Lazily applies Plan A–E / Signature Mix stickman visual upgrades onto live episode characters.
   * Dynamically binds shoulder & neck pivots to the outer edge of the current scaled torso width
   * and enforces head/torso hand clearance so arms and emotes never clip.
   */
  public applyStickmanStyle(style: StickmanStyleConfig, timeSec: number, dt: number): void {
    const thickMul = THREE.MathUtils.clamp(style.limbThickness || 1.0, 0.4, 1.2);
    const isClassicAllOff =
      style.preset === 'classic' &&
      !style.curvedLimbs &&
      !style.expressive3DFace &&
      !style.chunkyFootwearAndMittens &&
      !style.comicEmotes3D &&
      style.bodyArchetype === 'standard' &&
      Math.abs(thickMul - 1.0) < 0.02;

    // 1. Material Preset Swap (only rebuilds when preset ID actually changes)
    if (style.preset !== this.activeStylePreset) {
      for (const m of this.styleMats) m.dispose();
      this.styleMats = [];
      this.styleInkMat = null;
      this.activeStylePreset = style.preset;

      if (style.preset === 'classic') {
        this.headMesh.material = this.defaultSkinMat;
        this.neckMesh.material = this.defaultSkinMat;
        this.torsoMesh.material = this.defaultShirtMat;
        this.pelvisMesh.material = this.defaultPantsMat;
        if (this.skirtMesh) this.skirtMesh.material = this.defaultPantsMat;
        for (const h of this.simpleHandMeshes) h.material = this.defaultSkinMat;
        for (const l of this.rigidLimbMeshes) l.material = this.defaultInkMat;
      } else {
        const isPrincipal = this.spec.role === 'principal';
        const skinM = createStyledStickmanMaterial(this.baseSkinColor, style.preset, {
          rimColor: this.styleAccentColor,
        });
        const shirtM = createStyledStickmanMaterial(this.baseShirtColor, style.preset, {
          rimColor: this.styleAccentColor,
          map: isPrincipal ? getPrincipalBatikTexture() : null,
        });
        const pantsM = createStyledStickmanMaterial(this.basePantsColor, style.preset, {
          rimColor: this.styleAccentColor,
        });
        const inkM = createStyledStickmanMaterial(INK_COLOR, style.preset, {
          rimColor: this.styleAccentColor,
          isInkLimb: true,
        });
        this.styleMats.push(skinM, shirtM, pantsM, inkM);
        this.styleInkMat = inkM;

        this.headMesh.material = skinM;
        this.neckMesh.material = skinM;
        this.torsoMesh.material = shirtM;
        this.pelvisMesh.material = pantsM;
        if (this.skirtMesh) this.skirtMesh.material = pantsM;
        for (const h of this.simpleHandMeshes) h.material = skinM;
        for (const l of this.rigidLimbMeshes) l.material = inkM;
      }

      const hoseMat = this.styleInkMat ?? this.defaultInkMat;
      if (this.styleArmHoseL) this.styleArmHoseL.mesh.material = hoseMat;
      if (this.styleArmHoseR) this.styleArmHoseR.mesh.material = hoseMat;
      if (this.styleLegHoseL) this.styleLegHoseL.mesh.material = hoseMat;
      if (this.styleLegHoseR) this.styleLegHoseR.mesh.material = hoseMat;
    }

    // 2. Body-Type & Plan B Silhouette Proportions + Dynamic Outer-Edge Shoulder/Neck Binding
    const arch = isClassicAllOff
      ? getBodyArchetypeProfile('standard', 0)
      : getBodyArchetypeProfile(style.bodyArchetype, this.styleSeedIndex);
    const shapeM = style.preset === 'classic' ? null : getBodyShapeMetrics(style.bodyShape);
    const torsoSx = isClassicAllOff ? 1 : arch.torsoScaleX * (shapeM ? shapeM.torsoScaleX : 1);
    const torsoSy = isClassicAllOff ? 1 : arch.torsoScaleY * (shapeM ? shapeM.torsoScaleY : 1);
    const torsoSz = isClassicAllOff ? 1 : arch.torsoScaleZ * (shapeM ? shapeM.torsoScaleZ : 1);
    const armLimbR = 0.036 * (isClassicAllOff ? 1 : arch.limbRadiusMul * thickMul);

    this.torsoMesh.scale.set(torsoSx, torsoSy, torsoSz);
    this.headGroup.scale.setScalar(
      this.headScale * (isClassicAllOff ? 1 : arch.headScaleMul * (shapeM ? shapeM.headScaleMul : 1)),
    );

    const boundShoulderX = this.baseTorsoHalfX * torsoSx + armLimbR * 0.82 + 0.014;
    const boundShoulderY = this.baseTorsoCenterY + this.baseShoulderYOffset * torsoSy;
    const boundNeckY = this.baseTorsoCenterY + this.baseNeckYOffset * torsoSy;
    this.lShoulderPivot.position.set(-boundShoulderX, boundShoulderY, 0);
    this.rShoulderPivot.position.set(boundShoulderX, boundShoulderY, 0);
    this.neckPivot.position.set(0, boundNeckY, 0);
    this.lHandGrip.position.set(0, -this.armSpanLen, 0);
    this.rHandGrip.position.set(0, -this.armSpanLen, 0);

    // Enforce zero-GC arm/hand self-clearance against scaled torso & head (+ 3D pop-out eyes)
    if (this.group.visible) {
      const handR = style.chunkyFootwearAndMittens ? 0.056 : 0.050;
      const eyeDepthZ = style.expressive3DFace ? 0.055 : 0.016;
      const torsoOuterHalfX = this.baseTorsoHalfX * torsoSx;
      const torsoFrontHalfZ = this.baseTorsoFrontZ * torsoSz;
      const torsoMinY = this.baseTorsoCenterY - 0.22 * torsoSy;
      const torsoMaxY = boundNeckY;

      enforceArmSelfClearance({
        side: -1,
        rootForWorldUpdate: this.group,
        spineSpace: this.spinePivot,
        shoulderPivot: this.lShoulderPivot,
        elbowPivot: this.lElbowPivot,
        handAnchor: this.lHandGrip,
        headGroup: this.headGroup,
        headRx: HEAD_RX,
        headRy: HEAD_RY,
        headRz: HEAD_RZ,
        eyeProtrusionZ: eyeDepthZ,
        torsoOuterHalfX,
        torsoFrontHalfZ,
        torsoMinY,
        torsoMaxY,
        handRadius: handR,
        elbowRadius: armLimbR + 0.008,
      });
      enforceArmSelfClearance({
        side: 1,
        rootForWorldUpdate: this.group,
        spineSpace: this.spinePivot,
        shoulderPivot: this.rShoulderPivot,
        elbowPivot: this.rElbowPivot,
        handAnchor: this.rHandGrip,
        headGroup: this.headGroup,
        headRx: HEAD_RX,
        headRy: HEAD_RY,
        headRz: HEAD_RZ,
        eyeProtrusionZ: eyeDepthZ,
        torsoOuterHalfX,
        torsoFrontHalfZ,
        torsoMinY,
        torsoMaxY,
        handRadius: handR,
        elbowRadius: armLimbR + 0.008,
      });
    }

    if (isClassicAllOff && !this.styleFace3D && !this.styleEmotes3D && !this.styleArmHoseL && !this.styleMittenL) {
      for (const m of this.rigidLimbMeshes) m.scale.set(1, 1, 1);
      return;
    }

    // 3. Real 3D Pop-Out Expressive Face (hides 2D face patch & talk mouth cleanly — zero double face!)
    if (style.expressive3DFace) {
      if (!this.styleFace3D) {
        this.styleFace3D = new Expressive3DFaceRig(HEAD_RX, HEAD_RY, HEAD_RZ);
        this.styleFace3D.group.userData.isNonSolid = true;
        this.headGroup.add(this.styleFace3D.group);
      }
      this.styleFace3D.group.visible = true;
      this.faceMesh.visible = false;
      this.talkMouthMesh.visible = false;
      this.styleFace3D.update(
        this.lastAppliedExpr,
        this.isTalkingNow,
        this.lastBlinkState,
        timeSec,
        dt,
        0,
      );
    } else {
      if (this.styleFace3D) this.styleFace3D.group.visible = false;
      this.faceMesh.visible = true;
      this.talkMouthMesh.visible = this.isTalkingNow;
    }

    // 4. Orbiting 3D Comic Reaction Emotes (hero actors + reactive scenes)
    const showEmotes = style.comicEmotes3D && style.comicEmoteOverride !== 'none';
    if (showEmotes && this.spec.hasOutline !== false) {
      if (!this.styleEmotes3D) {
        this.styleEmotes3D = new ComicEmotes3DRig(HEAD_RY, HEAD_RX, HEAD_RZ);
        this.styleEmotes3D.group.userData.isNonSolid = true;
        this.headGroup.add(this.styleEmotes3D.group);
      }
      const resolved =
        style.comicEmoteOverride === 'auto'
          ? resolveAutoComicEmote(this.lastAppliedExpr)
          : style.comicEmoteOverride;
      this.styleEmotes3D.group.visible = resolved !== 'none';
      if (resolved !== 'none') {
        this.styleEmotes3D.update(resolved, timeSec);
      }
    } else if (this.styleEmotes3D) {
      this.styleEmotes3D.group.visible = false;
    }

    // 5. Curved Noodle / Rubber-Hose Limbs
    if (style.curvedLimbs) {
      if (!this.styleArmHoseL) {
        const limbMat = this.styleInkMat ?? this.defaultInkMat;
        this.styleArmHoseL = new RubberHoseLimbMesh(limbMat, 0.036, 8, 8);
        this.styleArmHoseR = new RubberHoseLimbMesh(limbMat, 0.036, 8, 8);
        this.styleLegHoseL = new RubberHoseLimbMesh(limbMat, 0.04, 8, 8);
        this.styleLegHoseR = new RubberHoseLimbMesh(limbMat, 0.04, 8, 8);
        this.spinePivot.add(this.styleArmHoseL.mesh, this.styleArmHoseR.mesh);
        this.pelvisPivot.add(this.styleLegHoseL.mesh, this.styleLegHoseR.mesh);
      }
      for (const m of this.rigidLimbMeshes) m.visible = false;
      this.styleArmHoseL.mesh.visible = true;
      this.styleArmHoseR!.mesh.visible = true;
      this.styleLegHoseL!.mesh.visible = true;
      this.styleLegHoseR!.mesh.visible = true;

      this.group.updateMatrixWorld(true);
      const hoseRadiusMul = arch.limbRadiusMul * thickMul;
      this.updateHoseSegment(this.styleArmHoseL, this.spinePivot, this.lShoulderPivot, this.lElbowPivot, -this.armSpanLen, hoseRadiusMul, this.lHandGrip);
      this.updateHoseSegment(this.styleArmHoseR!, this.spinePivot, this.rShoulderPivot, this.rElbowPivot, -this.armSpanLen, hoseRadiusMul, this.rHandGrip);
      this.updateHoseSegment(this.styleLegHoseL!, this.pelvisPivot, this.lHipPivot, this.lKneePivot, -this.legSpanLen, hoseRadiusMul);
      this.updateHoseSegment(this.styleLegHoseR!, this.pelvisPivot, this.rHipPivot, this.rKneePivot, -this.legSpanLen, hoseRadiusMul);
    } else {
      for (const m of this.rigidLimbMeshes) {
        m.visible = true;
        m.scale.set(thickMul, 1, thickMul);
      }
      if (this.styleArmHoseL) this.styleArmHoseL.mesh.visible = false;
      if (this.styleArmHoseR) this.styleArmHoseR.mesh.visible = false;
      if (this.styleLegHoseL) this.styleLegHoseL.mesh.visible = false;
      if (this.styleLegHoseR) this.styleLegHoseR.mesh.visible = false;
    }

    // 6. Chunky Stylized Sneakers & Articulated Thumb-Mittens
    if (style.chunkyFootwearAndMittens) {
      if (!this.styleMittenL) {
        const sneakerCol =
          this.spec.role === 'teacher_raka'
            ? '#7c4a21'
            : this.spec.role === 'principal'
              ? '#334155'
              : this.styleAccentColor;
        this.styleMittenL = buildArticulatedMitten(this.baseSkinColor, this.styleAccentColor, -1, style.preset);
        this.styleMittenR = buildArticulatedMitten(this.baseSkinColor, this.styleAccentColor, 1, style.preset);
        this.lHandGrip.add(this.styleMittenL.group);
        this.rHandGrip.add(this.styleMittenR.group);

        this.styleSneakerL = buildChunkySneaker(sneakerCol, style.preset);
        this.styleSneakerR = buildChunkySneaker(sneakerCol, style.preset);
        this.styleSneakerL.group.position.set(0, -this.legSpanLen - 0.02, 0.01);
        this.styleSneakerR.group.position.set(0, -this.legSpanLen - 0.02, 0.01);
        this.lKneePivot.add(this.styleSneakerL.group);
        this.rKneePivot.add(this.styleSneakerR.group);
      }
      for (const h of this.simpleHandMeshes) h.visible = false;
      for (const f of this.simpleFootMeshes) f.visible = false;
      this.styleMittenL.group.visible = true;
      this.styleMittenR!.group.visible = true;
      this.styleSneakerL!.group.visible = true;
      this.styleSneakerR!.group.visible = true;

      const thumbWave = Math.sin(timeSec * 4.5 + this.ragdollSeed) * 0.22;
      this.styleMittenL.thumbPivot.rotation.z = thumbWave;
      this.styleMittenR!.thumbPivot.rotation.z = -thumbWave;
    } else {
      for (const h of this.simpleHandMeshes) h.visible = true;
      for (const f of this.simpleFootMeshes) f.visible = true;
      if (this.styleMittenL) this.styleMittenL.group.visible = false;
      if (this.styleMittenR) this.styleMittenR.group.visible = false;
      if (this.styleSneakerL) this.styleSneakerL.group.visible = false;
      if (this.styleSneakerR) this.styleSneakerR.group.visible = false;
    }
  }

  /**
   * Switches between crisp deterministic animation (enabled=false) and real
   * physics-based gravity/pendulum ragdoll simulation (enabled=true).
   */
  public setRagdollConfig(enabled: boolean, strength = 1.0, impulseNonce = 0): void {
    const clampedStrength = THREE.MathUtils.clamp(strength, 0.1, 2.5);
    this.ragdollPhysicsStrength = clampedStrength;

    if (!enabled) {
      if (this.ragdollPhysicsMode) {
        this.ragdollPhysicsMode = false;
        this.ragdollActiveInit = false;
        this.pelvisPivot.position.x = 0;
        this.pelvisPivot.position.z = 0;
        this.ragPelvisOffX = 0;
        this.ragPelvisOffZ = 0;
        this.ragPelvisVx = 0;
        this.ragPelvisVy = 0;
        this.ragPelvisVz = 0;
      }
      this.lastImpulseNonce = impulseNonce;
      return;
    }

    const justEnabled = !this.ragdollPhysicsMode;
    const impulseTriggered = impulseNonce !== this.lastImpulseNonce;
    this.ragdollPhysicsMode = true;
    this.lastImpulseNonce = impulseNonce;

    if (justEnabled || !this.ragdollActiveInit) {
      // Seed ragdoll bodies from the current deterministic pose for a seamless physical transition
      this.ragPelvisY = this.pelvisPivot.position.y;
      this.ragPelvisOffX = 0;
      this.ragPelvisOffZ = 0;
      const sideDir = Math.sin(this.ragdollSeed * 43.7) >= 0 ? 1 : -1;
      this.ragPelvisVx = sideDir * (0.42 + clampedStrength * 0.25);
      this.ragPelvisVy = 0.85;
      this.ragPelvisVz = -0.35 * clampedStrength;

      this.ragSpinePitch = this.spinePivot.rotation.x;
      this.ragSpinePitchV = 2.6 * clampedStrength;
      this.ragSpineRoll = this.spinePivot.rotation.z;
      this.ragSpineRollV = sideDir * 3.4 * clampedStrength;

      this.ragHeadPitch = this.neckPivot.rotation.x;
      this.ragHeadPitchV = -4.2 * clampedStrength;
      this.ragHeadRoll = this.neckPivot.rotation.z;
      this.ragHeadRollV = -sideDir * 5.2 * clampedStrength;
      this.ragHeadYaw = this.neckPivot.rotation.y;
      this.ragHeadYawV = sideDir * 3.0;

      this.ragLShX = this.lShoulderPivot.rotation.x;
      this.ragLShXV = -4.8 * clampedStrength;
      this.ragLShZ = this.lShoulderPivot.rotation.z;
      this.ragLShZV = 4.2 * clampedStrength;
      this.ragLElb = Math.abs(this.lElbowPivot.rotation.x);
      this.ragLElbV = 3.2;

      this.ragRShX = this.rShoulderPivot.rotation.x;
      this.ragRShXV = -3.8 * clampedStrength;
      this.ragRShZ = this.rShoulderPivot.rotation.z;
      this.ragRShZV = -4.5 * clampedStrength;
      this.ragRElb = Math.abs(this.rElbowPivot.rotation.x);
      this.ragRElbV = 2.8;

      this.ragLHipX = this.lHipPivot.rotation.x;
      this.ragLHipXV = 2.4 * clampedStrength;
      this.ragLKnee = this.lKneePivot.rotation.x;
      this.ragLKneeV = 3.6;
      this.ragRHipX = this.rHipPivot.rotation.x;
      this.ragRHipXV = -2.2 * clampedStrength;
      this.ragRKnee = this.rKneePivot.rotation.x;
      this.ragRKneeV = 2.8;

      this.ragdollActiveInit = true;
    } else if (impulseTriggered) {
      // Comedic physics shove / tumble impulse!
      const dir = ((impulseNonce % 2) === 0 ? 1 : -1);
      const boost = 0.9 + clampedStrength * 0.55;
      this.ragPelvisVy += 2.35 * boost;
      this.ragPelvisVx += dir * 1.15 * boost;
      this.ragPelvisVz += (impulseNonce % 3 === 0 ? 0.85 : -0.95) * boost;
      this.ragSpinePitchV += (impulseNonce % 2 === 0 ? 5.8 : -5.2) * boost;
      this.ragSpineRollV += dir * 6.5 * boost;
      this.ragHeadPitchV -= 8.5 * boost;
      this.ragHeadRollV -= dir * 9.0 * boost;
      this.ragHeadYawV += dir * 6.2 * boost;
      this.ragLShXV -= 9.5 * boost;
      this.ragLShZV += 7.5 * boost;
      this.ragRShXV -= 8.5 * boost;
      this.ragRShZV -= 7.5 * boost;
      this.ragLHipXV += 5.0 * boost;
      this.ragRHipXV -= 5.0 * boost;
    }
  }

  public applyPose(p: SchoolPoseParams, dt = 0.016): void {
    const deg = THREE.MathUtils.degToRad;
    const seated = Boolean(p.seated);
    this.isSeatedPose = seated;
    const safeDt = Math.min(0.045, Math.max(0.004, dt));
    this.elapsedRagdollTime += safeDt;
    const rt = p.ragdollTime ?? this.elapsedRagdollTime;

    // Measure world motion velocity for ragdoll physics inertia
    this.group.updateMatrixWorld();
    this._worldPos.setFromMatrixPosition(this.group.matrixWorld);

    let vx = 0;
    let vy = 0;
    let vz = 0;
    let rotVelY = 0;
    let teleported = false;

    if (!this.springInit) {
      this.prevWorldX = this._worldPos.x;
      this.prevWorldY = this._worldPos.y;
      this.prevWorldZ = this._worldPos.z;
      this.prevRotY = this.group.rotation.y;
      this.prevExpr = p.expression ?? 'E1';
      this.springInit = true;
      teleported = true;
    } else {
      const dx = this._worldPos.x - this.prevWorldX;
      const dy = this._worldPos.y - this.prevWorldY;
      const dz = this._worldPos.z - this.prevWorldZ;
      const movedDist = Math.hypot(dx, dy, dz);
      if (movedDist > 0.75) {
        teleported = true;
      } else {
        vx = THREE.MathUtils.clamp(dx / safeDt, -5, 5);
        vy = THREE.MathUtils.clamp(dy / safeDt, -5, 5);
        vz = THREE.MathUtils.clamp(dz / safeDt, -5, 5);
        let dRot = this.group.rotation.y - this.prevRotY;
        while (dRot > Math.PI) dRot -= Math.PI * 2;
        while (dRot < -Math.PI) dRot += Math.PI * 2;
        rotVelY = THREE.MathUtils.clamp(dRot / safeDt, -12, 12);
      }
      this.prevWorldX = this._worldPos.x;
      this.prevWorldY = this._worldPos.y;
      this.prevWorldZ = this._worldPos.z;
      this.prevRotY = this.group.rotation.y;
    }

    const nextExpr = p.expression ?? this.prevExpr;
    let exprPop = 0;
    if (nextExpr !== this.prevExpr) {
      exprPop = nextExpr === 'E4' || nextExpr === 'E6' || nextExpr === 'E9' ? 1.0 : 0.35;
      this.prevExpr = nextExpr;
    }

    const cy = Math.cos(this.group.rotation.y);
    const sy = Math.sin(this.group.rotation.y);
    const localVelX = vx * cy - vz * sy;
    const localVelZ = vx * sy + vz * cy;

    const targetPelvisY = p.pelvisY ?? (seated ? 0.45 / this.baseScaleY : this.standingPelvisY);
    const defHipX = seated ? -deg(86) : 0;
    const defKneeX = seated ? deg(86) : 0;

    if (this.ragdollPhysicsMode) {
      // =====================================================================
      // PHYSICS-BASED ARTICULATED RAGDOLL SIMULATION (Gravity + Bounce + Pendulum Joints)
      // =====================================================================
      const strength = THREE.MathUtils.clamp(
        this.ragdollPhysicsStrength * (p.ragdollStrength ? Math.max(0.75, p.ragdollStrength * 0.7) : 1.0),
        0.2,
        2.5,
      );
      // Muscle tone drops as floppiness increases: 1.0 = Gang-Beasts active ragdoll, 2.0+ = full limp collapse!
      const limp = THREE.MathUtils.clamp((strength - 0.15) / 1.85, 0.12, 1.0);
      const muscleK = THREE.MathUtils.lerp(42, 2.2, limp);
      const jointDamp = THREE.MathUtils.lerp(5.8, 1.65, limp);
      const gravity = 9.81;
      const floorLimitY = seated ? 0.40 / this.baseScaleY : 0.16;

      if (teleported) {
        this.ragPelvisY = targetPelvisY;
        this.ragPelvisOffX = 0;
        this.ragPelvisOffZ = 0;
        this.ragPelvisVx = 0;
        this.ragPelvisVy = 0;
        this.ragPelvisVz = 0;
      }

      const substeps = 2;
      const h = safeDt / substeps;
      const tgtSpineP = p.spinePitch ?? 0;
      const tgtSpineR = p.spineRoll ?? 0;
      const tgtHeadP = p.headPitch ?? 0;
      const tgtHeadR = p.headRoll ?? 0;
      const tgtHeadY = p.headYaw ?? 0;
      const tgtLShX = p.lShoulderX ?? 0;
      const tgtLShZ = p.lShoulderZ ?? -0.14;
      const tgtLElb = Math.abs(p.lElbowX ?? 0.18);
      const tgtRShX = p.rShoulderX ?? 0;
      const tgtRShZ = p.rShoulderZ ?? 0.14;
      const tgtRElb = Math.abs(p.rElbowX ?? 0.18);
      const tgtLHip = p.lHipX ?? defHipX;
      const tgtLKnee = p.lKneeX ?? defKneeX;
      const tgtRHip = p.rHipX ?? defHipX;
      const tgtRKnee = p.rKneeX ?? defKneeX;

      for (let s = 0; s < substeps; s++) {
        // 1. Pelvis linear gravity + soft leg-support spring + floor impact bounce!
        const supportK = seated ? 26 * (1 - limp * 0.55) : THREE.MathUtils.lerp(36, 1.2, limp);
        const pelvisAccY =
          -gravity * (0.42 + limp * 0.72) +
          (targetPelvisY - this.ragPelvisY) * supportK -
          this.ragPelvisVy * (3.2 - limp * 1.4);
        this.ragPelvisVy += pelvisAccY * h;
        this.ragPelvisY += this.ragPelvisVy * h;

        let impactBounce = 0;
        if (this.ragPelvisY < floorLimitY) {
          this.ragPelvisY = floorLimitY;
          if (this.ragPelvisVy < -0.25) {
            impactBounce = Math.min(3.5, Math.abs(this.ragPelvisVy));
            this.ragPelvisVy = -this.ragPelvisVy * 0.36;
            // Floor slap kicks torso, head, and arms realistically!
            this.ragSpinePitchV += impactBounce * 2.2;
            this.ragHeadPitchV -= impactBounce * 3.4;
            this.ragLShXV -= impactBounce * 2.8;
            this.ragRShXV -= impactBounce * 2.8;
          } else {
            this.ragPelvisVy = 0;
          }
          // Floor friction damps horizontal slide
          this.ragPelvisVx *= Math.max(0, 1 - 6.5 * h);
          this.ragPelvisVz *= Math.max(0, 1 - 6.5 * h);
        }

        // Gentle elastic horizontal tether so ragdoll stays near its stage mark instead of drifting off-camera
        const maxDrift = seated ? 0.14 : 0.38;
        this.ragPelvisVx += (-this.ragPelvisOffX * 9.5 - this.ragPelvisVx * 2.6) * h;
        this.ragPelvisVz += (-this.ragPelvisOffZ * 9.5 - this.ragPelvisVz * 2.6) * h;
        this.ragPelvisOffX = THREE.MathUtils.clamp(this.ragPelvisOffX + this.ragPelvisVx * h, -maxDrift, maxDrift);
        this.ragPelvisOffZ = THREE.MathUtils.clamp(this.ragPelvisOffZ + this.ragPelvisVz * h, -maxDrift, maxDrift);

        // 2. Inverted-pendulum gravity torque on torso (falls forward/sideways when muscles go limp!)
        const leanBiasSide = Math.sin(this.ragdollSeed * 27.3) >= 0 ? 1 : -1;
        const gravTorqueSpineP = gravity * 0.95 * Math.sin(this.ragSpinePitch + 0.18 * limp);
        const gravTorqueSpineR = gravity * 0.92 * Math.sin(this.ragSpineRoll + leanBiasSide * 0.22 * limp);
        const inertiaP = -localVelZ * 4.8 + exprPop * 4.5 - this.ragPelvisVz * 3.5;
        const inertiaR = localVelX * 5.2 + rotVelY * 1.8 - this.ragPelvisVx * 3.8;

        this.ragSpinePitchV +=
          ((tgtSpineP - this.ragSpinePitch) * muscleK + gravTorqueSpineP * limp + inertiaP - this.ragSpinePitchV * jointDamp) * h;
        this.ragSpinePitch += this.ragSpinePitchV * h;
        const maxSpineP = seated ? deg(58) : deg(86);
        if (this.ragSpinePitch > maxSpineP) {
          this.ragSpinePitch = maxSpineP;
          this.ragSpinePitchV *= -0.32;
        } else if (this.ragSpinePitch < -deg(68)) {
          this.ragSpinePitch = -deg(68);
          this.ragSpinePitchV *= -0.32;
        }

        this.ragSpineRollV +=
          ((tgtSpineR - this.ragSpineRoll) * muscleK + gravTorqueSpineR * limp + inertiaR - this.ragSpineRollV * jointDamp) * h;
        this.ragSpineRoll += this.ragSpineRollV * h;
        const maxSpineR = seated ? deg(54) : deg(78);
        if (Math.abs(this.ragSpineRoll) > maxSpineR) {
          this.ragSpineRoll = Math.sign(this.ragSpineRoll) * maxSpineR;
          this.ragSpineRollV *= -0.35;
        }

        // 3. Heavy bobblehead pendulum (coupled to torso angular acceleration + gravity)
        const headK = muscleK * 0.72;
        const headDamp = jointDamp * 0.78;
        this.ragHeadPitchV +=
          ((tgtHeadP - this.ragHeadPitch) * headK +
            gravity * 1.25 * Math.sin(this.ragHeadPitch + this.ragSpinePitch) * limp -
            this.ragSpinePitchV * 2.2 -
            vy * 4.5 -
            this.ragHeadPitchV * headDamp) * h;
        this.ragHeadPitch += this.ragHeadPitchV * h;
        if (Math.abs(this.ragHeadPitch) > deg(64)) {
          this.ragHeadPitch = Math.sign(this.ragHeadPitch) * deg(64);
          this.ragHeadPitchV *= -0.4;
        }

        this.ragHeadRollV +=
          ((tgtHeadR - this.ragHeadRoll) * headK +
            gravity * 1.2 * Math.sin(this.ragHeadRoll + this.ragSpineRoll) * limp -
            this.ragSpineRollV * 2.4 +
            localVelX * 6.0 -
            this.ragHeadRollV * headDamp) * h;
        this.ragHeadRoll += this.ragHeadRollV * h;
        if (Math.abs(this.ragHeadRoll) > deg(58)) {
          this.ragHeadRoll = Math.sign(this.ragHeadRoll) * deg(58);
          this.ragHeadRollV *= -0.4;
        }

        this.ragHeadYawV +=
          ((tgtHeadY - this.ragHeadYaw) * headK - rotVelY * 3.5 - this.ragHeadYawV * headDamp) * h;
        this.ragHeadYaw = THREE.MathUtils.clamp(this.ragHeadYaw + this.ragHeadYawV * h, -deg(82), deg(82));

        // 4. Gravity-driven hanging pendulum arms & elbows (dangle downward under gravity!)
        const armK = muscleK * 0.45;
        const armDamp = jointDamp * 0.72;
        const hangX = -this.ragSpinePitch; // Straight down in world space!
        const hangZL = -0.24 - this.ragSpineRoll;
        const hangZR = 0.24 - this.ragSpineRoll;

        this.ragLShXV +=
          ((tgtLShX - this.ragLShX) * armK +
            (hangX - this.ragLShX) * gravity * 1.55 * limp -
            this.ragSpinePitchV * 1.6 -
            localVelZ * 4.0 -
            this.ragLShXV * armDamp) * h;
        this.ragLShX = THREE.MathUtils.clamp(this.ragLShX + this.ragLShXV * h, -deg(165), deg(115));

        this.ragLShZV +=
          ((tgtLShZ - this.ragLShZ) * armK +
            (hangZL - this.ragLShZ) * gravity * 1.25 * limp +
            this.ragSpineRollV * 1.8 -
            this.ragLShZV * armDamp) * h;
        this.ragLShZ = THREE.MathUtils.clamp(this.ragLShZ + this.ragLShZV * h, -deg(145), deg(45));

        this.ragLElbV +=
          ((tgtLElb - this.ragLElb) * armK * 0.65 -
            gravity * 0.85 * Math.sin(this.ragLElb) * limp +
            Math.abs(this.ragLShXV) * 1.4 -
            this.ragLElbV * armDamp) * h;
        this.ragLElb = THREE.MathUtils.clamp(this.ragLElb + this.ragLElbV * h, 0.05, deg(145));

        this.ragRShXV +=
          ((tgtRShX - this.ragRShX) * armK +
            (hangX - this.ragRShX) * gravity * 1.55 * limp -
            this.ragSpinePitchV * 1.6 -
            localVelZ * 4.0 -
            this.ragRShXV * armDamp) * h;
        this.ragRShX = THREE.MathUtils.clamp(this.ragRShX + this.ragRShXV * h, -deg(165), deg(115));

        this.ragRShZV +=
          ((tgtRShZ - this.ragRShZ) * armK +
            (hangZR - this.ragRShZ) * gravity * 1.25 * limp +
            this.ragSpineRollV * 1.8 -
            this.ragRShZV * armDamp) * h;
        this.ragRShZ = THREE.MathUtils.clamp(this.ragRShZ + this.ragRShZV * h, -deg(45), deg(145));

        this.ragRElbV +=
          ((tgtRElb - this.ragRElb) * armK * 0.65 -
            gravity * 0.85 * Math.sin(this.ragRElb) * limp +
            Math.abs(this.ragRShXV) * 1.4 -
            this.ragRElbV * armDamp) * h;
        this.ragRElb = THREE.MathUtils.clamp(this.ragRElb + this.ragRElbV * h, 0.05, deg(145));

        // 5. Buckling legs / knees when pelvis drops toward floor!
        const dropFrac = seated
          ? 0
          : THREE.MathUtils.clamp((this.standingPelvisY - this.ragPelvisY) / 0.44, 0, 1);
        const legK = muscleK * 0.55;
        const buckleHipL = tgtLHip - dropFrac * deg(78);
        const buckleKneeL = tgtLKnee + dropFrac * deg(98);
        const buckleHipR = tgtRHip - dropFrac * deg(64);
        const buckleKneeR = tgtRKnee + dropFrac * deg(88);

        this.ragLHipXV += ((buckleHipL - this.ragLHipX) * (legK + 10) - this.ragLHipXV * jointDamp) * h;
        this.ragLHipX = THREE.MathUtils.clamp(this.ragLHipX + this.ragLHipXV * h, -deg(115), deg(75));
        this.ragLKneeV += ((buckleKneeL - this.ragLKnee) * (legK + 10) - this.ragLKneeV * jointDamp) * h;
        this.ragLKnee = THREE.MathUtils.clamp(this.ragLKnee + this.ragLKneeV * h, 0, deg(138));

        this.ragRHipXV += ((buckleHipR - this.ragRHipX) * (legK + 10) - this.ragRHipXV * jointDamp) * h;
        this.ragRHipX = THREE.MathUtils.clamp(this.ragRHipX + this.ragRHipXV * h, -deg(115), deg(75));
        this.ragRKneeV += ((buckleKneeR - this.ragRKnee) * (legK + 10) - this.ragRKneeV * jointDamp) * h;
        this.ragRKnee = THREE.MathUtils.clamp(this.ragRKnee + this.ragRKneeV * h, 0, deg(138));
      }

      // Apply integrated ragdoll transforms
      this.pelvisPivot.position.set(this.ragPelvisOffX, this.ragPelvisY, this.ragPelvisOffZ);
      this.spinePivot.rotation.set(this.ragSpinePitch, p.spineYaw ?? 0, this.ragSpineRoll);
      this.spinePivot.scale.set(1, 1, 1);
      this.spinePivot.position.y = 0.04;
      this.neckPivot.rotation.set(this.ragHeadPitch, this.ragHeadYaw, this.ragHeadRoll);
      this.lShoulderPivot.rotation.set(this.ragLShX, p.lShoulderY ?? 0, this.ragLShZ);
      this.lElbowPivot.rotation.set(-this.ragLElb, 0, 0);
      this.rShoulderPivot.rotation.set(this.ragRShX, p.rShoulderY ?? 0, this.ragRShZ);
      this.rElbowPivot.rotation.set(-this.ragRElb, 0, 0);
      this.lHipPivot.rotation.set(this.ragLHipX, 0, (p.lHipZ ?? 0) + limp * 0.16);
      this.lKneePivot.rotation.set(this.ragLKnee, 0, 0);
      this.rHipPivot.rotation.set(this.ragRHipX, 0, (p.rHipZ ?? 0) - limp * 0.16);
      this.rKneePivot.rotation.set(this.ragRKnee, 0, 0);
    } else {
      // =====================================================================
      // DETERMINISTIC ANIMATION MODE (Exact scripted/keyframed pose, zero ragdoll flop)
      // =====================================================================
      const maxSpine = deg(45);
      const curSpinePitch = THREE.MathUtils.clamp(p.spinePitch ?? 0, -maxSpine, maxSpine);
      const curSpineRoll = THREE.MathUtils.clamp(p.spineRoll ?? 0, -deg(42), deg(42));
      const curHeadPitch = THREE.MathUtils.clamp(p.headPitch ?? 0, -deg(48), deg(48));
      const curHeadYaw = THREE.MathUtils.clamp(p.headYaw ?? 0, -deg(80), deg(80));
      const curHeadRoll = THREE.MathUtils.clamp(p.headRoll ?? 0, -deg(44), deg(44));
      const curLShX = p.lShoulderX ?? 0;
      const curRShX = p.rShoulderX ?? 0;
      const curLElbX = THREE.MathUtils.clamp(Math.abs(p.lElbowX ?? 0.14), 0, deg(148));
      const curRElbX = THREE.MathUtils.clamp(Math.abs(p.rElbowX ?? 0.14), 0, deg(148));

      this.pelvisPivot.position.set(0, targetPelvisY, 0);
      this.spinePivot.rotation.set(curSpinePitch, p.spineYaw ?? 0, curSpineRoll);

      const breathY = p.breathScaleY ?? 1.0;
      const invXZ = 1 / Math.sqrt(Math.max(0.75, breathY));
      this.spinePivot.scale.set(invXZ, breathY, invXZ);
      this.spinePivot.position.y = 0.04 + (p.shoulderShake ?? 0);

      this.neckPivot.rotation.set(curHeadPitch, curHeadYaw, curHeadRoll);
      this.lShoulderPivot.rotation.set(curLShX, p.lShoulderY ?? 0, p.lShoulderZ ?? -0.14);
      this.lElbowPivot.rotation.set(-curLElbX, 0, 0);
      this.rShoulderPivot.rotation.set(curRShX, p.rShoulderY ?? 0, p.rShoulderZ ?? 0.14);
      this.rElbowPivot.rotation.set(-curRElbX, 0, 0);

      this.lHipPivot.rotation.set(p.lHipX ?? defHipX, 0, p.lHipZ ?? 0);
      this.lKneePivot.rotation.set(THREE.MathUtils.clamp(p.lKneeX ?? defKneeX, 0, deg(132)), 0, 0);
      this.rHipPivot.rotation.set(p.rHipX ?? defHipX, 0, p.rHipZ ?? 0);
      this.rKneePivot.rotation.set(THREE.MathUtils.clamp(p.rKneeX ?? defKneeX, 0, deg(132)), 0, 0);
    }

    // Compute talking mouth FIRST so face atlas swaps cleanly to mouthless variant (ZERO double mouth!)
    const activeExpr = p.expression ?? this.prevExpr;
    let talkOpen = p.talkOpen;
    if (talkOpen === undefined) {
      const allowIdleTalk =
        p.idleTalk !== false &&
        activeExpr !== 'E4' &&
        activeExpr !== 'E9' &&
        activeExpr !== 'E10';
      if (allowIdleTalk) {
        // Staggered natural chatter cadence (talk bursts + pauses) per character
        const phase = this.ragdollSeed * 9.7;
        const burstCycle = (rt * 0.62 + phase) % 3.6;
        const burstEnv =
          burstCycle < 1.95
            ? Math.sin((burstCycle / 1.95) * Math.PI)
            : 0;
        const syllables =
          Math.sin(rt * 11.8 + phase * 2.1) * 0.55 +
          Math.sin(rt * 18.6 + phase * 3.7) * 0.45;
        talkOpen = burstEnv * Math.max(0, syllables * 0.5 + 0.42) * 0.78;
      } else {
        talkOpen = 0;
      }
    }

    const isTalking = talkOpen > 0.11;
    this.isTalkingNow = isTalking;
    this.applyExpression(activeExpr, Boolean(p.blink), isTalking);

    this.talkMouthMesh.visible = isTalking;
    if (isTalking) {
      const openClamp = THREE.MathUtils.clamp(talkOpen, 0, 1.15);
      this.talkMouthMesh.scale.set(
        0.86 + openClamp * 0.32,
        0.30 + openClamp * 1.05,
        0.35,
      );
      // Subtle expressive jaw-nod while talking!
      this.neckPivot.rotation.x += openClamp * 0.028;
    }

    // Secondary damped spring chain uses deterministic/ragdoll values safely
    const ragdoll = this.ragdollPhysicsMode ? this.ragdollPhysicsStrength : 0.45;
    const curHeadRoll = this.neckPivot.rotation.z;

    // Held props visibility
    const rHeld = p.heldRight ?? 'none';
    const lHeld = p.heldLeft ?? 'none';
    for (const k of Object.keys(this.rightProps) as SchoolHeldItem[]) {
      const obj = this.rightProps[k];
      if (obj) obj.visible = k === rHeld;
    }
    for (const k of Object.keys(this.leftProps) as SchoolHeldItem[]) {
      const obj = this.leftProps[k];
      if (obj) obj.visible = k === lHeld;
    }
    if (this.slingBagGroup && p.showSlingBag !== undefined) {
      this.slingBagGroup.visible = p.showSlingBag;
    }

    // Secondary damped spring chain (ponytail / maroon tie / hijab tail)
    if (this.secondarySeg1 && this.secondarySeg2) {
      const target1 = THREE.MathUtils.clamp(
        (-localVelX * 0.24 + Math.sin(this.neckPivot.rotation.y) * 0.24 + curHeadRoll * 0.45) *
          Math.max(0.4, ragdoll),
        -0.65,
        0.65,
      );
      const acc1 = (target1 - this.secAngle1) * 40 - this.secVel1 * 6.8;
      this.secVel1 += acc1 * safeDt;
      this.secAngle1 += this.secVel1 * safeDt;

      const target2 = this.secAngle1 * 0.85 + THREE.MathUtils.clamp(-localVelZ * 0.16, -0.45, 0.45);
      const acc2 = (target2 - this.secAngle2) * 32 - this.secVel2 * 6.0;
      this.secVel2 += acc2 * safeDt;
      this.secAngle2 += this.secVel2 * safeDt;

      this.secondarySeg1.rotation.z = this.secAngle1;
      this.secondarySeg2.rotation.z = this.secAngle2 * 0.72;
      this.secondarySeg1.rotation.x = Math.abs(this.secAngle1) * 0.40;
    }
  }

  public dispose(): void {
    for (const m of this.styleMats) m.dispose();
    this.styleFace3D?.dispose();
    this.styleEmotes3D?.dispose();
    this.styleArmHoseL?.dispose();
    this.styleArmHoseR?.dispose();
    this.styleLegHoseL?.dispose();
    this.styleLegHoseR?.dispose();
    this.styleMittenL?.disposables.forEach((d) => d.dispose());
    this.styleMittenR?.disposables.forEach((d) => d.dispose());
    this.styleSneakerL?.disposables.forEach((d) => d.dispose());
    this.styleSneakerR?.disposables.forEach((d) => d.dispose());
    this.disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  }
}

// ============================================================================
// DETERMINISTIC SEAT-SEEDED APPEARANCE GENERATOR FOR THE 28 EXTRAS
// ============================================================================
export const DIVERSE_SKIN_PALETTE = [
  '#fbe0c8', // Fair warm porcelain
  '#f3c9a6', // Light peach
  '#eab68c', // Warm light tan
  '#dfa173', // Golden honey
  '#cc895a', // Sawo matang (warm medium brown)
  '#b37046', // Rich caramel brown
  '#935736', // Deep warm brown
  '#703f26', // Rich dark cocoa
] as const;
const SKIN_PALETTE = DIVERSE_SKIN_PALETTE;
const HAIR_PALETTE = ['#1c1917', '#292524', '#3f2e21', '#18181b', '#443222'];
const MALE_HAIRS: SchoolHairStyle[] = ['cepak', 'belah', 'poni', 'botak_tipis'];
const FEMALE_HAIRS: SchoolHairStyle[] = ['kuncir', 'bob', 'poni', 'belah'];
const BACKPACK_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0d9488', '#334155'];

function seatHash(seed: number): number {
  let x = (seed + 1) * 2654435761;
  x = ((x >>> 16) ^ x) * 0x45d9f3b;
  x = ((x >>> 16) ^ x) * 0x45d9f3b;
  x = (x >>> 16) ^ x;
  return (x >>> 0) / 4294967295;
}

export function createDeterministicExtraSpec(seatIndex: number): SchoolCharacterSpec {
  const h1 = seatHash(seatIndex * 7 + 1);
  const h2 = seatHash(seatIndex * 7 + 2);
  const h3 = seatHash(seatIndex * 7 + 3);
  const h4 = seatHash(seatIndex * 7 + 4);
  const h5 = seatHash(seatIndex * 7 + 5);
  const h6 = seatHash(seatIndex * 7 + 6);

  const isFemale = h1 > 0.48;
  const hijabVariant = 0; // Normal hair styles across extras (no white blob caps!)
  const glassesStyle = h4 > 0.78 ? (((Math.floor(h5 * 3) % 3) + 1) as 1 | 2 | 3) : 0;

  return {
    id: `extra_${seatIndex + 1}`,
    name: `Murid #${seatIndex + 1}`,
    role: isFemale ? 'student_female' : 'student_male',
    heightMeters: 1.60 * (0.94 + h2 * 0.12),
    widthScale: 0.92 + h3 * 0.16,
    headScale: 0.96 + h4 * 0.10,
    skinColor: SKIN_PALETTE[Math.floor(h5 * SKIN_PALETTE.length) % SKIN_PALETTE.length],
    hairColor: HAIR_PALETTE[Math.floor(h6 * HAIR_PALETTE.length) % HAIR_PALETTE.length],
    hairStyle: isFemale
      ? FEMALE_HAIRS[Math.floor(h6 * FEMALE_HAIRS.length) % FEMALE_HAIRS.length]
      : MALE_HAIRS[Math.floor(h6 * MALE_HAIRS.length) % MALE_HAIRS.length],
    hijabVariant,
    glassesStyle,
    hasOutline: false,
    backpackColor: BACKPACK_COLORS[seatIndex % BACKPACK_COLORS.length],
  };
}
