import * as THREE from 'three';

export type LowPolyCharacterId = 'lowpoly_gwen' | 'lowpoly_scholar';

export type LowPolyPoseId =
  | 'living_idle'
  | 'hands_on_hips'
  | 'confident_walk'
  | 'fast_run'
  | 'talk_gesture'
  | 'arms_crossed'
  | 'wave_hi'
  | 'shock_recoil'
  | 'hero_ready'
  | 'scholar_present';

export type LowPolyExpressionId =
  | 'confident'
  | 'happy'
  | 'focused'
  | 'shocked'
  | 'smirk'
  | 'thinking';

export interface LowPolyCharacterMeta {
  id: LowPolyCharacterId;
  name: string;
  subtitle: string;
  tagline: string;
  accentHex: string;
  defaultPose: LowPolyPoseId;
  defaultFlatShading: boolean;
  hasProps: boolean;
  propLabel: string;
}

export const LOW_POLY_CHARACTER_CATALOG: LowPolyCharacterMeta[] = [
  {
    id: 'lowpoly_gwen',
    name: 'Gwen (Low-Poly)',
    subtitle: 'Cute Agile Stylized Suit',
    tagline: 'Asymmetrical blonde-pink undercut, white hood w/ pink lining & mint high-tops',
    accentHex: '#ec4899',
    defaultPose: 'hands_on_hips',
    defaultFlatShading: true,
    hasProps: false,
    propLabel: 'None',
  },
  {
    id: 'lowpoly_scholar',
    name: 'Old Scholar (Low-Poly)',
    subtitle: 'Faceted RPG Elder & Tomes',
    tagline: 'Chestnut hooded mantle, toggle tunic, split scholar coat, beard & glasses',
    accentHex: '#d97706',
    defaultPose: 'scholar_present',
    defaultFlatShading: true,
    hasProps: true,
    propLabel: 'Tomes & Scrolls',
  },
];

export const LOW_POLY_POSE_LIST: Array<{ id: LowPolyPoseId; label: string }> = [
  { id: 'hands_on_hips', label: 'Hero Hips' },
  { id: 'scholar_present', label: 'Scholar Hold' },
  { id: 'living_idle', label: 'Living Idle' },
  { id: 'confident_walk', label: 'Walk Cycle' },
  { id: 'fast_run', label: 'Agile Run' },
  { id: 'talk_gesture', label: 'Talk Gesture' },
  { id: 'wave_hi', label: 'Friendly Wave' },
  { id: 'arms_crossed', label: 'Arms Crossed' },
  { id: 'hero_ready', label: 'Action Stance' },
  { id: 'shock_recoil', label: 'Shock Recoil' },
];

export const LOW_POLY_EXPRESSION_LIST: Array<{ id: LowPolyExpressionId; label: string }> = [
  { id: 'confident', label: 'Confident' },
  { id: 'happy', label: 'Happy' },
  { id: 'smirk', label: 'Smirk' },
  { id: 'focused', label: 'Focused' },
  { id: 'thinking', label: 'Thinking' },
  { id: 'shocked', label: 'Shocked' },
];

export interface LowPolyRigUpdateOpts {
  timeSec: number;
  dt: number;
  pose: LowPolyPoseId;
  expression?: LowPolyExpressionId;
  walkPhase?: number;
  talkPulse?: number;
  blink?: boolean;
  windStrength?: number;
  facingYaw?: number;
  headTilt?: number;
  torsoLean?: number;
  eyeLookX?: number;
  showProps?: boolean;
  flatShading?: boolean;
}

interface LoftRing {
  y: number;
  rx: number;
  rz: number;
  zOffset?: number;
  xOffset?: number;
  frontScale?: number;
  backScale?: number;
}

/**
 * Builds a closed, clean low-poly lofted mesh from elliptical cross-section rings.
 * Ideal for cute faceted torsos, tapered arms, defined calves, sleeves, and sculpted heads.
 */
