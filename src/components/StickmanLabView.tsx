import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Dice5,
  Footprints,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Volume2,
  VolumeX,
  Wand2,
  Wind,
  Zap,
} from 'lucide-react';
import {
  getStickmanStylePresetConfig,
  isPlanBStylePreset,
  STICKMAN_STYLE_PRESETS,
  StickmanComicEmote,
  StickmanStyleConfig,
  StickmanStylePresetId,
} from '../story/directorStore';
import {
  ANIMATION_PRESETS,
  BANGS_TYPE_PRESETS,
  BODY_TYPE_PRESETS,
  buildAppearanceFromBuilderState,
  CharacterBuilderState,
  CLOTHING_PRESETS,
  FACE_TYPE_PRESETS,
  FaceTypeId,
  getAnimationPreset,
  getBodyTypePreset,
  getClothingPreset,
  getFaceTypePreset,
  getHairColorPreset,
  HAIR_COLOR_PRESETS,
  HAIR_TYPE_PRESETS,
  OUTFIT_COLOR_SWATCHES,
  randomizeExtraCharacterState,
  randomizeHairSeed,
  STARTER_CHARACTER_COMBOS,
  VERLET_HAIR_STYLE_META,
} from '../story/characterPresetCatalog';
import type { HeadgearStyle } from '../story/studioTypes';
import { updateOutlineBoilState } from '../three/shaders';
import {
  ShowcaseActionId,
  ShowcaseStickmanRig,
  ShowcaseStickmanSpec,
} from '../three/stickmanStyleEngine';
import type { FaceRendererMode } from '../three/curvedAnimeFaceRig';
import { Stickman3DRig } from '../three/stickman3DRig';
import { getLocomotionCadenceHz } from '../three/locomotionEngine';
import {
  CLOTH_FABRIC_PRESETS,
  type ClothFabricPresetId,
  VERLET_CLOTH_GARMENT_LIST,
} from '../three/verletClothSystem';
import { createToonGradient } from '../three/shaders';
import {
  createRuneCircleTexture,
  MAGIC_ELEMENT_LIST,
  MAGIC_ELEMENT_PALETTES,
  type MagicElementId,
} from '../three/magicWeaponsAndAssets';
import {
  ALL_CROSS_ELEMENT_COMBOS,
  ElementalMagicArena,
  type ElementalReactionSpec,
  getElementalReaction,
} from '../three/elementalMagicSystem';
import type { ScientistPose } from '../three/toonCast';
import {
  LOW_POLY_CHARACTER_CATALOG,
  LOW_POLY_EXPRESSION_LIST,
  LOW_POLY_POSE_LIST,
  type LowPolyCharacterId,
  LowPolyCharacterRig,
  type LowPolyExpressionId,
  type LowPolyPoseId,
} from '../three/lowPolyCharacterRig';

interface StickmanLabViewProps {
  activeStyle: StickmanStyleConfig;
  activeProjectTitle: string;
  onApplyStyleToEpisode: (style: StickmanStyleConfig) => void;
}

type StudioLabMode =
  | 'lowpoly_models'
  | 'magic_arena'
  | 'walk_run_lab'
  | 'preset_builder'
  | 'plan_b_lineup';
type LowPolyFocusId = 'duo' | LowPolyCharacterId;
type MagicWeaponLoadout = 'magic_wand' | 'grimoire' | 'grimoire_and_wand';
type MagicCastPoseId = 'wand_cast' | 'grimoire_channel' | 'magic_beam_clash' | 'arcane_levitate';
type BuilderTabId = 'face' | 'hair' | 'body_outfit' | 'motion';
type LabFocusMode = 'lineup' | StickmanStylePresetId;
type LocoCameraId = 'three_quarter' | 'side' | 'front' | 'low_hero';
type LocoGaitPresetId = 'idle' | 'casual_walk' | 'brisk_walk' | 'jog' | 'sprint' | 'auto_cycle';

const MAGIC_CAST_POSES: Array<{ id: MagicCastPoseId; label: string }> = [
  { id: 'wand_cast', label: 'Wand Cast' },
  { id: 'grimoire_channel', label: 'Grimoire Channel' },
  { id: 'magic_beam_clash', label: 'Spell Clash' },
  { id: 'arcane_levitate', label: 'Arcane Levitate' },
];

const MAGIC_WEAPON_OPTIONS: Array<{ id: MagicWeaponLoadout; label: string }> = [
  { id: 'magic_wand', label: 'Magic Wand' },
  { id: 'grimoire', label: 'Grimoire' },
  { id: 'grimoire_and_wand', label: 'Wand + Grimoire' },
];

const LOCO_GAIT_PRESETS: Array<{ id: LocoGaitPresetId; label: string; speed: number }> = [
  { id: 'idle', label: 'Idle', speed: 0.0 },
  { id: 'casual_walk', label: 'Casual Walk', speed: 0.48 },
  { id: 'brisk_walk', label: 'Brisk Walk', speed: 0.80 },
  { id: 'jog', label: 'Jog', speed: 1.15 },
  { id: 'sprint', label: 'Sprint', speed: 1.50 },
  { id: 'auto_cycle', label: 'Auto Idle→Run', speed: 0.80 },
];

const LOCO_TIME_SCALES: Array<{ value: number; label: string }> = [
  { value: 0.25, label: '0.25×' },
  { value: 0.5, label: '0.5×' },
  { value: 1.0, label: '1.0×' },
];

const LOCO_CAMERAS: Array<{
  id: LocoCameraId;
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}> = [
  { id: 'three_quarter', label: '3/4 Follow', pos: [2.45, 1.32, 2.05], target: [0, 0.86, 0.06] },
  { id: 'side', label: 'Side Profile', pos: [3.25, 1.02, 0.06], target: [0, 0.82, 0.06] },
  { id: 'front', label: 'Front', pos: [0.0, 1.24, 3.15], target: [0, 0.88, 0.0] },
  { id: 'low_hero', label: 'Low Hero', pos: [1.95, 0.62, 2.25], target: [0, 0.92, 0.06] },
];

const TRACK_TILE_METERS = 2.0;

function createRunwayTrackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Matte charcoal athletic track surface
    ctx.fillStyle = '#182032';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle longitudinal grain
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let x = 0; x < 512; x += 16) {
      ctx.fillRect(x, 0, 2, 512);
    }

    // Outer cyan/amber lane edges
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(22, 0, 8, 512);
    ctx.fillRect(482, 0, 8, 512);

    // Inner foot-guide rails (makes zero foot-slide crystal clear!)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(190, 0, 3, 512);
    ctx.fillRect(319, 0, 3, 512);

    // Calibrated 0.5m cross-stripes (4 divisions per 2.0m tile)
    for (let i = 0; i < 4; i++) {
      const y = i * 128;
      ctx.fillStyle = i === 0 ? 'rgba(248, 250, 252, 0.42)' : 'rgba(148, 163, 184, 0.16)';
      ctx.fillRect(38, y, 436, i === 0 ? 5 : 2);
    }

    // Subtle forward direction chevron in center lane
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const cy of [96, 352]) {
      ctx.beginPath();
      ctx.moveTo(222, cy - 16);
      ctx.lineTo(256, cy + 20);
      ctx.lineTo(290, cy - 16);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 9);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

const _footLeftWorldScratch = new THREE.Vector3();
const _footRightWorldScratch = new THREE.Vector3();

interface PedestalSlot {
  preset: StickmanStylePresetId;
  shortTitle: string;
  subLabel: string;
  accentHex: string;
  position: [number, number, number];
  yaw: number;
  spec: ShowcaseStickmanSpec;
}

const PLAN_B_SLOTS: PedestalSlot[] = [
  {
    preset: 'plan_b_wire',
    shortTitle: 'B1 · WIRE',
    subLabel: 'THIN INK TEARDROP',
    accentHex: '#38bdf8',
    position: [-3.4, 0, 0.52],
    yaw: 0.24,
    spec: {
      id: 'lab_b1_wire',
      preset: 'plan_b_wire',
      bodyShape: 'wire_teardrop',
      shirtColor: '#e0f2fe',
      pantsColor: '#1e293b',
      skinColor: '#f5c7a3',
      accentColor: '#38bdf8',
      sneakerColor: '#38bdf8',
      hairStyle: 'spiky',
      seedIndex: 0,
    },
  },
  {
    preset: 'plan_b_jacket',
    shortTitle: 'B2 · JACKET',
    subLabel: 'CROPPED BOX JACKET',
    accentHex: '#f59e0b',
    position: [-1.72, 0, 0.14],
    yaw: 0.12,
    spec: {
      id: 'lab_b2_jacket',
      preset: 'plan_b_jacket',
      bodyShape: 'cropped_jacket',
      shirtColor: '#fef3c7',
      pantsColor: '#334155',
      skinColor: '#eab68c',
      accentColor: '#f59e0b',
      sneakerColor: '#f59e0b',
      hairStyle: 'bangs',
      seedIndex: 1,
    },
  },
  {
    preset: 'plan_b_lanky',
    shortTitle: 'B3 · LANKY',
    subLabel: 'TALL SKETCH NOODLE',
    accentHex: '#a78bfa',
    position: [0, 0, 0],
    yaw: 0,
    spec: {
      id: 'lab_b3_lanky',
      preset: 'plan_b_lanky',
      bodyShape: 'lanky_lean',
      shirtColor: '#ede9fe',
      pantsColor: '#1e1b4b',
      skinColor: '#dfa173',
      accentColor: '#a78bfa',
      sneakerColor: '#8b5cf6',
      hairStyle: 'quiff',
      seedIndex: 2,
    },
  },
  {
    preset: 'plan_b_chibi',
    shortTitle: 'B4 · BELL',
    subLabel: 'CHIBI BELL TUNIC',
    accentHex: '#fb7185',
    position: [1.72, 0, 0.14],
    yaw: -0.12,
    spec: {
      id: 'lab_b4_chibi',
      preset: 'plan_b_chibi',
      bodyShape: 'bell_tunic',
      shirtColor: '#ffe4e6',
      pantsColor: '#334155',
      skinColor: '#f3c9a6',
      accentColor: '#fb7185',
      sneakerColor: '#fb7185',
      hairStyle: 'bob',
      seedIndex: 3,
    },
  },
  {
    preset: 'plan_b_hero',
    shortTitle: 'B5 · V-HERO',
    subLabel: 'SHARP V-TRIANGLE',
    accentHex: '#10b981',
    position: [3.4, 0, 0.52],
    yaw: -0.24,
    spec: {
      id: 'lab_b5_hero',
      preset: 'plan_b_hero',
      bodyShape: 'v_triangle_hero',
      shirtColor: '#d1fae5',
      pantsColor: '#0f172a',
      skinColor: '#cc895a',
      accentColor: '#10b981',
      sneakerColor: '#10b981',
      hairStyle: 'hero_spikes',
      seedIndex: 4,
    },
  },
];

const ACTION_OPTIONS: { id: ShowcaseActionId; label: string }[] = [
  { id: 'idle_talk', label: 'Idle & Talk' },
  { id: 'walk', label: 'Walk' },
  { id: 'shocked', label: 'Shocked Pop-Out' },
  { id: 'cheer', label: 'Cheer Jump' },
  { id: 'facepalm', label: 'Facepalm' },
];

const FPS_OPTIONS: { fps: number; label: string }[] = [
  { fps: 12, label: '12 fps' },
  { fps: 16, label: '16 fps' },
  { fps: 24, label: '24 fps' },
  { fps: 60, label: '60 fps Smooth' },
];

const LIMB_THICKNESS_OPTIONS: { value: number; label: string }[] = [
  { value: 0.45, label: 'Ultra-Thin' },
  { value: 0.58, label: 'Slim' },
  { value: 0.76, label: 'Medium' },
  { value: 1.0, label: 'Thick' },
];

const EMOTE_OPTIONS: { id: StickmanComicEmote; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'sweat', label: 'Sweat' },
  { id: 'lightbulb', label: 'Idea Bulb' },
  { id: 'sparks', label: 'Sparks' },
  { id: 'dizzy', label: 'Dizzy' },
  { id: 'none', label: 'Off' },
];

const WIND_OPTIONS: { value: number; label: string }[] = [
  { value: 0.1, label: 'Calm' },
  { value: 0.45, label: 'Breeze' },
  { value: 1.15, label: 'Windy' },
  { value: 2.2, label: 'Gust' },
];

const HEADGEAR_OPTIONS: { id: HeadgearStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'heart_headband', label: 'Heart Band' },
  { id: 'headband', label: 'Headband' },
  { id: 'visor', label: 'Visor' },
];

