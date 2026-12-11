import * as THREE from 'three';
import type { CharacterAppearance } from '../story/studioTypes';
import {
  type CharacterAnimOverride,
  type DirectorOverrides,
  type EditableObjectId,
  getCharacterOverride,
  getLightingOverride,
  getObjectOverride,
  type HeadLookAtBinding,
  type IkTargetBinding,
  type LightingSceneOverride,
} from '../story/directorStore';
import {
  evaluateActorKeyframes,
  type EvaluatedActorKeyframe,
} from './animeAnimationEngine';
import {
  BANGS_TYPE_PRESETS,
  BODY_TYPE_PRESETS,
  type BodyTypePreset,
  CLOTHING_PRESETS,
  type FaceTypeId,
  HAIR_COLOR_PRESETS,
  HAIR_TYPE_PRESETS,
  OUTFIT_COLOR_SWATCHES,
} from '../story/characterPresetCatalog';
import type { BangsPresetId, VerletHairSculptParams, VerletHairStyleId } from './verletHairSystem';
import type { ClothFabricPresetId, VerletClothGarmentId } from './verletClothSystem';
import type { ScientistExpression, ScientistPose } from './toonCast';

export interface VerletHairConfigInput {
  style: VerletHairStyleId;
  bangs: BangsPresetId;
  seed: number;
  rootColor: string;
  tipColor: string;
  scrunchieColor: string;
  windStrength?: number;
  halftoneShadow?: boolean;
  params?: Partial<VerletHairSculptParams>;
}

export interface VerletClothConfigInput {
  garment: VerletClothGarmentId;
  fabric?: ClothFabricPresetId;
  primaryColor?: string;
  liningColor?: string;
  trimColor?: string;
  gustStrength?: number;
  halftoneShadow?: boolean;
}

export interface ResolvedActorModel {
  appearance: CharacterAppearance;
  body: BodyTypePreset;
  faceType: FaceTypeId;
  verletHair?: VerletHairConfigInput;
  verletCloth?: VerletClothConfigInput;
}

/**
 * Infers the best-matching Verlet cloth garment for any outfit style so dynamic
 * clothing physics adapts automatically across episodes & randomized actors.
 */
export function inferAdaptiveClothForAppearance(
  appearance: CharacterAppearance,
): VerletClothConfigInput | undefined {
  const style = appearance.outfitStyle;
  if (style === 'lilac_tee_skirt') {
    return {
      garment: 'pleated_skirt',
      fabric: 'cotton',
      primaryColor: appearance.vestColor || '#3c3b4c',
      liningColor: '#1e1b2e',
      trimColor: appearance.coatShadeColor || '#312e81',
      gustStrength: 0.34,
      halftoneShadow: true,
    };
  }
  if (style === 'superpower_time' || style === 'casual_jacket') {
    return {
      garment: 'open_jacket',
      fabric: 'cotton',
      primaryColor: appearance.coatColor || '#ffe01b',
      liningColor: appearance.coatShadeColor || '#1e293b',
      trimColor: appearance.vestColor || '#1e293b',
      gustStrength: 0.38,
      halftoneShadow: true,
    };
  }
  if (style === 'hoodie') {
    return {
      garment: 'hoodie_hem',
      fabric: 'cotton',
      primaryColor: appearance.coatColor || '#2563eb',
      liningColor: appearance.coatShadeColor || '#1e3a8a',
      trimColor: appearance.vestColor || '#0f172a',
      gustStrength: 0.28,
      halftoneShadow: true,
    };
  }
  if (style === 'mayor_suit') {
    return {
      garment: 'trench_coat',
      fabric: 'wool',
      primaryColor: appearance.coatColor || '#1e293b',
      liningColor: appearance.coatShadeColor || '#0f172a',
      trimColor: appearance.tieColor || '#334155',
      gustStrength: 0.32,
      halftoneShadow: true,
    };
  }
  return undefined;
}

const _tintScratch = new THREE.Color();
const _ikTargetScratchL = new THREE.Vector3();
const _ikTargetScratchR = new THREE.Vector3();
const _lookAtScratch = new THREE.Vector3();
const _objCenterBox = new THREE.Box3();

