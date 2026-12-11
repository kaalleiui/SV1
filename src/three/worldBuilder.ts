import * as THREE from 'three';
import {
  addInkOutline,
  createBackdropShader,
  createPetriDishShaderMaterial,
  createToonGradient,
  PetriShaderUniforms,
} from './shaders';
import { drawMicrobeCard, ScientistCardRig, ScientistDrawState } from './toonCast';
import type { CameraFocusContext } from './cameraMath';
import { LightPresetKey } from '../story/penicillinData';
import {
  DirectorOverrides,
  EDITABLE_OBJECT_LABELS,
  EditableObjectId,
  getLightingOverride,
  getObjectOverride,
} from '../story/directorStore';
import type { PropAssetId } from '../story/studioTypes';
import { buildPropMesh, BuiltProp } from './modularProps';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import type { ClippingCollider } from './clippingDebugger';

function makeWoodPlankTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#a86b3e';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8; i++) {
    const y = i * 64;
    ctx.fillStyle = i % 2 === 0 ? '#b27445' : '#9c6036';
    ctx.fillRect(0, y, 512, 62);
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, y + 61, 512, 3);
    const jx = ((i * 173) % 360) + 60;
    ctx.fillRect(jx, y, 3, 64);
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function makeTileTexture(c1: string, c2: string, seam: string): THREE.CanvasTexture {
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, 256, 256);
  const step = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
): THREE.CanvasTexture {
  const c = create2dCanvas(512, 256);
  const ctx = get2dContext(c);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#241726';
  ctx.lineWidth = 14;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = accent;
  ctx.fillRect(24, 24, 464, 18);

  ctx.fillStyle = fg;
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, 118);

  ctx.font = 'bold 30px sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(subtitle, 256, 188);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCalendarTexture(month: string, day: string, highlight: string): THREE.CanvasTexture {
  const c = create2dCanvas(256, 320);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 320);

  ctx.fillStyle = highlight;
  ctx.fillRect(0, 0, 256, 86);

  ctx.strokeStyle = '#241726';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, 244, 308);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(month, 128, 56);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 130px sans-serif';
  ctx.fillText(day, 128, 224);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(128, 128);
  const ctx = get2dContext(c);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 14, 28, 0.56)');
  grad.addColorStop(0.55, 'rgba(18, 14, 28, 0.24)');
  grad.addColorStop(1, 'rgba(18, 14, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLightShaftTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(128, 256);
  const ctx = get2dContext(c);
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0, 'rgba(255, 244, 210, 0.42)');
  vGrad.addColorStop(0.55, 'rgba(255, 240, 200, 0.16)');
  vGrad.addColorStop(1, 'rgba(255, 240, 200, 0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 128, 256);

  // Soft horizontal falloff mask via destination-in
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.35, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.65, 'rgba(0,0,0,1)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeEffectCardMesh(
  kind: 'bacteria' | 'mold' | 'question' | 'eureka',
  mood: 'smug' | 'panicked' | 'chill' | 'glow',
  size = 0.42,
): THREE.Mesh {
  const c = create2dCanvas(256, 256);
  drawMicrobeCard(c, kind, mood);
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
}

export interface TimeRewindVisualState {
  active: boolean;
  desaturate: number;
  rippleRadius: number;
  rippleStrength: number;
  rippleWorldOrigin: THREE.Vector3;
  time: number;
  exemptObject: THREE.Object3D | null;
}

export interface WorldHandles {
  root: THREE.Group;
  scientist: ScientistCardRig;
  editableObjects: Record<EditableObjectId, THREE.Object3D>;
  editableLabels?: Record<string, string>;
  getSceneEditableIds?: (sceneId: number) => EditableObjectId[];
  baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  >;
  getActiveBoxesForScene: (sceneId: number, visualStage?: number) => THREE.Box3[];
  getFocusContext?: (sceneId: number, visualStage?: number) => CameraFocusContext;
  getTimeRewindState?: () => TimeRewindVisualState | null;
  colliders?: ClippingCollider[];
  floorY?: number;
  floorZones?: import('./collisionMath').FloorSurfaceZone[];
  getMotionDebugSnapshots?: () => import('./animeAnimationEngine').RigMotionDebugSnapshot[];
  petriUniforms: PetriShaderUniforms;
  backdropUniforms: {
    uTopColor: THREE.IUniform<THREE.Color>;
    uHorizonColor: THREE.IUniform<THREE.Color>;
  };
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.PointLight;
  updateAtTime: (
    t: number,
    sceneId: number,
    u: number,
    preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    isSpeaking: boolean,
    overrides?: DirectorOverrides,
    visualStage?: number,
  ) => void;
  syncBillboardsToCamera?: (cameraPos: THREE.Vector3) => void;
  updateSignText?: (title: string, subtitle: string) => void;
  dispose: () => void;
}

const LIGHT_PRESETS: Record<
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
    windowSpotIntensity: number;
  }
