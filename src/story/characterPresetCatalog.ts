import type { CharacterAppearance, HeadgearStyle } from './studioTypes';
import type { ScientistExpression, ScientistPose } from '../three/toonCast';
import {
  BANGS_PRESET_ORDER,
  BANGS_PRESETS,
  type BangsPresetId,
  NON_BALD_HAIR_STYLES,
  randomizeExtraHairPreset,
  randomizeHairSeed,
  VERLET_HAIR_STYLE_META,
  type VerletHairSculptParams,
  type VerletHairStyleId,
} from '../three/verletHairSystem';
import type { ClothFabricPresetId, VerletClothGarmentId } from '../three/verletClothSystem';

export { randomizeHairSeed, VERLET_HAIR_STYLE_META };
export type {
  BangsPresetId,
  ClothFabricPresetId,
  VerletClothGarmentId,
  VerletHairSculptParams,
  VerletHairStyleId,
};

export type FaceTypeId = 'sharp_anime' | 'feminine_lash' | 'deadpan_comedy' | 'classic_toon';

export type FaceExpressionId =
  | 'neutral'
  | 'focused'
  | 'smirk'
  | 'happy'
  | 'angry'
  | 'shocked'
  | 'exhausted'
  | 'eureka'
  | 'talking';

export interface FaceExpressionOption {
  id: FaceExpressionId;
  label: string;
  exprHint: string;
  scientistExpr: ScientistExpression;
  isTalking?: boolean;
}

export interface FaceTypePreset {
  id: FaceTypeId;
  name: string;
  tagline: string;
  expressions: FaceExpressionOption[];
  defaultExpression: FaceExpressionId;
}

export type BodyTypePresetId =
  | 'slim_hero'
  | 'feminine'
  | 'sleek_athletic'
  | 'standard'
  | 'athletic_v'
  | 'tall_lanky'
  | 'broad_stocky'
  | 'heavyweight_herc'
  | 'chibi_short';

export interface BodyTypePreset {
  id: BodyTypePresetId;
  name: string;
  heightMul: number;
  torsoScaleX: number;
  torsoScaleY: number;
  torsoScaleZ: number;
  headScaleMul: number;
  limbThickness: number;
  /** Optional anatomical silhouette sculpt multipliers (reference turnaround proportions) */
  shoulderMul?: number;
  hipMul?: number;
  handFootMul?: number;
  earScale?: number;
}

export interface HairColorPreset {
  id: string;
  name: string;
  rootColor: string;
  tipColor: string;
  scrunchieColor: string;
}

export interface HairTypePreset {
  id: VerletHairStyleId;
  name: string;
  tagline: string;
  defaultBangs: BangsPresetId;
}

export interface BangsTypePreset {
  id: BangsPresetId;
  name: string;
}

export type ClothingPresetId =
  | 'open_box_jacket'
  | 'lilac_tee_skirt'
  | 'hoodie_casual'
  | 'casual_jacket'
  | 'athletic_crop'
  | 'civic_suit';

export interface ClothingPreset {
  id: ClothingPresetId;
  name: string;
  outfitStyle: NonNullable<CharacterAppearance['outfitStyle']>;
  footwearStyle: NonNullable<CharacterAppearance['footwearStyle']>;
  defaultHeadgear: HeadgearStyle;
  defaultColors: {
    coatColor: string;
    coatShadeColor: string;
    vestColor: string;
    tieColor: string;
  };
}

export interface OutfitColorSwatch {
  id: string;
  name: string;
  coatColor: string;
  coatShadeColor: string;
  vestColor: string;
  tieColor: string;
}

export type PresetAnimationId =
  | 'living_idle'
  | 'hands_on_hips'
  | 'arms_crossed'
  | 'confident_walk'
  | 'fast_run'
  | 'talk_gesture'
  | 'point_accuse'
  | 'shock_recoil'
  | 'head_shake'
  | 'hero_stare'
  | 'wand_cast'
  | 'grimoire_channel'
  | 'magic_beam_clash'
  | 'arcane_levitate';

