import * as THREE from 'three';
import {
  createToonGradient,
  sharedOutlineBoilAmp,
  sharedOutlineBoilTime,
  sharedOutlineResolution,
} from './shaders';

// ============================================================================
// ZERO-GC SoA VERLET CLOTH SIMULATION ENGINE
// - Structure-of-Arrays TypedArrays (Float32Array / Uint16Array / Uint8Array)
// - Exact step order: Verlet integration -> N x (Constraints + Capsule Collisions) -> Floor -> Manual Normals
// - 3 constraint tiers: Structural (1.0), Shear (0.45), Bend (0.22)
// - Gap-bridging constraints preserve neck holes & open jacket fronts cleanly
// - Single-step capsule surface projection + degenerate d~0 guard + implicit Verlet friction
// - Plan B Ben-Day halftone toon shader + crisp screen-space ink silhouette outline
// ============================================================================

export type VerletClothGarmentId =
  | 'none'
  | 'open_jacket'
  | 'pleated_skirt'
  | 'trench_coat'
  | 'split_tunic'
  | 'hoodie_hem'
  | 'hero_cape'
  | 'draped_poncho';

export type ClothFabricPresetId = 'cotton' | 'silk' | 'wool';

export interface ClothFabricSpec {
  id: ClothFabricPresetId;
  name: string;
  /** Implicit velocity retention on body contact (0.84 silk = slippery, 0.62 cotton, 0.44 wool = grippy) */
  frictionKeep: number;
  /** Air damping per substep (0.98) */
  damping: number;
  /** Constraint solver stiffness multiplier */
  stiffness: number;
  /** Gravity strength (m/s^2) */
  gravity: number;
  /** Wind responsiveness multiplier */
  windGain: number;
}

export const CLOTH_FABRIC_PRESETS: Record<ClothFabricPresetId, ClothFabricSpec> = {
  cotton: {
    id: 'cotton',
    name: 'Cotton',
    frictionKeep: 0.62,
    damping: 0.982,
    stiffness: 0.94,
    gravity: 9.8,
    windGain: 1.0,
  },
  silk: {
    id: 'silk',
    name: 'Silk',
    frictionKeep: 0.84,
    damping: 0.989,
    stiffness: 0.78,
    gravity: 8.2,
    windGain: 1.45,
  },
  wool: {
    id: 'wool',
    name: 'Denim / Wool',
    frictionKeep: 0.44,
    damping: 0.972,
    stiffness: 0.98,
    gravity: 11.4,
    windGain: 0.65,
  },
};

export interface VerletClothGarmentMeta {
  id: VerletClothGarmentId;
  name: string;
  tagline: string;
}

export const VERLET_CLOTH_GARMENT_LIST: VerletClothGarmentMeta[] = [
  { id: 'none', name: 'Rigid Outfit', tagline: 'Standard sculpted outfit mesh' },
  { id: 'open_jacket', name: 'Open Jacket', tagline: 'Open-front bridged anime jacket' },
  { id: 'pleated_skirt', name: 'Pleated Skirt', tagline: 'Waist-pinned skirt colliding over thighs' },
  { id: 'trench_coat', name: 'Trench Coat', tagline: 'Knee-length open coat with flowing tails' },
  { id: 'split_tunic', name: 'Split Coat', tagline: 'Belted warrior/scholar split front & side panels' },
  { id: 'hoodie_hem', name: 'Hoodie Drape', tagline: 'Loose dynamic hoodie waist hem with soft bounce' },
  { id: 'hero_cape', name: 'Hero Cape', tagline: 'Shoulder-pinned billowing cape' },
  { id: 'draped_poncho', name: 'Draped Poncho', tagline: 'Bridged neck-hole poncho over shoulders' },
];

export interface BodyCapsuleCollider {
  p0x: number;
  p0y: number;
  p0z: number;
  p1x: number;
  p1y: number;
  p1z: number;
  radius: number;
}

export interface VerletClothConfig {
  garment: VerletClothGarmentId;
  primaryColor: string;
  liningColor: string;
  trimColor?: string;
  fabric?: ClothFabricPresetId;
  torsoScaleX?: number;
  torsoScaleY?: number;
  torsoScaleZ?: number;
  hipScaleMul?: number;
  halftoneShadow?: boolean;
  outlineWidthPx?: number;
}

export interface VerletClothUpdateOptions {
  /** World matrix of the character's root object (for writing mesh-local vertices cleanly) */
  rootMatrixWorld: THREE.Matrix4;
  /** World matrix of torsoPivot (bone 0 for shoulder/collar pins) */
  torsoMatrixWorld: THREE.Matrix4;
  /** World matrix of hipPivot (bone 1 for waist/skirt pins) */
  hipMatrixWorld: THREE.Matrix4;
  /** Active body collision capsules in world space */
  capsules: readonly BodyCapsuleCollider[];
  /** Number of valid capsules inside `capsules` */
  capsuleCount: number;
  /** Frame delta in seconds */
  dt: number;
  /** Elapsed time in seconds */
  timeSec: number;
  /** World-space airflow / wind vector (e.g. backward -Z airflow proportional to running speed!) */
  windX?: number;
  windY?: number;
  windZ?: number;
  /** Ambient wind gust strength */
  gustStrength?: number;
  /** World floor Y coordinate */
  floorY?: number;
  /** Freeze simulation (e.g. paused frame inspection) */
  frozen?: boolean;
  /** Optional debug visualization of body collision capsules */
  showColliders?: boolean;
}

const PIN_BONE_TORSO = 0;
const PIN_BONE_HIP = 1;

const K_STRUCTURAL = 1.0;
const K_SHEAR = 0.45;
const K_BEND = 0.22;
const CLOTH_SURFACE_OFFSET = 0.013;