> = {
  london_day: {
    top: '#2a5599',
    horizon: '#b8d4ee',
    fog: '#adc9e3',
    keyColor: '#ffe7bd',
    keyIntensity: 2.35,
    hemiSky: '#7fb5ea',
    hemiGround: '#322b44',
    hemiIntensity: 0.56,
    rimColor: '#fde68a',
    rimIntensity: 2.2,
    shaftOpacity: 0.55,
    shaftColor: '#fff1c9',
    windowSpotIntensity: 18,
  },
  vacation_golden: {
    top: '#523c78',
    horizon: '#ffbe70',
    fog: '#e2a66e',
    keyColor: '#ffaa4f',
    keyIntensity: 2.65,
    hemiSky: '#e8a274',
    hemiGround: '#2c2246',
    hemiIntensity: 0.52,
    rimColor: '#ff8e3c',
    rimIntensity: 2.8,
    shaftOpacity: 0.72,
    shaftColor: '#ffd080',
    windowSpotIntensity: 22,
  },
  sep3_cool: {
    top: '#21395e',
    horizon: '#80a8cc',
    fog: '#7b9ec0',
    keyColor: '#dbeafe',
    keyIntensity: 2.15,
    hemiSky: '#7ab2f0',
    hemiGround: '#252f46',
    hemiIntensity: 0.55,
    rimColor: '#34d399',
    rimIntensity: 3.1,
    shaftOpacity: 0.34,
    shaftColor: '#c7e3ff',
    windowSpotIntensity: 13,
  },
  macro_dish: {
    top: '#11203a',
    horizon: '#264666',
    fog: '#1e3852',
    keyColor: '#e0f2fe',
    keyIntensity: 1.95,
    hemiSky: '#53b7d8',
    hemiGround: '#161f32',
    hemiIntensity: 0.48,
    rimColor: '#10b981',
    rimIntensity: 3.8,
    shaftOpacity: 0.16,
    shaftColor: '#99f6e4',
    windowSpotIntensity: 8,
  },
  eureka_spark: {
    top: '#222d54',
    horizon: '#6883b8',
    fog: '#4f6899',
    keyColor: '#fef08a',
    keyIntensity: 2.45,
    hemiSky: '#98ccf5',
    hemiGround: '#241f57',
    hemiIntensity: 0.52,
    rimColor: '#fbbf24',
    rimIntensity: 4.0,
    shaftOpacity: 0.42,
    shaftColor: '#fef08a',
    windowSpotIntensity: 16,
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
    windowSpotIntensity: 2,
  },
  thermal_split: {
    top: '#1b3158',
    horizon: '#6d96c2',
    fog: '#5e82a8',
    keyColor: '#ffd28a',
    keyIntensity: 2.25,
    hemiSky: '#6ec4f2',
    hemiGround: '#452b23',
    hemiIntensity: 0.54,
    rimColor: '#38bdf8',
    rimIntensity: 3.3,
    shaftOpacity: 0.3,
    shaftColor: '#fde68a',
    windowSpotIntensity: 14,
  },
  hero_penicillin: {
    top: '#2e3869',
    horizon: '#f7c177',
    fog: '#dba76c',
    keyColor: '#ffe09e',
    keyIntensity: 2.7,
    hemiSky: '#f5d27a',
    hemiGround: '#2b2042',
    hemiIntensity: 0.58,
    rimColor: '#fbbf24',
    rimIntensity: 4.5,
    shaftOpacity: 0.68,
    shaftColor: '#ffe599',
    windowSpotIntensity: 24,
  },
};

