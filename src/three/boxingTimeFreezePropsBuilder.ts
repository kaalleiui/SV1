import * as THREE from 'three';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';

export interface DisposableItem {
  dispose(): void;
}

const _dummy = new THREE.Object3D();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

/**
 * Generates a subtle matte woven canvas texture (blue-grey) with ZERO text, numbers, or logos.
 */
function createMatteCanvasTexture(disposables: DisposableItem[]): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c) as CanvasRenderingContext2D;
  ctx.fillStyle = '#536275';
  ctx.fillRect(0, 0, 512, 512);

  // Fine woven canvas crosshatch
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 512; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Subtle darker perimeter scuffing + soft center ring tone (zero text/symbols)
  const rad = ctx.createRadialGradient(256, 256, 36, 256, 256, 250);
  rad.addColorStop(0, 'rgba(130, 152, 178, 0.24)');
  rad.addColorStop(0.68, 'rgba(78, 92, 112, 0.05)');
  rad.addColorStop(1, 'rgba(26, 33, 46, 0.36)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle matte ring seam lines (purely structural canvas stitching)
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 464, 464);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  disposables.push(tex);
  return tex;
}

/**
 * Soft additive volumetric light beam shader (vertical fade + radial soft edge, zero text).
 */
function createVolumetricBeamMaterial(disposables: DisposableItem[]): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#fff1d6') },
      uOpacity: { value: 0.13 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        float edge = pow(abs(dot(vNormalView, vViewDir)), 1.45);
        float verticalFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float alpha = edge * verticalFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  disposables.push(mat);
  return mat;
}

/**
 * Time-freeze translucent distortion shockwave sphere shader (Fresnel rim ripple).
 */
export interface FreezeShockwaveRig {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setProgress: (origin: THREE.Vector3, progress01: number, opacityMul: number) => void;
}

export function buildFreezeShockwaveRig(disposables: DisposableItem[]): FreezeShockwaveRig {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColorA: { value: new THREE.Color('#7dd3fc') },
      uColorB: { value: new THREE.Color('#e0f2fe') },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNorm;
      varying vec3 vView;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNorm = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNorm;
      varying vec3 vView;
      varying vec3 vLocal;
      void main() {
        float fresnel = pow(1.0 - abs(dot(vNorm, vView)), 2.6);
        float band = 0.65 + 0.35 * sin(vLocal.y * 18.0 - uTime * 8.0);
        vec3 col = mix(uColorA, uColorB, fresnel);
        float alpha = fresnel * band * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  mesh.renderOrder = 14;
  mesh.userData.isNonSolid = true;
  mesh.userData.isVfx = true;
  disposables.push(geo, mat);

  return {
    mesh,
    material: mat,
    setProgress(origin: THREE.Vector3, progress01: number, opacityMul: number) {
      const p = THREE.MathUtils.clamp(progress01, 0, 1);
      if (p <= 0.005 || p >= 0.995 || opacityMul <= 0.01) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      mesh.position.copy(origin);
      const radius = 0.25 + p * 8.2;
      mesh.scale.setScalar(radius);
      const fade = Math.sin(p * Math.PI);
      mat.uniforms.uOpacity.value = fade * 0.72 * opacityMul;
      mat.uniforms.uTime.value = p * 4.5;
    },
  };
}

/**
 * Boxing Gloves (big red leather padded mitts with thumb + wrist cuff, zero text).
 */
export function buildBoxingGloveGroup(
  side: 'left' | 'right',
  disposables: DisposableItem[],
): THREE.Group {
  const g = new THREE.Group();
  const s = side === 'left' ? -1 : 1;

  const leatherMat = new THREE.MeshStandardMaterial({
    color: '#c81e28',
    roughness: 0.32,
    metalness: 0.06,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: '#8f131b',
    roughness: 0.48,
    metalness: 0.04,
  });
  const tapeMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.82,
    metalness: 0.0,
  });

  // Main padded fist dome
  const fistGeo = new THREE.SphereGeometry(0.118, 18, 16);
  fistGeo.scale(1.06, 1.02, 1.18);
  const fist = new THREE.Mesh(fistGeo, leatherMat);
  fist.position.set(0, -0.02, 0.035);
  g.add(fist);

  // Padded thumb tucked along inner side
  const thumbGeo = new THREE.CapsuleGeometry(0.044, 0.065, 8, 12);
  const thumb = new THREE.Mesh(thumbGeo, leatherMat);
  thumb.position.set(-s * 0.088, -0.015, 0.048);
  thumb.rotation.set(0.35, 0, s * 0.36);
  g.add(thumb);

  // Thick leather wrist cuff
  const cuffGeo = new THREE.CylinderGeometry(0.072, 0.066, 0.12, 16);
  const cuff = new THREE.Mesh(cuffGeo, cuffMat);
  cuff.position.set(0, 0.075, -0.005);
  g.add(cuff);

  // Plain white wrist strap band (zero logo)
  const strapGeo = new THREE.CylinderGeometry(0.075, 0.074, 0.036, 16);
  const strap = new THREE.Mesh(strapGeo, tapeMat);
  strap.position.set(0, 0.068, -0.005);
  g.add(strap);

  disposables.push(leatherMat, cuffMat, tapeMat, fistGeo, thumbGeo, cuffGeo, strapGeo);
  return g;
}

/**
 * Plain white boxing mouthguard fitted cleanly on lower face.
 */
export function buildMouthguardGroup(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.25,
    metalness: 0.02,
  });
  const guardGeo = new THREE.TorusGeometry(0.056, 0.016, 10, 20, Math.PI * 0.72);
  const guard = new THREE.Mesh(guardGeo, mat);
  guard.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.14);
  guard.position.set(0, -0.095, 0.208);
  g.add(guard);
  disposables.push(mat, guardGeo);
  return g;
}

/**
 * Heavyweight Champion's plain red boxing trunks with plain black side stripes (zero text/logo).
 */
