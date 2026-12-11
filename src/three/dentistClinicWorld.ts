import * as THREE from 'three';
import type { LightPresetKey, SceneBeat } from '../story/penicillinData';
import type { CharacterAppearance, ShortProject } from '../story/studioTypes';
import {
  type CharacterAnimOverride,
  DEFAULT_CHARACTER_OVERRIDE,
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
} from './v2DirectorOverrideApplier';
import {
  type BangsPresetId,
  BODY_TYPE_PRESETS,
  type BodyTypePreset,
  type FaceTypeId,
  type VerletHairStyleId,
} from '../story/characterPresetCatalog';
import type { WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import { ScientistCardRig, ScientistExpression, ScientistPose } from './toonCast';
import type { PetriShaderUniforms } from './shaders';
import { addScreenSpaceOutline, createToonGradient, updateOutlineBoilState } from './shaders';
import {
  buildDentalBibGroup,
  buildDentalSyringeGroup,
  buildDentistClinicEnvironment,
  buildPulledDownMaskGroup,
  buildTeardropsGroup,
  buildTissueSheetGroup,
  type DentistDisposable,
} from './dentistClinicPropsBuilder';
import {
  DENTIST_DOCTOR_APPEARANCE,
  PATIENT_HERO_APPEARANCE,
} from '../story/dentistClinicData';

// ============================================================================
// ZERO-GC SCRATCH & MATH HELPERS
// ============================================================================
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _focusHead = new THREE.Vector3();
const _focusChest = new THREE.Vector3();
const _focusProp = new THREE.Vector3();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoother(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function easeOut(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function computeBlink(t: number, offset = 0): boolean {
  const cyc = (t + offset) % 3.6;
  return cyc > 3.44 && cyc < 3.56;
}

// ============================================================================
// WORLD STAGE COORDINATES (MATCHING dentistClinicPropsBuilder.ts)
// ============================================================================
// Dental Chair at (-0.42, 0, -0.08), rotY = 0.22
const PATIENT_CHAIR_POS: [number, number, number] = [-0.46, 0.09, -0.14];
const PATIENT_CHAIR_YAW = 0.22;

// Doctor Rolling Stool at (0.84, 0, 0.10), cushion top y = 0.54
const DOCTOR_STOOL_POS: [number, number, number] = [0.84, 0.04, 0.10];

// Patient standing beside chair after getting off in 3A
const PATIENT_STEP_OFF_POS: [number, number, number] = [0.16, 0, 0.44];

// Patient standing at medical cabinet plucking tissue from plain white box (box at 0.86, 0.905, -1.94)
const PATIENT_CABINET_POS: [number, number, number] = [0.86, 0, -1.36];

// Patient standing beside seated Dentist patting shoulder / breathing demo (3B, 3C, 4B, early 4C)
const PATIENT_COMFORT_POS: [number, number, number] = [0.30, 0, -0.18];

// Clinic Exit Door on right wall at (3.26, 0, -0.55)
const PATIENT_EXIT_TARGET_POS: [number, number, number] = [2.95, 0, -0.52];

// ============================================================================
// 11-BEAT COMEDIC CAMERA CHOREOGRAPHY (SIMPLE CUTS, STATIC, SHORT PAN, SLOW ZOOM)
// ============================================================================
export function evaluateDentistClinicCamera(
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
  const c = clamp01(u);
  const e = smoother(c);
  const eo = easeOut(c);
  const hardSnap = c < 0.03;

  // Gentle microscopic breath so static shots feel cinematic without distracting motion
  const microX = Math.sin(t * 0.7) * 0.008;
  const microY = Math.cos(t * 0.55) * 0.006;

  let fov = 42;
  const roll = 0;

  switch (scene.id) {
    case 1: {
      // 1A: Medium Shot (Static) on reclined relaxed Patient in dental chair
      _camPos.set(-0.08 + microX, 1.38 + microY, 1.82);
      _camTarget.set(-0.46, 1.12, -0.16);
      fov = 41;
      break;
    }
    case 2: {
      // 1B: Hard Cut -> Medium Close-Up (Static) on Dentist crying & trembling uncontrollably
      _camPos.set(0.24 + microX, 1.32 + microY, 1.56);
      _camTarget.set(0.84, 1.12, 0.10);
      fov = 38;
      break;
    }
    case 3: {
      // 2A: Medium Wide Two-Shot (Static) framed cleanly for 9:16 vertical showing Patient + Dentist
      _camPos.set(0.20 + microX, 1.54 + microY, 3.55);
      _camTarget.set(0.18, 1.04, -0.02);
      fov = 48;
      break;
    }
    case 4: {
      // 2B: Cut -> Close-Up (Static) tightly framed on Dentist's blue-gloved trembling hand + syringe over tray
      _camPos.set(0.32 + microX * 0.5, 1.12 + microY * 0.5, 0.96);
      _camTarget.set(0.44, 0.95, 0.08);
      fov = 33;
      break;
    }
    case 5: {
      // 2C: Cut -> Medium Close-Up + Slow Zoom In on Dentist dropping syringe & slumping limply
      _camPos.set(
        lerp(0.24, 0.36, eo),
        lerp(1.30, 1.20, eo),
        lerp(1.62, 1.32, eo),
      );
      _camTarget.set(
        lerp(0.82, 0.84, eo),
        lerp(1.12, 1.04, eo),
        lerp(0.10, 0.10, eo),
      );
      fov = lerp(40, 34, eo);
      break;
    }
    case 6: {
      // 3A: Medium Two-Shot (Static) framed cleanly for 9:16 showing surprised Patient getting off chair + hunched Dentist
      _camPos.set(0.18 + microX, 1.50 + microY, 3.45);
      _camTarget.set(0.18, 1.06, 0.02);
      fov = 48;
      break;
    }
    case 7: {
      // 3B: Short Slow Pan tracking Patient from plain tissue box on cabinet to beside crying Dentist
      const panU = smoother(clamp01((c - 0.28) / 0.52));
      _camPos.set(
        lerp(0.38, 0.16, panU),
        lerp(1.48, 1.44, panU),
        lerp(0.95, 2.58, panU),
      );
      _camTarget.set(
        lerp(0.84, 0.54, panU),
        lerp(1.18, 1.14, panU),
        lerp(-1.38, -0.06, panU),
      );
      fov = 45;
      break;
    }
    case 8: {
      // 3C: Medium Two-Shot (Static) front-side angle framing Patient breathing demo + Dentist wiping tears
      _camPos.set(0.32 + microX, 1.42 + microY, 2.75);
      _camTarget.set(0.55, 1.14, -0.04);
      fov = 44;
      break;
    }
    case 9: {
      // 4A: Cut -> Medium Close-Up (Static) on Dentist straightening up hopefully & pointing to syringe
      _camPos.set(0.24 + microX, 1.30 + microY, 1.54);
      _camTarget.set(0.84, 1.12, 0.10);
      fov = 37;
      break;
    }
    case 10: {
      // 4B: Cut -> Medium Close-Up (Static) on Patient (Shot-Reverse-Shot) smiling deadpan & shaking head
      _camPos.set(1.38 + microX, 1.44 + microY, 0.72);
      _camTarget.set(0.30, 1.30, -0.18);
      fov = 38;
      break;
    }
    case 11:
    default: {
      // 4C: Medium Wide Two-Shot (Static u < 0.28) -> Slow Push-In (u >= 0.28) onto Dentist's frozen shock
      // while Patient strolls calmly out the right-wall clinic exit door in background!
      const pushU = smoother(clamp01((c - 0.28) / 0.68));
      _camPos.set(
        lerp(0.62, 0.54, pushU) + microX * (1 - pushU),
        lerp(1.46, 1.24, pushU) + microY * (1 - pushU),
        lerp(2.96, 1.52, pushU),
      );
      _camTarget.set(
        lerp(1.06, 0.84, pushU),
        lerp(1.12, 1.14, pushU),
        lerp(-0.16, 0.10, pushU),
      );
      fov = lerp(46, 34, pushU);
      break;
    }
  }

  return {
    pos: _camPos,
    target: _camTarget,
    fov,
    rollDeg: roll,
    hardSnap,
  };
}

// ============================================================================
// LIGHT-BLUE LATEX MEDICAL GLOVE ATTACHMENT (FITTED OVER SEAMLESS HANDS)
// ============================================================================
function buildLatexGloveGroup(
  disposables: DentistDisposable[],
  toonGrad: THREE.DataTexture,
): THREE.Group {
  const g = new THREE.Group();
  const gloveMat = new THREE.MeshToonMaterial({
    color: '#7dd3fc',
    gradientMap: toonGrad,
  });
  const cuffMat = new THREE.MeshToonMaterial({
    color: '#38bdf8',
    gradientMap: toonGrad,
  });
  disposables.push(gloveMat, cuffMat);

  // Sleek rounded latex hand shell
  const handGeo = new THREE.SphereGeometry(0.044, 12, 10);
  handGeo.scale(0.95, 1.08, 1.12);
  disposables.push(handGeo);
  const handMesh = new THREE.Mesh(handGeo, gloveMat);
  handMesh.position.set(0, -0.008, 0.006);
  addScreenSpaceOutline(handMesh, 1.4, 0x16121e);
  g.add(handMesh);

  // Subtle rolled medical latex cuff at wrist
  const cuffGeo = new THREE.TorusGeometry(0.036, 0.007, 8, 16);
  cuffGeo.rotateX(Math.PI / 2);
  disposables.push(cuffGeo);
  const cuffMesh = new THREE.Mesh(cuffGeo, cuffMat);
  cuffMesh.position.set(0, 0.038, 0);
  g.add(cuffMesh);

  return g;
}

// ============================================================================
// ACTOR PROFILE STRUCT
// ============================================================================
interface DentistActorSpec {
  id: string;
  appearance: CharacterAppearance;
  bodyType: BodyTypePreset;
  faceType: FaceTypeId;
  hairStyle: VerletHairStyleId;
  hairBangs: BangsPresetId;
  hairSeed: number;
  hairRootColor: string;
  hairTipColor: string;
}

// ============================================================================
// MAIN DENTIST CLINIC WORLD BUILDER
// ============================================================================
export function buildDentistClinicWorld(
  scene: THREE.Scene,
  lowSpec: boolean,
  project?: ShortProject,
): WorldHandles {
  const disposables: DentistDisposable[] = [];
  const root = new THREE.Group();
  root.name = 'dentist_clinic_scared_root';
  scene.add(root);

  const toonGrad = createToonGradient([130, 200, 255]);
  disposables.push(toonGrad);

  // --------------------------------------------------------------------------
  // BRIGHT, CLEAN, WARM-WHITE + PASTEL-BLUE MEDICAL CLINIC LIGHTING
  // --------------------------------------------------------------------------
  const keyLight = new THREE.DirectionalLight('#fffbf5', 2.15);
  keyLight.position.set(2.4, 5.4, 3.8);
  if (!lowSpec) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.camera.near = 0.8;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#eff8ff', '#d6e4f0', 1.05);
  root.add(hemiLight);

  const ambientLight = new THREE.AmbientLight('#ffffff', 0.42);
  root.add(ambientLight);

  const rimLight = new THREE.PointLight('#d8f0ff', 1.15, 14);
  rimLight.position.set(-2.2, 2.8, -1.6);
  root.add(rimLight);

  scene.background = new THREE.Color('#eef6fc');
  scene.fog = new THREE.Fog('#eef6fc', 12, 32);

  const backdropUniforms = {
    uTopColor: { value: new THREE.Color('#bae6fd') },
    uHorizonColor: { value: new THREE.Color('#f0f9ff') },
  };
  const petriUniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 0 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0 },
  };

  // --------------------------------------------------------------------------
  // ENVIRONMENT & PROPS (ZERO ON-SCREEN TEXT)
  // --------------------------------------------------------------------------
  const env = buildDentistClinicEnvironment(lowSpec);
  root.add(env.root);

  // --------------------------------------------------------------------------
  // CAST PROFILES (SEAMLESS SKINNED BODY + WELDED SOLID SCULPTED HAIR)
  // --------------------------------------------------------------------------
  const standardBody =
    BODY_TYPE_PRESETS.find((b) => b.id === 'slim_hero') ?? BODY_TYPE_PRESETS[0];
  const leanDoctorBody =
    BODY_TYPE_PRESETS.find((b) => b.id === 'slim_hero') ?? BODY_TYPE_PRESETS[0];

  const patientSpec: DentistActorSpec = {
    id: 'scientist',
    appearance: PATIENT_HERO_APPEARANCE,
    bodyType: standardBody,
    faceType: 'deadpan_comedy',
    hairStyle: 'pixie',
    hairBangs: 'swept',
    hairSeed: 412,
    hairRootColor: '#2d211b',
    hairTipColor: '#4c382e',
  };

  const dentistSpec: DentistActorSpec = {
    id: 'sign',
    appearance: DENTIST_DOCTOR_APPEARANCE,
    bodyType: leanDoctorBody,
    faceType: 'classic_toon',
    hairStyle: 'pixie',
    hairBangs: 'deeppart',
    hairSeed: 739,
    hairRootColor: '#1d2432',
    hairTipColor: '#374257',
  };

  const patientRig = new ScientistCardRig(patientSpec.appearance, 'v2');
  patientRig.group.name = 'patient_hero';
  root.add(patientRig.group);

  const dentistRig = new ScientistCardRig(dentistSpec.appearance, 'v2');
  dentistRig.group.name = 'dentist_doctor';
  root.add(dentistRig.group);

  // --------------------------------------------------------------------------
  // CHARACTER PROPS & ACCESSORIES ATTACHED CLEANLY TO SOCKETS
  // --------------------------------------------------------------------------
  // 1. Patient: Light-blue Dental Bib on chest + plucked Tissue Sheet in right hand
  const patientBib = buildDentalBibGroup(disposables);
  patientBib.position.set(0, -0.02, 0.015);
  patientRig.v2Rig.getTorsoSocket().add(patientBib);

  const patientHandTissue = buildTissueSheetGroup(disposables);
  patientHandTissue.position.set(0, -0.04, 0.08);
  patientHandTissue.rotation.set(0.35, 0.12, -0.18);
  patientHandTissue.visible = false;
  patientRig.v2Rig.getRightHandSocket().add(patientHandTissue);

  // 2. Dentist: Pulled-down surgical mask under chin + animated glistening teardrops
  //    + light-blue medical latex gloves on BOTH hands + gleaming syringe + tissue sheet
  const doctorMask = buildPulledDownMaskGroup(disposables);
  doctorMask.position.set(0, -0.01, 0.0);
  dentistRig.v2Rig.getHeadSocket().add(doctorMask);

  const doctorTeardrops = buildTeardropsGroup(disposables);
  doctorTeardrops.group.visible = false;
  dentistRig.v2Rig.getHeadSocket().add(doctorTeardrops.group);

  const leftGlove = buildLatexGloveGroup(disposables, toonGrad);
  dentistRig.v2Rig.getLeftHandSocket().add(leftGlove);

  const rightGlove = buildLatexGloveGroup(disposables, toonGrad);
  dentistRig.v2Rig.getRightHandSocket().add(rightGlove);

  // Syringe held in Dentist's right hand during 2B & start of 2C
  const handSyringe = buildDentalSyringeGroup(disposables);
  handSyringe.scale.setScalar(1.08);
  handSyringe.position.set(0.01, -0.02, 0.08);
  handSyringe.rotation.set(0.18, -0.45, -0.25);
  handSyringe.visible = false;
  dentistRig.v2Rig.getRightHandSocket().add(handSyringe);

  // Resting Syringe lying neatly on stainless steel instrument tray
  const traySyringe = buildDentalSyringeGroup(disposables);
  traySyringe.position.set(0.05, 0.024, 0.02);
  traySyringe.rotation.set(0, 0.55, 0);
  traySyringe.visible = true;
  env.instrumentTrayGroup.add(traySyringe);

  // Tissue sheet held in Dentist's left hand from 3C through 4C
  const doctorHandTissue = buildTissueSheetGroup(disposables);
  doctorHandTissue.position.set(0.0, -0.02, 0.075);
  doctorHandTissue.rotation.set(0.55, -0.2, 0.15);
  doctorHandTissue.visible = false;
  dentistRig.v2Rig.getLeftHandSocket().add(doctorHandTissue);

  // Enable clean shadow casting on characters
  const allRigs = [patientRig, dentistRig];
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

  // Enforce clean Plan B Lineart style + ZERO floating comic emotes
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
    ...(project?.directorOverrides?.stickmanStyle ?? {}),
  };

  // Pre-allocated scratch override structs for zero-GC procedural joint choreography
  const _patientProcOv: CharacterAnimOverride = { ...DEFAULT_CHARACTER_OVERRIDE };
  const _doctorProcOv: CharacterAnimOverride = { ...DEFAULT_CHARACTER_OVERRIDE };

  function resetProcOverride(ov: CharacterAnimOverride) {
    ov.headYawDelta = 0;
    ov.headPitchDelta = 0;
    ov.headRollDelta = 0;
    ov.spinePitchDelta = 0;
    ov.armRaiseL = 0;
    ov.armRaiseR = 0;
    ov.lShoulderXDelta = 0;
    ov.lShoulderYDelta = 0;
    ov.lShoulderZDelta = 0;
    ov.lElbowXDelta = 0;
    ov.rShoulderXDelta = 0;
    ov.rShoulderYDelta = 0;
    ov.rShoulderZDelta = 0;
    ov.rElbowXDelta = 0;
    ov.ragdollEnabled = false;
  }

  // Editable objects exposed to Director Inspector
  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: patientRig.group,
    sign: dentistRig.group,
    table: env.dentalUnitGroup,
    dish: env.instrumentTrayGroup,
    microscope: env.doctorStoolGroup,
    rack: env.cabinetGroup,
    penicillinVial: env.tissueBoxGroup,
    window: env.exitDoorPivot,
  };
  const editableLabels: Record<string, string> = {
    scientist: 'Pasien (Santai)',
    sign: 'Dokter Gigi (Takut Jarum)',
    table: 'Kursi Gigi (Dental Unit)',
    dish: 'Nampan Alat & Jarum Suntik',
    microscope: 'Kursi Putar Dokter',
    rack: 'Kabinet Medis',
    penicillinVial: 'Kotak Tisu Polos',
    window: 'Pintu Keluar Klinik',
  };
  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  > = {
    scientist: { pos: new THREE.Vector3(...PATIENT_CHAIR_POS), rotY: 0, scale: 1 },
    sign: { pos: new THREE.Vector3(...DOCTOR_STOOL_POS), rotY: 0, scale: 1 },
    table: { pos: new THREE.Vector3(-0.42, 0, -0.08), rotY: 0.22, scale: 1 },
    dish: { pos: new THREE.Vector3(0.66, 0.79, 0.26), rotY: 0, scale: 1 },
    microscope: { pos: new THREE.Vector3(0.84, 0, 0.10), rotY: 0, scale: 1 },
    rack: { pos: new THREE.Vector3(1.42, 0, -2.06), rotY: 0, scale: 1 },
    penicillinVial: { pos: new THREE.Vector3(-0.56, 0.905, 0.12), rotY: 0, scale: 1 },
    window: { pos: new THREE.Vector3(3.26, 0, -0.55), rotY: 0, scale: 1 },
  };

  // Helper to update a character rig cleanly with Seamless Body + Solid Sculpted Hair
  function updateClinicActor(
    rig: ScientistCardRig,
    spec: DentistActorSpec,
    opts: {
      pos: [number, number, number];
      yaw: number;
      pose: ScientistPose;
      expr: ScientistExpression;
      exprHint: string;
      walkPhase?: number;
      torsoLean?: number;
      headTilt?: number;
      squashY?: number;
      talkPulse?: number;
      eyeLookX?: number;
      eyeLookY?: number;
      frozen?: boolean;
      seedIdx: number;
      activeStyle: StickmanStyleConfig;
      t: number;
      dt: number;
      cameraPos: THREE.Vector3;
      procJointOv?: CharacterAnimOverride;
      dirCharOv?: CharacterAnimOverride;
    },
  ) {
    const ov = opts.dirCharOv;
    const resolvedPose = ov
      ? resolveDirectorPose(opts.pose, ov, opts.walkPhase ?? 0, opts.t)
      : { pose: opts.pose, walkPhase: opts.walkPhase ?? 0 };
    const resolvedExpr = ov
      ? resolveDirectorExpression(opts.expr, opts.exprHint, ov)
      : { expression: opts.expr, hint: opts.exprHint, forceTalking: false };
    const resolvedModel = ov
      ? resolveDirectorActorModel(
          spec.id,
          spec.appearance,
          spec.bodyType,
          spec.faceType,
          {
            style: spec.hairStyle,
            bangs: spec.hairBangs,
            seed: spec.hairSeed,
            rootColor: spec.hairRootColor,
            tipColor: spec.hairTipColor,
            scrunchieColor: '#1e293b',
            windStrength: 0.12,
            halftoneShadow: true,
          },
          ov,
        )
      : {
          appearance: spec.appearance,
          body: spec.bodyType,
          faceType: spec.faceType,
          verletHair: {
            style: spec.hairStyle,
            bangs: spec.hairBangs,
            seed: spec.hairSeed,
            rootColor: spec.hairRootColor,
            tipColor: spec.hairTipColor,
            scrunchieColor: '#1e293b',
            windStrength: 0.12,
            halftoneShadow: true,
          },
          verletCloth: undefined,
        };

    rig.group.visible = ov ? !ov.hidden : true;
    rig.group.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    rig.group.rotation.set(0, 0, 0);

    const blink = opts.frozen ? false : computeBlink(opts.t, opts.seedIdx * 1.13);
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
        breathing: !opts.frozen,
        frozen: opts.frozen ?? false,
        smoothBlend: !opts.frozen,
        smoothRate: 14,
        eyeLookX: opts.eyeLookX ?? 0,
        eyeLookY: opts.eyeLookY ?? 0,
        verletHair: resolvedModel.verletHair,
        // Keep verletCloth undefined so SeamlessSkinnedBody renders zero-clipping outfits on chair & stool
        verletCloth: undefined,
        useSeamlessBody: true,
        useSolidHair: true,
      },
    );

    if (opts.procJointOv) {
      rig.applyDirectorJointOverrides(opts.procJointOv, opts.t, opts.activeStyle, resolvedModel.body);
    }
    if (ov) {
      rig.applyDirectorJointOverrides(ov, opts.t, opts.activeStyle, resolvedModel.body);
    }
  }

  let prevTime = 0;

  // ==========================================================================
  // 11-BEAT COMEDIC CHOREOGRAPHY LOOP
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

    const c = clamp01(u);
    const e = smoother(c);

    // Subtle Plan B ink boil
    updateOutlineBoilState(t, 0.005);

    // Bright warm-white & pastel-blue clinic lighting defaults
    keyLight.position.set(2.4, 5.4, 3.8);
    keyLight.color.set('#fffbf5');
    keyLight.intensity = 2.15;
    hemiLight.intensity = 1.05;
    ambientLight.intensity = 0.42;
    rimLight.intensity = 1.15;
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = 12;
      scene.fog.far = 32;
    }
    applyDirectorLighting(overrides, sceneId, {
      keyLight,
      hemiLight,
      rimLight,
      extraRimLights: [env.examLampLight],
      scene,
      baseFogNear: 12,
      baseFogFar: 32,
      keyDist: 7.0,
    });

    const activeStyle: StickmanStyleConfig = {
      ...basePlanBStyle,
      ...(overrides?.stickmanStyle ?? {}),
      comicEmotes3D: false,
      comicEmoteOverride: 'none',
    };

    const patientDirOv = overrides
      ? resolveKeyframedCharacterOverride(getCharacterOverride(overrides, sceneId, 'scientist'), c)
          .effective
      : undefined;
    const doctorDirOv = overrides
      ? resolveKeyframedCharacterOverride(getCharacterOverride(overrides, sceneId, 'sign'), c)
          .effective
      : undefined;

    resetProcOverride(_patientProcOv);
    resetProcOverride(_doctorProcOv);

    // Reset default prop states each frame
    traySyringe.visible = true;
    traySyringe.position.set(0.05, 0.024, 0.02);
    traySyringe.rotation.set(0, 0.55, 0);
    handSyringe.visible = false;
    handSyringe.position.set(0.01, -0.02, 0.08);
    handSyringe.rotation.set(0.18, -0.45, -0.25);

    patientHandTissue.visible = false;
    doctorHandTissue.visible = false;
    patientBib.visible = true;

    env.tissueBoxPopupSheet.position.y = 0.092;
    env.tissueBoxPopupSheet.scale.set(1, 1, 1);
    env.exitDoorPivot.rotation.y = 0;

    // Tear visibility intensity (0 = hidden, 0..1 = flowing glistening tears!)
    let tearIntensity = 0;

    // Default Patient state (reclined comfortably in dental chair)
    let pPos: [number, number, number] = [
      PATIENT_CHAIR_POS[0],
      PATIENT_CHAIR_POS[1],
      PATIENT_CHAIR_POS[2],
    ];
    let pYaw = PATIENT_CHAIR_YAW;
    let pPose: ScientistPose = 'lazy_lounge';
    let pExpr: ScientistExpression = 'happy';
    let pExprHint = 'happy';
    let pWalkPhase = 0;
    let pTorsoLean = -0.34;
    let pHeadTilt = 0;
    let pTalkPulse = 0;
    let pEyeLookX = 0;
    let pEyeLookY = 0;
    let pFrozen = false;

    // Default Dentist state (seated on rolling stool facing tray/patient)
    let dPos: [number, number, number] = [
      DOCTOR_STOOL_POS[0],
      DOCTOR_STOOL_POS[1],
      DOCTOR_STOOL_POS[2],
    ];
    let dYaw = -1.18;
    let dPose: ScientistPose = 'sit_sofa';
    let dExpr: ScientistExpression = 'strained';
    let dExprHint = 'strained';
    let dWalkPhase = 0;
    let dTorsoLean = 0.08;
    let dHeadTilt = 0;
    let dTalkPulse = 0;
    let dEyeLookX = 0;
    let dEyeLookY = 0;
    let dFrozen = false;

    // ------------------------------------------------------------------------
    // PER-SCENE 11-BEAT SCRIPTED CHOREOGRAPHY
    // ------------------------------------------------------------------------
    switch (sceneId) {
      case 1: {
        // 1A: Patient reclined comfortably in dental chair, calm relaxed expression, swinging feet gently
        pPose = 'lazy_lounge';
        pExpr = 'happy';
        pExprHint = 'calm';
        pTorsoLean = -0.34;
        pHeadTilt = Math.sin(t * 1.4) * 0.05;
        pEyeLookX = Math.sin(t * 0.9) * 0.18;
        // Relaxed hands resting comfortably over lap
        _patientProcOv.lShoulderXDelta = -0.32;
        _patientProcOv.lElbowXDelta = 0.72;
        _patientProcOv.rShoulderXDelta = -0.32;
        _patientProcOv.rElbowXDelta = 0.72;

        // Doctor already off-screen / softly sniffling beside tray
        dPose = 'sit_bench_pant';
        dExpr = 'strained';
        dExprHint = 'sad';
        dTorsoLean = 0.24;
        tearIntensity = 0.65;
        break;
      }

      case 2: {
        // 1B: Hard Cut -> Dentist sitting on stool crying loudly & trembling with glistening tears!
        const shiverX = Math.sin(t * 36) * 0.008;
        const shiverZ = Math.cos(t * 41) * 0.006;
        const sobPulse = Math.max(0, Math.sin(t * 9.5));

        dPos = [DOCTOR_STOOL_POS[0] + shiverX, DOCTOR_STOOL_POS[1], DOCTOR_STOOL_POS[2] + shiverZ];
        dYaw = -0.78;
        dPose = 'sit_bench_pant';
        dExpr = 'strained';
        dExprHint = 'cry';
        dTorsoLean = 0.26 + sobPulse * 0.08;
        dHeadTilt = Math.sin(t * 8.5) * 0.09;
        dTalkPulse = 0.35 + sobPulse * 0.45;
        tearIntensity = 1.0;

        // Both trembling gloved hands raised near chest/cheeks in pure fear!
        _doctorProcOv.lShoulderXDelta = -1.25 + Math.sin(t * 32) * 0.08;
        _doctorProcOv.lShoulderZDelta = -0.22;
        _doctorProcOv.lElbowXDelta = 1.35;
        _doctorProcOv.rShoulderXDelta = -1.28 + Math.cos(t * 35) * 0.08;
        _doctorProcOv.rShoulderZDelta = 0.22;
        _doctorProcOv.rElbowXDelta = 1.38;
        _doctorProcOv.headPitchDelta = 0.16 + sobPulse * 0.06;

        // Patient remains calm in chair
        pPose = 'lazy_lounge';
        pExpr = 'happy';
        pExprHint = 'calm';
        break;
      }

      case 3: {
        // 2A: Medium Wide Two-Shot — Patient sits super relaxed swinging feet casually while Doctor preps nervously
        pPose = 'lazy_lounge';
        pExpr = 'happy';
        pExprHint = 'happy';
        pTorsoLean = -0.32;
        pWalkPhase = t * 2.8;
        pHeadTilt = Math.sin(t * 2.1) * 0.08;
        pEyeLookX = Math.sin(t * 1.1) * 0.25;
        // Hands loosely clasped behind head / resting casually on stomach
        _patientProcOv.lShoulderXDelta = -0.45;
        _patientProcOv.lElbowXDelta = 0.85;
        _patientProcOv.rShoulderXDelta = -0.45;
        _patientProcOv.rElbowXDelta = 0.85;

        // Dentist sitting nervously beside instrument tray, eyeing the gleaming syringe!
        dYaw = -1.28;
        dPose = 'sit_sofa';
        dExpr = 'thinking';
        dExprHint = 'nervous';
        dTorsoLean = 0.16 + Math.sin(t * 14) * 0.02;
        dEyeLookX = -0.35;
        dEyeLookY = -0.35;
        tearIntensity = 0.25;
        // Right hand hesitantly hovering over instrument tray toward syringe
        const reach = smoother(clamp01((c - 0.35) / 0.55));
        _doctorProcOv.rShoulderXDelta = lerp(-0.35, -0.92, reach) + Math.sin(t * 24) * 0.04 * reach;
        _doctorProcOv.rShoulderYDelta = lerp(0, 0.24, reach);
        _doctorProcOv.rElbowXDelta = lerp(0.65, 0.52, reach);
        _doctorProcOv.lShoulderXDelta = -0.52;
        _doctorProcOv.lElbowXDelta = 0.95;
        break;
      }

      case 4: {
        // 2B: Close-Up (Static) tightly framed on Dentist's blue-gloved hand holding VIOLENTLY TREMBLING syringe!
        traySyringe.visible = false;
        handSyringe.visible = true;

        // Ramp up trembling intensity violently across the beat!
        const shakeAmp = lerp(0.55, 1.35, e);
        const fastVibX = (Math.sin(t * 48) * 0.6 + Math.sin(t * 73) * 0.4) * shakeAmp;
        const fastVibY = (Math.cos(t * 53) * 0.6 + Math.cos(t * 81) * 0.4) * shakeAmp;
        const fastVibZ = Math.sin(t * 61) * shakeAmp;

        dPos = [
          DOCTOR_STOOL_POS[0] - 0.06 + fastVibX * 0.006,
          DOCTOR_STOOL_POS[1],
          DOCTOR_STOOL_POS[2] + fastVibY * 0.005,
        ];
        dYaw = -1.32;
        dPose = 'sit_sofa';
        dExpr = 'shocked';
        dExprHint = 'panic';
        dTorsoLean = 0.22;
        tearIntensity = 0.85;

        // Position right hand right in front of the Close-Up camera above the stainless tray!
        _doctorProcOv.rShoulderXDelta = -1.06 + fastVibX * 0.095;
        _doctorProcOv.rShoulderYDelta = 0.28 + fastVibY * 0.07;
        _doctorProcOv.rShoulderZDelta = -0.10 + fastVibZ * 0.06;
        _doctorProcOv.rElbowXDelta = 0.62 + fastVibY * 0.085;
        // Left hand nervously hovering near wrist trying to steady it
        _doctorProcOv.lShoulderXDelta = -0.88 - fastVibX * 0.04;
        _doctorProcOv.lShoulderYDelta = -0.25;
        _doctorProcOv.lElbowXDelta = 0.96;

        // Extra high-frequency metallic syringe rattle in hand
        handSyringe.position.set(
          0.01 + fastVibX * 0.014,
          -0.02 + fastVibY * 0.014,
          0.085 + fastVibZ * 0.008,
        );
        handSyringe.rotation.set(
          0.18 + fastVibY * 0.22,
          -0.42 + fastVibX * 0.18,
          -0.25 + fastVibZ * 0.26,
        );
        break;
      }

      case 5: {
        // 2C: Medium Close-Up + Slow Zoom In — Dentist drops syringe onto tray, clutches forehead, slumps limply!
        const dropped = c >= 0.14;
        if (!dropped) {
          traySyringe.visible = false;
          handSyringe.visible = true;
          const vib = Math.sin(t * 58) * 0.14;
          handSyringe.rotation.set(0.18 + vib, -0.42, -0.25 - vib);
        } else {
          // Crisp metallic clatter settle bounce on the stainless tray!
          traySyringe.visible = true;
          handSyringe.visible = false;
          const dropT = clamp01((c - 0.14) / 0.18);
          const bounceY = Math.abs(Math.sin(dropT * Math.PI * 2.5)) * (1 - dropT) * 0.055;
          traySyringe.position.set(0.05 + (1 - dropT) * 0.02, 0.024 + bounceY, 0.02);
          traySyringe.rotation.set(0, 0.55 + (1 - dropT) * 0.18, (1 - dropT) * 0.15);
        }

        const slumpU = smoother(clamp01((c - 0.16) / 0.68));
        const shiver = Math.sin(t * 28) * 0.007 * (1 - slumpU * 0.4);
        dPos = [
          DOCTOR_STOOL_POS[0] + shiver,
          DOCTOR_STOOL_POS[1] - slumpU * 0.06,
          DOCTOR_STOOL_POS[2],
        ];
        dYaw = lerp(-1.12, -0.74, slumpU);
        dPose = 'sit_bench_pant';
        dExpr = 'exhausted';
        dExprHint = 'faint';
        dTorsoLean = lerp(0.18, 0.46, slumpU);
        dHeadTilt = lerp(0.0, 0.24, slumpU);
        dTalkPulse = Math.max(0, Math.sin(t * 7.5)) * 0.35;
        tearIntensity = 1.0;

        // Clutch forehead with right hand & cover chest with left hand as swooning!
        _doctorProcOv.rShoulderXDelta = lerp(-1.05, -1.78, slumpU);
        _doctorProcOv.rShoulderZDelta = lerp(-0.08, 0.26, slumpU);
        _doctorProcOv.rElbowXDelta = lerp(0.62, 1.65, slumpU);
        _doctorProcOv.lShoulderXDelta = lerp(-0.82, -1.15, slumpU);
        _doctorProcOv.lShoulderZDelta = -0.18;
        _doctorProcOv.lElbowXDelta = lerp(0.95, 1.48, slumpU);
        _doctorProcOv.headPitchDelta = lerp(0.08, 0.34, slumpU);
        break;
      }

      case 6: {
        // 3A: Medium Two-Shot (Static) — Surprised Patient blinks, slides off chair & stands up; Dentist stays hunched!
        if (c < 0.28) {
          // Sit up surprised looking straight at crying hunched Dentist
          const sitUp = smoother(c / 0.28);
          pPos = [
            PATIENT_CHAIR_POS[0],
            PATIENT_CHAIR_POS[1],
            PATIENT_CHAIR_POS[2],
          ];
          pYaw = lerp(PATIENT_CHAIR_YAW, 0.92, sitUp);
          pPose = 'sit_sofa';
          pExpr = 'thinking';
          pExprHint = 'deadpan_surprised';
          pTorsoLean = lerp(-0.32, 0.10, sitUp);
          pEyeLookX = 0.45;
          _patientProcOv.headYawDelta = 0.22 * sitUp;
        } else if (c < 0.72) {
          // Step cleanly off dental chair onto clinic floor
          const stepU = smoother((c - 0.28) / 0.44);
          pPos = [
            lerp(PATIENT_CHAIR_POS[0], PATIENT_STEP_OFF_POS[0], stepU),
            lerp(PATIENT_CHAIR_POS[1], 0, stepU),
            lerp(PATIENT_CHAIR_POS[2], PATIENT_STEP_OFF_POS[2], stepU),
          ];
          pYaw = lerp(0.92, 1.12, stepU);
          pPose = stepU < 0.85 ? 'walk' : 'inspect';
          pWalkPhase = stepU * Math.PI * 2.2;
          pExpr = 'thinking';
          pExprHint = 'focused';
          pTorsoLean = 0.04;
        } else {
          // Turn calmly toward the white medical cabinet & tissue box in back!
          const turnU = smoother((c - 0.72) / 0.28);
          pPos = [
            lerp(PATIENT_STEP_OFF_POS[0], 0.42, turnU),
            0,
            lerp(PATIENT_STEP_OFF_POS[2], -0.22, turnU),
          ];
          pYaw = lerp(1.12, 2.75, turnU);
          pPose = 'walk';
          pWalkPhase = turnU * Math.PI * 2.4;
          pExpr = 'focused';
          pExprHint = 'calm';
          pTorsoLean = 0.05;
        }

        // Dentist stays hunched & sniffling weakly on stool
        dPos = [DOCTOR_STOOL_POS[0], DOCTOR_STOOL_POS[1] - 0.04, DOCTOR_STOOL_POS[2]];
        dYaw = -0.82;
        dPose = 'sit_bench_pant';
        dExpr = 'exhausted';
        dExprHint = 'cry';
        dTorsoLean = 0.44 + Math.sin(t * 6.5) * 0.04;
        tearIntensity = 0.95;
        _doctorProcOv.lShoulderXDelta = -1.25;
        _doctorProcOv.lElbowXDelta = 1.55;
        _doctorProcOv.rShoulderXDelta = -1.25;
        _doctorProcOv.rElbowXDelta = 1.55;
        _doctorProcOv.headPitchDelta = 0.34;
        break;
      }

      case 7: {
        // 3B: Slow Pan — Patient plucks crisp tissue from plain white cabinet box, walks over & pats Dentist's shoulder!
        if (c < 0.34) {
          // Standing in front of medical cabinet plucking a tissue
          const grabU = smoother(c / 0.34);
          pPos = [PATIENT_CABINET_POS[0], PATIENT_CABINET_POS[1], PATIENT_CABINET_POS[2]];
          pYaw = Math.PI;
          pPose = 'inspect';
          pExpr = 'focused';
          pExprHint = 'calm';
          pTorsoLean = 0.12 * Math.sin(grabU * Math.PI);

          // Reach right hand forward & pull tissue neatly upward
          _patientProcOv.rShoulderXDelta = lerp(-0.45, -1.28, Math.sin(grabU * Math.PI * 0.85));
          _patientProcOv.rElbowXDelta = lerp(0.55, 0.28, Math.sin(grabU * Math.PI));

          if (c >= 0.22) {
            patientHandTissue.visible = true;
            const popU = clamp01((c - 0.22) / 0.12);
            env.tissueBoxPopupSheet.position.y = 0.072 + popU * 0.022;
            env.tissueBoxPopupSheet.scale.setScalar(0.7 + popU * 0.3);
          }
        } else if (c < 0.72) {
          // Walk briskly & calmly from cabinet over to seated Dentist
          const walkU = smoother((c - 0.34) / 0.38);
          pPos = [
            lerp(PATIENT_CABINET_POS[0], PATIENT_COMFORT_POS[0], walkU),
            0,
            lerp(PATIENT_CABINET_POS[2], PATIENT_COMFORT_POS[2], walkU),
          ];
          // Face walking vector (-0.56, +1.18) -> atan2(-0.56, 1.18) ≈ -0.44, smoothly turning to +1.18 at end
          pYaw = lerp(-0.44, 1.18, smoother(clamp01((walkU - 0.55) / 0.45)));
          pPose = 'walk';
          pWalkPhase = walkU * Math.PI * 4.2;
          pExpr = 'focused';
          pExprHint = 'gentle';
          pTorsoLean = 0.05;
          patientHandTissue.visible = true;
          _patientProcOv.rShoulderXDelta = -0.58;
          _patientProcOv.rElbowXDelta = 0.72;
        } else {
          // Stand beside Dentist, offer tissue with right hand & gently pat Dentist's shoulder with left hand!
          const patU = (c - 0.72) / 0.28;
          const patTap = Math.sin(patU * Math.PI * 4.0) * 0.16;
          pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
          pYaw = 1.18;
          pPose = 'pat_shoulder';
          pExpr = 'happy';
          pExprHint = 'gentle';
          pTorsoLean = 0.10;
          patientHandTissue.visible = true;

          // Left arm pats Dentist's shoulder gently; right hand hands over tissue
          _patientProcOv.lShoulderXDelta = -1.08 + patTap;
          _patientProcOv.lShoulderYDelta = -0.18;
          _patientProcOv.lElbowXDelta = 0.45 - patTap * 0.6;
          _patientProcOv.rShoulderXDelta = -0.92;
          _patientProcOv.rElbowXDelta = 0.48;
        }

        // Dentist sits hunched & sniffling, looking up appreciatively as Patient arrives
        const lookUp = smoother(clamp01((c - 0.68) / 0.30));
        dPos = [DOCTOR_STOOL_POS[0], DOCTOR_STOOL_POS[1] - 0.03 * (1 - lookUp), DOCTOR_STOOL_POS[2]];
        dYaw = lerp(-0.85, -1.16, lookUp);
        dPose = 'sit_bench_pant';
        dExpr = 'strained';
        dExprHint = 'cry';
        dTorsoLean = lerp(0.42, 0.22, lookUp);
        tearIntensity = lerp(0.95, 0.75, lookUp);
        _doctorProcOv.lShoulderXDelta = lerp(-1.22, -0.82, lookUp);
        _doctorProcOv.lElbowXDelta = lerp(1.48, 0.85, lookUp);
        _doctorProcOv.rShoulderXDelta = lerp(-1.22, -0.78, lookUp);
        _doctorProcOv.rElbowXDelta = lerp(1.48, 0.92, lookUp);
        _doctorProcOv.headPitchDelta = lerp(0.30, 0.08, lookUp);
        break;
      }

      case 8: {
        // 3C: Medium Two-Shot (Static) — Patient calmly demonstrates slow deep breathing; Dentist wipes eyes with tissue!
        const breathCycle = Math.sin(c * Math.PI * 2.5 - Math.PI * 0.5); // -1 -> +1 -> -1
        const inhale01 = breathCycle * 0.5 + 0.5;

        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 1.24;
        pPose = inhale01 > 0.5 ? 'deep_inhale' : 'exhale_relief';
        pExpr = 'happy';
        pExprHint = 'gentle';
        pTorsoLean = lerp(0.05, -0.06, inhale01);
        pHeadTilt = Math.sin(t * 1.8) * 0.05;
        pTalkPulse = c < 0.78 ? 0.35 + Math.abs(Math.sin(t * 9.2)) * 0.5 : 0;

        // Smooth calming hands rising on inhale & gently lowering on exhale!
        _patientProcOv.lShoulderXDelta = lerp(-0.55, -1.25, inhale01);
        _patientProcOv.lElbowXDelta = lerp(0.88, 0.52, inhale01);
        _patientProcOv.rShoulderXDelta = lerp(-0.55, -1.25, inhale01);
        _patientProcOv.rElbowXDelta = lerp(0.88, 0.52, inhale01);

        // Dentist now holds the crisp white tissue in left hand and gently dabs tears under glasses!
        doctorHandTissue.visible = true;
        const dabPulse = Math.sin(t * 6.4) * 0.10;
        dPos = [DOCTOR_STOOL_POS[0], DOCTOR_STOOL_POS[1], DOCTOR_STOOL_POS[2]];
        dYaw = -1.16;
        dPose = 'sit_sofa';
        dExpr = c < 0.55 ? 'strained' : 'focused';
        dExprHint = c < 0.55 ? 'sad' : 'calm';
        dTorsoLean = lerp(0.22, 0.04, e) - inhale01 * 0.06;
        tearIntensity = lerp(0.75, 0.08, e);

        // Left hand lifts tissue to cheek/eyes to wipe tears
        _doctorProcOv.lShoulderXDelta = -1.48 + dabPulse;
        _doctorProcOv.lShoulderZDelta = -0.18;
        _doctorProcOv.lElbowXDelta = 1.52 + dabPulse * 0.6;
        // Right hand relaxes gently on lap following the breathing rhythm
        _doctorProcOv.rShoulderXDelta = -0.35 - inhale01 * 0.14;
        _doctorProcOv.rElbowXDelta = 0.78;
        break;
      }

      case 9: {
        // 4A: Cut -> Medium Close-Up (Static) on Dentist straightening up hopefully & pointing to syringe!
        doctorHandTissue.visible = true;
        const perkU = smoother(clamp01(c / 0.42));
        const pointU = smoother(clamp01((c - 0.25) / 0.45));

        dPos = [DOCTOR_STOOL_POS[0], DOCTOR_STOOL_POS[1], DOCTOR_STOOL_POS[2]];
        dYaw = -1.18;
        dPose = 'sit_sofa';
        dExpr = 'happy';
        dExprHint = 'hopeful';
        dTorsoLean = lerp(0.06, -0.02, perkU);
        dHeadTilt = lerp(0.04, -0.06, perkU);
        dTalkPulse = c > 0.22 ? 0.35 + Math.abs(Math.sin(t * 10.4)) * 0.55 : 0;
        tearIntensity = 0;

        // Left hand lowers tissue neatly down to lap/chest; right hand gestures toward syringe on tray!
        _doctorProcOv.lShoulderXDelta = lerp(-0.95, -0.45, perkU);
        _doctorProcOv.lElbowXDelta = lerp(1.15, 0.82, perkU);
        _doctorProcOv.rShoulderXDelta = lerp(-0.35, -1.04, pointU);
        _doctorProcOv.rShoulderYDelta = lerp(0, 0.24, pointU);
        _doctorProcOv.rElbowXDelta = lerp(0.75, 0.26, pointU);

        // Patient stands listening calmly
        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 1.24;
        pPose = 'chat_listen';
        pExpr = 'happy';
        pExprHint = 'calm';
        pTorsoLean = 0.02;
        break;
      }

      case 10: {
        // 4B: Cut -> Medium Close-Up (Static) on Patient (Shot-Reverse-Shot) smiling deadpan, shaking head & last pat!
        doctorHandTissue.visible = true;
        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 1.24;
        pPose = c > 0.52 ? 'pat_shoulder' : 'chat_talk';
        pExpr = 'proud';
        pExprHint = 'smirk';
        pTorsoLean = 0.04;
        pTalkPulse = 0.38 + Math.abs(Math.sin(t * 9.8)) * 0.5;

        // Gentle calm head shake left-right while delivering deadpan dismissal
        const shakeWave = Math.sin(c * Math.PI * 3.5) * 0.24 * (1 - clamp01((c - 0.65) / 0.35));
        _patientProcOv.headYawDelta = shakeWave;
        _patientProcOv.headRollDelta = -shakeWave * 0.25;

        // One last reassuring pat on Dentist's shoulder in second half of beat
        const patU = clamp01((c - 0.45) / 0.55);
        const patTap = Math.sin(patU * Math.PI * 3.0) * 0.16 * (patU > 0 ? 1 : 0);
        _patientProcOv.lShoulderXDelta = lerp(-0.22, -1.06, smoother(clamp01(patU * 2.2))) + patTap;
        _patientProcOv.lElbowXDelta = lerp(0.42, 0.48, smoother(clamp01(patU * 2.2))) - patTap * 0.5;
        // Right hand gives a dismissive "it's totally fine" small wave
        _patientProcOv.rShoulderXDelta = -0.62 + Math.sin(t * 5.2) * 0.10;
        _patientProcOv.rElbowXDelta = 0.72;

        // Dentist watching Patient expectantly
        dPos = [DOCTOR_STOOL_POS[0], DOCTOR_STOOL_POS[1], DOCTOR_STOOL_POS[2]];
        dYaw = -1.18;
        dPose = 'sit_sofa';
        dExpr = 'thinking';
        dExprHint = 'hopeful';
        dTorsoLean = 0.0;
        _doctorProcOv.lShoulderXDelta = -0.45;
        _doctorProcOv.lElbowXDelta = 0.85;
        break;
      }

      case 11:
      default: {
        // 4C: Punchline — Patient waves casually & strolls out right-wall clinic exit door;
        //     Dentist freezes STONE-STILL clutching tissue in utter slack-jawed shock!
        doctorHandTissue.visible = true;

        if (c < 0.24) {
          // Deliver "...biar saya cabut sendiri di rumah." with casual smile & wave
          const waveU = c / 0.24;
          pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
          pYaw = lerp(1.24, 0.68, smoother(waveU));
          pPose = 'wave_casual';
          pExpr = 'proud';
          pExprHint = 'smirk';
          pTorsoLean = 0.0;
          pTalkPulse = 0.42 + Math.abs(Math.sin(t * 10.5)) * 0.48;
          _patientProcOv.rShoulderXDelta = -1.65;
          _patientProcOv.rShoulderZDelta = -0.25 + Math.sin(t * 11) * 0.22;
          _patientProcOv.rElbowXDelta = 0.65;
        } else {
          // Turn and casually stroll out through the clinic exit door in the background!
          const walkU = smoother(clamp01((c - 0.24) / 0.74));
          pPos = [
            lerp(PATIENT_COMFORT_POS[0], PATIENT_EXIT_TARGET_POS[0], walkU),
            0,
            lerp(PATIENT_COMFORT_POS[2], PATIENT_EXIT_TARGET_POS[2], walkU),
          ];
          // Facing right-slightly-back toward exit door (3.26, 0, -0.55)
          pYaw = lerp(0.68, 1.72, smoother(clamp01((c - 0.24) / 0.16)));
          pPose = 'smug_stroll';
          pWalkPhase = (c - 0.24) * 14.5;
          pExpr = 'happy';
          pExprHint = 'smirk';
          pTorsoLean = 0.02;
          // One casual backward wave as walking away
          if (c < 0.46) {
            _patientProcOv.rShoulderXDelta = -1.35;
            _patientProcOv.rShoulderZDelta = -0.22 + Math.sin(t * 10) * 0.18;
            _patientProcOv.rElbowXDelta = 0.55;
          }
          // Open right-wall clinic exit door smoothly as Patient approaches!
          const doorOpenU = smoother(clamp01((c - 0.44) / 0.36));
          env.exitDoorPivot.rotation.y = -1.22 * doorOpenU;
        }

        // Dentist reacts with delayed comedic freeze -> STONE-STILL slack-jawed shock clutching tissue!
        const shockHit = smoother(clamp01((c - 0.14) / 0.14));
        const isStoneFrozen = c >= 0.30;
        dPos = [DOCTOR_STOOL_POS[0], DOCTOR_STOOL_POS[1], DOCTOR_STOOL_POS[2]];
        dYaw = lerp(-1.12, -0.32, shockHit);
        dPose = 'sit_sofa';
        dExpr = shockHit > 0.3 ? 'shocked' : 'thinking';
        dExprHint = shockHit > 0.3 ? 'shocked' : 'focused';
        dTorsoLean = lerp(0.02, -0.09, shockHit);
        dHeadTilt = 0.02 * shockHit;
        dEyeLookX = lerp(-0.18, 0.0, shockHit);
        dFrozen = isStoneFrozen;

        // Awkwardly frozen clutching crumpled tissue near chest, right arm frozen mid-air!
        _doctorProcOv.lShoulderXDelta = lerp(-0.45, -0.92, shockHit);
        _doctorProcOv.lElbowXDelta = lerp(0.85, 1.28, shockHit);
        _doctorProcOv.rShoulderXDelta = lerp(-0.32, -0.58, shockHit);
        _doctorProcOv.rShoulderZDelta = lerp(0, 0.18, shockHit);
        _doctorProcOv.rElbowXDelta = lerp(0.75, 0.96, shockHit);
        break;
      }
    }

    // Animate glistening teardrops streaming down Dentist's cheeks (zero allocations)
    if (tearIntensity > 0.02) {
      doctorTeardrops.group.visible = true;
      for (let i = 0; i < doctorTeardrops.drops.length; i++) {
        const drop = doctorTeardrops.drops[i];
        const side = i % 2 === 0 ? -1 : 1;
        const phase = (t * 2.1 + i * 0.27) % 1.0;
        drop.visible = true;
        drop.position.set(
          side * (0.068 + Math.sin(phase * Math.PI) * 0.012),
          -0.015 - phase * 0.145,
          0.205 - phase * 0.014,
        );
        const dropScale = Math.sin(phase * Math.PI) * (0.65 + 0.45 * tearIntensity);
        drop.scale.setScalar(Math.max(0.01, dropScale));
      }
    } else {
      doctorTeardrops.group.visible = false;
    }

    // Update both Seamless-Body + Solid-Sculpted-Hair rigs!
    updateClinicActor(patientRig, patientSpec, {
      pos: pPos,
      yaw: pYaw,
      pose: pPose,
      expr: pExpr,
      exprHint: pExprHint,
      walkPhase: pWalkPhase,
      torsoLean: pTorsoLean,
      headTilt: pHeadTilt,
      talkPulse: pTalkPulse,
      eyeLookX: pEyeLookX,
      eyeLookY: pEyeLookY,
      frozen: pFrozen,
      seedIdx: 1,
      activeStyle,
      t,
      dt,
      cameraPos,
      procJointOv: _patientProcOv,
      dirCharOv: patientDirOv,
    });

    updateClinicActor(dentistRig, dentistSpec, {
      pos: dPos,
      yaw: dYaw,
      pose: dPose,
      expr: dExpr,
      exprHint: dExprHint,
      walkPhase: dWalkPhase,
      torsoLean: dTorsoLean,
      headTilt: dHeadTilt,
      talkPulse: dTalkPulse,
      eyeLookX: dEyeLookX,
      eyeLookY: dEyeLookY,
      frozen: dFrozen,
      seedIdx: 2,
      activeStyle,
      t,
      dt,
      cameraPos,
      procJointOv: _doctorProcOv,
      dirCharOv: doctorDirOv,
    });

    // Apply Director object transform overrides cleanly
    baseTransforms.scientist.pos.set(pPos[0], pPos[1], pPos[2]);
    baseTransforms.sign.pos.set(dPos[0], dPos[1], dPos[2]);
    applyDirectorObjectTransforms(editableObjects, baseTransforms, overrides, sceneId, u);
  }

  const colliders: ClippingCollider[] = [
    {
      id: 'patient_hero',
      label: 'Pasien',
      kind: 'character',
      object: patientRig.group,
      editableId: 'scientist',
      floorY: 0,
    },
    {
      id: 'dentist_doctor',
      label: 'Dokter Gigi',
      kind: 'character',
      object: dentistRig.group,
      editableId: 'sign',
      floorY: 0,
    },
    {
      id: 'dental_unit',
      label: 'Kursi Gigi',
      kind: 'equipment',
      object: env.dentalUnitGroup,
      editableId: 'table',
      floorY: 0,
      blocksCamera: false,
    },
    {
      id: 'doctor_stool',
      label: 'Kursi Putar Dokter',
      kind: 'equipment',
      object: env.doctorStoolGroup,
      editableId: 'microscope',
      floorY: 0,
      blocksCamera: false,
    },
    {
      id: 'medical_cabinet',
      label: 'Kabinet Medis',
      kind: 'equipment',
      object: env.cabinetGroup,
      editableId: 'rack',
      floorY: 0,
    },
  ];

  return {
    root,
    scientist: patientRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    colliders,
    getMotionDebugSnapshots: () => [
      patientRig.getMotionDebugSnapshot('scientist'),
      dentistRig.getMotionDebugSnapshot('sign'),
    ],
    getActiveBoxesForScene: () => [],
    getFocusContext: (sceneId: number) => {
      if (sceneId === 4) {
        // 2B Close-Up focuses tightly on the gleaming trembling syringe above the tray!
        _focusProp.copy(env.traySyringeRestPos);
        _focusProp.y += 0.14;
        _focusHead.copy(_focusProp);
        _focusChest.copy(_focusProp);
        return {
          headPos: _focusHead,
          chestPos: _focusChest,
          propPos: _focusProp,
          subjectColliderId: 'dental_syringe',
          subjectLabel: 'Jarum Suntik & Tangan Dokter',
          subjectEditableId: 'dish',
          isPropInsert: true,
        };
      }
      const isDoctorFocus = sceneId === 2 || sceneId === 5 || sceneId === 9 || sceneId === 11;
      const targetRig = isDoctorFocus ? dentistRig : patientRig;
      targetRig.getHeadWorldPosition(_focusHead);
      targetRig.getChestWorldPosition(_focusChest);
      _focusProp.copy(_focusChest);
      return {
        headPos: _focusHead,
        chestPos: _focusChest,
        propPos: _focusProp,
        subjectColliderId: isDoctorFocus ? 'dentist_doctor' : 'patient_hero',
        subjectLabel: isDoctorFocus ? 'Dokter Gigi' : 'Pasien',
        subjectEditableId: isDoctorFocus ? 'sign' : 'scientist',
        isPropInsert: false,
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
      for (const d of env.disposables) d.dispose();
      scene.remove(root);
    },
  };
}