export function buildPenicillinWorld(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  rigVersion: 'v1' | 'v2' = 'v2',
  customPropIds: PropAssetId[] = [],
): WorldHandles {
  const root = new THREE.Group();
  scene.add(root);

  const toonGrad = createToonGradient([115, 190, 255]);
  const contactTex = makeContactShadowTexture();
  const shaftTex = makeLightShaftTexture();
  const disposables: { dispose: () => void }[] = [toonGrad, contactTex, shaftTex];

  const woodTex = makeWoodPlankTexture();
  const tileTex = makeTileTexture('#d8e3eb', '#c6d5e0', '#607385');
  const basementTileTex = makeTileTexture('#335b66', '#294c57', '#13272e');
  const londonSignTex = makeSignTexture('LONDON 1928', 'STAPH BACTERIA LAB', '#f8fafc', '#1e293b', '#dc2626');
  const basementSignTex = makeSignTexture('LAB JAMUR', 'LANTAI BAWAH · 18°C', '#ecfeff', '#164e63', '#0d9488');
  const calAugTex = makeCalendarTexture('AUG', '12', '#dc2626');
  const calSepTex = makeCalendarTexture('SEP', '3', '#0d9488');
  disposables.push(
    woodTex,
    tileTex,
    basementTileTex,
    londonSignTex,
    basementSignTex,
    calAugTex,
    calSepTex,
  );

  const toon = (color: number | string, opts: Partial<THREE.MeshToonMaterialParameters> = {}) => {
    const mat = new THREE.MeshToonMaterial({
      color,
      gradientMap: toonGrad,
      ...opts,
    });
    disposables.push(mat);
    return mat;
  };

  const addContactShadow = (parent: THREE.Object3D, w: number, d: number, y = 0.005, opacity = 0.65) => {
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

  // Sky / Window Backdrop Sphere
  const { material: backdropMat, uniforms: backdropUniforms } = createBackdropShader();
  disposables.push(backdropMat);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), backdropMat);
  root.add(skyDome);

  // Layered Atmospheric Lighting Rig (Colored Hemisphere + Key Shadow Caster + Window Sunbeam Spot + Practicals)
  const hemiLight = new THREE.HemisphereLight(0x7fb5ea, 0x322b44, 0.56);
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

  // Angled Window Sunbeam SpotLight (casts window mullion shadow bars onto floor & workbench!)
  const windowSpot = new THREE.SpotLight(0xfff1c9, 18, 12, Math.PI / 4.8, 0.6, 1.3);
  windowSpot.position.set(-0.2, 3.25, -4.1);
  windowSpot.target.position.set(0.15, 0.95, 0.2);
  if (!isSoftwareGl) {
    windowSpot.castShadow = true;
    windowSpot.shadow.mapSize.set(512, 512);
    windowSpot.shadow.bias = -0.0006;
  }
  scene.add(windowSpot);
  scene.add(windowSpot.target);

  // Overhead Brass Lamp Practical Pool (non-shadow-casting for fast frame budget)
  const pendantPool = new THREE.PointLight(0xffdfb0, 2.6, 5.5, 1.6);
  pendantPool.position.set(0.0, 3.65, 0.05);
  scene.add(pendantPool);

  // Rim / Bio-Glow Accent Light
  const rimLight = new THREE.PointLight(0x34d399, 2.4, 7.5);
  rimLight.position.set(0.15, 1.65, -0.55);
  scene.add(rimLight);

  // ========================
  // UPSTAIRS LAB (y = 0)
  // ========================
  const upstairs = new THREE.Group();
  root.add(upstairs);

  const floorMat = toon('#ffffff', { map: tileTex });
  const floorMain = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.22, 5.15), floorMat);
  floorMain.position.set(0, -0.11, -0.12);
  floorMain.receiveShadow = true;
  upstairs.add(floorMain);

  const wallMat = toon('#d7e1eb');
  const sideWallMat = toon('#c5d3e0');

  const backWallLeft = new THREE.Mesh(new THREE.BoxGeometry(3.15, 5.0, 0.25), wallMat);
  backWallLeft.position.set(-2.825, 2.5, -2.5);
  backWallLeft.receiveShadow = true;
  backWallLeft.castShadow = true;
  upstairs.add(backWallLeft);

  const backWallRight = new THREE.Mesh(new THREE.BoxGeometry(3.35, 5.0, 0.25), wallMat);
  backWallRight.position.set(2.725, 2.5, -2.5);
  backWallRight.receiveShadow = true;
  backWallRight.castShadow = true;
  upstairs.add(backWallRight);

  const backWallBottom = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.15, 0.25), wallMat);
  backWallBottom.position.set(-0.1, 0.575, -2.5);
  backWallBottom.receiveShadow = true;
  backWallBottom.castShadow = true;
  upstairs.add(backWallBottom);

  const backWallTop = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.55, 0.25), wallMat);
  backWallTop.position.set(-0.1, 4.225, -2.5);
  backWallTop.receiveShadow = true;
  backWallTop.castShadow = true;
  upstairs.add(backWallTop);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.0, 7.6), sideWallMat);
  leftWall.position.set(-4.2, 2.5, 1.15);
  leftWall.receiveShadow = true;
  upstairs.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.0, 7.6), sideWallMat);
  rightWall.position.set(4.2, 2.5, 1.15);
  rightWall.receiveShadow = true;
  upstairs.add(rightWall);

  const ceilingMesh = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.24, 7.6), toon('#bac7d6'));
  ceilingMesh.position.set(0, 4.98, 1.15);
  upstairs.add(ceilingMesh);

  const frameMat = toon('#3b2820');
  const beam1 = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.22, 0.24), frameMat);
  beam1.position.set(0, 4.78, -0.5);
  beam1.castShadow = true;
  const beam2 = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.22, 0.24), frameMat);
  beam2.position.set(0, 4.78, 1.4);
  beam2.castShadow = true;
  upstairs.add(beam1, beam2);

  // Hanging Brass Lab Lamp
  const brassMat = toon('#eab308');
  const lampCord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 8), frameMat);
  lampCord.position.set(0.0, 4.45, 0.0);
  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.22, 16, 1, true),
    toon('#1e293b', { side: THREE.DoubleSide }),
  );
  lampShade.position.set(0.0, 3.98, 0.0);
  lampShade.castShadow = true;
  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 12, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.35, 0.75) }),
  );
  lampBulb.position.set(0.0, 3.92, 0.0);
  upstairs.add(lampCord, lampShade, lampBulb);

  const winMullionV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.3, 0.3), frameMat);
  winMullionV.position.set(-0.1, 2.3, -2.5);
  winMullionV.castShadow = true;
  upstairs.add(winMullionV);
  const winMullionH = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.08, 0.3), frameMat);
  winMullionH.position.set(-0.1, 2.3, -2.5);
  winMullionH.castShadow = true;
  upstairs.add(winMullionH);

  // Volumetric Sunbeam Light Shafts streaming through London window
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex,
    color: 0xfff1c9,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(shaftMat);

  const shaftGroup = new THREE.Group();
  const shaft1 = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 3.4), shaftMat);
  shaft1.position.set(-0.05, 1.85, -0.95);
  shaft1.rotation.x = 0.68;
  shaft1.rotation.z = -0.08;
  const shaft2 = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 3.4), shaftMat);
  shaft2.position.set(0.1, 1.85, -0.95);
  shaft2.rotation.x = 0.68;
  shaft2.rotation.y = Math.PI / 5;
  shaftGroup.add(shaft1, shaft2);
  upstairs.add(shaftGroup);

  // London skyline silhouettes framed outside window
  const skylineMat = toon('#4f5d75');
  const bigBenGroup = new THREE.Group();
  bigBenGroup.position.set(-0.55, 0.35, -5.8);
  const towerBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 3.2, 0.56), skylineMat);
  towerBody.position.y = 1.6;
  const towerSpire = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.0, 4), skylineMat);
  towerSpire.rotation.y = Math.PI / 4;
  towerSpire.position.y = 3.7;
  const clockGlow = new THREE.Mesh(
    new THREE.CircleGeometry(0.17, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.25, 0.7) }),
  );
  clockGlow.position.set(0, 2.78, 0.29);
  bigBenGroup.add(towerBody, towerSpire, clockGlow);

  const bldgLeft = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.8), toon('#3e4a61'));
  bldgLeft.position.set(-1.9, 1.2, -6.2);
  const bldgRight = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.1, 0.8), toon('#3e4a61'));
  bldgRight.position.set(1.05, 1.05, -6.3);
  upstairs.add(bigBenGroup, bldgLeft, bldgRight);

  // Wooden Workbench (composite 5-part group, surface at y = 0.95)
  const benchGroup = new THREE.Group();
  benchGroup.position.set(0, 0, 0);
  const woodMat = toon('#ffffff', { map: woodTex });
  const benchTop = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.14, 1.08), woodMat);
  benchTop.position.set(0.25, 0.88, 0.05);
  benchTop.castShadow = true;
  benchTop.receiveShadow = true;
  addInkOutline(benchTop, 1.02);
  benchGroup.add(benchTop);

  for (const lx of [-1.25, 1.75]) {
    for (const lz of [-0.4, 0.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.12), frameMat);
      leg.position.set(lx, 0.44, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      addInkOutline(leg, 1.05);
      benchGroup.add(leg);
    }
  }
  upstairs.add(benchGroup);

  // Right-wall shelf with reagent bottles
  const wallShelf = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.07, 1.6), frameMat);
  wallShelf.position.set(3.92, 2.05, -0.7);
  wallShelf.castShadow = true;
  upstairs.add(wallShelf);
  for (let b = 0; b < 3; b++) {
    const rb = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.28, 12),
      toon(b === 1 ? '#38bdf8' : '#f59e0b'),
    );
    rb.position.set(3.9, 2.22, -1.1 + b * 0.4);
    rb.castShadow = true;
    addInkOutline(rb, 1.06);
    upstairs.add(rb);
  }

  // Composite Brass Microscope (6-part group on bench front-left)
  const scopeGroup = new THREE.Group();
  const baseScopePos = new THREE.Vector3(-0.82, 0.95, 0.1);
  scopeGroup.position.copy(baseScopePos);
  const darkMetalMat = toon('#27272a');

  const scopeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.06, 16), darkMetalMat);
  scopeBase.position.y = 0.03;
  scopeBase.castShadow = true;
  addInkOutline(scopeBase, 1.06);

  const scopeArm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.07), brassMat);
  scopeArm.position.set(-0.08, 0.22, 0);
  scopeArm.rotation.z = -0.15;
  scopeArm.castShadow = true;
  addInkOutline(scopeArm, 1.07);

  const scopeStage = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.22), darkMetalMat);
  scopeStage.position.set(0.02, 0.2, 0);
  scopeStage.castShadow = true;
  addInkOutline(scopeStage, 1.06);

  const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.28, 14), brassMat);
  scopeTube.position.set(0.03, 0.38, 0);
  scopeTube.rotation.z = 0.22;
  scopeTube.castShadow = true;
  addInkOutline(scopeTube, 1.07);

  const scopeEyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.06, 14), darkMetalMat);
  scopeEyepiece.position.set(-0.01, 0.52, 0);
  scopeEyepiece.rotation.z = 0.22;
  scopeEyepiece.castShadow = true;
  addInkOutline(scopeEyepiece, 1.07);

  scopeGroup.add(scopeBase, scopeArm, scopeStage, scopeTube, scopeEyepiece);
  addContactShadow(scopeGroup, 0.46, 0.46, 0.004, 0.62);
  upstairs.add(scopeGroup);

  // Hero Central Petri Dish with Custom GLSL Inhibition-Zone Shader
  const heroDishGroup = new THREE.Group();
  const baseHeroDishPos = new THREE.Vector3(0.0, 0.96, 0.08);
  heroDishGroup.position.copy(baseHeroDishPos);

  const { material: petriShaderMat, uniforms: petriUniforms } = createPetriDishShaderMaterial();
  disposables.push(petriShaderMat);

  const glassRimMat = toon('#bae6fd', { transparent: true, opacity: 0.65 });
  const dishRim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 12, 32), glassRimMat);
  dishRim.rotation.x = Math.PI / 2;
  dishRim.position.y = 0.035;
  dishRim.castShadow = true;
  addInkOutline(dishRim, 1.06);

  const dishBase = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 32), glassRimMat);
  dishBase.position.y = 0.02;
  dishBase.receiveShadow = true;

  const agarDisc = new THREE.Mesh(new THREE.CircleGeometry(0.405, 48), petriShaderMat);
  agarDisc.rotation.x = -Math.PI / 2;
  agarDisc.position.y = 0.045;

  heroDishGroup.add(dishBase, agarDisc, dishRim);
  addContactShadow(heroDishGroup, 0.96, 0.96, -0.004, 0.55);
  upstairs.add(heroDishGroup);

  // Stacked Corner Petri Dishes (moved inward to x = 0.86 so Scene 4 stack fits cleanly inside 9:16 frame!)
  const stackGroup = new THREE.Group();
  const baseStackPos = new THREE.Vector3(0.86, 0.95, -0.06);
  stackGroup.position.copy(baseStackPos);
  const stackDishes: THREE.Group[] = [];
  const stackBacteriaMat = toon('#f59e0b');
  const stackMoldMat = toon('#10b981');

  for (let i = 0; i < 7; i++) {
    const dg = new THREE.Group();
    const ox = Math.sin(i * 1.4) * 0.026;
    const oz = Math.cos(i * 1.1) * 0.024;
    dg.position.set(ox, i * 0.075, oz);
    dg.rotation.y = i * 0.55;

    const dGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.062, 20), glassRimMat);
    dGlass.position.y = 0.031;
    dGlass.castShadow = true;
    dGlass.receiveShadow = true;
    addInkOutline(dGlass, 1.05);

    const dFill = new THREE.Mesh(
      new THREE.CylinderGeometry(0.195, 0.195, 0.024, 20),
      i === 6 ? stackMoldMat : stackBacteriaMat,
    );
    dFill.position.y = 0.035;

    dg.add(dGlass, dFill);
    stackGroup.add(dg);
    stackDishes.push(dg);
  }
  addContactShadow(stackGroup, 0.54, 0.54, 0.004, 0.65);
  upstairs.add(stackGroup);

  // Diegetic Wall Signs + Calendar
  const signLondon = new THREE.Mesh(
    new THREE.PlaneGeometry(1.28, 0.64),
    new THREE.MeshBasicMaterial({ map: londonSignTex }),
  );
  const baseSignPos = new THREE.Vector3(-2.05, 2.55, -2.34);
  signLondon.position.copy(baseSignPos);
  upstairs.add(signLondon);

  const calMat = new THREE.MeshBasicMaterial({ map: calAugTex });
  const wallCalendar = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.7), calMat);
  const baseCalPos = new THREE.Vector3(1.55, 2.45, -2.34);
  wallCalendar.position.copy(baseCalPos);
  upstairs.add(wallCalendar);

  // Lab Door mounted flush on Left Wall
  const doorGroup = new THREE.Group();
  doorGroup.position.set(-4.04, 0, -1.05);
  doorGroup.rotation.y = Math.PI / 2;
  const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.35, 0.1), toon('#7c4d2b'));
  doorMesh.position.y = 1.175;
  doorMesh.castShadow = true;
  doorMesh.receiveShadow = true;
  addInkOutline(doorMesh, 1.03);
  const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 12), brassMat);
  doorKnob.position.set(0.38, 1.08, 0.08);
  doorGroup.add(doorMesh, doorKnob);
  upstairs.add(doorGroup);

  // ========================
  // DOWNSTAIRS MOLD LAB (y = -4.2)
  // ========================
  const basement = new THREE.Group();
  basement.position.set(0, -4.2, 0);
  root.add(basement);

  const bFloor = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.22, 5.4), toon('#ffffff', { map: basementTileTex }));
  bFloor.position.set(0, -0.11, -0.05);
  bFloor.receiveShadow = true;
  basement.add(bFloor);

  const bWall = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.1, 0.25), toon('#264e5a'));
  bWall.position.set(0, 2.05, -2.5);
  bWall.receiveShadow = true;
  basement.add(bWall);

  const bLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.1, 6.2), toon('#1d3e48'));
  bLeftWall.position.set(-4.2, 2.05, 0.5);
  const bRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.1, 6.2), toon('#1d3e48'));
  bRightWall.position.set(4.2, 2.05, 0.5);
  basement.add(bLeftWall, bRightWall);

  const signBasement = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 0.92),
    new THREE.MeshBasicMaterial({ map: basementSignTex }),
  );
  signBasement.position.set(0.15, 2.15, -2.34);
  basement.add(signBasement);

  const bTable = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.2), woodMat);
  bTable.position.set(0.15, 0.9, 0.1);
  bTable.castShadow = true;
  bTable.receiveShadow = true;
  addInkOutline(bTable, 1.03);
  basement.add(bTable);

  const glowMoldMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.5, 1.2) });
  for (let j = -1; j <= 1; j++) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 16), glassRimMat);
    jar.position.set(0.15 + j * 0.65, 1.18, 0.1);
    jar.castShadow = true;
    addInkOutline(jar, 1.06);
    const moldBlob = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 1), glowMoldMat);
    moldBlob.position.set(0.15 + j * 0.65, 1.08, 0.1);
    basement.add(jar, moldBlob);
  }

  const sporeCount = 36;
  const sporeGeom = new THREE.SphereGeometry(0.055, 10, 10);
  const sporeInstanced = new THREE.InstancedMesh(sporeGeom, glowMoldMat, sporeCount);
  sporeInstanced.frustumCulled = false;
  root.add(sporeInstanced);

  // ========================
  // SCENE 8 THERMAL CONTRAST & SCENE 10 HERO PENICILLIN
  // ========================
  const thermalCoolRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.028, 10, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.35, 1.8) }),
  );
  thermalCoolRing.rotation.x = Math.PI / 2;
  thermalCoolRing.position.set(0, 1.05, 0.08);
  thermalCoolRing.visible = false;
  upstairs.add(thermalCoolRing);

  const thermalWarmRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.028, 10, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.95, 0.25) }),
  );
  thermalWarmRing.rotation.x = Math.PI / 2;
  thermalWarmRing.position.set(0, 1.06, 0.08);
  thermalWarmRing.visible = false;
  upstairs.add(thermalWarmRing);

  // Scene 10: Hero Glowing Penicillin Bottle positioned cleanly beside scientist at x = +0.32
  const penicillinGroup = new THREE.Group();
  const basePenicillinPos = new THREE.Vector3(0.32, 0.95, 0.14);
  penicillinGroup.position.copy(basePenicillinPos);
  penicillinGroup.visible = false;

  const bottleGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.21, 0.5, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.05, 0.28) }),
  );
  bottleGlass.position.y = 0.25;
  bottleGlass.castShadow = true;
  addInkOutline(bottleGlass, 1.06);

  const bottleNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.12, 16), brassMat);
  bottleNeck.position.y = 0.55;
  bottleNeck.castShadow = true;
  addInkOutline(bottleNeck, 1.07);

  const bottleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 16), toon('#78350f'));
  bottleCap.position.y = 0.65;
  bottleCap.castShadow = true;
  addInkOutline(bottleCap, 1.07);

  const rxLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.19),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture('PENISILIN', 'OBAT AJAIB', '#ffffff', '#0f766e', '#d97706'),
    }),
  );
  rxLabel.position.set(0, 0.25, 0.215);

  penicillinGroup.add(bottleGlass, bottleNeck, bottleCap, rxLabel);
  addContactShadow(penicillinGroup, 0.5, 0.5, 0.004, 0.65);
  upstairs.add(penicillinGroup);

  // 2.5D / 3D Hybrid Scientist + FX Cards
  const scientist = new ScientistCardRig(undefined, rigVersion);
  const baseScientistPos = new THREE.Vector3(-0.52, 0, -1.08);
  scientist.group.position.copy(baseScientistPos);
  root.add(scientist.group);

  const fxQuestion = makeEffectCardMesh('question', 'glow', 0.36);
  fxQuestion.visible = false;
  root.add(fxQuestion);

  const fxEureka = makeEffectCardMesh('eureka', 'glow', 0.38);
  fxEureka.visible = false;
  root.add(fxEureka);

  const fxBacteria = makeEffectCardMesh('bacteria', 'smug', 0.28);
  fxBacteria.visible = false;
  root.add(fxBacteria);

  const fxBacteriaPanic = makeEffectCardMesh('bacteria', 'panicked', 0.28);
  fxBacteriaPanic.visible = false;
  root.add(fxBacteriaPanic);

  const fxMold = makeEffectCardMesh('mold', 'chill', 0.28);
  fxMold.visible = false;
  root.add(fxMold);

  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: scientist.group,
    heroDish: heroDishGroup,
    stackGroup,
    scopeGroup,
    penicillinGroup,
    signLondon,
    wallCalendar,
    benchGroup,
  };

  const baseTransforms: Record<EditableObjectId, { pos: THREE.Vector3; rotY: number; scale: number }> = {
    scientist: { pos: baseScientistPos.clone(), rotY: 0, scale: 1 },
    heroDish: { pos: baseHeroDishPos.clone(), rotY: 0, scale: 1 },
    stackGroup: { pos: baseStackPos.clone(), rotY: 0, scale: 1 },
    scopeGroup: { pos: baseScopePos.clone(), rotY: 0, scale: 1 },
    penicillinGroup: { pos: basePenicillinPos.clone(), rotY: 0, scale: 1 },
    signLondon: { pos: baseSignPos.clone(), rotY: 0, scale: 1 },
    wallCalendar: { pos: baseCalPos.clone(), rotY: 0, scale: 1 },
    benchGroup: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
  };

  const editableLabels: Record<string, string> = {
    ...EDITABLE_OBJECT_LABELS,
  };

  const extraBuiltProps: { id: string; built: BuiltProp }[] = [];
  customPropIds.forEach((pid, idx) => {
    const built = buildPropMesh(pid, toonGrad);
    disposables.push(...built.disposables);
    const id = `prop_${idx + 1}`;
    const side = idx % 2 === 0 ? -1 : 1;
    const tier = Math.floor(idx / 2);
    const basePos = new THREE.Vector3(side * (1.42 + tier * 0.45), 0, -0.35 + tier * 0.55);
    built.group.position.copy(basePos);
    addContactShadow(built.group, 0.55, 0.55, 0.004, 0.55);
    root.add(built.group);
    editableObjects[id] = built.group;
    editableLabels[id] = pid.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    baseTransforms[id] = { pos: basePos.clone(), rotY: 0, scale: 1 };
    extraBuiltProps.push({ id, built });
  });

  const editableIds: EditableObjectId[] = Object.keys(editableObjects);
  const _dummy = new THREE.Object3D();
  const _targetColor = new THREE.Color();
  const _boxPool: THREE.Box3[] = [];
  let lastCalIsSep = false;

  const getActiveBoxesForScene = (sceneId: number, visualStage?: number): THREE.Box3[] => {
    const stage = visualStage ?? sceneId;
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
    if (stage === 1) {
      if (sceneId === 2) {
        pushObj(scientist.group);
        pushObj(scopeGroup);
      } else if (sceneId === 3) {
        pushObj(scientist.group);
      } else {
        pushObj(scientist.group);
        pushObj(scopeGroup);
        pushObj(heroDishGroup);
      }
    } else if (stage === 2) {
      if (sceneId === 5) {
        pushObj(stackGroup);
      } else {
        pushObj(scientist.group);
        pushObj(stackGroup);
      }
    } else if (stage === 3) {
      pushObj(scientist.group);
      pushObj(doorGroup);
    } else if (stage === 4) {
      pushObj(scientist.group);
      pushObj(stackGroup);
      if (sceneId === 7) pushObj(wallCalendar);
    } else if (stage === 5) {
      pushObj(heroDishGroup);
      pushObj(fxMold);
    } else if (stage === 6) {
      if (sceneId === 13) {
        pushObj(heroDishGroup);
      } else {
        pushObj(scientist.group);
      }
    } else if (stage === 8) {
      pushObj(heroDishGroup);
      if (sceneId === 8) pushObj(scientist.group);
    } else if (stage === 9) {
      pushObj(heroDishGroup);
      pushObj(fxMold);
      pushObj(fxBacteriaPanic);
    } else if (stage === 10) {
      pushObj(scientist.group);
      pushObj(penicillinGroup);
    }
    extraBuiltProps.forEach((p) => pushObj(p.built.group));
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

  const getFocusContext = (sceneId: number, visualStage?: number): CameraFocusContext => {
    const stage = visualStage ?? sceneId;
    scientist.getHeadWorldPosition(_focusHead);
    scientist.getChestWorldPosition(_focusChest);
    if (stage === 5 || stage === 9 || sceneId === 13) {
      heroDishGroup.updateWorldMatrix(true, false);
      heroDishGroup.getWorldPosition(_focusProp);
    } else if (stage === 10 && penicillinGroup.visible) {
      penicillinGroup.updateWorldMatrix(true, false);
      penicillinGroup.getWorldPosition(_focusProp);
    } else {
      scientist.getPropWorldPosition(_focusProp);
    }
    return _focusCtx;
  };

  const updateAtTime = (
    t: number,
    sceneId: number,
    u: number,
    preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    isSpeaking: boolean,
    overrides?: DirectorOverrides,
    visualStage?: number,
  ) => {
    const stage = visualStage ?? sceneId;
    const lp = LIGHT_PRESETS[preset];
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

    // Apply key light spherical angles from lighting override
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
    windowSpot.intensity = lp.windowSpotIntensity * keyMul;
    pendantPool.intensity = stage === 7 ? 0.6 : 2.6 * keyMul;

    const finalShaftOpacity = Math.max(0, Math.min(1, lp.shaftOpacity * shaftMul));
    shaftGroup.visible = stage !== 7 && finalShaftOpacity > 0.02;
    shaftMat.opacity = finalShaftOpacity;
    shaftMat.color.set(lp.shaftColor);

    const isSep = stage >= 4;
    if (isSep !== lastCalIsSep) {
      lastCalIsSep = isSep;
      calMat.map = isSep ? calSepTex : calAugTex;
      calMat.needsUpdate = true;
    }

    // Update Petri Dish Shader Uniforms
    petriUniforms.uTime.value = t;
    if (stage <= 3) {
      petriUniforms.uMoldGrowth.value = 0.0;
      petriUniforms.uZoneRadius.value = 0.0;
      petriUniforms.uBacteriaGrowth.value = 1.0;
      petriUniforms.uWavePulse.value = 0.0;
      petriUniforms.uThermalMix.value = 0.75;
    } else if (stage === 4) {
      if (sceneId === 7) {
        petriUniforms.uMoldGrowth.value = 0.25 + u * 0.2;
        petriUniforms.uZoneRadius.value = 0.08 * u;
      } else {
        petriUniforms.uMoldGrowth.value = Math.min(1, 0.45 + u * 0.55);
        petriUniforms.uZoneRadius.value = 0.1 + u * 0.48;
      }
      petriUniforms.uBacteriaGrowth.value = 1.0;
      petriUniforms.uWavePulse.value = 0.35;
      petriUniforms.uThermalMix.value = 0.45;
    } else if (stage === 5) {
      petriUniforms.uMoldGrowth.value = 1.0;
      petriUniforms.uZoneRadius.value =
        sceneId === 9 ? 0.6 + u * 0.25 : 0.85 + 0.15 * Math.sin(u * Math.PI);
      petriUniforms.uBacteriaGrowth.value = 1.0;
      petriUniforms.uWavePulse.value = 0.65;
      petriUniforms.uThermalMix.value = 0.35;
    } else if (stage === 6) {
      petriUniforms.uMoldGrowth.value = 1.0;
      petriUniforms.uZoneRadius.value = 1.0;
      petriUniforms.uBacteriaGrowth.value = 1.0;
      petriUniforms.uWavePulse.value =
        sceneId === 12 || sceneId === 13 || (sceneId === 6 && u > 0.42) ? 1.45 : 0.45;
      petriUniforms.uThermalMix.value = 0.4;
    } else if (stage === 8) {
      const isWarm = sceneId === 16 || (sceneId === 8 && u >= 0.5);
      petriUniforms.uThermalMix.value = isWarm ? 0.92 : 0.15;
      petriUniforms.uMoldGrowth.value = isWarm ? 1.0 : 0.45 + u * 0.55;
      petriUniforms.uZoneRadius.value = isWarm ? 0.95 : 0.45 + u * 0.5;
      petriUniforms.uBacteriaGrowth.value = isWarm ? 0.45 + u * 0.55 : 0.28;
      petriUniforms.uWavePulse.value = 0.8;
    } else if (stage === 9) {
      if (sceneId === 17) {
        petriUniforms.uMoldGrowth.value = u * 0.45;
        petriUniforms.uZoneRadius.value = u * 0.18;
        petriUniforms.uBacteriaGrowth.value = 0.08;
      } else if (sceneId === 18) {
        petriUniforms.uMoldGrowth.value = 0.45 + 0.55 * Math.min(1, u / 0.72);
        petriUniforms.uZoneRadius.value = 0.18 + 0.82 * u;
        petriUniforms.uBacteriaGrowth.value = 0.12;
      } else if (sceneId === 19) {
        petriUniforms.uMoldGrowth.value = 1.0;
        petriUniforms.uZoneRadius.value = 1.0;
        petriUniforms.uBacteriaGrowth.value = 0.15 + 0.85 * u;
      } else {
        petriUniforms.uMoldGrowth.value = Math.min(1.0, u / 0.42);
        petriUniforms.uZoneRadius.value = Math.min(1.0, Math.max(0, (u - 0.12) / 0.42));
        petriUniforms.uBacteriaGrowth.value = Math.min(1.0, Math.max(0.08, (u - 0.45) / 0.48));
      }
      petriUniforms.uWavePulse.value = 1.35;
      petriUniforms.uThermalMix.value = 0.55;
    } else {
      petriUniforms.uMoldGrowth.value = 1.0;
      petriUniforms.uZoneRadius.value = 1.0;
      petriUniforms.uBacteriaGrowth.value = 0.85;
      petriUniforms.uWavePulse.value = 0.9;
      petriUniforms.uThermalMix.value = 0.65;
    }

    // Stacked Corner Petri Dishes
    stackDishes.forEach((dg, idx) => {
      if (stage === 2) {
        if (sceneId === 4) {
          dg.visible = idx < 3;
          dg.position.y = idx * 0.075;
        } else {
          const threshold = idx / 7;
          dg.visible = u >= threshold * 0.82;
          const localDrop = Math.min(1, Math.max(0, (u - threshold * 0.82) / 0.18));
          dg.position.y = idx * 0.075 + (1 - localDrop) * 0.38;
        }
      } else {
        dg.visible = true;
        dg.position.y = idx * 0.075;
      }
    });

    // Thermal Rings
    thermalCoolRing.visible =
      stage === 8 && (sceneId === 15 || (sceneId === 8 && u < 0.56));
    thermalWarmRing.visible =
      stage === 8 && (sceneId === 16 || (sceneId === 8 && u >= 0.44));
    if (thermalCoolRing.visible) {
      thermalCoolRing.scale.setScalar(0.95 + 0.08 * Math.sin(t * 7));
    }
    if (thermalWarmRing.visible) {
      thermalWarmRing.scale.setScalar(0.95 + 0.08 * Math.cos(t * 7));
    }

    // Spore Helix InstancedMesh
    const showSpores = stage === 7 || stage === 4;
    sporeInstanced.visible = showSpores;
    if (showSpores) {
      for (let i = 0; i < sporeCount; i++) {
        const frac = ((i / sporeCount) + t * 0.28) % 1;
        const sy = -3.2 + frac * 4.5;
        const ang = frac * Math.PI * 5 + i * 0.4;
        const rad = 0.45 + Math.sin(frac * Math.PI) * 0.55;
        _dummy.position.set(
          Math.cos(ang) * rad + 0.65,
          sy,
          Math.sin(ang) * rad + 0.1,
        );
        const sc = 0.6 + 0.6 * Math.sin(frac * Math.PI);
        _dummy.scale.setScalar(sc);
        _dummy.updateMatrix();
        sporeInstanced.setMatrixAt(i, _dummy.matrix);
      }
      sporeInstanced.instanceMatrix.needsUpdate = true;
    }

    // Reset static editable props to base transforms before applying scene animation + Director overrides
    baseTransforms.scientist.pos.set(-0.52, 0, -1.08);
    let sciFacingYaw = 0;
    let sciSquash = 1;
    let sciLean = 0;

    // Penicillin Bottle Payoff (Stage 10)
    penicillinGroup.visible = stage === 10;
    baseTransforms.penicillinGroup.pos.set(
      0.32,
      0.95 + (stage === 10 ? Math.sin(u * Math.PI) * 0.08 : 0),
      0.14,
    );
    baseTransforms.penicillinGroup.rotY = stage === 10 ? Math.sin(u * Math.PI * 0.8) * 0.22 : 0;

    // 2.5D Scientist Acting & Multi-Angle Turnaround Choreography
    const blink = Math.sin(t * 2.1) > 0.965;
    const talkPulse = isSpeaking ? Math.sin(t * 16) * 0.5 + 0.5 : 0;
    let sciState: ScientistDrawState = {
      expression: 'focused',
      pose: 'inspect',
      blink,
      hat: false,
      prop: 'magnifier',
      walkPhase: 0,
      headTilt: Math.sin(t * 2.2) * 0.05,
      talkPulse,
      facingYaw: 0,
      squashY: 1,
      torsoLean: 0,
    };

    scientist.group.visible = stage !== 5 && stage !== 7 && stage !== 9 && sceneId !== 13;

    if (stage === 1) {
      baseTransforms.scientist.pos.set(-0.52, 0, -1.08);
      sciFacingYaw = sceneId === 2 ? -0.22 : sceneId === 3 ? -0.52 : -0.36;
      sciLean = sceneId === 2 ? -0.1 : -0.06;
      sciState = {
        ...sciState,
        expression: sceneId === 3 ? 'happy' : 'focused',
        pose: 'inspect',
        prop: 'magnifier',
        headTilt: -0.06 + Math.sin(t * 2.2) * 0.04,
      };
    } else if (stage === 2) {
      baseTransforms.scientist.pos.set(0.45, 0, -1.08);
      sciFacingYaw = sceneId === 4 ? 0.34 : 0.62;
      sciLean = -0.05;
      sciState = {
        ...sciState,
        expression: 'happy',
        pose: 'stack',
        hat: true,
        prop: 'none',
        walkPhase: t * 3.2,
      };
    } else if (stage === 3) {
      baseTransforms.scientist.pos.set(-1.95 - u * 1.15, 0, -1.05);
      sciFacingYaw = -Math.PI * 0.46; // True side-profile rush toward left door!
      sciLean = -0.14;
      sciSquash = 1.0 + Math.abs(Math.sin(t * 9.5)) * 0.05;
      sciState = {
        ...sciState,
        expression: 'happy',
        pose: 'rush',
        hat: true,
        prop: 'suitcase',
        walkPhase: t * 9.5,
      };
    } else if (stage === 4) {
      baseTransforms.scientist.pos.set(-0.36, 0, -1.08);
      const shocked = sceneId === 8 || (sceneId === 4 && u > 0.45);
      sciFacingYaw = shocked ? 0.44 : 0.18;
      sciSquash = shocked ? 1.06 - Math.exp(-(sceneId === 8 ? u : u - 0.45) * 14) * 0.1 : 1.0;
      sciLean = shocked ? 0.09 : 0.0;
      sciState = {
        ...sciState,
        expression: shocked ? 'shocked' : 'happy',
        pose: shocked ? 'drop_jaw' : 'inspect',
        hat: false,
        prop: 'mug',
        headTilt: shocked ? -0.1 : 0.03,
      };
    } else if (stage === 6) {
      baseTransforms.scientist.pos.set(-0.46, 0, -1.08);
      const eureka = sceneId === 12 || sceneId === 13 || (sceneId === 6 && u >= 0.44);
      sciFacingYaw = eureka ? 0.24 : -0.34;
      sciSquash = eureka ? 1.06 : 0.97;
      sciLean = eureka ? -0.06 : 0.04;
      sciState = {
        ...sciState,
        expression: eureka ? 'eureka' : 'thinking',
        pose: eureka ? 'point_up' : 'scratch',
        prop: 'none',
        headTilt: eureka ? -0.08 : 0.1,
      };
    } else if (stage === 8) {
      baseTransforms.scientist.pos.set(-0.56, 0, -1.08);
      sciFacingYaw = sceneId === 16 || (sceneId === 8 && u >= 0.5) ? 0.35 : -0.35;
      sciLean = -0.05;
      sciState = {
        ...sciState,
        expression: 'thinking',
        pose: 'inspect',
        prop: 'magnifier',
      };
    } else if (stage === 10) {
      baseTransforms.scientist.pos.set(-0.32, 0, -1.08);
      sciFacingYaw = 0.24;
      sciSquash = 1.02 + Math.sin(u * Math.PI) * 0.04;
      sciLean = -0.03;
      sciState = {
        ...sciState,
        expression: 'proud',
        pose: 'present',
        prop: 'penicillin',
        walkPhase: Math.sin(u * Math.PI) * 0.5,
      };
    }

    extraBuiltProps.forEach((p) => {
      p.built.update?.(t);
    });

    // Apply per-scene object overrides cleanly to all editable targets (including custom props)
    for (const id of editableIds) {
      const obj = editableObjects[id];
      const base = baseTransforms[id];
      const ov = overrides ? getObjectOverride(overrides, sceneId, id) : undefined;
      obj.position.set(
        base.pos.x + (ov?.posDelta[0] ?? 0),
        base.pos.y + (ov?.posDelta[1] ?? 0),
        base.pos.z + (ov?.posDelta[2] ?? 0),
      );
      obj.rotation.y = base.rotY + (ov?.rotYDelta ?? 0);
      const sx = base.scale * (ov?.scaleMul ?? 1) * (ov?.scaleXYZ?.[0] ?? 1);
      const sy = base.scale * (ov?.scaleMul ?? 1) * (ov?.scaleXYZ?.[1] ?? 1);
      const sz = base.scale * (ov?.scaleMul ?? 1) * (ov?.scaleXYZ?.[2] ?? 1);
      obj.scale.set(sx, sy, sz);
    }

    if (scientist.group.visible) {
      scientist.update(
        {
          ...sciState,
          facingYaw: sciFacingYaw,
          squashY: sciSquash,
          torsoLean: sciLean,
        },
        cameraPos,
      );
    }

    // Floating 2.5D Microbe & Thought FX Cards
    fxQuestion.visible = sceneId === 11 || (stage === 6 && sceneId === 6 && u < 0.44);
    if (fxQuestion.visible) {
      fxQuestion.position.set(
        scientist.group.position.x + 0.36,
        2.22 + Math.sin(t * 6) * 0.04,
        scientist.group.position.z + 0.16,
      );
      fxQuestion.lookAt(cameraPos);
    }

    fxEureka.visible = sceneId === 12 || (stage === 6 && sceneId === 6 && u >= 0.44);
    if (fxEureka.visible) {
      fxEureka.position.set(
        scientist.group.position.x + 0.34,
        2.24 + Math.sin(t * 9) * 0.05,
        scientist.group.position.z + 0.16,
      );
      fxEureka.lookAt(cameraPos);
    }

    fxMold.visible =
      stage === 5 || sceneId === 18 || sceneId === 19 || (stage === 9 && sceneId === 9 && u > 0.2);
    if (fxMold.visible) {
      fxMold.position.set(
        heroDishGroup.position.x - 0.2,
        heroDishGroup.position.y + 0.24 + Math.sin(t * 4) * 0.03,
        heroDishGroup.position.z - 0.04,
      );
      fxMold.lookAt(cameraPos);
    }

    fxBacteria.visible = sceneId === 16 || (stage === 8 && sceneId === 8 && u >= 0.5);
    if (fxBacteria.visible) {
      fxBacteria.position.set(
        heroDishGroup.position.x + 0.22,
        heroDishGroup.position.y + 0.26 + Math.abs(Math.sin(t * 7)) * 0.04,
        heroDishGroup.position.z - 0.02,
      );
      fxBacteria.lookAt(cameraPos);
    }

    fxBacteriaPanic.visible =
      sceneId === 13 ||
      (stage === 6 && sceneId === 6 && u >= 0.5) ||
      sceneId === 19 ||
      (stage === 9 && sceneId === 9 && u > 0.55) ||
      stage === 10;
    if (fxBacteriaPanic.visible) {
      const flee = stage === 10 ? u * 0.55 : 0;
      fxBacteriaPanic.position.set(
        heroDishGroup.position.x + 0.22 + flee,
        heroDishGroup.position.y + 0.24 + Math.sin(t * 14) * 0.03,
        heroDishGroup.position.z,
      );
      fxBacteriaPanic.lookAt(cameraPos);
    }
  };

  const syncBillboardsToCamera = (cameraPos: THREE.Vector3) => {
    scientist.syncBillboardYaw(cameraPos);
    if (fxQuestion.visible) fxQuestion.lookAt(cameraPos);
    if (fxEureka.visible) fxEureka.lookAt(cameraPos);
    if (fxMold.visible) fxMold.lookAt(cameraPos);
    if (fxBacteria.visible) fxBacteria.lookAt(cameraPos);
    if (fxBacteriaPanic.visible) fxBacteriaPanic.lookAt(cameraPos);
  };

  const dispose = () => {
    scientist.dispose();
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
      label: 'Scientist',
      kind: 'character',
      object: scientist.group,
      editableId: 'scientist',
      useSubMeshes: true,
    },
    {
      id: 'benchGroup',
      label: 'Lab Bench',
      kind: 'equipment',
      object: benchGroup,
      editableId: 'benchGroup',
      useSubMeshes: true,
    },
    {
      id: 'heroDish',
      label: 'Hero Petri Dish',
      kind: 'prop',
      object: heroDishGroup,
      editableId: 'heroDish',
      useSubMeshes: true,
    },
    {
      id: 'stackGroup',
      label: 'Petri Stack',
      kind: 'prop',
      object: stackGroup,
      editableId: 'stackGroup',
      useSubMeshes: true,
    },
    {
      id: 'scopeGroup',
      label: 'Microscope',
      kind: 'prop',
      object: scopeGroup,
      editableId: 'scopeGroup',
      useSubMeshes: true,
    },
    {
      id: 'penicillinGroup',
      label: 'Penicillin Bottle',
      kind: 'prop',
      object: penicillinGroup,
      editableId: 'penicillinGroup',
      useSubMeshes: true,
    },
  ];

  return {
    root,
    scientist,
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
    dispose,
  };
}
