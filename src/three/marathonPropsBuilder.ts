import * as THREE from 'three';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import { createScreenSpaceOutlineMaterial, createToonGradient } from './shaders';

// Zero-GC scratch objects for instanced updates
const _dummy = new THREE.Object3D();
const _tmpCol = new THREE.Color();

export interface MarathonEnvironmentHandles {
  roadGroup: THREE.Group;
  sign100mGroup: THREE.Group;
  km7SignGroup: THREE.Group;
  warungGroup: THREE.Group;
  archGroup: THREE.Group;
  setArchDeflation: (amount01: number) => void;
  updateClockDisplay: (text: string, blinkRed: boolean, visible: boolean) => void;
  finishTapeMesh: THREE.Mesh;
  streetlights: Array<{
    bulbMat: THREE.MeshStandardMaterial;
    haloMesh: THREE.Mesh;
    pointLight?: THREE.PointLight;
  }>;
  setStreetlightPower: (index: number, power01: number) => void;
  nightFinishGroup: THREE.Group;
  floodlightSpot: THREE.SpotLight;
  floodlightBulbMat: THREE.MeshBasicMaterial;
  busGroup: THREE.Group;
  skyMesh: THREE.Mesh;
  skyUniforms: {
    uTop: THREE.IUniform<THREE.Color>;
    uHorizon: THREE.IUniform<THREE.Color>;
  };
  cloudUniforms: {
    uTime: THREE.IUniform<number>;
    uCloudColor: THREE.IUniform<THREE.Color>;
    uShadowColor: THREE.IUniform<THREE.Color>;
    uOpacity: THREE.IUniform<number>;
  };
  hazeMat: THREE.MeshBasicMaterial;
  sunDisc: THREE.Mesh;
  moonDisc: THREE.Mesh;
  dispose: () => void;
}

export interface PickupTruckHandles {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  hazardMats: THREE.MeshBasicMaterial[];
  updateTallyMarks: (count: number) => void;
  setHazards: (on: boolean) => void;
  dispose: () => void;
}

export interface WrapperMoundHandles {
  mesh: THREE.InstancedMesh;
  setProgress: (progress01: number) => void;
  dispose: () => void;
}

export interface CatHandles {
  group: THREE.Group;
  updateWalk: (t: number) => void;
  dispose: () => void;
}

export interface DustPuffHandles {
  group: THREE.Group;
  updateBurst: (u: number, originX: number, originZ: number) => void;
  dispose: () => void;
}

export interface SteamPuffHandles {
  group: THREE.Group;
  updateSteam: (t: number) => void;
  dispose: () => void;
}

export interface HeroWrapPropHandles {
  group: THREE.Group;
  steam: SteamPuffHandles;
  dispose: () => void;
}

export interface SnackBoxHandles {
  group: THREE.Group;
  lidPivot: THREE.Group;
  innerWrap: THREE.Group;
  dispose: () => void;
}

export interface MedalBasketPropHandles {
  group: THREE.Group;
  medalsPile: THREE.Group;
  dispose: () => void;
}

// ============================================================================
// SHARED PROCEDURAL PADANG WRAPPING PAPER TEXTURE (MATCHES USER REFERENCE!)
// White-cream butcher paper with repeating red Minang gonjong logo & stripes
// ============================================================================
let sharedPadangPaperTex: THREE.CanvasTexture | null = null;

export function getPadangWrapperPaperTexture(): THREE.CanvasTexture {
  if (sharedPadangPaperTex) return sharedPadangPaperTex;
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);

  // Soft off-white / cream butcher paper base
  ctx.fillStyle = '#ece9e2';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle paper fiber & crease shading
  ctx.strokeStyle = 'rgba(130, 122, 110, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 88);
  ctx.lineTo(256, 152);
  ctx.moveTo(190, 0);
  ctx.lineTo(42, 256);
  ctx.stroke();

  // Subtle grease spot specks like authentic Padang wrap
  ctx.fillStyle = 'rgba(180, 155, 110, 0.16)';
  ctx.beginPath();
  ctx.arc(118, 134, 14, 0, Math.PI * 2);
  ctx.arc(196, 72, 10, 0, Math.PI * 2);
  ctx.fill();

  // Repeating red Minang Rumah Gadang roof emblem + red decorative lines
  const drawEmblem = (cx: number, cy: number, rot: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = '#b91c1c';
    // Curved Minang gonjong roof silhouette
    ctx.beginPath();
    ctx.moveTo(-26, 6);
    ctx.quadraticCurveTo(-12, 10, 0, 2);
    ctx.quadraticCurveTo(12, 10, 26, 6);
    ctx.lineTo(22, -10);
    ctx.quadraticCurveTo(8, 2, 0, -12);
    ctx.quadraticCurveTo(-8, 2, -22, -10);
    ctx.closePath();
    ctx.fill();

    // Red bold bar accents representing printed stamp pattern (no readable text clutter)
    ctx.fillRect(-24, 14, 48, 5);
    ctx.fillStyle = 'rgba(185, 28, 28, 0.78)';
    ctx.fillRect(-18, 23, 36, 3);
    ctx.fillRect(-22, 29, 44, 3);
    ctx.restore();
  };

  drawEmblem(64, 58, -0.35);
  drawEmblem(192, 68, 0.42);
  drawEmblem(68, 192, 0.38);
  drawEmblem(192, 196, -0.36);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.isSharedResource = true;
  sharedPadangPaperTex = tex;
  return tex;
}

// ============================================================================
// PROCEDURAL TEXTURES (ROAD, FINISH CHECKER, 100M & KM7 SIGNS, CLOCK, TALLY)
// ============================================================================
function createRoadTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#565a62';
  ctx.fillRect(0, 0, 512, 512);

  let seed = 421;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3600; i++) {
    const v = Math.round(70 + rand() * 34);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    ctx.fillRect(rand() * 512, rand() * 512, 3, 3);
  }

  ctx.fillStyle = '#e8ecf2';
  ctx.fillRect(28, 0, 14, 512);
  ctx.fillRect(470, 0, 14, 512);

  ctx.fillStyle = '#facc15';
  for (let y = 24; y < 512; y += 128) {
    ctx.fillRect(248, y, 16, 72);
  }

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 16);
  return tex;
}

function createCheckerTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(256, 64);
  const ctx = get2dContext(c);
  const s = 32;
  for (let y = 0; y < 64; y += s) {
    for (let x = 0; x < 256; x += s) {
      ctx.fillStyle = (x / s + y / s) % 2 === 0 ? '#f8fafc' : '#18181b';
      ctx.fillRect(x, y, s, s);
    }
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createRoadMarkerSignTexture(topLabel: string, bigNumber: string, bgHex = '#15803d'): THREE.CanvasTexture {
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(topLabel, 128, 74);
  ctx.font = bigNumber.length > 2 ? '900 96px monospace' : '900 132px monospace';
  ctx.fillText(bigNumber, 128, 194);
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWarungBannerTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(512, 140);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, 512, 140);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 124);
  // Stylized Minang roof emblem centered on left & right
  const drawRoof = (cx: number) => {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(cx - 28, 84);
    ctx.quadraticCurveTo(cx, 92, cx + 28, 84);
    ctx.lineTo(cx + 22, 52);
    ctx.quadraticCurveTo(cx, 74, cx - 22, 52);
    ctx.closePath();
    ctx.fill();
  };
  drawRoof(64);
  drawRoof(448);

  ctx.fillStyle = '#fef08a';
  ctx.font = '900 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RM PADANG', 256, 72);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawDigitalClock(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  text: string,
  lit: boolean,
): void {
  const ctx = get2dContext(canvas);
  ctx.fillStyle = '#0c0e14';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#291216';
  ctx.font = '900 94px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('88:88:88', 256, 86);
  if (lit) {
    ctx.shadowColor = '#ff2a2a';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ff3b3b';
    ctx.fillText(text, 256, 86);
    ctx.shadowBlur = 0;
  }
}