const _invRootScratch = new THREE.Matrix4();
const _vScratch = new THREE.Vector3();
const _rootPosScratch = new THREE.Vector3();
const _rootFwdScratch = new THREE.Vector3();
const _dbgP0 = new THREE.Vector3();
const _dbgP1 = new THREE.Vector3();
const _dbgMid = new THREE.Vector3();
const _dbgDir = new THREE.Vector3();
const _dbgUp = new THREE.Vector3(0, 1, 0);

function createClothPlanBMaterial(
  colorHex: string,
  liningHex: string,
  trimHex: string,
  halftoneShadow: boolean,
  hasHemTrim: boolean,
): THREE.MeshToonMaterial {
  const grad = createToonGradient([108, 192, 255]);
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex),
    gradientMap: grad,
    side: THREE.DoubleSide,
  });

  const liningCol = new THREE.Color(liningHex);
  const trimCol = new THREE.Color(trimHex);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uLiningColor = { value: liningCol };
    shader.uniforms.uTrimColor = { value: trimCol };
    shader.uniforms.uHasHemTrim = { value: hasHemTrim ? 1.0 : 0.0 };
    shader.vertexShader =
      `varying vec2 vClothUv;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vClothUv = uv;
        `,
      );
    shader.fragmentShader =
      `uniform vec3 uLiningColor;\nuniform vec3 uTrimColor;\nuniform float uHasHemTrim;\nvarying vec2 vClothUv;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        // Stylized lower hem contrast band (inspired by warrior/scholar coat hems)
        if (uHasHemTrim > 0.5 && gl_FrontFacing) {
          float hemBand = smoothstep(0.84, 0.88, vClothUv.y);
          float accentStripe = smoothstep(0.80, 0.82, vClothUv.y) * (1.0 - smoothstep(0.835, 0.855, vClothUv.y));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uTrimColor * 0.88, hemBand * 0.82);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.95, 0.92, 0.86), accentStripe * 0.32);
        }
        // Subtle vertical weave / crease shadow richness near waist & folds
        float topShade = (1.0 - smoothstep(0.0, 0.22, vClothUv.y)) * 0.14;
        gl_FragColor.rgb *= (1.0 - topShade);

        if (!gl_FrontFacing) {
          gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.60, uLiningColor * 0.72, 0.62);
        }
        ${
          halftoneShadow
            ? `
        float lumaHt = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        vec2 sc = gl_FragCoord.xy * 0.24;
        mat2 rot45 = mat2(0.7071, -0.7071, 0.7071, 0.7071);
        vec2 cell = fract(rot45 * sc) - 0.5;
        float dotDist = length(cell);
        float shadowStrength = clamp((0.68 - lumaHt) * 1.9, 0.0, 1.0);
        float dotMask = smoothstep(0.36 * shadowStrength, 0.36 * shadowStrength - 0.08, dotDist);
        float hatch = smoothstep(0.14, 0.04, abs(fract((gl_FragCoord.x + gl_FragCoord.y) * 0.16) - 0.5)) * smoothstep(0.45, 0.18, lumaHt);
        float inkAmt = clamp(dotMask * 0.32 + hatch * 0.26, 0.0, 0.46);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.08, 0.07, 0.12), inkAmt);
        `
            : ''
        }
        #include <dithering_fragment>
        `,
      );
  };
  mat.customProgramCacheKey = () =>
    `verlet_cloth_plan_b_${halftoneShadow ? 'ht' : 'toon'}_${hasHemTrim ? 'trim' : 'plain'}_v2`;
  (
    mat.userData as {
      liningUniform?: { value: THREE.Color };
      trimUniform?: { value: THREE.Color };
    }
  ).liningUniform = {
    value: liningCol,
  };
  (
    mat.userData as {
      liningUniform?: { value: THREE.Color };
      trimUniform?: { value: THREE.Color };
    }
  ).trimUniform = {
    value: trimCol,
  };
  return mat;
}

function createClothOutlineMaterial(outlineWidthPx: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uInkColor: { value: new THREE.Color(0x16121e) },
      uThickness: { value: outlineWidthPx },
      uResolution: sharedOutlineResolution,
      uBoilTime: sharedOutlineBoilTime,
      uBoilAmp: sharedOutlineBoilAmp,
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      uniform vec2 uResolution;
      uniform float uBoilTime;
      uniform float uBoilAmp;
      void main() {
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 clipNorm = mat3(projectionMatrix) * normalize(normalMatrix * normal);
        vec2 offset = normalize(clipNorm.xy + vec2(1e-5)) * (uThickness / max(uResolution, vec2(1.0))) * clipPos.w * 2.0;
        float boil = sin(position.y * 42.0 + uBoilTime * 12.0) * uBoilAmp;
        clipPos.xy += offset * (1.0 + boil);
        gl_Position = clipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      void main() {
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
  });
}

interface GarmentBuildData {
  count: number;
  pinLocal: Float32Array;
  pinBone: Uint8Array;
  pinned: Uint8Array;
  uvs: Float32Array;
  indices: Uint16Array;
  cA: Uint16Array;
  cB: Uint16Array;
  cRest: Float32Array;
  cK: Float32Array;
}

/**
 * Helper to construct a grid-based garment with optional holes (e.g. neck opening, open jacket front)
 * where:
 *  - Render triangles are ONLY emitted for solid 2x2 quads of alive particles (holes stay visually open).
 *  - Structural / Shear / Bend constraints automatically bridge across gaps using true rest distances
 *    so openings never collapse or pinch shut!
 */