function createPedestalPlaqueTexture(
  title: string,
  subtitle: string,
  accentHex: string,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f1422';
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, c.width, 14);

    ctx.font = '800 50px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, c.width / 2, 72);

    ctx.font = '600 24px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(subtitle, c.width / 2, 124);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(2, 6, 18, 0.72)');
    g.addColorStop(0.55, 'rgba(2, 6, 18, 0.32)');
    g.addColorStop(1, 'rgba(2, 6, 18, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPedestalMesh(
  title: string,
  subtitle: string,
  accentHex: string,
  shadowTex: THREE.CanvasTexture,
  disposables: Array<{ dispose(): void }>,
  showPlaque = true,
): { group: THREE.Group; hitMesh: THREE.Mesh; ringMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const baseGeo = new THREE.CylinderGeometry(0.68, 0.74, 0.14, 36);
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#1b2234',
    roughness: 0.78,
    metalness: 0.15,
  });
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = -0.07;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  const ringGeo = new THREE.TorusGeometry(0.685, 0.016, 10, 40);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = -0.002;
  group.add(ringMesh);

  const shadowGeo = new THREE.PlaneGeometry(1.05, 1.05);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  group.add(shadowMesh);

  if (showPlaque) {
    const plaqueTex = createPedestalPlaqueTexture(title, subtitle, accentHex);
    const plaqueGeo = new THREE.PlaneGeometry(0.76, 0.24);
    const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex });
    const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaqueMesh.position.set(0, -0.04, 0.78);
    plaqueMesh.rotation.x = -0.58;
    group.add(plaqueMesh);
    disposables.push(plaqueTex, plaqueGeo, plaqueMat);
  }

  const hitGeo = new THREE.CylinderGeometry(0.68, 0.68, 2.0, 14);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = 0.9;
  group.add(hitMesh);

  disposables.push(
    baseGeo,
    baseMat,
    ringGeo,
    ringMat,
    shadowGeo,
    shadowMat,
    hitGeo,
    hitMat,
  );

  return { group, hitMesh, ringMat };
}