/**
 * Resolves a character's effective CharacterAnimOverride at normalized scene time `u`,
 * merging any Director scene keyframes cleanly onto base override sliders.
 */
export function resolveKeyframedCharacterOverride(
  charOv: CharacterAnimOverride,
  u: number,
): { effective: CharacterAnimOverride; kf: EvaluatedActorKeyframe } {
  const kf = evaluateActorKeyframes(charOv.keyframes, u);
  if (!kf.hasKeyframes) {
    return { effective: charOv, kf };
  }
  return {
    kf,
    effective: {
      ...charOv,
      posePreset:
        kf.posePreset && kf.posePreset !== 'auto' ? kf.posePreset : charOv.posePreset,
      expressionOverride:
        kf.expressionOverride && kf.expressionOverride !== 'auto'
          ? kf.expressionOverride
          : charOv.expressionOverride,
      spinePitchDelta: charOv.spinePitchDelta + kf.spinePitchDelta,
      headYawDelta: charOv.headYawDelta + kf.headYawDelta,
      headPitchDelta: charOv.headPitchDelta + kf.headPitchDelta,
      armRaiseL: THREE.MathUtils.clamp(charOv.armRaiseL + kf.armRaiseL, -1, 1),
      armRaiseR: THREE.MathUtils.clamp(charOv.armRaiseR + kf.armRaiseR, -1, 1),
    },
  };
}

function resolveObjectWorldAnchor(
  obj: THREE.Object3D,
  out: THREE.Vector3,
  yRatio = 0.65,
): THREE.Vector3 {
  obj.updateWorldMatrix(true, false);
  const v2Rig = obj.userData?.v2RigRef as
    | { getChestWorldPosition?: (v: THREE.Vector3) => THREE.Vector3; getHeadWorldPosition?: (v: THREE.Vector3) => THREE.Vector3 }
    | undefined;
  if (v2Rig) {
    if (yRatio >= 0.8 && v2Rig.getHeadWorldPosition) {
      return v2Rig.getHeadWorldPosition(out);
    }
    if (v2Rig.getChestWorldPosition) {
      return v2Rig.getChestWorldPosition(out);
    }
  }
  _objCenterBox.setFromObject(obj);
  if (!_objCenterBox.isEmpty()) {
    _objCenterBox.getCenter(out);
    out.y = THREE.MathUtils.lerp(_objCenterBox.min.y, _objCenterBox.max.y, yRatio);
    return out;
  }
  return obj.getWorldPosition(out);
}

export function resolveIkBindingWorldTarget(
  binding: IkTargetBinding | undefined,
  editableObjects: Record<EditableObjectId, THREE.Object3D>,
  out: THREE.Vector3,
): { target: THREE.Vector3 | null; weight: number } {
  if (!binding || !binding.enabled || binding.weight <= 0.005) {
    return { target: null, weight: 0 };
  }
  if (binding.mode === 'object' && binding.targetObjectId) {
    const obj = editableObjects[binding.targetObjectId];
    if (obj && obj.visible) {
      resolveObjectWorldAnchor(obj, out, 0.58);
      out.x += binding.offset[0];
      out.y += binding.offset[1];
      out.z += binding.offset[2];
      return { target: out, weight: binding.weight };
    }
  }
  out.set(
    binding.worldPos[0] + binding.offset[0],
    binding.worldPos[1] + binding.offset[1],
    binding.worldPos[2] + binding.offset[2],
  );
  return { target: out, weight: binding.weight };
}

export function resolveHeadLookAtWorldTarget(
  binding: HeadLookAtBinding | undefined,
  editableObjects: Record<EditableObjectId, THREE.Object3D>,
  cameraPos: THREE.Vector3,
  out: THREE.Vector3,
): { target: THREE.Vector3 | null; weight: number } {
  if (!binding || !binding.enabled || binding.weight <= 0.005) {
    return { target: null, weight: 0 };
  }
  if (binding.mode === 'camera') {
    out.copy(cameraPos);
    return { target: out, weight: binding.weight };
  }
  if (binding.mode === 'object' && binding.targetObjectId) {
    const obj = editableObjects[binding.targetObjectId];
    if (obj && obj.visible) {
      resolveObjectWorldAnchor(obj, out, 0.86);
      return { target: out, weight: binding.weight };
    }
  }
  out.set(binding.worldPos[0], binding.worldPos[1], binding.worldPos[2]);
  return { target: out, weight: binding.weight };
}