export interface AnimationPreset {
  id: PresetAnimationId;
  name: string;
  pose: ScientistPose;
  speedMul: number;
  isTalking?: boolean;
  suggestedExpr?: FaceExpressionId;
}

export interface CharacterBuilderState {
  faceType: FaceTypeId;
  expression: FaceExpressionId;
  bodyType: BodyTypePresetId;
  hairStyle: VerletHairStyleId;
  hairBangs: BangsPresetId;
  hairSeed: number;
  hairFlex: number;
  hairParams?: Partial<VerletHairSculptParams>;
  hairColorId: string;
  clothingId: ClothingPresetId;
  outfitColorId: string;
  clothGarment: VerletClothGarmentId;
  clothFabric: ClothFabricPresetId;
  headgear: HeadgearStyle;
  animationId: PresetAnimationId;
  smoothMotion: boolean;
  steppedFps: number;
  windStrength: number;
}

export const FACE_TYPE_PRESETS: FaceTypePreset[] = [
  {
    id: 'sharp_anime',
    name: 'Sharp Serious',
    tagline: 'Angled upper lids, fierce brows, composed mouth, zero blush',
    defaultExpression: 'focused',
    expressions: [
      { id: 'focused', label: 'Focused', exprHint: 'focused', scientistExpr: 'focused' },
      { id: 'smirk', label: 'Smirk', exprHint: 'smug', scientistExpr: 'proud' },
      { id: 'angry', label: 'Intense', exprHint: 'angry', scientistExpr: 'strained' },
      { id: 'shocked', label: 'Tense', exprHint: 'shocked', scientistExpr: 'shocked' },
      { id: 'exhausted', label: 'Cold Tired', exprHint: 'exhausted', scientistExpr: 'exhausted' },
      { id: 'talking', label: 'Speaking', exprHint: 'focused', scientistExpr: 'focused', isTalking: true },
    ],
  },
  {
    id: 'feminine_lash',
    name: 'Feminine Winged',
    tagline: 'Sleek winged lashes, expressive brows, confident smile',
    defaultExpression: 'smirk',
    expressions: [
      { id: 'smirk', label: 'Confident', exprHint: 'smug', scientistExpr: 'proud' },
      { id: 'happy', label: 'Warm Smile', exprHint: 'happy', scientistExpr: 'happy' },
      { id: 'focused', label: 'Stern Glare', exprHint: 'focused', scientistExpr: 'focused' },
      { id: 'angry', label: 'Furious', exprHint: 'angry', scientistExpr: 'strained' },
      { id: 'shocked', label: 'Startled', exprHint: 'shocked', scientistExpr: 'shocked' },
      { id: 'talking', label: 'Talking', exprHint: 'neutral', scientistExpr: 'focused', isTalking: true },
    ],
  },
  {
    id: 'deadpan_comedy',
    name: 'Deadpan Dry',
    tagline: 'Half-lidded flat eyes, dry comic brows, deadpan expression',
    defaultExpression: 'neutral',
    expressions: [
      { id: 'neutral', label: 'Blank Stare', exprHint: 'neutral', scientistExpr: 'thinking' },
      { id: 'exhausted', label: 'Over It', exprHint: 'exhausted', scientistExpr: 'exhausted' },
      { id: 'smirk', label: 'Dry Smirk', exprHint: 'smug', scientistExpr: 'proud' },
      { id: 'angry', label: 'Unimpressed', exprHint: 'angry', scientistExpr: 'focused' },
      { id: 'shocked', label: 'Snap Wide', exprHint: 'shocked', scientistExpr: 'shocked' },
      { id: 'talking', label: 'Deadpan Talk', exprHint: 'neutral', scientistExpr: 'thinking', isTalking: true },
    ],
  },
  {
    id: 'classic_toon',
    name: 'Classic Toon',
    tagline: 'Lively expressive cartoon eyes with bouncy comedy reactions',
    defaultExpression: 'happy',
    expressions: [
      { id: 'happy', label: 'Bright Grin', exprHint: 'happy', scientistExpr: 'happy' },
      { id: 'neutral', label: 'Friendly', exprHint: 'neutral', scientistExpr: 'focused' },
      { id: 'eureka', label: 'Idea Spark', exprHint: 'eureka', scientistExpr: 'eureka' },
      { id: 'shocked', label: 'Pop-Out', exprHint: 'shocked', scientistExpr: 'shocked' },
      { id: 'angry', label: 'Fired Up', exprHint: 'angry', scientistExpr: 'strained' },
      { id: 'talking', label: 'Animated', exprHint: 'happy', scientistExpr: 'happy', isTalking: true },
    ],
  },
];