export const StickmanLabView: React.FC<StickmanLabViewProps> = ({
  activeStyle,
  activeProjectTitle,
  onApplyStyleToEpisode,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const initialPreset: StickmanStylePresetId = isPlanBStylePreset(activeStyle.preset)
    ? activeStyle.preset === 'plan_b_halftone'
      ? 'plan_b_jacket'
      : activeStyle.preset
    : 'plan_b_wire';

  const [labMode, setLabMode] = useState<StudioLabMode>('preset_builder');
  const [useSeamlessBody, setUseSeamlessBody] = useState<boolean>(true);
  const [useSolidHair, setUseSolidHair] = useState<boolean>(true);
  const [showExperimentalLowPoly, setShowExperimentalLowPoly] = useState<boolean>(false);
  const [lowPolyFocus, setLowPolyFocus] = useState<LowPolyFocusId>('duo');
  const [lowPolyPose, setLowPolyPose] = useState<LowPolyPoseId>('hands_on_hips');
  const [lowPolyExpr, setLowPolyExpr] = useState<LowPolyExpressionId>('confident');
  const [lowPolyFlatShading, setLowPolyFlatShading] = useState<boolean>(true);
  const [lowPolyShowProps, setLowPolyShowProps] = useState<boolean>(true);
  const [lowPolyWind, setLowPolyWind] = useState<number>(0.42);
  const [lowPolyAutoTurntable, setLowPolyAutoTurntable] = useState<boolean>(false);

  const [builderTab, setBuilderTab] = useState<BuilderTabId>('hair');
  const [builder, setBuilder] = useState<CharacterBuilderState>(
    () => STARTER_CHARACTER_COMBOS[0].state,
  );
  const [activeComboId, setActiveComboId] = useState<string>(STARTER_CHARACTER_COMBOS[0].id);

  // Magic Weapons & Elemental Collision Arena state
  const [magicElemA, setMagicElemA] = useState<MagicElementId>('fire');
  const [magicElemB, setMagicElemB] = useState<MagicElementId>('water');
  const [magicWeaponA, setMagicWeaponA] = useState<MagicWeaponLoadout>('magic_wand');
  const [magicWeaponB, setMagicWeaponB] = useState<MagicWeaponLoadout>('grimoire');
  const [magicPose, setMagicPose] = useState<MagicCastPoseId>('wand_cast');
  const [magicAutoClash, setMagicAutoClash] = useState<boolean>(true);
  const [magicCycleAll, setMagicCycleAll] = useState<boolean>(false);
  const [magicTimeScale, setMagicTimeScale] = useState<number>(1.0);
  const [magicSoundOn, setMagicSoundOn] = useState<boolean>(true);
  const [lastReaction, setLastReaction] = useState<ElementalReactionSpec>(
    () => getElementalReaction('fire', 'water'),
  );
  const [builderMagicProp, setBuilderMagicProp] = useState<'none' | MagicWeaponLoadout>('none');
  const magicActionQueueRef = useRef<Array<'clash' | 'cast_a' | 'cast_b' | 'place_field_b' | 'clear'>>([]);

  // Walk & Run Locomotion Lab state
  const [locoGaitPreset, setLocoGaitPreset] = useState<LocoGaitPresetId>('brisk_walk');
  const [locoSpeed, setLocoSpeed] = useState<number>(0.80);
  const [locoTimeScale, setLocoTimeScale] = useState<number>(1.0);
  const [locoPaused, setLocoPaused] = useState<boolean>(false);
  const [locoUseGroundedIK, setLocoUseGroundedIK] = useState<boolean>(true);
  const [locoCameraId, setLocoCameraId] = useState<LocoCameraId>('three_quarter');
  const [showClothColliders, setShowClothColliders] = useState<boolean>(false);
  const [faceRendererMode, setFaceRendererMode] = useState<FaceRendererMode>('curved_anime');

  const [focusMode, setFocusMode] = useState<LabFocusMode>('lineup');
  const [action, setAction] = useState<ShowcaseActionId>('idle_talk');
  const [customStyle, setCustomStyle] = useState<StickmanStyleConfig>(() => ({
    ...getStickmanStylePresetConfig(initialPreset),
    ...activeStyle,
    preset: initialPreset,
  }));
  const [limbOverrideAll, setLimbOverrideAll] = useState<boolean>(false);
  const [impulseNonce, setImpulseNonce] = useState(0);
  const [dockOpen, setDockOpen] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [appliedToast, setAppliedToast] = useState(false);

  const builderRigRef = useRef<Stickman3DRig | null>(null);
  const whipSignRef = useRef<number>(1);
  const pointerLookRef = useRef<number>(0);

  const liveStateRef = useRef({
    labMode,
    useSeamlessBody,
    useSolidHair,
    lowPolyFocus,
    lowPolyPose,
    lowPolyExpr,
    lowPolyFlatShading,
    lowPolyShowProps,
    lowPolyWind,
    lowPolyAutoTurntable,
    builder,
    magicElemA,
    magicElemB,
    magicWeaponA,
    magicWeaponB,
    magicPose,
    magicAutoClash,
    magicCycleAll,
    magicTimeScale,
    magicSoundOn,
    builderMagicProp,
    locoGaitPreset,
    locoSpeed,
    locoTimeScale,
    locoPaused,
    locoUseGroundedIK,
    showClothColliders,
    faceRendererMode,
    focusMode,
    action,
    customStyle,
    limbOverrideAll,
    impulseNonce,
  });
  liveStateRef.current = {
    labMode,
    useSeamlessBody,
    useSolidHair,
    lowPolyFocus,
    lowPolyPose,
    lowPolyExpr,
    lowPolyFlatShading,
    lowPolyShowProps,
    lowPolyWind,
    lowPolyAutoTurntable,
    builder,
    magicElemA,
    magicElemB,
    magicWeaponA,
    magicWeaponB,
    magicPose,
    magicAutoClash,
    magicCycleAll,
    magicTimeScale,
    magicSoundOn,
    builderMagicProp,
    locoGaitPreset,
    locoSpeed,
    locoTimeScale,
    locoPaused,
    locoUseGroundedIK,
    showClothColliders,
    faceRendererMode,
    focusMode,
    action,
    customStyle,
    limbOverrideAll,
    impulseNonce,
  };

  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    lerping: boolean;
  }>({
    pos: new THREE.Vector3(0.42, 1.38, 2.75),
    target: new THREE.Vector3(0, 0.94, 0),
    lerping: false,
  });

  const activeFaceTypeMeta = useMemo(() => getFaceTypePreset(builder.faceType), [builder.faceType]);
  const activePresetMeta = useMemo(() => {
    const id: StickmanStylePresetId =
      focusMode === 'lineup' ? customStyle.preset : focusMode;
    return (
      STICKMAN_STYLE_PRESETS.find((p) => p.id === id) ??
      STICKMAN_STYLE_PRESETS[1]
    );
  }, [focusMode, customStyle.preset]);

  const selectLocoCamera = (camId: LocoCameraId) => {
    setLocoCameraId(camId);
    const preset = LOCO_CAMERAS.find((c) => c.id === camId) ?? LOCO_CAMERAS[0];
    cameraGoalRef.current.pos.set(...preset.pos);
    cameraGoalRef.current.target.set(...preset.target);
    cameraGoalRef.current.lerping = true;
  };

  const selectLocoGaitPreset = (presetId: LocoGaitPresetId) => {
    setLocoGaitPreset(presetId);
    setLocoPaused(false);
    const meta = LOCO_GAIT_PRESETS.find((g) => g.id === presetId);
    if (meta && presetId !== 'auto_cycle') {
      setLocoSpeed(meta.speed);
    }
  };

  const selectLowPolyFocus = (nextFocus: LowPolyFocusId) => {
    setLowPolyFocus(nextFocus);
    if (nextFocus === 'duo') {
      cameraGoalRef.current.pos.set(0.0, 1.38, 3.45);
      cameraGoalRef.current.target.set(0.0, 0.92, 0.0);
    } else if (nextFocus === 'lowpoly_gwen') {
      setLowPolyPose('hands_on_hips');
      cameraGoalRef.current.pos.set(-0.62, 1.32, 2.38);
      cameraGoalRef.current.target.set(-0.78, 0.92, 0.0);
    } else {
      setLowPolyPose('scholar_present');
      cameraGoalRef.current.pos.set(0.62, 1.34, 2.48);
      cameraGoalRef.current.target.set(0.78, 0.94, 0.0);
    }
    cameraGoalRef.current.lerping = true;
  };

  const switchLabMode = (nextMode: StudioLabMode) => {
    setLabMode(nextMode);
    if (nextMode === 'lowpoly_models') {
      selectLowPolyFocus(lowPolyFocus);
    } else if (nextMode === 'magic_arena') {
      cameraGoalRef.current.pos.set(0.0, 2.05, 5.15);
      cameraGoalRef.current.target.set(0, 1.02, 0);
      cameraGoalRef.current.lerping = true;
    } else if (nextMode === 'walk_run_lab') {
      selectLocoCamera(locoCameraId);
    } else if (nextMode === 'preset_builder') {
      cameraGoalRef.current.pos.set(0.42, 1.38, 2.75);
      cameraGoalRef.current.target.set(0, 0.94, 0);
      cameraGoalRef.current.lerping = true;
    } else if (focusMode === 'lineup') {
      cameraGoalRef.current.pos.set(0, 2.02, 6.85);
      cameraGoalRef.current.target.set(0, 0.94, 0.1);
      cameraGoalRef.current.lerping = true;
    }
  };

  const selectFocus = (nextMode: LabFocusMode) => {
    setFocusMode(nextMode);
    if (nextMode === 'lineup') {
      cameraGoalRef.current.pos.set(0, 2.02, 6.85);
      cameraGoalRef.current.target.set(0, 0.94, 0.1);
      cameraGoalRef.current.lerping = true;
      return;
    }

    const presetCfg = getStickmanStylePresetConfig(nextMode);
    setCustomStyle((prev) => ({
      ...presetCfg,
      steppedFps: nextMode === 'classic' ? 60 : prev.steppedFps,
      steppedAnimation: nextMode === 'classic' ? false : prev.steppedFps < 60,
      comicEmoteOverride: prev.comicEmoteOverride,
    }));
    setLimbOverrideAll(false);

    const slot = PLAN_B_SLOTS.find((s) => s.preset === nextMode);
    if (slot) {
      cameraGoalRef.current.pos.set(
        slot.position[0] * 0.92,
        1.46,
        slot.position[2] + 2.68,
      );
      cameraGoalRef.current.target.set(slot.position[0], 0.96, slot.position[2]);
      cameraGoalRef.current.lerping = true;
    } else {
      cameraGoalRef.current.pos.set(0, 1.46, 2.75);
      cameraGoalRef.current.target.set(0, 0.96, 0);
      cameraGoalRef.current.lerping = true;
    }
  };

  const handleSelectFaceType = (faceType: FaceTypeId) => {
    const meta = getFaceTypePreset(faceType);
    setActiveComboId('');
    setBuilder((prev) => ({
      ...prev,
      faceType,
      expression: meta.expressions.some((e) => e.id === prev.expression)
        ? prev.expression
        : meta.defaultExpression,
    }));
  };

  const handleSelectCombo = (comboId: string) => {
    const combo = STARTER_CHARACTER_COMBOS.find((c) => c.id === comboId);
    if (!combo) return;
    setActiveComboId(combo.id);
    setBuilder({ ...combo.state });
    // Small celebratory head-turn so the user immediately sees the Verlet hair respond!
    setTimeout(() => {
      builderRigRef.current?.triggerHeadWhip(1);
    }, 40);
  };

  const handleHeadWhip = () => {
    whipSignRef.current *= -1;
    builderRigRef.current?.triggerHeadWhip(whipSignRef.current);
  };

  const handleHop = () => {
    builderRigRef.current?.triggerHop();
  };

  const handleResetView = () => {
    if (labMode === 'lowpoly_models') {
      selectLowPolyFocus(lowPolyFocus);
      return;
    }
    if (labMode === 'magic_arena') {
      cameraGoalRef.current.pos.set(0.0, 2.05, 5.15);
      cameraGoalRef.current.target.set(0, 1.02, 0);
      cameraGoalRef.current.lerping = true;
      return;
    }
    if (labMode === 'walk_run_lab') {
      selectLocoCamera(locoCameraId);
      return;
    }
    if (labMode === 'preset_builder') {
      cameraGoalRef.current.pos.set(0.42, 1.38, 2.75);
      cameraGoalRef.current.target.set(0, 0.94, 0);
      cameraGoalRef.current.lerping = true;
      return;
    }
    selectFocus(focusMode);
  };

  const handleSetFps = (fps: number) => {
    setCustomStyle((prev) => ({
      ...prev,
      steppedFps: fps,
      steppedAnimation: fps < 60,
    }));
  };

  const handleSetLimbThickness = (val: number) => {
    setLimbOverrideAll(true);
    setCustomStyle((prev) => ({
      ...prev,
      limbThickness: val,
    }));
  };

  const handleApplyToEpisode = () => {
    const targetPreset: StickmanStylePresetId =
      labMode === 'preset_builder'
        ? customStyle.preset
        : focusMode === 'lineup'
          ? customStyle.preset
          : focusMode;
    const basePreset = getStickmanStylePresetConfig(targetPreset);
    const fps = labMode === 'preset_builder' ? builder.steppedFps : customStyle.steppedFps;
    const styleToApply: StickmanStyleConfig = {
      ...customStyle,
      preset: targetPreset,
      bodyShape: basePreset.bodyShape,
      steppedFps: fps,
      steppedAnimation: fps < 60,
    };
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 1800);
    onApplyStyleToEpisode(styleToApply);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const disposables: Array<{ dispose(): void }> = [];

    let isSoftwareGl = false;
    try {
      const probeCanvas = document.createElement('canvas');
      const probeGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
      if (probeGl) {
        const dbg = probeGl.getExtension('WEBGL_debug_renderer_info');
        const rendererStr = dbg
          ? String(probeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
          : '';
        if (/swiftshader|llvmpipe|mesa|softpipe|lavapipe|microsoft basic render/i.test(rendererStr)) {
          isSoftwareGl = true;
        }
      }
    } catch {
      isSoftwareGl = false;
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(container.clientWidth || 960, container.clientHeight || 600);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c111d');
    scene.fog = new THREE.Fog('#0c111d', 11, 28);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    disposables.push(pmrem, envTex);

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 960) / Math.max(1, container.clientHeight || 600),
      0.1,
      60,
    );
    camera.position.set(0.42, 1.38, 2.75);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.94, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.35;
    controls.maxDistance = 11.5;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minPolarAngle = 0.2;
    controls.update();

    const stopCameraLerp = () => {
      cameraGoalRef.current.lerping = false;
    };
    controls.addEventListener('start', stopCameraLerp);

    // Three-point studio lighting tailored to sculpted hair creases & crisp toon faces
    const hemiLight = new THREE.HemisphereLight('#e0f2fe', '#1e293b', 0.98);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff7eb', 2.25);
    keyLight.position.set(4.2, 7.2, 6.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -3;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 1.3);
    rimLight.position.set(-4.8, 4.4, -4.8);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight('#fef3c7', 0.68);
    fillLight.position.set(-3.8, 2.4, 4.6);
    scene.add(fillLight);

    // Dark Slate Studio Floor + Subtle Architectural Grid
    const floorGeo = new THREE.CircleGeometry(18, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.88,
      metalness: 0.08,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.14;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridHelper = new THREE.GridHelper(22, 22, '#243047', '#172033');
    gridHelper.position.y = -0.135;
    scene.add(gridHelper);
    disposables.push(floorGeo, floorMat);

    const contactShadowTex = createContactShadowTex();
    disposables.push(contactShadowTex);

    // =========================================================================
    // GROUP 0: SHARED CHARACTER STAGE (PRESET BUILDER PEDESTAL + WALK/RUN TREADMILL)
    // =========================================================================
    const builderGroup = new THREE.Group();
    scene.add(builderGroup);

    const builderPed = buildPedestalMesh(
      'SEAMLESS STUDIO',
      'SKINNED BODY & SOLID HAIR',
      '#38bdf8',
      contactShadowTex,
      disposables,
      false,
    );
    builderGroup.add(builderPed.group);

    // Infinite-scrolling Studio Runway & Speed-Marker Bollards for Walk & Run Test Demo
    const locomotionTrackGroup = new THREE.Group();
    builderGroup.add(locomotionTrackGroup);

    const trackTex = createRunwayTrackTexture(renderer.capabilities.getMaxAnisotropy());
    const runwayGeo = new THREE.BoxGeometry(2.55, 0.14, 18.0);
    const runwaySideMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.72,
      metalness: 0.25,
    });
    const runwayTopMat = new THREE.MeshStandardMaterial({
      map: trackTex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const runwayMesh = new THREE.Mesh(runwayGeo, [
      runwaySideMat,
      runwaySideMat,
      runwayTopMat,
      runwaySideMat,
      runwaySideMat,
      runwaySideMat,
    ]);
    runwayMesh.position.set(0, -0.07, 0);
    runwayMesh.receiveShadow = true;
    locomotionTrackGroup.add(runwayMesh);

    // Side metallic curb rails framing the treadmill deck
    const railGeo = new THREE.BoxGeometry(0.08, 0.06, 18.0);
    const railMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.4,
      metalness: 0.65,
    });
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(side * 1.315, -0.02, 0);
      rail.receiveShadow = true;
      locomotionTrackGroup.add(rail);
    }

    // Scrolling speed-reference bollards along both track flanks (synced to exact groundSpeedMps!)
    const postCount = 8;
    const postSpacing = 2.0;
    const postSpan = postCount * postSpacing;
    const bollardShaftGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.62, 12);
    const bollardBaseGeo = new THREE.CylinderGeometry(0.072, 0.085, 0.06, 14);
    const bollardGlowGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.09, 12);
    const bollardMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.45,
      metalness: 0.55,
    });
    const bollardGlowMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#38bdf8',
      emissiveIntensity: 0.85,
      roughness: 0.3,
    });
    const speedPosts: THREE.Group[] = [];
    for (let i = 0; i < postCount; i++) {
      const z0 = -postSpan * 0.5 + i * postSpacing;
      for (const side of [-1, 1]) {
        const post = new THREE.Group();
        post.position.set(side * 1.54, 0, z0);
        const base = new THREE.Mesh(bollardBaseGeo, bollardMat);
        base.position.y = -0.11;
        const shaft = new THREE.Mesh(bollardShaftGeo, bollardMat);
        shaft.position.y = 0.21;
        const band = new THREE.Mesh(bollardGlowGeo, bollardGlowMat);
        band.position.y = 0.42;
        post.add(base, shaft, band);
        locomotionTrackGroup.add(post);
        speedPosts.push(post);
      }
    }

    // Dynamic per-foot contact shadows (lock directly under left & right shoes!)
    const footShadowGeo = new THREE.PlaneGeometry(0.36, 0.44);
    footShadowGeo.rotateX(-Math.PI / 2);
    const footShadowMatL = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const footShadowMatR = footShadowMatL.clone();
    const footShadowL = new THREE.Mesh(footShadowGeo, footShadowMatL);
    const footShadowR = new THREE.Mesh(footShadowGeo, footShadowMatR);
    footShadowL.position.y = 0.004;
    footShadowR.position.y = 0.004;
    locomotionTrackGroup.add(footShadowL, footShadowR);

    disposables.push(
      trackTex,
      runwayGeo,
      runwaySideMat,
      runwayTopMat,
      railGeo,
      railMat,
      bollardShaftGeo,
      bollardBaseGeo,
      bollardGlowGeo,
      bollardMat,
      bollardGlowMat,
      footShadowGeo,
      footShadowMatL,
      footShadowMatR,
    );

    const initApp = buildAppearanceFromBuilderState(liveStateRef.current.builder);
    const builderRig = new Stickman3DRig(initApp);
    builderGroup.add(builderRig.root);
    builderRigRef.current = builderRig;

    // =========================================================================
    // GROUP 1: ALL 5 PLAN B COMIC HALFTONE DESIGNS (B1 THROUGH B5)
    // =========================================================================
    const lineupGroup = new THREE.Group();
    lineupGroup.visible = false;
    scene.add(lineupGroup);

    const hitTargets: Array<{ mesh: THREE.Mesh; preset: StickmanStylePresetId }> = [];
    const planEntries: Array<{
      slot: PedestalSlot;
      rig: ShowcaseStickmanRig;
      ringMat: THREE.MeshStandardMaterial;
    }> = [];

    for (const slot of PLAN_B_SLOTS) {
      const ped = buildPedestalMesh(
        slot.shortTitle,
        slot.subLabel,
        slot.accentHex,
        contactShadowTex,
        disposables,
      );
      ped.group.position.set(slot.position[0], slot.position[1], slot.position[2]);
      ped.group.rotation.y = slot.yaw;
      lineupGroup.add(ped.group);

      const rig = new ShowcaseStickmanRig(slot.spec);
      ped.group.add(rig.group);

      hitTargets.push({ mesh: ped.hitMesh, preset: slot.preset });
      planEntries.push({ slot, rig, ringMat: ped.ringMat });
    }

    // =========================================================================
    // GROUP 2: CLASSIC BASELINE SOLO COMPARISON PEDESTAL
    // =========================================================================
    const classicSoloGroup = new THREE.Group();
    classicSoloGroup.visible = false;
    scene.add(classicSoloGroup);
    const classicPed = buildPedestalMesh(
      'CLASSIC',
      'ORIGINAL RIG BASELINE',
      '#64748b',
      contactShadowTex,
      disposables,
    );
    classicSoloGroup.add(classicPed.group);
    const classicRig = new ShowcaseStickmanRig({
      id: 'lab_classic',
      preset: 'classic',
      bodyShape: 'wire_teardrop',
      shirtColor: '#f4f1ea',
      pantsColor: '#8a8f98',
      skinColor: '#eab68c',
      accentColor: '#64748b',
      sneakerColor: '#1e293b',
      hairStyle: 'spiky',
      seedIndex: 6,
    });
    classicPed.group.add(classicRig.group);

    // =========================================================================
    // GROUP 3: MAGIC WEAPONS & 5-ELEMENT COLLISION ARENA
    // =========================================================================
    const magicArenaGroup = new THREE.Group();
    magicArenaGroup.visible = liveStateRef.current.labMode === 'magic_arena';
    scene.add(magicArenaGroup);

    const magicToonGrad = createToonGradient([75, 145, 215, 255]);

    // Circular arcane dueling dais
    const daisGeo = new THREE.CylinderGeometry(2.75, 2.95, 0.14, 48);
    const daisMat = new THREE.MeshStandardMaterial({
      color: '#172033',
      roughness: 0.72,
      metalness: 0.18,
    });
    const daisMesh = new THREE.Mesh(daisGeo, daisMat);
    daisMesh.position.y = -0.07;
    daisMesh.receiveShadow = true;
    magicArenaGroup.add(daisMesh);

    const daisTrimGeo = new THREE.TorusGeometry(2.78, 0.032, 12, 64);
    daisTrimGeo.rotateX(Math.PI / 2);
    const daisTrimMat = new THREE.MeshStandardMaterial({
      color: '#d9a441',
      emissive: '#784e12',
      emissiveIntensity: 0.45,
      roughness: 0.32,
      metalness: 0.72,
    });
    const daisTrim = new THREE.Mesh(daisTrimGeo, daisTrimMat);
    daisTrim.position.y = 0.005;
    magicArenaGroup.add(daisTrim);

    // Rotating central arcane collision sigil
    const centerSigilTex = createRuneCircleTexture('#fbbf24', '#f59e0b');
    const centerSigilGeo = new THREE.PlaneGeometry(2.1, 2.1);
    centerSigilGeo.rotateX(-Math.PI / 2);
    const centerSigilMat = new THREE.MeshBasicMaterial({
      map: centerSigilTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const centerSigil = new THREE.Mesh(centerSigilGeo, centerSigilMat);
    centerSigil.position.y = 0.008;
    magicArenaGroup.add(centerSigil);

    // Dual mage casters facing each other across the collision center
    const casterAApp = buildAppearanceFromBuilderState({
      ...STARTER_CHARACTER_COMBOS[0].state,
      clothingId: 'open_box_jacket',
      outfitColorId: 'crimson_pop',
    });
    const casterBApp = buildAppearanceFromBuilderState({
      ...STARTER_CHARACTER_COMBOS[1].state,
      clothingId: 'lilac_tee_skirt',
      outfitColorId: 'cobalt_street',
    });

    const casterARig = new Stickman3DRig(casterAApp);
    casterARig.root.position.set(-1.82, 0, 0);
    magicArenaGroup.add(casterARig.root);

    const casterBRig = new Stickman3DRig(casterBApp);
    casterBRig.root.position.set(1.82, 0, 0);
    magicArenaGroup.add(casterBRig.root);

    const mageShadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
    mageShadowGeo.rotateX(-Math.PI / 2);
    const mageShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const mageShadowA = new THREE.Mesh(mageShadowGeo, mageShadowMat);
    mageShadowA.position.set(-1.82, 0.004, 0);
    const mageShadowB = new THREE.Mesh(mageShadowGeo, mageShadowMat);
    mageShadowB.position.set(1.82, 0.004, 0);
    magicArenaGroup.add(mageShadowA, mageShadowB);

    const elementalArena = new ElementalMagicArena(magicToonGrad);
    elementalArena.onReaction = (spec) => setLastReaction(spec);
    magicArenaGroup.add(elementalArena.group);

    const _castOriginA = new THREE.Vector3();
    const _castOriginB = new THREE.Vector3();
    const _clashTarget = new THREE.Vector3(0, 1.04, 0);
    let magicAutoTimer = 0.45;
    let magicCastBoostA = 0;
    let magicCastBoostB = 0;
    let magicComboCycleIdx = 0;

    disposables.push(
      daisGeo,
      daisMat,
      daisTrimGeo,
      daisTrimMat,
      centerSigilTex,
      centerSigilGeo,
      centerSigilMat,
      mageShadowGeo,
      mageShadowMat,
    );

    // =========================================================================
    // GROUP 4: CUTE LOW-POLY CHARACTER SHOWCASE (GWEN + OLD SCHOLAR)
    // =========================================================================
    const lowPolyGroup = new THREE.Group();
    scene.add(lowPolyGroup);

    const gwenPed = buildPedestalMesh(
      'GWEN · LOW-POLY',
      'CUTE AGILE SUIT & UNDERCUT',
      '#ec4899',
      contactShadowTex,
      disposables,
      false,
    );
    gwenPed.group.position.set(-0.78, 0, 0);
    lowPolyGroup.add(gwenPed.group);

    const scholarPed = buildPedestalMesh(
      'OLD SCHOLAR · LOW-POLY',
      'FACETED HOOD, BEARD & TOMES',
      '#f59e0b',
      contactShadowTex,
      disposables,
      false,
    );
    scholarPed.group.position.set(0.78, 0, 0);
    lowPolyGroup.add(scholarPed.group);

    const lowPolyGwenRig = new LowPolyCharacterRig('lowpoly_gwen', true);
    lowPolyGwenRig.root.position.set(-0.78, 0, 0);
    lowPolyGroup.add(lowPolyGwenRig.root);

    const lowPolyScholarRig = new LowPolyCharacterRig('lowpoly_scholar', true);
    lowPolyScholarRig.root.position.set(0.78, 0, 0);
    lowPolyGroup.add(lowPolyScholarRig.root);

    // Raycast click-to-focus in Plan B Lineup + subtle pointer look in Preset Builder
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerMove = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerLookRef.current = THREE.MathUtils.clamp(nx, -1, 1);
    };
    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist > 6) return;
      if (liveStateRef.current.labMode !== 'plan_b_lineup') return;
      if (liveStateRef.current.focusMode === 'classic') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        hitTargets.map((h) => h.mesh),
        false,
      );
      if (hits.length > 0) {
        const matched = hitTargets.find((h) => h.mesh === hits[0].object);
        if (matched) {
          selectFocus(matched.preset);
        }
      }
    };
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Software-WebGL-friendly frame pacing (gl.fenceSync + 80ms cooldown)
    const gl = renderer.getContext() as WebGL2RenderingContext;
    let rafId = 0;
    let timerId = 0;
    let disposed = false;

    const afterDraw = (next: () => void) => {
      if (disposed) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(next);
        return;
      }
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        timerId = window.setTimeout(() => {
          if (!disposed) rafId = requestAnimationFrame(next);
        }, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.TIMEOUT_EXPIRED) {
          timerId = window.setTimeout(poll, 16);
        } else {
          gl.deleteSync(sync);
          timerId = window.setTimeout(() => {
            if (!disposed) rafId = requestAnimationFrame(next);
          }, 80);
        }
      };
      timerId = window.setTimeout(poll, 16);
    };

    const startTime = performance.now();
    let prevTime = startTime;
    let cachedBuilderAppKey = '';
    let cachedBuilderAppearance = initApp;
    let locoSmoothSpeed = liveStateRef.current.locoSpeed;
    let locoCycle = 0;
    let locoAutoClock = 0;
    let locoTrackScrollZ = 0;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawTimeSec = (now - startTime) * 0.001;
      const dt = Math.min(0.05, Math.max(0.004, (now - prevTime) * 0.001));
      prevTime = now;

      const {
        labMode: curLabMode,
        useSeamlessBody: curUseSeamlessBody,
        useSolidHair: curUseSolidHair,
        lowPolyFocus: curLowPolyFocus,
        lowPolyPose: curLowPolyPose,
        lowPolyExpr: curLowPolyExpr,
        lowPolyFlatShading: curLowPolyFlat,
        lowPolyShowProps: curLowPolyProps,
        lowPolyWind: curLowPolyWind,
        lowPolyAutoTurntable: curLowPolySpin,
        builder: curBuilder,
        magicElemA: curMagicElemA,
        magicElemB: curMagicElemB,
        magicWeaponA: curMagicWeaponA,
        magicWeaponB: curMagicWeaponB,
        magicPose: curMagicPose,
        magicAutoClash: curMagicAutoClash,
        magicCycleAll: curMagicCycleAll,
        magicTimeScale: curMagicTimeScale,
        magicSoundOn: curMagicSoundOn,
        builderMagicProp: curBuilderMagicProp,
        locoGaitPreset: curLocoPreset,
        locoSpeed: curLocoSpeed,
        locoTimeScale: curLocoTimeScale,
        locoPaused: curLocoPaused,
        locoUseGroundedIK: curUseGroundedIK,
        showClothColliders: curShowColliders,
        faceRendererMode: curFaceRendererMode,
        focusMode: mode,
        action: curAction,
        customStyle: curStyle,
        limbOverrideAll: overrideLimbs,
        impulseNonce: curImpulse,
      } = liveStateRef.current;

      const isLowPolyMode = curLabMode === 'lowpoly_models';
      const isMagicArenaMode = curLabMode === 'magic_arena';
      const isWalkRunMode = curLabMode === 'walk_run_lab';
      const isBuilderMode = curLabMode === 'preset_builder';
      const isHeroRigMode = isWalkRunMode || isBuilderMode;
      const isSoloClassic = !isLowPolyMode && !isHeroRigMode && !isMagicArenaMode && mode === 'classic';
      lowPolyGroup.visible = isLowPolyMode;
      magicArenaGroup.visible = isMagicArenaMode;
      builderGroup.visible = isHeroRigMode;
      builderPed.group.visible = isBuilderMode;
      locomotionTrackGroup.visible = isWalkRunMode;
      lineupGroup.visible = !isLowPolyMode && !isHeroRigMode && !isMagicArenaMode && !isSoloClassic;
      classicSoloGroup.visible = isSoloClassic;

      if (isLowPolyMode) {
        updateOutlineBoilState(rawTimeSec, 0);
        const showGwen = curLowPolyFocus === 'duo' || curLowPolyFocus === 'lowpoly_gwen';
        const showScholar = curLowPolyFocus === 'duo' || curLowPolyFocus === 'lowpoly_scholar';
        lowPolyGwenRig.root.visible = showGwen;
        gwenPed.group.visible = showGwen;
        lowPolyScholarRig.root.visible = showScholar;
        scholarPed.group.visible = showScholar;

        const spinYaw = curLowPolySpin ? rawTimeSec * 0.65 : 0;
        const gwenPose: LowPolyPoseId =
          curLowPolyFocus === 'duo' && curLowPolyPose === 'scholar_present'
            ? 'hands_on_hips'
            : curLowPolyPose;
        const scholarPose: LowPolyPoseId =
          curLowPolyFocus === 'duo' && curLowPolyPose === 'hands_on_hips'
            ? 'scholar_present'
            : curLowPolyPose;

        if (showGwen) {
          lowPolyGwenRig.update({
            timeSec: rawTimeSec,
            dt,
            pose: gwenPose,
            expression: curLowPolyExpr,
            windStrength: curLowPolyWind,
            facingYaw: (curLowPolyFocus === 'duo' ? 0.22 : 0) + spinYaw,
            eyeLookX: pointerLookRef.current * 0.65,
            flatShading: curLowPolyFlat,
            showProps: false,
          });
        }
        if (showScholar) {
          lowPolyScholarRig.update({
            timeSec: rawTimeSec,
            dt,
            pose: scholarPose,
            expression: curLowPolyExpr,
            windStrength: curLowPolyWind,
            facingYaw: (curLowPolyFocus === 'duo' ? -0.22 : 0) + spinYaw,
            eyeLookX: pointerLookRef.current * 0.65,
            flatShading: curLowPolyFlat,
            showProps: curLowPolyProps,
          });
        }
      } else if (isMagicArenaMode) {
        updateOutlineBoilState(rawTimeSec, 0);
        const simDt = dt * curMagicTimeScale;
        centerSigil.rotation.y = rawTimeSec * 0.35;
        elementalArena.soundEnabled = curMagicSoundOn;

        magicCastBoostA = Math.max(0, magicCastBoostA - simDt * 1.9);
        magicCastBoostB = Math.max(0, magicCastBoostB - simDt * 1.9);

        const blinkA = (rawTimeSec % 3.8) > 3.66;
        const blinkB = ((rawTimeSec + 1.5) % 3.9) > 3.76;
        const poseA: ScientistPose =
          curMagicPose === 'wand_cast' && curMagicWeaponA === 'grimoire'
            ? 'grimoire_channel'
            : curMagicPose;
        const poseB: ScientistPose =
          curMagicPose === 'wand_cast' && curMagicWeaponB === 'grimoire'
            ? 'grimoire_channel'
            : curMagicPose;

        casterARig.update({
          facingYaw: Math.PI * 0.5,
          expression: magicCastBoostA > 0.25 ? 'strained' : 'focused',
          pose: poseA,
          prop: curMagicWeaponA,
          hat: true,
          walkPhase: rawTimeSec * 2.4,
          talkPulse: 0,
          blink: blinkA,
          headTilt: 0,
          torsoLean: 0,
          squashY: 1,
          eyeLookX: 0,
          appearance: casterAApp,
          magicElement: curMagicElemA,
          magicCastBoost: magicCastBoostA,
        });
        casterBRig.update({
          facingYaw: -Math.PI * 0.5,
          expression: magicCastBoostB > 0.25 ? 'eureka' : 'proud',
          pose: poseB,
          prop: curMagicWeaponB,
          hat: false,
          walkPhase: rawTimeSec * 2.4 + 0.9,
          talkPulse: 0,
          blink: blinkB,
          headTilt: 0,
          torsoLean: 0,
          squashY: 1,
          eyeLookX: 0,
          appearance: casterBApp,
          magicElement: curMagicElemB,
          magicCastBoost: magicCastBoostB,
        });

        const magicStyleA: StickmanStyleConfig = {
          ...getStickmanStylePresetConfig('plan_b_wire'),
          preset: 'plan_b_wire',
          expressive3DFace: true,
          curvedLimbs: true,
          chunkyFootwearAndMittens: false,
          comicEmotes3D: false,
          limbThickness: 0.72,
          steppedFps: 60,
          steppedAnimation: false,
        };
        casterARig.applyStickmanStyle(
          magicStyleA,
          rawTimeSec,
          simDt,
          magicCastBoostA > 0.25 ? 'strained' : 'focused',
          false,
          blinkA,
          0,
          {
            faceType: 'sharp_anime',
            faceRendererMode: curFaceRendererMode,
            bodyTypeOverride: getBodyTypePreset('slim_hero'),
            breathing: false,
            verletHair: {
              style: 'spiky',
              bangs: 'swept',
              seed: 11,
              rootColor: '#c9a124',
              tipColor: '#f5dc5c',
              scrunchieColor: '#2ea64f',
              windStrength: 0.55 + magicCastBoostA * 1.4,
              halftoneShadow: true,
            },
          },
        );
        casterBRig.applyStickmanStyle(
          magicStyleA,
          rawTimeSec,
          simDt,
          magicCastBoostB > 0.25 ? 'eureka' : 'smirk',
          false,
          blinkB,
          1,
          {
            faceType: 'feminine_lash',
            faceRendererMode: curFaceRendererMode,
            bodyTypeOverride: getBodyTypePreset('feminine'),
            breathing: false,
            verletHair: {
              style: 'ponytail',
              bangs: 'swept',
              seed: 5,
              rootColor: '#362319',
              tipColor: '#6b4531',
              scrunchieColor: '#9e4356',
              windStrength: 0.6 + magicCastBoostB * 1.4,
              halftoneShadow: true,
            },
          },
        );

        // Drain queued manual cast actions from HUD
        while (magicActionQueueRef.current.length > 0) {
          const cmd = magicActionQueueRef.current.shift()!;
          casterARig.getMagicCastWorldOrigin(_castOriginA);
          casterBRig.getMagicCastWorldOrigin(_castOriginB);
          if (cmd === 'clear') {
            elementalArena.clearAll();
          } else if (cmd === 'clash') {
            magicCastBoostA = 1.0;
            magicCastBoostB = 1.0;
            elementalArena.spawnProjectile(curMagicElemA, 'A', _castOriginA, _clashTarget, 2.55);
            elementalArena.spawnProjectile(curMagicElemB, 'B', _castOriginB, _clashTarget, 2.55);
          } else if (cmd === 'cast_a') {
            magicCastBoostA = 1.0;
            elementalArena.spawnProjectile(curMagicElemA, 'A', _castOriginA, new THREE.Vector3(1.6, 0.95, 0), 2.7);
          } else if (cmd === 'cast_b') {
            magicCastBoostB = 1.0;
            elementalArena.spawnProjectile(curMagicElemB, 'B', _castOriginB, new THREE.Vector3(-1.6, 0.95, 0), 2.7);
          } else if (cmd === 'place_field_b') {
            magicCastBoostB = 0.85;
            elementalArena.spawnElementalField(curMagicElemB, new THREE.Vector3(0, 0, 0));
          }
        }

        // Auto-clash showcase loop (or Auto-Cycle through all 10 elemental combos!)
        if (curMagicAutoClash || curMagicCycleAll) {
          magicAutoTimer -= simDt;
          if (magicAutoTimer <= 0) {
            magicAutoTimer = 2.65;
            let elA = curMagicElemA;
            let elB = curMagicElemB;
            if (curMagicCycleAll) {
              const pair = ALL_CROSS_ELEMENT_COMBOS[magicComboCycleIdx % ALL_CROSS_ELEMENT_COMBOS.length];
              magicComboCycleIdx += 1;
              elA = pair[0];
              elB = pair[1];
              setMagicElemA(elA);
              setMagicElemB(elB);
            }
            casterARig.getMagicCastWorldOrigin(_castOriginA);
            casterBRig.getMagicCastWorldOrigin(_castOriginB);
            magicCastBoostA = 1.0;
            magicCastBoostB = 1.0;
            elementalArena.spawnProjectile(elA, 'A', _castOriginA, _clashTarget, 2.55);
            elementalArena.spawnProjectile(elB, 'B', _castOriginB, _clashTarget, 2.55);
          }
        }

        elementalArena.update(simDt, rawTimeSec);
      } else if (isHeroRigMode) {
        updateOutlineBoilState(
          rawTimeSec,
          isBuilderMode && curBuilder.steppedFps < 60 ? 0.0065 : 0,
        );

        const appKey = `${curBuilder.clothingId}|${curBuilder.outfitColorId}|${curBuilder.hairColorId}|${curBuilder.headgear}`;
        if (appKey !== cachedBuilderAppKey) {
          cachedBuilderAppKey = appKey;
          cachedBuilderAppearance = buildAppearanceFromBuilderState(curBuilder);
        }

        const faceMeta = getFaceTypePreset(curBuilder.faceType);
        const exprOpt =
          faceMeta.expressions.find((e) => e.id === curBuilder.expression) ??
          faceMeta.expressions[0];
        const bodyMeta = getBodyTypePreset(curBuilder.bodyType);
        const hairCol = getHairColorPreset(curBuilder.hairColorId);
        const animMeta = getAnimationPreset(curBuilder.animationId);

        const blinkCycle = rawTimeSec % 3.6;
        const blink = blinkCycle > 3.45 && blinkCycle < 3.57;

        const builderStyleCfg: StickmanStyleConfig = {
          ...getStickmanStylePresetConfig('plan_b_wire'),
          preset: 'plan_b_wire',
          expressive3DFace: true,
          curvedLimbs: true,
          chunkyFootwearAndMittens: false,
          comicEmotes3D: false,
          limbThickness: bodyMeta.limbThickness,
          steppedFps: isWalkRunMode ? 60 : curBuilder.steppedFps,
          steppedAnimation: isWalkRunMode ? false : curBuilder.steppedFps < 60,
        };

        if (isWalkRunMode) {
          const simDt = curLocoPaused ? 0 : dt * curLocoTimeScale;
          let targetSpeed = curLocoSpeed;
          if (curLocoPreset === 'auto_cycle') {
            locoAutoClock += simDt;
            // Smooth 14-second showcase wave: Idle -> Casual Walk -> Brisk Walk -> Jog -> Sprint -> Walk -> Idle
            const wave = 0.5 - 0.5 * Math.cos((locoAutoClock / 14) * Math.PI * 2);
            targetSpeed = wave * 1.54;
          }

          locoSmoothSpeed = curLocoPaused
            ? locoSmoothSpeed
            : THREE.MathUtils.damp(locoSmoothSpeed, targetSpeed, 5.5, dt);

          const cadenceHz = getLocomotionCadenceHz(locoSmoothSpeed);
          locoCycle += cadenceHz * simDt;

          // Base rig appearance + neutral frame before applying continuous grounded locomotion
          builderRig.update({
            facingYaw: 0,
            expression: locoSmoothSpeed > 1.15 ? 'focused' : exprOpt.scientistExpr,
            pose: 'inspect',
            prop: 'none',
            hat: curBuilder.headgear !== 'none',
            walkPhase: locoCycle * Math.PI * 2,
            talkPulse: 0,
            blink,
            headTilt: 0,
            torsoLean: 0,
            squashY: 1,
            eyeLookX: 0,
            appearance: cachedBuilderAppearance,
          });

          const locoOut = curUseGroundedIK
            ? builderRig.applyGroundedLocomotion({
                speed: locoSmoothSpeed,
                cycle: locoCycle,
                timeSec: rawTimeSec,
                heightScale: bodyMeta.heightMul,
              })
            : builderRig.applyLegacyFkLocomotion(locoSmoothSpeed, locoCycle);

          // Sync studio runway & side speed bollards to exact planted-foot ground velocity (zero sliding!)
          const travelDz = locoOut.groundSpeedMps * simDt;
          locoTrackScrollZ = (locoTrackScrollZ + travelDz) % TRACK_TILE_METERS;
          trackTex.offset.y = -locoTrackScrollZ / TRACK_TILE_METERS;

          for (let i = 0; i < speedPosts.length; i++) {
            const p = speedPosts[i];
            p.position.z -= travelDz;
            if (p.position.z < -postSpan * 0.5) {
              p.position.z += postSpan;
            }
          }

          // Dynamic running airflow feeds directly into Verlet hair physics!
          const dynamicWind = curBuilder.windStrength + locoSmoothSpeed * 0.95;

          builderRig.applyStickmanStyle(
            builderStyleCfg,
            rawTimeSec,
            curLocoPaused ? 0 : Math.max(0.002, simDt),
            locoSmoothSpeed > 1.2 ? 'focused' : exprOpt.exprHint,
            false,
            blink,
            0,
            {
              faceType: curBuilder.faceType,
              faceRendererMode: curFaceRendererMode,
              bodyTypeOverride: bodyMeta,
              breathing: false,
              frozen: curLocoPaused,
              smoothBlend: false,
              eyeLookX: 0,
              verletHair: {
                style: curBuilder.hairStyle,
                bangs: curBuilder.hairBangs,
                seed: curBuilder.hairSeed,
                rootColor: hairCol.rootColor,
                tipColor: hairCol.tipColor,
                scrunchieColor: hairCol.scrunchieColor,
                windStrength: dynamicWind,
                halftoneShadow: true,
                params: {
                  ...curBuilder.hairParams,
                  flex: curBuilder.hairFlex,
                },
              },
              verletCloth: {
                garment: curBuilder.clothGarment,
                fabric: curBuilder.clothFabric,
                windX: curBuilder.windStrength * 0.45,
                windY: 0,
                windZ: -(locoOut.groundSpeedMps * 3.8 + curBuilder.windStrength * 1.4),
                gustStrength: 0.45 + locoSmoothSpeed * 0.35,
                halftoneShadow: true,
                showColliders: curShowColliders,
              },
              useSeamlessBody: curUseSeamlessBody,
              useSolidHair: curUseSolidHair,
            },
          );

          // Position dual foot contact shadows directly under both shoes
          builderRig.root.updateMatrixWorld(true);
          builderRig.getFootWorldPositions(_footLeftWorldScratch, _footRightWorldScratch);
          const lLift = Math.max(0, _footLeftWorldScratch.y - 0.014);
          const rLift = Math.max(0, _footRightWorldScratch.y - 0.014);
          footShadowL.position.set(_footLeftWorldScratch.x, 0.004, _footLeftWorldScratch.z + 0.03);
          footShadowR.position.set(_footRightWorldScratch.x, 0.004, _footRightWorldScratch.z + 0.03);
          const lScale = 1 + lLift * 1.8;
          const rScale = 1 + rLift * 1.8;
          footShadowL.scale.set(lScale, lScale, 1);
          footShadowR.scale.set(rScale, rScale, 1);
          footShadowMatL.opacity = THREE.MathUtils.clamp(0.76 - lLift * 2.1, 0.12, 0.76);
          footShadowMatR.opacity = THREE.MathUtils.clamp(0.76 - rLift * 2.1, 0.12, 0.76);
        } else {
          // Optional stepped framerate quantization for comparing smooth 60fps vs snappy 12fps!
          const animTime =
            curBuilder.steppedFps < 60
              ? Math.floor(rawTimeSec * curBuilder.steppedFps) / curBuilder.steppedFps
              : rawTimeSec;

          const isTalking = Boolean(exprOpt.isTalking || animMeta.isTalking);

          const resolvedBuilderProp =
            curBuilderMagicProp !== 'none'
              ? curBuilderMagicProp
              : animMeta.pose === 'wand_cast'
                ? 'magic_wand'
                : animMeta.pose === 'grimoire_channel'
                  ? 'grimoire'
                  : animMeta.pose === 'magic_beam_clash' || animMeta.pose === 'arcane_levitate'
                    ? 'grimoire_and_wand'
                    : 'none';

          builderRig.update({
            facingYaw: 0,
            expression: exprOpt.scientistExpr,
            pose: animMeta.pose,
            prop: resolvedBuilderProp,
            hat: curBuilder.headgear !== 'none',
            walkPhase: animTime * 3.1 * animMeta.speedMul,
            talkPulse: isTalking ? 0.55 + Math.sin(rawTimeSec * 16) * 0.35 : 0,
            blink,
            headTilt: Math.sin(animTime * 0.9) * 0.03,
            torsoLean: 0,
            squashY: 1,
            eyeLookX: pointerLookRef.current * 0.7,
            appearance: cachedBuilderAppearance,
            magicElement: curMagicElemA,
          });

          const stanceOverride =
            curBuilder.animationId === 'hands_on_hips'
              ? 'hands_on_hips'
              : curBuilder.animationId === 'living_idle'
                ? 'living_idle'
                : undefined;

          builderRig.applyStickmanStyle(
            builderStyleCfg,
            rawTimeSec,
            dt,
            exprOpt.exprHint,
            isTalking,
            blink,
            0,
            {
              faceType: curBuilder.faceType,
              faceRendererMode: curFaceRendererMode,
              bodyTypeOverride: bodyMeta,
              stanceOverride,
              breathing: true,
              smoothBlend: curBuilder.smoothMotion && curBuilder.steppedFps >= 60,
              smoothRate: 13.5,
              eyeLookX: pointerLookRef.current * 0.75,
              verletHair: {
                style: curBuilder.hairStyle,
                bangs: curBuilder.hairBangs,
                seed: curBuilder.hairSeed,
                rootColor: hairCol.rootColor,
                tipColor: hairCol.tipColor,
                scrunchieColor: hairCol.scrunchieColor,
                windStrength: curBuilder.windStrength,
                halftoneShadow: true,
                params: {
                  ...curBuilder.hairParams,
                  flex: curBuilder.hairFlex,
                },
              },
              verletCloth: {
                garment: curBuilder.clothGarment,
                fabric: curBuilder.clothFabric,
                windX: curBuilder.windStrength * 1.4,
                windY: 0,
                windZ: -curBuilder.windStrength * 1.9,
                gustStrength: 0.45 + curBuilder.windStrength * 0.4,
                halftoneShadow: true,
                showColliders: curShowColliders,
              },
              useSeamlessBody: curUseSeamlessBody,
              useSolidHair: curUseSolidHair,
            },
          );
        }
      } else if (lineupGroup.visible) {
        updateOutlineBoilState(rawTimeSec, 0.0085);
        for (let i = 0; i < planEntries.length; i++) {
          const entry = planEntries[i];
          const isFocusedSlot = mode === entry.slot.preset;
          const baseSlotCfg = getStickmanStylePresetConfig(entry.slot.preset);
          const slotStyle: StickmanStyleConfig = isFocusedSlot
            ? {
                ...curStyle,
                preset: entry.slot.preset,
                bodyShape: entry.slot.spec.bodyShape,
              }
            : {
                ...baseSlotCfg,
                limbThickness: overrideLimbs ? curStyle.limbThickness : baseSlotCfg.limbThickness,
                steppedFps: curStyle.steppedFps,
                steppedAnimation: curStyle.steppedFps < 60,
                expressive3DFace: curStyle.expressive3DFace,
                curvedLimbs: curStyle.curvedLimbs,
                comicEmotes3D: curStyle.comicEmotes3D,
                comicEmoteOverride: curStyle.comicEmoteOverride,
              };
          entry.rig.update(curAction, slotStyle, rawTimeSec, dt, curImpulse);
          entry.ringMat.emissiveIntensity = isFocusedSlot ? 1.4 : 0.45;
        }
      } else {
        updateOutlineBoilState(rawTimeSec, 0);
        classicRig.update(
          curAction,
          { ...curStyle, preset: 'classic', steppedFps: 60, steppedAnimation: false },
          rawTimeSec,
          dt,
          curImpulse,
        );
      }

      // Smooth damped camera glide
      if (cameraGoalRef.current.lerping) {
        const k = isSoftwareGl ? 0.35 : 1 - Math.exp(-dt * 6.5);
        camera.position.lerp(cameraGoalRef.current.pos, k);
        controls.target.lerp(cameraGoalRef.current.target, k);
        if (
          camera.position.distanceToSquared(cameraGoalRef.current.pos) < 0.0004 &&
          controls.target.distanceToSquared(cameraGoalRef.current.target) < 0.0004
        ) {
          camera.position.copy(cameraGoalRef.current.pos);
          controls.target.copy(cameraGoalRef.current.target);
          cameraGoalRef.current.lerping = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      afterDraw(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', stopCameraLerp);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      builderRigRef.current = null;
      lowPolyGwenRig.dispose();
      lowPolyScholarRig.dispose();
      builderRig.dispose();
      casterARig.dispose();
      casterBRig.dispose();
      elementalArena.dispose();
      for (const e of planEntries) e.rig.dispose();
      classicRig.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const toggleFeature = (
    key: 'curvedLimbs' | 'expressive3DFace' | 'chunkyFootwearAndMittens' | 'comicEmotes3D',
  ) => {
    setCustomStyle((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0c111d] select-none">
      {/* Full-Bleed Unobstructed 3D Turntable Stage */}
      <div ref={containerRef} className="w-full h-full" />

      {/* WebGL Context Lost Banner */}
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0c111d]/90 z-30">
          <div className="px-5 py-4 rounded-xl bg-[#161b28] border border-slate-700 text-center">
            <p className="text-sm font-semibold text-white">3D Viewport Context Interrupted</p>
            <p className="text-xs text-slate-400 mt-1">Restoring WebGL stage automatically...</p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Unboxed Stage Readout */}
      <div className="pointer-events-none absolute top-4 left-5 z-10 max-w-md">
        <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300/90">
          {labMode === 'lowpoly_models'
            ? 'Experimental · Low-Poly Character Rigs'
            : labMode === 'magic_arena'
              ? `Elemental Physics · ${MAGIC_ELEMENT_PALETTES[magicElemA].name} + ${MAGIC_ELEMENT_PALETTES[magicElemB].name}`
              : labMode === 'walk_run_lab'
                ? 'Locomotion Test Bench · Grounded 2-Bone IK & Continuous Gait'
                : labMode === 'preset_builder'
                  ? `Character Studio · ${useSeamlessBody ? 'Seamless Skinned Body' : 'Legacy Segmented'} · ${useSolidHair ? 'Solid Sculpted Hair' : 'Legacy Ribbon Hair'}`
                  : `Plan B · Comic Halftone & Snappy ${customStyle.steppedFps}fps Lab`}
        </div>
        <h2 className="mt-0.5 text-lg font-bold tracking-tight text-white">
          {labMode === 'lowpoly_models'
            ? lowPolyFocus === 'duo'
              ? 'Gwen & Old Scholar — Experimental Low-Poly Duo'
              : LOW_POLY_CHARACTER_CATALOG.find((c) => c.id === lowPolyFocus)?.name ?? 'Low-Poly Rig'
            : labMode === 'magic_arena'
              ? `${lastReaction.title}`
              : labMode === 'walk_run_lab'
                ? locoUseGroundedIK
                  ? 'Walk & Run Demo — Grounded IK + Overlap'
                  : 'Walk & Run Demo — Legacy Single-Sine FK'
                : labMode === 'preset_builder'
                  ? `${activeFaceTypeMeta.name} · ${HAIR_TYPE_PRESETS.find((h) => h.id === builder.hairStyle)?.name ?? 'Hair'}`
                  : focusMode === 'lineup'
                    ? '5 Distinct Plan B Body Designs'
                    : `${activePresetMeta.code} — ${activePresetMeta.name}`}
        </h2>
        <p className="mt-0.5 text-xs text-slate-300/90 leading-snug">
          {labMode === 'lowpoly_models'
            ? lowPolyFocus === 'duo'
              ? 'Experimental low-poly prototypes kept in Character Lab only while core stickman body and hair upgrades are finalized.'
              : LOW_POLY_CHARACTER_CATALOG.find((c) => c.id === lowPolyFocus)?.tagline
            : labMode === 'magic_arena'
              ? lastReaction.outcome
              : labMode === 'walk_run_lab'
                ? 'Watch the shoes lock onto the 0.5m track ticks with zero sliding. Toggle Seamless Body and Solid Hair live to inspect shoulder, elbow, hip, and hair motion.'
                : labMode === 'preset_builder'
                  ? 'Orbit 360° to inspect the single-mesh SkinnedMesh body and zero-clipping solid sculpted hair, or A/B toggle against legacy rigs below.'
                  : focusMode === 'lineup'
                    ? 'Click any character to zoom in, drag to orbit 360°, or tune limb thickness & snappy framerate below.'
                    : activePresetMeta.tagline}
        </p>
      </div>

      {/* Single Collapsible Bottom Control Dock (solid dark surface, zero backdrop-blur) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(1060px,calc(100%-24px))]">
        <div className="flex items-center justify-center gap-2 mb-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => switchLabMode('preset_builder')}
            className={`px-3 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              labMode === 'preset_builder'
                ? 'bg-sky-400 border-sky-300 text-slate-950'
                : 'bg-[#141926] border-slate-700/80 text-slate-300 hover:bg-[#1d2436]'
            }`}
          >
            Character Preset Studio
          </button>
          <button
            type="button"
            onClick={() => switchLabMode('walk_run_lab')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              labMode === 'walk_run_lab'
                ? 'bg-emerald-400 border-emerald-300 text-slate-950'
                : 'bg-[#141926] border-slate-700/80 text-slate-300 hover:bg-[#1d2436]'
            }`}
          >
            <Footprints className="w-3.5 h-3.5" />
            <span>Walk &amp; Run Demo</span>
          </button>
          <button
            type="button"
            onClick={() => switchLabMode('magic_arena')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              labMode === 'magic_arena'
                ? 'bg-violet-400 border-violet-300 text-slate-950'
                : 'bg-[#141926] border-slate-700/80 text-slate-300 hover:bg-[#1d2436]'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Magic &amp; Elements</span>
          </button>
          <button
            type="button"
            onClick={() => switchLabMode('plan_b_lineup')}
            className={`px-3 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              labMode === 'plan_b_lineup'
                ? 'bg-amber-400 border-amber-300 text-slate-950'
                : 'bg-[#141926] border-slate-700/80 text-slate-300 hover:bg-[#1d2436]'
            }`}
          >
            Plan B Lineup
          </button>
          {showExperimentalLowPoly && (
            <button
              type="button"
              onClick={() => switchLabMode('lowpoly_models')}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-md border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                labMode === 'lowpoly_models'
                  ? 'bg-pink-400 border-pink-300 text-slate-950'
                  : 'bg-[#141926] border-slate-700/80 text-slate-300 hover:bg-[#1d2436]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Low-Poly (Exp)</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowExperimentalLowPoly((prev) => {
                const next = !prev;
                if (!next && labMode === 'lowpoly_models') {
                  switchLabMode('preset_builder');
                }
                return next;
              });
            }}
            title="Show or hide hidden experimental low-poly prototypes"
            className={`px-2 py-1 rounded-md border text-[10px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
              showExperimentalLowPoly
                ? 'bg-slate-800 border-pink-400/50 text-pink-200'
                : 'bg-[#111622] border-slate-800 text-slate-500 hover:text-slate-300'
            }`}
          >
            {showExperimentalLowPoly ? 'Hide Exp' : 'Exp'}
          </button>
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#141926] border border-slate-700/80 text-[11px] font-semibold text-slate-200 hover:bg-[#1d2436] cursor-pointer whitespace-nowrap shrink-0"
          >
            {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            <span>{dockOpen ? 'Hide' : 'Controls'}</span>
          </button>
        </div>

        {dockOpen && labMode === 'lowpoly_models' && (
          <div className="rounded-xl bg-[#111622] border border-slate-700/80 shadow-2xl px-4 py-3 space-y-2.5">
            {/* Row 1: Character Switcher + Display Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Character</span>
                <button
                  type="button"
                  onClick={() => selectLowPolyFocus('duo')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                    lowPolyFocus === 'duo'
                      ? 'bg-white text-slate-950'
                      : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                  }`}
                >
                  Both (Duo)
                </button>
                {LOW_POLY_CHARACTER_CATALOG.map((meta) => (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => selectLowPolyFocus(meta.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                      lowPolyFocus === meta.id
                        ? 'bg-white text-slate-950'
                        : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: meta.accentHex }}
                    />
                    <span>{meta.name}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setLowPolyFlatShading((v) => !v)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                    lowPolyFlatShading
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                  }`}
                >
                  {lowPolyFlatShading ? 'Faceted Low-Poly' : 'Smooth Stylized'}
                </button>
                <button
                  type="button"
                  onClick={() => setLowPolyShowProps((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                    lowPolyShowProps
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                  }`}
                >
                  <BookOpen className="w-3 h-3" />
                  <span>Scholar Tomes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLowPolyAutoTurntable((v) => !v)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                    lowPolyAutoTurntable
                      ? 'bg-sky-400 text-slate-950'
                      : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                  }`}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Spin 360°</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#1a2133] text-slate-300 hover:bg-[#252f47] text-[11px] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Row 2: Poses */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800">
              <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Pose</span>
              {LOW_POLY_POSE_LIST.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setLowPolyPose(p.id)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                    lowPolyPose === p.id
                      ? 'bg-pink-400 text-slate-950'
                      : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Row 3: Expressions & Wind */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Expression</span>
                {LOW_POLY_EXPRESSION_LIST.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => setLowPolyExpr(ex.id)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                      lowPolyExpr === ex.id
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 text-[11px] text-slate-300">
                <Wind className="w-3.5 h-3.5 text-sky-300" />
                <span>Hair &amp; Coat Wind</span>
                <input
                  type="range"
                  min={0}
                  max={1.4}
                  step={0.05}
                  value={lowPolyWind}
                  onChange={(e) => setLowPolyWind(parseFloat(e.target.value))}
                  className="w-24 accent-pink-400 cursor-pointer"
                />
              </label>
            </div>
          </div>
        )}

        {dockOpen && labMode === 'magic_arena' && (
          <div className="rounded-xl bg-[#111622] border border-slate-700/80 shadow-2xl px-4 py-3 space-y-2.5">
            {/* Row 1: Left Caster Element vs Right Caster Element + Primary Clash Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Left Caster</span>
                {MAGIC_ELEMENT_LIST.map((el) => (
                  <button
                    key={`a-${el.id}`}
                    type="button"
                    onClick={() => {
                      setMagicCycleAll(false);
                      setMagicElemA(el.id);
                      setLastReaction(getElementalReaction(el.id, magicElemB));
                      magicActionQueueRef.current.push('clash');
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      magicElemA === el.id
                        ? 'bg-white text-slate-950'
                        : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: el.primary }} />
                    <span>{el.name}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-0.5">Right Caster</span>
                {MAGIC_ELEMENT_LIST.map((el) => (
                  <button
                    key={`b-${el.id}`}
                    type="button"
                    onClick={() => {
                      setMagicCycleAll(false);
                      setMagicElemB(el.id);
                      setLastReaction(getElementalReaction(magicElemA, el.id));
                      magicActionQueueRef.current.push('clash');
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      magicElemB === el.id
                        ? 'bg-white text-slate-950'
                        : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: el.primary }} />
                    <span>{el.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Row 2: Actions (Clash Spells, Place Zone + Hit, Cycle All 10, Slow-Mo, Audio) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => magicActionQueueRef.current.push('clash')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-violet-400 hover:bg-violet-300 text-slate-950 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Clash Spells</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMagicAutoClash(false);
                    setMagicCycleAll(false);
                    magicActionQueueRef.current.push('place_field_b');
                  }}
                  className="px-2.5 py-1.5 rounded-md bg-[#1b2234] hover:bg-[#252f47] text-slate-100 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  Place {MAGIC_ELEMENT_PALETTES[magicElemB].name} Zone
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMagicAutoClash(false);
                    setMagicCycleAll(false);
                    magicActionQueueRef.current.push('cast_a');
                  }}
                  className="px-2.5 py-1.5 rounded-md bg-[#1b2234] hover:bg-[#252f47] text-slate-100 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  Fire {MAGIC_ELEMENT_PALETTES[magicElemA].name}
                </button>
                <button
                  type="button"
                  onClick={() => setMagicAutoClash((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    magicAutoClash && !magicCycleAll
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                  }`}
                >
                  Auto-Clash
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !magicCycleAll;
                    setMagicCycleAll(next);
                    if (next) setMagicAutoClash(true);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                    magicCycleAll
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                  }`}
                >
                  Cycle All 10 Combos
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: '1x', val: 1.0 },
                  { label: '0.35x', val: 0.35 },
                  { label: '0.15x', val: 0.15 },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => setMagicTimeScale(s.val)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      Math.abs(magicTimeScale - s.val) < 0.02
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setMagicSoundOn((v) => !v)}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#1a2133] hover:bg-[#252f47] text-slate-200 text-[11px] font-semibold cursor-pointer"
                  title="Toggle procedural elemental sound effects"
                >
                  {magicSoundOn ? <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                  <span>Sound</span>
                </button>
                <button
                  type="button"
                  onClick={() => magicActionQueueRef.current.push('clear')}
                  className="px-2 py-1 rounded bg-[#1a2133] hover:bg-[#252f47] text-slate-300 text-[11px] font-semibold cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Row 3: Weapon Loadout (Wand / Grimoire / Both) & Casting Animation Pose */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="text-[11px] font-semibold text-slate-400">Weapons</span>
                {MAGIC_WEAPON_OPTIONS.map((w) => (
                  <button
                    key={`wa-${w.id}`}
                    type="button"
                    onClick={() => {
                      setMagicWeaponA(w.id);
                      setMagicWeaponB(w.id === 'magic_wand' ? 'grimoire' : w.id === 'grimoire' ? 'magic_wand' : 'grimoire_and_wand');
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      magicWeaponA === w.id
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400">Cast Animation</span>
                {MAGIC_CAST_POSES.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setMagicPose(p.id)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                      magicPose === p.id
                        ? 'bg-white text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {dockOpen && labMode === 'walk_run_lab' && (
          <div className="rounded-xl bg-[#111622] border border-slate-700/80 shadow-2xl px-4 py-3 space-y-2.5">
            {/* Row 1: Gait Presets + Solver Comparison + Pause */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-0.5">
                  Gait
                </span>
                {LOCO_GAIT_PRESETS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => selectLocoGaitPreset(g.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer ${
                      locoGaitPreset === g.id
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-[#1b2234] text-slate-200 hover:bg-[#252f47]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center rounded-md bg-[#1a2133] p-0.5 border border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => setLocoUseGroundedIK(true)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      locoUseGroundedIK
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Grounded IK
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocoUseGroundedIK(false)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold transition cursor-pointer ${
                      !locoUseGroundedIK
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Legacy FK
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setUseSeamlessBody((v) => !v)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition cursor-pointer ${
                    useSeamlessBody
                      ? 'bg-sky-400/20 border-sky-400/70 text-sky-100'
                      : 'bg-[#1b2234] border-slate-700 text-slate-300 hover:bg-[#252f47]'
                  }`}
                >
                  Body: {useSeamlessBody ? 'Seamless' : 'Legacy'}
                </button>
                <button
                  type="button"
                  onClick={() => setUseSolidHair((v) => !v)}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition cursor-pointer ${
                    useSolidHair
                      ? 'bg-emerald-400/20 border-emerald-400/70 text-emerald-100'
                      : 'bg-[#1b2234] border-slate-700 text-slate-300 hover:bg-[#252f47]'
                  }`}
                >
                  Hair: {useSolidHair ? 'Solid Shell' : 'Legacy Ribbon'}
                </button>

                <button
                  type="button"
                  onClick={() => setLocoPaused((p) => !p)}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1b2234] hover:bg-[#252f47] text-slate-100 text-xs font-semibold cursor-pointer"
                >
                  {locoPaused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-amber-300" />}
                  <span>{locoPaused ? 'Play' : 'Freeze'}</span>
                </button>
              </div>
            </div>

            {/* Row 2: Continuous Speed Slider + Slow-Mo + Camera Angles */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex items-center gap-2.5 min-w-[230px] flex-1 max-w-sm">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider shrink-0">
                  Speed
                </span>
                <input
                  type="range"
                  min={0}
                  max={1.6}
                  step={0.02}
                  value={locoSpeed}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    setLocoSpeed(v);
                    setLocoGaitPreset(
                      v < 0.08
                        ? 'idle'
                        : v < 0.65
                          ? 'casual_walk'
                          : v < 0.96
                            ? 'brisk_walk'
                            : v < 1.32
                              ? 'jog'
                              : 'sprint',
                    );
                  }}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
                <span className="text-xs font-mono font-semibold text-emerald-300 w-10 text-right shrink-0">
                  {locoSpeed.toFixed(2)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider">
                  Slow-Mo
                </span>
                {LOCO_TIME_SCALES.map((ts) => (
                  <button
                    key={ts.label}
                    type="button"
                    onClick={() => setLocoTimeScale(ts.value)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      Math.abs(locoTimeScale - ts.value) < 0.02
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {ts.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Camera
                </span>
                {LOCO_CAMERAS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => selectLocoCamera(cam.id)}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      locoCameraId === cam.id
                        ? 'bg-white text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Row 3: Live Verlet Cloth Garments + Fabric Feel + Capsule Colliders */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-cyan-300/90 uppercase tracking-wider mr-0.5">
                  Cloth Sim
                </span>
                {VERLET_CLOTH_GARMENT_LIST.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setActiveComboId('');
                      setBuilder((prev) => ({ ...prev, clothGarment: g.id }));
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      builder.clothGarment === g.id
                        ? 'bg-cyan-400 text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Fabric
                </span>
                {(Object.keys(CLOTH_FABRIC_PRESETS) as ClothFabricPresetId[]).map((fid) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() =>
                      setBuilder((prev) => ({ ...prev, clothFabric: fid }))
                    }
                    className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      builder.clothFabric === fid
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {CLOTH_FABRIC_PRESETS[fid].name}
                  </button>
                ))}
                <label className="flex items-center gap-1 text-[11px] text-slate-300 ml-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showClothColliders}
                    onChange={() => setShowClothColliders((v) => !v)}
                    className="accent-cyan-400 cursor-pointer"
                  />
                  <span>Capsules</span>
                </label>
              </div>
            </div>

            {/* Row 4: Character Switcher (test any body type, outfit & Verlet hair while running!) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-0.5">
                  Character
                </span>
                {STARTER_CHARACTER_COMBOS.map((combo) => (
                  <button
                    key={combo.id}
                    type="button"
                    onClick={() => handleSelectCombo(combo.id)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      activeComboId === combo.id
                        ? 'bg-sky-500/25 border border-sky-400 text-sky-100'
                        : 'bg-[#1a2133] border border-transparent text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: combo.accentHex }}
                    />
                    <span>{combo.name}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveComboId('');
                    setBuilder((prev) => randomizeExtraCharacterState(prev));
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-violet-400 hover:bg-violet-300 text-slate-950 text-xs font-bold transition cursor-pointer"
                >
                  <Shuffle className="w-3 h-3" />
                  <span>Random Character</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#1a2133] text-slate-300 hover:bg-[#252f47] text-xs cursor-pointer"
                  title="Reset camera angle"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        )}

        {dockOpen && labMode === 'preset_builder' && (
          <div className="rounded-xl bg-[#111622] border border-slate-700/80 shadow-2xl px-4 py-3 space-y-2.5">
            {/* Row 1: Category Tabs + Quick Starter Combos + Physics Impulse Test Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'face', label: '1. Face & Expr' },
                    { id: 'hair', label: '2. Hair (Physics)' },
                    { id: 'body_outfit', label: '3. Body & Outfit' },
                    { id: 'motion', label: '4. Motion' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setBuilderTab(t.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                      builderTab === t.id
                        ? 'bg-white text-slate-950'
                        : 'bg-[#1b2234] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {STARTER_CHARACTER_COMBOS.map((combo) => (
                  <button
                    key={combo.id}
                    type="button"
                    onClick={() => handleSelectCombo(combo.id)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                      activeComboId === combo.id
                        ? 'bg-sky-500/25 border border-sky-400 text-sky-100'
                        : 'bg-[#1a2133] border border-transparent text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: combo.accentHex }}
                    />
                    <span>{combo.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setActiveComboId('');
                    setBuilder((prev) => randomizeExtraCharacterState(prev));
                    builderRigRef.current?.triggerHeadWhip();
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-violet-400 hover:bg-violet-300 text-slate-950 text-xs font-bold transition cursor-pointer"
                  title="Randomize full character (hair, bangs, seed, face, body & outfit) for quick extras"
                >
                  <Shuffle className="w-3 h-3" />
                  <span>Random Extra</span>
                </button>
                <button
                  type="button"
                  onClick={handleHeadWhip}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Head Whip</span>
                </button>
                <button
                  type="button"
                  onClick={handleHop}
                  className="flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold transition cursor-pointer"
                >
                  <ArrowUp className="w-3 h-3" />
                  <span>Hop</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetView}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#1a2133] text-slate-300 hover:bg-[#252f47] text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Row 1b: Core Rig A/B Comparison Toggles (Lab Only — Existing Episodes Untouched) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/90">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Rig A/B
                </span>
                <div className="flex items-center rounded-md bg-[#1a2133] p-0.5 border border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => setUseSeamlessBody(true)}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                      useSeamlessBody
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Body: Seamless Skinned
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseSeamlessBody(false)}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                      !useSeamlessBody
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Legacy Segmented
                  </button>
                </div>

                <div className="flex items-center rounded-md bg-[#1a2133] p-0.5 border border-slate-700/70">
                  <button
                    type="button"
                    onClick={() => setUseSolidHair(true)}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                      useSolidHair
                        ? 'bg-emerald-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Hair: Solid Sculpted
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseSolidHair(false)}
                    className={`px-2.5 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                      !useSolidHair
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    Legacy Ribbon
                  </button>
                </div>
              </div>
              <span className="text-[10px] text-slate-400">
                Lab preview only — existing episodes unchanged
              </span>
            </div>

            {/* Tab 1: Face Type + Curated Expressions for that Face Type */}
            {builderTab === 'face' && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                    Face Type
                  </span>
                  {FACE_TYPE_PRESETS.map((ft) => (
                    <button
                      key={ft.id}
                      type="button"
                      onClick={() => handleSelectFaceType(ft.id)}
                      className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                        builder.faceType === ft.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                      }`}
                    >
                      {ft.name}
                    </button>
                  ))}
                  <span className="text-[11px] text-slate-400 ml-1 hidden md:inline">
                    {activeFaceTypeMeta.tagline}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                    Expression
                  </span>
                  {activeFaceTypeMeta.expressions.map((expr) => (
                    <button
                      key={expr.id}
                      type="button"
                      onClick={() =>
                        setBuilder((prev) => ({ ...prev, expression: expr.id }))
                      }
                      className={`px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer ${
                        builder.expression === expr.id
                          ? 'bg-sky-400 text-slate-950 font-semibold'
                          : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                      }`}
                    >
                      {expr.label}
                    </button>
                  ))}

                  <div className="ml-auto flex items-center gap-1 bg-[#141a28] border border-slate-700/80 rounded-md p-0.5">
                    <button
                      type="button"
                      onClick={() => setFaceRendererMode('curved_anime')}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                        faceRendererMode === 'curved_anime'
                          ? 'bg-emerald-400 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Curved Anime
                    </button>
                    <button
                      type="button"
                      onClick={() => setFaceRendererMode('legacy_3d')}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                        faceRendererMode === 'legacy_3d'
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Legacy 3D
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: V2 Verlet Anime Hairstyles + 6-Cut Bangs + Seed Randomizer + Color Swatches + Wind + Headgear */}
            {builderTab === 'hair' && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                    Hairstyle
                  </span>
                  {HAIR_TYPE_PRESETS.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        setActiveComboId('');
                        const meta = VERLET_HAIR_STYLE_META[h.id];
                        setBuilder((prev) => ({
                          ...prev,
                          hairStyle: h.id,
                          hairBangs: meta.defaultBangs,
                          hairParams: undefined,
                        }));
                      }}
                      className={`px-2 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                        builder.hairStyle === h.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                      }`}
                    >
                      {h.name}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                      Bangs Cut
                    </span>
                    {BANGS_TYPE_PRESETS.map((b) => {
                      const builtIn = builder.hairStyle === 'bob' || builder.hairStyle === 'bald';
                      return (
                        <button
                          key={b.id}
                          type="button"
                          disabled={builtIn}
                          onClick={() => {
                            setActiveComboId('');
                            setBuilder((prev) => ({ ...prev, hairBangs: b.id }));
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition ${
                            builtIn
                              ? 'bg-[#141a29] text-slate-500 cursor-not-allowed'
                              : builder.hairBangs === b.id
                                ? 'bg-sky-400 text-slate-950 cursor-pointer'
                                : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47] cursor-pointer'
                          }`}
                        >
                          {b.name}
                        </button>
                      );
                    })}
                    {builder.hairStyle === 'bob' && (
                      <span className="text-[10px] text-slate-400 ml-1">(Built-in S-curtains)</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveComboId('');
                        setBuilder((prev) => ({ ...prev, hairSeed: randomizeHairSeed() }));
                      }}
                      className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#1f2940] hover:bg-[#2b3957] border border-slate-600/80 text-[11px] font-semibold text-slate-100 transition cursor-pointer"
                      title="Randomize strand placement seed for this hairstyle"
                    >
                      <Dice5 className="w-3 h-3 text-amber-300" />
                      <span>Random Seed #{builder.hairSeed}</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                      Hair Color
                    </span>
                    {HAIR_COLOR_PRESETS.map((hc) => (
                      <button
                        key={hc.id}
                        type="button"
                        onClick={() =>
                          setBuilder((prev) => ({ ...prev, hairColorId: hc.id }))
                        }
                        className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                          builder.hairColorId === hc.id
                            ? 'bg-white text-slate-950'
                            : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/30 shrink-0"
                          style={{
                            background: `linear-gradient(135deg, ${hc.rootColor} 0%, ${hc.tipColor} 100%)`,
                          }}
                        />
                        <span>{hc.name}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <Wind className="w-3.5 h-3.5 text-sky-300" />
                      {WIND_OPTIONS.map((w) => (
                        <button
                          key={w.label}
                          type="button"
                          onClick={() =>
                            setBuilder((prev) => ({ ...prev, windStrength: w.value }))
                          }
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                            Math.abs(builder.windStrength - w.value) < 0.08
                              ? 'bg-sky-400 text-slate-950'
                              : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                          }`}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[11px] text-slate-400">Band:</span>
                      {HEADGEAR_OPTIONS.map((hg) => (
                        <button
                          key={hg.id}
                          type="button"
                          onClick={() =>
                            setBuilder((prev) => ({ ...prev, headgear: hg.id }))
                          }
                          className={`px-2 py-0.5 rounded text-[11px] font-medium transition cursor-pointer ${
                            builder.headgear === hg.id
                              ? 'bg-emerald-400 text-slate-950 font-semibold'
                              : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                          }`}
                        >
                          {hg.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Body Type + Clothing Presets + Outfit Color Swatches */}
            {builderTab === 'body_outfit' && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                    Body Type
                  </span>
                  {BODY_TYPE_PRESETS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setActiveComboId('');
                        setBuilder((prev) => ({ ...prev, bodyType: b.id }));
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                        builder.bodyType === b.id
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                      }`}
                    >
                      {b.name}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                      Clothing
                    </span>
                    {CLOTHING_PRESETS.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        onClick={() => {
                          setActiveComboId('');
                          const preset = getClothingPreset(cl.id);
                          setBuilder((prev) => ({
                            ...prev,
                            clothingId: cl.id,
                            headgear: preset.defaultHeadgear,
                          }));
                        }}
                        className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                          builder.clothingId === cl.id
                            ? 'bg-sky-400 text-slate-950'
                            : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                        }`}
                      >
                        {cl.name}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      Palette
                    </span>
                    {OUTFIT_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        onClick={() =>
                          setBuilder((prev) => ({ ...prev, outfitColorId: sw.id }))
                        }
                        className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                          builder.outfitColorId === sw.id
                            ? 'bg-white text-slate-950'
                            : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sw.coatColor }}
                        />
                        <span>{sw.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-cyan-300/90 uppercase tracking-wider w-20">
                      Cloth Sim
                    </span>
                    {VERLET_CLOTH_GARMENT_LIST.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setActiveComboId('');
                          setBuilder((prev) => ({ ...prev, clothGarment: g.id }));
                        }}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                          builder.clothGarment === g.id
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                        }`}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                      Fabric
                    </span>
                    {(Object.keys(CLOTH_FABRIC_PRESETS) as ClothFabricPresetId[]).map((fid) => (
                      <button
                        key={fid}
                        type="button"
                        onClick={() =>
                          setBuilder((prev) => ({ ...prev, clothFabric: fid }))
                        }
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                          builder.clothFabric === fid
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                        }`}
                      >
                        {CLOTH_FABRIC_PRESETS[fid].name}
                      </button>
                    ))}
                    <label className="flex items-center gap-1 text-[11px] text-slate-300 ml-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showClothColliders}
                        onChange={() => setShowClothColliders((v) => !v)}
                        className="accent-cyan-400 cursor-pointer"
                      />
                      <span>Capsules</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Smooth Reference-Style Animation Presets + Framerate / Blend Controls */}
            {builderTab === 'motion' && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider w-20">
                    Animation
                  </span>
                  {ANIMATION_PRESETS.map((anim) => (
                    <button
                      key={anim.id}
                      type="button"
                      onClick={() =>
                        setBuilder((prev) => ({
                          ...prev,
                          animationId: anim.id,
                          expression: anim.suggestedExpr ?? prev.expression,
                        }))
                      }
                      className={`px-2.5 py-1 rounded text-xs font-semibold transition cursor-pointer ${
                        builder.animationId === anim.id
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-200 hover:bg-[#252f47]'
                      }`}
                    >
                      {anim.name}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                  <span className="text-[11px] font-semibold text-violet-300/90 uppercase tracking-wider w-20">
                    Weapon
                  </span>
                  {(
                    [
                      { id: 'none', label: 'None' },
                      { id: 'magic_wand', label: 'Magic Wand' },
                      { id: 'grimoire', label: 'Grimoire' },
                      { id: 'grimoire_and_wand', label: 'Wand + Grimoire' },
                    ] as const
                  ).map((wpOpt) => (
                    <button
                      key={wpOpt.id}
                      type="button"
                      onClick={() => setBuilderMagicProp(wpOpt.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                        builderMagicProp === wpOpt.id
                          ? 'bg-violet-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                      }`}
                    >
                      {wpOpt.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider w-20">
                      Playback
                    </span>
                    {FPS_OPTIONS.map((opt) => (
                      <button
                        key={opt.fps}
                        type="button"
                        onClick={() =>
                          setBuilder((prev) => ({ ...prev, steppedFps: opt.fps }))
                        }
                        className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                          builder.steppedFps === opt.fps
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <label className="flex items-center gap-1.5 text-xs text-slate-200 ml-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={builder.smoothMotion}
                        onChange={() =>
                          setBuilder((prev) => ({
                            ...prev,
                            smoothMotion: !prev.smoothMotion,
                          }))
                        }
                        className="accent-sky-400 cursor-pointer"
                      />
                      <span>Smooth Pose Cross-Fade</span>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyToEpisode}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer shrink-0"
                  >
                    {appliedToast ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>
                      {appliedToast
                        ? 'Applied!'
                        : `Sync Motion to "${activeProjectTitle.slice(0, 18)}"`}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {dockOpen && labMode === 'plan_b_lineup' && (
          <div className="rounded-xl bg-[#111622] border border-slate-700/80 shadow-2xl px-4 py-3 space-y-2.5">
            {/* Row 1: 5 Plan B Design Switcher + Classic + Apply to Episode CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => selectFocus('lineup')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                    focusMode === 'lineup'
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-[#1b2234] text-slate-200 hover:bg-[#252f47]'
                  }`}
                >
                  All 5 Plan B
                </button>
                {PLAN_B_SLOTS.map((slot) => {
                  const active = focusMode === slot.preset;
                  return (
                    <button
                      key={slot.preset}
                      type="button"
                      onClick={() => selectFocus(slot.preset)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-white text-slate-950'
                          : 'bg-[#1b2234] text-slate-200 hover:bg-[#252f47]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: slot.accentHex }}
                      />
                      <span>{slot.shortTitle}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => selectFocus('classic')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                    focusMode === 'classic'
                      ? 'bg-slate-200 text-slate-950'
                      : 'bg-[#1b2234] text-slate-400 hover:bg-[#252f47] hover:text-slate-200'
                  }`}
                >
                  Classic
                </button>
              </div>

              <button
                type="button"
                onClick={handleApplyToEpisode}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer shrink-0"
              >
                {appliedToast ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>
                  {appliedToast
                    ? 'Applied!'
                    : `Apply ${activePresetMeta.code} to "${activeProjectTitle.slice(0, 18)}"`}
                </span>
              </button>
            </div>

            {/* Row 2: Action Routines + Snappy FPS + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-0.5">
                  Action
                </span>
                {ACTION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAction(opt.id)}
                    className={`px-2 py-1 rounded text-xs font-medium transition cursor-pointer ${
                      action === opt.id
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setImpulseNonce((n) => n + 1)}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-rose-500/20 border border-rose-400/50 text-rose-200 hover:bg-rose-500/30 text-xs font-semibold cursor-pointer"
                >
                  <Zap className="w-3 h-3" />
                  <span>Push Ragdoll</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider">
                    FPS
                  </span>
                  {FPS_OPTIONS.map((opt) => (
                    <button
                      key={opt.fps}
                      type="button"
                      onClick={() => handleSetFps(opt.fps)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                        customStyle.steppedFps === opt.fps
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleResetView}
                  className="flex items-center gap-1 px-2 py-1 rounded bg-[#1a2133] text-slate-300 hover:bg-[#252f47] text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Row 3: Limb Thickness + Feature Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-0.5">
                  Limbs
                </span>
                {LIMB_THICKNESS_OPTIONS.map((opt) => {
                  const active = Math.abs(customStyle.limbThickness - opt.value) < 0.07;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => handleSetLimbThickness(opt.value)}
                      className={`px-2 py-1 rounded text-[11px] font-semibold transition cursor-pointer ${
                        active
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-[#1a2133] text-slate-300 hover:bg-[#252f47]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customStyle.expressive3DFace}
                    onChange={() => toggleFeature('expressive3DFace')}
                    className="accent-amber-400 cursor-pointer"
                  />
                  <span>3D Pop-Out Eyes</span>
                </label>
                <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customStyle.curvedLimbs}
                    onChange={() => toggleFeature('curvedLimbs')}
                    className="accent-amber-400 cursor-pointer"
                  />
                  <span>Bendy Noodle Limbs</span>
                </label>
                <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customStyle.chunkyFootwearAndMittens}
                    onChange={() => toggleFeature('chunkyFootwearAndMittens')}
                    className="accent-amber-400 cursor-pointer"
                  />
                  <span>Chunky Kicks</span>
                </label>
                <label className="flex items-center gap-1.5 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customStyle.comicEmotes3D}
                    onChange={() => toggleFeature('comicEmotes3D')}
                    className="accent-amber-400 cursor-pointer"
                  />
                  <span>3D Emotes</span>
                </label>
                <label className="flex items-center gap-1.5 text-slate-300">
                  <span className="text-[11px] text-slate-400">Icon:</span>
                  <select
                    value={customStyle.comicEmoteOverride}
                    onChange={(e) =>
                      setCustomStyle((prev) => ({
                        ...prev,
                        comicEmoteOverride: e.target.value as StickmanComicEmote,
                      }))
                    }
                    className="bg-[#1b2234] border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                  >
                    {EMOTE_OPTIONS.map((em) => (
                      <option key={em.id} value={em.id}>
                        {em.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
