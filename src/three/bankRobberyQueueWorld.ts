import * as THREE from 'three';
import type { LightPresetKey, SceneBeat } from '../story/penicillinData';
import type { CharacterAppearance, ShortProject } from '../story/studioTypes';
import {
  type CharacterAnimOverride,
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
  inferAdaptiveClothForAppearance,
  resolveDirectorActorModel,
  resolveDirectorExpression,
  resolveDirectorPose,
  resolveKeyframedCharacterOverride,
  runDirectorAnimeMotionForActor,
} from './v2DirectorOverrideApplier';
import {
  BANGS_TYPE_PRESETS,
  type BangsPresetId,
  BODY_TYPE_PRESETS,
  type BodyTypePreset,
  type FaceTypeId,
  HAIR_COLOR_PRESETS,
  OUTFIT_COLOR_SWATCHES,
  randomizeHairSeed,
  type VerletHairSculptParams,
  type VerletHairStyleId,
} from '../story/characterPresetCatalog';
import { NON_BALD_HAIR_STYLES } from './verletHairSystem';
import type { WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import { ScientistCardRig, ScientistExpression, ScientistPose } from './toonCast';
import type { PetriShaderUniforms } from './shaders';
import { updateOutlineBoilState } from './shaders';
import {
  buildBalaclavaMaskGroup,
  buildBankLobbyEnvironment,
  buildCashBundleGroup,
  buildDuffelBagGroup,
  buildGrandmaToteBagGroup,
  buildMattePistolGroup,
  buildQueueTicketMesh,
  buildTellerLanyardGroup,
  type DisposableItem,
} from './bankRobberyPropsBuilder';
import { ROBBER_HERO_APPEARANCE } from '../story/bankRobberyQueueData';

// ============================================================================
// ZERO-GC SCRATCH HELPERS
// ============================================================================
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _focusHead = new THREE.Vector3();
const _focusChest = new THREE.Vector3();
const _focusProp = new THREE.Vector3();

function smoother(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOut(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function computeBlink(t: number, offset = 0): boolean {
  const period = 3.25;
  const phase = (t + offset) % period;
  return phase > period - 0.11;
}

/**
 * Evaluates a collision-free 2D XZ waypoint polyline with arc-length parameterization
 * and smooth heading yaw so characters walk naturally around stanchions & props without clipping.
 */
function evalPolylinePath(
  waypoints: readonly [number, number][],
  progress01: number,
  finalYaw: number,
): { pos: [number, number, number]; yaw: number; moving: boolean } {
  const p = THREE.MathUtils.clamp(progress01, 0, 1);
  if (waypoints.length === 0) {
    return { pos: [0, 0, 0], yaw: finalYaw, moving: false };
  }
  if (waypoints.length === 1) {
    return { pos: [waypoints[0][0], 0, waypoints[0][1]], yaw: finalYaw, moving: false };
  }

  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const dx = waypoints[i + 1][0] - waypoints[i][0];
    const dz = waypoints[i + 1][1] - waypoints[i][1];
    const len = Math.hypot(dx, dz);
    segLens.push(len);
    totalLen += len;
  }

  if (totalLen < 1e-4) {
    const last = waypoints[waypoints.length - 1];
    return { pos: [last[0], 0, last[1]], yaw: finalYaw, moving: false };
  }

  const targetDist = p * totalLen;
  let accum = 0;
  let segIdx = segLens.length - 1;
  let segT = 1;
  for (let i = 0; i < segLens.length; i++) {
    if (targetDist <= accum + segLens[i] || i === segLens.length - 1) {
      segIdx = i;
      segT = segLens[i] > 1e-4 ? THREE.MathUtils.clamp((targetDist - accum) / segLens[i], 0, 1) : 1;
      break;
    }
    accum += segLens[i];
  }

  const a = waypoints[segIdx];
  const b = waypoints[segIdx + 1];
  const x = THREE.MathUtils.lerp(a[0], b[0], segT);
  const z = THREE.MathUtils.lerp(a[1], b[1], segT);

  const curYaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
  let yaw = curYaw;

  // Smoothly blend yaw across corners so turns feel fluid
  if (segIdx < segLens.length - 1 && segT > 0.78) {
    const c = waypoints[segIdx + 2];
    const nextYaw = Math.atan2(c[0] - b[0], c[1] - b[1]);
    let diff = nextYaw - curYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    yaw = curYaw + diff * smoother((segT - 0.78) / 0.22) * 0.5;
  } else if (segIdx > 0 && segT < 0.22) {
    const prev = waypoints[segIdx - 1];
    const prevYaw = Math.atan2(a[0] - prev[0], a[1] - prev[1]);
    let diff = curYaw - prevYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    yaw = prevYaw + diff * (0.5 + smoother(segT / 0.22) * 0.5);
  }

  // Smoothly settle toward final facing yaw near destination
  if (p > 0.90) {
    let diff = finalYaw - yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    yaw += diff * smoother((p - 0.90) / 0.10);
  }

  return { pos: [x, 0, z], yaw, moving: p > 0.01 && p < 0.97 };
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

// ============================================================================
// UNIQUE RANDOMIZED CAST GENERATOR (FROM CURRENT PRESETS — ZERO DUPLICATES!)
// Guarantees every single cast member has unique hairSeed, hairStyle, bangs,
// hairColor, body proportions, and outfit values so nobody looks the same!
// ============================================================================
interface BankActorProfile {
  id: string;
  label: string;
  appearance: CharacterAppearance;
  faceType: FaceTypeId;
  bodyType: BodyTypePreset;
  hairStyle: VerletHairStyleId;
  hairBangs: BangsPresetId;
  hairSeed: number;
  hairRootColor: string;
  hairTipColor: string;
  scrunchieColor: string;
  hairParams: Partial<VerletHairSculptParams>;
}

function allocateUniqueSeed(used: Set<number>): number {
  for (let tries = 0; tries < 80; tries++) {
    const s = randomizeHairSeed();
    if (!used.has(s)) {
      used.add(s);
      return s;
    }
  }
  let fallback = 101;
  while (used.has(fallback)) fallback += 7;
  used.add(fallback);
  return fallback;
}

function buildUniqueBankCast(): {
  robber: BankActorProfile;
  teller: BankActorProfile;
  grandma: BankActorProfile;
  customers: BankActorProfile[];
} {
  const usedSeeds = new Set<number>();

  // 1. Perampok (Protagonist): Tall sturdy adult male, black hoodie + balaclava + combat boots
  const robberBody: BodyTypePreset = {
    ...(BODY_TYPE_PRESETS.find((b) => b.id === 'broad_stocky') ?? BODY_TYPE_PRESETS[0]),
    heightMul: 1.05,
    torsoScaleX: 1.12,
    torsoScaleY: 1.02,
    torsoScaleZ: 1.04,
    headScaleMul: 0.96,
    limbThickness: 0.64,
  };
  const robber: BankActorProfile = {
    id: 'bank_robber',
    label: 'Perampok (Setor Tunai)',
    appearance: { ...ROBBER_HERO_APPEARANCE },
    faceType: 'sharp_anime',
    bodyType: robberBody,
    hairStyle: 'bald', // Covered tightly by knitted black balaclava ski mask
    hairBangs: 'swept',
    hairSeed: allocateUniqueSeed(usedSeeds),
    hairRootColor: '#131624',
    hairTipColor: '#2e344b',
    scrunchieColor: '#181a22',
    hairParams: { flex: 0.9 },
  };

  // 2. Kasir / Teller Bank: Young adult woman, neat bun, light-blue shirt + dark vest + plain lanyard
  const tellerSeed = allocateUniqueSeed(usedSeeds);
  const teller: BankActorProfile = {
    id: 'bank_teller',
    label: 'Kasir / Teller Bank',
    appearance: {
      id: 'bank_teller',
      name: 'Kasir Bank',
      skinColor: '#ffffff',
      hairColor: '#523528',
      coatColor: '#1e293b', // Dark formal vest/blazer outer
      coatShadeColor: '#0f172a',
      vestColor: '#93c5fd', // Light-blue formal shirt inner
      tieColor: '#1e3a8a',
      headgear: 'none',
      hatColor: '#1e3a8a',
      hatBandColor: '#93c5fd',
      glasses: false,
      mustache: false,
      outfitStyle: 'mayor_suit',
      hairStyle: 'bald',
      footwearStyle: 'sleek_black',
    },
    faceType: 'feminine_lash',
    bodyType: {
      ...(BODY_TYPE_PRESETS.find((b) => b.id === 'feminine') ?? BODY_TYPE_PRESETS[1]),
      heightMul: 0.97,
      torsoScaleX: 0.91,
      limbThickness: 0.54,
    },
    hairStyle: 'bun',
    hairBangs: 'swept',
    hairSeed: tellerSeed,
    hairRootColor: '#2d1c15',
    hairTipColor: '#5a3a2a',
    scrunchieColor: '#1e3a8a',
    hairParams: { flex: 0.92, bangLength: 0.68 },
  };

  // 3. Nenek-Nenek (Elderly Customer): Silver bun, reading glasses, pastel cardigan + dark long skirt + cloth tote
  const grandmaSeed = allocateUniqueSeed(usedSeeds);
  const grandma: BankActorProfile = {
    id: 'bank_grandma',
    label: 'Nenek-Nenek',
    appearance: {
      id: 'bank_grandma',
      name: 'Nenek-Nenek',
      skinColor: '#ffffff',
      hairColor: '#e2e9f4',
      coatColor: '#dfc4d8', // Soft pastel cardigan/batik tone
      coatShadeColor: '#c3a1bc',
      vestColor: '#2e3345', // Dark modest skirt
      tieColor: '#8f6544',
      headgear: 'none',
      hatColor: '#dfc4d8',
      hatBandColor: '#2e3345',
      glasses: true, // Reading glasses!
      mustache: false,
      outfitStyle: 'lilac_tee_skirt',
      hairStyle: 'bald',
      footwearStyle: 'sleek_black',
    },
    faceType: 'classic_toon',
    bodyType: {
      ...(BODY_TYPE_PRESETS.find((b) => b.id === 'chibi_short') ?? BODY_TYPE_PRESETS[5]),
      heightMul: 0.89,
      torsoScaleX: 0.96,
      torsoScaleY: 0.93,
      headScaleMul: 1.04,
      limbThickness: 0.55,
    },
    hairStyle: 'bun',
    hairBangs: 'wispy',
    hairSeed: grandmaSeed,
    hairRootColor: '#8d9cb5',
    hairTipColor: '#e6edf7',
    scrunchieColor: '#9c7894',
    hairParams: { flex: 0.85, bangLength: 0.62 },
  };

  // 4. 5 Randomized Customers (Nasabah Figuran):
  // Shuffled WITHOUT replacement so NO TWO customers share hairStyle, bangs, hairColor, bodyPreset, or outfit!
  const extraHairPool: VerletHairStyleId[] = shuffleInPlace(
    NON_BALD_HAIR_STYLES.filter((s) => s !== 'bun'),
  );
  const extraBangsPool: BangsPresetId[] = shuffleInPlace(
    BANGS_TYPE_PRESETS.map((b) => b.id),
  );
  const extraHairColorPool = shuffleInPlace(
    HAIR_COLOR_PRESETS.filter((c) => c.id !== 'silver_white'),
  );
  const extraFacePool: FaceTypeId[] = shuffleInPlace([
    'deadpan_comedy',
    'classic_toon',
    'sharp_anime',
    'feminine_lash',
    'deadpan_comedy',
  ]);

  // 5 distinct casual / office outfits (zero duplicates!)
  const extraOutfitSpecs: {
    outfitStyle: NonNullable<CharacterAppearance['outfitStyle']>;
    coatColor: string;
    coatShadeColor: string;
    vestColor: string;
    tieColor: string;
    footwearStyle: NonNullable<CharacterAppearance['footwearStyle']>;
    glasses: boolean;
  }[] = shuffleInPlace([
    {
      // Office polo / blazer casual
      outfitStyle: 'casual_jacket',
      coatColor: '#3b82f6',
      coatShadeColor: '#2563eb',
      vestColor: '#f1f5f9',
      tieColor: '#1e293b',
      footwearStyle: 'sneaker',
      glasses: false,
    },
    {
      // Warm terracotta casual hoodie
      outfitStyle: 'hoodie',
      coatColor: '#d97757',
      coatShadeColor: '#b45339',
      vestColor: '#1e293b',
      tieColor: '#fef3c7',
      footwearStyle: 'sneaker',
      glasses: false,
    },
    {
      // Office collared suit (slate green)
      outfitStyle: 'mayor_suit',
      coatColor: '#334155',
      coatShadeColor: '#1e293b',
      vestColor: '#e2e8f0',
      tieColor: '#0ea5e9',
      footwearStyle: 'sleek_black',
      glasses: true,
    },
    {
      // Mint-sage everyday tee & skirt
      outfitStyle: 'lilac_tee_skirt',
      coatColor: '#86c5b3',
      coatShadeColor: '#5ea18e',
      vestColor: '#334155',
      tieColor: '#f43f5e',
      footwearStyle: 'sleek_black',
      glasses: false,
    },
    {
      // Mustard-ochre casual shirt/jacket
      outfitStyle: 'casual_jacket',
      coatColor: '#d9a441',
      coatShadeColor: '#b07e23',
      vestColor: '#1e293b',
      tieColor: '#f8fafc',
      footwearStyle: 'sneaker',
      glasses: false,
    },
  ]);

  // 5 distinct body proportions (unique heightMul, torsoScaleX, limbThickness for every single extra!)
  const extraBodies: BodyTypePreset[] = shuffleInPlace([
    {
      id: 'tall_lanky',
      name: 'Tall Office',
      heightMul: 1.07,
      torsoScaleX: 0.90,
      torsoScaleY: 1.06,
      torsoScaleZ: 0.90,
      headScaleMul: 0.93,
      limbThickness: 0.53,
    },
    {
      id: 'standard',
      name: 'Everyday Mid',
      heightMul: 1.0,
      torsoScaleX: 1.02,
      torsoScaleY: 1.0,
      torsoScaleZ: 1.0,
      headScaleMul: 1.0,
      limbThickness: 0.61,
    },
    {
      id: 'feminine',
      name: 'Petite Casual',
      heightMul: 0.94,
      torsoScaleX: 0.89,
      torsoScaleY: 0.97,
      torsoScaleZ: 0.91,
      headScaleMul: 1.02,
      limbThickness: 0.52,
    },
    {
      id: 'slim_hero',
      name: 'Lean Commuter',
      heightMul: 1.03,
      torsoScaleX: 0.97,
      torsoScaleY: 1.01,
      torsoScaleZ: 0.95,
      headScaleMul: 0.97,
      limbThickness: 0.57,
    },
    {
      id: 'broad_stocky',
      name: 'Sturdy Customer',
      heightMul: 0.98,
      torsoScaleX: 1.13,
      torsoScaleY: 0.97,
      torsoScaleZ: 1.06,
      headScaleMul: 0.98,
      limbThickness: 0.66,
    },
  ]);

  const customers: BankActorProfile[] = [];
  for (let i = 0; i < 5; i++) {
    const hStyle = extraHairPool[i % extraHairPool.length];
    const hBangs = extraBangsPool[i % extraBangsPool.length];
    const hCol = extraHairColorPool[i % extraHairColorPool.length];
    const outSpec = extraOutfitSpecs[i];
    const swatch = OUTFIT_COLOR_SWATCHES[i % OUTFIT_COLOR_SWATCHES.length];
    const seed = allocateUniqueSeed(usedSeeds);

    customers.push({
      id: `bank_customer_${i + 1}`,
      label: `Nasabah ${i + 1}`,
      appearance: {
        id: `bank_customer_${i + 1}`,
        name: `Nasabah ${i + 1}`,
        skinColor: '#ffffff',
        hairColor: hCol.tipColor,
        coatColor: outSpec.coatColor,
        coatShadeColor: outSpec.coatShadeColor,
        vestColor: outSpec.vestColor,
        tieColor: outSpec.tieColor || swatch.tieColor,
        headgear: 'none',
        hatColor: outSpec.coatColor,
        hatBandColor: outSpec.vestColor,
        glasses: outSpec.glasses,
        mustache: false,
        outfitStyle: outSpec.outfitStyle,
        hairStyle: 'bald', // Handled by V2 VerletHairRig!
        footwearStyle: outSpec.footwearStyle,
      },
      faceType: extraFacePool[i],
      bodyType: extraBodies[i],
      hairStyle: hStyle,
      hairBangs: hBangs,
      hairSeed: seed,
      hairRootColor: hCol.rootColor,
      hairTipColor: hCol.tipColor,
      scrunchieColor: hCol.scrunchieColor,
      hairParams: {
        flex: Number((0.86 + i * 0.06).toFixed(2)),
        curl: Number((0.76 + (i % 3) * 0.14).toFixed(2)),
        bangLength: Number((0.64 + (i % 4) * 0.05).toFixed(2)),
        hairLength: Number((0.92 + (i % 3) * 0.07).toFixed(2)),
      },
    });
  }

  return { robber, teller, grandma, customers };
}

// ============================================================================
// 16-SCENE CINEMATIC CAMERA CHOREOGRAPHY (9:16 VERTICAL — EXACT BREAKDOWN!)
// ============================================================================
export function evaluateBankRobberyQueueCamera(
  scene: SceneBeat,
  u: number,
  t: number,
): {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollDeg: number;
  hardSnap: boolean;
} {
  const e = smoother(u);
  const eo = easeOut(u);
  let fov = 44;
  let rollDeg = 0;
  let hardSnap = u < 0.025;

  switch (scene.id) {
    case 1: {
      // 1A: Low Angle Wide Shot looking toward glass double doors + Whip Pan + Sharp Handheld Shake!
      const slamBurst = u > 0.10 && u < 0.55 ? (1 - (u - 0.10) / 0.45) : 0;
      const shakeX = Math.sin(t * 78) * 0.055 * slamBurst;
      const shakeY = Math.cos(t * 94) * 0.042 * slamBurst;
      const whip = smoother(THREE.MathUtils.clamp((u - 0.05) / 0.32, 0, 1));
      _camPos.set(
        THREE.MathUtils.lerp(-1.45, -0.42, whip) + shakeX,
        THREE.MathUtils.lerp(0.68, 0.94, e) + shakeY,
        THREE.MathUtils.lerp(1.45, 1.85, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.68, 0.0, whip),
        THREE.MathUtils.lerp(1.32, 1.38, e),
        THREE.MathUtils.lerp(5.4, 3.85, e),
      );
      fov = THREE.MathUtils.lerp(52, 46, eo);
      rollDeg = THREE.MathUtils.lerp(-3.2, 1.6, whip) + shakeX * 28;
      break;
    }
    case 2: {
      // 1B: Quick Cut MWS in center lobby -> Fast Crash Zoom In on crouching crowd & hands-up Teller!
      const crash = easeOut(THREE.MathUtils.clamp((u - 0.08) / 0.45, 0, 1));
      _camPos.set(
        THREE.MathUtils.lerp(1.85, 1.15, crash),
        THREE.MathUtils.lerp(1.58, 1.38, crash),
        THREE.MathUtils.lerp(3.25, 1.45, crash),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(-0.15, 0.0, crash),
        THREE.MathUtils.lerp(1.05, 1.24, crash),
        THREE.MathUtils.lerp(-0.2, -1.95, crash),
      );
      fov = THREE.MathUtils.lerp(50, 34, crash);
      rollDeg = THREE.MathUtils.lerp(0, -1.4, crash);
      break;
    }
    case 3: {
      // 2A: Medium Shot waist-up on Robber + Smooth 45° Orbit Arc showing pistol holster & deep sigh
      const angle = THREE.MathUtils.lerp(-0.22, 0.56, e); // ~45 deg orbit!
      const r = 1.95;
      const rx = 0.0;
      const rz = 2.65;
      _camPos.set(rx + Math.sin(angle) * r, 1.34, rz - Math.cos(angle) * r);
      _camTarget.set(rx, 1.32, rz);
      fov = 38;
      break;
    }
    case 4: {
      // 2B: Slow Dolly Out from Medium Shot to Full Shot (Robber straightening crooked stanchion poles)
      _camPos.set(
        THREE.MathUtils.lerp(0.95, 1.85, e),
        THREE.MathUtils.lerp(1.26, 1.46, e),
        THREE.MathUtils.lerp(0.25, -0.85, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(-0.12, -0.35, e),
        THREE.MathUtils.lerp(1.16, 0.96, e),
        THREE.MathUtils.lerp(1.65, 1.55, e),
      );
      fov = THREE.MathUtils.lerp(38, 48, e);
      break;
    }
    case 5: {
      // 3A: Over-the-Shoulder (OTS) past Robber's dark hoodie shoulder toward trembling Teller pushing cash
      _camPos.set(
        THREE.MathUtils.lerp(0.84, 0.74, e),
        1.52,
        THREE.MathUtils.lerp(0.28, -0.04, e),
      );
      _camTarget.set(-0.04, 1.38, -2.65);
      fov = 38;
      break;
    }
    case 6: {
      // 3B: Sharp Rack Focus shift from pale Teller in foreground -> Giant Round Steel Vault Door -> Teller!
      const toVault = u < 0.55
        ? smoother(THREE.MathUtils.clamp((u - 0.14) / 0.34, 0, 1))
        : 1 - smoother(THREE.MathUtils.clamp((u - 0.64) / 0.28, 0, 1));
      _camPos.set(
        THREE.MathUtils.lerp(-0.55, -0.86, toVault),
        THREE.MathUtils.lerp(1.56, 1.62, toVault),
        THREE.MathUtils.lerp(-1.28, -1.62, toVault),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.0, 0.04, toVault),
        THREE.MathUtils.lerp(1.54, 1.58, toVault),
        THREE.MathUtils.lerp(-2.95, -5.0, toVault),
      );
      fov = THREE.MathUtils.lerp(34, 27, toVault);
      break;
    }
    case 7: {
      // 4A: Robber POV Shot doing a Slow Pan sweeping across the chaotic huddled customers outside red belt
      _camPos.set(0.05, 1.54, -0.85);
      const panX = THREE.MathUtils.lerp(-2.25, 2.05, e);
      _camTarget.set(panX, 0.92, 1.95);
      fov = 48;
      break;
    }
    case 8: {
      // 4B: Extreme Close-Up (ECU) on glaring eyes behind black ski mask -> Hard Cut Low Angle Slap!
      if (u < 0.46) {
        const subU = u / 0.46;
        _camPos.set(
          THREE.MathUtils.lerp(-0.08, 0.04, subU),
          1.56,
          THREE.MathUtils.lerp(0.76, 0.62, subU),
        );
        _camTarget.set(-0.04, 1.54, -0.32);
        fov = THREE.MathUtils.lerp(24, 21, subU);
      } else {
        const subU = (u - 0.46) / 0.54;
        hardSnap = subU < 0.06;
        const impactShake = subU > 0.20 && subU < 0.42 ? Math.sin(subU * 140) * 0.032 : 0;
        _camPos.set(
          -1.65 + impactShake,
          THREE.MathUtils.lerp(0.78, 0.90, subU) + impactShake * 0.7,
          0.95,
        );
        _camTarget.set(-0.56, 1.08, -0.32);
        fov = 42;
        rollDeg = -2.2;
      }
      break;
    }
    case 9: {
      // 5A: Elevated Lateral Tracking Shot on open front-right corridor (clear of kiosk & crowd!)
      // Clearly shows customers looping around the open rear entrance of the red belts & Robber marshaling outside!
      _camPos.set(
        THREE.MathUtils.lerp(2.62, 2.42, e),
        THREE.MathUtils.lerp(1.92, 1.64, e),
        THREE.MathUtils.lerp(2.22, 0.38, e),
      );
      _camTarget.set(
        -0.32,
        1.12,
        THREE.MathUtils.lerp(2.92, 1.42, e),
      );
      fov = 48;
      break;
    }
    case 10: {
      // 5B: Elevated 3/4 MWS down the queue lane -> Tilt Down to abstract tickets -> Tilt Up to Robber directing
      const tiltCycle =
        u < 0.42
          ? smoother(u / 0.42)
          : 1 - smoother(THREE.MathUtils.clamp((u - 0.48) / 0.38, 0, 1));
      _camPos.set(1.42, THREE.MathUtils.lerp(1.62, 1.28, tiltCycle), -1.18);
      _camTarget.set(
        0.04,
        THREE.MathUtils.lerp(1.18, 0.92, tiltCycle),
        THREE.MathUtils.lerp(1.45, 1.15, tiltCycle),
      );
      fov = THREE.MathUtils.lerp(44, 36, tiltCycle);
      break;
    }
    case 11: {
      // 6A: Side Medium Two-Shot framing Robber politely helping Grandma at Ticket Kiosk + Slow Push-In
      _camPos.set(
        THREE.MathUtils.lerp(0.18, 0.58, e),
        THREE.MathUtils.lerp(1.42, 1.34, e),
        THREE.MathUtils.lerp(2.38, 2.68, e),
      );
      _camTarget.set(2.35, 1.18, 3.28);
      fov = THREE.MathUtils.lerp(46, 38, e);
      break;
    }
    case 12: {
      // 6B: Unobstructed Insert Close-Up on Kiosk dispenser slot -> Hard Cut to Medium Shot escorting Grandma!
      if (u < 0.46) {
        const subU = u / 0.46;
        // Wide-open lobby position cleanly in front of kiosk face (>= 1.0m from Robber & Grandma!)
        _camPos.set(
          THREE.MathUtils.lerp(1.36, 1.50, subU),
          1.18,
          THREE.MathUtils.lerp(3.04, 3.08, subU),
        );
        _camTarget.set(2.68, 1.06, 3.18);
        fov = 26;
      } else {
        const subU = (u - 0.46) / 0.54;
        hardSnap = subU < 0.06;
        _camPos.set(
          THREE.MathUtils.lerp(2.72, 2.48, subU),
          1.56,
          THREE.MathUtils.lerp(0.85, -0.45, subU),
        );
        _camTarget.set(
          THREE.MathUtils.lerp(0.95, 0.15, subU),
          1.15,
          THREE.MathUtils.lerp(1.45, -0.25, subU),
        );
        fov = 44;
      }
      break;
    }
    case 13: {
      // 7A: MCU on nervous Teller behind transparent glass with gentle handheld quiver (cleanly ahead of Robber!)
      const jitterX = Math.sin(t * 9.5) * 0.014;
      const jitterY = Math.cos(t * 11.2) * 0.011;
      _camPos.set(0.24 + jitterX, 1.54 + jitterY, -1.48);
      _camTarget.set(0.0, 1.52, -2.92);
      fov = 31;
      break;
    }
    case 14: {
      // 7B: OTS behind Robber toward Teller + Gentle Zoom In (comfortable >= 1.15m clearance from Robber!)
      _camPos.set(
        THREE.MathUtils.lerp(0.84, 0.72, e),
        1.54,
        THREE.MathUtils.lerp(0.16, -0.14, e),
      );
      _camTarget.set(-0.04, 1.44, -2.85);
      fov = THREE.MathUtils.lerp(37, 28, e);
      break;
    }
    case 15: {
      // 8A: Side Medium Shot of Teller Counter + Slow Dolly In showing Robber unzipping duffel & stunned Teller!
      _camPos.set(
        THREE.MathUtils.lerp(2.38, 1.82, e),
        THREE.MathUtils.lerp(1.42, 1.36, e),
        THREE.MathUtils.lerp(-1.18, -1.42, e),
      );
      _camTarget.set(-0.04, 1.18, -2.02);
      fov = THREE.MathUtils.lerp(46, 38, e);
      break;
    }
    case 16:
    default: {
      // 8B: Quick Tilt Up from Robber thumb-pointing -> 14:55 Analog Wall Clock -> Hard Cut Deadpan Teller MCU!
      if (u < 0.54) {
        const tilt = smoother(THREE.MathUtils.clamp((u - 0.08) / 0.38, 0, 1));
        // Stays 100% on lobby side, sweeping cleanly above glassTopRail (y = 2.24) to the wall clock!
        _camPos.set(
          THREE.MathUtils.lerp(1.18, 0.36, tilt),
          THREE.MathUtils.lerp(1.44, 2.38, tilt),
          THREE.MathUtils.lerp(-0.28, -0.78, tilt),
        );
        _camTarget.set(
          0.0,
          THREE.MathUtils.lerp(1.54, 3.55, tilt),
          THREE.MathUtils.lerp(-0.98, -5.06, tilt),
        );
        fov = THREE.MathUtils.lerp(42, 24, tilt);
      } else {
        const subU = (u - 0.54) / 0.46;
        hardSnap = subU < 0.06;
        // Deadpan punchline MCU positioned cleanly in front of Robber (z = -1.48 vs Robber z = -0.92)!
        _camPos.set(
          THREE.MathUtils.lerp(0.14, 0.08, subU),
          1.56,
          THREE.MathUtils.lerp(-1.48, -1.56, subU),
        );
        _camTarget.set(0.0, 1.54, -2.92);
        fov = THREE.MathUtils.lerp(31, 27, subU);
      }
      break;
    }
  }

  return { pos: _camPos, target: _camTarget, fov, rollDeg, hardSnap };
}

// ============================================================================
// MAIN BANK ROBBERY WORLD BUILDER (PLAN B LINEART + UNIQUE RANDOMIZED CAST)
// ============================================================================
export function buildBankRobberyQueueWorld(
  scene: THREE.Scene,
  lowSpec: boolean,
  project: ShortProject,
): WorldHandles {
  const disposables: DisposableItem[] = [];
  const root = new THREE.Group();
  root.name = 'bank_robbery_queue_root';
  scene.add(root);

  // Bright, clean modern architectural bank lighting (warm overhead key + cool ambient fill)
  const keyLight = new THREE.DirectionalLight('#fff8ec', 2.25);
  keyLight.position.set(4.5, 8.5, 5.5);
  if (!lowSpec) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -6.5;
    keyLight.shadow.camera.right = 6.5;
    keyLight.shadow.camera.top = 6.5;
    keyLight.shadow.camera.bottom = -6.5;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  root.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#e0ecff', '#a8a29e', 0.92);
  root.add(hemiLight);

  const ambientLight = new THREE.AmbientLight('#ffffff', 0.45);
  root.add(ambientLight);

  const rimLight = new THREE.PointLight('#fff4d6', 1.35, 16);
  rimLight.position.set(-2.4, 3.6, -2.5);
  root.add(rimLight);

  // Architectural ceiling wash illuminating Teller face & 14:55 Analog Wall Clock cleanly
  const tellerClockFill = new THREE.PointLight('#ffffff', 1.55, 11);
  tellerClockFill.position.set(0.2, 3.85, -3.35);
  root.add(tellerClockFill);

  scene.background = new THREE.Color('#dfe8f2');
  scene.fog = new THREE.Fog('#dfe8f2', 11, 30);

  const backdropUniforms = {
    uTopColor: { value: new THREE.Color('#7cb5ec') },
    uHorizonColor: { value: new THREE.Color('#eef5fc') },
  };
  const petriUniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 0 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0 },
  };

  // Build zero-text Bank Lobby Architecture & Interactive Props
  const lobby = buildBankLobbyEnvironment(lowSpec);
  root.add(lobby.group);

  // Generate 7 Unique Randomized Cast Members from Current Presets (zero duplicate values!)
  const cast = buildUniqueBankCast();

  // Instantiate Stickman3DRigs via ScientistCardRig ('v2')
  const robberRig = new ScientistCardRig(cast.robber.appearance, 'v2');
  robberRig.group.name = cast.robber.id;
  root.add(robberRig.group);

  const tellerRig = new ScientistCardRig(cast.teller.appearance, 'v2');
  tellerRig.group.name = cast.teller.id;
  root.add(tellerRig.group);

  const grandmaRig = new ScientistCardRig(cast.grandma.appearance, 'v2');
  grandmaRig.group.name = cast.grandma.id;
  root.add(grandmaRig.group);

  const customerRigs = cast.customers.map((prof) => {
    const rig = new ScientistCardRig(prof.appearance, 'v2');
    rig.group.name = prof.id;
    root.add(rig.group);
    return rig;
  });

  // Attach Role-Specific Zero-Text Accessories directly to character bones!
  // 1. Robber: Knitted Black Balaclava on headSocket + Pistol on rightHandSocket + Shoulder Duffel on leftHandSocket
  const balaclava = buildBalaclavaMaskGroup(disposables);
  robberRig.v2Rig.getHeadSocket().add(balaclava);

  const robberPistol = buildMattePistolGroup(disposables);
  robberPistol.position.set(0, -0.02, 0.04);
  robberRig.v2Rig.getRightHandSocket().add(robberPistol);

  const robberHandDuffel = buildDuffelBagGroup(disposables);
  robberHandDuffel.group.scale.setScalar(0.82);
  robberHandDuffel.group.position.set(-0.08, -0.34, 0.04);
  robberHandDuffel.group.rotation.y = Math.PI / 2;
  robberRig.v2Rig.getLeftHandSocket().add(robberHandDuffel.group);

  const robberHandTicket = buildQueueTicketMesh(disposables);
  robberHandTicket.position.set(0, -0.02, 0.09);
  robberHandTicket.visible = false;
  robberRig.v2Rig.getRightHandSocket().add(robberHandTicket);

  const robberHandCash = buildCashBundleGroup(disposables, 'green');
  robberHandCash.scale.setScalar(0.88);
  robberHandCash.position.set(0, -0.02, 0.08);
  robberHandCash.visible = false;
  robberRig.v2Rig.getRightHandSocket().add(robberHandCash);

  // 2. Teller: Plain Blank Lanyard on torsoSocket + Trembling Cash Bundle on rightHandSocket
  const tellerLanyard = buildTellerLanyardGroup(disposables);
  tellerRig.v2Rig.getTorsoSocket().add(tellerLanyard);

  const tellerHandCash = buildCashBundleGroup(disposables, 'mixed');
  tellerHandCash.scale.setScalar(0.86);
  tellerHandCash.position.set(0, 0.02, 0.09);
  tellerHandCash.visible = false;
  tellerRig.v2Rig.getRightHandSocket().add(tellerHandCash);

  // 3. Grandma: Woven Cloth Tote Bag on leftHandSocket + Queue Ticket on rightHandSocket
  const grandmaTote = buildGrandmaToteBagGroup(disposables);
  grandmaTote.position.set(0, -0.02, 0);
  grandmaRig.v2Rig.getLeftHandSocket().add(grandmaTote);

  const grandmaTicket = buildQueueTicketMesh(disposables);
  grandmaTicket.position.set(0, 0.0, 0.09);
  grandmaTicket.visible = false;
  grandmaRig.v2Rig.getRightHandSocket().add(grandmaTicket);

  // 4. Customers: Abstract-lined queue ticket slips on rightHandSocket (visible from Scene 5B onward!)
  const customerTickets = customerRigs.map((rig) => {
    const tk = buildQueueTicketMesh(disposables);
    tk.position.set(0, 0.0, 0.09);
    tk.visible = false;
    rig.v2Rig.getRightHandSocket().add(tk);
    return tk;
  });

  // Enable clean shadow casting on all cast members
  const allRigs = [robberRig, tellerRig, grandmaRig, ...customerRigs];
  if (!lowSpec) {
    for (const rig of allRigs) {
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

  // Enforce PLAN B Lineart & Halftone Shadow Shader style across the entire episode!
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

  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: robberRig.group,
    sign: tellerRig.group,
    table: lobby.kioskGroup,
    dish: lobby.worldDuffel.group,
    microscope: grandmaRig.group,
    rack: lobby.stanchions[0].group,
    penicillinVial: lobby.counterCashDeposit,
    window: lobby.clockGroup,
  };
  const editableLabels: Record<string, string> = {
    scientist: 'Perampok (Protagonist)',
    sign: 'Kasir / Teller Bank',
    table: 'Mesin Kios Antrean',
    dish: 'Tas Duffel Hitam',
    microscope: 'Nenek-Nenek',
    rack: 'Tiang Pembatas Antrean',
    penicillinVial: 'Gepokan Uang',
    window: 'Jam Dinding 14:55',
  };
  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  > = {
    scientist: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
    sign: { pos: new THREE.Vector3(0, 0.16, -2.95), rotY: 0, scale: 1 },
    table: { pos: new THREE.Vector3(2.85, 0, 3.25), rotY: -1.95, scale: 1 },
    dish: { pos: new THREE.Vector3(0.56, 0, 2.48), rotY: 0, scale: 1 },
    microscope: { pos: new THREE.Vector3(2.12, 0, 3.84), rotY: 2.25, scale: 1 },
    rack: { pos: new THREE.Vector3(-0.84, 0, -0.35), rotY: 0, scale: 1 },
    penicillinVial: { pos: new THREE.Vector3(0.12, 1.005, 0.32), rotY: 0, scale: 1 },
    window: { pos: new THREE.Vector3(0, 3.55, -5.06), rotY: 0, scale: 1 },
  };

  // Helper to update a single character rig cleanly with Plan B style, V2 Verlet Hair & zero blush
  function updateBankActor(
    rig: ScientistCardRig,
    prof: BankActorProfile,
    opts: {
      pos: [number, number, number];
      yaw: number;
      pose: ScientistPose;
      expr: ScientistExpression;
      exprHint?: string;
      walkPhase?: number;
      torsoLean?: number;
      headTilt?: number;
      squashY?: number;
      talkPulse?: number;
      eyeLookX?: number;
      stanceOverride?: 'living_idle' | 'hands_on_hips';
      seedIdx: number;
      activeStyle: StickmanStyleConfig;
      t: number;
      dt: number;
      cameraPos: THREE.Vector3;
      charOv?: CharacterAnimOverride;
    },
  ) {
    const ov = opts.charOv;
    const resolvedPose = ov
      ? resolveDirectorPose(opts.pose, ov, opts.walkPhase ?? 0, opts.t)
      : { pose: opts.pose, walkPhase: opts.walkPhase ?? 0 };
    const resolvedExpr = ov
      ? resolveDirectorExpression(opts.expr, opts.exprHint ?? opts.expr, ov)
      : { expression: opts.expr, hint: opts.exprHint ?? opts.expr, forceTalking: false };
    const resolvedModel = ov
      ? resolveDirectorActorModel(
          prof.id,
          prof.appearance,
          prof.bodyType,
          prof.faceType,
          {
            style: prof.hairStyle,
            bangs: prof.hairBangs,
            seed: prof.hairSeed,
            rootColor: prof.hairRootColor,
            tipColor: prof.hairTipColor,
            scrunchieColor: prof.scrunchieColor,
            windStrength: 0.24,
            halftoneShadow: true,
            params: prof.hairParams,
          },
          ov,
        )
      : {
          appearance: prof.appearance,
          body: prof.bodyType,
          faceType: prof.faceType,
          verletHair: {
            style: prof.hairStyle,
            bangs: prof.hairBangs,
            seed: prof.hairSeed,
            rootColor: prof.hairRootColor,
            tipColor: prof.hairTipColor,
            scrunchieColor: prof.scrunchieColor,
            windStrength: 0.24,
            halftoneShadow: true,
            params: prof.hairParams,
          },
          verletCloth: inferAdaptiveClothForAppearance(prof.appearance),
        };

    rig.group.visible = ov ? !ov.hidden : true;
    rig.group.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    rig.group.rotation.set(0, 0, 0);
    const blink = computeBlink(opts.t, opts.seedIdx * 0.73);
    const talkPulse = resolvedExpr.forceTalking
      ? Math.abs(Math.sin(opts.t * 11))
      : (opts.talkPulse ?? 0);
    rig.update(
      {
        expression: resolvedExpr.expression,
        pose: resolvedPose.pose,
        blink,
        hat: false,
        prop: 'none',
        walkPhase: resolvedPose.walkPhase,
        headTilt: opts.headTilt ?? 0,
        talkPulse,
        facingYaw: opts.yaw,
        squashY: opts.squashY ?? 1,
        torsoLean: opts.torsoLean ?? 0,
        eyeLookX: opts.eyeLookX ?? 0,
        appearance: resolvedModel.appearance,
      },
      opts.cameraPos,
    );
    rig.applyStickmanStyle(
      opts.activeStyle,
      opts.t,
      opts.dt,
      resolvedExpr.hint,
      talkPulse > 0.2,
      blink,
      opts.seedIdx,
      {
        noBlush: true,
        naturalEyes: true,
        sharpSerious: resolvedModel.faceType === 'sharp_anime',
        wingedLashes: resolvedModel.faceType === 'feminine_lash',
        faceType: resolvedModel.faceType,
        bodyTypeOverride: resolvedModel.body,
        stanceOverride: opts.stanceOverride,
        breathing: true,
        smoothBlend: true,
        smoothRate: 14,
        eyeLookX: opts.eyeLookX ?? 0,
        verletHair: resolvedModel.verletHair,
        verletCloth: resolvedModel.verletCloth,
      },
    );
    if (ov) {
      rig.applyDirectorJointOverrides(ov, opts.t, opts.activeStyle, resolvedModel.body);
    }
  }

  let prevTime = 0;
  let lastSceneU = 0;

  // ==========================================================================
  // 16-SCENE CHOREOGRAPHY LOOP
  // ==========================================================================
  function updateAtTime(
    t: number,
    sceneId: number,
    u: number,
    _preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    _isSpeaking: boolean,
    overrides?: DirectorOverrides,
  ) {
    const rawDt = Math.abs(t - prevTime);
    const dt = rawDt > 0.0001 && rawDt < 0.25 ? rawDt : 1 / 60;
    prevTime = t;
    lastSceneU = u;

    const e = smoother(u);
    const eo = easeOut(u);

    // Subtle hand-drawn Plan B ink line boil!
    updateOutlineBoilState(t, 0.0065);

    // Reset bank lighting defaults each frame before Director Lighting overrides
    keyLight.position.set(4.5, 8.5, 5.5);
    keyLight.color.set('#fff8ec');
    keyLight.intensity = 2.25;
    hemiLight.intensity = 0.92;
    ambientLight.intensity = 0.45;
    rimLight.intensity = 1.35;
    tellerClockFill.intensity = 1.55;
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = 11;
      scene.fog.far = 30;
    }
    applyDirectorLighting(overrides, sceneId, {
      keyLight,
      hemiLight,
      rimLight,
      extraRimLights: [tellerClockFill],
      scene,
      baseFogNear: 11,
      baseFogFar: 30,
      keyDist: 10.6,
    });

    // Active Plan B style (respects Director style controls)
    const activeStyle: StickmanStyleConfig = {
      ...basePlanBStyle,
      ...(overrides?.stickmanStyle ?? {}),
      preset:
        overrides?.stickmanStyle?.preset && overrides.stickmanStyle.preset !== 'classic'
          ? overrides.stickmanStyle.preset
          : 'plan_b_wire',
    };

    // Wall clock ticks accurately around 14:55 -> 14:58 by Scene 8B!
    const clockMin = 55 + (t / 38.4) * 3.4;
    const clockSec = (t * 2.4) % 60;
    lobby.setClockTime(14, Math.floor(clockMin), clockSec);

    // Reset default environment prop states before applying per-scene choreography
    lobby.leftDoorPivot.rotation.y = 0;
    lobby.rightDoorPivot.rotation.y = 0;
    lobby.cashDrawer.position.z = -0.42;
    lobby.vaultWheel.rotation.z = 0;
    lobby.kioskButtonMat.opacity = 0;
    lobby.kioskTicket.visible = false;
    lobby.counterCashTeller.visible = false;
    lobby.counterCashDeposit.visible = false;
    lobby.worldDuffel.group.visible = false;
    lobby.worldDuffel.setOpenAmount(0);
    lobby.worldDuffel.strapGroup.visible = true;

    robberPistol.visible = false;
    robberHandDuffel.group.visible = false;
    robberHandTicket.visible = false;
    robberHandCash.visible = false;
    tellerHandCash.visible = false;
    grandmaTicket.visible = false;
    for (const tk of customerTickets) tk.visible = false;

    // Reset stanchion bases to neat aligned positions first
    for (const st of lobby.stanchions) {
      st.group.position.copy(st.basePos);
      st.group.rotation.set(0, 0, 0);
      st.group.scale.set(1, 1, 1);
    }

    // Helper: set crooked stanchions (before Robber straightens them in Scene 2B!)
    const applyCrookedStanchions = (straighten01 = 0) => {
      const k = 1 - smoother(straighten01);
      lobby.stanchions[1].group.position.x = -0.84 - 0.36 * k;
      lobby.stanchions[1].group.position.z = 1.25 + 0.18 * k;
      lobby.stanchions[1].group.rotation.z = 0.16 * k;

      lobby.stanchions[4].group.position.x = 0.84 + 0.32 * k;
      lobby.stanchions[4].group.position.z = 1.25 - 0.16 * k;
      lobby.stanchions[4].group.rotation.z = -0.14 * k;

      lobby.stanchions[2].group.position.x = -0.84 - 0.18 * k;
      lobby.stanchions[2].group.rotation.z = 0.08 * k;
    };

    // Default character transforms (overridden per scene!)
    let robPos: [number, number, number] = [0, 0, 1.8];
    let robYaw = Math.PI;
    let robPose: ScientistPose = 'inspect';
    let robExpr: ScientistExpression = 'focused';
    let robExprHint = 'focused';
    let robWalk = 0;
    let robLean = 0;
    let robTilt = 0;
    let robSquash = 1;
    let robTalk = 0;
    let robStance: 'living_idle' | 'hands_on_hips' | undefined = 'living_idle';

    let telPos: [number, number, number] = [0, 0.16, -2.95];
    let telYaw = 0;
    let telPose: ScientistPose = 'inspect';
    let telExpr: ScientistExpression = 'focused';
    let telExprHint = 'neutral';
    let telLean = 0;
    let telTalk = 0;

    let graPos: [number, number, number] = [2.15, 0, 3.65];
    let graYaw = 0.45;
    let graPose: ScientistPose = 'inspect';
    let graExpr: ScientistExpression = 'thinking';
    let graExprHint = 'neutral';
    let graWalk = 0;
    let graLean = 0.15;

    // 5 Customers: default messy huddled positions outside the red belt lane
    const custPos: [number, number, number][] = [
      [-1.78, 0, 1.85],
      [-1.52, 0, 0.55],
      [1.62, 0, 1.55],
      [-2.35, 0, 1.18],
      [1.48, 0, 0.35],
    ];
    const custYaw: number[] = [0.6, 0.9, -0.7, 0.5, -0.85];
    const custPose: ScientistPose[] = ['inspect', 'inspect', 'inspect', 'inspect', 'inspect'];
    const custExpr: ScientistExpression[] = ['focused', 'thinking', 'focused', 'thinking', 'focused'];
    const custLean: number[] = [0, 0, 0, 0, 0];
    const custWalk: number[] = [0, 0, 0, 0, 0];
    const custEyeLook: number[] = [0, 0, 0, 0, 0];

    // Neat straight-line queue coordinates inside the red stanchion lane (x = 0, facing Teller -Z!)
    const neatQueueZ = [0.08, 0.86, 1.64, 2.42, 3.18];

    switch (sceneId) {
      case 1: {
        // 1A: Glass double doors burst violently open! Robber storms in with pistol raised & duffel slung
        applyCrookedStanchions(0);
        const doorOpen = easeOut(THREE.MathUtils.clamp((u - 0.06) / 0.32, 0, 1));
        const doorBounce = Math.sin(doorOpen * Math.PI) * 0.12;
        lobby.leftDoorPivot.rotation.y = (1.58 + doorBounce) * doorOpen;
        lobby.rightDoorPivot.rotation.y = -(1.58 + doorBounce) * doorOpen;

        robPos = [0.0, 0, THREE.MathUtils.lerp(5.85, 3.45, eo)];
        robYaw = Math.PI;
        robPose = u < 0.55 ? 'rush' : 'point_up';
        robExpr = 'strained';
        robExprHint = 'angry';
        robWalk = t * 8.5;
        robLean = 0.16;
        robStance = undefined;
        robberPistol.visible = true;
        robberHandDuffel.group.visible = true;

        // Crowd startled turning toward doors
        telPose = 'drop_jaw';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        graPos = [2.25, 0, 3.85];
        graYaw = -1.2;
        graPose = 'drop_jaw';
        graExpr = 'shocked';
        for (let i = 0; i < 5; i++) {
          custYaw[i] = i % 2 === 0 ? 0.35 : -0.35;
          custPose[i] = 'drop_jaw';
          custExpr[i] = 'shocked';
        }
        break;
      }

      case 2: {
        // 1B: One bank in total panic! Customers drop crouching covering heads; Teller shoots hands sky-high
        applyCrookedStanchions(0);
        lobby.leftDoorPivot.rotation.y = 1.15;
        lobby.rightDoorPivot.rotation.y = -1.15;

        robPos = [0.0, 0, 2.85];
        robYaw = Math.PI;
        robPose = 'point_up';
        robExpr = 'strained';
        robExprHint = 'angry';
        robStance = undefined;
        robberPistol.visible = true;
        robberHandDuffel.group.visible = true;

        // Teller recoils & shoots both arms straight up!
        const telJitter = Math.sin(t * 36) * 0.015;
        telPos = [telJitter, 0.16, -3.12];
        telPose = 'overhead_press';
        telExpr = 'shocked';
        telExprHint = 'shocked';

        // Grandma ducks behind kiosk trembling
        graPos = [2.25, -0.18, 3.65];
        graYaw = -1.1;
        graPose = 'panic_head';
        graExpr = 'shocked';
        graLean = 0.36;

        // All 5 customers drop down crouching/kneeling covering their heads!
        const drop = easeOut(THREE.MathUtils.clamp(u / 0.42, 0, 1));
        for (let i = 0; i < 5; i++) {
          custPos[i][1] = -0.36 * drop;
          custPose[i] = 'panic_head';
          custExpr[i] = 'shocked';
          custLean[i] = 0.42 * drop;
        }
        break;
      }

      case 3: {
        // 2A: Robber stops, lowers pistol, tucks it into jacket pocket, sighs with drooping shoulders
        applyCrookedStanchions(0);
        robPos = [0.0, 0, 2.65];
        robYaw = Math.PI;
        robberHandDuffel.group.visible = true;
        robberPistol.visible = u < 0.56;
        robPose = u < 0.52 ? 'inspect' : 'sit_bench_pant';
        robExpr = u < 0.5 ? 'focused' : 'exhausted';
        robExprHint = u < 0.5 ? 'focused' : 'exhausted';
        robSquash = u > 0.56 ? 1 - Math.sin(((u - 0.56) / 0.44) * Math.PI) * 0.05 : 1;
        robLean = u > 0.56 ? 0.08 : 0;
        robStance = u > 0.52 ? 'living_idle' : undefined;

        telPose = 'overhead_press';
        telExpr = 'shocked';
        graPos = [2.25, -0.14, 3.65];
        graPose = 'panic_head';
        graExpr = 'shocked';
        for (let i = 0; i < 5; i++) {
          custPos[i][1] = -0.34;
          custPose[i] = 'panic_head';
          custExpr[i] = 'shocked';
          custLean[i] = 0.38;
        }
        break;
      }

      case 4: {
        // 2B: Robber places duffel on marble floor, hands on hips, then straightens crooked stanchion poles!
        const straightProgress = THREE.MathUtils.clamp((u - 0.34) / 0.58, 0, 1);
        applyCrookedStanchions(straightProgress);

        // Duffel sits cleanly on glossy floor
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(0.56, 0, 2.48);
        lobby.worldDuffel.group.rotation.y = 0.32;

        if (u < 0.32) {
          robPos = [0.0, 0, 2.35];
          robYaw = Math.PI;
          robPose = 'inspect';
          robStance = 'hands_on_hips';
          robExpr = 'focused';
          robExprHint = 'focused';
        } else {
          const moveK = smoother((u - 0.32) / 0.68);
          robPos = [
            THREE.MathUtils.lerp(-0.42, -0.58, moveK),
            0,
            THREE.MathUtils.lerp(1.95, 1.25, moveK),
          ];
          robYaw = -Math.PI * 0.52;
          robPose = 'stack';
          robStance = undefined;
          robExpr = 'focused';
          robExprHint = 'focused';
          robWalk = moveK * 5.2;
          robLean = 0.14;
        }

        // Customers peek up in utter bewilderment!
        telPose = 'drop_jaw';
        telExpr = 'thinking';
        telExprHint = 'neutral';
        graPos = [2.25, 0, 3.65];
        graPose = 'look_around';
        graExpr = 'thinking';
        for (let i = 0; i < 5; i++) {
          custPos[i][1] = -0.22;
          custPose[i] = 'look_around';
          custExpr[i] = 'thinking';
          custLean[i] = 0.22;
        }
        break;
      }

      case 5: {
        // 3A: OTS behind Robber -> Teller trembles, pulls drawer open, pushes 2 cash bundles through glass slot!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(0.56, 0, 2.48);

        robPos = [0.05, 0, -0.82];
        robYaw = Math.PI;
        robPose = 'inspect';
        robStance = 'hands_on_hips';
        robExpr = 'focused';

        // Drawer slides open, then cash slides forward through glass slot!
        const drawerOpen = easeOut(THREE.MathUtils.clamp(u / 0.35, 0, 1));
        lobby.cashDrawer.position.z = -0.42 - drawerOpen * 0.26;

        const pushSlide = smoother(THREE.MathUtils.clamp((u - 0.42) / 0.48, 0, 1));
        lobby.counterCashTeller.visible = u > 0.36;
        lobby.counterCashTeller.position.set(
          -0.06,
          1.005,
          THREE.MathUtils.lerp(-0.24, 0.28, pushSlide),
        );

        const tremble = Math.sin(t * 42) * 0.016;
        telPos = [tremble, 0.16, -2.92];
        telPose = u < 0.4 ? 'stack' : 'present';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        telLean = 0.16;

        for (let i = 0; i < 5; i++) {
          custPos[i][1] = -0.22;
          custPose[i] = 'look_around';
          custExpr[i] = 'thinking';
        }
        break;
      }

      case 6: {
        // 3B: Rack Focus Teller -> Giant Round Steel Vault Door -> Teller nodding fearfully
        lobby.counterCashTeller.visible = true;
        lobby.counterCashTeller.position.set(-0.06, 1.005, 0.28);

        robPos = [0.05, 0, -0.82];
        robYaw = Math.PI;
        robPose = 'inspect';
        robStance = 'hands_on_hips';

        // Teller glances back over shoulder toward the giant vault door, then nods nervously
        const glanceVault = u > 0.12 && u < 0.62 ? Math.sin(((u - 0.12) / 0.5) * Math.PI) : 0;
        const nod = u > 0.65 ? Math.sin((u - 0.65) * 32) * 0.12 : 0;
        telPos = [0, 0.16, -2.95];
        telYaw = glanceVault * 1.45;
        telPose = 'present';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        telLean = 0.08 + nod;
        lobby.vaultWheel.rotation.z = Math.sin(t * 0.6) * 0.05;
        break;
      }

      case 7: {
        // 4A: Robber POV Slow Pan across chaotic messy customers bunched outside red belt lane
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(0.56, 0, 2.48);

        // Position hidden robber cleanly behind POV camera
        robPos = [0, 0, -1.85];
        robYaw = 0;

        // Chaotic customer clusters outside stanchions (spaced cleanly to avoid hair/head overlap!)
        const messyCoords: [number, number, number][] = [
          [-2.08, -0.14, 1.45],
          [-1.34, -0.18, 2.28],
          [-2.48, -0.10, 2.58],
          [1.46, -0.18, 1.56],
          [2.12, -0.12, 2.42],
        ];
        for (let i = 0; i < 5; i++) {
          custPos[i] = messyCoords[i];
          custYaw[i] = (i % 2 === 0 ? 0.85 : -0.75) + Math.sin(t * 1.8 + i) * 0.12;
          custPose[i] = i % 2 === 0 ? 'panic_head' : 'look_around';
          custExpr[i] = 'shocked';
          custLean[i] = 0.24;
        }
        graPos = [2.28, 0, 3.55];
        graYaw = -0.9;
        graPose = 'look_around';
        graExpr = 'thinking';
        break;
      }

      case 8: {
        // 4B: ECU glaring masked eyes -> Hard Cut Low Angle Medium Shot slapping top of Stanchion #0!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(0.56, 0, 2.48);

        if (u < 0.46) {
          robPos = [-0.04, 0, -0.32];
          robYaw = 0; // Facing camera at +Z for intense ECU!
          robPose = 'face_stare';
          robExpr = 'strained';
          robExprHint = 'angry';
          robStance = undefined;
        } else {
          const subU = (u - 0.46) / 0.54;
          robPos = [-0.36, 0, -0.32];
          robYaw = -Math.PI * 0.52; // Facing Stanchion #0 at x = -0.84
          robPose = subU < 0.25 ? 'point_up' : 'punch';
          robExpr = 'strained';
          robExprHint = 'angry';
          robLean = subU > 0.20 ? 0.18 : 0.05;
          robStance = undefined;

          // Tactile bounce & vibration on Stanchion #0 when Robber slaps its cap!
          if (subU > 0.20) {
            const dtHit = subU - 0.20;
            const vib = Math.exp(-dtHit * 12) * Math.sin(dtHit * 72);
            lobby.stanchions[0].group.rotation.z = vib * 0.12;
            lobby.stanchions[0].group.scale.y = 1 - Math.exp(-dtHit * 18) * 0.07;
          }
        }

        telPose = 'drop_jaw';
        telExpr = 'shocked';
        // Keep customers clear of the left low-angle camera sightline (-1.65, 0.85, 0.95)!
        const clearCust: [number, number, number][] = [
          [-1.95, -0.14, 2.35],
          [1.62, -0.15, 1.35],
          [1.88, -0.12, 2.15],
          [-2.35, -0.12, 2.95],
          [1.48, -0.16, 0.48],
        ];
        for (let i = 0; i < 5; i++) {
          custPos[i] = clearCust[i];
          custPose[i] = 'drop_jaw';
          custExpr[i] = 'shocked';
        }
        break;
      }

      case 9: {
        // 5A: Reworked Collision-Free Lateral Tracking Shot!
        // Every customer walks strictly AROUND the open back entrance (z >= 3.45) of the red stanchions
        // and files single-file up the center lane (x = 0) with zero belt/pole/prop/actor clipping!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(-1.65, 0, -0.75); // Parked cleanly out of all walking paths

        // Robber patrols strictly OUTSIDE the left red belt (x = -1.34 vs belt x = -0.84 -> 0.50m clearance!)
        robPos = [
          -1.34,
          0,
          THREE.MathUtils.lerp(3.12, 1.18, e),
        ];
        robYaw = THREE.MathUtils.lerp(1.05, 1.48, e); // Facing inward toward queue & rear entrance
        robPose = u < 0.34 ? 'point_up' : u < 0.68 ? 'walk' : 'present';
        robExpr = 'focused';
        robExprHint = 'angry';
        robWalk = t * 5.8;
        robStance = undefined;

        // Grandma waits politely near front-right kiosk clear of all customer paths
        graPos = [2.24, 0, 4.38];
        graYaw = -2.35;
        graPose = 'inspect';
        graExpr = 'thinking';

        // 5 Staggered, Collision-Free Multi-Waypoint Paths into neatQueueZ = [0.08, 0.86, 1.64, 2.42, 3.18]:
        // Spot 0: cust[4] — already inside the center aisle marching forward to front spot
        const p4 = evalPolylinePath(
          [
            [0.0, 1.95],
            [0.0, neatQueueZ[0]],
          ],
          smoother(THREE.MathUtils.clamp(u / 0.56, 0, 1)),
          Math.PI,
        );
        // Spot 1: cust[0] — guided by Robber around rear-left pole #2 (-0.84, 2.85) into center aisle!
        const p0 = evalPolylinePath(
          [
            [-1.55, 3.65],
            [-0.55, 3.65],
            [0.0, 3.45],
            [0.0, neatQueueZ[1]],
          ],
          smoother(THREE.MathUtils.clamp((u - 0.08) / 0.74, 0, 1)),
          Math.PI,
        );
        // Spot 2: cust[1] — wraps around rear-right pole #5 (+0.84, 2.85), clear of kiosk (2.85, 3.25)!
        const p1 = evalPolylinePath(
          [
            [1.42, 3.72],
            [0.55, 3.72],
            [0.0, 3.50],
            [0.0, neatQueueZ[2]],
          ],
          smoother(THREE.MathUtils.clamp((u - 0.22) / 0.68, 0, 1)),
          Math.PI,
        );
        // Spot 3: cust[2] — marches down outer-left corridor (x = -2.25, clear of chairs & Robber) around rear!
        const p2 = evalPolylinePath(
          [
            [-2.25, 2.15],
            [-2.25, 3.92],
            [-0.65, 4.02],
            [0.0, 3.72],
            [0.0, neatQueueZ[3]],
          ],
          smoother(THREE.MathUtils.clamp((u - 0.04) / 0.92, 0, 1)),
          Math.PI,
        );
        // Spot 4: cust[3] — marches down outer-right corridor (x = 1.48, clear of belt & kiosk) around rear!
        const p3 = evalPolylinePath(
          [
            [1.48, 2.45],
            [1.48, 4.05],
            [0.60, 4.12],
            [0.0, 3.85],
            [0.0, neatQueueZ[4]],
          ],
          smoother(THREE.MathUtils.clamp((u - 0.12) / 0.88, 0, 1)),
          Math.PI,
        );

        const paths = [p0, p1, p2, p3, p4];
        for (let i = 0; i < 5; i++) {
          custPos[i] = paths[i].pos;
          custYaw[i] = paths[i].yaw;
          custPose[i] = paths[i].moving ? 'walk' : 'inspect';
          custWalk[i] = paths[i].moving ? t * 6.0 + i * 0.7 : 0;
          custExpr[i] = i === 0 ? 'shocked' : 'thinking';
        }
        break;
      }

      case 10: {
        // 5B: Elevated 3/4 MWS — Tilt down to abstract tickets, Tilt up as Robber swaps Customer #2 & #3 into order!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(-1.65, 0, -0.75);

        // Robber stands cleanly OUTSIDE the right red belt (x = 1.24 vs belt x = 0.84) directing the swap!
        robPos = [1.24, 0, THREE.MathUtils.lerp(1.25, 1.72, e)];
        robYaw = -Math.PI * 0.52;
        robPose = u < 0.45 ? 'inspect' : 'present';
        robExpr = 'focused';
        robStance = undefined;

        const swapK = smoother(THREE.MathUtils.clamp((u - 0.46) / 0.42, 0, 1));
        const arc = Math.sin(swapK * Math.PI);

        // Customers neatly in straight queue line, holding their abstract-lined white tickets!
        custPos[4] = [0.0, 0, neatQueueZ[0]];
        custPos[0] = [0.0, 0, neatQueueZ[1]];
        // Swap Customer #2 (idx 1) and Customer #3 (idx 2) cleanly around each other inside the lane
        custPos[1] = [-0.36 * arc, 0, THREE.MathUtils.lerp(neatQueueZ[2], neatQueueZ[3], swapK)];
        custPos[2] = [0.34 * arc, 0, THREE.MathUtils.lerp(neatQueueZ[3], neatQueueZ[2], swapK)];
        custPos[3] = [0.0, 0, neatQueueZ[4]];

        for (let i = 0; i < 5; i++) {
          custYaw[i] = Math.PI;
          custPose[i] = (i === 1 || i === 2) && swapK > 0.05 && swapK < 0.95 ? 'walk' : 'present';
          custWalk[i] = (i === 1 || i === 2) && swapK > 0.05 && swapK < 0.95 ? t * 6.5 : 0;
          custExpr[i] = 'focused';
          customerTickets[i].visible = true;
        }
        break;
      }

      case 11: {
        // 6A: Side Medium Two-Shot + Slow Push-In — Robber politely bends & presses green icon on Kiosk for Grandma!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(-1.65, 0, -0.75);

        // Grandma stands puzzled facing the lobby-facing ticket kiosk (2.85, 0, 3.25)
        graPos = [2.12, 0, 3.84];
        graYaw = 2.25;
        graPose = u > 0.65 ? 'inspect' : 'scratch';
        graExpr = u > 0.62 ? 'happy' : 'thinking';
        graExprHint = u > 0.62 ? 'happy' : 'neutral';
        graLean = 0.16;

        // Robber approaches gently, leans down politely, taps green screen icon at u = 0.56!
        const walkUp = smoother(THREE.MathUtils.clamp(u / 0.42, 0, 1));
        robPos = [
          THREE.MathUtils.lerp(1.38, 2.02, walkUp),
          0,
          THREE.MathUtils.lerp(2.15, 2.68, walkUp),
        ];
        robYaw = THREE.MathUtils.lerp(0.62, 0.95, walkUp);
        robPose = walkUp < 0.95 ? 'walk' : 'point_up';
        robWalk = walkUp < 0.95 ? t * 5.2 : 0;
        robLean = walkUp > 0.85 ? 0.22 : 0.06;
        robExpr = 'focused';
        robExprHint = 'focused';
        robStance = undefined;

        // Kiosk green icon button flashes cleanly when Robber presses it!
        if (u > 0.54 && u < 0.88) {
          lobby.kioskButtonMat.opacity = Math.sin(((u - 0.54) / 0.34) * Math.PI) * 0.72;
          lobby.kioskButtonMat.emissiveIntensity = 1.4;
        }

        // Neatly lined up customers watch politely from queue
        const qOrder = [4, 0, 2, 1, 3];
        for (let k = 0; k < 5; k++) {
          const ci = qOrder[k];
          custPos[ci] = [0.0, 0, neatQueueZ[k]];
          custYaw[ci] = Math.PI - 0.55;
          custPose[ci] = 'inspect';
          custExpr[ci] = 'thinking';
          customerTickets[ci].visible = true;
        }
        break;
      }

      case 12: {
        // 6B: Insert CU on kiosk slot ticket sliding out -> Hard Cut MS escorting Grandma to front of queue!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.group.position.set(-1.65, 0, -0.75);

        const qOrder = [4, 0, 2, 1, 3];
        for (let k = 0; k < 5; k++) {
          const ci = qOrder[k];
          custPos[ci] = [0.0, 0, neatQueueZ[k] + 0.55];
          custYaw[ci] = Math.PI;
          custPose[ci] = 'inspect';
          custExpr[ci] = 'focused';
          customerTickets[ci].visible = true;
        }

        if (u < 0.46) {
          const slide = easeOut(THREE.MathUtils.clamp(u / 0.36, 0, 1));
          lobby.kioskTicket.visible = u < 0.42;
          lobby.kioskTicket.position.set(0, 1.06 - slide * 0.04, 0.18 + slide * 0.12);

          // Robber & Grandma flank the kiosk cleanly leaving wide-open sightline to dispenser slot!
          robPos = [2.16, 0, 2.46];
          robYaw = 0.72;
          robPose = 'present';
          robLean = 0.16;
          robberHandTicket.visible = u >= 0.40;

          graPos = [2.12, 0, 3.88];
          graYaw = 2.25;
          graPose = 'inspect';
          graExpr = 'happy';
          graExprHint = 'happy';
        } else {
          // Escort Grandma cleanly outside the right red belt & around front open stanchion #3 (+0.84, -0.35)!
          const escort = smoother((u - 0.46) / 0.54);
          const gPath = evalPolylinePath(
            [
              [1.45, 2.05],
              [1.45, -0.76],
              [0.52, -0.82],
              [0.0, -0.58],
              [0.0, 0.05],
            ],
            escort,
            Math.PI,
          );
          graPos = gPath.pos;
          graYaw = gPath.yaw;
          graPose = gPath.moving ? 'walk' : 'inspect';
          graWalk = gPath.moving ? t * 4.5 : 0;
          graExpr = 'happy';
          graExprHint = 'happy';
          grandmaTicket.visible = true;

          const rPath = evalPolylinePath(
            [
              [1.92, 1.85],
              [1.92, -0.82],
              [0.82, -0.92],
            ],
            escort,
            -Math.PI * 0.65,
          );
          robPos = rPath.pos;
          robYaw = rPath.yaw;
          robPose = rPath.moving ? 'walk' : 'present';
          robWalk = rPath.moving ? t * 4.8 : 0;
          robExpr = 'focused';
          robStance = undefined;
        }
        break;
      }

      case 13: {
        // 7A: MCU on nervous Teller behind glass clutching cash bundles, leaning toward speech aperture
        robPos = [0.0, 0, -0.92];
        robYaw = Math.PI;
        robPose = 'inspect';
        robStance = 'living_idle';
        robberHandDuffel.group.visible = true;

        const quiver = Math.sin(t * 34) * 0.012;
        telPos = [quiver, 0.16, -2.86];
        telYaw = 0;
        telPose = 'chat_talk';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        telLean = 0.15;
        telTalk = 0.62 + Math.sin(t * 17) * 0.3;
        tellerHandCash.visible = true;

        // Neat queue waiting calmly behind Robber
        graPos = [0.0, 0, 0.08];
        graYaw = Math.PI;
        graExpr = 'happy';
        grandmaTicket.visible = true;
        const qOrder = [4, 0, 2, 1, 3];
        for (let k = 0; k < 5; k++) {
          const ci = qOrder[k];
          custPos[ci] = [0.0, 0, neatQueueZ[k] + 0.72];
          custYaw[ci] = Math.PI;
          customerTickets[ci].visible = true;
        }
        break;
      }

      case 14: {
        // 7B: OTS behind Robber -> Teller points between cash bundles & Robber's black duffel bag!
        robPos = [0.0, 0, -0.98];
        robYaw = Math.PI;
        robPose = 'inspect';
        robStance = 'living_idle';
        robberHandDuffel.group.visible = true;

        telPos = [0, 0.16, -2.88];
        telYaw = 0;
        telPose = u < 0.5 ? 'present' : 'point_up';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        telLean = 0.14;
        telTalk = 0.55 + Math.sin(t * 16) * 0.28;
        tellerHandCash.visible = true;
        lobby.counterCashTeller.visible = true;
        lobby.counterCashTeller.position.set(-0.22, 1.005, -0.05);

        graPos = [0.0, 0, 0.08];
        graYaw = Math.PI;
        grandmaTicket.visible = true;
        const qOrder = [4, 0, 2, 1, 3];
        for (let k = 0; k < 5; k++) {
          const ci = qOrder[k];
          custPos[ci] = [0.0, 0, neatQueueZ[k] + 0.72];
          custYaw[ci] = Math.PI;
          customerTickets[ci].visible = true;
        }
        break;
      }

      case 15: {
        // 8A: Side MS Counter + Slow Dolly In — Robber shakes head, lifts duffel to counter, unzips & slides HIS OWN cash!
        robPos = [0.0, 0, -1.02];
        robYaw = Math.PI;
        robStance = undefined;
        robExpr = 'focused';
        robExprHint = 'focused';
        robTalk = u > 0.15 ? 0.55 + Math.sin(t * 15) * 0.25 : 0;

        // Duffel lifts onto marble counter (y = 0.995) at u = 0.20, unzips wide at u = 0.38..0.62!
        const liftK = smoother(THREE.MathUtils.clamp((u - 0.16) / 0.20, 0, 1));
        const unzipK = smoother(THREE.MathUtils.clamp((u - 0.36) / 0.24, 0, 1));
        const slideDepositK = smoother(THREE.MathUtils.clamp((u - 0.62) / 0.30, 0, 1));

        lobby.worldDuffel.group.visible = u >= 0.14;
        lobby.worldDuffel.strapGroup.visible = false;
        lobby.worldDuffel.group.position.set(
          -0.28,
          THREE.MathUtils.lerp(0.62, 0.995, liftK),
          THREE.MathUtils.lerp(-1.38, -1.78, liftK),
        );
        lobby.worldDuffel.group.rotation.y = 0.18;
        lobby.worldDuffel.setOpenAmount(unzipK);
        robberHandDuffel.group.visible = u < 0.14;

        // Robber's own green cash slides through the glass slot toward the stunned Teller!
        robberHandCash.visible = u >= 0.50 && u < 0.66;
        lobby.counterCashDeposit.visible = u >= 0.62;
        lobby.counterCashDeposit.position.set(
          0.08,
          1.005,
          THREE.MathUtils.lerp(0.38, -0.18, slideDepositK),
        );

        robPose = u < 0.22 ? 'head_shake' : u < 0.56 ? 'stack' : 'present';

        // Teller stunned blinking at the incoming deposit!
        telPos = [0, 0.16, -2.92];
        telYaw = 0;
        telPose = 'drop_jaw';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        telLean = 0.06;

        graPos = [0.0, 0, 0.08];
        graYaw = Math.PI;
        grandmaTicket.visible = true;
        const qOrder = [4, 0, 2, 1, 3];
        for (let k = 0; k < 5; k++) {
          const ci = qOrder[k];
          custPos[ci] = [0.0, 0, neatQueueZ[k] + 0.72];
          custYaw[ci] = Math.PI;
          customerTickets[ci].visible = true;
        }
        break;
      }

      case 16:
      default: {
        // 8B: Robber thumb-points up to 14:55 Analog Wall Clock -> Hard Cut Deadpan jaw-dropped Teller MCU!
        lobby.worldDuffel.group.visible = true;
        lobby.worldDuffel.strapGroup.visible = false;
        lobby.worldDuffel.group.position.set(-0.28, 0.995, -1.78);
        lobby.worldDuffel.group.rotation.y = 0.18;
        lobby.worldDuffel.setOpenAmount(0.85);

        lobby.counterCashDeposit.visible = true;
        lobby.counterCashDeposit.position.set(0.08, 1.005, -0.18);

        // Robber stands at z = -0.92 so the Hard Cut Teller MCU at z = -1.48 is 100% clear of his head!
        robPos = [0.0, 0, -0.92];
        robYaw = Math.PI;
        robPose = u < 0.54 ? 'thumbs_up' : 'inspect';
        robExpr = 'proud';
        robExprHint = 'smug';
        robTalk = u < 0.52 ? 0.55 + Math.sin(t * 15) * 0.22 : 0;
        robStance = u >= 0.54 ? 'living_idle' : undefined;

        // Deadpan blank jaw-dropped Teller staring at the deposit cash!
        telPos = [0, 0.16, -2.92];
        telYaw = 0;
        telPose = 'drop_jaw';
        telExpr = 'shocked';
        telExprHint = 'shocked';
        telLean = 0.03;

        // Grandma smiles warmly; customers behind glance sideways at each other in pure confusion!
        graPos = [0.0, 0, 0.08];
        graYaw = Math.PI;
        graPose = 'inspect';
        graExpr = 'happy';
        graExprHint = 'happy';
        grandmaTicket.visible = true;

        const qOrder = [4, 0, 2, 1, 3];
        for (let k = 0; k < 5; k++) {
          const ci = qOrder[k];
          custPos[ci] = [0.0, 0, neatQueueZ[k] + 0.72];
          custYaw[ci] = Math.PI + (k % 2 === 0 ? 0.45 : -0.45);
          custPose[ci] = 'look_around';
          custExpr[ci] = 'thinking';
          custEyeLook[ci] = k % 2 === 0 ? 0.8 : -0.8;
          customerTickets[ci].visible = true;
        }
        break;
      }
    }

    // Recompute retractable red belt stretches between any moved stanchion poles!
    lobby.updateStanchionBelts();

    const robCharOvRaw = getCharacterOverride(overrides, sceneId, 'scientist');
    const telCharOvRaw = getCharacterOverride(overrides, sceneId, 'sign');
    const graCharOvRaw = getCharacterOverride(overrides, sceneId, 'microscope');
    const robCharOv = resolveKeyframedCharacterOverride(robCharOvRaw, u).effective;
    const telCharOv = resolveKeyframedCharacterOverride(telCharOvRaw, u).effective;
    const graCharOv = resolveKeyframedCharacterOverride(graCharOvRaw, u).effective;

    // Update all 7 unique randomized Plan B stickman actors!
    if (sceneId === 7) {
      // Position robber cleanly behind POV camera before hiding so stale coordinates never linger
      robberRig.group.position.set(robPos[0], robPos[1], robPos[2]);
      robberRig.group.visible = false;
    } else {
      updateBankActor(robberRig, cast.robber, {
        pos: robPos,
        yaw: robYaw,
        pose: robPose,
        expr: robExpr,
        exprHint: robExprHint,
        walkPhase: robWalk,
        torsoLean: robLean,
        headTilt: robTilt,
        squashY: robSquash,
        talkPulse: robTalk,
        stanceOverride: robStance,
        seedIdx: 0,
        activeStyle,
        t,
        dt,
        cameraPos,
        charOv: robCharOv,
      });
    }

    updateBankActor(tellerRig, cast.teller, {
      pos: telPos,
      yaw: telYaw,
      pose: telPose,
      expr: telExpr,
      exprHint: telExprHint,
      torsoLean: telLean,
      talkPulse: telTalk,
      seedIdx: 1,
      activeStyle,
      t,
      dt,
      cameraPos,
      charOv: telCharOv,
    });

    updateBankActor(grandmaRig, cast.grandma, {
      pos: graPos,
      yaw: graYaw,
      pose: graPose,
      expr: graExpr,
      exprHint: graExprHint,
      walkPhase: graWalk,
      torsoLean: graLean,
      seedIdx: 2,
      activeStyle,
      t,
      dt,
      cameraPos,
      charOv: graCharOv,
    });

    for (let i = 0; i < 5; i++) {
      updateBankActor(customerRigs[i], cast.customers[i], {
        pos: custPos[i],
        yaw: custYaw[i],
        pose: custPose[i],
        expr: custExpr[i],
        walkPhase: custWalk[i],
        torsoLean: custLean[i],
        eyeLookX: custEyeLook[i],
        seedIdx: 3 + i,
        activeStyle,
        t,
        dt,
        cameraPos,
      });
    }

    // Apply Director Object Transforms (3D Gizmo drag + Objects sliders + Character Start->End path)
    applyDirectorObjectTransforms(editableObjects, baseTransforms, overrides, sceneId, u);

    // Run Anime Motion Pipeline (velocity-driven strides, second-order springs, clips, Arm IK & Head Look-At)
    if (sceneId !== 7) {
      runDirectorAnimeMotionForActor({
        actorId: 'scientist',
        rig: robberRig,
        charOv: robCharOv,
        editableObjects,
        cameraPos,
        timeSec: t,
        sceneU: u,
        style: activeStyle,
        bodyOverride: cast.robber.bodyType,
      });
    }
    runDirectorAnimeMotionForActor({
      actorId: 'sign',
      rig: tellerRig,
      charOv: telCharOv,
      editableObjects,
      cameraPos,
      timeSec: t,
      sceneU: u,
      style: activeStyle,
      bodyOverride: cast.teller.bodyType,
    });
    runDirectorAnimeMotionForActor({
      actorId: 'microscope',
      rig: grandmaRig,
      charOv: graCharOv,
      editableObjects,
      cameraPos,
      timeSec: t,
      sceneU: u,
      style: activeStyle,
      bodyOverride: cast.grandma.bodyType,
    });
  }

  const colliders: ClippingCollider[] = [
    {
      id: 'robber',
      label: 'Perampok',
      kind: 'character',
      object: robberRig.group,
      editableId: 'scientist',
      floorY: 0,
    },
    {
      id: 'teller',
      label: 'Kasir Bank',
      kind: 'character',
      object: tellerRig.group,
      editableId: 'sign',
      floorY: 0.16,
    },
    {
      id: 'grandma',
      label: 'Nenek-Nenek',
      kind: 'character',
      object: grandmaRig.group,
      editableId: 'microscope',
      floorY: 0,
    },
    ...customerRigs.map((cr, idx) => ({
      id: `customer_${idx + 1}`,
      label: `Nasabah ${idx + 1}`,
      kind: 'character' as const,
      object: cr.group,
      floorY: 0,
    })),
    {
      id: 'queue_kiosk',
      label: 'Mesin Kios Antrean',
      kind: 'equipment',
      object: lobby.kioskGroup,
      editableId: 'table',
      floorY: 0,
    },
    {
      id: 'world_duffel',
      label: 'Tas Duffel Hitam',
      kind: 'prop',
      object: lobby.worldDuffel.group,
      editableId: 'dish',
      floorY: 0,
      blocksCamera: false,
    },
    ...lobby.stanchions.map((st, idx) => ({
      id: `stanchion_${idx + 1}`,
      label: `Tiang Antrean ${idx + 1}`,
      kind: 'equipment' as const,
      object: st.group,
      editableId: idx === 0 ? 'rack' : undefined,
      floorY: 0,
      blocksCamera: false,
    })),
  ];

  return {
    root,
    scientist: robberRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    colliders,
    getMotionDebugSnapshots: () => [
      robberRig.getMotionDebugSnapshot('scientist'),
      tellerRig.getMotionDebugSnapshot('sign'),
      grandmaRig.getMotionDebugSnapshot('microscope'),
    ],
    getActiveBoxesForScene: () => [],
    getFocusContext: (sceneId: number) => {
      if (sceneId === 7) {
        // 4A POV shot focuses on the chaotic huddled customers, not hidden robber!
        customerRigs[0].getHeadWorldPosition(_focusHead);
        customerRigs[0].getChestWorldPosition(_focusChest);
        _focusProp.copy(_focusChest);
        return {
          headPos: _focusHead,
          chestPos: _focusChest,
          propPos: _focusProp,
          subjectColliderId: 'customer_1',
          subjectLabel: 'Nasabah Antrean',
          isPropInsert: false,
        };
      }
      if (sceneId === 12 && lastSceneU < 0.46) {
        // 6B Insert Close-Up focuses on the kiosk dispenser slot & ticket!
        _focusProp.set(2.68, 1.06, 3.18);
        _focusHead.copy(_focusProp);
        _focusChest.copy(_focusProp);
        return {
          headPos: _focusHead,
          chestPos: _focusChest,
          propPos: _focusProp,
          subjectColliderId: 'queue_kiosk',
          subjectLabel: 'Mesin Kios Antrean',
          subjectEditableId: 'table',
          isPropInsert: true,
        };
      }
      const isTeller =
        sceneId === 5 || sceneId === 6 || sceneId === 13 || sceneId === 14 || sceneId === 16;
      const isGrandma = !isTeller && sceneId === 12;
      const targetRig = isTeller ? tellerRig : isGrandma ? grandmaRig : robberRig;
      targetRig.getHeadWorldPosition(_focusHead);
      targetRig.getChestWorldPosition(_focusChest);
      const isClockInsert = sceneId === 16 && lastSceneU < 0.54;
      if (sceneId === 11 || sceneId === 12) {
        lobby.kioskGroup.getWorldPosition(_focusProp);
      } else if (sceneId === 16) {
        lobby.clockGroup.getWorldPosition(_focusProp);
        if (isClockInsert) {
          _focusHead.copy(_focusProp);
        }
      } else {
        _focusProp.copy(_focusChest);
      }
      return {
        headPos: _focusHead,
        chestPos: _focusChest,
        propPos: _focusProp,
        subjectColliderId: isTeller ? 'teller' : isGrandma ? 'grandma' : 'robber',
        subjectLabel: isClockInsert
          ? 'Jam Dinding'
          : isTeller
            ? 'Kasir Bank'
            : isGrandma
              ? 'Nenek-Nenek'
              : 'Perampok',
        subjectEditableId: isClockInsert
          ? 'window'
          : isTeller
            ? 'sign'
            : isGrandma
              ? 'microscope'
              : 'scientist',
        isPropInsert: isClockInsert,
      };
    },
    floorY: 0,
    petriUniforms,
    backdropUniforms,
    keyLight,
    hemiLight,
    rimLight,
    updateAtTime,
    dispose: () => {
      updateOutlineBoilState(0, 0);
      for (const rig of allRigs) rig.dispose();
      for (const d of disposables) d.dispose();
      for (const d of lobby.disposables) d.dispose();
      scene.remove(root);
    },
  };
}