function buildGridGarmentTopology(
  cols: number,
  rows: number,
  wrapX: boolean,
  sampleNode: (
    col: number,
    row: number,
  ) => { alive: boolean; x: number; y: number; z: number; pinned: boolean; bone: number },
): GarmentBuildData {
  const gridIdx = new Int32Array(cols * rows).fill(-1);
  const px: number[] = [];
  const py: number[] = [];
  const pz: number[] = [];
  const pinnedList: number[] = [];
  const boneList: number[] = [];
  const uvList: number[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const node = sampleNode(c, r);
      if (!node.alive) continue;
      const id = px.length;
      gridIdx[r * cols + c] = id;
      px.push(node.x);
      py.push(node.y);
      pz.push(node.z);
      pinnedList.push(node.pinned ? 1 : 0);
      boneList.push(node.bone);
      uvList.push(c / Math.max(1, cols - 1), 1 - r / Math.max(1, rows - 1));
    }
  }

  const count = px.length;
  const pinLocal = new Float32Array(count * 3);
  const pinned = new Uint8Array(count);
  const pinBone = new Uint8Array(count);
  const uvs = new Float32Array(uvList);

  for (let i = 0; i < count; i++) {
    pinLocal[i * 3] = px[i];
    pinLocal[i * 3 + 1] = py[i];
    pinLocal[i * 3 + 2] = pz[i];
    pinned[i] = pinnedList[i];
    pinBone[i] = boneList[i];
  }

  // Render faces ONLY where all 4 corners of a grid quad are alive
  const triList: number[] = [];
  const colSteps = wrapX ? cols : cols - 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < colSteps; c++) {
      const cNext = (c + 1) % cols;
      const a = gridIdx[r * cols + c];
      const b = gridIdx[r * cols + cNext];
      const d = gridIdx[(r + 1) * cols + c];
      const e = gridIdx[(r + 1) * cols + cNext];
      if (a >= 0 && b >= 0 && d >= 0 && e >= 0) {
        triList.push(a, d, b, b, d, e);
      }
    }
  }

  // Build constraints with deduplication + gap bridging across openings!
  const edgeSet = new Set<number>();
  const cAList: number[] = [];
  const cBList: number[] = [];
  const cRestList: number[] = [];
  const cKList: number[] = [];

  const addConstraint = (a: number, b: number, k: number) => {
    if (a < 0 || b < 0 || a === b) return;
    if (pinned[a] && pinned[b]) return;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = lo * 65536 + hi;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);

    const dx = px[hi] - px[lo];
    const dy = py[hi] - py[lo];
    const dz = pz[hi] - pz[lo];
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-5) return;

    cAList.push(lo);
    cBList.push(hi);
    cRestList.push(dist);
    cKList.push(k);
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cur = gridIdx[r * cols + c];
      if (cur < 0) continue;

      // 1. Structural Horizontal (bridges across gaps to next alive particle!)
      for (let step = 1; step < cols; step++) {
        const nc = wrapX ? (c + step) % cols : c + step;
        if (!wrapX && nc >= cols) break;
        const target = gridIdx[r * cols + nc];
        if (target >= 0) {
          // Slightly softer bridge if jumping across a wide cutout hole
          addConstraint(cur, target, step === 1 ? K_STRUCTURAL : 0.65);
          break;
        }
      }

      // 2. Structural Vertical (bridges across gaps to next alive particle!)
      for (let step = 1; r + step < rows; step++) {
        const target = gridIdx[(r + step) * cols + c];
        if (target >= 0) {
          addConstraint(cur, target, step === 1 ? K_STRUCTURAL : 0.65);
          break;
        }
      }

      // 3. Shear (diagonal neighbors)
      if (r + 1 < rows) {
        const cRight = wrapX ? (c + 1) % cols : c + 1;
        if (cRight < cols) {
          const diagR = gridIdx[(r + 1) * cols + cRight];
          if (diagR >= 0) addConstraint(cur, diagR, K_SHEAR);
        }
        const cLeft = wrapX ? (c - 1 + cols) % cols : c - 1;
        if (cLeft >= 0) {
          const diagL = gridIdx[(r + 1) * cols + cLeft];
          if (diagL >= 0) addConstraint(cur, diagL, K_SHEAR);
        }
      }

      // 4. Bend (2 cells away in both axes for soft natural folding)
      const c2 = wrapX ? (c + 2) % cols : c + 2;
      if (c2 < cols) {
        const bendH = gridIdx[r * cols + c2];
        if (bendH >= 0) addConstraint(cur, bendH, K_BEND);
      }
      if (r + 2 < rows) {
        const bendV = gridIdx[(r + 2) * cols + c];
        if (bendV >= 0) addConstraint(cur, bendV, K_BEND);
      }
    }
  }

  return {
    count,
    pinLocal,
    pinBone,
    pinned,
    uvs,
    indices: new Uint16Array(triList),
    cA: new Uint16Array(cAList),
    cB: new Uint16Array(cBList),
    cRest: new Float32Array(cRestList),
    cK: new Float32Array(cKList),
  };
}

