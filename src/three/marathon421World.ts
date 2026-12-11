import * as THREE from 'three';
import type { SceneBeat } from '../story/penicillinData';
import type { ShortProject } from '../story/studioTypes';
import {
  DEFAULT_STICKMAN_STYLE,
  EditableObjectId,
  getCharacterOverride,
  getObjectOverride,
  isPlanBStylePreset,
} from '../story/directorStore';
import type { WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import type { ScientistCardRig } from './toonCast';
import type { PetriShaderUniforms } from './shaders';
import { updateOutlineBoilState } from './shaders';
import { MarathonB2Rig, MarathonPoseName } from './marathonCharacterRig';
import {
  buildDustPuffs,
  buildHeroClosedWrap,
  buildMarathonEnvironment,
  buildMedalBasketProp,
  buildPickupTruck,
  buildSnackBox,
  buildStrayCat,
  buildWrapperMound,
} from './marathonPropsBuilder';

// ============================================================================
// ZERO-GC SCRATCH & EASING HELPERS
// ============================================================================
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camRay = new THREE.Vector3();
const _cTop = new THREE.Color();
const _cHor = new THREE.Color();
const _cFog = new THREE.Color();
const _cKey = new THREE.Color();
const _cHemiSky = new THREE.Color();
const _cHemiGnd = new THREE.Color();
const _cCloud = new THREE.Color();
const _cCloudSh = new THREE.Color();

function smoother(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOut(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

// ============================================================================
// LIGHTING PRESETS P1–P4 (Ambient/Hemi ALWAYS >= 0.36 — NEVER BLACK SILHOUETTES)
// ============================================================================
interface MarathonLightPalette {
  top: string;
  horizon: string;
  fog: string;
  cloudColor: string;
  cloudShadow: string;
  cloudOpacity: number;
  hazeOpacity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  ambientIntensity: number;
  rimColor: string;
  rimIntensity: number;
}

const LIGHT_P1_MORNING: MarathonLightPalette = {
  top: '#4a90e2',
  horizon: '#cfe6ff',
  fog: '#c9e2fa',
  cloudColor: '#ffffff',
  cloudShadow: '#b4cce6',
  cloudOpacity: 0.9,
  hazeOpacity: 0.72,
  keyColor: '#fff5e0',
  keyIntensity: 2.35,
  keyPos: [14, 22, 12],
  hemiSky: '#a8d5ff',
  hemiGround: '#6b7280',
  hemiIntensity: 0.72,
  ambientIntensity: 0.44,
  rimColor: '#fde68a',
  rimIntensity: 1.6,
};

const LIGHT_P2_NOON: MarathonLightPalette = {
  top: '#2e78d2',
  horizon: '#dceeff',
  fog: '#d2e6fa',
  cloudColor: '#ffffff',
  cloudShadow: '#bfd5eb',
  cloudOpacity: 0.85,
  hazeOpacity: 0.65,
  keyColor: '#ffffff',
  keyIntensity: 2.65,
  keyPos: [6, 30, 8],
  hemiSky: '#b8dcff',
  hemiGround: '#737b86',
  hemiIntensity: 0.78,
  ambientIntensity: 0.48,
  rimColor: '#fef08a',
  rimIntensity: 1.4,
};

const LIGHT_P3_SUNSET: MarathonLightPalette = {
  top: '#52407a',
  horizon: '#ffae66',
  fog: '#e89d6b',
  cloudColor: '#ffd1a3',
  cloudShadow: '#8c5d7a',
  cloudOpacity: 0.88,
  hazeOpacity: 0.78,
  keyColor: '#ff9640',
  keyIntensity: 2.45,
  keyPos: [-18, 9, -10],
  hemiSky: '#f4a261',
  hemiGround: '#4a3d5c',
  hemiIntensity: 0.64,
  ambientIntensity: 0.42,
  rimColor: '#ffb74d',
  rimIntensity: 2.2,
};

const LIGHT_P4_NIGHT: MarathonLightPalette = {
  top: '#162447',
  horizon: '#2d4675',
  fog: '#243a63',
  cloudColor: '#3f5a8a',
  cloudShadow: '#1c2b4d',
  cloudOpacity: 0.42,
  hazeOpacity: 0.6,
  keyColor: '#8cb4ff',
  keyIntensity: 1.25,
  keyPos: [-10, 18, 12],
  hemiSky: '#5674a8',
  hemiGround: '#323a4d',
  hemiIntensity: 0.52,
  ambientIntensity: 0.38,
  rimColor: '#ffba52',
  rimIntensity: 2.5,
};

function blendLightPalettes(
  a: MarathonLightPalette,
  b: MarathonLightPalette,
  alpha: number,
  target: {
    skyTop: THREE.Color;
    skyHor: THREE.Color;
    fog: THREE.Color;
    cloudColor: THREE.Color;
    cloudShadow: THREE.Color;
    cloudOpacity: THREE.IUniform<number>;
    hazeMat: THREE.MeshBasicMaterial;
    key: THREE.DirectionalLight;
    hemi: THREE.HemisphereLight;
    ambient: THREE.AmbientLight;
    rim: THREE.PointLight;
  },
): void {
  const k = THREE.MathUtils.clamp(alpha, 0, 1);
  _cTop.set(a.top).lerp(_cHor.set(b.top), k);
  target.skyTop.copy(_cTop);

  _cHor.set(a.horizon).lerp(_cFog.set(b.horizon), k);
  target.skyHor.copy(_cHor);

  _cFog.set(a.fog).lerp(_cKey.set(b.fog), k);
  target.fog.copy(_cFog);
  target.hazeMat.color.copy(_cFog);
  target.hazeMat.opacity = THREE.MathUtils.lerp(a.hazeOpacity, b.hazeOpacity, k);

  _cCloud.set(a.cloudColor).lerp(_cCloudSh.set(b.cloudColor), k);
  target.cloudColor.copy(_cCloud);
  _cCloudSh.set(a.cloudShadow).lerp(_cKey.set(b.cloudShadow), k);
  target.cloudShadow.copy(_cCloudSh);
  target.cloudOpacity.value = THREE.MathUtils.lerp(a.cloudOpacity, b.cloudOpacity, k);

  _cKey.set(a.keyColor).lerp(_cHemiSky.set(b.keyColor), k);
  target.key.color.copy(_cKey);
  target.key.intensity = THREE.MathUtils.lerp(a.keyIntensity, b.keyIntensity, k);
  target.key.position.set(
    THREE.MathUtils.lerp(a.keyPos[0], b.keyPos[0], k),
    THREE.MathUtils.lerp(a.keyPos[1], b.keyPos[1], k),
    THREE.MathUtils.lerp(a.keyPos[2], b.keyPos[2], k),
  );

  _cHemiSky.set(a.hemiSky).lerp(_cHemiGnd.set(b.hemiSky), k);
  target.hemi.color.copy(_cHemiSky);
  _cHemiGnd.set(a.hemiGround);
  target.hemi.groundColor.copy(_cHemiGnd).lerp(_cTop.set(b.hemiGround), k);
  target.hemi.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, k);

  target.ambient.intensity = Math.max(
    0.36,
    THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, k),
  );
  target.rim.color.set(a.rimColor).lerp(_cTop.set(b.rimColor), k);
  target.rim.intensity = THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, k);
}

// ============================================================================
// 22-SCENE CAMERA CHOREOGRAPHY + ANTI-CLIPPING GUARD
// ============================================================================
export interface MarathonCameraEval {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollDeg: number;
  hardSnap: boolean;
}