function drawTallyBoard(canvas: HTMLCanvasElement | OffscreenCanvas, count: number): void {
  const ctx = get2dContext(canvas);
  ctx.fillStyle = '#1e2923';
  ctx.fillRect(0, 0, 320, 200);
  ctx.strokeStyle = '#8b5e34';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 306, 186);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  const clamped = Math.max(0, Math.min(45, count));
  const groups = Math.ceil(clamped / 5);
  let drawn = 0;
  for (let g = 0; g < groups; g++) {
    const col = g % 5;
    const row = Math.floor(g / 5);
    const gx = 28 + col * 56;
    const gy = 34 + row * 72;
    const strokesInGroup = Math.min(5, clamped - drawn);
    for (let s = 0; s < Math.min(4, strokesInGroup); s++) {
      ctx.beginPath();
      ctx.moveTo(gx + s * 10, gy);
      ctx.lineTo(gx + s * 10 - 2, gy + 44);
      ctx.stroke();
    }
    if (strokesInGroup === 5) {
      ctx.beginPath();
      ctx.moveTo(gx - 5, gy + 38);
      ctx.lineTo(gx + 36, gy + 6);
      ctx.stroke();
    }
    drawn += strokesInGroup;
  }
}

// ============================================================================
// COMPOSITE 3D WARUNG NASI PADANG (ROADSIDE MINANG STALL FOR SCENES 6–8)
// ============================================================================
function buildWarungPadang(
  lowSpec: boolean,
  grad: THREE.DataTexture,
  outlineMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const g = new THREE.Group();

  const wallMat = new THREE.MeshToonMaterial({ color: '#f5ead6', gradientMap: grad });
  const trimMat = new THREE.MeshToonMaterial({ color: '#8c2d19', gradientMap: grad });
  const roofMat = new THREE.MeshToonMaterial({ color: '#991b1b', gradientMap: grad });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.45, roughness: 0.35 });
  const woodMat = new THREE.MeshToonMaterial({ color: '#8b5e34', gradientMap: grad });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#dff6ff',
    transparent: true,
    opacity: 0.38,
    roughness: 0.14,
    metalness: 0.1,
    depthWrite: false,
  });
  const plateMat = new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: grad });
  const rendangMat = new THREE.MeshToonMaterial({ color: '#5c2e16', gradientMap: grad });
  const gulaiMat = new THREE.MeshToonMaterial({ color: '#e67e22', gradientMap: grad });
  const greenMat = new THREE.MeshToonMaterial({ color: '#2e7d32', gradientMap: grad });
  const bannerTex = createWarungBannerTexture();
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
  disposables.push(
    wallMat,
    trimMat,
    roofMat,
    goldMat,
    woodMat,
    glassMat,
    plateMat,
    rendangMat,
    gulaiMat,
    greenMat,
    bannerTex,
    bannerMat,
  );

  // Main stall body
  const baseGeo = new THREE.BoxGeometry(3.2, 2.55, 3.8);
  const counterGeo = new THREE.BoxGeometry(0.85, 0.96, 2.8);
  const etalaseGeo = new THREE.BoxGeometry(0.76, 0.92, 2.35);
  const frameGeo = new THREE.BoxGeometry(0.82, 0.06, 2.42);
  const benchGeo = new THREE.BoxGeometry(0.45, 0.44, 2.4);
  const bannerGeo = new THREE.BoxGeometry(0.08, 0.62, 3.1);
  disposables.push(baseGeo, counterGeo, etalaseGeo, frameGeo, benchGeo, bannerGeo);

  const hull = new THREE.Mesh(baseGeo, wallMat);
  hull.position.set(1.3, 1.275, 0);
  hull.castShadow = !lowSpec;
  hull.receiveShadow = true;
  hull.add(new THREE.Mesh(baseGeo, outlineMat));
  g.add(hull);

  // Iconic Minang Gonjong Curved Pointed Roof (left + right sweeping peaks!)
  const roofMainGeo = new THREE.BoxGeometry(3.85, 0.24, 4.35);
  const peakGeo = new THREE.ConeGeometry(0.58, 1.55, 4);
  disposables.push(roofMainGeo, peakGeo);

  const roofBase = new THREE.Mesh(roofMainGeo, roofMat);
  roofBase.position.set(1.15, 2.68, 0);
  roofBase.castShadow = !lowSpec;
  roofBase.add(new THREE.Mesh(roofMainGeo, outlineMat));
  g.add(roofBase);

  // 2 curved-outward Minang roof horns along Z (front & back of stall)
  const hornF = new THREE.Mesh(peakGeo, roofMat);
  hornF.position.set(1.15, 3.32, 1.65);
  hornF.rotation.set(0.32, Math.PI / 4, 0);
  hornF.scale.set(1.35, 1.0, 0.72);
  hornF.add(new THREE.Mesh(peakGeo, outlineMat));

  const hornB = new THREE.Mesh(peakGeo, roofMat);
  hornB.position.set(1.15, 3.32, -1.65);
  hornB.rotation.set(-0.32, Math.PI / 4, 0);
  hornB.scale.set(1.35, 1.0, 0.72);
  hornB.add(new THREE.Mesh(peakGeo, outlineMat));

  const ridgeGeo = new THREE.BoxGeometry(0.42, 0.36, 3.25);
  disposables.push(ridgeGeo);
  const ridge = new THREE.Mesh(ridgeGeo, goldMat);
  ridge.position.set(1.15, 2.95, 0);
  g.add(hornF, hornB, ridge);

  // RM PADANG front signboard facing the road (-X side)
  const banner = new THREE.Mesh(bannerGeo, bannerMat);
  banner.position.set(-0.46, 2.38, 0);
  g.add(banner);

  // Front counter & glass etalase display facing road (-X)
  const counter = new THREE.Mesh(counterGeo, woodMat);
  counter.position.set(-0.22, 0.48, 0);
  counter.castShadow = !lowSpec;
  counter.add(new THREE.Mesh(counterGeo, outlineMat));
  g.add(counter);

  const etalaseTop = new THREE.Mesh(frameGeo, trimMat);
  etalaseTop.position.set(-0.22, 1.88, 0);
  const etalaseShelf = new THREE.Mesh(frameGeo, goldMat);
  etalaseShelf.position.set(-0.22, 1.38, 0);
  g.add(etalaseTop, etalaseShelf);

  // Stacked Nasi Padang ceramic display plates inside etalase!
  const plateGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.04, 12);
  const foodGeo = new THREE.SphereGeometry(0.11, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6);
  disposables.push(plateGeo, foodGeo);
  const dishMats = [rendangMat, gulaiMat, greenMat, rendangMat, gulaiMat];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const py = row === 0 ? 0.99 : 1.43;
      const pz = -0.88 + col * 0.44;
      const pl = new THREE.Mesh(plateGeo, plateMat);
      pl.position.set(-0.22, py, pz);
      const fd = new THREE.Mesh(foodGeo, dishMats[(col + row * 2) % dishMats.length]);
      fd.position.set(-0.22, py + 0.02, pz);
      g.add(pl, fd);
    }
  }

  // Outer transparent glass case
  const glass = new THREE.Mesh(etalaseGeo, glassMat);
  glass.position.set(-0.22, 1.42, 0);
  glass.renderOrder = 3;
  g.add(glass);

  // Wooden bench beside counter
  const bench = new THREE.Mesh(benchGeo, woodMat);
  bench.position.set(-1.12, 0.22, 0.1);
  bench.castShadow = !lowSpec;
  bench.add(new THREE.Mesh(benchGeo, outlineMat));
  g.add(bench);

  return g;
}