export const BODY_TYPE_PRESETS: BodyTypePreset[] = [
  {
    id: 'slim_hero',
    name: 'Slim Hero',
    heightMul: 1.0,
    torsoScaleX: 1.0,
    torsoScaleY: 1.0,
    torsoScaleZ: 0.96,
    headScaleMul: 0.98,
    limbThickness: 0.62,
    shoulderMul: 1.04,
    hipMul: 0.92,
    handFootMul: 1.04,
    earScale: 1.0,
  },
  {
    id: 'feminine',
    name: 'Feminine',
    heightMul: 0.97,
    torsoScaleX: 0.9,
    torsoScaleY: 0.98,
    torsoScaleZ: 0.9,
    headScaleMul: 1.0,
    limbThickness: 0.56,
    shoulderMul: 0.88,
    hipMul: 1.16,
    handFootMul: 0.96,
    earScale: 0.94,
  },
  {
    id: 'sleek_athletic',
    name: 'Sleek Agile',
    heightMul: 1.02,
    torsoScaleX: 0.92,
    torsoScaleY: 1.03,
    torsoScaleZ: 0.9,
    headScaleMul: 0.95,
    limbThickness: 0.58,
    shoulderMul: 0.96,
    hipMul: 1.12,
    handFootMul: 1.02,
    earScale: 0.96,
  },
  {
    id: 'standard',
    name: 'Standard',
    heightMul: 1.0,
    torsoScaleX: 1.02,
    torsoScaleY: 1.0,
    torsoScaleZ: 1.0,
    headScaleMul: 1.0,
    limbThickness: 0.72,
    shoulderMul: 1.02,
    hipMul: 1.0,
    handFootMul: 1.02,
    earScale: 1.0,
  },
  {
    id: 'athletic_v',
    name: 'Heroic V-Taper',
    heightMul: 1.05,
    torsoScaleX: 1.14,
    torsoScaleY: 1.04,
    torsoScaleZ: 1.04,
    headScaleMul: 0.94,
    limbThickness: 0.76,
    shoulderMul: 1.24,
    hipMul: 0.88,
    handFootMul: 1.08,
    earScale: 1.0,
  },
  {
    id: 'tall_lanky',
    name: 'Tall Lanky',
    heightMul: 1.11,
    torsoScaleX: 0.88,
    torsoScaleY: 1.08,
    torsoScaleZ: 0.88,
    headScaleMul: 0.91,
    limbThickness: 0.54,
    shoulderMul: 0.94,
    hipMul: 0.9,
    handFootMul: 1.04,
    earScale: 1.04,
  },
  {
    id: 'broad_stocky',
    name: 'Broad Stocky',
    heightMul: 0.98,
    torsoScaleX: 1.2,
    torsoScaleY: 0.98,
    torsoScaleZ: 1.12,
    headScaleMul: 0.96,
    limbThickness: 0.82,
    shoulderMul: 1.28,
    hipMul: 1.08,
    handFootMul: 1.12,
    earScale: 1.06,
  },
  {
    id: 'heavyweight_herc',
    name: 'Heavyweight Herc',
    heightMul: 1.08,
    torsoScaleX: 1.34,
    torsoScaleY: 1.02,
    torsoScaleZ: 1.22,
    headScaleMul: 0.88,
    limbThickness: 0.94,
    shoulderMul: 1.48,
    hipMul: 0.94,
    handFootMul: 1.22,
    earScale: 1.02,
  },
  {
    id: 'chibi_short',
    name: 'Chibi 4-Head',
    heightMul: 0.86,
    torsoScaleX: 1.02,
    torsoScaleY: 0.9,
    torsoScaleZ: 1.02,
    headScaleMul: 1.22,
    limbThickness: 0.66,
    shoulderMul: 0.92,
    hipMul: 1.06,
    handFootMul: 1.28,
    earScale: 1.12,
  },
];