export function evaluateMarathon421Camera(
  sceneBeat: SceneBeat,
  u: number,
  t: number,
): MarathonCameraEval {
  const s = smoother(u);
  const eo = easeOut(u);
  let fov = 42;
  let rollDeg = 0;
  let hardSnap = false;

  switch (sceneBeat.id) {
    case 1: {
      // Hook: Hard brake on marathon avenue + bouncy ragdoll runners rushing past
      _camPos.set(
        THREE.MathUtils.lerp(1.55, 1.05, eo),
        THREE.MathUtils.lerp(1.18, 1.04, eo),
        THREE.MathUtils.lerp(3.65, 2.35, eo),
      );
      _camTarget.set(0.05, 0.92, 0.0);
      fov = THREE.MathUtils.lerp(44, 38, eo);
      rollDeg = Math.sin(u * Math.PI) * -1.4;
      break;
    }
    case 2: {
      // Sub-cut: 02A behind runner looking down foggy marathon avenue; 02B aerial crane
      if (u < 0.5) {
        const sub = smoother(u / 0.5);
        _camPos.set(0.35, 1.38, THREE.MathUtils.lerp(2.7, 2.15, sub));
        _camTarget.set(0, 0.92, -16);
        fov = 46;
      } else {
        const sub = smoother((u - 0.5) / 0.5);
        hardSnap = u >= 0.5 && u < 0.54;
        _camPos.set(
          THREE.MathUtils.lerp(4.6, 5.4, sub),
          THREE.MathUtils.lerp(6.8, 8.2, sub),
          THREE.MathUtils.lerp(4.8, -6.5, sub),
        );
        _camTarget.set(0, 0.6, THREE.MathUtils.lerp(-6, -18, sub));
        fov = 48;
      }
      break;
    }
    case 3: {
      // High knees bounce + grounded P3K medic inspecting calf
      _camPos.set(
        THREE.MathUtils.lerp(-1.9, -1.55, s),
        1.08,
        THREE.MathUtils.lerp(2.9, 2.55, s),
      );
      _camTarget.set(-0.15, 0.86, 0.0);
      fov = 40;
      break;
    }
    case 4: {
      // Wide high crane behind start pack: ALL 40 runners strictly behind z=-6.5 start line + dense crowd + misty road horizon!
      _camPos.set(
        THREE.MathUtils.lerp(-3.2, 2.6, s),
        THREE.MathUtils.lerp(5.2, 3.1, s),
        THREE.MathUtils.lerp(5.8, 2.9, s),
      );
      _camTarget.set(0, 1.15, -6.5);
      fov = 50;
      break;
    }
    case 5: {
      // Digital clock 07:00:00 -> smooth tilt down to official (raised cap clear of eyes/brows!) holding up 7 fingers
      const tilt = smoother(Math.max(0, (u - 0.22) / 0.72));
      _camPos.set(
        0.15,
        THREE.MathUtils.lerp(4.25, 1.38, tilt),
        THREE.MathUtils.lerp(-2.45, -3.25, tilt),
      );
      _camTarget.set(0, THREE.MathUtils.lerp(4.32, 1.16, tilt), -5.95);
      fov = THREE.MathUtils.lerp(36, 38, tilt);
      break;
    }
    case 6: {
      // PIVOT (User Request): Protagonist stops normally beside roadside Warung Padang & 100m sign and starts eating Nasi Padang!
      const settle = smoother(Math.min(1, u * 1.45));
      _camPos.set(
        THREE.MathUtils.lerp(-0.45, -0.15, settle),
        THREE.MathUtils.lerp(1.42, 1.24, settle),
        THREE.MathUtils.lerp(3.65, 2.35, settle),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(2.05, 1.95, settle),
        THREE.MathUtils.lerp(1.22, 1.08, settle),
        THREE.MathUtils.lerp(-0.15, -0.35, settle),
      );
      fov = THREE.MathUtils.lerp(46, 42, settle);
      break;
    }
    case 7: {
      // Roadside Warung Padang: Warung server hands fresh wrapped Nasi Padang to protagonist beside 100m sign
      _camPos.set(
        THREE.MathUtils.lerp(-0.85, -0.55, s),
        1.32,
        THREE.MathUtils.lerp(2.45, 2.05, s),
      );
      _camTarget.set(2.05, 1.08, -0.35);
      fov = 44;
      break;
    }
    case 8: {
      // Protagonist eagerly eats open banana-leaf Nasi Padang beside Warung Padang while server writes tally!
      _camPos.set(
        THREE.MathUtils.lerp(0.15, 0.35, s),
        1.22,
        THREE.MathUtils.lerp(2.15, 1.72, s),
      );
      _camTarget.set(1.55, 1.06, -0.18);
      fov = 38;
      break;
    }
    case 9: {
      // FIXED (User Request): Dead-center close-up on wristwatch dial (00:00 -> 05:00) — NO shoulder zoom! Then smooth pullback wiping mouth.
      const pull = smoother(Math.max(0, (u - 0.54) / 0.44));
      _camPos.set(
        THREE.MathUtils.lerp(-0.02, 0.92, pull),
        THREE.MathUtils.lerp(0.95, 1.24, pull),
        THREE.MathUtils.lerp(1.16, 2.15, pull),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(-0.02, 0.12, pull),
        THREE.MathUtils.lerp(0.93, 1.1, pull),
        THREE.MathUtils.lerp(0.44, 0.0, pull),
      );
      fov = THREE.MathUtils.lerp(22, 42, pull);
      break;
    }
    case 10: {
      // 40-degree orbit time-lapse around runner & growing 400-wrapper mound beside Warung Padang
      const ang = THREE.MathUtils.lerp(-0.48, 0.42, s);
      const radius = THREE.MathUtils.lerp(3.45, 4.35, s);
      _camPos.set(
        Math.sin(ang) * radius,
        THREE.MathUtils.lerp(1.38, 1.95, s),
        Math.cos(ang) * radius,
      );
      _camTarget.set(0.25, 0.92, -0.35);
      fov = 45;
      break;
    }
    case 11: {
      // Over-the-shoulder: official w/ megaphone crossing arms X & shouting to quit
      _camPos.set(-1.15, 1.38, 1.68);
      _camTarget.set(0.32, 1.16, -0.95);
      fov = 39;
      break;
    }
    case 12: {
      // PIVOT: Side tracking as runner gives thumbs up & sprints off in bouncy ragdoll run; official facepalms
      const trackZ = THREE.MathUtils.lerp(0.4, -4.8, s);
      _camPos.set(3.15, 1.28, trackZ + 1.1);
      _camTarget.set(0.0, 1.02, trackZ - 0.4);
      fov = 44;
      break;
    }
    case 13: {
      // Low angle finish clock blinking 07:00:00 + 3 finished runners wearing gold medals
      _camPos.set(0.0, THREE.MathUtils.lerp(1.12, 1.35, s), -1.85);
      _camTarget.set(0.0, THREE.MathUtils.lerp(3.6, 2.25, s), -6.5);
      fov = 48;
      break;
    }
    case 14: {
      // Backward track past KM 7 sign on right; tired runner stops panting
      const zRun = THREE.MathUtils.lerp(1.4, -2.2, s);
      _camPos.set(0.95, 1.26, zRun + 2.85);
      _camTarget.set(0.75, 1.12, zRun - 0.6);
      fov = 45;
      break;
    }
    case 15: {
      // PIVOT P2->P3 Sunset wide crane: inflatable arch deflates & officials pack up
      _camPos.set(
        THREE.MathUtils.lerp(-4.2, -3.4, s),
        THREE.MathUtils.lerp(2.4, 4.4, s),
        THREE.MathUtils.lerp(0.6, 2.2, s),
      );
      _camTarget.set(0, 1.45, -6.5);
      fov = 48;
      break;
    }
    case 16: {
      // P3->P4 Twilight to night: crowd & bus depart, 6 streetlights switch on sequentially
      _camPos.set(
        THREE.MathUtils.lerp(3.6, 2.2, s),
        2.35,
        THREE.MathUtils.lerp(3.4, 1.8, s),
      );
      _camTarget.set(-0.6, 1.45, -9.5);
      fov = 50;
      break;
    }
    case 17: {
      // Sub-cut: 17A dead-center wristwatch 39:18 cyan-green; 17B sambal-stained runner trudges under sodium lamp + cat
      if (u < 0.52) {
        const sub = smoother(u / 0.52);
        _camPos.set(-0.02, 0.95, THREE.MathUtils.lerp(1.18, 1.1, sub));
        _camTarget.set(-0.02, 0.93, 0.44);
        fov = 22;
      } else {
        const sub = smoother((u - 0.52) / 0.48);
        hardSnap = u >= 0.52 && u < 0.56;
        const zWalk = THREE.MathUtils.lerp(-0.4, -2.4, sub);
        _camPos.set(2.85, 1.12, zWalk + 1.15);
        _camTarget.set(0.0, 0.88, zWalk);
        fov = 44;
      }
      break;
    }
    case 18: {
      // Wide night finish: empty bleachers, 40 cups, cleaner sweeping, sleepy guard, runner enters floodlight pool
      _camPos.set(
        THREE.MathUtils.lerp(-3.1, -2.15, s),
        THREE.MathUtils.lerp(2.25, 1.72, s),
        THREE.MathUtils.lerp(1.4, -1.2, s),
      );
      _camTarget.set(0.45, 0.96, -5.8);
      fov = 48;
      break;
    }
    case 19: {
      // Committee table: official tips empty medal basket upside-down & shakes it
      _camPos.set(1.25, 1.34, -3.72);
      _camTarget.set(2.35, 1.12, -5.6);
      fov = 37;
      break;
    }
    case 20: {
      // Side two-shot: official opens snack box & hands over last Nasi Padang wrap to runner
      _camPos.set(0.25, 1.24, THREE.MathUtils.lerp(-3.55, -3.95, s));
      _camTarget.set(1.55, 1.04, -5.55);
      fov = 40;
      break;
    }
    case 21: {
      // Close warm-lit insert of authentic white/red Nasi Padang wrap with yellow rubber band & rising steam
      _camPos.set(
        THREE.MathUtils.lerp(1.38, 1.48, s),
        1.14,
        THREE.MathUtils.lerp(-4.52, -4.68, s),
      );
      _camTarget.set(1.72, 1.02, -5.36);
      fov = 32;
      break;
    }
    case 22:
    default: {
      // Finale: Runner eats happily -> dolly back + crane up revealing 421-wrapper mound + pickup truck + crew final tally; hold final 0.3s!
      const moveU = smoother(Math.min(1, u / 0.82));
      _camPos.set(
        THREE.MathUtils.lerp(1.25, -2.6, moveU),
        THREE.MathUtils.lerp(1.22, 3.25, moveU),
        THREE.MathUtils.lerp(-3.2, 0.85, moveU),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.6, 0.15, moveU),
        THREE.MathUtils.lerp(1.04, 1.08, moveU),
        THREE.MathUtils.lerp(-5.3, -5.8, moveU),
      );
      fov = THREE.MathUtils.lerp(38, 48, moveU);
      break;
    }
  }

  // Subtle handheld breath micro-motion (zero during watch close-ups & final hold)
  if (
    !(sceneBeat.id === 22 && u > 0.82) &&
    sceneBeat.id !== 9 &&
    !(sceneBeat.id === 17 && u < 0.52)
  ) {
    _camPos.y += Math.sin(t * 2.1) * 0.012;
  }

  // Anti-clipping camera clamp: guarantee minimum clearance from target (head/prop)
  const minDist =
    sceneBeat.id === 9 || sceneBeat.id === 21 || (sceneBeat.id === 17 && u < 0.52) ? 0.62 : 0.95;
  _camRay.subVectors(_camPos, _camTarget);
  const d = _camRay.length();
  if (d < minDist && d > 0.001) {
    _camRay.multiplyScalar(minDist / d);
    _camPos.copy(_camTarget).add(_camRay);
  }
  if (_camPos.y < 0.35) _camPos.y = 0.35;

  return {
    pos: _camPos,
    target: _camTarget,
    fov,
    rollDeg,
    hardSnap,
  };
}