function buildGarmentData(
  garment: VerletClothGarmentId,
  sx: number,
  sy: number,
  sz: number,
  hipMul = 1.0,
): GarmentBuildData {
  const hipSx = sx * (0.55 + 0.45 * hipMul);
  const hipSz = sz * (0.65 + 0.35 * hipMul);

  if (garment === 'pleated_skirt') {
    // Flowing waist-pinned pleated skirt tailored tightly to hip contour (wraps full 360°)
    const cols = 22;
    const rows = 10;
    return buildGridGarmentTopology(cols, rows, true, (c, r) => {
      const v = r / (rows - 1);
      const theta = (c / cols) * Math.PI * 2;
      const pleat = 1 + Math.sin(c * Math.PI * 2 * 0.5) * 0.048 * v;
      const rx = THREE.MathUtils.lerp(0.148, 0.275, Math.pow(v, 0.86)) * hipSx * pleat;
      const rz = THREE.MathUtils.lerp(0.124, 0.246, Math.pow(v, 0.86)) * hipSz * pleat;
      const y = THREE.MathUtils.lerp(0.072, -0.285, v) * sy;
      return {
        alive: true,
        x: Math.sin(theta) * rx,
        y,
        z: Math.cos(theta) * rz,
        pinned: r === 0,
        bone: PIN_BONE_HIP,
      };
    });
  }

  if (garment === 'split_tunic') {
    // Belted warrior / scholar split coat panels fitted cleanly at the waist belt
    const cols = 24;
    const rows = 12;
    return buildGridGarmentTopology(cols, rows, true, (c, r) => {
      const v = r / (rows - 1);
      const isFrontSlit = c === 0 || (v > 0.14 && c === cols - 1);
      const isSideSlit = v > 0.24 && (c === 6 || c === 18);
      if (isFrontSlit || isSideSlit) {
        return { alive: false, x: 0, y: 0, z: 0, pinned: false, bone: PIN_BONE_HIP };
      }

      const theta = ((c + 0.5) / cols) * Math.PI * 2;
      const flare = THREE.MathUtils.lerp(1.0, 1.44, Math.pow(v, 0.94));
      const rx = 0.152 * hipSx * flare;
      const rz = 0.128 * hipSz * flare;
      const y = THREE.MathUtils.lerp(0.082, -0.36, v) * sy;
      return {
        alive: true,
        x: Math.sin(theta) * rx,
        y,
        z: Math.cos(theta) * rz,
        pinned: r === 0 || (r === 1 && v < 0.12),
        bone: PIN_BONE_HIP,
      };
    });
  }

  if (garment === 'hoodie_hem') {
    // Tailored layered hoodie lower torso drape hugging the waist & back hem cleanly
    const cols = 20;
    const rows = 9;
    return buildGridGarmentTopology(cols, rows, true, (c, r) => {
      const v = r / (rows - 1);
      const theta = (c / cols) * Math.PI * 2;
      const blouson = 1 + Math.sin(v * Math.PI) * 0.06;
      const rx = THREE.MathUtils.lerp(0.146, 0.172, v) * sx * blouson;
      const rz = THREE.MathUtils.lerp(0.120, 0.144, v) * sz * blouson;
      const backDrop = Math.max(0, -Math.cos(theta)) * 0.042 * v;
      const y = (THREE.MathUtils.lerp(0.22, -0.072, v) - backDrop) * sy;
      return {
        alive: true,
        x: Math.sin(theta) * rx,
        y,
        z: Math.cos(theta) * rz,
        pinned: r === 0,
        bone: PIN_BONE_TORSO,
      };
    });
  }

  if (garment === 'hero_cape') {
    // Shoulder-pinned billowing anime hero cape seated flush along upper back & shoulders
    const cols = 15;
    const rows = 13;
    return buildGridGarmentTopology(cols, rows, false, (c, r) => {
      const u = 0.5 - c / (cols - 1); // +0.5 .. -0.5 so outward normal points -Z
      const v = r / (rows - 1);
      const halfWidth = THREE.MathUtils.lerp(0.185, 0.37, Math.pow(v, 0.85)) * sx;
      const x = u * 2 * halfWidth;
      const shoulderWrap = (1 - v) * Math.cos(u * Math.PI) * 0.042;
      const z = -0.126 * sz - v * 0.135 - shoulderWrap + (1 - v) * (u * u) * 0.13;
      const y = THREE.MathUtils.lerp(0.415, -0.34, v) * sy;
      return {
        alive: true,
        x,
        y,
        z,
        pinned: r === 0,
        bone: PIN_BONE_TORSO,
      };
    });
  }

  if (garment === 'draped_poncho') {
    // Square poncho grid with a real BRIDGED NECK HOLE cut out of the center!
    const cols = 15;
    const rows = 15;
    return buildGridGarmentTopology(cols, rows, false, (c, r) => {
      const ux = (c / (cols - 1) - 0.5) * 2; // -1 .. +1
      const uz = (r / (rows - 1) - 0.5) * 2; // -1 .. +1
      const radial = Math.hypot(ux, uz);
      const isHole = radial < 0.28;
      if (isHole) {
        return { alive: false, x: 0, y: 0, z: 0, pinned: false, bone: PIN_BONE_TORSO };
      }
      const isCollarPin = radial < 0.43;
      const drop = Math.max(0, radial - 0.32);
      const x = ux * 0.42 * sx;
      const z = uz * 0.34 * sz;
      const y = (0.442 - drop * 0.50) * sy;
      return {
        alive: true,
        x,
        y,
        z,
        pinned: isCollarPin,
        bone: PIN_BONE_TORSO,
      };
    });
  }

  // Open Jacket or Long Trench Coat: tailored torso wrap with OPEN FRONT GAP + BRIDGED ARMHOLE CUTOUTS
  // so upper arms emerge cleanly out of the sleeves instead of slicing through solid jacket flanks!
  const isTrench = garment === 'trench_coat';
  const cols = 22;
  const rows = isTrench ? 14 : 11;
  return buildGridGarmentTopology(cols, rows, true, (c, r) => {
    const v = r / (rows - 1);
    const theta = ((c + 0.5) / cols) * Math.PI * 2; // 0 is +Z front, PI is -Z back
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Crisp open front lapel gap
    const isFrontGap = c === 0 || c === cols - 1;
    // Bridged left & right armhole openings right where the arms attach (rows 1..2/3 on ±X flanks)
    const armholeMaxRow = isTrench ? 3 : 2;
    const isArmhole = r >= 1 && r <= armholeMaxRow && Math.abs(sinT) > 0.84;
    if (isFrontGap || isArmhole) {
      return { alive: false, x: 0, y: 0, z: 0, pinned: false, bone: PIN_BONE_TORSO };
    }

    const flare = isTrench
      ? THREE.MathUtils.lerp(1.0, 1.48, Math.pow(v, 1.04))
      : THREE.MathUtils.lerp(1.0, 1.20, Math.pow(v, 0.95));
    const rx = 0.162 * sx * flare;
    const rz = 0.132 * sz * flare;
    const yTop = 0.422 * sy;
    const yBot = (isTrench ? -0.34 : -0.055) * sy;
    const y = THREE.MathUtils.lerp(yTop, yBot, v);

    const isBack = cosT < -0.15;
    const isPinned = r === 0 || (r === 1 && isBack);
    return {
      alive: true,
      x: sinT * rx,
      y,
      z: cosT * rz,
      pinned: isPinned,
      bone: PIN_BONE_TORSO,
    };
  });
}