export const HAIR_TYPE_PRESETS: HairTypePreset[] = [
  ...NON_BALD_HAIR_STYLES.map((id) => ({
    id,
    name: VERLET_HAIR_STYLE_META[id].name,
    tagline: VERLET_HAIR_STYLE_META[id].tagline,
    defaultBangs: VERLET_HAIR_STYLE_META[id].defaultBangs,
  })),
  {
    id: 'bald',
    name: VERLET_HAIR_STYLE_META.bald.name,
    tagline: VERLET_HAIR_STYLE_META.bald.tagline,
    defaultBangs: VERLET_HAIR_STYLE_META.bald.defaultBangs,
  },
];

export const BANGS_TYPE_PRESETS: BangsTypePreset[] = BANGS_PRESET_ORDER.map((id) => ({
  id,
  name: BANGS_PRESETS[id].label,
}));

export const HAIR_COLOR_PRESETS: HairColorPreset[] = [
  { id: 'golden_blonde', name: 'Hero Blonde', rootColor: '#c9a124', tipColor: '#f5dc5c', scrunchieColor: '#2ea64f' },
  { id: 'cream_blonde', name: 'Cream Blonde', rootColor: '#a68c58', tipColor: '#eed8a8', scrunchieColor: '#e85870' },
  { id: 'chestnut_brown', name: 'Chestnut', rootColor: '#362319', tipColor: '#6b4531', scrunchieColor: '#9e4356' },
  { id: 'jet_black', name: 'Obsidian', rootColor: '#131624', tipColor: '#2e344b', scrunchieColor: '#e11d48' },
  { id: 'silver_white', name: 'Silver Ash', rootColor: '#8d9cb5', tipColor: '#e2e9f4', scrunchieColor: '#38bdf8' },
  { id: 'sakura_pink', name: 'Sakura Pink', rootColor: '#b0567d', tipColor: '#f2a8c6', scrunchieColor: '#fb7185' },
  { id: 'aqua_teal', name: 'Aqua Teal', rootColor: '#2c8a91', tipColor: '#69d9dc', scrunchieColor: '#38bdf8' },
  { id: 'crimson_red', name: 'Crimson Red', rootColor: '#7c222a', tipColor: '#d94854', scrunchieColor: '#f59e0b' },
];

export const CLOTHING_PRESETS: ClothingPreset[] = [
  {
    id: 'open_box_jacket',
    name: 'Open Box Jacket',
    outfitStyle: 'superpower_time',
    footwearStyle: 'pointed_yellow',
    defaultHeadgear: 'heart_headband',
    defaultColors: {
      coatColor: '#ffe01b',
      coatShadeColor: '#e5be00',
      vestColor: '#111116',
      tieColor: '#2ea64f',
    },
  },
  {
    id: 'lilac_tee_skirt',
    name: 'Tee & Pleated Skirt',
    outfitStyle: 'lilac_tee_skirt',
    footwearStyle: 'sleek_black',
    defaultHeadgear: 'none',
    defaultColors: {
      coatColor: '#c7a4e0',
      coatShadeColor: '#a682c4',
      vestColor: '#3c3b4c',
      tieColor: '#9e4356',
    },
  },
  {
    id: 'hoodie_casual',
    name: 'Street Hoodie',
    outfitStyle: 'hoodie',
    footwearStyle: 'sneaker',
    defaultHeadgear: 'none',
    defaultColors: {
      coatColor: '#3b82f6',
      coatShadeColor: '#1d4ed8',
      vestColor: '#1e293b',
      tieColor: '#f8fafc',
    },
  },
  {
    id: 'casual_jacket',
    name: 'Casual Jacket',
    outfitStyle: 'casual_jacket',
    footwearStyle: 'sneaker',
    defaultHeadgear: 'none',
    defaultColors: {
      coatColor: '#f59e0b',
      coatShadeColor: '#b45309',
      vestColor: '#1e293b',
      tieColor: '#38bdf8',
    },
  },
  {
    id: 'athletic_crop',
    name: 'Athletic Sport',
    outfitStyle: 'gym_crop',
    footwearStyle: 'sneaker',
    defaultHeadgear: 'none',
    defaultColors: {
      coatColor: '#f43f5e',
      coatShadeColor: '#be123c',
      vestColor: '#1e293b',
      tieColor: '#f8fafc',
    },
  },
  {
    id: 'civic_suit',
    name: 'Tailored Suit',
    outfitStyle: 'mayor_suit',
    footwearStyle: 'sleek_black',
    defaultHeadgear: 'none',
    defaultColors: {
      coatColor: '#1e293b',
      coatShadeColor: '#0f172a',
      vestColor: '#334155',
      tieColor: '#dc2626',
    },
  },
];

