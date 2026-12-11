import * as THREE from 'three';
import {
  isPlanBStylePreset,
  StickmanBodyArchetype,
  StickmanBodyShape,
  StickmanComicEmote,
  StickmanStyleConfig,
  StickmanStylePresetId,
} from '../story/directorStore';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import {
  addScreenSpaceOutline,
  createScreenSpaceOutlineMaterial,
  createToonGradient,
} from './shaders';
import {
  CurvedAnimeFaceRig,
  type FaceRendererMode,
} from './curvedAnimeFaceRig';

const INK_HEX = '#16121e';

// ============================================================================
// 1. PROCEDURAL TEXTURES & CUSTOM SHADER MATERIALS (PLANS A–E)
// ============================================================================
let cachedClayBumpTex: THREE.CanvasTexture | null = null;
let cachedHalftoneDotTex: THREE.CanvasTexture | null = null;

export function getClayFingerprintBumpTexture(): THREE.CanvasTexture {
  if (cachedClayBumpTex) return cachedClayBumpTex;
  const size = 256;
  const c = create2dCanvas(size, size);
  const ctx = get2dContext(c);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Subtle organic thumbprint swirls + fine matte clay grain (linear bump data)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.4;
    const v = Math.round(108 + rand() * 44);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle fingerprint ridge arcs for tactile stop-motion clay charm
  ctx.lineWidth = 1.6;
  for (let cluster = 0; cluster < 6; cluster++) {
    const cx = rand() * size;
    const cy = rand() * size;
    for (let ring = 1; ring <= 7; ring++) {
      const shade = ring % 2 === 0 ? 156 : 96;
      ctx.strokeStyle = `rgba(${shade},${shade},${shade},0.42)`;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        ring * 5.2,
        ring * 3.4,
        cluster * 0.7,
        0.2,
        Math.PI * 1.45,
      );
      ctx.stroke();
    }
  }

  const tex = createCanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 2.4);
  tex.colorSpace = THREE.NoColorSpace;
  tex.userData.isSharedResource = true;
  cachedClayBumpTex = tex;
  return tex;
}

export function getHalftonePatternTexture(): THREE.CanvasTexture {
  if (cachedHalftoneDotTex) return cachedHalftoneDotTex;
  const size = 128;
  const c = create2dCanvas(size, size);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#181422';
  const step = 16;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const off = (Math.floor(y / step) % 2) * (step * 0.5);
      ctx.beginPath();
      ctx.arc((x + off) % size, y + step * 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = createCanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.userData.isSharedResource = true;
  cachedHalftoneDotTex = tex;
  return tex;
}

/**
 * Creates a styled material tailored to any of Plans A–E, Classic, or Signature Mix.
 * Uses built-in lit materials extended via onBeforeCompile so full shadows & studio lights work cleanly.
 */
export function createStyledStickmanMaterial(
  colorHex: THREE.ColorRepresentation,
  preset: StickmanStylePresetId,
  opts?: {
    rimColor?: THREE.ColorRepresentation;
    map?: THREE.Texture | null;
    isInkLimb?: boolean;
  },
): THREE.Material {
  const grad3 = createToonGradient([108, 192, 255]);
  const baseColor = new THREE.Color(colorHex);
  const rimCol = new THREE.Color(opts?.rimColor ?? '#38bdf8');

  if (preset === 'plan_a_vinyl') {
    const mat = new THREE.MeshPhysicalMaterial({
      color: baseColor,
      map: opts?.map ?? null,
      roughness: opts?.isInkLimb ? 0.34 : 0.38,
      metalness: 0.02,
      clearcoat: opts?.isInkLimb ? 0.45 : 0.72,
      clearcoatRoughness: 0.2,
    });
    return mat;
  }

  if (preset === 'plan_c_clay') {
    const clayBump = getClayFingerprintBumpTexture();
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      map: opts?.map ?? null,
      roughness: opts?.isInkLimb ? 0.72 : 0.86,
      metalness: 0.0,
      bumpMap: clayBump,
      bumpScale: opts?.isInkLimb ? 0.008 : 0.018,
    });
    return mat;
  }

  if (isPlanBStylePreset(preset)) {
    const mat = new THREE.MeshToonMaterial({
      color: baseColor,
      map: opts?.map ?? null,
      gradientMap: grad3,
    });
    if (!opts?.isInkLimb) {
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          float lumaHt = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          // Screen-space rotated Ben-Day halftone dots + cross-hatch in mid/deep shadows
          vec2 sc = gl_FragCoord.xy * 0.24;
          mat2 rot45 = mat2(0.7071, -0.7071, 0.7071, 0.7071);
          vec2 cell = fract(rot45 * sc) - 0.5;
          float dotDist = length(cell);
          float shadowStrength = clamp((0.68 - lumaHt) * 1.9, 0.0, 1.0);
          float dotMask = smoothstep(0.36 * shadowStrength, 0.36 * shadowStrength - 0.08, dotDist);
          float hatch = smoothstep(0.14, 0.04, abs(fract((gl_FragCoord.x + gl_FragCoord.y) * 0.16) - 0.5)) * smoothstep(0.45, 0.18, lumaHt);
          float inkAmt = clamp(dotMask * 0.36 + hatch * 0.32, 0.0, 0.52);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.08, 0.07, 0.12), inkAmt);
          #include <dithering_fragment>
          `,
        );
      };
      mat.customProgramCacheKey = () => 'stickman_plan_b_halftone_v1';
    }
    return mat;
  }

  if (preset === 'plan_e_rimlit' || preset === 'signature_mix') {
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      map: opts?.map ?? null,
      roughness: opts?.isInkLimb ? 0.52 : 0.48,
      metalness: 0.06,
    });
    const rimStrength = preset === 'plan_e_rimlit' ? 0.92 : 0.58;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = { value: rimCol.clone() };
      shader.uniforms.uRimStrength = { value: rimStrength };
      shader.fragmentShader =
        `uniform vec3 uRimColor;\nuniform float uRimStrength;\n` +
        shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          vec3 rimN = normalize(vNormal);
          vec3 rimV = normalize(vViewPosition);
          float rimF = pow(1.0 - clamp(dot(rimN, rimV), 0.0, 1.0), 2.35);
          float steppedRim = smoothstep(0.24, 0.62, rimF);
          gl_FragColor.rgb += uRimColor * steppedRim * uRimStrength;
          #include <dithering_fragment>
          `,
        );
    };
    mat.customProgramCacheKey = () => `stickman_rimlit_${preset}_v1`;
    return mat;
  }

  // Classic & Plan D (crisp cel-shaded toon)
  return new THREE.MeshToonMaterial({
    color: baseColor,
    map: opts?.map ?? null,
    gradientMap: grad3,
  });
}

// ============================================================================
// 2. DISTINCT HEIGHT & BODY-TYPE VARIETY ARCHETYPES
// ============================================================================
export interface BodyArchetypeProfile {
  heightMul: number;
  torsoScaleX: number;
  torsoScaleY: number;
  torsoScaleZ: number;
  headScaleMul: number;
  limbRadiusMul: number;
}

export interface BodyShapeMetrics {
  pelvisY: number;
  shoulderX: number;
  shoulderOuterHalfX: number;
  lowerOuterHalfX: number;
  torsoFrontHalfZ: number;
  shoulderY: number;
  neckY: number;
  hipX: number;
  armSegLen: number;
  legSegLen: number;
  torsoScaleX: number;
  torsoScaleY: number;
  torsoScaleZ: number;
  headScaleMul: number;
  showPelvisCap: boolean;
}

export function getBodyShapeMetrics(shape: StickmanBodyShape): BodyShapeMetrics {
  switch (shape) {
    case 'cropped_jacket':
      return {
        pelvisY: 0.62,
        shoulderX: 0.165,
        shoulderOuterHalfX: 0.158,
        lowerOuterHalfX: 0.190,
        torsoFrontHalfZ: 0.148,
        shoulderY: 0.37,
        neckY: 0.43,
        hipX: 0.082,
        armSegLen: 0.25,
        legSegLen: 0.295,
        torsoScaleX: 1.08,
        torsoScaleY: 0.96,
        torsoScaleZ: 0.94,
        headScaleMul: 1.0,
        showPelvisCap: true,
      };
    case 'lanky_lean':
      return {
        pelvisY: 0.72,
        shoulderX: 0.132,
        shoulderOuterHalfX: 0.120,
        lowerOuterHalfX: 0.106,
        torsoFrontHalfZ: 0.088,
        shoulderY: 0.41,
        neckY: 0.48,
        hipX: 0.072,
        armSegLen: 0.295,
        legSegLen: 0.345,
        torsoScaleX: 0.78,
        torsoScaleY: 1.14,
        torsoScaleZ: 0.80,
        headScaleMul: 0.92,
        showPelvisCap: true,
      };
    case 'bell_tunic':
      return {
        pelvisY: 0.56,
        shoulderX: 0.135,
        shoulderOuterHalfX: 0.128,
        lowerOuterHalfX: 0.230,
        torsoFrontHalfZ: 0.208,
        shoulderY: 0.34,
        neckY: 0.40,
        hipX: 0.078,
        armSegLen: 0.22,
        legSegLen: 0.26,
        torsoScaleX: 1.06,
        torsoScaleY: 0.92,
        torsoScaleZ: 1.04,
        headScaleMul: 1.14,
        showPelvisCap: false,
      };
    case 'v_triangle_hero':
      return {
        pelvisY: 0.66,
        shoulderX: 0.205,
        shoulderOuterHalfX: 0.212,
        lowerOuterHalfX: 0.118,
        torsoFrontHalfZ: 0.142,
        shoulderY: 0.40,
        neckY: 0.46,
        hipX: 0.078,
        armSegLen: 0.27,
        legSegLen: 0.315,
        torsoScaleX: 1.16,
        torsoScaleY: 1.04,
        torsoScaleZ: 0.86,
        headScaleMul: 0.96,
        showPelvisCap: true,
      };
    case 'wire_teardrop':
    default:
      return {
        pelvisY: 0.64,
        shoulderX: 0.145,
        shoulderOuterHalfX: 0.140,
        lowerOuterHalfX: 0.114,
        torsoFrontHalfZ: 0.106,
        shoulderY: 0.36,
        neckY: 0.42,
        hipX: 0.076,
        armSegLen: 0.255,
        legSegLen: 0.305,
        torsoScaleX: 0.88,
        torsoScaleY: 1.02,
        torsoScaleZ: 0.84,
        headScaleMul: 1.02,
        showPelvisCap: true,
      };
  }
}

const ARCHETYPE_PROFILES: Record<Exclude<StickmanBodyArchetype, 'auto'>, BodyArchetypeProfile> = {
  standard: {
    heightMul: 1.0,
    torsoScaleX: 1.0,
    torsoScaleY: 1.0,
    torsoScaleZ: 1.0,
    headScaleMul: 1.0,
    limbRadiusMul: 1.0,
  },
  tall_lanky: {
    heightMul: 1.12,
    torsoScaleX: 0.86,
    torsoScaleY: 1.08,
    torsoScaleZ: 0.88,
    headScaleMul: 0.9,
    limbRadiusMul: 0.88,
  },
  chibi_compact: {
    heightMul: 0.86,
    torsoScaleX: 1.1,
    torsoScaleY: 0.92,
    torsoScaleZ: 1.1,
    headScaleMul: 1.2,
    limbRadiusMul: 1.1,
  },
  broad_stocky: {
    heightMul: 0.97,
    torsoScaleX: 1.24,
    torsoScaleY: 0.98,
    torsoScaleZ: 1.16,
    headScaleMul: 0.96,
    limbRadiusMul: 1.16,
  },
};

export function resolveBodyArchetype(
  archetype: StickmanBodyArchetype,
  characterSeed = 0,
): Exclude<StickmanBodyArchetype, 'auto'> {
  if (archetype !== 'auto') return archetype;
  const order: Exclude<StickmanBodyArchetype, 'auto'>[] = [
    'standard',
    'tall_lanky',
    'chibi_compact',
    'broad_stocky',
  ];
  const idx = Math.abs(Math.round(characterSeed)) % order.length;
  return order[idx];
}

export function getBodyArchetypeProfile(
  archetype: StickmanBodyArchetype,
  characterSeed = 0,
): BodyArchetypeProfile {
  return ARCHETYPE_PROFILES[resolveBodyArchetype(archetype, characterSeed)];
}

// ============================================================================
// 3. ZERO-GC CURVED RUBBER-HOSE NOODLE LIMB MESH
// ============================================================================
const _rhP0 = new THREE.Vector3();
const _rhP1 = new THREE.Vector3();
const _rhP2 = new THREE.Vector3();
const _rhPt = new THREE.Vector3();
const _rhTan = new THREE.Vector3();
const _rhNorm = new THREE.Vector3();
const _rhBinorm = new THREE.Vector3();
const _rhPrevTan = new THREE.Vector3();
const _rhAxis = new THREE.Vector3();
const _rhQuat = new THREE.Quaternion();

export class RubberHoseLimbMesh {
  public readonly mesh: THREE.Mesh;
  public readonly geometry: THREE.BufferGeometry;
  private readonly rings: number;
  private readonly radial: number;
  private readonly baseRadius: number;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly normAttr: THREE.BufferAttribute;