function createLoftedGeometry(
  rings: LoftRing[],
  radialSegments = 8,
  capBottom = true,
  capTop = true,
  phaseOffset = Math.PI / radialSegments,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const ringCount = rings.length;
  const stride = radialSegments + 1;

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r];
    const v = ringCount > 1 ? r / (ringCount - 1) : 0;
    const ox = ring.xOffset ?? 0;
    const oz = ring.zOffset ?? 0;
    const fScale = ring.frontScale ?? 1;
    const bScale = ring.backScale ?? 1;

    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const theta = u * Math.PI * 2 + phaseOffset;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);
      const zMul = sz >= 0 ? fScale : bScale;
      const x = ox + cx * ring.rx;
      const z = oz + sz * ring.rz * zMul;
      positions.push(x, ring.y, z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    const rowA = r * stride;
    const rowB = (r + 1) * stride;
    for (let s = 0; s < radialSegments; s++) {
      const a = rowA + s;
      const b = rowA + s + 1;
      const c = rowB + s;
      const d = rowB + s + 1;
      // Outward-facing CCW triangles (since theta goes +x -> +z)
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  if (capBottom && rings.length > 0) {
    const first = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(first.xOffset ?? 0, first.y, first.zOffset ?? 0);
    uvs.push(0.5, 0);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, s, s + 1);
    }
  }

  if (capTop && rings.length > 0) {
    const last = rings[ringCount - 1];
    const topRow = (ringCount - 1) * stride;
    const centerIdx = positions.length / 3;
    positions.push(last.xOffset ?? 0, last.y, last.zOffset ?? 0);
    uvs.push(0.5, 1);
    for (let s = 0; s < radialSegments; s++) {
      indices.push(centerIdx, topRow + s + 1, topRow + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a cute sculpted low-poly humanoid head with a soft brow, fuller cheeks,
 * gentle chin taper, and clean faceted silhouette.
 */
function createCuteLowPolyHeadGeo(
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  radialSegments = 10,
  chinPoint = 0.08,
): THREE.BufferGeometry {
  const rings: LoftRing[] = [
    { y: -1.0 * scaleY, rx: 0.16 * scaleX, rz: 0.14 * scaleZ, zOffset: 0.08 * scaleZ },
    { y: -0.84 * scaleY, rx: 0.44 * scaleX, rz: 0.46 * scaleZ, zOffset: 0.09 * scaleZ, frontScale: 1.0 + chinPoint },
    { y: -0.54 * scaleY, rx: 0.78 * scaleX, rz: 0.78 * scaleZ, zOffset: 0.04 * scaleZ, frontScale: 1.04 },
    { y: -0.18 * scaleY, rx: 0.96 * scaleX, rz: 0.94 * scaleZ, zOffset: 0.01 * scaleZ, frontScale: 1.04 },
    { y: 0.22 * scaleY, rx: 1.0 * scaleX, rz: 0.98 * scaleZ, zOffset: -0.01 * scaleZ, backScale: 1.04 },
    { y: 0.62 * scaleY, rx: 0.88 * scaleX, rz: 0.9 * scaleZ, zOffset: -0.03 * scaleZ, backScale: 1.05 },
    { y: 0.9 * scaleY, rx: 0.56 * scaleX, rz: 0.6 * scaleZ, zOffset: -0.02 * scaleZ },
    { y: 1.02 * scaleY, rx: 0.18 * scaleX, rz: 0.2 * scaleZ, zOffset: -0.01 * scaleZ },
  ];
  return createLoftedGeometry(rings, radialSegments, true, true, Math.PI / radialSegments);
}

/**
 * Builds a sculpted curved low-poly hair clump ribbon along a 3D CatmullRomCurve3.
 * Diamond cross-section gives crisp low-poly volume and zero flat paper edges!
 */
function createLowPolyHairClumpGeo(
  points: THREE.Vector3[],
  widthProfile: number[],
  thickProfile: number[],
  segments = 7,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upRef = new THREE.Vector3(0, 1, 0);
  const sideRef = new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pt = new THREE.Vector3();

  const sampleProfile = (arr: number[], t: number): number => {
    const scaled = t * (arr.length - 1);
    const i0 = Math.floor(scaled);
    const i1 = Math.min(arr.length - 1, i0 + 1);
    const f = scaled - i0;
    return arr[i0] * (1 - f) + arr[i1] * f;
  };

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPoint(t, pt);
    curve.getTangent(t, tangent).normalize();

    // Compute stable outward normal away from head center (0, 0.02, 0)
    normal.copy(pt).setY(pt.y * 0.55);
    if (normal.lengthSq() < 0.0004) {
      normal.crossVectors(tangent, Math.abs(tangent.y) < 0.9 ? upRef : sideRef);
    }
    // Orthogonalize normal to tangent
    normal.addScaledVector(tangent, -normal.dot(tangent));
    if (normal.lengthSq() < 0.0001) {
      normal.set(0, 0, 1);
    }
    normal.normalize();
    binormal.crossVectors(tangent, normal).normalize();

    const w = sampleProfile(widthProfile, t);
    const th = sampleProfile(thickProfile, t);

    // 4-point diamond ring: outer-ridge, right-edge, inner-ridge, left-edge
    const ringPts: [number, number][] = [
      [0, th],
      [w, -th * 0.15],
      [0, -th * 0.65],
      [-w, -th * 0.15],
    ];
    for (let k = 0; k < 4; k++) {
      const [bu, nu] = ringPts[k];
      positions.push(
        pt.x + binormal.x * bu + normal.x * nu,
        pt.y + binormal.y * bu + normal.y * nu,
        pt.z + binormal.z * bu + normal.z * nu,
      );
      uvs.push(k / 4, t);
    }
  }

  for (let i = 0; i < segments; i++) {
    const r0 = i * 4;
    const r1 = (i + 1) * 4;
    for (let k = 0; k < 4; k++) {
      const kn = (k + 1) % 4;
      indices.push(r0 + k, r0 + kn, r1 + k);
      indices.push(r0 + kn, r1 + kn, r1 + k);
    }
  }

  // Cap root & tip
  const rootCenter = positions.length / 3;
  curve.getPoint(0, pt);
  positions.push(pt.x, pt.y, pt.z);
  uvs.push(0.5, 0);
  for (let k = 0; k < 4; k++) {
    indices.push(rootCenter, (k + 1) % 4, k);
  }

  const tipRow = segments * 4;
  const tipCenter = positions.length / 3;
  curve.getPoint(1, pt);
  positions.push(pt.x, pt.y, pt.z);
  uvs.push(0.5, 1);
  for (let k = 0; k < 4; k++) {
    indices.push(tipCenter, tipRow + k, tipRow + ((k + 1) % 4));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a tapered curved coat skirt panel (trapezoidal low-poly panel with slight thickness)
 * pivoted cleanly at y = 0 (waist) hanging downward to -length.
 */
function createCoatPanelGeo(
  topWidth: number,
  bottomWidth: number,
  length: number,
  thickness: number,
  arcAngle: number,
  radiusTop: number,
  radiusBottom: number,
  segsX = 3,
  segsY = 4,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cols = segsX + 1;
  const rows = segsY + 1;
  const sideVerts = cols * rows;

  // Front (outer) face & Back (inner) face
  for (let layer = 0; layer < 2; layer++) {
    const rOff = layer === 0 ? thickness * 0.5 : -thickness * 0.5;
    for (let r = 0; r <= segsY; r++) {
      const v = r / segsY;
      const y = -v * length;
      const width = THREE.MathUtils.lerp(topWidth, bottomWidth, v);
      const rad = THREE.MathUtils.lerp(radiusTop, radiusBottom, v) + rOff;
      for (let c = 0; c <= segsX; c++) {
        const u = c / segsX;
        const ang = (u - 0.5) * arcAngle;
        const x = Math.sin(ang) * rad + (u - 0.5) * width * 0.25;
        const z = Math.cos(ang) * rad - radiusTop;
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }
  }

  // Outer triangles
  for (let r = 0; r < segsY; r++) {
    for (let c = 0; c < segsX; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, b);
      indices.push(b, d, e);
    }
  }

  // Inner triangles (reversed winding)
  for (let r = 0; r < segsY; r++) {
    for (let c = 0; c < segsX; c++) {
      const a = sideVerts + r * cols + c;
      const b = a + 1;
      const d = sideVerts + (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  // Bottom hem edge bridge
  const botRow = segsY * cols;
  for (let c = 0; c < segsX; c++) {
    const o0 = botRow + c;
    const o1 = o0 + 1;
    const i0 = sideVerts + o0;
    const i1 = sideVerts + o1;
    indices.push(o0, i0, o1);
    indices.push(o1, i0, i1);
  }

  // Left & Right side edge bridges
  for (let r = 0; r < segsY; r++) {
    const ol0 = r * cols;
    const ol1 = (r + 1) * cols;
    const il0 = sideVerts + ol0;
    const il1 = sideVerts + ol1;
    indices.push(ol0, il0, ol1);
    indices.push(ol1, il0, il1);

    const or0 = r * cols + segsX;
    const or1 = (r + 1) * cols + segsX;
    const ir0 = sideVerts + or0;
    const ir1 = sideVerts + or1;
    indices.push(or0, or1, ir0);
    indices.push(or1, ir1, ir0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural canvas texture for Gwen's magenta forearm web-pattern gloves.
 */
function createGwenGloveTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#e63384');
    grad.addColorStop(0.65, '#d22473');
    grad.addColorStop(1, '#b51a60');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    // Crisp teal-cyan spider-web grid accent lines
    ctx.strokeStyle = '#60d6df';
    ctx.lineWidth = 4;
    for (let x = 0; x <= 256; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    ctx.lineWidth = 3;
    for (let y = 20; y < 256; y += 36) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 32) {
        const sag = Math.sin((x / 32) * Math.PI) * 7;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.quadraticCurveTo(x - 16, y + 9 + sag * 0.2, x, y);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Procedural gradient hair texture for Gwen (golden blonde roots -> soft pastel rose-pink tips).
 */
function createGwenHairTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#eac17d');
    grad.addColorStop(0.55, '#f2cc8f');
    grad.addColorStop(0.8, '#f0ad9e');
    grad.addColorStop(1, '#e887a1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface LimbPivots {
  upper: THREE.Group;
  lower: THREE.Group;
  end: THREE.Group;
}

interface SwayNode {
  pivot: THREE.Object3D;
  baseRotX: number;
  baseRotY: number;
  baseRotZ: number;
  phase: number;
  amp: number;
}

/**
 * Full cute low-poly procedural 3D character rig supporting:
 * - `lowpoly_gwen` (Spider-Verse inspired cute stylized low-poly Gwen)
 * - `lowpoly_scholar` (Faceted low-poly RPG Old Scholar w/ hood, coat, beard, glasses, books)
 *
 * Strictly grounded at y = 0, zero external assets, full resource disposal, zero per-frame GC.
 */
export class LowPolyCharacterRig {
  public readonly root = new THREE.Group();
  public readonly modelId: LowPolyCharacterId;

  private readonly hipPivot = new THREE.Group();
  private readonly torsoPivot = new THREE.Group();
  private readonly neckPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();

  private readonly leftArm: LimbPivots;
  private readonly rightArm: LimbPivots;
  private readonly leftLeg: LimbPivots;
  private readonly rightLeg: LimbPivots;

  // Facial animation handles
  private readonly leftEyeGroup = new THREE.Group();
  private readonly rightEyeGroup = new THREE.Group();
  private readonly leftPupilGroup = new THREE.Group();
  private readonly rightPupilGroup = new THREE.Group();
  private readonly leftBrowPivot = new THREE.Group();
  private readonly rightBrowPivot = new THREE.Group();
  private readonly mouthPivot = new THREE.Group();
  private mouthMesh!: THREE.Mesh;

  // Secondary cloth/hair motion handles
  private readonly swayNodes: SwayNode[] = [];
  private readonly coatPanels: Array<{
    pivot: THREE.Group;
    side: 'frontL' | 'frontR' | 'backL' | 'backR';
    baseRotX: number;
    baseRotZ: number;
  }> = [];

  // Optional held props (Old Scholar books & scrolls)
  private readonly propsGroupLeft = new THREE.Group();
  private readonly propsGroupRight = new THREE.Group();

  // Base resting geometry metrics
  private readonly baseHipY: number;
  private flatShadingActive: boolean;

  // Resource tracking for clean disposal
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private readonly textures: THREE.Texture[] = [];

  // Smooth spring state (no abrupt pose snapping)
  private smoothHipY: number;
  private smoothBreath = 0;

  constructor(modelId: LowPolyCharacterId, flatShading = true) {
    this.modelId = modelId;
    this.flatShadingActive = flatShading;
    this.root.name = `LowPolyCharacter_${modelId}`;

    this.leftArm = { upper: new THREE.Group(), lower: new THREE.Group(), end: new THREE.Group() };
    this.rightArm = { upper: new THREE.Group(), lower: new THREE.Group(), end: new THREE.Group() };
    this.leftLeg = { upper: new THREE.Group(), lower: new THREE.Group(), end: new THREE.Group() };
    this.rightLeg = { upper: new THREE.Group(), lower: new THREE.Group(), end: new THREE.Group() };

    this.baseHipY = modelId === 'lowpoly_gwen' ? 0.80 : 0.78;
    this.smoothHipY = this.baseHipY;

    this.hipPivot.position.set(0, this.baseHipY, 0);
    this.root.add(this.hipPivot);
    this.hipPivot.add(this.torsoPivot);
    this.torsoPivot.add(this.neckPivot);
    this.neckPivot.add(this.headPivot);

    if (modelId === 'lowpoly_gwen') {
      this.buildGwenModel();
    } else {
      this.buildOldScholarModel();
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private makeMat(params: {
    color: string;
    roughness?: number;
    metalness?: number;
    emissive?: string;
    emissiveIntensity?: number;
    map?: THREE.Texture;
    side?: THREE.Side;
    flatShading?: boolean;
  }): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: params.color,
      roughness: params.roughness ?? 0.68,
      metalness: params.metalness ?? 0.04,
      emissive: params.emissive ? new THREE.Color(params.emissive) : undefined,
      emissiveIntensity: params.emissiveIntensity ?? 0,
      map: params.map,
      side: params.side ?? THREE.FrontSide,
      flatShading: params.flatShading ?? this.flatShadingActive,
    });
    this.materials.push(mat);
    return mat;
  }

  private makeMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    return mesh;
  }

  public setFlatShading(enabled: boolean): void {
    if (this.flatShadingActive === enabled) return;
    this.flatShadingActive = enabled;
    for (const m of this.materials) {
      m.flatShading = enabled;
      m.needsUpdate = true;
    }
  }

  // ===========================================================================
  // MODEL 1: CUTE LOW-POLY GWEN (Spider-Verse inspired agile stylized rig)
  // ===========================================================================
  private buildGwenModel(): void {
    const gloveTex = createGwenGloveTexture();
    const hairTex = createGwenHairTexture();
    this.textures.push(gloveTex, hairTex);

    const skinMat = this.makeMat({ color: '#f3c6a8', roughness: 0.62 });
    const blushMat = this.makeMat({ color: '#ec928c', roughness: 0.72 });
    const blackSuitMat = this.makeMat({ color: '#1b1d28', roughness: 0.56, metalness: 0.08 });
    const whiteSuitMat = this.makeMat({ color: '#f2f4f9', roughness: 0.52, metalness: 0.04 });
    const pinkHoodMat = this.makeMat({ color: '#df2f7e', roughness: 0.48, metalness: 0.05 });
    const gloveMat = this.makeMat({
      color: '#ffffff',
      map: gloveTex,
      roughness: 0.45,
      metalness: 0.06,
    });
    const mintShoeMat = this.makeMat({ color: '#6ec8c0', roughness: 0.58 });
    const shoeSoleMat = this.makeMat({ color: '#f4f6fa', roughness: 0.72 });
    const hairMainMat = this.makeMat({ color: '#ffffff', map: hairTex, roughness: 0.52 });
    const hairUndercutMat = this.makeMat({ color: '#b78e66', roughness: 0.72 });
    const hairRootMat = this.makeMat({ color: '#edc483', roughness: 0.54 });
    const browMat = this.makeMat({ color: '#9c6e44', roughness: 0.65 });
    const eyeWhiteMat = this.makeMat({ color: '#fcfdff', roughness: 0.25, flatShading: false });
    const irisMat = this.makeMat({ color: '#39a7c7', roughness: 0.22, flatShading: false });
    const pupilMat = this.makeMat({ color: '#111622', roughness: 0.15, flatShading: false });
    const catchlightMat = this.makeMat({
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 0.45,
      roughness: 0.1,
      flatShading: false,
    });
    const lashMat = this.makeMat({ color: '#2b1e24', roughness: 0.5 });
    const lipMat = this.makeMat({ color: '#d77a78', roughness: 0.5 });

    // --- 1. PELVIS & SCULPTED HOURGLASS TORSO ---
    const pelvisGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.09, rx: 0.115, rz: 0.095, zOffset: -0.005 },
          { y: -0.02, rx: 0.148, rz: 0.116, backScale: 1.15 },
          { y: 0.05, rx: 0.132, rz: 0.102, backScale: 1.08 },
        ],
        8,
      ),
    );
    this.hipPivot.add(this.makeMesh(pelvisGeo, blackSuitMat));

    this.torsoPivot.position.set(0, 0.04, 0);

    // Lower matte black waist-to-ribcage bodysuit
    const torsoLowerGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.01, rx: 0.128, rz: 0.098, backScale: 1.06 },
          { y: 0.11, rx: 0.098, rz: 0.082 }, // cute pinched waist
          { y: 0.22, rx: 0.124, rz: 0.102, frontScale: 1.12 },
          { y: 0.30, rx: 0.138, rz: 0.106, frontScale: 1.16 },
        ],
        8,
      ),
    );
    this.torsoPivot.add(this.makeMesh(torsoLowerGeo, blackSuitMat));

    // White upper chest & shoulder yoke (cleanly fitted slightly outside upper torso)
    const whiteYokeGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: 0.24, rx: 0.131, rz: 0.105, frontScale: 1.16 },
          { y: 0.31, rx: 0.152, rz: 0.114, frontScale: 1.18 },
          { y: 0.37, rx: 0.158, rz: 0.104 },
          { y: 0.415, rx: 0.088, rz: 0.072 },
        ],
        8,
      ),
    );
    this.torsoPivot.add(this.makeMesh(whiteYokeGeo, whiteSuitMat));

    // Signature black front V-dip panel & side white hip triangle accents
    const vDipGeo = this.trackGeo(new THREE.ConeGeometry(0.068, 0.11, 4));
    const vDipMesh = this.makeMesh(vDipGeo, blackSuitMat);
    vDipMesh.position.set(0, 0.245, 0.095);
    vDipMesh.rotation.set(0.18, Math.PI * 0.25, 0);
    vDipMesh.scale.set(1.25, 1.0, 0.45);
    this.torsoPivot.add(vDipMesh);

    // Back black jagged spider-pattern overlay on shoulder blades
    const backPatternGeo = this.trackGeo(new THREE.ConeGeometry(0.075, 0.16, 4));
    const backPattern = this.makeMesh(backPatternGeo, blackSuitMat);
    backPattern.position.set(0, 0.27, -0.095);
    backPattern.rotation.set(-0.1, Math.PI * 0.25, 0);
    backPattern.scale.set(1.3, 1.0, 0.35);
    this.torsoPivot.add(backPattern);

    // White side hip cutouts (signature Gwen accent)
    const sideAccentGeo = this.trackGeo(new THREE.OctahedronGeometry(0.044, 0));
    for (const side of [-1, 1]) {
      const sa = this.makeMesh(sideAccentGeo, whiteSuitMat);
      sa.position.set(side * 0.116, 0.04, 0.01);
      sa.scale.set(0.42, 1.35, 0.72);
      this.torsoPivot.add(sa);
    }

    // --- DRAPED WHITE BACK HOOD WITH VIBRANT PINK INNER LINING ---
    const hoodGroup = new THREE.Group();
    hoodGroup.position.set(0, 0.40, -0.01);
    this.torsoPivot.add(hoodGroup);

    // Pink inner collar rim
    const collarRimGeo = this.trackGeo(new THREE.TorusGeometry(0.078, 0.019, 6, 10));
    const collarRim = this.makeMesh(collarRimGeo, pinkHoodMat);
    collarRim.rotation.x = Math.PI * 0.48;
    collarRim.position.set(0, 0.01, 0.008);
    hoodGroup.add(collarRim);

    // White outer hood ring around collar
    const hoodCollarGeo = this.trackGeo(new THREE.TorusGeometry(0.092, 0.024, 6, 10));
    const hoodCollar = this.makeMesh(hoodCollarGeo, whiteSuitMat);
    hoodCollar.rotation.x = Math.PI * 0.52;
    hoodCollar.position.set(0, -0.005, -0.005);
    hoodGroup.add(hoodCollar);

    // Draped folded back hood cowl
    const hoodDrapeGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.15, rx: 0.045, rz: 0.032, zOffset: -0.095 },
          { y: -0.08, rx: 0.115, rz: 0.068, zOffset: -0.082 },
          { y: 0.005, rx: 0.128, rz: 0.078, zOffset: -0.055 },
        ],
        7,
      ),
    );
    hoodGroup.add(this.makeMesh(hoodDrapeGeo, whiteSuitMat));

    const hoodInnerPinkGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.08, rx: 0.076, rz: 0.042, zOffset: -0.065 },
          { y: 0.012, rx: 0.098, rz: 0.052, zOffset: -0.042 },
        ],
        7,
      ),
    );
    hoodGroup.add(this.makeMesh(hoodInnerPinkGeo, pinkHoodMat));

    // --- 2. NECK & SCULPTED CUTE HEAD ---
    this.neckPivot.position.set(0, 0.42, 0.004);
    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.044, 0.052, 0.095, 7));
    const neckMesh = this.makeMesh(neckGeo, skinMat);
    neckMesh.position.y = 0.04;
    this.neckPivot.add(neckMesh);

    // White high suit collar band at base of neck
    const suitNeckBandGeo = this.trackGeo(new THREE.CylinderGeometry(0.052, 0.060, 0.042, 7));
    const suitNeckBand = this.makeMesh(suitNeckBandGeo, whiteSuitMat);
    suitNeckBand.position.y = 0.012;
    this.neckPivot.add(suitNeckBand);

    this.headPivot.position.set(0, 0.195, 0.006);

    const headGeo = this.trackGeo(createCuteLowPolyHeadGeo(0.146, 0.165, 0.148, 10, 0.1));
    this.headPivot.add(this.makeMesh(headGeo, skinMat));

    // Cute sculpted low-poly nose
    const noseGeo = this.trackGeo(new THREE.ConeGeometry(0.019, 0.042, 4));
    const nose = this.makeMesh(noseGeo, skinMat);
    nose.position.set(0, -0.018, 0.154);
    nose.rotation.set(Math.PI * 0.42, Math.PI * 0.25, 0);
    nose.scale.set(0.85, 1.0, 0.72);
    this.headPivot.add(nose);

    // Cute tucked low-poly ears
    const earGeo = this.trackGeo(new THREE.OctahedronGeometry(0.028, 0));
    for (const side of [-1, 1]) {
      const ear = this.makeMesh(earGeo, skinMat);
      ear.position.set(side * 0.136, -0.018, -0.012);
      ear.scale.set(0.45, 1.15, 0.72);
      ear.rotation.z = side * -0.18;
      this.headPivot.add(ear);
    }

    // Subtle cute cheek blush facets
    const blushGeo = this.trackGeo(new THREE.CircleGeometry(0.026, 6));
    for (const side of [-1, 1]) {
      const bl = this.makeMesh(blushGeo, blushMat, false, false);
      bl.position.set(side * 0.072, -0.036, 0.128);
      bl.rotation.y = side * 0.44;
      this.headPivot.add(bl);
    }

    // Expressive Cute Eyes (almond sclera + teal-blue iris + pupil + glossy catchlight + lashes)
    this.buildCuteEyes({
      eyeY: 0.012,
      eyeX: 0.056,
      eyeZ: 0.134,
      eyeScale: 1.0,
      eyeWhiteMat,
      irisMat,
      pupilMat,
      catchlightMat,
      lashMat,
      browMat,
      browY: 0.056,
      browWidth: 0.054,
      browThick: 0.011,
      mouthY: -0.072,
      mouthZ: 0.136,
      mouthMat: lipMat,
    });

    // --- 3. GWEN'S ASYMMETRICAL BLONDE-TO-PINK UNDERCUT HAIR ---
    const hairGroup = new THREE.Group();
    this.headPivot.add(hairGroup);

    // Fitted skull cap (strictly clears head radius with zero bald-spot clipping!)
    const capGeo = this.trackGeo(
      new THREE.SphereGeometry(0.159, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
    );
    const capMesh = this.makeMesh(capGeo, hairRootMat);
    capMesh.position.set(0, 0.014, -0.008);
    capMesh.scale.set(1.01, 1.07, 1.04);
    hairGroup.add(capMesh);

    // Cropped shaved undercut temple on Gwen's right side (-X in local facing +Z)
    const undercutGeo = this.trackGeo(new THREE.BoxGeometry(0.042, 0.095, 0.125));
    const undercutPatch = this.makeMesh(undercutGeo, hairUndercutMat);
    undercutPatch.position.set(-0.122, 0.025, -0.012);
    undercutPatch.rotation.z = 0.12;
    hairGroup.add(undercutPatch);

    // Sweeping low-poly layered blonde-to-pink clumps!
    const clumpSpecs: Array<{
      pts: [number, number, number][];
      w: number[];
      t: number[];
      swayAmp: number;
      phase: number;
    }> = [
      // Long front-left sweep draping across right temple & cheek (+X side)
      {
        pts: [
          [-0.04, 0.175, 0.06],
          [0.08, 0.155, 0.125],
          [0.155, 0.055, 0.122],
          [0.162, -0.075, 0.095],
          [0.145, -0.185, 0.078],
        ],
        w: [0.056, 0.068, 0.058, 0.042, 0.014],
        t: [0.026, 0.032, 0.026, 0.018, 0.008],
        swayAmp: 0.065,
        phase: 0.2,
      },
      // Secondary forehead sweep fringe angling from undercut side across brow
      {
        pts: [
          [-0.085, 0.168, 0.055],
          [0.01, 0.156, 0.135],
          [0.108, 0.105, 0.142],
          [0.152, 0.01, 0.124],
        ],
        w: [0.052, 0.062, 0.048, 0.015],
        t: [0.024, 0.028, 0.022, 0.008],
        swayAmp: 0.035,
        phase: 0.8,
      },
      // Full layered cheek/side curtain (+X side)
      {
        pts: [
          [0.03, 0.182, 0.01],
          [0.148, 0.125, 0.04],
          [0.178, -0.01, 0.025],
          [0.165, -0.145, 0.015],
          [0.145, -0.225, 0.005],
        ],
        w: [0.064, 0.072, 0.065, 0.048, 0.016],
        t: [0.028, 0.034, 0.028, 0.02, 0.008],
        swayAmp: 0.08,
        phase: 1.4,
      },
      // Back-right flowing bob clump
      {
        pts: [
          [0.06, 0.175, -0.045],
          [0.145, 0.085, -0.085],
          [0.152, -0.065, -0.11],
          [0.128, -0.195, -0.105],
        ],
        w: [0.066, 0.075, 0.062, 0.018],
        t: [0.028, 0.034, 0.026, 0.008],
        swayAmp: 0.085,
        phase: 2.0,
      },
      // Center-back layered bob curtain
      {
        pts: [
          [0.0, 0.178, -0.075],
          [0.005, 0.075, -0.158],
          [0.0, -0.065, -0.168],
          [0.0, -0.195, -0.152],
        ],
        w: [0.078, 0.088, 0.074, 0.022],
        t: [0.030, 0.036, 0.028, 0.009],
        swayAmp: 0.09,
        phase: 2.5,
      },
      // Back-left shorter undercut taper clump
      {
        pts: [
          [-0.07, 0.168, -0.055],
          [-0.125, 0.075, -0.118],
          [-0.118, -0.055, -0.132],
          [-0.095, -0.165, -0.122],
        ],
        w: [0.064, 0.07, 0.056, 0.016],
        t: [0.026, 0.032, 0.024, 0.008],
        swayAmp: 0.075,
        phase: 3.1,
      },
      // Short wispy undercut top-left lock
      {
        pts: [
          [-0.10, 0.158, 0.015],
          [-0.138, 0.112, 0.055],
          [-0.145, 0.042, 0.068],
        ],
        w: [0.042, 0.044, 0.014],
        t: [0.020, 0.022, 0.007],
        swayAmp: 0.03,
        phase: 3.8,
      },
    ];

    for (const spec of clumpSpecs) {
      const pivot = new THREE.Group();
      const origin = new THREE.Vector3(...spec.pts[0]);
      pivot.position.copy(origin);
      const localPts = spec.pts.map((p) => new THREE.Vector3(p[0] - origin.x, p[1] - origin.y, p[2] - origin.z));
      const geo = this.trackGeo(createLowPolyHairClumpGeo(localPts, spec.w, spec.t, 7));
      pivot.add(this.makeMesh(geo, hairMainMat));
      hairGroup.add(pivot);
      this.swayNodes.push({
        pivot,
        baseRotX: 0,
        baseRotY: 0,
        baseRotZ: 0,
        phase: spec.phase,
        amp: spec.swayAmp,
      });
    }

    // --- 4. SCULPTED ARMS & MAGENTA WEBBED FOREARM GLOVES ---
    const upperArmGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.255, rx: 0.038, rz: 0.038 },
          { y: -0.14, rx: 0.046, rz: 0.046 },
          { y: -0.02, rx: 0.052, rz: 0.050 },
          { y: 0.025, rx: 0.044, rz: 0.044 },
        ],
        7,
      ),
    );
    const forearmGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.235, rx: 0.030, rz: 0.028 },
          { y: -0.11, rx: 0.040, rz: 0.039 },
          { y: 0.0, rx: 0.039, rz: 0.039 },
        ],
        7,
      ),
    );
    const elbowCapGeo = this.trackGeo(new THREE.OctahedronGeometry(0.038, 0));
    const handPalmGeo = this.trackGeo(new THREE.BoxGeometry(0.042, 0.068, 0.052));
    const handFingersGeo = this.trackGeo(new THREE.ConeGeometry(0.026, 0.055, 4));
    const thumbGeo = this.trackGeo(new THREE.BoxGeometry(0.020, 0.038, 0.020));

    const buildArm = (side: -1 | 1, pivots: LimbPivots) => {
      pivots.upper.position.set(side * 0.168, 0.365, 0);
      this.torsoPivot.add(pivots.upper);
      pivots.upper.add(this.makeMesh(upperArmGeo, whiteSuitMat));

      pivots.lower.position.set(0, -0.255, 0);
      pivots.upper.add(pivots.lower);
      pivots.lower.add(this.makeMesh(elbowCapGeo, whiteSuitMat));
      pivots.lower.add(this.makeMesh(forearmGeo, gloveMat));

      pivots.end.position.set(0, -0.24, 0);
      pivots.lower.add(pivots.end);
      const palm = this.makeMesh(handPalmGeo, gloveMat);
      palm.position.set(0, -0.032, 0.005);
      pivots.end.add(palm);

      const fingers = this.makeMesh(handFingersGeo, whiteSuitMat);
      fingers.position.set(0, -0.078, 0.008);
      fingers.rotation.set(Math.PI, Math.PI * 0.25, 0);
      fingers.scale.set(0.85, 1.0, 0.65);
      pivots.end.add(fingers);

      const thumb = this.makeMesh(thumbGeo, whiteSuitMat);
      thumb.position.set(-side * 0.024, -0.036, 0.024);
      thumb.rotation.set(0.35, 0, -side * 0.45);
      pivots.end.add(thumb);
    };

    buildArm(-1, this.leftArm);
    buildArm(1, this.rightArm);

    // --- 5. SCULPTED AGILE LEGS & CUTE MINT-TEAL HIGH-TOP SNEAKERS ---
    // Standing math: hipY = 0.80 -> knee at -0.37 (y=0.43) -> ankle at -0.355 (y=0.075) -> sole at -0.075 (y=0.00!)
    const thighGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.37, rx: 0.048, rz: 0.050 },
          { y: -0.22, rx: 0.064, rz: 0.068, frontScale: 1.08 },
          { y: -0.06, rx: 0.078, rz: 0.082, backScale: 1.12 },
          { y: 0.02, rx: 0.066, rz: 0.070 },
        ],
        8,
      ),
    );
    const calfGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.355, rx: 0.032, rz: 0.034 },
          { y: -0.23, rx: 0.044, rz: 0.048, backScale: 1.18 },
          { y: -0.11, rx: 0.054, rz: 0.062, backScale: 1.28 }, // agile ballerina/spider calf silhouette
          { y: 0.01, rx: 0.046, rz: 0.048 },
        ],
        8,
      ),
    );
    const kneeCapGeo = this.trackGeo(new THREE.OctahedronGeometry(0.048, 0));

    // Cute chunky mint-teal high-top sneaker (sole sits cleanly at local y = -0.075)
    const soleGeo = this.trackGeo(new THREE.BoxGeometry(0.098, 0.026, 0.195));
    const shoeBodyGeo = this.trackGeo(new THREE.BoxGeometry(0.092, 0.052, 0.165));
    const shoeCuffGeo = this.trackGeo(new THREE.CylinderGeometry(0.046, 0.052, 0.068, 7));
    const toeCapGeo = this.trackGeo(new THREE.SphereGeometry(0.046, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const lacePatchGeo = this.trackGeo(new THREE.BoxGeometry(0.042, 0.056, 0.048));
    const heelTabGeo = this.trackGeo(new THREE.BoxGeometry(0.024, 0.028, 0.016));

    const buildLeg = (side: -1 | 1, pivots: LimbPivots) => {
      pivots.upper.position.set(side * 0.082, -0.02, 0);
      this.hipPivot.add(pivots.upper);
      pivots.upper.add(this.makeMesh(thighGeo, blackSuitMat));

      pivots.lower.position.set(0, -0.37, 0);
      pivots.upper.add(pivots.lower);
      pivots.lower.add(this.makeMesh(kneeCapGeo, blackSuitMat));
      pivots.lower.add(this.makeMesh(calfGeo, blackSuitMat));

      pivots.end.position.set(0, -0.355, 0);
      pivots.lower.add(pivots.end);

      const sole = this.makeMesh(soleGeo, shoeSoleMat);
      sole.position.set(0, -0.062, 0.032);
      pivots.end.add(sole);

      const upper = this.makeMesh(shoeBodyGeo, mintShoeMat);
      upper.position.set(0, -0.026, 0.022);
      pivots.end.add(upper);

      const cuff = this.makeMesh(shoeCuffGeo, mintShoeMat);
      cuff.position.set(0, 0.024, -0.008);
      pivots.end.add(cuff);

      const toe = this.makeMesh(toeCapGeo, shoeSoleMat);
      toe.position.set(0, -0.048, 0.098);
      toe.scale.set(1.0, 0.78, 0.85);
      pivots.end.add(toe);

      const laces = this.makeMesh(lacePatchGeo, shoeSoleMat);
      laces.position.set(0, 0.006, 0.044);
      laces.rotation.x = -0.32;
      pivots.end.add(laces);

      const tab = this.makeMesh(heelTabGeo, pinkHoodMat);
      tab.position.set(0, 0.034, -0.056);
      pivots.end.add(tab);
    };

    buildLeg(-1, this.leftLeg);
    buildLeg(1, this.rightLeg);
  }

  // ===========================================================================
  // MODEL 2: CUTE FACETED LOW-POLY OLD SCHOLAR (Matches image_3fd55383.png)
  // ===========================================================================
  private buildOldScholarModel(): void {
    const skinMat = this.makeMat({ color: '#e8ba93', roughness: 0.65 });
    const hairSilverMat = this.makeMat({ color: '#a8aeb4', roughness: 0.76 });
    const hairDarkMat = this.makeMat({ color: '#787e85', roughness: 0.8 });
    const glassesFrameMat = this.makeMat({ color: '#2b1c15', roughness: 0.42, metalness: 0.35 });
    const glassesLensMat = this.makeMat({ color: '#9ec4d6', roughness: 0.15, metalness: 0.2 });
    const mantleMat = this.makeMat({ color: '#6b3e24', roughness: 0.78 });
    const mantleDarkMat = this.makeMat({ color: '#4d2b17', roughness: 0.82 });
    const coatMat = this.makeMat({ color: '#7d4f2f', roughness: 0.76 });
    const sleeveMat = this.makeMat({ color: '#946e4e', roughness: 0.75 });
    const creamTunicMat = this.makeMat({ color: '#dfd3bd', roughness: 0.8 });
    const tealTrimMat = this.makeMat({ color: '#2b3e44', roughness: 0.72 });
    const navySashMat = this.makeMat({ color: '#233845', roughness: 0.74 });
    const leatherMat = this.makeMat({ color: '#4b2916', roughness: 0.62 });
    const goldMat = this.makeMat({ color: '#d4a64a', roughness: 0.32, metalness: 0.75 });
    const trouserMat = this.makeMat({ color: '#472a18', roughness: 0.82 });
    const bootMat = this.makeMat({ color: '#59331d', roughness: 0.68 });
    const bootSoleMat = this.makeMat({ color: '#2a180e', roughness: 0.8 });
    const emeraldBookMat = this.makeMat({ color: '#21534a', roughness: 0.64 });
    const crimsonBookMat = this.makeMat({ color: '#8f392d', roughness: 0.64 });
    const pagesMat = this.makeMat({ color: '#efe5ce', roughness: 0.85 });

    const eyeWhiteMat = this.makeMat({ color: '#f8fafc', roughness: 0.3, flatShading: false });
    const irisMat = this.makeMat({ color: '#3b4f5c', roughness: 0.25, flatShading: false });
    const pupilMat = this.makeMat({ color: '#14171f', roughness: 0.2, flatShading: false });
    const catchlightMat = this.makeMat({
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 0.35,
      roughness: 0.1,
      flatShading: false,
    });
    const lashMat = this.makeMat({ color: '#382a23', roughness: 0.6 });
    const mouthMat = this.makeMat({ color: '#9c5a4b', roughness: 0.6 });

    // --- 1. TORSO, CREAM TUNIC, NAVY SASH & BELT ---
    const pelvisGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.09, rx: 0.145, rz: 0.118 },
          { y: 0.04, rx: 0.158, rz: 0.125 },
        ],
        7,
      ),
    );
    this.hipPivot.add(this.makeMesh(pelvisGeo, trouserMat));

    this.torsoPivot.position.set(0, 0.03, 0);

    // Cream inner tunic body (visible down the front opening)
    const tunicTorsoGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.02, rx: 0.152, rz: 0.122 },
          { y: 0.14, rx: 0.158, rz: 0.128 },
          { y: 0.32, rx: 0.172, rz: 0.132 },
          { y: 0.43, rx: 0.112, rz: 0.092 },
        ],
        7,
      ),
    );
    this.torsoPivot.add(this.makeMesh(tunicTorsoGeo, creamTunicMat));

    // Front lower cream tunic apron hanging below belt (visible between open coat panels!)
    const tunicApronGeo = this.trackGeo(
      createCoatPanelGeo(0.20, 0.24, 0.38, 0.022, 0.52, 0.145, 0.162, 2, 3),
    );
    const tunicApron = this.makeMesh(tunicApronGeo, creamTunicMat);
    tunicApron.position.set(0, 0.03, 0.128);
    this.torsoPivot.add(tunicApron);

    // Geometric diamond hem emblem on cream tunic apron
    const hemDiamondGeo = this.trackGeo(new THREE.OctahedronGeometry(0.026, 0));
    const hemDiamond = this.makeMesh(hemDiamondGeo, coatMat);
    hemDiamond.position.set(0, -0.31, 0.158);
    hemDiamond.scale.set(1.0, 1.1, 0.25);
    this.torsoPivot.add(hemDiamond);

    // Two dark wooden toggle clasps & gold pendant down chest center
    const claspBarGeo = this.trackGeo(new THREE.BoxGeometry(0.088, 0.018, 0.018));
    const claspKnotGeo = this.trackGeo(new THREE.OctahedronGeometry(0.016, 0));
    for (const cy of [0.335, 0.275]) {
      const bar = this.makeMesh(claspBarGeo, leatherMat);
      bar.position.set(0, cy, 0.136);
      this.torsoPivot.add(bar);
      const knot = this.makeMesh(claspKnotGeo, mantleDarkMat);
      knot.position.set(0, cy, 0.145);
      this.torsoPivot.add(knot);
    }
    const pendantV = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.018, 0.056, 0.016)), goldMat);
    pendantV.position.set(0, 0.222, 0.138);
    this.torsoPivot.add(pendantV);
    const pendantH = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.016, 0.016)), goldMat);
    pendantH.position.set(0, 0.228, 0.138);
    this.torsoPivot.add(pendantH);

    // Navy waist sash + chunky brown leather belt + gold buckle
    const sashGeo = this.trackGeo(new THREE.CylinderGeometry(0.168, 0.172, 0.082, 8));
    const sash = this.makeMesh(sashGeo, navySashMat);
    sash.position.set(0, 0.105, 0);
    sash.scale.set(1.02, 1.0, 0.85);
    this.torsoPivot.add(sash);

    const beltGeo = this.trackGeo(new THREE.CylinderGeometry(0.176, 0.178, 0.052, 8));
    const belt = this.makeMesh(beltGeo, leatherMat);
    belt.position.set(0, 0.045, 0);
    belt.scale.set(1.02, 1.0, 0.86);
    this.torsoPivot.add(belt);

    // Rectangular gold belt buckle
    const buckleFrame = new THREE.Group();
    buckleFrame.position.set(0, 0.045, 0.154);
    this.torsoPivot.add(buckleFrame);
    const bTop = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.084, 0.014, 0.022)), goldMat);
    bTop.position.y = 0.026;
    const bBot = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.084, 0.014, 0.022)), goldMat);
    bBot.position.y = -0.026;
    const bLeft = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.014, 0.064, 0.022)), goldMat);
    bLeft.position.x = -0.036;
    const bRight = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.014, 0.064, 0.022)), goldMat);
    bRight.position.x = 0.036;
    buckleFrame.add(bTop, bBot, bLeft, bRight);

    // Small leather belt pouch on right hip
    const pouchGeo = this.trackGeo(new THREE.BoxGeometry(0.058, 0.072, 0.042));
    const pouch = this.makeMesh(pouchGeo, leatherMat);
    pouch.position.set(-0.125, 0.005, 0.115);
    pouch.rotation.y = -0.45;
    this.torsoPivot.add(pouch);

    // --- LAYERED CHESTNUT SHOULDER MANTLE & DRAPED BACK HOOD ---
    const mantleGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: 0.19, rx: 0.255, rz: 0.185, zOffset: -0.012 },
          { y: 0.29, rx: 0.232, rz: 0.172, zOffset: -0.008 },
          { y: 0.39, rx: 0.188, rz: 0.145, zOffset: -0.004 },
          { y: 0.445, rx: 0.112, rz: 0.098 },
        ],
        8,
      ),
    );
    // Open front lapels on left & right of mantle so cream tunic shows down the center!
    const mantleBackGeo = this.trackGeo(
      createCoatPanelGeo(0.28, 0.44, 0.28, 0.034, Math.PI * 1.15, 0.14, 0.24, 5, 3),
    );
    const mantleBack = this.makeMesh(mantleBackGeo, mantleMat);
    mantleBack.position.set(0, 0.435, -0.015);
    mantleBack.rotation.y = Math.PI;
    this.torsoPivot.add(mantleBack);

    // Left & right sculpted shoulder-cape mantle halves framing the open front tunic
    const lapelGeo = this.trackGeo(new THREE.BoxGeometry(0.118, 0.255, 0.165));
    for (const side of [-1, 1]) {
      const lapel = this.makeMesh(lapelGeo, mantleMat);
      lapel.position.set(side * 0.145, 0.305, 0.025);
      lapel.rotation.set(0.06, side * -0.18, side * 0.16);
      this.torsoPivot.add(lapel);

      // Folded collar wing
      const collarWing = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.092, 0.072, 0.098)), mantleDarkMat);
      collarWing.position.set(side * 0.105, 0.425, 0.068);
      collarWing.rotation.set(0.28, side * 0.38, side * -0.25);
      this.torsoPivot.add(collarWing);
    }
    // Unused helper reference guard: keep mantleGeo on subtle shoulder dome
    const shoulderCore = this.makeMesh(mantleGeo, mantleDarkMat);
    shoulderCore.scale.set(0.88, 0.45, 0.85);
    shoulderCore.position.set(0, 0.25, -0.02);
    this.torsoPivot.add(shoulderCore);

    // Draped pointed back hood resting over upper back
    const hoodFoldGeo = this.trackGeo(new THREE.ConeGeometry(0.175, 0.25, 5));
    const hoodFold = this.makeMesh(hoodFoldGeo, mantleDarkMat);
    hoodFold.position.set(0, 0.355, -0.155);
    hoodFold.rotation.set(Math.PI + 0.26, Math.PI * 0.2, 0);
    hoodFold.scale.set(1.22, 1.0, 0.58);
    this.torsoPivot.add(hoodFold);

    // --- 4 ARTICULATED LONG SCHOLAR COAT PANELS WITH TEAL HEM BORDER ---
    const addCoatPanel = (
      side: 'frontL' | 'frontR' | 'backL' | 'backR',
      pos: [number, number, number],
      rotY: number,
      arcAng: number,
      topW: number,
      botW: number,
    ) => {
      const pivot = new THREE.Group();
      pivot.position.set(pos[0], pos[1], pos[2]);
      pivot.rotation.y = rotY;
      this.hipPivot.add(pivot);

      const mainGeo = this.trackGeo(
        createCoatPanelGeo(topW, botW, 0.54, 0.028, arcAng, 0.165, 0.235, 3, 4),
      );
      pivot.add(this.makeMesh(mainGeo, coatMat));

      // Signature dark teal-slate lower hem band at bottom of panel
      const hemGeo = this.trackGeo(
        createCoatPanelGeo(botW * 0.94, botW * 1.03, 0.095, 0.032, arcAng, 0.222, 0.244, 3, 1),
      );
      const hemMesh = this.makeMesh(hemGeo, tealTrimMat);
      hemMesh.position.y = -0.50;
      pivot.add(hemMesh);

      this.coatPanels.push({ pivot, side, baseRotX: 0, baseRotZ: 0 });
    };

    // Front left & right open coat flaps (framing the cream tunic clearly!)
    addCoatPanel('frontL', [-0.075, 0.055, 0.02], -0.68, 0.85, 0.14, 0.21);
    addCoatPanel('frontR', [0.075, 0.055, 0.02], 0.68, 0.85, 0.14, 0.21);
    // Back left & right wide coat tail panels
    addCoatPanel('backL', [-0.04, 0.055, -0.02], -Math.PI + 0.52, 1.05, 0.18, 0.27);
    addCoatPanel('backR', [0.04, 0.055, -0.02], Math.PI - 0.52, 1.05, 0.18, 0.27);

    // --- 2. NECK & FACETED OLD SCHOLAR HEAD + GLASSES + SILVER HAIR & BEARD ---
    this.neckPivot.position.set(0, 0.435, 0);
    const neckGeo = this.trackGeo(new THREE.CylinderGeometry(0.058, 0.068, 0.085, 7));
    const neckMesh = this.makeMesh(neckGeo, skinMat);
    neckMesh.position.y = 0.035;
    this.neckPivot.add(neckMesh);

    this.headPivot.position.set(0, 0.205, 0.008);

    const headGeo = this.trackGeo(createCuteLowPolyHeadGeo(0.148, 0.172, 0.152, 8, 0.06));
    this.headPivot.add(this.makeMesh(headGeo, skinMat));

    // Prominent cute faceted scholar nose
    const noseGeo = this.trackGeo(new THREE.ConeGeometry(0.026, 0.064, 4));
    const nose = this.makeMesh(noseGeo, skinMat);
    nose.position.set(0, -0.012, 0.162);
    nose.rotation.set(Math.PI * 0.45, Math.PI * 0.25, 0);
    nose.scale.set(0.88, 1.0, 0.82);
    this.headPivot.add(nose);

    // Faceted ears
    const earGeo = this.trackGeo(new THREE.OctahedronGeometry(0.032, 0));
    for (const side of [-1, 1]) {
      const ear = this.makeMesh(earGeo, skinMat);
      ear.position.set(side * 0.142, -0.005, -0.006);
      ear.scale.set(0.48, 1.25, 0.72);
      this.headPivot.add(ear);
    }

    // Expressive warm scholar eyes + bushy silver brows
    this.buildCuteEyes({
      eyeY: 0.024,
      eyeX: 0.054,
      eyeZ: 0.140,
      eyeScale: 0.84,
      eyeWhiteMat,
      irisMat,
      pupilMat,
      catchlightMat,
      lashMat,
      browMat: hairSilverMat,
      browY: 0.062,
      browWidth: 0.062,
      browThick: 0.020,
      mouthY: -0.072,
      mouthZ: 0.142,
      mouthMat,
    });

    // Iconic round dark-rimmed scholar glasses!
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.022, 0.158);
    this.headPivot.add(glassesGroup);
    const rimGeo = this.trackGeo(new THREE.TorusGeometry(0.036, 0.0065, 5, 8));
    const lensGeo = this.trackGeo(new THREE.CircleGeometry(0.033, 8));
    for (const side of [-1, 1]) {
      const rim = this.makeMesh(rimGeo, glassesFrameMat, false, false);
      rim.position.set(side * 0.054, 0, 0);
      glassesGroup.add(rim);

      const lens = this.makeMesh(lensGeo, glassesLensMat, false, false);
      lens.position.set(side * 0.054, 0, -0.002);
      lens.material = glassesLensMat.clone();
      (lens.material as THREE.MeshStandardMaterial).transparent = true;
      (lens.material as THREE.MeshStandardMaterial).opacity = 0.24;
      this.materials.push(lens.material as THREE.MeshStandardMaterial);
      glassesGroup.add(lens);

      // Glasses temple arms
      const arm = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.008, 0.008, 0.155)), glassesFrameMat, false, false);
      arm.position.set(side * 0.128, 0.002, -0.078);
      arm.rotation.y = side * -0.22;
      glassesGroup.add(arm);
    }
    const bridge = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.036, 0.008, 0.008)), glassesFrameMat, false, false);
    bridge.position.set(0, 0.004, 0.002);
    glassesGroup.add(bridge);

    // --- FACETED SILVER-GREY HAIR CROWN & ANGULAR TUFTS ---
    const hairCrownGeo = this.trackGeo(
      new THREE.IcosahedronGeometry(0.164, 1),
    );
    const hairCrown = this.makeMesh(hairCrownGeo, hairSilverMat);
    hairCrown.position.set(0, 0.056, -0.022);
    hairCrown.scale.set(1.02, 0.82, 1.06);
    this.headPivot.add(hairCrown);

    // Angular swept-back low-poly hair spikes/tufts matching image_3fd55383.png
    const tuftGeo = this.trackGeo(new THREE.ConeGeometry(0.058, 0.14, 4));
    const tuftConfigs: Array<{ pos: [number, number, number]; rot: [number, number, number]; sc: [number, number, number]; dark?: boolean }> = [
      { pos: [0, 0.185, 0.04], rot: [-0.65, 0.15, 0], sc: [1.35, 0.85, 0.85] },
      { pos: [-0.095, 0.158, 0.015], rot: [-0.45, 0.2, 0.55], sc: [1.0, 0.85, 0.85] },
      { pos: [0.095, 0.158, 0.015], rot: [-0.45, -0.2, -0.55], sc: [1.0, 0.85, 0.85] },
      { pos: [0, 0.125, -0.145], rot: [-1.32, 0, 0], sc: [1.35, 1.05, 0.9] },
      { pos: [-0.095, 0.065, -0.14], rot: [-1.45, -0.35, 0.3], sc: [1.0, 1.0, 0.8], dark: true },
      { pos: [0.095, 0.065, -0.14], rot: [-1.45, 0.35, -0.3], sc: [1.0, 1.0, 0.8], dark: true },
      { pos: [0, -0.005, -0.145], rot: [-1.72, 0, 0], sc: [1.25, 0.95, 0.78], dark: true },
    ];
    for (const tc of tuftConfigs) {
      const m = this.makeMesh(tuftGeo, tc.dark ? hairDarkMat : hairSilverMat);
      m.position.set(...tc.pos);
      m.rotation.set(...tc.rot);
      m.scale.set(...tc.sc);
      this.headPivot.add(m);
    }

    // --- SCULPTED FACETED FULL BEARD & MUSTACHE ---
    const beardPivot = new THREE.Group();
    beardPivot.position.set(0, -0.065, 0.095);
    this.headPivot.add(beardPivot);

    // Bold pointed faceted chin beard diamond
    const mainBeardGeo = this.trackGeo(new THREE.ConeGeometry(0.118, 0.225, 5));
    const mainBeard = this.makeMesh(mainBeardGeo, hairSilverMat);
    mainBeard.position.set(0, -0.088, 0.015);
    mainBeard.rotation.set(Math.PI + 0.14, Math.PI * 0.2, 0);
    mainBeard.scale.set(1.06, 1.0, 0.76);
    beardPivot.add(mainBeard);

    // Side jaw/cheek beard facets
    const cheekBeardGeo = this.trackGeo(new THREE.OctahedronGeometry(0.068, 0));
    for (const side of [-1, 1]) {
      const cb = this.makeMesh(cheekBeardGeo, hairDarkMat);
      cb.position.set(side * 0.082, -0.032, -0.018);
      cb.scale.set(0.85, 1.18, 0.92);
      cb.rotation.z = side * -0.25;
      beardPivot.add(cb);

      // Sweeping mustache wings framing mouth
      const stache = this.makeMesh(this.trackGeo(new THREE.ConeGeometry(0.036, 0.105, 4)), hairSilverMat);
      stache.position.set(side * 0.048, 0.014, 0.056);
      stache.rotation.set(0.2, side * -0.25, side * -1.18);
      stache.scale.set(0.95, 1.0, 0.68);
      beardPivot.add(stache);
    }

    // Subtle beard wag sway handle
    this.swayNodes.push({
      pivot: beardPivot,
      baseRotX: 0,
      baseRotY: 0,
      baseRotZ: 0,
      phase: 0.4,
      amp: 0.025,
    });

    // --- 3. FLARED WIDE ROBE SLEEVES, FACETED HANDS & HELD TOMES/SCROLLS ---
    const upperSleeveGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.24, rx: 0.068, rz: 0.068 },
          { y: -0.11, rx: 0.064, rz: 0.064 },
          { y: 0.02, rx: 0.068, rz: 0.068 },
        ],
        7,
      ),
    );
    const wideSleeveGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.21, rx: 0.098, rz: 0.095 }, // flared wide wizard cuff!
          { y: -0.10, rx: 0.076, rz: 0.075 },
          { y: 0.01, rx: 0.066, rz: 0.066 },
        ],
        7,
      ),
    );
    const sleeveTrimGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.222, rx: 0.104, rz: 0.100 },
          { y: -0.172, rx: 0.094, rz: 0.091 },
        ],
        7,
      ),
    );
    const innerCuffGeo = this.trackGeo(new THREE.CylinderGeometry(0.052, 0.066, 0.085, 7));
    const handBlockGeo = this.trackGeo(new THREE.BoxGeometry(0.064, 0.078, 0.068));
    const thumbBlockGeo = this.trackGeo(new THREE.BoxGeometry(0.028, 0.044, 0.028));

    const buildScholarArm = (side: -1 | 1, pivots: LimbPivots) => {
      pivots.upper.position.set(side * 0.212, 0.355, 0);
      this.torsoPivot.add(pivots.upper);
      pivots.upper.add(this.makeMesh(upperSleeveGeo, sleeveMat));

      // Shoulder mantle cap seamlessly joins shoulder to arm
      const shoulderCap = this.makeMesh(this.trackGeo(new THREE.OctahedronGeometry(0.082, 0)), mantleMat);
      shoulderCap.position.set(0, 0.01, 0);
      shoulderCap.scale.set(1.05, 0.9, 1.05);
      pivots.upper.add(shoulderCap);

      pivots.lower.position.set(0, -0.24, 0);
      pivots.upper.add(pivots.lower);
      pivots.lower.add(this.makeMesh(wideSleeveGeo, sleeveMat));
      pivots.lower.add(this.makeMesh(sleeveTrimGeo, tealTrimMat));

      const innerCuff = this.makeMesh(innerCuffGeo, creamTunicMat);
      innerCuff.position.y = -0.21;
      pivots.lower.add(innerCuff);

      pivots.end.position.set(0, -0.25, 0);
      pivots.lower.add(pivots.end);

      const palm = this.makeMesh(handBlockGeo, skinMat);
      palm.position.set(0, -0.036, 0.008);
      pivots.end.add(palm);

      const thumb = this.makeMesh(thumbBlockGeo, skinMat);
      thumb.position.set(-side * 0.036, -0.032, 0.028);
      thumb.rotation.set(0.32, 0, -side * 0.45);
      pivots.end.add(thumb);
    };

    buildScholarArm(-1, this.leftArm);
    buildScholarArm(1, this.rightArm);

    // --- HELD PROPS: EMERALD & CRIMSON TOMES (Left Hand/Arm) + TWIN SCROLLS (Right Hand) ---
    // Note: in viewer space, left arm is -X or +X; in image_3fd55383.png scholar cradles books on his left (+X in local +Z facing!)
    this.rightArm.end.add(this.propsGroupLeft);
    this.propsGroupLeft.position.set(-0.02, -0.01, 0.085);
    this.propsGroupLeft.rotation.set(0.2, 0.35, 0.08);

    // Emerald Tome
    const emeraldBook = new THREE.Group();
    emeraldBook.add(this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.056, 0.21, 0.165)), emeraldBookMat));
    const emPages = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.044, 0.194, 0.156)), pagesMat);
    emPages.position.set(0.008, 0, 0.006);
    emeraldBook.add(emPages);
    const emSpine = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.059, 0.022, 0.026)), goldMat);
    emSpine.position.set(0, 0.05, -0.075);
    emeraldBook.add(emSpine);
    emeraldBook.position.set(-0.028, 0.035, 0.02);
    this.propsGroupLeft.add(emeraldBook);

    // Crimson Tome tucked beside emerald tome
    const crimsonBook = new THREE.Group();
    crimsonBook.add(this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.054, 0.195, 0.155)), crimsonBookMat));
    const crPages = this.makeMesh(this.trackGeo(new THREE.BoxGeometry(0.042, 0.18, 0.146)), pagesMat);
    crPages.position.set(0.008, 0, 0.006);
    crimsonBook.add(crPages);
    crimsonBook.position.set(0.032, 0.055, -0.01);
    crimsonBook.rotation.z = -0.1;
    this.propsGroupLeft.add(crimsonBook);

    // Twin Scrolls in other hand (-X side, character's right hand!)
    this.leftArm.end.add(this.propsGroupRight);
    this.propsGroupRight.position.set(0, -0.052, 0.025);
    this.propsGroupRight.rotation.set(Math.PI * 0.45, 0.18, 0.25);

    const scrollTubeGeo = this.trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 6));
    const scrollTipGeo = this.trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.032, 6));
    for (const off of [-0.016, 0.016]) {
      const tube = this.makeMesh(scrollTubeGeo, leatherMat);
      tube.position.set(off, 0, off * 0.4);
      tube.rotation.z = off * 3.5;
      this.propsGroupRight.add(tube);
      const tipA = this.makeMesh(scrollTipGeo, pagesMat);
      tipA.position.set(off, 0.12, off * 0.4);
      this.propsGroupRight.add(tipA);
      const tipB = this.makeMesh(scrollTipGeo, pagesMat);
      tipB.position.set(off, -0.12, off * 0.4);
      this.propsGroupRight.add(tipB);
    }

    // --- 4. LEGS & CHUNKY FACETED BROWN BOOTS (Grounded flush at y = 0) ---
    // Standing math: hipY = 0.78 -> knee at -0.35 (y=0.43) -> ankle at -0.34 (y=0.09) -> sole bottom at -0.09 (y=0.00!)
    const thighGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.35, rx: 0.062, rz: 0.064 },
          { y: -0.16, rx: 0.076, rz: 0.078 },
          { y: 0.02, rx: 0.078, rz: 0.080 },
        ],
        7,
      ),
    );
    const shinBootGeo = this.trackGeo(
      createLoftedGeometry(
        [
          { y: -0.34, rx: 0.052, rz: 0.056 },
          { y: -0.15, rx: 0.058, rz: 0.062 },
          { y: -0.04, rx: 0.068, rz: 0.070 },
          { y: 0.01, rx: 0.064, rz: 0.066 },
        ],
        7,
      ),
    );
    const bootSoleGeo = this.trackGeo(new THREE.BoxGeometry(0.106, 0.030, 0.215));
    const bootFootGeo = this.trackGeo(new THREE.BoxGeometry(0.098, 0.062, 0.185));
    const bootToeGeo = this.trackGeo(new THREE.ConeGeometry(0.052, 0.085, 4));
    const bootStrapGeo = this.trackGeo(new THREE.BoxGeometry(0.108, 0.024, 0.112));

    const buildScholarLeg = (side: -1 | 1, pivots: LimbPivots) => {
      pivots.upper.position.set(side * 0.095, -0.02, 0);
      this.hipPivot.add(pivots.upper);
      pivots.upper.add(this.makeMesh(thighGeo, trouserMat));

      pivots.lower.position.set(0, -0.35, 0);
      pivots.upper.add(pivots.lower);
      pivots.lower.add(this.makeMesh(shinBootGeo, bootMat));

      const strap = this.makeMesh(bootStrapGeo, leatherMat);
      strap.position.set(0, -0.285, 0.005);
      pivots.lower.add(strap);

      pivots.end.position.set(0, -0.34, 0);
      pivots.lower.add(pivots.end);

      const sole = this.makeMesh(bootSoleGeo, bootSoleMat);
      sole.position.set(0, -0.075, 0.036);
      pivots.end.add(sole);

      const foot = this.makeMesh(bootFootGeo, bootMat);
      foot.position.set(0, -0.032, 0.026);
      pivots.end.add(foot);

      const toe = this.makeMesh(bootToeGeo, bootMat);
      toe.position.set(0, -0.038, 0.132);
      toe.rotation.set(Math.PI * 0.5, Math.PI * 0.25, 0);
      toe.scale.set(1.15, 0.9, 0.72);
      pivots.end.add(toe);
    };

    buildScholarLeg(-1, this.leftLeg);
    buildScholarLeg(1, this.rightLeg);
  }

  // ===========================================================================
  // SHARED EXPRESSIVE CUTE LOW-POLY EYES, BROWS & MOUTH
  // ===========================================================================
  private buildCuteEyes(cfg: {
    eyeY: number;
    eyeX: number;
    eyeZ: number;
    eyeScale: number;
    eyeWhiteMat: THREE.Material;
    irisMat: THREE.Material;
    pupilMat: THREE.Material;
    catchlightMat: THREE.Material;
    lashMat: THREE.Material;
    browMat: THREE.Material;
    browY: number;
    browWidth: number;
    browThick: number;
    mouthY: number;
    mouthZ: number;
    mouthMat: THREE.Material;
  }): void {
    const s = cfg.eyeScale;
    const scleraGeo = this.trackGeo(new THREE.SphereGeometry(0.026 * s, 10, 8));
    const irisGeo = this.trackGeo(new THREE.SphereGeometry(0.0175 * s, 10, 8));
    const pupilGeo = this.trackGeo(new THREE.SphereGeometry(0.0105 * s, 8, 6));
    const catchGeo = this.trackGeo(new THREE.SphereGeometry(0.0055 * s, 6, 5));
    const lashGeo = this.trackGeo(new THREE.BoxGeometry(0.052 * s, 0.0085 * s, 0.014 * s));
    const browGeo = this.trackGeo(new THREE.BoxGeometry(cfg.browWidth, cfg.browThick, 0.018));

    const buildOneEye = (
      side: -1 | 1,
      eyeGroup: THREE.Group,
      pupilGroup: THREE.Group,
      browPivot: THREE.Group,
    ) => {
      eyeGroup.position.set(side * cfg.eyeX, cfg.eyeY, cfg.eyeZ);
      eyeGroup.rotation.y = side * 0.22;
      this.headPivot.add(eyeGroup);

      const sclera = this.makeMesh(scleraGeo, cfg.eyeWhiteMat, false, false);
      sclera.scale.set(1.12, 0.96, 0.45);
      eyeGroup.add(sclera);

      pupilGroup.position.set(0, 0, 0.008 * s);
      eyeGroup.add(pupilGroup);

      const iris = this.makeMesh(irisGeo, cfg.irisMat, false, false);
      iris.scale.set(1.0, 1.04, 0.45);
      pupilGroup.add(iris);

      const pupil = this.makeMesh(pupilGeo, cfg.pupilMat, false, false);
      pupil.position.set(0, 0, 0.004 * s);
      pupil.scale.set(1.0, 1.0, 0.45);
      pupilGroup.add(pupil);

      const catchlight = this.makeMesh(catchGeo, cfg.catchlightMat, false, false);
      catchlight.position.set(0.006 * s, 0.007 * s, 0.008 * s);
      pupilGroup.add(catchlight);

      const lash = this.makeMesh(lashGeo, cfg.lashMat, false, false);
      lash.position.set(side * 0.002, 0.022 * s, 0.006 * s);
      lash.rotation.z = side * -0.10;
      eyeGroup.add(lash);

      browPivot.position.set(side * cfg.eyeX, cfg.browY, cfg.eyeZ + 0.008);
      browPivot.rotation.y = side * 0.22;
      this.headPivot.add(browPivot);
      const brow = this.makeMesh(browGeo, cfg.browMat, false, false);
      browPivot.add(brow);
    };

    buildOneEye(-1, this.leftEyeGroup, this.leftPupilGroup, this.leftBrowPivot);
    buildOneEye(1, this.rightEyeGroup, this.rightPupilGroup, this.rightBrowPivot);

    // Expressive Mouth
    this.mouthPivot.position.set(0, cfg.mouthY, cfg.mouthZ);
    this.headPivot.add(this.mouthPivot);
    const mouthGeo = this.trackGeo(new THREE.BoxGeometry(0.044, 0.011, 0.012));
    this.mouthMesh = this.makeMesh(mouthGeo, cfg.mouthMat, false, false);
    this.mouthPivot.add(this.mouthMesh);
  }

  // ===========================================================================
  // FRAME-RATE INDEPENDENT ORGANIC POSES, LOCOMOTION & CLOTH/HAIR SWAY
  // ===========================================================================
  public update(opts: LowPolyRigUpdateOpts): void {
    const dt = Math.min(0.05, Math.max(0.001, opts.dt));
    const t = opts.timeSec;
    const pose = opts.pose;
    const expr: LowPolyExpressionId = opts.expression ?? 'confident';
    const wind = opts.windStrength ?? 0.35;
    const talk = opts.talkPulse ?? 0;
    const eyeLookX = opts.eyeLookX ?? 0;

    if (typeof opts.flatShading === 'boolean') {
      this.setFlatShading(opts.flatShading);
    }

    const showProps = opts.showProps ?? (this.modelId === 'lowpoly_scholar');
    this.propsGroupLeft.visible = showProps;
    this.propsGroupRight.visible = showProps;

    if (typeof opts.facingYaw === 'number') {
      this.root.rotation.y = opts.facingYaw;
    }

    const damp = (cur: number, tgt: number, lambda = 12) =>
      THREE.MathUtils.damp(cur, tgt, lambda, dt);

    // Subtle organic breathing
    this.smoothBreath = Math.sin(t * 2.2);
    const breath = this.smoothBreath;

    // Target joint angles
    let hipY = this.baseHipY + breath * 0.008;
    let hipPosX = 0;
    let hipRotY = 0;
    let hipRotZ = 0;

    let torsoRotX = (opts.torsoLean ?? 0) + breath * 0.015;
    let torsoRotY = 0;
    let torsoRotZ = 0;

    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = opts.headTilt ?? 0;

    // Arms (upperX/Y/Z, lowerX/Z)
    let lArmX = 0.06, lArmY = 0, lArmZ = -0.14, lForeX = -0.18, lForeZ = 0;
    let rArmX = 0.06, rArmY = 0, rArmZ = 0.14, rForeX = -0.18, rForeZ = 0;

    // Legs (upperX/Z, lowerX, footX)
    let lLegX = 0, lLegZ = -0.03, lKneeX = 0.04, lFootX = -0.04;
    let rLegX = 0, rLegZ = 0.03, rKneeX = 0.04, rFootX = -0.04;

    const isScholar = this.modelId === 'lowpoly_scholar';
    const wPhase = opts.walkPhase ?? t * 4.6;

    switch (pose) {
      case 'hands_on_hips': {
        // Signature confident Spider-Verse Gwen hip-cock pose!
        hipPosX = 0.022;
        hipRotZ = -0.06;
        hipRotY = -0.12;
        torsoRotZ = 0.055;
        torsoRotY = 0.14;
        headRotY = -0.06 + Math.sin(t * 1.1) * 0.05;
        headRotZ = 0.07 + Math.sin(t * 0.9) * 0.025;
        headRotX = -0.03;

        lArmX = 0.08;
        lArmZ = -0.78;
        lArmY = -0.25;
        lForeX = -0.32;
        lForeZ = 1.28;

        rArmX = 0.08;
        rArmZ = 0.78;
        rArmY = 0.25;
        rForeX = -0.32;
        rForeZ = -1.28;

        lLegX = -0.06;
        lLegZ = -0.08;
        lKneeX = 0.14;
        lFootX = -0.08;

        rLegX = 0.04;
        rLegZ = 0.04;
        rKneeX = 0.03;
        rFootX = -0.07;
        break;
      }

      case 'scholar_present': {
        // Calm wise scholar stance holding emerald & crimson books + scrolls (matches turnaround!)
        hipRotY = 0.08;
        torsoRotX = 0.03 + breath * 0.015;
        headRotY = -0.06 + Math.sin(t * 0.8) * 0.06;
        headRotX = 0.02 + Math.sin(t * 1.3) * 0.02;

        // Right arm (+X) cradling books across chest/hip
        rArmX = -0.28;
        rArmZ = 0.24;
        rArmY = -0.12;
        rForeX = -1.25;
        rForeZ = -0.22;

        // Left arm (-X) holding twin scrolls relaxed at side
        lArmX = -0.10 + Math.sin(t * 1.4) * 0.04;
        lArmZ = -0.22;
        lForeX = -0.45 + Math.sin(t * 1.4) * 0.05;

        lLegZ = -0.04;
        rLegZ = 0.04;
        break;
      }

      case 'living_idle': {
        hipRotY = Math.sin(t * 0.85) * 0.06;
        torsoRotZ = Math.sin(t * 1.1) * 0.025;
        headRotY = Math.sin(t * 0.7) * 0.09;
        headRotX = Math.sin(t * 1.2) * 0.035;
        lArmX = 0.04 + Math.sin(t * 1.4) * 0.05;
        rArmX = 0.04 - Math.sin(t * 1.4) * 0.05;
        lArmZ = isScholar ? -0.22 : -0.14;
        rArmZ = isScholar ? 0.22 : 0.14;
        lForeX = isScholar ? -0.38 : -0.22;
        rForeX = isScholar && showProps ? -1.15 : -0.22;
        if (isScholar && showProps) {
          rArmX = -0.24;
          rForeZ = -0.22;
        }
        break;
      }

      case 'confident_walk': {
        const s = Math.sin(wPhase);
        const c = Math.cos(wPhase);
        const bob = Math.abs(c) * 0.042;
        hipY = this.baseHipY - 0.025 + bob;
        hipPosX = s * 0.024;
        hipRotY = -s * 0.14;
        hipRotZ = -s * 0.045;
        torsoRotX = 0.065;
        torsoRotY = s * 0.18;
        headRotY = -s * 0.06;
        headRotX = -0.04;

        // Legs stride cleanly with knee lift during swing phase
        lLegX = -s * 0.56;
        lKneeX = Math.max(0.05, c * 0.68 + 0.18);
        lFootX = -lLegX * 0.45 - lKneeX * 0.45;

        rLegX = s * 0.56;
        rKneeX = Math.max(0.05, -c * 0.68 + 0.18);
        rFootX = -rLegX * 0.45 - rKneeX * 0.45;

        // Opposite arm counter-swing
        lArmX = s * 0.52;
        lArmZ = isScholar ? -0.22 : -0.14;
        lForeX = -0.32 - Math.max(0, -s) * 0.35;

        if (isScholar && showProps) {
          rArmX = -0.26 - s * 0.12;
          rArmZ = 0.24;
          rForeX = -1.24;
          rForeZ = -0.2;
        } else {
          rArmX = -s * 0.52;
          rArmZ = isScholar ? 0.22 : 0.14;
          rForeX = -0.32 - Math.max(0, s) * 0.35;
        }
        break;
      }

      case 'fast_run': {
        const rp = (opts.walkPhase ?? t * 8.2) * 1.15;
        const s = Math.sin(rp);
        const c = Math.cos(rp);
        hipY = this.baseHipY - 0.055 + Math.abs(c) * 0.068;
        hipRotY = -s * 0.22;
        torsoRotX = 0.24;
        torsoRotY = s * 0.28;
        headRotX = -0.16;

        lLegX = -s * 0.92;
        lKneeX = Math.max(0.12, c * 1.15 + 0.36);
        lFootX = -0.22;

        rLegX = s * 0.92;
        rKneeX = Math.max(0.12, -c * 1.15 + 0.36);
        rFootX = -0.22;

        lArmX = s * 0.95;
        lArmZ = -0.22;
        lForeX = -1.25;

        rArmX = -s * 0.95;
        rArmZ = 0.22;
        rForeX = -1.25;
        break;
      }

      case 'talk_gesture': {
        const g = Math.sin(t * 3.8);
        const g2 = Math.cos(t * 2.5);
        hipRotY = g2 * 0.08;
        torsoRotY = g * 0.10;
        headRotY = -g * 0.08;
        headRotZ = g2 * 0.07;

        lArmX = -0.52 + g * 0.24;
        lArmZ = -0.38 - Math.abs(g) * 0.15;
        lForeX = -0.95 + g2 * 0.25;

        if (isScholar && showProps) {
          rArmX = -0.28;
          rArmZ = 0.24;
          rForeX = -1.22;
          rForeZ = -0.2;
        } else {
          rArmX = -0.46 - g * 0.22;
          rArmZ = 0.36 + Math.abs(g2) * 0.14;
          rForeX = -0.88 - g * 0.22;
        }
        break;
      }

      case 'wave_hi': {
        const w = Math.sin(t * 7.2);
        torsoRotZ = -0.06;
        headRotZ = -0.10;
        headRotY = 0.06;

        // Friendly wave with right arm (+X)
        rArmX = -0.25;
        rArmZ = 2.45 + w * 0.18;
        rForeX = -0.15;
        rForeZ = -0.45 + w * 0.38;

        // Left arm relaxed on hip
        lArmX = 0.06;
        lArmZ = -0.62;
        lForeX = -0.25;
        lForeZ = 1.05;
        break;
      }

      case 'arms_crossed': {
        torsoRotX = -0.04;
        headRotY = -0.08;
        headRotZ = 0.05;

        lArmX = -0.68;
        lArmY = 0.55;
        lArmZ = -0.28;
        lForeX = -1.28;
        lForeZ = 0.42;

        rArmX = -0.62;
        rArmY = -0.55;
        rArmZ = 0.28;
        rForeX = -1.28;
        rForeZ = -0.42;
        break;
      }

      case 'hero_ready': {
        // Low agile combat / spell-ready stance
        hipY = this.baseHipY - 0.10 + breath * 0.012;
        hipRotY = -0.26;
        torsoRotX = 0.18;
        torsoRotY = 0.22;
        headRotY = 0.06;
        headRotX = -0.14;

        lArmX = -0.95;
        lArmZ = -0.42;
        lForeX = -0.85;

        rArmX = -0.58;
        rArmZ = 0.56;
        rForeX = -1.05;

        lLegX = -0.42;
        lLegZ = -0.16;
        lKneeX = 0.64;
        lFootX = -0.22;

        rLegX = 0.26;
        rLegZ = 0.14;
        rKneeX = 0.44;
        rFootX = -0.48;
        break;
      }

      case 'shock_recoil': {
        const shiver = Math.sin(t * 24) * 0.018;
        hipY = this.baseHipY - 0.04;
        torsoRotX = -0.22;
        headRotX = -0.18;
        headRotZ = shiver * 2.5;

        lArmX = -1.15;
        lArmZ = -0.75 + shiver;
        lForeX = -1.1;

        rArmX = -1.15;
        rArmZ = 0.75 - shiver;
        rForeX = -1.1;

        lLegX = -0.18;
        lKneeX = 0.34;
        lFootX = -0.16;
        rLegX = -0.12;
        rKneeX = 0.28;
        rFootX = -0.16;
        break;
      }
    }

    // Apply damped transforms (smooth springy transitions!)
    this.smoothHipY = damp(this.smoothHipY, hipY, 13);
    this.hipPivot.position.set(
      damp(this.hipPivot.position.x, hipPosX, 11),
      this.smoothHipY,
      0,
    );
    this.hipPivot.rotation.set(
      0,
      damp(this.hipPivot.rotation.y, hipRotY, 12),
      damp(this.hipPivot.rotation.z, hipRotZ, 12),
    );

    this.torsoPivot.rotation.set(
      damp(this.torsoPivot.rotation.x, torsoRotX, 12),
      damp(this.torsoPivot.rotation.y, torsoRotY, 12),
      damp(this.torsoPivot.rotation.z, torsoRotZ, 12),
    );

    this.headPivot.rotation.set(
      damp(this.headPivot.rotation.x, headRotX, 13),
      damp(this.headPivot.rotation.y, headRotY, 13),
      damp(this.headPivot.rotation.z, headRotZ, 13),
    );

    // Arms
    this.leftArm.upper.rotation.set(
      damp(this.leftArm.upper.rotation.x, lArmX, 13),
      damp(this.leftArm.upper.rotation.y, lArmY, 13),
      damp(this.leftArm.upper.rotation.z, lArmZ, 13),
    );
    this.leftArm.lower.rotation.set(
      damp(this.leftArm.lower.rotation.x, lForeX, 14),
      0,
      damp(this.leftArm.lower.rotation.z, lForeZ, 14),
    );
    this.rightArm.upper.rotation.set(
      damp(this.rightArm.upper.rotation.x, rArmX, 13),
      damp(this.rightArm.upper.rotation.y, rArmY, 13),
      damp(this.rightArm.upper.rotation.z, rArmZ, 13),
    );
    this.rightArm.lower.rotation.set(
      damp(this.rightArm.lower.rotation.x, rForeX, 14),
      0,
      damp(this.rightArm.lower.rotation.z, rForeZ, 14),
    );

    // Legs
    this.leftLeg.upper.rotation.set(
      damp(this.leftLeg.upper.rotation.x, lLegX, 15),
      0,
      damp(this.leftLeg.upper.rotation.z, lLegZ, 13),
    );
    this.leftLeg.lower.rotation.x = damp(this.leftLeg.lower.rotation.x, lKneeX, 15);
    this.leftLeg.end.rotation.x = damp(this.leftLeg.end.rotation.x, lFootX, 15);

    this.rightLeg.upper.rotation.set(
      damp(this.rightLeg.upper.rotation.x, rLegX, 15),
      0,
      damp(this.rightLeg.upper.rotation.z, rLegZ, 13),
    );
    this.rightLeg.lower.rotation.x = damp(this.rightLeg.lower.rotation.x, rKneeX, 15);
    this.rightLeg.end.rotation.x = damp(this.rightLeg.end.rotation.x, rFootX, 15);

    // --- FACIAL EXPRESSIONS, BLINKING, EYE LOOK & TALKING ---
    const isBlink = opts.blink ?? ((t % 3.9) > 3.76);
    const eyeScaleY = isBlink
      ? 0.08
      : expr === 'shocked'
        ? 1.24
        : expr === 'happy'
          ? 0.78
          : 1.0;

    this.leftEyeGroup.scale.y = damp(this.leftEyeGroup.scale.y, eyeScaleY, 26);
    this.rightEyeGroup.scale.y = damp(this.rightEyeGroup.scale.y, eyeScaleY, 26);

    const lookOffset = THREE.MathUtils.clamp(eyeLookX, -1, 1) * 0.008;
    this.leftPupilGroup.position.x = damp(this.leftPupilGroup.position.x, lookOffset, 16);
    this.rightPupilGroup.position.x = damp(this.rightPupilGroup.position.x, lookOffset, 16);

    // Brow expression angles
    let lBrowZ = 0.06;
    let rBrowZ = -0.06;
    let browLift = 0;
    if (expr === 'focused') {
      lBrowZ = -0.22;
      rBrowZ = 0.22;
      browLift = -0.006;
    } else if (expr === 'shocked') {
      lBrowZ = 0.22;
      rBrowZ = -0.22;
      browLift = 0.016;
    } else if (expr === 'smirk') {
      lBrowZ = -0.08;
      rBrowZ = 0.16;
      browLift = 0.004;
    } else if (expr === 'happy') {
      lBrowZ = 0.14;
      rBrowZ = -0.14;
      browLift = 0.008;
    } else if (expr === 'thinking') {
      lBrowZ = 0.18;
      rBrowZ = 0.16;
      browLift = 0.005;
    }

    this.leftBrowPivot.rotation.z = damp(this.leftBrowPivot.rotation.z, lBrowZ, 16);
    this.rightBrowPivot.rotation.z = damp(this.rightBrowPivot.rotation.z, rBrowZ, 16);
    const baseBrowY = isScholar ? 0.062 : 0.056;
    this.leftBrowPivot.position.y = damp(this.leftBrowPivot.position.y, baseBrowY + browLift, 16);
    this.rightBrowPivot.position.y = damp(this.rightBrowPivot.position.y, baseBrowY + browLift, 16);

    // Mouth expression & talk pulse
    const talkOpen = pose === 'talk_gesture' ? (0.35 + Math.abs(Math.sin(t * 11.5)) * 0.85) : talk;
    let mouthScaleX = 1.0;
    let mouthScaleY = 0.85 + talkOpen * 1.45;
    let mouthRotZ = 0;
    if (expr === 'happy') {
      mouthScaleX = 1.32;
      mouthScaleY = 1.25 + talkOpen * 1.2;
    } else if (expr === 'shocked') {
      mouthScaleX = 0.65;
      mouthScaleY = 2.6;
    } else if (expr === 'smirk') {
      mouthScaleX = 1.08;
      mouthRotZ = 0.16;
    } else if (expr === 'focused') {
      mouthScaleX = 0.82;
      mouthScaleY = 0.72 + talkOpen * 1.0;
    }
    this.mouthMesh.scale.set(
      damp(this.mouthMesh.scale.x, mouthScaleX, 18),
      damp(this.mouthMesh.scale.y, mouthScaleY, 20),
      1,
    );
    this.mouthPivot.rotation.z = damp(this.mouthPivot.rotation.z, mouthRotZ, 16);

    // --- SECONDARY HAIR & BEARD WIND SWAY ---
    const motionEnergy = pose === 'fast_run' ? 2.1 : pose === 'confident_walk' ? 1.35 : 0.65;
    for (const node of this.swayNodes) {
      const wWave = Math.sin(t * (2.6 + wind * 2.4) + node.phase) * (0.28 + wind * 0.95) * motionEnergy;
      const wCross = Math.cos(t * (1.9 + wind * 1.8) + node.phase * 1.3) * (0.18 + wind * 0.55);
      node.pivot.rotation.x = node.baseRotX + wWave * node.amp;
      node.pivot.rotation.z = node.baseRotZ + wCross * node.amp;
    }

    // --- ARTICULATED SCHOLAR COAT PANELS (Dynamic flare with leg stride + wind!) ---
    if (this.coatPanels.length > 0) {
      const legL = this.leftLeg.upper.rotation.x;
      const legR = this.rightLeg.upper.rotation.x;
      const runBillow = pose === 'fast_run' ? 0.34 : pose === 'confident_walk' ? 0.15 : 0.04;
      for (const cp of this.coatPanels) {
        const flutter = Math.sin(t * (3.2 + wind * 2.2) + (cp.side.includes('L') ? 0 : 1.7)) * (0.04 + wind * 0.12);
        let flareX = runBillow + flutter;
        if (cp.side === 'frontL') {
          flareX = Math.max(0.02, -legL * 0.55) + runBillow * 0.4 + Math.abs(flutter) * 0.6;
        } else if (cp.side === 'frontR') {
          flareX = Math.max(0.02, -legR * 0.55) + runBillow * 0.4 + Math.abs(flutter) * 0.6;
        } else if (cp.side === 'backL') {
          flareX = Math.max(0.04, legL * 0.48) + runBillow + flutter;
        } else {
          flareX = Math.max(0.04, legR * 0.48) + runBillow + flutter;
        }
        cp.pivot.rotation.x = damp(cp.pivot.rotation.x, -flareX, 11);
      }
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
  }
}