/**
 * Runs the full Anime Motion Pipeline on any `ScientistCardRig`, seamlessly merging scripted
 * episode Arm IK / Head Look-At targets with user Director Mode overrides.
 */
export function runDirectorAnimeMotionForActor(opts: {
  actorId: EditableObjectId;
  rig: import('./toonCast').ScientistCardRig;
  charOv: CharacterAnimOverride;
  editableObjects: Record<EditableObjectId, THREE.Object3D>;
  cameraPos: THREE.Vector3;
  timeSec: number;
  sceneU: number;
  frozen?: boolean;
  skipAutoLocomotion?: boolean;
  scriptedLeftHandTarget?: THREE.Vector3 | null;
  scriptedLeftHandWeight?: number;
  scriptedRightHandTarget?: THREE.Vector3 | null;
  scriptedRightHandWeight?: number;
  scriptedHeadLookAt?: THREE.Vector3 | null;
  scriptedHeadLookAtWeight?: number;
  style?: import('../story/directorStore').StickmanStyleConfig;
  bodyOverride?: BodyTypePreset;
}): void {
  const lpOv = opts.charOv.lowPolyModelOverride;
  opts.rig.setLowPolyModel(
    lpOv === 'lowpoly_gwen' || lpOv === 'lowpoly_scholar' ? lpOv : 'none',
  );

  const dirLeft = resolveIkBindingWorldTarget(
    opts.charOv.leftHandIK,
    opts.editableObjects,
    _ikTargetScratchL,
  );
  const dirRight = resolveIkBindingWorldTarget(
    opts.charOv.rightHandIK,
    opts.editableObjects,
    _ikTargetScratchR,
  );
  const dirLook = resolveHeadLookAtWorldTarget(
    opts.charOv.headLookAt,
    opts.editableObjects,
    opts.cameraPos,
    _lookAtScratch,
  );

  opts.rig.applyAnimeMotionPipeline({
    actorId: opts.actorId,
    timeSec: opts.timeSec,
    sceneU: opts.sceneU,
    frozen: opts.frozen,
    motionStyle: opts.charOv.motionStyle ?? 'anime_snappy',
    snappiness: opts.charOv.snappiness ?? 1.15,
    overshootAmount: opts.charOv.overshootAmount ?? 0.72,
    autoLocomotion: opts.charOv.autoLocomotion !== false,
    skipAutoLocomotion: opts.skipAutoLocomotion,
    clips: opts.charOv.clips,
    leftHandTargetWorld: dirLeft.target ?? opts.scriptedLeftHandTarget ?? null,
    leftHandWeight: dirLeft.target ? dirLeft.weight : (opts.scriptedLeftHandWeight ?? 0),
    rightHandTargetWorld: dirRight.target ?? opts.scriptedRightHandTarget ?? null,
    rightHandWeight: dirRight.target ? dirRight.weight : (opts.scriptedRightHandWeight ?? 0),
    headLookAtWorld: dirLook.target ?? opts.scriptedHeadLookAt ?? null,
    headLookAtWeight: dirLook.target ? dirLook.weight : (opts.scriptedHeadLookAtWeight ?? 0),
    style: opts.style,
    bodyOverride: opts.bodyOverride,
  });
}

