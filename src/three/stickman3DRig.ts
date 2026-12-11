import * as THREE from 'three';
import type { CharacterAppearance, HeadgearStyle, HeldPropId } from '../story/studioTypes';
import type { ScientistDrawState, ScientistExpression } from './toonCast';
import type {
  ActorClipItem,
  CharacterAnimOverride,
  MotionStyleId,
  StickmanStyleConfig,
  StickmanStylePresetId,
} from '../story/directorStore';
import {
  applyClipSequencerToPose,
  createRigMotionDebugSnapshot,
  createRigPoseBuffer,
  type RigMotionDebugSnapshot,
  SecondOrderSpringRigFilter,
  solveHeadAndSpineLookAt,
  solveTwoBoneArmIK,
  VelocityLocomotionTracker,
} from './animeAnimationEngine';
import { addScreenSpaceOutline, createToonGradient } from './shaders';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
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
import {
  buildHeartHeadbandGroup,
  buildPointedYellowShoeGroup,
  buildSpikyBlondeHairGroup,
  buildSuperpowerTimeOutfitGroup,
} from './superpowerTimeMeshBuilder';
import {
  buildHighPonytailHairGroup,
  buildLilacTeeSkirtOutfitGroup,
  buildSleekBlackShoeGroup,
} from './femaleStickmanMeshBuilder';
import {
  type ArticulatedArmSleeveRig,
  buildArticulatedArmSleeveRig,
  buildAthleticCropTorsoGroup,
  buildCasualJacketOutfitGroup,
  buildFlutedHipSkirtGroup,
  buildHipAthleticShortsGroup,
  buildStreetHoodieOutfitGroup,
  buildTailoredSuitOutfitGroup,
  OUTFIT_FIT_SPECS,
  type OutfitLayerTag,
  type OutfitMatRole,
  type RigidOutfitMaterials,
} from './rigidOutfitBuilders';
import type { FaceRendererMode } from './curvedAnimeFaceRig';
import {
  type ArcaneGrimoireRig,
  buildArcaneGrimoireRig,
  buildMagicWandRig,
  type MagicElementId,
  type MagicWandRig,
} from './magicWeaponsAndAssets';
import {
  type BangsPresetId,
  VerletHairRig,
  type VerletHairSculptParams,
  type VerletHairStyleId,
} from './verletHairSystem';
import type { BodyTypePreset, FaceTypeId } from '../story/characterPresetCatalog';
import {
  createLocomotionPoseOutput,
  evaluateGroundedLocomotion,
  type LocomotionParams,
  type LocomotionPoseOutput,
} from './locomotionEngine';
import {
  type BodyCapsuleCollider,
  type ClothFabricPresetId,
  type VerletClothGarmentId,
  VerletClothRig,
} from './verletClothSystem';
import {
  type CapsuleVolume,
  createCapsuleVolume,
  updateCapsuleAabb,
} from './collisionMath';
import {
  getSculptedLimbGeometry,
  getStylizedDeltoidGeometry,
  getStylizedEarGeometry,
  getStylizedHandGeometry,
  getStylizedHeadGeometry,
  getStylizedNeckGeometry,
  getStylizedPelvisGeometry,
} from './stylizedBodyGeometry';
import {
  buildSeamlessBodySpec,
  SeamlessSkinnedBodyRig,
} from './seamlessSkinnedBody';
import { SolidSculptedHairRig } from './solidSculptedHair';

const INK_COLOR = 0x16121e;
const INK_CSS = '#16121e';
const HEAD_RX = 0.26;
const HEAD_RY = 0.245;
const HEAD_RZ = 0.23;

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

let cachedToonGrad: THREE.DataTexture | null = null;
function getV2ToonGrad(): THREE.DataTexture {
  if (!cachedToonGrad) {
    cachedToonGrad = createToonGradient([115, 190, 255]);
  }
  return cachedToonGrad;
}

let cachedFaceAtlasTex: THREE.CanvasTexture | null = null;

/**
 * Generates a single 1024x1024 procedural Face Texture Atlas once at startup.
 * Upper 4x4 grid (rows 0..3): 16 Eye/Brow sets.
 * Lower 4x4 grid (rows 4..7): 16 Mouth/Viseme sets.
 * Swapping expressions updates UV coordinates only — zero GPU texture re-uploads.
 */