export class VerletClothRig {
  public readonly group: THREE.Group;
  public readonly mesh: THREE.Mesh;
  public readonly outlineMesh: THREE.Mesh;
  public readonly garment: VerletClothGarmentId;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshToonMaterial;
  private readonly outlineMat: THREE.ShaderMaterial;

  // Structure-of-Arrays (SoA) simulation buffers — ZERO per-frame allocations!
  private readonly count: number;
  private readonly pos: Float32Array;
  private readonly prev: Float32Array;
  private readonly pinLocal: Float32Array;
  private readonly pinBone: Uint8Array;
  private readonly pinned: Uint8Array;
  private readonly meshPos: Float32Array;
  private readonly meshNorm: Float32Array;
  private readonly indices: Uint16Array;

  private readonly cCount: number;
  private readonly cA: Uint16Array;
  private readonly cB: Uint16Array;
  private readonly cRest: Float32Array;
  private readonly cK: Float32Array;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly normAttr: THREE.BufferAttribute;

  private fabric: ClothFabricSpec;
  private initialized = false;
  private readonly prevRootPos = new THREE.Vector3();
  private readonly prevRootFwd = new THREE.Vector3(0, 0, 1);

  // Optional debug wireframe collider meshes (lazy built when showColliders is enabled)
  private debugGroup: THREE.Group | null = null;
  private debugCapsules: THREE.Mesh[] = [];
  private debugMat: THREE.MeshBasicMaterial | null = null;
  private debugGeo: THREE.CapsuleGeometry | null = null;

  constructor(config: VerletClothConfig) {
    this.garment = config.garment;
    this.fabric = CLOTH_FABRIC_PRESETS[config.fabric ?? 'cotton'];
    this.group = new THREE.Group();
    this.group.name = `verlet_cloth_${config.garment}`;
    this.group.userData.isNonSolid = true;
    this.group.userData.isCloth = true;

    const data = buildGarmentData(
      config.garment,
      config.torsoScaleX ?? 1,
      config.torsoScaleY ?? 1,
      config.torsoScaleZ ?? 1,
      config.hipScaleMul ?? 1,
    );

    this.count = data.count;
    this.pinLocal = data.pinLocal;
    this.pinBone = data.pinBone;
    this.pinned = data.pinned;
    this.indices = data.indices;

    this.pos = new Float32Array(this.count * 3);
    this.prev = new Float32Array(this.count * 3);
    this.meshPos = new Float32Array(this.count * 3);
    this.meshNorm = new Float32Array(this.count * 3);

    this.cCount = data.cA.length;
    this.cA = data.cA;
    this.cB = data.cB;
    this.cRest = data.cRest;
    this.cK = data.cK;

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.meshPos, 3);
    this.normAttr = new THREE.BufferAttribute(this.meshNorm, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.normAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('normal', this.normAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    this.geometry.setIndex(new THREE.BufferAttribute(this.indices, 1));

    const hasHemTrim =
      config.garment === 'split_tunic' ||
      config.garment === 'trench_coat' ||
      config.garment === 'pleated_skirt' ||
      config.garment === 'hero_cape';
    this.material = createClothPlanBMaterial(
      config.primaryColor,
      config.liningColor,
      config.trimColor ?? config.liningColor,
      config.halftoneShadow ?? true,
      hasHemTrim,
    );
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    this.outlineMat = createClothOutlineMaterial(config.outlineWidthPx ?? 1.9);
    this.outlineMesh = new THREE.Mesh(this.geometry, this.outlineMat);
    this.outlineMesh.frustumCulled = false;
    this.outlineMesh.renderOrder = -1;
    this.group.add(this.outlineMesh);
  }

  public setColors(primaryColor: string, liningColor: string, trimColor?: string): void {
    this.material.color.set(primaryColor);
    const ud = this.material.userData as {
      liningUniform?: { value: THREE.Color };
      trimUniform?: { value: THREE.Color };
    };
    if (ud.liningUniform) {
      ud.liningUniform.value.set(liningColor);
    }
    if (ud.trimUniform) {
      ud.trimUniform.value.set(trimColor ?? liningColor);
    }
  }

  public setFabric(fabricId: ClothFabricPresetId): void {
    this.fabric = CLOTH_FABRIC_PRESETS[fabricId];
  }

  public resetToRest(): void {
    this.initialized = false;
  }

  private snapAllParticlesToBones(
    torsoMatrixWorld: THREE.Matrix4,
    hipMatrixWorld: THREE.Matrix4,
  ): void {
    const n = this.count;
    const pinLocal = this.pinLocal;
    const pinBone = this.pinBone;
    const pos = this.pos;
    const prev = this.prev;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      _vScratch.set(pinLocal[i3], pinLocal[i3 + 1], pinLocal[i3 + 2]);
      _vScratch.applyMatrix4(pinBone[i] === PIN_BONE_HIP ? hipMatrixWorld : torsoMatrixWorld);
      pos[i3] = _vScratch.x;
      pos[i3 + 1] = _vScratch.y;
      pos[i3 + 2] = _vScratch.z;
      prev[i3] = _vScratch.x;
      prev[i3 + 1] = _vScratch.y;
      prev[i3 + 2] = _vScratch.z;
    }
  }