// ============================================================================
// MAIN MARATHON 421 WORLD BUILDER
// ============================================================================
export function buildMarathon421World(
  scene: THREE.Scene,
  lowSpec: boolean,
  _project?: ShortProject,
): WorldHandles {
  const root = new THREE.Group();
  scene.add(root);

  // Lighting Rig (Key + Hemi + Ambient >= 0.36 + Rim)
  const keyLight = new THREE.DirectionalLight('#fff5e0', 2.35);
  keyLight.position.set(14, 22, 12);
  keyLight.castShadow = !lowSpec;
  keyLight.shadow.mapSize.set(lowSpec ? 512 : 1024, lowSpec ? 512 : 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 65;
  const sd = 18;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.025;
  scene.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#a8d5ff', '#6b7280', 0.72);
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight('#ffffff', 0.44);
  scene.add(ambientLight);

  const rimLight = new THREE.PointLight('#fde68a', 1.6, 22, 1.5);
  rimLight.position.set(-4, 4, -8);
  scene.add(rimLight);

  // Atmospheric vanishing-point fog (tightened so distant road dissolves smoothly into horizon haze!)
  const fog = new THREE.Fog('#c9e2fa', 16, 76);
  scene.fog = fog;

  // Build E1–E11 Environment + Moving Cloud Shader + Warung Padang + 100m Sign + Horizon Haze
  const env = buildMarathonEnvironment(scene, lowSpec);

  // Build Hero Props
  const pickup = buildPickupTruck(lowSpec);
  pickup.group.visible = false;
  root.add(pickup.group);

  const mound = buildWrapperMound(lowSpec);
  mound.mesh.visible = false;
  root.add(mound.mesh);

  const heroWrap = buildHeroClosedWrap();
  heroWrap.group.visible = false;
  root.add(heroWrap.group);

  const snackBox = buildSnackBox();
  snackBox.group.visible = false;
  root.add(snackBox.group);

  const tableMedalBasket = buildMedalBasketProp();
  tableMedalBasket.group.visible = false;
  root.add(tableMedalBasket.group);

  const strayCat = buildStrayCat();
  strayCat.group.visible = false;
  root.add(strayCat.group);

  const dustPuffs = buildDustPuffs();
  dustPuffs.group.visible = false;
  root.add(dustPuffs.group);

  // ============================================================================
  // BUILD B2 JACKET CAST (ALL BALD! PROTAGONIST + EXTRAS + 40 RUNNERS + 36 CROWD)
  // ============================================================================
  const protagonist = new MarathonB2Rig({
    id: 'protagonist',
    role: 'protagonist',
    jacketColor: '#FFC21A',
    accentColor: '#1e293b',
    pantsColor: '#1f2937',
    skinColor: '#f6d6b8',
    sneakerColor: '#ef4444',
    bibNumber: '042',
    heightScale: 1.02,
    hasHeadband: true,
    headbandColor: '#f8fafc',
    hasWatch: true,
    seed: 1,
  });
  root.add(protagonist.group);

  const officialLead = new MarathonB2Rig({
    id: 'official_lead',
    role: 'official',
    jacketColor: '#ff6a00',
    accentColor: '#1e293b',
    pantsColor: '#1f2937',
    skinColor: '#e8be9e',
    sneakerColor: '#334155',
    hasCap: true,
    capColor: '#ffffff',
    heightScale: 1.04,
    seed: 2,
  });
  root.add(officialLead.group);

  const official2 = new MarathonB2Rig({
    id: 'official_2',
    role: 'official',
    jacketColor: '#ff7a14',
    accentColor: '#0f172a',
    pantsColor: '#1f2937',
    skinColor: '#f1c9a5',
    sneakerColor: '#475569',
    hasCap: true,
    capColor: '#ffffff',
    heightScale: 0.99,
    lightweight: true,
    seed: 3,
  });
  root.add(official2.group);

  const official3 = new MarathonB2Rig({
    id: 'official_3',
    role: 'official',
    jacketColor: '#ff6a00',
    accentColor: '#1e293b',
    pantsColor: '#1f2937',
    skinColor: '#e5b892',
    sneakerColor: '#334155',
    hasCap: true,
    capColor: '#ffffff',
    heightScale: 1.01,
    lightweight: true,
    seed: 4,
  });
  root.add(official3.group);

  const medic = new MarathonB2Rig({
    id: 'medic',
    role: 'medic',
    jacketColor: '#f4f6f9',
    accentColor: '#dc2626',
    pantsColor: '#1e293b',
    skinColor: '#f3cfa9',
    sneakerColor: '#dc2626',
    hasCap: true,
    capColor: '#ffffff',
    heightScale: 1.0,
    seed: 5,
  });
  root.add(medic.group);

  const crew1 = new MarathonB2Rig({
    id: 'crew_1',
    role: 'crew',
    jacketColor: '#c83e2b',
    accentColor: '#facc15',
    pantsColor: '#27272a',
    skinColor: '#e6ba94',
    sneakerColor: '#27272a',
    hasCap: true,
    capColor: '#991b1b',
    heightScale: 1.01,
    seed: 6,
  });
  root.add(crew1.group);

  const crew2 = new MarathonB2Rig({
    id: 'crew_2',
    role: 'crew',
    jacketColor: '#b93826',
    accentColor: '#f59e0b',
    pantsColor: '#27272a',
    skinColor: '#f0c8a0',
    sneakerColor: '#27272a',
    hasCap: true,
    capColor: '#991b1b',
    heightScale: 0.98,
    lightweight: true,
    seed: 7,
  });
  root.add(crew2.group);

  const cleaner = new MarathonB2Rig({
    id: 'cleaner',
    role: 'cleaner',
    jacketColor: '#4a6278',
    accentColor: '#facc15',
    pantsColor: '#1e293b',
    skinColor: '#e4b790',
    sneakerColor: '#334155',
    hasCap: true,
    capColor: '#334155',
    heightScale: 0.98,
    seed: 8,
  });
  root.add(cleaner.group);

  const guard = new MarathonB2Rig({
    id: 'guard',
    role: 'guard',
    jacketColor: '#1f2d42',
    accentColor: '#cbd5e1',
    pantsColor: '#111827',
    skinColor: '#e8bf9c',
    sneakerColor: '#111827',
    hasCap: true,
    capColor: '#1e293b',
    heightScale: 1.04,
    seed: 9,
  });
  root.add(guard.group);

  // Pooled 40 B2 Jacket Runners (all cleanly bald, bouncy ragdoll run!)
  const runnerColors = [
    '#2563eb',
    '#10b981',
    '#e11d48',
    '#7c3aed',
    '#0ea5e9',
    '#f97316',
    '#14b8a6',
    '#ec4899',
  ];
  const runnersPool: MarathonB2Rig[] = [];
  for (let i = 0; i < 40; i++) {
    const col = runnerColors[i % runnerColors.length];
    const r = new MarathonB2Rig({
      id: `runner_${i}`,
      role: 'runner',
      jacketColor: col,
      accentColor: '#1e293b',
      pantsColor: '#1f2937',
      skinColor: i % 2 === 0 ? '#f6d6b8' : '#e6bc98',
      sneakerColor: col,
      bibNumber: i < 12 ? String(101 + i) : undefined,
      heightScale: 0.94 + (i % 5) * 0.03,
      lightweight: i >= 3, // Top 3 runners get full 3D faces for Scene 13 closeups
      hasHeadband: i % 4 === 0,
      headbandColor: '#ffffff',
      seed: 20 + i,
    });
    r.group.visible = false;
    root.add(r.group);
    runnersPool.push(r);
  }

  // Pooled 36 B2 Jacket Spectators (dense 2-row sidewalk crowd!)
  const crowdColors = [
    '#38bdf8',
    '#fb7185',
    '#a78bfa',
    '#34d399',
    '#fbbf24',
    '#f472b6',
    '#60a5fa',
    '#f97316',
    '#2dd4bf',
  ];
  const crowdPool: MarathonB2Rig[] = [];
  for (let i = 0; i < 36; i++) {
    const col = crowdColors[i % crowdColors.length];
    const sp = new MarathonB2Rig({
      id: `crowd_${i}`,
      role: 'spectator',
      jacketColor: col,
      accentColor: '#1e293b',
      pantsColor: '#334155',
      skinColor: i % 2 === 0 ? '#f3cfa9' : '#e2b58e',
      sneakerColor: '#1e293b',
      heightScale: 0.91 + (i % 5) * 0.035,
      lightweight: true,
      hasCap: i % 4 === 0,
      capColor: col,
      seed: 80 + i,
    });
    sp.group.visible = false;
    root.add(sp.group);
    crowdPool.push(sp);
  }

  const allNamedRigs = [
    protagonist,
    officialLead,
    official2,
    official3,
    medic,
    crew1,
    crew2,
    cleaner,
    guard,
  ];

  // ============================================================================
  // DIRECTOR PANEL EDITABLE OBJECTS & PER-SCENE IDS
  // ============================================================================
  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: protagonist.group,
    petri: heroWrap.group,
    table: pickup.group,
    window: env.archGroup,
    microscope: officialLead.group,
    flask: mound.mesh,
    tubes: crew1.group,
    sign: env.km7SignGroup,
    stool: medic.group,
    books: snackBox.group,
    hat: strayCat.group,
    suitcase: cleaner.group,
    bed: guard.group,
    chair: tableMedalBasket.group,
    desk: env.warungGroup,
  };

  const editableLabels: Record<string, string> = {
    scientist: 'Pelari Maraton (B2 Jacket)',
    microscope: 'Panitia Utama (B2 Jacket)',
    tubes: 'Kru / Pelayan Nasi Padang',
    stool: 'Petugas Medis P3K',
    table: 'Mobil Bak Pengantar',
    desk: 'Warung Nasi Padang',
    flask: 'Gunung 400 Bungkus',
    petri: 'Bungkus Nasi Padang (Hero)',
    window: 'Gerbang Start/Finish & Jam',
    sign: 'Plang Kilometer 7',
    books: 'Kardus Konsumsi Panitia',
    hat: 'Kucing Jalanan',
    suitcase: 'Petugas Kebersihan',
    bed: 'Satpam Malam',
    chair: 'Keranjang Medali',
  };

  const getSceneEditableIds = (sceneId: number): EditableObjectId[] => {
    switch (sceneId) {
      case 1:
      case 2:
        return ['scientist'];
      case 3:
        return ['scientist', 'stool'];
      case 4:
      case 5:
      case 13:
        return ['scientist', 'microscope', 'window'];
      case 6:
        return ['scientist', 'desk'];
      case 7:
      case 8:
        return ['scientist', 'desk', 'tubes'];
      case 9:
        return ['scientist', 'desk'];
      case 10:
        return ['scientist', 'flask', 'desk'];
      case 11:
      case 12:
        return ['scientist', 'microscope'];
      case 14:
        return ['scientist', 'sign'];
      case 15:
      case 16:
        return ['window', 'microscope'];
      case 17:
        return ['scientist', 'hat'];
      case 18:
        return ['scientist', 'suitcase', 'bed', 'window'];
      case 19:
        return ['microscope', 'chair'];
      case 20:
        return ['scientist', 'microscope', 'books'];
      case 21:
        return ['petri', 'microscope'];
      case 22:
        return ['scientist', 'flask', 'table', 'tubes'];
      default:
        return ['scientist'];
    }
  };

  const baseTransforms = {} as WorldHandles['baseTransforms'];
  (Object.keys(editableObjects) as EditableObjectId[]).forEach((id) => {
    const o = editableObjects[id];
    baseTransforms[id] = {
      pos: o.position.clone(),
      rotX: o.rotation.x,
      rotY: o.rotation.y,
      rotZ: o.rotation.z,
      scale: 1,
    };
  });

  // Dummy petri/backdrop uniforms to satisfy WorldHandles interface
  const petriUniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 0 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0 },
  };
  const backdropUniforms = {
    uTopColor: env.skyUniforms.uTop,
    uHorizonColor: env.skyUniforms.uHorizon,
  };

  // Varied crowd expressions cycle
  const crowdExprs = ['happy', 'focused', 'neutral', 'determined', 'smug'] as const;

  // ============================================================================
  // PER-FRAME 22-SCENE ANIMATION & STAGING UPDATE
  // ============================================================================
  const updateAtTime: WorldHandles['updateAtTime'] = (
    rawT,
    sceneId,
    u,
    _preset,
    _cameraPos,
    isSpeaking,
    overrides,
  ) => {
    const style = overrides?.stickmanStyle ?? DEFAULT_STICKMAN_STYLE;
    const charOv = overrides ? getCharacterOverride(overrides, sceneId, 'scientist') : undefined;
    const ragEnabled = Boolean(charOv?.ragdollEnabled);
    const ragStrength = charOv?.ragdollMul ?? 1.0;

    // Boiling comic outline state for Plan B
    updateOutlineBoilState(rawT, isPlanBStylePreset(style.preset) ? 0.008 : 0);

    // Hide all dynamic actors & props before placing active scene actors
    for (let i = 0; i < allNamedRigs.length; i++) {
      allNamedRigs[i].group.visible = false;
      allNamedRigs[i].group.scale.setScalar(1);
    }
    for (let i = 0; i < runnersPool.length; i++) {
      runnersPool[i].group.visible = false;
      runnersPool[i].setMedalVisible(false);
    }
    for (let i = 0; i < crowdPool.length; i++) {
      crowdPool[i].group.visible = false;
    }
    pickup.group.visible = false;
    mound.mesh.visible = false;
    heroWrap.group.visible = false;
    snackBox.group.visible = false;
    tableMedalBasket.group.visible = false;
    strayCat.group.visible = false;
    dustPuffs.group.visible = false;
    env.sign100mGroup.visible = false;
    env.km7SignGroup.visible = false;
    env.warungGroup.visible = false;
    env.archGroup.visible = false;
    env.nightFinishGroup.visible = false;
    env.busGroup.visible = false;
    env.setArchDeflation(0);
    env.finishTapeMesh.visible = true;
    env.finishTapeMesh.scale.set(1, 1, 1);
    env.floodlightSpot.intensity = 0;
    for (let i = 0; i < 6; i++) env.setStreetlightPower(i, 0);

    // --------------------------------------------------------------------------
    // 1. LIGHTING PRESET, MOVING CLOUD SHADER & ATMOSPHERIC HORIZON FOG (P1–P4)
    // --------------------------------------------------------------------------
    const lightTargets = {
      skyTop: env.skyUniforms.uTop.value,
      skyHor: env.skyUniforms.uHorizon.value,
      fog: fog.color,
      cloudColor: env.cloudUniforms.uCloudColor.value,
      cloudShadow: env.cloudUniforms.uShadowColor.value,
      cloudOpacity: env.cloudUniforms.uOpacity,
      hazeMat: env.hazeMat,
      key: keyLight,
      hemi: hemiLight,
      ambient: ambientLight,
      rim: rimLight,
    };

    if (sceneId <= 5) {
      blendLightPalettes(LIGHT_P1_MORNING, LIGHT_P1_MORNING, 0, lightTargets);
      env.sunDisc.position.set(-22, 30, -95);
      env.moonDisc.visible = false;
      env.sunDisc.visible = true;
    } else if (sceneId === 6) {
      blendLightPalettes(LIGHT_P1_MORNING, LIGHT_P2_NOON, smoother(u), lightTargets);
      env.sunDisc.position.set(-10, 38, -95);
      env.sunDisc.visible = true;
      env.moonDisc.visible = false;
    } else if (sceneId >= 7 && sceneId <= 9) {
      blendLightPalettes(LIGHT_P2_NOON, LIGHT_P2_NOON, 0, lightTargets);
      env.sunDisc.position.set(0, 44, -95);
      env.sunDisc.visible = true;
      env.moonDisc.visible = false;
    } else if (sceneId === 10) {
      // Scene 10: 1.5-cycle time-lapse P2 -> P3 -> P4 -> P1 -> P2 -> P3
      const stops = [
        LIGHT_P2_NOON,
        LIGHT_P3_SUNSET,
        LIGHT_P4_NIGHT,
        LIGHT_P1_MORNING,
        LIGHT_P2_NOON,
        LIGHT_P3_SUNSET,
      ];
      const scaled = u * (stops.length - 1);
      const idx = Math.min(stops.length - 2, Math.floor(scaled));
      const frac = scaled - idx;
      blendLightPalettes(stops[idx], stops[idx + 1], frac, lightTargets);
      const orbAng = u * Math.PI * 3.0;
      env.sunDisc.visible = true;
      env.moonDisc.visible = true;
      env.sunDisc.position.set(Math.cos(orbAng) * 44, Math.sin(orbAng) * 34 + 6, -95);
      env.moonDisc.position.set(
        Math.cos(orbAng + Math.PI) * 44,
        Math.sin(orbAng + Math.PI) * 34 + 6,
        -95,
      );
      const nightGlow = idx === 2 || (idx === 1 && frac > 0.6) ? 0.85 : 0;
      for (let i = 0; i < 6; i++) env.setStreetlightPower(i, nightGlow);
    } else if (sceneId >= 11 && sceneId <= 14) {
      blendLightPalettes(LIGHT_P2_NOON, LIGHT_P2_NOON, 0, lightTargets);
      env.sunDisc.position.set(12, 34, -95);
      env.sunDisc.visible = true;
      env.moonDisc.visible = false;
    } else if (sceneId === 15) {
      blendLightPalettes(LIGHT_P2_NOON, LIGHT_P3_SUNSET, smoother(u), lightTargets);
      env.sunDisc.position.set(22, THREE.MathUtils.lerp(24, 9, u), -95);
      env.sunDisc.visible = true;
      env.moonDisc.visible = false;
    } else if (sceneId === 16) {
      blendLightPalettes(LIGHT_P3_SUNSET, LIGHT_P4_NIGHT, smoother(u), lightTargets);
      env.sunDisc.visible = u < 0.45;
      env.sunDisc.position.set(28, THREE.MathUtils.lerp(9, -6, u), -95);
      env.moonDisc.visible = u > 0.35;
      env.moonDisc.position.set(-22, THREE.MathUtils.lerp(-4, 24, u), -95);
      const sceneTime = u * 1.25;
      for (let i = 0; i < 6; i++) {
        const power = THREE.MathUtils.clamp((sceneTime - i * 0.15) / 0.18, 0, 1);
        env.setStreetlightPower(i, power);
      }
    } else {
      // Scenes 17–22: P4 Night + Sodium Streetlights + Portable Floodlight Pool
      blendLightPalettes(LIGHT_P4_NIGHT, LIGHT_P4_NIGHT, 0, lightTargets);
      env.sunDisc.visible = false;
      env.moonDisc.visible = true;
      env.moonDisc.position.set(-20, 28, -95);
      for (let i = 0; i < 6; i++) env.setStreetlightPower(i, 1.0);
    }

    // Drive lightweight FBM moving cloud shader continuously (accelerated in Scene 10 time-lapse!)
    env.cloudUniforms.uTime.value = sceneId === 10 ? rawT + u * 24.0 : rawT;

    // Protagonist progressive wear states (C1-A clean -> C1-B sweaty -> C1-C sambal-stained)
    if (sceneId <= 9) protagonist.setWearState('clean');
    else if (sceneId <= 14) protagonist.setWearState('sweaty');
    else protagonist.setWearState('sambal');

    const poseOpts = (expr: string, speed = 1.0, phaseOffset = 0) => ({
      expression: expr,
      isTalking: false,
      speed,
      phaseOffset,
      style,
      ragdollEnabled: ragEnabled,
      ragdollStrength: ragStrength,
    });

    // Helper: arrange dense 2-row sidewalk crowd behind barricades (supports up to 36 spectators!)
    const placeCrowd = (
      count: number,
      pose: MarathonPoseName,
      zStart = 2.6,
      spacing = 1.45,
      onlyLeftSide = false,
    ) => {
      const total = Math.min(count, crowdPool.length);
      for (let i = 0; i < total; i++) {
        const sp = crowdPool[i];
        sp.group.visible = true;
        const isRight = !onlyLeftSide && i % 2 === 1;
        const idxOnSide = onlyLeftSide ? i : Math.floor(i / 2);
        const backRow = idxOnSide % 2 === 1;
        const slot = Math.floor(idxOnSide / 2);
        const xMag = backRow ? 5.65 : 4.88;
        const sideX = isRight ? xMag : -xMag;
        const jitterX = ((i * 37) % 10 - 5) * 0.035;
        const z = zStart - slot * spacing - (backRow ? spacing * 0.45 : 0);
        sp.group.position.set(sideX + jitterX, 0.14, z);
        sp.group.rotation.set(0, isRight ? -Math.PI * 0.48 : Math.PI * 0.48, 0);
        sp.setHeldProps(i % 4 === 0 ? 'flag' : i % 5 === 1 ? 'phone' : 'none');
        const spPose: MarathonPoseName =
          pose === 'cheer_wave' && i % 3 === 2 ? 'idle_stand' : pose;
        sp.applyPose(spPose, rawT, poseOpts(crowdExprs[i % crowdExprs.length], 1.0, i * 0.41));
      }
    };

    // --------------------------------------------------------------------------
    // 2. 22-SCENE STAGING & CHOREOGRAPHY
    // --------------------------------------------------------------------------
    switch (sceneId) {
      case 1: {
        // Hook: Hard brake on marathon avenue + dust puff, 10 bouncy ragdoll runners rush past, 24 spectators react
        protagonist.group.visible = true;
        const skidZ = THREE.MathUtils.lerp(1.4, 0.0, easeOut(Math.min(1, u * 1.45)));
        protagonist.group.position.set(0.35, 0, skidZ);
        protagonist.group.rotation.set(0, Math.PI, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose(
          u < 0.2 ? 'run' : 'brake_hard',
          rawT,
          poseOpts(u < 0.2 ? 'determined' : 'surprised'),
        );
        dustPuffs.updateBurst(Math.max(0, (u - 0.15) / 0.8), 0.35, skidZ - 0.2);

        for (let i = 0; i < 10; i++) {
          const r = runnersPool[i];
          r.group.visible = true;
          const laneX = -2.4 + (i % 4) * 1.35 + (i % 2 === 0 ? -0.35 : 0.2);
          const z = 2.5 - Math.floor(i / 4) * 3.2 - u * 4.8;
          r.group.position.set(Math.abs(laneX - 0.35) < 0.75 ? -1.4 : laneX, 0, z);
          r.group.rotation.set(0, Math.PI, 0);
          r.applyPose('run', rawT, poseOpts(i % 2 === 0 ? 'focused' : 'determined', 1.15, i * 0.42));
        }
        placeCrowd(24, 'cheer_wave', 2.8, 1.65);
        break;
      }

      case 2: {
        // 02A behind bouncy ragdoll runner looking down misty avenue; 02B aerial crane
        env.sign100mGroup.visible = true;
        env.sign100mGroup.position.set(3.45, 0, -8.5);
        protagonist.group.visible = true;
        protagonist.group.position.set(0.0, 0, -u * 3.8);
        protagonist.group.rotation.set(0, Math.PI, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose('run', rawT, poseOpts('determined', 1.05));
        for (let i = 0; i < 16; i++) {
          const r = runnersPool[i];
          r.group.visible = true;
          const lx = i % 2 === 0 ? -1.2 : 1.2;
          r.group.position.set(lx + ((i % 3) - 1) * 0.42, 0, -2.5 - i * 2.1 - u * 5.2);
          r.group.rotation.set(0, Math.PI, 0);
          r.applyPose('run', rawT, poseOpts(i % 2 === 0 ? 'focused' : 'neutral', 1.22, i * 0.33));
        }
        placeCrowd(26, 'cheer_wave', 2.0, 1.85);
        break;
      }

      case 3: {
        // "dan bukan karena cedera" — High knees bounce + GROUNDED P3K medic inspecting calf (zero road clipping!)
        protagonist.group.visible = true;
        protagonist.group.position.set(0.35, 0, 0.0);
        protagonist.group.rotation.set(0, -0.38, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose('high_knees', rawT, poseOpts('smug'));

        medic.group.visible = true;
        medic.group.position.set(-0.68, 0, 0.15);
        medic.group.rotation.set(0, 1.15, 0);
        medic.setHeldProps('first_aid_bag', 'none');
        medic.applyPose('medic_inspect', rawT, poseOpts('surprised'));

        placeCrowd(16, 'cheer_wave', 2.4, 1.65);
        break;
      }

      case 4: {
        // FIXED (User Request): Start arch at z=-6.5; ALL 40 runners + protagonist STRICTLY BEHIND z=-6.5 (z >= -5.4), dense 36-person crowd, misty road vanishing point!
        env.archGroup.visible = true;
        env.archGroup.position.set(0, 0, -6.5);
        env.updateClockDisplay('07:00:00', true, true);

        protagonist.group.visible = true;
        protagonist.group.position.set(0.0, 0, -5.35);
        protagonist.group.rotation.set(0, Math.PI, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose('warmup_bounce', rawT, poseOpts('determined'));

        // Arrange 40 runners in 8+ rows strictly BEHIND the checkered start line (z = -5.35 back to +4.25), leaving center front slot for protagonist!
        let placed = 0;
        for (let row = 0; row < 9 && placed < 40; row++) {
          for (let col = 0; col < 5 && placed < 40; col++) {
            if (row === 0 && col === 2) continue; // Protagonist stands here at (0, 0, -5.35)
            const r = runnersPool[placed];
            r.group.visible = true;
            const rx = -2.6 + col * 1.3 + ((placed % 3) - 1) * 0.08;
            const rz = -5.35 + row * 1.12 + (col % 2) * 0.14;
            r.group.position.set(rx, 0, rz);
            r.group.rotation.set(0, Math.PI, 0);
            r.applyPose(
              'warmup_bounce',
              rawT,
              poseOpts(placed % 3 === 0 ? 'focused' : placed % 3 === 1 ? 'determined' : 'neutral', 1.0, placed * 0.29),
            );
            placed++;
          }
        }
        placeCrowd(36, 'cheer_wave', 3.6, 1.35);
        break;
      }

      case 5: {
        // FIXED: Official Lead cap raised cleanly above brows/eyes! Holds up 7 fingers beneath 07:00:00 clock
        env.archGroup.visible = true;
        env.archGroup.position.set(0, 0, -6.5);
        env.updateClockDisplay('07:00:00', true, true);

        officialLead.group.visible = true;
        officialLead.group.position.set(0.0, 0, -5.85);
        officialLead.group.rotation.set(0, 0, 0);
        officialLead.setHeldProps('none', 'none');
        officialLead.applyPose('hold_seven_fingers', rawT, poseOpts('focused'));

        // Runners waiting cleanly in background behind the arch
        for (let i = 0; i < 12; i++) {
          const r = runnersPool[i];
          r.group.visible = true;
          r.group.position.set(-2.6 + (i % 4) * 1.72, 0, -7.85 - Math.floor(i / 4) * 1.3);
          r.group.rotation.set(0, 0, 0);
          r.applyPose('warmup_bounce', rawT, poseOpts(i % 2 === 0 ? 'focused' : 'neutral', 1.0, i * 0.4));
        }
        placeCrowd(20, 'cheer_wave', -2.0, 1.65);
        break;
      }

      case 6: {
        // FIXED (User Request): Protagonist stops NORMALLY beside roadside Warung Nasi Padang & 100m sign (no pickup truck, no wild skid!) and eats Nasi Padang!
        env.warungGroup.visible = true;
        env.warungGroup.position.set(4.55, 0.14, -0.95);
        env.sign100mGroup.visible = true;
        env.sign100mGroup.position.set(3.25, 0, 1.15);

        const stopEase = easeOut(Math.min(1, u / 0.34));
        const pZ = THREE.MathUtils.lerp(2.15, 0.2, stopEase);
        const pX = THREE.MathUtils.lerp(0.85, 1.85, stopEase);
        const pRotY = THREE.MathUtils.lerp(Math.PI, -0.35, smoother(Math.max(0, (u - 0.16) / 0.24)));

        protagonist.group.visible = true;
        protagonist.group.position.set(pX, 0, pZ);
        protagonist.group.rotation.set(0, pRotY, 0);
        const isEating = u >= 0.34;
        protagonist.setHeldProps('none', isEating ? 'wrap_open' : 'none');
        protagonist.applyPose(
          isEating ? 'eat_nasi_padang' : 'run',
          rawT,
          poseOpts(isEating ? 'happy' : 'focused', isEating ? 1.05 : 0.85),
        );

        // Warung server standing behind/beside counter welcoming him
        crew1.group.visible = true;
        crew1.group.position.set(3.25, 0.14, -0.75);
        crew1.group.rotation.set(0, -1.25, 0);
        crew1.setHeldProps('wrap_closed', 'none');
        crew1.applyPose('idle_stand', rawT, poseOpts('happy'));

        // Other runners bouncing past on the left lanes!
        for (let i = 0; i < 8; i++) {
          const r = runnersPool[i];
          r.group.visible = true;
          r.group.position.set(-1.35 - (i % 3) * 0.85, 0, 2.2 - Math.floor(i / 3) * 3.4 - u * 5.2);
          r.group.rotation.set(0, Math.PI, 0);
          r.applyPose('run', rawT, poseOpts(i % 2 === 0 ? 'focused' : 'determined', 1.2, i * 0.4));
        }
        placeCrowd(16, 'cheer_wave', 2.4, 1.75, true); // Left sidewalk crowd so Warung Padang on right is clear!
        break;
      }

      case 7: {
        // Roadside Warung Nasi Padang: Server hands freshly wrapped Nasi Padang (white/red parcel + yellow rubber band) to runner beside 100m sign!
        env.warungGroup.visible = true;
        env.warungGroup.position.set(4.55, 0.14, -0.95);
        env.sign100mGroup.visible = true;
        env.sign100mGroup.position.set(3.25, 0, 1.25);

        protagonist.group.visible = true;
        protagonist.group.position.set(1.55, 0, 0.15);
        protagonist.group.rotation.set(0, 0.92, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose('pant_hips', rawT, poseOpts('happy'));

        crew1.group.visible = true;
        crew1.group.position.set(
          THREE.MathUtils.lerp(3.05, 2.55, smoother(u)),
          0,
          THREE.MathUtils.lerp(-0.55, -0.15, smoother(u)),
        );
        crew1.group.rotation.set(0, -1.25, 0);
        crew1.setHeldProps('wrap_closed', 'none');
        crew1.applyPose('hand_over_wrap', rawT, poseOpts('happy'));

        for (let i = 0; i < 6; i++) {
          const r = runnersPool[i];
          r.group.visible = true;
          r.group.position.set(-1.6 - (i % 2) * 1.05, 0, 1.4 - i * 2.8 - u * 4.8);
          r.group.rotation.set(0, Math.PI, 0);
          r.applyPose('run', rawT, poseOpts('focused', 1.15, i * 0.5));
        }
        placeCrowd(14, 'cheer_wave', 2.4, 1.85, true);
        break;
      }

      case 8: {
        // Protagonist eagerly eats open banana-leaf Nasi Padang beside Warung Padang; server tallies portions!
        env.warungGroup.visible = true;
        env.warungGroup.position.set(4.55, 0.14, -0.95);
        env.sign100mGroup.visible = true;
        env.sign100mGroup.position.set(3.25, 0, 1.35);

        protagonist.group.visible = true;
        protagonist.group.position.set(1.45, 0, 0.15);
        protagonist.group.rotation.set(0, -0.35, 0);
        protagonist.setHeldProps('none', 'wrap_open');
        protagonist.applyPose('eat_nasi_padang', rawT, poseOpts('happy'));

        crew1.group.visible = true;
        crew1.group.position.set(2.95, 0.14, -0.65);
        crew1.group.rotation.set(0, -0.85, 0);
        crew1.setHeldProps('chalk_marker', 'none');
        crew1.applyPose('tally_write', rawT, poseOpts('focused'));
        placeCrowd(12, 'cheer_wave', 2.0, 1.9, true);
        break;
      }

      case 9: {
        // FIXED (User Request): Wristwatch 00:00 -> 05:00 cleanly centered via show_watch (NO shoulder zoom!), then smooth pullback wiping mouth!
        env.warungGroup.visible = true;
        env.warungGroup.position.set(4.55, 0.14, -1.65);

        protagonist.group.visible = true;
        protagonist.group.position.set(0.0, 0, 0.0);
        protagonist.group.rotation.set(0, 0, 0);
        const mins = Math.min(5, Math.floor(u * 9.5));
        const secs = mins === 5 ? 0 : Math.floor(((u * 9.5) % 1) * 60);
        protagonist.setWatchDisplay(
          `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
          '#22ff66',
        );
        protagonist.setHeldProps('none', 'none');
        if (u < 0.56) {
          protagonist.applyPose('show_watch', rawT, poseOpts('smug'));
        } else {
          protagonist.applyPose('wipe_mouth', rawT, poseOpts('happy'));
        }

        // Starter pile of authentic white/red Nasi Padang wrappers beside runner
        mound.mesh.visible = true;
        mound.mesh.position.set(1.15, 0, -0.55);
        mound.setProgress(0.05);
        break;
      }

      case 10: {
        // 40-deg orbit time-lapse: 400 instanced white/red Padang wrappers mound grows to 1.2m beside Warung Padang!
        env.warungGroup.visible = true;
        env.warungGroup.position.set(4.65, 0.14, -1.45);

        protagonist.group.visible = true;
        protagonist.group.position.set(-0.55, 0, 0.15);
        protagonist.group.rotation.set(0, 0.25, 0);
        protagonist.setHeldProps('none', 'wrap_open');
        protagonist.applyPose('eat_nasi_padang', rawT, poseOpts('happy', 1.8));

        mound.mesh.visible = true;
        mound.mesh.position.set(0.95, 0, -0.55);
        mound.setProgress(0.05 + smoother(u) * 0.95);
        break;
      }

      case 11: {
        // Over-the-shoulder: Official w/ megaphone crosses arms X / shouts to quit
        protagonist.group.visible = true;
        protagonist.group.position.set(-0.55, 0, 0.72);
        protagonist.group.rotation.set(0, 2.55, 0);
        protagonist.setHeldProps('none', 'wrap_open');
        protagonist.applyPose('eat_nasi_padang', rawT, poseOpts('smug', 0.7));

        officialLead.group.visible = true;
        officialLead.group.position.set(0.45, 0, -1.05);
        officialLead.group.rotation.set(0, -0.42, 0);
        officialLead.setHeldProps(u < 0.55 ? 'megaphone' : 'none', 'none');
        officialLead.applyPose(
          u < 0.55 ? 'megaphone_shout' : 'cross_arms_stop',
          rawT,
          poseOpts('strained'),
        );
        placeCrowd(16, 'idle_stand', 2.0, 1.85);
        break;
      }

      case 12: {
        // PIVOT: Runner gives thumbs up & sprints off in bouncy ragdoll run; official facepalms!
        const sprintZ = THREE.MathUtils.lerp(0.6, -5.2, smoother(Math.max(0, (u - 0.24) / 0.76)));
        protagonist.group.visible = true;
        protagonist.group.position.set(-0.15, 0, sprintZ);
        protagonist.group.rotation.set(0, u < 0.28 ? 0.5 : Math.PI, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose(u < 0.28 ? 'thumbs_up' : 'run', rawT, poseOpts('happy', 1.3));

        officialLead.group.visible = true;
        officialLead.group.position.set(1.15, 0, -0.65);
        officialLead.group.rotation.set(0, -0.85, 0);
        officialLead.setHeldProps('none', 'megaphone');
        officialLead.applyPose('facepalm', rawT, poseOpts('exhausted'));
        placeCrowd(18, 'cheer_wave', 1.5, 1.85);
        break;
      }

      case 13: {
        // Low angle finish clock blinking 07:00:00; 3 finished runners wearing gold medals drink water
        env.archGroup.visible = true;
        env.archGroup.position.set(0, 0, -6.5);
        env.updateClockDisplay('07:00:00', Math.floor(rawT * 6) % 2 === 0, true);
        env.finishTapeMesh.visible = false;

        const finExprs = ['happy', 'smug', 'neutral'] as const;
        for (let i = 0; i < 3; i++) {
          const r = runnersPool[i];
          r.group.visible = true;
          r.setMedalVisible(true);
          r.group.position.set(-1.35 + i * 1.35, 0, -5.35 + (i % 2) * 0.35);
          r.group.rotation.set(0, (i - 1) * -0.25, 0);
          r.setHeldProps('water_bottle', 'none');
          r.applyPose('medal_drink', rawT, poseOpts(finExprs[i], 1.0, i * 0.6));
        }
        placeCrowd(22, 'cheer_wave', -2.5, 1.55);
        break;
      }

      case 14: {
        // Backward track past KM 7 sign on right; runner panting stops; only 4 spectators left
        env.km7SignGroup.visible = true;
        env.km7SignGroup.position.set(2.55, 0, -1.8);

        const zWalk = THREE.MathUtils.lerp(1.4, -1.9, easeOut(u));
        protagonist.group.visible = true;
        protagonist.group.position.set(0.25, 0, zWalk);
        protagonist.group.rotation.set(0, Math.PI, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose(
          u < 0.62 ? 'trudge_tired' : 'pant_hips',
          rawT,
          poseOpts('exhausted'),
        );

        placeCrowd(4, 'idle_stand', 0.2, 2.2);
        break;
      }

      case 15: {
        // PIVOT P2->P3 Sunset wide crane: arch deflates (scale.y 1 -> 0.1), tape rolled, officials pack up
        env.archGroup.visible = true;
        env.archGroup.position.set(0, 0, -6.5);
        env.setArchDeflation(smoother(u));
        env.updateClockDisplay('07:00:00', false, u < 0.25);
        env.finishTapeMesh.scale.x = Math.max(0.05, 1 - smoother(u));

        const packOfficials = [officialLead, official2, official3];
        const packPos: [number, number, number][] = [
          [-2.6, -5.8, 0.8],
          [2.4, -5.9, -0.9],
          [0.2, -5.4, 3.14],
        ];
        for (let i = 0; i < packOfficials.length; i++) {
          const of = packOfficials[i];
          of.group.visible = true;
          of.group.position.set(packPos[i][0], 0, packPos[i][1]);
          of.group.rotation.set(0, packPos[i][2], 0);
          of.setHeldProps('none', 'none');
          of.applyPose('pack_up', rawT, poseOpts(i === 0 ? 'exhausted' : 'neutral', 1.0, i * 0.5));
        }
        for (let i = 0; i < 4; i++) {
          const r = runnersPool[10 + i];
          r.group.visible = true;
          r.group.position.set(-3.4 + i * 2.2, 0, -7.2);
          r.group.rotation.set(0, 0.3 * (i - 1.5), 0);
          r.applyPose('pack_up', rawT, poseOpts('neutral', 1.0, i * 0.4));
        }
        break;
      }

      case 16: {
        // P3->P4 Twilight to night: 26 spectators walk away, runner bus departs, 6 streetlights switch on!
        env.busGroup.visible = true;
        env.busGroup.position.set(-1.35, 0, THREE.MathUtils.lerp(-5.5, -24.0, smoother(u)));

        for (let i = 0; i < 26; i++) {
          const sp = crowdPool[i];
          sp.group.visible = true;
          const isRight = i % 2 === 1;
          const idx = Math.floor(i / 2);
          const backRow = idx % 2 === 1;
          const sideX = isRight ? (backRow ? 5.6 : 4.85) : backRow ? -5.6 : -4.85;
          const z = 2.0 - Math.floor(idx / 2) * 2.1 - u * 5.4;
          sp.group.position.set(sideX, 0.14, z);
          sp.group.rotation.set(0, Math.PI, 0);
          sp.setHeldProps('none', 'none');
          sp.applyPose('trudge_tired', rawT, poseOpts('neutral', 1.4, i * 0.35));
        }
        break;
      }

      case 17: {
        // 17A: Watch 39:18 cyan-green dead-center via show_watch; 17B: sambal-stained runner trudges under sodium lamp + stray cat!
        protagonist.group.visible = true;
        protagonist.setWatchDisplay('39:18', '#38f2c8');
        protagonist.setHeldProps('none', 'none');

        if (u < 0.52) {
          protagonist.group.position.set(0.0, 0, 0.0);
          protagonist.group.rotation.set(0, 0, 0);
          protagonist.applyPose('show_watch', rawT, poseOpts('exhausted'));
        } else {
          const sub = smoother((u - 0.52) / 0.48);
          const zWalk = THREE.MathUtils.lerp(-0.2, -2.5, sub);
          protagonist.group.position.set(0.0, 0, zWalk);
          protagonist.group.rotation.set(0, Math.PI, 0);
          protagonist.applyPose('trudge_tired', rawT, poseOpts('exhausted', 0.9));

          strayCat.group.visible = true;
          strayCat.group.position.set(THREE.MathUtils.lerp(-2.2, 2.4, sub), 0, zWalk - 1.25);
          strayCat.group.rotation.set(0, Math.PI * 0.5, 0);
          strayCat.updateWalk(rawT);
        }
        break;
      }

      case 18: {
        // Wide night finish: empty bleachers, 40 cups, cleaner sweeping, sleepy guard, runner enters floodlight pool
        env.nightFinishGroup.visible = true;
        env.floodlightSpot.intensity = 18;

        protagonist.group.visible = true;
        protagonist.group.position.set(0.2, 0, THREE.MathUtils.lerp(-1.2, -4.85, smoother(u)));
        protagonist.group.rotation.set(0, Math.PI, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose('trudge_tired', rawT, poseOpts('exhausted', 0.85));

        cleaner.group.visible = true;
        cleaner.group.position.set(-1.55, 0, -5.85);
        cleaner.group.rotation.set(0, 0.72, 0);
        cleaner.setHeldProps('broom', 'none');
        cleaner.applyPose('sweep_broom', rawT, poseOpts('neutral'));

        guard.group.visible = true;
        guard.group.position.set(-3.1, 0, -6.15);
        guard.group.rotation.set(0, 0.55, 0);
        guard.setHeldProps('flashlight', 'none');
        guard.applyPose('sleep_chair', rawT, poseOpts('exhausted'));

        officialLead.group.visible = true;
        officialLead.group.position.set(2.35, 0, -6.15);
        officialLead.group.rotation.set(0, -0.35, 0);
        officialLead.setHeldProps('none', 'none');
        officialLead.applyPose('idle_stand', rawT, poseOpts('surprised'));
        break;
      }

      case 19: {
        // Committee table: official tips empty medal basket upside-down & shakes it
        env.nightFinishGroup.visible = true;
        env.floodlightSpot.intensity = 20;

        officialLead.group.visible = true;
        officialLead.group.position.set(2.35, 0, -5.95);
        officialLead.group.rotation.set(0, -0.45, 0);
        officialLead.setHeldProps('medal_basket', 'none');
        officialLead.applyPose('shake_basket', rawT, poseOpts('strained'));
        officialLead.rHandAnchor.rotation.z = Math.PI + Math.sin(rawT * 18) * 0.25;

        tableMedalBasket.group.visible = false;
        break;
      }

      case 20: {
        // Side two-shot: official opens snack box under table, pulls out last Nasi Padang wrap & hands it over!
        env.nightFinishGroup.visible = true;
        env.floodlightSpot.intensity = 20;

        protagonist.group.visible = true;
        protagonist.group.position.set(0.95, 0, -5.55);
        protagonist.group.rotation.set(0, Math.PI * 0.5, 0);
        protagonist.setHeldProps('none', 'none');
        protagonist.applyPose(
          u > 0.65 ? 'thumbs_up' : 'pant_hips',
          rawT,
          poseOpts(u > 0.55 ? 'surprised' : 'exhausted'),
        );

        officialLead.group.visible = true;
        officialLead.group.position.set(2.25, 0, -5.65);
        officialLead.group.rotation.set(0, -Math.PI * 0.5, 0);
        officialLead.setHeldProps(u > 0.35 ? 'wrap_closed' : 'none', 'none');
        officialLead.applyPose(u > 0.35 ? 'hand_over_wrap' : 'pack_up', rawT, poseOpts('smug'));

        snackBox.group.visible = true;
        snackBox.group.position.set(2.35, 0.84, -5.45);
        snackBox.lidPivot.rotation.x = -smoother(Math.min(1, u * 2.2)) * 1.75;
        snackBox.innerWrap.visible = u <= 0.35;
        break;
      }

      case 21: {
        // Close warm-lit insert of authentic folded white/red Nasi Padang wrap + yellow rubber band + steam
        env.nightFinishGroup.visible = true;
        env.floodlightSpot.intensity = 26;

        officialLead.group.visible = true;
        officialLead.group.position.set(2.32, 0, -5.58);
        officialLead.group.rotation.set(0, -Math.PI * 0.5, 0);
        officialLead.setHeldProps('none', 'none');
        officialLead.applyPose('hand_over_wrap', rawT, poseOpts('happy'));

        heroWrap.group.visible = true;
        heroWrap.group.position.set(1.74, 0.96, -5.38);
        heroWrap.group.rotation.y = rawT * 0.45;
        heroWrap.steam.updateSteam(rawT);
        break;
      }

      case 22:
      default: {
        // Finale: Runner eats happily -> dolly back + crane up revealing 421-wrapper mound + pickup truck + crew final tally!
        env.nightFinishGroup.visible = true;
        env.floodlightSpot.intensity = 22;

        protagonist.group.visible = true;
        protagonist.group.position.set(0.75, 0, -5.25);
        protagonist.group.rotation.set(0, 0.25, 0);
        protagonist.setHeldProps('none', 'wrap_open');
        protagonist.applyPose('eat_nasi_padang', rawT, poseOpts('happy', 1.1));

        officialLead.group.visible = true;
        officialLead.group.position.set(2.35, 0, -5.95);
        officialLead.group.rotation.set(0, -0.55, 0);
        officialLead.setHeldProps('none', 'none');
        officialLead.applyPose('facepalm', rawT, poseOpts('exhausted'));

        mound.mesh.visible = true;
        mound.mesh.position.set(-1.35, 0, -5.55);
        mound.setProgress(1.0);

        pickup.group.visible = true;
        pickup.group.position.set(-1.85, 0, -8.85);
        pickup.group.rotation.set(0, 0.42, 0);
        pickup.setHazards(Math.floor(rawT * 4) % 2 === 0);
        pickup.updateTallyMarks(u > 0.5 ? 45 : 44);

        crew1.group.visible = true;
        crew1.group.position.set(-0.65, 0, -8.25);
        crew1.group.rotation.set(0, -1.1, 0);
        crew1.setHeldProps('chalk_marker', 'none');
        crew1.applyPose('tally_write', rawT, poseOpts('happy'));

        crew2.group.visible = true;
        crew2.group.position.set(-2.95, 0, -7.85);
        crew2.group.rotation.set(0, 0.65, 0);
        crew2.setHeldProps('wrap_closed', 'none');
        crew2.applyPose('cheer_wave', rawT, poseOpts('happy'));
        break;
      }
    }

    // --------------------------------------------------------------------------
    // 3. APPLY DIRECTOR PANEL PER-SCENE OVERRIDES
    // --------------------------------------------------------------------------
    const editableIds = getSceneEditableIds(sceneId);
    for (let i = 0; i < editableIds.length; i++) {
      const id = editableIds[i];
      const obj = editableObjects[id];
      if (!obj) continue;
      baseTransforms[id].pos.copy(obj.position);
      baseTransforms[id].rotX = obj.rotation.x;
      baseTransforms[id].rotY = obj.rotation.y;
      baseTransforms[id].rotZ = obj.rotation.z;
      baseTransforms[id].scale = obj.scale.y;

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
          obj.scale.set(sx, sy, sz);
        }
      }
    }
    void isSpeaking;
  };

  const dispose = () => {
    for (const r of allNamedRigs) r.dispose();
    for (const r of runnersPool) r.dispose();
    for (const c of crowdPool) c.dispose();
    env.dispose();
    pickup.dispose();
    mound.dispose();
    heroWrap.dispose();
    snackBox.dispose();
    tableMedalBasket.dispose();
    strayCat.dispose();
    dustPuffs.dispose();
  };

  dustPuffs.group.userData.isNonSolid = true;
  dustPuffs.group.userData.isVfx = true;

  const colliders: ClippingCollider[] = [
    { id: 'marathon_runner', label: 'Pelari Maraton', kind: 'character', object: protagonist.group, editableId: 'scientist', floorY: 0 },
    { id: 'official_lead', label: 'Panitia Utama', kind: 'character', object: officialLead.group, editableId: 'microscope', floorY: 0 },
    { id: 'official_2', label: 'Panitia 2', kind: 'character', object: official2.group, floorY: 0 },
    { id: 'official_3', label: 'Panitia 3', kind: 'character', object: official3.group, floorY: 0 },
    { id: 'medic', label: 'Petugas Medis', kind: 'character', object: medic.group, editableId: 'stool', floorY: 0 },
    { id: 'crew_1', label: 'Kru Nasi Padang 1', kind: 'character', object: crew1.group, editableId: 'tubes', floorY: 0 },
    { id: 'crew_2', label: 'Kru Nasi Padang 2', kind: 'character', object: crew2.group, floorY: 0 },
    { id: 'cleaner', label: 'Petugas Kebersihan', kind: 'character', object: cleaner.group, editableId: 'suitcase', floorY: 0 },
    { id: 'guard', label: 'Satpam Malam', kind: 'character', object: guard.group, editableId: 'bed', floorY: 0 },
    { id: 'pickup_truck', label: 'Mobil Bak Pengantar', kind: 'equipment', object: pickup.group, editableId: 'table', floorY: 0, useSubMeshes: true },
    { id: 'start_finish_arch', label: 'Gerbang Start/Finish', kind: 'architecture', object: env.archGroup, editableId: 'window', checkFloor: false, useSubMeshes: true },
    { id: 'warung_padang', label: 'Warung Nasi Padang', kind: 'architecture', object: env.warungGroup, editableId: 'desk', checkFloor: false, useSubMeshes: true },
    { id: 'wrapper_mound', label: 'Gunung 400 Bungkus', kind: 'prop', object: mound.mesh, editableId: 'flask', floorY: 0, blocksCamera: false },
    { id: 'stray_cat', label: 'Kucing Jalanan', kind: 'prop', object: strayCat.group, editableId: 'hat', floorY: 0, blocksCamera: false },
  ];

  const _mFocusHead = new THREE.Vector3();
  const _mFocusChest = new THREE.Vector3();

  return {
    root,
    scientist: { group: protagonist.group } as unknown as ScientistCardRig,
    editableObjects,
    editableLabels,
    getSceneEditableIds,
    baseTransforms,
    colliders,
    getActiveBoxesForScene: () => [],
    getFocusContext: () => {
      _mFocusHead.copy(protagonist.group.position).add(new THREE.Vector3(0, 1.48, 0));
      _mFocusChest.copy(protagonist.group.position).add(new THREE.Vector3(0, 1.08, 0));
      return {
        headPos: _mFocusHead,
        chestPos: _mFocusChest,
        propPos: _mFocusChest,
        subjectColliderId: 'marathon_runner',
        subjectLabel: 'Pelari Maraton',
        subjectEditableId: 'scientist',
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
    dispose,
  };
}
