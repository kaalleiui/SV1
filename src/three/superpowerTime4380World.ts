import * as THREE from 'three';
import type { LightPresetKey, SceneBeat } from '../story/penicillinData';
import type { CharacterAppearance, ShortProject } from '../story/studioTypes';
import { getCharacterPreset } from '../story/assetCatalog';
import {
  DEFAULT_STICKMAN_STYLE,
  DirectorOverrides,
  EditableObjectId,
  getCharacterOverride,
  getObjectOverride,
  getStickmanStylePresetConfig,
  StickmanStyleConfig,
} from '../story/directorStore';
import type { TimeRewindVisualState, WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import { ScientistCardRig, ScientistExpression, ScientistPose } from './toonCast';
import type { PetriShaderUniforms } from './shaders';
import { updateOutlineBoilState } from './shaders';
import {
  buildApartmentShell,
  buildBedroomSet,
  buildKitchenSet,
  buildLivingDiningSets,
  buildTimeVfxGroup,
} from './superpowerTimePropsBuilder';

// ============================================================================
// ZERO-GC SCRATCH HELPERS
// ============================================================================
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _originVec = new THREE.Vector3();
const _cTop = new THREE.Color();
const _cHor = new THREE.Color();
const _cKey = new THREE.Color();
const _cHemiSky = new THREE.Color();
const _cHemiGnd = new THREE.Color();
const _cToastBurnt = new THREE.Color('#231710');
const _cToastGold = new THREE.Color('#dba048');

function smoother(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOut(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function computeBlink(t: number, offset = 0): boolean {
  const period = 3.1;
  const phase = (t + offset) % period;
  return phase > period - 0.12;
}

// ============================================================================
// CAST PRESETS (Matching Studio Stickman Plan B Style — Zero Blush)
// ============================================================================

const COWORKER_A_APPEARANCE: CharacterAppearance = {
  id: 'coworker_a',
  name: 'Coworker A',
  skinColor: '#ffffff',
  hairColor: '#2a2a38',
  coatColor: '#3b82f6',
  coatShadeColor: '#2563eb',
  vestColor: '#e2e8f0',
  tieColor: '#1e293b',
  headgear: 'none',
  hatColor: '#3b82f6',
  hatBandColor: '#1e293b',
  glasses: false,
  mustache: false,
  outfitStyle: 'hoodie',
  hairStyle: 'bald',
  footwearStyle: 'classic',
};

const COWORKER_B_APPEARANCE: CharacterAppearance = {
  id: 'coworker_b',
  name: 'Coworker B',
  skinColor: '#ffffff',
  hairColor: '#4a3728',
  coatColor: '#14b8a6',
  coatShadeColor: '#0f766e',
  vestColor: '#f1f5f9',
  tieColor: '#1e293b',
  headgear: 'none',
  hatColor: '#14b8a6',
  hatBandColor: '#0f766e',
  glasses: false,
  mustache: false,
  outfitStyle: 'casual_jacket',
  hairStyle: 'bald',
  footwearStyle: 'classic',
};

// ============================================================================
// 16-SCENE REF-2 INSPIRED CINEMATIC CAMERA CHOREOGRAPHY (9:16 VERTICAL)
// - Bold Rule-of-Thirds subject framing (45–70% vertical presence)
// - Low-angle hero proportions & foreground-prop / midground-actor depth layering
// - Diagonal depth-staggered two-shots & framing-within-a-frame doorway reveals
// ============================================================================
export function evaluateSuperpowerTime4380Camera(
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

  switch (scene.id) {
    case 1: {
      // Ref-2 00:16 Low-Angle Hero! MC towers on left-center third, spinning wall clock deep upper-right
      const shake = u > 0.22 && u < 0.36 ? Math.sin(u * 135) * 0.042 * (1 - (u - 0.22) / 0.14) : 0;
      _camPos.set(
        THREE.MathUtils.lerp(-0.52, -0.22, e) + shake,
        THREE.MathUtils.lerp(0.86, 1.06, e),
        THREE.MathUtils.lerp(2.45, 1.92, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(-0.08, 0.04, e),
        THREE.MathUtils.lerp(1.42, 1.48, e),
        -0.15,
      );
      fov = THREE.MathUtils.lerp(46, 39, eo);
      rollDeg = THREE.MathUtils.lerp(1.4, -2.0, e);
      break;
    }
    case 2: {
      // Ref-2 00:29 Framing-Within-a-Frame OTS! Past MC's vivid yellow shoulder (left foreground) through doorway onto Wife
      _camPos.set(
        THREE.MathUtils.lerp(-0.62, 0.42, e),
        THREE.MathUtils.lerp(1.48, 1.42, e),
        THREE.MathUtils.lerp(1.62, -0.45, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(1.22, 1.92, e),
        1.38,
        THREE.MathUtils.lerp(-2.35, -3.55, e),
      );
      fov = THREE.MathUtils.lerp(42, 33, e);
      break;
    }
    case 3: {
      // Ref-2 00:00 Diagonal Leading Lines! Low 3/4 bedroom angle past duvet & twin-bell clock up to serious MC
      _camPos.set(
        THREE.MathUtils.lerp(2.15, 1.68, e),
        THREE.MathUtils.lerp(1.02, 1.24, e),
        THREE.MathUtils.lerp(0.55, 0.08, e),
      );
      _camTarget.set(0.74, 1.28, -1.32);
      fov = THREE.MathUtils.lerp(46, 40, e);
      break;
    }
    case 4: {
      // Ref-2 00:55 Macro Foreground Prop + Hero Looming Above! Low lens right beside falling mug & splash
      const snapKick = u > 0.36 && u < 0.48 ? Math.sin((u - 0.36) * 95) * 0.032 : 0;
      _camPos.set(
        THREE.MathUtils.lerp(2.08, 1.78, e) + snapKick,
        THREE.MathUtils.lerp(0.56, 0.72, e),
        THREE.MathUtils.lerp(-0.52, -0.78, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(1.12, 0.94, e),
        THREE.MathUtils.lerp(0.64, 0.92, e),
        -1.56,
      );
      fov = 49;
      rollDeg = -1.5;
      break;
    }
    case 5: {
      // Ref-2 00:02 Dynamic 35-deg Diagonal Wall Sweep! MC commands foreground left-third, big clock upper-right
      const ang = THREE.MathUtils.lerp(-0.48, -0.18, e);
      const radius = THREE.MathUtils.lerp(2.65, 2.25, e);
      _camPos.set(
        Math.sin(ang) * radius - 0.25,
        THREE.MathUtils.lerp(1.06, 1.26, e),
        -0.15 + Math.cos(ang) * radius,
      );
      _camTarget.set(0.05, 1.52, -1.65);
      fov = 48;
      break;
    }
    case 6: {
      // Ref-2 00:44 Tight Foreground Prop + Character Leaning Close Behind! Chrome toaster large lower-right, MC upper-left
      _camPos.set(
        THREE.MathUtils.lerp(0.78, 0.56, e),
        THREE.MathUtils.lerp(1.26, 1.22, e),
        THREE.MathUtils.lerp(1.08, 0.72, e),
      );
      _camTarget.set(-0.04, 1.24, -0.68);
      fov = 46;
      rollDeg = 1.2;
      break;
    }
    case 7: {
      // Ref-2 00:19 Asymmetric Diagonal Two-Shot! MC larger foreground-left third, deadpan coworkers midground-right
      _camPos.set(
        THREE.MathUtils.lerp(-1.95, -1.52, e),
        THREE.MathUtils.lerp(1.42, 1.36, e),
        THREE.MathUtils.lerp(2.22, 1.85, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.12, 0.48, e),
        1.26,
        0.18,
      );
      fov = 46;
      break;
    }
    case 8: {
      // Ref-2 00:19 + 00:17 Dramatic Diagonal + Foreground Wobbling Vase! Low-ish angle past tipping vase between them
      _camPos.set(
        THREE.MathUtils.lerp(-0.88, -0.42, e),
        THREE.MathUtils.lerp(0.96, 1.12, e),
        THREE.MathUtils.lerp(0.82, 0.52, e),
      );
      _camTarget.set(0.08, 1.14, -1.04);
      fov = 49;
      rollDeg =
        u < 0.46
          ? THREE.MathUtils.lerp(1.0, 4.2, u / 0.46)
          : THREE.MathUtils.lerp(4.2, 0, (u - 0.46) / 0.54);
      break;
    }
    case 9: {
      // Ref-2 00:45 Tight Foreground Bouquet + Asymmetric Depth Split! Bouquet crisp center-foreground
      _camPos.set(
        THREE.MathUtils.lerp(-0.85, -1.12, e),
        1.26,
        THREE.MathUtils.lerp(1.38, 1.05, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.05, -0.22, e),
        1.22,
        -0.55,
      );
      fov = 44;
      break;
    }
    case 10: {
      // Ref-2 00:00 Low Leading-Line Tracking! MC fills 65% height striding forward; Wife & friend watch deep behind
      const mcZ = THREE.MathUtils.lerp(-1.0, 0.85, e);
      _camPos.set(0.38, 0.92, mcZ + 1.92);
      _camTarget.set(-0.08, 1.32, mcZ - 0.45);
      fov = 46;
      rollDeg = -1.2;
      break;
    }
    case 11: {
      // Ref-2 00:16 Cold Twist Ensemble Reveal! Low diagonal swing past MC foreground edge to V-formation staring back
      _camPos.set(
        THREE.MathUtils.lerp(-1.32, -0.48, e),
        THREE.MathUtils.lerp(1.16, 1.24, e),
        THREE.MathUtils.lerp(2.45, 1.98, e),
      );
      _camTarget.set(0.08, 1.34, -1.18);
      fov = 46;
      break;
    }
    case 12: {
      // Ref-2 00:14 Intense Tight Close-Up! Wife fills upper-center frame with orbiting pure-graphic memory echoes
      _camPos.set(
        THREE.MathUtils.lerp(0.24, 0.02, e),
        1.48,
        THREE.MathUtils.lerp(1.62, 1.12, e),
      );
      _camTarget.set(0.0, 1.48, -0.45);
      fov = THREE.MathUtils.lerp(42, 34, e);
      break;
    }
    case 13: {
      // Ref-2 00:41 Low Table-Level Slam Insert -> Reveal! Diagonal from MC side as red-sealed papers slide toward lens
      const slamShake = u > 0.34 && u < 0.46 ? Math.sin(u * 185) * 0.036 : 0;
      _camPos.set(
        THREE.MathUtils.lerp(-1.28, -1.02, e) + slamShake,
        THREE.MathUtils.lerp(1.14, 1.26, e),
        THREE.MathUtils.lerp(1.88, 1.56, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.18, -0.14, e),
        THREE.MathUtils.lerp(0.92, 1.18, e),
        0.24,
      );
      fov = 47;
      break;
    }
    case 14: {
      // Ref-2 00:17 Dominant Low-Angle Confrontation! Looking UP past MC's left-foreground edge at stern Wife
      _camPos.set(
        THREE.MathUtils.lerp(-1.58, -1.05, e),
        THREE.MathUtils.lerp(1.06, 1.14, e),
        THREE.MathUtils.lerp(1.68, 1.28, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.65, 0.96, e),
        1.42,
        0.22,
      );
      fov = THREE.MathUtils.lerp(44, 35, e);
      rollDeg = THREE.MathUtils.lerp(0, -2.0, e);
      break;
    }
    case 15: {
      // Ref-2 00:54 Dramatic Crash Close-Up! MC's serious desperate face & raised hand fill 65% on left-center, B&W table behind
      const panicShake = u > 0.2 && u < 0.38 ? Math.sin(u * 165) * 0.048 : 0;
      _camPos.set(
        THREE.MathUtils.lerp(-0.18, -0.52, eo) + panicShake,
        THREE.MathUtils.lerp(1.24, 1.18, eo),
        THREE.MathUtils.lerp(2.22, 1.64, eo),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(-0.48, -0.96, eo),
        1.32,
        0.24,
      );
      fov = THREE.MathUtils.lerp(46, 36, eo);
      rollDeg = THREE.MathUtils.lerp(0, 2.4, eo);
      break;
    }
    case 16:
    default: {
      // Ref-2 00:46 Deadpan Power Slam -> Lonely High Pull-Back!
      const slam2 = u > 0.28 && u < 0.42 ? Math.sin(u * 210) * 0.055 : 0;
      _camPos.set(
        THREE.MathUtils.lerp(0.45, -0.25, e) + slam2,
        THREE.MathUtils.lerp(1.16, 1.66, e),
        THREE.MathUtils.lerp(1.88, 3.35, e),
      );
      _camTarget.set(
        THREE.MathUtils.lerp(0.05, -0.52, e),
        THREE.MathUtils.lerp(1.06, 1.18, e),
        0.18,
      );
      fov = THREE.MathUtils.lerp(44, 49, e);
      break;
    }
  }

  // Subtle living handheld breath drift
  _camPos.y += Math.sin(t * 1.45) * 0.009;
  _camPos.x += Math.cos(t * 0.95) * 0.005;

  return {
    pos: _camPos,
    target: _camTarget,
    fov,
    rollDeg,
    hardSnap: false,
  };
}

// ============================================================================
// MAIN WORLD BUILDER (16 SCENES + SELECTIVE B&W RIPPLE + BREATHING + REF-2 SHADOWS)
// ============================================================================
export function buildSuperpowerTime4380World(
  scene: THREE.Scene,
  lowSpec: boolean,
  project: ShortProject,
): WorldHandles {
  const root = new THREE.Group();
  root.name = 'superpower_time_4380_root';
  scene.add(root);

  // Ref-2 style punchy directional key light with crisp shadows + balanced fill
  const keyLight = new THREE.DirectionalLight('#fff5e4', 2.35);
  keyLight.position.set(5, 9, 6);
  if (!lowSpec) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 6;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 26;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  root.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#c4dcff', '#7c6f64', 0.85);
  root.add(hemiLight);

  const ambientLight = new THREE.AmbientLight('#ffffff', 0.42);
  root.add(ambientLight);

  const rimLight = new THREE.PointLight('#fae10c', 1.45, 14);
  rimLight.position.set(-2.5, 2.8, -1.8);
  root.add(rimLight);

  scene.background = new THREE.Color('#d8e6f5');
  scene.fog = new THREE.Fog('#d8e6f5', 9, 28);

  const backdropUniforms = {
    uTopColor: { value: new THREE.Color('#3e78c8') },
    uHorizonColor: { value: new THREE.Color('#ffd8a8') },
  };
  const petriUniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 0 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0 },
  };

  // Build modular sets & pure graphic props (ZERO text/numbers/Rewind Log!)
  const shell = buildApartmentShell();
  root.add(shell.group);

  const bedroom = buildBedroomSet();
  root.add(bedroom.group);

  const kitchen = buildKitchenSet();
  root.add(kitchen.group);

  const living = buildLivingDiningSets();
  root.add(living.sofaGroup);
  root.add(living.coffeeTableGroup);
  root.add(living.diningSetGroup);
  root.add(living.bouquetGroup);
  root.add(living.divorceFolder);

  const vfx = buildTimeVfxGroup();
  root.add(vfx.group);

  // Build Cast (Studio Stickman Plan B style)
  const mcPreset = getCharacterPreset('mc_superpower_time');
  const mcRig = new ScientistCardRig(mcPreset, 'v2');
  mcRig.group.name = 'mc_superpower_time';
  root.add(mcRig.group);

  const wifePreset = getCharacterPreset('female_lilac_ponytail');
  const wifeRig = new ScientistCardRig(wifePreset, 'v2');
  wifeRig.group.name = 'wife_actor';
  root.add(wifeRig.group);

  const coworkerARig = new ScientistCardRig(COWORKER_A_APPEARANCE, 'v2');
  coworkerARig.group.name = 'coworker_a';
  root.add(coworkerARig.group);

  const coworkerBRig = new ScientistCardRig(COWORKER_B_APPEARANCE, 'v2');
  coworkerBRig.group.name = 'coworker_b';
  root.add(coworkerBRig.group);

  // Enable shadow casting on characters when hardware WebGL is active
  if (!lowSpec) {
    for (const rig of [mcRig, wifeRig, coworkerARig, coworkerBRig]) {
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

  // Studio Stickman Plan B style profile (snappy 12 fps + thin limbs + halftone, zero floating comic emotes)
  const basePlanBStyle: StickmanStyleConfig = {
    ...DEFAULT_STICKMAN_STYLE,
    ...getStickmanStylePresetConfig('plan_b_jacket'),
    limbThickness: 0.54,
    curvedLimbs: true,
    steppedAnimation: true,
    steppedFps: 12,
    comicEmotes3D: false,
    comicEmoteOverride: 'none',
    ...(project.directorOverrides?.stickmanStyle ?? {}),
  };

  // Selective Monochrome + Ripple State exposed to StageSimulation / LookdevComposerManager
  const rewindState: TimeRewindVisualState = {
    active: false,
    desaturate: 0,
    rippleRadius: 0,
    rippleStrength: 0,
    rippleWorldOrigin: new THREE.Vector3(0, 1.25, 0),
    time: 0,
    exemptObject: mcRig.group,
  };

  function applyRewindEnvelope(
    u: number,
    triggerU: number,
    cameraPos: THREE.Vector3,
    t: number,
    holdFull = true,
    fadeOutStartU = 1.05,
  ): number {
    if (u < triggerU) return 0;
    const p = THREE.MathUtils.clamp((u - triggerU) / 0.34, 0, 1);
    const radius = easeOut(p) * 1.85;
    const ringStr = Math.sin(Math.min(1, p) * Math.PI);
    let desat = holdFull ? 1.0 : Math.sin(Math.min(1, p) * Math.PI);
    if (u > fadeOutStartU) {
      desat *= 1 - smoother((u - fadeOutStartU) / Math.max(0.05, 1.0 - fadeOutStartU));
    }

    rewindState.active = true;
    rewindState.desaturate = desat;
    rewindState.rippleRadius = radius;
    rewindState.rippleStrength = ringStr;
    rewindState.time = t;
    rewindState.exemptObject = mcRig.group;

    // Synchronized 3D physical ripple rings radiating from MC in world space!
    if (p > 0.01 && p < 0.96) {
      const sOuter = 0.24 + easeOut(p) * 3.4;
      const sInner = 0.16 + easeOut(Math.max(0, p - 0.08)) * 2.85;
      vfx.rippleRingOuter.visible = true;
      vfx.rippleRingOuter.lookAt(cameraPos);
      vfx.rippleRingOuter.scale.setScalar(sOuter);
      vfx.rippleOuterMat.opacity = (1 - p) * 0.85;

      vfx.rippleRingInner.visible = p > 0.08;
      vfx.rippleRingInner.lookAt(cameraPos);
      vfx.rippleRingInner.scale.setScalar(sInner);
      vfx.rippleInnerMat.opacity = (1 - p) * 0.78;
    }

    return p;
  }

  function setRoomLighting(
    mood: 'morning' | 'day' | 'heated' | 'cold' | 'dramatic' | 'evening',
    blendToNight = 0,
  ): void {
    if (mood === 'morning') {
      _cKey.set('#ffe0a6');
      keyLight.intensity = 2.55;
      keyLight.position.set(-5.5, 6.2, 3.8);
      _cHemiSky.set('#ffefd6');
      _cHemiGnd.set('#8f7963');
      hemiLight.intensity = 0.86;
      rimLight.color.set('#fae10c');
      rimLight.intensity = 1.65;
      shell.windowSkyMat.color.set('#ffdcb0');
      shell.sunbeamMesh.visible = true;
      _cTop.set('#5a98d6');
      _cHor.set('#ffe0b5');
    } else if (mood === 'heated') {
      _cKey.set('#ffad70');
      keyLight.intensity = 2.45;
      keyLight.position.set(4.5, 7.5, 4.5);
      _cHemiSky.set('#ffd1b3');
      _cHemiGnd.set('#5e4646');
      hemiLight.intensity = 0.76;
      rimLight.color.set('#f97316');
      rimLight.intensity = 1.9;
      shell.windowSkyMat.color.set('#ffae70');
      shell.sunbeamMesh.visible = false;
      _cTop.set('#6b446e');
      _cHor.set('#ff9f68');
    } else if (mood === 'cold') {
      _cKey.set('#b8d4ff');
      keyLight.intensity = 1.9;
      keyLight.position.set(3.5, 8.2, 5.2);
      _cHemiSky.set('#8faed6');
      _cHemiGnd.set('#444c5c');
      hemiLight.intensity = 0.74;
      rimLight.color.set('#60a5fa');
      rimLight.intensity = 1.95;
      shell.windowSkyMat.color.set('#4c6588');
      shell.sunbeamMesh.visible = false;
      _cTop.set('#1f2f4d');
      _cHor.set('#536b8f');
    } else if (mood === 'dramatic') {
      _cKey.set('#fff0d1');
      keyLight.intensity = 2.3;
      keyLight.position.set(1.2, 8.8, 3.2);
      _cHemiSky.set('#87a3c4');
      _cHemiGnd.set('#3e4252');
      hemiLight.intensity = 0.66;
      rimLight.color.set('#ef4444');
      rimLight.intensity = 1.85;
      shell.windowSkyMat.color.set('#283854');
      shell.sunbeamMesh.visible = false;
      _cTop.set('#182238');
      _cHor.set('#405270');
    } else if (mood === 'evening') {
      _cKey.set('#ffcf96');
      keyLight.intensity = 2.15;
      keyLight.position.set(-4.5, 7.0, 5.0);
      _cHemiSky.set('#d9c2e8');
      _cHemiGnd.set('#63544c');
      hemiLight.intensity = 0.78;
      rimLight.color.set('#f59e0b');
      rimLight.intensity = 1.55;
      shell.windowSkyMat.color.set('#e89e6b');
      shell.sunbeamMesh.visible = false;
      _cTop.set('#454c7a');
      _cHor.set('#f5b482');
    } else {
      _cKey.set('#fffaf0');
      keyLight.intensity = 2.4;
      keyLight.position.set(4.5, 9.0, 5.5);
      _cHemiSky.set('#cde3ff');
      _cHemiGnd.set('#8c7a6b');
      hemiLight.intensity = 0.84;
      rimLight.color.set('#fae10c');
      rimLight.intensity = 1.5;
      shell.windowSkyMat.color.set('#9fd2ff');
      shell.sunbeamMesh.visible = true;
      _cTop.set('#4a90e2');
      _cHor.set('#d6ebff');
    }

    if (blendToNight > 0) {
      const n = THREE.MathUtils.clamp(blendToNight, 0, 1);
      _cKey.lerp(new THREE.Color('#7aa2e8'), n * 0.6);
      shell.windowSkyMat.color.lerp(new THREE.Color('#1d2e54'), n);
      keyLight.intensity = THREE.MathUtils.lerp(keyLight.intensity, 1.55, n);
    }

    keyLight.color.copy(_cKey);
    hemiLight.color.copy(_cHemiSky);
    hemiLight.groundColor.copy(_cHemiGnd);
    backdropUniforms.uTopColor.value.copy(_cTop);
    backdropUniforms.uHorizonColor.value.copy(_cHor);
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(_cHor);
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(_cHor);
    }
  }

  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: mcRig.group,
    table: living.diningSetGroup,
    dish: living.divorceFolder,
    microscope: bedroom.group,
    rack: kitchen.group,
    penicillinVial: living.bouquetGroup,
    window: shell.wallClock,
    sign: wifeRig.group,
  };

  const editableLabels: Record<string, string> = {
    scientist: 'MC Superpower Time',
    sign: 'Wife',
    table: 'Dining Table',
    dish: 'Divorce Papers',
    microscope: 'Bedroom Set',
    rack: 'Kitchen Toaster Set',
    penicillinVial: 'Apology Bouquet',
    window: 'Wall Clock',
  };

  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  > = {
    scientist: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
    sign: { pos: new THREE.Vector3(1.16, 0, 0.25), rotY: -Math.PI / 2, scale: 1 },
    table: { pos: new THREE.Vector3(0, 0, 0.25), rotY: 0, scale: 1 },
    dish: { pos: new THREE.Vector3(0, 0.83, 0.25), rotY: 0, scale: 1 },
    microscope: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
    rack: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
    penicillinVial: { pos: new THREE.Vector3(0, 1.0, 0), rotY: 0, scale: 1 },
    window: { pos: new THREE.Vector3(0.18, 2.38, -3.28), rotY: 0, scale: 1 },
  };

  let lastT = 0;

  function updateAtTime(
    t: number,
    sceneId: number,
    u: number,
    _preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    isSpeaking: boolean,
    overrides?: DirectorOverrides,
  ): void {
    const dt = Math.min(0.05, Math.max(0.001, Math.abs(t - lastT) || 1 / 60));
    lastT = t;

    const activeStyle: StickmanStyleConfig = {
      ...basePlanBStyle,
      ...(overrides?.stickmanStyle ?? {}),
    };

    // Snappy 12 fps stepped animation time + boiling ink outlines
    const animT = activeStyle.steppedAnimation
      ? Math.floor(t * Math.max(4, activeStyle.steppedFps || 12)) /
        Math.max(4, activeStyle.steppedFps || 12)
      : t;
    updateOutlineBoilState(t, 0.0068);

    // Reset transient scene states
    rewindState.active = false;
    rewindState.desaturate = 0;
    rewindState.rippleRadius = 0;
    rewindState.rippleStrength = 0;
    rewindState.exemptObject = mcRig.group;

    vfx.rippleRingOuter.visible = false;
    vfx.rippleRingInner.visible = false;
    vfx.wakeRing.visible = false;

    bedroom.group.visible = false;
    kitchen.group.visible = false;
    living.sofaGroup.visible = false;
    living.coffeeTableGroup.visible = false;
    living.diningSetGroup.visible = false;
    living.cafeMugsGroup.visible = false;
    living.bouquetGroup.visible = false;
    living.divorceFolder.visible = false;
    living.slamImpactRing.visible = false;

    mcRig.group.visible = true;
    wifeRig.group.visible = false;
    coworkerARig.group.visible = false;
    coworkerBRig.group.visible = false;

    // Default slow forward wall clock rotation
    let clockAngle = -animT * 0.45;
    let clockMinAngle = -animT * 0.09;

    // Actor state placeholders (MC defaults to SERIOUS & FOCUSED, never blank/bengong!)
    let mcPos: [number, number, number] = [0, 0, 0];
    let mcYaw = 0;
    let mcPose: ScientistPose = 'inspect';
    let mcExpr: ScientistExpression = 'focused';
    let mcWalk = 0;
    let mcLean = 0;
    let mcTilt = 0;
    let mcTalk = 0;
    let mcEyeLookX = 0;

    let wifePos: [number, number, number] = [1.16, 0, 0.25];
    let wifeYaw = -Math.PI / 2;
    let wifePose: ScientistPose = 'arms_crossed';
    let wifeExpr: ScientistExpression = 'focused';
    let wifeWalk = 0;
    let wifeTalk = 0;

    let cwAPos: [number, number, number] = [1.12, 0, -0.1];
    let cwAYaw = -Math.PI / 2;
    let cwAPose: ScientistPose = 'arms_crossed';
    let cwAExpr: ScientistExpression = 'exhausted';

    let cwBPos: [number, number, number] = [1.12, 0, 0.56];
    let cwBYaw = -Math.PI / 2;
    let cwBPose: ScientistPose = 'inspect';
    let cwBExpr: ScientistExpression = 'exhausted';

    const e = smoother(u);

    switch (sceneId) {
      case 1: {
        // 01. Hook: Low-Angle Hero MC snaps -> ripple turns room & spinning clock B&W while vivid MC dominates left-center!
        setRoomLighting('day');
        living.sofaGroup.visible = true;
        living.coffeeTableGroup.visible = true;
        living.wobbleVase.rotation.set(0, 0, 0);

        mcPos = [-0.24, 0, 0.22];
        mcYaw = 0.24;
        mcPose = u < 0.22 ? 'arms_crossed' : 'point_up';
        mcExpr = u < 0.22 ? 'focused' : 'proud';
        mcTilt = u < 0.22 ? 0.03 : -0.07;
        mcEyeLookX = -0.25;

        applyRewindEnvelope(u, 0.22, cameraPos, t, true);
        if (u >= 0.22) {
          clockAngle = (u - 0.22) * Math.PI * 14;
          clockMinAngle = (u - 0.22) * Math.PI * 3.0;
        }
        break;
      }

      case 2: {
        // 02. One person was watching: Framing-within-a-frame past MC's vivid yellow shoulder to Wife in doorway shadow
        setRoomLighting('cold');
        living.sofaGroup.visible = true;
        mcPos = [-0.28, 0, 0.42];
        mcYaw = 0.22;
        mcPose = 'point_up';
        mcExpr = 'focused';

        wifeRig.group.visible = true;
        wifePos = [1.92, 0, -3.55];
        wifeYaw = -0.32;
        wifePose = 'arms_crossed';
        wifeExpr = 'focused';

        const desat = u < 0.8 ? 1.0 : 1.0 - smoother((u - 0.8) / 0.2);
        rewindState.active = desat > 0.01;
        rewindState.desaturate = desat;
        rewindState.rippleRadius = 2.0;
        rewindState.rippleStrength = 0;
        rewindState.time = t;
        rewindState.exemptObject = mcRig.group;
        break;
      }

      case 3: {
        // 03. One morning, he woke up: Golden bedroom sunbeam + glowing temporal ring + analog twin-bell alarm
        setRoomLighting('morning');
        bedroom.group.visible = true;
        bedroom.alarmHand.rotation.z = -animT * 1.4;
        bedroom.alarmMinuteHand.rotation.z = -0.55;
        bedroom.fallingMug.position.set(1.18, 0.745, -1.86);
        bedroom.fallingMug.rotation.set(0, 0, 0);
        bedroom.spillPuddle.scale.set(0.001, 1, 0.001);
        bedroom.splashDrops.forEach((d) => {
          d.visible = false;
        });

        mcPos = [0.76, 0, -1.08];
        mcYaw = 0.62;
        mcPose = u < 0.3 ? 'inspect' : 'present';
        mcExpr = 'focused'; // Serious intrigued expression, NEVER blank/bengong!
        mcTilt = 0.05;
        mcEyeLookX = 0.28;

        vfx.wakeRing.visible = u > 0.24;
        const ringPulse = 0.78 + Math.sin(animT * 9) * 0.14;
        vfx.wakeRing.position.set(0.95, 1.24, -0.78);
        vfx.wakeRing.scale.setScalar(ringPulse * easeOut((u - 0.24) / 0.3));
        vfx.wakeRing.lookAt(cameraPos);
        break;
      }

      case 4: {
        // 04. Rewind 10 seconds: Low macro mug drop -> sharp serious MC snaps -> mug & droplets reverse past lens!
        setRoomLighting('morning');
        bedroom.group.visible = true;
        mcPos = [0.72, 0, -1.16];
        mcYaw = 0.58;

        if (u < 0.36) {
          const f = easeOut(u / 0.34);
          bedroom.fallingMug.position.set(
            THREE.MathUtils.lerp(1.18, 1.48, f),
            THREE.MathUtils.lerp(0.745, 0.08, f * f),
            THREE.MathUtils.lerp(-1.86, -1.52, f),
          );
          bedroom.fallingMug.rotation.set(f * 1.45, 0, -f * 2.1);
          const spl = Math.max(0.001, (f - 0.65) / 0.35);
          bedroom.spillPuddle.scale.set(spl, 1, spl);
          bedroom.splashDrops.forEach((d, idx) => {
            d.visible = f > 0.72;
            const ang = (idx / 6) * Math.PI * 2;
            const r = 0.12 + spl * 0.2;
            d.position.set(
              1.48 + Math.cos(ang) * r,
              0.04 + Math.sin(spl * Math.PI) * 0.2,
              -1.52 + Math.sin(ang) * r,
            );
          });
          bedroom.alarmHand.rotation.z = -u * Math.PI * 2.2;
          bedroom.alarmMinuteHand.rotation.z = -0.55 - u * 0.35;

          mcPose = 'present';
          mcExpr = 'strained'; // Tense serious reaction, NOT goofy drop_jaw!
        } else {
          applyRewindEnvelope(u, 0.36, cameraPos, t, true);
          const rev = smoother((u - 0.36) / 0.56);
          const f = 1 - rev;
          bedroom.fallingMug.position.set(
            THREE.MathUtils.lerp(1.18, 1.48, f),
            THREE.MathUtils.lerp(0.745, 0.08, f * f),
            THREE.MathUtils.lerp(-1.86, -1.52, f),
          );
          bedroom.fallingMug.rotation.set(f * 1.45, 0, -f * 2.1);
          const spl = Math.max(0.001, (f - 0.55) / 0.45);
          bedroom.spillPuddle.scale.set(spl, 1, spl);
          bedroom.splashDrops.forEach((d, idx) => {
            d.visible = f > 0.55;
            const ang = (idx / 6) * Math.PI * 2;
            const r = 0.1 + spl * 0.22;
            d.position.set(
              1.48 + Math.cos(ang) * r,
              0.04 + Math.sin(spl * Math.PI) * 0.24,
              -1.52 + Math.sin(ang) * r,
            );
          });
          // Twin-bell alarm clock hands visibly rewind backward!
          bedroom.alarmHand.rotation.z = -0.8 + rev * Math.PI * 4.5;
          bedroom.alarmMinuteHand.rotation.z = -0.9 + rev * 0.35;
          clockAngle = rev * Math.PI * 5;

          mcPose = 'point_up';
          mcExpr = 'proud';
        }
        break;
      }

      case 5: {
        // 05. Used it twelve times a day: Diagonal sweep MC left-foreground + giant minimalist clock upper-right + 2 snaps!
        const nightCycle = Math.sin(u * Math.PI * 1.35) * 0.5 + 0.5;
        setRoomLighting('day', nightCycle * 0.72);
        living.sofaGroup.visible = true;

        mcPos = [-0.32, 0, -0.18];
        mcYaw = -0.12 + Math.sin(u * Math.PI * 2) * 0.28;
        mcPose = u > 0.28 && u < 0.55 ? 'point_up' : u > 0.68 ? 'present' : 'arms_crossed';
        mcExpr = 'proud';

        clockAngle = -u * Math.PI * 14;
        clockMinAngle = -u * Math.PI * 2.4;
        if (u >= 0.3 && u < 0.64) {
          applyRewindEnvelope(u, 0.3, cameraPos, t, false);
          clockAngle += (u - 0.3) * Math.PI * 28;
        } else if (u >= 0.68) {
          applyRewindEnvelope(u, 0.68, cameraPos, t, true);
          clockAngle += (u - 0.68) * Math.PI * 30;
        }
        break;
      }

      case 6: {
        // 06. Burnt toast: Ref-2 00:44 tight toaster foreground-right, serious MC leaning close behind counter upper-left!
        setRoomLighting('morning');
        kitchen.group.visible = true;

        mcPos = [-0.24, 0, -1.24];
        mcYaw = 0.28;

        if (u < 0.4) {
          kitchen.toastGroup.position.y = 0.14;
          kitchen.toasterLever.position.y = 0.21;
          kitchen.toastMat.color.copy(_cToastBurnt);
          kitchen.smokePuffs.forEach((p, idx) => {
            p.visible = true;
            const cycle = (u * 2.4 + idx * 0.18) % 1;
            p.position.set(
              Math.sin(idx * 2.1 + u * 6) * 0.08,
              0.38 + cycle * 0.72,
              (idx % 2 - 0.5) * 0.06,
            );
            p.scale.setScalar(0.58 + cycle * 1.18);
          });
          mcPose = 'arms_crossed';
          mcExpr = 'strained'; // Sharp annoyed glare at burnt toast
          mcLean = 0.12;
        } else {
          applyRewindEnvelope(u, 0.4, cameraPos, t, true);
          const rev = smoother((u - 0.4) / 0.55);
          const dip = Math.sin(rev * Math.PI);
          kitchen.toastGroup.position.y = 0.14 - dip * 0.16;
          kitchen.toasterLever.position.y = 0.21 - dip * 0.1;
          kitchen.toastMat.color.copy(_cToastBurnt).lerp(_cToastGold, smoother((rev - 0.25) / 0.5));
          kitchen.smokePuffs.forEach((p, idx) => {
            const suck = Math.max(0, 1 - rev * 1.9);
            p.visible = suck > 0.04;
            p.position.set(Math.sin(idx * 2.1) * 0.06 * suck, 0.36 + suck * (0.2 + idx * 0.09), 0);
            p.scale.setScalar(0.32 + suck * 0.92);
          });
          mcPose = 'point_up';
          mcExpr = 'proud';
        }
        break;
      }

      case 7: {
        // 07. Bad jokes: Asymmetric diagonal table shot — MC larger foreground-left, 2 deadpan coworkers midground-right
        setRoomLighting('day');
        living.diningSetGroup.visible = true;
        living.cafeMugsGroup.visible = true;

        mcPos = [-1.14, 0, 0.32];
        mcYaw = Math.PI / 2 - 0.18;

        coworkerARig.group.visible = true;
        cwAPos = [1.12, 0, -0.14];
        cwAYaw = -Math.PI / 2 + 0.14;
        cwAPose = 'arms_crossed';
        cwAExpr = 'exhausted';

        coworkerBRig.group.visible = true;
        cwBPos = [1.14, 0, 0.54];
        cwBYaw = -Math.PI / 2 - 0.18;
        cwBPose = 'inspect';
        cwBExpr = 'exhausted';

        if (u < 0.44) {
          mcPose = 'present';
          mcExpr = 'proud';
          mcTalk = Math.abs(Math.sin(animT * 11));
        } else {
          applyRewindEnvelope(u, 0.44, cameraPos, t, true);
          mcPose = u < 0.66 ? 'point_up' : 'arms_crossed';
          mcExpr = 'focused';
        }
        break;
      }

      case 8: {
        // 08. Fights with his wife: Diagonal confrontation across foreground wobbling vase -> snap erases fight!
        setRoomLighting('heated');
        living.sofaGroup.visible = true;
        living.coffeeTableGroup.visible = true;

        mcPos = [-0.94, 0, -1.04];
        mcYaw = Math.PI / 2 - 0.22;

        wifeRig.group.visible = true;
        wifePos = [0.98, 0, -0.84];
        wifeYaw = -Math.PI / 2 + 0.25;

        if (u < 0.46) {
          const wobble = Math.sin(u * 26) * 0.12 + easeOut(u / 0.46) * 0.42;
          living.wobbleVase.rotation.set(0, 0, -wobble);
          mcPose = 'punch';
          mcExpr = 'strained';
          mcLean = 0.16;
          mcTalk = Math.abs(Math.sin(animT * 14));
          wifePose = 'drop_jaw';
          wifeExpr = 'shocked';
        } else {
          applyRewindEnvelope(u, 0.46, cameraPos, t, true);
          const rev = smoother((u - 0.46) / 0.5);
          living.wobbleVase.rotation.set(0, 0, -(1 - rev) * 0.42);
          clockAngle = rev * Math.PI * 5;
          mcPose = u < 0.68 ? 'point_up' : 'arms_crossed';
          mcExpr = 'focused';
          wifePose = 'drop_jaw';
          wifeExpr = 'shocked';
        }
        break;
      }

      case 9: {
        // 09. Apologies he never meant: Tight foreground bouquet -> sharp sly MC snaps bouquet back behind him!
        setRoomLighting('evening');
        living.sofaGroup.visible = true;
        living.bouquetGroup.visible = true;

        mcPos = [-0.68, 0, -0.45];
        mcYaw = Math.PI / 2 - 0.3;

        wifeRig.group.visible = true;
        wifePos = [0.78, 0, -0.68];
        wifeYaw = -Math.PI / 2 + 0.24;
        wifePose = 'arms_crossed';
        wifeExpr = 'focused';

        if (u < 0.45) {
          const ext = easeOut(u / 0.3);
          living.bouquetGroup.position.set(
            THREE.MathUtils.lerp(-0.4, -0.02, ext),
            1.08,
            -0.44,
          );
          living.bouquetGroup.rotation.set(0.25, 0, -0.45);
          mcPose = 'present';
          mcExpr = u < 0.32 ? 'focused' : 'proud';
        } else {
          applyRewindEnvelope(u, 0.45, cameraPos, t, true);
          const rev = smoother((u - 0.45) / 0.48);
          living.bouquetGroup.position.set(
            THREE.MathUtils.lerp(-0.02, -0.96, rev),
            THREE.MathUtils.lerp(1.08, 0.96, rev),
            THREE.MathUtils.lerp(-0.44, -0.72, rev),
          );
          living.bouquetGroup.rotation.set(0.1, 0, THREE.MathUtils.lerp(-0.45, 0.55, rev));
          mcPose = 'point_up';
          mcExpr = 'proud';
        }
        break;
      }

      case 10: {
        // 10. Thinking nobody noticed: Low hero leading-line tracking walk + deep background side-eye!
        setRoomLighting('day');
        living.sofaGroup.visible = true;

        mcPos = [0.0, 0, THREE.MathUtils.lerp(-1.0, 0.85, e)];
        mcYaw = 0.04;
        mcPose = 'smug_stroll';
        mcExpr = 'proud';
        mcWalk = animT * 5.2;

        wifeRig.group.visible = true;
        wifePos = [-1.18, 0, -1.85];
        wifeYaw = 0.56;
        wifePose = 'arms_crossed';
        wifeExpr = 'focused';

        coworkerARig.group.visible = true;
        cwAPos = [1.24, 0, -1.92];
        cwAYaw = -0.6;
        cwAPose = 'arms_crossed';
        cwAExpr = 'focused';
        break;
      }

      case 11: {
        // 11. Cold Twist Pivot: V-formation reveal of Wife + 2 coworkers staring dead at MC in cold slate light
        setRoomLighting('cold');
        living.sofaGroup.visible = true;

        mcPos = [-0.42, 0, 0.92];
        mcYaw = Math.PI - 0.2;
        mcPose = 'inspect';
        mcExpr = 'focused';

        wifeRig.group.visible = true;
        wifePos = [0.06, 0, -1.18];
        wifeYaw = -0.15;
        wifePose = 'arms_crossed';
        wifeExpr = 'focused';

        coworkerARig.group.visible = true;
        cwAPos = [-1.12, 0, -1.42];
        cwAYaw = 0.35;
        cwAPose = 'arms_crossed';
        cwAExpr = 'exhausted';

        coworkerBRig.group.visible = true;
        cwBPos = [1.18, 0, -1.35];
        cwBYaw = -0.45;
        cwBPose = 'inspect';
        cwBExpr = 'exhausted';
        break;
      }

      case 12: {
        // 12. Kept their memories: Clean tight Ref-2 00:14 close-up on Wife (zero floating square cards!)
        setRoomLighting('cold');
        living.sofaGroup.visible = true;
        mcRig.group.visible = false;

        wifeRig.group.visible = true;
        wifePos = [0.0, 0, -0.45];
        wifeYaw = 0.0;
        wifePose = 'arms_crossed';
        wifeExpr = 'focused';
        break;
      }

      case 13: {
        // 13. Filed for divorce: Low diagonal table-level slam of red broken-heart sealed folder!
        setRoomLighting('dramatic');
        living.diningSetGroup.visible = true;
        living.divorceFolder.visible = true;

        mcPos = [-1.18, 0, 0.25];
        mcYaw = Math.PI / 2;
        mcPose = u < 0.36 ? 'arms_crossed' : 'present';
        mcExpr = u < 0.36 ? 'focused' : 'shocked'; // Sharp serious shock (never goofy bengong!)

        wifeRig.group.visible = true;
        wifePos = [1.18, 0, 0.25];
        wifeYaw = -Math.PI / 2;
        wifePose = u < 0.36 ? 'present' : 'arms_crossed';
        wifeExpr = 'focused';

        if (u < 0.34) {
          const d = easeOut(u / 0.34);
          living.divorceFolder.position.set(0.62, THREE.MathUtils.lerp(1.18, 0.835, d * d), 0.25);
          living.divorceFolder.rotation.set(0, THREE.MathUtils.lerp(0.28, 0.06, d), 0);
        } else {
          const slide = easeOut((u - 0.34) / 0.38);
          living.divorceFolder.position.set(THREE.MathUtils.lerp(0.62, -0.22, slide), 0.835, 0.25);
          living.divorceFolder.rotation.set(0, THREE.MathUtils.lerp(0.06, -0.09, slide), 0);
        }
        break;
      }

      case 14: {
        // 14. "I remember all 4,380 times...": Ref-2 00:17 low-angle dominant Wife confrontation over MC shoulder!
        setRoomLighting('heated');
        living.diningSetGroup.visible = true;
        living.divorceFolder.visible = true;
        living.divorceFolder.position.set(-0.22, 0.835, 0.25);
        living.divorceFolder.rotation.set(0, -0.09, 0);

        mcPos = [THREE.MathUtils.lerp(-1.18, -1.32, e), 0, 0.25];
        mcYaw = Math.PI / 2;
        mcPose = 'inspect';
        mcExpr = 'strained';

        wifeRig.group.visible = true;
        wifePos = [1.12, 0, 0.25];
        wifeYaw = -Math.PI / 2;
        wifePose = u < 0.5 ? 'point_up' : 'present';
        wifeExpr = 'strained';
        wifeTalk = isSpeaking ? Math.abs(Math.sin(animT * 13)) : Math.abs(Math.sin(animT * 10));
        break;
      }

      case 15: {
        // 15. He rewound that too: Tight crash close-up on intense desperate MC -> HUGE B&W ripple + folder reverses!
        setRoomLighting('dramatic');
        living.diningSetGroup.visible = true;
        living.divorceFolder.visible = true;

        mcPos = [-1.22, 0, 0.25];
        mcYaw = Math.PI / 2 - 0.28;

        wifeRig.group.visible = true;
        wifePos = [1.12, 0, 0.25];
        wifeYaw = -Math.PI / 2;
        wifePose = 'present';
        wifeExpr = 'strained';

        if (u < 0.2) {
          mcPose = 'present';
          mcExpr = 'strained';
          mcLean = 0.14;
          living.divorceFolder.position.set(-0.22, 0.835, 0.25);
          living.divorceFolder.rotation.set(0, -0.09, 0);
        } else {
          applyRewindEnvelope(u, 0.2, cameraPos, t, true);
          const rev = smoother((u - 0.2) / 0.68);
          living.divorceFolder.position.set(
            THREE.MathUtils.lerp(-0.22, 0.66, rev),
            THREE.MathUtils.lerp(0.835, 1.04, Math.max(0, (rev - 0.65) / 0.35)),
            0.25,
          );
          living.divorceFolder.rotation.set(0, THREE.MathUtils.lerp(-0.09, 0.22, rev), 0);
          clockAngle = rev * Math.PI * 10;
          mcPose = 'point_up';
          mcExpr = 'strained';
        }
        break;
      }

      case 16:
      default: {
        // 16. Finale: B&W snaps back -> Deadpan second slam (pure visual shock ring, NO text!) -> Wife walks out!
        setRoomLighting('cold');
        living.diningSetGroup.visible = true;
        living.divorceFolder.visible = true;

        mcPos = [-1.22, 0, 0.25];
        mcYaw = Math.PI / 2;

        wifeRig.group.visible = true;

        if (u < 0.18) {
          const desat = 1 - smoother(u / 0.18);
          rewindState.active = desat > 0.01;
          rewindState.desaturate = desat;
          rewindState.rippleRadius = 2.0;
          rewindState.rippleStrength = 0;
          rewindState.time = t;
          rewindState.exemptObject = mcRig.group;

          mcPose = 'arms_crossed';
          mcExpr = 'proud';

          wifePos = [1.14, 0, 0.25];
          wifeYaw = -Math.PI / 2;
          wifePose = 'present';
          wifeExpr = 'focused';
          living.divorceFolder.position.set(0.66, 1.04, 0.25);
        } else if (u < 0.44) {
          // DEADPAN SECOND SLAM (pure visual shock ring on table, ZERO text!)
          const slam = easeOut((u - 0.18) / 0.14);
          living.divorceFolder.position.set(
            THREE.MathUtils.lerp(0.66, -0.26, slam),
            THREE.MathUtils.lerp(1.12, 0.835, slam * slam),
            0.25,
          );
          living.divorceFolder.rotation.set(0, -0.14, 0);

          if (u > 0.28) {
            const rp = THREE.MathUtils.clamp((u - 0.28) / 0.16, 0, 1);
            living.slamImpactRing.visible = rp < 0.98;
            living.slamImpactRing.scale.setScalar(0.5 + easeOut(rp) * 2.1);
            (living.slamImpactRing.material as THREE.MeshBasicMaterial).opacity = (1 - rp) * 0.9;
          }

          mcPose = u < 0.28 ? 'arms_crossed' : 'inspect';
          mcExpr = u < 0.28 ? 'proud' : 'shocked';

          wifePos = [1.14, 0, 0.25];
          wifeYaw = -Math.PI / 2;
          wifePose = 'punch';
          wifeExpr = 'focused';
        } else {
          living.divorceFolder.position.set(-0.26, 0.835, 0.25);
          living.divorceFolder.rotation.set(0, -0.14, 0);

          const walkU = smoother((u - 0.44) / 0.56);
          wifePos = [
            THREE.MathUtils.lerp(1.14, 1.92, walkU),
            0,
            THREE.MathUtils.lerp(0.25, -2.95, walkU),
          ];
          wifeYaw = Math.PI + 0.22;
          wifePose = 'walk';
          wifeExpr = 'focused';
          wifeWalk = animT * 5.8;

          mcPose = 'inspect';
          mcExpr = 'strained'; // Defeated tense glare — serious, never goofy!
          mcTilt = 0.16;
          mcLean = 0.08;
        }
        break;
      }
    }

    // Apply analog wall clock hands
    shell.clockSecondHand.rotation.z = clockAngle;
    shell.clockMinuteHand.rotation.z = clockMinAngle;
    shell.clockHourHand.rotation.z = clockMinAngle / 12 - 0.8;

    // Apply Director overrides for MC if edited in Director Panel
    const mcObjOv = overrides ? getObjectOverride(overrides, sceneId, 'scientist') : undefined;
    const mcCharOv = overrides ? getCharacterOverride(overrides, sceneId, 'scientist') : undefined;
    mcRig.group.position.set(
      mcPos[0] + (mcObjOv?.posDelta?.[0] ?? 0),
      mcPos[1] + (mcObjOv?.posDelta?.[1] ?? 0),
      mcPos[2] + (mcObjOv?.posDelta?.[2] ?? 0),
    );
    mcRig.group.rotation.y = mcObjOv?.rotYDelta ?? 0;
    mcRig.group.scale.setScalar(mcObjOv?.scaleMul ?? 1);

    // Lock ripple origin to MC's updated chest position on the very first frame after cuts
    if (rewindState.active) {
      _originVec.set(
        mcRig.group.position.x,
        mcRig.group.position.y + 1.16 * mcRig.group.scale.y,
        mcRig.group.position.z,
      );
      rewindState.rippleWorldOrigin.copy(_originVec);
      if (vfx.rippleRingOuter.visible) {
        vfx.rippleRingOuter.position.copy(_originVec);
        vfx.rippleRingOuter.lookAt(cameraPos);
      }
      if (vfx.rippleRingInner.visible) {
        vfx.rippleRingInner.position.copy(_originVec);
        vfx.rippleRingInner.lookAt(cameraPos);
      }
    }

    const isWorldFrozen = rewindState.active && rewindState.desaturate > 0.35;

    const exprOv = mcCharOv?.expressionOverride;
    const finalMcExpr = (
      exprOv && exprOv !== 'auto' ? exprOv : mcExpr
    ) as ScientistExpression;
    const finalMcPose = mcPose;

    mcRig.update(
      {
        expression: finalMcExpr,
        pose: finalMcPose,
        blink: computeBlink(animT, 0.3),
        hat: true,
        prop: 'none',
        walkPhase: mcWalk,
        headTilt: mcTilt,
        talkPulse: mcTalk,
        facingYaw: mcYaw,
        squashY: 1.0,
        torsoLean: mcLean,
        eyeLookX: mcEyeLookX,
        appearance: mcPreset,
      },
      cameraPos,
    );
    // MC Superpower Time ALWAYS breathes & stays sharp-serious (zero blush, never frozen!)
    mcRig.applyStickmanStyle(
      activeStyle,
      animT,
      dt,
      finalMcExpr,
      mcTalk > 0.25,
      computeBlink(animT, 0.3),
      0,
      {
        noBlush: true,
        naturalEyes: true,
        sharpSerious: true,
        breathing: true,
        frozen: false,
        eyeLookX: mcEyeLookX,
      },
    );

    // Update Wife (breathes organically in normal time, literally freezes dead-still during MC's B&W rewind!)
    if (wifeRig.group.visible) {
      wifeRig.group.position.set(wifePos[0], wifePos[1], wifePos[2]);
      const wifeBlink = !isWorldFrozen && computeBlink(animT, 1.4);
      wifeRig.update(
        {
          expression: wifeExpr,
          pose: wifePose,
          blink: wifeBlink,
          hat: false,
          prop: 'none',
          walkPhase: isWorldFrozen ? 0 : wifeWalk,
          headTilt: 0,
          talkPulse: isWorldFrozen ? 0 : wifeTalk,
          facingYaw: wifeYaw,
          squashY: 1.0,
          torsoLean: 0,
          appearance: wifePreset,
        },
        cameraPos,
      );
      wifeRig.applyStickmanStyle(
        activeStyle,
        animT,
        dt,
        wifeExpr,
        !isWorldFrozen && wifeTalk > 0.25,
        wifeBlink,
        1,
        {
          noBlush: true,
          naturalEyes: true,
          sharpSerious: true,
          wingedLashes: true,
          breathing: true,
          frozen: isWorldFrozen,
        },
      );
    }

    // Update Coworkers (zero blush + breathing in normal time, frozen in B&W rewind!)
    if (coworkerARig.group.visible) {
      coworkerARig.group.position.set(cwAPos[0], cwAPos[1], cwAPos[2]);
      const cwABlink = !isWorldFrozen && computeBlink(animT, 2.1);
      coworkerARig.update(
        {
          expression: cwAExpr,
          pose: cwAPose,
          blink: cwABlink,
          hat: false,
          prop: 'none',
          walkPhase: 0,
          headTilt: 0,
          talkPulse: 0,
          facingYaw: cwAYaw,
          squashY: 1.0,
          torsoLean: 0,
          appearance: COWORKER_A_APPEARANCE,
        },
        cameraPos,
      );
      coworkerARig.applyStickmanStyle(
        activeStyle,
        animT,
        dt,
        cwAExpr,
        false,
        cwABlink,
        2,
        {
          noBlush: true,
          naturalEyes: true,
          breathing: true,
          frozen: isWorldFrozen,
        },
      );
    }

    if (coworkerBRig.group.visible) {
      coworkerBRig.group.position.set(cwBPos[0], cwBPos[1], cwBPos[2]);
      const cwBBlink = !isWorldFrozen && computeBlink(animT, 0.9);
      coworkerBRig.update(
        {
          expression: cwBExpr,
          pose: cwBPose,
          blink: cwBBlink,
          hat: false,
          prop: 'none',
          walkPhase: 0,
          headTilt: 0,
          talkPulse: 0,
          facingYaw: cwBYaw,
          squashY: 1.0,
          torsoLean: 0,
          appearance: COWORKER_B_APPEARANCE,
        },
        cameraPos,
      );
      coworkerBRig.applyStickmanStyle(
        activeStyle,
        animT,
        dt,
        cwBExpr,
        false,
        cwBBlink,
        3,
        {
          noBlush: true,
          naturalEyes: true,
          breathing: true,
          frozen: isWorldFrozen,
        },
      );
    }
  }

  const _focusHead = new THREE.Vector3();
  const _focusChest = new THREE.Vector3();
  const _focusProp = new THREE.Vector3();

  const colliders: ClippingCollider[] = [
    {
      id: 'mc_superpower',
      label: 'MC Superpower Time',
      kind: 'character',
      object: mcRig.group,
      editableId: 'scientist',
      floorY: 0,
    },
    {
      id: 'wife',
      label: 'Wife',
      kind: 'character',
      object: wifeRig.group,
      editableId: 'sign',
      floorY: 0,
    },
    {
      id: 'coworker_a',
      label: 'Coworker A',
      kind: 'character',
      object: coworkerARig.group,
      floorY: 0,
    },
    {
      id: 'coworker_b',
      label: 'Coworker B',
      kind: 'character',
      object: coworkerBRig.group,
      floorY: 0,
    },
    {
      id: 'dining_set',
      label: 'Dining Table Set',
      kind: 'equipment',
      object: living.diningSetGroup,
      editableId: 'table',
      floorY: 0,
      useSubMeshes: true,
    },
    {
      id: 'bedroom_set',
      label: 'Bedroom Set',
      kind: 'equipment',
      object: bedroom.group,
      editableId: 'microscope',
      floorY: 0,
      useSubMeshes: true,
    },
    {
      id: 'kitchen_set',
      label: 'Kitchen Toaster Set',
      kind: 'equipment',
      object: kitchen.group,
      editableId: 'rack',
      floorY: 0,
      useSubMeshes: true,
    },
  ];

  vfx.group.userData.isNonSolid = true;
  vfx.group.userData.isVfx = true;

  return {
    root,
    scientist: mcRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    colliders,
    getActiveBoxesForScene: () => [],
    getFocusContext: (sceneId: number) => {
      const isWife = sceneId === 12;
      const targetRig = isWife ? wifeRig : mcRig;
      targetRig.getHeadWorldPosition(_focusHead);
      targetRig.getChestWorldPosition(_focusChest);
      if (living.divorceFolder.visible) {
        living.divorceFolder.getWorldPosition(_focusProp);
      } else {
        _focusProp.copy(_focusChest);
      }
      return {
        headPos: _focusHead,
        chestPos: _focusChest,
        propPos: _focusProp,
        subjectColliderId: isWife ? 'wife' : 'mc_superpower',
        subjectLabel: isWife ? 'Wife' : 'MC Superpower Time',
        subjectEditableId: isWife ? 'sign' : 'scientist',
        isPropInsert: false,
      };
    },
    getTimeRewindState: () => (rewindState.active ? rewindState : null),
    floorY: 0,
    petriUniforms,
    backdropUniforms,
    keyLight,
    hemiLight,
    rimLight,
    updateAtTime,
    dispose: () => {
      updateOutlineBoilState(0, 0);
      mcRig.dispose();
      wifeRig.dispose();
      coworkerARig.dispose();
      coworkerBRig.dispose();
      shell.disposables.forEach((d) => d.dispose());
      bedroom.disposables.forEach((d) => d.dispose());
      kitchen.disposables.forEach((d) => d.dispose());
      living.disposables.forEach((d) => d.dispose());
      vfx.disposables.forEach((d) => d.dispose());
      scene.remove(root);
    },
  };
}
