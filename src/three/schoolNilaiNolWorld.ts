import * as THREE from 'three';
import { createBackdropShader, createToonGradient, updateOutlineBoilState } from './shaders';
import type { WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import type {
  CharacterAnimOverride,
  DirectorOverrides,
  EditableObjectId,
} from '../story/directorStore';
import {
  getCharacterOverride,
  getLightingOverride,
  getObjectOverride,
  isPlanBStylePreset,
  sanitizeStickmanStyleConfig,
} from '../story/directorStore';
import type { LightPresetKey } from '../story/penicillinData';
import type { ShortProject, StudioSceneBeat } from '../story/studioTypes';
import type { ScientistCardRig } from './toonCast';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import {
  createDeterministicExtraSpec,
  SchoolCharacterRig,
  SchoolExpressionId,
  SchoolPoseParams,
} from './schoolCharacterRig';
import { buildSchoolSets, SeatCoord } from './schoolSetsBuilder';
import { solveSchoolCharacterCollisions } from './characterCollisionSolver';

// ============================================================================
// LIGHTING PRESETS (L1 - L4) WITH SMOOTH 0.35s INTERPOLATION
// ============================================================================
interface SchoolLightPreset {
  keyColor: THREE.Color;
  keyIntensity: number;
  keyPos: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  rimPos: THREE.Vector3;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fogColor: THREE.Color;
  fogNear: number;
  fogFar: number;
}

const LIGHT_PRESETS: Record<'L1' | 'L2' | 'L3' | 'L4' | 'EXT', SchoolLightPreset> = {
  // L1 Pagi cerah (kelas): key hangat #FFF1D6 +-2.0 dari kiri-atas-depan (elevasi 45°), fill langit #CFE3FF / tanah #E8D9C0 +-0.6, rim +-0.5
  L1: {
    keyColor: new THREE.Color('#FFF1D6'),
    keyIntensity: 2.05,
    keyPos: new THREE.Vector3(-6.2, 6.8, -1.5),
    hemiSky: new THREE.Color('#CFE3FF'),
    hemiGround: new THREE.Color('#E8D9C0'),
    hemiIntensity: 0.72,
    rimColor: new THREE.Color('#fff7ed'),
    rimIntensity: 0.55,
    rimPos: new THREE.Vector3(2.5, 2.8, 3.8),
    skyTop: new THREE.Color('#8ec5fc'),
    skyHorizon: new THREE.Color('#e2f0ff'),
    fogColor: new THREE.Color('#dceafa'),
    fogNear: 14,
    fogFar: 38,
  },
  // L2 Koridor dingin: key putih kebiruan #E8F0FF +-1.6, fill dingin +-0.5
  L2: {
    keyColor: new THREE.Color('#E8F0FF'),
    keyIntensity: 1.55,
    keyPos: new THREE.Vector3(-4.5, 4.2, 2.2),
    hemiSky: new THREE.Color('#bfd7f5'),
    hemiGround: new THREE.Color('#64748b'),
    hemiIntensity: 0.52,
    rimColor: new THREE.Color('#93c5fd'),
    rimIntensity: 0.5,
    rimPos: new THREE.Vector3(1.8, 2.4, -3.5),
    skyTop: new THREE.Color('#334155'),
    skyHorizon: new THREE.Color('#94a3b8'),
    fogColor: new THREE.Color('#94a3b8'),
    fogNear: 12,
    fogFar: 30,
  },
  // L3 Ruang guru sore/malam sederhana yang terang dan nyaman (bukan gelap total)
  L3: {
    keyColor: new THREE.Color('#ffe2b8'),
    keyIntensity: 1.55,
    keyPos: new THREE.Vector3(-2.6, 3.8, 1.4),
    hemiSky: new THREE.Color('#b6cae6'),
    hemiGround: new THREE.Color('#9c8162'),
    hemiIntensity: 0.92,
    rimColor: new THREE.Color('#93c5fd'),
    rimIntensity: 0.85,
    rimPos: new THREE.Vector3(-2.6, 1.8, -0.2),
    skyTop: new THREE.Color('#1a2a4a'),
    skyHorizon: new THREE.Color('#324a72'),
    fogColor: new THREE.Color('#253554'),
    fogNear: 12,
    fogFar: 32,
  },
  // L4 Emas pagi: key rendah (elevasi 15°) #FFC970 +-2.6, bayangan panjang melintasi meja
  L4: {
    keyColor: new THREE.Color('#FFC970'),
    keyIntensity: 2.6,
    keyPos: new THREE.Vector3(-9.5, 2.55, -0.8),
    hemiSky: new THREE.Color('#fde68a'),
    hemiGround: new THREE.Color('#92400e'),
    hemiIntensity: 0.58,
    rimColor: new THREE.Color('#fed7aa'),
    rimIntensity: 0.68,
    rimPos: new THREE.Vector3(3.2, 2.2, -3.5),
    skyTop: new THREE.Color('#f59e0b'),
    skyHorizon: new THREE.Color('#fef3c7'),
    fogColor: new THREE.Color('#fde68a'),
    fogNear: 14,
    fogFar: 40,
  },
  // Exterior morning (Scene 04)
  EXT: {
    keyColor: new THREE.Color('#FFE8BE'),
    keyIntensity: 2.25,
    keyPos: new THREE.Vector3(-9.0, 7.2, 6.0),
    hemiSky: new THREE.Color('#9bd1fa'),
    hemiGround: new THREE.Color('#a3b18a'),
    hemiIntensity: 0.78,
    rimColor: new THREE.Color('#ffedd5'),
    rimIntensity: 0.45,
    rimPos: new THREE.Vector3(6.0, 5.0, -8.0),
    skyTop: new THREE.Color('#4f8fd6'),
    skyHorizon: new THREE.Color('#ffdbb8'),
    fogColor: new THREE.Color('#f3dcc4'),
    fogNear: 18,
    fogFar: 55,
  },
};

function getPresetForScene(sceneId: number): 'L1' | 'L2' | 'L3' | 'L4' | 'EXT' {
  if (sceneId === 4) return 'EXT';
  if (sceneId === 6 || sceneId === 7 || sceneId === 8) return 'L2';
  if (sceneId >= 12 && sceneId <= 17) return 'L3';
  if (sceneId >= 18) return 'L4';
  return 'L1';
}

// ============================================================================
// DETERMINISTIC CAMERA CHOREOGRAPHER FOR ALL 19 SCENES (FOV 50° / 55° Scene 05)
// ============================================================================
function smoother(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export interface SchoolCameraResult {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollDeg: number;
  hardSnap: boolean;
}

const _camPos = new THREE.Vector3();
const _camTgt = new THREE.Vector3();

export function evaluateSchoolNilaiNolCamera(
  scene: Pick<StudioSceneBeat, 'id'>,
  u: number,
  t: number,
): SchoolCameraResult {
  const s = smoother(u);
  let fov = 50; // Locked portrait vertical FOV 50° per spec
  let rollDeg = 0;
  let hardSnap = false;

  switch (scene.id) {
    case 1: {
      // Wide from behind B8, h=3.4, tilted -28°, slow dolly-in 1.0 -> 1.08x
      _camPos.set(0.0, 3.4 - 0.14 * s, 4.70 - 0.45 * s);
      _camTgt.set(0.0, 1.05, -0.75);
      break;
    }
    case 2: {
      // A (0..0.53): Front-3/4 insert of Dika's red "0" desk paper + smiling stickman face (students face -Z!)
      // B (0.53..1.0): Whip pan 0.15s to front-3/4 of Sari proudly lifting her red "0" paper facing camera!
      const ua = smoother(u / 0.53);
      const ax = THREE.MathUtils.lerp(1.22, 1.40, ua);
      const ay = 1.38;
      const az = THREE.MathUtils.lerp(-2.16, -2.06, ua);
      const atx = 1.86;
      const aty = 0.90;
      const atz = -1.36;

      const ub = smoother((u - 0.62) / 0.38);
      const bx = THREE.MathUtils.lerp(0.22, 0.34, ub);
      const by = 1.26;
      const bz = THREE.MathUtils.lerp(-3.38, -3.28, ub);
      const btx = 0.77;
      const bty = 1.06;
      const btz = -2.20;

      if (u < 0.53) {
        _camPos.set(ax, ay, az);
        _camTgt.set(atx, aty, atz);
      } else if (u < 0.62) {
        const w = smoother((u - 0.53) / 0.09);
        _camPos.set(
          THREE.MathUtils.lerp(1.40, 0.22, w),
          THREE.MathUtils.lerp(ay, by, w),
          THREE.MathUtils.lerp(-2.06, -3.38, w),
        );
        _camTgt.set(
          THREE.MathUtils.lerp(atx, btx, w),
          THREE.MathUtils.lerp(aty, bty, w),
          THREE.MathUtils.lerp(atz, btz, w),
        );
      } else {
        _camPos.set(bx, by, bz);
        _camTgt.set(btx, bty, btz);
      }
      break;
    }
    case 3: {
      // Front-left h=1.3 facing doorway on right wall, MW (4m) dolly-in 1.0 -> 1.25x
      _camPos.set(
        THREE.MathUtils.lerp(-1.18, -0.35, s),
        1.32,
        THREE.MathUtils.lerp(-2.22, -2.55, s),
      );
      _camTgt.set(
        THREE.MathUtils.lerp(2.45, 2.08, s),
        1.24,
        -3.70,
      );
      break;
    }
    case 4: {
      // Set D Exterior: low angle tilt up from gate to roof, W, dolly forward 3%
      _camPos.set(0.25, 1.38, 11.4 - 0.55 * s);
      _camTgt.set(0.0, THREE.MathUtils.lerp(2.2, 4.35, s), -4.5);
      break;
    }
    case 5: {
      // Overhead aerial camera: h=8 -> 7 crane down, -90° pitch, FOV 55° covering all 4x8 desks
      fov = 55;
      _camPos.set(0.0, THREE.MathUtils.lerp(8.0, 7.0, s), 0.92);
      _camTgt.set(0.0, 0.72, 0.88);
      break;
    }
    case 6: {
      // Door eavesdropping: low-mid angle framing all 4 well-spaced staggered peeking stickmen + door crack!
      _camPos.set(0.58, 1.14, -3.48);
      _camTgt.set(2.26, 1.22, THREE.MathUtils.lerp(-3.48, -3.76, s));
      break;
    }
    case 7: {
      // Set B Corridor two-shot M (3m), low angle, dolly 1.0 -> 1.15x
      _camPos.set(0.0, 1.06, THREE.MathUtils.lerp(2.72, 2.34, s));
      _camTgt.set(0.0, 1.30, -0.20);
      break;
    }
    case 8: {
      // A (0..0.5): MC (1.4m) static eye-level on Raka
      // B (0.5..1.0): Hard cut to C (1.0m) facing door glass where Dika peers through (0.15m behind)
      if (u < 0.50) {
        _camPos.set(-0.08, 1.50, 1.22);
        _camTgt.set(0.24, 1.44, -0.20);
      } else {
        hardSnap = u < 0.56;
        _camPos.set(0.08, 1.44, 0.20);
        _camTgt.set(1.22, 1.43, 0.20);
      }
      break;
    }
    case 9: {
      // A (0..0.47): Huddle of 4 key students, low angle Dutch 4°, MC
      // B (0.47..1.0): Whip pan to Wide from back of class
      if (u < 0.47) {
        rollDeg = 4.0;
        _camPos.set(0.32, 1.02, -1.62);
        _camTgt.set(1.36, 1.22, -2.92);
      } else if (u < 0.56) {
        const w = smoother((u - 0.47) / 0.09);
        rollDeg = THREE.MathUtils.lerp(4.0, 0, w);
        _camPos.set(
          THREE.MathUtils.lerp(0.32, 0.0, w),
          THREE.MathUtils.lerp(1.02, 3.25, w),
          THREE.MathUtils.lerp(-1.62, 4.55, w),
        );
        _camTgt.set(
          THREE.MathUtils.lerp(1.36, 0.0, w),
          THREE.MathUtils.lerp(1.22, 1.05, w),
          THREE.MathUtils.lerp(-2.92, -0.85, w),
        );
      } else {
        _camPos.set(0.0, 3.25, 4.55);
        _camTgt.set(0.0, 1.05, -0.85);
      }
      break;
    }
    case 10: {
      // A (0..0.5): M from right, dolly-in 1.0 -> 1.2x, h=1.4, Dika + chalkboard "2 + 2 = 5"
      // B (0.5..1.0): MC (1.45m) static on Raka stunned beside board
      if (u < 0.50) {
        const ua = smoother(u / 0.50);
        _camPos.set(
          THREE.MathUtils.lerp(1.42, 1.18, ua),
          1.40,
          THREE.MathUtils.lerp(-2.15, -2.52, ua),
        );
        _camTgt.set(0.28, 1.38, -4.75);
      } else {
        hardSnap = u < 0.55;
        _camPos.set(-0.74, 1.48, -2.80);
        _camTgt.set(-1.12, 1.46, -4.25);
      }
      break;
    }
    case 11: {
      // A (0..0.55): M on Sari pointing at Indonesia map pin, dolly-in 1.0 -> 1.2x
      // B (0.55..1.0): Smooth pan 25° left past Raka facepalming toward front-row extras
      if (u < 0.55) {
        const ua = smoother(u / 0.55);
        _camPos.set(
          THREE.MathUtils.lerp(1.52, 1.56, ua),
          1.46,
          THREE.MathUtils.lerp(-2.12, -2.56, ua),
        );
        _camTgt.set(1.88, 1.46, -5.05);
      } else {
        const ub = smoother((u - 0.55) / 0.45);
        _camPos.set(
          THREE.MathUtils.lerp(1.56, 0.92, ub),
          THREE.MathUtils.lerp(1.46, 1.54, ub),
          THREE.MathUtils.lerp(-2.56, -1.62, ub),
        );
        _camTgt.set(
          THREE.MathUtils.lerp(1.88, -0.45, ub),
          THREE.MathUtils.lerp(1.46, 1.24, ub),
          THREE.MathUtils.lerp(-5.05, -2.95, ub),
        );
      }
      break;
    }
    case 12: {
      // Set C Night Office: high angle ~55° from top-left, MW, dolly-in 1.0 -> 1.15x
      _camPos.set(
        THREE.MathUtils.lerp(-0.96, -0.84, s),
        THREE.MathUtils.lerp(2.26, 2.06, s),
        THREE.MathUtils.lerp(1.02, 0.88, s),
      );
      _camTgt.set(-0.02, 0.90, -0.04);
      break;
    }
    case 13: {
      // Set C Close (1.05m -> 0.94m, never < 0.90m!), eye-level punch-in 1.0 -> 1.15x on Raka's sudden realization
      _camPos.set(0.03, 1.28, THREE.MathUtils.lerp(0.60, 0.49, s));
      _camTgt.set(0.0, 1.26, -0.45);
      break;
    }
    case 14: {
      // Set C Zoom OUT from MC to high-angle MW while fanning 10 red-"0" papers (end dist >= 1.6m)
      _camPos.set(
        THREE.MathUtils.lerp(0.14, 0.42, s),
        THREE.MathUtils.lerp(1.46, 2.38, s),
        THREE.MathUtils.lerp(0.88, 1.02, s),
      );
      _camTgt.set(0.02, THREE.MathUtils.lerp(0.96, 0.86, s), 0.02);
      break;
    }
    case 15: {
      // A (0..0.5): Insert 0.80m from two lifted neat exam papers (hands visible, paper <= 70% width)
      // B (0.5..1.0): Smooth 25° pan to small gold trophy shelf behind desk
      if (u < 0.50) {
        _camPos.set(0.06, 1.14, 0.78);
        _camTgt.set(0.02, 1.02, -0.02);
      } else {
        const ub = smoother((u - 0.50) / 0.50);
        _camPos.set(
          THREE.MathUtils.lerp(0.06, -0.14, ub),
          THREE.MathUtils.lerp(1.14, 1.44, ub),
          THREE.MathUtils.lerp(0.78, 0.98, ub),
        );
        _camTgt.set(
          THREE.MathUtils.lerp(0.02, 0.68, ub),
          THREE.MathUtils.lerp(1.02, 1.50, ub),
          THREE.MathUtils.lerp(-0.02, -1.32, ub),
        );
      }
      break;
    }
    case 16: {
      // Set C slow dolly-in to MC (1.5m), 1.0 -> 1.15x on Raka leaning back smiling
      _camPos.set(
        THREE.MathUtils.lerp(0.26, 0.20, s),
        THREE.MathUtils.lerp(1.36, 1.32, s),
        THREE.MathUtils.lerp(1.04, 0.88, s),
      );
      _camTgt.set(0.0, 1.22, -0.48);
      break;
    }
    case 17: {
      // Set C from behind shoulder, M, static as Raka packs & turns off lamp
      _camPos.set(-0.62, 1.52, -1.26);
      _camTgt.set(0.05, 1.02, 0.14);
      break;
    }
    case 18: {
      // Set A L4 Golden Morning: from behind B8 down center aisle, W, dolly-in 1.0 -> 1.08x
      _camPos.set(0.0, 2.32, THREE.MathUtils.lerp(4.65, 4.22, s));
      _camTgt.set(0.18, 1.22, -2.50);
      break;
    }
    case 19:
    default: {
      // Set A L4 Finale: from front-left M (2.6m -> 2.18m >= 2.0m), giant chalk "A", Raka, and Dika all legible!
      // Hold last 0.3s (u > 0.82) completely still for hard punch cut!
      const moveU = smoother(Math.min(1, u / 0.82));
      _camPos.set(
        THREE.MathUtils.lerp(-1.18, -0.88, moveU),
        1.50,
        THREE.MathUtils.lerp(-2.05, -2.38, moveU),
      );
      _camTgt.set(0.24, 1.36, -4.25);
      break;
    }
  }

  // Subtle organic camera breath only on wide/medium non-held shots (never jittering close-ups)
  if (scene.id !== 19 && scene.id !== 8 && scene.id !== 13) {
    _camPos.y += Math.sin(t * 1.4) * 0.006;
  }

  return {
    pos: _camPos,
    target: _camTgt,
    fov,
    rollDeg,
    hardSnap,
  };
}

// ============================================================================
// MAIN WORLD BUILDER FOR "SATU KELAS JUARA MENDADAK DAPAT NILAI NOL"
// ============================================================================
interface ExtraAgent {
  seat: SeatCoord;
  rig: SchoolCharacterRig;
  phase: number;
  speedMul: number;
  baseYawOffset: number;
  fidgetKind: number; // 0: write, 1: pen twirl, 2: chin rest, 3: head scratch, 4: glance neighbor, 5: desk tap
  fidgetPeriod: number;
  blinkPeriod: number;
  weightPeriod: number;
  distFromDoor: number;
  distFromFront: number;
  isHoldingLaughInS10?: boolean;
  isNoteTakerInS11?: boolean;
  isCeilingLaughInS11?: boolean;
}

export function buildSchoolNilaiNolWorld(
  scene: THREE.Scene,
  lowSpec: boolean,
  _project: ShortProject,
): WorldHandles {
  const root = new THREE.Group();
  root.name = 'SchoolNilaiNolWorld';
  scene.add(root);

  const toonGrad = createToonGradient([115, 190, 255]);
  const disposables: { dispose: () => void }[] = [];

  // Backdrop dome (for interior windows / subtle horizon fallback)
  const backdrop = createBackdropShader('#8ec5fc', '#e2f0ff');
  const skySphereGeo = new THREE.SphereGeometry(48, 20, 14);
  const skySphere = new THREE.Mesh(skySphereGeo, backdrop.material);
  skySphere.userData.isNonSolid = true;
  disposables.push(skySphereGeo, backdrop.material);
  root.add(skySphere);

  // Lighting Rig (Key Directional with PCFSoft shadows + Hemisphere Fill + Rim PointLight)
  const keyLight = new THREE.DirectionalLight('#FFF1D6', 2.05);
  keyLight.position.copy(LIGHT_PRESETS.L1.keyPos);
  keyLight.castShadow = !lowSpec;
  keyLight.shadow.mapSize.set(lowSpec ? 512 : 1024, lowSpec ? 512 : 1024);
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 26;
  keyLight.shadow.camera.left = -7.5;
  keyLight.shadow.camera.right = 7.5;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -7.5;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#CFE3FF', '#E8D9C0', 0.72);
  scene.add(hemiLight);

  const rimLight = new THREE.PointLight('#fff7ed', 0.55, 18, 1.5);
  rimLight.position.copy(LIGHT_PRESETS.L1.rimPos);
  scene.add(rimLight);

  // Build all 4 Sets (Set A Classroom, Set B Corridor, Set C Night Office, Set D Exterior)
  const sets = buildSchoolSets(toonGrad);
  root.add(sets.setA, sets.setB, sets.setC, sets.setD);

  // Build the 6 Hero Articulated Characters (Zero BoxGeometry, Full Outlines, 4x3 Face Atlas!)
  const raka = new SchoolCharacterRig(
    {
      id: 'pak_raka',
      name: 'Pak Raka',
      role: 'teacher_raka',
      heightMeters: 1.75,
      widthScale: 1.0,
      headScale: 1.0,
      skinColor: '#cc895a', // Warm sawo matang
      hairColor: '#1c1917',
      hairStyle: 'raka_quiff',
      glassesStyle: 1, // Round thin glasses
      hasOutline: true,
    },
    toonGrad,
  );

  const principal = new SchoolCharacterRig(
    {
      id: 'kepala_sekolah',
      name: 'Kepala Sekolah',
      role: 'principal',
      heightMeters: 1.68,
      widthScale: 1.06,
      headScale: 1.02,
      skinColor: '#935736', // Deep warm brown
      hairColor: '#e2e8f0', // White side hair
      hairStyle: 'principal_side',
      glassesStyle: 2,
      mustache: true,
      bellyFactor: 0.48,
      hasOutline: true,
    },
    toonGrad,
  );

  const dika = new SchoolCharacterRig(
    {
      id: 'dika',
      name: 'Dika (Ketua Kelas)',
      role: 'student_male',
      heightMeters: 1.66, // Tall class president
      widthScale: 0.99,
      headScale: 1.0,
      skinColor: '#dfa173', // Golden honey tan
      hairColor: '#18181b',
      hairStyle: 'belah',
      glassesStyle: 2,
      hasOutline: true,
    },
    toonGrad,
  );

  const sari = new SchoolCharacterRig(
    {
      id: 'sari',
      name: 'Sari',
      role: 'student_female',
      heightMeters: 1.58,
      widthScale: 0.98,
      headScale: 1.01,
      skinColor: '#f3c9a6', // Light warm peach
      hairColor: '#292524',
      hairStyle: 'kuncir', // Spring-animated ponytail!
      hasOutline: true,
    },
    toonGrad,
  );

  const budi = new SchoolCharacterRig(
    {
      id: 'budi',
      name: 'Budi',
      role: 'student_male',
      heightMeters: 1.58,
      widthScale: 1.08, // Stocky / gempal
      headScale: 1.04,
      skinColor: '#b37046', // Rich caramel brown
      hairColor: '#1c1917',
      hairStyle: 'cepak',
      hasOutline: true,
    },
    toonGrad,
  );

  const nisa = new SchoolCharacterRig(
    {
      id: 'nisa',
      name: 'Nisa',
      role: 'student_female',
      heightMeters: 1.59,
      widthScale: 0.96,
      headScale: 1.0,
      skinColor: '#fbe0c8', // Fair warm porcelain
      hairColor: '#1c1917',
      hairStyle: 'bob',
      hijabVariant: 0, // Clean bob hairstyle (no white head cap!)
      hasOutline: true,
    },
    toonGrad,
  );

  const actorsRoot = new THREE.Group();
  actorsRoot.name = 'HeroActors';
  actorsRoot.add(raka.group, principal.group, dika.group, sari.group, budi.group, nisa.group);
  root.add(actorsRoot);

  // Build 28 Deterministic Desynchronized Classroom Extras (all seated in Set A)
  const extrasGroup = new THREE.Group();
  extrasGroup.name = 'ClassroomExtras28';
  sets.setA.add(extrasGroup);

  const extras: ExtraAgent[] = [];
  const dikaSeat = sets.seats.find((s) => s.keyId === 'dika')!;
  const sariSeat = sets.seats.find((s) => s.keyId === 'sari')!;
  const budiSeat = sets.seats.find((s) => s.keyId === 'budi')!;
  const nisaSeat = sets.seats.find((s) => s.keyId === 'nisa')!;

  let extraCounter = 0;
  sets.seats.forEach((seat) => {
    if (seat.keyId) return; // Occupied by Dika, Sari, Budi, Nisa
    const spec = createDeterministicExtraSpec(extraCounter);
    const rig = new SchoolCharacterRig(spec, toonGrad);
    rig.group.position.set(seat.seatX, 0, seat.seatZ);
    rig.group.rotation.y = Math.PI; // Facing front chalkboard (-Z)
    extrasGroup.add(rig.group);

    const phase = ((extraCounter * 1.6180339) % 1) * Math.PI * 2;
    const speedMul = 0.85 + ((extraCounter * 37) % 31) / 100; // +-15%
    const baseYawOffset = (((extraCounter * 53) % 31) - 15) * (Math.PI / 180) * 0.45;
    const distFromDoor = Math.hypot(seat.seatX - 2.9, seat.seatZ - -3.7);
    const distFromFront = seat.row;

    extras.push({
      seat,
      rig,
      phase,
      speedMul,
      baseYawOffset,
      fidgetKind: extraCounter % 6,
      fidgetPeriod: 6 + (extraCounter % 5),
      blinkPeriod: 3.1 + ((extraCounter * 19) % 29) / 10,
      weightPeriod: 5.2 + ((extraCounter * 23) % 38) / 10,
      distFromDoor,
      distFromFront,
      isHoldingLaughInS10: seat.col === 1 && seat.row === 0, // K2-B1 visible in S10B
      isNoteTakerInS11: seat.col === 0 && seat.row === 0,
      isCeilingLaughInS11: seat.col === 1 && seat.row === 0,
    });
    extraCounter += 1;
  });

  // Contact shadow blobs under all 28 extras + 6 hero actors (soft radial blob)
  const blobCanvas = create2dCanvas(64, 64);
  const bCtx = get2dContext(blobCanvas);
  const bGrad = bCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  bGrad.addColorStop(0, 'rgba(15, 18, 30, 0.36)');
  bGrad.addColorStop(1, 'rgba(15, 18, 30, 0)');
  bCtx.fillStyle = bGrad;
  bCtx.fillRect(0, 0, 64, 64);
  const blobTex = createCanvasTexture(blobCanvas);
  const blobGeo = new THREE.CircleGeometry(0.28, 16);
  blobGeo.rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({
    map: blobTex,
    transparent: true,
    depthWrite: false,
  });
  disposables.push(blobTex, blobGeo, blobMat);

  const attachBlobShadow = (parent: THREE.Object3D) => {
    const m = new THREE.Mesh(blobGeo, blobMat);
    m.position.y = 0.005;
    m.userData.isContactShadow = true;
    parent.add(m);
  };
  [raka, principal, dika, sari, budi, nisa].forEach((c) => attachBlobShadow(c.group));
  extras.forEach((e) => attachBlobShadow(e.rig.group));

  // Smooth lighting interpolation state
  let lastT = 0;
  const curKeyColor = LIGHT_PRESETS.L1.keyColor.clone();
  const curKeyPos = LIGHT_PRESETS.L1.keyPos.clone();
  let curKeyInt = LIGHT_PRESETS.L1.keyIntensity;
  const curHemiSky = LIGHT_PRESETS.L1.hemiSky.clone();
  const curHemiGnd = LIGHT_PRESETS.L1.hemiGround.clone();
  let curHemiInt = LIGHT_PRESETS.L1.hemiIntensity;
  const curRimColor = LIGHT_PRESETS.L1.rimColor.clone();
  const curRimPos = LIGHT_PRESETS.L1.rimPos.clone();
  let curRimInt = LIGHT_PRESETS.L1.rimIntensity;
  const curSkyTop = LIGHT_PRESETS.L1.skyTop.clone();
  const curSkyHor = LIGHT_PRESETS.L1.skyHorizon.clone();
  const curFogColor = LIGHT_PRESETS.L1.fogColor.clone();
  let prevSceneId = -1;

  const seatCharacter = (
    rig: SchoolCharacterRig,
    seat: SeatCoord,
    expr: SchoolExpressionId,
    poseExtra: Partial<SchoolPoseParams>,
    dt: number,
  ) => {
    rig.group.visible = true;
    rig.group.position.set(seat.seatX, 0, seat.seatZ);
    rig.group.rotation.set(0, Math.PI, 0); // Facing front chalkboard (-Z)
    rig.applyPose(
      {
        seated: true,
        spinePitch: 0.08,
        // Arms cleanly above desk height (y >= 0.75m, never clipping desk top at 0.72m!)
        lShoulderX: -0.78,
        lShoulderZ: 0.14,
        lElbowX: 1.05,
        rShoulderX: -0.82,
        rShoulderZ: -0.14,
        rElbowX: 1.08,
        expression: expr,
        ...poseExtra,
      },
      dt,
    );
  };

  // Update the 28 extras with natural desynchronized idle, fidget library & wave reactions
  const updateExtras = (t: number, sceneId: number, u: number, dt: number) => {
    if (!sets.setA.visible) return;

    const isWaveDoorS3 = sceneId === 3;
    const isWaveDoorS18 = sceneId === 18;
    const isRaiseOneS5 = sceneId === 5;
    const isDumbWaveS9 = sceneId === 9 && u >= 0.47;
    const isBoardWatchS10 = sceneId === 10;
    const isMapWatchS11 = sceneId === 11;
    const isFinaleS19 = sceneId === 19;

    const sceneElapsed =
      sceneId === 3 ? u * 2.3 : sceneId === 5 ? u * 1.7 : sceneId === 9 ? (u - 0.47) * 1.7 : sceneId === 18 ? u * 1.0 : u * 2.0;

    for (let i = 0; i < extras.length; i++) {
      const ex = extras[i];
      const lt = t * ex.speedMul + ex.phase;

      // Breathing: torso Y +-1.5% at 0.25 Hz
      const breathScaleY = 1.0 + Math.sin(lt * Math.PI * 0.5) * 0.015;
      // Blinking every 3-6s (~120ms duration)
      const blinkMod = (t + ex.phase) % ex.blinkPeriod;
      const blink = blinkMod < 0.12;
      // Weight shift every 5-9s
      const weightRoll = Math.sin((t + ex.phase) * (Math.PI * 2 / ex.weightPeriod)) * 0.045;
      // Micro head glance +-8° every 2-5s
      let headYaw = ex.baseYawOffset + Math.sin(lt * 0.65) * 0.13;
      let headPitch = 0.08 + Math.sin(lt * 0.45) * 0.04;
      let headRoll = 0;
      let expr: SchoolExpressionId = 'E1';
      let rShoulderX = -0.82;
      let rShoulderZ = -0.14;
      let rElbowX = 1.08;
      let lShoulderX = -0.78;
      let lShoulderZ = 0.14;
      let lElbowX = 1.05;
      let shoulderShake = 0;

      // Subtle fidget library (active periodically, never synchronized!)
      const fMod = (t + ex.phase * 1.7) % ex.fidgetPeriod;
      const fidgetActive = fMod < 2.1;
      if (fidgetActive && !isRaiseOneS5) {
        const fWave = Math.sin((fMod / 2.1) * Math.PI);
        if (ex.fidgetKind === 0) {
          // Writing smoothly
          rShoulderX = -0.82 + Math.sin(t * 7 + ex.phase) * 0.05 * fWave;
          headPitch = 0.24 * fWave;
        } else if (ex.fidgetKind === 1) {
          // Twirling pen
          rElbowX = 1.35;
          rShoulderX = -0.95 + Math.sin(t * 9 + ex.phase) * 0.07 * fWave;
        } else if (ex.fidgetKind === 2) {
          // Resting chin on left hand
          lShoulderX = -1.25 * fWave - 0.78 * (1 - fWave);
          lElbowX = 1.85 * fWave + 1.05 * (1 - fWave);
          headRoll = -0.10 * fWave;
        } else if (ex.fidgetKind === 3) {
          // Scratching head
          rShoulderX = -2.2 * fWave - 0.82 * (1 - fWave);
          rElbowX = 2.0 * fWave + 1.08 * (1 - fWave);
        } else if (ex.fidgetKind === 4) {
          // Neighbor cluster glance
          const neighborDir = ex.seat.col % 2 === 0 ? -1 : 1;
          headYaw = neighborDir * 0.42 * fWave;
        } else {
          // Gentle desk tap
          rElbowX = 1.05 + Math.abs(Math.sin(t * 8 + ex.phase)) * 0.14 * fWave;
        }
      }

      // Scene-specific wave-propagated reactions!
      if (sceneId === 1) {
        // Proud subtle nods out of sync
        expr = 'E1';
        headPitch = 0.12 + Math.sin(t * 2.8 + ex.phase) * 0.06;
      } else if (isWaveDoorS3 || isWaveDoorS18) {
        // Wave turning toward doorway (0-0.5s by distance + +-0.05s jitter)
        const delay = THREE.MathUtils.clamp(ex.distFromDoor * 0.065, 0, 0.50) + (ex.phase % 0.1 - 0.05);
        const turnAmt = smoother((sceneElapsed - delay) / 0.35);
        // Some keep writing in Scene 03 (every 5th student)
        const keepsWriting = isWaveDoorS3 && i % 5 === 0;
        if (!keepsWriting) {
          const dx = 2.5 - ex.seat.seatX;
          const dz = -3.7 - ex.seat.seatZ;
          const worldTargetYaw = Math.atan2(dx, dz);
          const relYaw = THREE.MathUtils.clamp(worldTargetYaw - Math.PI, -1.1, 1.1);
          headYaw = THREE.MathUtils.lerp(headYaw, relYaw, turnAmt);
        }
        expr = isWaveDoorS18 ? 'E2' : 'E1';
        if (isWaveDoorS18) headRoll = 0.18 * turnAmt;
      } else if (isRaiseOneS5) {
        // Wave from B1 -> B8 (0.06s per row + jitter) raising right hand "#1" and looking up 30°!
        const delay = ex.distFromFront * 0.06 + ((ex.phase * 0.03) % 0.1 - 0.05);
        const lift = smoother((sceneElapsed - delay) / 0.28);
        expr = 'E1';
        headPitch = THREE.MathUtils.lerp(0.05, -0.52, lift); // Looking 30° up toward overhead camera!
        headYaw = ex.baseYawOffset * 0.3;
        rShoulderX = THREE.MathUtils.lerp(-0.82, -2.75, lift);
        rShoulderZ = THREE.MathUtils.lerp(-0.14, -0.22, lift);
        rElbowX = THREE.MathUtils.lerp(1.08, 0.18, lift);
      } else if (isDumbWaveS9) {
        // Synchronized wave into E2 fake-innocent (0.4s wave)
        const delay = ex.distFromFront * 0.045;
        const dumbAmt = smoother((sceneElapsed - delay) / 0.25);
        expr = dumbAmt > 0.35 ? 'E2' : 'E3';
        headRoll = 0.20 * dumbAmt * (i % 2 === 0 ? 1 : -1);
        headPitch = -0.10 * dumbAmt;
      } else if (isBoardWatchS10) {
        expr = ex.isHoldingLaughInS10 ? 'E9' : 'E2';
        headRoll = ex.isHoldingLaughInS10 ? 0.06 : 0.18 * (i % 2 === 0 ? 1 : -1);
        headPitch = Math.sin(t * 3.0 + ex.phase) * 0.08;
        if (ex.isHoldingLaughInS10) {
          shoulderShake = Math.sin(t * 28) * 0.012;
        }
      } else if (isMapWatchS11) {
        if (ex.isCeilingLaughInS11) {
          expr = 'E9';
          headPitch = -0.48; // Staring at ceiling holding laugh!
          shoulderShake = Math.sin(t * 26) * 0.012;
        } else if (ex.isNoteTakerInS11) {
          expr = 'E2';
          headPitch = 0.32;
          rShoulderX = -0.86 + Math.sin(t * 9) * 0.07;
        } else {
          expr = 'E2';
          headPitch = Math.sin(t * 3.6 + ex.phase) * 0.11; // Nodding in agreement!
          headRoll = 0.16 * (i % 2 === 0 ? 1 : -1);
        }
      } else if (isFinaleS19) {
        expr = 'E2';
        headRoll = 0.19 * (i % 2 === 0 ? 1 : -1);
        headPitch = -0.06;
      }

      ex.rig.group.position.set(ex.seat.seatX, 0, ex.seat.seatZ);
      ex.rig.group.rotation.set(0, Math.PI, 0);
      ex.rig.applyPose(
        {
          seated: true,
          spinePitch: 0.07,
          spineRoll: weightRoll,
          headYaw,
          headPitch,
          headRoll,
          lShoulderX,
          lShoulderZ,
          lElbowX,
          rShoulderX,
          rShoulderZ,
          rElbowX,
          breathScaleY,
          shoulderShake,
          expression: expr,
          blink,
          ragdollStrength: 0.85,
          ragdollTime: t + ex.phase * 0.2,
        },
        dt,
      );
    }
  };

  // Editable objects for Director Mode Gizmo (per-scene actors + props + Scene 4 exterior!)
  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: raka.group,
    heroDish: dika.group,
    stackGroup: sari.group,
    scopeGroup: budi.group,
    penicillinGroup: nisa.group,
    signLondon: principal.group,
    dikaPaper: sets.dikaDeskPaper,
    dikaPencil: sets.dikaDeskPencil,
    classDoor: sets.doorPivotA,
    officePaper: sets.officeActivePaper,
    officeStack: sets.officePaperStack,
    officeLamp: sets.officeLampGroup,
    officeBag: sets.officeDeskBag,
    extSchool: sets.exteriorSchoolGroup,
    extFlag: sets.exteriorFlagGroup,
  };
  const editableLabels: Record<string, string> = {
    scientist: 'Pak Raka (Guru)',
    heroDish: 'Dika (Ketua Kelas)',
    stackGroup: 'Sari',
    scopeGroup: 'Budi',
    penicillinGroup: 'Nisa',
    signLondon: 'Kepala Sekolah',
    dikaPaper: 'Kertas Ujian "0" (Dika)',
    dikaPencil: 'Pensil Meja Dika',
    classDoor: 'Pintu Kelas',
    officePaper: 'Kertas Ujian Guru',
    officeStack: 'Tumpukan Kertas Guru',
    officeLamp: 'Lampu Meja Guru',
    officeBag: 'Tas Meja Guru',
    extSchool: 'Gedung Sekolah',
    extFlag: 'Tiang Bendera',
  };

  const extWalkerIds: EditableObjectId[] = [];
  sets.exteriorWalkers.forEach((w, idx) => {
    const id = `extWalker${idx + 1}`;
    extWalkerIds.push(id);
    editableObjects[id] = w.group;
    editableLabels[id] = `Murid Jalan ${idx + 1}`;
  });

  const rigByEditableId: Record<string, SchoolCharacterRig> = {
    scientist: raka,
    heroDish: dika,
    stackGroup: sari,
    scopeGroup: budi,
    penicillinGroup: nisa,
    signLondon: principal,
  };
  sets.exteriorWalkers.forEach((w, idx) => {
    rigByEditableId[`extWalker${idx + 1}`] = w.rig;
  });

  const validSchoolExprs = new Set<SchoolExpressionId>([
    'E1',
    'E1_wide',
    'E2',
    'E3',
    'E4',
    'E5',
    'E5_light',
    'E6',
    'E7',
    'E8',
    'E9',
    'E10',
  ]);

  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  > = {};
  const initialScales: Record<string, THREE.Vector3> = {};
  for (const [id, obj] of Object.entries(editableObjects)) {
    baseTransforms[id] = {
      pos: obj.position.clone(),
      rotX: obj.rotation.x,
      rotY: obj.rotation.y,
      rotZ: obj.rotation.z,
      scale: 1,
    };
    initialScales[id] = obj.scale.clone();
  }

  // Snapshot initial static prop transforms so per-scene overrides never drift or accumulate
  const staticPropIds: EditableObjectId[] = [
    'dikaPaper',
    'dikaPencil',
    'officePaper',
    'officeLamp',
    'officeBag',
    'extSchool',
    'extFlag',
  ];
  const initialPropTransforms: Record<
    string,
    { pos: THREE.Vector3; rot: THREE.Euler }
  > = {};
  for (const pid of staticPropIds) {
    const o = editableObjects[pid];
    if (o) {
      initialPropTransforms[pid] = {
        pos: o.position.clone(),
        rot: o.rotation.clone(),
      };
    }
  }

  const getSceneEditableIds = (sceneId: number): EditableObjectId[] => {
    switch (sceneId) {
      case 1:
        return ['heroDish', 'stackGroup', 'scopeGroup', 'penicillinGroup', 'dikaPaper', 'dikaPencil'];
      case 2:
        return ['dikaPaper', 'dikaPencil', 'heroDish', 'stackGroup'];
      case 3:
      case 10:
      case 11:
      case 18:
      case 19:
        return [
          'scientist',
          'heroDish',
          'stackGroup',
          'scopeGroup',
          'penicillinGroup',
          'classDoor',
          'dikaPaper',
        ];
      case 4:
        return ['extSchool', 'extFlag', ...extWalkerIds];
      case 5:
      case 9:
        return ['heroDish', 'stackGroup', 'scopeGroup', 'penicillinGroup', 'dikaPaper'];
      case 6:
        return ['heroDish', 'stackGroup', 'scopeGroup', 'penicillinGroup', 'classDoor'];
      case 7:
        return ['signLondon', 'scientist'];
      case 8:
        return ['scientist', 'heroDish'];
      case 12:
      case 13:
      case 14:
      case 15:
      case 16:
      case 17:
        return ['scientist', 'officePaper', 'officeStack', 'officeLamp', 'officeBag'];
      default:
        return ['scientist', 'heroDish', 'stackGroup', 'scopeGroup', 'penicillinGroup'];
    }
  };

  const colliders: ClippingCollider[] = [
    { id: 'pak_raka', label: 'Pak Raka', kind: 'character', object: raka.group, editableId: 'scientist', useSubMeshes: true },
    { id: 'kepala_sekolah', label: 'Kepala Sekolah', kind: 'character', object: principal.group, editableId: 'signLondon', useSubMeshes: true },
    { id: 'dika', label: 'Dika', kind: 'character', object: dika.group, editableId: 'heroDish', useSubMeshes: true },
    { id: 'sari', label: 'Sari', kind: 'character', object: sari.group, editableId: 'stackGroup', useSubMeshes: true },
    { id: 'budi', label: 'Budi', kind: 'character', object: budi.group, editableId: 'scopeGroup', useSubMeshes: true },
    { id: 'nisa', label: 'Nisa', kind: 'character', object: nisa.group, editableId: 'penicillinGroup', useSubMeshes: true },
    ...sets.colliders,
  ];

  // Dummy petriUniforms to satisfy shared WorldHandles
  const petriUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 1 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0.5 },
  };

  // ==========================================================================
  // PER-FRAME 19-SCENE CHOREOGRAPHY UPDATE
  // ==========================================================================
  const updateAtTime = (
    rawT: number,
    sceneId: number,
    rawU: number,
    _preset: LightPresetKey,
    _cameraPos: THREE.Vector3,
    _isSpeaking: boolean,
    overrides?: DirectorOverrides,
  ) => {
    const dt = Math.min(0.05, Math.max(0.005, Math.abs(rawT - lastT) || 0.016));
    const isCut = sceneId !== prevSceneId;
    lastT = rawT;
    prevSceneId = sceneId;

    const stickStyle = sanitizeStickmanStyleConfig(overrides?.stickmanStyle);
    const steppedFps = Math.max(4, Math.min(60, stickStyle.steppedFps || 12));
    const useStepped = stickStyle.steppedAnimation && steppedFps < 60;
    const t = useStepped ? Math.floor(rawT * steppedFps) / steppedFps : rawT;
    const uSteps = Math.max(8, Math.round(steppedFps * 2.5));
    const u = useStepped ? Math.min(1, Math.floor(rawU * uSteps) / uSteps) : rawU;

    // Sync per-character Deterministic vs Physics Ragdoll toggle before scene choreography runs
    for (const [id, rig] of Object.entries(rigByEditableId)) {
      const charOv = getCharacterOverride(overrides, sceneId, id);
      const useRagdoll =
        charOv.ragdollEnabled ||
        charOv.posePreset === 'dance_ragdoll' ||
        charOv.posePreset === 'ragdoll_flop';
      rig.setRagdollConfig(useRagdoll, charOv.ragdollMul, charOv.ragdollImpulseNonce);
    }

    // 1. Toggle Active Set (Set A Classroom, Set B Corridor, Set C Night Office, Set D Exterior)
    const activeSet: 'A' | 'B' | 'C' | 'D' =
      sceneId === 4
        ? 'D'
        : sceneId === 7 || sceneId === 8
          ? 'B'
          : sceneId >= 12 && sceneId <= 17
            ? 'C'
            : 'A';

    sets.setA.visible = activeSet === 'A';
    sets.setB.visible = activeSet === 'B';
    sets.setC.visible = activeSet === 'C';
    sets.setD.visible = activeSet === 'D';

    // 2. Smooth 0.35s Lighting Transitions between L1 / L2 / L3 / L4 / EXT
    const targetPresetKey = getPresetForScene(sceneId);
    const targetP = LIGHT_PRESETS[targetPresetKey];
    const lightOv = overrides ? getLightingOverride(overrides, sceneId) : undefined;
    const keyMul = lightOv?.keyIntensityMul ?? 1;
    const ambMul = lightOv?.ambientIntensityMul ?? 1;

    // Pivot cuts (06, 09, 12, 18) transition smoothly over ~0.35s; jumps on timeline scrub snap cleanly
    const blendAlpha = isCut && Math.abs(dt) > 0.04 ? 1.0 : 1 - Math.exp(-9.0 * dt);

    // Special dimming for Scene 06 eavesdropping inside classroom
    const s6Dim = sceneId === 6 ? 0.55 : 1.0;
    // Scene 17 lamp power-off fade (clamped >= 0.28 so teacher's room stays pleasantly readable!)
    const s17Dark = sceneId === 17 ? Math.max(0.28, 1 - u * 1.1) : 1.0;

    curKeyColor.lerp(targetP.keyColor, blendAlpha);
    curKeyPos.lerp(targetP.keyPos, blendAlpha);
    curKeyInt = THREE.MathUtils.lerp(curKeyInt, targetP.keyIntensity * s6Dim, blendAlpha);
    curHemiSky.lerp(targetP.hemiSky, blendAlpha);
    curHemiGnd.lerp(targetP.hemiGround, blendAlpha);
    curHemiInt = THREE.MathUtils.lerp(curHemiInt, targetP.hemiIntensity * s6Dim, blendAlpha);
    curRimColor.lerp(targetP.rimColor, blendAlpha);
    curRimPos.lerp(targetP.rimPos, blendAlpha);
    curRimInt = THREE.MathUtils.lerp(curRimInt, targetP.rimIntensity, blendAlpha);
    curSkyTop.lerp(targetP.skyTop, blendAlpha);
    curSkyHor.lerp(targetP.skyHorizon, blendAlpha);
    curFogColor.lerp(targetP.fogColor, blendAlpha);

    keyLight.color.copy(curKeyColor);
    keyLight.position.copy(curKeyPos);
    keyLight.intensity = curKeyInt * keyMul;
    hemiLight.color.copy(curHemiSky);
    hemiLight.groundColor.copy(curHemiGnd);
    hemiLight.intensity = curHemiInt * ambMul;
    rimLight.color.copy(curRimColor);
    rimLight.position.copy(curRimPos);
    rimLight.intensity = curRimInt;

    backdrop.uniforms.uTopColor.value.copy(curSkyTop);
    backdrop.uniforms.uHorizonColor.value.copy(curSkyHor);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(curFogColor);
      scene.fog.near = targetP.fogNear;
      scene.fog.far = targetP.fogFar;
    }

    // Set C Desk Lamp SpotLight + Cozy Room Fill Light (never total darkness!)
    if (activeSet === 'C') {
      const lampBoost = sceneId === 16 ? 1.25 : 1.0;
      sets.officeLampSpot.intensity = 8.2 * lampBoost * s17Dark;
      sets.officeRoomLight.intensity = 3.2 * Math.max(0.52, s17Dark);
      sets.officeLampBulbMat.color.set(s17Dark > 0.35 ? '#ffdf99' : '#475569');
    } else {
      sets.officeLampSpot.intensity = 0;
      sets.officeRoomLight.intensity = 0;
    }

    // Reset default actor visibility & clean prop transforms before choreography + overrides
    raka.group.visible = false;
    principal.group.visible = false;
    dika.group.visible = false;
    sari.group.visible = false;
    budi.group.visible = false;
    nisa.group.visible = false;

    for (const pid of staticPropIds) {
      const o = editableObjects[pid];
      const init = initialPropTransforms[pid];
      if (o && init) {
        o.position.copy(init.pos);
        o.rotation.copy(init.rot);
      }
    }
    sets.doorPivotA.rotation.set(0, 0, 0);
    sets.officePaperStack.rotation.set(0, 0, 0);
    sets.dikaDeskPaper.visible = true;
    sets.dikaDeskPencil.visible = true;
    sets.officePaperStack.visible = true;
    sets.officeActivePaper.visible = true;
    sets.officeFanningPapers.visible = false;
    sets.officeDeskBag.visible = true;

    // Chalkboard state per scene
    if (sceneId === 10) {
      if (u < 0.50) {
        const writeProg = THREE.MathUtils.clamp((u - 0.08) / 0.26, 0, 1);
        sets.setChalkboard(writeProg > 0.02 ? 'math_five' : 'math_prompt', writeProg);
      } else {
        sets.setChalkboard('math_five', 1);
      }
    } else if (sceneId === 19) {
      const aProg = THREE.MathUtils.clamp(u / 0.52, 0, 1);
      sets.setChalkboard('letter_a', aProg);
    } else {
      sets.setChalkboard('clean', 1);
    }

    const blinkRaka = (t + 0.7) % 4.3 < 0.12;
    const blinkDika = (t + 1.5) % 3.9 < 0.12;
    const blinkSari = (t + 2.3) % 4.6 < 0.12;
    const breath = 1 + Math.sin(t * 1.8) * 0.015;

    // 3. Per-Scene Hero Choreography
    switch (sceneId) {
      case 1: {
        // 32 students seated neatly writing, E1 proud calm
        seatCharacter(dika, dikaSeat, 'E1', { headPitch: 0.15, heldRight: 'pencil', breathScaleY: breath, blink: blinkDika }, dt);
        seatCharacter(sari, sariSeat, 'E1', { headPitch: 0.12, heldRight: 'pencil', breathScaleY: breath, blink: blinkSari }, dt);
        seatCharacter(budi, budiSeat, 'E1', { headPitch: 0.14, heldRight: 'pencil', breathScaleY: breath }, dt);
        seatCharacter(nisa, nisaSeat, 'E1', { headPitch: 0.12, heldRight: 'pencil', breathScaleY: breath }, dt);
        break;
      }

      case 2: {
        // 02A: Dika seated, right hand holding pencil right next to red "0" desk paper
        // 02B: Sari lifting her red "0" paper proudly with wide grin E1_wide!
        seatCharacter(
          dika,
          dikaSeat,
          'E1_wide',
          {
            headPitch: 0.24,
            rShoulderX: -0.92,
            rShoulderZ: -0.18,
            rElbowX: 0.96,
            heldRight: 'pencil',
            breathScaleY: breath,
          },
          dt,
        );
        const liftSari = smoother((u - 0.48) / 0.25);
        seatCharacter(
          sari,
          sariSeat,
          'E1_wide',
          {
            headYaw: -0.22 * liftSari,
            headPitch: -0.05,
            rShoulderX: THREE.MathUtils.lerp(-0.82, -1.68, liftSari),
            rShoulderZ: -0.15,
            rElbowX: THREE.MathUtils.lerp(1.08, 0.72, liftSari),
            heldRight: 'paper_zero',
            breathScaleY: breath,
            blink: blinkSari,
          },
          dt,
        );
        seatCharacter(budi, budiSeat, 'E1', { breathScaleY: breath }, dt);
        seatCharacter(nisa, nisaSeat, 'E1', { breathScaleY: breath }, dt);
        break;
      }

      case 3: {
        // Pak Raka enters through front-right door, breathes, adjusts sling bag strap, takes 2 steps
        sets.doorPivotA.rotation.y = -1.25;
        const stepProg = smoother(THREE.MathUtils.clamp((u - 0.35) / 0.60, 0, 1));
        const walkStride = Math.sin(stepProg * Math.PI * 2) * (stepProg > 0.02 && stepProg < 0.98 ? 1 : 0);
        const adjustStrap = Math.sin(Math.min(1, u / 0.45) * Math.PI);

        raka.group.visible = true;
        raka.group.position.set(THREE.MathUtils.lerp(2.72, 2.04, stepProg), 0, -3.70);
        raka.group.rotation.set(0, -Math.PI * 0.56, 0); // Facing inward toward classroom
        raka.applyPose(
          {
            seated: false,
            spinePitch: 0.04,
            headYaw: 0.14 * Math.sin(u * Math.PI),
            lShoulderX: -0.95 * adjustStrap - 0.15,
            lElbowX: 1.55 * adjustStrap + 0.25,
            rShoulderX: 0.18 * walkStride,
            rElbowX: 0.28,
            lHipX: 0.36 * walkStride,
            lKneeX: Math.max(0, -0.45 * walkStride),
            rHipX: -0.36 * walkStride,
            rKneeX: Math.max(0, 0.45 * walkStride),
            breathScaleY: 1 + Math.sin(u * Math.PI * 2) * 0.024,
            expression: 'E5_light',
            blink: blinkRaka,
            showSlingBag: true,
          },
          dt,
        );

        const lookDoor = smoother(u / 0.55);
        seatCharacter(dika, dikaSeat, 'E1', { headYaw: -0.58 * lookDoor, breathScaleY: breath }, dt);
        seatCharacter(sari, sariSeat, 'E1', { headYaw: -0.68 * lookDoor, breathScaleY: breath }, dt);
        seatCharacter(budi, budiSeat, 'E1', { headYaw: -0.62 * lookDoor, breathScaleY: breath }, dt);
        seatCharacter(nisa, nisaSeat, 'E1', { headYaw: -0.52 * lookDoor, breathScaleY: breath }, dt);
        break;
      }

      case 4: {
        // Set D Exterior: flag waving + 6 stickman students walking on parallel lanes (reset X/Z rotation first)
        sets.exteriorWalkers.forEach((w) => {
          w.group.visible = true;
          w.group.rotation.set(0, 0, 0);
        });
        sets.updateExterior(t, dt);
        break;
      }

      case 5: {
        // Overhead 32 students raising right index finger "#1" in wave B1->B8, looking 30° up!
        const liftKey = (row: number) => smoother((u * 1.7 - row * 0.06) / 0.26);
        const applyOne = (rig: SchoolCharacterRig, seat: SeatCoord) => {
          const lf = liftKey(seat.row);
          seatCharacter(
            rig,
            seat,
            'E1',
            {
              headPitch: THREE.MathUtils.lerp(0.05, -0.52, lf),
              rShoulderX: THREE.MathUtils.lerp(-0.82, -2.75, lf),
              rShoulderZ: -0.20,
              rElbowX: THREE.MathUtils.lerp(1.08, 0.18, lf),
              breathScaleY: breath,
            },
            dt,
          );
        };
        applyOne(sari, sariSeat);
        applyOne(nisa, nisaSeat);
        applyOne(budi, budiSeat);
        applyOne(dika, dikaSeat);
        break;
      }

      case 6: {
        // Door eavesdropping: 4 key stickmen cleanly staggered in 3D (>= 0.65m separation, ZERO overlap!)
        sets.doorPivotA.rotation.y = -0.22; // Narrow crack of corridor light
        const lean = Math.sin(u * Math.PI) * 0.07;

        // Budi crouched low in front-right peering toward lower door gap
        budi.group.visible = true;
        budi.group.position.set(2.38, 0, -3.02);
        budi.group.rotation.set(0, Math.PI * 0.42, 0);
        budi.applyPose(
          {
            pelvisY: 0.34,
            spinePitch: 0.28 + lean,
            headYaw: 0.26,
            headPitch: -0.14,
            lHipX: -1.30,
            lKneeX: 1.90,
            rHipX: -1.30,
            rKneeX: 1.90,
            lShoulderX: -0.68,
            lShoulderZ: 0.14,
            lElbowX: 0.92,
            rShoulderX: -0.68,
            rShoulderZ: -0.14,
            rElbowX: 0.92,
            expression: 'E3',
          },
          dt,
        );

        // Sari kneeling-mid staggered inner-left (plenty of clearance from Budi & Dika)
        sari.group.visible = true;
        sari.group.position.set(1.82, 0, -3.40);
        sari.group.rotation.set(0, Math.PI * 0.40, 0);
        sari.applyPose(
          {
            pelvisY: 0.48,
            spinePitch: 0.22 + lean,
            headYaw: 0.24,
            lHipX: -0.82,
            lKneeX: 1.35,
            rHipX: -0.82,
            rKneeX: 1.35,
            lShoulderX: -0.78,
            lShoulderZ: 0.14,
            lElbowX: 1.08,
            rShoulderX: -0.52,
            rShoulderZ: -0.14,
            rElbowX: 0.85,
            expression: 'E3',
            blink: blinkSari,
          },
          dt,
        );

        // Dika leaning forward right at the door crack (clear of wall x=2.90 & other heads!)
        dika.group.visible = true;
        dika.group.position.set(2.42, 0, -3.72);
        dika.group.rotation.set(0, Math.PI * 0.48, 0);
        dika.applyPose(
          {
            pelvisY: 0.62,
            spinePitch: 0.14 + lean * 1.2,
            headYaw: 0.18,
            lShoulderX: -0.65,
            lShoulderZ: 0.14,
            lElbowX: 0.98,
            rShoulderX: -0.60,
            rShoulderZ: -0.14,
            rElbowX: 0.92,
            expression: 'E3',
            blink: blinkDika,
          },
          dt,
        );

        // Nisa standing tall behind on inner-back lane peeking over toward the door
        nisa.group.visible = true;
        nisa.group.position.set(1.80, 0.04, -4.16);
        nisa.group.rotation.set(0, Math.PI * 0.36, 0);
        nisa.applyPose(
          {
            pelvisY: 0.70,
            spinePitch: 0.08 + lean,
            headYaw: 0.22,
            lShoulderX: -0.42,
            lShoulderZ: 0.14,
            lElbowX: 0.78,
            rShoulderX: -0.42,
            rShoulderZ: -0.14,
            rElbowX: 0.78,
            expression: 'E3',
          },
          dt,
        );
        break;
      }

      case 7: {
        // Set B Corridor two-shot: Kepala Sekolah (left) speaking & tapping yellow folder, Raka (right) clutching sling bag
        // Distance = 0.96m (>= 0.90m spec!)
        const talkAmp = (Math.sin(t * 16) * 0.5 + 0.5) * (0.7 + 0.3 * Math.sin(t * 27));
        const tap = Math.sin(t * 9.5) * 0.16;

        principal.group.visible = true;
        principal.group.position.set(-0.48, 0, -0.20);
        principal.group.rotation.set(0, 0.62, 0);
        principal.applyPose(
          {
            seated: false,
            headYaw: 0.15,
            lShoulderX: -0.82,
            lElbowX: 1.25,
            rShoulderX: -0.95 + tap,
            rElbowX: 1.22 - tap * 0.5,
            heldLeft: 'yellow_folder',
            expression: 'E3',
            talkOpen: talkAmp,
            breathScaleY: breath,
          },
          dt,
        );

        raka.group.visible = true;
        raka.group.position.set(0.48, 0, -0.20);
        raka.group.rotation.set(0, -0.62, 0);
        raka.applyPose(
          {
            seated: false,
            spinePitch: 0.06,
            headYaw: -0.14,
            headPitch: 0.08,
            lShoulderX: -0.78,
            lShoulderZ: 0.28,
            lElbowX: 1.48,
            rShoulderX: -0.78,
            rShoulderZ: -0.28,
            rElbowX: 1.48,
            expression: 'E5',
            blink: blinkRaka,
            showSlingBag: true,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 8: {
        // 08A: Close Raka nodding slightly, eyes down, forced anxious smile
        // 08B: Dika 0.15m behind corridor door glass (x = 1.24, z = 0.20), eyes widen E3 -> E4 then glances back!
        raka.group.visible = true;
        raka.group.position.set(0.24, 0, -0.20);
        raka.group.rotation.set(0, -0.24, 0);
        const nod = Math.sin(Math.min(1, u / 0.45) * Math.PI * 2) * 0.12;
        raka.applyPose(
          {
            seated: false,
            headPitch: 0.22 + nod,
            lShoulderX: -0.65,
            lElbowX: 1.35,
            rShoulderX: -0.65,
            rElbowX: 1.35,
            expression: 'E5',
            showSlingBag: true,
            breathScaleY: breath,
          },
          dt,
        );

        dika.group.visible = true;
        dika.group.position.set(1.36, 0.0, 0.20);
        dika.group.rotation.set(0, -Math.PI * 0.5, 0);
        const turnBack = smoother((u - 0.78) / 0.20);
        dika.applyPose(
          {
            seated: false,
            headYaw: -0.72 * turnBack,
            lShoulderX: -0.95,
            lElbowX: 1.35,
            rShoulderX: -0.95,
            rElbowX: 1.35,
            expression: u > 0.64 ? 'E4' : 'E3',
            blink: false,
          },
          dt,
        );
        break;
      }

      case 9: {
        if (u < 0.50) {
          // 09A: Huddle of 4 key students near front-right (center 1.36, -2.92), fist bump!
          const fist = smoother(u / 0.34);
          const expr: SchoolExpressionId = u > 0.28 ? 'E8' : 'E3';
          const nod = Math.sin(u * Math.PI * 4) * 0.10;

          dika.group.visible = true;
          dika.group.position.set(1.74, 0, -2.74);
          dika.group.rotation.set(0, -2.15, 0);
          dika.applyPose({ spinePitch: 0.20, headPitch: nod, rShoulderX: -1.25 * fist, rElbowX: 0.72, expression: expr }, dt);

          sari.group.visible = true;
          sari.group.position.set(1.02, 0, -2.72);
          sari.group.rotation.set(0, 2.20, 0);
          sari.applyPose({ spinePitch: 0.20, rShoulderX: -1.22 * fist, rElbowX: 0.74, expression: expr }, dt);

          budi.group.visible = true;
          budi.group.position.set(1.02, 0, -3.28);
          budi.group.rotation.set(0, 0.95, 0);
          budi.applyPose({ spinePitch: 0.20, rShoulderX: -1.22 * fist, rElbowX: 0.75, expression: expr }, dt);

          nisa.group.visible = true;
          nisa.group.position.set(1.74, 0, -3.28);
          nisa.group.rotation.set(0, -0.95, 0);
          nisa.applyPose({ spinePitch: 0.20, lShoulderX: -1.22 * fist, lElbowX: 0.75, expression: expr }, dt);
        } else {
          // 09B: Seated again, switching to E2 fake-innocent! Budi scratching head!
          seatCharacter(dika, dikaSeat, 'E2', { headRoll: 0.18, headPitch: -0.08, breathScaleY: breath }, dt);
          seatCharacter(sari, sariSeat, 'E2', { headRoll: -0.20, headPitch: -0.06, breathScaleY: breath }, dt);
          seatCharacter(
            budi,
            budiSeat,
            'E2',
            {
              headRoll: 0.18,
              rShoulderX: -2.25,
              rElbowX: 2.05 + Math.sin(t * 14) * 0.15,
              breathScaleY: breath,
            },
            dt,
          );
          seatCharacter(nisa, nisaSeat, 'E2', { headRoll: -0.18, headPitch: -0.08, breathScaleY: breath }, dt);
        }
        break;
      }

      case 10: {
        // 10A: Dika at chalkboard writing big "5" beside "2 + 2 =", then turns 3/4 raising hand proudly (E2)
        // 10B: Pak Raka beside board, chalk hovering mid-air, slow blink, E6 bengong!
        const turnToCam = smoother((u - 0.34) / 0.14);
        dika.group.visible = true;
        dika.group.position.set(0.62, 0, -4.45);
        dika.group.rotation.set(0, THREE.MathUtils.lerp(Math.PI * 0.92, 0.42, turnToCam), 0);
        const writeWiggle = u < 0.34 ? Math.sin(t * 22) * 0.10 : 0;
        dika.applyPose(
          {
            seated: false,
            headRoll: 0.14 * turnToCam,
            rShoulderX: THREE.MathUtils.lerp(-1.95 + writeWiggle, -2.42, turnToCam),
            rShoulderZ: -0.24,
            rElbowX: THREE.MathUtils.lerp(0.45, 0.35, turnToCam),
            heldRight: turnToCam < 0.4 ? 'chalk' : 'none',
            expression: 'E2',
            breathScaleY: breath,
          },
          dt,
        );

        raka.group.visible = true;
        raka.group.position.set(-1.12, 0, -4.25);
        raka.group.rotation.set(0, 0.38, 0);
        const slowBlink = u > 0.68 && u < 0.78;
        raka.applyPose(
          {
            seated: false,
            rShoulderX: -1.15,
            rElbowX: 1.15,
            heldRight: 'chalk',
            expression: 'E6',
            blink: slowBlink,
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );

        seatCharacter(sari, sariSeat, 'E2', { headRoll: -0.18, headPitch: Math.sin(t * 3.5) * 0.08 }, dt);
        seatCharacter(budi, budiSeat, 'E2', { headRoll: 0.18, headPitch: Math.sin(t * 3.2 + 1) * 0.08 }, dt);
        seatCharacter(nisa, nisaSeat, 'E2', { headRoll: -0.16 }, dt);
        break;
      }

      case 11: {
        // 11A: Sari in front of extruded Indonesia map pointing at Jawa Barat red pin with stick (E2)
        // 11B: Pan left past Raka covering his face with palm (E5) to class!
        sari.group.visible = true;
        sari.group.position.set(1.48, 0, -4.42);
        sari.group.rotation.set(0, 0.65, 0);
        sari.applyPose(
          {
            seated: false,
            headYaw: -0.35,
            headRoll: -0.12,
            lShoulderX: -1.65,
            lShoulderY: -0.35,
            lElbowX: 0.32,
            heldLeft: 'pointer_stick',
            expression: 'E2',
            breathScaleY: breath,
          },
          dt,
        );

        raka.group.visible = true;
        raka.group.position.set(-0.28, 0, -3.72);
        raka.group.rotation.set(0, 0.25, 0);
        raka.applyPose(
          {
            seated: false,
            spinePitch: 0.10,
            headPitch: 0.18,
            // Hand hovering cleanly in front of forehead/eyes (facepalm with forward +Z clearance!)
            rShoulderX: -1.78,
            rShoulderY: -0.46,
            rShoulderZ: 0.14,
            rElbowX: 1.05,
            expression: 'E5',
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );

        seatCharacter(dika, dikaSeat, 'E2', { headPitch: Math.sin(t * 4) * 0.10, headRoll: 0.15 }, dt);
        seatCharacter(budi, budiSeat, 'E9', { headPitch: -0.42, shoulderShake: Math.sin(t * 25) * 0.012 }, dt);
        seatCharacter(nisa, nisaSeat, 'E2', { headPitch: 0.25, heldRight: 'pencil' }, dt);
        break;
      }

      case 12: {
        // Set C Night Office: Raka seated grading monotonically with red pen (hand y >= 0.78 above stack!)
        raka.group.visible = true;
        raka.group.position.set(0, 0, -0.45);
        raka.group.rotation.set(0, 0, 0);
        const markStroke = Math.sin(t * 8.5);
        raka.applyPose(
          {
            seated: true,
            spinePitch: 0.22,
            headPitch: 0.32,
            lShoulderX: -0.88,
            lElbowX: 1.05,
            rShoulderX: -0.92 + markStroke * 0.08,
            rShoulderZ: -0.12 + Math.cos(t * 8.5) * 0.08,
            rElbowX: 1.12,
            heldRight: 'red_pen',
            expression: 'E10',
            blink: blinkRaka,
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 13: {
        // Set C: Red pen freezes mid-air, head pulls back 5°, E7 -> E4 sudden realization!
        const shockP = smoother(u / 0.45);
        raka.group.visible = true;
        raka.group.position.set(0, 0, -0.45);
        raka.group.rotation.set(0, 0, 0);
        raka.applyPose(
          {
            seated: true,
            spinePitch: THREE.MathUtils.lerp(0.16, -0.05, shockP),
            headPitch: THREE.MathUtils.lerp(0.14, -0.09, shockP),
            lShoulderX: -0.85,
            lElbowX: 1.08,
            rShoulderX: -1.18,
            rElbowX: 1.25,
            heldRight: 'red_pen',
            expression: u > 0.38 ? 'E4' : 'E7',
            blink: false,
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 14: {
        // Set C: Fanning 10 red-"0" sheets like playing cards, chin propped on left hand, right tapping red pen (E7)
        sets.officeActivePaper.visible = false;
        sets.officeFanningPapers.visible = true;
        sets.updateFanningPapers(smoother(u / 0.45));

        raka.group.visible = true;
        raka.group.position.set(0, 0, -0.45);
        raka.group.rotation.set(0, 0, 0);
        const penTap = Math.sin(t * 11) * 0.10;
        raka.applyPose(
          {
            seated: true,
            spinePitch: 0.14,
            headPitch: 0.18,
            headRoll: -0.08,
            // Left hand propping chin
            lShoulderX: -1.35,
            lShoulderZ: 0.25,
            lElbowX: 1.98,
            // Right hand tapping red pen
            rShoulderX: -0.95 + penTap,
            rElbowX: 1.15 - penTap,
            heldRight: 'red_pen',
            expression: 'E7',
            blink: blinkRaka,
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 15: {
        // Set C: 15A Raka holding two neat exam sheets with left hand, red pen tracing neat answer column
        // 15B: Pan to small gold trophy shelf behind desk!
        sets.officeActivePaper.visible = false;
        raka.group.visible = true;
        raka.group.position.set(0, 0, -0.45);
        raka.group.rotation.set(0, 0, 0);
        const traceY = Math.sin(u * Math.PI * 3) * 0.12;
        raka.applyPose(
          {
            seated: true,
            spinePitch: 0.12,
            headPitch: 0.18,
            lShoulderX: -1.32,
            lShoulderZ: 0.22,
            lElbowX: 1.15,
            heldLeft: 'paper_two',
            rShoulderX: -1.32 + traceY,
            rShoulderZ: -0.20,
            rElbowX: 1.22,
            heldRight: 'red_pen',
            expression: 'E7',
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 16: {
        // Set C: Raka leans back in chair, hands behind head, spinning pen, E8 knowing amused smirk!
        const leanBack = smoother(u / 0.45);
        raka.group.visible = true;
        raka.group.position.set(0, 0, -0.46);
        raka.group.rotation.set(0, 0, 0);
        raka.applyPose(
          {
            seated: true,
            spinePitch: THREE.MathUtils.lerp(0.02, -0.28, leanBack),
            headPitch: -0.06,
            headRoll: 0.08 * leanBack,
            lShoulderX: -2.25 * leanBack - 0.5 * (1 - leanBack),
            lShoulderZ: 0.55 * leanBack,
            lElbowX: 2.10 * leanBack,
            rShoulderX: -2.25 * leanBack - 0.5 * (1 - leanBack),
            rShoulderZ: -0.55 * leanBack,
            rElbowX: 2.10 * leanBack,
            heldRight: 'red_pen',
            expression: 'E8',
            blink: blinkRaka,
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 17: {
        // Set C: Raka packs sheets into bag and switches desk lamp OFF!
        const packP = smoother(u / 0.55);
        sets.officePaperStack.position.set(
          THREE.MathUtils.lerp(-0.24, 0.42, packP),
          0.75 + Math.sin(packP * Math.PI) * 0.12,
          0.05,
        );
        sets.officePaperStack.visible = u < 0.60;
        sets.officeActivePaper.visible = false;

        raka.group.visible = true;
        raka.group.position.set(0, 0, -0.45);
        raka.group.rotation.set(0, 0, 0);
        const reachLamp = smoother((u - 0.42) / 0.35);
        raka.applyPose(
          {
            seated: true,
            spinePitch: 0.12,
            lShoulderX: THREE.MathUtils.lerp(-0.92, -1.35, reachLamp),
            lShoulderZ: 0.22,
            lElbowX: 0.85,
            rShoulderX: THREE.MathUtils.lerp(-1.05, -0.72, reachLamp),
            rElbowX: 0.95,
            expression: 'E8',
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );
        break;
      }

      case 18: {
        // Set A L4 Golden Morning: Raka strides confidently in holding chalk, E8 light smirk!
        sets.doorPivotA.rotation.y = -1.28;
        const strideP = smoother(u);
        const walk = Math.sin(strideP * Math.PI * 2.5);
        raka.group.visible = true;
        raka.group.position.set(THREE.MathUtils.lerp(2.68, 1.72, strideP), 0, -3.72);
        raka.group.rotation.set(0, -Math.PI * 0.56, 0);
        raka.applyPose(
          {
            seated: false,
            lShoulderX: -0.32 * walk,
            lElbowX: 0.35,
            rShoulderX: -0.68 + 0.22 * walk,
            rElbowX: 0.72,
            lHipX: 0.38 * walk,
            lKneeX: Math.max(0, -0.45 * walk),
            rHipX: -0.38 * walk,
            rKneeX: Math.max(0, 0.45 * walk),
            heldRight: 'chalk',
            expression: 'E8',
            showSlingBag: true,
            breathScaleY: breath,
          },
          dt,
        );

        const turn = smoother(u / 0.65);
        seatCharacter(dika, dikaSeat, 'E2', { headYaw: -0.52 * turn, headRoll: 0.16 }, dt);
        seatCharacter(sari, sariSeat, 'E2', { headYaw: -0.60 * turn, headRoll: -0.18 }, dt);
        seatCharacter(budi, budiSeat, 'E2', { headYaw: -0.55 * turn, headRoll: 0.16 }, dt);
        seatCharacter(nisa, nisaSeat, 'E2', { headYaw: -0.48 * turn, headRoll: -0.16 }, dt);
        break;
      }

      case 19:
      default: {
        // Finale L4 Golden Morning: Raka writes giant chalk "A", half-turns to class with E8 smirk;
        // Dika holds laugh (E9) with shaking shoulders, Budi scratching head, rest E2 fake innocent!
        const writePhase = u < 0.52;
        const turnClass = smoother((u - 0.52) / 0.28);
        const chalkWave = writePhase ? Math.sin(t * 16) * 0.18 : 0;

        raka.group.visible = true;
        raka.group.position.set(0.32, 0, -4.42);
        raka.group.rotation.set(0, THREE.MathUtils.lerp(Math.PI * 0.92, 0.52, turnClass), 0);
        raka.applyPose(
          {
            seated: false,
            headYaw: -0.25 * turnClass,
            rShoulderX: THREE.MathUtils.lerp(-2.05 + chalkWave, -0.82, turnClass),
            rShoulderZ: -0.22,
            rElbowX: THREE.MathUtils.lerp(0.35, 0.78, turnClass),
            heldRight: 'chalk',
            expression: 'E8',
            showSlingBag: false,
            breathScaleY: breath,
          },
          dt,
        );

        // Dika sitting straight desperately holding laughter (E9) with trembling shoulders!
        seatCharacter(
          dika,
          dikaSeat,
          'E9',
          {
            spinePitch: 0.02,
            headYaw: -0.22,
            shoulderShake: Math.sin(t * 28) * 0.015,
            breathScaleY: breath,
          },
          dt,
        );
        // Budi still scratching his head (E2)
        seatCharacter(
          budi,
          budiSeat,
          'E2',
          {
            headRoll: 0.18,
            rShoulderX: -2.25,
            rElbowX: 2.05 + Math.sin(t * 13) * 0.14,
            breathScaleY: breath,
          },
          dt,
        );
        seatCharacter(sari, sariSeat, 'E2', { headRoll: -0.18, headPitch: -0.05, breathScaleY: breath }, dt);
        seatCharacter(nisa, nisaSeat, 'E2', { headRoll: 0.16, headPitch: -0.05, breathScaleY: breath }, dt);
        break;
      }
    }

    // Reset office paper stack pos when not in scene 17
    if (sceneId !== 17) {
      sets.officePaperStack.position.set(-0.24, 0.75, 0.05);
    }

    // Update all 28 classroom extras
    updateExtras(t, sceneId, u, dt);

    // Apply Director Mode Character Animation / Ragdoll / Movement Overrides + Object Transform Overrides

    const buildPresetPose = (
      ov: CharacterAnimOverride,
      at: number,
    ): Partial<SchoolPoseParams> => {
      const p: Partial<SchoolPoseParams> = {};
      switch (ov.posePreset) {
        case 'idle':
          p.seated = false;
          p.headYaw = Math.sin(at * 1.4) * 0.14;
          p.breathScaleY = 1 + Math.sin(at * 2.2) * 0.02;
          break;
        case 'walk': {
          const stride = Math.sin(at * 7.2);
          p.seated = false;
          p.spinePitch = 0.06;
          p.lShoulderX = -0.45 * stride;
          p.lElbowX = 0.42;
          p.rShoulderX = 0.45 * stride;
          p.rElbowX = 0.42;
          p.lHipX = 0.48 * stride;
          p.lKneeX = Math.max(0, -0.55 * stride);
          p.rHipX = -0.48 * stride;
          p.rKneeX = Math.max(0, 0.55 * stride);
          break;
        }
        case 'wave':
          p.seated = false;
          p.headRoll = Math.sin(at * 5) * 0.14;
          p.rShoulderX = -2.68;
          p.rShoulderZ = -0.26 + Math.sin(at * 11) * 0.28;
          p.rElbowX = 0.45 + Math.sin(at * 11) * 0.25;
          p.lShoulderX = -0.22;
          p.lElbowX = 0.32;
          break;
        case 'raise_hand':
          p.rShoulderX = -2.74;
          p.rShoulderZ = 0.28;
          p.rElbowX = 0.15;
          p.headPitch = -0.16;
          break;
        case 'cheer': {
          const hop = Math.abs(Math.sin(at * 7.5));
          p.seated = false;
          p.pelvisY = 0.74 + hop * 0.16;
          p.spineRoll = Math.sin(at * 7.5) * 0.14;
          p.headPitch = -0.18;
          p.lShoulderX = -2.74;
          p.lShoulderZ = -0.42;
          p.lElbowX = 0.2 + Math.sin(at * 14) * 0.22;
          p.rShoulderX = -2.74;
          p.rShoulderZ = 0.42;
          p.rElbowX = 0.2 - Math.sin(at * 14) * 0.22;
          break;
        }
        case 'facepalm':
          p.spinePitch = 0.14;
          p.headPitch = 0.20;
          p.rShoulderX = -1.78;
          p.rShoulderY = -0.46;
          p.rShoulderZ = 0.14;
          p.rElbowX = 1.05;
          break;
        case 'sit':
          p.seated = true;
          p.spinePitch = 0.08;
          p.lShoulderX = -0.78;
          p.lElbowX = 1.05;
          p.rShoulderX = -0.82;
          p.rElbowX = 1.08;
          break;
        case 'crouch':
          p.seated = false;
          p.pelvisY = 0.38;
          p.spinePitch = 0.3;
          p.lHipX = -1.25;
          p.lKneeX = 1.85;
          p.rHipX = -1.25;
          p.rKneeX = 1.85;
          break;
        case 'point':
          p.seated = false;
          p.rShoulderX = -1.58;
          p.rShoulderZ = 0.12;
          p.rElbowX = 0.12;
          p.headYaw = -0.12;
          break;
        case 'lean_back':
          p.spinePitch = -0.32;
          p.headPitch = -0.12;
          p.lShoulderX = -1.92;
          p.lShoulderZ = -0.52;
          p.lElbowX = 1.08;
          p.rShoulderX = -1.92;
          p.rShoulderZ = 0.52;
          p.rElbowX = 1.08;
          break;
        case 'dance_ragdoll': {
          const sway = Math.sin(at * 6.8);
          const bounce = Math.abs(Math.sin(at * 6.8));
          p.seated = false;
          p.pelvisY = 0.70 + bounce * 0.14;
          p.spineRoll = sway * 0.28;
          p.spinePitch = Math.cos(at * 6.8) * 0.16;
          p.headYaw = sway * 0.38;
          p.headRoll = -sway * 0.28;
          p.lShoulderX = -1.85 + sway * 0.9;
          p.lShoulderZ = -0.48 - Math.abs(Math.cos(at * 9.5)) * 0.34;
          p.lElbowX = 0.45 + Math.sin(at * 12) * 0.35;
          p.rShoulderX = -1.85 - sway * 0.9;
          p.rShoulderZ = 0.48 + Math.abs(Math.cos(at * 9.5)) * 0.34;
          p.rElbowX = 0.45 + Math.cos(at * 12) * 0.35;
          p.lHipX = sway * 0.32;
          p.rHipX = -sway * 0.32;
          p.ragdollStrength = 2.1;
          break;
        }
        case 'ragdoll_flop': {
          const wobble = Math.sin(at * 5.2);
          p.seated = false;
          p.pelvisY = 0.62 + Math.sin(at * 10.4) * 0.08;
          p.spinePitch = 0.35 + Math.cos(at * 4.5) * 0.22;
          p.spineRoll = wobble * 0.42;
          p.headPitch = 0.28 + Math.sin(at * 7.5) * 0.28;
          p.headRoll = -wobble * 0.46;
          p.lShoulderX = -0.4 + Math.sin(at * 8.2) * 0.95;
          p.lShoulderZ = 0.65 + Math.cos(at * 6.4) * 0.45;
          p.lElbowX = 0.25 + Math.abs(Math.sin(at * 9)) * 0.65;
          p.rShoulderX = -0.4 + Math.cos(at * 8.2) * 0.95;
          p.rShoulderZ = -0.65 - Math.sin(at * 6.4) * 0.45;
          p.rElbowX = 0.25 + Math.abs(Math.cos(at * 9)) * 0.65;
          p.ragdollStrength = 2.5;
          break;
        }
        default:
          break;
      }
      return p;
    };

    const moveEaseU = smoother(u);
    const manualArmRigs = new Set<SchoolCharacterRig>();

    for (const id of Object.keys(editableObjects)) {
      const obj = editableObjects[id];
      const rig = rigByEditableId[id];
      const charOv = getCharacterOverride(overrides, sceneId, id);

      if (rig && obj.visible) {
        if (charOv.hidden) {
          obj.visible = false;
        } else {
          const hasArmJointEdit =
            Math.abs(charOv.armRaiseL) > 0.005 ||
            Math.abs(charOv.armRaiseR) > 0.005 ||
            Math.abs(charOv.lShoulderXDelta) > 0.005 ||
            Math.abs(charOv.lShoulderYDelta) > 0.005 ||
            Math.abs(charOv.lShoulderZDelta) > 0.005 ||
            Math.abs(charOv.lElbowXDelta) > 0.005 ||
            Math.abs(charOv.rShoulderXDelta) > 0.005 ||
            Math.abs(charOv.rShoulderYDelta) > 0.005 ||
            Math.abs(charOv.rShoulderZDelta) > 0.005 ||
            Math.abs(charOv.rElbowXDelta) > 0.005;

          if (hasArmJointEdit) {
            manualArmRigs.add(rig);
          }

          const hasCharEdit =
            charOv.posePreset !== 'auto' ||
            charOv.expressionOverride !== 'auto' ||
            Math.abs(charOv.ragdollMul - 1) > 0.01 ||
            Math.abs(charOv.headYawDelta) > 0.005 ||
            Math.abs(charOv.headPitchDelta) > 0.005 ||
            Math.abs(charOv.headRollDelta) > 0.005 ||
            Math.abs(charOv.spinePitchDelta) > 0.005 ||
            hasArmJointEdit;

          const at = t * charOv.animSpeed;
          if (hasCharEdit) {
            const presetPose = buildPresetPose(charOv, at);
            const exprOv =
              charOv.expressionOverride !== 'auto' &&
              validSchoolExprs.has(charOv.expressionOverride as SchoolExpressionId)
                ? (charOv.expressionOverride as SchoolExpressionId)
                : undefined;

            if (charOv.posePreset !== 'auto') {
              rig.applyPose(
                {
                  ...presetPose,
                  headYaw: (presetPose.headYaw ?? 0) + charOv.headYawDelta,
                  headPitch: (presetPose.headPitch ?? 0) + charOv.headPitchDelta,
                  headRoll: (presetPose.headRoll ?? 0) + charOv.headRollDelta,
                  spinePitch: (presetPose.spinePitch ?? 0) + charOv.spinePitchDelta,
                  lShoulderX:
                    (presetPose.lShoulderX ?? 0) - charOv.armRaiseL * 2.4 + charOv.lShoulderXDelta,
                  lShoulderY: (presetPose.lShoulderY ?? 0) + charOv.lShoulderYDelta,
                  lShoulderZ: (presetPose.lShoulderZ ?? 0.12) + charOv.lShoulderZDelta,
                  lElbowX: (presetPose.lElbowX ?? 0) + charOv.lElbowXDelta,
                  rShoulderX:
                    (presetPose.rShoulderX ?? 0) - charOv.armRaiseR * 2.4 + charOv.rShoulderXDelta,
                  rShoulderY: (presetPose.rShoulderY ?? 0) + charOv.rShoulderYDelta,
                  rShoulderZ: (presetPose.rShoulderZ ?? -0.12) + charOv.rShoulderZDelta,
                  rElbowX: (presetPose.rElbowX ?? 0) + charOv.rElbowXDelta,
                  expression: exprOv ?? presetPose.expression ?? 'E1',
                  ragdollStrength: (presetPose.ragdollStrength ?? 1.0) * charOv.ragdollMul,
                  ragdollTime: at,
                },
                dt,
              );
            } else {
              // Additive fine-tuning on top of scripted pose (including full free Left/Right arm joints!)
              if (exprOv) rig.applyExpression(exprOv, false, rig.isTalkingNow);
              rig.neckPivot.rotation.y += charOv.headYawDelta;
              rig.neckPivot.rotation.x += charOv.headPitchDelta;
              rig.neckPivot.rotation.z += charOv.headRollDelta;
              rig.spinePivot.rotation.x += charOv.spinePitchDelta;
              rig.lShoulderPivot.rotation.x += -charOv.armRaiseL * 2.4 + charOv.lShoulderXDelta;
              rig.lShoulderPivot.rotation.y += charOv.lShoulderYDelta;
              rig.lShoulderPivot.rotation.z += charOv.lShoulderZDelta;
              rig.lElbowPivot.rotation.x -= charOv.lElbowXDelta;
              rig.rShoulderPivot.rotation.x += -charOv.armRaiseR * 2.4 + charOv.rShoulderXDelta;
              rig.rShoulderPivot.rotation.y += charOv.rShoulderYDelta;
              rig.rShoulderPivot.rotation.z += charOv.rShoulderZDelta;
              rig.rElbowPivot.rotation.x -= charOv.rElbowXDelta;
            }
          }
        }
      }

      // Restore clean initial scale before saving base transform & applying Director overrides
      const initS = initialScales[id];
      if (initS) {
        obj.scale.copy(initS);
      } else {
        obj.scale.set(1, 1, 1);
      }
      baseTransforms[id].pos.copy(obj.position);
      baseTransforms[id].rotX = obj.rotation.x;
      baseTransforms[id].rotY = obj.rotation.y;
      baseTransforms[id].rotZ = obj.rotation.z;
      baseTransforms[id].scale = initS ? initS.y : 1;

      // Apply Character Start -> End Movement path
      obj.position.x += charOv.moveEndDelta[0] * moveEaseU;
      obj.position.y += charOv.moveEndDelta[1] * moveEaseU;
      obj.position.z += charOv.moveEndDelta[2] * moveEaseU;
      obj.rotation.y += charOv.endRotYDelta * moveEaseU;

      if (overrides) {
        const ov = getObjectOverride(overrides, sceneId, id);
        if (ov) {
          obj.position.x += ov.posDelta[0];
          obj.position.y += ov.posDelta[1];
          obj.position.z += ov.posDelta[2];
          obj.rotation.x += ov.rotXDelta ?? 0;
          obj.rotation.y += ov.rotYDelta;
          obj.rotation.z += ov.rotZDelta ?? 0;
          const sx = (ov.scaleXYZ?.[0] ?? 1) * ov.scaleMul;
          const sy = (ov.scaleXYZ?.[1] ?? 1) * ov.scaleMul;
          const sz = (ov.scaleXYZ?.[2] ?? 1) * ov.scaleMul;
          obj.scale.set(
            (initS ? initS.x : 1) * sx,
            (initS ? initS.y : 1) * sy,
            (initS ? initS.z : 1) * sz,
          );
        }
      }
    }

    // Per-part character & world collision resolution (head, torso, elbows, hands vs desks/walls/floor & peers!)
    const activeBoxes =
      sets.setA.visible
        ? sets.solidBoxes.setA
        : sets.setB.visible
          ? sets.solidBoxes.setB
          : sets.setC.visible
            ? sets.solidBoxes.setC
            : sets.solidBoxes.setD;

    const activeRigs: SchoolCharacterRig[] = [raka, principal, dika, sari, budi, nisa];
    if (sets.setA.visible) {
      for (let i = 0; i < extras.length; i++) {
        activeRigs.push(extras[i].rig);
      }
    } else if (sets.setD.visible) {
      for (let i = 0; i < sets.exteriorWalkers.length; i++) {
        activeRigs.push(sets.exteriorWalkers[i].rig);
      }
    }
    solveSchoolCharacterCollisions(activeRigs, activeBoxes, 0, manualArmRigs);

    // Apply switchable Plan B Comic Halftone Stickman Style & thin limbs to active characters
    updateOutlineBoilState(rawT, isPlanBStylePreset(stickStyle.preset) ? 0.0085 : 0);
    for (let i = 0; i < activeRigs.length; i++) {
      if (activeRigs[i].group.visible) {
        activeRigs[i].applyStickmanStyle(stickStyle, t, dt);
      }
    }
  };

  const dispose = () => {
    raka.dispose();
    principal.dispose();
    dika.dispose();
    sari.dispose();
    budi.dispose();
    nisa.dispose();
    extras.forEach((e) => e.rig.dispose());
    sets.dispose();
    disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  };

  return {
    root,
    scientist: { group: raka.group } as unknown as ScientistCardRig,
    editableObjects,
    editableLabels,
    getSceneEditableIds,
    baseTransforms,
    getActiveBoxesForScene: () => [],
    colliders,
    floorY: 0,
    petriUniforms,
    backdropUniforms: backdrop.uniforms,
    keyLight,
    hemiLight,
    rimLight,
    updateAtTime,
    dispose,
  };
}
