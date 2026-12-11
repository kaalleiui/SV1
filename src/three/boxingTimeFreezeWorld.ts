import * as THREE from 'three';
import type { LightPresetKey, SceneBeat } from '../story/penicillinData';
import type { CharacterAppearance, ShortProject } from '../story/studioTypes';
import {
  DEFAULT_STICKMAN_STYLE,
  DirectorOverrides,
  EditableObjectId,
  getCharacterOverride,
  getStickmanStylePresetConfig,
  StickmanStyleConfig,
} from '../story/directorStore';
import {
  applyDirectorLighting,
  applyDirectorObjectTransforms,
  resolveDirectorActorModel,
  resolveDirectorExpression,
  resolveDirectorPose,
  resolveKeyframedCharacterOverride,
  runDirectorAnimeMotionForActor,
} from './v2DirectorOverrideApplier';
import {
  type BodyTypePreset,
  type FaceTypeId,
  HAIR_COLOR_PRESETS,
  OUTFIT_COLOR_SWATCHES,
} from '../story/characterPresetCatalog';
import {
  type BangsPresetId,
  randomizeExtraHairPreset,
  type VerletHairSculptParams,
  type VerletHairStyleId,
} from './verletHairSystem';
import type { TimeRewindVisualState, WorldHandles } from './worldBuilder';
import { ScientistCardRig, ScientistExpression, ScientistPose } from './toonCast';
import type { PetriShaderUniforms } from './shaders';
import { updateOutlineBoilState } from './shaders';
import {
  buildBoxingArenaEnvironment,
  buildBoxingGloveGroup,
  buildFreezeShockwaveRig,
  buildHighTopBoxingBootRig,
  buildMineralWaterBottleRig,
  buildPuffedCheeksRig,
  buildTiedShoelacesBridgeRig,
  buildTimeFreezeParticlesRig,
  buildWaterPuddleAndDropletsRig,
  type DisposableItem,
} from './boxingTimeFreezePropsBuilder';
import { BOXING_PROTAGONIST_APPEARANCE } from '../story/boxingTimeFreezeData';
import type { ClippingCollider } from './clippingDebugger';
import type { FloorSurfaceZone } from './collisionMath';
import type { CameraFocusContext } from './cameraMath';
import {
  solveV2CharacterCollisions,
  type V2CharacterSolverAgent,
  type V2SolverEnvironment,
} from './v2CharacterCollisionSolver';

// Zero-GC scratch vectors
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _focusHead = new THREE.Vector3();
const _focusChest = new THREE.Vector3();
const _focusProp = new THREE.Vector3();
const _leftLaceWorld = new THREE.Vector3();
const _rightLaceWorld = new THREE.Vector3();
const _spoutWorld = new THREE.Vector3();
const _puddlePos = new THREE.Vector3(0.08, 0.0, 0.88);
const _sweatOrigin = new THREE.Vector3();
const _shockOrigin = new THREE.Vector3();
const _champHeadWorld = new THREE.Vector3();
const _protHeadWorld = new THREE.Vector3();
const _champBicepWorld = new THREE.Vector3();
const _ikLeftHandWorld = new THREE.Vector3();
const _ikRightHandWorld = new THREE.Vector3();
const _ikLookWorld = new THREE.Vector3();