export const OUTFIT_COLOR_SWATCHES: OutfitColorSwatch[] = [
  { id: 'gold_hero', name: 'Hero Gold', coatColor: '#ffe01b', coatShadeColor: '#e5be00', vestColor: '#111116', tieColor: '#2ea64f' },
  { id: 'lilac_chic', name: 'Soft Lilac', coatColor: '#c7a4e0', coatShadeColor: '#a682c4', vestColor: '#3c3b4c', tieColor: '#9e4356' },
  { id: 'cobalt_street', name: 'Cobalt Blue', coatColor: '#3b82f6', coatShadeColor: '#1d4ed8', vestColor: '#0f172a', tieColor: '#f8fafc' },
  { id: 'crimson_pop', name: 'Crimson', coatColor: '#ef4444', coatShadeColor: '#b91c1c', vestColor: '#18181b', tieColor: '#fde047' },
  { id: 'emerald_calm', name: 'Emerald', coatColor: '#10b981', coatShadeColor: '#047857', vestColor: '#1e293b', tieColor: '#fef08a' },
  { id: 'slate_noir', name: 'Charcoal', coatColor: '#334155', coatShadeColor: '#1e293b', vestColor: '#0f172a', tieColor: '#38bdf8' },
];

export const ANIMATION_PRESETS: AnimationPreset[] = [
  { id: 'living_idle', name: 'Living Idle', pose: 'inspect', speedMul: 1.0 },
  { id: 'hands_on_hips', name: 'Hands on Hips', pose: 'inspect', speedMul: 1.0 },
  { id: 'arms_crossed', name: 'Arms Crossed', pose: 'arms_crossed', speedMul: 1.0 },
  { id: 'confident_walk', name: 'Smooth Walk', pose: 'walk', speedMul: 1.0 },
  { id: 'fast_run', name: 'Dynamic Run', pose: 'rush', speedMul: 1.2 },
  { id: 'talk_gesture', name: 'Talk & Gesture', pose: 'chat_talk', speedMul: 1.0, isTalking: true },
  { id: 'point_accuse', name: 'Point / Present', pose: 'point_up', speedMul: 1.0 },
  { id: 'shock_recoil', name: 'Shock Recoil', pose: 'drop_jaw', speedMul: 1.0, suggestedExpr: 'shocked' },
  { id: 'head_shake', name: 'Head Shake', pose: 'head_shake', speedMul: 1.1 },
  { id: 'hero_stare', name: 'Serious Stare', pose: 'face_stare', speedMul: 1.0 },
  { id: 'wand_cast', name: 'Wand Cast', pose: 'wand_cast', speedMul: 1.0, suggestedExpr: 'focused' },
  { id: 'grimoire_channel', name: 'Grimoire Channel', pose: 'grimoire_channel', speedMul: 1.0, suggestedExpr: 'eureka' },
  { id: 'magic_beam_clash', name: 'Spell Clash', pose: 'magic_beam_clash', speedMul: 1.1, suggestedExpr: 'angry' },
  { id: 'arcane_levitate', name: 'Arcane Levitate', pose: 'arcane_levitate', speedMul: 1.0, suggestedExpr: 'smirk' },
];