  constructor(
    material: THREE.Material,
    baseRadius = 0.036,
    rings = 10,
    radial = 10,
  ) {
    this.rings = rings;
    this.radial = radial;
    this.baseRadius = baseRadius;

    const vertCount = (rings + 1) * (radial + 1);
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i <= rings; i++) {
      const v = i / rings;
      for (let j = 0; j <= radial; j++) {
        const u = j / radial;
        const idx = i * (radial + 1) + j;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = (i + 1) * (radial + 1) + j;
        const c = (i + 1) * (radial + 1) + (j + 1);
        const d = i * (radial + 1) + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(positions, 3);
    this.normAttr = new THREE.BufferAttribute(normals, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.normAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('normal', this.normAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;

    // Initialize default straight segment so bounding volume is valid
    this.updateCurve(0, 0, 0, 0, -0.25, 0.02, 0, -0.5, 0, 1.0);
  }

  /**
   * Deforms the pre-allocated noodle tube smoothly along quadratic Bézier (P0 -> P1 -> P2)
   * with zero per-frame allocations!
   */
  public updateCurve(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    radiusMul = 1.0,
  ): void {
    _rhP0.set(x0, y0, z0);
    _rhP1.set(x1, y1, z1);
    _rhP2.set(x2, y2, z2);

    const posArr = this.posAttr.array as Float32Array;
    const normArr = this.normAttr.array as Float32Array;
    const rings = this.rings;
    const radial = this.radial;

    // Initial tangent at t=0
    _rhPrevTan.set(
      2 * (_rhP1.x - _rhP0.x),
      2 * (_rhP1.y - _rhP0.y),
      2 * (_rhP1.z - _rhP0.z),
    );
    if (_rhPrevTan.lengthSq() < 1e-6) {
      _rhPrevTan.set(_rhP2.x - _rhP0.x, _rhP2.y - _rhP0.y, _rhP2.z - _rhP0.z);
    }
    if (_rhPrevTan.lengthSq() < 1e-6) _rhPrevTan.set(0, -1, 0);
    _rhPrevTan.normalize();

    // Pick initial perpendicular normal
    if (Math.abs(_rhPrevTan.z) < 0.9) {
      _rhNorm.set(0, 0, 1).cross(_rhPrevTan).normalize();
    } else {
      _rhNorm.set(1, 0, 0).cross(_rhPrevTan).normalize();
    }
    _rhBinorm.crossVectors(_rhPrevTan, _rhNorm).normalize();

    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const omt = 1 - t;
      // Quadratic Bézier position
      _rhPt.set(
        omt * omt * _rhP0.x + 2 * omt * t * _rhP1.x + t * t * _rhP2.x,
        omt * omt * _rhP0.y + 2 * omt * t * _rhP1.y + t * t * _rhP2.y,
        omt * omt * _rhP0.z + 2 * omt * t * _rhP1.z + t * t * _rhP2.z,
      );

      // Derivative tangent
      _rhTan.set(
        2 * omt * (_rhP1.x - _rhP0.x) + 2 * t * (_rhP2.x - _rhP1.x),
        2 * omt * (_rhP1.y - _rhP0.y) + 2 * t * (_rhP2.y - _rhP1.y),
        2 * omt * (_rhP1.z - _rhP0.z) + 2 * t * (_rhP2.z - _rhP1.z),
      );
      if (_rhTan.lengthSq() < 1e-6) {
        _rhTan.copy(_rhPrevTan);
      } else {
        _rhTan.normalize();
      }

      // Parallel transport frame to prevent twisting
      if (i > 0) {
        _rhAxis.crossVectors(_rhPrevTan, _rhTan);
        const sinA = _rhAxis.length();
        if (sinA > 1e-5) {
          _rhAxis.divideScalar(sinA);
          const cosA = THREE.MathUtils.clamp(_rhPrevTan.dot(_rhTan), -1, 1);
          _rhQuat.setFromAxisAngle(_rhAxis, Math.acos(cosA));
          _rhNorm.applyQuaternion(_rhQuat).normalize();
          _rhBinorm.crossVectors(_rhTan, _rhNorm).normalize();
        }
        _rhPrevTan.copy(_rhTan);
      }

      // Subtle rubber-hose mid-bend volume & tapered wrist/ankle ends
      const endPinch = i === 0 || i === rings ? 0.88 : 1.0 + Math.sin(t * Math.PI) * 0.08;
      const r = this.baseRadius * radiusMul * endPinch;

      for (let j = 0; j <= radial; j++) {
        const ang = (j / radial) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const nx = _rhNorm.x * ca + _rhBinorm.x * sa;
        const ny = _rhNorm.y * ca + _rhBinorm.y * sa;
        const nz = _rhNorm.z * ca + _rhBinorm.z * sa;

        const vIdx = (i * (radial + 1) + j) * 3;
        posArr[vIdx] = _rhPt.x + nx * r;
        posArr[vIdx + 1] = _rhPt.y + ny * r;
        posArr[vIdx + 2] = _rhPt.z + nz * r;

        normArr[vIdx] = nx;
        normArr[vIdx + 1] = ny;
        normArr[vIdx + 2] = nz;
      }
    }

    this.posAttr.needsUpdate = true;
    this.normAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
  }
}

// ============================================================================
// 4. REAL 3D POP-OUT EYES, FLOATING BROWS & STRETCHY 3D MOUTH (PLAN D)
// ============================================================================
export class Expressive3DFaceRig {
  public readonly group: THREE.Group;
  private readonly curvedRig: CurvedAnimeFaceRig;
  private readonly legacyGroup: THREE.Group;
  private readonly lEyeGroup: THREE.Group;
  private readonly rEyeGroup: THREE.Group;
  private readonly lPupil: THREE.Mesh;
  private readonly rPupil: THREE.Mesh;
  private readonly lLid: THREE.Group;
  private readonly rLid: THREE.Group;
  private readonly lWingLash: THREE.Group;
  private readonly rWingLash: THREE.Group;
  private readonly lBrow: THREE.Mesh;
  private readonly rBrow: THREE.Mesh;
  private readonly mouthGroup: THREE.Group;
  private readonly mouthRim: THREE.Mesh;
  private readonly mouthInner: THREE.Mesh;
  private readonly lCheek: THREE.Mesh;
  private readonly rCheek: THREE.Mesh;
  private readonly disposables: Array<{ dispose(): void }> = [];

  // Spring state for comedy bug-out pop-out eyes (legacy 3D mode)
  private eyePopVal = 0;
  private eyePopVel = 0;
  private readonly baseZ: number;

  constructor(headRx = 0.21, headRy = 0.225, headRz = 0.195, boilAmp = 0) {
    this.group = new THREE.Group();
    this.curvedRig = new CurvedAnimeFaceRig(headRx, headRy, headRz);
    this.group.add(this.curvedRig.group);

    this.legacyGroup = new THREE.Group();
    this.legacyGroup.visible = false;
    this.group.add(this.legacyGroup);

    this.baseZ = headRz * 0.94;

    const grad = createToonGradient([120, 210, 255]);
    const scleraMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.16,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    const pupilMat = new THREE.MeshToonMaterial({ color: '#111018', gradientMap: grad });
    const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const browMat = new THREE.MeshToonMaterial({ color: '#16121e', gradientMap: grad });
    const mouthCavityMat = new THREE.MeshBasicMaterial({ color: '#3b0c18' });
    const mouthRimMat = new THREE.MeshBasicMaterial({ color: '#16121e' });
    const cheekMat = new THREE.MeshToonMaterial({
      color: '#fb7185',
      transparent: true,
      opacity: 0.72,
      gradientMap: grad,
    });
    this.disposables.push(
      scleraMat,
      pupilMat,
      glintMat,
      browMat,
      mouthCavityMat,
      mouthRimMat,
      cheekMat,
    );

    const eyeGeo = new THREE.SphereGeometry(0.044, 16, 14);
    eyeGeo.scale(0.92, 1.12, 0.72);
    const pupilGeo = new THREE.SphereGeometry(0.02, 12, 10);
    pupilGeo.scale(0.95, 1.05, 0.65);
    const glintGeo = new THREE.SphereGeometry(0.007, 8, 8);
    const browGeo = new THREE.CapsuleGeometry(0.012, 0.056, 6, 10);
    browGeo.rotateZ(Math.PI / 2);
    const mouthRimGeo = new THREE.TorusGeometry(0.036, 0.0085, 8, 18);
    const mouthInnerGeo = new THREE.CircleGeometry(0.034, 16);
    const cheekGeo = new THREE.SphereGeometry(0.028, 12, 10);
    cheekGeo.scale(1.25, 0.72, 0.45);
    this.disposables.push(
      eyeGeo,
      pupilGeo,
      glintGeo,
      browGeo,
      mouthRimGeo,
      mouthInnerGeo,
      cheekGeo,
    );

    const lidSkinMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: grad });
    const lidGeo = new THREE.BoxGeometry(0.105, 0.044, 0.056);
    const lashGeo = new THREE.BoxGeometry(0.11, 0.013, 0.062);
    const wingUpperGeo = new THREE.CapsuleGeometry(0.008, 0.064, 4, 8);
    wingUpperGeo.rotateZ(Math.PI / 2);
    const wingFlickGeo = new THREE.ConeGeometry(0.010, 0.036, 6);
    this.disposables.push(lidSkinMat, lidGeo, lashGeo, wingUpperGeo, wingFlickGeo);

    const outlineMat = createScreenSpaceOutlineMaterial(1.7, INK_HEX, boilAmp || undefined);
    const mkEye = (side: -1 | 1) => {
      const g = new THREE.Group();
      g.position.set(side * headRx * 0.34, headRy * 0.14, this.baseZ);
      const sclera = new THREE.Mesh(eyeGeo, scleraMat);
      const outline = new THREE.Mesh(eyeGeo, outlineMat);
      sclera.add(outline);
      g.add(sclera);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.position.set(0, 0, 0.026);
      g.add(pupil);

      const glint = new THREE.Mesh(glintGeo, glintMat);
      glint.position.set(0.009, 0.011, 0.011);
      pupil.add(glint);

      // Sharp anime upper eyelid hood + crisp dark lash edge (enabled in sharpSerious mode)
      const lid = new THREE.Group();
      const lidCover = new THREE.Mesh(lidGeo, lidSkinMat);
      lidCover.position.set(0, 0.018, 0.016);
      const lashBar = new THREE.Mesh(lashGeo, browMat);
      lashBar.position.set(0, -0.005, 0.018);
      lid.add(lidCover, lashBar);
      lid.position.set(0, 0.032, 0.004);
      lid.visible = false;
      g.add(lid);

      // Sleek feminine winged eyeliner + upturned outer lash flick (enabled in wingedLashes mode)
      const wingLash = new THREE.Group();
      const upperLine = new THREE.Mesh(wingUpperGeo, browMat);
      upperLine.position.set(side * 0.004, 0.026, 0.026);
      upperLine.rotation.z = side * 0.10;
      const wingTip = new THREE.Mesh(wingFlickGeo, browMat);
      wingTip.position.set(side * 0.044, 0.031, 0.020);
      wingTip.rotation.z = -side * 1.12;
      wingLash.add(upperLine, wingTip);
      wingLash.visible = false;
      g.add(wingLash);

      this.legacyGroup.add(g);
      return { g, pupil, lid, wingLash };
    };

    const leftEye = mkEye(-1);
    const rightEye = mkEye(1);
    this.lEyeGroup = leftEye.g;
    this.rEyeGroup = rightEye.g;
    this.lPupil = leftEye.pupil;
    this.rPupil = rightEye.pupil;
    this.lLid = leftEye.lid;
    this.rLid = rightEye.lid;
    this.lWingLash = leftEye.wingLash;
    this.rWingLash = rightEye.wingLash;

    this.lBrow = new THREE.Mesh(browGeo, browMat);
    this.lBrow.position.set(-headRx * 0.34, headRy * 0.44, this.baseZ + 0.024);
    this.legacyGroup.add(this.lBrow);

    this.rBrow = new THREE.Mesh(browGeo, browMat);
    this.rBrow.position.set(headRx * 0.34, headRy * 0.44, this.baseZ + 0.024);
    this.legacyGroup.add(this.rBrow);

    this.mouthGroup = new THREE.Group();
    this.mouthGroup.position.set(0, -headRy * 0.25, this.baseZ + 0.014);
    this.mouthRim = new THREE.Mesh(mouthRimGeo, mouthRimMat);
    this.mouthInner = new THREE.Mesh(mouthInnerGeo, mouthCavityMat);
    this.mouthInner.position.z = -0.003;
    this.mouthGroup.add(this.mouthInner, this.mouthRim);
    this.legacyGroup.add(this.mouthGroup);

    this.lCheek = new THREE.Mesh(cheekGeo, cheekMat);
    this.lCheek.position.set(-headRx * 0.52, -headRy * 0.08, this.baseZ - 0.01);
    this.rCheek = new THREE.Mesh(cheekGeo, cheekMat);
    this.rCheek.position.set(headRx * 0.52, -headRy * 0.08, this.baseZ - 0.01);
    this.legacyGroup.add(this.lCheek, this.rCheek);
  }

