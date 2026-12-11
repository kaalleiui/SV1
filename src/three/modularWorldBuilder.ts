import * as THREE from 'three';
import {
  addInkOutline,
  createBackdropShader,
  createMirrorReflectiveShaderMaterial,
  createToonGradient,
  updateOutlineBoilState,
} from './shaders';
import { ScientistCardRig, ScientistDrawState } from './toonCast';
import type { CameraFocusContext } from './cameraMath';
import {
  buildPropMesh,
  BuiltProp,
  drawSignTextureToCanvas,
  makeContactShadowTexture,
  makeLightShaftTexture,
  makeSignTexture,
  makeTileTexture,
  makeWoodPlankTexture,
} from './modularProps';
import {
  Any2DCanvas,
  create2dCanvas,
  createCanvasTexture,
  get2dContext,
} from './canvasFactory';
import type { WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import type { LightPresetKey } from '../story/penicillinData';
import {
  DirectorOverrides,
  EditableObjectId,
  getCharacterOverride,
  getLightingOverride,
  getObjectOverride,
  isPlanBStylePreset,
  sanitizeStickmanStyleConfig,
} from '../story/directorStore';
import {
  mapLightMoodToPresetKey,
  PropAssetId,
  ShortProject,
  StudioSceneBeat,
} from '../story/studioTypes';
import { getCharacterPreset } from '../story/assetCatalog';
import { buildGymEp3Overlay, GymEp3Overlay } from './gymEp3Effects';

const MODULAR_LIGHT_MOODS: Record<
  LightPresetKey,
  {
    top: string;
    horizon: string;
    fog: string;
    keyColor: string;
    keyIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    rimColor: string;
    rimIntensity: number;
    shaftOpacity: number;
    shaftColor: string;
  }
> = {
  london_day: {
    top: '#244e8f',
    horizon: '#b8d7f0',
    fog: '#adc9e3',
    keyColor: '#ffe7bd',
    keyIntensity: 2.35,
    hemiSky: '#86bdf0',
    hemiGround: '#322b44',
    hemiIntensity: 0.6,
    rimColor: '#fde68a',
    rimIntensity: 2.2,
    shaftOpacity: 0.45,
    shaftColor: '#fff1c9',
  },
  vacation_golden: {
    top: '#4e3775',
    horizon: '#ffbe70',
    fog: '#dfa26b',
    keyColor: '#ffb15e',
    keyIntensity: 2.55,
    hemiSky: '#ebb082',
    hemiGround: '#2c2246',
    hemiIntensity: 0.56,
    rimColor: '#ff8e3c',
    rimIntensity: 2.8,
    shaftOpacity: 0.62,
    shaftColor: '#ffd080',
  },
  sep3_cool: {
    top: '#1e365c',
    horizon: '#7da5cc',
    fog: '#7297ba',
    keyColor: '#dbeafe',
    keyIntensity: 2.15,
    hemiSky: '#7ab2f0',
    hemiGround: '#252f46',
    hemiIntensity: 0.56,
    rimColor: '#34d399',
    rimIntensity: 3.1,
    shaftOpacity: 0.3,
    shaftColor: '#c7e3ff',
  },
  macro_dish: {
    top: '#0f1c33',
    horizon: '#234466',
    fog: '#1c354f',
    keyColor: '#e0f2fe',
    keyIntensity: 2.0,
    hemiSky: '#53b7d8',
    hemiGround: '#161f32',
    hemiIntensity: 0.52,
    rimColor: '#2dd4bf',
    rimIntensity: 3.8,
    shaftOpacity: 0.16,
    shaftColor: '#99f6e4',
  },
  eureka_spark: {
    top: '#222d54',
    horizon: '#6883b8',
    fog: '#4f6899',
    keyColor: '#fef08a',
    keyIntensity: 2.45,
    hemiSky: '#98ccf5',
    hemiGround: '#241f57',
    hemiIntensity: 0.55,
    rimColor: '#fbbf24',
    rimIntensity: 4.0,
    shaftOpacity: 0.4,
    shaftColor: '#fef08a',
  },
  basement_cool: {
    top: '#0c1d2b',
    horizon: '#1e4859',
    fog: '#153745',
    keyColor: '#99f6e4',
    keyIntensity: 2.1,
    hemiSky: '#3cc7b4',
    hemiGround: '#101a24',
    hemiIntensity: 0.52,
    rimColor: '#2dd4bf',
    rimIntensity: 3.6,
    shaftOpacity: 0.0,
    shaftColor: '#5eead4',
  },
  thermal_split: {
    top: '#2a224d',
    horizon: '#fb923c',
    fog: '#c47555',
    keyColor: '#ffd28a',
    keyIntensity: 2.35,
    hemiSky: '#93c5fd',
    hemiGround: '#452b23',
    hemiIntensity: 0.58,
    rimColor: '#38bdf8',
    rimIntensity: 3.4,
    shaftOpacity: 0.35,
    shaftColor: '#fde68a',
  },
  hero_penicillin: {
    top: '#1e274a',
    horizon: '#f5b867',
    fog: '#ba8c5d',
    keyColor: '#ffe09e',
    keyIntensity: 2.7,
    hemiSky: '#f5d27a',
    hemiGround: '#2b2042',
    hemiIntensity: 0.62,
    rimColor: '#fbbf24',
    rimIntensity: 4.2,
    shaftOpacity: 0.6,
    shaftColor: '#ffe599',
  },
};

export function buildModularWorld(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  project: ShortProject,
): WorldHandles {
  const root = new THREE.Group();
  scene.add(root);

  const isGymEp3 = project.id === 'cerita-gym-ep-3';
  const rigVersion = project.rigVersion ?? 'v2';
  const toonGrad = createToonGradient([115, 190, 255]);
  const contactTex = makeContactShadowTexture();
  const shaftTex = makeLightShaftTexture();
  const woodTex = makeWoodPlankTexture('#a86b3e', '#9c6036');
  const tileTex = makeTileTexture(
    isGymEp3 ? '#2c313b' : project.stageTheme === 'gym' ? '#5c6472' : project.palette.floor,
    isGymEp3 ? '#363c48' : project.stageTheme === 'gym' ? '#67707e' : '#cbd5e1',
    isGymEp3 ? '#1e222a' : project.stageTheme === 'gym' ? '#404754' : '#607385',
  );
  const signBg = project.stageTheme === 'gym' ? '#1e2430' : '#f8fafc';
  const signFg = project.stageTheme === 'gym' ? '#f8fafc' : '#1e293b';
  const signAccent = project.palette.accent || '#10b981';
  const signTex = makeSignTexture(
    project.signTitle || project.title.toUpperCase(),
    project.signSubtitle || project.language.toUpperCase(),
    signBg,
    signFg,
    signAccent,
  );
  const updateSignText = (title: string, subtitle: string) => {
    const img = signTex.image as Any2DCanvas | undefined;
    if (!img) return;
    drawSignTextureToCanvas(img, title, subtitle, signBg, signFg, signAccent);
    signTex.needsUpdate = true;
  };

  const disposables: { dispose: () => void }[] = [
    toonGrad,
    contactTex,
    shaftTex,
    woodTex,
    tileTex,
    signTex,
  ];

  const toon = (color: number | string, opts: Partial<THREE.MeshToonMaterialParameters> = {}) => {
    const mat = new THREE.MeshToonMaterial({
      color,
      gradientMap: toonGrad,
      ...opts,
    });
    disposables.push(mat);
    return mat;
  };

  const addContactShadow = (parent: THREE.Object3D, w: number, d: number, y = 0.005, opacity = 0.6) => {
    const mat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    disposables.push(mat);
    const geom = new THREE.PlaneGeometry(w, d);
    geom.rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh(geom, mat);
    disc.position.y = y;
    parent.add(disc);
    return disc;
  };

  // Sky / Horizon Backdrop
  const { material: backdropMat, uniforms: backdropUniforms } = createBackdropShader(
    project.palette.skyTop,
    project.palette.skyHorizon,
  );
  disposables.push(backdropMat);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(68, 24, 16), backdropMat);
  root.add(skyDome);

  // Layered Lighting
  const hemiLight = new THREE.HemisphereLight(0x86bdf0, 0x322b44, 0.58);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffe7bd, 2.35);
  keyLight.position.set(3.8, 6.8, 4.6);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.035;
  }
  scene.add(keyLight);

  const rimLight = new THREE.PointLight(project.palette.accent || '#34d399', 2.8, 8);
  rimLight.position.set(0.15, 1.85, -0.75);
  scene.add(rimLight);

  // Volumetric Sunbeam Shafts
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex,
    color: 0xfff1c9,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(shaftMat);
  const shaftGroup = new THREE.Group();
  const shaft1 = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 3.6), shaftMat);
  shaft1.position.set(0, 1.95, -0.85);
  shaft1.rotation.x = 0.68;
  shaftGroup.add(shaft1);
  root.add(shaftGroup);

  // Build Stage Theme Geometry
  const theme = project.stageTheme;
  const stageSurfaceGroup = new THREE.Group();
  root.add(stageSurfaceGroup);

  let propSurfaceY = 0.95;
  let oceanMesh: THREE.Mesh | null = null;
  let corridorLight: THREE.PointLight | null = null;
  let lightningGroup: THREE.Group | null = null;
  let shockHaloMesh: THREE.Mesh | null = null;
  let outdoorCityGroup: THREE.Group | null = null;
  let cityHallGroup: THREE.Group | null = null;
  let cityHallFillerGroup: THREE.Group | null = null;
  let starFieldGroup: THREE.Group | null = null;
  let cctvPoleGroup: THREE.Group | null = null;
  let cctvPoleHead: THREE.Group | null = null;
  let cctvPoleRecDot: THREE.Mesh | null = null;
  let livingRoomGroup: THREE.Group | null = null;
  let earthSpaceGroup: THREE.Group | null = null;
  let earthGlobeGroup: THREE.Group | null = null;
  let earthPulseRingA: THREE.Mesh | null = null;
  let earthPulseRingB: THREE.Mesh | null = null;
  let earthSatPivotA: THREE.Group | null = null;
  let earthSatPivotB: THREE.Group | null = null;
  let updateLivingRoomTv: ((t: number) => void) | null = null;
  const livingRoomViewers: {
    rig: ScientistCardRig;
    appearance: ReturnType<typeof getCharacterPreset>;
    facingYaw: number;
    phaseOffset: number;
  }[] = [];
  const ambientAnimatedProps: BuiltProp[] = [];
  const bgMachineColliders: ClippingCollider[] = [];
  const bgExtraRigs: {
    rig: ScientistCardRig;
    pose: ScientistDrawState['pose'];
    expression: ScientistDrawState['expression'];
    heldProp: ScientistDrawState['prop'];
    facingYaw: number;
    phaseOffset: number;
    appearance: ReturnType<typeof getCharacterPreset>;
    basePos: [number, number, number];
    standOffPos?: [number, number, number];
    patrol?: (t: number) => { pos: [number, number, number]; yaw: number; walkPhase: number };
    featuredOnTarget?: StudioSceneBeat['cameraTarget'];
  }[] = [];

  if (theme === 'science_lab' || theme === 'cozy_desk') {
    const floorMat = toon('#ffffff', { map: theme === 'cozy_desk' ? woodTex : tileTex });
    const floorMain = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.22, 6.4), floorMat);
    floorMain.position.set(0, -0.11, -0.15);
    floorMain.receiveShadow = true;
    root.add(floorMain);

    const wallMat = toon(project.palette.wall || (theme === 'cozy_desk' ? '#efe3d1' : '#d7e1eb'));
    const backWallL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.2, 0.25), wallMat);
    backWallL.position.set(-2.9, 2.6, -2.5);
    backWallL.receiveShadow = true;
    const backWallR = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.2, 0.25), wallMat);
    backWallR.position.set(2.9, 2.6, -2.5);
    backWallR.receiveShadow = true;
    const backWallB = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 0.25), wallMat);
    backWallB.position.set(0, 0.6, -2.5);
    backWallB.receiveShadow = true;
    const backWallT = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.25), wallMat);
    backWallT.position.set(0, 4.45, -2.5);
    backWallT.receiveShadow = true;

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.2, 7.6), wallMat);
    sideL.position.set(-4.35, 2.6, 1.1);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.2, 7.6), wallMat);
    sideR.position.set(4.35, 2.6, 1.1);
    root.add(backWallL, backWallR, backWallB, backWallT, sideL, sideR);

    // Desk / Workbench
    const frameMat = toon('#3b2820');
    const topMat = toon('#ffffff', { map: woodTex });
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.06), topMat);
    benchTop.position.set(0.18, 0.88, 0.05);
    benchTop.castShadow = true;
    benchTop.receiveShadow = true;
    addInkOutline(benchTop, 1.02);
    stageSurfaceGroup.add(benchTop);

    for (const lx of [-1.25, 1.6]) {
      for (const lz of [-0.38, 0.48]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.12), frameMat);
        leg.position.set(lx, 0.44, lz);
        leg.castShadow = true;
        addInkOutline(leg, 1.05);
        stageSurfaceGroup.add(leg);
      }
    }

    if (theme === 'cozy_desk') {
      // Cozy shelf & warm desk lamp glow sphere
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.36), frameMat);
      shelf.position.set(2.2, 2.3, -2.2);
      shelf.castShadow = true;
      addInkOutline(shelf, 1.04);
      root.add(shelf);
    }
    propSurfaceY = 0.95;
  } else if (theme === 'city_street') {
    // Rotated Z-Axis Grand Urban Avenue, Green Park Courtyard (with Fountain), Bakery Pavement, and City Hall Plaza
    outdoorCityGroup = new THREE.Group();
    root.add(outdoorCityGroup);

    // Massive dark asphalt urban ground base so zero blue void ever appears from any angle
    const roadBase = new THREE.Mesh(new THREE.BoxGeometry(58, 0.24, 68), toon('#262c3a'));
    roadBase.position.set(0, -0.12, -10);
    roadBase.receiveShadow = true;
    outdoorCityGroup.add(roadBase);

    // Main Z-Axis Avenue Dashed Center Divider (runs straight down -Z toward skyline!)
    const dashMat = toon('#facc15');
    for (let dz = 13.0; dz >= -34.0; dz -= 2.8) {
      if (dz > -1.3 && dz < 1.9) continue; // skip front crosswalk
      if (dz > -15.6 && dz < -9.4) continue; // skip 4-way intersection & north crosswalk
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.016, 1.35), dashMat);
      dash.position.set(0, 0.008, dz);
      outdoorCityGroup.add(dash);
    }
    // Cross-Street Yellow Dashed Lines along X at z = -13.2
    for (let dx = -22.0; dx <= 22.0; dx += 2.8) {
      if (Math.abs(dx) < 4.6) continue;
      const crossDash = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.016, 0.15), dashMat);
      crossDash.position.set(dx, 0.008, -13.2);
      outdoorCityGroup.add(crossDash);
    }

    // Crisp Pedestrian Zebra Crosswalks (Front Intersection z = +0.4 & North Intersection z = -10.3)
    const stripeMat = toon('#e2e8f0');
    for (const cwZ of [0.4, -10.3]) {
      for (let cx = -1.92; cx <= 1.93; cx += 0.64) {
        const cw = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.016, 1.42), stripeMat);
        cw.position.set(cx, 0.008, cwZ);
        cw.receiveShadow = true;
        outdoorCityGroup.add(cw);
      }
    }
    // East-West Crosswalks across the cross avenue
    for (const cwX of [-3.6, 3.6]) {
      for (let cz = -14.7; cz <= -11.6; cz += 0.64) {
        const cw = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.016, 0.34), stripeMat);
        cw.position.set(cwX, 0.008, cz);
        cw.receiveShadow = true;
        outdoorCityGroup.add(cw);
      }
    }

    // Raised Sidewalk Pavements + Stone Curbs flanking Left (x < -2.4) & Right (x > +2.4)
    const sidewalkMat = toon('#64748b');
    const sidewalkTileMat = toon('#738298');
    const curbMat = toon('#94a3b8');

    const addSidewalkBlock = (sx: number, sz: number, sw: number, sd: number, curbSide: 'right' | 'left') => {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.08, sd), sidewalkMat);
      slab.position.set(sx, 0.0, sz);
      slab.receiveShadow = true;
      addInkOutline(slab, 1.003);
      outdoorCityGroup!.add(slab);

      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, sd), curbMat);
      curb.position.set(curbSide === 'right' ? sx + sw / 2 - 0.09 : sx - sw / 2 + 0.09, 0.005, sz);
      curb.receiveShadow = true;
      outdoorCityGroup!.add(curb);
    };

    // Foreground Left & Right Sidewalks (z: -11.2 .. +14.0)
    addSidewalkBlock(-4.2, 1.4, 3.6, 25.2, 'right');
    addSidewalkBlock(4.2, 1.4, 3.6, 25.2, 'left');
    // North Left & Right Sidewalks across cross street (z: -36.0 .. -15.2)
    addSidewalkBlock(-4.2, -25.6, 3.6, 20.8, 'right');
    addSidewalkBlock(4.2, -25.6, 3.6, 20.8, 'left');
    // Sidewalk apron pavers extending deep under side blocks
    const apronL = new THREE.Mesh(new THREE.BoxGeometry(12, 0.06, 22), sidewalkTileMat);
    apronL.position.set(-10.0, 0.0, -26.0);
    const apronR = new THREE.Mesh(new THREE.BoxGeometry(12, 0.06, 26), sidewalkTileMat);
    apronR.position.set(10.0, 0.0, -2.0);
    apronL.receiveShadow = true;
    apronR.receiveShadow = true;
    outdoorCityGroup.add(apronL, apronR);

    // ========================
    // CITY AREA 1: GREEN CITY PARK COURTYARD ("Taman Kota") at Left Block (x: -14.2 .. -5.8, z: -11.2 .. -3.2)
    // Stone Fountain sits right in the heart of the Park, far away from roadside traffic!
    // ========================
    const grassMat = toon('#2f855a');
    const cobbleMat = toon('#94a3b8');
    const stoneWallMat = toon('#64748b');
    const trunkMat = toon('#6b4423');
    const leafMatA = toon('#22c55e');
    const leafMatB = toon('#16a34a');

    const parkLawn = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.07, 8.2), grassMat);
    parkLawn.position.set(-10.2, 0.0, -7.2);
    parkLawn.receiveShadow = true;
    addInkOutline(parkLawn, 1.004);
    outdoorCityGroup.add(parkLawn);

    // Circular cobblestone fountain plaza + connecting stone walkway to Left Sidewalk
    const parkPlazaRing = new THREE.Mesh(new THREE.CylinderGeometry(3.35, 3.42, 0.04, 28), cobbleMat);
    parkPlazaRing.position.set(-9.6, 0.025, -7.1);
    parkPlazaRing.receiveShadow = true;
    addInkOutline(parkPlazaRing, 1.005);
    const parkEntryPath = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.036, 2.2), cobbleMat);
    parkEntryPath.position.set(-6.9, 0.024, -7.1);
    parkEntryPath.receiveShadow = true;
    outdoorCityGroup.add(parkPlazaRing, parkEntryPath);

    // Low decorative park border hedges/walls along street side (leaving central 2.2m archway open!)
    for (const [hx, hz, hw, hd] of [
      [-6.05, -4.35, 0.36, 2.3],
      [-6.05, -9.85, 0.36, 2.3],
      [-10.1, -3.25, 8.4, 0.36],
      [-10.1, -11.05, 8.4, 0.36],
    ] as [number, number, number, number][]) {
      const curbWall = new THREE.Mesh(new THREE.BoxGeometry(hw, 0.24, hd), stoneWallMat);
      curbWall.position.set(hx, 0.14, hz);
      curbWall.castShadow = true;
      addInkOutline(curbWall, 1.03);
      const hedge = new THREE.Mesh(new THREE.BoxGeometry(hw * 0.86, 0.32, hd * 0.92), leafMatB);
      hedge.position.set(hx, 0.4, hz);
      hedge.castShadow = true;
      addInkOutline(hedge, 1.03);
      outdoorCityGroup.add(curbWall, hedge);
    }

    // Lush 3-part Procedural City Trees (3.6m–4.2m architectural scale)
    const addCityTree = (tx: number, tz: number, s = 1.0) => {
      const tg = new THREE.Group();
      tg.position.set(tx, 0.04, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.2 * s, 1.55 * s, 10), trunkMat);
      trunk.position.y = 0.77 * s;
      trunk.castShadow = true;
      addInkOutline(trunk, 1.04);
      const c1 = new THREE.Mesh(new THREE.SphereGeometry(0.95 * s, 14, 12), leafMatA);
      c1.position.set(0, 2.15 * s, 0);
      c1.castShadow = true;
      addInkOutline(c1, 1.03);
      const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.68 * s, 12, 10), leafMatB);
      c2.position.set(-0.48 * s, 1.88 * s, 0.24 * s);
      c2.castShadow = true;
      addInkOutline(c2, 1.03);
      const c3 = new THREE.Mesh(new THREE.SphereGeometry(0.64 * s, 12, 10), leafMatA);
      c3.position.set(0.46 * s, 1.94 * s, -0.2 * s);
      c3.castShadow = true;
      addInkOutline(c3, 1.03);
      tg.add(trunk, c1, c2, c3);
      outdoorCityGroup!.add(tg);
    };

    // Park Corner Trees + Sidewalk Planter Trees (well clear of pedestrian lanes!)
    addCityTree(-7.1, -4.35, 1.05);
    addCityTree(-12.2, -4.45, 1.15);
    addCityTree(-7.1, -9.85, 1.0);
    addCityTree(-12.3, -9.85, 1.12);
    addCityTree(-2.78, 2.4, 0.9);
    addCityTree(2.78, 2.4, 0.9);
    addCityTree(-2.78, -17.2, 0.95);
    addCityTree(2.78, -17.2, 0.95);

    // Extra Park Benches facing the Fountain Plaza (away from paths)
    for (const [bx, bz, ry] of [
      [-12.15, -7.1, Math.PI / 2],
      [-9.6, -4.3, Math.PI],
    ] as [number, number, number][]) {
      const pb = buildPropMesh('city_bench_planter', toonGrad);
      disposables.push(...pb.disposables);
      pb.group.position.set(bx, 0.04, bz);
      pb.group.rotation.y = ry;
      outdoorCityGroup.add(pb.group);
    }

    // ========================
    // CITY AREA 2: BAKERY / CAFE PAVEMENT TERRACE (Right Sidewalk x: +4.6..+6.4, z: -4.8..-1.0)
    // ========================
    const cafePaving = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.03, 4.2), toon('#d6a87c'));
    cafePaving.position.set(5.25, 0.035, -2.9);
    cafePaving.receiveShadow = true;
    addInkOutline(cafePaving, 1.01);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 3.6), toon('#dc2626'));
    awning.position.set(5.85, 2.38, -2.9);
    awning.rotation.z = 0.28;
    awning.castShadow = true;
    addInkOutline(awning, 1.02);
    const awningTrim = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.06, 3.62), toon('#fef3c7'));
    awningTrim.position.set(5.82, 2.26, -2.9);
    awningTrim.rotation.z = 0.28;
    // Outdoor bistro table + umbrella (completely clear of pedestrian lane x = +3.35..+3.85!)
    const bistroLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.16, 0.68, 10), toon('#1e293b'));
    bistroLeg.position.set(5.35, 0.38, -1.65);
    const bistroTop = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.045, 16), toon('#fef3c7'));
    bistroTop.position.set(5.35, 0.72, -1.65);
    addInkOutline(bistroTop, 1.04);
    const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.45, 8), toon('#334155'));
    umbPole.position.set(5.35, 1.45, -1.65);
    const umbCone = new THREE.Mesh(new THREE.ConeGeometry(0.76, 0.34, 8), toon('#f59e0b'));
    umbCone.position.set(5.35, 2.18, -1.65);
    addInkOutline(umbCone, 1.03);
    outdoorCityGroup.add(cafePaving, awning, awningTrim, bistroLeg, bistroTop, umbPole, umbCone);

    // ========================
    // CITY AREA 3: CITY HALL / BALAI KOTA CIVIC PLAZA (ONLY visible during bg_mayor scene!)
    // ========================
    cityHallGroup = new THREE.Group();
    cityHallGroup.visible = false;
    outdoorCityGroup.add(cityHallGroup);

    cityHallFillerGroup = new THREE.Group();
    cityHallFillerGroup.visible = true;
    outdoorCityGroup.add(cityHallFillerGroup);

    const civicTerrace = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 5.2), toon('#cbd5e1'));
    civicTerrace.position.set(6.7, 0.04, -8.2);
    civicTerrace.receiveShadow = true;
    addInkOutline(civicTerrace, 1.01);
    const civicStep = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.16, 4.4), toon('#e2e8f0'));
    civicStep.position.set(7.4, 0.12, -8.2);
    civicStep.receiveShadow = true;
    addInkOutline(civicStep, 1.015);
    cityHallGroup.add(civicTerrace, civicStep);
    for (const cz of [-9.7, -8.7, -7.7, -6.7]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 3.6, 12), toon('#f8fafc'));
      col.position.set(6.45, 1.98, cz);
      col.castShadow = true;
      addInkOutline(col, 1.03);
      cityHallGroup.add(col);
    }
    const portico = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.55, 4.5), toon('#e2e8f0'));
    portico.position.set(7.2, 3.95, -8.2);
    portico.castShadow = true;
    addInkOutline(portico, 1.02);
    const balaiSignTex = makeSignTexture('BALAI KOTA', 'PUSAT PEMERINTAHAN', '#1e293b', '#fde047', '#f59e0b');
    disposables.push(balaiSignTex);
    const balaiSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.62),
      new THREE.MeshBasicMaterial({ map: balaiSignTex }),
    );
    balaiSign.rotation.y = -Math.PI / 2;
    balaiSign.position.set(5.98, 3.95, -8.2);
    disposables.push(balaiSign.material as THREE.Material);
    cityHallGroup.add(portico, balaiSign);

    // ========================
    // ARCHITECTURALLY SCALED MULTI-STORY URBAN BUILDINGS FLANKING LEFT & RIGHT OF Z-AXIS AVENUE
    // ========================
    const bColors = ['#3b465c', '#334155', '#475569', '#2b364a', '#433856', '#3d4963'];
    const winWarmMat = new THREE.MeshBasicMaterial({ color: '#fde68a' });
    const winCoolMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
    disposables.push(winWarmMat, winCoolMat);

    const addCityBuilding = (
      bx: number,
      bz: number,
      bw: number,
      bh: number,
      bd: number,
      ci: number,
      windowSide: 'front' | 'right' | 'left' | 'none' = 'front',
      parentGroup: THREE.Group = outdoorCityGroup!,
    ) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), toon(bColors[ci % bColors.length]));
      mesh.position.set(bx, bh / 2, bz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      addInkOutline(mesh, 1.008);
      parentGroup.add(mesh);

      // Rooftop cornice lip for crisp architectural silhouette
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.24, 0.28, bd + 0.24), toon('#1e293b'));
      cornice.position.set(bx, bh + 0.08, bz);
      addInkOutline(cornice, 1.015);
      parentGroup.add(cornice);

      if (windowSide === 'none') return;
      const floors = Math.floor((bh - 2.6) / 1.45);
      const spanAxis = windowSide === 'front' ? bw : bd;
      const cols = Math.max(2, Math.floor((spanAxis - 1.0) / 1.25));
      for (let r = 0; r < floors; r++) {
        for (let c = 0; c < cols; c++) {
          const offset = (c - (cols - 1) * 0.5) * 1.18;
          const lit = (ci + r + c) % 3 !== 0;
          const win = new THREE.Mesh(
            new THREE.PlaneGeometry(0.56, 0.78),
            lit ? (r % 2 === 0 ? winWarmMat : winCoolMat) : toon('#1e293b'),
          );
          const wy = 2.85 + r * 1.45;
          if (windowSide === 'front') {
            win.position.set(bx + offset, wy, bz + bd / 2 + 0.03);
          } else if (windowSide === 'right') {
            win.rotation.y = Math.PI / 2;
            win.position.set(bx + bw / 2 + 0.03, wy, bz + offset);
          } else {
            win.rotation.y = -Math.PI / 2;
            win.position.set(bx - bw / 2 - 0.03, wy, bz + offset);
          }
          parentGroup.add(win);
        }
      }

      // Ground-floor storefront display glass + recessed door (scaled to 2.2m above 1.45m characters!)
      const shopWin = new THREE.Mesh(
        new THREE.PlaneGeometry(spanAxis * 0.58, 1.55),
        new THREE.MeshBasicMaterial({ color: ci % 2 === 0 ? '#bae6fd' : '#fde68a' }),
      );
      disposables.push(shopWin.material as THREE.Material);
      if (windowSide === 'front') {
        shopWin.position.set(bx, 1.15, bz + bd / 2 + 0.03);
      } else if (windowSide === 'right') {
        shopWin.rotation.y = Math.PI / 2;
        shopWin.position.set(bx + bw / 2 + 0.03, 1.15, bz);
      } else {
        shopWin.rotation.y = -Math.PI / 2;
        shopWin.position.set(bx - bw / 2 - 0.03, 1.15, bz);
      }
      parentGroup.add(shopWin);
    };

    // Left Avenue Buildings (foreground z=+9.2, 2-story corner building at z=+2.8 with rooftop CCTV ledge, park backdrop, north block)
    addCityBuilding(-8.9, 9.2, 5.2, 12.2, 5.4, 0, 'right');
    addCityBuilding(-8.9, 2.8, 5.2, 4.4, 5.4, 1, 'right'); // 2-story corner shop with walkable concrete rooftop parapet
    addCityBuilding(-16.8, -4.5, 4.4, 14.5, 5.4, 2, 'right'); // frames behind green park!
    addCityBuilding(-16.8, -10.5, 4.4, 12.8, 5.4, 3, 'right');
    addCityBuilding(-8.9, -18.5, 5.2, 14.2, 5.4, 4, 'right');
    addCityBuilding(-8.9, -24.8, 5.2, 15.8, 5.4, 5, 'right');
    addCityBuilding(-8.9, -31.2, 5.2, 13.0, 5.4, 1, 'right');

    // Concrete rooftop parapet wall & HVAC unit on top of Left 2-Story Corner Building (-8.9, 2.8, h=4.4)
    const roofParapetE = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 5.4), toon('#475569'));
    roofParapetE.position.set(-6.34, 4.65, 2.8);
    roofParapetE.castShadow = true;
    roofParapetE.receiveShadow = true;
    addInkOutline(roofParapetE, 1.015);
    const roofParapetN = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.42, 0.24), toon('#475569'));
    roofParapetN.position.set(-8.9, 4.65, 0.14);
    addInkOutline(roofParapetN, 1.015);
    const roofAcUnit = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.68, 0.72), toon('#64748b'));
    roofAcUnit.position.set(-7.65, 4.78, 1.15);
    roofAcUnit.castShadow = true;
    addInkOutline(roofAcUnit, 1.02);
    outdoorCityGroup.add(roofParapetE, roofParapetN, roofAcUnit);

    // Right Avenue Buildings (foreground z=+9..+3, Bakery at z=-2.9, City Hall OR Filler Building at z=-8.2, north block z=-18..-32)
    addCityBuilding(8.9, 9.2, 5.2, 12.8, 5.4, 2, 'left');
    addCityBuilding(8.9, 2.8, 5.2, 11.8, 5.4, 3, 'left');
    addCityBuilding(8.9, -2.9, 5.2, 10.6, 5.2, 4, 'left'); // Bakery Building
    addCityBuilding(10.6, -8.2, 5.2, 13.4, 5.6, 0, 'left', cityHallGroup); // City Hall Main Tower (ONLY in Mayor scene!)
    addCityBuilding(8.9, -8.2, 5.2, 13.4, 5.4, 0, 'left', cityHallFillerGroup); // Normal urban block in all other scenes!
    addCityBuilding(8.9, -18.5, 5.2, 15.0, 5.4, 5, 'left');
    addCityBuilding(8.9, -24.8, 5.2, 13.6, 5.4, 1, 'left');
    addCityBuilding(8.9, -31.2, 5.2, 16.4, 5.4, 2, 'left');

    // Far Skyline Horizon Towers flanking the distant end of the boulevard (z = -39, leaving avenue corridor open!)
    addCityBuilding(-14.0, -37.5, 6.0, 19.0, 5.0, 3, 'front');
    addCityBuilding(-6.2, -39.5, 5.2, 22.0, 5.0, 4, 'front');
    addCityBuilding(6.2, -39.5, 5.2, 20.5, 5.0, 5, 'front');
    addCityBuilding(14.0, -37.5, 6.0, 18.0, 5.0, 0, 'front');

    // Properly Scaled 3.4m City Streetlamps flanking BOTH curbs + Park Plaza
    for (const [lx, lz] of [
      [-2.68, 4.6],
      [2.68, 4.6],
      [-2.68, -2.0],
      [2.68, -2.0],
      [-2.68, -8.5],
      [2.68, -8.5],
      [-2.68, -16.8],
      [2.68, -16.8],
      [-6.35, -5.5],
      [-6.35, -8.7],
    ]) {
      const lamp = buildPropMesh('streetlamp', toonGrad);
      disposables.push(...lamp.disposables);
      lamp.group.position.set(lx, 0.04, lz);
      outdoorCityGroup.add(lamp.group);
    }

    // Charred, blown-open, smoking City Shock Control Box beside Left Sidewalk alley wall
    const shockControlBox = buildPropMesh('shock_control_box', toonGrad);
    disposables.push(...shockControlBox.disposables);
    shockControlBox.group.position.set(-5.55, 0.04, -1.85);
    shockControlBox.group.rotation.y = 0.72;
    outdoorCityGroup.add(shockControlBox.group);
    ambientAnimatedProps.push(shockControlBox);

    // Rooftop Building-Edge CCTV Assembly (bolted to Left Corner Building parapet wall at y=4.82, completely clear of trees!)
    cctvPoleGroup = new THREE.Group();
    cctvPoleGroup.visible = false;
    const cctvPoleMat = toon('#1e293b');
    const cctvBodyMat = toon('#e2e8f0');
    const cctvLensMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const cctvRecMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.2, 0.2) });
    disposables.push(cctvLensMat, cctvRecMat);

    const mountFlange = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.22), cctvPoleMat);
    mountFlange.position.set(-6.22, 4.78, 1.86);
    addInkOutline(mountFlange, 1.04);
    const pBracket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.055), cctvPoleMat);
    pBracket.position.set(-6.08, 4.82, 1.86);
    addInkOutline(pBracket, 1.04);
    const pRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.14, 10), cctvPoleMat);
    pRiser.position.set(-5.96, 4.76, 1.86);

    cctvPoleHead = new THREE.Group();
    cctvPoleHead.position.set(-5.96, 4.84, 1.86);
    cctvPoleHead.rotation.order = 'YXZ';
    // Aim diagonally down-right from building rooftop straight onto Bima's back along -Z
    cctvPoleHead.rotation.set(-0.52, -0.84, 0);
    const chBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.15, 0.32), cctvBodyMat);
    chBox.castShadow = true;
    addInkOutline(chBox, 1.04);
    const chHood = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.36), cctvPoleMat);
    chHood.position.set(0, 0.088, -0.02);
    const chLens = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.06, 14), cctvLensMat);
    chLens.rotation.x = Math.PI / 2;
    chLens.position.set(0, 0, -0.18);
    cctvPoleRecDot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), cctvRecMat);
    cctvPoleRecDot.position.set(0.075, 0.048, 0.13);
    cctvPoleHead.add(chBox, chHood, chLens, cctvPoleRecDot);
    cctvPoleGroup.add(mountFlange, pBracket, pRiser, cctvPoleHead);
    outdoorCityGroup.add(cctvPoleGroup);

    // Twilight / Night Starry Sky Field above the City Skyline (Scene 1 & sky-gaze scenes)
    starFieldGroup = new THREE.Group();
    const starCount = 260;
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const cWhite = new THREE.Color('#f8fafc');
    const cBlue = new THREE.Color('#bae6fd');
    const cGold = new THREE.Color('#fef08a');
    for (let i = 0; i < starCount; i++) {
      // Deterministic golden-ratio spiral scatter across upper sky dome facing camera (-Z)
      const h1 = ((Math.sin(i * 12.9898 + 1.23) * 43758.5453) % 1 + 1) % 1;
      const h2 = ((Math.sin(i * 78.233 + 4.56) * 28461.1234) % 1 + 1) % 1;
      const h3 = ((Math.sin(i * 45.164 + 7.89) * 19384.6789) % 1 + 1) % 1;
      starPos[i * 3] = (h1 - 0.5) * 68;
      starPos[i * 3 + 1] = 8.5 + h2 * 26.0;
      starPos[i * 3 + 2] = -52.0 + h3 * 48.0;
      const picked = i % 5 === 0 ? cGold : i % 3 === 0 ? cBlue : cWhite;
      starCol[i * 3] = picked.r;
      starCol[i * 3 + 1] = picked.g;
      starCol[i * 3 + 2] = picked.b;
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeom.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.34,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.94,
      fog: false,
    });
    disposables.push(starGeom, starMat);
    const starPoints = new THREE.Points(starGeom, starMat);
    starFieldGroup.add(starPoints);

    // Extra twinkling diamond hero stars in the upper central boulevard sky
    const diamondStarMat = new THREE.MeshBasicMaterial({ color: '#fef9c3', fog: false });
    disposables.push(diamondStarMat);
    for (const [sx, sy, sz, sc] of [
      [-6.8, 13.8, -36.0, 0.22],
      [-2.1, 15.6, -38.0, 0.26],
      [2.8, 14.4, -37.0, 0.24],
      [7.4, 12.9, -35.0, 0.2],
      [-4.4, 11.2, -31.0, 0.18],
      [4.9, 11.8, -32.0, 0.19],
      [0.2, 16.9, -39.0, 0.28],
    ]) {
      const ds = new THREE.Mesh(new THREE.OctahedronGeometry(sc, 0), diamondStarMat);
      ds.position.set(sx, sy, sz);
      starFieldGroup.add(ds);
    }
    outdoorCityGroup.add(starFieldGroup);

    // Electric Lightning Bolt & Shock Halo (shown dynamically on beatEffect === 'lightning' | 'shock')
    const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 0.35) });
    const shockMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.35, 1.7, 2.2),
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    disposables.push(boltMat, shockMat);

    lightningGroup = new THREE.Group();
    const seg1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.09), boltMat);
    seg1.position.set(0.22, 3.05, 0.05);
    seg1.rotation.z = 0.24;
    const seg2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 0.09), boltMat);
    seg2.position.set(-0.08, 2.05, 0.05);
    seg2.rotation.z = -0.32;
    const seg3 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.95, 4), boltMat);
    seg3.position.set(0.06, 1.28, 0.05);
    seg3.rotation.z = 2.95;
    lightningGroup.add(seg1, seg2, seg3);
    lightningGroup.visible = false;
    outdoorCityGroup.add(lightningGroup);

    shockHaloMesh = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.038, 8, 24), shockMat);
    shockHaloMesh.rotation.x = Math.PI / 2;
    shockHaloMesh.position.set(0, 1.08, 0);
    shockHaloMesh.visible = false;
    outdoorCityGroup.add(shockHaloMesh);

    // Deterministic Sinusoidal Pacing / Wandering Solver (zero moonwalking, zero prop clipping!)
    const makeSinusoidalLanePatrol = (
      xCenter: number,
      yFloor: number,
      zStart: number,
      zEnd: number,
      omega: number,
      phase: number,
      latWeaveAmp = 0.16,
    ) => {
      const zMid = (zStart + zEnd) * 0.5;
      const zHalf = (zEnd - zStart) * 0.5;
      const evalAt = (tt: number): [number, number, number] => {
        const th = tt * omega + phase;
        // Smooth rounded-turn pacing (constant speed in middle, natural gentle U-turn pause at ends)
        const s = Math.tanh(2.8 * Math.sin(th)) / Math.tanh(2.8);
        const pz = zMid + s * zHalf;
        const px = xCenter + Math.sin(th * 2.0 + phase * 0.5) * latWeaveAmp;
        return [px, yFloor, pz];
      };
      return (tt: number) => {
        const pos = evalAt(tt);
        const prev = evalAt(tt - 0.06);
        const next = evalAt(tt + 0.06);
        const dx = next[0] - prev[0];
        const dz = next[2] - prev[2];
        const yaw = dx * dx + dz * dz > 1e-5 ? Math.atan2(dx, dz) : 0;
        // Closed-form arc distance matched to exact travel distance along Z + weave so feet never slide!
        const th = tt * omega + phase;
        const halfCycles = Math.floor((th + Math.PI * 0.5) / Math.PI);
        const rem = th + Math.PI * 0.5 - halfCycles * Math.PI; // [0..PI]
        const distInHalf = ((1 - Math.cos(rem)) * 0.5) * Math.abs(zEnd - zStart);
        const totalDist = halfCycles * Math.abs(zEnd - zStart) + distInHalf;
        return { pos, yaw, walkPhase: totalDist * 6.5 };
      };
    };

    // 9 Lively Animated Citizens strictly partitioned in Sidewalks, Green Park, Bakery Terrace, and City Hall Plaza
    const cityExtrasSpecs: {
      id: string;
      x: number;
      y: number;
      z: number;
      pose: ScientistDrawState['pose'];
      expression: ScientistDrawState['expression'];
      heldProp: ScientistDrawState['prop'];
      facingYaw: number;
      phaseOffset: number;
      featuredOnTarget?: StudioSceneBeat['cameraTarget'];
      patrol: (t: number) => { pos: [number, number, number]; yaw: number; walkPhase: number };
    }[] = [
      // [0] Ibu Air Mancur inside Green Park Plaza next to Fountain ([-9.6, -7.1]), holding Black Cutting Board
      {
        id: 'city_citizen_a',
        x: -7.45,
        y: 0.045,
        z: -6.4,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'black_cutting_board',
        facingYaw: 0.42,
        phaseOffset: 0.2,
        featuredOnTarget: 'bg_fountain',
        patrol: makeSinusoidalLanePatrol(-7.45, 0.045, -8.1, -5.9, 0.34, 0.3, 0.14),
      },
      // [1] Pria Roti Tawar on Right Bakery Sidewalk holding White Bread Slice
      {
        id: 'city_citizen_b',
        x: 3.75,
        y: 0.04,
        z: -3.1,
        pose: 'phone_zombie_walk',
        expression: 'thinking',
        heldProp: 'white_bread_slice',
        facingYaw: -0.38,
        phaseOffset: 1.1,
        featuredOnTarget: 'bg_bread',
        patrol: makeSinusoidalLanePatrol(3.75, 0.04, -4.4, -1.8, 0.32, 1.1, 0.12),
      },
      // [2] Wali Kota on City Hall ("BALAI KOTA") Forecourt Plaza gripping Broken Calculator
      {
        id: 'city_mayor',
        x: 4.95,
        y: 0.05,
        z: -8.2,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'broken_calculator',
        facingYaw: -0.45,
        phaseOffset: 0.6,
        featuredOnTarget: 'bg_mayor',
        patrol: makeSinusoidalLanePatrol(4.95, 0.05, -9.6, -6.8, 0.28, 0.6, 0.14),
      },
      // [3] Featured Rule-Breaker Citizen: stares UP at sky in Beat 3 (bg_lookup), gets zapped in Beat 4 (bg_shock)
      {
        id: 'city_zombi_citizen',
        x: -3.25,
        y: 0.04,
        z: -1.35,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'smartphone',
        facingYaw: 0.25,
        phaseOffset: 1.9,
        patrol: makeSinusoidalLanePatrol(-3.25, 0.04, -4.4, 2.2, 0.26, 2.0, 0.15),
      },
      // [4] Left Foreground Sidewalk Walker (Teal)
      {
        id: 'city_citizen_c',
        x: -3.85,
        y: 0.04,
        z: 1.2,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'smartphone',
        facingYaw: 0,
        phaseOffset: 2.7,
        patrol: makeSinusoidalLanePatrol(-3.85, 0.04, -3.5, 4.8, 0.22, 0.8, 0.18),
      },
      // [5] Right Foreground Sidewalk Walker (Crimson)
      {
        id: 'city_citizen_d',
        x: 3.35,
        y: 0.04,
        z: 2.1,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'smartphone',
        facingYaw: Math.PI,
        phaseOffset: 3.3,
        patrol: makeSinusoidalLanePatrol(3.35, 0.04, -1.2, 5.4, 0.24, 3.1, 0.16),
      },
      // [6] Deep Left Sidewalk Walker (populates far left avenue in Scene 1)
      {
        id: 'city_citizen_c',
        x: -4.25,
        y: 0.04,
        z: -18.5,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'smartphone',
        facingYaw: 0,
        phaseOffset: 0.9,
        patrol: makeSinusoidalLanePatrol(-4.25, 0.04, -22.5, -15.6, 0.22, 1.7, 0.18),
      },
      // [7] Deep Right Sidewalk Walker (populates far right avenue in Scene 1)
      {
        id: 'city_citizen_d',
        x: 4.25,
        y: 0.04,
        z: -17.2,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'smartphone',
        facingYaw: Math.PI,
        phaseOffset: 2.1,
        patrol: makeSinusoidalLanePatrol(4.25, 0.04, -22.5, -15.6, 0.23, 4.4, 0.18),
      },
      // [8] Park Stroller along far cobblestone path inside Taman Kota
      {
        id: 'city_zombi_citizen',
        x: -11.35,
        y: 0.045,
        z: -7.1,
        pose: 'phone_zombie_walk',
        expression: 'focused',
        heldProp: 'smartphone',
        facingYaw: 0,
        phaseOffset: 4.1,
        patrol: makeSinusoidalLanePatrol(-11.35, 0.045, -8.8, -5.4, 0.30, 0.2, 0.14),
      },
    ];
    cityExtrasSpecs.forEach((spec) => {
      const app = getCharacterPreset(spec.id);
      const rig = new ScientistCardRig(app, rigVersion);
      rig.group.position.set(spec.x, spec.y, spec.z);
      rig.group.scale.setScalar(0.92);
      outdoorCityGroup!.add(rig.group);
      bgExtraRigs.push({
        rig,
        pose: spec.pose,
        expression: spec.expression,
        heldProp: spec.heldProp,
        facingYaw: spec.facingYaw,
        phaseOffset: spec.phaseOffset,
        appearance: app,
        basePos: [spec.x, spec.y, spec.z],
        patrol: spec.patrol,
        featuredOnTarget: spec.featuredOnTarget,
      });
    });

    // ========================
    // INDOOR LIVING ROOM SET: Single Cozy Viewer on Loveseat watching Bima Live on TV
    // ========================
    livingRoomGroup = new THREE.Group();
    livingRoomGroup.visible = false;
    root.add(livingRoomGroup);

    const lrFloor = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.2, 9.5),
      toon('#ffffff', { map: woodTex }),
    );
    lrFloor.position.set(0, -0.1, 0);
    lrFloor.receiveShadow = true;
    livingRoomGroup.add(lrFloor);

    const lrRug = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.018, 2.9), toon('#334155'));
    lrRug.position.set(0, 0.009, -0.45);
    lrRug.receiveShadow = true;
    addInkOutline(lrRug, 1.01);
    livingRoomGroup.add(lrRug);

    const lrWallMat = toon('#e7dfd3');
    const lrTrimMat = toon('#cbd5e1');
    const lrBackWall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.2, 0.22), lrWallMat);
    lrBackWall.position.set(0, 2.6, -2.95);
    lrBackWall.receiveShadow = true;
    const lrLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 9.5), lrWallMat);
    lrLeftWall.position.set(-4.2, 2.6, 0.2);
    const lrRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 5.2, 9.5), lrWallMat);
    lrRightWall.position.set(4.2, 2.6, 0.2);
    const lrBaseboard = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.18, 0.25), lrTrimMat);
    lrBaseboard.position.set(0, 0.09, -2.93);
    livingRoomGroup.add(lrBackWall, lrLeftWall, lrRightWall, lrBaseboard);

    // Framed living-room wall art + warm floor lamp
    const artFrame = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.76, 0.05), toon('#78350f'));
    artFrame.position.set(-1.15, 2.05, -2.82);
    addInkOutline(artFrame, 1.03);
    const artCanvas = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.6), toon('#fbbf24'));
    artCanvas.position.set(-1.15, 2.05, -2.79);
    livingRoomGroup.add(artFrame, artCanvas);

    const lampStand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.72, 10), toon('#1e293b'));
    lampStand.position.set(-1.55, 0.86, -1.65);
    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.28, 0.34, 16),
      new THREE.MeshBasicMaterial({ color: '#fde68a' }),
    );
    lampShade.position.set(-1.55, 1.76, -1.65);
    disposables.push(lampShade.material);
    livingRoomGroup.add(lampStand, lampShade);

    // Cozy 1-Person Living Room Loveseat/Armchair angled toward TV
    const sofaGroup = new THREE.Group();
    sofaGroup.position.set(-0.56, 0, -1.32);
    sofaGroup.rotation.y = 0.88;
    const sofaMat = toon('#0f766e');
    const sofaCushionMat = toon('#14b8a6');
    const sofaLegMat = toon('#78350f');
    const sofaBase = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.24, 0.72), sofaMat);
    sofaBase.position.set(0, 0.2, 0);
    sofaBase.castShadow = true;
    sofaBase.receiveShadow = true;
    addInkOutline(sofaBase, 1.02);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.64, 0.2), sofaMat);
    sofaBack.position.set(0, 0.54, -0.26);
    sofaBack.castShadow = true;
    addInkOutline(sofaBack, 1.02);
    for (const sx of [-0.52, 0.52]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.44, 0.72), sofaMat);
      arm.position.set(sx, 0.38, 0);
      arm.castShadow = true;
      addInkOutline(arm, 1.03);
      sofaGroup.add(arm);
    }
    const soloCushion = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.54), sofaCushionMat);
    soloCushion.position.set(0, 0.34, 0.05);
    soloCushion.receiveShadow = true;
    addInkOutline(soloCushion, 1.02);
    sofaGroup.add(soloCushion);
    for (const lx of [-0.46, 0.46]) {
      for (const lz of [-0.26, 0.26]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.09, 8), sofaLegMat);
        leg.position.set(lx, 0.045, lz);
        sofaGroup.add(leg);
      }
    }
    sofaGroup.add(sofaBase, sofaBack);
    livingRoomGroup.add(sofaGroup);

    // Compact Low Coffee Table with Popcorn Bowl & Remote
    const coffeeTable = new THREE.Group();
    coffeeTable.position.set(-0.14, 0, -0.52);
    coffeeTable.rotation.y = 0.22;
    const ctTop = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.05, 0.36), toon('#9a5b32'));
    ctTop.position.set(0, 0.3, 0);
    ctTop.castShadow = true;
    addInkOutline(ctTop, 1.03);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.1, 14), toon('#ef4444'));
    bowl.position.set(-0.1, 0.37, 0);
    addInkOutline(bowl, 1.04);
    const popcorn = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), toon('#fef08a'));
    popcorn.scale.set(1.0, 0.55, 1.0);
    popcorn.position.set(-0.1, 0.42, 0);
    const remote = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.018, 0.13), toon('#1e293b'));
    remote.position.set(0.14, 0.33, 0.03);
    remote.rotation.y = 0.35;
    for (const lx of [-0.26, 0.26]) {
      for (const lz of [-0.13, 0.13]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.28, 0.045), toon('#78350f'));
        leg.position.set(lx, 0.14, lz);
        coffeeTable.add(leg);
      }
    }
    coffeeTable.add(ctTop, bowl, popcorn, remote);
    livingRoomGroup.add(coffeeTable);

    // ONLY 1 Single Cozy Viewer watching Bima Live on TV
    const soloViewerApp = getCharacterPreset('city_citizen_c');
    const soloViewerRig = new ScientistCardRig(soloViewerApp, rigVersion);
    soloViewerRig.group.position.set(0.0, 0.0, 0.06);
    soloViewerRig.group.scale.setScalar(0.88);
    sofaGroup.add(soloViewerRig.group);
    livingRoomViewers.push({
      rig: soloViewerRig,
      appearance: soloViewerApp,
      facingYaw: 0,
      phaseOffset: 0.4,
    });

    // Living Room TV Console + Compact Widescreen TV (100% visible inside 9:16 frame!)
    const tvRigGroup = new THREE.Group();
    tvRigGroup.position.set(0.46, 0, -0.78);
    tvRigGroup.rotation.y = -0.82;
    livingRoomGroup.add(tvRigGroup);

    const credenza = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.44, 0.36), toon('#78350f'));
    credenza.position.set(0, 0.22, 0);
    credenza.castShadow = true;
    credenza.receiveShadow = true;
    addInkOutline(credenza, 1.02);
    const tvNeck = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.09), toon('#1e293b'));
    tvNeck.position.set(0, 0.52, -0.04);
    const tvFrame = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.82, 0.08), toon('#0f172a'));
    tvFrame.position.set(0, 0.98, 0);
    tvFrame.castShadow = true;
    addInkOutline(tvFrame, 1.02);

    const tvCanvas = create2dCanvas(512, 320);
    const tvCtx = get2dContext(tvCanvas);
    const tvTex = createCanvasTexture(tvCanvas);
    tvTex.colorSpace = THREE.SRGBColorSpace;
    disposables.push(tvTex);
    const tvScreenMat = new THREE.MeshBasicMaterial({ map: tvTex });
    disposables.push(tvScreenMat);
    const tvScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 0.7), tvScreenMat);
    tvScreen.position.set(0, 0.98, 0.044);
    tvRigGroup.add(credenza, tvNeck, tvFrame, tvScreen);

    updateLivingRoomTv = (t: number) => {
      // Draw live 2D broadcast feed of Bima walking smugly with dead phone & broken collar inside the TV!
      const w = 512;
      const h = 320;
      const gradSky = tvCtx.createLinearGradient(0, 0, 0, h);
      gradSky.addColorStop(0, '#162544');
      gradSky.addColorStop(0.7, '#334155');
      gradSky.addColorStop(1, '#1e293b');
      tvCtx.fillStyle = gradSky;
      tvCtx.fillRect(0, 0, w, h);

      // Scrolling city building silhouettes on TV
      const scroll = (t * 48) % 140;
      for (let i = -1; i < 5; i++) {
        const bx = i * 140 - scroll;
        const bh = 120 + ((i * 37) % 55);
        tvCtx.fillStyle = i % 2 === 0 ? '#1e293b' : '#263248';
        tvCtx.fillRect(bx, 225 - bh, 118, bh);
        tvCtx.fillStyle = '#fde68a';
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 3; c++) {
            if ((i + r + c) % 2 === 0) {
              tvCtx.fillRect(bx + 18 + c * 32, 240 - bh + r * 28, 16, 18);
            }
          }
        }
      }
      // Sidewalk road floor
      tvCtx.fillStyle = '#334155';
      tvCtx.fillRect(0, 225, w, 95);
      tvCtx.fillStyle = '#e2e8f0';
      for (let sx = -1; sx < 6; sx++) {
        tvCtx.fillRect(sx * 110 - (scroll % 110), 255, 55, 10);
      }

      // Animated Bima right in center of the TV screen
      const stride = Math.sin(t * 5.2);
      const bob = Math.abs(Math.cos(t * 5.2)) * 6;
      tvCtx.save();
      tvCtx.translate(256, 232 - bob);
      // Shadow
      tvCtx.fillStyle = 'rgba(0,0,0,0.4)';
      tvCtx.beginPath();
      tvCtx.ellipse(0, 14 + bob, 32, 8, 0, 0, Math.PI * 2);
      tvCtx.fill();
      // Legs
      tvCtx.strokeStyle = '#16121e';
      tvCtx.lineWidth = 10;
      tvCtx.lineCap = 'round';
      tvCtx.beginPath();
      tvCtx.moveTo(-10, -45);
      tvCtx.lineTo(-14 - stride * 18, 6);
      tvCtx.moveTo(10, -45);
      tvCtx.lineTo(14 + stride * 18, 6);
      tvCtx.stroke();
      // Solid Blue Jacket Torso
      tvCtx.fillStyle = '#2563eb';
      tvCtx.strokeStyle = '#16121e';
      tvCtx.lineWidth = 5;
      tvCtx.beginPath();
      tvCtx.roundRect(-24, -102, 48, 62, 16);
      tvCtx.fill();
      tvCtx.stroke();
      // Chunky Broken Iron Neck Collar + Spark
      tvCtx.strokeStyle = '#64748b';
      tvCtx.lineWidth = 9;
      tvCtx.beginPath();
      tvCtx.arc(0, -104, 17, 0.25, Math.PI - 0.15);
      tvCtx.stroke();
      tvCtx.fillStyle = '#facc15';
      tvCtx.beginPath();
      tvCtx.arc(-16, -106, 4 + Math.sin(t * 18) * 1.5, 0, Math.PI * 2);
      tvCtx.fill();
      // Head
      tvCtx.fillStyle = '#f5d2b5';
      tvCtx.strokeStyle = '#16121e';
      tvCtx.lineWidth = 5;
      tvCtx.beginPath();
      tvCtx.arc(0, -132, 28, 0, Math.PI * 2);
      tvCtx.fill();
      tvCtx.stroke();
      // Hair
      tvCtx.fillStyle = '#1e2430';
      tvCtx.beginPath();
      tvCtx.arc(0, -142, 26, Math.PI, Math.PI * 2);
      tvCtx.fill();
      // Smug Eyes + Smile
      tvCtx.fillStyle = '#16121e';
      tvCtx.beginPath();
      tvCtx.arc(-9, -134, 3.5, 0, Math.PI * 2);
      tvCtx.arc(10, -134, 3.5, 0, Math.PI * 2);
      tvCtx.fill();
      tvCtx.strokeStyle = '#16121e';
      tvCtx.lineWidth = 3.5;
      tvCtx.beginPath();
      tvCtx.arc(1, -124, 9, 0.15, Math.PI - 0.15);
      tvCtx.stroke();
      // Arm holding Dead Black Smartphone
      tvCtx.strokeStyle = '#16121e';
      tvCtx.lineWidth = 9;
      tvCtx.beginPath();
      tvCtx.moveTo(22, -88);
      tvCtx.lineTo(38, -72);
      tvCtx.lineTo(28, -94);
      tvCtx.stroke();
      tvCtx.fillStyle = '#0f172a';
      tvCtx.strokeStyle = '#475569';
      tvCtx.lineWidth = 2.5;
      tvCtx.fillRect(20, -118, 16, 26);
      tvCtx.strokeRect(20, -118, 16, 26);
      tvCtx.restore();

      // Broadcast Overlay HUD on TV
      const blinkOn = Math.sin(t * 6.5) > -0.2;
      tvCtx.fillStyle = '#ef4444';
      tvCtx.beginPath();
      tvCtx.roundRect(18, 16, 94, 30, 8);
      tvCtx.fill();
      tvCtx.fillStyle = '#ffffff';
      tvCtx.font = 'bold 16px sans-serif';
      tvCtx.fillText(blinkOn ? '● LIVE' : '  LIVE', 28, 37);

      tvCtx.fillStyle = 'rgba(15,23,42,0.82)';
      tvCtx.beginPath();
      tvCtx.roundRect(122, 16, 232, 30, 8);
      tvCtx.fill();
      tvCtx.fillStyle = '#fde047';
      tvCtx.font = 'bold 14px sans-serif';
      tvCtx.fillText('PRANK TV · BIMA CAM #01', 134, 36);

      tvCtx.fillStyle = 'rgba(15,23,42,0.85)';
      tvCtx.fillRect(0, 282, w, 38);
      tvCtx.fillStyle = '#38bdf8';
      tvCtx.font = 'bold 14px sans-serif';
      tvCtx.fillText('DITONTON SELURUH DUNIA  ·  1.4B VIEWERS', 44, 306);

      tvTex.needsUpdate = true;
    };

    // ========================
    // OUTER SPACE PLANET EARTH FINALE SET (Scene 21: "ditonton seluruh dunia")
    // ========================
    earthSpaceGroup = new THREE.Group();
    earthSpaceGroup.visible = false;
    root.add(earthSpaceGroup);

    // Deep-space surrounding starfield
    const spStarCount = 340;
    const spPos = new Float32Array(spStarCount * 3);
    const spCol = new Float32Array(spStarCount * 3);
    for (let i = 0; i < spStarCount; i++) {
      const u1 = ((Math.sin(i * 19.31 + 0.7) * 43758.5453) % 1 + 1) % 1;
      const u2 = ((Math.sin(i * 57.17 + 2.1) * 28461.1234) % 1 + 1) % 1;
      const u3 = ((Math.sin(i * 91.43 + 3.9) * 19384.6789) % 1 + 1) % 1;
      const theta = u1 * Math.PI * 2;
      const phi = Math.acos(2 * u2 - 1);
      const rad = 11.5 + u3 * 12.0;
      spPos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      spPos[i * 3 + 1] = 1.05 + rad * Math.cos(phi);
      spPos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
      const pick = i % 6 === 0 ? cGold : i % 3 === 0 ? cBlue : cWhite;
      spCol[i * 3] = pick.r;
      spCol[i * 3 + 1] = pick.g;
      spCol[i * 3 + 2] = pick.b;
    }
    const spGeom = new THREE.BufferGeometry();
    spGeom.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    spGeom.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
    const spMat = new THREE.PointsMaterial({
      size: 0.24,
      sizeAttenuation: true,
      vertexColors: true,
      fog: false,
    });
    disposables.push(spGeom, spMat);
    earthSpaceGroup.add(new THREE.Points(spGeom, spMat));

    earthGlobeGroup = new THREE.Group();
    earthGlobeGroup.position.set(0, 1.05, 0);
    earthGlobeGroup.rotation.z = 0.24; // classic axial tilt
    earthSpaceGroup.add(earthGlobeGroup);

    const oceanMat = new THREE.MeshToonMaterial({ color: '#1d4ed8', gradientMap: toonGrad, fog: false });
    const landMat = new THREE.MeshToonMaterial({ color: '#22c55e', gradientMap: toonGrad, fog: false });
    const landLightMat = new THREE.MeshToonMaterial({ color: '#4ade80', gradientMap: toonGrad, fog: false });
    const iceMat = new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: toonGrad, fog: false });
    const cloudMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, fog: false });
    const atmoMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.22,
      side: THREE.BackSide,
      fog: false,
    });
    const pingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 0.35, 0.25),
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      fog: false,
    });
    const satMat = new THREE.MeshToonMaterial({ color: '#e2e8f0', gradientMap: toonGrad, fog: false });
    const solarMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', fog: false });
    disposables.push(oceanMat, landMat, landLightMat, iceMat, cloudMat, atmoMat, pingMat, satMat, solarMat);

    const earthOcean = new THREE.Mesh(new THREE.SphereGeometry(1.26, 32, 24), oceanMat);
    addInkOutline(earthOcean, 1.022);
    const earthAtmo = new THREE.Mesh(new THREE.SphereGeometry(1.42, 24, 18), atmoMat);
    earthGlobeGroup.add(earthOcean, earthAtmo);

    // Sculpted 3D continents & islands hugging the globe surface
    const addContinentPatch = (latDeg: number, lonDeg: number, r: number, scale: [number, number, number], light = false) => {
      const lat = THREE.MathUtils.degToRad(latDeg);
      const lon = THREE.MathUtils.degToRad(lonDeg);
      const patch = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), light ? landLightMat : landMat);
      patch.position.set(
        1.19 * Math.cos(lat) * Math.sin(lon),
        1.19 * Math.sin(lat),
        1.19 * Math.cos(lat) * Math.cos(lon),
      );
      patch.lookAt(0, 0, 0);
      patch.scale.set(scale[0], scale[1], scale[2]);
      earthGlobeGroup!.add(patch);
    };
    // Americas
    addContinentPatch(32, -92, 0.38, [1.2, 1.35, 0.42]);
    addContinentPatch(12, -82, 0.24, [0.9, 1.1, 0.38], true);
    addContinentPatch(-18, -60, 0.34, [1.0, 1.4, 0.42]);
    // Europe & Africa
    addContinentPatch(44, 15, 0.28, [1.3, 0.9, 0.38], true);
    addContinentPatch(8, 22, 0.40, [1.1, 1.35, 0.42]);
    // Asia & Indonesian Archipelago + Australia
    addContinentPatch(36, 95, 0.46, [1.45, 1.15, 0.42]);
    addContinentPatch(-2, 114, 0.22, [1.35, 0.72, 0.35], true);
    addContinentPatch(-26, 134, 0.28, [1.15, 0.9, 0.38]);

    // Polar Ice Caps
    const northCap = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), iceMat);
    northCap.scale.set(1.25, 0.42, 1.25);
    northCap.position.set(0, 1.18, 0);
    const southCap = northCap.clone();
    southCap.position.set(0, -1.18, 0);
    earthGlobeGroup.add(northCap, southCap);

    // Floating cartoon clouds around globe
    for (const [latD, lonD, sc] of [
      [18, -30, 1.0],
      [-12, 48, 0.9],
      [42, 65, 0.85],
      [-28, -95, 0.95],
      [8, 145, 1.05],
    ]) {
      const lat = THREE.MathUtils.degToRad(latD);
      const lon = THREE.MathUtils.degToRad(lonD);
      const cg = new THREE.Group();
      cg.position.set(
        1.38 * Math.cos(lat) * Math.sin(lon),
        1.38 * Math.sin(lat),
        1.38 * Math.cos(lat) * Math.cos(lon),
      );
      cg.lookAt(0, 0, 0);
      for (const [ox, oy, r] of [
        [0, 0, 0.14],
        [-0.12, -0.02, 0.1],
        [0.12, -0.01, 0.11],
      ]) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r * sc, 10, 8), cloudMat);
        puff.scale.set(1.2, 0.8, 0.55);
        puff.position.set(ox * sc, oy * sc, 0);
        cg.add(puff);
      }
      earthGlobeGroup.add(cg);
    }

    // Pulsing Global Broadcast Beacon Waves radiating from Bima's City on Earth
    const pingMarker = new THREE.Group();
    pingMarker.position.set(0, 0.12, 1.29);
    const pingCore = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), pingMat);
    earthPulseRingA = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.15, 24), pingMat);
    earthPulseRingB = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.15, 24), pingMat);
    pingMarker.add(pingCore, earthPulseRingA, earthPulseRingB);
    earthGlobeGroup.add(pingMarker);

    // Two orbiting Broadcast Satellites + distant Moon
    const makeSatellite = () => {
      const sg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12), satMat);
      addInkOutline(body, 1.05);
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.1), solarMat);
      wingL.position.x = -0.2;
      const wingR = wingL.clone();
      wingR.position.x = 0.2;
      sg.add(body, wingL, wingR);
      return sg;
    };
    earthSatPivotA = new THREE.Group();
    earthSatPivotA.rotation.z = 0.45;
    const satA = makeSatellite();
    satA.position.set(1.75, 0, 0);
    earthSatPivotA.add(satA);

    earthSatPivotB = new THREE.Group();
    earthSatPivotB.rotation.z = -0.58;
    const satB = makeSatellite();
    satB.position.set(-1.82, 0, 0);
    earthSatPivotB.add(satB);
    earthSpaceGroup.add(earthSatPivotA, earthSatPivotB);

    const moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 18, 14),
      new THREE.MeshToonMaterial({ color: '#e2e8f0', gradientMap: toonGrad, fog: false }),
    );
    moonMesh.position.set(1.45, 2.55, -2.4);
    disposables.push(moonMesh.material as THREE.Material);
    earthSpaceGroup.add(moonMesh);

    propSurfaceY = 0.02;
  } else if (theme === 'ocean_deck') {
    // Ocean surface + Timber ship deck
    const waterMat = toon('#0284c7');
    oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24, 12, 12), waterMat);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(0, -0.45, -1);
    oceanMesh.receiveShadow = true;
    root.add(oceanMesh);

    const deckMat = toon('#ffffff', { map: woodTex });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 4.2), deckMat);
    deck.position.set(0, -0.175, -0.35);
    deck.receiveShadow = true;
    addInkOutline(deck, 1.015);
    stageSurfaceGroup.add(deck);

    // Ship rail
    const railMat = toon('#6b4423');
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.1, 0.14), railMat);
    railTop.position.set(0, 0.85, -2.25);
    railTop.castShadow = true;
    addInkOutline(railTop, 1.04);
    stageSurfaceGroup.add(railTop);
    for (let px = -2.4; px <= 2.41; px += 0.8) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), railMat);
      post.position.set(px, 0.425, -2.25);
      post.castShadow = true;
      stageSurfaceGroup.add(post);
    }
    propSurfaceY = 0.0;
  } else if (theme === 'gym') {
    // Spacious Gym Floor (Gray Tiles) + Lighter Gray Walls
    const grayFloorMat = toon('#ffffff', { map: tileTex });
    const gymFloor = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.24, 10.8), grayFloorMat);
    gymFloor.position.set(0, -0.12, -0.65);
    gymFloor.receiveShadow = true;
    root.add(gymFloor);

    // Central gray lifting platform zone with accent trim
    const platformMat = toon('#474f5c');
    const liftingPlatform = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.025, 2.8), platformMat);
    liftingPlatform.position.set(0, 0.012, -0.35);
    liftingPlatform.receiveShadow = true;
    stageSurfaceGroup.add(liftingPlatform);

    const stripeMat = toon(project.palette.accent || '#f97316');
    const laneTrimF = new THREE.Mesh(new THREE.BoxGeometry(7.24, 0.03, 0.08), stripeMat);
    laneTrimF.position.set(0, 0.016, 1.05);
    const laneTrimB = new THREE.Mesh(new THREE.BoxGeometry(7.24, 0.03, 0.08), stripeMat);
    laneTrimB.position.set(0, 0.016, -1.75);
    stageSurfaceGroup.add(laneTrimF, laneTrimB);

    // Lighter-tone gray industrial gym walls
    const wallMat = toon(project.palette.wall || '#b4bcc9');
    const wainscotMat = toon('#8d97a6');
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.4, 6.4, 0.28), wallMat);
    backWall.position.set(0, 3.2, -4.1);
    backWall.receiveShadow = true;
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.95, 0.3), wainscotMat);
    backTrim.position.set(0, 0.475, -4.08);
    backTrim.receiveShadow = true;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.4, 11.4), wallMat);
    sideL.position.set(-6.75, 3.2, 1.2);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.4, 11.4), wallMat);
    sideR.position.set(6.75, 3.2, 1.2);
    root.add(backWall, backTrim, sideL, sideR);

    // Wide framed studio wall mirror with reflective GLSL shader
    const frameMat = toon('#334155');
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.65, 0.08), frameMat);
    mirrorFrame.position.set(0.35, 1.85, -3.93);
    addInkOutline(mirrorFrame, 1.02);
    const { material: mirrorGlassMat, uniforms: wallMirrorUniforms } =
      createMirrorReflectiveShaderMaterial({
        skyTop: project.palette.skyTop || '#334155',
        skyHorizon: project.palette.skyHorizon || '#94a3b8',
        floorColor: project.palette.floor || '#5c6472',
        accentColor: project.palette.accent || '#f97316',
        tint: '#c8e0f0',
        reflectivity: 0.86,
      });
    disposables.push(mirrorGlassMat);

    const wallMirrorGroup = new THREE.Group();
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.96, 2.42), mirrorGlassMat);
    mirrorGlass.position.set(0.35, 1.85, -3.88);
    wallMirrorGroup.add(mirrorFrame, mirrorGlass);
    root.add(wallMirrorGroup);
    ambientAnimatedProps.push({
      group: wallMirrorGroup,
      disposables: [],
      update: (t) => {
        wallMirrorUniforms.uTime.value = t;
      },
    });

    // Background Strength & Cardio Zones (all 5 machines lined up cleanly in back row)
    const bgPlacements: { pid: PropAssetId; x: number; z: number; rotY: number }[] = [
      { pid: 'pec_deck', x: -2.28, z: -2.62, rotY: 0.24 },
      { pid: 'lat_pulldown', x: -1.16, z: -2.58, rotY: 0.18 },
      { pid: 'barbell_stand', x: -0.02, z: -2.78, rotY: 0 },
      { pid: 'treadmill', x: 1.14, z: -2.58, rotY: -0.18 },
      { pid: 'elliptical', x: 2.28, z: -2.62, rotY: -0.24 },
    ];
    const bgMachineLabels: Record<string, string> = {
      pec_deck: 'Pec Deck',
      lat_pulldown: 'Lat Pulldown',
      barbell_stand: 'Barbell Stand',
      treadmill: 'Treadmill',
      elliptical: 'Elliptical',
    };
    bgPlacements.forEach((bp, idx) => {
      const bgProp = buildPropMesh(bp.pid, toonGrad);
      disposables.push(...bgProp.disposables);
      bgProp.group.position.set(bp.x, 0, bp.z);
      bgProp.group.rotation.y = bp.rotY;
      addContactShadow(bgProp.group, 0.75, 0.75, 0.004, 0.45);
      stageSurfaceGroup.add(bgProp.group);
      ambientAnimatedProps.push(bgProp);
      bgMachineColliders.push({
        id: `bg_machine_${bp.pid}_${idx}`,
        label: bgMachineLabels[bp.pid] ?? bp.pid,
        kind: 'equipment',
        object: bgProp.group,
        useSubMeshes: true,
      });
    });

    // Background Extra Gym Characters (1:1 interacting with every machine in the back row)
    const extraCandidateIds = [
      'gym_extra_emerald',
      'gym_extra_orange',
      'gym_extra_violet',
      'gym_extra_gold',
      'gym_coach',
    ].filter((id) => id !== project.character.id);
    const bgExtraSpecs: {
      id: string;
      x: number;
      y: number;
      z: number;
      standOffPos?: [number, number, number];
      pose: ScientistDrawState['pose'];
      expression: ScientistDrawState['expression'];
      heldProp: ScientistDrawState['prop'];
      facingYaw: number;
      phaseOffset: number;
    }[] = isGymEp3
      ? [
          // [0] E1 Green: running on treadmill
          {
            id: 'gym_extra_ep3_green',
            x: 1.115,
            y: 0.135,
            z: -2.442,
            standOffPos: [1.10, 0, -2.02],
            pose: 'cardio_run',
            expression: 'hyped',
            heldProp: 'none',
            facingYaw: Math.PI - 0.18,
            phaseOffset: 0.4,
          },
          // [1] E3 Yellow: on cable machine (lat_pulldown)
          {
            id: 'gym_extra_ep3_yellow',
            x: -1.117,
            y: 0,
            z: -2.344,
            standOffPos: [-1.12, 0, -2.02],
            pose: 'lat_pulldown',
            expression: 'strained',
            heldProp: 'none',
            facingYaw: Math.PI + 0.18,
            phaseOffset: 0,
          },
          // [2] E2 Purple: curling dumbbell in front of mirror
          {
            id: 'gym_extra_ep3_purple',
            x: -0.02,
            y: 0,
            z: -2.28,
            standOffPos: [-0.02, 0, -2.02],
            pose: 'lift',
            expression: 'proud',
            heldProp: 'dumbbell',
            facingYaw: 0.06,
            phaseOffset: 0.6,
          },
          // [3] E4 Pink: on back bench holding water tumbler
          {
            id: 'gym_extra_ep3_pink',
            x: -2.242,
            y: 0,
            z: -2.42,
            standOffPos: [-2.18, 0, -2.02],
            pose: 'sit_bench_pant',
            expression: 'happy',
            heldProp: 'water_tumbler',
            facingYaw: 0.34,
            phaseOffset: 0.2,
          },
        ]
      : [
          // [0] Runner facing FORWARD (-Z console) on treadmill at (1.14, -2.58, rotY: -0.18)
          {
            id: extraCandidateIds[0] ?? 'gym_extra_emerald',
            x: 1.115,
            y: 0.135,
            z: -2.442,
            standOffPos: [1.10, 0, -2.02],
            pose: 'cardio_run',
            expression: 'focused',
            heldProp: 'none',
            facingYaw: Math.PI - 0.18,
            phaseOffset: 0.4,
          },
          // [1] Seated on lat_pulldown at (-1.16, -2.58, rotY: 0.18) pulling synced cable bar
          {
            id: extraCandidateIds[1] ?? 'gym_extra_orange',
            x: -1.117,
            y: 0,
            z: -2.344,
            standOffPos: [-1.12, 0, -2.02],
            pose: 'lat_pulldown',
            expression: 'strained',
            heldProp: 'none',
            facingYaw: Math.PI + 0.18,
            phaseOffset: 0,
          },
          // [2] Lifting Olympic barbell in front of barbell_stand at (-0.02, -2.78)
          {
            id: extraCandidateIds[2] ?? 'gym_extra_violet',
            x: -0.02,
            y: 0,
            z: -2.28,
            standOffPos: [-0.02, 0, -2.02],
            pose: 'deadlift',
            expression: 'strained',
            heldProp: 'barbell',
            facingYaw: 0.05,
            phaseOffset: 0.6,
          },
          // [3] Seated on pec_deck at (-2.28, -2.62, rotY: 0.24) squeezing chest fly arms
          {
            id: extraCandidateIds[3] ?? 'gym_extra_gold',
            x: -2.242,
            y: 0,
            z: -2.465,
            standOffPos: [-2.18, 0, -2.02],
            pose: 'pec_fly',
            expression: 'strained',
            heldProp: 'none',
            facingYaw: 0.24,
            phaseOffset: 0,
          },
          // [4] Striding on elliptical at (2.28, -2.62, rotY: -0.24) synced with pedals & handles
          {
            id: extraCandidateIds[4] ?? 'gym_coach',
            x: 2.261,
            y: 0.20,
            z: -2.542,
            standOffPos: [2.22, 0, -2.02],
            pose: 'elliptical_stride',
            expression: 'focused',
            heldProp: 'none',
            facingYaw: Math.PI - 0.24,
            phaseOffset: 0,
          },
        ];
    bgExtraSpecs.forEach((spec) => {
      const app = getCharacterPreset(spec.id);
      const rig = new ScientistCardRig(app, rigVersion);
      rig.group.position.set(spec.x, spec.y, spec.z);
      rig.group.scale.setScalar(0.84);
      stageSurfaceGroup.add(rig.group);
      bgExtraRigs.push({
        rig,
        pose: spec.pose,
        expression: spec.expression,
        heldProp: spec.heldProp,
        facingYaw: spec.facingYaw,
        phaseOffset: spec.phaseOffset,
        appearance: app,
        basePos: [spec.x, spec.y, spec.z],
        standOffPos: spec.standOffPos,
      });
    });

    // Overhead industrial gym steel lighting trusses & bright LED light bars
    const rackSteel = toon('#334155');
    for (const tz of [-2.4, -0.4]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.16, 0.26), rackSteel);
      truss.position.set(0, 4.45, tz);
      addInkOutline(truss, 1.02);
      const ledBarMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.35, 1.5) });
      disposables.push(ledBarMat);
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.05, 0.12), ledBarMat);
      ledBar.position.set(0, 4.34, tz);
      root.add(truss, ledBar);
    }

    propSurfaceY = 0.0;
  } else if (theme === 'gym_studio') {
    // Quiet Gym Studio Room + Transparent Glass Corridor Door + Dim Outer Hallway
    const studioFloorMat = toon('#ffffff', { map: tileTex });
    const studioFloor = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.24, 10.8), studioFloorMat);
    studioFloor.position.set(0, -0.12, -0.8);
    studioFloor.receiveShadow = true;
    root.add(studioFloor);

    // Subtle soft studio area floor zone
    const zoneMat = toon('#4f5766');
    const studioPad = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.02, 3.6), zoneMat);
    studioPad.position.set(0, 0.01, -0.1);
    studioPad.receiveShadow = true;
    stageSurfaceGroup.add(studioPad);

    const wallMat = toon(project.palette.wall || '#b4bcc9');
    const hallWallMat = toon('#7b8596');
    const wainscotMat = toon('#8d97a6');

    // Left & right studio walls
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 5.8, 10.8), wallMat);
    sideL.position.set(-4.75, 2.9, -0.8);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 5.8, 10.8), wallMat);
    sideR.position.set(4.75, 2.9, -0.8);

    // Partition rear wall with wide glass wall + central 1.54m glass door (clear visibility x: -2.25..+2.25)
    const partL = new THREE.Mesh(new THREE.BoxGeometry(2.5, 5.8, 0.22), wallMat);
    partL.position.set(-3.5, 2.9, -2.25);
    partL.receiveShadow = true;
    const partR = new THREE.Mesh(new THREE.BoxGeometry(2.5, 5.8, 0.22), wallMat);
    partR.position.set(3.5, 2.9, -2.25);
    partR.receiveShadow = true;
    const partTop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.32, 0.22), wallMat);
    partTop.position.set(0, 4.14, -2.25);
    partTop.receiveShadow = true;

    const wainscotL = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.88, 0.24), wainscotMat);
    wainscotL.position.set(-3.5, 0.44, -2.24);
    const wainscotR = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.88, 0.24), wainscotMat);
    wainscotR.position.set(3.5, 0.44, -2.24);

    // Full-height transparent glass sidelight panels flanking the glass door (x: -2.25..-0.77 and +0.77..+2.25)
    const sideGlassMat = new THREE.MeshBasicMaterial({
      color: '#bce3f7',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sideMullionMat = toon('#334155');
    disposables.push(sideGlassMat);

    for (const sx of [-1.51, 1.51]) {
      const glassPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 2.38), sideGlassMat);
      glassPanel.position.set(sx, 1.24, -2.25);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.16), sideMullionMat);
      sill.position.set(sx, 0.03, -2.25);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.16), sideMullionMat);
      head.position.set(sx, 2.42, -2.25);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.04, 0.08), sideMullionMat);
      midRail.position.set(sx, 0.68, -2.25);
      root.add(glassPanel, sill, head, midRail);
    }

    // Outer corridor rear wall behind the glass door (z = -4.65) + dark floor runner + moody lockers & EXIT sign
    const hallBack = new THREE.Mesh(new THREE.BoxGeometry(12.6, 5.8, 0.28), hallWallMat);
    hallBack.position.set(0, 2.9, -4.65);
    hallBack.receiveShadow = true;
    const hallRunner = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.02, 2.1), toon('#283142'));
    hallRunner.position.set(0, 0.01, -3.45);
    hallRunner.receiveShadow = true;

    const lockerMat = toon('#3b475c');
    for (let li = 0; li < 4; li++) {
      const locker = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.05, 0.44), lockerMat);
      locker.position.set(-2.35 + li * 0.58, 1.025, -4.25);
      locker.castShadow = true;
      locker.receiveShadow = true;
      addInkOutline(locker, 1.03);
      root.add(locker);
    }

    const exitSignMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.24, 0.28) });
    disposables.push(exitSignMat);
    const exitBox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.08), exitSignMat);
    exitBox.position.set(1.65, 2.58, -4.46);

    corridorLight = new THREE.PointLight('#38bdf8', 2.4, 7.2);
    corridorLight.position.set(0.0, 2.55, -3.4);
    scene.add(corridorLight);

    root.add(sideL, sideR, partL, partR, partTop, wainscotL, wainscotR, hallBack, hallRunner, exitBox);

    // Built-in transparent Glass Door inside the studio partition opening (z = -2.25)
    const builtDoor = buildPropMesh('glass_door', toonGrad);
    disposables.push(...builtDoor.disposables);
    builtDoor.group.position.set(0, 0, -2.25);
    stageSurfaceGroup.add(builtDoor.group);

    // Extra studio & corridor storytelling props (gym bag + water bottle, slatted bench, CCTV security cam)
    const builtBag = buildPropMesh('gym_bag_bottle', toonGrad);
    disposables.push(...builtBag.disposables);
    builtBag.group.position.set(-1.92, 0, -1.28);
    builtBag.group.rotation.y = 0.42;
    stageSurfaceGroup.add(builtBag.group);

    const builtBench = buildPropMesh('studio_bench', toonGrad);
    disposables.push(...builtBench.disposables);
    builtBench.group.position.set(2.15, 0, -1.32);
    builtBench.group.rotation.y = -0.32;
    stageSurfaceGroup.add(builtBench.group);

    const builtCctv = buildPropMesh('cctv_camera', toonGrad);
    disposables.push(...builtCctv.disposables);
    builtCctv.group.position.set(-2.15, 2.38, -2.38);
    builtCctv.group.rotation.y = 2.65;
    stageSurfaceGroup.add(builtCctv.group);
    ambientAnimatedProps.push(builtCctv);

    const studioCctv = buildPropMesh('cctv_camera', toonGrad);
    disposables.push(...studioCctv.disposables);
    studioCctv.group.position.set(2.48, 2.52, -2.1);
    studioCctv.group.rotation.y = -0.45;
    stageSurfaceGroup.add(studioCctv.group);
    ambientAnimatedProps.push(studioCctv);

    // Motivational wall poster on right studio partition
    const posterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.18, 0.05), sideMullionMat);
    posterFrame.position.set(3.35, 1.65, -2.12);
    addInkOutline(posterFrame, 1.03);
    const posterArt = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 1.02),
      new THREE.MeshBasicMaterial({ color: '#f472b6' }),
    );
    posterArt.position.set(3.35, 1.65, -2.09);
    const posterInner = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.34),
      new THREE.MeshBasicMaterial({ color: '#fdf2f8' }),
    );
    posterInner.position.set(3.35, 1.76, -2.085);
    disposables.push(posterArt.material as THREE.Material, posterInner.material as THREE.Material);
    root.add(posterFrame, posterArt, posterInner);

    // Reflective Studio Wall Mirror mounted along left wall
    const { material: sideMirrorMat, uniforms: sideMirrorUniforms } =
      createMirrorReflectiveShaderMaterial({
        skyTop: project.palette.skyTop || '#334155',
        skyHorizon: project.palette.skyHorizon || '#94a3b8',
        floorColor: project.palette.floor || '#5c6472',
        accentColor: project.palette.accent || '#8b5cf6',
        tint: '#c8e0f0',
        reflectivity: 0.86,
      });
    disposables.push(sideMirrorMat);
    const sideMirrorGroup = new THREE.Group();
    const sFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 3.4), toon('#334155'));
    sFrame.position.set(-4.58, 1.55, -0.35);
    const sGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.22, 2.16), sideMirrorMat);
    sGlass.rotation.y = Math.PI / 2;
    sGlass.position.set(-4.53, 1.55, -0.35);
    sideMirrorGroup.add(sFrame, sGlass);
    root.add(sideMirrorGroup);
    ambientAnimatedProps.push({
      group: sideMirrorGroup,
      disposables: [],
      update: (t) => {
        sideMirrorUniforms.uTime.value = t;
      },
    });

    // Overhead quiet studio ceiling LED bar
    const truss = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 0.22), toon('#334155'));
    truss.position.set(0, 4.35, -0.6);
    const ledBarMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.3, 1.45) });
    disposables.push(ledBarMat);
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.05, 0.12), ledBarMat);
    ledBar.position.set(0, 4.25, -0.6);
    root.add(truss, ledBar);

    propSurfaceY = 0.0;
  } else {
    // minimal_stage: Cyclorama infinity floor + glowing rim pedestal
    const stageFloor = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 0.18, 40), toon(project.palette.floor || '#242a3d'));
    stageFloor.position.set(0, -0.09, -0.2);
    stageFloor.receiveShadow = true;
    root.add(stageFloor);

    const ringGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.03, 10, 48),
      new THREE.MeshBasicMaterial({ color: project.palette.accent || '#a78bfa' }),
    );
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.set(0, 0.02, -0.25);
    stageSurfaceGroup.add(ringGlow);
    propSurfaceY = 0.0;
  }

  // Diegetic Wall / Stage Signboard
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.72),
    new THREE.MeshBasicMaterial({ map: signTex }),
  );
  const baseSignPos =
    theme === 'city_street'
      ? new THREE.Vector3(-1.35, 2.55, -3.05)
      : theme === 'ocean_deck' || theme === 'minimal_stage'
        ? new THREE.Vector3(0.0, 2.55, -2.45)
        : theme === 'gym'
          ? new THREE.Vector3(-2.6, 3.65, -3.9)
          : theme === 'gym_studio'
            ? new THREE.Vector3(-2.35, 2.75, -2.1)
            : new THREE.Vector3(-1.85, 2.55, -2.32);
  signMesh.position.copy(baseSignPos);
  signMesh.visible = theme !== 'city_street' && !isGymEp3;
  root.add(signMesh);

  // Build Modular Props on Stage (no hard cap so Director Mode can add/remove freely)
  const fallbackProps: PropAssetId[] =
    theme === 'gym'
      ? ['treadmill', 'weight_bench', 'dumbbell_rack']
      : theme === 'gym_studio'
        ? ['yoga_mat_flat', 'phone_tripod', 'large_wall_mirror']
        : ['laptop', 'coffee_mug'];
  const propIds: PropAssetId[] = Array.isArray(project.propIds) ? project.propIds : fallbackProps;

  const builtProps: { id: string; label: string; built: BuiltProp; basePos: THREE.Vector3 }[] = [];
  const propOffsetsX =
    theme === 'gym'
      ? propIds.length === 1
        ? [0.72]
        : propIds.length === 2
          ? [-1.12, 0.85]
          : [-1.32, 0.38, 1.42]
      : theme === 'gym_studio'
        ? propIds.length === 1
          ? [0.0]
          : propIds.length === 2
            ? [0.0, 0.82]
            : [0.0, 0.82, 2.55]
        : propIds.length === 1
          ? [0.42]
          : propIds.length === 2
            ? [-0.62, 0.58]
            : [-0.72, 0.12, 0.82];
  const propOffsetsZ =
    theme === 'gym'
      ? propIds.length === 1
        ? [-0.15]
        : propIds.length === 2
          ? [-0.85, -0.18]
          : [-1.0, -0.18, -0.88]
      : theme === 'gym_studio'
        ? propIds.length === 1
          ? [-0.28]
          : propIds.length === 2
            ? [-0.28, 0.72]
            : [-0.28, 0.72, -1.95]
        : propIds.length === 1
          ? [0.1]
          : propIds.length === 2
            ? [0.12, 0.14]
            : [0.12, 0.08, 0.04];

  const getSlotPos = (idx: number): THREE.Vector3 => {
    const pid = propIds[idx];
    if (theme === 'city_street') {
      // City Fountain centered inside Green City Park Plaza (far from roadside!)
      if (pid === 'city_fountain') return new THREE.Vector3(-9.6, 0.045, -7.1);
      if (pid === 'prank_tv_screen') return new THREE.Vector3(0.12, 0.04, -15.8);
      if (pid === 'prank_camera_rig') return new THREE.Vector3(2.85, 0.04, -0.8);
      if (pid === 'city_bench_planter') return new THREE.Vector3(-9.6, 0.045, -9.85);
    }
    if (isGymEp3 && pid === 'dumbbell_rack') {
      // Keep Ep 3 dumbbell rack cleanly on the left perimeter so center/right gym floor stays 100% unobstructed
      return new THREE.Vector3(-2.65, propSurfaceY, -0.95);
    }
    if (theme === 'gym' && propIds.includes('long_gym_mat')) {
      if (pid === 'long_gym_mat') {
        return new THREE.Vector3(0.0, propSurfaceY, 0.20);
      }
      const otherIdx = propIds.slice(0, idx).filter((id) => id !== 'long_gym_mat').length;
      const matGymSlots: [number, number][] = [
        [-1.85, -0.88],
        [1.82, -0.88],
        [-2.05, 0.25],
        [2.05, 0.25],
      ];
      const slot = matGymSlots[otherIdx % matGymSlots.length];
      return new THREE.Vector3(slot[0], propSurfaceY, slot[1]);
    }
    if (idx < 3 && propOffsetsX[idx] !== undefined && propOffsetsZ[idx] !== undefined) {
      return new THREE.Vector3(propOffsetsX[idx], propSurfaceY, propOffsetsZ[idx]);
    }
    const extraIdx = idx - 3;
    const side = extraIdx % 2 === 0 ? -1 : 1;
    const ring = Math.floor(extraIdx / 2);
    if (theme === 'science_lab' || theme === 'cozy_desk') {
      return new THREE.Vector3(side * (1.08 + ring * 0.32), propSurfaceY, 0.22 - ring * 0.22);
    }
    return new THREE.Vector3(
      side * (1.35 + (ring % 2) * 0.65),
      propSurfaceY,
      -0.45 + ring * 0.55,
    );
  };

  propIds.forEach((pid, idx) => {
    const built = buildPropMesh(pid, toonGrad);
    disposables.push(...built.disposables);
    const basePos = getSlotPos(idx);
    built.group.position.copy(basePos);
    if (theme === 'gym_studio' && pid === 'phone_tripod') {
      built.group.rotation.y = -2.45;
    } else if (theme === 'gym_studio' && pid === 'large_wall_mirror') {
      built.group.rotation.y = -0.35;
    }
    addContactShadow(built.group, 0.55, 0.55, 0.004, 0.55);
    root.add(built.group);
    builtProps.push({
      id: `prop_${idx + 1}`,
      label: `${pid.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`,
      built,
      basePos,
    });
  });

  // 2.5D / 3D Hybrid Customizable Stickman Character
  const characterRig = new ScientistCardRig(project.character, rigVersion);
  const baseCharacterPos = new THREE.Vector3(
    theme === 'gym'
      ? -0.48
      : theme === 'gym_studio'
        ? 0.0
        : theme === 'city_street' || theme === 'ocean_deck' || theme === 'minimal_stage'
          ? -0.58
          : -0.46,
    0,
    theme === 'gym'
      ? 0.2
      : theme === 'gym_studio'
        ? -0.25
        : theme === 'city_street' || theme === 'ocean_deck' || theme === 'minimal_stage'
          ? -0.45
          : -1.04,
  );
  characterRig.group.position.copy(baseCharacterPos);
  root.add(characterRig.group);

  // Optional Secondary Story Actor Rig (for dual-character scenes such as stalker behind glass door or Ep 3 Personal Trainer)
  const secondaryRig = new ScientistCardRig(
    getCharacterPreset(isGymEp3 ? 'gym_personal_trainer' : 'gym_stalker'),
    rigVersion,
  );
  secondaryRig.group.visible = false;

  // Dedicated Episode 3 Gym VFX, Thought Bubbles & Props Overlay
  let gymEp3Overlay: GymEp3Overlay | null = null;
  if (isGymEp3) {
    gymEp3Overlay = buildGymEp3Overlay(toonGrad);
    root.add(gymEp3Overlay.group);
  }
  root.add(secondaryRig.group);
  let lastSecondaryPresetId = isGymEp3 ? 'gym_personal_trainer' : 'gym_stalker';

  // Dummy petriUniforms placeholder to satisfy shared WorldHandles
  const petriUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 1 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0.5 },
  };

  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: characterRig.group,
    signLondon: signMesh,
    benchGroup: stageSurfaceGroup,
  };
  const editableLabels: Record<string, string> = {
    scientist: `${project.character.name} (2.5D Rig)`,
    signLondon: 'Stage Signboard',
    benchGroup:
      theme === 'city_street'
        ? 'Sidewalk'
        : theme === 'ocean_deck'
          ? 'Ship Deck'
          : theme === 'gym'
            ? 'Gym Turf & Power Rack'
            : 'Stage Bench / Base',
  };
  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotY: number; scale: number }
  > = {
    scientist: { pos: baseCharacterPos.clone(), rotY: 0, scale: 1 },
    signLondon: { pos: baseSignPos.clone(), rotY: 0, scale: 1 },
    benchGroup: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
  };

  builtProps.forEach((p) => {
    editableObjects[p.id] = p.built.group;
    editableLabels[p.id] = p.label;
    baseTransforms[p.id] = { pos: p.basePos.clone(), rotY: 0, scale: 1 };
  });

  const editableIds = Object.keys(editableObjects);
  const _boxPool: THREE.Box3[] = [];
  const _targetColor = new THREE.Color();

  const sceneMap = new Map<number, StudioSceneBeat>();
  project.scenes.forEach((sc) => sceneMap.set(sc.id, sc));

  const getActiveBoxesForScene = (sceneId: number): THREE.Box3[] => {
    const boxes: THREE.Box3[] = [];
    let poolIdx = 0;
    const pushObj = (obj: THREE.Object3D) => {
      if (!obj.visible) return;
      let b = _boxPool[poolIdx];
      if (!b) {
        b = new THREE.Box3();
        _boxPool[poolIdx] = b;
      }
      b.setFromObject(obj);
      if (!b.isEmpty()) {
        boxes.push(b);
        poolIdx += 1;
      }
    };
    const scBeat = sceneMap.get(sceneId);
    if (scBeat?.cameraTarget === 'secondary' && secondaryRig.group.visible) {
      pushObj(secondaryRig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_lifter' && bgExtraRigs[2]) {
      pushObj(bgExtraRigs[2].rig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_runner' && bgExtraRigs[0]) {
      pushObj(bgExtraRigs[0].rig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_fountain' && bgExtraRigs[0]) {
      pushObj(bgExtraRigs[0].rig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_bread' && bgExtraRigs[1]) {
      pushObj(bgExtraRigs[1].rig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_mayor' && bgExtraRigs[2]) {
      pushObj(bgExtraRigs[2].rig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_shock' && bgExtraRigs[3]) {
      pushObj(bgExtraRigs[3].rig.group);
      return boxes;
    }
    if (scBeat?.cameraTarget === 'bg_lookup' && bgExtraRigs[3]) {
      pushObj(bgExtraRigs[3].rig.group);
      return boxes;
    }
    if (
      scBeat?.cameraTarget === 'bg_tv' ||
      scBeat?.cameraTarget === 'bg_row' ||
      scBeat?.cameraTarget === 'living_room_tv' ||
      scBeat?.cameraTarget === 'space_earth' ||
      scBeat?.cameraTarget === 'bg_stare_face' ||
      scBeat?.cameraTarget === 'bg_powerbox' ||
      scBeat?.cameraTarget === 'bg_chat_a' ||
      scBeat?.cameraTarget === 'bg_chat_b' ||
      scBeat?.cameraTarget === 'cctv_bima' ||
      scBeat?.cameraTarget === 'side_tracking' ||
      scBeat?.cameraTarget?.startsWith('ep3_')
    ) {
      return boxes;
    }
    pushObj(characterRig.group);
    if (theme !== 'city_street') {
      builtProps.forEach((p) => pushObj(p.built.group));
    }
    return boxes;
  };

  const _focusHead = new THREE.Vector3();
  const _focusChest = new THREE.Vector3();
  const _focusProp = new THREE.Vector3();
  const _focusCtx: CameraFocusContext = {
    headPos: _focusHead,
    chestPos: _focusChest,
    propPos: _focusProp,
  };

  const getFocusContext = (sceneId: number): CameraFocusContext => {
    const scBeat = sceneMap.get(sceneId);
    const useSecondary = scBeat?.cameraTarget === 'secondary' && secondaryRig.group.visible;
    const activeRig = useSecondary ? secondaryRig : characterRig;
    const activeHeldProp = useSecondary ? scBeat?.secondaryActor?.heldProp : scBeat?.heldProp;
    activeRig.getHeadWorldPosition(_focusHead);
    activeRig.getChestWorldPosition(_focusChest);
    if ((activeHeldProp && activeHeldProp !== 'none') || builtProps.length === 0) {
      activeRig.getPropWorldPosition(_focusProp);
    } else {
      builtProps[0].built.group.updateWorldMatrix(true, false);
      builtProps[0].built.group.getWorldPosition(_focusProp);
    }
    return _focusCtx;
  };

  // Zero-GC physics ragdoll state for primary stickman character (enabled via Director Ragdoll toggle)
  let modLastT = -1;
  let modRagdollActive = false;
  let modRagdollNonce = 0;
  let modDropY = 0;
  let modDropVy = 0;
  let modLeanX = 0;
  let modLeanVx = 0;
  let modRollZ = 0;
  let modRollVz = 0;
  let modHeadRoll = 0;
  let modHeadV = 0;
  let modPrevPosX = 0;
  let modPrevPosZ = 0;

  const updateAtTime = (
    rawT: number,
    sceneId: number,
    rawU: number,
    preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    isSpeaking: boolean,
    overrides?: DirectorOverrides,
  ) => {
    const modDt = Math.min(0.05, Math.max(0.005, modLastT < 0 ? 0.016 : Math.abs(rawT - modLastT) || 0.016));
    modLastT = rawT;
    const stickStyle = sanitizeStickmanStyleConfig(overrides?.stickmanStyle);
    const steppedFps = Math.max(4, Math.min(60, stickStyle.steppedFps || 12));
    const useStepped = stickStyle.steppedAnimation && steppedFps < 60;
    const t = useStepped ? Math.floor(rawT * steppedFps) / steppedFps : rawT;
    const uSteps = Math.max(8, Math.round(steppedFps * 2.5));
    const u = useStepped ? Math.min(1, Math.floor(rawU * uSteps) / uSteps) : rawU;
    const scBeat = sceneMap.get(sceneId);
    const effectivePreset = scBeat?.lightMood ? mapLightMoodToPresetKey(scBeat.lightMood) : preset;
    const lp = MODULAR_LIGHT_MOODS[effectivePreset] ?? MODULAR_LIGHT_MOODS.london_day;
    const lightOv = overrides ? getLightingOverride(overrides, sceneId) : undefined;
    const keyMul = lightOv?.keyIntensityMul ?? 1;
    const ambMul = lightOv?.ambientIntensityMul ?? 1;
    const shaftMul = lightOv?.shaftOpacityMul ?? 1;

    backdropUniforms.uTopColor.value.set(lp.top);
    backdropUniforms.uHorizonColor.value.set(lp.horizon);
    if (scene.fog instanceof THREE.Fog) {
      _targetColor.set(lp.fog);
      scene.fog.color.copy(_targetColor);
    }

    const azRad = THREE.MathUtils.degToRad(lightOv?.keyAzimuthDeg ?? 35);
    const elRad = THREE.MathUtils.degToRad(lightOv?.keyElevationDeg ?? 52);
    const lightDist = 9.0;
    keyLight.position.set(
      Math.sin(azRad) * Math.cos(elRad) * lightDist,
      Math.sin(elRad) * lightDist,
      Math.cos(azRad) * Math.cos(elRad) * lightDist,
    );
    keyLight.color.set(lp.keyColor);
    keyLight.intensity = lp.keyIntensity * keyMul;
    hemiLight.color.set(lp.hemiSky);
    hemiLight.groundColor.set(lp.hemiGround);
    hemiLight.intensity = lp.hemiIntensity * ambMul;
    rimLight.color.set(lp.rimColor);
    rimLight.intensity = lp.rimIntensity;

    if (corridorLight) {
      const isSuspense =
        effectivePreset === 'sep3_cool' ||
        effectivePreset === 'thermal_split' ||
        effectivePreset === 'hero_penicillin';
      corridorLight.color.set(effectivePreset === 'hero_penicillin' ? '#fb7185' : '#38bdf8');
      corridorLight.intensity = isSuspense ? 3.2 + Math.sin(t * 7.5) * 0.45 : 1.6;
    }

    const finalShaftOpacity = Math.max(0, Math.min(1, lp.shaftOpacity * shaftMul));
    shaftGroup.visible = finalShaftOpacity > 0.02;
    shaftMat.opacity = finalShaftOpacity;
    shaftMat.color.set(lp.shaftColor);

    if (oceanMesh) {
      oceanMesh.position.y = -0.45 + Math.sin(t * 1.6) * 0.06;
    }

    ambientAnimatedProps.forEach((ap) => {
      ap.update?.(t);
    });

    builtProps.forEach((p) => {
      p.built.update?.(t);
    });

    // Subtle organic motion on character per beat
    const pose = scBeat?.pose ?? 'inspect';
    const expr = scBeat?.expression ?? 'happy';
    const heldProp = scBeat?.heldProp ?? 'none';
    const primaryEase = THREE.MathUtils.smoothstep(u, 0, 1);
    const baseYaw =
      scBeat?.primaryEndYaw !== undefined
        ? THREE.MathUtils.lerp(scBeat.facingYaw ?? 0.22, scBeat.primaryEndYaw, primaryEase)
        : (scBeat?.facingYaw ?? 0.22);
    const logRollDir = (scBeat?.primaryEndPos?.[0] ?? 0) >= (scBeat?.primaryStartPos?.[0] ?? 0) ? -1 : 1;
    let beatDistWalkPhase = t * 5.0;
    if (
      (pose === 'walk' || pose === 'phone_zombie_walk' || pose === 'smug_stroll') &&
      scBeat?.primaryStartPos &&
      scBeat?.primaryEndPos
    ) {
      const pDist = Math.hypot(
        scBeat.primaryEndPos[0] - scBeat.primaryStartPos[0],
        scBeat.primaryEndPos[2] - scBeat.primaryStartPos[2],
      );
      if (pDist > 0.05) {
        beatDistWalkPhase = scBeat.start * 2.0 + primaryEase * pDist * 6.5;
      }
    }
    const walkPhase =
      pose === 'log_roll'
        ? logRollDir * t * 5.6
        : pose === 'chug_soda_wild'
          ? t * 10.5
          : pose === 'rush' || pose === 'cardio_run' || pose === 'flee_run'
            ? t * 8.6
            : pose === 'collar_shock' || pose === 'lightning_strike' || pose === 'panic_head'
              ? t * 7.2
              : pose === 'walk' || pose === 'phone_zombie_walk' || pose === 'smug_stroll'
                ? beatDistWalkPhase
                : pose === 'lift' ||
                    pose === 'punch' ||
                    pose === 'shoulder_roll' ||
                    pose === 'head_shake' ||
                    pose === 'reveal_laugh' ||
                    pose === 'pushup' ||
                    pose === 'chug_soda' ||
                    pose === 'wave_casual' ||
                    pose === 'vomit_bucket' ||
                    pose === 'pat_shoulder'
                  ? t * 4.6
                  : pose === 'overhead_press'
                    ? isGymEp3 && sceneId === 1
                      ? Math.min(Math.PI, u * Math.PI * 1.15)
                      : isGymEp3 && sceneId === 26
                        ? t * 9.5
                        : t * 3.6
                    : pose === 'squat_heavy' || pose === 'spot_barbell'
                      ? u * Math.PI * 2.0
                      : pose === 'bench_press' ||
                          pose === 'deadlift' ||
                          pose === 'pack_mat' ||
                          pose === 'sit_bench_pant' ||
                          pose === 'stomach_ache' ||
                          pose === 'flex_bicep' ||
                          pose === 'write_clipboard'
                        ? t * 3.8
                      : pose === 'pec_fly'
                        ? t * 2.1
                        : pose === 'lat_pulldown'
                          ? t * 2.2
                          : pose === 'elliptical_stride'
                            ? t * 3.4
                            : pose === 'stretch' ||
                                pose === 'yoga_bend' ||
                                pose === 'look_around' ||
                                pose === 'leg_stretch' ||
                                pose === 'look_sky' ||
                                pose === 'arms_crossed' ||
                                pose === 'thumbs_up' ||
                                pose === 'lazy_lounge'
                              ? t * 2.4
                              : pose === 'stack'
                                ? t * 2.8
                                : Math.sin(u * Math.PI) * 0.4;
    const squashY =
      pose === 'log_roll' || pose === 'pushup'
        ? 1.0
        : expr === 'eureka' || expr === 'shocked' || expr === 'hyped'
          ? 1.04 - Math.exp(-u * 8) * 0.06
          : expr === 'strained'
            ? 0.96 + Math.abs(Math.sin(t * 5.0)) * 0.04
            : 1.0 + Math.abs(Math.sin(t * 2.4)) * 0.015;

    for (const id of editableIds) {
      const obj = editableObjects[id];
      const base = baseTransforms[id];
      const ov = overrides ? getObjectOverride(overrides, sceneId, id) : undefined;
      const charOv = getCharacterOverride(overrides, sceneId, id);
      let beatShift = id === 'scientist' ? scBeat?.primaryPos : undefined;
      if (id === 'scientist' && scBeat?.primaryStartPos && scBeat?.primaryEndPos) {
        beatShift = [
          THREE.MathUtils.lerp(scBeat.primaryStartPos[0], scBeat.primaryEndPos[0], primaryEase),
          THREE.MathUtils.lerp(scBeat.primaryStartPos[1], scBeat.primaryEndPos[1], primaryEase),
          THREE.MathUtils.lerp(scBeat.primaryStartPos[2], scBeat.primaryEndPos[2], primaryEase),
        ];
      }
      obj.position.set(
        (beatShift ? beatShift[0] : base.pos.x) + (ov?.posDelta[0] ?? 0) + charOv.moveEndDelta[0] * primaryEase,
        (beatShift ? beatShift[1] : base.pos.y) + (ov?.posDelta[1] ?? 0) + charOv.moveEndDelta[1] * primaryEase,
        (beatShift ? beatShift[2] : base.pos.z) + (ov?.posDelta[2] ?? 0) + charOv.moveEndDelta[2] * primaryEase,
      );
      obj.rotation.y = base.rotY + (ov?.rotYDelta ?? 0) + charOv.endRotYDelta * primaryEase;
      const sx = base.scale * (ov?.scaleMul ?? 1) * (ov?.scaleXYZ?.[0] ?? 1);
      const sy = base.scale * (ov?.scaleMul ?? 1) * (ov?.scaleXYZ?.[1] ?? 1);
      const sz = base.scale * (ov?.scaleMul ?? 1) * (ov?.scaleXYZ?.[2] ?? 1);
      obj.scale.set(sx, sy, sz);
    }
    const primaryCharOv = getCharacterOverride(overrides, sceneId, 'scientist');
    characterRig.group.visible = primaryCharOv.hidden ? false : (scBeat?.primaryVisible ?? true);

    const useModRagdoll =
      primaryCharOv.ragdollEnabled ||
      primaryCharOv.posePreset === 'dance_ragdoll' ||
      primaryCharOv.posePreset === 'ragdoll_flop';

    if (useModRagdoll) {
      const strength = THREE.MathUtils.clamp(primaryCharOv.ragdollMul || 1, 0.1, 2.5);
      const triggerImpulse = !modRagdollActive || primaryCharOv.ragdollImpulseNonce !== modRagdollNonce;
      if (triggerImpulse) {
        modRagdollActive = true;
        modRagdollNonce = primaryCharOv.ragdollImpulseNonce;
        const dir = ((primaryCharOv.ragdollImpulseNonce || 1) % 2 === 0 ? 1 : -1);
        modDropVy += 1.45 * Math.min(1.5, strength);
        modLeanVx += (2.8 + 1.4 * strength) * dir;
        modRollVz += (4.4 + 2.2 * strength) * dir;
        modHeadV -= (6.5 + 2.5 * strength) * dir;
      }

      const vxW = THREE.MathUtils.clamp((characterRig.group.position.x - modPrevPosX) / modDt, -6, 6);
      const vzW = THREE.MathUtils.clamp((characterRig.group.position.z - modPrevPosZ) / modDt, -6, 6);
      const muscle = THREE.MathUtils.clamp(1.2 / (0.45 + strength), 0.15, 1.4);
      const subDt = modDt * 0.5;
      const floorDrop = -0.52 * Math.min(1.3, strength * 0.72);
      for (let step = 0; step < 2; step++) {
        // Gravity + elastic bounce against floor
        modDropVy += (-9.81 * (0.45 + 0.55 * strength) - modDropY * (14 * muscle) - modDropVy * 2.4) * subDt;
        modDropY += modDropVy * subDt;
        if (modDropY < floorDrop) {
          modDropY = floorDrop;
          if (modDropVy < -0.3) {
            modDropVy = -modDropVy * 0.36;
          } else {
            modDropVy = 0;
          }
        }
        // Inverted-pendulum torso pitch & roll
        const gravLean = Math.sin(modLeanX) * 7.5 * strength + vzW * 1.4;
        modLeanVx += (gravLean - modLeanX * (16 * muscle) - modLeanVx * 2.6) * subDt;
        modLeanX = THREE.MathUtils.clamp(modLeanX + modLeanVx * subDt, -1.05, 1.15);

        const gravRoll = Math.sin(modRollZ) * 8.2 * strength - vxW * 1.4;
        modRollVz += (gravRoll - modRollZ * (15 * muscle) - modRollVz * 2.4) * subDt;
        modRollZ = THREE.MathUtils.clamp(modRollZ + modRollVz * subDt, -1.15, 1.15);

        // Coupled head bobble
        modHeadV += ((modRollZ * 0.6 - modHeadRoll) * (22 * muscle) - modHeadV * 3.0) * subDt;
        modHeadRoll = THREE.MathUtils.clamp(modHeadRoll + modHeadV * subDt, -0.85, 0.85);
      }

      characterRig.group.position.y += modDropY;
      characterRig.group.rotation.z = modRollZ * 0.45;
      characterRig.group.rotation.x = modLeanX * 0.32;
    } else {
      modRagdollActive = false;
      modDropY = 0;
      modDropVy = 0;
      modLeanX = 0;
      modLeanVx = 0;
      modRollZ = 0;
      modRollVz = 0;
      modHeadRoll = 0;
      modHeadV = 0;
      characterRig.group.rotation.x = 0;
      characterRig.group.rotation.z = 0;
    }
    modPrevPosX = characterRig.group.position.x;
    modPrevPosZ = characterRig.group.position.z;

    const blink = Math.sin(t * 2.15) > 0.965;
    const talkPulse = isSpeaking ? Math.sin(t * 16) * 0.5 + 0.5 : 0;
    const ep3ClientWet = isGymEp3 && ((sceneId === 3 && u > 0.45) || (sceneId >= 4 && sceneId <= 24));
    const ep3ClientNausea = isGymEp3 && (sceneId === 22 || sceneId === 23) ? '#86efac' : undefined;
    const ep3ClientPump = isGymEp3 && sceneId === 3 ? 0.45 + 0.55 * Math.abs(Math.sin(t * 9.0)) : 0;
    const ragdollWobble = useModRagdoll ? modHeadRoll : 0;
    const sciState: ScientistDrawState = {
      expression: expr,
      pose:
        primaryCharOv.posePreset === 'walk'
          ? 'walk'
          : primaryCharOv.posePreset === 'cheer' || primaryCharOv.posePreset === 'dance_ragdoll'
            ? 'present'
            : primaryCharOv.posePreset === 'raise_hand' || primaryCharOv.posePreset === 'wave' || primaryCharOv.posePreset === 'point'
              ? 'point_up'
              : primaryCharOv.posePreset === 'facepalm'
                ? 'scratch'
                : primaryCharOv.posePreset === 'crouch' || primaryCharOv.posePreset === 'sit'
                  ? 'yoga_bend'
                  : primaryCharOv.posePreset === 'ragdoll_flop'
                    ? 'drop_jaw'
                    : pose,
      blink,
      hat: Boolean(scBeat?.showHat ?? project.character.headgear !== 'none'),
      prop: heldProp,
      walkPhase: walkPhase * primaryCharOv.animSpeed,
      headTilt: Math.sin(t * 2.2) * 0.05 + primaryCharOv.headRollDelta + ragdollWobble,
      talkPulse,
      facingYaw:
        baseYaw +
        primaryCharOv.headYawDelta +
        (scBeat?.primaryEndYaw !== undefined ? 0 : Math.sin(u * Math.PI) * 0.14),
      squashY: useModRagdoll ? Math.max(0.76, squashY + modDropY * 0.25) : squashY,
      torsoLean:
        (pose === 'rush' ? -0.1 : pose === 'inspect' ? -0.05 : 0) +
        primaryCharOv.spinePitchDelta +
        (useModRagdoll ? modLeanX * 0.45 : 0),
      appearance: project.character,
      eyeLookX: pose === 'look_around' ? Math.sin(t * 4.8) : 0,
      wetShirt: ep3ClientWet,
      skinTint: ep3ClientNausea,
      bicepPump: ep3ClientPump,
    };

    // Secondary Story Actor Choreography (e.g. suspicious person behind glass door)
    const sec = scBeat?.secondaryActor;
    if (sec) {
      secondaryRig.group.visible = true;
      if (sec.characterPresetId !== lastSecondaryPresetId) {
        secondaryRig.setAppearance(getCharacterPreset(sec.characterPresetId));
        lastSecondaryPresetId = sec.characterPresetId;
      }
      const secApp = getCharacterPreset(sec.characterPresetId);
      const moveStart = sec.moveStartAt ?? 0;
      const moveEnd = sec.moveEndAt ?? 1;
      const moveSpan = Math.max(0.001, moveEnd - moveStart);
      const moveT = THREE.MathUtils.clamp((u - moveStart) / moveSpan, 0, 1);
      const easeU = THREE.MathUtils.smoothstep(moveT, 0, 1);
      secondaryRig.group.position.set(
        THREE.MathUtils.lerp(sec.startPos[0], sec.endPos[0], easeU),
        THREE.MathUtils.lerp(sec.startPos[1], sec.endPos[1], easeU),
        THREE.MathUtils.lerp(sec.startPos[2], sec.endPos[2], easeU),
      );
      secondaryRig.group.scale.setScalar(sec.scale ?? 0.94);

      const switchAt = sec.poseSwitchAt ?? 1.1;
      const activeSecPose = u >= switchAt && sec.endPose ? sec.endPose : sec.pose;
      const secYaw = THREE.MathUtils.lerp(
        sec.facingYaw,
        sec.endFacingYaw ?? sec.facingYaw,
        easeU,
      );
      const secWalk =
        activeSecPose === 'flee_run' || activeSecPose === 'rush' || activeSecPose === 'cardio_run'
          ? t * 8.8
          : activeSecPose === 'walk'
            ? t * 5.2
            : activeSecPose === 'panic_head' || activeSecPose === 'blown_back'
              ? t * 7.0
              : activeSecPose === 'spot_barbell'
                ? u * Math.PI * 2.0
                : activeSecPose === 'write_clipboard'
                  ? t * 5.2
                  : activeSecPose === 'lift' ||
                      activeSecPose === 'punch' ||
                      activeSecPose === 'shoulder_roll' ||
                      activeSecPose === 'head_shake' ||
                      activeSecPose === 'pat_shoulder'
                    ? t * 4.5
                    : activeSecPose === 'look_around' ||
                        activeSecPose === 'deadlift' ||
                        activeSecPose === 'elliptical_stride' ||
                        activeSecPose === 'arms_crossed' ||
                        activeSecPose === 'thumbs_up'
                      ? t * 3.4
                    : activeSecPose === 'pec_fly' ||
                        activeSecPose === 'lat_pulldown' ||
                        activeSecPose === 'stretch' ||
                        activeSecPose === 'leg_stretch'
                      ? t * 2.2
                      : activeSecPose === 'sneak_photo'
                        ? t * 2.0
                        : Math.sin(u * Math.PI) * 0.4;

      secondaryRig.update(
        {
          expression: sec.expression,
          pose: activeSecPose,
          blink: Math.sin(t * 2.4 + 1.1) > 0.965,
          hat: secApp.headgear !== 'none',
          prop: sec.heldProp ?? 'none',
          walkPhase: secWalk,
          headTilt:
            activeSecPose === 'look_around'
              ? Math.sin(t * 4.5) * 0.14
              : Math.sin(t * 2.0) * 0.04,
          talkPulse: 0,
          facingYaw: secYaw,
          squashY: activeSecPose === 'flee_run' ? 1.03 : 1.0,
          torsoLean: 0,
          appearance: secApp,
          eyeLookX: activeSecPose === 'look_around' ? Math.sin(t * 4.8) : 0,
          skinTint: isGymEp3 && sceneId === 21 ? '#86efac' : undefined,
        },
        cameraPos,
      );
    } else {
      secondaryRig.group.visible = false;
    }

    const isLivingRoom = theme === 'city_street' && scBeat?.cameraTarget === 'living_room_tv';
    const isSpaceEarth = theme === 'city_street' && scBeat?.cameraTarget === 'space_earth';
    const isMayorScene = theme === 'city_street' && scBeat?.cameraTarget === 'bg_mayor';
    if (scene.fog instanceof THREE.Fog) {
      if (isSpaceEarth) {
        scene.fog.near = 95;
        scene.fog.far = 165;
      } else if (theme === 'city_street' && !isLivingRoom) {
        scene.fog.near = 28;
        scene.fog.far = 82;
      } else {
        scene.fog.near = 7.5;
        scene.fog.far = 25;
      }
    }
    if (isSpaceEarth) {
      backdropUniforms.uTopColor.value.set('#020617');
      backdropUniforms.uHorizonColor.value.set('#0f172a');
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set('#020617');
      }
    }
    if (starFieldGroup) {
      starFieldGroup.visible =
        theme === 'city_street' &&
        !isLivingRoom &&
        !isSpaceEarth &&
        (effectivePreset === 'sep3_cool' ||
          effectivePreset === 'hero_penicillin' ||
          effectivePreset === 'thermal_split' ||
          effectivePreset === 'macro_dish');
    }
    if (cityHallGroup) cityHallGroup.visible = isMayorScene;
    if (cityHallFillerGroup) cityHallFillerGroup.visible = !isMayorScene;
    if (cctvPoleGroup) {
      const showCctvPole = theme === 'city_street' && scBeat?.cameraTarget === 'cctv_bima';
      cctvPoleGroup.visible = showCctvPole;
      if (showCctvPole && cctvPoleRecDot) {
        cctvPoleRecDot.scale.setScalar(Math.sin(t * 7.0) > -0.15 ? 1.18 : 0.25);
      }
      if (showCctvPole && cctvPoleHead) {
        cctvPoleHead.rotation.y = -0.84 + Math.sin(t * 1.1) * 0.06;
      }
    }
    if (outdoorCityGroup) outdoorCityGroup.visible = !isLivingRoom && !isSpaceEarth;
    if (livingRoomGroup) livingRoomGroup.visible = isLivingRoom;
    if (earthSpaceGroup) earthSpaceGroup.visible = isSpaceEarth;
    if (theme === 'city_street') {
      stageSurfaceGroup.visible = !isLivingRoom && !isSpaceEarth;
      builtProps.forEach((p) => {
        p.built.group.visible = !isLivingRoom && !isSpaceEarth;
      });
      if (isSpaceEarth) {
        shaftGroup.visible = false;
      }
    }
    characterRig.group.visible = !isLivingRoom && !isSpaceEarth && (scBeat?.primaryVisible ?? true);

    if (isSpaceEarth && earthGlobeGroup) {
      earthGlobeGroup.rotation.y = -0.35 + u * 0.85;
      if (earthSatPivotA) earthSatPivotA.rotation.y = t * 1.15;
      if (earthSatPivotB) earthSatPivotB.rotation.y = -t * 0.95 + 1.4;
      const p1 = (t * 1.4) % 1;
      const p2 = (t * 1.4 + 0.5) % 1;
      if (earthPulseRingA) {
        earthPulseRingA.scale.setScalar(0.8 + p1 * 3.2);
        earthPulseRingA.position.z = p1 * 0.08;
      }
      if (earthPulseRingB) {
        earthPulseRingB.scale.setScalar(0.8 + p2 * 3.2);
        earthPulseRingB.position.z = p2 * 0.08;
      }
    }

    if (isLivingRoom) {
      updateLivingRoomTv?.(t);
      livingRoomViewers.forEach((vw) => {
        const et = t + vw.phaseOffset;
        vw.rig.update(
          {
            expression: 'happy',
            pose: 'sit_sofa',
            blink: Math.sin(et * 2.2) > 0.965,
            hat: false,
            prop: 'none',
            walkPhase: et * 4.4,
            headTilt: Math.sin(et * 2.0) * 0.05,
            talkPulse: Math.sin(et * 12) * 0.5 + 0.5,
            facingYaw: vw.facingYaw,
            squashY: 1.0,
            torsoLean: 0,
            appearance: vw.appearance,
          },
          cameraPos,
        );
      });
    }

    bgExtraRigs.forEach((ex, exIdx) => {
      // Hide Mayor (exIdx === 2) outside his own City Hall scene so Balai Kota & Mayor never leak into other shots
      const hideMayorOutsideScene = theme === 'city_street' && exIdx === 2 && !isMayorScene;
      ex.rig.group.visible = !isLivingRoom && !isSpaceEarth && !hideMayorOutsideScene;
      if (isLivingRoom || isSpaceEarth || hideMayorOutsideScene) return;

      const isReacting = Boolean(scBeat?.bgExtrasPose);
      const isFeatured = Boolean(ex.featuredOnTarget && scBeat?.cameraTarget === ex.featuredOnTarget);
      const isShockVictim = scBeat?.cameraTarget === 'bg_shock' && exIdx === 3;
      const isSkyLooker = scBeat?.cameraTarget === 'bg_lookup' && exIdx === 3;
      const isStareFace = scBeat?.cameraTarget === 'bg_stare_face' && (exIdx === 3 || exIdx === 4);
      const isChatA = scBeat?.cameraTarget === 'bg_chat_a' && (exIdx === 4 || exIdx === 5);
      const isChatB = scBeat?.cameraTarget === 'bg_chat_b' && (exIdx === 6 || exIdx === 7);
      const et = t + ex.phaseOffset;

      const activePose = isFeatured
        ? 'phone_check'
        : isShockVictim
          ? 'collar_shock'
          : isSkyLooker
            ? 'look_sky'
            : isStareFace
              ? 'drop_jaw'
              : isChatA
                ? exIdx === 4
                  ? 'chat_talk'
                  : 'chat_listen'
                : isChatB
                  ? exIdx === 7
                    ? 'chat_talk'
                    : 'chat_listen'
                  : (scBeat?.bgExtrasPose ?? ex.pose);
      const activeExpr = isShockVictim || isStareFace
        ? 'shocked'
        : isSkyLooker
          ? 'thinking'
          : isChatA || isChatB
            ? 'happy'
            : (scBeat?.bgExtrasExpression ?? ex.expression);
      const activeProp =
        isChatA ||
        isChatB ||
        isStareFace ||
        (theme === 'city_street' &&
          (activePose === 'chat_talk' || activePose === 'chat_listen' || activePose === 'reveal_laugh')) ||
        (isReacting && theme !== 'city_street')
          ? 'none'
          : ex.heldProp;

      let activeYaw = ex.facingYaw;
      let patrolWalkPhase = et * 4.8;
      let talkPulse = 0;
      if (theme === 'city_street' && ex.patrol) {
        const isWalkingPose =
          activePose === 'phone_zombie_walk' ||
          activePose === 'smug_stroll' ||
          activePose === 'walk';
        if (isFeatured) {
          ex.rig.group.position.set(ex.basePos[0], ex.basePos[1], ex.basePos[2]);
          activeYaw = ex.facingYaw;
        } else if (isShockVictim) {
          ex.rig.group.position.set(-0.22, 0.0, 0.4);
          activeYaw = 0.28;
        } else if (isSkyLooker) {
          ex.rig.group.position.set(-3.15, 0.04, -1.35);
          activeYaw = 0.34;
        } else if (isStareFace) {
          // Scene 4 ("atau wajah orang lain,"): two citizens caught staring directly face-to-face!
          if (exIdx === 3) {
            ex.rig.group.position.set(-3.48, 0.04, -1.58);
            activeYaw = 0.06;
          } else {
            ex.rig.group.position.set(-3.42, 0.04, -0.78);
            activeYaw = Math.PI + 0.06;
          }
        } else if (isChatA) {
          // Scene 12: Face-to-face normal conversation on Foreground Left Sidewalk (no phones!)
          if (exIdx === 4) {
            ex.rig.group.position.set(-3.64, 0.04, 0.72);
            activeYaw = 0.08;
            talkPulse = Math.sin(et * 14) * 0.5 + 0.5;
          } else {
            ex.rig.group.position.set(-3.56, 0.04, 1.68);
            activeYaw = Math.PI + 0.08;
            talkPulse = 0.25;
          }
        } else if (isChatB) {
          // Scene 16: Different pair chatting casually beside Right Bakery Bistro Umbrella Terrace
          if (exIdx === 6) {
            ex.rig.group.position.set(4.12, 0.04, -2.05);
            activeYaw = 0.58;
            talkPulse = 0.25;
          } else {
            ex.rig.group.position.set(4.78, 0.04, -1.08);
            activeYaw = -2.56;
            talkPulse = Math.sin(et * 15) * 0.5 + 0.5;
          }
        } else if (scBeat?.id === 9 && (exIdx === 1 || exIdx === 4 || exIdx === 5 || exIdx === 6 || exIdx === 7)) {
          // Scene 9 ("Mengasihani Warga Zombi"): crowd the visible avenue sidewalks right behind Bima!
          const lane =
            exIdx === 1
              ? [2.62, 0.04, -4.6 + u * 2.2, 0]
              : exIdx === 5
                ? [3.15, 0.04, -1.4 - u * 2.4, Math.PI]
                : exIdx === 6
                  ? [3.35, 0.04, -6.2 + u * 2.2, 0]
                  : exIdx === 4
                    ? [2.58, 0.04, -7.8 + u * 2.4, 0]
                    : [-2.65, 0.04, -4.4 + u * 2.2, 0];
          ex.rig.group.position.set(lane[0], lane[1], lane[2]);
          activeYaw = lane[3];
          patrolWalkPhase = (u * 2.6) * 6.5 + ex.phaseOffset;
        } else if (!isWalkingPose) {
          const freezeT = scBeat ? scBeat.start : t;
          const st = ex.patrol(freezeT);
          ex.rig.group.position.set(st.pos[0], st.pos[1], st.pos[2]);
          // Crowd reacts by turning toward whoever is getting shocked / lightning-struck / sky-gazing!
          if (scBeat?.cameraTarget === 'bg_shock') {
            activeYaw = Math.atan2(-0.22 - st.pos[0], 0.4 - st.pos[2]);
          } else if (scBeat?.cameraTarget === 'bg_lookup') {
            activeYaw = Math.atan2(-3.15 - st.pos[0], -1.35 - st.pos[2]);
          } else if (scBeat?.beatEffect === 'lightning') {
            activeYaw = Math.atan2(
              characterRig.group.position.x - st.pos[0],
              characterRig.group.position.z - st.pos[2],
            );
          } else {
            activeYaw = Math.atan2(-st.pos[0] * 0.45, 2.2 - st.pos[2]);
          }
        } else {
          const st = ex.patrol(t);
          ex.rig.group.position.set(st.pos[0], st.pos[1], st.pos[2]);
          activeYaw = st.yaw;
          patrolWalkPhase = st.walkPhase;
        }
      } else if (isGymEp3) {
        // Episode 3 Gym dynamic extras choreography (E1=0 green, E3=1 yellow, E2=2 purple, E4=3 pink)
        // Give extras lively varied facial expressions by default instead of static blank faces
        const livelyCycle: ScientistDrawState['expression'][] =
          exIdx === 0
            ? ['hyped', 'strained', 'happy']
            : exIdx === 1
              ? ['strained', 'focused', 'proud']
              : exIdx === 2
                ? ['proud', 'hyped', 'strained']
                : ['happy', 'proud', 'eureka'];
        const livelyExpr = livelyCycle[Math.floor((et * 0.45 + exIdx) % livelyCycle.length)];
        let ep3Pose: ScientistDrawState['pose'] = scBeat?.bgExtrasPose ?? ex.pose;
        let ep3Expr: ScientistDrawState['expression'] = scBeat?.bgExtrasExpression ?? livelyExpr;
        let ep3Prop: ScientistDrawState['prop'] = ex.heldProp;
        let px = ex.basePos[0];
        let py = ex.basePos[1];
        let pz = ex.basePos[2];
        let pyaw = ex.facingYaw;

        if (sceneId === 8) {
          // Scene 08: All 4 extras turn toward Klien doing push-ups with amazed "WOW!" reactions
          const posArr = ex.standOffPos ?? ex.basePos;
          px = posArr[0];
          py = posArr[1];
          pz = posArr[2];
          ep3Pose = exIdx % 2 === 0 ? 'point_up' : 'drop_jaw';
          ep3Expr = exIdx % 2 === 0 ? 'eureka' : 'hyped';
          ep3Prop = 'none';
          pyaw = Math.atan2(characterRig.group.position.x - px, characterRig.group.position.z - pz);
        } else if (sceneId === 13 && exIdx === 1) {
          // E3 yellow walks past background with rolled towel/mat
          ep3Pose = 'walk';
          ep3Prop = 'rolled_mat';
          ep3Expr = 'happy';
          px = THREE.MathUtils.lerp(-2.1, 1.4, u);
          pz = -1.65;
          pyaw = Math.PI * 0.5;
        } else if ((sceneId === 16 || sceneId === 17 || sceneId === 19) && exIdx === 3) {
          // E4 pink freezes & drops jaw staring at Klien's soda
          ep3Pose = 'drop_jaw';
          ep3Expr = 'shocked';
          ep3Prop = 'none';
          pyaw = 0.85;
        } else if (sceneId === 24 || sceneId === 25) {
          // All 4 background extras visibly shocked watching Klien pick up the mega barbell!
          const posArr = ex.standOffPos ?? ex.basePos;
          px = posArr[0];
          py = posArr[1];
          pz = posArr[2];
          ep3Pose = 'drop_jaw';
          ep3Expr = 'shocked';
          ep3Prop = 'none';
          pyaw = Math.atan2(characterRig.group.position.x - px, characterRig.group.position.z - pz);
        } else if (sceneId === 26) {
          // Finale shockwave knockback — all extras visibly shocked!
          ep3Expr = 'shocked';
          ep3Prop = 'none';
          if (exIdx === 0) {
            // E1 flung off treadmill
            ep3Pose = 'blown_back';
            px = 1.65 + u * 0.45;
            py = 0;
            pz = -1.85 + u * 0.35;
            pyaw = -0.6;
          } else if (exIdx === 1) {
            // E3 toppled off cable machine
            ep3Pose = 'blown_back';
            px = -1.45 - u * 0.35;
            py = 0;
            pz = -1.95;
            pyaw = 0.5;
          } else {
            // E2 & E4 shielding eyes in shock
            ep3Pose = 'shield_eyes';
            pyaw = Math.atan2(characterRig.group.position.x - px, characterRig.group.position.z - pz);
          }
        } else if (isReacting) {
          const posArr = ex.standOffPos ?? ex.basePos;
          px = posArr[0];
          py = posArr[1];
          pz = posArr[2];
          pyaw = Math.atan2(characterRig.group.position.x - px, characterRig.group.position.z - pz);
          ep3Prop = 'none';
        }

        ex.rig.group.position.set(px, py, pz);
        ex.rig.update(
          {
            expression: ep3Expr,
            pose: ep3Pose,
            blink: Math.sin(et * 2.1) > 0.965,
            hat: false,
            prop: ep3Prop,
            walkPhase:
              ep3Pose === 'cardio_run'
                ? et * 7.2
                : ep3Pose === 'lat_pulldown'
                  ? t * 2.2
                  : ep3Pose === 'lift' || ep3Pose === 'walk'
                    ? et * 4.2
                    : et * 2.8,
            headTilt: Math.sin(et * 2.4) * 0.07,
            talkPulse: sceneId === 8 ? Math.sin(et * 12) * 0.5 + 0.5 : 0,
            facingYaw: pyaw,
            squashY: 1.0 + Math.abs(Math.sin(et * 2.8)) * 0.02,
            torsoLean: 0,
            appearance: ex.appearance,
          },
          cameraPos,
        );
        return;
      } else {
        const posArr = isReacting && theme !== 'city_street' && ex.standOffPos ? ex.standOffPos : ex.basePos;
        ex.rig.group.position.set(posArr[0], posArr[1], posArr[2]);
        activeYaw =
          isReacting && theme !== 'city_street'
            ? Math.atan2(-ex.rig.group.position.x, 0.1 - ex.rig.group.position.z)
            : ex.facingYaw;
      }

      const eWalk =
        activePose === 'pec_fly'
          ? t * 2.1
          : activePose === 'lat_pulldown'
            ? t * 2.2
            : activePose === 'elliptical_stride'
              ? t * 3.4
              : activePose === 'collar_shock' || activePose === 'lightning_strike'
                ? et * 7.2
                : activePose === 'deadlift'
                  ? et * 3.2
                  : activePose === 'cardio_run'
                    ? et * 7.2
                    : activePose === 'walk' || activePose === 'phone_zombie_walk' || activePose === 'smug_stroll'
                      ? patrolWalkPhase
                      : activePose === 'lift' || activePose === 'head_shake' || activePose === 'reveal_laugh'
                        ? et * 4.2
                        : et * 2.2;
      ex.rig.update(
        {
          expression: activeExpr,
          pose: activePose,
          blink: Math.sin(et * 2.1) > 0.965,
          hat: false,
          prop: activeProp,
          walkPhase: eWalk,
          headTilt: Math.sin(et * 1.9) * 0.04,
          talkPulse,
          facingYaw: activeYaw,
          squashY: 1.0 + Math.abs(Math.sin(et * 2.6)) * 0.015,
          torsoLean: 0,
          appearance: ex.appearance,
        },
        cameraPos,
      );
    });

    if (gymEp3Overlay) {
      if (scBeat?.beatEffect === 'cold_pivot') {
        keyLight.color.set('#e2e8f0');
        keyLight.intensity = 1.72 * keyMul;
        hemiLight.color.set('#cbd5e1');
        hemiLight.groundColor.set('#475569');
        hemiLight.intensity = 1.05 * ambMul;
        backdropUniforms.uTopColor.value.set('#1e293b');
        backdropUniforms.uHorizonColor.value.set('#475569');
        shaftGroup.visible = false;
      } else if (scBeat?.beatEffect === 'red_spotlight') {
        keyLight.color.set('#fecaca');
        keyLight.intensity = 1.45 * keyMul;
        hemiLight.color.set('#94a3b8');
        hemiLight.groundColor.set('#334155');
        hemiLight.intensity = 0.65 * ambMul;
        backdropUniforms.uTopColor.value.set('#1a080c');
        backdropUniforms.uHorizonColor.value.set('#450a0a');
        shaftGroup.visible = false;
      } else if (scBeat?.beatEffect === 'alarm_panic') {
        // Red/green alarm flash ONLY on Scene 21 panic — NEVER tint Scene 22 background green!
        keyLight.color.set(Math.sin(t * 14) > 0 ? '#f87171' : '#86efac');
        keyLight.intensity = 1.85 * keyMul;
        backdropUniforms.uTopColor.value.set('#14291a');
        backdropUniforms.uHorizonColor.value.set('#450a0a');
        shaftGroup.visible = false;
      } else if (sceneId === 9 || sceneId === 10 || sceneId === 14 || sceneId === 15) {
        // Soft cool-clean daylight for Trainer's imagination beats
        keyLight.color.set('#f0f9ff');
        keyLight.intensity = 2.0 * keyMul;
        hemiLight.color.set('#dbeafe');
        hemiLight.groundColor.set('#64748b');
        hemiLight.intensity = 1.32 * ambMul;
        backdropUniforms.uTopColor.value.set('#3b82f6');
        backdropUniforms.uHorizonColor.value.set('#bfdbfe');
        shaftGroup.visible = false;
      } else {
        // Crisp, clean neutral-warm indoor gym lighting (NOT overly orange!)
        keyLight.color.set('#fffbf5');
        keyLight.intensity = 2.05 * keyMul;
        hemiLight.color.set('#e2e8f0');
        hemiLight.groundColor.set('#64748b');
        hemiLight.intensity = 1.28 * ambMul;
        rimLight.color.set('#fde68a');
        rimLight.intensity = 0.72;
        backdropUniforms.uTopColor.value.set('#334155');
        backdropUniforms.uHorizonColor.value.set('#94a3b8');
        shaftGroup.visible = false;
      }
      gymEp3Overlay.update(
        t,
        u,
        sceneId,
        scBeat,
        characterRig.group.position,
        secondaryRig.group.position,
      );
    }

    if (lightningGroup) {
      const showBolt = !isLivingRoom && !isSpaceEarth && scBeat?.beatEffect === 'lightning';
      lightningGroup.visible = showBolt && Math.sin(t * 28) > -0.35;
      if (showBolt) {
        lightningGroup.position.set(characterRig.group.position.x, 0, characterRig.group.position.z);
        lightningGroup.rotation.y = Math.sin(t * 19) * 0.25;
      }
    }
    if (shockHaloMesh) {
      const showShock = !isLivingRoom && !isSpaceEarth && (scBeat?.beatEffect === 'shock' || scBeat?.beatEffect === 'lightning');
      shockHaloMesh.visible = showShock && Math.sin(t * 32) > -0.45;
      if (showShock) {
        const targetPos =
          (scBeat?.cameraTarget === 'bg_row' || scBeat?.cameraTarget === 'bg_shock') && bgExtraRigs[3]
            ? bgExtraRigs[3].rig.group.position
            : characterRig.group.position;
        shockHaloMesh.position.set(
          targetPos.x,
          1.08 + Math.sin(t * 22) * 0.06,
          targetPos.z,
        );
        shockHaloMesh.scale.setScalar(0.95 + Math.sin(t * 26) * 0.24);
      }
    }

    characterRig.update(sciState, cameraPos);

    // Apply switchable Plan B Comic Halftone Stickman Style & thin limbs to modular episode characters
    updateOutlineBoilState(rawT, isPlanBStylePreset(stickStyle.preset) ? 0.0085 : 0);
    characterRig.applyStickmanStyle(
      stickStyle,
      t,
      modDt,
      sciState.expression,
      sciState.talkPulse > 0.35,
      sciState.blink,
      0,
    );
    if (secondaryRig.group.visible) {
      secondaryRig.applyStickmanStyle(
        stickStyle,
        t,
        modDt,
        sciState.expression,
        false,
        Math.sin(t * 2.2) > 0.96,
        1,
      );
    }
    for (let i = 0; i < bgExtraRigs.length; i++) {
      if (bgExtraRigs[i].rig.group.visible) {
        bgExtraRigs[i].rig.applyStickmanStyle(
          stickStyle,
          t,
          modDt,
          'focused',
          false,
          Math.sin(t * 2.1 + i) > 0.965,
          i + 2,
        );
      }
    }
  };

  const syncBillboardsToCamera = (cameraPos: THREE.Vector3) => {
    characterRig.syncBillboardYaw(cameraPos);
    if (secondaryRig.group.visible) {
      secondaryRig.syncBillboardYaw(cameraPos);
    }
    bgExtraRigs.forEach((ex) => ex.rig.syncBillboardYaw(cameraPos));
    livingRoomViewers.forEach((vw) => vw.rig.syncBillboardYaw(cameraPos));
  };

  const dispose = () => {
    characterRig.dispose();
    secondaryRig.dispose();
    gymEp3Overlay?.dispose();
    bgExtraRigs.forEach((ex) => ex.rig.dispose());
    livingRoomViewers.forEach((vw) => vw.rig.dispose());
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.geometry.userData?.isSharedResource) {
        obj.geometry.dispose();
      }
    });
    disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  };

  const colliders: ClippingCollider[] = [
    {
      id: 'scientist',
      label: project.character.name || 'Primary Character',
      kind: 'character',
      object: characterRig.group,
      editableId: 'scientist',
      useSubMeshes: true,
    },
    {
      id: 'secondary_actor',
      label: isGymEp3 ? 'Trainer' : 'Secondary Actor',
      kind: 'character',
      object: secondaryRig.group,
      useSubMeshes: true,
    },
    ...bgExtraRigs.map((ex, idx) => ({
      id: `bg_extra_${idx}`,
      label: ex.appearance?.name || `Extra #${idx + 1}`,
      kind: 'character' as const,
      object: ex.rig.group,
      useSubMeshes: true,
    })),
    ...builtProps.map((p) => ({
      id: p.id,
      label: p.label,
      kind: 'prop' as const,
      object: p.built.group,
      editableId: p.id,
      useSubMeshes: true,
    })),
    ...bgMachineColliders,
    ...(gymEp3Overlay?.solidEquipment ?? []),
  ];

  return {
    root,
    scientist: characterRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    getActiveBoxesForScene,
    getFocusContext,
    colliders,
    floorY: 0,
    petriUniforms,
    backdropUniforms,
    keyLight,
    hemiLight,
    rimLight,
    updateAtTime,
    syncBillboardsToCamera,
    updateSignText,
    dispose,
  };
}