export interface StarterCharacterCombo {
  id: string;
  name: string;
  accentHex: string;
  state: CharacterBuilderState;
}

export const STARTER_CHARACTER_COMBOS: StarterCharacterCombo[] = [
  {
    id: 'mc_superpower_time',
    name: 'MC Superpower Time',
    accentHex: '#ffe01b',
    state: {
      faceType: 'sharp_anime',
      expression: 'focused',
      bodyType: 'slim_hero',
      hairStyle: 'spiky',
      hairBangs: 'swept',
      hairSeed: 11,
      hairFlex: 0.95,
      hairColorId: 'golden_blonde',
      clothingId: 'open_box_jacket',
      outfitColorId: 'gold_hero',
      clothGarment: 'open_jacket',
      clothFabric: 'cotton',
      headgear: 'heart_headband',
      animationId: 'living_idle',
      smoothMotion: true,
      steppedFps: 60,
      windStrength: 0.42,
    },
  },
  {
    id: 'female_lilac',
    name: 'Female Stickman (Lilac)',
    accentHex: '#c7a4e0',
    state: {
      faceType: 'feminine_lash',
      expression: 'smirk',
      bodyType: 'feminine',
      hairStyle: 'ponytail',
      hairBangs: 'swept',
      hairSeed: 5,
      hairFlex: 1.05,
      hairColorId: 'chestnut_brown',
      clothingId: 'lilac_tee_skirt',
      outfitColorId: 'lilac_chic',
      clothGarment: 'pleated_skirt',
      clothFabric: 'cotton',
      headgear: 'none',
      animationId: 'hands_on_hips',
      smoothMotion: true,
      steppedFps: 60,
      windStrength: 0.52,
    },
  },
  {
    id: 'deadpan_worker',
    name: 'Deadpan Narrator',
    accentHex: '#38bdf8',
    state: {
      faceType: 'deadpan_comedy',
      expression: 'neutral',
      bodyType: 'tall_lanky',
      hairStyle: 'bob',
      hairBangs: 'swept',
      hairSeed: 17,
      hairFlex: 1.0,
      hairColorId: 'jet_black',
      clothingId: 'civic_suit',
      outfitColorId: 'slate_noir',
      clothGarment: 'trench_coat',
      clothFabric: 'wool',
      headgear: 'none',
      animationId: 'arms_crossed',
      smoothMotion: true,
      steppedFps: 60,
      windStrength: 0.34,
    },
  },
  {
    id: 'street_runner',
    name: 'Street Hoodie',
    accentHex: '#3b82f6',
    state: {
      faceType: 'classic_toon',
      expression: 'happy',
      bodyType: 'standard',
      hairStyle: 'messy',
      hairBangs: 'choppy',
      hairSeed: 27,
      hairFlex: 1.0,
      hairColorId: 'crimson_red',
      clothingId: 'hoodie_casual',
      outfitColorId: 'cobalt_street',
      clothGarment: 'draped_poncho',
      clothFabric: 'cotton',
      headgear: 'none',
      animationId: 'confident_walk',
      smoothMotion: true,
      steppedFps: 60,
      windStrength: 0.48,
    },
  },
];

export function getFaceTypePreset(id: FaceTypeId): FaceTypePreset {
  return FACE_TYPE_PRESETS.find((f) => f.id === id) ?? FACE_TYPE_PRESETS[0];
}

export function getBodyTypePreset(id: BodyTypePresetId): BodyTypePreset {
  return BODY_TYPE_PRESETS.find((b) => b.id === id) ?? BODY_TYPE_PRESETS[0];
}

export function getHairColorPreset(id: string): HairColorPreset {
  return HAIR_COLOR_PRESETS.find((h) => h.id === id) ?? HAIR_COLOR_PRESETS[0];
}

export function getClothingPreset(id: ClothingPresetId): ClothingPreset {
  return CLOTHING_PRESETS.find((c) => c.id === id) ?? CLOTHING_PRESETS[0];
}