export function buildBoxingTrunksGroup(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.42,
    metalness: 0.08,
  });
  const blackMat = new THREE.MeshStandardMaterial({
    color: '#111827',
    roughness: 0.58,
    metalness: 0.05,
  });

  // Wide championship satin waistband (plain black + red trim, zero text)
  const waistGeo = new THREE.CylinderGeometry(0.205, 0.215, 0.09, 20);
  const waist = new THREE.Mesh(waistGeo, blackMat);
  waist.position.set(0, 0.07, 0);
  g.add(waist);

  // Pelvis trunk core
  const pelvisGeo = new THREE.CylinderGeometry(0.215, 0.23, 0.14, 20);
  const pelvis = new THREE.Mesh(pelvisGeo, redMat);
  pelvis.position.set(0, -0.04, 0);
  g.add(pelvis);

  // Left & Right loose boxing short legs
  const legGeo = new THREE.CylinderGeometry(0.112, 0.126, 0.24, 16);
  const legL = new THREE.Mesh(legGeo, redMat);
  legL.position.set(-0.105, -0.17, 0);
  const legR = new THREE.Mesh(legGeo, redMat);
  legR.position.set(0.105, -0.17, 0);
  g.add(legL, legR);

  // Plain vertical black side stripe on each leg
  const stripeGeo = new THREE.BoxGeometry(0.024, 0.25, 0.052);
  const stripeL = new THREE.Mesh(stripeGeo, blackMat);
  stripeL.position.set(-0.218, -0.16, 0);
  const stripeR = new THREE.Mesh(stripeGeo, blackMat);
  stripeR.position.set(0.218, -0.16, 0);
  g.add(stripeL, stripeR);

  // Bottom hem black trim rings
  const hemGeo = new THREE.TorusGeometry(0.123, 0.014, 8, 20);
  hemGeo.rotateX(Math.PI / 2);
  const hemL = new THREE.Mesh(hemGeo, blackMat);
  hemL.position.set(-0.105, -0.285, 0);
  const hemR = new THREE.Mesh(hemGeo, blackMat);
  hemR.position.set(0.105, -0.285, 0);
  g.add(hemL, hemR);

  disposables.push(redMat, blackMat, waistGeo, pelvisGeo, legGeo, stripeGeo, hemGeo);
  return g;
}

/**
 * Subtle cheek-puff rig attached to Protagonist's head socket — scales up when holding breath!
 */
export interface PuffedCheeksRig {
  group: THREE.Group;
  setPuff: (amount01: number) => void;
}

export function buildPuffedCheeksRig(_disposables: DisposableItem[]): PuffedCheeksRig {
  // Protruding 3D cheek spheres clipped through the white stickman face shell as a pale blob;
  // breath-holding is now conveyed cleanly through the curved 2D anime facial expressions.
  const group = new THREE.Group();
  group.visible = false;

  return {
    group,
    setPuff(_amount01: number) {
      group.visible = false;
    },
  };
}

/**
 * High-Top Black Boxing Boot + Contrasting White Shoelaces (TubeGeometry criss-cross + normal bow).
 */
export interface HighTopBoxingBootRig {
  group: THREE.Group;
  normalBowGroup: THREE.Group;
  laceAnchor: THREE.Object3D;
}

export function buildHighTopBoxingBootRig(
  disposables: DisposableItem[],
): HighTopBoxingBootRig {
  const group = new THREE.Group();

  const bootMat = new THREE.MeshStandardMaterial({
    color: '#111318',
    roughness: 0.42,
    metalness: 0.12,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#272a34',
    roughness: 0.85,
    metalness: 0.0,
  });
  const laceMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    emissive: '#e2e8f0',
    emissiveIntensity: 0.16,
    roughness: 0.65,
    metalness: 0.0,
  });

  // High-top ankle cuff shaft
  const shaftGeo = new THREE.CylinderGeometry(0.068, 0.064, 0.22, 16);
  const shaft = new THREE.Mesh(shaftGeo, bootMat);
  shaft.position.set(0, 0.105, -0.01);
  group.add(shaft);

  // Foot vamp & toe box
  const vampGeo = new THREE.CapsuleGeometry(0.062, 0.12, 8, 14);
  vampGeo.rotateX(Math.PI / 2);
  const vamp = new THREE.Mesh(vampGeo, bootMat);
  vamp.position.set(0, 0.022, 0.068);
  group.add(vamp);

  // Flat boxing grip sole
  const soleGeo = new THREE.BoxGeometry(0.132, 0.026, 0.265);
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, -0.028, 0.056);
  group.add(sole);

  // White criss-cross TubeGeometry laces running up the front of the high-top boot
  const laceHeights = [0.048, 0.088, 0.128, 0.168];
  for (let i = 0; i < laceHeights.length; i++) {
    const y0 = laceHeights[i];
    const zBase = i === 0 ? 0.095 : 0.056;
    const curveA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.042, y0, zBase),
      new THREE.Vector3(0, y0 + 0.012, zBase + 0.014),
      new THREE.Vector3(0.042, y0 + 0.022, zBase),
    ]);
    const curveB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.042, y0, zBase),
      new THREE.Vector3(0, y0 + 0.012, zBase + 0.014),
      new THREE.Vector3(-0.042, y0 + 0.022, zBase),
    ]);
    const tGeoA = new THREE.TubeGeometry(curveA, 8, 0.0068, 6, false);
    const tGeoB = new THREE.TubeGeometry(curveB, 8, 0.0068, 6, false);
    group.add(new THREE.Mesh(tGeoA, laceMat), new THREE.Mesh(tGeoB, laceMat));
    disposables.push(tGeoA, tGeoB);
  }

  // State 1: Normal individual bow loops on top of tongue
  const normalBowGroup = new THREE.Group();
  normalBowGroup.position.set(0, 0.188, 0.068);
  const loopCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.045, 0.026, 0.025),
    new THREE.Vector3(-0.052, -0.018, 0.028),
    new THREE.Vector3(0, 0, 0),
  ]);
  const loopCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.045, 0.026, 0.025),
    new THREE.Vector3(0.052, -0.018, 0.028),
    new THREE.Vector3(0, 0, 0),
  ]);
  const bowGeoL = new THREE.TubeGeometry(loopCurveL, 12, 0.0072, 6, false);
  const bowGeoR = new THREE.TubeGeometry(loopCurveR, 12, 0.0072, 6, false);
  const knotGeo = new THREE.SphereGeometry(0.015, 10, 8);
  normalBowGroup.add(
    new THREE.Mesh(bowGeoL, laceMat),
    new THREE.Mesh(bowGeoR, laceMat),
    new THREE.Mesh(knotGeo, laceMat),
  );
  group.add(normalBowGroup);

  // Anchor point where the tied-together bridge lace attaches!
  const laceAnchor = new THREE.Object3D();
  laceAnchor.position.set(0, 0.175, 0.072);
  group.add(laceAnchor);

  disposables.push(bootMat, soleMat, laceMat, shaftGeo, vampGeo, soleGeo, bowGeoL, bowGeoR, knotGeo);

  return { group, normalBowGroup, laceAnchor };
}