  public update(
    exprHint: string,
    isTalking: boolean,
    blink: boolean,
    timeSec: number,
    dt: number,
    eyeLookX = 0,
    faceOpts?: {
      noBlush?: boolean;
      naturalEyes?: boolean;
      sharpSerious?: boolean;
      wingedLashes?: boolean;
      faceType?: 'sharp_anime' | 'feminine_lash' | 'deadpan_comedy' | 'classic_toon';
      mouthOpenAmount?: number;
      eyeLookY?: number;
      faceRendererMode?: FaceRendererMode;
    },
  ): void {
    const useLegacy = faceOpts?.faceRendererMode === 'legacy_3d';
    this.curvedRig.group.visible = !useLegacy;
    this.legacyGroup.visible = useLegacy;

    if (!useLegacy) {
      this.curvedRig.update(exprHint, isTalking, blink, timeSec, dt, eyeLookX, faceOpts);
      return;
    }

    const e = exprHint.toLowerCase();
    const isShock =
      e === 'e4' || e === 'shocked' || e === 'drop_jaw' || e === 'surprised' || e === 'panic';
    const isAngry = e === 'angry' || e === 'furious' || e === 'glare';
    const isWorried = e === 'e5' || e === 'e5_light' || e === 'exhausted' || e === 'strained';
    const isFocused = e === 'focused' || e === 'determined' || e === 'proud';
    const isSmirk = e === 'e8' || e === 'smug' || e === 'smirk';
    const isDerp = e === 'e2' || e === 'e6';
    const isLaughHold = e === 'e9' || e === 'happy' || e === 'e1_wide' || e === 'hyped';
    const isEureka = e === 'e7' || e === 'eureka';

    const resolvedFaceType =
      faceOpts?.faceType ??
      (faceOpts?.wingedLashes
        ? 'feminine_lash'
        : faceOpts?.sharpSerious
          ? 'sharp_anime'
          : 'classic_toon');

    const isDeadpan = resolvedFaceType === 'deadpan_comedy';
    const isFeminine = resolvedFaceType === 'feminine_lash';
    const sharpSerious =
      resolvedFaceType === 'sharp_anime' ||
      Boolean(faceOpts?.sharpSerious && !isDeadpan && !isFeminine);
    const wingedLashes = isFeminine || Boolean(faceOpts?.wingedLashes);
    const naturalEyes =
      Boolean(faceOpts?.naturalEyes) || sharpSerious || wingedLashes || isDeadpan;
    const noBlush =
      Boolean(faceOpts?.noBlush) || sharpSerious || wingedLashes || isDeadpan;

    // Spring-driven pop-out bug-eyes (active in classic_toon; suppressed in sharp/feminine/deadpan)
    const targetPop = naturalEyes ? 0.0 : isShock ? 1.0 : isEureka ? 0.42 : 0.0;
    const safeDt = Math.min(0.05, Math.max(0.004, dt));
    const force = (targetPop - this.eyePopVal) * 210 - this.eyePopVel * 14;
    this.eyePopVel += force * safeDt;
    this.eyePopVal = THREE.MathUtils.clamp(this.eyePopVal + this.eyePopVel * safeDt, -0.15, 1.45);

    const baseEyeScale = sharpSerious
      ? 0.86
      : isDeadpan
        ? 0.88
        : wingedLashes
          ? 0.88
          : naturalEyes
            ? 0.84
            : 1.0;
    const popScale = baseEyeScale * (1 + this.eyePopVal * 0.42);
    const popZ = this.baseZ + this.eyePopVal * 0.058;

    const relaxedY = isDeadpan
      ? isShock
        ? 1.02
        : isWorried
          ? 0.62
          : isAngry
            ? 0.68
            : 0.78
      : sharpSerious
        ? isShock
          ? 0.82
          : isAngry
            ? 0.56
            : isWorried
              ? 0.64
              : 0.66
        : wingedLashes
          ? isShock
            ? 0.96
            : isAngry
              ? 0.66
              : isLaughHold
                ? 0.72
                : 0.84
          : naturalEyes
            ? isFocused
              ? 0.74
              : isWorried
                ? 0.78
                : isShock
                  ? 0.92
                  : 0.82
            : isLaughHold
              ? 0.72
              : isAngry
                ? 0.78
                : 1.0;
    const blinkScaleY = blink ? 0.09 : relaxedY;

    this.lEyeGroup.position.z = popZ;
    this.rEyeGroup.position.z = popZ;
    this.lEyeGroup.scale.set(
      sharpSerious ? popScale * 1.1 : wingedLashes ? popScale * 1.04 : popScale,
      popScale * blinkScaleY,
      popScale * 0.88,
    );
    this.rEyeGroup.scale.set(
      sharpSerious
        ? popScale * 1.1
        : wingedLashes
          ? popScale * 1.04
          : isDerp
            ? popScale * 1.15
            : popScale,
      (isDerp && !sharpSerious && !isDeadpan ? popScale * 0.85 : popScale) * blinkScaleY,
      popScale * 0.88,
    );

    // Upper eyelid hoods: angled sharp hood for sharp_anime, flat half-lid for deadpan_comedy!
    const showLids = (sharpSerious || (isDeadpan && !isShock)) && !blink;
    this.lLid.visible = showLids;
    this.rLid.visible = showLids;
    if (showLids) {
      if (isDeadpan) {
        const lidDrop = isWorried ? 0.015 : isAngry ? 0.018 : 0.021;
        const lidTilt = isAngry ? -0.14 : 0.0;
        this.lLid.position.y = lidDrop;
        this.rLid.position.y = lidDrop;
        this.lLid.rotation.z = lidTilt;
        this.rLid.rotation.z = -lidTilt;
      } else {
        const lidDrop = isShock ? 0.036 : isAngry ? 0.019 : isWorried ? 0.022 : 0.025;
        const lidTilt = isShock ? -0.14 : isAngry ? -0.38 : isWorried ? -0.22 : -0.28;
        this.lLid.position.y = lidDrop;
        this.rLid.position.y = lidDrop;
        this.lLid.rotation.z = lidTilt;
        this.rLid.rotation.z = -lidTilt;
      }
    }

    // Sleek feminine winged outer eyelashes
    this.lWingLash.visible = wingedLashes && !blink;
    this.rWingLash.visible = wingedLashes && !blink;

    // Pupils: crisp & expressive per face type
    const pupilScale = isDeadpan
      ? isShock
        ? 0.68
        : 0.92
      : sharpSerious
        ? isShock
          ? 0.82
          : isAngry
            ? 0.88
            : 0.94
        : naturalEyes
          ? isShock
            ? 0.86
            : 1.02
          : isShock
            ? 0.58
            : isDerp
              ? 0.72
              : 1.0;
    const lookX =
      isDerp && !sharpSerious && !isDeadpan
        ? -0.011
        : THREE.MathUtils.clamp(eyeLookX * 0.012, -0.012, 0.012);
    const lookXR = isDerp && !sharpSerious && !isDeadpan ? 0.012 : lookX;
    this.lPupil.scale.setScalar(pupilScale);
    this.rPupil.scale.setScalar(pupilScale);
    this.lPupil.position.x = lookX;
    this.rPupil.position.x = lookXR;
    this.lPupil.position.y = sharpSerious || isDeadpan ? -0.004 : isDerp ? 0.008 : 0;
    this.rPupil.position.y = sharpSerious || isDeadpan ? -0.004 : isDerp ? -0.007 : 0;

    // Floating 3D eyebrow expressions tailored per face type
    const browBaseY =
      (sharpSerious ? 0.076 : isDeadpan ? 0.084 : naturalEyes ? 0.088 : 0.098) +
      this.eyePopVal * 0.028;
    if (isDeadpan) {
      this.lBrow.scale.set(1.06, 0.9, 1.0);
      this.rBrow.scale.set(1.06, 0.9, 1.0);
      const lift = isShock ? 0.018 : isWorried ? -0.004 : 0;
      this.lBrow.position.y = browBaseY + lift;
      this.rBrow.position.y = isSmirk ? browBaseY + 0.011 : browBaseY + lift;
      this.lBrow.rotation.z = isAngry ? -0.22 : isWorried ? 0.12 : 0.0;
      this.rBrow.rotation.z = isAngry ? 0.22 : isWorried ? -0.12 : isSmirk ? 0.12 : 0.0;
    } else if (sharpSerious) {
      const browTilt = isShock ? -0.14 : isAngry ? -0.44 : isWorried ? -0.22 : -0.34;
      this.lBrow.position.y = isShock
        ? browBaseY + 0.008
        : isAngry
          ? browBaseY - 0.009
          : browBaseY - 0.004;
      this.rBrow.position.y = isSmirk
        ? browBaseY + 0.006
        : isShock
          ? browBaseY + 0.008
          : isAngry
            ? browBaseY - 0.009
            : browBaseY - 0.004;
      this.lBrow.rotation.z = browTilt;
      this.rBrow.rotation.z = isSmirk ? -browTilt * 0.72 : -browTilt;
      this.lBrow.scale.set(1.18, 1.06, 1.0);
      this.rBrow.scale.set(1.18, 1.06, 1.0);
    } else {
      const sx = wingedLashes ? 0.96 : 1.0;
      const sy = wingedLashes ? 0.84 : 1.0;
      this.lBrow.scale.set(sx, sy, 1);
      this.rBrow.scale.set(sx, sy, 1);
      this.lBrow.position.y = isSmirk
        ? browBaseY - 0.007
        : isAngry
          ? browBaseY - 0.014
          : isFocused
            ? browBaseY - 0.009
            : isShock
              ? browBaseY + 0.014
              : browBaseY;
      this.rBrow.position.y = isSmirk
        ? browBaseY + 0.011
        : isAngry
          ? browBaseY - 0.014
          : isFocused
            ? browBaseY - 0.009
            : isShock
              ? browBaseY + 0.014
              : browBaseY;
      this.lBrow.rotation.z = isAngry
        ? -0.38
        : isWorried
          ? 0.28
          : isFocused
            ? -0.24
            : isShock
              ? 0.14
              : isSmirk
                ? -0.22
                : isEureka
                  ? -0.14
                  : 0.04;
      this.rBrow.rotation.z = isAngry
        ? 0.38
        : isWorried
          ? -0.28
          : isFocused
            ? 0.24
            : isShock
              ? -0.14
              : isSmirk
                ? 0.20
                : isEureka
                  ? 0.14
                  : -0.04;
    }

    // Stretchy 3D mouth ring + inner cavity tailored per face type
    const explicitOpen = faceOpts?.mouthOpenAmount;
    const talkCycle = isTalking
      ? 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 16.5) * 0.65 + Math.sin(timeSec * 25.0) * 0.35)
      : 0;
    const breathMicro = Math.sin(timeSec * 2.8) * 0.025;

    if (isDeadpan && explicitOpen === undefined) {
      if (isTalking) {
        this.mouthGroup.scale.set(0.76 + talkCycle * 0.16, 0.16 + talkCycle * 0.36, 1);
        this.mouthInner.visible = talkCycle > 0.42;
        this.mouthGroup.rotation.z = 0;
      } else if (isShock) {
        this.mouthGroup.scale.set(0.56, 0.52, 1);
        this.mouthInner.visible = true;
        this.mouthGroup.rotation.z = 0;
      } else if (isSmirk) {
        this.mouthGroup.scale.set(0.84, 0.13, 1);
        this.mouthInner.visible = false;
        this.mouthGroup.rotation.z = 0.12;
      } else {
        this.mouthGroup.scale.set(0.82, 0.12 + breathMicro * 0.3, 1);
        this.mouthInner.visible = false;
        this.mouthGroup.rotation.z = isWorried ? -0.06 : 0;
      }
    } else if (sharpSerious && explicitOpen === undefined) {
      if (isTalking) {
        this.mouthGroup.scale.set(0.84 + talkCycle * 0.22, 0.24 + talkCycle * 0.56, 1);
        this.mouthInner.visible = talkCycle > 0.35;
        this.mouthGroup.rotation.z = 0.04;
      } else if (isShock) {
        this.mouthGroup.scale.set(0.74, 0.34 + breathMicro, 1);
        this.mouthInner.visible = true;
        this.mouthGroup.rotation.z = -0.06;
      } else if (isAngry) {
        this.mouthGroup.scale.set(0.92, 0.24 + breathMicro * 0.5, 1);
        this.mouthInner.visible = true;
        this.mouthGroup.rotation.z = -0.09;
      } else if (isWorried) {
        this.mouthGroup.scale.set(0.86, 0.17 + breathMicro * 0.6, 1);
        this.mouthInner.visible = false;
        this.mouthGroup.rotation.z = -0.1;
      } else {
        const isConfident = isSmirk || isFocused || isLaughHold;
        this.mouthGroup.scale.set(isConfident ? 0.94 : 0.84, 0.16 + breathMicro * 0.5, 1);
        this.mouthInner.visible = false;
        this.mouthGroup.rotation.z = isConfident ? 0.14 : 0.03;
      }
    } else if (explicitOpen !== undefined) {
      const open = THREE.MathUtils.clamp(explicitOpen, 0, 1);
      if (open > 0.14) {
        this.mouthGroup.scale.set(0.84 + open * 0.26, 0.26 + open * 0.72, 1);
        this.mouthInner.visible = true;
      } else {
        const w = isLaughHold ? 1.06 : isFocused ? 0.76 : 0.86;
        this.mouthGroup.scale.set(w, 0.2 + breathMicro, 1);
        this.mouthInner.visible = false;
      }
      this.mouthGroup.rotation.z = isSmirk ? 0.14 : isWorried || isAngry ? -0.07 : 0;
    } else if (isTalking) {
      this.mouthGroup.scale.set(0.85 + talkCycle * 0.32, 0.35 + talkCycle * 0.95, 1);
      this.mouthInner.visible = true;
      this.mouthGroup.rotation.z = 0;
    } else if (isShock) {
      const tremble = 1 + Math.sin(timeSec * 26) * 0.06;
      this.mouthGroup.scale.set(0.86 * tremble, naturalEyes ? 0.78 * tremble : 1.38 * tremble, 1);
      this.mouthInner.visible = true;
      this.mouthGroup.rotation.z = 0;
    } else if (isAngry) {
      this.mouthGroup.scale.set(0.92, 0.36, 1);
      this.mouthInner.visible = true;
      this.mouthGroup.rotation.z = -0.1;
    } else if (isLaughHold) {
      this.mouthGroup.scale.set(1.12, naturalEyes ? 0.34 : 0.68, 1);
      this.mouthInner.visible = !naturalEyes;
      this.mouthGroup.rotation.z = 0.08;
    } else if (isWorried) {
      this.mouthGroup.scale.set(0.82, 0.2 + breathMicro * 0.6, 1);
      this.mouthInner.visible = false;
      this.mouthGroup.rotation.z = -0.05;
    } else if (isSmirk) {
      this.mouthGroup.scale.set(0.92, 0.22 + breathMicro * 0.5, 1);
      this.mouthGroup.rotation.z = 0.14;
      this.mouthInner.visible = false;
    } else {
      this.mouthGroup.scale.set(0.84, 0.22 + breathMicro, 1);
      this.mouthGroup.rotation.z = 0;
      this.mouthInner.visible = false;
    }

    // Comedy blush/puffed cheeks (strictly disabled for sharp_anime, feminine_lash, deadpan_comedy, or noBlush!)
    const showCheeks = !noBlush && (isLaughHold || e === 'e1' || isShock);
    this.lCheek.visible = showCheeks;
    this.rCheek.visible = showCheeks;
    if (showCheeks) {
      const puff = isLaughHold ? 1.25 + Math.sin(timeSec * 18) * 0.1 : 0.95;
      this.lCheek.scale.setScalar(puff);
      this.rCheek.scale.setScalar(puff);
    }
  }

  public dispose(): void {
    this.curvedRig.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

// ============================================================================
// 5. CHUNKY STYLIZED SNEAKERS & ARTICULATED THUMB-MITTENS
// ============================================================================
export interface ChunkySneakerParts {
  group: THREE.Group;
  disposables: Array<{ dispose(): void }>;
}

export function buildChunkySneaker(
  accentHex: THREE.ColorRepresentation,
  preset: StickmanStylePresetId,
  boilAmp = 0,
): ChunkySneakerParts {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];

  const upperMat = createStyledStickmanMaterial(accentHex, preset, { rimColor: accentHex });
  const soleMat = createStyledStickmanMaterial('#f8fafc', preset, { rimColor: '#ffffff' });
  const stripeMat = createStyledStickmanMaterial('#fde047', preset, { rimColor: '#fef08a' });
  const cuffMat = createStyledStickmanMaterial('#18181b', preset, { rimColor: accentHex });
  disposables.push(upperMat, soleMat, stripeMat, cuffMat);

  const outlineMat = createScreenSpaceOutlineMaterial(1.9, INK_HEX, boilAmp || undefined);

  // Thick sculpted rubber outsole (bottom touches y = 0 cleanly!)
  const soleGeo = new THREE.CapsuleGeometry(0.048, 0.11, 6, 12);
  soleGeo.rotateX(Math.PI / 2);
  soleGeo.scale(1.18, 0.52, 1.08);
  disposables.push(soleGeo);
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, 0.025, 0.036);
  sole.castShadow = true;
  sole.add(new THREE.Mesh(soleGeo, outlineMat));
  group.add(sole);

  // Main chunky sneaker upper body
  const upperGeo = new THREE.CapsuleGeometry(0.045, 0.09, 6, 12);
  upperGeo.rotateX(Math.PI / 2);
  upperGeo.scale(1.12, 0.92, 1.05);
  disposables.push(upperGeo);
  const upper = new THREE.Mesh(upperGeo, upperMat);
  upper.position.set(0, 0.056, 0.03);
  upper.castShadow = true;
  upper.add(new THREE.Mesh(upperGeo, outlineMat));
  group.add(upper);

  // Curved white rubber toe-cap bumper
  const toeGeo = new THREE.SphereGeometry(0.046, 12, 10);
  toeGeo.scale(1.06, 0.74, 0.92);
  disposables.push(toeGeo);
  const toe = new THREE.Mesh(toeGeo, soleMat);
  toe.position.set(0, 0.046, 0.092);
  group.add(toe);

  // High-top padded ankle collar + tongue
  const collarGeo = new THREE.CylinderGeometry(0.046, 0.05, 0.044, 12);
  disposables.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, cuffMat);
  collar.position.set(0, 0.09, -0.008);
  group.add(collar);

  // Bold side speed-stripe accent (left + right)
  const stripeGeo = new THREE.BoxGeometry(0.108, 0.015, 0.055);
  disposables.push(stripeGeo);
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(0, 0.058, 0.032);
  stripe.rotation.x = -0.18;
  group.add(stripe);

  return { group, disposables };
}