// ============================================================================
// 1. MARATHON ENVIRONMENT (E1–E11 + WARUNG PADANG + 100M SIGN + CLOUD SHADER)
// ============================================================================
export function buildMarathonEnvironment(
  scene: THREE.Scene,
  lowSpec: boolean,
): MarathonEnvironmentHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const grad = createToonGradient([112, 196, 255]);
  const outlineMat = createScreenSpaceOutlineMaterial(2.2, '#16121e', 0.005);
  disposables.push(outlineMat);

  const roadGroup = new THREE.Group();
  scene.add(roadGroup);

  // E9: Gradient Sky Dome + Lightweight Realistic Animated FBM Cloud Shader!
  const skyUniforms = {
    uTop: { value: new THREE.Color('#4A8FE0') },
    uHorizon: { value: new THREE.Color('#CBE4FF') },
  };
  const skyGeo = new THREE.SphereGeometry(140, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      varying vec3 vPos;
      void main() {
        float h = clamp(normalize(vPos).y * 1.45, 0.0, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(h, 0.72));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(skyGeo, skyMat);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  scene.add(skyMesh);

  // Lightweight 3-octave FBM realistic moving cloud layer (1 single draw call!)
  const cloudUniforms = {
    uTime: { value: 0 },
    uCloudColor: { value: new THREE.Color('#ffffff') },
    uShadowColor: { value: new THREE.Color('#b6cce6') },
    uOpacity: { value: 0.88 },
  };
  const cloudDomeGeo = new THREE.PlaneGeometry(260, 260, 1, 1);
  cloudDomeGeo.rotateX(Math.PI / 2);
  const cloudDomeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: cloudUniforms,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCloudColor;
      uniform vec3 uShadowColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      // Fast 3-octave FBM (super GPU/CPU friendly)
      float fbm3(vec2 p) {
        float v = 0.0;
        float amp = 0.54;
        v += amp * vnoise(p); p = p * 2.05 + vec2(17.1, 9.2); amp *= 0.5;
        v += amp * vnoise(p); p = p * 2.03 + vec2(5.4, 21.7); amp *= 0.5;
        v += amp * vnoise(p);
        return v;
      }

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float radial = length(centered);
        // Smooth radial fade toward horizon so edges never pop
        float horizonFade = smoothstep(1.0, 0.25, radial);

        vec2 p = vWorldPos.xz * 0.032 + vec2(uTime * 0.095, uTime * 0.032);
        float n1 = fbm3(p);
        float n2 = fbm3(p * 1.65 - vec2(uTime * 0.04, -uTime * 0.02));
        float density = smoothstep(0.46, 0.78, n1 * 0.74 + n2 * 0.34);

        // Directional self-shadow offset for realistic fluffy cumulus volume
        float litSample = fbm3(p + vec2(0.18, 0.14));
        float lightMix = clamp(0.55 + (n1 - litSample) * 2.2, 0.0, 1.0);
        vec3 col = mix(uShadowColor, uCloudColor, lightMix);

        float alpha = density * horizonFade * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  disposables.push(cloudDomeGeo, cloudDomeMat);
  const cloudLayer = new THREE.Mesh(cloudDomeGeo, cloudDomeMat);
  cloudLayer.position.set(0, 32, -25);
  scene.add(cloudLayer);

  // Soft horizon atmospheric haze veil at the vanishing point (stops road from looking flat!)
  const hazeCanvas = create2dCanvas(64, 256);
  const hctx = get2dContext(hazeCanvas);
  const hgrad = hctx.createLinearGradient(0, 0, 0, 256);
  hgrad.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  hgrad.addColorStop(0.48, 'rgba(255,255,255,0.72)');
  hgrad.addColorStop(0.76, 'rgba(255,255,255,0.92)');
  hgrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  hctx.fillStyle = hgrad;
  hctx.fillRect(0, 0, 64, 256);
  const hazeTex = createCanvasTexture(hazeCanvas);
  const hazeGeo = new THREE.PlaneGeometry(140, 24);
  const hazeMat = new THREE.MeshBasicMaterial({
    map: hazeTex,
    color: '#cfe6ff',
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
    fog: false,
  });
  disposables.push(hazeTex, hazeGeo, hazeMat);
  const hazeVeil = new THREE.Mesh(hazeGeo, hazeMat);
  hazeVeil.position.set(0, 5.5, -58);
  roadGroup.add(hazeVeil);

  const sunGeo = new THREE.SphereGeometry(4.2, 16, 12);
  const sunMat = new THREE.MeshBasicMaterial({ color: '#fff3b0', fog: false });
  const moonGeo = new THREE.SphereGeometry(3.2, 16, 12);
  const moonMat = new THREE.MeshBasicMaterial({ color: '#dbeafe', fog: false });
  disposables.push(sunGeo, sunMat, moonGeo, moonMat);
  const sunDisc = new THREE.Mesh(sunGeo, sunMat);
  const moonDisc = new THREE.Mesh(moonGeo, moonMat);
  sunDisc.position.set(-28, 36, -95);
  moonDisc.position.set(28, -22, -95);
  scene.add(sunDisc, moonDisc);

  // Outer terrain ground plane
  const grassGeo = new THREE.PlaneGeometry(240, 240);
  grassGeo.rotateX(-Math.PI / 2);
  const grassMat = new THREE.MeshToonMaterial({ color: '#6b9459', gradientMap: grad });
  disposables.push(grassGeo, grassMat);
  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.position.y = -0.05;
  grassMesh.receiveShadow = true;
  roadGroup.add(grassMesh);

  // E1: Asphalt Marathon Road (8.2m wide × 140m long)
  const roadTex = createRoadTexture();
  const roadGeo = new THREE.PlaneGeometry(8.2, 140);
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  disposables.push(roadTex, roadGeo, roadMat);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.set(0, 0, -24);
  roadMesh.receiveShadow = true;
  roadGroup.add(roadMesh);

  // E2: Sidewalks + Kerbs + 36 Instanced Iron Barricades
  const swGeo = new THREE.BoxGeometry(3.4, 0.14, 140);
  const swMat = new THREE.MeshToonMaterial({ color: '#b4bcc7', gradientMap: grad });
  disposables.push(swGeo, swMat);
  const swL = new THREE.Mesh(swGeo, swMat);
  swL.position.set(-5.8, 0.07, -24);
  swL.receiveShadow = true;
  const swR = new THREE.Mesh(swGeo, swMat);
  swR.position.set(5.8, 0.07, -24);
  swR.receiveShadow = true;
  roadGroup.add(swL, swR);

  const barGeo = new THREE.BoxGeometry(0.1, 0.96, 2.2);
  const barMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.42, metalness: 0.55 });
  disposables.push(barGeo, barMat);
  const barricadeCount = 36;
  const barricades = new THREE.InstancedMesh(barGeo, barMat, barricadeCount);
  barricades.castShadow = !lowSpec;
  barricades.receiveShadow = true;
  for (let i = 0; i < 18; i++) {
    const z = 14 - i * 4.4;
    _dummy.position.set(-4.35, 0.55, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    barricades.setMatrixAt(i * 2, _dummy.matrix);

    _dummy.position.set(4.35, 0.55, z);
    _dummy.updateMatrix();
    barricades.setMatrixAt(i * 2 + 1, _dummy.matrix);
  }
  barricades.instanceMatrix.needsUpdate = true;
  barricades.computeBoundingSphere();
  roadGroup.add(barricades);

  // NOTE: Orange roadside cones removed per user request — replaced by clean 100m distance signpost + Warung Padang!
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.055, 2.35, 10);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.65, roughness: 0.32 });
  const signBoardGeo = new THREE.BoxGeometry(0.86, 0.86, 0.06);
  disposables.push(poleGeo, poleMat, signBoardGeo);

  // 100m Marker Signpost (for Scene 6 beside Warung Padang!)
  const sign100mGroup = new THREE.Group();
  const tex100m = createRoadMarkerSignTexture('JARAK', '100m', '#0369a1');
  const mat100m = new THREE.MeshStandardMaterial({ map: tex100m, roughness: 0.38 });
  disposables.push(tex100m, mat100m);
  const p100 = new THREE.Mesh(poleGeo, poleMat);
  p100.position.y = 1.175;
  p100.castShadow = !lowSpec;
  const b100 = new THREE.Mesh(signBoardGeo, mat100m);
  b100.position.set(0, 2.05, 0.04);
  b100.castShadow = !lowSpec;
  b100.add(new THREE.Mesh(signBoardGeo, outlineMat));
  sign100mGroup.add(p100, b100);
  sign100mGroup.position.set(3.45, 0, 1.35);
  sign100mGroup.visible = false;
  roadGroup.add(sign100mGroup);

  // E7: KM 7 Signpost
  const km7SignGroup = new THREE.Group();
  const signTex = createRoadMarkerSignTexture('KM', '7', '#15803d');
  const signBoardMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
  disposables.push(signTex, signBoardMat);
  const kmPole = new THREE.Mesh(poleGeo, poleMat);
  kmPole.position.y = 1.175;
  kmPole.castShadow = !lowSpec;
  const kmBoard = new THREE.Mesh(signBoardGeo, signBoardMat);
  kmBoard.position.set(0, 2.15, 0.04);
  kmBoard.castShadow = !lowSpec;
  kmBoard.add(new THREE.Mesh(signBoardGeo, outlineMat));
  km7SignGroup.add(kmPole, kmBoard);
  km7SignGroup.position.set(3.25, 0, -2.6);
  roadGroup.add(km7SignGroup);

  // Roadside Warung Nasi Padang (Minang Gonjong stall for Scenes 6–8!)
  const warungGroup = buildWarungPadang(lowSpec, grad, outlineMat, disposables);
  warungGroup.position.set(4.55, 0.14, -1.25);
  warungGroup.visible = false;
  roadGroup.add(warungGroup);

  // E3 + E4 + E5: Inflatable Start/Finish Arch + Digital Clock + Checkered Strip + Red Tape
  const archGroup = new THREE.Group();
  const archRedMat = new THREE.MeshToonMaterial({ color: '#e63946', gradientMap: grad });
  const archWhiteMat = new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: grad });
  const pillarGeo = new THREE.CylinderGeometry(0.46, 0.54, 4.4, 14);
  const beamGeo = new THREE.BoxGeometry(8.9, 0.96, 0.88);
  const checkerTex = createCheckerTexture();
  const stripGeo = new THREE.PlaneGeometry(8.1, 1.05);
  stripGeo.rotateX(-Math.PI / 2);
  const stripMat = new THREE.MeshStandardMaterial({
    map: checkerTex,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const tapeGeo = new THREE.BoxGeometry(7.6, 0.14, 0.025);
  const tapeMat = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: grad });
  disposables.push(archRedMat, archWhiteMat, pillarGeo, beamGeo, checkerTex, stripGeo, stripMat, tapeGeo, tapeMat);

  const archInflatable = new THREE.Group();
  const pL = new THREE.Mesh(pillarGeo, archRedMat);
  pL.position.set(-4.1, 2.2, 0);
  pL.castShadow = !lowSpec;
  pL.add(new THREE.Mesh(pillarGeo, outlineMat));
  const pR = new THREE.Mesh(pillarGeo, archRedMat);
  pR.position.set(4.1, 2.2, 0);
  pR.castShadow = !lowSpec;
  pR.add(new THREE.Mesh(pillarGeo, outlineMat));
  const topBeam = new THREE.Mesh(beamGeo, archWhiteMat);
  topBeam.position.set(0, 4.35, 0);
  topBeam.castShadow = !lowSpec;
  topBeam.add(new THREE.Mesh(beamGeo, outlineMat));
  const bannerStripeGeo = new THREE.BoxGeometry(8.95, 0.24, 0.92);
  disposables.push(bannerStripeGeo);
  const bStripe = new THREE.Mesh(bannerStripeGeo, archRedMat);
  bStripe.position.set(0, 4.72, 0);
  archInflatable.add(pL, pR, topBeam, bStripe);
  archGroup.add(archInflatable);

  // E4: Digital 7-segment clock box
  const clockCanvas = create2dCanvas(512, 160);
  drawDigitalClock(clockCanvas, '07:00:00', true);
  const clockTex = createCanvasTexture(clockCanvas);
  clockTex.colorSpace = THREE.SRGBColorSpace;
  const clockBoxGeo = new THREE.BoxGeometry(2.85, 0.92, 0.28);
  const clockBoxMat = new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.45, metalness: 0.4 });
  const clockFaceGeo = new THREE.PlaneGeometry(2.68, 0.78);
  const clockFaceMat = new THREE.MeshBasicMaterial({ map: clockTex });
  disposables.push(clockTex, clockBoxGeo, clockBoxMat, clockFaceGeo, clockFaceMat);
  const clockGroup = new THREE.Group();
  clockGroup.position.set(0, 4.32, 0.48);
  const clockBox = new THREE.Mesh(clockBoxGeo, clockBoxMat);
  const clockFront = new THREE.Mesh(clockFaceGeo, clockFaceMat);
  clockFront.position.z = 0.145;
  clockGroup.add(clockBox, clockFront);
  archInflatable.add(clockGroup);

  const finishStrip = new THREE.Mesh(stripGeo, stripMat);
  finishStrip.position.set(0, 0.022, 0);
  archGroup.add(finishStrip);

  const finishTapeMesh = new THREE.Mesh(tapeGeo, tapeMat);
  finishTapeMesh.position.set(0, 1.05, 0.08);
  archGroup.add(finishTapeMesh);
  archGroup.position.set(0, 0, -6.5);
  roadGroup.add(archGroup);

  let lastClockKey = '07:00:00:1';
  const updateClockDisplay = (text: string, blinkRed: boolean, visible: boolean) => {
    clockGroup.visible = visible;
    const key = `${text}:${blinkRed ? 1 : 0}`;
    if (key !== lastClockKey) {
      lastClockKey = key;
      drawDigitalClock(clockCanvas, text, blinkRed);
      clockTex.needsUpdate = true;
    }
  };

  const setArchDeflation = (amount01: number) => {
    const a = THREE.MathUtils.clamp(amount01, 0, 1);
    archInflatable.scale.set(1 + a * 0.08, THREE.MathUtils.lerp(1, 0.1, a), 1 + a * 0.15);
    archInflatable.rotation.z = a * 0.06;
  };

  // E8: Stylized City Skyline + 24 Instanced Trees + 6 Sodium Streetlights
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  const bldgMat = new THREE.MeshToonMaterial({ color: '#9aa8b8', gradientMap: grad });
  disposables.push(bldgGeo, bldgMat);
  const bldgCount = 30;
  const buildings = new THREE.InstancedMesh(bldgGeo, bldgMat, bldgCount);
  for (let i = 0; i < bldgCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const w = 6 + (i % 4) * 2.5;
    const h = 10 + ((i * 7) % 18);
    const d = 6 + (i % 3) * 2.5;
    _dummy.position.set(side * (16 + (i % 3) * 5.5), h * 0.5 - 0.1, 18 - Math.floor(i / 2) * 7.2);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(w, h, d);
    _dummy.updateMatrix();
    buildings.setMatrixAt(i, _dummy.matrix);
    _tmpCol.setHSL(0.58 + (i % 3) * 0.02, 0.16, 0.56 + (i % 4) * 0.06);
    buildings.setColorAt(i, _tmpCol);
  }
  buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  roadGroup.add(buildings);

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 8);
  trunkGeo.translate(0, 1.1, 0);
  const trunkMat = new THREE.MeshToonMaterial({ color: '#785032', gradientMap: grad });
  const crownGeo = new THREE.DodecahedronGeometry(1.45, 0);
  crownGeo.translate(0, 3.1, 0);
  const crownMat = new THREE.MeshToonMaterial({ color: '#3f8a48', gradientMap: grad });
  disposables.push(trunkGeo, trunkMat, crownGeo, crownMat);
  const treeCount = 24;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  crowns.castShadow = !lowSpec;
  for (let i = 0; i < treeCount; i++) {
    const side = i % 2 === 0 ? -8.4 : 8.4;
    const z = 14 - Math.floor(i / 2) * 6.4;
    const s = 0.85 + (i % 4) * 0.12;
    _dummy.position.set(side, 0, z);
    _dummy.rotation.set(0, i * 1.1, 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    trunks.setMatrixAt(i, _dummy.matrix);
    crowns.setMatrixAt(i, _dummy.matrix);
    _tmpCol.setHSL(0.32 + (i % 3) * 0.025, 0.46, 0.36 + (i % 4) * 0.04);
    crowns.setColorAt(i, _tmpCol);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  roadGroup.add(trunks, crowns);

  // 6 Sodium Streetlights
  const streetlights: MarathonEnvironmentHandles['streetlights'] = [];
  const slPoleGeo = new THREE.CylinderGeometry(0.07, 0.1, 5.4, 8);
  const slArmGeo = new THREE.BoxGeometry(1.4, 0.09, 0.09);
  const slHeadGeo = new THREE.BoxGeometry(0.42, 0.12, 0.24);
  const slHaloGeo = new THREE.ConeGeometry(2.6, 5.2, 12, 1, true);
  const slPoleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.38 });
  disposables.push(slPoleGeo, slArmGeo, slHeadGeo, slHaloGeo, slPoleMat);

  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? -4.9 : 4.9;
    const z = 4 - i * 8.5;
    const lg = new THREE.Group();
    lg.position.set(side, 0, z);

    const pole = new THREE.Mesh(slPoleGeo, slPoleMat);
    pole.position.y = 2.7;
    const arm = new THREE.Mesh(slArmGeo, slPoleMat);
    arm.position.set(side < 0 ? 0.65 : -0.65, 5.35, 0);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#ffd180',
      emissive: '#ffaa33',
      emissiveIntensity: 0,
      roughness: 0.3,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#ffba52',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.push(bulbMat, haloMat);
    const head = new THREE.Mesh(slHeadGeo, bulbMat);
    head.position.set(side < 0 ? 1.25 : -1.25, 5.28, 0);
    const haloMesh = new THREE.Mesh(slHaloGeo, haloMat);
    haloMesh.position.set(side < 0 ? 1.25 : -1.25, 2.65, 0);

    let pt: THREE.PointLight | undefined;
    if (i < 2) {
      pt = new THREE.PointLight('#ffaa44', 0, 14, 1.8);
      pt.position.set(side < 0 ? 1.25 : -1.25, 4.9, 0);
      lg.add(pt);
    }
    lg.add(pole, arm, head, haloMesh);
    roadGroup.add(lg);
    streetlights.push({ bulbMat, haloMesh, pointLight: pt });
  }

  const setStreetlightPower = (index: number, power01: number) => {
    const sl = streetlights[index];
    if (!sl) return;
    const p = THREE.MathUtils.clamp(power01, 0, 1);
    sl.bulbMat.emissiveIntensity = p * 2.4;
    (sl.haloMesh.material as THREE.MeshBasicMaterial).opacity = p * 0.14;
    if (sl.pointLight) sl.pointLight.intensity = p * 7.5;
  };

  // E10: Night Finish Area
  const nightFinishGroup = new THREE.Group();
  const tableTopGeo = new THREE.BoxGeometry(1.9, 0.08, 0.85);
  const tableLegGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.78, 8);
  const clothMat = new THREE.MeshToonMaterial({ color: '#1e3a5f', gradientMap: grad });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.6, roughness: 0.35 });
  disposables.push(tableTopGeo, tableLegGeo, clothMat, metalMat);

  const tableG = new THREE.Group();
  const tTop = new THREE.Mesh(tableTopGeo, clothMat);
  tTop.position.y = 0.8;
  tTop.castShadow = !lowSpec;
  tTop.receiveShadow = true;
  tTop.add(new THREE.Mesh(tableTopGeo, outlineMat));
  tableG.add(tTop);
  for (const lx of [-0.82, 0.82]) {
    for (const lz of [-0.34, 0.34]) {
      const leg = new THREE.Mesh(tableLegGeo, metalMat);
      leg.position.set(lx, 0.39, lz);
      tableG.add(leg);
    }
  }
  tableG.position.set(2.35, 0, -5.6);
  nightFinishGroup.add(tableG);

  const chairSeatGeo = new THREE.BoxGeometry(0.46, 0.06, 0.44);
  const chairBackGeo = new THREE.BoxGeometry(0.46, 0.48, 0.05);
  const chairMat = new THREE.MeshToonMaterial({ color: '#475569', gradientMap: grad });
  disposables.push(chairSeatGeo, chairBackGeo, chairMat);
  const chairPositions: [number, number, number][] = [
    [2.35, -6.35, 0],
    [3.15, -6.2, -0.35],
    [-3.1, -6.2, 0.55],
  ];
  for (const [cx, cz, ry] of chairPositions) {
    const cg = new THREE.Group();
    const seat = new THREE.Mesh(chairSeatGeo, chairMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(chairBackGeo, chairMat);
    back.position.set(0, 0.72, -0.2);
    const leg1 = new THREE.Mesh(tableLegGeo, metalMat);
    leg1.scale.y = 0.58;
    leg1.position.set(-0.18, 0.23, 0);
    const leg2 = new THREE.Mesh(tableLegGeo, metalMat);
    leg2.scale.y = 0.58;
    leg2.position.set(0.18, 0.23, 0);
    cg.add(seat, back, leg1, leg2);
    cg.position.set(cx, 0, cz);
    cg.rotation.y = ry;
    nightFinishGroup.add(cg);
  }

  const bleacherMat = new THREE.MeshToonMaterial({ color: '#64748b', gradientMap: grad });
  const tierGeo = new THREE.BoxGeometry(1.1, 0.42, 6.2);
  disposables.push(bleacherMat, tierGeo);
  for (let tier = 0; tier < 3; tier++) {
    const tm = new THREE.Mesh(tierGeo, bleacherMat);
    tm.position.set(-5.6 - tier * 0.75, 0.21 + tier * 0.42, -7.2);
    tm.receiveShadow = true;
    tm.add(new THREE.Mesh(tierGeo, outlineMat));
    nightFinishGroup.add(tm);
  }

  const boxGeo = new THREE.BoxGeometry(0.55, 0.42, 0.44);
  const boxMat = new THREE.MeshToonMaterial({ color: '#b08968', gradientMap: grad });
  disposables.push(boxGeo, boxMat);
  const b1 = new THREE.Mesh(boxGeo, boxMat);
  b1.position.set(3.55, 0.21, -5.2);
  const b2 = new THREE.Mesh(boxGeo, boxMat);
  b2.position.set(3.58, 0.63, -5.22);
  b2.rotation.y = 0.14;
  nightFinishGroup.add(b1, b2);

  const cupGeo = new THREE.CylinderGeometry(0.042, 0.032, 0.088, 8);
  const cupMat = new THREE.MeshToonMaterial({ color: '#e0f2fe', gradientMap: grad });
  disposables.push(cupGeo, cupMat);
  const cupsMesh = new THREE.InstancedMesh(cupGeo, cupMat, 40);
  let cupSeed = 88;
  const cupRand = () => {
    cupSeed = (cupSeed * 16807) % 2147483647;
    return (cupSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 40; i++) {
    _dummy.position.set(-3.4 + cupRand() * 6.6, 0.038, -2.5 - cupRand() * 7.8);
    _dummy.rotation.set(Math.PI * 0.5, cupRand() * Math.PI * 2, 0);
    _dummy.scale.set(1, 0.75 + cupRand() * 0.4, 0.7);
    _dummy.updateMatrix();
    cupsMesh.setMatrixAt(i, _dummy.matrix);
  }
  cupsMesh.instanceMatrix.needsUpdate = true;
  nightFinishGroup.add(cupsMesh);

  const tripodPole = new THREE.Mesh(poleGeo, metalMat);
  tripodPole.scale.set(0.75, 0.95, 0.75);
  tripodPole.position.set(3.4, 1.1, -4.1);
  const floodHeadGeo = new THREE.BoxGeometry(0.54, 0.34, 0.16);
  const floodlightBulbMat = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
  disposables.push(floodHeadGeo, floodlightBulbMat);
  const floodHead = new THREE.Mesh(floodHeadGeo, floodlightBulbMat);
  floodHead.position.set(3.4, 2.25, -4.1);
  floodHead.lookAt(0.5, 0.8, -5.8);
  nightFinishGroup.add(tripodPole, floodHead);

  const floodlightSpot = new THREE.SpotLight('#ffdca8', 0, 18, Math.PI / 3.2, 0.55, 1.2);
  floodlightSpot.position.set(3.2, 2.5, -4.0);
  floodlightSpot.target.position.set(0.5, 0.4, -5.8);
  nightFinishGroup.add(floodlightSpot, floodlightSpot.target);
  nightFinishGroup.visible = false;
  roadGroup.add(nightFinishGroup);

  // E11: Departing Runner Bus
  const busGroup = new THREE.Group();
  const busBodyMat = new THREE.MeshToonMaterial({ color: '#2563eb', gradientMap: grad });
  const busStripeMat = new THREE.MeshToonMaterial({ color: '#facc15', gradientMap: grad });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.18, metalness: 0.5 });
  const wheelMat = new THREE.MeshToonMaterial({ color: '#18181b', gradientMap: grad });
  const tailMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const busBoxGeo = new THREE.BoxGeometry(2.55, 2.65, 7.6);
  const busStripeGeo = new THREE.BoxGeometry(2.6, 0.34, 7.64);
  const busWinGeo = new THREE.BoxGeometry(2.58, 0.95, 6.4);
  const busWheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 14);
  busWheelGeo.rotateZ(Math.PI / 2);
  const tailGeo = new THREE.BoxGeometry(0.4, 0.2, 0.08);
  disposables.push(
    busBodyMat,
    busStripeMat,
    glassMat,
    wheelMat,
    tailMat,
    busBoxGeo,
    busStripeGeo,
    busWinGeo,
    busWheelGeo,
    tailGeo,
  );
  const bHull = new THREE.Mesh(busBoxGeo, busBodyMat);
  bHull.position.y = 1.72;
  bHull.castShadow = !lowSpec;
  bHull.add(new THREE.Mesh(busBoxGeo, outlineMat));
  const bStr = new THREE.Mesh(busStripeGeo, busStripeMat);
  bStr.position.y = 1.18;
  const bWin = new THREE.Mesh(busWinGeo, glassMat);
  bWin.position.y = 2.12;
  busGroup.add(bHull, bStr, bWin);
  for (const wx of [-1.25, 1.25]) {
    for (const wz of [-2.3, 2.3]) {
      const w = new THREE.Mesh(busWheelGeo, wheelMat);
      w.position.set(wx, 0.52, wz);
      busGroup.add(w);
    }
  }
  for (const tx of [-0.9, 0.9]) {
    const tl = new THREE.Mesh(tailGeo, tailMat);
    tl.position.set(tx, 0.95, 3.82);
    busGroup.add(tl);
  }
  busGroup.visible = false;
  roadGroup.add(busGroup);

  return {
    roadGroup,
    sign100mGroup,
    km7SignGroup,
    warungGroup,
    archGroup,
    setArchDeflation,
    updateClockDisplay,
    finishTapeMesh,
    streetlights,
    setStreetlightPower,
    nightFinishGroup,
    floodlightSpot,
    floodlightBulbMat,
    busGroup,
    skyMesh,
    skyUniforms,
    cloudUniforms,
    hazeMat,
    sunDisc,
    moonDisc,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ============================================================================
// 2. PICKUP DELIVERY TRUCK (P4) WITH HAZARD LIGHTS & TALLY BOARD
// ============================================================================
export function buildPickupTruck(lowSpec: boolean): PickupTruckHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const grad = createToonGradient([112, 198, 255]);
  const outline = createScreenSpaceOutlineMaterial(2.2, '#16121e', 0.006);
  const cabMat = new THREE.MeshToonMaterial({ color: '#e5e7eb', gradientMap: grad });
  const bedMat = new THREE.MeshToonMaterial({ color: '#334155', gradientMap: grad });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.45 });
  const wheelMat = new THREE.MeshToonMaterial({ color: '#18181b', gradientMap: grad });
  const hubMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 });
  const boxMat = new THREE.MeshToonMaterial({ color: '#b58453', gradientMap: grad });
  const headLightMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
  const hazardMat = new THREE.MeshBasicMaterial({ color: '#ff8c00' });
  disposables.push(outline, cabMat, bedMat, glassMat, wheelMat, hubMat, boxMat, headLightMat, hazardMat);

  const group = new THREE.Group();

  const cabGeo = new THREE.BoxGeometry(1.75, 1.38, 1.55);
  const cab = new THREE.Mesh(cabGeo, cabMat);
  cab.position.set(0, 1.12, 1.15);
  cab.castShadow = !lowSpec;
  cab.add(new THREE.Mesh(cabGeo, outline));
  const windGeo = new THREE.BoxGeometry(1.56, 0.56, 0.12);
  const wind = new THREE.Mesh(windGeo, glassMat);
  wind.position.set(0, 1.4, 1.9);

  const bedFloorGeo = new THREE.BoxGeometry(1.82, 0.22, 2.35);
  const bedSideGeo = new THREE.BoxGeometry(0.1, 0.56, 2.35);
  const bedBackGeo = new THREE.BoxGeometry(1.82, 0.56, 0.1);
  const bedFloor = new THREE.Mesh(bedFloorGeo, bedMat);
  bedFloor.position.set(0, 0.68, -0.78);
  bedFloor.castShadow = !lowSpec;
  const sideL = new THREE.Mesh(bedSideGeo, cabMat);
  sideL.position.set(-0.86, 1.02, -0.78);
  const sideR = new THREE.Mesh(bedSideGeo, cabMat);
  sideR.position.set(0.86, 1.02, -0.78);
  const tailGate = new THREE.Mesh(bedBackGeo, cabMat);
  tailGate.position.set(0, 1.02, -1.92);
  disposables.push(cabGeo, windGeo, bedFloorGeo, bedSideGeo, bedBackGeo);
  group.add(cab, wind, bedFloor, sideL, sideR, tailGate);

  const cargoGeo = new THREE.BoxGeometry(0.68, 0.46, 0.58);
  disposables.push(cargoGeo);
  const cargoOffsets: [number, number, number][] = [
    [-0.38, 1.02, -0.45],
    [0.36, 1.02, -0.42],
    [-0.36, 1.02, -1.12],
    [0.38, 1.02, -1.16],
    [0.02, 1.48, -0.78],
  ];
  for (const [bx, by, bz] of cargoOffsets) {
    const bm = new THREE.Mesh(cargoGeo, boxMat);
    bm.position.set(bx, by, bz);
    bm.add(new THREE.Mesh(cargoGeo, outline));
    group.add(bm);
  }

  const tallyCanvas = create2dCanvas(320, 200);
  drawTallyBoard(tallyCanvas, 12);
  const tallyTex = createCanvasTexture(tallyCanvas);
  tallyTex.colorSpace = THREE.SRGBColorSpace;
  const boardGeo = new THREE.PlaneGeometry(1.05, 0.66);
  const boardMat = new THREE.MeshBasicMaterial({ map: tallyTex, side: THREE.DoubleSide });
  disposables.push(tallyTex, boardGeo, boardMat);
  const tallyBoardL = new THREE.Mesh(boardGeo, boardMat);
  tallyBoardL.position.set(-0.94, 1.15, -0.8);
  tallyBoardL.rotation.y = -Math.PI / 2;
  const tallyBoardR = new THREE.Mesh(boardGeo, boardMat);
  tallyBoardR.position.set(0.94, 1.15, -0.8);
  tallyBoardR.rotation.y = Math.PI / 2;
  group.add(tallyBoardL, tallyBoardR);

  const hlGeo = new THREE.BoxGeometry(0.28, 0.16, 0.08);
  const hzGeo = new THREE.BoxGeometry(0.18, 0.14, 0.09);
  disposables.push(hlGeo, hzGeo);
  for (const lx of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(hlGeo, headLightMat);
    hl.position.set(lx, 0.78, 1.94);
    const hzF = new THREE.Mesh(hzGeo, hazardMat);
    hzF.position.set(lx * 1.18, 0.78, 1.94);
    const hzB = new THREE.Mesh(hzGeo, hazardMat);
    hzB.position.set(lx * 1.18, 0.76, -1.97);
    group.add(hl, hzF, hzB);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.24, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.26, 10);
  hubGeo.rotateZ(Math.PI / 2);
  disposables.push(wheelGeo, hubGeo);
  const wheels: THREE.Mesh[] = [];
  for (const wx of [-0.9, 0.9]) {
    for (const wz of [1.22, -1.18]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.38, wz);
      const h = new THREE.Mesh(hubGeo, hubMat);
      w.add(h);
      group.add(w);
      wheels.push(w);
    }
  }

  let lastCount = 12;
  return {
    group,
    wheels,
    hazardMats: [hazardMat],
    updateTallyMarks: (count: number) => {
      const c = Math.max(0, Math.round(count));
      if (c === lastCount) return;
      lastCount = c;
      drawTallyBoard(tallyCanvas, c);
      tallyTex.needsUpdate = true;
    },
    setHazards: (on: boolean) => {
      hazardMat.color.set(on ? '#ff9900' : '#4a2800');
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ============================================================================
// 3. 400 INSTANCED CRUMPLED PADANG WRAPPERS MOUND (P3 — MATCHES WHITE/RED PAPER)
// ============================================================================
export function buildWrapperMound(lowSpec: boolean): WrapperMoundHandles {
  const count = 400;
  const geo = new THREE.DodecahedronGeometry(0.115, 0);
  geo.scale(1.15, 0.68, 0.92);
  const grad = createToonGradient([105, 192, 255]);
  const mat = new THREE.MeshToonMaterial({
    color: '#ffffff',
    map: getPadangWrapperPaperTexture(),
    gradientMap: grad,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.castShadow = !lowSpec;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  const positions: Array<[number, number, number, number, number, number, number]> = [];
  let seed = 4210;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const f = i / count;
    const layerY = Math.pow(f, 0.72) * 1.18 + 0.06;
    const maxR = Math.max(0.08, (1 - layerY / 1.32) * 1.42);
    const angle = i * 2.39996 + rand() * 0.4;
    const r = Math.sqrt(rand()) * maxR;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const s = 0.8 + rand() * 0.55;
    positions.push([x, layerY, z, rand() * Math.PI, rand() * Math.PI, rand() * Math.PI, s]);

    // Mix crisp white-cream Padang paper & warm gulai-stained wrappers
    if (i % 4 === 0) {
      _tmpCol.setHSL(0.08, 0.45, 0.78); // gulai-tinted cream
    } else {
      _tmpCol.setHSL(0.1, 0.1, 0.88 + rand() * 0.1); // off-white paper
    }
    mesh.setColorAt(i, _tmpCol);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  let lastVis = -1;
  const setProgress = (progress01: number) => {
    const visCount = Math.round(THREE.MathUtils.clamp(progress01, 0, 1) * count);
    if (visCount === lastVis) return;
    lastVis = visCount;
    mesh.count = visCount;
    for (let i = 0; i < visCount; i++) {
      const [x, y, z, rx, ry, rz, s] = positions[i];
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(rx, ry, rz);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  setProgress(0);

  return {
    mesh,
    setProgress,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ============================================================================
// 4. STEAM PUFFS & REFERENCE-ACCURATE HERO CLOSED PADANG WRAP (P1) & SNACK BOX
// ============================================================================
export function buildSteamPuffs(count = 6): SteamPuffHandles {
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.032, 8, 6);
  const mat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    puffs.push(m);
  }
  return {
    group,
    updateSteam: (t: number) => {
      for (let i = 0; i < puffs.length; i++) {
        const phase = (t * 0.72 + i / puffs.length) % 1;
        const p = puffs[i];
        p.position.set(
          Math.sin(t * 2.4 + i * 1.9) * 0.045 * phase,
          0.05 + phase * 0.28,
          Math.cos(t * 1.8 + i * 1.4) * 0.035 * phase,
        );
        const s = (0.45 + phase * 1.15) * (1 - phase * 0.55);
        p.scale.setScalar(s);
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function buildHeroClosedWrap(): HeroWrapPropHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const grad = createToonGradient([112, 200, 255]);
  const outline = createScreenSpaceOutlineMaterial(2.1, '#16121e', 0.0045);
  const paperMat = new THREE.MeshToonMaterial({
    color: '#ffffff',
    map: getPadangWrapperPaperTexture(),
    gradientMap: grad,
  });
  const rubberBandMat = new THREE.MeshToonMaterial({ color: '#d4a72c', gradientMap: grad });

  // Sculpted triangular folded pillow parcel matching reference image (flat folded bottom, tapered folded top)
  const parcelGeo = new THREE.BoxGeometry(0.21, 0.23, 0.17, 2, 2, 2);
  const posAttr = parcelGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    // Pinch top inward like folded paper corners & bulge middle softly
    const topPinch = y > 0.04 ? 0.74 : 1.04;
    const midBulge = Math.abs(y) < 0.04 ? 1.12 : 1.0;
    posAttr.setXYZ(i, x * topPinch * midBulge, y, z * (y > 0.04 ? 0.86 : 1.06));
  }
  parcelGeo.computeVertexNormals();

  // Vertical yellow rubber band wrapping around parcel center!
  const bandGeo = new THREE.TorusGeometry(0.118, 0.006, 8, 24);
  bandGeo.scale(0.84, 1.08, 1.0);
  bandGeo.rotateY(Math.PI / 2);

  disposables.push(outline, paperMat, rubberBandMat, parcelGeo, bandGeo);

  const group = new THREE.Group();
  const parcel = new THREE.Mesh(parcelGeo, paperMat);
  parcel.position.y = 0.115;
  parcel.add(new THREE.Mesh(parcelGeo, outline));

  const band = new THREE.Mesh(bandGeo, rubberBandMat);
  band.position.set(0.008, 0.115, 0);
  band.rotation.z = 0.08;

  const steam = buildSteamPuffs(7);
  steam.group.position.y = 0.22;
  group.add(parcel, band, steam.group);

  return {
    group,
    steam,
    dispose: () => {
      steam.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildSnackBox(): SnackBoxHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const grad = createToonGradient([110, 198, 255]);
  const outline = createScreenSpaceOutlineMaterial(2.0, '#16121e', 0.005);
  const mat = new THREE.MeshToonMaterial({ color: '#b58453', gradientMap: grad });
  const baseGeo = new THREE.BoxGeometry(0.46, 0.26, 0.36);
  const lidGeo = new THREE.BoxGeometry(0.48, 0.04, 0.38);
  disposables.push(outline, mat, baseGeo, lidGeo);

  const group = new THREE.Group();
  const base = new THREE.Mesh(baseGeo, mat);
  base.position.y = 0.13;
  base.add(new THREE.Mesh(baseGeo, outline));
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.26, -0.18);
  const lid = new THREE.Mesh(lidGeo, mat);
  lid.position.set(0, 0.02, 0.18);
  lidPivot.add(lid);

  const wrap = buildHeroClosedWrap();
  wrap.group.scale.setScalar(0.82);
  wrap.group.position.set(0, 0.08, 0);
  group.add(base, lidPivot, wrap.group);

  return {
    group,
    lidPivot,
    innerWrap: wrap.group,
    dispose: () => {
      wrap.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildMedalBasketProp(): MedalBasketPropHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const grad = createToonGradient([110, 198, 255]);
  const outline = createScreenSpaceOutlineMaterial(2.0, '#16121e', 0.005);
  const basketMat = new THREE.MeshToonMaterial({ color: '#a16207', gradientMap: grad, side: THREE.DoubleSide });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f5b800', metalness: 0.72, roughness: 0.25 });
  const wallGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.16, 12, 1, true);
  const botGeo = new THREE.CircleGeometry(0.16, 12);
  botGeo.rotateX(-Math.PI / 2);
  const mGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.016, 12);
  disposables.push(outline, basketMat, goldMat, wallGeo, botGeo, mGeo);

  const group = new THREE.Group();
  const wall = new THREE.Mesh(wallGeo, basketMat);
  wall.position.y = 0.08;
  wall.add(new THREE.Mesh(wallGeo, outline));
  const bot = new THREE.Mesh(botGeo, basketMat);
  bot.position.y = 0.005;
  const medalsPile = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(mGeo, goldMat);
    m.position.set(Math.cos(i * 1.1) * 0.07, 0.06 + (i % 2) * 0.03, Math.sin(i * 1.1) * 0.07);
    m.rotation.set(0.2 * i, 0, 0.3);
    medalsPile.add(m);
  }
  group.add(wall, bot, medalsPile);
  return {
    group,
    medalsPile,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

// ============================================================================
// 5. 3D STRAY CAT (P14 — SCENE 17B) & BRAKING DUST PUFFS
// ============================================================================
export function buildStrayCat(): CatHandles {
  const disposables: Array<{ dispose(): void }> = [];
  const grad = createToonGradient([110, 198, 255]);
  const outline = createScreenSpaceOutlineMaterial(2.2, '#16121e', 0.005);
  const furMat = new THREE.MeshToonMaterial({ color: '#f59e0b', gradientMap: grad });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#16121e' });
  const bodyGeo = new THREE.CapsuleGeometry(0.11, 0.24, 6, 10);
  bodyGeo.rotateX(Math.PI / 2);
  const headGeo = new THREE.SphereGeometry(0.115, 12, 10);
  const earGeo = new THREE.ConeGeometry(0.042, 0.085, 6);
  const legGeo = new THREE.CapsuleGeometry(0.028, 0.14, 4, 8);
  const tailGeo = new THREE.CapsuleGeometry(0.022, 0.16, 4, 8);
  const eyeGeo = new THREE.SphereGeometry(0.018, 6, 6);
  disposables.push(outline, furMat, eyeMat, bodyGeo, headGeo, earGeo, legGeo, tailGeo, eyeGeo);

  const group = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo, furMat);
  body.position.set(0, 0.24, 0);
  body.add(new THREE.Mesh(bodyGeo, outline));

  const head = new THREE.Mesh(headGeo, furMat);
  head.position.set(0, 0.34, 0.21);
  head.add(new THREE.Mesh(headGeo, outline));
  const earL = new THREE.Mesh(earGeo, furMat);
  earL.position.set(-0.065, 0.1, 0);
  earL.rotation.z = 0.22;
  const earR = new THREE.Mesh(earGeo, furMat);
  earR.position.set(0.065, 0.1, 0);
  earR.rotation.z = -0.22;
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.042, 0.02, 0.1);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.042, 0.02, 0.1);
  head.add(earL, earR, eyeL, eyeR);

  const legs: THREE.Mesh[] = [];
  const legPos: [number, number][] = [
    [-0.065, 0.11],
    [0.065, 0.11],
    [-0.065, -0.11],
    [0.065, -0.11],
  ];
  for (const [lx, lz] of legPos) {
    const l = new THREE.Mesh(legGeo, furMat);
    l.position.set(lx, 0.11, lz);
    group.add(l);
    legs.push(l);
  }

  const tailSeg1 = new THREE.Group();
  tailSeg1.position.set(0, 0.28, -0.19);
  const t1 = new THREE.Mesh(tailGeo, furMat);
  t1.position.set(0, 0.08, -0.05);
  t1.rotation.x = -0.5;
  tailSeg1.add(t1);
  const tailSeg2 = new THREE.Group();
  tailSeg2.position.set(0, 0.16, -0.1);
  const t2 = new THREE.Mesh(tailGeo, furMat);
  t2.position.set(0, 0.07, -0.02);
  tailSeg2.add(t2);
  tailSeg1.add(tailSeg2);

  group.add(body, head, tailSeg1);

  return {
    group,
    updateWalk: (t: number) => {
      const s = Math.sin(t * 9.5);
      legs[0].rotation.x = s * 0.55;
      legs[3].rotation.x = s * 0.55;
      legs[1].rotation.x = -s * 0.55;
      legs[2].rotation.x = -s * 0.55;
      tailSeg1.rotation.z = Math.sin(t * 5.2) * 0.35;
      tailSeg2.rotation.z = Math.sin(t * 5.2 - 0.8) * 0.45;
      body.position.y = 0.24 + Math.abs(Math.cos(t * 9.5)) * 0.02;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildDustPuffs(): DustPuffHandles {
  const group = new THREE.Group();
  const geo = new THREE.DodecahedronGeometry(0.14, 0);
  const mat = new THREE.MeshBasicMaterial({
    color: '#e5e7eb',
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(geo, mat);
    group.add(m);
    puffs.push(m);
  }
  return {
    group,
    updateBurst: (u: number, originX: number, originZ: number) => {
      const clamped = THREE.MathUtils.clamp(u, 0, 1);
      group.visible = clamped > 0.01 && clamped < 0.95;
      if (!group.visible) return;
      mat.opacity = (1 - clamped) * 0.72;
      for (let i = 0; i < puffs.length; i++) {
        const ang = (i / puffs.length) * Math.PI * 2;
        const spread = clamped * (0.55 + (i % 3) * 0.22);
        puffs[i].position.set(
          originX + Math.cos(ang) * spread,
          0.12 + clamped * (0.32 + (i % 4) * 0.1),
          originZ + Math.sin(ang) * spread + clamped * 0.25,
        );
        puffs[i].scale.setScalar((0.5 + clamped * 1.15) * (1 - clamped * 0.35));
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