function smoother(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOut(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function computeBlink(t: number, offset = 0): boolean {
  const period = 3.4;
  const phase = (t + offset) % period;
  return phase > period - 0.11;
}

/**
 * Shared quadratic Bezier stroll path for Scene 5 (Beat 3A) so Protagonist walks genuinely
 * across center ring from Beat 2B end (0.52, -0.58) to Beat 3B start (0.22, 0.25),
 * and the sweeping 180-degree camera orbit tracks his live moving position seamlessly.
 */
function evalScene5ProtagonistWalk(u: number): { x: number; z: number; yaw: number; stridePhase: number } {
  const s = smoother(u);
  const inv = 1 - s;
  const p0x = 0.52;
  const p0z = -0.58;
  const p1x = -0.28;
  const p1z = -0.04;
  const p2x = 0.22;
  const p2z = 0.25;

  const x = inv * inv * p0x + 2 * inv * s * p1x + s * s * p2x;
  const z = inv * inv * p0z + 2 * inv * s * p1z + s * s * p2z;
  const dx = 2 * inv * (p1x - p0x) + 2 * s * (p2x - p1x);
  const dz = 2 * inv * (p1z - p0z) + 2 * s * (p2z - p1z);
  const travelYaw = Math.atan2(dx, dz);
  // Settle smoothly into Beat 3B's resting angle in the final 12% of the walk
  const settle = smoother((u - 0.86) / 0.14);
  const endYaw = Math.PI * 0.72;
  const deltaAngle = Math.atan2(Math.sin(endYaw - travelYaw), Math.cos(endYaw - travelYaw));
  const yaw = travelYaw + deltaAngle * settle;
  // ~1.18m curved stroll length -> stride-matched phase so feet plant cleanly on canvas
  const stridePhase = s * 1.18 * 6.4;
  return { x, z, yaw, stridePhase };
}

// ============================================================================
// CHARACTER APPEARANCES & PROPORTIONS (EXTREME SIZE CONTRAST!)
// ============================================================================
const PROTAGONIST_BODY: BodyTypePreset = {
  id: 'slim_hero',
  name: 'Average Slim',
  heightMul: 0.92,
  torsoScaleX: 0.86,
  torsoScaleY: 0.94,
  torsoScaleZ: 0.86,
  headScaleMul: 0.96,
  limbThickness: 0.62,
};

interface RandomizedBoxerProfile {
  appearance: CharacterAppearance;
  body: BodyTypePreset;
  faceType: FaceTypeId;
  verletHair: {
    style: VerletHairStyleId;
    bangs: BangsPresetId;
    seed: number;
    rootColor: string;
    tipColor: string;
    scrunchieColor: string;
    params?: Partial<VerletHairSculptParams>;
  };
}

function createRandomizedBoxerProfile(): RandomizedBoxerProfile {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const hair = randomizeExtraHairPreset();
  const hairCol = pick(HAIR_COLOR_PRESETS);
  const outfitCol = pick(OUTFIT_COLOR_SWATCHES);
  const faceType = pick<FaceTypeId>(['sharp_anime', 'classic_toon', 'deadpan_comedy']);
  const outfitStyle = pick<CharacterAppearance['outfitStyle']>(['gym_tank', 'hoodie', 'casual_jacket']);

  // Well-proportioned athletic heavyweight V2 silhouette (towers cleanly over slim Protagonist)
  const heightMul = Number((1.12 + Math.random() * 0.05).toFixed(2));
  const torsoScaleX = Number((1.16 + Math.random() * 0.06).toFixed(2));
  const torsoScaleZ = Number((1.12 + Math.random() * 0.05).toFixed(2));
  const limbThickness = Number((0.94 + Math.random() * 0.08).toFixed(2));

  const body: BodyTypePreset = {
    id: 'heavyweight_herc',
    name: 'Heavyweight Boxer',
    heightMul,
    torsoScaleX,
    torsoScaleY: 1.07,
    torsoScaleZ,
    headScaleMul: 0.94,
    limbThickness,
    shoulderMul: 1.38,
    hipMul: 0.92,
    handFootMul: 1.18,
    earScale: 1.02,
  };

  const appearance: CharacterAppearance = {
    id: `random_boxer_${hair.style}_${outfitCol.id}`,
    name: 'Heavyweight Champion',
    skinColor: '#ffffff',
    hairColor: hairCol.tipColor,
    coatColor: outfitCol.coatColor,
    coatShadeColor: outfitCol.coatShadeColor,
    vestColor: outfitCol.vestColor,
    tieColor: outfitCol.tieColor,
    headgear: 'none',
    hatColor: outfitCol.tieColor,
    hatBandColor: outfitCol.coatColor,
    glasses: false,
    mustache: false,
    outfitStyle,
    hairStyle: 'bald', // Handled dynamically by V2 VerletHairRig
    footwearStyle: 'sleek_black',
  };

  return {
    appearance,
    body,
    faceType,
    verletHair: {
      style: hair.style,
      bangs: hair.bangs,
      seed: hair.seed,
      rootColor: hairCol.rootColor,
      tipColor: hairCol.tipColor,
      scrunchieColor: hairCol.scrunchieColor,
      params: hair.params,
    },
  };
}

const REFEREE_BODY: BodyTypePreset = {
  id: 'standard',
  name: 'Referee Standard',
  heightMul: 1.0,
  torsoScaleX: 1.02,
  torsoScaleY: 1.0,
  torsoScaleZ: 1.02,
  headScaleMul: 1.0,
  limbThickness: 0.78,
};

const REFEREE_APPEARANCE: CharacterAppearance = {
  id: 'boxing_referee',
  name: 'Boxing Referee',
  skinColor: '#f6d4bc',
  hairColor: '#64748b',
  coatColor: '#7dd3fc', // Plain light-blue collared referee shirt
  coatShadeColor: '#38bdf8',
  vestColor: '#111827', // Black trousers
  tieColor: '#0f172a',
  headgear: 'none',
  hatColor: '#111827',
  hatBandColor: '#38bdf8',
  glasses: false,
  mustache: true,
  outfitStyle: 'mayor_suit',
  hairStyle: 'bald',
  footwearStyle: 'sleek_black',
};

const SPECTATOR_APPEARANCES: CharacterAppearance[] = [
  {
    id: 'ringside_spec_1',
    name: 'Ringside Spectator 1',
    skinColor: '#e5c1a1',
    hairColor: '#1e293b',
    coatColor: '#1e293b',
    coatShadeColor: '#0f172a',
    vestColor: '#0f172a',
    tieColor: '#475569',
    headgear: 'none',
    hatColor: '#1e293b',
    hatBandColor: '#334155',
    glasses: false,
    mustache: false,
    outfitStyle: 'hoodie',
    hairStyle: 'bald',
    footwearStyle: 'sleek_black',
  },
  {
    id: 'ringside_spec_2',
    name: 'Ringside Spectator 2',
    skinColor: '#f1c9a8',
    hairColor: '#3f2a1d',
    coatColor: '#334155',
    coatShadeColor: '#1e293b',
    vestColor: '#111827',
    tieColor: '#64748b',
    headgear: 'none',
    hatColor: '#334155',
    hatBandColor: '#475569',
    glasses: false,
    mustache: false,
    outfitStyle: 'casual_jacket',
    hairStyle: 'bald',
    footwearStyle: 'sleek_black',
  },
  {
    id: 'ringside_spec_3',
    name: 'Ringside Spectator 3',
    skinColor: '#d4a37f',
    hairColor: '#111827',
    coatColor: '#27272a',
    coatShadeColor: '#18181b',
    vestColor: '#09090b',
    tieColor: '#52525b',
    headgear: 'none',
    hatColor: '#27272a',
    hatBandColor: '#3f3f46',
    glasses: false,
    mustache: false,
    outfitStyle: 'hoodie',
    hairStyle: 'bald',
    footwearStyle: 'sleek_black',
  },
];

// ============================================================================
// 15-BEAT CINEMATIC CAMERA CHOREOGRAPHY (EXACT SECTION 4 SHOT BREAKDOWN!)
// ============================================================================
export function evaluateBoxingTimeFreezeCamera(
  scene: SceneBeat,
  u: number,
  t: number,
): {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollDeg: number;
  hardSnap?: boolean;
} {
  const s = smoother(u);
  const eo = easeOut(u);
  let fov = 42;
  let rollDeg = 0;
  let hardSnap = false;

  switch (scene.id) {
    case 1: {
      // 1A: Dramatic Low-Angle Diagonal Power Shot from Protagonist's corner looking up at Champion
      _camPos.set(
        THREE.MathUtils.lerp(1.16, 0.86, s),
        THREE.MathUtils.lerp(0.56, 0.74, s),
        THREE.MathUtils.lerp(2.38, 2.12, s),
      );
      _camTarget.set(0.0, THREE.MathUtils.lerp(1.22, 1.32, s), -0.82);
      fov = THREE.MathUtils.lerp(50, 47, s);
      rollDeg = THREE.MathUtils.lerp(-2.8, -1.2, s);
      break;
    }
    case 2: {
      // 1B: Dynamic Hero Low-Angle on Champion clashing gloves -> crisp match-cut to cool Protagonist!
      if (u < 0.46) {
        const sub = smoother(u / 0.46);
        _camPos.set(
          THREE.MathUtils.lerp(-0.62, -0.34, sub),
          THREE.MathUtils.lerp(1.16, 1.34, sub),
          THREE.MathUtils.lerp(0.62, 0.44, sub),
        );
        _camTarget.set(0.0, 1.44, -0.95);
        fov = THREE.MathUtils.lerp(44, 40, sub);
        rollDeg = THREE.MathUtils.lerp(3.2, 1.4, sub);
      } else {
        hardSnap = u < 0.50;
        const sub = easeOut((u - 0.46) / 0.54);
        _camPos.set(
          THREE.MathUtils.lerp(-0.88, -0.64, sub),
          THREE.MathUtils.lerp(0.98, 1.18, sub),
          THREE.MathUtils.lerp(0.42, 0.58, sub),
        );
        _camTarget.set(0.0, 1.18, 1.56);
        fov = THREE.MathUtils.lerp(44, 40, sub);
        rollDeg = THREE.MathUtils.lerp(-3.0, -1.0, sub);
      }
      break;
    }
    case 3: {
      // 2A: Rising Spiral Hero Push-In on Protagonist as arena freezes into cold cyan shockwave
      _camPos.set(
        THREE.MathUtils.lerp(0.48, 0.14, s),
        THREE.MathUtils.lerp(0.96, 1.28, s),
        THREE.MathUtils.lerp(0.36, 0.54, s),
      );
      _camTarget.set(0.0, THREE.MathUtils.lerp(1.22, 1.28, s), 1.56);
      fov = THREE.MathUtils.lerp(42, 35, s);
      rollDeg = THREE.MathUtils.lerp(-4.0, 1.6, s);
      break;
    }
    case 4: {
      // 2B: Dynamic Low-Diagonal Steadicam Track gliding alongside Protagonist past frozen Referee
      const trackZ = THREE.MathUtils.lerp(1.22, -0.62, s);
      _camPos.set(
        THREE.MathUtils.lerp(-0.98, -0.78, s),
        THREE.MathUtils.lerp(0.92, 1.18, s),
        trackZ + 0.92,
      );
      _camTarget.set(0.52, 1.16, trackZ);
      fov = 46;
      rollDeg = THREE.MathUtils.lerp(-2.2, 1.6, s);
      break;
    }
    case 5: {
      // 3A: Dramatic Sweeping 180-Degree Crane-Orbit dynamically tracking Protagonist strolling across ring!
      const walk = evalScene5ProtagonistWalk(u);
      const angle = THREE.MathUtils.lerp(-0.55, Math.PI - 0.55, s);
      const r = 1.68;
      _camPos.set(
        walk.x + Math.sin(angle) * r,
        0.98 + Math.sin(s * Math.PI) * 0.62,
        walk.z + Math.cos(angle) * r,
      );
      _camTarget.set(walk.x, 1.20, walk.z);
      fov = 42;
      rollDeg = Math.sin(s * Math.PI) * 3.6;
      break;
    }
    case 6: {
      // 3B: Low-Angle Exhale Close-Up -> Crisp Dynamic Cut to Referee snapping back into motion!
      if (u < 0.50) {
        const sub = smoother(u / 0.50);
        _camPos.set(
          THREE.MathUtils.lerp(-0.54, -0.44, sub),
          THREE.MathUtils.lerp(1.02, 1.18, sub),
          THREE.MathUtils.lerp(1.12, 0.98, sub),
        );
        _camTarget.set(0.22, 1.24, 0.25);
        fov = THREE.MathUtils.lerp(38, 34, sub);
        rollDeg = THREE.MathUtils.lerp(-2.6, 0.0, sub);
      } else {
        hardSnap = u < 0.54;
        const sub = smoother((u - 0.50) / 0.50);
        _camPos.set(
          THREE.MathUtils.lerp(0.28, 0.42, sub),
          THREE.MathUtils.lerp(1.16, 1.28, sub),
          THREE.MathUtils.lerp(0.62, 0.48, sub),
        );
        _camTarget.set(1.48, 1.30, -0.25);
        fov = THREE.MathUtils.lerp(40, 36, sub);
        rollDeg = THREE.MathUtils.lerp(2.4, 0.0, sub);
      }
      break;
    }
    case 7: {
      // 4A: Low-Angle Runaway Handheld ahead of charging Champion -> Canted OTS Cut past Protagonist!
      const shakeX = Math.sin(t * 28) * 0.026;
      const shakeY = Math.cos(t * 34) * 0.022;
      const champZ = THREE.MathUtils.lerp(-1.12, 0.38, easeOut(u));
      if (u < 0.52) {
        const sub = u / 0.52;
        _camPos.set(
          0.48 - sub * 0.24 + shakeX,
          0.86 + sub * 0.24 + shakeY,
          champZ + 1.85,
        );
        _camTarget.set(0.0, 1.36, champZ);
        fov = THREE.MathUtils.lerp(50, 46, sub);
        rollDeg = -3.4 + Math.sin(t * 14) * 2.0;
      } else {
        hardSnap = u < 0.56;
        const sub = (u - 0.52) / 0.48;
        _camPos.set(0.68 + shakeX * 0.5, 1.18 + shakeY * 0.5, 2.24 - sub * 0.16);
        _camTarget.set(0.0, 1.38, champZ);
        fov = THREE.MathUtils.lerp(48, 45, sub);
        rollDeg = 3.4;
      }
      break;
    }
    case 8: {
      // 4B: Hero Push-In on Protagonist inhaling -> Signature Open-Side Bullet-Time Crane-Arc!
      if (u < 0.28) {
        const sub = smoother(u / 0.28);
        _camPos.set(
          THREE.MathUtils.lerp(0.34, 0.22, sub),
          THREE.MathUtils.lerp(1.08, 1.24, sub),
          THREE.MathUtils.lerp(0.44, 0.54, sub),
        );
        _camTarget.set(0.0, 1.26, 1.48);
        fov = THREE.MathUtils.lerp(38, 34, sub);
        rollDeg = THREE.MathUtils.lerp(-3.2, 0.0, sub);
      } else {
        hardSnap = u < 0.32;
        const orb = smoother((u - 0.28) / 0.72);
        // Sweep cleanly along the open +X side of the ring so both frozen glove & Protagonist stay unoccluded
        const angle = THREE.MathUtils.lerp(0.85, 2.30, orb);
        const r = 1.54;
        const cx = 0.0;
        const cz = 1.18;
        _camPos.set(
          cx + Math.sin(angle) * r,
          THREE.MathUtils.lerp(0.94, 1.54, orb),
          cz + Math.cos(angle) * r,
        );
        _camTarget.set(0.0, 1.26, 1.34);
        fov = 46;
        rollDeg = THREE.MathUtils.lerp(-4.5, 4.5, orb);
      }
      break;
    }
    case 9: {
      // 5A: Dynamic Low 3/4 Two-Shot framing Protagonist testing Champion's rock-hard frozen arm
      _camPos.set(
        THREE.MathUtils.lerp(2.05, 1.82, s),
        THREE.MathUtils.lerp(0.98, 1.24, s),
        THREE.MathUtils.lerp(1.72, 1.48, s),
      );
      _camTarget.set(0.58, 1.20, 0.70);
      fov = THREE.MathUtils.lerp(44, 42, s);
      rollDeg = THREE.MathUtils.lerp(-2.4, 1.2, s);
      break;
    }
    case 10: {
      // 5B: Canted Rising Urgency MCU with subtle heartbeat micro-handheld
      const urgX = Math.sin(t * 17) * 0.014;
      const urgY = Math.cos(t * 21) * 0.012;
      _camPos.set(1.42 + urgX, 0.88 + s * 0.34 + urgY, 1.62 - s * 0.16);
      _camTarget.set(0.68, 1.24 + s * 0.06, 0.74);
      fov = THREE.MathUtils.lerp(38, 34, s);
      rollDeg = THREE.MathUtils.lerp(-3.8, 3.2, s);
      break;
    }
    case 11: {
      // 6A: Dynamic Low-Angle Diagonal Canvas Push-In on tying the white shoelaces!
      _camPos.set(
        THREE.MathUtils.lerp(0.98, 0.76, s),
        THREE.MathUtils.lerp(0.36, 0.24, s),
        THREE.MathUtils.lerp(1.56, 1.32, s),
      );
      _camTarget.set(0.04, 0.20, 0.78);
      fov = THREE.MathUtils.lerp(38, 34, s);
      rollDeg = THREE.MathUtils.lerp(3.5, -1.5, s);
      break;
    }
    case 12: {
      // 6B: Crane-Down Macro Insert sweeping from tilted bottle spout to glossy reflective puddle
      _camPos.set(
        THREE.MathUtils.lerp(-0.78, -0.56, s),
        THREE.MathUtils.lerp(0.58, 0.28, s),
        THREE.MathUtils.lerp(1.64, 1.42, s),
      );
      _camTarget.set(0.14, THREE.MathUtils.lerp(0.24, 0.14, s), 0.88);
      fov = THREE.MathUtils.lerp(38, 34, s);
      rollDeg = THREE.MathUtils.lerp(-3.0, 1.5, s);
      break;
    }
    case 13: {
      // 6C: Elevated Sweeping Crane-Dolly on open +X flank keeping Protagonist 100% unoccluded past Champion!
      const walkDone = smoother(u / 0.72);
      const arcAng = THREE.MathUtils.lerp(0.28, Math.PI, walkDone);
      const pTrackX = u < 0.74 ? Math.sin(arcAng) * 0.96 : 0.0;
      const pTrackZ = u < 0.74 ? 0.18 + Math.cos(arcAng) * 1.18 : -1.06;
      _camPos.set(
        THREE.MathUtils.lerp(2.10, 1.48, s),
        THREE.MathUtils.lerp(1.68, 1.24, s),
        THREE.MathUtils.lerp(1.75, -0.35, s),
      );
      _camTarget.set(pTrackX * 0.9, 1.18, pTrackZ * 0.94);
      fov = THREE.MathUtils.lerp(48, 44, s);
      rollDeg = THREE.MathUtils.lerp(-2.4, 2.0, s);
      break;
    }
    case 14: {
      // 7A: Low-Angle Smug Exhale -> Crisp Wide Action Cut of Champion's massive wild whiff!
      if (u < 0.44) {
        const sub = smoother(u / 0.44);
        _camPos.set(
          THREE.MathUtils.lerp(0.52, 0.36, sub),
          THREE.MathUtils.lerp(1.02, 1.18, sub),
          THREE.MathUtils.lerp(-0.14, -0.22, sub),
        );
        _camTarget.set(0.0, 1.26, -1.06);
        fov = THREE.MathUtils.lerp(38, 34, sub);
        rollDeg = THREE.MathUtils.lerp(3.2, 0.0, sub);
      } else {
        hardSnap = u < 0.48;
        const sub = easeOut((u - 0.44) / 0.56);
        _camPos.set(
          THREE.MathUtils.lerp(1.76, 1.46, sub),
          THREE.MathUtils.lerp(0.96, 1.26, sub),
          THREE.MathUtils.lerp(1.98, 1.84, sub),
        );
        _camTarget.set(0.0, 1.26, 0.62 + sub * 0.08);
        fov = THREE.MathUtils.lerp(50, 48, sub);
        rollDeg = THREE.MathUtils.lerp(-4.2, 2.4, sub);
      }
      break;
    }
    case 15:
    default: {
      // 7B: Sweeping High-to-Low KO Impact Crane -> Iconic Ground-Level Canvas Finale!
      if (u < 0.54) {
        const sub = u / 0.54;
        const fallU = Math.min(1, u / 0.48);
        const champZ = THREE.MathUtils.lerp(0.70, 0.78, fallU);
        const hitShake = sub > 0.76 ? Math.sin(t * 55) * 0.055 * (1 - (sub - 0.76) / 0.24) : 0;
        _camPos.set(
          THREE.MathUtils.lerp(2.14, 1.84, eo),
          THREE.MathUtils.lerp(1.62, 0.78, eo) + hitShake,
          THREE.MathUtils.lerp(1.18, 1.56, sub),
        );
        _camTarget.set(0.0, THREE.MathUtils.lerp(1.24, 0.42, sub), champZ + sub * 0.32);
        fov = THREE.MathUtils.lerp(50, 48, sub);
        rollDeg = THREE.MathUtils.lerp(3.5, -4.5, sub) + hitShake * 40;
      } else {
        hardSnap = u < 0.58;
        const sub = smoother((u - 0.54) / 0.46);
        // Low Angle from canvas floor: knocked-out Champion foreground, arms-crossed Protagonist background!
        _camPos.set(
          THREE.MathUtils.lerp(-0.52, -0.22, sub),
          THREE.MathUtils.lerp(0.34, 0.52, sub),
          THREE.MathUtils.lerp(2.28, 2.08, sub),
        );
        _camTarget.set(0.0, THREE.MathUtils.lerp(0.78, 0.96, sub), -0.42);
        fov = THREE.MathUtils.lerp(48, 45, sub);
        rollDeg = THREE.MathUtils.lerp(-2.8, 0.0, sub);
      }
      break;
    }
  }

  return {
    pos: _camPos.clone(),
    target: _camTarget.clone(),
    fov,
    rollDeg,
    hardSnap,
  };
}

// ============================================================================
// BUILD BOXING TIME-FREEZE WORLD (15 SCENES, ZERO TEXT / ZERO FLOATING UI!)
// ============================================================================
export function buildBoxingTimeFreezeWorld(
  scene: THREE.Scene,
  lowSpec: boolean,
  project: ShortProject,
): WorldHandles {
  const disposables: DisposableItem[] = [];
  const root = new THREE.Group();
  root.name = 'boxing_time_freeze_root';
  scene.add(root);

  // Arena 3-point lighting rig (transitions smoothly between Warm Fight Night & Cold Static Time-Freeze)
  const keyLight = new THREE.DirectionalLight('#fff1d6', 2.45);
  keyLight.position.set(3.2, 8.2, 4.2);
  if (!lowSpec) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  root.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#d8eaff', '#334155', 1.15);
  root.add(hemiLight);

  const rimLight = new THREE.PointLight('#ffd89b', 2.4, 16);
  rimLight.position.set(-2.6, 3.8, -2.6);
  root.add(rimLight);

  const overheadRingSpot = new THREE.PointLight('#fff6e5', 2.6, 14);
  overheadRingSpot.position.set(0, 4.35, 0);
  root.add(overheadRingSpot);

  // Balanced 360-degree arena bounce/kicker fills so dynamic side & orbit shots never crush subject shadows
  const frontFillLight = new THREE.PointLight('#e2efff', 1.45, 16);
  frontFillLight.position.set(-2.4, 2.5, 3.4);
  root.add(frontFillLight);

  const rearFillLight = new THREE.PointLight('#ffe8cc', 1.35, 16);
  rearFillLight.position.set(2.8, 2.8, -2.8);
  root.add(rearFillLight);

  const warmBg = new THREE.Color('#090d16');
  const coldBg = new THREE.Color('#06111e');
  scene.background = warmBg.clone();
  scene.fog = new THREE.Fog('#090d16', 8.5, 24);

  const backdropUniforms = {
    uTopColor: { value: new THREE.Color('#070a12') },
    uHorizonColor: { value: new THREE.Color('#162033') },
  };
  const petriUniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 0 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0 },
  };

  // 1. Build Zero-Text Boxing Arena Architecture
  const arena = buildBoxingArenaEnvironment(lowSpec, disposables);
  root.add(arena.group);

  // 2. Build Characters via ScientistCardRig ('v2')
  const protagonistRig = new ScientistCardRig(BOXING_PROTAGONIST_APPEARANCE, 'v2');
  protagonistRig.group.name = 'protagonist_time_controller';
  root.add(protagonistRig.group);

  const championProfile = createRandomizedBoxerProfile();
  const championRig = new ScientistCardRig(championProfile.appearance, 'v2');
  championRig.group.name = 'heavyweight_champion';
  root.add(championRig.group);

  const refereeRig = new ScientistCardRig(REFEREE_APPEARANCE, 'v2');
  refereeRig.group.name = 'boxing_referee';
  root.add(refereeRig.group);

  const spectatorRigs = SPECTATOR_APPEARANCES.map((app) => {
    const rig = new ScientistCardRig(app, 'v2');
    rig.group.name = app.id;
    root.add(rig.group);
    return rig;
  });

  // 3. Attach Custom Boxing Accessories directly to Character Bones!
  const puffedCheeks = buildPuffedCheeksRig(disposables);
  protagonistRig.v2Rig.getHeadSocket().add(puffedCheeks.group);

  const handWaterBottle = buildMineralWaterBottleRig(lowSpec, disposables);
  handWaterBottle.group.position.set(0.02, -0.04, 0.06);
  handWaterBottle.group.rotation.set(1.95, 0.0, 0.35);
  handWaterBottle.group.visible = false;
  protagonistRig.v2Rig.getRightHandSocket().add(handWaterBottle.group);

  // World water bottle (sits on corner stool until 6B, then rests empty on canvas behind Champion in 6C-7B)
  const worldWaterBottle = buildMineralWaterBottleRig(lowSpec, disposables);
  worldWaterBottle.group.position.copy(arena.cornerWaterBottlePos);
  root.add(worldWaterBottle.group);

  // Randomized Heavyweight Boxer: red leather gloves on both hands + black high-top boots with white laces
  const gloveL = buildBoxingGloveGroup('left', disposables);
  championRig.v2Rig.getLeftHandSocket().add(gloveL);

  const gloveR = buildBoxingGloveGroup('right', disposables);
  championRig.v2Rig.getRightHandSocket().add(gloveR);

  const bootL = buildHighTopBoxingBootRig(disposables);
  championRig.v2Rig.getLeftFootSocket().add(bootL.group);

  const bootR = buildHighTopBoxingBootRig(disposables);
  championRig.v2Rig.getRightFootSocket().add(bootR.group);

  // State 2: Tied-Together Shoelaces Bridge + Center Dead-Knot (spans dynamically between bootL & bootR!)
  const tiedLacesBridge = buildTiedShoelacesBridgeRig(disposables);
  root.add(tiedLacesBridge.group);

  // Reflective Water Puddle + Mid-Air Frozen Droplets
  const puddleRig = buildWaterPuddleAndDropletsRig(disposables);
  root.add(puddleRig.group);

  // Time-Freeze Dust Motes & Champion Sweat Droplets
  const freezeParticles = buildTimeFreezeParticlesRig(disposables);
  root.add(freezeParticles.group);

  // Time-Freeze Refractive Shockwave Sphere
  const shockwaveRig = buildFreezeShockwaveRig(disposables);
  root.add(shockwaveRig.mesh);

  // Enable clean shadows on actors
  const allActors = [protagonistRig, championRig, refereeRig, ...spectatorRigs];
  if (!lowSpec) {
    for (const rig of allActors) {
      rig.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          if (mat && mat.side !== THREE.BackSide && !mat.transparent) {
            obj.castShadow = true;
          }
        }
      });
    }
  }

  const basePlanBStyle: StickmanStyleConfig = {
    ...DEFAULT_STICKMAN_STYLE,
    ...getStickmanStylePresetConfig('plan_b_wire'),
    preset: 'plan_b_wire',
    expressive3DFace: true,
    curvedLimbs: true,
    chunkyFootwearAndMittens: false,
    comicEmotes3D: false,
    comicEmoteOverride: 'none',
    steppedAnimation: false,
    steppedFps: 60,
    ...(project.directorOverrides?.stickmanStyle ?? {}),
  };

  // Selective cool desaturation post-FX state (keeps Protagonist warm & vivid while freezing the room!)
  const rewindState: TimeRewindVisualState = {
    active: false,
    desaturate: 0,
    rippleRadius: 0,
    rippleStrength: 0,
    rippleWorldOrigin: new THREE.Vector3(),
    time: 0,
    exemptObject: protagonistRig.group,
  };

  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: protagonistRig.group,
    sign: championRig.group,
    table: refereeRig.group,
    dish: puddleRig.puddleMesh,
    microscope: worldWaterBottle.group,
    rack: arena.cornerStoolGroup,
    penicillinVial: tiedLacesBridge.group,
    window: arena.cornerBucketGroup,
  };
  const editableLabels: Record<string, string> = {
    scientist: 'Protagonis (Pengendali Waktu)',
    sign: 'Juara Tinju Kelas Berat',
    table: 'Wasit Ring',
    dish: 'Genangan Air Reflektif',
    microscope: 'Botol Air Mineral',
    rack: 'Bangku Sudut Ring',
    penicillinVial: 'Simpul Tali Sepatu',
    window: 'Ember Sudut Ring',
  };

  const baseTransforms = {} as WorldHandles['baseTransforms'];
  for (const key of Object.keys(editableObjects) as EditableObjectId[]) {
    const obj = editableObjects[key];
    baseTransforms[key] = {
      pos: obj.position.clone(),
      rotX: obj.rotation.x,
      rotY: obj.rotation.y,
      rotZ: obj.rotation.z,
      scale: obj.scale.x || 1,
    };
  }

  const warmKeyCol = new THREE.Color('#fff1d6');
  const coldKeyCol = new THREE.Color('#a5d8ff');
  const warmHemiSky = new THREE.Color('#c7dcf5');
  const coldHemiSky = new THREE.Color('#7dd3fc');
  const warmRimCol = new THREE.Color('#ffd89b');
  const coldRimCol = new THREE.Color('#38bdf8');

  const floorZones: FloorSurfaceZone[] = [
    {
      id: 'ring_canvas',
      label: 'Boxing Ring Canvas',
      topY: 0,
      minX: -2.85,
      maxX: 2.85,
      minZ: -2.85,
      maxZ: 2.85,
    },
    {
      id: 'ringside_floor',
      label: 'Ringside Floor',
      topY: -0.58,
      minX: -12,
      maxX: 12,
      minZ: -12,
      maxZ: 12,
    },
  ];

  const colliders: ClippingCollider[] = [
    {
      id: 'protagonist',
      label: 'Protagonis',
      kind: 'character',
      object: protagonistRig.group,
      editableId: 'scientist',
      floorZoneId: 'ring_canvas',
    },
    {
      id: 'champion',
      label: 'Juara Tinju',
      kind: 'character',
      object: championRig.group,
      editableId: 'sign',
      floorZoneId: 'ring_canvas',
    },
    {
      id: 'referee',
      label: 'Wasit Ring',
      kind: 'character',
      object: refereeRig.group,
      editableId: 'table',
      floorZoneId: 'ring_canvas',
    },
    ...spectatorRigs.map((sp, idx) => ({
      id: `spectator_${idx + 1}`,
      label: `Penonton Ringside ${idx + 1}`,
      kind: 'character' as const,
      object: sp.group,
      floorZoneId: 'ringside_floor',
      floorY: -0.58,
      blocksCamera: false,
    })),
    {
      id: 'corner_stool',
      label: 'Bangku Sudut Ring',
      kind: 'equipment',
      object: arena.cornerStoolGroup,
      editableId: 'rack',
      floorZoneId: 'ring_canvas',
      ignoreIds: ['world_water_bottle'],
    },
    {
      id: 'corner_bucket',
      label: 'Ember Sudut Ring',
      kind: 'equipment',
      object: arena.cornerBucketGroup,
      editableId: 'window',
      floorZoneId: 'ring_canvas',
    },
    {
      id: 'world_water_bottle',
      label: 'Botol Air Mineral',
      kind: 'prop',
      object: worldWaterBottle.group,
      editableId: 'microscope',
      floorZoneId: 'ring_canvas',
      checkFloor: false,
      blocksCamera: false,
      ignoreIds: ['corner_stool', 'protagonist'],
    },
    ...arena.cornerPostGroups.map((cp) => ({
      id: cp.id,
      label: cp.label,
      kind: 'architecture' as const,
      object: cp.group,
      checkFloor: false,
      blocksCamera: true,
    })),
    ...arena.ropeSideGroups.map((rp) => ({
      id: rp.id,
      label: rp.label,
      kind: 'architecture' as const,
      object: rp.group,
      checkFloor: false,
      blocksCamera: false,
    })),
  ];

  const solverEnv: V2SolverEnvironment = {
    defaultFloorY: 0,
    floorZones,
    innerArenaBounds: {
      minX: -2.35,
      maxX: 2.35,
      minZ: -2.35,
      maxZ: 2.35,
    },
    solidBoxes: [
      { id: 'corner_stool', minX: 1.80, maxX: 2.30, minY: 0, maxY: 0.55, minZ: 1.78, maxZ: 2.26 },
      { id: 'corner_bucket', minX: 1.44, maxX: 1.80, minY: 0, maxY: 0.35, minZ: 1.98, maxZ: 2.34 },
    ],
  };

  const focusCtx: CameraFocusContext = {
    headPos: _focusHead,
    chestPos: _focusChest,
    propPos: _focusProp,
    subjectColliderId: 'protagonist',
    subjectLabel: 'Protagonis',
    subjectEditableId: 'scientist',
    headRadius: 0.21,
    isPropInsert: false,
  };

  let prevTimeSec = 0;

  return {
    root,
    scientist: protagonistRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    colliders,
    floorY: 0,
    floorZones,
    petriUniforms,
    backdropUniforms,
    keyLight,
    hemiLight,
    rimLight,
    getTimeRewindState: () => (rewindState.active ? rewindState : null),
    getMotionDebugSnapshots: () => [
      protagonistRig.getMotionDebugSnapshot('scientist'),
      championRig.getMotionDebugSnapshot('sign'),
      refereeRig.getMotionDebugSnapshot('table'),
    ],
    getActiveBoxesForScene: () => {
      const box = new THREE.Box3();
      box.setFromCenterAndSize(new THREE.Vector3(0, 1.0, 0), new THREE.Vector3(3.6, 2.2, 3.6));
      return [box];
    },
    getFocusContext: () => focusCtx,

    updateAtTime(
      t: number,
      sceneId: number,
      u: number,
      _preset: LightPresetKey,
      cameraPos: THREE.Vector3,
      _isSpeaking: boolean,
      overrides?: DirectorOverrides,
    ) {
      const dt = Math.min(0.05, Math.max(0.004, Math.abs(t - prevTimeSec) || 0.016));
      prevTimeSec = t;
      updateOutlineBoilState(t, 0);

      const styleCfg: StickmanStyleConfig = {
        ...basePlanBStyle,
        ...(overrides?.stickmanStyle ?? {}),
      };

      // ======================================================================
      // 1. TIME-FREEZE STATE & COLOR GRADING TRANSITIONS
      // ======================================================================
      let freezeMix = 0;
      let isFrozen = false;
      let shockProgress = 0;
      let shockOpacity = 0;
      let worldClock = t; // Stops dead during frozen scenes!

      if (sceneId === 3) {
        // 2A: Freezes at u = 0.28 on deep inhale
        freezeMix = smoother((u - 0.24) / 0.22);
        isFrozen = u >= 0.28;
        if (u >= 0.25 && u <= 0.85) {
          shockProgress = (u - 0.25) / 0.6;
          shockOpacity = 1.0;
        }
        worldClock = isFrozen ? 5.82 : t;
      } else if (sceneId === 4 || sceneId === 5) {
        // 2B & 3A: Fully frozen!
        freezeMix = 1.0;
        isFrozen = true;
        worldClock = 5.82;
      } else if (sceneId === 6) {
        // 3B: Exhales at u = 0.35 -> time snaps back!
        freezeMix = 1.0 - smoother((u - 0.32) / 0.18);
        isFrozen = u < 0.35;
        if (u >= 0.3 && u <= 0.65) {
          shockProgress = 1.0 - (u - 0.3) / 0.35;
          shockOpacity = 0.72;
        }
        worldClock = isFrozen ? 5.82 : 5.82 + (t - 14.11);
      } else if (sceneId === 8) {
        // 4B: Deep breath & FULL ROOM FREEZE at u = 0.24!
        freezeMix = smoother((u - 0.20) / 0.16);
        isFrozen = u >= 0.24;
        if (u >= 0.21 && u <= 0.78) {
          shockProgress = (u - 0.21) / 0.57;
          shockOpacity = 1.15;
        }
        worldClock = isFrozen ? 19.16 : t;
      } else if (sceneId >= 9 && sceneId <= 13) {
        // 5A, 5B, 6A, 6B, 6C: Frozen completely while Protagonist executes trap!
        freezeMix = 1.0;
        isFrozen = true;
        worldClock = 19.16;
      } else if (sceneId === 14) {
        // 7A: Exhales at u = 0.36 -> time snaps back instantaneously!
        freezeMix = 1.0 - smoother((u - 0.33) / 0.14);
        isFrozen = u < 0.36;
        if (u >= 0.32 && u <= 0.62) {
          shockProgress = 1.0 - (u - 0.32) / 0.3;
          shockOpacity = 0.85;
        }
        worldClock = isFrozen ? 19.16 : 19.16 + (t - 35.93);
      }

      // Reset arena light defaults each frame before applying time-freeze & Director Lighting overrides
      keyLight.position.set(3.2, 8.2, 4.2);
      keyLight.color.copy(warmKeyCol).lerp(coldKeyCol, freezeMix);
      keyLight.intensity = THREE.MathUtils.lerp(2.6, 2.25, freezeMix);
      hemiLight.color.copy(warmHemiSky).lerp(coldHemiSky, freezeMix);
      hemiLight.intensity = THREE.MathUtils.lerp(1.15, 1.28, freezeMix);
      rimLight.color.copy(warmRimCol).lerp(coldRimCol, freezeMix);
      rimLight.intensity = 2.4;
      frontFillLight.color.copy(warmHemiSky).lerp(coldKeyCol, freezeMix * 0.8);
      frontFillLight.intensity = 1.45;
      rearFillLight.color.copy(warmRimCol).lerp(coldRimCol, freezeMix * 0.85);
      rearFillLight.intensity = 1.35;
      overheadRingSpot.color.copy(warmKeyCol).lerp(coldKeyCol, freezeMix * 0.72);
      overheadRingSpot.intensity = 2.6;
      (scene.background as THREE.Color).copy(warmBg).lerp(coldBg, freezeMix);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(warmBg).lerp(coldBg, freezeMix);
        scene.fog.near = 8.5;
        scene.fog.far = 24;
      }

      const lightOv = applyDirectorLighting(overrides, sceneId, {
        keyLight,
        hemiLight,
        rimLight,
        extraRimLights: [frontFillLight, rearFillLight, overheadRingSpot],
        scene,
        baseFogNear: 8.5,
        baseFogFar: 24,
        keyDist: 9.8,
      });
      arena.setFreezeVisuals(freezeMix, lightOv?.shaftOpacityMul ?? 1.0);

      // ======================================================================
      // 2. ACTOR BLOCKING, POSES & EXPRESSIONS ACROSS ALL 15 SCENES
      // ======================================================================
      let pPos: [number, number, number] = [0.0, 0, 1.56];
      let pYaw = Math.PI;
      let pPose: ScientistPose = 'nervous_guard';
      let pExpr: ScientistExpression = 'shocked';
      let pHint = 'nervous';
      let pWalkPhase = t * 2.2;
      let pCheekPuff = 0;

      let cPos: [number, number, number] = [0.0, 0, -0.95];
      let cYaw = 0;
      let cPose: ScientistPose = 'boxer_shadow';
      let cExpr: ScientistExpression = 'strained';
      let cHint = 'angry';
      let cWalkPhase = worldClock * 3.1;

      let rPos: [number, number, number] = [1.52, 0, -0.25];
      let rYaw = -Math.PI * 0.45;
      let rPose: ScientistPose = 'referee_halt';
      let rExpr: ScientistExpression = 'focused';
      let rHint = 'neutral';
      let rWalkPhase = worldClock * 1.4;

      let lacesTiedProgress = 0;
      let puddleGrowth = 0;
      let pourArcActive = false;
      let dropletsResumeSec = 0;
      let showHandBottle = false;
      let worldBottleVisible = true;
      let worldBottleLevel = 1.0;
      let handBottleLevel = 1.0;
      let sweatVisible = false;
      let sweatResumeSec = 0;

      worldWaterBottle.group.position.copy(arena.cornerWaterBottlePos);
      worldWaterBottle.group.rotation.set(0, 0, 0);

      switch (sceneId) {
        case 1: {
          // 1A: Towering Champion shadow boxing center ring; small Protagonist nervous in corner
          pPos = [0.0, 0, 1.58];
          pYaw = Math.PI;
          pPose = 'nervous_guard';
          pExpr = 'shocked';
          pHint = 'shocked';
          pWalkPhase = t * 2.5;

          cPos = [0.0, 0, -0.95];
          cYaw = 0;
          cPose = 'boxer_shadow';
          cExpr = 'strained';
          cHint = 'angry';
          cWalkPhase = t * 3.2;

          rPos = [1.55, 0, -0.25];
          rYaw = -Math.PI * 0.45;
          rPose = 'inspect';
          rExpr = 'focused';
          rHint = 'focused';
          break;
        }
        case 2: {
          // 1B: Champion clashes red gloves fiercely; Protagonist stands relaxed with arms down
          pPos = [0.0, 0, 1.56];
          pYaw = Math.PI;
          pPose = 'inspect';
          pExpr = 'focused';
          pHint = 'neutral';
          pWalkPhase = t * 1.1;

          cPos = [0.0, 0, -0.95];
          cYaw = 0;
          cPose = 'boxer_clash_gloves';
          cExpr = 'strained';
          cHint = 'angry';
          cWalkPhase = t * 2.8;

          rPos = [1.55, 0, -0.25];
          rPose = 'inspect';
          break;
        }
        case 3: {
          // 2A: Protagonist closes eyes briefly then deep inhales -> freezes the room!
          pPos = [0.0, 0, 1.56];
          pYaw = Math.PI;
          pPose = u < 0.22 ? 'inspect' : 'deep_inhale';
          pExpr = u < 0.22 ? 'focused' : 'strained';
          pHint = u < 0.22 ? 'neutral' : 'focused';
          pWalkPhase = u < 0.22 ? 0 : smoother((u - 0.22) / 0.35);
          pCheekPuff = smoother((u - 0.28) / 0.25) * 0.65;

          cPos = [0.0, 0, -0.95];
          cPose = 'boxer_shadow';
          cWalkPhase = worldClock * 3.2;

          rPos = [1.55, 0, -0.25];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = worldClock * 1.6;
          break;
        }
        case 4: {
          // 2B: Protagonist walks casually past frozen Referee & spectators
          const wz = THREE.MathUtils.lerp(1.22, -0.62, smoother(u));
          pPos = [0.52, 0, wz];
          pYaw = Math.PI;
          pPose = 'think_walk';
          pExpr = 'thinking';
          pHint = 'smirk';
          pWalkPhase = t * 5.2;
          pCheekPuff = 0.55;

          // Champion & Referee 100% static!
          cPos = [-0.55, 0, -0.95];
          cPose = 'boxer_shadow';
          cWalkPhase = 5.82 * 3.2;

          rPos = [1.45, 0, -0.22];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 5.82 * 1.6;
          break;
        }
        case 5: {
          // 3A: Protagonist genuinely strolls along a curved path across center ring while holding breath!
          const walk = evalScene5ProtagonistWalk(u);
          pPos = [walk.x, 0, walk.z];
          pYaw = walk.yaw;
          pPose = 'think_walk';
          pExpr = 'strained';
          pHint = 'focused';
          pWalkPhase = walk.stridePhase;
          pCheekPuff = 0.65 + u * 0.35;

          cPos = [-0.85, 0, -1.05];
          cPose = 'boxer_shadow';
          cWalkPhase = 5.82 * 3.2;

          rPos = [1.48, 0, -0.25];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 5.82 * 1.6;
          break;
        }
        case 6: {
          // 3B: Protagonist exhales -> time snaps back & Referee resumes moving in background!
          pPos = [0.22, 0, 0.25];
          pYaw = Math.PI * 0.72;
          if (u < 0.34) {
            pPose = 'deep_inhale';
            pWalkPhase = 1.0;
            pExpr = 'strained';
            pHint = 'focused';
            pCheekPuff = 0.95;
          } else {
            pPose = 'exhale_relief';
            pWalkPhase = smoother((u - 0.34) / 0.45);
            pExpr = 'happy';
            pHint = 'happy';
            pCheekPuff = Math.max(0, 1 - (u - 0.34) / 0.16);
          }

          cPos = [-0.85, 0, -1.05];
          cPose = 'boxer_shadow';
          cWalkPhase = worldClock * 3.2;

          rPos = [1.48, 0, -0.25];
          rPose = 'referee_halt';
          rExpr = isFrozen ? 'shocked' : 'focused';
          rHint = isFrozen ? 'shocked' : 'talking';
          rWalkPhase = worldClock * 2.4;
          break;
        }
        case 7: {
          // 4A: Champion charges aggressively straight toward Protagonist with massive right hook loaded!
          const chargeS = easeOut(u);
          pPos = [0.0, 0, 1.48];
          pYaw = Math.PI;
          pPose = 'nervous_guard';
          pExpr = 'shocked';
          pHint = 'shocked';
          pWalkPhase = t * 4.5;

          cPos = [0.0, 0, THREE.MathUtils.lerp(-1.12, 0.38, chargeS)];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cExpr = 'strained';
          cHint = 'angry';
          cWalkPhase = THREE.MathUtils.lerp(0.15, 0.78, chargeS);
          sweatVisible = u > 0.3;

          rPos = [1.55, 0, -0.15];
          rYaw = -Math.PI * 0.42;
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = t * 3.0;
          break;
        }
        case 8: {
          // 4B: Fist reaches inches from Protagonist's face -> deep inhale -> FULL ROOM FREEZE!
          const preFreezeU = Math.min(1, u / 0.24);
          pPos = [0.0, 0, 1.48];
          pYaw = Math.PI;
          pPose = 'deep_inhale';
          pExpr = 'strained';
          pHint = 'focused';
          pWalkPhase = smoother(preFreezeU);
          pCheekPuff = smoother((u - 0.12) / 0.2);

          cPos = [0.0, 0, THREE.MathUtils.lerp(0.38, 0.56, easeOut(preFreezeU))];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cExpr = 'strained';
          cHint = 'angry';
          // Locks 100% ZERO-MOTION at 0.96 once frozen!
          cWalkPhase = THREE.MathUtils.lerp(0.78, 0.96, easeOut(preFreezeU));
          sweatVisible = true;

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = worldClock * 2.5;
          break;
        }
        case 9: {
          // 5A: Protagonist steps beside frozen Champion, taps rock-hard arm, recoils shaking sore hand!
          pPos = [0.72, 0, 0.74];
          pYaw = -Math.PI * 0.48;
          pPose = 'test_bicep_ouch';
          pExpr = u > 0.42 ? 'exhausted' : 'thinking';
          pHint = u > 0.42 ? 'shocked' : 'focused';
          pWalkPhase = u;
          pCheekPuff = 0.85;

          cPos = [0.0, 0, 0.56];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cWalkPhase = 0.96;
          sweatVisible = true;

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 19.16 * 2.5;
          break;
        }
        case 10: {
          // 5B: Protagonist glances up with bulging puffed cheeks — running out of air!
          pPos = [0.68, 0, 0.74];
          pYaw = -Math.PI * 0.22;
          pPose = 'deep_inhale';
          pExpr = 'strained';
          pHint = 'shocked';
          pWalkPhase = 1.0;
          pCheekPuff = 1.0;

          cPos = [0.0, 0, 0.56];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cWalkPhase = 0.96;
          sweatVisible = true;

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 19.16 * 2.5;
          break;
        }
        case 11: {
          // 6A: Protagonist crouches cleanly in front of Champion's frozen boots & ties white laces together!
          pPos = [0.24, 0, 1.48];
          pYaw = Math.PI * 0.94;
          pPose = 'crouch_tie';
          pExpr = 'focused';
          pHint = 'focused';
          pWalkPhase = t * 2.1;
          pCheekPuff = 0.92;
          lacesTiedProgress = smoother((u - 0.14) / 0.72);

          cPos = [0.0, 0, 0.56];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cWalkPhase = 0.96;
          sweatVisible = true;

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 19.16 * 2.5;
          break;
        }
        case 12: {
          // 6B: Protagonist pours transparent mineral water bottle right under Champion's front boot!
          pPos = [0.64, 0, 0.96];
          pYaw = -Math.PI * 0.62;
          pPose = 'pour_water';
          pExpr = 'focused';
          pHint = 'focused';
          pWalkPhase = smoother(u / 0.28);
          pCheekPuff = 0.95;

          lacesTiedProgress = 1.0;
          showHandBottle = true;
          worldBottleVisible = false;
          handBottleLevel = Math.max(0.08, 1.0 - smoother((u - 0.12) / 0.78) * 0.92);
          puddleGrowth = smoother((u - 0.14) / 0.76);
          pourArcActive = u > 0.12;

          cPos = [0.0, 0, 0.56];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cWalkPhase = 0.96;
          sweatVisible = true;

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 19.16 * 2.5;
          break;
        }
        case 13: {
          // 6C: Protagonist walks calmly behind Champion's giant back, sets empty bottle down, crosses arms!
          const walkDone = smoother(u / 0.72);
          if (u < 0.74) {
            // Curved arc path stepping cleanly around Champion's right flank to behind him
            const arcAng = THREE.MathUtils.lerp(0.28, Math.PI, walkDone);
            pPos = [Math.sin(arcAng) * 0.96, 0, 0.18 + Math.cos(arcAng) * 1.18];
            pYaw = Math.atan2(
              Math.cos(arcAng) * 0.96,
              -Math.sin(arcAng) * 1.18,
            );
            pPose = 'think_walk';
            pWalkPhase = t * 5.6;
            showHandBottle = u < 0.62;
            handBottleLevel = 0.05;
            worldBottleVisible = u >= 0.62;
          } else {
            pPos = [0.0, 0, -1.06];
            pYaw = 0; // Facing Champion's back & forward camera
            pPose = 'arms_crossed';
            pWalkPhase = 0;
            showHandBottle = false;
            worldBottleVisible = true;
          }
          worldWaterBottle.group.position.set(0.42, 0.0, -0.96);
          worldBottleLevel = 0.04;
          pExpr = 'proud';
          pHint = 'smirk';
          pCheekPuff = 0.95;

          lacesTiedProgress = 1.0;
          puddleGrowth = 1.0;
          pourArcActive = true; // Droplets still hang suspended mid-air until exhale!

          cPos = [0.0, 0, 0.56];
          cYaw = 0;
          cPose = 'boxer_charge_hook';
          cWalkPhase = 0.96;
          sweatVisible = true;

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = 19.16 * 2.5;
          break;
        }
        case 14: {
          // 7A: Protagonist exhales with relief -> TIME SNAPS BACK -> Champion swings violently into empty air!
          pPos = [0.0, 0, -1.06];
          pYaw = 0;
          if (u < 0.34) {
            pPose = 'arms_crossed';
            pExpr = 'proud';
            pHint = 'smirk';
            pCheekPuff = 0.92;
          } else {
            pPose = u < 0.72 ? 'exhale_relief' : 'arms_crossed';
            pWalkPhase = smoother((u - 0.34) / 0.36);
            pExpr = 'happy';
            pHint = 'smirk';
            pCheekPuff = Math.max(0, 1 - (u - 0.34) / 0.14);
          }

          worldWaterBottle.group.position.set(0.42, 0.0, -0.96);
          worldBottleLevel = 0.04;
          lacesTiedProgress = 1.0;
          puddleGrowth = 1.0;

          if (isFrozen) {
            cPos = [0.0, 0, 0.56];
            cPose = 'boxer_charge_hook';
            cWalkPhase = 0.96;
            pourArcActive = true;
            sweatVisible = true;
          } else {
            const afterU = THREE.MathUtils.clamp((u - 0.36) / 0.64, 0, 1);
            dropletsResumeSec = (u - 0.36) * 2.6;
            sweatResumeSec = (u - 0.36) * 2.6;
            pourArcActive = true;
            sweatVisible = true;
            cPos = [0.0, 0, 0.56 + afterU * 0.14];
            cPose = 'boxer_whiff_slip';
            cWalkPhase = afterU * 0.34; // Huge over-committed hook whiff!
            cExpr = afterU > 0.35 ? 'shocked' : 'strained';
            cHint = afterU > 0.35 ? 'shocked' : 'angry';
          }

          rPos = [1.55, 0, -0.15];
          rPose = 'referee_halt';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = worldClock * 3.0;
          break;
        }
        case 15:
        default: {
          // 7B: Tied laces yank rear boot + front boot slips on puddle -> Champion faceplants KO cold!
          pPos = [0.0, 0, -1.06];
          pYaw = 0;
          pPose = 'arms_crossed';
          pExpr = 'proud';
          pHint = 'smirk';
          pCheekPuff = 0;

          worldWaterBottle.group.position.set(0.42, 0.0, -0.96);
          worldBottleLevel = 0.04;
          lacesTiedProgress = 1.0;
          puddleGrowth = 1.0;

          if (u < 0.48) {
            const fallU = u / 0.48;
            cPos = [0.0, 0, THREE.MathUtils.lerp(0.70, 0.78, fallU)];
            cYaw = 0;
            cPose = 'boxer_whiff_slip';
            cWalkPhase = THREE.MathUtils.lerp(0.34, 1.0, fallU);
            cExpr = fallU > 0.78 ? 'exhausted' : 'shocked';
            cHint = fallU > 0.78 ? 'exhausted' : 'shocked';
          } else {
            cPos = [0.0, 0, 0.78];
            cYaw = 0;
            cPose = 'boxer_ko_faceplant';
            cWalkPhase = 1.0;
            cExpr = 'exhausted';
            cHint = 'exhausted';
          }

          rPos = [1.55, 0, 0.25];
          rYaw = -Math.PI * 0.62;
          rPose = 'drop_jaw';
          rExpr = 'shocked';
          rHint = 'shocked';
          rWalkPhase = t * 2.0;
          break;
        }
      }

      // ======================================================================
      // 3. APPLY RIG UPDATES, DIRECTOR CHARACTER OVERRIDES & PLAN B STYLING
      // ======================================================================
      const blinkP = sceneId === 3 && u < 0.22 ? true : computeBlink(t, 0.4);
      const blinkC = isFrozen ? false : computeBlink(worldClock, 1.7);
      const blinkR = isFrozen ? false : computeBlink(worldClock, 2.5);

      const pCharOvRaw = getCharacterOverride(overrides, sceneId, 'scientist');
      const cCharOvRaw = getCharacterOverride(overrides, sceneId, 'sign');
      const rCharOvRaw = getCharacterOverride(overrides, sceneId, 'table');
      const pCharOv = resolveKeyframedCharacterOverride(pCharOvRaw, u).effective;
      const cCharOv = resolveKeyframedCharacterOverride(cCharOvRaw, u).effective;
      const rCharOv = resolveKeyframedCharacterOverride(rCharOvRaw, u).effective;

      // Protagonist
      const pResolvedPose = resolveDirectorPose(pPose, pCharOv, pWalkPhase, t);
      const pResolvedExpr = resolveDirectorExpression(pExpr, pHint, pCharOv);
      const pModel = resolveDirectorActorModel(
        'boxing_protagonist',
        BOXING_PROTAGONIST_APPEARANCE,
        PROTAGONIST_BODY,
        'sharp_anime',
        {
          style: 'spiky',
          bangs: 'swept',
          seed: 23,
          rootColor: '#1e1b24',
          tipColor: '#363345',
          scrunchieColor: '#475569',
          windStrength: isFrozen ? 0.05 : 0.25,
          halftoneShadow: true,
        },
        pCharOv,
      );
      protagonistRig.group.visible = !pCharOv.hidden;
      protagonistRig.group.position.set(pPos[0], pPos[1], pPos[2]);
      protagonistRig.group.rotation.set(0, 0, 0);
      protagonistRig.update({
        facingYaw: pYaw,
        expression: pResolvedExpr.expression,
        pose: pResolvedPose.pose,
        prop: 'none',
        hat: false,
        walkPhase: pResolvedPose.walkPhase,
        talkPulse: pResolvedExpr.forceTalking ? Math.abs(Math.sin(t * 11)) : 0,
        blink: blinkP,
        headTilt: 0,
        torsoLean: 0,
        squashY: 1,
        eyeLookX: 0,
        appearance: pModel.appearance,
      }, cameraPos);
      protagonistRig.applyStickmanStyle(
        styleCfg,
        t,
        dt,
        pResolvedExpr.hint,
        pResolvedExpr.forceTalking,
        blinkP,
        0,
        {
          faceType: pModel.faceType,
          bodyTypeOverride: pModel.body,
          breathing: !isFrozen,
          verletHair: pModel.verletHair
            ? {
                ...pModel.verletHair,
                windStrength: isFrozen ? 0.05 : 0.25,
                halftoneShadow: true,
              }
            : undefined,
          verletCloth: pModel.verletCloth,
        },
      );
      protagonistRig.applyDirectorJointOverrides(pCharOv, t, styleCfg, pModel.body);
      puffedCheeks.setPuff(pCheekPuff);
      handWaterBottle.group.visible = showHandBottle;
      handWaterBottle.setWaterLevel(handBottleLevel);
      worldWaterBottle.group.visible = worldBottleVisible;
      worldWaterBottle.setWaterLevel(worldBottleLevel);

      // Randomized Heavyweight Boxer update (strictly frozen when isFrozen === true unless Director overrides pose/ragdoll!)
      const cAllowLiveTime =
        !isFrozen || cCharOv.posePreset !== 'auto' || cCharOv.ragdollEnabled;
      const cAnimClock = cAllowLiveTime ? t : worldClock;
      const cResolvedPose = resolveDirectorPose(cPose, cCharOv, cWalkPhase, cAnimClock);
      const cResolvedExpr = resolveDirectorExpression(cExpr, cHint, cCharOv);
      const cModel = resolveDirectorActorModel(
        'boxing_champion',
        championProfile.appearance,
        championProfile.body,
        championProfile.faceType,
        {
          style: championProfile.verletHair.style,
          bangs: championProfile.verletHair.bangs,
          seed: championProfile.verletHair.seed,
          rootColor: championProfile.verletHair.rootColor,
          tipColor: championProfile.verletHair.tipColor,
          scrunchieColor: championProfile.verletHair.scrunchieColor,
          windStrength: isFrozen ? 0 : 0.22,
          halftoneShadow: true,
          params: championProfile.verletHair.params,
        },
        cCharOv,
      );
      championRig.group.visible = !cCharOv.hidden;
      championRig.group.position.set(cPos[0], cPos[1], cPos[2]);
      championRig.group.rotation.set(0, 0, 0);
      championRig.update({
        facingYaw: cYaw,
        expression: cResolvedExpr.expression,
        pose: cResolvedPose.pose,
        prop: 'none',
        hat: false,
        walkPhase: cResolvedPose.walkPhase,
        talkPulse: cResolvedExpr.forceTalking ? Math.abs(Math.sin(t * 11)) : 0,
        blink: blinkC,
        headTilt: 0,
        torsoLean: 0,
        squashY: 1,
        eyeLookX: 0,
        appearance: cModel.appearance,
      }, cameraPos);
      championRig.applyStickmanStyle(
        styleCfg,
        cAnimClock,
        cAllowLiveTime ? dt : 0,
        cResolvedExpr.hint,
        cResolvedExpr.forceTalking,
        blinkC,
        1,
        {
          faceType: cModel.faceType,
          bodyTypeOverride: cModel.body,
          breathing: !isFrozen && sceneId !== 15,
          frozen: !cAllowLiveTime,
          verletHair: cModel.verletHair
            ? {
                ...cModel.verletHair,
                windStrength: cAllowLiveTime ? 0.22 : 0,
                halftoneShadow: true,
              }
            : undefined,
          verletCloth: cModel.verletCloth,
        },
      );
      championRig.applyDirectorJointOverrides(cCharOv, cAnimClock, styleCfg, cModel.body);

      // Referee update (frozen like a statue during time-freeze unless Director overrides!)
      const rAllowLiveTime =
        !isFrozen || rCharOv.posePreset !== 'auto' || rCharOv.ragdollEnabled;
      const rAnimClock = rAllowLiveTime ? t : worldClock;
      const rResolvedPose = resolveDirectorPose(rPose, rCharOv, rWalkPhase, rAnimClock);
      const rResolvedExpr = resolveDirectorExpression(rExpr, rHint, rCharOv);
      const rModel = resolveDirectorActorModel(
        'boxing_referee',
        REFEREE_APPEARANCE,
        REFEREE_BODY,
        'classic_toon',
        undefined,
        rCharOv,
      );
      refereeRig.group.visible = !rCharOv.hidden;
      refereeRig.group.position.set(rPos[0], rPos[1], rPos[2]);
      refereeRig.group.rotation.set(0, 0, 0);
      refereeRig.update({
        facingYaw: rYaw,
        expression: rResolvedExpr.expression,
        pose: rResolvedPose.pose,
        prop: 'none',
        hat: false,
        walkPhase: rResolvedPose.walkPhase,
        talkPulse: rResolvedExpr.forceTalking ? Math.abs(Math.sin(t * 11)) : 0,
        blink: blinkR,
        headTilt: 0,
        torsoLean: 0,
        squashY: 1,
        eyeLookX: 0,
        appearance: rModel.appearance,
      }, cameraPos);
      refereeRig.applyStickmanStyle(
        styleCfg,
        rAnimClock,
        rAllowLiveTime ? dt : 0,
        rResolvedExpr.hint,
        rResolvedExpr.forceTalking,
        blinkR,
        2,
        {
          faceType: rModel.faceType,
          bodyTypeOverride: rModel.body,
          breathing: !isFrozen,
          frozen: !rAllowLiveTime,
          verletHair: rModel.verletHair,
          verletCloth: rModel.verletCloth,
        },
      );
      refereeRig.applyDirectorJointOverrides(rCharOv, rAnimClock, styleCfg, rModel.body);

      // Ringside Spectators behind the ropes (freeze dead-still when time stops!)
      const specCoords: Array<[number, number, number, number]> = [
        [-3.08, -0.58, -0.82, Math.PI * 0.45],
        [-3.08, -0.58, 0.86, Math.PI * 0.55],
        [3.08, -0.58, 0.62, -Math.PI * 0.52],
      ];
      for (let i = 0; i < spectatorRigs.length; i++) {
        const sp = spectatorRigs[i];
        const [sx, sy, sz, syaw] = specCoords[i];
        sp.group.position.set(sx, sy, sz);
        sp.update({
          facingYaw: syaw,
          expression: 'hyped',
          pose: i === 1 ? 'point_up' : 'present',
          prop: 'none',
          hat: false,
          walkPhase: worldClock * (1.8 + i * 0.4),
          talkPulse: 0,
          blink: false,
          headTilt: 0,
          torsoLean: 0,
          squashY: 1,
          eyeLookX: 0,
          appearance: SPECTATOR_APPEARANCES[i],
        }, cameraPos);
        sp.applyStickmanStyle(
          styleCfg,
          worldClock,
          isFrozen ? 0 : dt,
          'shocked',
          false,
          false,
          3 + i,
          {
            faceType: 'deadpan_comedy',
            bodyTypeOverride: REFEREE_BODY,
            breathing: !isFrozen,
            frozen: isFrozen,
          },
        );
      }

      // ======================================================================
      // 3B. V2 RUNTIME CHARACTER COLLISION SOLVER (FREEZE-AWARE & MULTI-ZONE)
      // ======================================================================
      const allowClosePair =
        sceneId === 8 ||
        sceneId === 9 ||
        sceneId === 10 ||
        sceneId === 11 ||
        sceneId === 12 ||
        sceneId === 13;

      const solverAgents: V2CharacterSolverAgent[] = [
        {
          id: 'protagonist',
          group: protagonistRig.group,
          v2Rig: protagonistRig.v2Rig,
          bodyRadius: 0.24,
          floorZoneId: 'ring_canvas',
          frozen: false,
          allowContactWith: allowClosePair ? ['champion'] : undefined,
        },
        {
          id: 'champion',
          group: championRig.group,
          v2Rig: championRig.v2Rig,
          bodyRadius: 0.36,
          floorZoneId: 'ring_canvas',
          frozen: isFrozen,
          pronePose: sceneId === 15 && u >= 0.36,
          allowContactWith: allowClosePair ? ['protagonist'] : undefined,
        },
        {
          id: 'referee',
          group: refereeRig.group,
          v2Rig: refereeRig.v2Rig,
          bodyRadius: 0.27,
          floorZoneId: 'ring_canvas',
          frozen: isFrozen,
        },
        ...spectatorRigs.map((sp, idx) => ({
          id: `spectator_${idx + 1}`,
          group: sp.group,
          v2Rig: sp.v2Rig,
          bodyRadius: 0.26,
          floorZoneId: 'ringside_floor',
          floorY: -0.58,
          frozen: isFrozen,
          outsideArena: true,
        })),
      ];
      solveV2CharacterCollisions(solverAgents, solverEnv);

      // Reset static editable props to their scripted resting positions before applying Director Object/Gizmo overrides
      arena.cornerStoolGroup.position.set(2.05, 0.0, 2.02);
      arena.cornerStoolGroup.rotation.set(0, 0, 0);
      arena.cornerStoolGroup.visible = true;
      arena.cornerBucketGroup.position.set(1.62, 0.0, 2.16);
      arena.cornerBucketGroup.rotation.set(0, 0, 0);
      arena.cornerBucketGroup.visible = true;

      // Apply Director Object Transforms (3D Gizmo drag + Objects sliders + Character Start->End path)
      applyDirectorObjectTransforms(editableObjects, baseTransforms, overrides, sceneId, u);

      // ======================================================================
      // 3C. ANIME MOTION ENGINE (ZERO-SLIDE STRIDES, SPRINGS, 2-BONE ARM IK & LOOK-AT)
      // ======================================================================
      championRig.group.updateMatrixWorld(true);
      protagonistRig.group.updateMatrixWorld(true);
      refereeRig.group.updateMatrixWorld(true);

      // Measure live world anchors on Champion (adapts automatically to any randomized boxer build!)
      bootL.laceAnchor.getWorldPosition(_leftLaceWorld);
      bootR.laceAnchor.getWorldPosition(_rightLaceWorld);
      championRig.getHeadWorldPosition(_champHeadWorld);
      championRig.getArmMidpointWorldPosition('right', _champBicepWorld);
      protagonistRig.getHeadWorldPosition(_protHeadWorld);

      // Water puddle positioned directly underneath Champion's planted left front boot
      if (sceneId === 12) {
        _puddlePos.set(_leftLaceWorld.x, 0, _leftLaceWorld.z + 0.04);
      }

      // Champion Anime Motion Pipeline (strictly frozen when time stops unless Director overrides)
      const cShouldLookAtProt =
        !isFrozen && (sceneId === 1 || sceneId === 2 || sceneId === 7 || sceneId === 8);
      runDirectorAnimeMotionForActor({
        actorId: 'sign',
        rig: championRig,
        charOv: cCharOv,
        editableObjects,
        cameraPos,
        timeSec: cAnimClock,
        sceneU: u,
        frozen: !cAllowLiveTime,
        skipAutoLocomotion: sceneId === 15 && u >= 0.3,
        scriptedHeadLookAt: cShouldLookAtProt ? _protHeadWorld : null,
        scriptedHeadLookAtWeight: cShouldLookAtProt ? 0.65 : 0,
        style: styleCfg,
        bodyOverride: cModel.body,
      });

      // Referee Anime Motion Pipeline (tracks fighters cleanly; freezes like a statue when time stops)
      runDirectorAnimeMotionForActor({
        actorId: 'table',
        rig: refereeRig,
        charOv: rCharOv,
        editableObjects,
        cameraPos,
        timeSec: rAnimClock,
        sceneU: u,
        frozen: !rAllowLiveTime,
        scriptedHeadLookAt: _champHeadWorld,
        scriptedHeadLookAtWeight: isFrozen ? 0 : 0.72,
        style: styleCfg,
        bodyOverride: rModel.body,
      });

      // Re-sample Champion anchors after Champion's spring/look-at settled
      championRig.group.updateMatrixWorld(true);
      bootL.laceAnchor.getWorldPosition(_leftLaceWorld);
      bootR.laceAnchor.getWorldPosition(_rightLaceWorld);
      championRig.getHeadWorldPosition(_champHeadWorld);
      championRig.getArmMidpointWorldPosition('right', _champBicepWorld);
      if (sceneId === 12) {
        _puddlePos.set(_leftLaceWorld.x, 0, _leftLaceWorld.z + 0.04);
      }

      // Protagonist Scripted Arm IK & Head Look-At (guarantees millimeter contact even on randomized boxer!)
      let pLeftIkTarget: THREE.Vector3 | null = null;
      let pLeftIkWeight = 0;
      let pRightIkTarget: THREE.Vector3 | null = null;
      let pRightIkWeight = 0;
      let pLookTarget: THREE.Vector3 | null = _champHeadWorld;
      let pLookWeight = 0.76;

      if (sceneId === 9 && pCharOv.posePreset === 'auto') {
        // Beat 5A: Protagonist walks up and playfully pokes Champion's rock-solid frozen bicep!
        const pokeEnv =
          THREE.MathUtils.smoothstep(u, 0.44, 0.56) *
          (1 - THREE.MathUtils.smoothstep(u, 0.9, 1.0));
        if (pokeEnv > 0.01) {
          const pokeBounce = Math.sin((u - 0.5) * Math.PI * 5) * 0.055;
          _ikRightHandWorld.copy(_champBicepWorld);
          _ikRightHandWorld.x += 0.06 + Math.max(0, pokeBounce);
          pRightIkTarget = _ikRightHandWorld;
          pRightIkWeight = pokeEnv * 0.94;
        }
        pLookTarget = u > 0.44 ? _champBicepWorld : _champHeadWorld;
        pLookWeight = 0.82;
      } else if (sceneId === 11 && pCharOv.posePreset === 'auto') {
        // Beat 6A: Both hands lock onto Champion's real shoelaces with brisk tying weave!
        const tieEnv = THREE.MathUtils.smoothstep(u, 0.06, 0.22);
        const weave = Math.sin(u * Math.PI * 10);
        const weaveCos = Math.cos(u * Math.PI * 10);
        const midLaceX = (_leftLaceWorld.x + _rightLaceWorld.x) * 0.5;
        const midLaceY = (_leftLaceWorld.y + _rightLaceWorld.y) * 0.5;
        const midLaceZ = (_leftLaceWorld.z + _rightLaceWorld.z) * 0.5;

        _ikLeftHandWorld.set(
          THREE.MathUtils.lerp(_leftLaceWorld.x, midLaceX, 0.55) + weave * 0.045,
          midLaceY + 0.04 + Math.abs(weaveCos) * 0.035,
          THREE.MathUtils.lerp(_leftLaceWorld.z, midLaceZ, 0.55) + weaveCos * 0.035,
        );
        _ikRightHandWorld.set(
          THREE.MathUtils.lerp(_rightLaceWorld.x, midLaceX, 0.55) - weave * 0.045,
          midLaceY + 0.04 + Math.abs(weave) * 0.035,
          THREE.MathUtils.lerp(_rightLaceWorld.z, midLaceZ, 0.55) - weaveCos * 0.035,
        );
        pLeftIkTarget = _ikLeftHandWorld;
        pLeftIkWeight = tieEnv * 0.96;
        pRightIkTarget = _ikRightHandWorld;
        pRightIkWeight = tieEnv * 0.96;

        _ikLookWorld.set(midLaceX, midLaceY, midLaceZ);
        pLookTarget = _ikLookWorld;
        pLookWeight = 0.88;
      } else if (sceneId === 12 && pCharOv.posePreset === 'auto') {
        // Beat 6B: Right hand positions tilted mineral water bottle spout cleanly over the puddle!
        const pourEnv = THREE.MathUtils.smoothstep(u, 0.05, 0.2);
        _ikRightHandWorld.set(
          _puddlePos.x + 0.14,
          0.42 - Math.sin(u * Math.PI) * 0.05,
          _puddlePos.z + 0.05,
        );
        pRightIkTarget = _ikRightHandWorld;
        pRightIkWeight = pourEnv * 0.92;
        _ikLookWorld.set(_puddlePos.x, 0.08, _puddlePos.z);
        pLookTarget = _ikLookWorld;
        pLookWeight = 0.85;
      } else if (sceneId === 10) {
        // Beat 5B: Inspecting Champion's boots & stance
        _ikLookWorld.set(_leftLaceWorld.x, 0.35, _leftLaceWorld.z);
        pLookTarget = _ikLookWorld;
        pLookWeight = 0.65;
      } else if (sceneId === 3 || sceneId === 4 || sceneId === 5) {
        // Intense eye lock on Champion while freezing time
        pLookTarget = _champHeadWorld;
        pLookWeight = 0.78;
      }

      runDirectorAnimeMotionForActor({
        actorId: 'scientist',
        rig: protagonistRig,
        charOv: pCharOv,
        editableObjects,
        cameraPos,
        timeSec: t,
        sceneU: u,
        frozen: false,
        skipAutoLocomotion: pResolvedPose.pose === 'crouch_tie',
        scriptedLeftHandTarget: pLeftIkTarget,
        scriptedLeftHandWeight: pLeftIkWeight,
        scriptedRightHandTarget: pRightIkTarget,
        scriptedRightHandWeight: pRightIkWeight,
        scriptedHeadLookAt: pLookTarget,
        scriptedHeadLookAtWeight: pLookWeight,
        style: styleCfg,
        bodyOverride: pModel.body,
      });

      // ======================================================================
      // 4. UPDATE DYNAMIC PROPS (SHOELACES, WATER PUDDLE/DROPLETS, PARTICLES, SHOCKWAVE)
      // ======================================================================
      championRig.group.updateMatrixWorld(true);
      protagonistRig.group.updateMatrixWorld(true);

      // Toggle normal individual boot bows OFF once Protagonist starts tying them together!
      const showNormalBows = lacesTiedProgress < 0.25;
      bootL.normalBowGroup.visible = showNormalBows;
      bootR.normalBowGroup.visible = showNormalBows;

      bootL.laceAnchor.getWorldPosition(_leftLaceWorld);
      bootR.laceAnchor.getWorldPosition(_rightLaceWorld);
      tiedLacesBridge.updateBetween(_leftLaceWorld, _rightLaceWorld, lacesTiedProgress);

      if (showHandBottle) {
        handWaterBottle.spoutAnchor.getWorldPosition(_spoutWorld);
      } else {
        _spoutWorld.set(_puddlePos.x + 0.22, 0.36, _puddlePos.z + 0.08);
      }
      puddleRig.update(
        puddleGrowth,
        pourArcActive,
        isFrozen,
        dropletsResumeSec,
        _spoutWorld,
        _puddlePos,
      );

      // Sweat origin near Champion's charging head & right fist
      championRig.v2Rig.getHeadWorldPosition(_sweatOrigin);
      _sweatOrigin.z += 0.28;
      freezeParticles.update(worldClock, isFrozen, _sweatOrigin, sweatVisible, sweatResumeSec);

      // Shockwave sphere bursting from Protagonist's chest
      protagonistRig.v2Rig.getChestWorldPosition(_shockOrigin);
      shockwaveRig.setProgress(_shockOrigin, shockProgress, shockOpacity);

      // Selective cool desaturation post-FX (Protagonist stays vivid while frozen arena cools!)
      const desatMul = lightOv?.freezeDesatMul ?? 1.0;
      const effectiveDesat = Math.min(1.0, freezeMix * 0.42 * desatMul);
      rewindState.active = effectiveDesat > 0.01 || shockOpacity > 0.02;
      rewindState.desaturate = effectiveDesat;
      rewindState.rippleRadius = shockProgress * 1.45;
      rewindState.rippleStrength = shockOpacity > 0 ? Math.sin(shockProgress * Math.PI) * 0.32 : 0;
      rewindState.rippleWorldOrigin.copy(_shockOrigin);
      rewindState.time = t;

      // Shot-aware Focus Context for Lookdev DoF, Camera Occlusion & 9:16 NDC Framing QA
      if (sceneId === 11) {
        // 6A: Shoelace-tying prop insert close-up
        _focusProp.copy(_leftLaceWorld).lerp(_rightLaceWorld, 0.5);
        protagonistRig.v2Rig.getHeadWorldPosition(_focusHead);
        protagonistRig.v2Rig.getChestWorldPosition(_focusChest);
        focusCtx.subjectColliderId = 'protagonist';
        focusCtx.subjectLabel = 'Simpul Tali Sepatu';
        focusCtx.subjectEditableId = 'penicillinVial';
        focusCtx.headRadius = 0.16;
        focusCtx.isPropInsert = true;
      } else if (sceneId === 12) {
        // 6B: Water bottle & reflective puddle insert close-up
        _focusProp.copy(_puddlePos);
        _focusProp.y = 0.14;
        protagonistRig.v2Rig.getHeadWorldPosition(_focusHead);
        protagonistRig.v2Rig.getChestWorldPosition(_focusChest);
        focusCtx.subjectColliderId = 'world_water_bottle';
        focusCtx.subjectLabel = 'Genangan & Botol Air';
        focusCtx.subjectEditableId = 'dish';
        focusCtx.headRadius = 0.16;
        focusCtx.isPropInsert = true;
      } else if (
        sceneId === 1 ||
        (sceneId === 2 && u < 0.46) ||
        sceneId === 7 ||
        (sceneId === 14 && u >= 0.44) ||
        (sceneId === 15 && u < 0.54)
      ) {
        // Champion-focused shots
        championRig.v2Rig.getHeadWorldPosition(_focusHead);
        championRig.v2Rig.getChestWorldPosition(_focusChest);
        _focusProp.copy(_puddlePos);
        focusCtx.subjectColliderId = 'champion';
        focusCtx.subjectLabel = 'Juara Tinju';
        focusCtx.subjectEditableId = 'sign';
        focusCtx.headRadius = 0.23;
        focusCtx.isPropInsert = false;
      } else if (sceneId === 6 && u >= 0.50) {
        // 3B dynamic cut onto Referee resuming motion
        refereeRig.v2Rig.getHeadWorldPosition(_focusHead);
        refereeRig.v2Rig.getChestWorldPosition(_focusChest);
        _focusProp.copy(_puddlePos);
        focusCtx.subjectColliderId = 'referee';
        focusCtx.subjectLabel = 'Wasit Ring';
        focusCtx.subjectEditableId = 'table';
        focusCtx.headRadius = 0.22;
        focusCtx.isPropInsert = false;
      } else {
        // Protagonist-focused shots (1B whip-pan, 2A, 2B, 3A, 3B inhale, 4B, 5A, 5B, 6C, 7A exhale, 7B finale)
        protagonistRig.v2Rig.getHeadWorldPosition(_focusHead);
        protagonistRig.v2Rig.getChestWorldPosition(_focusChest);
        _focusProp.copy(_puddlePos);
        focusCtx.subjectColliderId = 'protagonist';
        focusCtx.subjectLabel = 'Protagonis';
        focusCtx.subjectEditableId = 'scientist';
        focusCtx.headRadius = 0.21;
        focusCtx.isPropInsert = false;
      }
    },

    dispose() {
      for (const rig of allActors) rig.dispose();
      for (const d of disposables) d.dispose();
      scene.remove(root);
    },
  };
}