export function getOutfitColorSwatch(id: string): OutfitColorSwatch {
  return OUTFIT_COLOR_SWATCHES.find((o) => o.id === id) ?? OUTFIT_COLOR_SWATCHES[0];
}

export function getAnimationPreset(id: PresetAnimationId): AnimationPreset {
  return ANIMATION_PRESETS.find((a) => a.id === id) ?? ANIMATION_PRESETS[0];
}

/**
 * Builds a CharacterAppearance directly from a CharacterBuilderState for Stickman3DRig.
 */
export function buildAppearanceFromBuilderState(
  state: CharacterBuilderState,
): CharacterAppearance {
  const clothing = getClothingPreset(state.clothingId);
  const outfitCol = getOutfitColorSwatch(state.outfitColorId);
  const hairCol = getHairColorPreset(state.hairColorId);

  return {
    id: `custom_${state.clothingId}_${state.hairStyle}`,
    name: `${clothing.name} Character`,
    skinColor: '#ffffff',
    hairColor: hairCol.tipColor,
    coatColor: outfitCol.coatColor,
    coatShadeColor: outfitCol.coatShadeColor,
    vestColor: outfitCol.vestColor,
    tieColor: outfitCol.tieColor,
    headgear: state.headgear,
    hatColor: outfitCol.tieColor,
    hatBandColor: outfitCol.coatColor,
    glasses: false,
    mustache: false,
    outfitStyle: clothing.outfitStyle,
    hairStyle: 'bald', // Handled dynamically by VerletHairRig!
    footwearStyle: clothing.footwearStyle,
  };
}

/**
 * Generates a complete randomized background Extra character (V2 hair without side ponytail,
 * bangs cut, deterministic flow seed, hair palette, face type, body proportions, and casual outfit).
 */
export function randomizeExtraCharacterState(
  current?: CharacterBuilderState,
): CharacterBuilderState {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const hair = randomizeExtraHairPreset();
  const hairCol = pick(HAIR_COLOR_PRESETS);
  const faceMeta = pick(FACE_TYPE_PRESETS);
  const expr = pick(faceMeta.expressions);
  const body = pick(BODY_TYPE_PRESETS);
  // Pick varied everyday/casual outfits for background extras (exclude hero open_box_jacket)
  const extraOutfits = CLOTHING_PRESETS.filter((c) => c.id !== 'open_box_jacket');
  const clothing = pick(extraOutfits);
  const outfitCol = pick(OUTFIT_COLOR_SWATCHES);
  const extraAnims: PresetAnimationId[] = [
    'living_idle',
    'hands_on_hips',
    'arms_crossed',
    'confident_walk',
    'talk_gesture',
  ];

  const extraGarments: VerletClothGarmentId[] = [
    'none',
    'open_jacket',
    'pleated_skirt',
    'trench_coat',
    'split_tunic',
    'hoodie_hem',
    'hero_cape',
    'draped_poncho',
  ];
  const extraFabrics: ClothFabricPresetId[] = ['cotton', 'silk', 'wool'];

  return {
    faceType: faceMeta.id,
    expression: expr.id,
    bodyType: body.id,
    hairStyle: hair.style,
    hairBangs: hair.bangs,
    hairSeed: hair.seed,
    hairFlex: Number((0.88 + Math.random() * 0.28).toFixed(2)),
    hairParams: hair.params,
    hairColorId: hairCol.id,
    clothingId: clothing.id,
    outfitColorId: outfitCol.id,
    clothGarment:
      clothing.id === 'lilac_tee_skirt'
        ? 'pleated_skirt'
        : clothing.id === 'hoodie_casual'
          ? 'hoodie_hem'
          : pick(extraGarments),
    clothFabric: pick(extraFabrics),
    headgear: 'none',
    animationId: pick(extraAnims),
    smoothMotion: current?.smoothMotion ?? true,
    steppedFps: current?.steppedFps ?? 60,
    windStrength: current?.windStrength ?? 0.42,
  };
}