export interface ArticulatedMittenParts {
  group: THREE.Group;
  thumbPivot: THREE.Group;
  disposables: Array<{ dispose(): void }>;
}

export function buildArticulatedMitten(
  handColorHex: THREE.ColorRepresentation,
  cuffColorHex: THREE.ColorRepresentation,
  side: -1 | 1,
  preset: StickmanStylePresetId,
  boilAmp = 0,
): ArticulatedMittenParts {
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];

  const handMat = createStyledStickmanMaterial(handColorHex, preset, { rimColor: handColorHex });
  const cuffMat = createStyledStickmanMaterial(cuffColorHex, preset, { rimColor: cuffColorHex });
  disposables.push(handMat, cuffMat);

  const outlineMat = createScreenSpaceOutlineMaterial(1.8, INK_HEX, boilAmp || undefined);

  // Wrist cuff ring
  const cuffGeo = new THREE.TorusGeometry(0.036, 0.012, 8, 14);
  cuffGeo.rotateX(Math.PI / 2);
  disposables.push(cuffGeo);
  const cuff = new THREE.Mesh(cuffGeo, cuffMat);
  cuff.position.y = 0.032;
  group.add(cuff);

  // Chunky cartoon mitten palm
  const palmGeo = new THREE.CapsuleGeometry(0.044, 0.034, 8, 14);
  palmGeo.scale(1.06, 1.0, 0.78);
  disposables.push(palmGeo);
  const palm = new THREE.Mesh(palmGeo, handMat);
  palm.position.y = -0.015;
  palm.castShadow = true;
  palm.add(new THREE.Mesh(palmGeo, outlineMat));
  group.add(palm);

  // Hinged articulated thumb pivot
  const thumbPivot = new THREE.Group();
  thumbPivot.position.set(-side * 0.038, 0.002, 0.012);
  const thumbGeo = new THREE.CapsuleGeometry(0.018, 0.026, 6, 10);
  disposables.push(thumbGeo);
  const thumb = new THREE.Mesh(thumbGeo, handMat);
  thumb.position.set(-side * 0.014, -0.014, 0.008);
  thumb.rotation.z = side * 0.55;
  thumb.add(new THREE.Mesh(thumbGeo, outlineMat));
  thumbPivot.add(thumb);
  group.add(thumbPivot);

  return { group, thumbPivot, disposables };
}

// ============================================================================
// 6. ORBITING 3D COMIC REACTION ICONS (SWEAT, ANGER VEIN, BULB, SPARKS, DIZZY)
// ============================================================================
export function resolveAutoComicEmote(exprHint: string): Exclude<StickmanComicEmote, 'auto'> {
  const e = exprHint.toLowerCase();
  if (e === 'e4' || e === 'shocked' || e === 'drop_jaw' || e === 'panic') return 'sparks';
  if (e === 'e5' || e === 'e5_light' || e === 'strained' || e === 'exhausted') return 'sweat';
  if (e === 'e7' || e === 'eureka') return 'lightbulb';
  if (e === 'e6' || e === 'e10' || e === 'e2') return 'dizzy';
  if (e === 'e9' || e === 'hyped' || e === 'happy' || e === 'e1_wide') return 'sparks';
  // Suppress floating red '+' anger vein on top of character head
  return 'none';
}

export class ComicEmotes3DRig {
  public readonly group: THREE.Group;
  private readonly sweatGroup: THREE.Group;
  private readonly sweatDrops: THREE.Mesh[] = [];
  private readonly veinGroup: THREE.Group;
  private readonly bulbGroup: THREE.Group;
  private readonly bulbRays: THREE.Group;
  private readonly sparksGroup: THREE.Group;
  private readonly dizzyGroup: THREE.Group;
  private readonly bulbBaseY: number;
  private readonly disposables: Array<{ dispose(): void }> = [];