  /**
   * Executes one frame of Verlet cloth physics:
   *  (1) Verlet integration + gravity + spatial gusty wind
   *  (2) ITER x [ Solve Structural/Shear/Bend Constraints + Capsule Collisions + Verlet Friction ]
   *  (3) Floor clamp + tangential friction + zero-GC mesh position & manual vertex normal update
   */
  public update(opts: VerletClothUpdateOptions): void {
    const {
      rootMatrixWorld,
      torsoMatrixWorld,
      hipMatrixWorld,
      capsules,
      capsuleCount,
      dt,
      timeSec,
      windX = 0,
      windY = 0,
      windZ = 0,
      gustStrength = 0.4,
      floorY = 0.018,
      frozen = false,
      showColliders = false,
    } = opts;

    _rootPosScratch.setFromMatrixPosition(rootMatrixWorld);
    _rootFwdScratch
      .set(rootMatrixWorld.elements[8], 0, rootMatrixWorld.elements[10])
      .normalize();

    const jumpedTooFar =
      this.initialized && _rootPosScratch.distanceToSquared(this.prevRootPos) > 0.65;

    if (!this.initialized || jumpedTooFar) {
      this.snapAllParticlesToBones(torsoMatrixWorld, hipMatrixWorld);
      this.initialized = true;
      this.prevRootPos.copy(_rootPosScratch);
      this.prevRootFwd.copy(_rootFwdScratch);
      // Settle cleanly over body capsules on first spawn / scene cut so cloth never starts embedded or explodes
      for (let settle = 0; settle < 6; settle++) {
        this.solveConstraintsAndCollisions(capsules, capsuleCount, 0.92, 0.72);
      }
      this.prev.set(this.pos);
    }

    // Derive true character world linear velocity & yaw spin rate for automatic slipstream billow + radial turn flare!
    const safeVelDt = Math.max(0.005, Math.min(0.05, dt || 0.016));
    const rootVx = THREE.MathUtils.clamp((_rootPosScratch.x - this.prevRootPos.x) / safeVelDt, -6.5, 6.5);
    const rootVy = THREE.MathUtils.clamp((_rootPosScratch.y - this.prevRootPos.y) / safeVelDt, -5.0, 5.0);
    const rootVz = THREE.MathUtils.clamp((_rootPosScratch.z - this.prevRootPos.z) / safeVelDt, -6.5, 6.5);
    const dotFwd = THREE.MathUtils.clamp(
      this.prevRootFwd.x * _rootFwdScratch.x + this.prevRootFwd.z * _rootFwdScratch.z,
      -1,
      1,
    );
    const spinRate = Math.min(10.0, Math.acos(dotFwd) / safeVelDt);
    const spinFlareAccel = spinRate * spinRate * 0.16;

    this.prevRootPos.copy(_rootPosScratch);
    this.prevRootFwd.copy(_rootFwdScratch);

    if (!frozen && dt > 0.0001) {
      const clampedDt = Math.min(0.033, dt);
      // 2 substeps per frame acts as tunneling guard when character sprints, punches, or hops
      const substeps = 2;
      const h = clampedDt / substeps;
      const h2 = h * h;
      const maxSubStepDist = 0.085;

      const fabric = this.fabric;
      const damping = fabric.damping;
      const gravH2 = fabric.gravity * h2;
      const windGainH2 = fabric.windGain * h2;
      const effWindX = windX - rootVx * 2.15;
      const effWindY = windY - rootVy * 0.95;
      const effWindZ = windZ - rootVz * 2.15;
      const centerX = _rootPosScratch.x;
      const centerZ = _rootPosScratch.z;
      const n = this.count;
      const pos = this.pos;
      const prev = this.prev;
      const pinned = this.pinned;
      const pinLocal = this.pinLocal;
      const pinBone = this.pinBone;

      for (let sub = 0; sub < substeps; sub++) {
        // (1) VERLET INTEGRATION + PIN TARGETS + MOTION-COUPLED AIRFLOW + SPIN FLARE
        for (let i = 0; i < n; i++) {
          const i3 = i * 3;
          if (pinned[i]) {
            _vScratch.set(pinLocal[i3], pinLocal[i3 + 1], pinLocal[i3 + 2]);
            _vScratch.applyMatrix4(
              pinBone[i] === PIN_BONE_HIP ? hipMatrixWorld : torsoMatrixWorld,
            );
            pos[i3] = _vScratch.x;
            pos[i3 + 1] = _vScratch.y;
            pos[i3 + 2] = _vScratch.z;
            prev[i3] = _vScratch.x;
            prev[i3 + 1] = _vScratch.y;
            prev[i3 + 2] = _vScratch.z;
            continue;
          }

          const px = pos[i3];
          const py = pos[i3 + 1];
          const pz = pos[i3 + 2];

          let vx = (px - prev[i3]) * damping;
          let vy = (py - prev[i3 + 1]) * damping;
          let vz = (pz - prev[i3 + 2]) * damping;

          // Velocity clamp prevents cloth stretch explosions during rapid anime snaps / punches
          const vMag = Math.hypot(vx, vy, vz);
          if (vMag > maxSubStepDist) {
            const s = maxSubStepDist / vMag;
            vx *= s;
            vy *= s;
            vz *= s;
          }

          prev[i3] = px;
          prev[i3 + 1] = py;
          prev[i3 + 2] = pz;

          // Sinusoidal spatial wind turbulence per particle so cloth ripples organically!
          const wave =
            Math.sin(timeSec * 5.2 + px * 7.5 + py * 6.0) * 0.55 +
            Math.cos(timeSec * 3.1 - pz * 8.0 + py * 4.5) * 0.45;
          const gust = 1.0 + wave * gustStrength;

          // Radial centrifugal flare during fast character turns/spins
          let radX = 0;
          let radZ = 0;
          if (spinFlareAccel > 0.05) {
            const rx = px - centerX;
            const rz = pz - centerZ;
            const rLen = Math.hypot(rx, rz);
            if (rLen > 0.02) {
              const invR = spinFlareAccel / rLen;
              radX = rx * invR;
              radZ = rz * invR;
            }
          }

          pos[i3] = px + vx + (effWindX * gust + wave * gustStrength * 0.65 + radX) * windGainH2;
          pos[i3 + 1] = py + vy - gravH2 + (effWindY + wave * gustStrength * 0.32) * windGainH2;
          pos[i3 + 2] = pz + vz + (effWindZ * gust - Math.abs(wave) * gustStrength * 0.4 + radZ) * windGainH2;
        }

        // (2) CONSTRAINTS + CAPSULE COLLISIONS INTERLEAVED (5 iterations per substep for rock-solid silhouette!)
        for (let iter = 0; iter < 5; iter++) {
          this.solveConstraintsAndCollisions(
            capsules,
            capsuleCount,
            fabric.stiffness,
            fabric.frictionKeep,
          );
        }

        // (3) FLOOR CLAMP + TANGENTIAL FLOOR FRICTION
        for (let i = 0; i < n; i++) {
          if (pinned[i]) continue;
          const i3 = i * 3;
          if (pos[i3 + 1] < floorY) {
            pos[i3 + 1] = floorY;
            const vx = pos[i3] - prev[i3];
            const vz = pos[i3 + 2] - prev[i3 + 2];
            prev[i3] = pos[i3] - vx * 0.55;
            prev[i3 + 2] = pos[i3 + 2] - vz * 0.55;
          }
        }
      }
    }

    // (4) WRITE SIMULATED POSITIONS INTO ROOT-LOCAL MESH + ZERO-GC MANUAL NORMALS
    this.syncToGeometry(rootMatrixWorld);

    // Optional debug capsule collider wireframe overlay
    this.updateDebugColliders(showColliders, rootMatrixWorld, capsules, capsuleCount);
  }