function getFaceAtlasTexture(): THREE.CanvasTexture {
  if (cachedFaceAtlasTex) return cachedFaceAtlasTex;

  const canvas = create2dCanvas(1024, 1152);
  const ctx = get2dContext(canvas) as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 1024, 1152);

  const cellW = 256;
  const cellH = 128;

  const strokeInk = (w = 8) => {
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const drawEyeCell = (col: number, row: number, variant: string) => {
    const cx = col * cellW + cellW * 0.5;
    const cy = row * cellH + cellH * 0.56;
    const spread = 48;
    ctx.save();
    ctx.translate(cx, cy);

    // Brows
    strokeInk(9);
    if (variant === 'focused' || variant === 'thinking' || variant === 'shifty_left' || variant === 'shifty_right') {
      const browTilt = variant === 'shifty_left' ? -6 : variant === 'shifty_right' ? 6 : 0;
      ctx.beginPath();
      ctx.moveTo(-spread - 24, -34 + browTilt);
      ctx.lineTo(-spread + 18, variant === 'thinking' ? -38 : -24);
      ctx.moveTo(spread - 18, -24);
      ctx.lineTo(spread + 24, -36 - browTilt);
      ctx.stroke();
    } else if (variant === 'hyped' || variant === 'strained' || variant === 'angry' || variant === 'bloodshot') {
      ctx.beginPath();
      ctx.moveTo(-spread - 24, -40);
      ctx.lineTo(-spread + 18, -20);
      ctx.moveTo(spread - 18, -20);
      ctx.lineTo(spread + 24, -40);
      ctx.stroke();
    } else if (variant === 'exhausted') {
      ctx.beginPath();
      ctx.moveTo(-spread - 22, -24);
      ctx.lineTo(-spread + 18, -36);
      ctx.moveTo(spread - 18, -36);
      ctx.lineTo(spread + 22, -24);
      ctx.stroke();
    } else if (variant === 'shocked' || variant === 'eureka') {
      ctx.beginPath();
      ctx.moveTo(-spread - 22, -42);
      ctx.quadraticCurveTo(-spread, -56, -spread + 20, -40);
      ctx.moveTo(spread - 20, -40);
      ctx.quadraticCurveTo(spread, -56, spread + 22, -42);
      ctx.stroke();
    } else if (variant !== 'dizzy' && variant !== 'blink') {
      ctx.beginPath();
      ctx.moveTo(-spread - 20, -34);
      ctx.quadraticCurveTo(-spread, -42, -spread + 18, -34);
      ctx.moveTo(spread - 18, -34);
      ctx.quadraticCurveTo(spread, -42, spread + 20, -34);
      ctx.stroke();
    }

    // Eyes
    if (variant === 'blink') {
      strokeInk(10);
      ctx.beginPath();
      ctx.moveTo(-spread - 20, 4);
      ctx.lineTo(-spread + 20, 4);
      ctx.moveTo(spread - 20, 4);
      ctx.lineTo(spread + 20, 4);
      ctx.stroke();
    } else if (variant === 'strained') {
      strokeInk(10);
      ctx.beginPath();
      ctx.moveTo(-spread - 18, -12);
      ctx.lineTo(-spread + 14, 4);
      ctx.lineTo(-spread - 18, 18);
      ctx.moveTo(spread + 18, -12);
      ctx.lineTo(spread - 14, 4);
      ctx.lineTo(spread + 18, 18);
      ctx.stroke();
    } else if (variant === 'dizzy') {
      strokeInk(9);
      for (const sx of [-spread, spread]) {
        ctx.beginPath();
        ctx.moveTo(sx - 18, -16);
        ctx.lineTo(sx + 18, 16);
        ctx.moveTo(sx + 18, -16);
        ctx.lineTo(sx - 18, 16);
        ctx.stroke();
      }
    } else if (variant === 'happy' || variant === 'proud') {
      strokeInk(10);
      for (const sx of [-spread, spread]) {
        ctx.beginPath();
        ctx.ellipse(sx, 10, 19, 18, 0, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    } else if (variant === 'wink') {
      ctx.fillStyle = INK_CSS;
      ctx.beginPath();
      ctx.ellipse(-spread, 4, 15, 21, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeInk(10);
      ctx.beginPath();
      ctx.ellipse(spread, 10, 19, 18, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (variant === 'exhausted') {
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 2, 22, 18, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx, 8, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 'smug') {
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 4, 20, 15, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx + 4, 8, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 'shocked' || variant === 'eureka' || variant === 'hyped' || variant === 'bloodshot') {
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 4, 26, 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (variant === 'bloodshot') {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(sx - 20, -6);
          ctx.lineTo(sx - 10, -2);
          ctx.lineTo(sx - 15, 7);
          ctx.moveTo(sx + 20, 5);
          ctx.lineTo(sx + 10, 2);
          ctx.stroke();
        }

        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx, 5, variant === 'hyped' ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 'shifty_left' || variant === 'shifty_right') {
      const pupilShift = variant === 'shifty_left' ? -11 : 11;
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 4, 22, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx + pupilShift, 4, 9.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // normal, focused, thinking, angry
      ctx.fillStyle = INK_CSS;
      const rx = variant === 'angry' ? 16 : 15;
      const ry = variant === 'angry' ? 17 : 21;
      for (const sx of [-spread, spread]) {
        ctx.beginPath();
        ctx.ellipse(sx, 4, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  const drawMouthCell = (col: number, row: number, variant: string) => {
    const cx = col * cellW + cellW * 0.5;
    const cy = row * cellH + cellH * 0.52;
    ctx.save();
    ctx.translate(cx, cy);
    strokeInk(8);

    if (variant === 'neutral') {
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.quadraticCurveTo(0, 8, 22, 0);
      ctx.stroke();
    } else if (variant === 'talk_small') {
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 16, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'talk_wide') {
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 24, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(0, 14, 13, 8, 0, 0, Math.PI);
      ctx.fill();
    } else if (variant === 'happy_smile') {
      ctx.beginPath();
      ctx.ellipse(0, -8, 26, 22, 0, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
    } else if (variant === 'smug_grin') {
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.quadraticCurveTo(6, 14, 28, -8);
      ctx.stroke();
    } else if (variant === 'proud_open' || variant === 'proud_talk') {
      const h = variant === 'proud_talk' ? 38 : 28;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-36, -8);
      ctx.quadraticCurveTo(0, h, 36, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'shocked_o' || variant === 'shocked_wide') {
      const ry = variant === 'shocked_wide' ? 30 : 23;
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 21, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'strained_grit') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-34, -12, 68, 24, 9);
      ctx.fill();
      ctx.stroke();
      strokeInk(5);
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(-12, -12);
      ctx.lineTo(-12, 12);
      ctx.moveTo(12, -12);
      ctx.lineTo(12, 12);
      ctx.stroke();
    } else if (variant === 'hyped_shout' || variant === 'hyped_wide') {
      const ry = variant === 'hyped_wide' ? 29 : 23;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(0, 4, 34, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-20, -14, 40, 10);
    } else if (variant === 'exhausted_pant' || variant === 'exhausted_wide') {
      const ry = variant === 'exhausted_wide' ? 24 : 18;
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 25, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(0, 15, 13, 10, 0, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'thinking_wave') {
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.quadraticCurveTo(-8, -4, 4, 4);
      ctx.quadraticCurveTo(14, 10, 24, 2);
      ctx.stroke();
    } else {
      // frown
      ctx.beginPath();
      ctx.moveTo(-22, 10);
      ctx.quadraticCurveTo(0, -6, 22, 10);
      ctx.stroke();
    }

    ctx.restore();
  };

  const eyeVariants = [
    ['normal', 'focused', 'thinking', 'happy'],
    ['proud', 'shocked', 'eureka', 'hyped'],
    ['strained', 'exhausted', 'blink', 'bloodshot'],
    ['dizzy', 'smug', 'angry', 'wink'],
    ['shifty_left', 'shifty_right', 'shifty_left', 'shifty_right'],
  ];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      drawEyeCell(c, r, eyeVariants[r][c]);
    }
  }

  const mouthVariants = [
    ['neutral', 'talk_small', 'talk_wide', 'happy_smile'],
    ['smug_grin', 'proud_open', 'proud_talk', 'shocked_o'],
    ['shocked_wide', 'strained_grit', 'hyped_shout', 'hyped_wide'],
    ['exhausted_pant', 'exhausted_wide', 'thinking_wave', 'frown'],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      drawMouthCell(c, r + 5, mouthVariants[r][c]);
    }
  }

  const tex = createCanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedFaceAtlasTex = tex;
  return tex;
}

function resolveEyeCell(
  expr: ScientistExpression,
  blink: boolean,
  pose?: ScientistDrawState['pose'],
  walkPhase = 0,
  eyeLookX?: number,
): [number, number] {
  if (blink) return [2, 2];
  if (typeof eyeLookX === 'number' && Math.abs(eyeLookX) > 0.22) {
    return eyeLookX < 0 ? [0, 4] : [1, 4];
  }
  if (pose === 'look_around') {
    return Math.sin(walkPhase * 2.1) < 0 ? [0, 4] : [1, 4];
  }
  switch (expr) {
    case 'focused':
      return [1, 0];
    case 'thinking':
      return [2, 0];
    case 'happy':
      return [3, 0];
    case 'proud':
      return [0, 1];
    case 'shocked':
      return [1, 1];
    case 'eureka':
      return [2, 1];
    case 'hyped':
      return [3, 1];
    case 'strained':
      return [0, 2];
    case 'exhausted':
      return [1, 2];
    default:
      return [0, 0];
  }
}

function resolveMouthCell(expr: ScientistExpression, talking: boolean): [number, number] {
  switch (expr) {
    case 'shocked':
      return talking ? [0, 7] : [3, 6];
    case 'strained':
      return [1, 7];
    case 'hyped':
      return talking ? [3, 7] : [2, 7];
    case 'exhausted':
      return talking ? [1, 8] : [0, 8];
    case 'eureka':
    case 'proud':
      return talking ? [2, 6] : [1, 6];
    case 'happy':
      return talking ? [1, 5] : [3, 5];
    case 'thinking':
      return talking ? [1, 5] : [2, 8];
    case 'focused':
    default:
      return talking ? [2, 5] : [0, 5];
  }
}

function createCurvedFacePlateGeometry(
  width: number,
  height: number,
  rx: number,
  ry: number,
  rz: number,
  yCenter: number,
  surfaceOffset = 0.011,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 8, 4);
  const pos = geom.getAttribute('position');
  const uv = geom.getAttribute('uv');
  const unitUv = new Float32Array(uv.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const yAbs = yCenter + ly;
    const ny = Math.max(-0.92, Math.min(0.92, yAbs / ry));
    const sliceScale = Math.sqrt(Math.max(0.18, 1 - ny * ny));
    const theta = (lx / (rx * sliceScale)) * 0.92;
    const xOut = Math.sin(theta) * (rx * sliceScale + surfaceOffset);
    const zOut = Math.cos(theta) * (rz * sliceScale + surfaceOffset);
    pos.setXYZ(i, xOut, yAbs, zOut);
    unitUv[i * 2] = uv.getX(i);
    unitUv[i * 2 + 1] = uv.getY(i);
  }
  geom.userData.unitUv = unitUv;
  geom.computeVertexNormals();
  return geom;
}

function applyAtlasCellUV(geom: THREE.BufferGeometry, col: number, row: number): void {
  const unitUv = geom.userData.unitUv as Float32Array | undefined;
  if (!unitUv) return;
  const uv = geom.getAttribute('uv');
  const rowSpan = 1 / 9;
  const padU = 0.004;
  const padV = 0.003;
  const u0 = col * 0.25 + padU;
  const u1 = (col + 1) * 0.25 - padU;
  const v1 = 1 - row * rowSpan - padV;
  const v0 = 1 - (row + 1) * rowSpan + padV;
  for (let i = 0; i < uv.count; i++) {
    const ux = unitUv[i * 2];
    const uy = unitUv[i * 2 + 1];
    uv.setXY(i, u0 + (u1 - u0) * ux, v0 + (v1 - v0) * uy);
  }
  uv.needsUpdate = true;
}

interface LimbRig {
  upperPivot: THREE.Group;
  lowerPivot: THREE.Group;
  endPivot: THREE.Group;
  upperMesh: THREE.Mesh;
  jointMesh: THREE.Mesh;
  lowerMesh: THREE.Mesh;
  endMesh: THREE.Mesh;
}

const _lHandScratch = new THREE.Vector3();
const _rHandScratch = new THREE.Vector3();
const _barMidScratch = new THREE.Vector3();
const _qLowerScratch = new THREE.Quaternion();
const _desiredEulerScratch = new THREE.Euler();
const _qDesiredScratch = new THREE.Quaternion();

export class Stickman3DRig {
  public readonly root: THREE.Group;
  private readonly hipPivot: THREE.Group;
  private readonly pelvisMesh: THREE.Mesh;
  private readonly torsoPivot: THREE.Group;
  private readonly neckPivot: THREE.Group;
  private readonly neckMesh: THREE.Mesh;
  private readonly headPivot: THREE.Group;
  private readonly headSocket: THREE.Group;
  private readonly headMesh: THREE.Mesh;
  private readonly leftEarMesh: THREE.Mesh;
  private readonly rightEarMesh: THREE.Mesh;
  private readonly leftShoulderCap: THREE.Mesh;
  private readonly rightShoulderCap: THREE.Mesh;

  private readonly eyesPlate: THREE.Mesh;
  private readonly mouthPlate: THREE.Mesh;
  private readonly glassesGroup: THREE.Group;
  private readonly mustacheGroup: THREE.Group;
  private readonly sweatGroup: THREE.Group;

  private readonly hairShortGroup: THREE.Group;
  private readonly hairPonytailGroup: THREE.Group;
  private readonly hairSpikyBlondeGroup: THREE.Group;
  private readonly hairHighPonytailGroup: THREE.Group;
  private readonly highPonytailPivot: THREE.Group;
  private readonly ponytailPivot: THREE.Group;
  private readonly headgearMap: Record<Exclude<HeadgearStyle, 'none'>, THREE.Group>;

  private readonly coatGroup: THREE.Group;
  private readonly gymCropGroup: THREE.Group;
  private readonly gymTankGroup: THREE.Group;
  private readonly hoodieGroup: THREE.Group;
  private readonly casualJacketGroup: THREE.Group;
  private readonly mayorSuitGroup: THREE.Group;
  private readonly superpowerTimeGroup: THREE.Group;
  private readonly lilacTeeSkirtGroup: THREE.Group;
  private readonly hipFlutedSkirtGroup: THREE.Group;
  private readonly hipAthleticShortsGroup: THREE.Group;
  private readonly leftArmSleeveRig: ArticulatedArmSleeveRig;
  private readonly rightArmSleeveRig: ArticulatedArmSleeveRig;
  private readonly collarIntactGroup: THREE.Group;
  private readonly collarBrokenGroup: THREE.Group;
  private readonly whistleGroup: THREE.Group;

  private readonly leftArm: LimbRig;
  private readonly rightArm: LimbRig;
  private readonly leftLeg: LimbRig;
  private readonly rightLeg: LimbRig;

  private readonly leftSneakerGroup: THREE.Group;
  private readonly rightSneakerGroup: THREE.Group;
  private readonly leftPointedShoeGroup: THREE.Group;
  private readonly rightPointedShoeGroup: THREE.Group;
  private readonly leftSleekShoeGroup: THREE.Group;
  private readonly rightSleekShoeGroup: THREE.Group;
  private readonly leftClassicShoe: THREE.Mesh;
  private readonly rightClassicShoe: THREE.Mesh;

  private readonly rightPropMap: Record<Exclude<HeldPropId, 'none'>, THREE.Group>;
  private readonly magicWandRig: MagicWandRig;
  private readonly grimoireRig: ArcaneGrimoireRig;
  private readonly floatingGrimoireMount: THREE.Group;
  private sodaCapMesh: THREE.Mesh | null = null;
  private sodaPourGroup: THREE.Group | null = null;
  private readonly leftDumbbellGroup: THREE.Group;
  private readonly twoHandBarbellGroup: THREE.Group;
  private readonly heavyBarbellExtraGroup: THREE.Group;
  private readonly megaBarbellExtraGroup: THREE.Group;
  private readonly benchSupportGroup: THREE.Group;

  // Dynamic materials updated cleanly on appearance change
  private readonly skinMat: THREE.MeshToonMaterial;
  private readonly hairMat: THREE.MeshToonMaterial;
  private readonly coatMat: THREE.MeshToonMaterial;
  private readonly coatShadeMat: THREE.MeshToonMaterial;
  private readonly vestMat: THREE.MeshToonMaterial;
  private readonly tieMat: THREE.MeshToonMaterial;
  private readonly hatMat: THREE.MeshToonMaterial;
  private readonly hatBandMat: THREE.MeshToonMaterial;
  private readonly inkLimbMat: THREE.MeshToonMaterial;
  private readonly whiteDetailMat: THREE.MeshToonMaterial;
  private readonly sneakerAccentMat: THREE.MeshToonMaterial;

  private readonly disposables: { dispose: () => void }[] = [];
  private appearance: CharacterAppearance;
  private lastAppKey = '';
  private lastEyeCellKey = '';
  private lastMouthCellKey = '';

  // Lazy Plan A–E Style Preset add-ons (zero overhead in Classic mode)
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
  private readonly armLowerSpan = 0.155 + 0.036 * 1.4;

  // V2 Verlet sculpted hair rig (lazy-built & hot-swapped on style/bangs/seed/headband change)
  private verletHair: VerletHairRig | null = null;
  private activeVerletHairKey = '';
  private lastVerletColorKey = '';

  // Opt-in Core Lab engines: Single-Mesh Seamless SkinnedMesh Body & Solid Sculpted Hair Shell
  private leftHipCapMesh: THREE.Mesh | null = null;
  private rightHipCapMesh: THREE.Mesh | null = null;
  private seamlessBody: SeamlessSkinnedBodyRig | null = null;
  private activeSeamlessBodyKey = '';
  private seamlessActiveLastFrame = false;
  private solidHair: SolidSculptedHairRig | null = null;
  private activeSolidHairKey = '';
  private lastSolidHairColorKey = '';

  // Zero-GC SoA Verlet cloth rig + pre-allocated 9-capsule dynamic body collider pool
  private verletCloth: VerletClothRig | null = null;
  private activeVerletClothKey = '';
  private lastVerletClothColorKey = '';
  private lastVerletClothFabric: ClothFabricPresetId = 'cotton';
  private readonly _capA = new THREE.Vector3();
  private readonly _capB = new THREE.Vector3();
  private readonly _clothCapsules: BodyCapsuleCollider[] = Array.from({ length: 9 }, () => ({
    p0x: 0,
    p0y: 0,
    p0z: 0,
    p1x: 0,
    p1y: 0,
    p1z: 0,
    radius: 0.1,
  }));

  // Smooth spring-blended pose & follow-through state (eliminates hard pose snapping!)
  private smoothPoseInitialized = false;
  // Core Anime Animation Engine state (Second-Order Springs, Velocity Zero-Slide Locomotion, IK Telemetry)
  private readonly animeSpringFilter = new SecondOrderSpringRigFilter();
  private readonly velocityTracker = new VelocityLocomotionTracker();
  private readonly _poseTarget = createRigPoseBuffer();
  private readonly _poseFiltered = createRigPoseBuffer();
  private readonly _tmpRootWorld = new THREE.Vector3();
  private readonly _tmpWorldQuat = new THREE.Quaternion();
  private readonly _tmpWorldEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly _tmpWorldScale = new THREE.Vector3(1, 1, 1);
  private readonly _tmpBicepA = new THREE.Vector3();
  private readonly _tmpBicepB = new THREE.Vector3();
  private readonly motionDebugSnapshot: RigMotionDebugSnapshot = createRigMotionDebugSnapshot('actor');
  private readonly smoothHipPos = new THREE.Vector3(0, 0.56, 0);
  private readonly smoothJoints: Record<string, THREE.Vector3> = {
    hipRot: new THREE.Vector3(),
    torsoRot: new THREE.Vector3(),
    headRot: new THREE.Vector3(),
    lArmUp: new THREE.Vector3(),
    lArmLow: new THREE.Vector3(),
    rArmUp: new THREE.Vector3(),
    rArmLow: new THREE.Vector3(),
    lLegUp: new THREE.Vector3(),
    lLegLow: new THREE.Vector3(),
    lLegEnd: new THREE.Vector3(),
    rLegUp: new THREE.Vector3(),
    rLegLow: new THREE.Vector3(),
    rLegEnd: new THREE.Vector3(),
  };
  private readonly _locomotionOut: LocomotionPoseOutput = createLocomotionPoseOutput();

  // Interactive Head-Whip & Hop impulse timers (for testing Verlet hair lag & squash-stretch!)
  private headWhipClock = 99;
  private headWhipDir = 1;
  private hopClock = 99;

  constructor(appearance?: CharacterAppearance) {
    this.appearance = appearance ?? DEFAULT_APPEARANCE;
    const grad = getV2ToonGrad();

    const makeToon = (color: THREE.ColorRepresentation, extra?: Partial<THREE.MeshToonMaterialParameters>) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });
      this.disposables.push(m);
      return m;
    };

    this.skinMat = makeToon(this.appearance.skinColor);
    this.hairMat = makeToon(this.appearance.hairColor);
    this.coatMat = makeToon(this.appearance.coatColor);
    this.coatShadeMat = makeToon(this.appearance.coatShadeColor);
    this.vestMat = makeToon(this.appearance.vestColor);
    this.tieMat = makeToon(this.appearance.tieColor);
    this.hatMat = makeToon(this.appearance.hatColor);
    this.hatBandMat = makeToon(this.appearance.hatBandColor);
    this.inkLimbMat = makeToon(INK_COLOR);
    this.whiteDetailMat = makeToon('#f8fafc');
    this.sneakerAccentMat = makeToon(this.appearance.coatColor);

    this.root = new THREE.Group();
    this.root.userData.v2RigRef = this;
    this.hipPivot = new THREE.Group();
    this.hipPivot.position.set(0, 0.56, 0);
    this.root.add(this.hipPivot);

    this.torsoPivot = new THREE.Group();
    this.hipPivot.add(this.torsoPivot);

    // Sculpted anatomical pelvis / hip block bridging waist to thigh sockets
    this.pelvisMesh = new THREE.Mesh(getStylizedPelvisGeometry(), this.inkLimbMat);
    this.pelvisMesh.position.set(0, 0.015, 0);
    this.pelvisMesh.castShadow = true;
    this.pelvisMesh.receiveShadow = true;
    this.hipPivot.add(this.pelvisMesh);

    // ========================
    // 1. OUTFIT VARIANTS (Sculpted rounded capsules, no flat sharp-top tubes!)
    // ========================
    this.coatGroup = new THREE.Group();
    const coatMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.155, 0.24, 8, 18),
      this.coatMat,
    );
    coatMesh.scale.set(1.04, 1.0, 0.86);
    coatMesh.position.y = 0.25;
    coatMesh.castShadow = true;
    coatMesh.receiveShadow = true;
    coatMesh.userData.outfitMatRole = 'primary';
    coatMesh.userData.outfitLayer = 'outer_shell';
    addScreenSpaceOutline(coatMesh, 2.4, INK_COLOR);
    this.coatGroup.add(coatMesh);

    const vestGeom = new THREE.ConeGeometry(0.084, 0.22, 3);
    vestGeom.rotateX(Math.PI);
    const vestMesh = new THREE.Mesh(vestGeom, this.vestMat);
    vestMesh.scale.set(1, 1, 0.22);
    vestMesh.position.set(0, 0.34, 0.132);
    vestMesh.userData.outfitMatRole = 'inner';
    addScreenSpaceOutline(vestMesh, 1.8, INK_COLOR);
    this.coatGroup.add(vestMesh);

    const bowL = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.052, 3), this.tieMat);
    bowL.rotation.z = -Math.PI / 2;
    bowL.scale.set(1, 1, 0.3);
    bowL.position.set(-0.028, 0.425, 0.148);
    bowL.userData.outfitMatRole = 'accent';
    const bowR = bowL.clone();
    bowR.rotation.z = Math.PI / 2;
    bowR.position.set(0.028, 0.425, 0.148);
    bowR.userData.outfitMatRole = 'accent';
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), this.tieMat);
    bowKnot.position.set(0, 0.425, 0.154);
    bowKnot.userData.outfitMatRole = 'accent';
    bowKnot.userData.counterScaleEmblem = true;
    this.coatGroup.add(bowL, bowR, bowKnot);

    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.062, 0.018), this.whiteDetailMat);
    pocket.position.set(0.068, 0.31, 0.142);
    pocket.userData.outfitMatRole = 'trim';
    const penMat = makeToon('#0ea5e9');
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.042, 8), penMat);
    pen.position.set(0.068, 0.352, 0.145);
    this.coatGroup.add(pocket, pen);
    this.torsoPivot.add(this.coatGroup);

    const rigidOutfitMats: RigidOutfitMaterials = {
      primary: this.coatMat,
      shade: this.coatShadeMat,
      inner: this.vestMat,
      accent: this.tieMat,
      trim: this.whiteDetailMat,
      skin: this.skinMat,
    };

    // Overhauled Athletic Sport Crop Top (shorts are anchored directly to hipPivot!)
    this.gymCropGroup = buildAthleticCropTorsoGroup(rigidOutfitMats, this.disposables);
    this.torsoPivot.add(this.gymCropGroup);

    // Gym Sleeveless Tank + Trunks
    this.gymTankGroup = new THREE.Group();
    const trunks = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.138, 0.05, 8, 16),
      this.vestMat,
    );
    trunks.userData.outfitMatRole = 'inner';
    trunks.scale.set(1.04, 1.0, 0.88);
    trunks.position.y = 0.02;
    trunks.castShadow = true;
    addScreenSpaceOutline(trunks, 2.2, INK_COLOR);
    this.gymTankGroup.add(trunks);

    const tankBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.142, 0.21, 8, 18),
      this.coatMat,
    );
    tankBody.userData.outfitMatRole = 'primary';
    tankBody.scale.set(1.06, 1.0, 0.86);
    tankBody.position.y = 0.27;
    tankBody.castShadow = true;
    addScreenSpaceOutline(tankBody, 2.3, INK_COLOR);
    this.gymTankGroup.add(tankBody);
    this.torsoPivot.add(this.gymTankGroup);

    // Overhauled Street Hoodie (sculpted torso, ribbed hem, curved pouch, draped back hood)
    this.hoodieGroup = buildStreetHoodieOutfitGroup(rigidOutfitMats, this.disposables);
    this.torsoPivot.add(this.hoodieGroup);

    // Overhauled Casual Jacket (inner fitted tee + unified open-front bomber jacket shell)
    this.casualJacketGroup = buildCasualJacketOutfitGroup(rigidOutfitMats, this.disposables);
    this.torsoPivot.add(this.casualJacketGroup);

    // Overhauled Tailored Suit (Mayor sash removed! White dress shirt, tie, unified open-front blazer)
    this.mayorSuitGroup = buildTailoredSuitOutfitGroup(rigidOutfitMats, this.disposables);
    this.torsoPivot.add(this.mayorSuitGroup);

    // Overhauled Open Box Jacket (unified single-shell open jacket, zero internal box seams + counter-scaled heart buckle)
    this.superpowerTimeGroup = buildSuperpowerTimeOutfitGroup(
      this.coatMat,
      this.vestMat,
      this.tieMat,
      this.disposables,
    );
    this.superpowerTimeGroup.visible = false;
    this.torsoPivot.add(this.superpowerTimeGroup);

    // Female Stickman (Lilac): Sculpted crew-neck tee (skirt is anchored to hipPivot!)
    this.lilacTeeSkirtGroup = buildLilacTeeSkirtOutfitGroup(
      this.coatMat,
      this.vestMat,
      this.skinMat,
      this.disposables,
    );
    this.lilacTeeSkirtGroup.visible = false;
    this.torsoPivot.add(this.lilacTeeSkirtGroup);

    // Hip-anchored lower garments (14-pleat sinusoidal fluted skirt + athletic shorts) — move cleanly with legs!
    this.hipFlutedSkirtGroup = buildFlutedHipSkirtGroup(rigidOutfitMats, this.disposables);
    this.hipFlutedSkirtGroup.visible = false;
    this.hipPivot.add(this.hipFlutedSkirtGroup);

    this.hipAthleticShortsGroup = buildHipAthleticShortsGroup(rigidOutfitMats, this.disposables);
    this.hipAthleticShortsGroup.visible = false;
    this.hipPivot.add(this.hipAthleticShortsGroup);

    // ========================
    // 2. NECK & VOLUMETRIC 3D HEAD + FLUSH FACE ATLAS + 2.5D LAYERS
    // ========================
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 0.45, 0);
    this.torsoPivot.add(this.neckPivot);

    this.neckMesh = new THREE.Mesh(
      getStylizedNeckGeometry(),
      this.inkLimbMat,
    );
    this.neckMesh.position.y = 0.095;
    this.neckMesh.castShadow = true;
    this.neckPivot.add(this.neckMesh);

    // Iron Shock Collars ("Kerah Besi di Leher") — chunky steel ring seated snugly around neck below chin
    const ironCollarMat = makeToon('#475569');
    const collarCyanBeacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.45, 2.0) });
    const collarSparkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 1.45, 0.25) });
    this.disposables.push(collarCyanBeacon, collarSparkMat);

    this.collarIntactGroup = new THREE.Group();
    this.collarIntactGroup.position.set(0, 0.044, 0);
    const intactRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.112, 0.028, 12, 26),
      ironCollarMat,
    );
    intactRing.rotation.x = Math.PI / 2;
    addScreenSpaceOutline(intactRing, 2.1, INK_COLOR);
    const intactNode = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.03), collarCyanBeacon);
    intactNode.position.set(0, 0, 0.118);
    addScreenSpaceOutline(intactNode, 1.8, INK_COLOR);
    for (const ang of [-Math.PI * 0.4, Math.PI * 0.4, Math.PI]) {
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), this.coatShadeMat);
      rivet.position.set(Math.sin(ang) * 0.118, 0, Math.cos(ang) * 0.118);
      this.collarIntactGroup.add(rivet);
    }
    this.collarIntactGroup.add(intactRing, intactNode);
    this.collarIntactGroup.visible = false;
    this.neckPivot.add(this.collarIntactGroup);

    this.collarBrokenGroup = new THREE.Group();
    this.collarBrokenGroup.position.set(0, 0.044, 0);
    this.collarBrokenGroup.rotation.z = -0.16;
    const brokenArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.116, 0.028, 12, 20, Math.PI * 1.45),
      ironCollarMat,
    );
    brokenArc.rotation.x = Math.PI / 2;
    brokenArc.rotation.z = 0.55;
    addScreenSpaceOutline(brokenArc, 2.1, INK_COLOR);
    const burntBox = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.03), this.inkLimbMat);
    burntBox.position.set(0.084, -0.006, 0.086);
    const sparkProng = new THREE.Mesh(new THREE.ConeGeometry(0.019, 0.068, 5), collarSparkMat);
    sparkProng.position.set(-0.072, 0.018, 0.092);
    sparkProng.rotation.z = 0.65;
    this.collarBrokenGroup.add(brokenArc, burntBox, sparkProng);
    this.collarBrokenGroup.visible = false;
    this.neckPivot.add(this.collarBrokenGroup);

    // Personal Trainer Neck Lanyard & Silver Whistle
    this.whistleGroup = new THREE.Group();
    const lanyardMat = makeToon('#0f172a');
    const whistleSilverMat = makeToon('#e2e8f0');
    const lanyardLoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.118, 0.011, 8, 22),
      lanyardMat,
    );
    lanyardLoop.rotation.x = Math.PI / 2 + 0.55;
    lanyardLoop.position.set(0, -0.02, 0.045);
    const whistleBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.042, 12),
      whistleSilverMat,
    );
    whistleBody.rotation.z = Math.PI / 2;
    whistleBody.position.set(0, -0.105, 0.148);
    addScreenSpaceOutline(whistleBody, 1.8, INK_COLOR);
    const whistleMouth = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.016, 0.042),
      whistleSilverMat,
    );
    whistleMouth.position.set(0, -0.092, 0.168);
    addScreenSpaceOutline(whistleMouth, 1.6, INK_COLOR);
    this.whistleGroup.add(lanyardLoop, whistleBody, whistleMouth);
    this.whistleGroup.visible = false;
    this.neckPivot.add(this.whistleGroup);

    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.242, 0);
    this.neckPivot.add(this.headPivot);

    // Explicit Head Socket parented to headPivot for all hair & headgear attachments
    this.headSocket = new THREE.Group();
    this.headPivot.add(this.headSocket);

    const headRx = HEAD_RX;
    const headRy = HEAD_RY;
    const headRz = HEAD_RZ;

    this.headMesh = new THREE.Mesh(getStylizedHeadGeometry(), this.skinMat);
    this.headMesh.scale.set(headRx, headRy, headRz);
    this.headMesh.castShadow = true;
    this.headMesh.receiveShadow = true;
    addScreenSpaceOutline(this.headMesh, 2.5, INK_COLOR);
    this.headPivot.add(this.headMesh);

    // Sculpted stylized ears matching turnaround sheets (tucked cleanly so hair never clips!)
    this.leftEarMesh = new THREE.Mesh(getStylizedEarGeometry(-1), this.skinMat);
    this.leftEarMesh.position.set(-headRx * 0.915, -0.028, -0.022);
    this.leftEarMesh.castShadow = true;
    addScreenSpaceOutline(this.leftEarMesh, 1.75, INK_COLOR);
    this.rightEarMesh = new THREE.Mesh(getStylizedEarGeometry(1), this.skinMat);
    this.rightEarMesh.position.set(headRx * 0.915, -0.028, -0.022);
    this.rightEarMesh.castShadow = true;
    addScreenSpaceOutline(this.rightEarMesh, 1.75, INK_COLOR);
    this.headPivot.add(this.leftEarMesh, this.rightEarMesh);

    const atlasTex = getFaceAtlasTexture();
    const faceMat = new THREE.MeshBasicMaterial({
      map: atlasTex,
      transparent: true,
      alphaTest: 0.3,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.disposables.push(faceMat);

    const eyesGeom = createCurvedFacePlateGeometry(0.35, 0.155, headRx, headRy, headRz, 0.018);
    this.eyesPlate = new THREE.Mesh(eyesGeom, faceMat);
    this.headPivot.add(this.eyesPlate);

    const mouthGeom = createCurvedFacePlateGeometry(0.24, 0.125, headRx, headRy, headRz, -0.092);
    this.mouthPlate = new THREE.Mesh(mouthGeom, faceMat);
    this.headPivot.add(this.mouthPlate);

    // 3D Round Glasses
    this.glassesGroup = new THREE.Group();
    this.glassesGroup.position.set(0, 0.018, headRz + 0.015);
    const lensMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.disposables.push(lensMat);
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.058, 0.011, 8, 20),
        this.inkLimbMat,
      );
      rim.position.set(side * 0.072, 0, 0);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.054, 18), lensMat);
      lens.position.set(side * 0.072, 0, -0.002);
      this.glassesGroup.add(rim, lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.014, 0.012), this.inkLimbMat);
    this.glassesGroup.add(bridge);
    this.headPivot.add(this.glassesGroup);

    // 2.5D Sculpted Mustache
    this.mustacheGroup = new THREE.Group();
    this.mustacheGroup.position.set(0, -0.048, headRz + 0.014);
    for (const side of [-1, 1]) {
      const stacheWing = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.022, 0.055, 5, 10),
        this.hairMat,
      );
      stacheWing.rotation.z = side * 1.25;
      stacheWing.position.set(side * 0.038, -0.004, 0);
      addScreenSpaceOutline(stacheWing, 1.8, INK_COLOR);
      this.mustacheGroup.add(stacheWing);
    }
    this.headPivot.add(this.mustacheGroup);

    // 2.5D Sweat Drop Accent
    this.sweatGroup = new THREE.Group();
    this.sweatGroup.position.set(0.24, 0.1, 0.11);
    const sweatMat = makeToon('#67e8f9');
    const sweatCone = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.065, 10), sweatMat);
    addScreenSpaceOutline(sweatCone, 1.8, INK_COLOR);
    this.sweatGroup.add(sweatCone);
    this.sweatGroup.visible = false;
    this.sweatGroup.userData.isNonSolid = true;
    this.sweatGroup.userData.isVfx = true;
    this.headPivot.add(this.sweatGroup);

    // Hair: Short Tuft (clean crown accent, well above brow line!)
    this.hairShortGroup = new THREE.Group();
    this.hairShortGroup.userData.isNonSolid = true;
    this.hairShortGroup.userData.isHair = true;
    const tuftConfigs: [number, number, number, number][] = [
      [-0.07, 0.215, 0.02, 0.095],
      [0.02, 0.235, 0.0, 0.105],
      [0.10, 0.205, 0.01, 0.085],
      [-0.01, 0.185, -0.12, 0.135],
    ];
    tuftConfigs.forEach(([x, y, z, r]) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), this.hairMat);
      s.position.set(x, y, z);
      s.scale.set(1.12, 0.82, 0.96);
      s.castShadow = true;
      addScreenSpaceOutline(s, 2.2, INK_COLOR);
      this.hairShortGroup.add(s);
    });
    this.headSocket.add(this.hairShortGroup);

    // Hair: Sleek High Crown Cap + Swinging Ponytail (clean silhouette, zero side locks!)
    this.hairPonytailGroup = new THREE.Group();
    this.hairPonytailGroup.userData.isNonSolid = true;
    this.hairPonytailGroup.userData.isHair = true;
    const hairDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.44),
      this.hairMat,
    );
    hairDome.scale.set(headRx + 0.011, headRy + 0.011, headRz + 0.011);
    hairDome.rotation.x = -0.28;
    hairDome.castShadow = true;
    addScreenSpaceOutline(hairDome, 2.3, INK_COLOR);
    this.hairPonytailGroup.add(hairDome);

    this.ponytailPivot = new THREE.Group();
    this.ponytailPivot.position.set(0, 0.05, -0.225);
    const scrunchie = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.018, 8, 16),
      this.hatBandMat,
    );
    addScreenSpaceOutline(scrunchie, 1.8, INK_COLOR);
    this.ponytailPivot.add(scrunchie);

    const tailUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.054, 0.15, 6, 12),
      this.hairMat,
    );
    tailUpper.position.set(0, -0.11, -0.055);
    tailUpper.rotation.x = -0.32;
    tailUpper.castShadow = true;
    addScreenSpaceOutline(tailUpper, 2.2, INK_COLOR);

    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.21, 12), this.hairMat);
    tailTip.rotation.x = Math.PI - 0.12;
    tailTip.position.set(0, -0.29, -0.09);
    tailTip.castShadow = true;
    addScreenSpaceOutline(tailTip, 2.2, INK_COLOR);

    this.ponytailPivot.add(tailUpper, tailTip);
    this.hairPonytailGroup.add(this.ponytailPivot);
    this.headSocket.add(this.hairPonytailGroup);

    // Hair: Spiky Swept-Back Blonde Anime Hair (MC Superpower Time)
    this.hairSpikyBlondeGroup = buildSpikyBlondeHairGroup(
      headRx,
      headRy,
      headRz,
      this.hairMat,
      this.disposables,
    );
    this.hairSpikyBlondeGroup.visible = false;
    this.hairSpikyBlondeGroup.userData.isNonSolid = true;
    this.hairSpikyBlondeGroup.userData.isHair = true;
    this.headSocket.add(this.hairSpikyBlondeGroup);

    // Hair: High Curved Brown Ponytail + Ruffled Burgundy Scrunchie + Parted Bangs + Cheek Locks
    const builtHighPonytail = buildHighPonytailHairGroup(
      headRx,
      headRy,
      headRz,
      this.hairMat,
      this.tieMat,
      this.disposables,
    );
    this.hairHighPonytailGroup = builtHighPonytail.group;
    this.hairHighPonytailGroup.userData.isNonSolid = true;
    this.hairHighPonytailGroup.userData.isHair = true;
    this.highPonytailPivot = builtHighPonytail.tailPivot;
    this.hairHighPonytailGroup.visible = false;
    this.headSocket.add(this.hairHighPonytailGroup);

    // 3D Headgear Socket (strictly parented inside headSocket so hats never clip or detach)
    this.headgearMap = this.buildHeadgearGroups();
    Object.values(this.headgearMap).forEach((g) => {
      g.visible = false;
      this.headSocket.add(g);
    });

    // ========================
    // 3. ARTICULATED 3D CAPSULE LIMBS & TUCKED SHOULDER/HIP SOCKETS
    // ========================
    this.leftArm = this.buildLimb(0.038, 0.155, 0.04, 0.036, 0.155, 0.052, this.skinMat, true, -1);
    this.rightArm = this.buildLimb(0.038, 0.155, 0.04, 0.036, 0.155, 0.052, this.skinMat, true, 1);
    this.leftArm.upperPivot.position.set(-0.205, 0.415, 0);
    this.rightArm.upperPivot.position.set(0.205, 0.415, 0);
    this.leftShoulderCap = new THREE.Mesh(getStylizedDeltoidGeometry(-1), this.inkLimbMat);
    this.leftShoulderCap.castShadow = true;
    this.leftArm.upperPivot.add(this.leftShoulderCap);
    this.rightShoulderCap = new THREE.Mesh(getStylizedDeltoidGeometry(1), this.inkLimbMat);
    this.rightShoulderCap.castShadow = true;
    this.rightArm.upperPivot.add(this.rightShoulderCap);

    // Contract 6: Unified Arm-Scaled Articulated Sleeves (bound to upperPivot + lowerPivot for every outfit!)
    this.leftArmSleeveRig = buildArticulatedArmSleeveRig(-1, rigidOutfitMats, this.disposables);
    this.rightArmSleeveRig = buildArticulatedArmSleeveRig(1, rigidOutfitMats, this.disposables);
    this.leftArm.upperPivot.add(this.leftArmSleeveRig.upperGroup);
    this.leftArm.lowerPivot.add(this.leftArmSleeveRig.lowerGroup);
    this.rightArm.upperPivot.add(this.rightArmSleeveRig.upperGroup);
    this.rightArm.lowerPivot.add(this.rightArmSleeveRig.lowerGroup);

    this.torsoPivot.add(this.leftArm.upperPivot, this.rightArm.upperPivot);

    this.leftLeg = this.buildLimb(0.043, 0.215, 0.045, 0.041, 0.215, 0.042, this.inkLimbMat, false, -1);
    this.rightLeg = this.buildLimb(0.043, 0.215, 0.045, 0.041, 0.215, 0.042, this.inkLimbMat, false, 1);
    this.leftLeg.upperPivot.position.set(-0.095, 0, 0);
    this.rightLeg.upperPivot.position.set(0.095, 0, 0);
    const leftHipCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), this.inkLimbMat);
    leftHipCap.castShadow = true;
    this.leftLeg.upperPivot.add(leftHipCap);
    this.leftHipCapMesh = leftHipCap;

    const rightHipCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), this.inkLimbMat);
    rightHipCap.castShadow = true;
    this.rightLeg.upperPivot.add(rightHipCap);
    this.rightHipCapMesh = rightHipCap;
    this.hipPivot.add(this.leftLeg.upperPivot, this.rightLeg.upperPivot);

    // Shoes (Classic Capsules vs Athletic Sneakers vs Pointed Yellow vs Sleek Black Flats)
    this.leftClassicShoe = this.leftLeg.endMesh;
    this.rightClassicShoe = this.rightLeg.endMesh;
    this.leftClassicShoe.scale.set(1.0, 0.72, 1.9);
    this.leftClassicShoe.position.set(0, 0.015, 0.038);
    this.rightClassicShoe.scale.set(1.0, 0.72, 1.9);
    this.rightClassicShoe.position.set(0, 0.015, 0.038);

    this.leftSneakerGroup = this.buildSneakerGroup();
    this.rightSneakerGroup = this.buildSneakerGroup();
    this.leftLeg.endPivot.add(this.leftSneakerGroup);
    this.rightLeg.endPivot.add(this.rightSneakerGroup);

    // Pointed Yellow Shoes (MC Superpower Time iconic upturned triangular shoes)
    this.leftPointedShoeGroup = buildPointedYellowShoeGroup(this.coatMat, this.disposables);
    this.rightPointedShoeGroup = buildPointedYellowShoeGroup(this.coatMat, this.disposables);
    this.leftPointedShoeGroup.visible = false;
    this.rightPointedShoeGroup.visible = false;
    this.leftLeg.endPivot.add(this.leftPointedShoeGroup);
    this.rightLeg.endPivot.add(this.rightPointedShoeGroup);

    // Sleek Black Flat Shoes (Female Stickman lilac tee & skirt turnaround)
    this.leftSleekShoeGroup = buildSleekBlackShoeGroup(this.inkLimbMat, this.disposables);
    this.rightSleekShoeGroup = buildSleekBlackShoeGroup(this.inkLimbMat, this.disposables);
    this.leftSleekShoeGroup.visible = false;
    this.rightSleekShoeGroup.visible = false;
    this.leftLeg.endPivot.add(this.leftSleekShoeGroup);
    this.rightLeg.endPivot.add(this.rightSleekShoeGroup);

    // ========================
    // 4. HAND-SOCKETED 3D PROPS & MAGIC WEAPONS
    // ========================
    this.magicWandRig = buildMagicWandRig(getV2ToonGrad(), 'lightning', 0.92);
    this.magicWandRig.group.position.set(0, 0.04, 0.03);
    this.magicWandRig.group.rotation.set(0.32, 0, 0);
    this.disposables.push(...this.magicWandRig.disposables);

    this.grimoireRig = buildArcaneGrimoireRig(getV2ToonGrad(), 'fire', 0.92);
    this.disposables.push(...this.grimoireRig.disposables);
    this.floatingGrimoireMount = new THREE.Group();
    this.floatingGrimoireMount.position.set(-0.27, 0.28, 0.34);
    this.floatingGrimoireMount.rotation.set(0.36, 0.28, -0.06);
    this.floatingGrimoireMount.add(this.grimoireRig.group);
    this.floatingGrimoireMount.visible = false;
    this.torsoPivot.add(this.floatingGrimoireMount);

    this.rightPropMap = this.buildPropGroups();
    Object.values(this.rightPropMap).forEach((g) => {
      g.visible = false;
      this.rightArm.endPivot.add(g);
    });
    this.leftDumbbellGroup = this.buildDumbbellMesh();
    this.leftDumbbellGroup.visible = false;
    this.leftArm.endPivot.add(this.leftDumbbellGroup);

    const builtBarbell = this.buildBarbellMesh();
    this.twoHandBarbellGroup = builtBarbell.group;
    this.heavyBarbellExtraGroup = builtBarbell.heavyExtra;
    this.megaBarbellExtraGroup = builtBarbell.megaExtra;
    this.twoHandBarbellGroup.visible = false;
    this.root.add(this.twoHandBarbellGroup);

    this.benchSupportGroup = this.buildBenchSupportGroup();
    this.benchSupportGroup.visible = false;
    this.root.add(this.benchSupportGroup);

    this.syncAppearance();
  }

  private buildLimb(
    upperR: number,
    upperLen: number,
    jointR: number,
    lowerR: number,
    lowerLen: number,
    endR: number,
    endMat: THREE.Material,
    isArm: boolean,
    side: -1 | 1,
  ): LimbRig {
    const segSpan1 = upperLen + upperR * 1.4;
    const segSpan2 = lowerLen + lowerR * 1.4;

    const upperPivot = new THREE.Group();
    const upperMesh = new THREE.Mesh(
      getSculptedLimbGeometry(isArm ? 'upper_arm' : 'thigh', upperR, upperLen),
      this.inkLimbMat,
    );
    upperMesh.position.y = -segSpan1 * 0.5;
    upperMesh.castShadow = true;
    upperPivot.add(upperMesh);

    const lowerPivot = new THREE.Group();
    lowerPivot.position.y = -segSpan1;
    upperPivot.add(lowerPivot);

    const jointMesh = new THREE.Mesh(new THREE.SphereGeometry(jointR, 10, 8), this.inkLimbMat);
    jointMesh.castShadow = true;
    lowerPivot.add(jointMesh);

    const lowerMesh = new THREE.Mesh(
      getSculptedLimbGeometry(isArm ? 'forearm' : 'calf', lowerR, lowerLen),
      this.inkLimbMat,
    );
    lowerMesh.position.y = -segSpan2 * 0.5;
    lowerMesh.castShadow = true;
    lowerPivot.add(lowerMesh);

    const endPivot = new THREE.Group();
    endPivot.position.y = -segSpan2;
    lowerPivot.add(endPivot);

    const endMesh = new THREE.Mesh(
      isArm ? getStylizedHandGeometry(side, endR) : new THREE.SphereGeometry(endR, 12, 10),
      isArm ? endMat : this.inkLimbMat,
    );
    endMesh.castShadow = true;
    if (isArm) {
      addScreenSpaceOutline(endMesh, 2.0, INK_COLOR);
    }
    endPivot.add(endMesh);

    return {
      upperPivot,
      lowerPivot,
      endPivot,
      upperMesh,
      jointMesh,
      lowerMesh,
      endMesh,
    };
  }

  private buildSneakerGroup(): THREE.Group {
    const g = new THREE.Group();
    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.044, 0.08, 6, 10),
      this.whiteDetailMat,
    );
    upper.rotation.x = Math.PI / 2;
    upper.position.set(0, 0.036, 0.036);
    upper.castShadow = true;
    addScreenSpaceOutline(upper, 2.0, INK_COLOR);

    const sole = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.028, 0.175),
      this.sneakerAccentMat,
    );
    sole.position.set(0, 0.012, 0.036);
    sole.castShadow = true;
    addScreenSpaceOutline(sole, 1.8, INK_COLOR);

    const heel = new THREE.Mesh(
      new THREE.BoxGeometry(0.092, 0.056, 0.055),
      this.sneakerAccentMat,
    );
    heel.position.set(0, 0.038, -0.025);
    addScreenSpaceOutline(heel, 1.8, INK_COLOR);

    g.add(upper, sole, heel);
    return g;
  }

  private buildHeadgearGroups(): Record<Exclude<HeadgearStyle, 'none'>, THREE.Group> {
    // Boater (crown clears top skull cleanly; brim sits outside skull silhouette)
    const boater = new THREE.Group();
    boater.position.set(0, 0.218, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.365, 0.028, 26), this.hatMat);
    brim.castShadow = true;
    addScreenSpaceOutline(brim, 2.2, INK_COLOR);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.218, 0.145, 24), this.hatMat);
    crown.position.y = 0.082;
    crown.castShadow = true;
    addScreenSpaceOutline(crown, 2.2, INK_COLOR);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.220, 0.045, 24), this.hatBandMat);
    band.position.y = 0.036;
    boater.add(brim, crown, band);

    // Detective Fedora
    const detective = new THREE.Group();
    detective.position.set(0, 0.212, 0);
    const dBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.026, 26), this.hatMat);
    dBrim.castShadow = true;
    addScreenSpaceOutline(dBrim, 2.2, INK_COLOR);
    const dCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.220, 0.175, 24), this.hatMat);
    dCrown.position.y = 0.092;
    dCrown.castShadow = true;
    addScreenSpaceOutline(dCrown, 2.2, INK_COLOR);
    const dBand = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.221, 0.038, 24), this.hatBandMat);
    dBand.position.y = 0.03;
    detective.add(dBrim, dCrown, dBand);

    // Baseball Cap (strictly concentric with head ellipsoid (HEAD_RX/Y/Z + 0.022) + crescent visor — zero skull clipping!)
    const cap = new THREE.Group();
    cap.rotation.x = -0.14;
    const capPhi = Math.PI * 0.40;
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 26, 16, 0, Math.PI * 2, 0, capPhi),
      this.hatMat,
    );
    capDome.scale.set(HEAD_RX + 0.022, HEAD_RY + 0.022, HEAD_RZ + 0.022);
    capDome.castShadow = true;
    addScreenSpaceOutline(capDome, 2.2, INK_COLOR);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), this.hatBandMat);
    capButton.position.set(0, HEAD_RY + 0.024, 0);
    addScreenSpaceOutline(capButton, 1.8, INK_COLOR);

    const capRimY = (HEAD_RY + 0.022) * Math.cos(capPhi);
    const capRimTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.014, 8, 28),
      this.hatBandMat,
    );
    capRimTrim.rotation.x = Math.PI / 2;
    capRimTrim.scale.set(
      (HEAD_RX + 0.022) * Math.sin(capPhi),
      (HEAD_RZ + 0.022) * Math.sin(capPhi),
      1,
    );
    capRimTrim.position.y = capRimY;

    // Crescent visor starting flush at cap rim so zero vertices enter the skull
    const visorShape = new THREE.Shape();
    const steps = 20;
    const maxA = Math.PI * 0.44;
    for (let i = 0; i <= steps; i++) {
      const t = -maxA + (i / steps) * (maxA * 2);
      const ox = (HEAD_RX + 0.015) * Math.sin(t);
      const oz = (HEAD_RZ + 0.012) * Math.cos(t) + 0.175 * Math.pow(Math.max(0, Math.cos(t)), 0.65);
      if (i === 0) visorShape.moveTo(ox, oz);
      else visorShape.lineTo(ox, oz);
    }
    for (let i = steps; i >= 0; i--) {
      const t = -maxA + (i / steps) * (maxA * 2);
      const ix = (HEAD_RX - 0.002) * Math.sin(t);
      const iz = (HEAD_RZ - 0.002) * Math.cos(t);
      visorShape.lineTo(ix, iz);
    }
    visorShape.closePath();

    const billGeom = new THREE.ExtrudeGeometry(visorShape, {
      depth: 0.016,
      bevelEnabled: false,
      curveSegments: 16,
    });
    billGeom.rotateX(Math.PI / 2);
    billGeom.translate(0, 0.008, 0);
    const capBill = new THREE.Mesh(billGeom, this.hatBandMat);
    capBill.position.set(0, capRimY + 0.004, 0);
    capBill.rotation.x = 0.05;
    capBill.castShadow = true;
    addScreenSpaceOutline(capBill, 2.0, INK_COLOR);
    cap.add(capDome, capButton, capRimTrim, capBill);

    // Chef Toque
    const chef = new THREE.Group();
    chef.position.set(0, 0.216, 0);
    const cBand = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.11, 22), this.hatMat);
    cBand.position.y = 0.05;
    addScreenSpaceOutline(cBand, 2.1, INK_COLOR);
    for (const [px, py, pz, r] of [
      [-0.1, 0.16, 0, 0.13],
      [0.1, 0.16, 0, 0.13],
      [0, 0.20, 0.02, 0.155],
    ]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), this.hatMat);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      addScreenSpaceOutline(puff, 2.1, INK_COLOR);
      chef.add(puff);
    }
    chef.add(cBand);

    // Bandana (concentric with head ellipsoid + elliptical headband + back knot tails)
    const bandana = new THREE.Group();
    const bandPhi = Math.PI * 0.40;
    const bDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, bandPhi),
      this.hatMat,
    );
    bDome.scale.set(HEAD_RX + 0.020, HEAD_RY + 0.020, HEAD_RZ + 0.020);
    addScreenSpaceOutline(bDome, 2.1, INK_COLOR);
    const bRimY = (HEAD_RY + 0.020) * Math.cos(bandPhi);
    const bRibbon = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.05, 24),
      this.hatBandMat,
    );
    bRibbon.scale.set(
      (HEAD_RX + 0.023) * Math.sin(bandPhi),
      1,
      (HEAD_RZ + 0.023) * Math.sin(bandPhi),
    );
    bRibbon.position.y = bRimY + 0.015;
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.14, 8), this.hatBandMat);
      tail.position.set(side * 0.036, bRimY - 0.02, -(HEAD_RZ + 0.035));
      tail.rotation.set(0.65, 0, side * 0.38);
      addScreenSpaceOutline(tail, 1.8, INK_COLOR);
      bandana.add(tail);
    }
    bandana.add(bDome, bRibbon);

    // Sci-Fi Visor (elliptically fitted around head + glasses clearance)
    const visor = new THREE.Group();
    visor.position.set(0, 0.022, 0);
    const visorMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.58,
    });
    this.disposables.push(visorMat);
    const visorArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.268, 0.268, 0.125, 22, 1, true, -0.95, 1.9),
      visorMat,
    );
    visorArc.scale.set(1.06, 1.0, 0.96);
    addScreenSpaceOutline(visorArc, 1.9, INK_COLOR);
    visor.add(visorArc);

    // Athletic Sweat Headband (concentric ribbon around forehead + back knot tails)
    const headband = new THREE.Group();
    const hbRing = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.068, 28, 1, true),
      this.hatMat,
    );
    hbRing.scale.set(HEAD_RX + 0.014, 1, HEAD_RZ + 0.014);
    hbRing.position.set(0, 0.105, 0);
    addScreenSpaceOutline(hbRing, 2.0, INK_COLOR);
    const hbTrimTop = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.012, 8, 28),
      this.hatBandMat,
    );
    hbTrimTop.rotation.x = Math.PI / 2;
    hbTrimTop.scale.set(HEAD_RX + 0.016, HEAD_RZ + 0.016, 1);
    hbTrimTop.position.set(0, 0.138, 0);
    const hbKnot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), this.hatMat);
    hbKnot.position.set(0, 0.105, -(HEAD_RZ + 0.025));
    addScreenSpaceOutline(hbKnot, 1.8, INK_COLOR);
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.135, 7), this.hatMat);
      tail.position.set(side * 0.034, 0.068, -(HEAD_RZ + 0.055));
      tail.rotation.set(0.72, 0, side * 0.34);
      addScreenSpaceOutline(tail, 1.6, INK_COLOR);
      headband.add(tail);
    }
    headband.add(hbRing, hbTrimTop, hbKnot);

    // Green Heart Headband (MC Superpower Time — sits cleanly above brows with beveled 3D heart)
    const heart_headband = buildHeartHeadbandGroup(
      HEAD_RX,
      HEAD_RY,
      HEAD_RZ,
      this.hatMat,
      this.disposables,
    );

    return { boater, detective, cap, chef, bandana, visor, headband, heart_headband };
  }

  private buildDumbbellMesh(): THREE.Group {
    const g = new THREE.Group();
    const steel = new THREE.MeshToonMaterial({ color: '#94a3b8', gradientMap: getV2ToonGrad() });
    const plate = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getV2ToonGrad() });
    const red = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: getV2ToonGrad() });
    this.disposables.push(steel, plate, red);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 10), steel);
    bar.rotation.z = Math.PI / 2;
    bar.castShadow = true;
    addScreenSpaceOutline(bar, 1.8, INK_COLOR);
    g.add(bar);

    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.052, 14), plate);
      w.rotation.z = Math.PI / 2;
      w.position.x = s * 0.105;
      w.castShadow = true;
      addScreenSpaceOutline(w, 2.0, INK_COLOR);
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.058, 14), red);
      trim.rotation.z = Math.PI / 2;
      trim.position.x = s * 0.105;
      g.add(w, trim);
    }
    return g;
  }

  private buildBarbellMesh(): {
    group: THREE.Group;
    heavyExtra: THREE.Group;
    megaExtra: THREE.Group;
  } {
    const g = new THREE.Group();
    const heavyExtra = new THREE.Group();
    const megaExtra = new THREE.Group();
    const chrome = new THREE.MeshToonMaterial({ color: '#cbd5e1', gradientMap: getV2ToonGrad() });
    const collar = new THREE.MeshToonMaterial({ color: '#475569', gradientMap: getV2ToonGrad() });
    const plateDark = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getV2ToonGrad() });
    const redPlate = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: getV2ToonGrad() });
    const bluePlate = new THREE.MeshToonMaterial({ color: '#3b82f6', gradientMap: getV2ToonGrad() });
    const orangePlate = new THREE.MeshToonMaterial({ color: '#f97316', gradientMap: getV2ToonGrad() });
    this.disposables.push(chrome, collar, plateDark, redPlate, bluePlate, orangePlate);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 1.48, 12), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.castShadow = true;
    addScreenSpaceOutline(bar, 1.8, INK_COLOR);
    g.add(bar);

    for (const s of [-1, 1]) {
      const innerCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.036, 12),
        collar,
      );
      innerCollar.rotation.z = Math.PI / 2;
      innerCollar.position.x = s * 0.39;
      addScreenSpaceOutline(innerCollar, 1.8, INK_COLOR);

      const bigPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.145, 0.036, 18),
        plateDark,
      );
      bigPlate.rotation.z = Math.PI / 2;
      bigPlate.position.x = s * 0.44;
      bigPlate.castShadow = true;
      addScreenSpaceOutline(bigPlate, 2.1, INK_COLOR);

      const midPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.115, 0.032, 18),
        redPlate,
      );
      midPlate.rotation.z = Math.PI / 2;
      midPlate.position.x = s * 0.49;
      midPlate.castShadow = true;
      addScreenSpaceOutline(midPlate, 1.9, INK_COLOR);

      const outerPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.084, 0.084, 0.028, 16),
        bluePlate,
      );
      outerPlate.rotation.z = Math.PI / 2;
      outerPlate.position.x = s * 0.535;
      outerPlate.castShadow = true;
      addScreenSpaceOutline(outerPlate, 1.8, INK_COLOR);

      const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12), collar);
      endCap.rotation.z = Math.PI / 2;
      endCap.position.x = s * 0.575;
      g.add(innerCollar, bigPlate, midPlate, outerPlate, endCap);

      // Extra stacked plates for heavy_barbell (Scenes 02, 05)
      for (const [ox, rad, mat] of [
        [0.575, 0.165, plateDark],
        [0.625, 0.155, redPlate],
      ] as [number, number, THREE.Material][]) {
        const hp = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.042, 18), mat);
        hp.rotation.z = Math.PI / 2;
        hp.position.x = s * ox;
        hp.castShadow = true;
        addScreenSpaceOutline(hp, 2.2, INK_COLOR);
        heavyExtra.add(hp);
      }

      // Massive double-stacked finale plates for mega_barbell (Scene 26)
      for (const [ox, rad, mat] of [
        [0.675, 0.195, orangePlate],
        [0.725, 0.185, plateDark],
        [0.775, 0.165, redPlate],
      ] as [number, number, THREE.Material][]) {
        const mp = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, 0.044, 18), mat);
        mp.rotation.z = Math.PI / 2;
        mp.position.x = s * ox;
        mp.castShadow = true;
        addScreenSpaceOutline(mp, 2.3, INK_COLOR);
        megaExtra.add(mp);
      }
    }
    heavyExtra.visible = false;
    megaExtra.visible = false;
    g.add(heavyExtra, megaExtra);
    return { group: g, heavyExtra, megaExtra };
  }

  private buildBenchSupportGroup(): THREE.Group {
    const g = new THREE.Group();
    const padMat = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getV2ToonGrad() });
    const frameMat = new THREE.MeshToonMaterial({ color: '#64748b', gradientMap: getV2ToonGrad() });
    const accentMat = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: getV2ToonGrad() });
    this.disposables.push(padMat, frameMat, accentMat);

    // Padded backrest + seat cushion supporting supine torso without clipping
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.078, 0.94), padMat);
    pad.position.set(0, 0.305, -0.49);
    pad.castShadow = true;
    pad.receiveShadow = true;
    addScreenSpaceOutline(pad, 2.0, INK_COLOR);

    const trimStripe = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.018, 0.92), accentMat);
    trimStripe.position.set(0, 0.275, -0.49);

    const spineBeam = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.84), frameMat);
    spineBeam.position.set(0, 0.24, -0.49);
    addScreenSpaceOutline(spineBeam, 1.8, INK_COLOR);

    // Front & rear steel stanchions resting flush on y = 0
    for (const zPos of [-0.14, -0.84]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.075), frameMat);
      post.position.set(0, 0.12, zPos);
      post.castShadow = true;
      addScreenSpaceOutline(post, 1.8, INK_COLOR);

      const footBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.065), frameMat);
      footBar.position.set(0, 0.02, zPos);
      footBar.castShadow = true;
      addScreenSpaceOutline(footBar, 1.8, INK_COLOR);
      g.add(post, footBar);
    }

    g.add(pad, trimStripe, spineBeam);
    return g;
  }

  private buildPropGroups(): Record<Exclude<HeldPropId, 'none'>, THREE.Group> {
    const grad = getV2ToonGrad();
    const mt = (color: THREE.ColorRepresentation, extra?: Partial<THREE.MeshToonMaterialParameters>) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });
      this.disposables.push(m);
      return m;
    };

    // Magnifier
    const magnifier = new THREE.Group();
    const mStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.18, 10), mt('#6b4c3b'));
    mStem.position.y = 0.09;
    addScreenSpaceOutline(mStem, 1.9, INK_COLOR);
    const mRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 10, 22), mt('#475569'));
    mRing.position.y = 0.25;
    addScreenSpaceOutline(mRing, 2.0, INK_COLOR);
    const mGlass = new THREE.Mesh(
      new THREE.CircleGeometry(0.08, 18),
      mt('#a5f3fc', { transparent: true, opacity: 0.55 }),
    );
    mGlass.position.y = 0.25;
    magnifier.add(mStem, mRing, mGlass);

    // Suitcase
    const suitcase = new THREE.Group();
    const scBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 0.11), mt('#9a5b32'));
    scBox.position.y = -0.14;
    scBox.castShadow = true;
    addScreenSpaceOutline(scBox, 2.2, INK_COLOR);
    const scHandle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 14, Math.PI), mt('#1e293b'));
    scHandle.position.y = -0.04;
    suitcase.add(scBox, scHandle);

    // Mug
    const mug = new THREE.Group();
    const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.13, 14), mt('#e2e8f0'));
    mugBody.position.y = 0.03;
    mugBody.castShadow = true;
    addScreenSpaceOutline(mugBody, 2.0, INK_COLOR);
    const mugEar = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 8, 14), mt('#cbd5e1'));
    mugEar.position.set(0.055, 0.03, 0);
    mug.add(mugBody, mugEar);

    // Glowing Penicillin Bottle
    const penicillin = new THREE.Group();
    const pBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.076, 0.18, 16),
      mt('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.45 }),
    );
    pBody.position.y = 0.09;
    pBody.castShadow = true;
    addScreenSpaceOutline(pBody, 2.1, INK_COLOR);
    const pCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 12), mt('#d97706'));
    pCap.position.y = 0.20;
    addScreenSpaceOutline(pCap, 1.9, INK_COLOR);
    penicillin.add(pBody, pCap);

    // Laptop
    const laptop = new THREE.Group();
    const lBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.16), mt('#64748b'));
    addScreenSpaceOutline(lBase, 1.9, INK_COLOR);
    const lScreen = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.15, 0.016), mt('#1e293b'));
    lScreen.position.set(0, 0.08, -0.075);
    lScreen.rotation.x = -0.2;
    addScreenSpaceOutline(lScreen, 1.9, INK_COLOR);
    laptop.add(lBase, lScreen);

    // Spyglass
    const spyglass = new THREE.Group();
    const spTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.26, 12), mt('#eab308'));
    spTube.rotation.x = Math.PI / 2;
    spTube.position.z = 0.12;
    addScreenSpaceOutline(spTube, 1.9, INK_COLOR);
    spyglass.add(spTube);

    // Microphone
    const microphone = new THREE.Group();
    const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.17, 10), mt('#27272a'));
    micStem.position.y = 0.08;
    addScreenSpaceOutline(micStem, 1.8, INK_COLOR);
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), mt('#94a3b8'));
    micHead.position.y = 0.19;
    addScreenSpaceOutline(micHead, 2.0, INK_COLOR);
    microphone.add(micStem, micHead);

    // Flashlight
    const flashlight = new THREE.Group();
    const flTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.18, 12), mt('#475569'));
    flTube.rotation.x = Math.PI / 2;
    flTube.position.z = 0.08;
    addScreenSpaceOutline(flTube, 1.9, INK_COLOR);
    const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.025, 0.05, 12), mt('#fef08a'));
    flHead.rotation.x = Math.PI / 2;
    flHead.position.z = 0.19;
    addScreenSpaceOutline(flHead, 1.9, INK_COLOR);
    flashlight.add(flTube, flHead);

    // Dumbbell
    const dumbbell = this.buildDumbbellMesh();
    // Placeholder node so HeldPropId map remains complete (2-hand barbell lives in twoHandBarbellGroup)
    const barbell = new THREE.Group();

    const mb = (color: THREE.ColorRepresentation, doubleSide = true) => {
      const m = new THREE.MeshBasicMaterial({
        color,
        side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      });
      this.disposables.push(m);
      return m;
    };

    // Smartphone (sits cleanly above/in front of palm sphere so screen & lens stay 100% unobstructed)
    const smartphone = new THREE.Group();
    smartphone.position.set(0, 0.115, 0.048);
    const phBody = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.225, 0.024), mt('#475569'));
    phBody.castShadow = true;
    addScreenSpaceOutline(phBody, 2.1, INK_COLOR);

    const phScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.19), mb('#38bdf8'));
    phScreen.position.set(0, 0, 0.014);

    const phCard = new THREE.Mesh(new THREE.PlaneGeometry(0.082, 0.075), mb('#f8fafc'));
    phCard.position.set(0, 0.025, 0.016);

    const phRec = new THREE.Mesh(new THREE.CircleGeometry(0.012, 10), mb('#ef4444'));
    phRec.position.set(-0.028, 0.075, 0.016);

    const phCamBump = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.01), mt('#0f172a'));
    phCamBump.position.set(-0.025, 0.068, -0.014);
    const phLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.008, 12),
      mb('#93c5fd', false),
    );
    phLens.rotation.x = Math.PI / 2;
    phLens.position.set(-0.025, 0.068, -0.02);

    smartphone.add(phBody, phScreen, phCard, phRec, phCamBump, phLens);

    // Rolled Exercise Mat carried in hand / under arm
    const rolled_mat = new THREE.Group();
    rolled_mat.position.set(0.055, 0.015, 0.02);
    rolled_mat.rotation.set(0.28, 0.14, 0.22);
    const rmOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.56, 16), mt('#0d9488'));
    rmOuter.rotation.x = Math.PI / 2;
    rmOuter.castShadow = true;
    addScreenSpaceOutline(rmOuter, 2.0, INK_COLOR);
    const rmCore = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.568, 12), mt('#5eead4'));
    rmCore.rotation.x = Math.PI / 2;
    const rmStrapA = new THREE.Mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.036, 16), mt('#1e293b'));
    rmStrapA.rotation.x = Math.PI / 2;
    rmStrapA.position.z = -0.14;
    const rmStrapB = new THREE.Mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.036, 16), mt('#1e293b'));
    rmStrapB.rotation.x = Math.PI / 2;
    rmStrapB.position.z = 0.14;
    rolled_mat.add(rmOuter, rmCore, rmStrapA, rmStrapB);

    // Dead Screen Smartphone (Bima pretending to stare at unpowered phone)
    const dead_smartphone = new THREE.Group();
    dead_smartphone.position.set(0, 0.145, 0.058);
    const dPhBody = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.225, 0.024), mt('#334155'));
    dPhBody.castShadow = true;
    addScreenSpaceOutline(dPhBody, 2.1, INK_COLOR);
    const dPhScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.19), mt('#0b0f17'));
    dPhScreen.position.set(0, 0, 0.014);
    const dPhCrack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.006, 0.004), mb('#475569'));
    dPhCrack.position.set(0.01, 0.02, 0.016);
    dPhCrack.rotation.z = 0.55;
    const dPhBatteryX = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.018, 0.004), mb('#ef4444'));
    dPhBatteryX.position.set(0, -0.02, 0.016);
    dead_smartphone.add(dPhBody, dPhScreen, dPhCrack, dPhBatteryX);

    // Black Plastic Cutting Board ("Talenan Plastik Hitam")
    const black_cutting_board = new THREE.Group();
    black_cutting_board.position.set(0, 0.165, 0.058);
    const cbBoard = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.26, 0.022), mt('#18181b'));
    cbBoard.castShadow = true;
    addScreenSpaceOutline(cbBoard, 2.2, INK_COLOR);
    const cbGroove = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.18, 0.006), mt('#27272a'));
    cbGroove.position.set(0, -0.018, 0.012);
    const cbHandleSlot = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.022, 0.026), mt('#e2e8f0'));
    cbHandleSlot.position.set(0, 0.098, 0);
    black_cutting_board.add(cbBoard, cbGroove, cbHandleSlot);

    // Slice of White Toast Bread ("Sepotong Roti Tawar")
    const white_bread_slice = new THREE.Group();
    white_bread_slice.position.set(0, 0.145, 0.062);
    const brCrust = new THREE.Mesh(new THREE.BoxGeometry(0.175, 0.175, 0.034), mt('#b45309'));
    brCrust.castShadow = true;
    addScreenSpaceOutline(brCrust, 2.1, INK_COLOR);
    const brTopCrust = new THREE.Mesh(
      new THREE.CylinderGeometry(0.092, 0.092, 0.034, 14),
      mt('#b45309'),
    );
    brTopCrust.rotation.x = Math.PI / 2;
    brTopCrust.position.set(0, 0.068, 0);
    addScreenSpaceOutline(brTopCrust, 2.0, INK_COLOR);
    const brCrumb = new THREE.Mesh(new THREE.BoxGeometry(0.148, 0.155, 0.038), mt('#fef3c7'));
    brCrumb.position.set(0, 0.008, 0);
    const brTopCrumb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.074, 0.074, 0.038, 14),
      mt('#fef3c7'),
    );
    brTopCrumb.rotation.x = Math.PI / 2;
    brTopCrumb.position.set(0, 0.068, 0);
    white_bread_slice.add(brCrust, brTopCrust, brCrumb, brTopCrumb);

    // Broken Calculator ("Kalkulator Rusak")
    const broken_calculator = new THREE.Group();
    broken_calculator.position.set(0, 0.145, 0.058);
    const calcBody = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.22, 0.028), mt('#475569'));
    calcBody.castShadow = true;
    addScreenSpaceOutline(calcBody, 2.1, INK_COLOR);
    const calcLcd = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.052, 0.008), mt('#0f172a'));
    calcLcd.position.set(0, 0.064, 0.015);
    calcLcd.rotation.z = -0.14;
    const calcCrackLine = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.007, 0.01), mb('#facc15'));
    calcCrackLine.position.set(0, 0.064, 0.017);
    calcCrackLine.rotation.z = 0.42;
    broken_calculator.add(calcBody, calcLcd, calcCrackLine);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const btn = new THREE.Mesh(
          new THREE.BoxGeometry(0.026, 0.022, 0.01),
          mt(r === 0 && c === 2 ? '#ef4444' : '#cbd5e1'),
        );
        btn.position.set(-0.036 + c * 0.036, 0.012 - r * 0.034, 0.015);
        if (r === 1 && c === 1) btn.rotation.z = 0.4;
        broken_calculator.add(btn);
      }
    }

    // Jumbo 2-Liter Soda Bottle (bold "2 LITER" printed label, dark fizzy cola, animated pour stream)
    const soda_bottle_2l = new THREE.Group();
    soda_bottle_2l.position.set(0, 0.04, 0.05);
    const colaMat = mt('#3b180c', { transparent: true, opacity: 0.94 });
    const bottleGlassMat = mt('#e2d6cc', { transparent: true, opacity: 0.42 });
    const sBody = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.098, 0.34, 18), colaMat);
    sBody.position.y = 0.04;
    sBody.castShadow = true;
    addScreenSpaceOutline(sBody, 2.3, INK_COLOR);
    const sShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.095, 0.11, 16), bottleGlassMat);
    sShoulder.position.y = 0.265;
    addScreenSpaceOutline(sShoulder, 2.0, INK_COLOR);
    const sNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.048, 14), bottleGlassMat);
    sNeck.position.y = 0.34;
    const sCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.034, 14), mt('#ef4444'));
    sCap.position.y = 0.375;
    addScreenSpaceOutline(sCap, 1.8, INK_COLOR);
    this.sodaCapMesh = sCap;

    // Procedural "2 LITER" wrap-around bottle label texture (repeated twice around cylinder so readable from any angle)
    const sodaCanvas = create2dCanvas(512, 160);
    const sctx = get2dContext(sodaCanvas);
    sctx.fillStyle = '#dc2626';
    sctx.fillRect(0, 0, 512, 160);
    sctx.fillStyle = '#f8fafc';
    sctx.fillRect(0, 18, 512, 14);
    sctx.fillRect(0, 128, 512, 14);
    sctx.fillStyle = '#991b1b';
    sctx.fillRect(0, 32, 512, 96);
    sctx.fillStyle = '#fef08a';
    sctx.font = '900 46px "Arial Black", Impact, sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText('2 LITER', 128, 82);
    sctx.fillText('2 LITER', 384, 82);
    const sodaLabelTex = createCanvasTexture(sodaCanvas);
    sodaLabelTex.colorSpace = THREE.SRGBColorSpace;
    const sodaLabelMat = new THREE.MeshToonMaterial({ map: sodaLabelTex, gradientMap: grad });
    this.disposables.push(sodaLabelTex, sodaLabelMat);
    const sLabel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.101, 0.101, 0.145, 22, 1, true),
      sodaLabelMat,
    );
    sLabel.position.y = 0.06;
    const sFoam = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.092, 0.025, 14), mt('#fde68a'));
    sFoam.position.y = 0.21;

    // Brown fizzy soda liquid stream pouring out of the open bottle mouth during chug poses
    const sodaPourGroup = new THREE.Group();
    sodaPourGroup.position.set(0, 0.36, 0);
    const pourMat = new THREE.MeshBasicMaterial({ color: '#4a1d0d', transparent: true, opacity: 0.92 });
    this.disposables.push(pourMat);
    const pourCore = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.22, 10), pourMat);
    pourCore.position.y = 0.11;
    const pourSplash1 = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), mb('#78350f'));
    pourSplash1.position.set(0.012, 0.18, 0.01);
    const pourSplash2 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), mb('#fde68a'));
    pourSplash2.position.set(-0.014, 0.12, -0.01);
    sodaPourGroup.add(pourCore, pourSplash1, pourSplash2);
    sodaPourGroup.visible = false;
    this.sodaPourGroup = sodaPourGroup;

    soda_bottle_2l.add(sBody, sShoulder, sNeck, sCap, sLabel, sFoam, sodaPourGroup);

    // Clear Cold Water Bottle (Scene 14 Klien drinking plain water)
    const water_bottle = new THREE.Group();
    water_bottle.position.set(0, 0.02, 0.02);
    const wbGlass = mt('#bae6fd', { transparent: true, opacity: 0.72 });
    const wbBody = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.066, 0.25, 16), wbGlass);
    wbBody.position.y = 0.04;
    wbBody.castShadow = true;
    addScreenSpaceOutline(wbBody, 2.0, INK_COLOR);
    const wbWater = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.058, 0.17, 14),
      mt('#38bdf8', { transparent: true, opacity: 0.85 }),
    );
    wbWater.position.y = 0.02;
    const wbShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.064, 0.07, 14), wbGlass);
    wbShoulder.position.y = 0.195;
    addScreenSpaceOutline(wbShoulder, 1.8, INK_COLOR);
    const wbNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.036, 12), wbGlass);
    wbNeck.position.y = 0.245;
    const wbCap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.026, 12), mt('#0284c7'));
    wbCap.position.y = 0.272;
    addScreenSpaceOutline(wbCap, 1.7, INK_COLOR);
    const wbLabel = new THREE.Mesh(new THREE.CylinderGeometry(0.067, 0.067, 0.075, 16), mt('#e0f2fe'));
    wbLabel.position.y = 0.05;
    water_bottle.add(wbBody, wbWater, wbShoulder, wbNeck, wbCap, wbLabel);

    // Protein Shaker Tumbler with bold letter "P" printed directly on bottle (Scene 15)
    const protein_tumbler_p = new THREE.Group();
    protein_tumbler_p.position.set(0, 0.02, 0.02);
    const ptCanvas = create2dCanvas(512, 256);
    const pctx = get2dContext(ptCanvas);
    pctx.fillStyle = '#1e293b';
    pctx.fillRect(0, 0, 512, 256);
    pctx.fillStyle = '#0ea5e9';
    pctx.fillRect(0, 26, 512, 18);
    pctx.fillRect(0, 212, 512, 18);
    // Bold crisp white "P" emblem on both sides of the tumbler so readable from any angle
    for (const cx of [128, 384]) {
      pctx.fillStyle = '#f8fafc';
      pctx.beginPath();
      pctx.arc(cx, 128, 66, 0, Math.PI * 2);
      pctx.fill();
      pctx.lineWidth = 8;
      pctx.strokeStyle = '#0284c7';
      pctx.stroke();
      pctx.fillStyle = '#0f172a';
      pctx.font = '900 92px "Arial Black", Impact, sans-serif';
      pctx.textAlign = 'center';
      pctx.textBaseline = 'middle';
      pctx.fillText('P', cx, 134);
    }
    const ptTex = createCanvasTexture(ptCanvas);
    ptTex.colorSpace = THREE.SRGBColorSpace;
    const ptBodyMat = new THREE.MeshToonMaterial({ map: ptTex, gradientMap: grad });
    this.disposables.push(ptTex, ptBodyMat);
    const ptCup = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.060, 0.24, 20), ptBodyMat);
    ptCup.position.y = 0.05;
    ptCup.castShadow = true;
    addScreenSpaceOutline(ptCup, 2.1, INK_COLOR);
    const ptLid = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.076, 0.055, 18), mt('#0ea5e9'));
    ptLid.position.y = 0.195;
    addScreenSpaceOutline(ptLid, 1.9, INK_COLOR);
    const ptSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.045, 12), mt('#f8fafc'));
    ptSpout.position.set(0, 0.242, 0.02);
    addScreenSpaceOutline(ptSpout, 1.7, INK_COLOR);
    protein_tumbler_p.add(ptCup, ptLid, ptSpout);

    // Trainer Clipboard (wooden board + white progress sheet + upward chart + green checkmarks)
    const clipboard = new THREE.Group();
    clipboard.position.set(0, 0.12, 0.06);
    const cbWood = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.018), mt('#92400e'));
    cbWood.castShadow = true;
    addScreenSpaceOutline(cbWood, 2.1, INK_COLOR);
    const cbPaper = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.245, 0.008), mt('#f8fafc'));
    cbPaper.position.set(0, -0.01, 0.012);
    const cbClip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.034, 0.026), mt('#94a3b8'));
    cbClip.position.set(0, 0.132, 0.014);
    addScreenSpaceOutline(cbClip, 1.7, INK_COLOR);
    const cbLine1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.006), mb('#22c55e'));
    cbLine1.position.set(-0.01, 0.055, 0.018);
    const cbLine2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.006), mb('#22c55e'));
    cbLine2.position.set(-0.01, 0.015, 0.018);
    const cbGraph = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.014, 0.006), mb('#2563eb'));
    cbGraph.position.set(0, -0.055, 0.018);
    cbGraph.rotation.z = 0.42;
    clipboard.add(cbWood, cbPaper, cbClip, cbLine1, cbLine2, cbGraph);

    // Gym Water Tumbler (held by Extra E4 Pink)
    const water_tumbler = new THREE.Group();
    water_tumbler.position.set(0, 0.09, 0.04);
    const wtBody = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.19, 14), mt('#38bdf8'));
    wtBody.castShadow = true;
    addScreenSpaceOutline(wtBody, 2.0, INK_COLOR);
    const wtLid = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.028, 14), mt('#0f172a'));
    wtLid.position.y = 0.105;
    const wtStraw = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 8), mt('#f8fafc'));
    wtStraw.position.set(0.012, 0.14, 0);
    wtStraw.rotation.z = -0.18;
    water_tumbler.add(wtBody, wtLid, wtStraw);

    // Placeholders for heavy_barbell, mega_barbell, and floating grimoire mounts
    const heavy_barbell = new THREE.Group();
    const mega_barbell = new THREE.Group();
    const magic_wand = this.magicWandRig.group;
    const grimoire = new THREE.Group();
    const grimoire_and_wand = new THREE.Group();

    return {
      magnifier,
      suitcase,
      mug,
      penicillin,
      laptop,
      spyglass,
      microphone,
      flashlight,
      dumbbell,
      barbell,
      smartphone,
      rolled_mat,
      dead_smartphone,
      black_cutting_board,
      white_bread_slice,
      broken_calculator,
      soda_bottle_2l,
      water_bottle,
      protein_tumbler_p,
      clipboard,
      water_tumbler,
      heavy_barbell,
      mega_barbell,
      magic_wand,
      grimoire,
      grimoire_and_wand,
    };
  }

  public setAppearance(appearance?: CharacterAppearance): void {
    this.appearance = appearance ?? DEFAULT_APPEARANCE;
    this.syncAppearance();
  }

  private syncAppearance(): void {
    const app = this.appearance;
    const key = `${app.id}:${app.skinColor}:${app.hairColor}:${app.coatColor}:${app.coatShadeColor}:${app.vestColor}:${app.tieColor}:${app.headgear}:${app.hatColor}:${app.hatBandColor}:${app.glasses}:${app.mustache}:${app.outfitStyle ?? 'coat'}:${app.hairStyle ?? 'short'}:${app.footwearStyle ?? 'classic'}:${app.neckCollar ?? 'none'}:${app.whistle ? '1' : '0'}`;
    if (key === this.lastAppKey) return;
    this.lastAppKey = key;

    this.skinMat.color.set(app.skinColor);
    this.hairMat.color.set(app.hairColor);
    this.coatMat.color.set(app.coatColor);
    this.coatShadeMat.color.set(app.coatShadeColor);
    this.vestMat.color.set(app.vestColor);
    this.tieMat.color.set(app.tieColor);
    this.hatMat.color.set(app.hatColor);
    this.hatBandMat.color.set(app.hatBandColor);
    this.sneakerAccentMat.color.set(app.coatColor);

    const outfit = app.outfitStyle ?? 'coat';
    const isSuperpower = outfit === 'superpower_time';
    const isLilacFemale = outfit === 'lilac_tee_skirt';
    const isSlimStickman = isSuperpower || isLilacFemale;
    this.coatGroup.visible = outfit === 'coat';
    this.gymCropGroup.visible = outfit === 'gym_crop';
    this.gymTankGroup.visible = outfit === 'gym_tank';
    this.hoodieGroup.visible = outfit === 'hoodie';
    this.casualJacketGroup.visible = outfit === 'casual_jacket';
    this.mayorSuitGroup.visible = outfit === 'mayor_suit';
    this.superpowerTimeGroup.visible = isSuperpower;
    this.lilacTeeSkirtGroup.visible = isLilacFemale;
    this.hipFlutedSkirtGroup.visible = isLilacFemale;
    this.hipAthleticShortsGroup.visible = outfit === 'gym_crop';

    const fitSpec = OUTFIT_FIT_SPECS[outfit] ?? OUTFIT_FIT_SPECS.coat;
    const baseArmR = 0.038 * (isSlimStickman ? 0.62 : 1.0);
    this.leftArmSleeveRig.setModeAndScale(fitSpec.sleeveMode, baseArmR);
    this.rightArmSleeveRig.setModeAndScale(fitSpec.sleeveMode, baseArmR);

    const collar = app.neckCollar ?? 'none';
    this.collarIntactGroup.visible = collar === 'intact';
    this.collarBrokenGroup.visible = collar === 'broken';
    this.whistleGroup.visible = Boolean(app.whistle);

    const showSkinHands = outfit === 'gym_crop' || outfit === 'gym_tank';
    const handMat = showSkinHands ? this.skinMat : this.inkLimbMat;
    this.leftArm.endMesh.material = handMat;
    this.rightArm.endMesh.material = handMat;
    // Sleek tapered stickman hand tips for Studio Stickman Plan B hero models (no oversized balls!)
    const handScale = isSlimStickman ? 0.52 : 1.0;
    this.leftArm.endMesh.scale.setScalar(handScale);
    this.rightArm.endMesh.scale.setScalar(handScale);

    const showPointedShoes = app.footwearStyle === 'pointed_yellow' || isSuperpower;
    const showSleekShoes = !showPointedShoes && (app.footwearStyle === 'sleek_black' || isLilacFemale);
    const showSneakers =
      !showPointedShoes && !showSleekShoes && (app.footwearStyle === 'sneaker' || outfit === 'gym_crop');
    this.leftPointedShoeGroup.visible = showPointedShoes;
    this.rightPointedShoeGroup.visible = showPointedShoes;
    this.leftSleekShoeGroup.visible = showSleekShoes;
    this.rightSleekShoeGroup.visible = showSleekShoes;
    this.leftSneakerGroup.visible = showSneakers;
    this.rightSneakerGroup.visible = showSneakers;
    this.leftClassicShoe.visible = !showSneakers && !showPointedShoes && !showSleekShoes;
    this.rightClassicShoe.visible = !showSneakers && !showPointedShoes && !showSleekShoes;

    const shoulderX = fitSpec.baseHalfX + baseArmR * (1 - fitSpec.socketEmbed) + fitSpec.shoulderPad;
    this.leftArm.upperPivot.position.x = -shoulderX;
    this.rightArm.upperPivot.position.x = shoulderX;

    this.glassesGroup.visible = app.glasses;
    this.mustacheGroup.visible = app.mustache;

    const hStyle = app.hairStyle ?? 'short';
    this.hairShortGroup.visible = hStyle === 'short';
    this.hairPonytailGroup.visible = hStyle === 'ponytail';
    this.hairSpikyBlondeGroup.visible = hStyle === 'spiky_blonde';
    this.hairHighPonytailGroup.visible = hStyle === 'high_ponytail_scrunchie';
  }

  public getHeadSocket(): THREE.Group {
    return this.headSocket;
  }

  public getTorsoSocket(): THREE.Group {
    return this.torsoPivot;
  }

  public getRightHandSocket(): THREE.Group {
    return this.rightArm.endPivot;
  }

  public getLeftHandSocket(): THREE.Group {
    return this.leftArm.endPivot;
  }

  public getLeftFootSocket(): THREE.Group {
    return this.leftLeg.endPivot;
  }

  public getRightFootSocket(): THREE.Group {
    return this.rightLeg.endPivot;
  }

  public getHeadWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateWorldMatrix(true, false);
    this.headMesh.updateWorldMatrix(true, false);
    return this.headMesh.getWorldPosition(out);
  }

  public getChestWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.torsoPivot.updateWorldMatrix(true, false);
    out.set(0, 0.34, 0);
    return this.torsoPivot.localToWorld(out);
  }

  public getPropWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.twoHandBarbellGroup.visible) {
      this.twoHandBarbellGroup.updateWorldMatrix(true, false);
      return this.twoHandBarbellGroup.getWorldPosition(out);
    }
    this.rightArm.endPivot.updateWorldMatrix(true, false);
    return this.rightArm.endPivot.getWorldPosition(out);
  }

  /**
   * Returns exact world-space cast origin (wand crystal tip if wand is active, else open grimoire rune center).
   */
  public getMagicCastWorldOrigin(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    if (this.magicWandRig.group.visible) {
      return this.magicWandRig.tipAnchor.getWorldPosition(out);
    }
    if (this.floatingGrimoireMount.visible) {
      return this.grimoireRig.tipAnchor.getWorldPosition(out);
    }
    return this.rightArm.endPivot.getWorldPosition(out);
  }

  public update(state: ScientistDrawState): void {
    const app = state.appearance ?? this.appearance;
    if (app !== this.appearance) {
      this.appearance = app;
      this.syncAppearance();
    }

    // Rotate character root to true 3D facingYaw (facing +Z when facingYaw === 0)
    this.root.rotation.y = state.facingYaw;

    // Squash & Stretch at root
    const sqY = Math.max(0.75, state.squashY || 1);
    const sqXZ = 1 / Math.sqrt(sqY);
    this.root.scale.set(sqXZ, sqY, sqXZ);

    // Update Face Atlas UVs (zero texture uploads; legacy superhero hardcoded override removed so ALL expressions render!)
    const isSuperpowerChar = app.outfitStyle === 'superpower_time';
    const isLilacFemaleChar = app.outfitStyle === 'lilac_tee_skirt';
    const isSlimPlanBChar = isSuperpowerChar || isLilacFemaleChar;
    const [eCol, eRow] = resolveEyeCell(
      state.expression,
      state.blink,
      state.pose,
      state.walkPhase,
      state.eyeLookX,
    );
    const eKey = `${eCol}:${eRow}`;
    if (eKey !== this.lastEyeCellKey) {
      this.lastEyeCellKey = eKey;
      applyAtlasCellUV(this.eyesPlate.geometry, eCol, eRow);
    }

    const talking = state.talkPulse > 0.45;
    const [mCol, mRow] = resolveMouthCell(state.expression, talking);
    const mKey = `${mCol}:${mRow}`;
    if (mKey !== this.lastMouthCellKey) {
      this.lastMouthCellKey = mKey;
      applyAtlasCellUV(this.mouthPlate.geometry, mCol, mRow);
    }

    this.sweatGroup.visible =
      !isSlimPlanBChar &&
      (state.expression === 'shocked' ||
        state.expression === 'strained' ||
        state.expression === 'exhausted');

    // Dynamic wet singlet darkening + panic/nausea skin tint + bicep pump
    if (state.wetShirt) {
      this.coatMat.color.set('#64748b');
    } else {
      this.coatMat.color.set(app.coatColor);
    }
    if (state.skinTint) {
      this.skinMat.color.set(state.skinTint);
    } else {
      this.skinMat.color.set(app.skinColor);
    }
    const pump = Math.max(0, state.bicepPump ?? 0);
    const limbBase = isSlimPlanBChar ? 0.62 : 1.0;
    const armBulk = limbBase * (1 + pump * 0.42);
    this.leftArm.upperMesh.scale.set(armBulk, 1, armBulk);
    this.rightArm.upperMesh.scale.set(armBulk, 1, armBulk);
    this.leftArm.jointMesh.scale.setScalar(limbBase);
    this.leftArm.lowerMesh.scale.set(limbBase, 1, limbBase);
    this.rightArm.jointMesh.scale.setScalar(limbBase);
    this.rightArm.lowerMesh.scale.set(limbBase, 1, limbBase);
    this.leftLeg.upperMesh.scale.set(limbBase, 1, limbBase);
    this.leftLeg.jointMesh.scale.setScalar(limbBase);
    this.leftLeg.lowerMesh.scale.set(limbBase, 1, limbBase);
    this.rightLeg.upperMesh.scale.set(limbBase, 1, limbBase);
    this.rightLeg.jointMesh.scale.setScalar(limbBase);
    this.rightLeg.lowerMesh.scale.set(limbBase, 1, limbBase);

    // Headgear visibility + suppress spiky short-hair tufts underneath solid hats so hair never clips
    const showCustomHeadgear =
      (state.hat || (app.headgear !== 'none' && app.headgear !== 'boater')) &&
      app.headgear !== 'none';
    for (const [hKey, hGroup] of Object.entries(this.headgearMap)) {
      hGroup.visible = showCustomHeadgear && hKey === app.headgear;
    }
    const hStyle = app.hairStyle ?? 'short';
    const hasSolidHat =
      showCustomHeadgear &&
      app.headgear !== 'visor' &&
      app.headgear !== 'headband' &&
      app.headgear !== 'heart_headband';
    this.hairShortGroup.visible = hStyle === 'short' && !hasSolidHat;
    this.hairPonytailGroup.visible = hStyle === 'ponytail';
    this.hairSpikyBlondeGroup.visible = hStyle === 'spiky_blonde' && !hasSolidHat;
    this.hairHighPonytailGroup.visible = hStyle === 'high_ponytail_scrunchie' && !hasSolidHat;

    // Held prop, magic weapons & bench support visibility
    const isAnyBarbell =
      state.prop === 'barbell' ||
      state.prop === 'heavy_barbell' ||
      state.prop === 'mega_barbell';
    const showMagicWand =
      state.prop === 'magic_wand' || state.prop === 'grimoire_and_wand';
    const showGrimoire =
      state.prop === 'grimoire' || state.prop === 'grimoire_and_wand';
    for (const [pKey, pGroup] of Object.entries(this.rightPropMap)) {
      if (pKey === 'magic_wand') {
        pGroup.visible = showMagicWand;
      } else if (
        pKey === 'barbell' ||
        pKey === 'heavy_barbell' ||
        pKey === 'mega_barbell' ||
        pKey === 'grimoire' ||
        pKey === 'grimoire_and_wand'
      ) {
        pGroup.visible = false;
      } else {
        pGroup.visible = state.prop === pKey;
      }
    }
    this.floatingGrimoireMount.visible = showGrimoire;
    if (showMagicWand || showGrimoire) {
      const activeMagicEl: MagicElementId = state.magicElement ?? (showMagicWand ? 'lightning' : 'fire');
      const castBoost = state.magicCastBoost ?? 0;
      if (showMagicWand) {
        this.magicWandRig.setElement(activeMagicEl);
        this.magicWandRig.update(state.walkPhase * 0.65, castBoost);
      }
      if (showGrimoire) {
        this.grimoireRig.setElement(activeMagicEl);
        this.grimoireRig.update(state.walkPhase * 0.65, 0.92, castBoost);
      }
    }
    this.leftDumbbellGroup.visible = state.prop === 'dumbbell' && state.pose === 'lift';
    this.twoHandBarbellGroup.visible = isAnyBarbell;
    this.heavyBarbellExtraGroup.visible =
      state.prop === 'heavy_barbell' || state.prop === 'mega_barbell';
    this.megaBarbellExtraGroup.visible = state.prop === 'mega_barbell';
    this.benchSupportGroup.visible = state.pose === 'bench_press';

    // Reset default limb & face rotations
    this.hipPivot.position.set(0, 0.56, 0);
    this.hipPivot.rotation.order = 'XYZ';
    this.hipPivot.rotation.set(0, 0, 0);
    this.torsoPivot.scale.set(1, 1, 1);
    this.torsoPivot.rotation.set(state.torsoLean * 0.85, 0, 0);
    this.neckPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, state.headTilt);
    this.eyesPlate.rotation.set(0, typeof state.eyeLookX === 'number' ? state.eyeLookX * 0.11 : 0, 0);

    this.leftLeg.upperPivot.scale.set(1, 1, 1);
    this.rightLeg.upperPivot.scale.set(1, 1, 1);
    this.leftLeg.endPivot.scale.set(1, 1, 1);
    this.rightLeg.endPivot.scale.set(1, 1, 1);
    this.leftLeg.upperPivot.rotation.set(0, 0, 0.04);
    this.rightLeg.upperPivot.rotation.set(0, 0, -0.04);
    this.leftLeg.lowerPivot.rotation.set(0, 0, 0);
    this.rightLeg.lowerPivot.rotation.set(0, 0, 0);
    this.leftLeg.endPivot.rotation.set(0, 0, 0);
    this.rightLeg.endPivot.rotation.set(0, 0, 0);

    this.leftArm.upperPivot.rotation.set(0.08, 0, -0.18);
    this.leftArm.lowerPivot.rotation.set(-0.22, 0, 0);
    this.rightArm.upperPivot.rotation.set(0.08, 0, 0.18);
    this.rightArm.lowerPivot.rotation.set(-0.22, 0, 0);
    this.rightArm.endPivot.rotation.set(0, 0, 0);
    this.ponytailPivot.rotation.set(Math.sin(state.walkPhase * 0.8) * 0.1, 0, Math.sin(state.walkPhase * 0.6) * 0.08);
    this.highPonytailPivot.rotation.set(
      Math.sin(state.walkPhase * 0.8) * 0.06,
      0,
      Math.sin(state.walkPhase * 0.6) * 0.05,
    );

    const wp = state.walkPhase;
    const isMovingPose =
      state.pose === 'rush' || state.pose === 'cardio_run' || state.pose === 'flee_run';

    if (isMovingPose) {
      const freq = state.pose === 'flee_run' ? 1.38 : 1.0;
      const runSpeed =
        state.pose === 'flee_run' ? 1.48 : state.pose === 'cardio_run' ? 1.2 : 1.12;
      this.applyGroundedLocomotion({
        speed: runSpeed,
        cycle: (wp * freq) / (Math.PI * 2),
        timeSec: wp * 0.25,
        heightScale: this.root.scale.y || 1,
      });
    } else if (state.pose === 'walk') {
      this.applyGroundedLocomotion({
        speed: 0.68,
        cycle: wp / (Math.PI * 2),
        timeSec: wp * 0.25,
        heightScale: this.root.scale.y || 1,
      });
    } else if (state.pose === 'yoga_bend') {
      const breathe = Math.sin(wp * 0.7);
      this.hipPivot.position.set(0, 0.822 + breathe * 0.01, -0.08);
      this.leftLeg.upperPivot.scale.set(1, 1.48, 1);
      this.rightLeg.upperPivot.scale.set(1, 1.48, 1);
      this.leftLeg.endPivot.scale.set(1, 1 / 1.48, 1);
      this.rightLeg.endPivot.scale.set(1, 1 / 1.48, 1);

      const bendAngle = 2.18 + breathe * 0.04;
      this.torsoPivot.rotation.x = bendAngle;
      this.headPivot.rotation.x = 0.28 + breathe * 0.03;
      this.leftArm.upperPivot.rotation.set(-bendAngle + 0.14, 0, -0.1);
      this.rightArm.upperPivot.rotation.set(-bendAngle + 0.14, 0, 0.1);
      this.leftArm.lowerPivot.rotation.set(-0.1, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.1, 0, 0);
      this.ponytailPivot.rotation.x = -bendAngle - 0.15;
    } else if (state.pose === 'inspect') {
      if (isSuperpowerChar && state.prop === 'none') {
        // Confident upright heroic turnaround stance (matches 3-view reference cleanly, zero torso obstruction!)
        const breath = Math.sin(wp * 1.1);
        this.hipPivot.position.set(0, 0.56 + breath * 0.008, 0);
        this.torsoPivot.rotation.set(-0.02 + breath * 0.015, 0, 0);
        this.leftLeg.upperPivot.rotation.set(0, 0.08, 0.06);
        this.rightLeg.upperPivot.rotation.set(0, -0.08, -0.06);
        this.leftArm.upperPivot.rotation.set(0.04, 0, -0.22 - breath * 0.02);
        this.leftArm.lowerPivot.rotation.set(-0.14, 0, 0.12);
        this.rightArm.upperPivot.rotation.set(0.04, 0, 0.22 + breath * 0.02);
        this.rightArm.lowerPivot.rotation.set(-0.14, 0, -0.12);
      } else if (isLilacFemaleChar && state.prop === 'none') {
        // Confident hands-on-hips turnaround stance matching Female Stickman FRONT VIEW!
        const breath = Math.sin(wp * 1.1);
        this.hipPivot.position.set(0, 0.56 + breath * 0.007, 0);
        this.torsoPivot.rotation.set(-0.02 + breath * 0.014, 0, 0);
        this.leftLeg.upperPivot.rotation.set(0, 0.06, 0.08);
        this.rightLeg.upperPivot.rotation.set(0, -0.06, -0.08);
        this.leftArm.upperPivot.rotation.set(0.08, 0.0, -0.68 - breath * 0.02);
        this.leftArm.lowerPivot.rotation.set(-0.18, 0, 1.32);
        this.rightArm.upperPivot.rotation.set(0.08, 0.0, 0.68 + breath * 0.02);
        this.rightArm.lowerPivot.rotation.set(-0.18, 0, -1.32);
      } else {
        this.torsoPivot.rotation.x = 0.12;
        this.rightArm.upperPivot.rotation.set(-0.92, -0.18, 0.16);
        this.rightArm.lowerPivot.rotation.set(-0.85, 0, 0);
        this.leftArm.upperPivot.rotation.set(0.14, 0, -0.18);
      }
    } else if (state.pose === 'stack') {
      const reach = Math.sin(wp) * 0.12;
      this.torsoPivot.rotation.x = 0.08;
      this.leftArm.upperPivot.rotation.set(-0.85 + reach, 0.24, -0.1);
      this.rightArm.upperPivot.rotation.set(-0.92 - reach, -0.24, 0.1);
      this.leftArm.lowerPivot.rotation.set(-0.75, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.75, 0, 0);
    } else if (state.pose === 'drop_jaw') {
      this.torsoPivot.rotation.x = -0.14;
      this.headPivot.rotation.x = -0.12;
      this.leftArm.upperPivot.rotation.set(-1.35, 0.35, -0.45);
      this.leftArm.lowerPivot.rotation.set(-1.25, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.65, -0.25, 0.42);
      this.rightArm.lowerPivot.rotation.set(-0.85, 0, 0);
    } else if (state.pose === 'scratch') {
      this.headPivot.rotation.z = 0.14;
      this.rightArm.upperPivot.rotation.set(-1.75, -0.25, 0.85);
      this.rightArm.lowerPivot.rotation.set(-1.65, 0, -0.4);
    } else if (state.pose === 'point_up' || state.pose === 'present') {
      this.torsoPivot.rotation.x = -0.08;
      this.rightArm.upperPivot.rotation.set(-1.55, 0, 0.35);
      this.rightArm.lowerPivot.rotation.set(-0.35, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.18, 0, -0.26);
    } else if (state.pose === 'lift') {
      const curl = Math.sin(wp) * 0.5 + 0.5;
      this.leftLeg.upperPivot.rotation.z = 0.14;
      this.rightLeg.upperPivot.rotation.z = -0.14;
      this.leftArm.upperPivot.rotation.set(-0.35 - curl * 0.45, 0, -0.35);
      this.rightArm.upperPivot.rotation.set(-0.35 - curl * 0.45, 0, 0.35);
      this.leftArm.lowerPivot.rotation.set(-0.45 - curl * 1.45, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.45 - curl * 1.45, 0, 0);
    } else if (state.pose === 'bench_press') {
      const press = 0.5 - 0.5 * Math.cos(wp);
      this.hipPivot.position.set(0, 0.45, -0.14);
      this.torsoPivot.rotation.set(-Math.PI * 0.5 + 0.04, 0, 0);
      this.headPivot.rotation.set(0.22, 0, state.headTilt);

      // Feet planted wide on floor, knees bent over bench edge
      this.leftLeg.upperPivot.rotation.set(-1.32, 0, 0.16);
      this.rightLeg.upperPivot.rotation.set(-1.32, 0, -0.16);
      this.leftLeg.lowerPivot.rotation.set(1.36, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.36, 0, 0);

      // Vertical bar press from chest hover to full lockout
      const upperX = THREE.MathUtils.lerp(-0.74, -1.60, press);
      const flareZ = THREE.MathUtils.lerp(0.54, 0.14, press);
      const elbowX = THREE.MathUtils.lerp(-1.38, -0.06, press);
      this.leftArm.upperPivot.rotation.set(upperX, 0, -flareZ);
      this.rightArm.upperPivot.rotation.set(upperX, 0, flareZ);
      this.leftArm.lowerPivot.rotation.set(elbowX, 0, 0);
      this.rightArm.lowerPivot.rotation.set(elbowX, 0, 0);
      this.ponytailPivot.rotation.x = 0.35;
    } else if (state.pose === 'deadlift') {
      const lift = 0.5 - 0.5 * Math.cos(wp);
      const hipY = THREE.MathUtils.lerp(0.48, 0.56, lift);
      const hipZ = THREE.MathUtils.lerp(-0.11, 0, lift);
      this.hipPivot.position.set(0, hipY, hipZ);

      const torsoX = THREE.MathUtils.lerp(0.95, -0.04, lift);
      this.torsoPivot.rotation.set(torsoX, 0, 0);
      this.headPivot.rotation.set(THREE.MathUtils.lerp(-0.58, 0.04, lift), 0, state.headTilt);

      const thighX = THREE.MathUtils.lerp(-0.62, -0.04, lift);
      const kneeX = THREE.MathUtils.lerp(0.92, 0.05, lift);
      this.leftLeg.upperPivot.rotation.set(thighX, 0, 0.11);
      this.rightLeg.upperPivot.rotation.set(thighX, 0, -0.11);
      this.leftLeg.lowerPivot.rotation.set(kneeX, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(kneeX, 0, 0);

      // Arms hang vertically downward in front of shins/thighs to grip the barbell
      const armX = -torsoX - THREE.MathUtils.lerp(0.11, 0.09, lift);
      this.leftArm.upperPivot.rotation.set(armX, 0, -0.09);
      this.rightArm.upperPivot.rotation.set(armX, 0, 0.09);
      this.leftArm.lowerPivot.rotation.set(-0.06, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.06, 0, 0);
      this.ponytailPivot.rotation.x = -torsoX * 0.45 + 0.12;
    } else if (state.pose === 'punch') {
      const jab = Math.sin(wp);
      const rExt = Math.max(0, jab);
      const lExt = Math.max(0, -jab);
      this.torsoPivot.rotation.y = jab * 0.22;
      this.leftArm.upperPivot.rotation.set(-0.9 - lExt * 0.55, 0.2, -0.22);
      this.leftArm.lowerPivot.rotation.set(-1.45 + lExt * 1.25, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.9 - rExt * 0.55, -0.2, 0.22);
      this.rightArm.lowerPivot.rotation.set(-1.45 + rExt * 1.25, 0, 0);
    } else if (state.pose === 'stretch') {
      const sway = Math.sin(wp * 0.7) * 0.18;
      this.torsoPivot.rotation.z = sway;
      this.leftArm.upperPivot.rotation.set(-2.55, 0, -0.32 + sway * 0.4);
      this.rightArm.upperPivot.rotation.set(-2.55, 0, 0.32 + sway * 0.4);
      this.leftArm.lowerPivot.rotation.set(-0.22, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.22, 0, 0);
    } else if (state.pose === 'phone_check') {
      // Hold phone PERFECTLY VERTICALLY at chest/chin level and look right at the screen
      this.headPivot.rotation.set(0.14, 0.14, state.headTilt);
      this.eyesPlate.rotation.y = 0.06;
      this.rightArm.upperPivot.rotation.set(-1.02, -0.30, 0.18);
      this.rightArm.lowerPivot.rotation.set(-1.32, 0.16, 0);
      if (state.expression === 'shocked') {
        this.leftArm.upperPivot.rotation.set(-1.35, 0.32, -0.25);
        this.leftArm.lowerPivot.rotation.set(-1.35, 0, 0);
      } else {
        this.leftArm.upperPivot.rotation.set(-0.82, 0.32, -0.26);
        this.leftArm.lowerPivot.rotation.set(-1.08, 0, 0);
      }
    } else if (state.pose === 'sneak_photo') {
      // Crouch forward and hold phone PERFECTLY VERTICALLY with rear camera aimed outward at target
      this.torsoPivot.rotation.x = 0.26;
      this.hipPivot.position.y = 0.51;
      this.leftLeg.upperPivot.rotation.x = -0.26;
      this.rightLeg.upperPivot.rotation.x = -0.18;
      this.leftLeg.lowerPivot.rotation.x = 0.45;
      this.rightLeg.lowerPivot.rotation.x = 0.38;
      this.rightArm.upperPivot.rotation.set(-1.32, -0.14, 0.08);
      this.rightArm.lowerPivot.rotation.set(-0.56, 0, 0);
    } else if (state.pose === 'look_around') {
      // Both head peeks left/right AND eyes dart sharply left & right!
      const peek = Math.sin(wp * 1.15);
      const eyeDart = Math.sin(wp * 2.1);
      this.torsoPivot.rotation.x = 0.14;
      this.headPivot.rotation.y = peek * 0.42;
      this.eyesPlate.rotation.y = eyeDart * 0.11;
      this.rightArm.upperPivot.rotation.set(-1.15, -0.18, 0.28);
      this.rightArm.lowerPivot.rotation.set(-1.25, 0, 0);
    } else if (state.pose === 'shoulder_roll') {
      const c = Math.sin(wp);
      const s = Math.cos(wp);
      this.torsoPivot.rotation.set(0.05, 0, s * 0.05);
      this.headPivot.rotation.set(0, 0, -s * 0.05);
      this.leftArm.upperPivot.rotation.set(-0.62 + c * 0.55, 0, -0.58 - s * 0.28);
      this.rightArm.upperPivot.rotation.set(-0.62 - c * 0.55, 0, 0.58 + s * 0.28);
      this.leftArm.lowerPivot.rotation.set(-1.25, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-1.25, 0, 0);
    } else if (state.pose === 'leg_stretch') {
      const pulse = Math.sin(wp * 0.75);
      this.hipPivot.position.set(pulse * 0.07, 0.45, 0);
      this.torsoPivot.rotation.set(0.34, 0, -pulse * 0.16);
      this.headPivot.rotation.set(-0.18, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.28, 0, 0.52);
      this.leftLeg.lowerPivot.rotation.set(0.56, 0, 0);
      this.rightLeg.upperPivot.rotation.set(-0.1, 0, -0.64);
      this.rightLeg.lowerPivot.rotation.set(0.14, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.78, 0.15, -0.2);
      this.rightArm.upperPivot.rotation.set(-0.78, -0.15, 0.2);
      this.leftArm.lowerPivot.rotation.set(-0.18, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.18, 0, 0);
    } else if (state.pose === 'log_roll') {
      // Stiff wooden-log body lying flat across Z and barrel-rolling horizontally left/right along X
      this.hipPivot.position.set(0, 0.295, -0.05);
      this.hipPivot.rotation.order = 'XZY';
      this.hipPivot.rotation.set(Math.PI / 2, wp, 0);
      this.torsoPivot.rotation.set(0, 0, 0);
      this.headPivot.rotation.set(0, 0, 0);
      this.leftLeg.upperPivot.rotation.set(0, 0, 0.02);
      this.rightLeg.upperPivot.rotation.set(0, 0, -0.02);
      this.leftLeg.lowerPivot.rotation.set(0, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.03, 0, -0.05);
      this.rightArm.upperPivot.rotation.set(0.03, 0, 0.05);
      this.leftArm.lowerPivot.rotation.set(-0.04, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.04, 0, 0);
    } else if (state.pose === 'pec_fly') {
      // Seated upright on pec deck squeezing fly arms inward 1:1 with machine cycle
      const squeeze = Math.sin(wp) * 0.5 + 0.5;
      this.hipPivot.position.set(0, 0.48, 0);
      this.torsoPivot.rotation.set(0.02, 0, 0);
      this.headPivot.rotation.set(0.04, 0, 0);
      this.leftLeg.upperPivot.rotation.set(-1.46, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-1.46, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(1.52, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.52, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.42, -0.68 + squeeze * 0.62, -0.25);
      this.rightArm.upperPivot.rotation.set(-1.42, 0.68 - squeeze * 0.62, 0.25);
      this.leftArm.lowerPivot.rotation.set(-0.92, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.92, 0, 0);
    } else if (state.pose === 'lat_pulldown') {
      // Seated upright under thigh pad, gripping & pulling overhead lat bar down smoothly
      const pull = Math.sin(wp) * 0.5 + 0.5;
      this.hipPivot.position.set(0, 0.5, 0);
      this.torsoPivot.rotation.set(-0.05, 0, 0);
      this.headPivot.rotation.set(0.04, 0, 0);
      this.leftLeg.upperPivot.rotation.set(-1.46, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-1.46, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(1.52, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.52, 0, 0);
      this.leftArm.upperPivot.rotation.set(-2.55 + pull * 0.65, 0, -0.44 - pull * 0.14);
      this.rightArm.upperPivot.rotation.set(-2.55 + pull * 0.65, 0, 0.44 + pull * 0.14);
      this.leftArm.lowerPivot.rotation.set(-0.28 - pull * 0.95, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.28 - pull * 0.95, 0, 0);
    } else if (state.pose === 'elliptical_stride') {
      // Standing upright gripping alternating swinging elliptical arms + gliding stride
      const swing = Math.sin(wp);
      this.hipPivot.position.set(0, 0.56 + Math.cos(wp) * 0.03, 0);
      this.torsoPivot.rotation.set(0.08, 0, 0);
      this.leftLeg.upperPivot.rotation.set(-swing * 0.45, 0, 0.08);
      this.rightLeg.upperPivot.rotation.set(swing * 0.45, 0, -0.08);
      this.leftLeg.lowerPivot.rotation.set(Math.max(0.15, swing * 0.5), 0, 0);
      this.rightLeg.lowerPivot.rotation.set(Math.max(0.15, -swing * 0.5), 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.85 + swing * 0.35, 0, -0.22);
      this.rightArm.upperPivot.rotation.set(-0.85 - swing * 0.35, 0, 0.22);
      this.leftArm.lowerPivot.rotation.set(-0.65, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.65, 0, 0);
    } else if (state.pose === 'pack_mat') {
      const rollLoop = Math.sin(wp * 1.4) * 0.18;
      this.hipPivot.position.set(0, 0.34, -0.06);
      this.torsoPivot.rotation.set(0.68 + rollLoop * 0.22, 0, 0);
      this.headPivot.rotation.set(-0.34, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.96, 0, 0.16);
      this.rightLeg.upperPivot.rotation.set(-0.96, 0, -0.16);
      this.leftLeg.lowerPivot.rotation.set(1.66, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.66, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.34 - rollLoop, 0.12, -0.12);
      this.rightArm.upperPivot.rotation.set(-1.34 + rollLoop, -0.12, 0.12);
      this.leftArm.lowerPivot.rotation.set(-0.35, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.35, 0, 0);
    } else if (state.pose === 'head_shake') {
      const shake = Math.sin(wp * 2.4);
      this.torsoPivot.rotation.set(-0.06, 0, 0);
      this.headPivot.rotation.set(-0.05, shake * 0.42, shake * 0.09);
      this.leftArm.upperPivot.rotation.set(-0.85, 0.28, -0.46);
      this.rightArm.upperPivot.rotation.set(-0.85, -0.28, 0.46);
      this.leftArm.lowerPivot.rotation.set(-0.95, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.95, 0, 0);
    } else if (state.pose === 'phone_zombie_walk') {
      const stride = Math.sin(wp);
      const swingVel = Math.cos(wp);
      const hipLift = (Math.cos(wp * 2) * 0.5 + 0.5) * 0.018;
      this.hipPivot.position.y = 0.556 + hipLift;
      this.hipPivot.rotation.z = stride * 0.026;
      this.torsoPivot.rotation.set(0.11, stride * 0.045, -stride * 0.02);
      this.headPivot.rotation.set(0.32, 0.04, state.headTilt * 0.35);
      this.eyesPlate.rotation.y = 0.04;
      this.leftLeg.upperPivot.rotation.x = -stride * 0.40;
      this.rightLeg.upperPivot.rotation.x = stride * 0.40;
      this.leftLeg.lowerPivot.rotation.x = Math.max(0, swingVel) * 0.62 + Math.max(0, -stride) * 0.1 + 0.05;
      this.rightLeg.lowerPivot.rotation.x = Math.max(0, -swingVel) * 0.62 + Math.max(0, stride) * 0.1 + 0.05;
      this.leftLeg.endPivot.rotation.x = stride * 0.14;
      this.rightLeg.endPivot.rotation.x = -stride * 0.14;
      this.rightArm.upperPivot.rotation.set(-0.98, -0.26, 0.16);
      this.rightArm.lowerPivot.rotation.set(-1.24, 0.14, 0);
      this.leftArm.upperPivot.rotation.set(stride * 0.24 + 0.06, 0, -0.18);
      this.leftArm.lowerPivot.rotation.set(-0.28, 0, 0);
    } else if (state.pose === 'look_sky') {
      const sway = Math.sin(wp * 0.65);
      this.hipPivot.position.y = 0.56 + Math.abs(sway) * 0.008;
      this.torsoPivot.rotation.set(-0.15, sway * 0.05, 0);
      // Distinct upward sky-gaze head pitch so it clearly shows looking up at the sky
      this.headPivot.rotation.set(-0.74 + sway * 0.04, Math.sin(wp * 0.42) * 0.12, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.08, 0, 0.07);
      this.rightLeg.upperPivot.rotation.set(0.08, 0, -0.07);
      this.leftLeg.lowerPivot.rotation.set(0.12, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.06, 0, 0);
      // Lower phone absently down near waist as citizen breaks the rule & stares upward
      this.rightArm.upperPivot.rotation.set(-0.38, -0.12, 0.22);
      this.rightArm.lowerPivot.rotation.set(-0.48, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.12, 0, -0.22);
      this.leftArm.lowerPivot.rotation.set(-0.24, 0, 0);
    } else if (state.pose === 'collar_shock') {
      const zap = Math.sin(wp * 6.5);
      const jolt = Math.cos(wp * 8.0);
      this.hipPivot.position.set(zap * 0.025, 0.51 + Math.abs(jolt) * 0.04, 0);
      this.torsoPivot.rotation.set(-0.18 + jolt * 0.08, 0, zap * 0.12);
      this.headPivot.rotation.set(-0.38, zap * 0.14, zap * 0.18);
      this.leftLeg.upperPivot.rotation.set(-0.35, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-0.35, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(0.55, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.55, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.1 + jolt * 0.25, 0.2, -0.65 - zap * 0.22);
      this.rightArm.upperPivot.rotation.set(-1.1 - jolt * 0.25, -0.2, 0.65 + zap * 0.22);
      this.leftArm.lowerPivot.rotation.set(-0.75, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.75, 0, 0);
    } else if (state.pose === 'lightning_strike') {
      const jolt = Math.sin(wp * 5.2);
      this.hipPivot.position.set(-0.04 + jolt * 0.02, 0.50, 0);
      this.torsoPivot.rotation.set(0.1, 0.18, -0.24 + jolt * 0.08);
      this.headPivot.rotation.set(0.18, -0.24, jolt * 0.14);
      this.leftLeg.upperPivot.rotation.set(-0.32, 0, 0.16);
      this.rightLeg.upperPivot.rotation.set(-0.18, 0, -0.18);
      this.leftLeg.lowerPivot.rotation.set(0.45, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.32, 0, 0);
      // Left hand clutches scorched neck collar while right arm flinches out
      this.leftArm.upperPivot.rotation.set(-1.45, 0.35, -0.12);
      this.leftArm.lowerPivot.rotation.set(-1.55, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.65, -0.2, 0.52);
      this.rightArm.lowerPivot.rotation.set(-0.45, 0, 0);
    } else if (state.pose === 'smug_stroll') {
      const stride = Math.sin(wp);
      const swingVel = Math.cos(wp);
      const hipLift = (Math.cos(wp * 2) * 0.5 + 0.5) * 0.024;
      this.hipPivot.position.y = 0.556 + hipLift;
      this.hipPivot.rotation.z = stride * 0.036;
      this.torsoPivot.rotation.set(-0.05, stride * 0.08, -stride * 0.028);
      this.headPivot.rotation.set(-0.06, Math.sin(wp * 0.55) * 0.18, -0.04 + swingVel * 0.025);
      this.leftLeg.upperPivot.rotation.x = -stride * 0.45;
      this.rightLeg.upperPivot.rotation.x = stride * 0.45;
      this.leftLeg.lowerPivot.rotation.x = Math.max(0, swingVel) * 0.7 + Math.max(0, -stride) * 0.12 + 0.05;
      this.rightLeg.lowerPivot.rotation.x = Math.max(0, -swingVel) * 0.7 + Math.max(0, stride) * 0.12 + 0.05;
      this.leftLeg.endPivot.rotation.x = stride * 0.16;
      this.rightLeg.endPivot.rotation.x = -stride * 0.16;
      this.rightArm.upperPivot.rotation.set(-0.88, -0.22, 0.18);
      this.rightArm.lowerPivot.rotation.set(-1.12, 0.14, 0);
      this.leftArm.upperPivot.rotation.set(stride * 0.44, 0, -0.24);
      this.leftArm.lowerPivot.rotation.set(-0.38 - Math.max(0, stride) * 0.15, 0, 0);
    } else if (state.pose === 'reveal_laugh') {
      const laughBounce = Math.abs(Math.sin(wp * 2.2));
      this.hipPivot.position.y = 0.56 + laughBounce * 0.032;
      this.torsoPivot.rotation.set(-0.14 + laughBounce * 0.06, Math.sin(wp * 0.8) * 0.12, 0);
      this.headPivot.rotation.set(-0.12 - laughBounce * 0.08, 0, Math.sin(wp * 1.6) * 0.07);
      // Lower prop casually down by waist & point / wave cheerily with left arm
      this.rightArm.upperPivot.rotation.set(-0.22, -0.1, 0.34);
      this.rightArm.lowerPivot.rotation.set(-0.48, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.32 - laughBounce * 0.2, 0.25, -0.45);
      this.leftArm.lowerPivot.rotation.set(-0.62, 0, 0);
    } else if (state.pose === 'sit_sofa') {
      const laugh = Math.sin(wp * 2.4);
      this.hipPivot.position.set(0, 0.54 + Math.abs(laugh) * 0.012, 0.12);
      this.torsoPivot.rotation.set(-0.08 + laugh * 0.05, 0, Math.sin(wp * 1.1) * 0.04);
      this.headPivot.rotation.set(-0.04 + laugh * 0.05, 0, Math.sin(wp * 1.4) * 0.05);
      // Thighs sit squarely on top of cushions and shins drop cleanly in front of sofa edge
      this.leftLeg.upperPivot.rotation.set(-1.48, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-1.48, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(1.5, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.5, 0, 0);
      // Animated laughing & pointing arms toward TV screen
      this.leftArm.upperPivot.rotation.set(-0.95 + laugh * 0.18, 0.16, -0.34);
      this.leftArm.lowerPivot.rotation.set(-0.52, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.55, -0.18, 0.3);
      this.rightArm.lowerPivot.rotation.set(-0.88, 0, 0);
    } else if (state.pose === 'chat_talk') {
      // Relaxed standing speaker gesturing expressively face-to-face without any phone
      const gA = Math.sin(wp * 1.4);
      const gB = Math.cos(wp * 1.1);
      const nod = Math.sin(wp * 1.8) * 0.09;
      this.hipPivot.position.set(gB * 0.015, 0.56 + Math.abs(gA) * 0.012, 0);
      this.torsoPivot.rotation.set(0.06 + nod * 0.3, gB * 0.07, 0);
      this.headPivot.rotation.set(0.04 + nod, gA * 0.08, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.04, 0, 0.08);
      this.rightLeg.upperPivot.rotation.set(0.04, 0, -0.08);
      this.leftArm.upperPivot.rotation.set(-0.68 + gA * 0.28, 0.22, -0.26);
      this.leftArm.lowerPivot.rotation.set(-1.12 + gB * 0.25, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.72 - gB * 0.28, -0.24, 0.26);
      this.rightArm.lowerPivot.rotation.set(-1.08 + gA * 0.28, 0, 0);
    } else if (state.pose === 'chat_listen') {
      // Casual conversational listener nodding warmly, one hand relaxed on hip & other nodding along
      const sway = Math.sin(wp * 0.9);
      const nod = Math.sin(wp * 1.6) * 0.12;
      this.hipPivot.position.set(sway * 0.016, 0.56, 0);
      this.torsoPivot.rotation.set(-0.04, -0.08 + sway * 0.04, sway * 0.04);
      this.headPivot.rotation.set(0.08 + nod, sway * 0.06, 0.06 + state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.08, 0, 0.1);
      this.rightLeg.upperPivot.rotation.set(0.06, 0, -0.06);
      this.leftLeg.lowerPivot.rotation.set(0.12, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.22, 0.12, -0.44);
      this.leftArm.lowerPivot.rotation.set(-1.18, 0, -0.35);
      this.rightArm.upperPivot.rotation.set(-0.52 + Math.cos(wp * 1.2) * 0.18, -0.18, 0.22);
      this.rightArm.lowerPivot.rotation.set(-0.88 + sway * 0.18, 0, 0);
    } else if (state.pose === 'face_stare') {
      // Frozen tense eye-to-eye stare: leaning slightly forward, hands lowered in sudden realization
      const micro = Math.sin(wp * 2.2) * 0.025;
      this.hipPivot.position.set(0, 0.56, 0);
      this.torsoPivot.rotation.set(0.11 + micro, 0, 0);
      this.headPivot.rotation.set(-0.04 - micro, 0, state.headTilt * 0.4);
      this.leftLeg.upperPivot.rotation.set(-0.08, 0, 0.07);
      this.rightLeg.upperPivot.rotation.set(0.08, 0, -0.07);
      this.leftArm.upperPivot.rotation.set(0.12, 0.1, -0.24 - Math.abs(micro));
      this.leftArm.lowerPivot.rotation.set(-0.28, 0, 0);
      this.rightArm.upperPivot.rotation.set(0.14, -0.1, 0.24 + Math.abs(micro));
      this.rightArm.lowerPivot.rotation.set(-0.32, 0, 0);
    } else if (state.pose === 'overhead_press') {
      // Push barbell smoothly from front chest rack up to full overhead lockout
      const press = 0.5 - 0.5 * Math.cos(wp);
      const jitter = state.expression === 'strained' ? Math.sin(wp * 14) * 0.014 : 0;
      this.hipPivot.position.set(jitter, 0.55 + press * 0.025, 0);
      this.torsoPivot.rotation.set(-0.08 * press, 0, jitter * 1.4);
      this.headPivot.rotation.set(-0.08 * press, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.08 + press * 0.06, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-0.08 + press * 0.06, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(0.14 - press * 0.1, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.14 - press * 0.1, 0, 0);
      const armX = THREE.MathUtils.lerp(-1.05, -2.92, press);
      const armZ = THREE.MathUtils.lerp(0.45, 0.18, press);
      const elbowX = THREE.MathUtils.lerp(-1.45, -0.12, press);
      this.leftArm.upperPivot.rotation.set(armX, 0, -armZ);
      this.rightArm.upperPivot.rotation.set(armX, 0, armZ);
      this.leftArm.lowerPivot.rotation.set(elbowX, 0, 0);
      this.rightArm.lowerPivot.rotation.set(elbowX, 0, 0);
    } else if (state.pose === 'squat_heavy') {
      // Heavy barbell squat down and up with straining knees
      const depth = 0.5 - 0.5 * Math.cos(wp);
      const shiver = Math.sin(wp * 16) * 0.015 * depth;
      this.hipPivot.position.set(shiver, THREE.MathUtils.lerp(0.55, 0.34, depth), -depth * 0.12);
      this.torsoPivot.rotation.set(THREE.MathUtils.lerp(0.08, 0.42, depth), 0, shiver);
      this.headPivot.rotation.set(-0.18 * depth, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-1.18 * depth, 0, 0.18);
      this.rightLeg.upperPivot.rotation.set(-1.18 * depth, 0, -0.18);
      this.leftLeg.lowerPivot.rotation.set(1.78 * depth, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.78 * depth, 0, 0);
      // Hands gripping heavy bar at upper shoulder height
      this.leftArm.upperPivot.rotation.set(-1.25, 0, -0.68);
      this.rightArm.upperPivot.rotation.set(-1.25, 0, 0.68);
      this.leftArm.lowerPivot.rotation.set(-1.55, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-1.55, 0, 0);
    } else if (state.pose === 'spot_barbell') {
      // Trainer spotting beside barbell: athletic knee bend, hands pulsing upward cheering
      const spot = 0.5 - 0.5 * Math.cos(wp);
      this.hipPivot.position.set(0, THREE.MathUtils.lerp(0.54, 0.44, spot), 0);
      this.torsoPivot.rotation.set(0.18 + spot * 0.14, 0, 0);
      this.leftLeg.upperPivot.rotation.set(-0.45 * spot, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-0.45 * spot, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(0.65 * spot, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.65 * spot, 0, 0);
      const liftArm = THREE.MathUtils.lerp(-1.25, -1.78, 1 - spot);
      this.leftArm.upperPivot.rotation.set(liftArm, 0.18, -0.24);
      this.rightArm.upperPivot.rotation.set(liftArm, -0.18, 0.24);
      this.leftArm.lowerPivot.rotation.set(-0.75, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.75, 0, 0);
    } else if (state.pose === 'pushup') {
      // Grounded horizontal athletic push-up: hands & toes stay cleanly on y ≈ 0.03 with full side silhouette
      const push = 0.5 + 0.5 * Math.sin(wp * 2.6);
      this.hipPivot.position.set(0, 0.21 + push * 0.10, -0.06);
      this.hipPivot.rotation.set(1.38 - push * 0.16, 0, 0);
      this.torsoPivot.rotation.set(-0.04, 0, 0);
      this.headPivot.rotation.set(-1.02 + push * 0.12, 0, 0);
      this.leftLeg.upperPivot.rotation.set(0.24 + push * 0.06, 0, 0.06);
      this.rightLeg.upperPivot.rotation.set(0.24 + push * 0.06, 0, -0.06);
      this.leftLeg.lowerPivot.rotation.set(0.08, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.08, 0, 0);
      const armPitch = THREE.MathUtils.lerp(-1.12, -1.30, push);
      const armSpread = THREE.MathUtils.lerp(0.46, 0.14, push);
      const elbowBend = THREE.MathUtils.lerp(-0.82, -0.08, push);
      this.leftArm.upperPivot.rotation.set(armPitch, 0, -armSpread);
      this.rightArm.upperPivot.rotation.set(armPitch, 0, armSpread);
      this.leftArm.lowerPivot.rotation.set(elbowBend, 0, 0);
      this.rightArm.lowerPivot.rotation.set(elbowBend, 0, 0);
    } else if (state.pose === 'chug_soda') {
      // Seated blissfully drinking: both hands brought INWARD to x=0 so bottle aims straight into center mouth!
      const kick = Math.sin(wp * 2.4);
      const gulp = Math.sin(wp * 3.8) * 0.045;
      this.hipPivot.position.set(0, 0.44, 0.04);
      this.torsoPivot.rotation.set(-0.20 + gulp, 0, 0);
      this.headPivot.rotation.set(-0.48 + gulp * 1.3, 0, state.headTilt * 0.4);
      this.leftLeg.upperPivot.rotation.set(-1.35 + kick * 0.16, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-1.35 - kick * 0.16, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(1.18 - kick * 0.28, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.18 + kick * 0.28, 0, 0);
      // Negative Rz on rightArm (and positive Rz on leftArm) pulls both hands squarely to centerline x = 0!
      this.rightArm.upperPivot.rotation.set(-1.52, 0, -0.56);
      this.rightArm.lowerPivot.rotation.set(-1.18 + gulp * 1.1, 0, -0.20);
      this.leftArm.upperPivot.rotation.set(-1.46, 0, 0.56);
      this.leftArm.lowerPivot.rotation.set(-1.16, 0, 0.20);
    } else if (state.pose === 'chug_soda_wild') {
      // Fast energetic ragdoll-style chugging (Scene 19): bottle stays aimed at center mouth while body bounces wildly
      const kick = Math.sin(wp * 3.8);
      const gulp = Math.sin(wp * 4.6);
      const wob = Math.cos(wp * 3.1);
      this.hipPivot.position.set(wob * 0.032, 0.44 + Math.abs(gulp) * 0.042, 0.04);
      this.torsoPivot.rotation.set(-0.24 + gulp * 0.14, wob * 0.10, wob * 0.12);
      this.headPivot.rotation.set(-0.52 + gulp * 0.20, wob * 0.12, -wob * 0.14);
      this.leftLeg.upperPivot.rotation.set(-1.28 + kick * 0.34, 0, 0.18);
      this.rightLeg.upperPivot.rotation.set(-1.28 - kick * 0.34, 0, -0.18);
      this.leftLeg.lowerPivot.rotation.set(1.05 - kick * 0.52, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.05 + kick * 0.52, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.56 + gulp * 0.14, 0, -0.56);
      this.rightArm.lowerPivot.rotation.set(-1.16 + gulp * 0.20, 0, -0.20);
      this.leftArm.upperPivot.rotation.set(-1.44 - gulp * 0.18, 0, 0.54);
      this.leftArm.lowerPivot.rotation.set(-1.16 + gulp * 0.22, 0, 0.20);
    } else if (state.pose === 'pat_shoulder') {
      // Friendly trainer standing beside Klien rhythmically patting his shoulder (Scene 12)
      const pat = 0.5 + 0.5 * Math.sin(wp * 3.4);
      this.torsoPivot.rotation.set(0.14, 0.28, 0.05);
      this.headPivot.rotation.set(0.12, 0.14, 0.06);
      this.rightArm.upperPivot.rotation.set(-1.12 + pat * 0.22, -0.52, 0.42);
      this.rightArm.lowerPivot.rotation.set(-0.72 + pat * 0.28, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.22, 0.12, -0.34);
      this.leftArm.lowerPivot.rotation.set(-0.75, 0, 0);
    } else if (state.pose === 'vomit_bucket') {
      // Hunched deeply forward over floor bucket wretching (Scene 23)
      const heave = Math.sin(wp * 4.4);
      this.hipPivot.position.set(0, 0.47, 0);
      this.torsoPivot.rotation.set(0.84 + heave * 0.1, 0, Math.sin(wp * 2.2) * 0.04);
      this.headPivot.rotation.set(0.32 + heave * 0.14, 0, 0);
      this.leftLeg.upperPivot.rotation.set(-0.56, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-0.56, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(0.76, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.76, 0, 0);
      // Hands gripping knees tightly while hunched forward
      this.leftArm.upperPivot.rotation.set(-0.34, 0.16, -0.22);
      this.rightArm.upperPivot.rotation.set(-0.34, -0.16, 0.22);
      this.leftArm.lowerPivot.rotation.set(-0.42, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.42, 0, 0);
    } else if (state.pose === 'panic_head') {
      // Hands clutching head in full panic, trembling violently
      const shake = Math.sin(wp * 7.5);
      this.hipPivot.position.set(shake * 0.018, 0.54, 0);
      this.torsoPivot.rotation.set(-0.08, 0, shake * 0.08);
      this.headPivot.rotation.set(0.06, shake * 0.22, shake * 0.12);
      this.leftArm.upperPivot.rotation.set(-1.68, 0.38, -0.78);
      this.rightArm.upperPivot.rotation.set(-1.68, -0.38, 0.78);
      this.leftArm.lowerPivot.rotation.set(-1.82, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-1.82, 0, 0);
    } else if (state.pose === 'stomach_ache') {
      // Hunched clutching bloated pulsing belly in agony
      const pulse = 0.5 + 0.5 * Math.sin(wp * 3.8);
      this.hipPivot.position.set(0, 0.49, 0);
      this.torsoPivot.rotation.set(0.36, 0, Math.sin(wp * 5.2) * 0.05);
      this.torsoPivot.scale.set(1 + pulse * 0.32, 1, 1 + pulse * 0.42);
      this.headPivot.rotation.set(0.24, 0, Math.sin(wp * 3.0) * 0.15);
      this.leftLeg.upperPivot.rotation.set(-0.28, 0, -0.06);
      this.rightLeg.upperPivot.rotation.set(-0.28, 0, 0.06);
      this.leftLeg.lowerPivot.rotation.set(0.45, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.45, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.72, 0.48, -0.18);
      this.rightArm.upperPivot.rotation.set(-0.72, -0.48, 0.18);
      this.leftArm.lowerPivot.rotation.set(-1.18, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-1.18, 0, 0);
    } else if (state.pose === 'sit_bench_pant') {
      // Collapsed sitting on gym bench panting heavily (chest scale-y heave)
      const pant = 0.5 + 0.5 * Math.sin(wp * 3.2);
      this.hipPivot.position.set(0, 0.44, 0.05);
      this.torsoPivot.rotation.set(0.26 + pant * 0.06, 0, 0);
      this.torsoPivot.scale.set(1, 1 + pant * 0.09, 1 + pant * 0.05);
      this.headPivot.rotation.set(0.22 - pant * 0.16, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-1.42, 0, 0.18);
      this.rightLeg.upperPivot.rotation.set(-1.42, 0, -0.18);
      this.leftLeg.lowerPivot.rotation.set(1.45, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.45, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.52, 0.12, -0.22);
      this.rightArm.upperPivot.rotation.set(-0.52, -0.12, 0.22);
      this.leftArm.lowerPivot.rotation.set(-0.35, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.35, 0, 0);
    } else if (state.pose === 'write_clipboard') {
      // Scribbling progress notes intently on white paper facing Trainer
      const scribbleX = Math.sin(wp * 6.5);
      const scribbleY = Math.cos(wp * 3.2);
      this.torsoPivot.rotation.set(0.10, 0, 0);
      this.headPivot.rotation.set(0.24, 0.06, state.headTilt * 0.35);
      this.rightArm.upperPivot.rotation.set(-0.96, -0.22, 0.14);
      this.rightArm.lowerPivot.rotation.set(-1.14, 0.10, 0);
      this.leftArm.upperPivot.rotation.set(-0.98 + scribbleY * 0.11, 0.44 + scribbleX * 0.18, -0.14);
      this.leftArm.lowerPivot.rotation.set(-1.32 + scribbleX * 0.14, 0, 0);
    } else if (state.pose === 'blown_back') {
      // Knocked backward onto floor from shockwave blast!
      const jitter = Math.sin(wp * 4.2) * 0.05;
      this.hipPivot.position.set(0, 0.24, -0.12);
      this.torsoPivot.rotation.set(-0.68 + jitter, 0, jitter);
      this.headPivot.rotation.set(-0.22, 0, jitter * 2);
      this.leftLeg.upperPivot.rotation.set(-1.75, 0, 0.24);
      this.rightLeg.upperPivot.rotation.set(-1.62, 0, -0.26);
      this.leftLeg.lowerPivot.rotation.set(0.35, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.55, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.65, 0.32, -0.68);
      this.rightArm.upperPivot.rotation.set(-1.55, -0.32, 0.68);
      this.leftArm.lowerPivot.rotation.set(-0.35, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.35, 0, 0);
    } else if (state.pose === 'arms_crossed') {
      // Proud impressed stance with arms folded across chest + subtle approving nod
      const nod = Math.sin(wp * 1.8) * 0.11;
      this.torsoPivot.rotation.set(-0.06, 0, 0);
      this.headPivot.rotation.set(0.06 + nod, 0, state.headTilt);
      this.leftArm.upperPivot.rotation.set(-0.78, 0.56, -0.24);
      this.rightArm.upperPivot.rotation.set(-0.78, -0.56, 0.24);
      this.leftArm.lowerPivot.rotation.set(-1.45, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-1.45, 0, 0);
    } else if (state.pose === 'thumbs_up') {
      // Proud trainer giving enthusiastic thumbs up
      const bounce = Math.sin(wp * 2.6) * 0.08;
      this.torsoPivot.rotation.set(-0.06, 0, 0);
      this.headPivot.rotation.set(-0.04, 0, 0.08);
      this.rightArm.upperPivot.rotation.set(-1.25 + bounce, -0.12, 0.28);
      this.rightArm.lowerPivot.rotation.set(-0.82, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.12, 0, -0.26);
      this.leftArm.lowerPivot.rotation.set(-0.42, 0, 0);
    } else if (state.pose === 'wave_casual') {
      // Seated casual innocent wave to Trainer while holding lowered 2L soda bottle
      const wave = Math.sin(wp * 3.6) * 0.34;
      this.hipPivot.position.set(0, 0.44, 0.04);
      this.torsoPivot.rotation.set(-0.04, 0, 0);
      this.headPivot.rotation.set(-0.04, 0, 0.08 + wave * 0.12);
      this.leftLeg.upperPivot.rotation.set(-1.42, 0, 0.14);
      this.rightLeg.upperPivot.rotation.set(-1.42, 0, -0.14);
      this.leftLeg.lowerPivot.rotation.set(1.45, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.45, 0, 0);
      // Left hand waving cheerfully, right hand holding giant bottle proudly forward
      this.leftArm.upperPivot.rotation.set(-1.72, 0.2, -0.55 + wave);
      this.leftArm.lowerPivot.rotation.set(-0.68 + wave * 0.4, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.85, -0.16, 0.24);
      this.rightArm.lowerPivot.rotation.set(-0.72, 0, 0);
    } else if (state.pose === 'lazy_lounge') {
      // Lazy slouched bench lounge yawning (contrasting extra in Scene 08)
      const yawn = Math.sin(wp * 1.4) * 0.08;
      this.hipPivot.position.set(0, 0.42, 0.08);
      this.torsoPivot.rotation.set(-0.42, 0, 0.14);
      this.headPivot.rotation.set(-0.24 + yawn, 0, 0.18);
      this.leftLeg.upperPivot.rotation.set(-1.15, 0, 0.22);
      this.rightLeg.upperPivot.rotation.set(-1.15, 0, -0.22);
      this.leftLeg.lowerPivot.rotation.set(0.95, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.95, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.18, 0, -0.52);
      this.rightArm.upperPivot.rotation.set(-0.18, 0, 0.52);
    } else if (state.pose === 'shield_eyes') {
      // Bracing / shielding eyes against blinding orange aura shockwave
      this.torsoPivot.rotation.set(-0.22, 0, 0);
      this.headPivot.rotation.set(-0.14, 0.24, 0);
      this.leftArm.upperPivot.rotation.set(-1.62, 0.42, -0.32);
      this.leftArm.lowerPivot.rotation.set(-1.45, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.35, -0.24, 0.45);
      this.rightArm.lowerPivot.rotation.set(-0.95, 0, 0);
    } else if (state.pose === 'flex_bicep') {
      // Close-up arm flexing & gripping barbell with intense tremor (Scene 03)
      const tremor = Math.sin(wp * 16) * 0.02;
      const heave = 0.5 + 0.5 * Math.sin(wp * 3.4);
      this.torsoPivot.rotation.set(0.06, 0, tremor);
      this.torsoPivot.scale.set(1, 1 + heave * 0.06, 1);
      this.rightArm.upperPivot.rotation.set(-1.25 + tremor, -0.18, 0.72);
      this.rightArm.lowerPivot.rotation.set(-1.82 + tremor, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.15, 0.18, -0.62);
      this.leftArm.lowerPivot.rotation.set(-1.68, 0, 0);
    } else if (state.pose === 'wand_cast') {
      // Sweeping diagonal wand flick: anticipation coil -> forward spell thrust -> arcane follow-through
      const boost = state.magicCastBoost ?? 0;
      const cycle = (wp * 0.55) % (Math.PI * 2);
      const flick = Math.max(Math.sin(cycle), boost);
      const sway = Math.cos(cycle) * 0.16;
      this.hipPivot.position.set(0, 0.545 - flick * 0.025, flick * 0.05);
      this.torsoPivot.rotation.set(0.08 + flick * 0.14, -0.22 + flick * 0.42, -0.05);
      this.headPivot.rotation.set(-0.04, 0.16 - flick * 0.28, state.headTilt);
      // Braced caster stance
      this.leftLeg.upperPivot.rotation.set(-0.22, 0.08, 0.11);
      this.leftLeg.lowerPivot.rotation.set(0.24, 0, 0);
      this.rightLeg.upperPivot.rotation.set(0.24, -0.1, -0.11);
      this.rightLeg.lowerPivot.rotation.set(0.22, 0, 0);
      // Right wand arm thrusts crisply forward; left hand counterbalances
      this.rightArm.upperPivot.rotation.set(-1.22 - flick * 0.42, -0.18 + sway * 0.5, 0.24 - flick * 0.12);
      this.rightArm.lowerPivot.rotation.set(-0.42 + flick * 0.28, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.32 + flick * 0.18, 0.28, -0.45 - flick * 0.16);
      this.leftArm.lowerPivot.rotation.set(-0.85, 0, 0);
      this.floatingGrimoireMount.position.set(-0.30, 0.29 + Math.sin(wp * 1.4) * 0.02, 0.30);
    } else if (state.pose === 'grimoire_channel') {
      // Mystical Grimoire channeling: left palm cradles floating tome while right hand traces glowing sigil arcs
      const boost = state.magicCastBoost ?? 0;
      const traceA = wp * 1.35;
      const hover = Math.sin(wp * 0.9) * 0.025;
      this.hipPivot.position.set(0, 0.56 + hover, 0);
      this.torsoPivot.rotation.set(-0.04 - boost * 0.06, 0.12, Math.sin(wp * 0.6) * 0.03);
      this.headPivot.rotation.set(0.04, -0.08, state.headTilt + Math.sin(wp * 0.7) * 0.04);
      this.leftLeg.upperPivot.rotation.set(-0.08, 0.08, 0.09);
      this.rightLeg.upperPivot.rotation.set(0.10, -0.08, -0.09);
      this.leftLeg.lowerPivot.rotation.set(0.12, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.12, 0, 0);
      // Left palm raised beneath hovering Grimoire
      this.leftArm.upperPivot.rotation.set(-0.92, 0.36, -0.18);
      this.leftArm.lowerPivot.rotation.set(-0.98, 0, 0);
      // Right hand draws hovering circular rune gestures in front of chest
      this.rightArm.upperPivot.rotation.set(-1.18 + Math.sin(traceA) * 0.22 - boost * 0.28, -0.22 + Math.cos(traceA) * 0.26, 0.22);
      this.rightArm.lowerPivot.rotation.set(-0.62 + Math.cos(traceA) * 0.18, 0, 0);
      this.floatingGrimoireMount.position.set(-0.24, 0.31 + hover * 1.4, 0.38 + boost * 0.08);
    } else if (state.pose === 'magic_beam_clash') {
      // Dramatic anime spell-beam clash stance: deep braced knee split, twin arms thrust forward with energy tremor!
      const boost = state.magicCastBoost ?? 0.65;
      const tremor = Math.sin(wp * 14) * (0.015 + boost * 0.018);
      this.hipPivot.position.set(0, 0.495, 0.04);
      this.torsoPivot.rotation.set(0.24 + tremor, 0, tremor * 0.6);
      this.headPivot.rotation.set(-0.14, 0, tremor);
      this.leftLeg.upperPivot.rotation.set(-0.46, 0.12, 0.24);
      this.leftLeg.lowerPivot.rotation.set(0.58, 0, 0);
      this.rightLeg.upperPivot.rotation.set(0.28, -0.12, -0.24);
      this.rightLeg.lowerPivot.rotation.set(0.46, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.54 + tremor, -0.12, 0.14);
      this.rightArm.lowerPivot.rotation.set(-0.18, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.44 - tremor, 0.24, -0.16);
      this.leftArm.lowerPivot.rotation.set(-0.34, 0, 0);
      this.floatingGrimoireMount.position.set(-0.32, 0.34, 0.42);
    } else if (state.pose === 'arcane_levitate') {
      // Heroic hovering archmage levitation: floating above floor with gentle sinusoidal drift & raised wand
      const floatY = 0.22 + Math.sin(wp * 0.95) * 0.055;
      const sway = Math.sin(wp * 0.65) * 0.06;
      this.hipPivot.position.set(0, 0.56 + floatY, 0);
      this.torsoPivot.rotation.set(-0.10, sway, sway * 0.5);
      this.headPivot.rotation.set(0.08, -sway * 0.6, state.headTilt);
      // Weightless crossed-ankle hover legs
      this.leftLeg.upperPivot.rotation.set(-0.26, 0.08, 0.14);
      this.leftLeg.lowerPivot.rotation.set(0.54, 0, 0);
      this.rightLeg.upperPivot.rotation.set(0.14, -0.06, -0.12);
      this.rightLeg.lowerPivot.rotation.set(0.32, 0, 0);
      // Wand raised diagonally skyward; left arm gesturing over orbiting grimoire
      this.rightArm.upperPivot.rotation.set(-2.05 + Math.sin(wp * 0.9) * 0.08, -0.16, 0.46);
      this.rightArm.lowerPivot.rotation.set(-0.38, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.78, 0.24, -0.42);
      this.leftArm.lowerPivot.rotation.set(-0.76, 0, 0);
      this.floatingGrimoireMount.position.set(-0.34, 0.26 + Math.cos(wp * 1.1) * 0.04, 0.36);
    } else if (state.pose === 'nervous_guard') {
      // Awkward nervous stance: trembling knees, hunched shoulders, hesitant uneven hands
      const tremble = Math.sin(wp * 18) * 0.032;
      const breath = Math.sin(wp * 3.2) * 0.025;
      this.hipPivot.position.set(tremble * 0.25, 0.525 - Math.abs(tremble) * 0.25, 0);
      this.torsoPivot.rotation.set(0.11 + breath, 0.08, tremble * 0.45);
      this.headPivot.rotation.set(-0.08, -0.06, state.headTilt + tremble * 0.5);
      this.leftLeg.upperPivot.rotation.set(-0.22 + tremble, 0.1, 0.14);
      this.leftLeg.lowerPivot.rotation.set(0.38 - tremble * 0.6, 0, 0);
      this.rightLeg.upperPivot.rotation.set(-0.14 - tremble, -0.1, -0.14);
      this.rightLeg.lowerPivot.rotation.set(0.32 + tremble * 0.6, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.82 + breath, 0.28, -0.26 + tremble);
      this.leftArm.lowerPivot.rotation.set(-1.28, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.68 - breath, -0.24, 0.32 - tremble);
      this.rightArm.lowerPivot.rotation.set(-1.12, 0, 0);
    } else if (state.pose === 'deep_inhale') {
      // Deep breath hold: chest inflated tall, shoulders hiked, tense braced arms
      const puff = THREE.MathUtils.clamp(wp, 0, 1);
      const strain = Math.sin(wp * 10) * 0.012 * puff;
      this.hipPivot.position.set(0, 0.565 + puff * 0.035, 0);
      this.torsoPivot.rotation.set(-0.11 * puff, 0, strain);
      this.torsoPivot.scale.set(1 + puff * 0.16, 1 + puff * 0.09, 1 + puff * 0.18);
      this.headPivot.rotation.set(-0.06 * puff, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.06, 0.06, 0.09);
      this.rightLeg.upperPivot.rotation.set(-0.06, -0.06, -0.09);
      this.leftLeg.lowerPivot.rotation.set(0.12, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.12, 0, 0);
      this.leftArm.upperPivot.rotation.set(-0.24 * puff, 0.14, -0.34 - puff * 0.18);
      this.leftArm.lowerPivot.rotation.set(-0.48 * puff, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.24 * puff, -0.14, 0.34 + puff * 0.18);
      this.rightArm.lowerPivot.rotation.set(-0.48 * puff, 0, 0);
    } else if (state.pose === 'think_walk') {
      // Casual stroll during time-freeze with right fingers tapping chin thoughtfully
      const s = Math.sin(wp);
      const c = Math.cos(wp);
      const tap = Math.sin(wp * 2.8) * 0.08;
      this.hipPivot.position.set(0, 0.555 + Math.abs(c) * 0.025, 0);
      this.torsoPivot.rotation.set(0.04, -s * 0.11, -c * 0.03);
      this.headPivot.rotation.set(0.05, Math.sin(wp * 0.45) * 0.18, state.headTilt + 0.06);
      this.leftLeg.upperPivot.rotation.set(s * 0.44, 0, 0.06);
      this.leftLeg.lowerPivot.rotation.set(Math.max(0, -s) * 0.62 + 0.08, 0, 0);
      this.rightLeg.upperPivot.rotation.set(-s * 0.44, 0, -0.06);
      this.rightLeg.lowerPivot.rotation.set(Math.max(0, s) * 0.62 + 0.08, 0, 0);
      // Left arm swings relaxed; right hand taps chin
      this.leftArm.upperPivot.rotation.set(-s * 0.36, 0, -0.18);
      this.leftArm.lowerPivot.rotation.set(-0.24, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.12 + tap * 0.3, -0.34, 0.16);
      this.rightArm.lowerPivot.rotation.set(-1.72 + tap, 0, 0);
    } else if (state.pose === 'crouch_tie') {
      // Deep low crouch tying both of the champion's white shoelaces together rapidly
      const busy = Math.sin(wp * 9.5);
      const cross = Math.cos(wp * 9.5);
      this.hipPivot.position.set(0, 0.255, -0.06);
      this.torsoPivot.rotation.set(0.68, Math.sin(wp * 2.4) * 0.05, 0);
      this.headPivot.rotation.set(-0.34, 0, state.headTilt);
      // Deeply bent kneeling/squatting legs
      this.leftLeg.upperPivot.rotation.set(-1.68, 0.16, 0.26);
      this.leftLeg.lowerPivot.rotation.set(2.12, 0, 0);
      this.rightLeg.upperPivot.rotation.set(-1.62, -0.16, -0.26);
      this.rightLeg.lowerPivot.rotation.set(2.08, 0, 0);
      // Both hands busy low in front tying a tight knot
      this.leftArm.upperPivot.rotation.set(-1.02 + busy * 0.14, 0.34 + cross * 0.14, -0.16);
      this.leftArm.lowerPivot.rotation.set(-0.56 - cross * 0.18, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.02 - busy * 0.14, -0.34 - cross * 0.14, 0.16);
      this.rightArm.lowerPivot.rotation.set(-0.56 + cross * 0.18, 0, 0);
    } else if (state.pose === 'pour_water') {
      // Low crouched lean pouring mineral water bottle under champion's front sole
      const tilt = THREE.MathUtils.clamp(wp, 0, 1);
      this.hipPivot.position.set(0, 0.34, -0.04);
      this.torsoPivot.rotation.set(0.54, -0.14, 0.06);
      this.headPivot.rotation.set(-0.26, 0.12, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-1.28, 0.14, 0.22);
      this.leftLeg.lowerPivot.rotation.set(1.62, 0, 0);
      this.rightLeg.upperPivot.rotation.set(-1.12, -0.14, -0.22);
      this.rightLeg.lowerPivot.rotation.set(1.48, 0, 0);
      // Left arm braces on knee; right arm extends forward tilting water bottle downward
      this.leftArm.upperPivot.rotation.set(-0.58, 0.18, -0.26);
      this.leftArm.lowerPivot.rotation.set(-0.68, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.22 - tilt * 0.18, -0.16, 0.18 + tilt * 0.22);
      this.rightArm.lowerPivot.rotation.set(-0.34 - tilt * 0.25, 0, 0.45 * tilt);
    } else if (state.pose === 'exhale_relief') {
      // Relieved exhale: shoulders slumping down, breath rushing out, relaxing chest
      const rel = THREE.MathUtils.clamp(wp, 0, 1);
      this.hipPivot.position.set(0, 0.585 - rel * 0.045, 0);
      this.torsoPivot.rotation.set(-0.08 + rel * 0.22, 0, 0);
      this.torsoPivot.scale.set(1 + (1 - rel) * 0.12, 1 + (1 - rel) * 0.06, 1 + (1 - rel) * 0.14);
      this.headPivot.rotation.set(-0.05 + rel * 0.18, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.05, 0.06, 0.08);
      this.rightLeg.upperPivot.rotation.set(-0.05, -0.06, -0.08);
      this.leftLeg.lowerPivot.rotation.set(0.1, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0.1, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.08 * rel, 0, -0.22 + rel * 0.08);
      this.leftArm.lowerPivot.rotation.set(-0.18, 0, 0);
      this.rightArm.upperPivot.rotation.set(0.08 * rel, 0, 0.22 - rel * 0.08);
      this.rightArm.lowerPivot.rotation.set(-0.18, 0, 0);
    } else if (state.pose === 'test_bicep_ouch') {
      // Phase 0..0.42: taps champion's frozen rock-hard arm; Phase 0.42..1: recoils & shakes sore hand!
      const p = THREE.MathUtils.clamp(wp, 0, 1);
      if (p < 0.42) {
        const jab = Math.sin((p / 0.42) * Math.PI);
        this.hipPivot.position.set(0, 0.54, jab * 0.06);
        this.torsoPivot.rotation.set(0.08 + jab * 0.1, -0.18 + jab * 0.34, 0);
        this.headPivot.rotation.set(-0.04, 0.12 - jab * 0.22, state.headTilt);
        this.rightArm.upperPivot.rotation.set(-1.32 - jab * 0.24, -0.15, 0.14);
        this.rightArm.lowerPivot.rotation.set(-0.95 + jab * 0.78, 0, 0);
        this.leftArm.upperPivot.rotation.set(-0.42, 0.2, -0.32);
        this.leftArm.lowerPivot.rotation.set(-0.75, 0, 0);
      } else {
        const shakeT = (p - 0.42) / 0.58;
        const flap = Math.sin(shakeT * Math.PI * 10) * 0.36;
        this.hipPivot.position.set(0, 0.54, -0.06);
        this.torsoPivot.rotation.set(-0.14, -0.16, -0.08);
        this.headPivot.rotation.set(0.12, 0.18, -0.16 + flap * 0.12);
        this.rightArm.upperPivot.rotation.set(-0.95, -0.32, 0.48 + flap * 0.45);
        this.rightArm.lowerPivot.rotation.set(-1.42 + flap, 0, flap * 0.5);
        this.leftArm.upperPivot.rotation.set(-0.75, 0.42, -0.12);
        this.leftArm.lowerPivot.rotation.set(-1.12, 0, 0);
      }
    } else if (state.pose === 'boxer_shadow') {
      // Heavyweight Champion bouncing on toes & snapping shadow-boxing 1-2 jabs
      const bounce = Math.abs(Math.sin(wp * 2.2));
      const jabL = Math.max(0, Math.sin(wp * 2.2));
      const jabR = Math.max(0, -Math.sin(wp * 2.2));
      this.hipPivot.position.set(0, 0.515 + bounce * 0.045, 0);
      this.torsoPivot.rotation.set(0.14, (jabL - jabR) * 0.34, (jabR - jabL) * 0.07);
      this.headPivot.rotation.set(-0.12, -(jabL - jabR) * 0.24, state.headTilt);
      // Wide athletic boxer stance (left lead, right rear)
      this.leftLeg.upperPivot.rotation.set(-0.34, 0.12, 0.2);
      this.leftLeg.lowerPivot.rotation.set(0.42, 0, 0);
      this.rightLeg.upperPivot.rotation.set(0.28, -0.14, -0.2);
      this.rightLeg.lowerPivot.rotation.set(0.36, 0, 0);
      // Alternating high guard + snapping jabs
      this.leftArm.upperPivot.rotation.set(-1.26 - jabL * 0.42, 0.28, -0.28);
      this.leftArm.lowerPivot.rotation.set(-1.58 + jabL * 1.25, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.22 - jabR * 0.44, -0.26, 0.28);
      this.rightArm.lowerPivot.rotation.set(-1.62 + jabR * 1.22, 0, 0);
    } else if (state.pose === 'boxer_clash_gloves') {
      // Fiercely smashing both big red leather boxing gloves together!
      const smash = Math.pow(Math.abs(Math.sin(wp * 2.6)), 0.55);
      this.hipPivot.position.set(0, 0.525 - smash * 0.025, 0);
      this.torsoPivot.rotation.set(0.12 + smash * 0.08, 0, 0);
      this.headPivot.rotation.set(-0.1, 0, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.24, 0.1, 0.24);
      this.leftLeg.lowerPivot.rotation.set(0.32, 0, 0);
      this.rightLeg.upperPivot.rotation.set(-0.16, -0.1, -0.24);
      this.rightLeg.lowerPivot.rotation.set(0.28, 0, 0);
      // Gloves pull wide then slam together right in front of chest
      this.leftArm.upperPivot.rotation.set(-1.18, 0.22 + smash * 0.42, -0.62 + smash * 0.46);
      this.leftArm.lowerPivot.rotation.set(-1.12 - smash * 0.24, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.18, -0.22 - smash * 0.42, 0.62 - smash * 0.46);
      this.rightArm.lowerPivot.rotation.set(-1.12 - smash * 0.24, 0, 0);
    } else if (state.pose === 'boxer_charge_hook') {
      // Aggressive forward lunge with right hook loaded/swinging forward.
      // wp in [0..1]: 0..0.55 charging lunge with cocked right fist, 0.55..1.0 hook roaring to inches from face!
      const p = THREE.MathUtils.clamp(wp, 0, 1);
      const hookSwing = THREE.MathUtils.clamp((p - 0.45) / 0.55, 0, 1);
      this.hipPivot.position.set(0, 0.485 + Math.sin(p * Math.PI) * 0.03, 0.12 * p);
      this.torsoPivot.rotation.set(0.32 + hookSwing * 0.12, -0.42 + hookSwing * 0.92, -0.1 + hookSwing * 0.18);
      this.headPivot.rotation.set(-0.22, 0.28 - hookSwing * 0.64, state.headTilt);
      // Left front foot planted forward; right rear boot lifted slightly off canvas!
      this.leftLeg.upperPivot.rotation.set(-0.68, 0.08, 0.14);
      this.leftLeg.lowerPivot.rotation.set(0.76, 0, 0);
      this.rightLeg.upperPivot.rotation.set(0.56, -0.08, -0.16);
      this.rightLeg.lowerPivot.rotation.set(0.78, 0, 0);
      // Left guard tucked; right arm cocked back -> blasting forward in massive hook!
      this.leftArm.upperPivot.rotation.set(-1.18, 0.42, -0.35);
      this.leftArm.lowerPivot.rotation.set(-1.54, 0, 0);
      this.rightArm.upperPivot.rotation.set(
        -1.36 - hookSwing * 0.28,
        -0.95 + hookSwing * 1.32,
        0.92 - hookSwing * 0.68,
      );
      this.rightArm.lowerPivot.rotation.set(-1.24 + hookSwing * 0.92, 0, 0);
    } else if (state.pose === 'boxer_whiff_slip') {
      // Time snaps back! wp in [0..1]:
      // 0..0.32: huge over-committed hook whiff into empty air
      // 0.32..0.68: rear boot yanked by tied shoelaces & front boot slips out on water puddle (airborne flail!)
      // 0.68..1.0: heavy plummet into hard faceplant on the canvas!
      const p = THREE.MathUtils.clamp(wp, 0, 1);
      if (p < 0.32) {
        const w = p / 0.32;
        this.hipPivot.position.set(0, 0.48, 0.16 + w * 0.18);
        this.torsoPivot.rotation.set(0.46 + w * 0.18, 0.55 + w * 0.55, 0.12);
        this.headPivot.rotation.set(-0.24, -0.38, 0.12);
        this.leftLeg.upperPivot.rotation.set(-0.72, 0.08, 0.14);
        this.leftLeg.lowerPivot.rotation.set(0.78, 0, 0);
        this.rightLeg.upperPivot.rotation.set(0.52 - w * 0.38, -0.08, -0.14);
        this.rightLeg.lowerPivot.rotation.set(0.72 - w * 0.25, 0, 0);
        this.rightArm.upperPivot.rotation.set(-1.56, 0.65 + w * 0.35, 0.12);
        this.rightArm.lowerPivot.rotation.set(-0.24, 0, 0);
        this.leftArm.upperPivot.rotation.set(-0.65, 0.35, -0.68);
        this.leftArm.lowerPivot.rotation.set(-0.85, 0, 0);
      } else if (p < 0.72) {
        const s = (p - 0.32) / 0.40;
        const arc = Math.sin(s * Math.PI);
        this.hipPivot.position.set(0, 0.46 + arc * 0.26 - s * 0.18, 0.34 + s * 0.28);
        this.torsoPivot.rotation.set(0.64 + s * 0.88, 0.95 * (1 - s), 0.18 * (1 - s));
        this.headPivot.rotation.set(-0.18, 0, 0.14 * (1 - s));
        // Left front boot shoots forward slipping; right boot yanked tight near left ankle by tied laces!
        this.leftLeg.upperPivot.rotation.set(-0.75 + s * 0.95, 0, 0.08);
        this.leftLeg.lowerPivot.rotation.set(0.45 + s * 0.25, 0, 0);
        this.rightLeg.upperPivot.rotation.set(-0.2 + s * 0.55, 0, -0.08);
        this.rightLeg.lowerPivot.rotation.set(0.65 + s * 0.2, 0, 0);
        // Wild flailing arms trying to catch balance
        this.leftArm.upperPivot.rotation.set(-2.25 + arc * 0.5, 0.2, -0.95);
        this.leftArm.lowerPivot.rotation.set(-0.35, 0, 0);
        this.rightArm.upperPivot.rotation.set(-2.15 - arc * 0.4, -0.2, 0.95);
        this.rightArm.lowerPivot.rotation.set(-0.35, 0, 0);
      } else {
        const f = (p - 0.72) / 0.28;
        const bounce = Math.sin(f * Math.PI) * 0.04 * (1 - f);
        this.hipPivot.position.set(0, THREE.MathUtils.lerp(0.28, 0.125, f) + bounce, 0.62 + f * 0.14);
        this.torsoPivot.rotation.set(THREE.MathUtils.lerp(1.48, 1.56, f), 0, 0.05);
        this.headPivot.rotation.set(0.18, 0.28, 0.15);
        this.leftLeg.upperPivot.rotation.set(1.42, 0, 0.09);
        this.leftLeg.lowerPivot.rotation.set(0.18, 0, 0);
        this.rightLeg.upperPivot.rotation.set(1.45, 0, -0.09);
        this.rightLeg.lowerPivot.rotation.set(0.22, 0, 0);
        this.leftArm.upperPivot.rotation.set(-2.35, 0.2, -1.05);
        this.leftArm.lowerPivot.rotation.set(-0.32, 0, 0);
        this.rightArm.upperPivot.rotation.set(-2.15, -0.2, 1.12);
        this.rightArm.lowerPivot.rotation.set(-0.45, 0, 0);
      }
    } else if (state.pose === 'boxer_ko_faceplant') {
      // Knocked out cold — motionless faceplant flat on the matte boxing canvas
      this.hipPivot.position.set(0, 0.12, 0.76);
      this.torsoPivot.rotation.set(1.56, 0, 0.04);
      this.headPivot.rotation.set(0.18, 0.35, 0.18);
      this.leftLeg.upperPivot.rotation.set(1.44, 0, 0.08);
      this.leftLeg.lowerPivot.rotation.set(0.16, 0, 0);
      this.rightLeg.upperPivot.rotation.set(1.46, 0, -0.08);
      this.rightLeg.lowerPivot.rotation.set(0.18, 0, 0);
      this.leftArm.upperPivot.rotation.set(-2.42, 0.15, -1.08);
      this.leftArm.lowerPivot.rotation.set(-0.28, 0, 0);
      this.rightArm.upperPivot.rotation.set(-2.18, -0.15, 1.16);
      this.rightArm.lowerPivot.rotation.set(-0.42, 0, 0);
    } else if (state.pose === 'referee_halt') {
      // Referee mid-reaction stepping in with arms raised halfway to break up / react
      const sway = Math.sin(wp * 1.8) * 0.06;
      this.hipPivot.position.set(0, 0.535, 0);
      this.torsoPivot.rotation.set(0.14, sway, 0);
      this.headPivot.rotation.set(-0.08, -sway * 0.6, state.headTilt);
      this.leftLeg.upperPivot.rotation.set(-0.22, 0.08, 0.14);
      this.leftLeg.lowerPivot.rotation.set(0.28, 0, 0);
      this.rightLeg.upperPivot.rotation.set(0.2, -0.08, -0.14);
      this.rightLeg.lowerPivot.rotation.set(0.24, 0, 0);
      this.leftArm.upperPivot.rotation.set(-1.18 + sway, 0.18, -0.54);
      this.leftArm.lowerPivot.rotation.set(-0.56, 0, 0);
      this.rightArm.upperPivot.rotation.set(-1.18 - sway, -0.18, 0.54);
      this.rightArm.lowerPivot.rotation.set(-0.56, 0, 0);
    }

    // Toggle soda pour stream & open cap during active chugging poses
    const isChuggingSoda =
      state.prop === 'soda_bottle_2l' &&
      (state.pose === 'chug_soda' || state.pose === 'chug_soda_wild');
    if (this.sodaCapMesh) this.sodaCapMesh.visible = !isChuggingSoda;
    if (this.sodaPourGroup) {
      this.sodaPourGroup.visible = isChuggingSoda;
      if (isChuggingSoda) {
        const pulse = 0.85 + Math.sin(wp * 9.0) * 0.22;
        this.sodaPourGroup.scale.set(pulse, 1.0 + Math.sin(wp * 6.5) * 0.12, pulse);
      }
    }

    const isDrinkingAnyBottle =
      (state.pose === 'chug_soda' || state.pose === 'chug_soda_wild') &&
      (state.prop === 'soda_bottle_2l' ||
        state.prop === 'water_bottle' ||
        state.prop === 'protein_tumbler_p');

    // Strict world/root-space orientation constraints for flat props, clipboard, and drinking bottles
    if (state.prop === 'clipboard') {
      // Clipboard white paper (+Z side) ALWAYS faces back toward Trainer so paper & writing are clearly visible
      _qLowerScratch
        .copy(this.hipPivot.quaternion)
        .multiply(this.torsoPivot.quaternion)
        .multiply(this.rightArm.upperPivot.quaternion)
        .multiply(this.rightArm.lowerPivot.quaternion);
      _desiredEulerScratch.set(-0.34, Math.PI - 0.16, 0, 'YXZ');
      _qDesiredScratch.setFromEuler(_desiredEulerScratch);
      this.rightArm.endPivot.quaternion
        .copy(_qLowerScratch)
        .invert()
        .multiply(_qDesiredScratch)
        .normalize();
    } else if (isDrinkingAnyBottle) {
      // Rotate bottle neck (+Y) DOWN-BACKWARD (-Y, -Z) directly into center of character's mouth (x=0),
      // while bottle body (-Y) angles UP-FORWARD (+Y, +Z) cleanly above the face!
      _qLowerScratch
        .copy(this.hipPivot.quaternion)
        .multiply(this.torsoPivot.quaternion)
        .multiply(this.rightArm.upperPivot.quaternion)
        .multiply(this.rightArm.lowerPivot.quaternion);
      const tiltPitch = state.prop === 'soda_bottle_2l' ? -2.06 : -1.92;
      const wildShake = state.pose === 'chug_soda_wild' ? Math.sin(wp * 5.2) * 0.14 : 0;
      _desiredEulerScratch.set(tiltPitch + wildShake, 0.0, 0.0, 'YXZ');
      _qDesiredScratch.setFromEuler(_desiredEulerScratch);
      this.rightArm.endPivot.quaternion
        .copy(_qLowerScratch)
        .invert()
        .multiply(_qDesiredScratch)
        .normalize();
    } else if (
      state.prop === 'smartphone' ||
      state.prop === 'dead_smartphone' ||
      state.prop === 'black_cutting_board' ||
      state.prop === 'white_bread_slice' ||
      state.prop === 'broken_calculator' ||
      state.prop === 'water_tumbler' ||
      state.prop === 'water_bottle' ||
      state.prop === 'protein_tumbler_p' ||
      state.prop === 'soda_bottle_2l'
    ) {
      _qLowerScratch
        .copy(this.hipPivot.quaternion)
        .multiply(this.torsoPivot.quaternion)
        .multiply(this.rightArm.upperPivot.quaternion)
        .multiply(this.rightArm.lowerPivot.quaternion);
      const desiredYaw =
        state.pose === 'sneak_photo'
          ? Math.PI
          : state.pose === 'phone_check' || state.pose === 'phone_zombie_walk' || state.pose === 'smug_stroll'
            ? -Math.PI * 0.78
            : state.pose === 'flee_run'
              ? Math.PI * 0.85
              : 0.28;
      _desiredEulerScratch.set(0, desiredYaw, 0, 'YXZ');
      _qDesiredScratch.setFromEuler(_desiredEulerScratch);
      this.rightArm.endPivot.quaternion
        .copy(_qLowerScratch)
        .invert()
        .multiply(_qDesiredScratch)
        .normalize();
    }

    // Sync two-hand Olympic barbell flush between left and right hand sockets
    if (this.twoHandBarbellGroup.visible) {
      this.root.updateMatrixWorld(true);
      this.leftArm.endPivot.getWorldPosition(_lHandScratch);
      this.rightArm.endPivot.getWorldPosition(_rHandScratch);
      this.root.worldToLocal(_lHandScratch);
      this.root.worldToLocal(_rHandScratch);
      _barMidScratch.addVectors(_lHandScratch, _rHandScratch).multiplyScalar(0.5);
      this.twoHandBarbellGroup.position.copy(_barMidScratch);
    }
  }

  /**
   * Applies continuous grounded 2-bone IK locomotion (Idle -> Walk -> Jog -> Sprint)
   * with zero foot-sliding, world-aligned heel-to-toe roll, phase-lagged spine/arm follow-through,
   * and subtle volume-preserving squash-and-stretch.
   */
  public applyGroundedLocomotion(params: LocomotionParams): LocomotionPoseOutput {
    const out = evaluateGroundedLocomotion(params, this._locomotionOut);

    this.hipPivot.position.set(out.hipPosX, out.hipPosY, out.hipPosZ);
    this.hipPivot.rotation.set(out.hipRotX, out.hipRotY, out.hipRotZ);

    this.torsoPivot.rotation.set(out.torsoRotX, out.torsoRotY, out.torsoRotZ);
    this.torsoPivot.scale.set(out.torsoScaleX, out.torsoScaleY, out.torsoScaleZ);

    this.headPivot.rotation.set(out.headRotX, out.headRotY, out.headRotZ);

    this.leftLeg.upperPivot.rotation.set(out.leftLeg.hipRotX, 0, 0.032);
    this.leftLeg.lowerPivot.rotation.set(out.leftLeg.kneeRotX, 0, 0);
    this.leftLeg.endPivot.rotation.set(out.leftLeg.ankleRotX, 0, 0);

    this.rightLeg.upperPivot.rotation.set(out.rightLeg.hipRotX, 0, -0.032);
    this.rightLeg.lowerPivot.rotation.set(out.rightLeg.kneeRotX, 0, 0);
    this.rightLeg.endPivot.rotation.set(out.rightLeg.ankleRotX, 0, 0);

    this.leftArm.upperPivot.rotation.set(out.leftArmUpperX, out.leftArmUpperY, out.leftArmUpperZ);
    this.leftArm.lowerPivot.rotation.set(out.leftArmLowerX, 0, out.leftArmLowerZ);

    this.rightArm.upperPivot.rotation.set(out.rightArmUpperX, out.rightArmUpperY, out.rightArmUpperZ);
    this.rightArm.lowerPivot.rotation.set(out.rightArmLowerX, 0, out.rightArmLowerZ);

    this.ponytailPivot.rotation.x = out.ponytailPitch;
    this.highPonytailPivot.rotation.x = out.ponytailPitch * 0.65;

    return out;
  }

  /**
   * Legacy basic single-sine FK walk/run baseline (for side-by-side comparison in the Walk & Run Lab).
   */
  public applyLegacyFkLocomotion(speed: number, cycle: number): LocomotionPoseOutput {
    const out = evaluateGroundedLocomotion(
      { speed, cycle, heightScale: this.root.scale.y || 1 },
      this._locomotionOut,
    );
    const wp = cycle * Math.PI * 2;
    const stride = Math.sin(wp);
    const swingVel = Math.cos(wp);
    const moveBlend = THREE.MathUtils.clamp(speed / 0.25, 0, 1);
    const isRun = speed >= 0.95;

    if (speed < 0.05) {
      this.hipPivot.position.set(0, 0.56, 0);
      this.hipPivot.rotation.set(0, 0, 0);
      this.torsoPivot.scale.set(1, 1, 1);
      this.torsoPivot.rotation.set(0, 0, 0);
      this.headPivot.rotation.set(0, 0, 0);
      this.leftLeg.upperPivot.rotation.set(0, 0, 0.04);
      this.rightLeg.upperPivot.rotation.set(0, 0, -0.04);
      this.leftLeg.lowerPivot.rotation.set(0, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(0, 0, 0);
      this.leftLeg.endPivot.rotation.set(0, 0, 0);
      this.rightLeg.endPivot.rotation.set(0, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.08, 0, -0.18);
      this.rightArm.upperPivot.rotation.set(0.08, 0, 0.18);
      this.leftArm.lowerPivot.rotation.set(-0.22, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.22, 0, 0);
      return out;
    }

    const amp = (isRun ? 0.78 : 0.44) * moveBlend;
    this.hipPivot.position.set(
      0,
      0.556 + (Math.cos(wp * 2) * 0.5 + 0.5) * (isRun ? 0.036 : 0.022) * moveBlend,
      0,
    );
    this.hipPivot.rotation.set(0, 0, stride * 0.028 * moveBlend);
    this.torsoPivot.scale.set(1, 1, 1);
    this.torsoPivot.rotation.set(
      (isRun ? 0.26 : 0.055) * moveBlend,
      stride * (isRun ? 0.11 : 0.075) * moveBlend,
      -stride * 0.02 * moveBlend,
    );
    this.headPivot.rotation.set(0, 0, 0);

    this.leftLeg.upperPivot.rotation.set(-stride * amp, 0, 0.04);
    this.rightLeg.upperPivot.rotation.set(stride * amp, 0, -0.04);
    this.leftLeg.lowerPivot.rotation.set(
      (Math.max(0, swingVel) * (isRun ? 0.92 : 0.68) + 0.06) * moveBlend,
      0,
      0,
    );
    this.rightLeg.lowerPivot.rotation.set(
      (Math.max(0, -swingVel) * (isRun ? 0.92 : 0.68) + 0.06) * moveBlend,
      0,
      0,
    );
    this.leftLeg.endPivot.rotation.set(stride * 0.16 * moveBlend, 0, 0);
    this.rightLeg.endPivot.rotation.set(-stride * 0.16 * moveBlend, 0, 0);

    this.leftArm.upperPivot.rotation.set(stride * (isRun ? 0.85 : 0.38) * moveBlend, 0, -0.18);
    this.rightArm.upperPivot.rotation.set(-stride * (isRun ? 0.85 : 0.38) * moveBlend, 0, 0.18);
    this.leftArm.lowerPivot.rotation.set(isRun ? -1.1 : -0.32, 0, 0);
    this.rightArm.lowerPivot.rotation.set(isRun ? -1.1 : -0.32, 0, 0);
    return out;
  }

  /**
   * Writes current world positions of left and right shoe ankles (for live foot contact shadows).
   */
  public getFootWorldPositions(leftOut: THREE.Vector3, rightOut: THREE.Vector3): void {
    this.leftLeg.endPivot.getWorldPosition(leftOut);
    this.rightLeg.endPivot.getWorldPosition(rightOut);
  }

  /**
   * Returns the world-space bottom Y of the lowest planted shoe/boot sole (zero-GC).
   */
  public getFootSoleBottomY(): number {
    this.root.updateMatrixWorld(true);
    const lY = this.leftLeg.endPivot.matrixWorld.elements[13];
    const rY = this.rightLeg.endPivot.matrixWorld.elements[13];
    const m = this.root.matrixWorld.elements;
    const scaleY = Math.hypot(m[4], m[5], m[6]) || 1;
    // Standard sneaker/boot sole extends ~0.062m below endPivot ankle origin
    const soleDrop = 0.062 * scaleY;
    return Math.min(lY, rY) - soleDrop;
  }

  /**
   * Extracts exact world-space anatomical capsules (head, torso, arms, legs) into a reusable pool.
   * Eliminates AABB rotation bloat and hair/cloth false positives in narrow-phase collision & raycasts.
   */
  public extractAnatomicalCapsules(pool: CapsuleVolume[]): number {
    this.root.updateMatrixWorld(true);

    const ensure = (idx: number, partName: string): CapsuleVolume => {
      let c = pool[idx];
      if (!c) {
        c = createCapsuleVolume(partName);
        pool[idx] = c;
      } else {
        c.partName = partName;
      }
      return c;
    };

    // Derive world scale factor from root matrixWorld
    const rm = this.root.matrixWorld.elements;
    const worldScaleX = Math.hypot(rm[0], rm[1], rm[2]) || 1;
    const worldScaleY = Math.hypot(rm[4], rm[5], rm[6]) || 1;
    const worldScaleZ = Math.hypot(rm[8], rm[9], rm[10]) || 1;
    const worldAvgScale = (worldScaleX + worldScaleY + worldScaleZ) / 3;

    // Torso scale in local space (incorporates bodyTypeOverride & archetype)
    const tm = this.torsoPivot.matrixWorld.elements;
    const torsoWorldRx = Math.hypot(tm[0], tm[1], tm[2]) || worldScaleX;
    const torsoWorldRz = Math.hypot(tm[8], tm[9], tm[10]) || worldScaleZ;
    const torsoRadius = 0.145 * Math.max(0.75, Math.min(torsoWorldRx, torsoWorldRz) * 0.65 + Math.max(torsoWorldRx, torsoWorldRz) * 0.35);

    // Head scale in world space
    const hm = this.headMesh.matrixWorld.elements;
    const headWorldScale = (Math.hypot(hm[0], hm[1], hm[2]) + Math.hypot(hm[4], hm[5], hm[6])) * 0.5 || worldAvgScale;
    const headRadius = 0.22 * headWorldScale;

    // Limb thickness radius from upper arm mesh scale
    const limbRadiusArm = Math.max(0.032, 0.044 * (this.leftArm.upperMesh.scale.x || 1) * worldAvgScale);
    const limbRadiusLeg = Math.max(0.038, 0.052 * (this.leftLeg.upperMesh.scale.x || 1) * worldAvgScale);

    let count = 0;

    // 0. Head sphere-capsule
    const headCap = ensure(count++, 'head');
    this.headMesh.getWorldPosition(headCap.a);
    headCap.b.copy(headCap.a);
    headCap.b.y += 0.015 * headWorldScale;
    headCap.a.y -= 0.015 * headWorldScale;
    headCap.radius = headRadius;
    updateCapsuleAabb(headCap);

    // 1. Torso capsule (hip -> upper chest)
    const torsoCap = ensure(count++, 'torso');
    this.hipPivot.getWorldPosition(torsoCap.a);
    torsoCap.b.set(0, 0.44, 0);
    this.torsoPivot.localToWorld(torsoCap.b);
    torsoCap.radius = torsoRadius;
    updateCapsuleAabb(torsoCap);

    // 2-3. Left Arm (upper + lower)
    const lArmUp = ensure(count++, 'left_arm_upper');
    this.leftArm.upperPivot.getWorldPosition(lArmUp.a);
    this.leftArm.lowerPivot.getWorldPosition(lArmUp.b);
    lArmUp.radius = limbRadiusArm;
    updateCapsuleAabb(lArmUp);

    const lArmLow = ensure(count++, 'left_arm_lower');
    lArmLow.a.copy(lArmUp.b);
    this.leftArm.endPivot.getWorldPosition(lArmLow.b);
    lArmLow.radius = limbRadiusArm * 1.15;
    updateCapsuleAabb(lArmLow);

    // 4-5. Right Arm (upper + lower)
    const rArmUp = ensure(count++, 'right_arm_upper');
    this.rightArm.upperPivot.getWorldPosition(rArmUp.a);
    this.rightArm.lowerPivot.getWorldPosition(rArmUp.b);
    rArmUp.radius = limbRadiusArm;
    updateCapsuleAabb(rArmUp);

    const rArmLow = ensure(count++, 'right_arm_lower');
    rArmLow.a.copy(rArmUp.b);
    this.rightArm.endPivot.getWorldPosition(rArmLow.b);
    rArmLow.radius = limbRadiusArm * 1.15;
    updateCapsuleAabb(rArmLow);

    // 6-7. Left & Right Legs (hip -> knee -> ankle, merged into tight lower/upper segments)
    const lLegUp = ensure(count++, 'left_leg_upper');
    this.leftLeg.upperPivot.getWorldPosition(lLegUp.a);
    this.leftLeg.lowerPivot.getWorldPosition(lLegUp.b);
    lLegUp.radius = limbRadiusLeg;
    updateCapsuleAabb(lLegUp);

    const lLegLow = ensure(count++, 'left_leg_lower');
    lLegLow.a.copy(lLegUp.b);
    this.leftLeg.endPivot.getWorldPosition(lLegLow.b);
    lLegLow.radius = limbRadiusLeg * 1.05;
    updateCapsuleAabb(lLegLow);

    const rLegUp = ensure(count++, 'right_leg_upper');
    this.rightLeg.upperPivot.getWorldPosition(rLegUp.a);
    this.rightLeg.lowerPivot.getWorldPosition(rLegUp.b);
    rLegUp.radius = limbRadiusLeg;
    updateCapsuleAabb(rLegUp);

    const rLegLow = ensure(count++, 'right_leg_lower');
    rLegLow.a.copy(rLegUp.b);
    this.rightLeg.endPivot.getWorldPosition(rLegLow.b);
    rLegLow.radius = limbRadiusLeg * 1.05;
    updateCapsuleAabb(rLegLow);

    return count;
  }

  private updateLimbHose(
    hose: RubberHoseLimbMesh,
    parentSpace: THREE.Group,
    limb: LimbRig,
    radiusMul: number,
    inwardTuckX = 0,
  ): void {
    this._hoseA.copy(limb.upperPivot.position);
    if (inwardTuckX !== 0) {
      // Gently tuck limb tube root inside shoulder/hip socket so extreme swings never expose a seam gap!
      this._hoseA.x += inwardTuckX;
    }
    limb.lowerPivot.getWorldPosition(this._hoseB);
    parentSpace.worldToLocal(this._hoseB);
    limb.endPivot.getWorldPosition(this._hoseC);
    parentSpace.worldToLocal(this._hoseC);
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

  private getActiveOutfitFitSpec() {
    const key = this.appearance.outfitStyle ?? 'coat';
    return OUTFIT_FIT_SPECS[key] ?? OUTFIT_FIT_SPECS.coat;
  }

  private getActiveOutfitTorsoBounds(): { halfX: number; frontZ: number } {
    const fit = this.getActiveOutfitFitSpec();
    return { halfX: fit.baseHalfX, frontZ: fit.frontZ };
  }

  private applyUnifiedOutfitRoleMaterials(mats: {
    primary: THREE.Material;
    shade: THREE.Material;
    inner: THREE.Material;
    accent: THREE.Material;
    trim: THREE.Material;
    skin: THREE.Material;
    hair: THREE.Material;
  }): void {
    const roots = [
      this.coatGroup,
      this.gymCropGroup,
      this.gymTankGroup,
      this.hoodieGroup,
      this.casualJacketGroup,
      this.mayorSuitGroup,
      this.superpowerTimeGroup,
      this.lilacTeeSkirtGroup,
      this.hipFlutedSkirtGroup,
      this.hipAthleticShortsGroup,
      this.leftArmSleeveRig.upperGroup,
      this.leftArmSleeveRig.lowerGroup,
      this.rightArmSleeveRig.upperGroup,
      this.rightArmSleeveRig.lowerGroup,
      this.hairSpikyBlondeGroup,
      this.hairHighPonytailGroup,
      this.headgearMap.heart_headband,
      this.leftPointedShoeGroup,
      this.rightPointedShoeGroup,
    ];
    for (const r of roots) {
      if (!r) continue;
      r.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const role = obj.userData.outfitMatRole as keyof typeof mats | undefined;
        if (role && mats[role]) {
          obj.material = mats[role];
          return;
        }
        const spRole = obj.userData.superpowerMatRole as string | undefined;
        if (spRole) {
          if (spRole === 'jacket') obj.material = mats.primary;
          else if (spRole === 'turtleneck') obj.material = mats.inner;
          else if (spRole === 'green') obj.material = mats.accent;
          else if (spRole === 'hair') obj.material = mats.hair;
          return;
        }
        const fmRole = obj.userData.femaleMatRole as string | undefined;
        if (fmRole) {
          if (fmRole === 'shirt') obj.material = mats.primary;
          else if (fmRole === 'skirt') obj.material = mats.inner;
          else if (fmRole === 'scrunchie') obj.material = mats.accent;
          else if (fmRole === 'hair') obj.material = mats.hair;
        }
      });
    }
  }

  /**
   * Triggers a snappy damped head-whip impulse (great for testing Verlet hair inertia & lag).
   */
  public triggerHeadWhip(dir = 1): void {
    this.headWhipClock = 0;
    this.headWhipDir = dir >= 0 ? 1 : -1;
    this.verletHair?.applyImpulse(this.headWhipDir * 1.4, 0.35, -0.45);
    this.solidHair?.applyImpulse(this.headWhipDir * 1.4, 0.35, -0.45);
  }

  /**
   * Triggers a springy vertical hop with anticipation crouch & landing squash-stretch.
   */
  public triggerHop(): void {
    this.hopClock = 0;
    this.verletHair?.applyImpulse(0, -1.8, -0.5);
    this.solidHair?.applyImpulse(0, -1.8, -0.5);
  }

  /**
   * Resets smooth pose damping (call on scene cuts or teleport).
   */
  public resetSmoothPose(): void {
    this.smoothPoseInitialized = false;
  }

  private dampVec3Euler(
    key: string,
    rot: THREE.Euler,
    alpha: number,
    snap: boolean,
  ): void {
    const buf = this.smoothJoints[key];
    if (!buf) return;
    if (snap) {
      buf.set(rot.x, rot.y, rot.z);
      return;
    }
    buf.x += (rot.x - buf.x) * alpha;
    buf.y += (rot.y - buf.y) * alpha;
    buf.z += (rot.z - buf.z) * alpha;
    rot.set(buf.x, buf.y, buf.z);
  }

  public applyStickmanStyle(
    style: StickmanStyleConfig,
    timeSec: number,
    dt: number,
    exprHint: string,
    isTalking: boolean,
    blink: boolean,
    seedIndex = 0,
    extraOpts?: {
      noBlush?: boolean;
      naturalEyes?: boolean;
      sharpSerious?: boolean;
      wingedLashes?: boolean;
      faceType?: FaceTypeId;
      faceRendererMode?: FaceRendererMode;
      bodyTypeOverride?: BodyTypePreset;
      stanceOverride?: 'living_idle' | 'hands_on_hips';
      breathing?: boolean;
      frozen?: boolean;
      eyeLookX?: number;
      eyeLookY?: number;
      smoothBlend?: boolean;
      smoothRate?: number;
      verletHair?: {
        style: VerletHairStyleId;
        bangs?: BangsPresetId;
        seed?: number;
        rootColor: string;
        tipColor: string;
        scrunchieColor?: string;
        windStrength?: number;
        halftoneShadow?: boolean;
        params?: Partial<VerletHairSculptParams>;
      };
      verletCloth?: {
        garment: VerletClothGarmentId;
        fabric?: ClothFabricPresetId;
        primaryColor?: string;
        liningColor?: string;
        trimColor?: string;
        windX?: number;
        windY?: number;
        windZ?: number;
        gustStrength?: number;
        halftoneShadow?: boolean;
        showColliders?: boolean;
      };
      /** Opt-in: Single-mesh welded SkinnedMesh stickman body with smooth dual-bone bends (Lab showcase) */
      useSeamlessBody?: boolean;
      /** Opt-in: Solid sculpted volumetric hair shell with zero clipping & gentle bounce (Lab showcase) */
      useSolidHair?: boolean;
    },
  ): void {
    const bodyOvr = extraOpts?.bodyTypeOverride;
    const thickMul = THREE.MathUtils.clamp(
      bodyOvr ? bodyOvr.limbThickness : style.limbThickness || 1.0,
      0.4,
      1.2,
    );
    const isSuperpower = this.appearance.outfitStyle === 'superpower_time';
    const isLilacFemale = this.appearance.outfitStyle === 'lilac_tee_skirt';
    const isHeroPlanB = isSuperpower || isLilacFemale;
    const isClassicAllOff =
      !bodyOvr &&
      !extraOpts?.verletHair &&
      !extraOpts?.verletCloth &&
      !extraOpts?.smoothBlend &&
      !extraOpts?.useSeamlessBody &&
      !extraOpts?.useSolidHair &&
      style.preset === 'classic' &&
      !style.curvedLimbs &&
      !style.expressive3DFace &&
      !style.chunkyFootwearAndMittens &&
      !style.comicEmotes3D &&
      style.bodyArchetype === 'standard' &&
      Math.abs(thickMul - 1.0) < 0.02;

    // 1. Unified Material Preset Swap on Head, Ink Limbs & ALL 6 Rigid Outfits (Plan B 45° halftone across every outfit)
    const matKey = `${style.preset}|${this.appearance.outfitStyle ?? 'coat'}|${this.appearance.coatColor}|${this.appearance.coatShadeColor}|${this.appearance.vestColor}|${this.appearance.tieColor}|${this.appearance.hairColor}|${this.appearance.skinColor}`;
    if (matKey !== this.activeStylePreset) {
      const prevMats = this.styleMats;
      this.styleMats = [];
      this.styleInkMat = null;
      this.activeStylePreset = matKey as StickmanStylePresetId;

      if (style.preset === 'classic') {
        this.headMesh.material = this.skinMat;
        this.leftEarMesh.material = this.skinMat;
        this.rightEarMesh.material = this.skinMat;
        this.neckMesh.material = this.inkLimbMat;
        this.pelvisMesh.material = this.inkLimbMat;
        this.leftShoulderCap.material = this.inkLimbMat;
        this.rightShoulderCap.material = this.inkLimbMat;
        const showSkinHands =
          this.appearance.outfitStyle === 'gym_crop' || this.appearance.outfitStyle === 'gym_tank';
        const baseHandMat = showSkinHands ? this.skinMat : this.inkLimbMat;
        this.leftArm.endMesh.material = baseHandMat;
        this.rightArm.endMesh.material = baseHandMat;
        for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) {
          limb.upperMesh.material = this.inkLimbMat;
          limb.jointMesh.material = this.inkLimbMat;
          limb.lowerMesh.material = this.inkLimbMat;
        }
        // Lossless restore of standard toon materials across ALL outfits & accessories
        this.applyUnifiedOutfitRoleMaterials({
          primary: this.coatMat,
          shade: this.coatShadeMat,
          inner: this.vestMat,
          accent: this.tieMat,
          trim: this.whiteDetailMat,
          skin: this.skinMat,
          hair: this.hairMat,
        });
      } else {
        const rimCol = this.appearance.coatColor || '#38bdf8';
        const skinM = createStyledStickmanMaterial(this.appearance.skinColor, style.preset, {
          rimColor: rimCol,
        });
        const inkM = createStyledStickmanMaterial(INK_COLOR, style.preset, {
          rimColor: rimCol,
          isInkLimb: true,
        });
        const primaryM = createStyledStickmanMaterial(this.appearance.coatColor, style.preset, {
          rimColor: isSuperpower ? '#fef08a' : isLilacFemale ? '#e9d5ff' : '#ffffff',
        });
        const shadeM = createStyledStickmanMaterial(
          this.appearance.coatShadeColor || this.appearance.coatColor,
          style.preset,
          { rimColor: rimCol },
        );
        const innerIsDark = new THREE.Color(this.appearance.vestColor || '#1e293b').getHSL({ h: 0, s: 0, l: 0 }).l < 0.22;
        const innerM = createStyledStickmanMaterial(this.appearance.vestColor, style.preset, {
          rimColor: isSuperpower ? '#facc15' : '#c4b5fd',
          isInkLimb: innerIsDark,
        });
        const accentM = createStyledStickmanMaterial(this.appearance.tieColor, style.preset, {
          rimColor: isSuperpower ? '#86efac' : '#fda4af',
        });
        const trimM = createStyledStickmanMaterial('#f8fafc', style.preset, {
          rimColor: '#e2e8f0',
        });
        const hairM = createStyledStickmanMaterial(this.appearance.hairColor, style.preset, {
          rimColor: isSuperpower ? '#fef08a' : '#d8b4fe',
        });

        this.styleMats.push(skinM, inkM, primaryM, shadeM, innerM, accentM, trimM, hairM);
        this.styleInkMat = inkM;
        this.headMesh.material = skinM;
        this.leftEarMesh.material = skinM;
        this.rightEarMesh.material = skinM;
        this.neckMesh.material = inkM;
        this.pelvisMesh.material = inkM;
        this.leftShoulderCap.material = inkM;
        this.rightShoulderCap.material = inkM;
        const useInkHands =
          this.appearance.outfitStyle !== 'gym_crop' && this.appearance.outfitStyle !== 'gym_tank';
        this.leftArm.endMesh.material = useInkHands ? inkM : skinM;
        this.rightArm.endMesh.material = useInkHands ? inkM : skinM;
        for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) {
          limb.upperMesh.material = inkM;
          limb.jointMesh.material = inkM;
          limb.lowerMesh.material = inkM;
        }
        this.applyUnifiedOutfitRoleMaterials({
          primary: primaryM,
          shade: shadeM,
          inner: innerM,
          accent: accentM,
          trim: trimM,
          skin: skinM,
          hair: hairM,
        });
      }

      for (const m of prevMats) m.dispose();

      const hoseMat = this.styleInkMat ?? this.inkLimbMat;
      if (this.styleArmHoseL) this.styleArmHoseL.mesh.material = hoseMat;
      if (this.styleArmHoseR) this.styleArmHoseR.mesh.material = hoseMat;
      if (this.styleLegHoseL) this.styleLegHoseL.mesh.material = hoseMat;
      if (this.styleLegHoseR) this.styleLegHoseR.mesh.material = hoseMat;
    }

    // 2. Body-Type & Plan B Silhouette Proportions + Dynamic Outer-Edge Shoulder/Neck Binding
    const arch = isClassicAllOff
      ? getBodyArchetypeProfile('standard', 0)
      : getBodyArchetypeProfile(style.bodyArchetype, seedIndex);
    const shapeM =
      style.preset === 'classic' || isHeroPlanB || bodyOvr
        ? null
        : getBodyShapeMetrics(style.bodyShape);
    const torsoSx = bodyOvr
      ? bodyOvr.torsoScaleX
      : isClassicAllOff
        ? 1
        : arch.torsoScaleX * (shapeM ? shapeM.torsoScaleX : 1);
    const torsoSy = bodyOvr
      ? bodyOvr.torsoScaleY
      : isClassicAllOff
        ? 1
        : arch.torsoScaleY * (shapeM ? shapeM.torsoScaleY : 1);
    const torsoSz = bodyOvr
      ? bodyOvr.torsoScaleZ
      : isClassicAllOff
        ? 1
        : arch.torsoScaleZ * (shapeM ? shapeM.torsoScaleZ : 1);
    const armLimbR = 0.038 * (bodyOvr ? thickMul : isClassicAllOff ? 1 : arch.limbRadiusMul * thickMul);

    const activeTorsoOutfits = [
      this.coatGroup,
      this.gymCropGroup,
      this.gymTankGroup,
      this.hoodieGroup,
      this.casualJacketGroup,
      this.mayorSuitGroup,
      this.superpowerTimeGroup,
      this.lilacTeeSkirtGroup,
    ];
    const invSx = 1 / Math.max(0.55, torsoSx);
    const invSy = 1 / Math.max(0.55, torsoSy);
    const invSz = 1 / Math.max(0.55, torsoSz);
    for (const outfit of activeTorsoOutfits) {
      outfit.scale.set(torsoSx, torsoSy, torsoSz);
      if (outfit.visible) {
        // Counter-scale emblems (heart buckle, collar rings, tie knots) so body scaling never warps them
        outfit.traverse((obj) => {
          if (!obj.userData.counterScaleEmblem) return;
          if (!obj.userData._baseEmblemScale) {
            obj.userData._baseEmblemScale = obj.scale.clone();
          }
          const bs = obj.userData._baseEmblemScale as THREE.Vector3;
          obj.scale.set(bs.x * invSx, bs.y * invSy, bs.z * invSz);
        });
      }
    }
    // Contract 5: Derived Shoulder-Fit Formula + Turnaround Silhouette Sculpting
    const shoulderMul = bodyOvr?.shoulderMul ?? 1.0;
    const hipMul = bodyOvr?.hipMul ?? 1.0;
    const handFootMul = bodyOvr?.handFootMul ?? 1.0;
    const earScale = bodyOvr?.earScale ?? 1.0;

    const baseSkirtHipSx = torsoSx * (0.74 + 0.26 * hipMul);
    const baseSkirtHipSz = torsoSz * (0.82 + 0.18 * hipMul);
    this.hipFlutedSkirtGroup.scale.set(baseSkirtHipSx, 1, baseSkirtHipSz);
    this.hipAthleticShortsGroup.scale.set(baseSkirtHipSx, 1, baseSkirtHipSz);

    this.headPivot.scale.setScalar(
      bodyOvr
        ? bodyOvr.headScaleMul
        : isClassicAllOff
          ? 1
          : arch.headScaleMul * (shapeM ? shapeM.headScaleMul : 1),
    );
    if (bodyOvr) {
      this.root.scale.setScalar(bodyOvr.heightMul);
    }

    const fit = this.getActiveOutfitFitSpec();
    const torsoOuterHalfX = fit.baseHalfX * torsoSx * (0.85 + 0.15 * shoulderMul);
    const torsoFrontHalfZ = fit.frontZ * torsoSz;
    const boundShoulderX = torsoOuterHalfX + armLimbR * (1 - fit.socketEmbed) + fit.shoulderPad;
    const boundShoulderY = fit.baseShoulderY * torsoSy;
    const boundNeckY = 0.45 * torsoSy;

    this.leftArm.upperPivot.position.set(-boundShoulderX, boundShoulderY, 0);
    this.rightArm.upperPivot.position.set(boundShoulderX, boundShoulderY, 0);
    this.neckPivot.position.set(0, boundNeckY, 0);
    this.leftArm.endPivot.position.set(0, -this.armLowerSpan, 0);
    this.rightArm.endPivot.position.set(0, -this.armLowerSpan, 0);

    // Sculpt deltoids, pelvis, hip socket spread, ears & stylized hand/boot proportions per body archetype
    const deltScale = THREE.MathUtils.clamp((armLimbR / 0.038) * (0.72 + 0.28 * shoulderMul), 0.72, 1.85);
    this.leftShoulderCap.scale.set(deltScale, deltScale * (0.94 + 0.08 * shoulderMul), deltScale * 0.96);
    this.rightShoulderCap.scale.set(deltScale, deltScale * (0.94 + 0.08 * shoulderMul), deltScale * 0.96);
    this.neckMesh.scale.set(0.88 + 0.16 * shoulderMul, 1.0, 0.92 + 0.08 * torsoSz);
    this.pelvisMesh.scale.set(torsoSx * hipMul, 1.0, torsoSz * (0.92 + 0.12 * hipMul));
    const hipSocketX = 0.095 * THREE.MathUtils.clamp(torsoSx * 0.45 + hipMul * 0.55, 0.82, 1.24);
    this.leftLeg.upperPivot.position.x = -hipSocketX;
    this.rightLeg.upperPivot.position.x = hipSocketX;
    this.leftEarMesh.scale.setScalar(earScale);
    this.rightEarMesh.scale.setScalar(earScale);
    this.leftArm.endMesh.scale.setScalar(handFootMul);
    this.rightArm.endMesh.scale.setScalar(handFootMul);
    this.leftSneakerGroup.scale.setScalar(handFootMul);
    this.rightSneakerGroup.scale.setScalar(handFootMul);
    this.leftPointedShoeGroup.scale.setScalar(handFootMul);
    this.rightPointedShoeGroup.scale.setScalar(handFootMul);
    this.leftSleekShoeGroup.scale.setScalar(handFootMul);
    this.rightSleekShoeGroup.scale.setScalar(handFootMul);

    // Contract 6: Arm-scaled articulated sleeves (cuffs, tubes, and elbow seam spheres scale with armLimbR)
    this.leftArmSleeveRig.setModeAndScale(fit.sleeveMode, armLimbR);
    this.rightArmSleeveRig.setModeAndScale(fit.sleeveMode, armLimbR);

    // Optional stance override for Character Preset Studio (lets any outfit strike clean Idle or Hands-on-Hips!)
    if (extraOpts?.stanceOverride === 'hands_on_hips') {
      const breath = Math.sin(timeSec * 2.2);
      this.hipPivot.position.set(0, 0.56 + breath * 0.007, 0);
      this.torsoPivot.rotation.set(-0.02 + breath * 0.014, 0, 0);
      this.leftLeg.upperPivot.rotation.set(0, 0.06, 0.08);
      this.rightLeg.upperPivot.rotation.set(0, -0.06, -0.08);
      this.leftArm.upperPivot.rotation.set(0.08, 0.0, -0.68 - breath * 0.02);
      this.leftArm.lowerPivot.rotation.set(-0.18, 0, 1.32);
      this.rightArm.upperPivot.rotation.set(0.08, 0.0, 0.68 + breath * 0.02);
      this.rightArm.lowerPivot.rotation.set(-0.18, 0, -1.32);
    } else if (extraOpts?.stanceOverride === 'living_idle') {
      const breath = Math.sin(timeSec * 2.1);
      this.hipPivot.position.set(0, 0.56 + breath * 0.008, 0);
      this.torsoPivot.rotation.set(-0.02 + breath * 0.015, 0, 0);
      this.leftLeg.upperPivot.rotation.set(0, 0.08, 0.06);
      this.rightLeg.upperPivot.rotation.set(0, -0.08, -0.06);
      this.leftArm.upperPivot.rotation.set(0.04, 0, -0.22 - breath * 0.02);
      this.leftArm.lowerPivot.rotation.set(-0.14, 0, 0.12);
      this.rightArm.upperPivot.rotation.set(0.04, 0, 0.22 + breath * 0.02);
      this.rightArm.lowerPivot.rotation.set(-0.14, 0, -0.12);
    }

    // Living Breathing & Subtle Weight-Shift Idle Layer (prevents static frozen posture; paused when frozen!)
    const enableBreathing = extraOpts?.breathing ?? isHeroPlanB;
    if (enableBreathing && !extraOpts?.frozen) {
      const phase = timeSec * 2.55 + seedIndex * 1.73;
      const breath = Math.sin(phase);
      const sway = Math.sin(timeSec * 1.25 + seedIndex * 2.41);
      const headMicro = Math.sin(timeSec * 1.7 + seedIndex * 1.17);

      // Ribcage rise & subtle chest expansion
      this.hipPivot.position.y += breath * 0.012;
      this.hipPivot.rotation.z += sway * 0.02;
      this.torsoPivot.rotation.x += breath * 0.032;
      this.torsoPivot.rotation.z -= sway * 0.014;

      // Shoulders rise with inhale + organic subtle arm relaxation sway
      this.leftArm.upperPivot.position.y += breath * 0.011;
      this.rightArm.upperPivot.position.y += breath * 0.011;
      this.leftArm.upperPivot.rotation.z += breath * 0.036 + sway * 0.022;
      this.rightArm.upperPivot.rotation.z -= breath * 0.036 - sway * 0.022;
      this.leftArm.upperPivot.rotation.x += Math.sin(phase - 0.5) * 0.028;
      this.rightArm.upperPivot.rotation.x += Math.sin(phase - 0.5) * 0.028;
      this.leftArm.lowerPivot.rotation.x += Math.sin(phase - 0.9) * 0.035;
      this.rightArm.lowerPivot.rotation.x += Math.sin(phase - 0.9) * 0.035;

      // Subtle living head counter-bob, natural micro gaze & organic ponytail bounce
      this.headPivot.rotation.x += Math.sin(phase - 0.65) * 0.032;
      this.headPivot.rotation.z += headMicro * 0.024;
      this.headPivot.rotation.y += Math.sin(timeSec * 0.9 + seedIndex * 1.5) * 0.038;
      this.highPonytailPivot.rotation.z += Math.sin(phase - 0.8) * 0.045;
      this.highPonytailPivot.rotation.x += breath * 0.032;
    }

    // Smooth Spring-Blended Pose Cross-Fade Layer (eliminates hard joint snapping between animations!)
    if (extraOpts?.smoothBlend && !extraOpts?.frozen) {
      const safeDt = Math.min(0.05, Math.max(0.002, dt));
      const rate = extraOpts.smoothRate ?? 13.5;
      const alpha = 1 - Math.exp(-safeDt * rate);
      const snap = !this.smoothPoseInitialized;
      if (snap) {
        this.smoothHipPos.copy(this.hipPivot.position);
      } else {
        this.smoothHipPos.lerp(this.hipPivot.position, alpha);
        this.hipPivot.position.copy(this.smoothHipPos);
      }
      this.dampVec3Euler('hipRot', this.hipPivot.rotation, alpha, snap);
      this.dampVec3Euler('torsoRot', this.torsoPivot.rotation, alpha, snap);
      this.dampVec3Euler('headRot', this.headPivot.rotation, alpha, snap);
      this.dampVec3Euler('lArmUp', this.leftArm.upperPivot.rotation, alpha, snap);
      this.dampVec3Euler('lArmLow', this.leftArm.lowerPivot.rotation, alpha, snap);
      this.dampVec3Euler('rArmUp', this.rightArm.upperPivot.rotation, alpha, snap);
      this.dampVec3Euler('rArmLow', this.rightArm.lowerPivot.rotation, alpha, snap);
      this.dampVec3Euler('lLegUp', this.leftLeg.upperPivot.rotation, alpha, snap);
      this.dampVec3Euler('lLegLow', this.leftLeg.lowerPivot.rotation, alpha, snap);
      this.dampVec3Euler('lLegEnd', this.leftLeg.endPivot.rotation, alpha, snap);
      this.dampVec3Euler('rLegUp', this.rightLeg.upperPivot.rotation, alpha, snap);
      this.dampVec3Euler('rLegLow', this.rightLeg.lowerPivot.rotation, alpha, snap);
      this.dampVec3Euler('rLegEnd', this.rightLeg.endPivot.rotation, alpha, snap);
      this.smoothPoseInitialized = true;
    }

    // Active Head-Whip & Hop Impulse Overlays (applied cleanly post-blend so Verlet hair gets crisp inertia!)
    if (!extraOpts?.frozen) {
      const safeDt = Math.min(0.05, Math.max(0.002, dt));
      if (this.headWhipClock < 1.1) {
        this.headWhipClock += safeDt;
        const t = this.headWhipClock;
        const env = Math.exp(-t * 5.2);
        const whipYaw = Math.sin(t * 14.5) * env * 0.78 * this.headWhipDir;
        const whipRoll = Math.sin(t * 14.5 - 0.5) * env * 0.22 * this.headWhipDir;
        this.headPivot.rotation.y += whipYaw;
        this.headPivot.rotation.z += whipRoll;
        this.torsoPivot.rotation.y += whipYaw * 0.22;
      }
      if (this.hopClock < 0.85) {
        this.hopClock += safeDt;
        const t = this.hopClock;
        if (t < 0.14) {
          // Anticipation crouch
          const u = t / 0.14;
          const crouch = Math.sin(u * Math.PI);
          this.hipPivot.position.y -= crouch * 0.085;
          this.torsoPivot.rotation.x += crouch * 0.14;
          this.leftLeg.upperPivot.rotation.x -= crouch * 0.42;
          this.rightLeg.upperPivot.rotation.x -= crouch * 0.42;
          this.leftLeg.lowerPivot.rotation.x += crouch * 0.78;
          this.rightLeg.lowerPivot.rotation.x += crouch * 0.78;
        } else if (t < 0.52) {
          // Airborne arc
          const u = (t - 0.14) / 0.38;
          const arc = Math.sin(u * Math.PI);
          this.hipPivot.position.y += arc * 0.32;
          this.torsoPivot.rotation.x -= arc * 0.08;
          this.leftArm.upperPivot.rotation.z -= arc * 0.35;
          this.rightArm.upperPivot.rotation.z += arc * 0.35;
        } else {
          // Soft landing squash & rebound
          const u = (t - 0.52) / 0.33;
          const rebound = Math.sin(u * Math.PI) * Math.exp(-u * 1.8);
          this.hipPivot.position.y -= rebound * 0.07;
          this.torsoPivot.rotation.x += rebound * 0.1;
          this.leftLeg.upperPivot.rotation.x -= rebound * 0.32;
          this.rightLeg.upperPivot.rotation.x -= rebound * 0.32;
          this.leftLeg.lowerPivot.rotation.x += rebound * 0.58;
          this.rightLeg.lowerPivot.rotation.x += rebound * 0.58;
        }
      }
    }

    // Dynamic Hip-Anchored Fluted Skirt & Athletic Shorts Fit + Stride Pitch/Z-Flare
    // Always clears live pelvis & thigh dimensions across all 9 body presets (and seamless SkinnedMesh!)
    const seamlessPreviewSpec = extraOpts?.useSeamlessBody
      ? buildSeamlessBodySpec({
          body: bodyOvr,
          appearance: this.appearance,
          limbThickness: thickMul,
          shoulderX: boundShoulderX,
          shoulderY: boundShoulderY,
          hipX: hipSocketX,
          neckY: boundNeckY,
        })
      : null;
    const livePelvisRx = seamlessPreviewSpec
      ? Math.max(
          seamlessPreviewSpec.hipX + seamlessPreviewSpec.thighRadius * 0.72,
          seamlessPreviewSpec.torsoRx * seamlessPreviewSpec.hipScale * 0.90,
        )
      : torsoOuterHalfX * 0.84 * hipMul;
    const livePelvisRz = seamlessPreviewSpec
      ? seamlessPreviewSpec.torsoRz * (0.86 + 0.10 * seamlessPreviewSpec.hipScale)
      : torsoFrontHalfZ * (0.90 + 0.10 * hipMul);

    if (this.hipFlutedSkirtGroup.visible) {
      const lThighX = this.leftLeg.upperPivot.rotation.x;
      const rThighX = this.rightLeg.upperPivot.rotation.x;
      const meanPitch = (lThighX + rThighX) * 0.5;
      const strideAmp = Math.abs(lThighX - rThighX);
      this.hipFlutedSkirtGroup.rotation.x = THREE.MathUtils.clamp(meanPitch * 0.34, -0.28, 0.28);
      const flareZ = 1 + Math.min(1.3, strideAmp) * 0.22;
      const flareX = 1 + Math.min(1.2, strideAmp) * 0.05;
      const minSkirtSx = (livePelvisRx + 0.014) / 0.128;
      const minSkirtSz = (livePelvisRz + 0.014) / 0.104;
      this.hipFlutedSkirtGroup.scale.set(
        Math.max(baseSkirtHipSx, minSkirtSx) * flareX,
        1,
        Math.max(baseSkirtHipSz, minSkirtSz) * flareZ,
      );
    }
    if (this.hipAthleticShortsGroup.visible) {
      const minShortsSx = (livePelvisRx + 0.012) / 0.124;
      const minShortsSz = (livePelvisRz + 0.012) / 0.102;
      this.hipAthleticShortsGroup.scale.set(
        Math.max(baseSkirtHipSx, minShortsSx),
        1,
        Math.max(baseSkirtHipSz, minShortsSz),
      );
    }

    // Zero-GC Self-Clearance Pass for modular stickman arms against active outfit torso & head
    if (this.root.visible) {
      const handR = style.chunkyFootwearAndMittens ? 0.056 : 0.052;
      const eyeDepthZ = style.expressive3DFace ? 0.055 : 0.018;
      enforceArmSelfClearance({
        side: -1,
        rootForWorldUpdate: this.root,
        spineSpace: this.torsoPivot,
        shoulderPivot: this.leftArm.upperPivot,
        elbowPivot: this.leftArm.lowerPivot,
        handAnchor: this.leftArm.endPivot,
        headGroup: this.headPivot,
        headRx: HEAD_RX,
        headRy: HEAD_RY,
        headRz: HEAD_RZ,
        eyeProtrusionZ: eyeDepthZ,
        torsoOuterHalfX,
        torsoFrontHalfZ,
        torsoMinY: 0.0,
        torsoMaxY: boundNeckY,
        handRadius: handR,
        elbowRadius: armLimbR + 0.008,
      });
      enforceArmSelfClearance({
        side: 1,
        rootForWorldUpdate: this.root,
        spineSpace: this.torsoPivot,
        shoulderPivot: this.rightArm.upperPivot,
        elbowPivot: this.rightArm.lowerPivot,
        handAnchor: this.rightArm.endPivot,
        headGroup: this.headPivot,
        headRx: HEAD_RX,
        headRy: HEAD_RY,
        headRz: HEAD_RZ,
        eyeProtrusionZ: eyeDepthZ,
        torsoOuterHalfX,
        torsoFrontHalfZ,
        torsoMinY: 0.0,
        torsoMaxY: boundNeckY,
        handRadius: handR,
        elbowRadius: armLimbR + 0.008,
      });
    }

    // 2b. V2 Multi-Spine Verlet Sculpted Hair Pipeline (always updated AFTER head animation & world matrix!)
    const resolvedVerlet =
      extraOpts?.verletHair ??
      (this.appearance.hairStyle === 'spiky_blonde'
        ? {
            style: 'spiky' as VerletHairStyleId,
            bangs: 'swept' as BangsPresetId,
            seed: 11,
            rootColor: '#c9a124',
            tipColor: this.appearance.hairColor || '#f5dc5c',
            scrunchieColor: this.appearance.tieColor || '#2ea64f',
            windStrength: 0.38,
            halftoneShadow: true,
          }
        : this.appearance.hairStyle === 'high_ponytail_scrunchie'
          ? {
              style: 'ponytail' as VerletHairStyleId,
              bangs: 'swept' as BangsPresetId,
              seed: 5,
              rootColor: '#362319',
              tipColor: this.appearance.hairColor || '#6b4531',
              scrunchieColor: this.appearance.tieColor || '#9e4356',
              windStrength: 0.48,
              halftoneShadow: true,
            }
          : null);

    if (resolvedVerlet && extraOpts?.useSolidHair) {
      // Opt-in Solid Sculpted Volumetric Hair Shell (zero clipping, watertight scalp + plush lobes)
      if (this.verletHair) this.verletHair.group.visible = false;
      this.hairShortGroup.visible = false;
      this.hairPonytailGroup.visible = false;
      this.hairSpikyBlondeGroup.visible = false;
      this.hairHighPonytailGroup.visible = false;

      const hasBand =
        this.appearance.headgear === 'heart_headband' ||
        this.appearance.headgear === 'headband';
      const resolvedBangs = resolvedVerlet.bangs ?? resolvedVerlet.params?.bangs ?? 'swept';
      const resolvedSeed = resolvedVerlet.seed ?? resolvedVerlet.params?.seed ?? 11;
      const solidKey = `${resolvedVerlet.style}|${resolvedBangs}|${resolvedSeed}|${hasBand ? 1 : 0}`;

      if (this.activeSolidHairKey !== solidKey) {
        if (this.solidHair) {
          this.headSocket.remove(this.solidHair.group);
          this.solidHair.dispose();
          this.solidHair = null;
        }
        this.activeSolidHairKey = solidKey;
        this.lastSolidHairColorKey = '';
        if (resolvedVerlet.style !== 'bald') {
          this.solidHair = new SolidSculptedHairRig({
            style: resolvedVerlet.style,
            bangs: resolvedBangs,
            rootColor: resolvedVerlet.rootColor,
            tipColor: resolvedVerlet.tipColor,
            scrunchieColor: resolvedVerlet.scrunchieColor,
            headRx: HEAD_RX,
            headRy: HEAD_RY,
            headRz: HEAD_RZ,
            hasHeadband: hasBand,
            outlineWidthPx: 2.0,
            seed: resolvedSeed,
          });
          this.headSocket.add(this.solidHair.group);
        }
      }

      if (this.solidHair) {
        this.solidHair.group.visible = true;
        const cKey = `${resolvedVerlet.rootColor}|${resolvedVerlet.tipColor}|${resolvedVerlet.scrunchieColor ?? ''}`;
        if (cKey !== this.lastSolidHairColorKey) {
          this.lastSolidHairColorKey = cKey;
          this.solidHair.setColors(
            resolvedVerlet.rootColor,
            resolvedVerlet.tipColor,
            resolvedVerlet.scrunchieColor,
          );
        }
        this.root.updateMatrixWorld(true);
        this.solidHair.update(this.headSocket, dt, {
          frozen: extraOpts?.frozen,
          windStrength: resolvedVerlet.windStrength ?? 0.42,
          timeSec,
          shoulderWidthMul: torsoSx * (0.85 + 0.15 * shoulderMul),
          torsoDepthMul: torsoSz,
        });
      }
    } else {
      if (this.solidHair) this.solidHair.group.visible = false;

      if (resolvedVerlet) {
        const hasBand =
          this.appearance.headgear === 'heart_headband' ||
          this.appearance.headgear === 'headband';
        const resolvedBangs = resolvedVerlet.bangs ?? resolvedVerlet.params?.bangs ?? 'swept';
        const resolvedSeed = resolvedVerlet.seed ?? resolvedVerlet.params?.seed ?? 11;
        const halftoneShadow = resolvedVerlet.halftoneShadow ?? true;
        const p = resolvedVerlet.params;
        const geomKey = [
          resolvedVerlet.style,
          resolvedBangs,
          resolvedSeed,
          hasBand ? 1 : 0,
          halftoneShadow ? 1 : 0,
          p?.density ?? '',
          p?.curl ?? '',
          p?.bangLength ?? '',
          p?.tailLength ?? '',
          p?.hairLength ?? '',
          p?.flex ?? '',
        ].join('|');

        if (this.activeVerletHairKey !== geomKey) {
          if (this.verletHair) {
            this.headSocket.remove(this.verletHair.group);
            this.verletHair.dispose();
            this.verletHair = null;
          }
          this.activeVerletHairKey = geomKey;
          this.lastVerletColorKey = '';
          if (resolvedVerlet.style !== 'bald') {
            this.verletHair = new VerletHairRig({
              style: resolvedVerlet.style,
              rootColor: resolvedVerlet.rootColor,
              tipColor: resolvedVerlet.tipColor,
              scrunchieColor: resolvedVerlet.scrunchieColor,
              headRx: HEAD_RX,
              headRy: HEAD_RY,
              headRz: HEAD_RZ,
              hasHeadband: hasBand,
              halftoneShadow,
              outlineWidthPx: 2.05,
              params: {
                ...resolvedVerlet.params,
                bangs: resolvedBangs,
                seed: resolvedSeed,
              },
            });
            this.headSocket.add(this.verletHair.group);
          }
        }

        if (this.verletHair) {
          // Hide rigid legacy hair groups cleanly whenever Verlet sculpted hair is active
          this.hairShortGroup.visible = false;
          this.hairPonytailGroup.visible = false;
          this.hairSpikyBlondeGroup.visible = false;
          this.hairHighPonytailGroup.visible = false;
          this.verletHair.group.visible = true;

          const cKey = `${resolvedVerlet.rootColor}|${resolvedVerlet.tipColor}|${resolvedVerlet.scrunchieColor ?? ''}`;
          if (cKey !== this.lastVerletColorKey) {
            this.lastVerletColorKey = cKey;
            this.verletHair.setColors(
              resolvedVerlet.rootColor,
              resolvedVerlet.tipColor,
              resolvedVerlet.scrunchieColor,
            );
          }

          // Critical pipeline order: fresh world matrix FIRST, then 2-substep Verlet physics & anti-clipping!
          this.root.updateMatrixWorld(true);
          this.verletHair.update(this.headSocket, dt, {
            frozen: extraOpts?.frozen,
            windStrength: resolvedVerlet.windStrength ?? 0.42,
            timeSec,
            headbandPadding: hasBand ? 0.022 : 0.008,
            shoulderWidthMul: torsoSx * (0.85 + 0.15 * shoulderMul),
            torsoDepthMul: torsoSz,
          });
        }
      } else if (this.verletHair) {
        this.verletHair.group.visible = false;
      }
    }

    // 2c. Zero-GC SoA Verlet Cloth Simulation Pipeline (9 body-adaptive dynamic capsules + gap-bridged garments!)
    const clothCfg = extraOpts?.verletCloth;
    const activeGarment: VerletClothGarmentId = clothCfg?.garment ?? 'none';

    // Contract 7: Cloth-vs-Rigid Conflict Matrix (cleanly hides overlapping rigid shells/hoods/skirts when Verlet cloth is active)
    const hideOuterShell =
      activeGarment === 'open_jacket' ||
      activeGarment === 'trench_coat' ||
      activeGarment === 'split_tunic';
    const hideHoodCowl =
      activeGarment === 'hero_cape' ||
      activeGarment === 'draped_poncho' ||
      activeGarment === 'open_jacket' ||
      activeGarment === 'trench_coat' ||
      activeGarment === 'split_tunic' ||
      activeGarment === 'hoodie_hem';
    const hideHipSkirt =
      activeGarment === 'pleated_skirt' || activeGarment === 'split_tunic';

    for (const outfit of [...activeTorsoOutfits, this.hipFlutedSkirtGroup]) {
      if (!outfit.visible) continue;
      outfit.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const layer = obj.userData.outfitLayer as string | undefined;
        if (layer === 'outer_shell') {
          obj.visible = !hideOuterShell;
        } else if (layer === 'hood_cowl') {
          obj.visible = !hideHoodCowl;
        } else if (layer === 'hip_skirt') {
          obj.visible = !hideHipSkirt;
        }
      });
    }

    if (clothCfg && activeGarment !== 'none') {
      const clothHalftone = clothCfg.halftoneShadow ?? true;
      const clothGeomKey = [
        activeGarment,
        torsoSx.toFixed(2),
        torsoSy.toFixed(2),
        torsoSz.toFixed(2),
        hipMul.toFixed(2),
        clothHalftone ? 1 : 0,
      ].join('|');

      const primaryCol =
        clothCfg.primaryColor ??
        (activeGarment === 'pleated_skirt'
          ? this.appearance.vestColor || '#3c3b4c'
          : this.appearance.coatColor || '#ffe01b');
      const liningCol =
        clothCfg.liningColor ??
        (activeGarment === 'pleated_skirt'
          ? '#1e1b2e'
          : this.appearance.coatShadeColor || '#1e293b');
      const trimCol =
        clothCfg.trimColor ??
        (activeGarment === 'split_tunic'
          ? this.appearance.tieColor || '#1e293b'
          : this.appearance.vestColor || '#0f172a');
      const fabricId: ClothFabricPresetId = clothCfg.fabric ?? 'cotton';

      if (this.activeVerletClothKey !== clothGeomKey) {
        if (this.verletCloth) {
          this.root.remove(this.verletCloth.group);
          this.verletCloth.dispose();
          this.verletCloth = null;
        }
        this.activeVerletClothKey = clothGeomKey;
        this.lastVerletClothColorKey = '';
        this.lastVerletClothFabric = fabricId;
        this.verletCloth = new VerletClothRig({
          garment: activeGarment,
          primaryColor: primaryCol,
          liningColor: liningCol,
          trimColor: trimCol,
          fabric: fabricId,
          torsoScaleX: torsoSx * (0.9 + 0.1 * shoulderMul),
          torsoScaleY: torsoSy,
          torsoScaleZ: torsoSz,
          hipScaleMul: hipMul,
          halftoneShadow: clothHalftone,
          outlineWidthPx: 1.9,
        });
        this.root.add(this.verletCloth.group);
      }

      if (this.verletCloth) {
        this.verletCloth.group.visible = true;
        const ccKey = `${primaryCol}|${liningCol}|${trimCol}`;
        if (ccKey !== this.lastVerletClothColorKey) {
          this.lastVerletClothColorKey = ccKey;
          this.verletCloth.setColors(primaryCol, liningCol, trimCol);
        }
        if (fabricId !== this.lastVerletClothFabric) {
          this.lastVerletClothFabric = fabricId;
          this.verletCloth.setFabric(fabricId);
        }

        // Fresh world matrices FIRST, then populate all 9 body-adaptive collision capsules (zero GC!)
        this.root.updateMatrixWorld(true);
        const rootScale = this.root.scale.y || 1;
        const headS = this.headPivot.scale.y || 1;
        const limbRScale = THREE.MathUtils.clamp(armLimbR / 0.038, 0.72, 1.65);
        const caps = this._clothCapsules;
        const setCap = (idx: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) => {
          const c = caps[idx];
          c.p0x = ax; c.p0y = ay; c.p0z = az;
          c.p1x = bx; c.p1y = by; c.p1z = bz;
          c.radius = r;
        };

        // 0: Torso Core Capsule (tailored tightly to elliptical torso depth so coats never bulge out!)
        const effTorsoRx = seamlessPreviewSpec ? seamlessPreviewSpec.torsoRx : torsoOuterHalfX;
        const effTorsoRz = seamlessPreviewSpec ? seamlessPreviewSpec.torsoRz : torsoFrontHalfZ;
        this._capA.set(0, 0.08 * torsoSy, 0).applyMatrix4(this.torsoPivot.matrixWorld);
        this._capB.set(0, 0.36 * torsoSy, 0).applyMatrix4(this.torsoPivot.matrixWorld);
        const torsoCoreR = Math.min(effTorsoRx * 0.92, effTorsoRz * 1.04) * rootScale;
        setCap(0, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, torsoCoreR);

        // 1: Elliptical Pelvis / Hips Capsule: horizontal span + Z-matched radius fits BOTH X & Z to the millimeter!
        const pelvisCapR = (livePelvisRz + 0.005) * rootScale;
        const hipHalfSpan = Math.max(0.006, livePelvisRx - livePelvisRz);
        this._capA.set(-hipHalfSpan, -0.012, 0).applyMatrix4(this.hipPivot.matrixWorld);
        this._capB.set(hipHalfSpan, -0.012, 0).applyMatrix4(this.hipPivot.matrixWorld);
        setCap(1, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, pelvisCapR);

        // 2: Head Capsule (keeps capes, hoodie collars & ponchos cleanly off skull)
        this._capA.set(0, -0.02, 0).applyMatrix4(this.headPivot.matrixWorld);
        this._capB.set(0, 0.08, 0).applyMatrix4(this.headPivot.matrixWorld);
        setCap(2, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, 0.215 * headS * rootScale);

        // 3 & 4: Upper Arms (exact seamless/classic arm radius!)
        const effArmR = seamlessPreviewSpec ? seamlessPreviewSpec.armRadius : armLimbR;
        const upperArmCapR = Math.max(effArmR + 0.006, 0.046 * limbRScale) * rootScale;
        this.leftArm.upperPivot.getWorldPosition(this._capA);
        this.leftArm.lowerPivot.getWorldPosition(this._capB);
        setCap(3, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, upperArmCapR);

        this.rightArm.upperPivot.getWorldPosition(this._capA);
        this.rightArm.lowerPivot.getWorldPosition(this._capB);
        setCap(4, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, upperArmCapR);

        // 5 & 6: Forearms
        const foreArmCapR = Math.max(effArmR * 0.90 + 0.005, 0.042 * limbRScale) * rootScale;
        this.leftArm.lowerPivot.getWorldPosition(this._capA);
        this.leftArm.endPivot.getWorldPosition(this._capB);
        setCap(5, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, foreArmCapR);

        this.rightArm.lowerPivot.getWorldPosition(this._capA);
        this.rightArm.endPivot.getWorldPosition(this._capB);
        setCap(6, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, foreArmCapR);

        // 7 & 8: Thighs (pushes skirts, trench coats, split tunics & jackets outward cleanly during stride!)
        const effThighR = seamlessPreviewSpec ? seamlessPreviewSpec.thighRadius : 0.056 * limbRScale;
        const thighCapR = (effThighR + 0.010) * rootScale;
        this.leftLeg.upperPivot.getWorldPosition(this._capA);
        this.leftLeg.lowerPivot.getWorldPosition(this._capB);
        setCap(7, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, thighCapR);

        this.rightLeg.upperPivot.getWorldPosition(this._capA);
        this.rightLeg.lowerPivot.getWorldPosition(this._capB);
        setCap(8, this._capA.x, this._capA.y, this._capA.z, this._capB.x, this._capB.y, this._capB.z, thighCapR);

        this.verletCloth.update({
          rootMatrixWorld: this.root.matrixWorld,
          torsoMatrixWorld: this.torsoPivot.matrixWorld,
          hipMatrixWorld: this.hipPivot.matrixWorld,
          capsules: caps,
          capsuleCount: 9,
          dt,
          timeSec,
          windX: clothCfg.windX ?? 0,
          windY: clothCfg.windY ?? 0,
          windZ: clothCfg.windZ ?? 0,
          gustStrength: clothCfg.gustStrength ?? 0.45,
          floorY: 0.018,
          frozen: extraOpts?.frozen,
          showColliders: clothCfg.showColliders,
        });
      }
    } else if (this.verletCloth) {
      this.verletCloth.group.visible = false;
    }

    if (
      isClassicAllOff &&
      !this.styleFace3D &&
      !this.styleEmotes3D &&
      !this.styleArmHoseL &&
      !this.styleMittenL
    ) {
      for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) {
        limb.upperMesh.scale.set(1, 1, 1);
        limb.jointMesh.scale.set(1, 1, 1);
        limb.lowerMesh.scale.set(1, 1, 1);
      }
      return;
    }

    // 3. Real 3D Pop-Out Expressive Face (hides 2D face plates cleanly)
    if (style.expressive3DFace) {
      if (!this.styleFace3D) {
        this.styleFace3D = new Expressive3DFaceRig(HEAD_RX, HEAD_RY, HEAD_RZ);
        this.headPivot.add(this.styleFace3D.group);
      }
      this.styleFace3D.group.visible = true;
      this.eyesPlate.visible = false;
      this.mouthPlate.visible = false;
      const resolvedNoBlush = extraOpts?.noBlush ?? isHeroPlanB;
      const resolvedSharp = extraOpts?.sharpSerious ?? isHeroPlanB;
      const resolvedNatural = extraOpts?.naturalEyes ?? isHeroPlanB;
      const resolvedWinged = extraOpts?.wingedLashes ?? isLilacFemale;
      const lookX = extraOpts?.eyeLookX ?? 0;
      this.styleFace3D.update(exprHint, isTalking, blink, timeSec, dt, lookX, {
        noBlush: resolvedNoBlush,
        naturalEyes: resolvedNatural,
        sharpSerious: resolvedSharp,
        wingedLashes: resolvedWinged,
        faceType: extraOpts?.faceType,
        faceRendererMode: extraOpts?.faceRendererMode,
        eyeLookY: extraOpts?.eyeLookY,
      });
    } else {
      if (this.styleFace3D) this.styleFace3D.group.visible = false;
      this.eyesPlate.visible = true;
      this.mouthPlate.visible = true;
    }

    // 4. Orbiting 3D Comic Reaction Emotes
    const showEmotes = style.comicEmotes3D && style.comicEmoteOverride !== 'none';
    if (showEmotes) {
      if (!this.styleEmotes3D) {
        this.styleEmotes3D = new ComicEmotes3DRig(HEAD_RY, HEAD_RX, HEAD_RZ);
        this.headPivot.add(this.styleEmotes3D.group);
      }
      const resolved =
        style.comicEmoteOverride === 'auto'
          ? resolveAutoComicEmote(exprHint)
          : style.comicEmoteOverride;
      this.styleEmotes3D.group.visible = resolved !== 'none';
      if (resolved !== 'none') {
        this.styleEmotes3D.update(resolved, timeSec);
      }
    } else if (this.styleEmotes3D) {
      this.styleEmotes3D.group.visible = false;
    }

    // 5. Curved Noodle / Rubber-Hose Limbs (12-ring smooth bend + seamless shoulder/hip socket tucking)
    if (style.curvedLimbs) {
      if (!this.styleArmHoseL) {
        const hoseMat = this.styleInkMat ?? this.inkLimbMat;
        this.styleArmHoseL = new RubberHoseLimbMesh(hoseMat, 0.036, 12, 10);
        this.styleArmHoseR = new RubberHoseLimbMesh(hoseMat, 0.036, 12, 10);
        this.styleLegHoseL = new RubberHoseLimbMesh(hoseMat, 0.04, 12, 10);
        this.styleLegHoseR = new RubberHoseLimbMesh(hoseMat, 0.04, 12, 10);
        this.torsoPivot.add(this.styleArmHoseL.mesh, this.styleArmHoseR.mesh);
        this.hipPivot.add(this.styleLegHoseL.mesh, this.styleLegHoseR.mesh);
      }
      for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) {
        limb.upperMesh.visible = false;
        limb.jointMesh.visible = false;
        limb.lowerMesh.visible = false;
      }
      this.styleArmHoseL.mesh.visible = true;
      this.styleArmHoseR!.mesh.visible = true;
      this.styleLegHoseL!.mesh.visible = true;
      this.styleLegHoseR!.mesh.visible = true;

      this.root.updateMatrixWorld(true);
      const hoseRadiusMul = (bodyOvr ? 1.0 : arch.limbRadiusMul) * thickMul;
      this.updateLimbHose(this.styleArmHoseL, this.torsoPivot, this.leftArm, hoseRadiusMul, 0.018);
      this.updateLimbHose(this.styleArmHoseR!, this.torsoPivot, this.rightArm, hoseRadiusMul, -0.018);
      this.updateLimbHose(this.styleLegHoseL!, this.hipPivot, this.leftLeg, hoseRadiusMul, 0.012);
      this.updateLimbHose(this.styleLegHoseR!, this.hipPivot, this.rightLeg, hoseRadiusMul, -0.012);
    } else {
      for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) {
        limb.upperMesh.visible = true;
        limb.jointMesh.visible = true;
        limb.lowerMesh.visible = true;
        limb.upperMesh.scale.set(thickMul, 1, thickMul);
        limb.jointMesh.scale.setScalar(thickMul);
        limb.lowerMesh.scale.set(thickMul, 1, thickMul);
      }
      if (this.styleArmHoseL) this.styleArmHoseL.mesh.visible = false;
      if (this.styleArmHoseR) this.styleArmHoseR.mesh.visible = false;
      if (this.styleLegHoseL) this.styleLegHoseL.mesh.visible = false;
      if (this.styleLegHoseR) this.styleLegHoseR.mesh.visible = false;
    }

    // 6. Chunky Stylized Sneakers & Articulated Thumb-Mittens (preserve Hero Plan B slim hands & custom shoes!)
    if (style.chunkyFootwearAndMittens && !isHeroPlanB && !bodyOvr) {
      if (!this.styleMittenL) {
        const accent = this.appearance.coatColor || '#ef4444';
        this.styleMittenL = buildArticulatedMitten(this.appearance.skinColor, accent, -1, style.preset);
        this.styleMittenR = buildArticulatedMitten(this.appearance.skinColor, accent, 1, style.preset);
        this.leftArm.endPivot.add(this.styleMittenL.group);
        this.rightArm.endPivot.add(this.styleMittenR.group);

        this.styleSneakerL = buildChunkySneaker(accent, style.preset);
        this.styleSneakerR = buildChunkySneaker(accent, style.preset);
        this.leftLeg.endPivot.add(this.styleSneakerL.group);
        this.rightLeg.endPivot.add(this.styleSneakerR.group);
      }
      this.leftArm.endMesh.visible = false;
      this.rightArm.endMesh.visible = false;
      this.leftSneakerGroup.visible = false;
      this.rightSneakerGroup.visible = false;
      this.leftPointedShoeGroup.visible = false;
      this.rightPointedShoeGroup.visible = false;
      this.leftSleekShoeGroup.visible = false;
      this.rightSleekShoeGroup.visible = false;
      this.leftClassicShoe.visible = false;
      this.rightClassicShoe.visible = false;
      this.styleMittenL.group.visible = true;
      this.styleMittenR!.group.visible = true;
      this.styleSneakerL!.group.visible = true;
      this.styleSneakerR!.group.visible = true;

      const thumbWave = Math.sin(timeSec * 4.5 + seedIndex) * 0.22;
      this.styleMittenL.thumbPivot.rotation.z = thumbWave;
      this.styleMittenR!.thumbPivot.rotation.z = -thumbWave;
    } else if (this.styleMittenL) {
      this.leftArm.endMesh.visible = true;
      this.rightArm.endMesh.visible = true;
      this.styleMittenL.group.visible = false;
      this.styleMittenR!.group.visible = false;
      this.styleSneakerL!.group.visible = false;
      this.styleSneakerR!.group.visible = false;
    }

    // 7. Opt-in Single-Mesh Seamless SkinnedMesh Body (zero shoulder/elbow/hip seams!)
    if (extraOpts?.useSeamlessBody) {
      const spec = seamlessPreviewSpec!;
      const seamlessKey = [
        spec.shoulderX.toFixed(3),
        spec.shoulderY.toFixed(3),
        spec.hipX.toFixed(3),
        spec.neckY.toFixed(3),
        spec.torsoRx.toFixed(3),
        spec.torsoRz.toFixed(3),
        spec.waistScale.toFixed(2),
        spec.hipScale.toFixed(2),
        spec.armRadius.toFixed(3),
        spec.thighRadius.toFixed(3),
        spec.longSleeves ? 1 : 0,
        spec.shortSleeves ? 1 : 0,
        spec.showPantsColor ? 1 : 0,
      ].join('|');

      if (this.activeSeamlessBodyKey !== seamlessKey || !this.seamlessBody) {
        if (this.seamlessBody) {
          this.root.remove(this.seamlessBody.group);
          this.seamlessBody.dispose();
          this.seamlessBody = null;
        }
        this.activeSeamlessBodyKey = seamlessKey;
        this.seamlessBody = new SeamlessSkinnedBodyRig(spec, this.appearance);
        this.root.add(this.seamlessBody.group);
      }

      this.seamlessBody.group.visible = true;
      this.seamlessBody.updateColors(this.appearance, hideOuterShell);

      // Hide legacy segmented body, limbs, sleeves & boxy rigid torso shells so zero seams show!
      this.pelvisMesh.visible = false;
      this.neckMesh.visible = false;
      this.leftShoulderCap.visible = false;
      this.rightShoulderCap.visible = false;
      if (this.leftHipCapMesh) this.leftHipCapMesh.visible = false;
      if (this.rightHipCapMesh) this.rightHipCapMesh.visible = false;
      this.leftArmSleeveRig.upperGroup.visible = false;
      this.leftArmSleeveRig.lowerGroup.visible = false;
      this.rightArmSleeveRig.upperGroup.visible = false;
      this.rightArmSleeveRig.lowerGroup.visible = false;
      for (const limb of [this.leftArm, this.rightArm, this.leftLeg, this.rightLeg]) {
        limb.upperMesh.visible = false;
        limb.jointMesh.visible = false;
        limb.lowerMesh.visible = false;
      }
      if (this.styleArmHoseL) this.styleArmHoseL.mesh.visible = false;
      if (this.styleArmHoseR) this.styleArmHoseR.mesh.visible = false;
      if (this.styleLegHoseL) this.styleLegHoseL.mesh.visible = false;
      if (this.styleLegHoseR) this.styleLegHoseR.mesh.visible = false;
      for (const outfit of activeTorsoOutfits) {
        outfit.visible = false;
      }

      this.syncSeamlessBody();
      this.seamlessActiveLastFrame = true;
    } else {
      if (this.seamlessBody) {
        this.seamlessBody.group.visible = false;
      }
      if (this.seamlessActiveLastFrame) {
        this.pelvisMesh.visible = true;
        this.neckMesh.visible = true;
        this.leftShoulderCap.visible = true;
        this.rightShoulderCap.visible = true;
        if (this.leftHipCapMesh) this.leftHipCapMesh.visible = true;
        if (this.rightHipCapMesh) this.rightHipCapMesh.visible = true;
        this.leftArmSleeveRig.upperGroup.visible = true;
        this.leftArmSleeveRig.lowerGroup.visible = true;
        this.rightArmSleeveRig.upperGroup.visible = true;
        this.rightArmSleeveRig.lowerGroup.visible = true;
        this.lastAppKey = '';
        this.syncAppearance();
        this.seamlessActiveLastFrame = false;
      }
    }
  }

  public syncSeamlessBody(): void {
    if (!this.seamlessBody || !this.seamlessBody.group.visible) return;
    this.seamlessBody.syncFromPivots({
      hipPivot: this.hipPivot,
      torsoPivot: this.torsoPivot,
      neckPivot: this.neckPivot,
      leftArmUpper: this.leftArm.upperPivot,
      leftArmLower: this.leftArm.lowerPivot,
      rightArmUpper: this.rightArm.upperPivot,
      rightArmLower: this.rightArm.lowerPivot,
      leftLegUpper: this.leftLeg.upperPivot,
      leftLegLower: this.leftLeg.lowerPivot,
      rightLegUpper: this.rightLeg.upperPivot,
      rightLegLower: this.rightLeg.lowerPivot,
    });
  }

  /**
   * Applies additive Director Control joint offsets (head, torso, left/right shoulders & elbows)
   * and optional loose ragdoll wobble/droop directly onto the V2 rig skeleton, then re-syncs
   * curved rubber-hose limb meshes so limbs stay seamlessly connected.
   */
  public applyDirectorJointOverrides(
    charOv: CharacterAnimOverride,
    timeSec: number,
    style?: StickmanStyleConfig,
    bodyOverride?: BodyTypePreset,
  ): void {
    const useRagdoll =
      charOv.ragdollEnabled ||
      charOv.posePreset === 'ragdoll_flop' ||
      charOv.posePreset === 'dance_ragdoll';

    const hasJointEdit =
      Math.abs(charOv.headYawDelta) > 0.002 ||
      Math.abs(charOv.headPitchDelta) > 0.002 ||
      Math.abs(charOv.headRollDelta) > 0.002 ||
      Math.abs(charOv.spinePitchDelta) > 0.002 ||
      Math.abs(charOv.armRaiseL) > 0.002 ||
      Math.abs(charOv.armRaiseR) > 0.002 ||
      Math.abs(charOv.lShoulderXDelta) > 0.002 ||
      Math.abs(charOv.lShoulderYDelta) > 0.002 ||
      Math.abs(charOv.lShoulderZDelta) > 0.002 ||
      Math.abs(charOv.lElbowXDelta) > 0.002 ||
      Math.abs(charOv.rShoulderXDelta) > 0.002 ||
      Math.abs(charOv.rShoulderYDelta) > 0.002 ||
      Math.abs(charOv.rShoulderZDelta) > 0.002 ||
      Math.abs(charOv.rElbowXDelta) > 0.002;

    if (!hasJointEdit && !useRagdoll) return;

    // Additive manual Director joint angles
    this.neckPivot.rotation.y += charOv.headYawDelta;
    this.neckPivot.rotation.x += charOv.headPitchDelta;
    this.neckPivot.rotation.z += charOv.headRollDelta;
    this.torsoPivot.rotation.x += charOv.spinePitchDelta;

    this.leftArm.upperPivot.rotation.x += -charOv.armRaiseL * 2.2 + charOv.lShoulderXDelta;
    this.leftArm.upperPivot.rotation.y += charOv.lShoulderYDelta;
    this.leftArm.upperPivot.rotation.z += charOv.lShoulderZDelta;
    this.leftArm.lowerPivot.rotation.x += -charOv.lElbowXDelta;

    this.rightArm.upperPivot.rotation.x += -charOv.armRaiseR * 2.2 + charOv.rShoulderXDelta;
    this.rightArm.upperPivot.rotation.y += charOv.rShoulderYDelta;
    this.rightArm.upperPivot.rotation.z += charOv.rShoulderZDelta;
    this.rightArm.lowerPivot.rotation.x += -charOv.rElbowXDelta;

    // Physics-style bouncy ragdoll / dance flop modulation when enabled
    if (useRagdoll) {
      const m = THREE.MathUtils.clamp(charOv.ragdollMul || 1.0, 0.1, 2.5);
      const speed = Math.max(0.2, charOv.animSpeed || 1.0);
      const impulsePhase = (charOv.ragdollImpulseNonce || 0) * 1.37;
      const rt = timeSec * speed + impulsePhase;
      const isFlop = charOv.posePreset === 'ragdoll_flop';
      const sway = Math.sin(rt * 5.8) * 0.28 * m;
      const bounce = Math.abs(Math.sin(rt * 7.2)) * 0.14 * m;

      this.hipPivot.position.y -= (isFlop ? 0.28 : 0.08) * Math.min(1.4, m) - bounce * 0.35;
      this.torsoPivot.rotation.x += (isFlop ? 0.55 : 0.14) * m + Math.cos(rt * 6.4) * 0.18 * m;
      this.torsoPivot.rotation.z += sway * 0.9;
      this.neckPivot.rotation.z += -sway * 1.45;
      this.neckPivot.rotation.x += Math.sin(rt * 8.1) * 0.24 * m;

      this.leftArm.upperPivot.rotation.x += Math.sin(rt * 6.8 + 0.5) * 0.9 * m - (isFlop ? 0.6 : 0.9);
      this.leftArm.upperPivot.rotation.z += 0.45 * m + Math.cos(rt * 5.4) * 0.4 * m;
      this.leftArm.lowerPivot.rotation.x += -Math.abs(Math.sin(rt * 7.5)) * 0.75 * m;

      this.rightArm.upperPivot.rotation.x += Math.cos(rt * 6.8) * 0.9 * m - (isFlop ? 0.6 : 0.9);
      this.rightArm.upperPivot.rotation.z += -0.45 * m - Math.sin(rt * 5.4) * 0.4 * m;
      this.rightArm.lowerPivot.rotation.x += -Math.abs(Math.cos(rt * 7.5)) * 0.75 * m;
    }

    // Re-sync rubber-hose limb meshes when curved limbs are active so arms never detach from joints!
    if (this.styleArmHoseL && this.styleArmHoseL.mesh.visible && style) {
      const arch = getBodyArchetypeProfile(style.bodyArchetype, 0);
      const thickMul = bodyOverride
        ? THREE.MathUtils.clamp(bodyOverride.limbThickness, 0.42, 1.35)
        : THREE.MathUtils.clamp(style.limbThickness || 0.72, 0.42, 1.2);
      const hoseRadiusMul = (bodyOverride ? 1.0 : arch.limbRadiusMul) * thickMul;
      this.root.updateMatrixWorld(true);
      this.updateLimbHose(this.styleArmHoseL, this.torsoPivot, this.leftArm, hoseRadiusMul, 0.018);
      if (this.styleArmHoseR) {
        this.updateLimbHose(this.styleArmHoseR, this.torsoPivot, this.rightArm, hoseRadiusMul, -0.018);
      }
      if (this.styleLegHoseL) {
        this.updateLimbHose(this.styleLegHoseL, this.hipPivot, this.leftLeg, hoseRadiusMul, 0.012);
      }
      if (this.styleLegHoseR) {
        this.updateLimbHose(this.styleLegHoseR, this.hipPivot, this.rightLeg, hoseRadiusMul, -0.012);
      }
    }
    this.syncSeamlessBody();
  }

  public getHandWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const arm = side === 'left' ? this.leftArm : this.rightArm;
    return arm.endPivot.getWorldPosition(out);
  }

  public getFootWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const leg = side === 'left' ? this.leftLeg : this.rightLeg;
    return leg.endPivot.getWorldPosition(out);
  }

  /**
   * Returns the world-space midpoint of the upper arm (bicep/deltoid), adapting automatically
   * to any randomized body archetype, scale, or frozen fighting pose.
   */
  public getArmMidpointWorldPosition(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const arm = side === 'left' ? this.leftArm : this.rightArm;
    arm.upperPivot.getWorldPosition(this._tmpBicepA);
    arm.lowerPivot.getWorldPosition(this._tmpBicepB);
    return out.copy(this._tmpBicepA).lerp(this._tmpBicepB, 0.55);
  }

  public resetMotionDynamics(): void {
    this.animeSpringFilter.reset();
    this.velocityTracker.reset();
  }

  public getMotionDebugSnapshot(actorId?: string): RigMotionDebugSnapshot {
    if (actorId) this.motionDebugSnapshot.actorId = actorId;
    return this.motionDebugSnapshot;
  }

  /**
   * Unified Anime Motion Post-Process Pipeline:
   *  1. Velocity-driven zero-foot-slide locomotion (auto-blends grounded Foot IK from real displacement)
   *  2. Reusable layered Motion Clip Sequencer (full-body / upper-body with smooth crossfade envelopes)
   *  3. Second-Order Anime Spring Dynamics (anticipation, snappy launch, overshoot & secondary follow-through)
   *  4. Clamped Head, Neck & Spine Look-At targeting
   *  5. Analytic 2-Bone Arm IK (left & right hand world targets) + rubber-hose limb sync
   *  6. Live 3D viewport telemetry capture (feet, hands, elbows, look-at ray, ground motion trail)
   */
  public applyAnimeMotionPipeline(opts: {
    actorId: string;
    timeSec: number;
    sceneU: number;
    frozen?: boolean;
    motionStyle?: MotionStyleId;
    snappiness?: number;
    overshootAmount?: number;
    autoLocomotion?: boolean;
    skipAutoLocomotion?: boolean;
    clips?: readonly ActorClipItem[];
    leftHandTargetWorld?: THREE.Vector3 | null;
    leftHandWeight?: number;
    rightHandTargetWorld?: THREE.Vector3 | null;
    rightHandWeight?: number;
    headLookAtWorld?: THREE.Vector3 | null;
    headLookAtWeight?: number;
    style?: StickmanStyleConfig;
    bodyOverride?: import('../story/characterPresetCatalog').BodyTypePreset;
  }): void {
    const frozen = Boolean(opts.frozen);
    const snap = this.motionDebugSnapshot;
    snap.actorId = opts.actorId;
    snap.visible = this.root.visible && (this.root.parent ? this.root.parent.visible : true);
    snap.leftHandIKActive = false;
    snap.rightHandIKActive = false;
    snap.headLookAtActive = false;

    this.root.updateMatrixWorld(true);
    this.root.getWorldPosition(this._tmpRootWorld);
    this.root.getWorldQuaternion(this._tmpWorldQuat);
    this.root.getWorldScale(this._tmpWorldScale);
    this._tmpWorldEuler.setFromQuaternion(this._tmpWorldQuat, 'YXZ');
    const worldYaw = this._tmpWorldEuler.y;
    const scaleMul = Math.max(0.5, this._tmpWorldScale.y);

    // 1. Sample true world-space displacement for zero-slide velocity locomotion & motion trail
    const locoSample = this.velocityTracker.sample(
      this._tmpRootWorld.x,
      this._tmpRootWorld.y,
      this._tmpRootWorld.z,
      worldYaw,
      opts.timeSec,
      scaleMul,
      frozen,
    );
    snap.speedMps = locoSample.speedMps;
    this.velocityTracker.getTrailWorldPoints(snap.trailPoints);

    // Capture current skeleton pose into flat 27-DOF target buffer
    const tgt = this._poseTarget;
    tgt[0] = this.hipPivot.position.x;
    tgt[1] = this.hipPivot.position.y;
    tgt[2] = this.hipPivot.position.z;
    tgt[3] = this.hipPivot.rotation.x;
    tgt[4] = this.hipPivot.rotation.y;
    tgt[5] = this.hipPivot.rotation.z;
    tgt[6] = this.torsoPivot.rotation.x;
    tgt[7] = this.torsoPivot.rotation.y;
    tgt[8] = this.torsoPivot.rotation.z;
    tgt[9] = this.neckPivot.rotation.x;
    tgt[10] = this.neckPivot.rotation.y;
    tgt[11] = this.neckPivot.rotation.z;
    tgt[12] = this.headPivot.rotation.x;
    tgt[13] = this.headPivot.rotation.y;
    tgt[14] = this.headPivot.rotation.z;
    tgt[15] = this.leftArm.upperPivot.rotation.x;
    tgt[16] = this.leftArm.upperPivot.rotation.y;
    tgt[17] = this.leftArm.upperPivot.rotation.z;
    tgt[18] = this.leftArm.lowerPivot.rotation.x;
    tgt[19] = this.rightArm.upperPivot.rotation.x;
    tgt[20] = this.rightArm.upperPivot.rotation.y;
    tgt[21] = this.rightArm.upperPivot.rotation.z;
    tgt[22] = this.rightArm.lowerPivot.rotation.x;
    tgt[23] = this.leftLeg.upperPivot.rotation.x;
    tgt[24] = this.leftLeg.lowerPivot.rotation.x;
    tgt[25] = this.rightLeg.upperPivot.rotation.x;
    tgt[26] = this.rightLeg.lowerPivot.rotation.x;

    // Auto-blend velocity-driven grounded Foot IK whenever the actor actually moves across the floor!
    const useAutoLoco =
      opts.autoLocomotion !== false &&
      !opts.skipAutoLocomotion &&
      !frozen &&
      locoSample.loco !== null &&
      locoSample.blendWeight > 0.01;

    if (useAutoLoco && locoSample.loco) {
      const w = locoSample.blendWeight;
      const loco = locoSample.loco;
      tgt[1] = THREE.MathUtils.lerp(tgt[1], loco.hipPosY, w * 0.92);
      tgt[4] = THREE.MathUtils.lerp(tgt[4], loco.hipRotY, w * 0.85);
      tgt[6] += locoSample.leanPitch;
      tgt[8] += locoSample.turnBankRoll;
      tgt[23] = THREE.MathUtils.lerp(tgt[23], loco.leftLeg.hipRotX, w);
      tgt[24] = THREE.MathUtils.lerp(tgt[24], loco.leftLeg.kneeRotX, w);
      tgt[25] = THREE.MathUtils.lerp(tgt[25], loco.rightLeg.hipRotX, w);
      tgt[26] = THREE.MathUtils.lerp(tgt[26], loco.rightLeg.kneeRotX, w);
    }

    // 2. Evaluate layered reusable anime motion clips
    if (!frozen && opts.clips && opts.clips.length > 0) {
      applyClipSequencerToPose(opts.clips, opts.sceneU, tgt);
    }

    // 3. Second-order anime spring dynamics (anticipation + snappy settle + secondary follow-through)
    const filtered = this._poseFiltered;
    this.animeSpringFilter.filter(
      tgt,
      opts.timeSec,
      opts.motionStyle ?? 'anime_snappy',
      opts.snappiness ?? 1.15,
      opts.overshootAmount ?? 0.72,
      frozen,
      filtered,
    );

    // Apply filtered pose back to pivots
    this.hipPivot.position.set(filtered[0], filtered[1], filtered[2]);
    this.hipPivot.rotation.set(filtered[3], filtered[4], filtered[5]);
    this.torsoPivot.rotation.set(filtered[6], filtered[7], filtered[8]);
    this.neckPivot.rotation.set(filtered[9], filtered[10], filtered[11]);
    this.headPivot.rotation.set(filtered[12], filtered[13], filtered[14]);
    this.leftArm.upperPivot.rotation.set(filtered[15], filtered[16], filtered[17]);
    this.leftArm.lowerPivot.rotation.x = filtered[18];
    this.rightArm.upperPivot.rotation.set(filtered[19], filtered[20], filtered[21]);
    this.rightArm.lowerPivot.rotation.x = filtered[22];
    this.leftLeg.upperPivot.rotation.x = filtered[23];
    this.leftLeg.lowerPivot.rotation.x = filtered[24];
    this.rightLeg.upperPivot.rotation.x = filtered[25];
    this.rightLeg.lowerPivot.rotation.x = filtered[26];

    // 4. Clamped Head, Neck & Spine Look-At targeting
    if (!frozen && opts.headLookAtWorld && (opts.headLookAtWeight ?? 0) > 0.005) {
      const lookRes = solveHeadAndSpineLookAt(
        this.root,
        this.torsoPivot,
        this.headPivot,
        opts.headLookAtWorld,
        opts.headLookAtWeight ?? 0.85,
        snap.headWorld,
      );
      if (lookRes.applied) {
        snap.headLookAtActive = true;
        snap.headLookAtTargetWorld.copy(opts.headLookAtWorld);
      }
    }

    // 5. Analytic 2-Bone Arm IK (exact local segment lengths from rig pivots!)
    const lUpperLen = Math.max(0.08, Math.abs(this.leftArm.lowerPivot.position.y));
    const lLowerLen = Math.max(0.08, Math.abs(this.leftArm.endPivot.position.y));
    if (!frozen && opts.leftHandTargetWorld && (opts.leftHandWeight ?? 0) > 0.005) {
      const ok = solveTwoBoneArmIK(
        this.torsoPivot,
        this.leftArm.upperPivot,
        this.leftArm.lowerPivot,
        opts.leftHandTargetWorld,
        'left',
        lUpperLen,
        lLowerLen,
        opts.leftHandWeight ?? 1.0,
        snap.leftElbowWorld,
        snap.leftHandWorld,
      );
      if (ok) {
        snap.leftHandIKActive = true;
        snap.leftHandTargetWorld.copy(opts.leftHandTargetWorld);
      }
    }

    const rUpperLen = Math.max(0.08, Math.abs(this.rightArm.lowerPivot.position.y));
    const rLowerLen = Math.max(0.08, Math.abs(this.rightArm.endPivot.position.y));
    if (!frozen && opts.rightHandTargetWorld && (opts.rightHandWeight ?? 0) > 0.005) {
      const ok = solveTwoBoneArmIK(
        this.torsoPivot,
        this.rightArm.upperPivot,
        this.rightArm.lowerPivot,
        opts.rightHandTargetWorld,
        'right',
        rUpperLen,
        rLowerLen,
        opts.rightHandWeight ?? 1.0,
        snap.rightElbowWorld,
        snap.rightHandWorld,
      );
      if (ok) {
        snap.rightHandIKActive = true;
        snap.rightHandTargetWorld.copy(opts.rightHandTargetWorld);
      }
    }

    // 6. Re-sync curved rubber-hose limbs after Spring + IK + Look-At so tubes never detach
    this.root.updateMatrixWorld(true);
    if (this.styleArmHoseL && this.styleArmHoseL.mesh.visible && opts.style) {
      const arch = getBodyArchetypeProfile(opts.style.bodyArchetype, 0);
      const thickMul = opts.bodyOverride
        ? THREE.MathUtils.clamp(opts.bodyOverride.limbThickness, 0.42, 1.35)
        : THREE.MathUtils.clamp(opts.style.limbThickness || 0.72, 0.42, 1.2);
      const hoseRadiusMul = (opts.bodyOverride ? 1.0 : arch.limbRadiusMul) * thickMul;
      this.updateLimbHose(this.styleArmHoseL, this.torsoPivot, this.leftArm, hoseRadiusMul, 0.018);
      if (this.styleArmHoseR) {
        this.updateLimbHose(this.styleArmHoseR, this.torsoPivot, this.rightArm, hoseRadiusMul, -0.018);
      }
      if (this.styleLegHoseL) {
        this.updateLimbHose(this.styleLegHoseL, this.hipPivot, this.leftLeg, hoseRadiusMul, 0.012);
      }
      if (this.styleLegHoseR) {
        this.updateLimbHose(this.styleLegHoseR, this.hipPivot, this.rightLeg, hoseRadiusMul, -0.012);
      }
    }
    this.syncSeamlessBody();

    // 7. Capture live world joint positions for the 3D Motion & IK Visualizer
    this.leftLeg.endPivot.getWorldPosition(snap.leftFootWorld);
    this.rightLeg.endPivot.getWorldPosition(snap.rightFootWorld);
    const floorRefY = this._tmpRootWorld.y + 0.095 * scaleMul;
    snap.leftFootGrounded = locoSample.loco
      ? locoSample.loco.leftLeg.grounded > 0.5
      : snap.leftFootWorld.y <= floorRefY;
    snap.rightFootGrounded = locoSample.loco
      ? locoSample.loco.rightLeg.grounded > 0.5
      : snap.rightFootWorld.y <= floorRefY;

    if (!snap.leftHandIKActive) {
      this.leftArm.endPivot.getWorldPosition(snap.leftHandWorld);
      this.leftArm.lowerPivot.getWorldPosition(snap.leftElbowWorld);
    }
    if (!snap.rightHandIKActive) {
      this.rightArm.endPivot.getWorldPosition(snap.rightHandWorld);
      this.rightArm.lowerPivot.getWorldPosition(snap.rightElbowWorld);
    }
    if (!snap.headLookAtActive) {
      this.headPivot.getWorldPosition(snap.headWorld);
    }
  }

  public dispose(): void {
    if (this.seamlessBody) {
      this.root.remove(this.seamlessBody.group);
      this.seamlessBody.dispose();
      this.seamlessBody = null;
    }
    if (this.solidHair) {
      this.headSocket.remove(this.solidHair.group);
      this.solidHair.dispose();
      this.solidHair = null;
    }
    if (this.verletHair) {
      this.headSocket.remove(this.verletHair.group);
      this.verletHair.dispose();
      this.verletHair = null;
    }
    if (this.verletCloth) {
      this.root.remove(this.verletCloth.group);
      this.verletCloth.dispose();
      this.verletCloth = null;
    }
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
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.geometry.userData?.isSharedResource) {
        obj.geometry.dispose();
      }
    });
    this.disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  }
}