function hashInt(seed: number): number {
  let x = (seed | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function pickSeeded<T>(arr: readonly T[], seed: number, salt: number): T {
  const h = hashInt(seed * 2654435761 + salt * 1013904223);
  return arr[h % arr.length];
}

const ALL_FACE_TYPES: readonly FaceTypeId[] = [
  'sharp_anime',
  'classic_toon',
  'deadpan_comedy',
  'feminine_lash',
];

/**
 * Resolves a Director Control pose preset & animSpeed multiplier into a V2 ScientistPose + walkPhase.
 */
export function resolveDirectorPose(
  basePose: ScientistPose,
  charOv: CharacterAnimOverride,
  baseWalkPhase: number,
  t: number,
): { pose: ScientistPose; walkPhase: number } {
  const speed = Math.max(0.2, charOv.animSpeed || 1.0);
  if (charOv.posePreset === 'auto') {
    return {
      pose: basePose,
      walkPhase: baseWalkPhase * speed,
    };
  }

  const at = t * speed;
  switch (charOv.posePreset) {
    case 'idle':
      return { pose: 'inspect', walkPhase: at * 1.4 };
    case 'walk':
      return { pose: 'walk', walkPhase: at * 5.2 };
    case 'rush':
      return { pose: 'rush', walkPhase: at * 8.4 };
    case 'think_walk':
      return { pose: 'think_walk', walkPhase: at * 4.4 };
    case 'arms_crossed':
      return { pose: 'arms_crossed', walkPhase: at * 1.8 };
    case 'wave':
      return { pose: 'wave_casual', walkPhase: at * 4.2 };
    case 'raise_hand':
    case 'point_up':
      return { pose: 'point_up', walkPhase: at * 2.4 };
    case 'cheer':
      return { pose: 'reveal_laugh', walkPhase: at * 4.8 };
    case 'chat_talk':
      return { pose: 'chat_talk', walkPhase: at * 4.0 };
    case 'point':
      return { pose: 'present', walkPhase: at * 2.6 };
    case 'facepalm':
      return { pose: 'panic_head', walkPhase: at * 4.6 };
    case 'drop_jaw':
      return { pose: 'drop_jaw', walkPhase: at * 2.4 };
    case 'sit':
      return { pose: 'sit_bench_pant', walkPhase: at * 3.0 };
    case 'crouch':
    case 'crouch_tie':
      return { pose: 'crouch_tie', walkPhase: at * 2.6 };
    case 'lean_back':
      return { pose: 'blown_back', walkPhase: at * 3.2 };
    case 'nervous_guard':
      return { pose: 'nervous_guard', walkPhase: at * 3.0 };
    case 'deep_inhale':
      return { pose: 'deep_inhale', walkPhase: 0.95 };
    case 'exhale_relief':
      return { pose: 'exhale_relief', walkPhase: 0.85 };
    case 'boxer_shadow':
      return { pose: 'boxer_shadow', walkPhase: at * 3.4 };
    case 'boxer_clash_gloves':
      return { pose: 'boxer_clash_gloves', walkPhase: at * 3.0 };
    case 'boxer_charge_hook':
      return { pose: 'boxer_charge_hook', walkPhase: 0.85 };
    case 'referee_halt':
      return { pose: 'referee_halt', walkPhase: at * 2.2 };
    case 'dance_ragdoll':
      return { pose: 'present', walkPhase: at * 5.0 };
    case 'ragdoll_flop':
      return { pose: 'inspect', walkPhase: at * 1.2 };
    default:
      return { pose: basePose, walkPhase: baseWalkPhase * speed };
  }
}

/**
 * Resolves modern V2 facial expressions AND legacy school E1..E10 codes cleanly.
 */
export function resolveDirectorExpression(
  baseExpr: ScientistExpression,
  baseHint: string,
  charOv: CharacterAnimOverride,
): { expression: ScientistExpression; hint: string; forceTalking: boolean } {
  const ov = charOv.expressionOverride;
  if (!ov || ov === 'auto') {
    return { expression: baseExpr, hint: baseHint, forceTalking: false };
  }

  switch (ov) {
    // Modern V2 curved-face moods
    case 'neutral':
      return { expression: 'focused', hint: 'neutral', forceTalking: false };
    case 'focused':
      return { expression: 'focused', hint: 'focused', forceTalking: false };
    case 'smirk':
    case 'smug':
    case 'proud':
      return { expression: 'proud', hint: 'smug', forceTalking: false };
    case 'happy':
      return { expression: 'happy', hint: 'happy', forceTalking: false };
    case 'angry':
      return { expression: 'strained', hint: 'angry', forceTalking: false };
    case 'strained':
      return { expression: 'strained', hint: 'strained', forceTalking: false };
    case 'shocked':
      return { expression: 'shocked', hint: 'shocked', forceTalking: false };
    case 'thinking':
      return { expression: 'thinking', hint: 'thinking', forceTalking: false };
    case 'exhausted':
      return { expression: 'exhausted', hint: 'exhausted', forceTalking: false };
    case 'eureka':
      return { expression: 'eureka', hint: 'eureka', forceTalking: false };
    case 'talking':
      return { expression: 'focused', hint: 'talking', forceTalking: true };
    case 'derp':
      return { expression: 'thinking', hint: 'derp', forceTalking: false };

    // Legacy E1..E10 school expressions (backward-compatible)
    case 'E1':
    case 'E1_wide':
      return { expression: 'focused', hint: 'neutral', forceTalking: false };
    case 'E2':
      return { expression: 'happy', hint: 'happy', forceTalking: false };
    case 'E3':
      return { expression: 'proud', hint: 'smug', forceTalking: false };
    case 'E4':
      return { expression: 'focused', hint: 'focused', forceTalking: false };
    case 'E5':
    case 'E5_light':
      return { expression: 'shocked', hint: 'shocked', forceTalking: false };
    case 'E6':
      return { expression: 'thinking', hint: 'derp', forceTalking: false };
    case 'E7':
      return { expression: 'exhausted', hint: 'exhausted', forceTalking: false };
    case 'E8':
      return { expression: 'thinking', hint: 'thinking', forceTalking: false };
    case 'E9':
      return { expression: 'strained', hint: 'angry', forceTalking: false };
    case 'E10':
      return { expression: 'happy', hint: 'happy', forceTalking: false };

    default:
      return { expression: baseExpr, hint: ov, forceTalking: false };
  }
}

const modelCache = new Map<string, ResolvedActorModel>();

/**
 * Resolves per-character V2 Model & Appearance overrides (Face Type, Body Type,
 * Verlet Hair Style/Bangs/Color, Outfit Style/Color, or one-click Randomize Actor seed).
 * Cached by deterministic key to keep 60fps zero-GC!
 */
export function resolveDirectorActorModel(
  actorKey: string,
  baseAppearance: CharacterAppearance,
  baseBody: BodyTypePreset,
  baseFaceType: FaceTypeId,
  baseVerletHair: VerletHairConfigInput | undefined,
  charOv: CharacterAnimOverride,
): ResolvedActorModel {
  const randNonce = charOv.randomSeedNonce ?? 0;
  const faceOv = charOv.faceTypeOverride ?? 'auto';
  const bodyOv = charOv.bodyTypeOverride ?? 'auto';
  const hairStyleOv = charOv.hairStyleOverride ?? 'auto';
  const hairBangsOv = charOv.hairBangsOverride ?? 'auto';
  const hairColorOv = charOv.hairColorOverride ?? 'auto';
  const outfitStyleOv = charOv.outfitStyleOverride ?? 'auto';
  const outfitColorOv = charOv.outfitColorOverride ?? 'auto';
  const clothGarmentOv = charOv.clothGarmentOverride ?? 'auto';
  const clothFabricOv = charOv.clothFabricOverride ?? 'auto';

  const hasAnyModelOv =
    randNonce > 0 ||
    faceOv !== 'auto' ||
    bodyOv !== 'auto' ||
    hairStyleOv !== 'auto' ||
    hairBangsOv !== 'auto' ||
    hairColorOv !== 'auto' ||
    outfitStyleOv !== 'auto' ||
    outfitColorOv !== 'auto' ||
    clothGarmentOv !== 'auto' ||
    clothFabricOv !== 'auto';

  if (!hasAnyModelOv) {
    return {
      appearance: baseAppearance,
      body: baseBody,
      faceType: baseFaceType,
      verletHair: baseVerletHair,
      verletCloth: inferAdaptiveClothForAppearance(baseAppearance),
    };
  }

  const cacheKey = `${actorKey}|${baseAppearance.id}|${randNonce}|${faceOv}|${bodyOv}|${hairStyleOv}|${hairBangsOv}|${hairColorOv}|${outfitStyleOv}|${outfitColorOv}|${clothGarmentOv}|${clothFabricOv}`;
  const cached = modelCache.get(cacheKey);
  if (cached) return cached;

  let appearance: CharacterAppearance = { ...baseAppearance };
  let body: BodyTypePreset = { ...baseBody };
  let faceType: FaceTypeId = baseFaceType;
  let verletHair: VerletHairConfigInput | undefined = baseVerletHair ? { ...baseVerletHair } : undefined;

  // 1. Deterministic full actor randomization when randomSeedNonce > 0
  if (randNonce > 0) {
    const rFace = pickSeeded(ALL_FACE_TYPES, randNonce, 1);
    const rBody = pickSeeded(BODY_TYPE_PRESETS, randNonce, 2);
    const nonBaldStyles = HAIR_TYPE_PRESETS.filter((h) => h.id !== 'bald');
    const rHair = pickSeeded(nonBaldStyles, randNonce, 3);
    const rBangs = pickSeeded(BANGS_TYPE_PRESETS, randNonce, 4);
    const rHairCol = pickSeeded(HAIR_COLOR_PRESETS, randNonce, 5);
    const rCloth = pickSeeded(CLOTHING_PRESETS, randNonce, 6);
    const rSwatch = pickSeeded(OUTFIT_COLOR_SWATCHES, randNonce, 7);

    faceType = rFace;
    body = { ...rBody };
    verletHair = {
      style: rHair.id,
      bangs: rBangs.id,
      seed: 10 + (hashInt(randNonce * 31) % 89),
      rootColor: rHairCol.rootColor,
      tipColor: rHairCol.tipColor,
      scrunchieColor: rHairCol.scrunchieColor,
      windStrength: baseVerletHair?.windStrength ?? 0.22,
      halftoneShadow: true,
    };
    appearance = {
      ...appearance,
      id: `${baseAppearance.id}_rand_${randNonce}`,
      hairColor: rHairCol.tipColor,
      hairStyle: 'bald',
      outfitStyle: rCloth.outfitStyle,
      footwearStyle: rCloth.footwearStyle,
      coatColor: rSwatch.coatColor,
      coatShadeColor: rSwatch.coatShadeColor,
      vestColor: rSwatch.vestColor,
      tieColor: rSwatch.tieColor,
    };
  }

  // 2. Explicit attribute overrides win over base/random
  if (faceOv !== 'auto' && ALL_FACE_TYPES.includes(faceOv as FaceTypeId)) {
    faceType = faceOv as FaceTypeId;
  }

  if (bodyOv !== 'auto') {
    const foundBody = BODY_TYPE_PRESETS.find((b) => b.id === bodyOv);
    if (foundBody) body = { ...foundBody };
  }

  if (hairStyleOv !== 'auto' || hairBangsOv !== 'auto' || hairColorOv !== 'auto') {
    const hairColPreset = HAIR_COLOR_PRESETS.find((c) => c.id === hairColorOv);
    const curHair: VerletHairConfigInput = verletHair ?? {
      style: 'spiky',
      bangs: 'swept',
      seed: 23,
      rootColor: '#1e1b24',
      tipColor: '#363345',
      scrunchieColor: '#475569',
      windStrength: 0.22,
      halftoneShadow: true,
    };
    verletHair = {
      ...curHair,
      style:
        hairStyleOv !== 'auto'
          ? (hairStyleOv as VerletHairStyleId)
          : curHair.style,
      bangs:
        hairBangsOv !== 'auto'
          ? (hairBangsOv as BangsPresetId)
          : curHair.bangs,
      rootColor: hairColPreset ? hairColPreset.rootColor : curHair.rootColor,
      tipColor: hairColPreset ? hairColPreset.tipColor : curHair.tipColor,
      scrunchieColor: hairColPreset ? hairColPreset.scrunchieColor : curHair.scrunchieColor,
    };
    appearance = {
      ...appearance,
      hairStyle: 'bald',
      hairColor: verletHair.tipColor,
    };
  }

  if (outfitStyleOv !== 'auto') {
    const cloth = CLOTHING_PRESETS.find((c) => c.id === outfitStyleOv);
    if (cloth) {
      appearance = {
        ...appearance,
        outfitStyle: cloth.outfitStyle,
        footwearStyle: cloth.footwearStyle,
      };
    }
  }

  if (outfitColorOv !== 'auto') {
    const swatch = OUTFIT_COLOR_SWATCHES.find((s) => s.id === outfitColorOv);
    if (swatch) {
      appearance = {
        ...appearance,
        coatColor: swatch.coatColor,
        coatShadeColor: swatch.coatShadeColor,
        vestColor: swatch.vestColor,
        tieColor: swatch.tieColor,
      };
    }
  }

  // 3. Adaptive Verlet Cloth Physics (Director override wins, otherwise adapts to outfit!)
  let verletCloth = inferAdaptiveClothForAppearance(appearance);
  if (clothGarmentOv !== 'auto') {
    const gId = clothGarmentOv as VerletClothGarmentId;
    if (gId === 'none') {
      verletCloth = undefined;
    } else {
      verletCloth = {
        garment: gId,
        fabric:
          clothFabricOv !== 'auto'
            ? (clothFabricOv as ClothFabricPresetId)
            : (verletCloth?.fabric ?? 'cotton'),
        primaryColor:
          gId === 'pleated_skirt'
            ? appearance.vestColor || '#3c3b4c'
            : appearance.coatColor || '#ffe01b',
        liningColor:
          gId === 'pleated_skirt'
            ? '#1e1b2e'
            : appearance.coatShadeColor || '#1e293b',
        trimColor: appearance.tieColor || appearance.vestColor || '#1e293b',
        gustStrength: 0.36,
        halftoneShadow: true,
      };
    }
  } else if (verletCloth && clothFabricOv !== 'auto') {
    verletCloth = {
      ...verletCloth,
      fabric: clothFabricOv as ClothFabricPresetId,
    };
  }

  const resolved: ResolvedActorModel = {
    appearance: {
      ...appearance,
      id: `${appearance.id}_${hashInt(cacheKey.length * 131 + randNonce)}`,
    },
    body,
    faceType,
    verletHair,
    verletCloth,
  };

  if (modelCache.size > 96) modelCache.clear();
  modelCache.set(cacheKey, resolved);
  return resolved;
}

export interface DirectorLightingRig {
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight?: THREE.Light;
  extraRimLights?: THREE.Light[];
  scene?: THREE.Scene;
  baseFogNear?: number;
  baseFogFar?: number;
  keyDist?: number;
}

/**
 * Applies Director Control Lighting overrides cleanly on top of any episode's scripted lights.
 * Returns sanitized `lightOv` so callers can also pass `shaftOpacityMul` and `freezeDesatMul`.
 */
export function applyDirectorLighting(
  overrides: DirectorOverrides | undefined,
  sceneId: number,
  rig: DirectorLightingRig,
): LightingSceneOverride | undefined {
  if (!overrides) return undefined;
  const rawLight = overrides.lights?.[sceneId];
  if (!rawLight) return undefined;
  const lightOv = getLightingOverride(overrides, sceneId);

  const dist = rig.keyDist ?? 9.2;
  const azRad = THREE.MathUtils.degToRad(lightOv.keyAzimuthDeg);
  const elRad = THREE.MathUtils.degToRad(lightOv.keyElevationDeg);
  rig.keyLight.position.set(
    Math.sin(azRad) * Math.cos(elRad) * dist,
    Math.sin(elRad) * dist,
    Math.cos(azRad) * Math.cos(elRad) * dist,
  );
  rig.keyLight.intensity *= lightOv.keyIntensityMul;
  if (lightOv.keyColorTint && /^#[0-9a-fA-F]{6}$/.test(lightOv.keyColorTint)) {
    _tintScratch.set(lightOv.keyColorTint);
    rig.keyLight.color.lerp(_tintScratch, 0.78);
  }

  rig.hemiLight.intensity *= lightOv.ambientIntensityMul;

  const rimMul = lightOv.rimIntensityMul ?? 1.0;
  if (rig.rimLight) {
    rig.rimLight.intensity *= rimMul;
  }
  if (rig.extraRimLights) {
    for (const l of rig.extraRimLights) {
      l.intensity *= rimMul;
    }
  }

  if (rig.scene?.fog instanceof THREE.Fog && rig.baseFogNear !== undefined && rig.baseFogFar !== undefined) {
    const fogMul = Math.max(0.05, lightOv.fogDensityMul ?? 1.0);
    // Higher fogDensityMul pulls fog closer (more atmospheric haze); 0 pushes fog far away
    if ((lightOv.fogDensityMul ?? 1.0) <= 0.02) {
      rig.scene.fog.near = 80;
      rig.scene.fog.far = 160;
    } else {
      rig.scene.fog.near = rig.baseFogNear / fogMul;
      rig.scene.fog.far = rig.baseFogFar / fogMul;
    }
  }

  return lightOv;
}

/**
 * Syncs `baseTransforms` with the current frame's scripted poses (so 3D Gizmo deltas stay accurate),
 * then applies Character Start->End movement paths, visibility (`hidden`), and Object Transform overrides
 * (`posDelta`, `rotX/Y/ZDelta`, `scaleMul`, `scaleXYZ`) to every editable object in the scene.
 */
export function applyDirectorObjectTransforms(
  editableObjects: Record<EditableObjectId, THREE.Object3D>,
  baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  >,
  overrides: DirectorOverrides | undefined,
  sceneId: number,
  u: number,
): void {
  const easeU = THREE.MathUtils.smoothstep(u, 0, 1);

  for (const id of Object.keys(editableObjects) as EditableObjectId[]) {
    const obj = editableObjects[id];
    if (!obj) continue;

    // Reset scale cleanly to 1 before capturing scripted base transform so repeated frames never compound!
    obj.scale.set(1, 1, 1);

    const base = baseTransforms[id];
    if (base) {
      base.pos.copy(obj.position);
      base.rotX = obj.rotation.x;
      base.rotY = obj.rotation.y;
      base.rotZ = obj.rotation.z;
      base.scale = 1;
    }

    if (!overrides) continue;

    const charOv = getCharacterOverride(overrides, sceneId, id);
    if (charOv.hidden) {
      obj.visible = false;
    }
    const kf = evaluateActorKeyframes(charOv.keyframes, u);
    if (kf.hasKeyframes) {
      obj.position.x += kf.posDelta[0];
      obj.position.y += kf.posDelta[1];
      obj.position.z += kf.posDelta[2];
      obj.rotation.y += kf.rotYDelta;
    } else {
      obj.position.x += charOv.moveEndDelta[0] * easeU;
      obj.position.y += charOv.moveEndDelta[1] * easeU;
      obj.position.z += charOv.moveEndDelta[2] * easeU;
      obj.rotation.y += charOv.endRotYDelta * easeU;
    }

    const rawOv = overrides.objects?.[sceneId]?.[id];
    if (rawOv) {
      const ov = getObjectOverride(overrides, sceneId, id);
      obj.position.x += ov.posDelta[0];
      obj.position.y += ov.posDelta[1];
      obj.position.z += ov.posDelta[2];
      obj.rotation.x += ov.rotXDelta ?? 0;
      obj.rotation.y += ov.rotYDelta;
      obj.rotation.z += ov.rotZDelta ?? 0;
      const sx = ov.scaleMul * (ov.scaleXYZ?.[0] ?? 1);
      const sy = ov.scaleMul * (ov.scaleXYZ?.[1] ?? 1);
      const sz = ov.scaleMul * (ov.scaleXYZ?.[2] ?? 1);
      obj.scale.set(sx, sy, sz);
    }
  }
}