/**
 * State 2: Tied-Together Shoelaces Bridge Rig — dynamically stretches a thick double white
 * cord + chunky figure-8 center knot directly between Champion's left and right boot anchors!
 */
export interface TiedShoelacesBridgeRig {
  group: THREE.Group;
  updateBetween: (
    leftAnchorWorld: THREE.Vector3,
    rightAnchorWorld: THREE.Vector3,
    tieProgress01: number,
  ) => void;
}

export function buildTiedShoelacesBridgeRig(
  disposables: DisposableItem[],
): TiedShoelacesBridgeRig {
  const group = new THREE.Group();
  group.visible = false;
  group.userData.isNonSolid = true;
  group.userData.isVfx = true;

  const laceMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#e2e8f0',
    emissiveIntensity: 0.22,
    roughness: 0.58,
    metalness: 0.0,
  });

  // Two parallel slightly twisted strands + central big dead-knot & bunny loops
  const strandGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 1, 8);
  const strandA = new THREE.Mesh(strandGeo, laceMat);
  const strandB = new THREE.Mesh(strandGeo, laceMat);

  const knotGroup = new THREE.Group();
  const knotCoreGeo = new THREE.SphereGeometry(0.026, 12, 10);
  knotCoreGeo.scale(1.25, 0.85, 1.05);
  const knotCore = new THREE.Mesh(knotCoreGeo, laceMat);
  const earGeo = new THREE.TorusGeometry(0.028, 0.0075, 8, 16);
  const earL = new THREE.Mesh(earGeo, laceMat);
  earL.position.set(-0.026, 0.015, 0);
  earL.rotation.set(0.3, 0.2, 0.55);
  const earR = new THREE.Mesh(earGeo, laceMat);
  earR.position.set(0.026, 0.015, 0);
  earR.rotation.set(0.3, -0.2, -0.55);
  knotGroup.add(knotCore, earL, earR);

  group.add(strandA, strandB, knotGroup);
  disposables.push(laceMat, strandGeo, knotCoreGeo, earGeo);

  return {
    group,
    updateBetween(leftWorld: THREE.Vector3, rightWorld: THREE.Vector3, tieProgress01: number) {
      const p = THREE.MathUtils.clamp(tieProgress01, 0, 1);
      if (p <= 0.02) {
        group.visible = false;
        return;
      }
      group.visible = true;
      _vA.copy(leftWorld);
      _vB.copy(rightWorld);
      _dir.subVectors(_vB, _vA);
      const dist = _dir.length();
      if (dist < 0.02) {
        group.visible = false;
        return;
      }
      _vMid.addVectors(_vA, _vB).multiplyScalar(0.5);
      _dir.divideScalar(dist);
      _quat.setFromUnitVectors(_up, _dir);

      strandA.position.copy(_vMid);
      strandA.position.y += 0.007;
      strandA.quaternion.copy(_quat);
      strandA.scale.set(1, dist * p, 1);

      strandB.position.copy(_vMid);
      strandB.position.y -= 0.007;
      strandB.quaternion.copy(_quat);
      strandB.scale.set(1, dist * p, 1);

      knotGroup.position.copy(_vMid);
      knotGroup.scale.setScalar(0.35 + p * 0.85);
    },
  };
}

/**
 * Plain Transparent Mineral Water Bottle (MeshPhysicalMaterial transmission + low roughness,
 * plain blue cap, inner dynamic water mesh, ZERO label or text!).
 */
export interface WaterBottleRig {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  spoutAnchor: THREE.Object3D;
  setWaterLevel: (level01: number) => void;
}

export function buildMineralWaterBottleRig(
  lowSpec: boolean,
  disposables: DisposableItem[],
): WaterBottleRig {
  const group = new THREE.Group();

  // Contoured clear plastic bottle via LatheGeometry (subtle bottle ribs, zero label)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.039, 0.015),
    new THREE.Vector2(0.037, 0.06),
    new THREE.Vector2(0.039, 0.09),
    new THREE.Vector2(0.036, 0.13),
    new THREE.Vector2(0.038, 0.165),
    new THREE.Vector2(0.028, 0.205),
    new THREE.Vector2(0.015, 0.228),
    new THREE.Vector2(0.015, 0.245),
  ];
  const shellGeo = new THREE.LatheGeometry(pts, 20);
  const shellMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    roughness: 0.08,
    metalness: 0.0,
    transmission: lowSpec ? 0 : 0.9,
    ior: 1.46,
    thickness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: lowSpec ? 0.42 : 0.96,
    depthWrite: false,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.renderOrder = 8;
  group.add(shell);

  // Inner water liquid mesh
  const waterGeo = new THREE.CylinderGeometry(0.033, 0.034, 0.155, 16);
  waterGeo.translate(0, 0.0775, 0);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: '#38bdf8',
    roughness: 0.05,
    metalness: 0.02,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.68,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = 0.008;
  group.add(waterMesh);

  // Plain blue cap (removed/open when pouring, or translucent rim)
  const capGeo = new THREE.CylinderGeometry(0.0175, 0.0175, 0.024, 16);
  const capMat = new THREE.MeshStandardMaterial({
    color: '#2563eb',
    roughness: 0.34,
    metalness: 0.05,
  });
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.y = 0.252;
  group.add(cap);

  // Collar ring
  const ringGeo = new THREE.TorusGeometry(0.017, 0.003, 8, 16);
  ringGeo.rotateX(Math.PI / 2);
  const ring = new THREE.Mesh(ringGeo, capMat);
  ring.position.y = 0.236;
  group.add(ring);

  const spoutAnchor = new THREE.Object3D();
  spoutAnchor.position.set(0, 0.258, 0);
  group.add(spoutAnchor);

  disposables.push(shellGeo, shellMat, waterGeo, waterMat, capGeo, capMat, ringGeo);

  return {
    group,
    waterMesh,
    spoutAnchor,
    setWaterLevel(level01: number) {
      const lv = THREE.MathUtils.clamp(level01, 0, 1);
      waterMesh.visible = lv > 0.03;
      waterMesh.scale.set(1, Math.max(0.05, lv), 1);
      cap.visible = lv > 0.94; // Cap off once pouring begins!
    },
  };
}