  constructor(
    headRadiusY = 0.225,
    headRadiusX = headRadiusY * 0.96,
    headRadiusZ = headRadiusY * 0.90,
  ) {
    this.group = new THREE.Group();
    this.group.userData.isNonSolid = true;
    this.group.userData.isVfx = true;
    this.group.position.set(0, headRadiusY * 0.65, 0);
    // Clearance above head + tall comic hair tufts
    const topClearY = headRadiusY * 0.35 + 0.14;
    this.bulbBaseY = topClearY + 0.14;

    const grad = createToonGradient([130, 215, 255]);

    // 1) 3D Glossy Sweat Drops (offset clearly outside temple + hair)
    this.sweatGroup = new THREE.Group();
    const dropPts = [
      new THREE.Vector2(0.0, -0.045),
      new THREE.Vector2(0.024, -0.032),
      new THREE.Vector2(0.028, -0.01),
      new THREE.Vector2(0.015, 0.025),
      new THREE.Vector2(0.0, 0.055),
    ];
    const dropGeo = new THREE.LatheGeometry(dropPts, 14);
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      roughness: 0.1,
      clearcoat: 1.0,
      emissive: '#0284c7',
      emissiveIntensity: 0.28,
    });
    this.disposables.push(dropGeo, dropMat);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      m.position.set(headRadiusX + 0.068 + i * 0.05, 0.06 - i * 0.08, headRadiusZ * 0.45);
      m.scale.setScalar(i === 0 ? 1.0 : 0.72);
      addScreenSpaceOutline(m, 1.5, INK_HEX);
      this.sweatDrops.push(m);
      this.sweatGroup.add(m);
    }
    this.group.add(this.sweatGroup);

    // 2) 3D Throbbing Comic Anger Vein Cross (clearly outside front-right brow/forehead)
    this.veinGroup = new THREE.Group();
    this.veinGroup.position.set(headRadiusX * 0.92, headRadiusY * 0.46, headRadiusZ * 0.95);
    const veinMat = new THREE.MeshToonMaterial({
      color: '#ef4444',
      emissive: '#b91c1c',
      emissiveIntensity: 0.35,
      gradientMap: grad,
    });
    const arcGeo = new THREE.TorusGeometry(0.034, 0.011, 8, 12, Math.PI * 0.65);
    this.disposables.push(veinMat, arcGeo);
    const offsets: [number, number, number][] = [
      [-0.032, 0.032, -Math.PI * 0.85],
      [0.032, 0.032, Math.PI * 0.65],
      [-0.032, -0.032, -Math.PI * 0.35],
      [0.032, -0.032, Math.PI * 0.15],
    ];
    for (const [ox, oy, rz] of offsets) {
      const m = new THREE.Mesh(arcGeo, veinMat);
      m.position.set(ox, oy, 0);
      m.rotation.z = rz;
      addScreenSpaceOutline(m, 1.4, INK_HEX);
      this.veinGroup.add(m);
    }
    this.group.add(this.veinGroup);

    // 3) Glowing 3D Idea Lightbulb + Radial Rays (clears tall hair spikes cleanly)
    this.bulbGroup = new THREE.Group();
    this.bulbGroup.position.set(0, this.bulbBaseY, 0);
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fef08a',
      emissive: '#facc15',
      emissiveIntensity: 0.95,
      roughness: 0.18,
    });
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      metalness: 0.7,
      roughness: 0.3,
    });
    const bulbSphereGeo = new THREE.SphereGeometry(0.072, 16, 14);
    const bulbBaseGeo = new THREE.CylinderGeometry(0.034, 0.028, 0.048, 12);
    const rayGeo = new THREE.ConeGeometry(0.012, 0.068, 6);
    this.disposables.push(bulbMat, baseMat, bulbSphereGeo, bulbBaseGeo, rayGeo);

    const bulbMesh = new THREE.Mesh(bulbSphereGeo, bulbMat);
    bulbMesh.position.y = 0.04;
    addScreenSpaceOutline(bulbMesh, 1.6, INK_HEX);
    const baseMesh = new THREE.Mesh(bulbBaseGeo, baseMat);
    baseMesh.position.y = -0.032;
    this.bulbRays = new THREE.Group();
    this.bulbRays.position.y = 0.04;
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, bulbMat);
      ray.position.set(Math.cos(ang) * 0.125, Math.sin(ang) * 0.125, 0);
      ray.rotation.z = ang - Math.PI / 2;
      this.bulbRays.add(ray);
    }
    this.bulbGroup.add(bulbMesh, baseMesh, this.bulbRays);
    this.group.add(this.bulbGroup);

    // 4) Orbiting 3D Comic Sparks / Starbursts (wide orbit outside head & hair)
    this.sparksGroup = new THREE.Group();
    this.sparksGroup.position.set(0, headRadiusY * 0.68, 0);
    const sparkGeo = new THREE.OctahedronGeometry(0.036, 0);
    sparkGeo.scale(0.65, 1.35, 0.65);
    const sparkMat = new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    this.disposables.push(sparkGeo, sparkMat);
    const sparkRx = headRadiusX + 0.135;
    const sparkRz = headRadiusZ + 0.115;
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const s = new THREE.Mesh(sparkGeo, sparkMat);
      s.position.set(Math.cos(ang) * sparkRx, Math.sin(ang * 2) * 0.06, Math.sin(ang) * sparkRz);
      addScreenSpaceOutline(s, 1.4, INK_HEX);
      this.sparksGroup.add(s);
    }
    this.group.add(this.sparksGroup);

    // 5) Spinning Dizzy Star Halo (above hair crown, wide enough to clear skull)
    this.dizzyGroup = new THREE.Group();
    this.dizzyGroup.position.set(0, topClearY + 0.06, 0);
    const haloRadius = headRadiusX + 0.05;
    const haloRingGeo = new THREE.TorusGeometry(haloRadius, 0.008, 6, 28);
    haloRingGeo.rotateX(Math.PI / 2);
    const haloRingMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.72,
    });
    this.disposables.push(haloRingGeo, haloRingMat);
    this.dizzyGroup.add(new THREE.Mesh(haloRingGeo, haloRingMat));
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const star = new THREE.Mesh(sparkGeo, sparkMat);
      star.scale.setScalar(0.85);
      star.position.set(Math.cos(ang) * haloRadius, 0.01, Math.sin(ang) * haloRadius);
      this.dizzyGroup.add(star);
    }
    this.group.add(this.dizzyGroup);
  }

  public update(activeEmote: Exclude<StickmanComicEmote, 'auto'>, timeSec: number): void {
    this.sweatGroup.visible = activeEmote === 'sweat';
    // Red '+' anger vein disabled permanently (floating cross above head looks unnatural)
    this.veinGroup.visible = false;
    this.bulbGroup.visible = activeEmote === 'lightbulb';
    this.sparksGroup.visible = activeEmote === 'sparks';
    this.dizzyGroup.visible = activeEmote === 'dizzy';

    if (activeEmote === 'sweat') {
      this.sweatDrops.forEach((drop, idx) => {
        const phase = (timeSec * 1.4 + idx * 0.48) % 1;
        drop.position.y = 0.09 - phase * 0.22;
        const pop = phase < 0.15 ? phase / 0.15 : phase > 0.85 ? (1 - phase) / 0.15 : 1;
        drop.scale.setScalar((idx === 0 ? 1.0 : 0.74) * pop);
      });
    } else if (activeEmote === 'lightbulb') {
      this.bulbGroup.position.y = this.bulbBaseY + Math.sin(timeSec * 4.5) * 0.032;
      this.bulbRays.rotation.z = timeSec * 1.8;
      const pulse = 0.92 + Math.sin(timeSec * 9.0) * 0.12;
      this.bulbRays.scale.setScalar(pulse);
    } else if (activeEmote === 'sparks') {
      this.sparksGroup.rotation.y = timeSec * 2.1;
      this.sparksGroup.children.forEach((c, idx) => {
        const twinkle = 0.65 + 0.55 * Math.abs(Math.sin(timeSec * 6.5 + idx * 1.5));
        c.scale.setScalar(twinkle);
      });
    } else if (activeEmote === 'dizzy') {
      this.dizzyGroup.rotation.y = timeSec * 3.4;
      this.dizzyGroup.rotation.z = Math.sin(timeSec * 2.4) * 0.18;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

// ============================================================================
// 7. COMPLETE PLAN A–E SHOWCASE STICKMAN RIG (USED BY SIMULATION LAB)
// ============================================================================
export type ShowcaseActionId =
  | 'idle_talk'
  | 'walk'
  | 'shocked'
  | 'cheer'
  | 'facepalm';

export interface ShowcaseStickmanSpec {
  id: string;
  preset: StickmanStylePresetId;
  bodyShape: StickmanBodyShape;
  shirtColor: string;
  pantsColor: string;
  skinColor: string;
  accentColor: string;
  sneakerColor: string;
  hairStyle: 'spiky' | 'bangs' | 'quiff' | 'bob' | 'hero_spikes';
  seedIndex: number;
}

const _locA = new THREE.Vector3();
const _locB = new THREE.Vector3();
const _locC = new THREE.Vector3();
const _clrWorld = new THREE.Vector3();
const _clrLocal = new THREE.Vector3();
const _clrTarget = new THREE.Vector3();

export interface ArmSelfClearanceOptions {
  side: -1 | 1;
  rootForWorldUpdate: THREE.Object3D;
  spineSpace: THREE.Group;
  shoulderPivot: THREE.Group;
  elbowPivot: THREE.Group;
  handAnchor: THREE.Object3D;
  headGroup: THREE.Object3D;
  headRx: number;
  headRy: number;
  headRz: number;
  eyeProtrusionZ: number;
  torsoOuterHalfX: number;
  torsoFrontHalfZ: number;
  torsoMinY: number;
  torsoMaxY: number;
  handRadius: number;
  elbowRadius: number;
}

/**
 * Zero-GC analytical self-collision clearance solver for a single stickman arm:
 * 1) Keeps elbow and hand strictly outside the scaled torso envelope via outward shoulder abduction.
 * 2) Keeps hand and forearm strictly outside the scaled head ellipsoid + 3D pop-out eyes,
 *    adding forward (+Z) depth or lateral (±X) clearance so facepalm/shocked/cheer hands hover
 *    cleanly in front or beside the head without ever clipping into the skull or face.
 */
export function enforceArmSelfClearance(opts: ArmSelfClearanceOptions): void {
  const {
    side,
    rootForWorldUpdate,
    spineSpace,
    shoulderPivot,
    elbowPivot,
    handAnchor,
    headGroup,
    headRx,
    headRy,
    headRz,
    eyeProtrusionZ,
    torsoOuterHalfX,
    torsoFrontHalfZ,
    torsoMinY,
    torsoMaxY,
    handRadius,
    elbowRadius,
  } = opts;

  const headScaleX = Math.max(0.5, Math.abs(headGroup.scale.x));
  const headScaleY = Math.max(0.5, Math.abs(headGroup.scale.y));
  const headScaleZ = Math.max(0.5, Math.abs(headGroup.scale.z));

  // Hand clearance radii in headGroup's unscaled local coordinates
  const clearHeadRx = headRx + (handRadius + 0.028) / headScaleX;
  const clearHeadRy = headRy + (handRadius + 0.022) / headScaleY;
  const clearHeadRzFront = headRz + eyeProtrusionZ + (handRadius + 0.042) / headScaleZ;
  const clearHeadRzBack = headRz + (handRadius + 0.026) / headScaleZ;

  // 2 fast relaxation passes: adjust shoulder/elbow rotations while keeping shoulder anchored to torso edge
  for (let pass = 0; pass < 2; pass++) {
    rootForWorldUpdate.updateMatrixWorld(true);

    // 1. Elbow vs Torso envelope (in spineSpace)
    elbowPivot.getWorldPosition(_clrWorld);
    _clrLocal.copy(_clrWorld);
    spineSpace.worldToLocal(_clrLocal);
    if (_clrLocal.y >= torsoMinY - elbowRadius && _clrLocal.y <= torsoMaxY + elbowRadius) {
      const rxT = torsoOuterHalfX + elbowRadius + 0.012;
      const rzT = torsoFrontHalfZ + elbowRadius + 0.012;
      const nx = _clrLocal.x / rxT;
      const nz = _clrLocal.z / rzT;
      const dSq = nx * nx + nz * nz;
      if (dSq < 1.0) {
        const pen = 1.0 - Math.sqrt(Math.max(0.0001, dSq));
        // Abduct outward: left arm (-1) uses negative Z, right arm (+1) uses positive Z
        shoulderPivot.rotation.z = THREE.MathUtils.clamp(
          shoulderPivot.rotation.z + side * (pen * 0.95 + 0.08),
          -1.65,
          1.65,
        );
      }
    }

    // 2. Hand vs Torso envelope (in spineSpace)
    handAnchor.getWorldPosition(_clrWorld);
    _clrLocal.copy(_clrWorld);
    spineSpace.worldToLocal(_clrLocal);
    if (_clrLocal.y >= torsoMinY - handRadius && _clrLocal.y <= torsoMaxY + handRadius) {
      const rxT = torsoOuterHalfX + handRadius + 0.014;
      const rzT = torsoFrontHalfZ + handRadius + 0.014;
      const nx = _clrLocal.x / rxT;
      const nz = _clrLocal.z / rzT;
      const dSq = nx * nx + nz * nz;
      if (dSq < 1.0) {
        const pen = 1.0 - Math.sqrt(Math.max(0.0001, dSq));
        if (_clrLocal.z > 0.02 && Math.abs(_clrLocal.x) < rxT * 0.72) {
          // Hand is close to front chest: push slightly forward by opening elbow / lifting shoulder
          elbowPivot.rotation.x = THREE.MathUtils.clamp(
            elbowPivot.rotation.x + pen * 0.55,
            -2.6,
            -0.08,
          );
          shoulderPivot.rotation.z = THREE.MathUtils.clamp(
            shoulderPivot.rotation.z + side * (pen * 0.45 + 0.05),
            -1.65,
            1.65,
          );
        } else {
          // Hand is along torso flank: abduct arm cleanly outside torso / flared hem
          shoulderPivot.rotation.z = THREE.MathUtils.clamp(
            shoulderPivot.rotation.z + side * (pen * 0.9 + 0.08),
            -1.65,
            1.65,
          );
        }
      }
    }

    // 3. Hand vs Head ellipsoid + 3D pop-out eyes (in headGroup local space)
    rootForWorldUpdate.updateMatrixWorld(true);
    handAnchor.getWorldPosition(_clrWorld);
    _clrLocal.copy(_clrWorld);
    headGroup.worldToLocal(_clrLocal);

    const rzH = _clrLocal.z >= -0.02 ? clearHeadRzFront : clearHeadRzBack;
    const hnx = _clrLocal.x / clearHeadRx;
    const hny = _clrLocal.y / clearHeadRy;
    const hnz = _clrLocal.z / rzH;
    const hDistSq = hnx * hnx + hny * hny + hnz * hnz;

    if (hDistSq < 1.0) {
      const hPen = 1.0 - Math.sqrt(Math.max(0.0001, hDistSq));
      const inFrontOfFace = _clrLocal.z >= -0.04 && Math.abs(hnx) < 0.78 && _clrLocal.y < clearHeadRy * 0.85;
      if (inFrontOfFace) {
        // Facepalm / front-of-face emote: un-bend elbow & gently protract shoulder forward (+Z)
        // so the hand hovers cleanly in front of the forehead/eyes instead of burying in the skull!
        elbowPivot.rotation.x = THREE.MathUtils.clamp(
          elbowPivot.rotation.x + hPen * 0.92 + 0.10,
          -2.4,
          -0.15,
        );
        shoulderPivot.position.z = Math.min(
          0.032,
          shoulderPivot.position.z + hPen * 0.036 + 0.008,
        );
      } else {
        // Side / overhead emote (shocked, cheer, raise_hand): abduct cleanly outside the head
        shoulderPivot.rotation.z = THREE.MathUtils.clamp(
          shoulderPivot.rotation.z + side * (hPen * 0.88 + 0.10),
          -1.65,
          1.65,
        );
        if (_clrLocal.z > 0) {
          shoulderPivot.position.z = Math.min(0.028, shoulderPivot.position.z + hPen * 0.024);
        }
      }
    }
  }

  // Final safety depth/lateral hover offset on handAnchor if hand is STILL inside head clearance shell
  // (guarantees zero clipping even under extreme chibi head scale or ragdoll recoil!)
  rootForWorldUpdate.updateMatrixWorld(true);
  handAnchor.getWorldPosition(_clrWorld);
  _clrLocal.copy(_clrWorld);
  headGroup.worldToLocal(_clrLocal);

  const finalRzH = _clrLocal.z >= -0.02 ? clearHeadRzFront : clearHeadRzBack;
  const fnx = _clrLocal.x / clearHeadRx;
  const fny = _clrLocal.y / clearHeadRy;
  const fnz = _clrLocal.z / finalRzH;
  const fDistSq = fnx * fnx + fny * fny + fnz * fnz;

  if (fDistSq < 1.0) {
    _clrTarget.copy(_clrLocal);
    const inFront = _clrLocal.z >= -0.04 && Math.abs(fnx) < 0.80;
    if (inFront) {
      // Hover clearly in FRONT (+Z) of the face / eyes
      const rem = Math.max(0.04, 1.0 - fnx * fnx - fny * fny);
      _clrTarget.z = Math.max(_clrLocal.z, finalRzH * Math.sqrt(rem) + 0.012);
    } else {
      // Push outward radially along side (±X) & slightly forward
      const safeD = Math.sqrt(Math.max(0.0001, fDistSq));
      const inv = 1.03 / safeD;
      _clrTarget.set(
        (_clrLocal.x === 0 ? side * 0.05 : _clrLocal.x) * inv,
        _clrLocal.y * inv,
        Math.max(_clrLocal.z * inv, _clrLocal.z + 0.01),
      );
    }
    headGroup.localToWorld(_clrTarget);
    if (handAnchor.parent) {
      handAnchor.parent.worldToLocal(_clrTarget);
      // Cap nudge so wrist never visually disconnects from forearm
      _clrTarget.sub(handAnchor.position);
      const len = _clrTarget.length();
      if (len > 0.14) _clrTarget.multiplyScalar(0.14 / len);
      handAnchor.position.add(_clrTarget);
    }
  }
}

/**
 * Builds one of 5 distinct sculpted comic stickman torso silhouettes (NO generic stacked circles/capsules!).
 */
function buildSculptedBodySilhouette(
  bodyShape: StickmanBodyShape,
  shirtMat: THREE.Material,
  pantsMat: THREE.Material,
  accentMat: THREE.Material,
  outlineMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
): { torsoGroup: THREE.Group; pelvisMesh: THREE.Mesh; scarfPivot?: THREE.Group } {
  const torsoGroup = new THREE.Group();
  let scarfPivot: THREE.Group | undefined;

  // Minimal clean hip base (hidden completely on bell_tunic so it reads as 1 seamless silhouette)
  const hipGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.001, -0.055),
      new THREE.Vector2(0.088, -0.048),
      new THREE.Vector2(0.112, 0.005),
      new THREE.Vector2(0.102, 0.055),
      new THREE.Vector2(0.001, 0.062),
    ],
    20,
  );
  hipGeo.scale(1.04, 1.0, 0.82);
  disposables.push(hipGeo);
  const pelvisMesh = new THREE.Mesh(hipGeo, pantsMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  pelvisMesh.add(new THREE.Mesh(hipGeo, outlineMat));

  if (bodyShape === 'wire_teardrop') {
    // B1: Continuous tapered teardrop/pear-slim stick torso (narrow waist -> soft chest -> neat collar)
    const pts = [
      new THREE.Vector2(0.001, 0.01),
      new THREE.Vector2(0.088, 0.025),
      new THREE.Vector2(0.104, 0.11),
      new THREE.Vector2(0.128, 0.25),
      new THREE.Vector2(0.132, 0.35),
      new THREE.Vector2(0.085, 0.41),
      new THREE.Vector2(0.042, 0.425),
      new THREE.Vector2(0.001, 0.428),
    ];
    const geo = new THREE.LatheGeometry(pts, 24);
    geo.scale(1.06, 1.0, 0.78);
    disposables.push(geo);
    const body = new THREE.Mesh(geo, shirtMat);
    body.castShadow = true;
    body.receiveShadow = true;
    body.add(new THREE.Mesh(geo, outlineMat));
    torsoGroup.add(body);

    // Crisp comic chest graphic stripe + collar ring
    const stripeGeo = new THREE.CylinderGeometry(0.124, 0.116, 0.068, 22);
    stripeGeo.scale(1.065, 1.0, 0.79);
    const collarGeo = new THREE.TorusGeometry(0.058, 0.015, 8, 20);
    collarGeo.rotateX(Math.PI / 2);
    disposables.push(stripeGeo, collarGeo);
    const stripe = new THREE.Mesh(stripeGeo, accentMat);
    stripe.position.y = 0.24;
    const collar = new THREE.Mesh(collarGeo, accentMat);
    collar.position.y = 0.415;
    torsoGroup.add(stripe, collar);
  } else if (bodyShape === 'cropped_jacket') {
    // B2: Crisp A-line boxy cropped streetwear jacket widening slightly to a clean flat hem!
    const pts = [
      new THREE.Vector2(0.001, 0.03),
      new THREE.Vector2(0.168, 0.035),
      new THREE.Vector2(0.162, 0.14),
      new THREE.Vector2(0.150, 0.29),
      new THREE.Vector2(0.142, 0.375),
      new THREE.Vector2(0.088, 0.42),
      new THREE.Vector2(0.046, 0.43),
      new THREE.Vector2(0.001, 0.432),
    ];
    const geo = new THREE.LatheGeometry(pts, 24);
    geo.scale(1.08, 1.0, 0.84);
    disposables.push(geo);
    const jacket = new THREE.Mesh(geo, shirtMat);
    jacket.castShadow = true;
    jacket.receiveShadow = true;
    jacket.add(new THREE.Mesh(geo, outlineMat));
    torsoGroup.add(jacket);

    // Contrast hem rib, raised comic collar, and front zipper placket
    const hemGeo = new THREE.CylinderGeometry(0.171, 0.174, 0.042, 24);
    hemGeo.scale(1.08, 1.0, 0.845);
    const collarGeo = new THREE.CylinderGeometry(0.088, 0.108, 0.065, 20);
    collarGeo.scale(1.05, 1.0, 0.9);
    const zipGeo = new THREE.BoxGeometry(0.022, 0.34, 0.022);
    disposables.push(hemGeo, collarGeo, zipGeo);
    const hem = new THREE.Mesh(hemGeo, accentMat);
    hem.position.y = 0.052;
    const collar = new THREE.Mesh(collarGeo, accentMat);
    collar.position.y = 0.41;
    collar.add(new THREE.Mesh(collarGeo, outlineMat));
    const zip = new THREE.Mesh(zipGeo, accentMat);
    zip.position.set(0, 0.22, 0.132);
    torsoGroup.add(hem, collar, zip);
  } else if (bodyShape === 'lanky_lean') {
    // B3: Tall lean elongated hourglass/sketch torso + animated trailing comic scarf!
    const pts = [
      new THREE.Vector2(0.001, 0.005),
      new THREE.Vector2(0.098, 0.02),
      new THREE.Vector2(0.084, 0.14),
      new THREE.Vector2(0.102, 0.30),
      new THREE.Vector2(0.114, 0.41),
      new THREE.Vector2(0.072, 0.468),
      new THREE.Vector2(0.038, 0.48),
      new THREE.Vector2(0.001, 0.482),
    ];
    const geo = new THREE.LatheGeometry(pts, 22);
    geo.scale(1.04, 1.0, 0.74);
    disposables.push(geo);
    const torso = new THREE.Mesh(geo, shirtMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    torso.add(new THREE.Mesh(geo, outlineMat));
    torsoGroup.add(torso);

    // Graphic comic scarf wrapped around neck + dynamic trailing tail
    const scarfRingGeo = new THREE.TorusGeometry(0.082, 0.028, 8, 22);
    scarfRingGeo.rotateX(Math.PI / 2);
    scarfRingGeo.scale(1.06, 1.0, 0.9);
    const tailGeo = new THREE.CapsuleGeometry(0.026, 0.20, 6, 10);
    tailGeo.scale(1.35, 1.0, 0.42);
    disposables.push(scarfRingGeo, tailGeo);
    const scarfRing = new THREE.Mesh(scarfRingGeo, accentMat);
    scarfRing.position.y = 0.455;
    scarfRing.add(new THREE.Mesh(scarfRingGeo, outlineMat));
    torsoGroup.add(scarfRing);

    scarfPivot = new THREE.Group();
    scarfPivot.position.set(0.045, 0.44, -0.075);
    const tail = new THREE.Mesh(tailGeo, accentMat);
    tail.position.set(0.015, -0.11, -0.03);
    tail.rotation.set(0.28, 0, 0.16);
    tail.add(new THREE.Mesh(tailGeo, outlineMat));
    scarfPivot.add(tail);
    torsoGroup.add(scarfPivot);
  } else if (bodyShape === 'bell_tunic') {
    // B4: Unified single-piece cute bell/A-line comic tunic (ZERO stacked pelvis ball!)
    const pts = [
      new THREE.Vector2(0.001, -0.095),
      new THREE.Vector2(0.205, -0.09),
      new THREE.Vector2(0.188, 0.02),
      new THREE.Vector2(0.155, 0.16),
      new THREE.Vector2(0.128, 0.30),
      new THREE.Vector2(0.095, 0.385),
      new THREE.Vector2(0.046, 0.405),
      new THREE.Vector2(0.001, 0.408),
    ];
    const geo = new THREE.LatheGeometry(pts, 26);
    geo.scale(1.04, 1.0, 0.94);
    disposables.push(geo);
    const bell = new THREE.Mesh(geo, shirtMat);
    bell.castShadow = true;
    bell.receiveShadow = true;
    bell.add(new THREE.Mesh(geo, outlineMat));
    torsoGroup.add(bell);

    // Bold comic bottom hem ring + cute front pocket badge
    const hemGeo = new THREE.TorusGeometry(0.202, 0.018, 8, 28);
    hemGeo.rotateX(Math.PI / 2);
    hemGeo.scale(1.04, 0.94, 1.0);
    const collarGeo = new THREE.TorusGeometry(0.074, 0.018, 8, 20);
    collarGeo.rotateX(Math.PI / 2);
    disposables.push(hemGeo, collarGeo);
    const hem = new THREE.Mesh(hemGeo, accentMat);
    hem.position.y = -0.085;
    const collar = new THREE.Mesh(collarGeo, accentMat);
    collar.position.y = 0.388;
    torsoGroup.add(hem, collar);
  } else {
    // B5: Sharp inverted-triangle athletic comic vest (wide angular shoulders -> tight V-waist!)
    const pts = [
      new THREE.Vector2(0.001, 0.01),
      new THREE.Vector2(0.094, 0.02),
      new THREE.Vector2(0.106, 0.12),
      new THREE.Vector2(0.152, 0.27),
      new THREE.Vector2(0.194, 0.39),
      new THREE.Vector2(0.172, 0.44),
      new THREE.Vector2(0.084, 0.46),
      new THREE.Vector2(0.001, 0.464),
    ];
    const geo = new THREE.LatheGeometry(pts, 20);
    geo.scale(1.08, 1.0, 0.72);
    disposables.push(geo);
    const vest = new THREE.Mesh(geo, shirtMat);
    vest.castShadow = true;
    vest.receiveShadow = true;
    vest.add(new THREE.Mesh(geo, outlineMat));
    torsoGroup.add(vest);

    // Graphic V-emblem chevron + bold waist belt
    const beltGeo = new THREE.CylinderGeometry(0.108, 0.102, 0.045, 20);
    beltGeo.scale(1.08, 1.0, 0.74);
    const vBarGeo = new THREE.BoxGeometry(0.036, 0.21, 0.024);
    disposables.push(beltGeo, vBarGeo);
    const belt = new THREE.Mesh(beltGeo, accentMat);
    belt.position.y = 0.045;
    const vLeft = new THREE.Mesh(vBarGeo, accentMat);
    vLeft.position.set(-0.056, 0.295, 0.115);
    vLeft.rotation.z = 0.36;
    const vRight = new THREE.Mesh(vBarGeo, accentMat);
    vRight.position.set(0.056, 0.295, 0.115);
    vRight.rotation.z = -0.36;
    torsoGroup.add(belt, vLeft, vRight);
  }

  return { torsoGroup, pelvisMesh, scarfPivot };
}

export class ShowcaseStickmanRig {
  public readonly group: THREE.Group;
  public readonly spec: ShowcaseStickmanSpec;

  private readonly bodyScaleRoot: THREE.Group;
  private readonly pelvisPivot: THREE.Group;
  private readonly spinePivot: THREE.Group;
  private readonly neckPivot: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly scarfPivot?: THREE.Group;

  private readonly lShoulderPivot: THREE.Group;
  private readonly lElbowPivot: THREE.Group;
  private readonly lHandAnchor: THREE.Group;
  private readonly rShoulderPivot: THREE.Group;
  private readonly rElbowPivot: THREE.Group;
  private readonly rHandAnchor: THREE.Group;
  private readonly lHipPivot: THREE.Group;
  private readonly lKneePivot: THREE.Group;
  private readonly rHipPivot: THREE.Group;
  private readonly rKneePivot: THREE.Group;
  private readonly headRx = 0.21;
  private readonly headRy = 0.225;
  private readonly headRz = 0.195;

  // Rigid classic limb meshes vs Curved Rubber-Hose tubes
  private readonly rigidLimbMeshes: THREE.Mesh[] = [];
  private readonly lArmHose: RubberHoseLimbMesh;
  private readonly rArmHose: RubberHoseLimbMesh;
  private readonly lLegHose: RubberHoseLimbMesh;
  private readonly rLegHose: RubberHoseLimbMesh;

  // Classic flat comic ink face (properly oriented on +Z!) vs 3D Pop-Out Expressive Face
  private readonly flatFaceMesh: THREE.Mesh;
  private readonly flatFaceTex: THREE.CanvasTexture;
  private readonly face3D: Expressive3DFaceRig;

  // Classic sphere hands/feet vs Chunky Sneakers & Articulated Mittens
  private readonly simpleHands: THREE.Mesh[] = [];
  private readonly simpleFeet: THREE.Mesh[] = [];
  private readonly lMitten: ArticulatedMittenParts;
  private readonly rMitten: ArticulatedMittenParts;
  private readonly lSneaker: ChunkySneakerParts;
  private readonly rSneaker: ChunkySneakerParts;

  // Orbiting 3D comic emotes + bouncy hair accessories
  private readonly emotes3D: ComicEmotes3DRig;
  private readonly hairTuftPivot?: THREE.Group;
  private readonly disposables: Array<{ dispose(): void }> = [];

  // Live physics ragdoll shove state
  private ragDropY = 0;
  private ragDropVy = 0;
  private ragTorsoPitch = 0;
  private ragTorsoPitchV = 0;
  private ragTorsoRoll = 0;
  private ragTorsoRollV = 0;
  private ragHeadPitch = 0;
  private ragHeadPitchV = 0;
  private ragHeadRoll = 0;
  private ragHeadRollV = 0;
  private lastImpulseNonce = 0;
  private ragActive = false;

  private readonly metrics: BodyShapeMetrics;

  constructor(spec: ShowcaseStickmanSpec) {
    this.spec = spec;
    this.metrics = getBodyShapeMetrics(spec.bodyShape);
    this.group = new THREE.Group();
    this.bodyScaleRoot = new THREE.Group();
    this.group.add(this.bodyScaleRoot);

    const isPlanB = isPlanBStylePreset(spec.preset);
    const boilAmp = isPlanB ? 0.0085 : 0;
    const outlineWidth = isPlanB ? 2.6 : 2.2;
    const outlineMat = createScreenSpaceOutlineMaterial(
      outlineWidth,
      INK_HEX,
      boilAmp || undefined,
    );

    const skinMat = createStyledStickmanMaterial(spec.skinColor, spec.preset, {
      rimColor: spec.accentColor,
    });
    const shirtMat = createStyledStickmanMaterial(spec.shirtColor, spec.preset, {
      rimColor: spec.accentColor,
    });
    const pantsMat = createStyledStickmanMaterial(spec.pantsColor, spec.preset, {
      rimColor: spec.accentColor,
    });
    const inkLimbMat = createStyledStickmanMaterial(INK_HEX, spec.preset, {
      rimColor: spec.accentColor,
      isInkLimb: true,
    });
    const accentMat = createStyledStickmanMaterial(spec.accentColor, spec.preset, {
      rimColor: '#ffffff',
    });
    const hairMat = createStyledStickmanMaterial('#1b1626', spec.preset, {
      rimColor: spec.accentColor,
    });
    this.disposables.push(skinMat, shirtMat, pantsMat, inkLimbMat, accentMat, hairMat);

    // Pelvis
    this.pelvisPivot = new THREE.Group();
    this.pelvisPivot.position.set(0, this.metrics.pelvisY, 0);
    this.bodyScaleRoot.add(this.pelvisPivot);

    // Spine + Distinct Sculpted Non-Circle Torso Silhouette
    this.spinePivot = new THREE.Group();
    this.spinePivot.position.set(0, 0.035, 0);
    this.pelvisPivot.add(this.spinePivot);

    const builtBody = buildSculptedBodySilhouette(
      spec.bodyShape,
      shirtMat,
      pantsMat,
      accentMat,
      outlineMat,
      this.disposables,
    );
    builtBody.pelvisMesh.visible = this.metrics.showPelvisCap;
    this.pelvisPivot.add(builtBody.pelvisMesh);
    this.torsoGroup = builtBody.torsoGroup;
    this.scarfPivot = builtBody.scarfPivot;
    this.spinePivot.add(this.torsoGroup);

    // Neck + Expressive Oversized Oval Head
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, this.metrics.neckY, 0);
    this.spinePivot.add(this.neckPivot);

    const neckGeo = new THREE.CapsuleGeometry(0.030, 0.08, 6, 10);
    this.disposables.push(neckGeo);
    const neckMesh = new THREE.Mesh(neckGeo, skinMat);
    neckMesh.position.y = 0.056;
    neckMesh.add(new THREE.Mesh(neckGeo, outlineMat));
    this.neckPivot.add(neckMesh);

    const headRx = 0.21;
    const headRy = 0.225;
    const headRz = 0.195;
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.252, 0);
    this.neckPivot.add(this.headGroup);

    const headGeo = new THREE.SphereGeometry(1, 26, 20);
    headGeo.scale(headRx, headRy, headRz);
    this.disposables.push(headGeo);
    const headMesh = new THREE.Mesh(headGeo, skinMat);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    headMesh.add(new THREE.Mesh(headGeo, outlineMat));
    this.headGroup.add(headMesh);

    // FIXED: Front-facing (+Z) 2D Comic Ink Face Patch (no erroneous -90° Y rotation!)
    this.flatFaceTex = this.createFlatFaceTexture();
    const facePatchGeo = new THREE.SphereGeometry(
      1.018,
      18,
      12,
      Math.PI * 0.25,
      Math.PI * 0.5,
      Math.PI * 0.26,
      Math.PI * 0.48,
    );
    facePatchGeo.scale(headRx, headRy, headRz);
    const facePatchMat = new THREE.MeshBasicMaterial({
      map: this.flatFaceTex,
      transparent: true,
      alphaTest: 0.08,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.disposables.push(facePatchGeo, facePatchMat);
    this.flatFaceMesh = new THREE.Mesh(facePatchGeo, facePatchMat);
    this.headGroup.add(this.flatFaceMesh);

    // Real 3D Pop-Out Comic Face Rig (front-facing +Z with boiling outlines)
    this.face3D = new Expressive3DFaceRig(headRx, headRy, headRz, boilAmp);
    this.headGroup.add(this.face3D.group);

    // Orbiting 3D Comic Emote Rig (positioned outside head ellipsoid + hair)
    this.emotes3D = new ComicEmotes3DRig(headRy, headRx, headRz);
    this.headGroup.add(this.emotes3D.group);

    // Distinct Comic Hair Silhouettes (ALL positioned cleanly above the brow line — zero yellow headband rings!)
    const hairPivot = new THREE.Group();
    this.headGroup.add(hairPivot);
    this.hairTuftPivot = hairPivot;

    if (spec.hairStyle === 'bob') {
      const capGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.48);
      capGeo.scale(headRx + 0.015, headRy + 0.015, headRz + 0.015);
      const sideGeo = new THREE.CapsuleGeometry(0.045, 0.16, 6, 10);
      const clipGeo = new THREE.BoxGeometry(0.048, 0.018, 0.018);
      this.disposables.push(capGeo, sideGeo, clipGeo);
      const cap = new THREE.Mesh(capGeo, hairMat);
      cap.rotation.x = -0.24;
      cap.add(new THREE.Mesh(capGeo, outlineMat));
      const sL = new THREE.Mesh(sideGeo, hairMat);
      sL.position.set(-headRx + 0.012, -0.015, -0.04);
      const sR = new THREE.Mesh(sideGeo, hairMat);
      sR.position.set(headRx - 0.012, -0.015, -0.04);
      const clip = new THREE.Mesh(clipGeo, accentMat);
      clip.position.set(-0.11, 0.145, headRz * 0.72);
      clip.rotation.z = 0.25;
      hairPivot.add(cap, sL, sR, clip);
    } else if (spec.hairStyle === 'quiff') {
      const quiffGeo = new THREE.CapsuleGeometry(0.055, 0.14, 8, 12);
      quiffGeo.scale(1.0, 1.0, 0.85);
      this.disposables.push(quiffGeo);
      const qMain = new THREE.Mesh(quiffGeo, hairMat);
      qMain.position.set(0.02, headRy * 0.98, 0.06);
      qMain.rotation.set(0.55, 0.12, -0.35);
      qMain.add(new THREE.Mesh(quiffGeo, outlineMat));
      const qSub = new THREE.Mesh(quiffGeo, hairMat);
      qSub.scale.setScalar(0.72);
      qSub.position.set(-0.05, headRy * 0.90, -0.02);
      qSub.rotation.set(0.25, -0.2, 0.45);
      hairPivot.add(qMain, qSub);
    } else if (spec.hairStyle === 'bangs') {
      const domeGeo = new THREE.SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.44);
      domeGeo.scale(headRx + 0.014, headRy + 0.014, headRz + 0.014);
      const tuftGeo = new THREE.ConeGeometry(0.042, 0.12, 8);
      this.disposables.push(domeGeo, tuftGeo);
      const dome = new THREE.Mesh(domeGeo, hairMat);
      dome.rotation.x = -0.28;
      dome.add(new THREE.Mesh(domeGeo, outlineMat));
      hairPivot.add(dome);
      for (const [tx, ty, tz, rz] of [
        [-0.075, headRy * 0.82, headRz * 0.56, 0.42],
        [0.01, headRy * 0.9, headRz * 0.52, -0.15],
        [0.085, headRy * 0.8, headRz * 0.55, -0.52],
      ]) {
        const t = new THREE.Mesh(tuftGeo, hairMat);
        t.position.set(tx, ty, tz);
        t.rotation.set(0.55, 0, rz);
        t.add(new THREE.Mesh(tuftGeo, outlineMat));
        hairPivot.add(t);
      }
    } else if (spec.hairStyle === 'hero_spikes') {
      const spikeGeo = new THREE.ConeGeometry(0.056, 0.19, 8);
      this.disposables.push(spikeGeo);
      for (const [sx, sy, sz, rx, rz, sc] of [
        [0, headRy * 1.05, -0.02, -0.15, 0.08, 1.05],
        [-0.09, headRy * 0.92, -0.04, -0.22, 0.55, 0.92],
        [0.09, headRy * 0.92, -0.04, -0.22, -0.55, 0.92],
        [0.01, headRy * 0.82, -0.14, -0.78, -0.12, 0.88],
      ]) {
        const sp = new THREE.Mesh(spikeGeo, hairMat);
        sp.position.set(sx, sy, sz);
        sp.rotation.set(rx, 0, rz);
        sp.scale.setScalar(sc);
        sp.add(new THREE.Mesh(spikeGeo, outlineMat));
        hairPivot.add(sp);
      }
    } else {
      // Classic snappy 2-spike comic cowlick tuft
      const coneGeo = new THREE.ConeGeometry(0.044, 0.13, 10);
      this.disposables.push(coneGeo);
      const t1 = new THREE.Mesh(coneGeo, hairMat);
      t1.position.set(-0.022, headRy * 1.05, 0.01);
      t1.rotation.z = 0.34;
      t1.add(new THREE.Mesh(coneGeo, outlineMat));
      const t2 = new THREE.Mesh(coneGeo, hairMat);
      t2.scale.setScalar(0.76);
      t2.position.set(0.036, headRy * 1.0, -0.01);
      t2.rotation.z = -0.48;
      hairPivot.add(t1, t2);
    }

    // Articulated Slim Ink Arms (length tailored to bodyShape!)
    const armLen = this.metrics.armSegLen;
    const armGeo = new THREE.CapsuleGeometry(0.030, Math.max(0.12, armLen - 0.04), 6, 10);
    const simpleHandGeo = new THREE.SphereGeometry(0.046, 14, 12);
    this.disposables.push(armGeo, simpleHandGeo);

    const buildArm = (side: -1 | 1) => {
      const sh = new THREE.Group();
      sh.position.set(side * this.metrics.shoulderX, this.metrics.shoulderY, 0);
      this.spinePivot.add(sh);

      const upper = new THREE.Mesh(armGeo, inkLimbMat);
      upper.position.y = -armLen * 0.5;
      upper.castShadow = true;
      sh.add(upper);
      this.rigidLimbMeshes.push(upper);

      const el = new THREE.Group();
      el.position.set(0, -armLen, 0);
      sh.add(el);

      const lower = new THREE.Mesh(armGeo, inkLimbMat);
      lower.position.y = -armLen * 0.5;
      lower.castShadow = true;
      el.add(lower);
      this.rigidLimbMeshes.push(lower);

      const handAnchor = new THREE.Group();
      handAnchor.position.set(0, -armLen, 0);
      el.add(handAnchor);

      const simpleHand = new THREE.Mesh(simpleHandGeo, skinMat);
      simpleHand.add(new THREE.Mesh(simpleHandGeo, outlineMat));
      handAnchor.add(simpleHand);
      this.simpleHands.push(simpleHand);

      const mitten = buildArticulatedMitten(spec.skinColor, spec.accentColor, side, spec.preset, boilAmp);
      mitten.group.scale.setScalar(0.88);
      handAnchor.add(mitten.group);

      return { sh, el, handAnchor, mitten };
    };

    const lArm = buildArm(-1);
    const rArm = buildArm(1);
    this.lShoulderPivot = lArm.sh;
    this.lElbowPivot = lArm.el;
    this.lHandAnchor = lArm.handAnchor;
    this.lMitten = lArm.mitten;
    this.rShoulderPivot = rArm.sh;
    this.rElbowPivot = rArm.el;
    this.rHandAnchor = rArm.handAnchor;
    this.rMitten = rArm.mitten;

    // Articulated Slim Ink Legs (length tailored to bodyShape so feet touch y = 0!)
    const legLen = this.metrics.legSegLen;
    const legGeo = new THREE.CapsuleGeometry(0.032, Math.max(0.14, legLen - 0.045), 6, 10);
    const simpleFootGeo = new THREE.CapsuleGeometry(0.032, 0.068, 6, 10);
    simpleFootGeo.rotateX(Math.PI / 2);
    this.disposables.push(legGeo, simpleFootGeo);

    const buildLeg = (side: -1 | 1) => {
      const hip = new THREE.Group();
      hip.position.set(side * this.metrics.hipX, -0.02, 0);
      this.pelvisPivot.add(hip);

      const upper = new THREE.Mesh(legGeo, inkLimbMat);
      upper.position.y = -legLen * 0.5;
      upper.castShadow = true;
      hip.add(upper);
      this.rigidLimbMeshes.push(upper);

      const knee = new THREE.Group();
      knee.position.set(0, -legLen, 0);
      hip.add(knee);

      const lower = new THREE.Mesh(legGeo, inkLimbMat);
      lower.position.y = -legLen * 0.5;
      lower.castShadow = true;
      knee.add(lower);
      this.rigidLimbMeshes.push(lower);

      const footAnchor = new THREE.Group();
      footAnchor.position.set(0, -legLen - 0.015, 0);
      knee.add(footAnchor);

      const simpleFoot = new THREE.Mesh(simpleFootGeo, inkLimbMat);
      simpleFoot.position.set(0, 0.028, 0.03);
      footAnchor.add(simpleFoot);
      this.simpleFeet.push(simpleFoot);

      const sneaker = buildChunkySneaker(spec.sneakerColor, spec.preset, boilAmp);
      footAnchor.add(sneaker.group);

      return { hip, knee, sneaker };
    };

    const lLeg = buildLeg(-1);
    const rLeg = buildLeg(1);
    this.lHipPivot = lLeg.hip;
    this.lKneePivot = lLeg.knee;
    this.lSneaker = lLeg.sneaker;
    this.rHipPivot = rLeg.hip;
    this.rKneePivot = rLeg.knee;
    this.rSneaker = rLeg.sneaker;

    // Curved Rubber-Hose Noodle Limbs (base radius scaled cleanly by style.limbThickness!)
    this.lArmHose = new RubberHoseLimbMesh(inkLimbMat, 0.032, 10, 10);
    this.rArmHose = new RubberHoseLimbMesh(inkLimbMat, 0.032, 10, 10);
    this.spinePivot.add(this.lArmHose.mesh, this.rArmHose.mesh);

    this.lLegHose = new RubberHoseLimbMesh(inkLimbMat, 0.035, 10, 10);
    this.rLegHose = new RubberHoseLimbMesh(inkLimbMat, 0.035, 10, 10);
    this.pelvisPivot.add(this.lLegHose.mesh, this.rLegHose.mesh);
  }

  private createFlatFaceTexture(): THREE.CanvasTexture {
    const c = create2dCanvas(256, 256);
    const ctx = get2dContext(c);
    ctx.clearRect(0, 0, 256, 256);

    // Bold high-contrast comic eyes with white sclera + ink outline + bright glint
    const drawComicEye = (cx: number, cy: number) => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#16121e';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 20, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#16121e';
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 2, 10, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx + 6, cy - 5, 4.5, 0, Math.PI * 2);
      ctx.fill();
    };
    drawComicEye(86, 114);
    drawComicEye(170, 114);

    // Expressive thick ink brows
    ctx.strokeStyle = '#16121e';
    ctx.lineCap = 'round';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(60, 74);
    ctx.quadraticCurveTo(86, 62, 112, 74);
    ctx.moveTo(144, 74);
    ctx.quadraticCurveTo(170, 62, 196, 74);
    ctx.stroke();

    // Rosy comic cheeks
    ctx.fillStyle = 'rgba(251, 113, 133, 0.42)';
    ctx.beginPath();
    ctx.ellipse(52, 144, 15, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(204, 144, 15, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bold comic open grin mouth
    ctx.fillStyle = '#3b0c18';
    ctx.strokeStyle = '#16121e';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(128, 162, 26, 0.06 * Math.PI, 0.94 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const tex = createCanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(tex);
    return tex;
  }

  public update(
    action: ShowcaseActionId,
    style: StickmanStyleConfig,
    rawTimeSec: number,
    dt: number,
    impulseNonce: number,
  ): void {
    // Customizable snappy Plan B framerate (8 / 12 / 16 fps stepped OR smooth 60fps!)
    const fps = style.steppedFps || 12;
    const isStepped = style.steppedAnimation && fps < 60;
    const t = isStepped ? Math.floor(rawTimeSec * fps) / fps : rawTimeSec;

    // 1. Apply Height & Body-Type Variety on top of sculpted body silhouette
    const arch = getBodyArchetypeProfile(style.bodyArchetype, this.spec.seedIndex);
    const thickMul = THREE.MathUtils.clamp(style.limbThickness || 0.62, 0.4, 1.2);
    const finalLimbRadiusMul = arch.limbRadiusMul * thickMul;
    const armLimbR = 0.032 * finalLimbRadiusMul;
    const torsoSx = 1 + (arch.torsoScaleX - 1) * 0.55;
    const torsoSy = 1 + (arch.torsoScaleY - 1) * 0.45;
    const torsoSz = 1 + (arch.torsoScaleZ - 1) * 0.55;

    this.bodyScaleRoot.scale.set(1, arch.heightMul, 1);
    this.torsoGroup.scale.set(torsoSx, torsoSy, torsoSz);

    // Dynamically bind shoulder & neck pivots to the outer edge of this preset's current scaled torso width
    const boundShoulderX = this.metrics.shoulderOuterHalfX * torsoSx + armLimbR * 0.85 + 0.015;
    const boundShoulderY = this.metrics.shoulderY * torsoSy;
    const boundNeckY = this.metrics.neckY * torsoSy;
    const lowerOuterHalfX = this.metrics.lowerOuterHalfX * torsoSx;
    const torsoMaxHalfX = Math.max(this.metrics.shoulderOuterHalfX * torsoSx, lowerOuterHalfX);
    const torsoFrontHalfZ = this.metrics.torsoFrontHalfZ * torsoSz;

    // Minimum outward abduction angle so hanging/swinging arms always clear flared hems (e.g. bell_tunic, cropped_jacket)
    const hemOverhang = Math.max(0, lowerOuterHalfX + armLimbR + 0.022 - boundShoulderX);
    const minHemFlareZ = hemOverhang > 0
      ? Math.atan2(hemOverhang, this.metrics.armSegLen * 1.45)
      : 0;

    this.neckPivot.position.set(0, boundNeckY, 0);

    // 2. Determine expressive pose & expression from active Showcase Action
    // Note: In Three.js Euler XYZ on downward arms, LEFT outward = NEGATIVE Z, RIGHT outward = POSITIVE Z!
    let pelvisY = this.metrics.pelvisY;
    let spinePitch = 0;
    let spineRoll = 0;
    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;
    let lShX = 0.06;
    let lShY = 0;
    let lShZ = -(0.16 + minHemFlareZ);
    let lElX = -0.35;
    let rShX = 0.06;
    let rShY = 0;
    let rShZ = 0.16 + minHemFlareZ;
    let rElX = -0.35;
    let lShoulderDepthZ = 0;
    let rShoulderDepthZ = 0;
    let lHipX = 0;
    let lKneeX = 0;
    let rHipX = 0;
    let rKneeX = 0;
    let exprHint = 'happy';
    let isTalking = false;
    let headSquashY = 1.0;

    const headBase = this.metrics.headScaleMul * (1 + (arch.headScaleMul - 1) * 0.55);
    const extraHeadClear = Math.max(0, (headBase - 1.0) * 0.35);

    if (action === 'idle_talk') {
      const talkBounce = Math.sin(t * 4.4);
      pelvisY = this.metrics.pelvisY + Math.abs(Math.sin(t * 2.2)) * 0.025;
      spineRoll = Math.sin(t * 2.0) * 0.06;
      headYaw = Math.sin(t * 1.7) * 0.16;
      headRoll = Math.sin(t * 2.5) * 0.09;
      lShX = -0.42 + Math.sin(t * 4.0) * 0.16;
      lShY = 0.12;
      lShZ = -(0.22 + minHemFlareZ);
      lElX = -0.88 + talkBounce * 0.20;
      rShX = -0.68 - Math.sin(t * 4.4) * 0.22;
      rShY = -0.14;
      rShZ = 0.24 + minHemFlareZ;
      rElX = -1.06 - talkBounce * 0.22;
      lShoulderDepthZ = 0.012;
      rShoulderDepthZ = 0.014;
      exprHint = 'happy';
      isTalking = Math.sin(t * 1.4) > -0.35;
    } else if (action === 'walk') {
      const stride = Math.sin(t * 7.2);
      const liftL = Math.max(0, Math.cos(t * 7.2));
      const liftR = Math.max(0, -Math.cos(t * 7.2));
      pelvisY = this.metrics.pelvisY + Math.abs(stride) * 0.05;
      spinePitch = 0.1;
      spineRoll = stride * 0.09;
      headPitch = -0.06;
      headYaw = -stride * 0.09;
      lShX = -0.64 * stride;
      lShZ = -(0.18 + minHemFlareZ);
      lElX = -0.58 - Math.max(0, stride) * 0.45;
      rShX = 0.64 * stride;
      rShZ = 0.18 + minHemFlareZ;
      rElX = -0.58 - Math.max(0, -stride) * 0.45;
      lHipX = 0.56 * stride;
      lKneeX = liftL * 0.78;
      rHipX = -0.56 * stride;
      rKneeX = liftR * 0.78;
      exprHint = 'focused';
    } else if (action === 'shocked') {
      const shake = Math.sin(t * 26);
      const jump = Math.abs(Math.sin(t * 5.6)) * 0.11;
      pelvisY = this.metrics.pelvisY + jump;
      spinePitch = -0.16;
      spineRoll = shake * 0.05;
      headPitch = -0.14;
      headRoll = shake * 0.07;
      headSquashY = 1.0 + Math.sin(t * 14) * 0.08;
      // Frame the sides/front of the head cleanly with forward & lateral offset (zero cheek clipping!)
      lShX = -1.90;
      lShY = 0.18;
      lShZ = -(0.46 + extraHeadClear + Math.abs(shake) * 0.06);
      lElX = -0.92;
      rShX = -1.90;
      rShY = -0.18;
      rShZ = 0.46 + extraHeadClear + Math.abs(shake) * 0.06;
      rElX = -0.92;
      lShoulderDepthZ = 0.022;
      rShoulderDepthZ = 0.022;
      lHipX = -0.2;
      lKneeX = 0.36;
      rHipX = -0.2;
      rKneeX = 0.36;
      exprHint = 'shocked';
    } else if (action === 'cheer') {
      const hop = Math.abs(Math.sin(t * 7.4));
      const waveOut = Math.abs(Math.sin(t * 7.0)) * 0.24;
      pelvisY = this.metrics.pelvisY + hop * 0.17;
      spineRoll = Math.sin(t * 7.4) * 0.14;
      headPitch = -0.13;
      headSquashY = 0.91 + hop * 0.18;
      // Wide joyful V above head (always abducted outward clear of head & hair spikes!)
      lShX = -2.74;
      lShZ = -(0.42 + extraHeadClear + waveOut);
      lElX = -0.22;
      rShX = -2.74;
      rShZ = 0.42 + extraHeadClear + waveOut;
      rElX = -0.22;
      lShoulderDepthZ = 0.016;
      rShoulderDepthZ = 0.016;
      lHipX = -hop * 0.24;
      lKneeX = hop * 0.5;
      rHipX = -hop * 0.24;
      rKneeX = hop * 0.5;
      exprHint = 'hyped';
    } else if (action === 'facepalm') {
      pelvisY = this.metrics.pelvisY - 0.025;
      spinePitch = 0.16;
      headPitch = 0.18;
      headYaw = Math.sin(t * 3.6) * 0.11;
      // Left arm relaxed clearly outside torso / flared hem
      lShX = 0.12;
      lShZ = -(0.20 + minHemFlareZ);
      lElX = -0.42;
      // Right hand hovers clearly in FRONT (+Z) of forehead/eyes without burying into skull or 3D eyes!
      rShX = -1.78;
      rShY = -0.48;
      rShZ = 0.12 + extraHeadClear * 0.35;
      rElX = -1.04;
      rShoulderDepthZ = 0.026;
      exprHint = 'strained';
    }

    // 3. Optional Physics Shove Impulse (spring-damped ragdoll recoil when user clicks Push!)
    if (impulseNonce !== this.lastImpulseNonce) {
      this.lastImpulseNonce = impulseNonce;
      this.ragActive = true;
      const dir = (impulseNonce + this.spec.seedIndex) % 2 === 0 ? 1 : -1;
      this.ragDropVy += 2.2;
      this.ragTorsoPitchV += 4.8 * dir;
      this.ragTorsoRollV += 6.2 * dir;
      this.ragHeadPitchV -= 7.5 * dir;
      this.ragHeadRollV -= 8.8 * dir;
    }
    if (this.ragActive) {
      const subDt = Math.min(0.04, Math.max(0.004, dt)) * 0.5;
      for (let s = 0; s < 2; s++) {
        this.ragDropVy += (-18 * this.ragDropY - 4.2 * this.ragDropVy - 5.2 * (this.ragDropY > 0.02 ? 1 : 0)) * subDt;
        this.ragDropY = Math.max(-0.26, this.ragDropY + this.ragDropVy * subDt);
        this.ragTorsoPitchV += (-26 * this.ragTorsoPitch - 4.2 * this.ragTorsoPitchV) * subDt;
        this.ragTorsoPitch = THREE.MathUtils.clamp(this.ragTorsoPitch + this.ragTorsoPitchV * subDt, -0.95, 0.95);
        this.ragTorsoRollV += (-24 * this.ragTorsoRoll - 3.8 * this.ragTorsoRollV) * subDt;
        this.ragTorsoRoll = THREE.MathUtils.clamp(this.ragTorsoRoll + this.ragTorsoRollV * subDt, -0.95, 0.95);
        this.ragHeadPitchV += (-32 * this.ragHeadPitch - 4.0 * this.ragHeadPitchV) * subDt;
        this.ragHeadPitch = THREE.MathUtils.clamp(this.ragHeadPitch + this.ragHeadPitchV * subDt, -0.85, 0.85);
        this.ragHeadRollV += (-30 * this.ragHeadRoll - 3.6 * this.ragHeadRollV) * subDt;
        this.ragHeadRoll = THREE.MathUtils.clamp(this.ragHeadRoll + this.ragHeadRollV * subDt, -0.85, 0.85);
      }
      if (
        Math.abs(this.ragDropY) < 0.002 &&
        Math.abs(this.ragTorsoRoll) < 0.002 &&
        Math.abs(this.ragTorsoRollV) < 0.01 &&
        Math.abs(this.ragHeadRollV) < 0.01
      ) {
        this.ragActive = false;
      }
    }

    // 4. Apply joint positions & rotations
    this.pelvisPivot.position.y = Math.max(0.36, pelvisY + this.ragDropY);
    this.spinePivot.rotation.set(spinePitch + this.ragTorsoPitch, 0, spineRoll + this.ragTorsoRoll);
    this.neckPivot.rotation.set(headPitch + this.ragHeadPitch, headYaw, headRoll + this.ragHeadRoll);

    const invSq = 1 / Math.sqrt(Math.max(0.75, headSquashY));
    this.headGroup.scale.set(headBase * invSq, headBase * headSquashY, headBase * invSq);

    if (this.hairTuftPivot) {
      this.hairTuftPivot.rotation.z = -this.ragHeadRoll * 0.45 + Math.sin(t * 7.2) * 0.04;
      this.hairTuftPivot.rotation.x = -this.ragHeadPitch * 0.4;
    }
    if (this.scarfPivot) {
      this.scarfPivot.rotation.z = Math.sin(t * 6.5) * 0.24 - this.ragTorsoRoll * 0.7;
      this.scarfPivot.rotation.x = 0.2 + Math.abs(Math.sin(t * 3.6)) * 0.22;
    }

    this.lShoulderPivot.position.set(-boundShoulderX, boundShoulderY, lShoulderDepthZ);
    this.rShoulderPivot.position.set(boundShoulderX, boundShoulderY, rShoulderDepthZ);
    this.lHandAnchor.position.set(0, -this.metrics.armSegLen, 0);
    this.rHandAnchor.position.set(0, -this.metrics.armSegLen, 0);

    this.lShoulderPivot.rotation.set(lShX, lShY, lShZ);
    this.lElbowPivot.rotation.set(lElX, 0, 0);
    this.rShoulderPivot.rotation.set(rShX, rShY, rShZ);
    this.rElbowPivot.rotation.set(rElX, 0, 0);

    this.lHipPivot.rotation.set(lHipX, 0, 0);
    this.lKneePivot.rotation.set(lKneeX, 0, 0);
    this.rHipPivot.rotation.set(rHipX, 0, 0);
    this.rKneePivot.rotation.set(rKneeX, 0, 0);

    // 4b. Zero-GC Self-Clearance Pass: guarantee arms & hands never clip into scaled torso, head, or 3D eyes!
    const useChunky = style.chunkyFootwearAndMittens;
    const handR = useChunky ? 0.056 : 0.046;
    const eyeDepthZ = style.expressive3DFace ? 0.055 : 0.016;
    const torsoMinY = this.spec.bodyShape === 'bell_tunic' ? -0.10 * torsoSy : 0.0;
    const torsoMaxY = boundNeckY;

    enforceArmSelfClearance({
      side: -1,
      rootForWorldUpdate: this.bodyScaleRoot,
      spineSpace: this.spinePivot,
      shoulderPivot: this.lShoulderPivot,
      elbowPivot: this.lElbowPivot,
      handAnchor: this.lHandAnchor,
      headGroup: this.headGroup,
      headRx: this.headRx,
      headRy: this.headRy,
      headRz: this.headRz,
      eyeProtrusionZ: eyeDepthZ,
      torsoOuterHalfX: torsoMaxHalfX,
      torsoFrontHalfZ,
      torsoMinY,
      torsoMaxY,
      handRadius: handR,
      elbowRadius: armLimbR + 0.008,
    });
    enforceArmSelfClearance({
      side: 1,
      rootForWorldUpdate: this.bodyScaleRoot,
      spineSpace: this.spinePivot,
      shoulderPivot: this.rShoulderPivot,
      elbowPivot: this.rElbowPivot,
      handAnchor: this.rHandAnchor,
      headGroup: this.headGroup,
      headRx: this.headRx,
      headRy: this.headRy,
      headRz: this.headRz,
      eyeProtrusionZ: eyeDepthZ,
      torsoOuterHalfX: torsoMaxHalfX,
      torsoFrontHalfZ,
      torsoMinY,
      torsoMaxY,
      handRadius: handR,
      elbowRadius: armLimbR + 0.008,
    });

    // Articulated mitten thumb curl
    const thumbCurl = action === 'shocked' ? -0.35 : action === 'facepalm' ? 0.45 : Math.sin(t * 5) * 0.22;
    this.lMitten.thumbPivot.rotation.z = thumbCurl;
    this.rMitten.thumbPivot.rotation.z = -thumbCurl;

    // 5. Toggle Curved Rubber-Hose Limbs vs Rigid Capsule Limbs (with live thin/thick radius!)
    const useCurved = style.curvedLimbs;
    for (const m of this.rigidLimbMeshes) {
      m.visible = !useCurved;
      m.scale.set(thickMul, 1, thickMul);
    }
    this.lArmHose.mesh.visible = useCurved;
    this.rArmHose.mesh.visible = useCurved;
    this.lLegHose.mesh.visible = useCurved;
    this.rLegHose.mesh.visible = useCurved;

    if (useCurved) {
      this.bodyScaleRoot.updateMatrixWorld(true);
      this.updateHoseFromAnchors(this.lArmHose, this.spinePivot, this.lShoulderPivot, this.lElbowPivot, this.lHandAnchor, finalLimbRadiusMul);
      this.updateHoseFromAnchors(this.rArmHose, this.spinePivot, this.rShoulderPivot, this.rElbowPivot, this.rHandAnchor, finalLimbRadiusMul);
      this.updateHoseFromJoints(this.lLegHose, this.pelvisPivot, this.lHipPivot, this.lKneePivot, -this.metrics.legSegLen, finalLimbRadiusMul);
      this.updateHoseFromJoints(this.rLegHose, this.pelvisPivot, this.rHipPivot, this.rKneePivot, -this.metrics.legSegLen, finalLimbRadiusMul);
    }

    // 6. Toggle Chunky Sneakers & Articulated Mittens vs Simple Feet/Hands
    this.lMitten.group.visible = useChunky;
    this.rMitten.group.visible = useChunky;
    this.lSneaker.group.visible = useChunky;
    this.rSneaker.group.visible = useChunky;
    for (const h of this.simpleHands) h.visible = !useChunky;
    for (const f of this.simpleFeet) f.visible = !useChunky;

    // 7. Toggle Real 3D Pop-Out Comic Face vs Front-Facing 2D Ink Comic Face (BOTH clearly visible on +Z!)
    const use3DFace = style.expressive3DFace;
    this.face3D.group.visible = use3DFace;
    this.flatFaceMesh.visible = !use3DFace;
    if (use3DFace) {
      const blink = Math.sin(t * 2.1 + this.spec.seedIndex * 1.4) > 0.965;
      this.face3D.update(exprHint, isTalking, blink, t, dt, Math.sin(t * 1.5) * 0.6);
    }

    // 8. Toggle & Animate Orbiting 3D Comic Emotes
    const showEmotes = style.comicEmotes3D && style.comicEmoteOverride !== 'none';
    this.emotes3D.group.visible = showEmotes;
    if (showEmotes) {
      const resolved =
        style.comicEmoteOverride === 'auto'
          ? resolveAutoComicEmote(exprHint)
          : style.comicEmoteOverride;
      this.emotes3D.update(resolved, t);
    }
  }

  private updateHoseFromAnchors(
    hose: RubberHoseLimbMesh,
    parentSpace: THREE.Group,
    rootJoint: THREE.Group,
    midJoint: THREE.Group,
    endAnchor: THREE.Object3D,
    radiusMul: number,
  ): void {
    _locA.copy(rootJoint.position);
    midJoint.getWorldPosition(_locB);
    parentSpace.worldToLocal(_locB);
    endAnchor.getWorldPosition(_locC);
    parentSpace.worldToLocal(_locC);

    hose.updateCurve(
      _locA.x,
      _locA.y,
      _locA.z,
      _locB.x,
      _locB.y,
      _locB.z,
      _locC.x,
      _locC.y,
      _locC.z,
      radiusMul,
    );
  }

  private updateHoseFromJoints(
    hose: RubberHoseLimbMesh,
    parentSpace: THREE.Group,
    rootJoint: THREE.Group,
    midJoint: THREE.Group,
    endOffsetY: number,
    radiusMul: number,
  ): void {
    _locA.copy(rootJoint.position);
    midJoint.getWorldPosition(_locB);
    parentSpace.worldToLocal(_locB);
    _locC.set(0, endOffsetY, 0);
    midJoint.localToWorld(_locC);
    parentSpace.worldToLocal(_locC);

    hose.updateCurve(
      _locA.x,
      _locA.y,
      _locA.z,
      _locB.x,
      _locB.y,
      _locB.z,
      _locC.x,
      _locC.y,
      _locC.z,
      radiusMul,
    );
  }

  public dispose(): void {
    this.lArmHose.dispose();
    this.rArmHose.dispose();
    this.lLegHose.dispose();
    this.rLegHose.dispose();
    this.face3D.dispose();
    this.emotes3D.dispose();
    for (const d of this.lMitten.disposables) d.dispose();
    for (const d of this.rMitten.disposables) d.dispose();
    for (const d of this.lSneaker.disposables) d.dispose();
    for (const d of this.rSneaker.disposables) d.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