  private solveConstraintsAndCollisions(
    capsules: readonly BodyCapsuleCollider[],
    capsuleCount: number,
    stiffness: number,
    frictionKeep: number,
  ): void {
    const pos = this.pos;
    const prev = this.prev;
    const pinned = this.pinned;
    const cA = this.cA;
    const cB = this.cB;
    const cRest = this.cRest;
    const cK = this.cK;
    const m = this.cCount;

    // 2a. Distance constraints (Structural / Shear / Bend)
    for (let i = 0; i < m; i++) {
      const a = cA[i];
      const b = cB[i];
      const wa = pinned[a] ? 0 : 1;
      const wb = pinned[b] ? 0 : 1;
      const wSum = wa + wb;
      if (wSum === 0) continue;

      const a3 = a * 3;
      const b3 = b * 3;
      const dx = pos[b3] - pos[a3];
      const dy = pos[b3 + 1] - pos[a3 + 1];
      const dz = pos[b3 + 2] - pos[a3 + 2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 1e-6) continue;

      const err = ((d - cRest[i]) / d) * cK[i] * stiffness;
      const invW = 1 / wSum;
      if (wa) {
        const sA = err * wa * invW;
        pos[a3] += dx * sA;
        pos[a3 + 1] += dy * sA;
        pos[a3 + 2] += dz * sA;
      }
      if (wb) {
        const sB = err * wb * invW;
        pos[b3] -= dx * sB;
        pos[b3 + 1] -= dy * sB;
        pos[b3 + 2] -= dz * sB;
      }
    }

    // 2b. Capsule Collisions INSIDE constraint loop + Verlet Implicit Friction!
    const n = this.count;
    for (let i = 0; i < n; i++) {
      if (pinned[i]) continue;
      const i3 = i * 3;
      let px = pos[i3];
      let py = pos[i3 + 1];
      let pz = pos[i3 + 2];
      let collided = false;

      for (let c = 0; c < capsuleCount; c++) {
        const cap = capsules[c];
        const abx = cap.p1x - cap.p0x;
        const aby = cap.p1y - cap.p0y;
        const abz = cap.p1z - cap.p0z;
        const abLenSq = abx * abx + aby * aby + abz * abz;

        let t = 0;
        if (abLenSq > 1e-7) {
          t = ((px - cap.p0x) * abx + (py - cap.p0y) * aby + (pz - cap.p0z) * abz) / abLenSq;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
        }

        const cx = cap.p0x + abx * t;
        const cy = cap.p0y + aby * t;
        const cz = cap.p0z + abz * t;

        let nx = px - cx;
        let ny = py - cy;
        let nz = pz - cz;
        const dSq = nx * nx + ny * ny + nz * nz;
        const minR = cap.radius + CLOTH_SURFACE_OFFSET;

        if (dSq < minR * minR) {
          const d = Math.sqrt(dSq);
          if (d < 1e-6) {
            // Degenerate center-axis guard: push upward cleanly, never produce NaN!
            nx = 0;
            ny = 1;
            nz = 0;
          } else {
            const invD = 1 / d;
            nx *= invD;
            ny *= invD;
            nz *= invD;
          }
          // Single-step full projection to surface + offset (zero slow sinking!)
          px = cx + nx * minR;
          py = cy + ny * minR;
          pz = cz + nz * minR;
          collided = true;
        }
      }

      if (collided) {
        pos[i3] = px;
        pos[i3 + 1] = py;
        pos[i3 + 2] = pz;
        // Verlet implicit friction: dissipate (1 - frictionKeep) of implicit velocity while contacting body!
        const vx = px - prev[i3];
        const vy = py - prev[i3 + 1];
        const vz = pz - prev[i3 + 2];
        prev[i3] = px - vx * frictionKeep;
        prev[i3 + 1] = py - vy * frictionKeep;
        prev[i3 + 2] = pz - vz * frictionKeep;
      }
    }
  }