/**
 * Reflective Flat Water Puddle + Mid-Air Frozen Droplets Cluster (InstancedMesh).
 */
export interface WaterPuddleAndDropletsRig {
  group: THREE.Group;
  puddleMesh: THREE.Mesh;
  dropletsInstanced: THREE.InstancedMesh;
  update: (
    puddleGrowth01: number,
    pourArcActive: boolean,
    isFrozen: boolean,
    timeAfterResume: number,
    spoutWorldPos: THREE.Vector3,
    puddleCenter: THREE.Vector3,
  ) => void;
}

export function buildWaterPuddleAndDropletsRig(
  disposables: DisposableItem[],
): WaterPuddleAndDropletsRig {
  const group = new THREE.Group();
  group.userData.isNonSolid = true;
  group.userData.isVfx = true;

  // Organic puddle shape on the canvas floor
  const shape = new THREE.Shape();
  const puddlePts = 18;
  for (let i = 0; i < puddlePts; i++) {
    const a = (i / puddlePts) * Math.PI * 2;
    const r = 0.34 + Math.sin(a * 3.0) * 0.065 + Math.cos(a * 5.0 + 0.7) * 0.038;
    const x = Math.cos(a) * r * 1.18;
    const y = Math.sin(a) * r * 0.92;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const puddleGeo = new THREE.ShapeGeometry(shape, 24);
  puddleGeo.rotateX(-Math.PI / 2);
  const puddleMat = new THREE.MeshPhysicalMaterial({
    color: '#7dd3fc',
    roughness: 0.04,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    transparent: true,
    opacity: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const puddleMesh = new THREE.Mesh(puddleGeo, puddleMat);
  puddleMesh.position.y = 0.008;
  puddleMesh.visible = false;
  group.add(puddleMesh);

  // Subtle bright specular rim ring on puddle so it gleams clearly under arena lights
  const rimGeo = new THREE.RingGeometry(0.28, 0.34, 32);
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshBasicMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.position.y = 0.002;
  puddleMesh.add(rimMesh);

  // 28 suspended mid-air glossy water droplets
  const DROP_COUNT = 28;
  const dropGeo = new THREE.SphereGeometry(0.017, 10, 8);
  const dropMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    emissive: '#38bdf8',
    emissiveIntensity: 0.25,
    roughness: 0.04,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });
  const dropletsInstanced = new THREE.InstancedMesh(dropGeo, dropMat, DROP_COUNT);
  dropletsInstanced.frustumCulled = false;
  dropletsInstanced.visible = false;
  group.add(dropletsInstanced);

  // Deterministic pseudo-random offsets per droplet
  const seeds = Array.from({ length: DROP_COUNT }, (_, idx) => {
    const s1 = Math.sin(idx * 12.9898) * 43758.5453;
    const s2 = Math.sin(idx * 78.233 + 1.3) * 19341.123;
    const s3 = Math.sin(idx * 45.164 + 2.7) * 28471.912;
    return {
      u: (idx + 0.5) / DROP_COUNT,
      ox: ((s1 - Math.floor(s1)) - 0.5) * 0.085,
      oz: ((s2 - Math.floor(s2)) - 0.5) * 0.085,
      rad: 0.55 + (s3 - Math.floor(s3)) * 0.95,
    };
  });

  disposables.push(puddleGeo, puddleMat, rimGeo, rimMat, dropGeo, dropMat);

  return {
    group,
    puddleMesh,
    dropletsInstanced,
    update(
      puddleGrowth01: number,
      pourArcActive: boolean,
      isFrozen: boolean,
      timeAfterResume: number,
      spoutWorldPos: THREE.Vector3,
      puddleCenter: THREE.Vector3,
    ) {
      const g = THREE.MathUtils.clamp(puddleGrowth01, 0, 1);
      if (g > 0.01) {
        puddleMesh.visible = true;
        puddleMesh.position.set(puddleCenter.x, 0.008, puddleCenter.z);
        puddleMesh.scale.set(g, 1, g);
      } else {
        puddleMesh.visible = false;
      }

      if (!pourArcActive && timeAfterResume <= 0) {
        dropletsInstanced.visible = false;
        return;
      }

      if (!isFrozen && timeAfterResume > 0.55) {
        dropletsInstanced.visible = false;
        return;
      }

      dropletsInstanced.visible = true;
      for (let i = 0; i < DROP_COUNT; i++) {
        const sd = seeds[i];
        const frac = sd.u;
        // Parabolic pour arc from tilted bottle spout down to puddle center
        let px = THREE.MathUtils.lerp(spoutWorldPos.x, puddleCenter.x, frac) + sd.ox * frac;
        let pz = THREE.MathUtils.lerp(spoutWorldPos.z, puddleCenter.z, frac) + sd.oz * frac;
        let py =
          THREE.MathUtils.lerp(spoutWorldPos.y, 0.03, frac * frac) +
          Math.sin(frac * Math.PI) * 0.06;

        let sc = sd.rad;
        if (!isFrozen && timeAfterResume > 0) {
          // Droplets suddenly obey gravity when time snaps back!
          const fall = 4.8 * timeAfterResume * timeAfterResume;
          py = Math.max(0.012, py - fall);
          if (py <= 0.02) {
            sc *= Math.max(0, 1 - timeAfterResume * 2.2);
          }
        }

        _dummy.position.set(px, py, pz);
        _dummy.scale.set(sc * 0.85, sc * 1.25, sc * 0.85);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        dropletsInstanced.setMatrixAt(i, _dummy.matrix);
      }
      dropletsInstanced.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Time-Freeze Dust Motes & Glistening Champion Sweat Droplets (InstancedMesh).
 * Moves dynamically when time flows, freezes 100% static in mid-air when frozen!
 */
export interface TimeFreezeParticlesRig {
  group: THREE.Group;
  update: (
    effectiveTimeSec: number,
    isFrozen: boolean,
    sweatOrigin: THREE.Vector3,
    sweatVisible: boolean,
    sweatFallAfterResumeSec: number,
  ) => void;
}

export function buildTimeFreezeParticlesRig(
  disposables: DisposableItem[],
): TimeFreezeParticlesRig {
  const group = new THREE.Group();
  group.userData.isNonSolid = true;
  group.userData.isVfx = true;

  // 1. Floating Arena Dust Motes (200 micro spheres suspended inside the spotlights)
  const DUST_COUNT = 200;
  const dustGeo = new THREE.SphereGeometry(0.011, 6, 5);
  const dustMat = new THREE.MeshBasicMaterial({
    color: '#e2f1ff',
    transparent: true,
    opacity: 0.62,
  });
  const dustMesh = new THREE.InstancedMesh(dustGeo, dustMat, DUST_COUNT);
  dustMesh.frustumCulled = false;
  group.add(dustMesh);

  const dustSeeds = Array.from({ length: DUST_COUNT }, (_, i) => {
    const h1 = Math.sin(i * 19.13 + 0.4) * 43758.5453;
    const h2 = Math.sin(i * 63.71 + 1.9) * 29183.1234;
    const h3 = Math.sin(i * 91.47 + 3.2) * 18421.7712;
    const r1 = h1 - Math.floor(h1);
    const r2 = h2 - Math.floor(h2);
    const r3 = h3 - Math.floor(h3);
    return {
      x: (r1 - 0.5) * 6.2,
      y: 0.35 + r2 * 3.6,
      z: (r3 - 0.5) * 6.2,
      speed: 0.14 + (i % 7) * 0.032,
      phase: i * 0.61,
      scale: 0.55 + (i % 5) * 0.25,
    };
  });

  // 2. Champion Sweat Spray Droplets (38 glistening droplets flying off his brow & glove during charge)
  const SWEAT_COUNT = 38;
  const sweatGeo = new THREE.SphereGeometry(0.014, 8, 6);
  const sweatMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    emissive: '#7dd3fc',
    emissiveIntensity: 0.38,
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.9,
  });
  const sweatMesh = new THREE.InstancedMesh(sweatGeo, sweatMat, SWEAT_COUNT);
  sweatMesh.frustumCulled = false;
  group.add(sweatMesh);

  const sweatSeeds = Array.from({ length: SWEAT_COUNT }, (_, i) => {
    const a = (i / SWEAT_COUNT) * Math.PI * 2 + (i % 3) * 0.35;
    const r = 0.18 + ((i * 37) % 100) / 100 * 0.72;
    const vy = 0.12 + ((i * 53) % 100) / 100 * 0.48;
    return {
      dx: Math.cos(a) * r,
      dy: ((i * 29) % 100) / 100 * 0.55 - 0.12,
      dz: Math.sin(a) * r * 0.85,
      vy,
      scale: 0.65 + (i % 4) * 0.32,
    };
  });

  disposables.push(dustGeo, dustMat, sweatGeo, sweatMat);

  return {
    group,
    update(
      effectiveTimeSec: number,
      isFrozen: boolean,
      sweatOrigin: THREE.Vector3,
      sweatVisible: boolean,
      sweatFallAfterResumeSec: number,
    ) {
      dustMat.color.set(isFrozen ? '#bae6fd' : '#fff5de');
      dustMat.opacity = isFrozen ? 0.78 : 0.42;

      for (let i = 0; i < DUST_COUNT; i++) {
        const d = dustSeeds[i];
        const py = ((d.y - effectiveTimeSec * d.speed) % 3.6 + 3.6) % 3.6 + 0.28;
        const px = d.x + Math.sin(effectiveTimeSec * 0.7 + d.phase) * 0.12;
        const pz = d.z + Math.cos(effectiveTimeSec * 0.55 + d.phase) * 0.12;
        _dummy.position.set(px, py, pz);
        _dummy.scale.setScalar(d.scale * (isFrozen ? 1.15 : 0.85));
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        dustMesh.setMatrixAt(i, _dummy.matrix);
      }
      dustMesh.instanceMatrix.needsUpdate = true;

      if (!sweatVisible || sweatFallAfterResumeSec > 0.75) {
        sweatMesh.visible = false;
        return;
      }
      sweatMesh.visible = true;
      for (let i = 0; i < SWEAT_COUNT; i++) {
        const s = sweatSeeds[i];
        const fallT = Math.max(0, sweatFallAfterResumeSec);
        const px = sweatOrigin.x + s.dx * (1 + fallT * 1.1);
        const pz = sweatOrigin.z + s.dz * (1 + fallT * 1.1);
        const py = Math.max(0.02, sweatOrigin.y + s.dy + s.vy * fallT - 4.9 * fallT * fallT);
        const sc = s.scale * (py <= 0.03 ? Math.max(0, 1 - fallT * 2.1) : 1);
        _dummy.position.set(px, py, pz);
        _dummy.scale.set(sc * 0.85, sc * 1.35, sc * 0.85);
        _dummy.rotation.set(0, 0, 0);
        _dummy.updateMatrix();
        sweatMesh.setMatrixAt(i, _dummy.matrix);
      }
      sweatMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Builds the entire zero-text Boxing Arena environment:
 * - Matte blue-grey canvas ring platform (Y = 0 on top of canvas!)
 * - 4 corner posts + plain red & blue turnbuckle pads (no logos/text)
 * - 4 rows of thick catenary-sagging ropes
 * - Plain corner folding stool & plastic bucket
 * - Ringside steel barricades, dark stadium tiered crowd silhouettes (InstancedMesh),
 *   overhead spotlight truss & soft volumetric light beams.
 */
export interface BoxingArenaEnvironment {
  group: THREE.Group;
  ringHalfSize: number;
  cornerStoolGroup: THREE.Group;
  cornerBucketGroup: THREE.Group;
  cornerPostGroups: Array<{ id: string; label: string; group: THREE.Group; x: number; z: number }>;
  ropeSideGroups: Array<{ id: string; label: string; group: THREE.Group }>;
  cornerWaterBottlePos: THREE.Vector3;
  beamMaterial: THREE.ShaderMaterial;
  crowdLightPinpointsMat: THREE.MeshBasicMaterial;
  setFreezeVisuals: (freezeMix01: number, shaftOpacityMul?: number) => void;
}

export function buildBoxingArenaEnvironment(
  lowSpec: boolean,
  disposables: DisposableItem[],
): BoxingArenaEnvironment {
  const group = new THREE.Group();
  const RING_HALF = 2.65; // 5.3m x 5.3m fighting canvas (spacious & cinematic for 9:16 & 16:9!)

  // 1. Raised Ring Canvas Floor (top surface sits cleanly at Y = 0.0!)
  const canvasTex = createMatteCanvasTexture(disposables);
  const canvasMat = new THREE.MeshStandardMaterial({
    map: canvasTex,
    roughness: 0.92,
    metalness: 0.0,
  });
  const ringTopGeo = new THREE.BoxGeometry(RING_HALF * 2 + 0.55, 0.16, RING_HALF * 2 + 0.55);
  const ringTop = new THREE.Mesh(ringTopGeo, canvasMat);
  ringTop.position.set(0, -0.08, 0);
  ringTop.receiveShadow = !lowSpec;
  group.add(ringTop);

  // Dark navy/charcoal ring apron skirt down to arena floor (Y = -0.95)
  const apronMat = new THREE.MeshStandardMaterial({
    color: '#182132',
    roughness: 0.84,
    metalness: 0.05,
  });
  const apronGeo = new THREE.BoxGeometry(RING_HALF * 2 + 0.52, 0.86, RING_HALF * 2 + 0.52);
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.set(0, -0.56, 0);
  group.add(apron);

  // Arena lower dark concrete floor extending outward under crowd
  const arenaFloorMat = new THREE.MeshStandardMaterial({
    color: '#0b0f18',
    roughness: 0.95,
    metalness: 0.04,
  });
  const arenaFloorGeo = new THREE.CircleGeometry(28, 40);
  arenaFloorGeo.rotateX(-Math.PI / 2);
  const arenaFloor = new THREE.Mesh(arenaFloorGeo, arenaFloorMat);
  arenaFloor.position.y = -0.96;
  group.add(arenaFloor);

  // 2. Four Steel Corner Posts + Plain Red & Blue Turnbuckle Pads (zero text)
  const postMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.38,
    metalness: 0.72,
  });
  const redPadMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    roughness: 0.58,
    metalness: 0.04,
  });
  const bluePadMat = new THREE.MeshStandardMaterial({
    color: '#2563eb',
    roughness: 0.58,
    metalness: 0.04,
  });
  const whitePadMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.65,
    metalness: 0.02,
  });
  const metalHookMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    roughness: 0.3,
    metalness: 0.82,
  });

  const postGeo = new THREE.CylinderGeometry(0.075, 0.082, 1.62, 14);
  const padGeo = new THREE.CylinderGeometry(0.115, 0.115, 1.18, 16);
  const hookGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8);
  hookGeo.rotateZ(Math.PI / 2);

  const cornerCoords: Array<{ id: string; label: string; x: number; z: number; padMat: THREE.MeshStandardMaterial }> = [
    { id: 'turnbuckle_red', label: 'Red Corner Turnbuckle', x: -RING_HALF, z: -RING_HALF, padMat: redPadMat },
    { id: 'turnbuckle_blue', label: 'Blue Corner Turnbuckle', x: RING_HALF, z: RING_HALF, padMat: bluePadMat },
    { id: 'turnbuckle_neutral_1', label: 'Neutral Corner Post NE', x: RING_HALF, z: -RING_HALF, padMat: whitePadMat },
    { id: 'turnbuckle_neutral_2', label: 'Neutral Corner Post SW', x: -RING_HALF, z: RING_HALF, padMat: whitePadMat },
  ];

  const cornerPostGroups: Array<{ id: string; label: string; group: THREE.Group; x: number; z: number }> = [];
  const ropeHeights = [0.36, 0.68, 1.0, 1.32];
  for (const c of cornerCoords) {
    const postGroup = new THREE.Group();
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(c.x * 1.05, 0.74, c.z * 1.05);
    postGroup.add(post);

    // Inner padded corner turnbuckle cushion facing ring center
    const pad = new THREE.Mesh(padGeo, c.padMat);
    pad.position.set(c.x * 0.96, 0.84, c.z * 0.96);
    postGroup.add(pad);

    // Metallic turnbuckle tension bolts connecting post to ropes
    for (const ry of ropeHeights) {
      const hook = new THREE.Mesh(hookGeo, metalHookMat);
      hook.position.set(c.x * 1.0, ry, c.z * 1.0);
      hook.rotation.y = Math.atan2(-c.x, -c.z) + Math.PI / 2;
      postGroup.add(hook);
    }
    group.add(postGroup);
    cornerPostGroups.push({ id: c.id, label: c.label, group: postGroup, x: c.x * 0.98, z: c.z * 0.98 });
  }

  // 3. Four Rows of Thick Slightly Sagging Ring Ropes (TubeGeometry along catenary curves)
  const ropeMats = [
    new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.56, metalness: 0.04 }),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.62, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.62, metalness: 0.02 }),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.56, metalness: 0.04 }),
  ];
  const sides: Array<{ id: string; label: string; p0: THREE.Vector3; p1: THREE.Vector3 }> = [
    { id: 'ring_ropes_north', label: 'Ring Ropes (North)', p0: new THREE.Vector3(-RING_HALF, 0, -RING_HALF), p1: new THREE.Vector3(RING_HALF, 0, -RING_HALF) },
    { id: 'ring_ropes_east', label: 'Ring Ropes (East)', p0: new THREE.Vector3(RING_HALF, 0, -RING_HALF), p1: new THREE.Vector3(RING_HALF, 0, RING_HALF) },
    { id: 'ring_ropes_south', label: 'Ring Ropes (South)', p0: new THREE.Vector3(RING_HALF, 0, RING_HALF), p1: new THREE.Vector3(-RING_HALF, 0, RING_HALF) },
    { id: 'ring_ropes_west', label: 'Ring Ropes (West)', p0: new THREE.Vector3(-RING_HALF, 0, RING_HALF), p1: new THREE.Vector3(-RING_HALF, 0, -RING_HALF) },
  ];
  const ropeSideGroups: Array<{ id: string; label: string; group: THREE.Group }> = [];
  for (const side of sides) {
    const sideGroup = new THREE.Group();
    for (let r = 0; r < ropeHeights.length; r++) {
      const ry = ropeHeights[r];
      const sag = 0.035 + (3 - r) * 0.008;
      const mid = new THREE.Vector3().addVectors(side.p0, side.p1).multiplyScalar(0.5);
      mid.y = ry - sag;
      const q1 = new THREE.Vector3().lerpVectors(side.p0, side.p1, 0.25);
      q1.y = ry - sag * 0.72;
      const q3 = new THREE.Vector3().lerpVectors(side.p0, side.p1, 0.75);
      q3.y = ry - sag * 0.72;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side.p0.x, ry, side.p0.z),
        q1,
        mid,
        q3,
        new THREE.Vector3(side.p1.x, ry, side.p1.z),
      ]);
      const rGeo = new THREE.TubeGeometry(curve, 18, 0.024, 8, false);
      sideGroup.add(new THREE.Mesh(rGeo, ropeMats[r]));
      disposables.push(rGeo);
    }
    group.add(sideGroup);
    ropeSideGroups.push({ id: side.id, label: side.label, group: sideGroup });
  }

  // 4. Corner Folding Stool & Plain Plastic Bucket (placed cleanly in Protagonist's blue corner)
  const cornerStoolGroup = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: '#85583a', roughness: 0.76, metalness: 0.04 });
  const stoolTopGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.04, 18);
  const stoolTop = new THREE.Mesh(stoolTopGeo, woodMat);
  stoolTop.position.y = 0.44;
  cornerStoolGroup.add(stoolTop);

  const legGeo = new THREE.CylinderGeometry(0.018, 0.016, 0.43, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(legGeo, postMat);
    leg.position.set(Math.cos(a) * 0.14, 0.222, Math.sin(a) * 0.14);
    leg.rotation.set(Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14);
    cornerStoolGroup.add(leg);
  }
  cornerStoolGroup.position.set(2.05, 0, 2.02);
  group.add(cornerStoolGroup);

  const cornerBucketGroup = new THREE.Group();
  const bucketMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    roughness: 0.48,
    metalness: 0.12,
  });
  const bucketGeo = new THREE.CylinderGeometry(0.16, 0.125, 0.30, 18);
  const bucketMesh = new THREE.Mesh(bucketGeo, bucketMat);
  bucketMesh.position.y = 0.15;
  const bucketRimGeo = new THREE.TorusGeometry(0.162, 0.014, 8, 20);
  bucketRimGeo.rotateX(Math.PI / 2);
  const bucketRim = new THREE.Mesh(bucketRimGeo, metalHookMat);
  bucketRim.position.y = 0.30;
  cornerBucketGroup.add(bucketMesh, bucketRim);
  cornerBucketGroup.position.set(1.62, 0, 2.15);
  group.add(cornerBucketGroup);

  const cornerWaterBottlePos = new THREE.Vector3(2.05, 0.46, 2.02);

  // 5. Ringside Steel Barricades encircling the ring apron
  const railGeo = new THREE.BoxGeometry(8.2, 0.055, 0.055);
  const barPostGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.92, 8);
  const barDist = 4.35;
  for (let s = 0; s < 4; s++) {
    const barGroup = new THREE.Group();
    const topBar = new THREE.Mesh(railGeo, postMat);
    topBar.position.y = 0.02;
    const midBar = new THREE.Mesh(railGeo, postMat);
    midBar.position.y = -0.35;
    barGroup.add(topBar, midBar);
    for (let k = -3; k <= 3; k++) {
      const bp = new THREE.Mesh(barPostGeo, postMat);
      bp.position.set(k * 1.28, -0.45, 0);
      barGroup.add(bp);
    }
    const ang = (s * Math.PI) / 2;
    barGroup.rotation.y = ang;
    barGroup.position.set(Math.sin(ang) * barDist, 0, Math.cos(ang) * barDist);
    group.add(barGroup);
  }

  // 6. Dark Stadium Tiered Bleachers + Instanced Low-Poly Crowd Silhouettes
  const tierMat = new THREE.MeshStandardMaterial({
    color: '#0d1322',
    roughness: 0.94,
    metalness: 0.04,
  });
  for (let tier = 0; tier < 5; tier++) {
    const rInner = 6.2 + tier * 1.55;
    const rOuter = rInner + 1.52;
    const h = 0.72 + tier * 0.78;
    const tierGeo = new THREE.CylinderGeometry(rOuter, rInner, h, 32, 1, true);
    const tierMesh = new THREE.Mesh(tierGeo, tierMat);
    tierMesh.position.y = -0.96 + h * 0.5;
    group.add(tierMesh);
    disposables.push(tierGeo);
  }

  // Instanced crowd heads + shoulders around the dark arena stands
  const CROWD_COUNT = 240;
  const torsoGeo = new THREE.CapsuleGeometry(0.22, 0.36, 4, 8);
  const headGeo = new THREE.SphereGeometry(0.165, 8, 7);
  const crowdMat = new THREE.MeshStandardMaterial({
    color: '#151c2c',
    roughness: 0.9,
    metalness: 0.04,
  });
  const crowdBodies = new THREE.InstancedMesh(torsoGeo, crowdMat, CROWD_COUNT);
  const crowdHeads = new THREE.InstancedMesh(headGeo, crowdMat, CROWD_COUNT);
  const cColor = new THREE.Color();

  for (let i = 0; i < CROWD_COUNT; i++) {
    const tier = i % 5;
    const ringCount = 48;
    const idxInRing = Math.floor(i / 5);
    const angle = (idxInRing / ringCount) * Math.PI * 2 + tier * 0.17 + Math.sin(i * 3.1) * 0.04;
    const radius = 6.8 + tier * 1.55 + Math.cos(i * 7.3) * 0.25;
    const baseY = -0.35 + tier * 0.76;
    const sc = 0.88 + (i % 5) * 0.06;

    _dummy.position.set(Math.cos(angle) * radius, baseY + 0.38 * sc, Math.sin(angle) * radius);
    _dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    _dummy.scale.set(sc, sc, sc);
    _dummy.updateMatrix();
    crowdBodies.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(Math.cos(angle) * radius, baseY + 0.86 * sc, Math.sin(angle) * radius);
    _dummy.scale.setScalar(sc);
    _dummy.updateMatrix();
    crowdHeads.setMatrixAt(i, _dummy.matrix);

    const shade = 0.08 + ((i * 19) % 10) * 0.008;
    cColor.setRGB(shade, shade * 1.12, shade * 1.45);
    crowdBodies.setColorAt(i, cColor);
    crowdHeads.setColorAt(i, cColor);
  }
  crowdBodies.instanceMatrix.needsUpdate = true;
  crowdHeads.instanceMatrix.needsUpdate = true;
  if (crowdBodies.instanceColor) crowdBodies.instanceColor.needsUpdate = true;
  if (crowdHeads.instanceColor) crowdHeads.instanceColor.needsUpdate = true;
  group.add(crowdBodies, crowdHeads);

  // Subtle background arena pinpoints (distant stadium lights / camera glints)
  const PIN_COUNT = 72;
  const pinGeo = new THREE.SphereGeometry(0.055, 6, 5);
  const crowdLightPinpointsMat = new THREE.MeshBasicMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0.72,
  });
  const pinMesh = new THREE.InstancedMesh(pinGeo, crowdLightPinpointsMat, PIN_COUNT);
  for (let i = 0; i < PIN_COUNT; i++) {
    const angle = (i / PIN_COUNT) * Math.PI * 2 + (i % 3) * 0.09;
    const r = 9.5 + (i % 4) * 1.8;
    const y = 1.6 + (i % 5) * 0.95;
    _dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    _dummy.scale.setScalar(0.6 + (i % 3) * 0.45);
    _dummy.rotation.set(0, 0, 0);
    _dummy.updateMatrix();
    pinMesh.setMatrixAt(i, _dummy.matrix);
  }
  pinMesh.instanceMatrix.needsUpdate = true;
  group.add(pinMesh);

  // 7. Overhead Steel Lighting Truss Rig + 4 Spotlights + Soft Volumetric Light Beams
  const trussMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.45,
    metalness: 0.78,
  });
  const trussFrameGeo = new THREE.BoxGeometry(5.6, 0.16, 0.16);
  const trussY = 4.9;
  for (const zOff of [-2.75, 2.75]) {
    const bar = new THREE.Mesh(trussFrameGeo, trussMat);
    bar.position.set(0, trussY, zOff);
    group.add(bar);
  }
  for (const xOff of [-2.75, 2.75]) {
    const bar = new THREE.Mesh(trussFrameGeo, trussMat);
    bar.rotation.y = Math.PI / 2;
    bar.position.set(xOff, trussY, 0);
    group.add(bar);
  }

  const lampGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.28, 14);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff7e6' });
  const bulbGeo = new THREE.CircleGeometry(0.18, 14);
  bulbGeo.rotateX(Math.PI / 2);

  const beamMaterial = createVolumetricBeamMaterial(disposables);
  const beamGeo = new THREE.ConeGeometry(2.35, 5.1, 24, 1, true);
  beamGeo.translate(0, -2.55, 0);

  const spotCoords: Array<[number, number]> = [
    [-1.75, -1.75],
    [1.75, -1.75],
    [-1.75, 1.75],
    [1.75, 1.75],
  ];
  for (const [sx, sz] of spotCoords) {
    const lamp = new THREE.Mesh(lampGeo, trussMat);
    lamp.position.set(sx, trussY - 0.14, sz);
    group.add(lamp);

    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(sx, trussY - 0.29, sz);
    group.add(bulb);

    const beam = new THREE.Mesh(beamGeo, beamMaterial);
    beam.position.set(sx, trussY - 0.28, sz);
    beam.lookAt(sx * 0.2, 0, sz * 0.2);
    beam.rotateX(Math.PI / 2);
    beam.userData.isNonSolid = true;
    beam.userData.isVfx = true;
    group.add(beam);
  }

  disposables.push(
    canvasMat,
    ringTopGeo,
    apronMat,
    apronGeo,
    arenaFloorMat,
    arenaFloorGeo,
    postMat,
    redPadMat,
    bluePadMat,
    whitePadMat,
    metalHookMat,
    postGeo,
    padGeo,
    hookGeo,
    ...ropeMats,
    woodMat,
    stoolTopGeo,
    legGeo,
    bucketMat,
    bucketGeo,
    bucketRimGeo,
    railGeo,
    barPostGeo,
    tierMat,
    torsoGeo,
    headGeo,
    crowdMat,
    pinGeo,
    crowdLightPinpointsMat,
    trussMat,
    trussFrameGeo,
    lampGeo,
    bulbMat,
    bulbGeo,
    beamGeo,
  );

  const warmBeamColor = new THREE.Color('#fff0d2');
  const coldBeamColor = new THREE.Color('#8cd3ff');
  const warmPinColor = new THREE.Color('#fde68a');
  const coldPinColor = new THREE.Color('#93c5fd');

  return {
    group,
    ringHalfSize: RING_HALF,
    cornerStoolGroup,
    cornerBucketGroup,
    cornerPostGroups,
    ropeSideGroups,
    cornerWaterBottlePos,
    beamMaterial,
    crowdLightPinpointsMat,
    setFreezeVisuals(freezeMix01: number, shaftOpacityMul = 1.0) {
      const m = THREE.MathUtils.clamp(freezeMix01, 0, 1);
      const sMul = Math.max(0, Math.min(2.5, shaftOpacityMul));
      beamMaterial.uniforms.uColor.value.copy(warmBeamColor).lerp(coldBeamColor, m);
      beamMaterial.uniforms.uOpacity.value = THREE.MathUtils.lerp(0.13, 0.18, m) * sMul;
      crowdLightPinpointsMat.color.copy(warmPinColor).lerp(coldPinColor, m);
      bulbMat.color.copy(warmBeamColor).lerp(coldBeamColor, m * 0.65);
    },
  };
}