  private syncToGeometry(rootMatrixWorld: THREE.Matrix4): void {
    _invRootScratch.copy(rootMatrixWorld).invert();
    const m = _invRootScratch.elements;
    const m00 = m[0], m01 = m[4], m02 = m[8], m03 = m[12];
    const m10 = m[1], m11 = m[5], m12 = m[9], m13 = m[13];
    const m20 = m[2], m21 = m[6], m22 = m[10], m23 = m[14];

    const n = this.count;
    const pos = this.pos;
    const meshPos = this.meshPos;
    const meshNorm = this.meshNorm;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const wx = pos[i3];
      const wy = pos[i3 + 1];
      const wz = pos[i3 + 2];
      meshPos[i3] = m00 * wx + m01 * wy + m02 * wz + m03;
      meshPos[i3 + 1] = m10 * wx + m11 * wy + m12 * wz + m13;
      meshPos[i3 + 2] = m20 * wx + m21 * wy + m22 * wz + m23;
      meshNorm[i3] = 0;
      meshNorm[i3 + 1] = 0;
      meshNorm[i3 + 2] = 0;
    }

    // Manual ZERO-GC vertex normal computation (replaces Three's allocating computeVertexNormals!)
    const indices = this.indices;
    const idxLen = indices.length;
    for (let i = 0; i < idxLen; i += 3) {
      const a3 = indices[i] * 3;
      const b3 = indices[i + 1] * 3;
      const c3 = indices[i + 2] * 3;

      const e1x = meshPos[b3] - meshPos[a3];
      const e1y = meshPos[b3 + 1] - meshPos[a3 + 1];
      const e1z = meshPos[b3 + 2] - meshPos[a3 + 2];

      const e2x = meshPos[c3] - meshPos[a3];
      const e2y = meshPos[c3 + 1] - meshPos[a3 + 1];
      const e2z = meshPos[c3 + 2] - meshPos[a3 + 2];

      const fnx = e1y * e2z - e1z * e2y;
      const fny = e1z * e2x - e1x * e2z;
      const fnz = e1x * e2y - e1y * e2x;

      meshNorm[a3] += fnx;
      meshNorm[a3 + 1] += fny;
      meshNorm[a3 + 2] += fnz;
      meshNorm[b3] += fnx;
      meshNorm[b3 + 1] += fny;
      meshNorm[b3 + 2] += fnz;
      meshNorm[c3] += fnx;
      meshNorm[c3 + 1] += fny;
      meshNorm[c3 + 2] += fnz;
    }

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const nx = meshNorm[i3];
      const ny = meshNorm[i3 + 1];
      const nz = meshNorm[i3 + 2];
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-6) {
        const invL = 1 / len;
        meshNorm[i3] = nx * invL;
        meshNorm[i3 + 1] = ny * invL;
        meshNorm[i3 + 2] = nz * invL;
      } else {
        meshNorm[i3] = 0;
        meshNorm[i3 + 1] = 1;
        meshNorm[i3 + 2] = 0;
      }
    }

    this.posAttr.needsUpdate = true;
    this.normAttr.needsUpdate = true;
  }

  private updateDebugColliders(
    show: boolean,
    rootMatrixWorld: THREE.Matrix4,
    capsules: readonly BodyCapsuleCollider[],
    capsuleCount: number,
  ): void {
    if (!show) {
      if (this.debugGroup) this.debugGroup.visible = false;
      return;
    }
    if (!this.debugGroup) {
      this.debugGroup = new THREE.Group();
      this.debugGeo = new THREE.CapsuleGeometry(1, 1, 6, 12);
      this.debugMat = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        wireframe: true,
        transparent: true,
        opacity: 0.38,
      });
      this.group.add(this.debugGroup);
    }
    this.debugGroup.visible = true;

    while (this.debugCapsules.length < capsuleCount) {
      const m = new THREE.Mesh(this.debugGeo!, this.debugMat!);
      this.debugGroup.add(m);
      this.debugCapsules.push(m);
    }

    _invRootScratch.copy(rootMatrixWorld).invert();

    for (let i = 0; i < this.debugCapsules.length; i++) {
      const mesh = this.debugCapsules[i];
      if (i >= capsuleCount) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const cap = capsules[i];
      _dbgP0.set(cap.p0x, cap.p0y, cap.p0z).applyMatrix4(_invRootScratch);
      _dbgP1.set(cap.p1x, cap.p1y, cap.p1z).applyMatrix4(_invRootScratch);
      _dbgMid.addVectors(_dbgP0, _dbgP1).multiplyScalar(0.5);
      _dbgDir.subVectors(_dbgP1, _dbgP0);
      const segLen = _dbgDir.length();
      mesh.position.copy(_dbgMid);
      if (segLen > 1e-4) {
        _dbgDir.divideScalar(segLen);
        mesh.quaternion.setFromUnitVectors(_dbgUp, _dbgDir);
      } else {
        mesh.quaternion.identity();
      }
      const r = cap.radius;
      // CapsuleGeometry(1, 1) has total height = 3 (radius 1 + cylinder 1 + radius 1)
      mesh.scale.set(r, Math.max(0.01, (segLen + r * 2) / 3), r);
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.outlineMat.dispose();
    this.debugGeo?.dispose();
    this.debugMat?.dispose();
  }
}
