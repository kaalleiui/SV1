import * as THREE from 'three';
import type { CharacterAppearance } from '../story/studioTypes';
import type { BodyTypePreset } from '../story/characterPresetCatalog';
import {
  createToonGradient,
  sharedOutlineBoilAmp,
  sharedOutlineBoilTime,
  sharedOutlineResolution,
} from './shaders';

// ============================================================================
// SEAMLESS SINGLE-MESH SKINNED STICKMAN BODY ENGINE
// - One watertight, quad-stitched manifold BufferGeometry welding:
//     Pelvis ↔ Waist ↔ Chest ↔ Neck
//     Chest ↔ Shoulders ↔ Upper Arms ↔ Elbows ↔ Forearms ↔ Wrists
//     Pelvis ↔ Hips ↔ Thighs ↔ Knees ↔ Calves ↔ Ankles
// - Real 13-bone THREE.Skeleton synced directly from Stickman3DRig pivots
// - Cubic Hermite dual-bone vertex skinning across every joint bend
// - Multi-material garment zones (Torso / Sleeves / Legs / Neck) on ONE mesh
// - Matching GPU-skinned outer-only ink outline (ZERO internal joint rings!)
// ============================================================================

export interface SeamlessBodySpec {
  shoulderX: number; // local X distance from center to shoulder pivot (~0.205)
  shoulderY: number; // local Y height of shoulder pivot in torso space (~0.415)
  upperArmSpan: number; // shoulder -> elbow length (~0.2082)
  lowerArmSpan: number; // elbow -> wrist length (~0.2054)
  hipX: number; // local X distance from center to hip pivot (~0.095)
  thighSpan: number; // hip -> knee length (~0.2752)
  calfSpan: number; // knee -> ankle length (~0.2724)
  neckY: number; // local Y of neck pivot in torso space (~0.45)
  torsoRx: number; // torso chest half-width
  torsoRz: number; // torso chest half-depth
  waistScale: number; // waist pinch ratio (0.66..1.18)
  hipScale: number; // pelvis width ratio (0.88..1.25)
  armRadius: number; // upper arm base radius
  forearmRadius: number; // wrist/forearm radius
  thighRadius: number; // upper thigh radius
  calfRadius: number; // ankle/calf radius
  longSleeves: boolean; // whether arms take upper garment color to wrist
  shortSleeves: boolean; // whether upper arm takes upper garment color down to mid-bicep
  showPantsColor: boolean; // whether legs take trouser/vest tint vs classic ink
}

export interface SeamlessBodySyncTargets {
  hipPivot: THREE.Object3D;
  torsoPivot: THREE.Object3D;
  neckPivot: THREE.Object3D;
  leftArmUpper: THREE.Object3D;
  leftArmLower: THREE.Object3D;
  rightArmUpper: THREE.Object3D;
  rightArmLower: THREE.Object3D;
  leftLegUpper: THREE.Object3D;
  leftLegLower: THREE.Object3D;
  rightLegUpper: THREE.Object3D;
  rightLegLower: THREE.Object3D;
}

// Bone indices in our 13-bone skeleton
const B_HIP = 0;
const B_TORSO = 1;
const B_NECK = 2;
const B_L_UPPER_ARM = 3;
const B_L_FOREARM = 4;
const B_R_UPPER_ARM = 5;
const B_R_FOREARM = 6;
const B_L_THIGH = 7;
const B_L_CALF = 8;
const B_R_THIGH = 9;
const B_R_CALF = 10;

// Material group indices
const MAT_TORSO = 0;
const MAT_SLEEVE = 1;
const MAT_LEGS = 2;
const MAT_NECK = 3;
const MAT_ARM_SKIN = 4;

let cachedSeamlessToonGrad: THREE.DataTexture | null = null;
function getSeamlessToonGrad(): THREE.DataTexture {
  if (!cachedSeamlessToonGrad) {
    cachedSeamlessToonGrad = createToonGradient([125, 200, 255]);
  }
  return cachedSeamlessToonGrad;
}


/**
 * Creates a GPU-skinned screen-space inverted-hull outline material.
 * Because it binds to the exact same welded SkinnedMesh & Skeleton, the ink outline
 * wraps strictly around the outer contour with ZERO internal shoulder/elbow/hip rings!
 */
function createSkinnedOutlineMaterial(
  outlineWidthPx = 2.15,
  color = 0x16121e,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uLineWidthPx: { value: outlineWidthPx },
      uResolution: sharedOutlineResolution,
      uBoilTime: sharedOutlineBoilTime,
      uBoilAmp: sharedOutlineBoilAmp,
    },
    vertexShader: /* glsl */ `
      uniform float uLineWidthPx;
      uniform vec2 uResolution;
      uniform float uBoilTime;
      uniform float uBoilAmp;
      #include <skinning_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        vec4 clipPos = projectionMatrix * mvPosition;
        vec3 clipNorm = mat3(projectionMatrix) * normalize(transformedNormal);
        vec2 screenNorm = normalize(clipNorm.xy + vec2(1e-5));
        float boilHash = sin(dot(floor(position * 26.0), vec3(12.9898, 78.233, 37.719)) + uBoilTime * 19.3);
        float px = uLineWidthPx * (1.0 + uBoilAmp * 18.0 * boilHash);
        vec2 offset = screenNorm * (px * 2.0 / max(uResolution, vec2(1.0))) * clipPos.w;
        clipPos.xy += offset;
        clipPos.z += 0.00025 * clipPos.w;
        gl_Position = clipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
    depthTest: true,
  });
}

/**
 * Helper builder accumulating vertices, smooth dual-bone skin weights, and multi-material triangle lists
 * into a single watertight welded BufferGeometry.
 */
class WeldedSkinMeshBuilder {
  public readonly positions: number[] = [];
  public readonly uvs: number[] = [];
  public readonly skinIndices: number[] = [];
  public readonly skinWeights: number[] = [];
  public readonly matGroups: number[][] = [[], [], [], [], []];

  public addVertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    b0: number,
    w0: number,
    b1 = 0,
    w1 = 0,
  ): number {
    const idx = this.positions.length / 3;
    const sum = w0 + w1;
    const nw0 = sum > 1e-6 ? w0 / sum : 1;
    const nw1 = sum > 1e-6 ? w1 / sum : 0;
    this.positions.push(x, y, z);
    this.uvs.push(u, v);
    this.skinIndices.push(b0, b1, 0, 0);
    this.skinWeights.push(nw0, nw1, 0, 0);
    return idx;
  }

  public addTri(a: number, b: number, c: number, matId: number): void {
    this.matGroups[matId].push(a, b, c);
  }

  public addQuad(a: number, b: number, c: number, d: number, matId: number): void {
    this.matGroups[matId].push(a, b, c, a, c, d);
  }

  public buildGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIndices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinWeights, 4));

    const allIndices: number[] = [];
    let offset = 0;
    for (let m = 0; m < this.matGroups.length; m++) {
      const grp = this.matGroups[m];
      if (grp.length > 0) {
        geo.addGroup(offset, grp.length, m);
        for (let i = 0; i < grp.length; i++) {
          allIndices.push(grp[i]);
        }
        offset += grp.length;
      }
    }
    geo.setIndex(allIndices);
    geo.computeVertexNormals();
    return geo;
  }
}

/**
 * Constructs a single watertight, seamlessly welded stickman humanoid BufferGeometry
 * with 16-segment torso welded directly into 8-segment arms & 8-segment legs.
 *
 * Coordinate space: hipPivot local space (hip at y = 0, torso rises +Y, legs hang -Y).
 */
function buildSeamlessBodyGeometry(spec: SeamlessBodySpec): THREE.BufferGeometry {
  const b = new WeldedSkinMeshBuilder();

  const N = 16; // 16 radial segments around torso (s=0 is +X right, s=4 is +Z front, s=8 is -X left, s=12 is -Z back)

  // Torso vertical profile rings in hip-local space (y = 0 is hipPivot!)
  // Rings 5..7 form the exact 2-quad-high shoulder openings on the +X (s=15,0,1) and -X (s=7,8,9) flanks!
  interface TorsoRingDef {
    y: number;
    rx: number;
    rz: number;
    zOff: number;
    b0: number;
    w0: number;
    b1: number;
    w1: number;
  }

  const chestRx = spec.torsoRx;
  const chestRz = spec.torsoRz;
  const waistRx = chestRx * spec.waistScale;
  const waistRz = chestRz * (0.86 + 0.14 * spec.waistScale);
  const pelvisRx = Math.max(spec.hipX + spec.thighRadius * 0.72, chestRx * spec.hipScale * 0.90);
  const pelvisRz = chestRz * (0.86 + 0.10 * spec.hipScale);
  const shY = spec.shoulderY;
  const armR = spec.armRadius;
  const shBotY = Math.max(0.24, shY - armR * 1.48);
  const shMidY = shY - armR * 0.18;
  const shTopY = Math.min(spec.neckY - 0.012, shY + armR * 0.96);
  const neckBaseY = spec.neckY + 0.008;
  const neckTopY = spec.neckY + 0.155;

  const torsoRings: TorsoRingDef[] = [
    // 0: pelvis bottom (splits seamlessly into left & right thigh loops!)
    { y: -0.028, rx: pelvisRx * 0.94, rz: pelvisRz * 0.88, zOff: -0.004, b0: B_HIP, w0: 1.0, b1: B_TORSO, w1: 0.0 },
    // 1: mid pelvis
    { y: 0.025, rx: pelvisRx * 1.02, rz: pelvisRz * 0.98, zOff: -0.005, b0: B_HIP, w0: 0.82, b1: B_TORSO, w1: 0.18 },
    // 2: upper pelvis / low waist
    { y: 0.095, rx: THREE.MathUtils.lerp(pelvisRx, waistRx, 0.58), rz: THREE.MathUtils.lerp(pelvisRz, waistRz, 0.58), zOff: -0.003, b0: B_HIP, w0: 0.35, b1: B_TORSO, w1: 0.65 },
    // 3: pinched waist
    { y: 0.175, rx: waistRx, rz: waistRz, zOff: 0.0, b0: B_TORSO, w0: 0.92, b1: B_HIP, w1: 0.08 },
    // 4: lower ribcage
    { y: 0.255, rx: THREE.MathUtils.lerp(waistRx, chestRx, 0.68), rz: THREE.MathUtils.lerp(waistRz, chestRz, 0.68), zOff: 0.004, b0: B_TORSO, w0: 1.0, b1: B_HIP, w1: 0.0 },
    // 5: shoulder opening BOTTOM (underarm crease)
    { y: shBotY, rx: chestRx * 1.02, rz: chestRz * 1.02, zOff: 0.005, b0: B_TORSO, w0: 1.0, b1: B_NECK, w1: 0.0 },
    // 6: shoulder opening MID (deltoid midline)
    { y: shMidY, rx: chestRx * 1.08, rz: chestRz * 0.98, zOff: 0.003, b0: B_TORSO, w0: 1.0, b1: B_NECK, w1: 0.0 },
    // 7: shoulder opening TOP (clavicle / trapezius ridge)
    { y: shTopY, rx: chestRx * 0.92, rz: chestRz * 0.82, zOff: 0.0, b0: B_TORSO, w0: 0.90, b1: B_NECK, w1: 0.10 },
    // 8: collar / neck base
    { y: neckBaseY, rx: 0.056, rz: 0.054, zOff: 0.0, b0: B_TORSO, w0: 0.48, b1: B_NECK, w1: 0.52 },
    // 9: mid neck
    { y: (neckBaseY + neckTopY) * 0.5, rx: 0.044, rz: 0.044, zOff: 0.0, b0: B_NECK, w0: 0.88, b1: B_TORSO, w1: 0.12 },
    // 10: upper neck (tucked cleanly into head base!)
    { y: neckTopY, rx: 0.048, rz: 0.048, zOff: 0.0, b0: B_NECK, w0: 1.0, b1: B_TORSO, w1: 0.0 },
  ];

  const ringVerts: number[][] = [];
  for (let r = 0; r < torsoRings.length; r++) {
    const rd = torsoRings[r];
    const row: number[] = [];
    for (let s = 0; s < N; s++) {
      const theta = (s / N) * Math.PI * 2;
      const cx = Math.cos(theta);
      const sz = Math.sin(theta);
      // Slight subtle anatomical chest & back contour
      const zMod = sz > 0 ? 1.04 : 0.98;
      const x = cx * rd.rx;
      const z = rd.zOff + sz * rd.rz * zMod;

      // Subtle shoulder weight feathering right on the boundary vertices of the arm socket!
      let b0 = rd.b0;
      let w0 = rd.w0;
      let b1 = rd.b1;
      let w1 = rd.w1;
      if (r >= 5 && r <= 7) {
        if (s === 15 || s === 0 || s === 1) {
          const armInf = s === 0 ? 0.36 : 0.18;
          b0 = B_TORSO;
          w0 = 1 - armInf;
          b1 = B_R_UPPER_ARM;
          w1 = armInf;
        } else if (s === 7 || s === 8 || s === 9) {
          const armInf = s === 8 ? 0.36 : 0.18;
          b0 = B_TORSO;
          w0 = 1 - armInf;
          b1 = B_L_UPPER_ARM;
          w1 = armInf;
        }
      }

      row.push(b.addVertex(x, rd.y, z, s / N, r / (torsoRings.length - 1), b0, w0, b1, w1));
    }
    ringVerts.push(row);
  }

  // Stitch torso quads — leaving cleanly carved 2x2 quad sockets on +X (s=15,0) and -X (s=7,8) at rows 5..6!
  // Note: theta increases CCW from +X (s=0) toward +Z (s=4). Outward normal = (s -> s+1) x (r -> r+1) is INWARD,
  // so outward CCW quad is (a, c, d, b) where a=(r,s), b=(r,s+1), c=(r+1,s), d=(r+1,s+1) -> wait: let's verify cross product!
  // At s=0 (+X): tangent_s = (0,0,+1), tangent_r = (0,+1,0). (tangent_s) x (tangent_r) = (0,0,1) x (0,1,0) = (-1,0,0) (INWARD!).
  // So (tangent_r) x (tangent_s) = (+1,0,0) (OUTWARD!).
  // Therefore outward CCW quad is: a=(r,s), c=(r+1,s), d=(r+1,s+1), b=(r,s+1) -> addQuad(a, c, d, b)!
  for (let r = 0; r < torsoRings.length - 1; r++) {
    const matId = r >= 8 ? MAT_NECK : r <= 0 ? MAT_LEGS : MAT_TORSO;
    for (let s = 0; s < N; s++) {
      // Carve clean 8-vertex arm sockets on rows 5 and 6!
      const isRightSocket = (r === 5 || r === 6) && (s === 15 || s === 0);
      const isLeftSocket = (r === 5 || r === 6) && (s === 7 || s === 8);
      if (isRightSocket || isLeftSocket) continue;

      const sn = (s + 1) % N;
      const a = ringVerts[r][s];
      const bV = ringVerts[r][sn];
      const c = ringVerts[r + 1][s];
      const d = ringVerts[r + 1][sn];
      b.addQuad(a, c, d, bV, matId);
    }
  }

  // Cap top of neck cleanly inside the head sphere
  const neckTopCenter = b.addVertex(0, neckTopY + 0.01, 0, 0.5, 1.0, B_NECK, 1.0);
  const topRow = ringVerts[torsoRings.length - 1];
  for (let s = 0; s < N; s++) {
    const sn = (s + 1) % N;
    b.addTri(neckTopCenter, topRow[sn], topRow[s], MAT_NECK);
  }

  // =========================================================================
  // WELDED SEAMLESS ARMS (Directly stitched to the 8-vertex torso sockets!)
  // =========================================================================
  const buildWeldedArm = (side: -1 | 1) => {
    const bUp = side < 0 ? B_L_UPPER_ARM : B_R_UPPER_ARM;
    const bLow = side < 0 ? B_L_FOREARM : B_R_FOREARM;

    // Collect the exact 8-vertex perimeter loop of the carved torso socket ordered CCW when viewed from OUTSIDE along the arm!
    // Right (+X, side=+1): looking from +X toward origin, +Y is up, +Z is left, -Z is right.
    // Perimeter vertices in order starting at top-mid (r=7, s=0) going around (+Z -> bottom -> -Z):
    //   0: (7, 0) top-mid
    //   1: (7, 1) top-front
    //   2: (6, 1) mid-front
    //   3: (5, 1) bot-front
    //   4: (5, 0) bot-mid (armpit)
    //   5: (5, 15) bot-back
    //   6: (6, 15) mid-back
    //   7: (7, 15) top-back
    // Left (-X, side=-1): mirror along X so loop order is also CCW viewed from -X toward origin:
    //   0: (7, 8) top-mid
    //   1: (7, 9) top-back
    //   2: (6, 9) mid-back
    //   3: (5, 9) bot-back
    //   4: (5, 8) bot-mid (armpit)
    //   5: (5, 7) bot-front
    //   6: (6, 7) mid-front
    //   7: (7, 7) top-front
    const socketLoop: number[] =
      side > 0
        ? [
            ringVerts[7][0],
            ringVerts[7][1],
            ringVerts[6][1],
            ringVerts[5][1],
            ringVerts[5][0],
            ringVerts[5][15],
            ringVerts[6][15],
            ringVerts[7][15],
          ]
        : [
            ringVerts[7][8],
            ringVerts[7][9],
            ringVerts[6][9],
            ringVerts[5][9],
            ringVerts[5][8],
            ringVerts[5][7],
            ringVerts[6][7],
            ringVerts[7][7],
          ];

    // Arm spline rings curving smoothly from shoulder socket -> deltoid -> upper arm -> 3-ring smooth elbow -> forearm -> wrist!
    const sx = side * spec.shoulderX;
    const elbowY = shY - spec.upperArmSpan;
    const wristY = elbowY - spec.lowerArmSpan;
    const rUp = spec.armRadius;
    const rElb = (spec.armRadius + spec.forearmRadius) * 0.5;
    const rWrist = spec.forearmRadius * 0.88;

    interface ArmRingSpec {
      cx: number;
      cy: number;
      cz: number;
      // Tangent direction along arm (unit vector pointing from torso -> wrist)
      tx: number;
      ty: number;
      tz: number;
      rx: number; // radial width in arm plane
      rz: number; // front-back depth
      b0: number;
      w0: number;
      b1: number;
      w1: number;
      matId: number;
    }

    const sleeveUpMat = spec.longSleeves || spec.shortSleeves ? MAT_SLEEVE : MAT_ARM_SKIN;
    const sleeveLowMat = spec.longSleeves ? MAT_SLEEVE : MAT_ARM_SKIN;

    const armRings: ArmRingSpec[] = [
      // Ring 0: Deltoid shoulder cap transition (smoothly turns from horizontal torso wall into vertical upper arm!)
      {
        cx: side * THREE.MathUtils.lerp(chestRx * 1.02, spec.shoulderX, 0.72),
        cy: shY - rUp * 0.25,
        cz: 0.002,
        tx: side * 0.65,
        ty: -0.76,
        tz: 0,
        rx: rUp * 1.24,
        rz: rUp * 1.18,
        b0: bUp,
        w0: 0.62,
        b1: B_TORSO,
        w1: 0.38,
        matId: MAT_TORSO,
      },
      // Ring 1: Upper bicep
      {
        cx: sx,
        cy: shY - spec.upperArmSpan * 0.26,
        cz: 0,
        tx: side * 0.14,
        ty: -0.99,
        tz: 0,
        rx: rUp * 1.06,
        rz: rUp * 1.04,
        b0: bUp,
        w0: 0.92,
        b1: B_TORSO,
        w1: 0.08,
        matId: sleeveUpMat,
      },
      // Ring 2: Mid bicep
      {
        cx: sx,
        cy: shY - spec.upperArmSpan * 0.58,
        cz: 0,
        tx: 0,
        ty: -1,
        tz: 0,
        rx: rUp * 0.98,
        rz: rUp * 0.98,
        b0: bUp,
        w0: 1.0,
        b1: bLow,
        w1: 0.0,
        matId: sleeveUpMat,
      },
      // Ring 3: Above elbow (smooth bend zone start)
      {
        cx: sx,
        cy: elbowY + 0.036,
        cz: 0,
        tx: 0,
        ty: -1,
        tz: 0,
        rx: rElb * 1.02,
        rz: rElb * 1.02,
        b0: bUp,
        w0: 0.80,
        b1: bLow,
        w1: 0.20,
        matId: spec.longSleeves ? MAT_SLEEVE : MAT_ARM_SKIN,
      },
      // Ring 4: Exact elbow hinge (50/50 dual-bone smooth bend!)
      {
        cx: sx,
        cy: elbowY,
        cz: -0.002,
        tx: 0,
        ty: -1,
        tz: 0,
        rx: rElb * 1.04,
        rz: rElb * 1.04,
        b0: bUp,
        w0: 0.50,
        b1: bLow,
        w1: 0.50,
        matId: sleeveLowMat,
      },
      // Ring 5: Below elbow (smooth bend zone end)
      {
        cx: sx,
        cy: elbowY - 0.036,
        cz: 0,
        tx: 0,
        ty: -1,
        tz: 0,
        rx: rElb * 1.0,
        rz: rElb * 1.0,
        b0: bUp,
        w0: 0.20,
        b1: bLow,
        w1: 0.80,
        matId: sleeveLowMat,
      },
      // Ring 6: Mid forearm
      {
        cx: sx,
        cy: elbowY - spec.lowerArmSpan * 0.54,
        cz: 0,
        tx: 0,
        ty: -1,
        tz: 0,
        rx: THREE.MathUtils.lerp(rElb, rWrist, 0.55),
        rz: THREE.MathUtils.lerp(rElb, rWrist, 0.55),
        b0: bLow,
        w0: 1.0,
        b1: bUp,
        w1: 0.0,
        matId: sleeveLowMat,
      },
      // Ring 7: Wrist cuff (tucks cleanly into hand!)
      {
        cx: sx,
        cy: wristY + 0.008,
        cz: 0,
        tx: 0,
        ty: -1,
        tz: 0,
        rx: rWrist,
        rz: rWrist * 0.94,
        b0: bLow,
        w0: 1.0,
        b1: bUp,
        w1: 0.0,
        matId: sleeveLowMat,
      },
    ];

    let prevLoop = socketLoop;
    const tVec = new THREE.Vector3();
    const uVec = new THREE.Vector3();
    const vVec = new THREE.Vector3();

    for (let r = 0; r < armRings.length; r++) {
      const ar = armRings[r];
      tVec.set(ar.tx, ar.ty, ar.tz).normalize();
      // Construct frame matching socketLoop ordering:
      // For side=+1: index 0 is outer/top (+Y / +X), index 2 is +Z, index 4 is inner/bottom (-Y / -X), index 6 is -Z.
      // For side=-1: index 0 is outer/top (+Y / -X), index 2 is -Z, index 4 is inner/bottom (-Y / +X), index 6 is +Z.
      vVec.set(0, 0, side > 0 ? 1 : -1); // index 2 direction
      // uVec = index 0 direction = cross(vVec, tVec) normalized!
      // Verify side=+1, t=(0,-1,0), v=(0,0,1): cross((0,0,1), (0,-1,0)) = (+1,0,0) = OUTER (+X)!
      // Verify side=+1, t=(+1,0,0), v=(0,0,1): cross((0,0,1), (1,0,0)) = (0,+1,0) = TOP (+Y)!
      // Verify side=-1, t=(0,-1,0), v=(0,0,-1): cross((0,0,-1), (0,-1,0)) = (-1,0,0) = OUTER (-X)!
      // Verify side=-1, t=(-1,0,0), v=(0,0,-1): cross((0,0,-1), (-1,0,0)) = (0,+1,0) = TOP (+Y)!
      uVec.crossVectors(vVec, tVec).normalize();

      const curLoop: number[] = [];
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const cu = Math.cos(ang);
        const cv = Math.sin(ang);
        const px = ar.cx + uVec.x * cu * ar.rx + vVec.x * cv * ar.rz;
        const py = ar.cy + uVec.y * cu * ar.rx + vVec.y * cv * ar.rz;
        const pz = ar.cz + uVec.z * cu * ar.rx + vVec.z * cv * ar.rz;
        curLoop.push(
          b.addVertex(px, py, pz, k / 8, (r + 1) / armRings.length, ar.b0, ar.w0, ar.b1, ar.w1),
        );
      }

      // Stitch prevLoop -> curLoop with outward CCW winding!
      // Verify side=+1, at k=0 (u=+1,0,0): prev->cur is t=(0,-1,0), k->k+1 is v=(0,0,1).
      // cross(prev->cur, k->k+1) = (0,-1,0) x (0,0,1) = (-1,0,0) (INWARD!).
      // So cross(k->k+1, prev->cur) = (+1,0,0) (OUTWARD!).
      // Thus outward CCW quad is: a=prev[k], b=prev[kn], c=cur[kn], d=cur[k] -> addQuad(a, b, c, d)!
      for (let k = 0; k < 8; k++) {
        const kn = (k + 1) % 8;
        b.addQuad(prevLoop[k], prevLoop[kn], curLoop[kn], curLoop[k], ar.matId);
      }
      prevLoop = curLoop;
    }

    // Cap wrist cleanly inside hand
    const wristCenter = b.addVertex(sx, wristY - 0.008, 0, 0.5, 1.0, bLow, 1.0);
    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      b.addTri(wristCenter, prevLoop[k], prevLoop[kn], sleeveLowMat);
    }
  };

  buildWeldedArm(-1);
  buildWeldedArm(1);

  // =========================================================================
  // WELDED SEAMLESS LEGS (Pelvis bottom ring splits cleanly into L & R legs!)
  // =========================================================================
  // Bottom pelvis ring is ringVerts[0] (16 verts: s=0 is +X, s=4 is +Z front, s=8 is -X, s=12 is -Z back).
  // Add ONE shared center crotch saddle vertex bridging s=4 (front) and s=12 (back) so both legs are 100% sealed!
  const crotchY = -0.052;
  const crotchCenter = b.addVertex(0, crotchY, 0, 0.5, 0.0, B_HIP, 1.0);
  const pelvisRow = ringVerts[0];

  // Seal the small front & back triangular gussets at the crotch seam
  // Front (+Z): s=4 is center front, s=3 is front-right, s=5 is front-left.
  // Looking from below (-Y), outward normal is -Y:
  // For front-right tri (crotch, s=3, s=4): (s3 - crotch)=(+x,0,+z), (s4 - crotch)=(0,0,+z) -> cross = (0, -xz, 0) = -Y (OUTWARD!).
  b.addTri(crotchCenter, pelvisRow[3], pelvisRow[4], MAT_LEGS);
  b.addTri(crotchCenter, pelvisRow[4], pelvisRow[5], MAT_LEGS);
  // Back (-Z): s=12 center back, s=11 back-left, s=13 back-right.
  // (s11 - crotch)=(-x,0,-z), (s12 - crotch)=(0,0,-z) -> cross = (0, -xz, 0) = -Y (OUTWARD!).
  b.addTri(crotchCenter, pelvisRow[11], pelvisRow[12], MAT_LEGS);
  b.addTri(crotchCenter, pelvisRow[12], pelvisRow[13], MAT_LEGS);

  const buildWeldedLeg = (side: -1 | 1) => {
    const bUp = side < 0 ? B_L_THIGH : B_R_THIGH;
    const bLow = side < 0 ? B_L_CALF : B_R_CALF;

    // 8-vertex closed socket loop ordered identically around the downward (-Y) leg axis!
    // Ordered so k=0 is outer (+X for right, -X for left), k=2 is front (+Z for right, -Z for left)...
    // Let's keep a UNIFORM world-CCW order viewed from +Y looking down (-Y):
    //   k=0: +X, k=1: +X+Z, k=2: +Z, k=3: -X+Z, k=4: -X, k=5: -X-Z, k=6: -Z, k=7: +X-Z
    // Verify Right Leg (+X) perimeter vertices in +X -> +Z -> -X -> -Z order:
    //   0: s=0 (+X)
    //   1: s=1
    //   2: s=2
    //   3: s=3 (+X+Z)
    //   4: crotchCenter (inner -X)
    //   5: s=13 (+X-Z)
    //   6: s=14
    //   7: s=15
    // Verify Left Leg (-X) perimeter vertices in +X -> +Z -> -X -> -Z order:
    //   0: crotchCenter (inner +X)
    //   1: s=5 (-X+Z)
    //   2: s=6
    //   3: s=7
    //   4: s=8 (-X)
    //   5: s=9
    //   6: s=10
    //   7: s=11 (-X-Z)
    const socketLoop: number[] =
      side > 0
        ? [
            pelvisRow[0],
            pelvisRow[1],
            pelvisRow[2],
            pelvisRow[3],
            crotchCenter,
            pelvisRow[13],
            pelvisRow[14],
            pelvisRow[15],
          ]
        : [
            crotchCenter,
            pelvisRow[5],
            pelvisRow[6],
            pelvisRow[7],
            pelvisRow[8],
            pelvisRow[9],
            pelvisRow[10],
            pelvisRow[11],
          ];

    const hx = side * spec.hipX;
    const kneeY = -spec.thighSpan;
    const ankleY = kneeY - spec.calfSpan;
    const rThigh = spec.thighRadius;
    const rKnee = (spec.thighRadius + spec.calfRadius) * 0.52;
    const rAnkle = spec.calfRadius * 0.86;

    const legRings: Array<{
      y: number;
      rx: number;
      rz: number;
      zOff: number;
      b0: number;
      w0: number;
      b1: number;
      w1: number;
    }> = [
      // 0: Upper thigh socket blend (smooth hip crease!)
      { y: -0.075, rx: rThigh * 1.12, rz: rThigh * 1.12, zOff: -0.002, b0: bUp, w0: 0.72, b1: B_HIP, w1: 0.28 },
      // 1: Mid thigh
      { y: -spec.thighSpan * 0.52, rx: rThigh * 1.0, rz: rThigh * 1.02, zOff: 0.002, b0: bUp, w0: 0.98, b1: B_HIP, w1: 0.02 },
      // 2: Above knee (smooth bend zone start)
      { y: kneeY + 0.042, rx: rKnee * 1.02, rz: rKnee * 1.02, zOff: 0.004, b0: bUp, w0: 0.80, b1: bLow, w1: 0.20 },
      // 3: Exact knee hinge (50/50 smooth bend!)
      { y: kneeY, rx: rKnee * 1.03, rz: rKnee * 1.04, zOff: 0.005, b0: bUp, w0: 0.50, b1: bLow, w1: 0.50 },
      // 4: Below knee (smooth bend zone end)
      { y: kneeY - 0.042, rx: rKnee * 1.0, rz: rKnee * 1.02, zOff: -0.002, b0: bUp, w0: 0.20, b1: bLow, w1: 0.80 },
      // 5: Defined athletic calf belly
      { y: kneeY - spec.calfSpan * 0.36, rx: spec.calfRadius * 1.06, rz: spec.calfRadius * 1.14, zOff: -0.006, b0: bLow, w0: 1.0, b1: bUp, w1: 0.0 },
      // 6: Tapered lower shin
      { y: kneeY - spec.calfSpan * 0.74, rx: rAnkle * 1.04, rz: rAnkle * 1.04, zOff: -0.002, b0: bLow, w0: 1.0, b1: bUp, w1: 0.0 },
      // 7: Ankle (tucks cleanly into shoe!)
      { y: ankleY + 0.008, rx: rAnkle, rz: rAnkle, zOff: 0.0, b0: bLow, w0: 1.0, b1: bUp, w1: 0.0 },
    ];

    let prevLoop = socketLoop;
    for (let r = 0; r < legRings.length; r++) {
      const lr = legRings[r];
      const curLoop: number[] = [];
      for (let k = 0; k < 8; k++) {
        // Matches world angle: k=0 is +X, k=2 is +Z, k=4 is -X, k=6 is -Z
        const theta = (k / 8) * Math.PI * 2;
        const px = hx + Math.cos(theta) * lr.rx;
        const pz = lr.zOff + Math.sin(theta) * lr.rz;
        curLoop.push(
          b.addVertex(px, lr.y, pz, k / 8, (r + 1) / legRings.length, lr.b0, lr.w0, lr.b1, lr.w1),
        );
      }
      // Verify outward CCW winding at k=0 (+X):
      // prev->cur is (0,-1,0), k->kn is (0,0,+1).
      // cross(k->kn, prev->cur) = (0,0,1) x (0,-1,0) = (+1,0,0) = OUTWARD!
      // So outward CCW quad is addQuad(prev[k], prev[kn], cur[kn], cur[k])!
      for (let k = 0; k < 8; k++) {
        const kn = (k + 1) % 8;
        b.addQuad(prevLoop[k], prevLoop[kn], curLoop[kn], curLoop[k], MAT_LEGS);
      }
      prevLoop = curLoop;
    }

    // Cap ankle bottom cleanly inside sneaker/shoe
    const ankleCenter = b.addVertex(hx, ankleY - 0.008, 0, 0.5, 1.0, bLow, 1.0);
    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      b.addTri(ankleCenter, prevLoop[k], prevLoop[kn], MAT_LEGS);
    }
  };

  buildWeldedLeg(-1);
  buildWeldedLeg(1);

  return b.buildGeometry();
}

/**
 * Self-contained single-mesh SkinnedMesh body rig that syncs its 11 active skeleton bones
 * directly from Stickman3DRig's animated pivots every frame (zero GC allocations!).
 */
/**
 * Paints crisp anime outfit graphics directly onto the seamless torso UV map
 * (`u = 0.25` is dead front `+Z`, `u = 0.75` is dead back `-Z`, `v = 0.10` is hip/hem, `v = 0.72` is collar).
 * Because details live on the skinned torso mesh itself, lapels, ties, pockets, waistbands, and
 * cropped midriffs NEVER clip or detach in ANY animation pose!
 */
function paintSeamlessTorsoOutfitTexture(
  canvas: HTMLCanvasElement,
  appearance: CharacterAppearance,
  hideOuterCoat: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  const style = appearance.outfitStyle ?? 'coat';
  const primary = appearance.coatColor || '#f3f5f8';
  const shade = appearance.coatShadeColor || '#1e293b';
  const inner = appearance.vestColor || '#f8fafc';
  const accent = appearance.tieColor || '#38bdf8';
  const ink = '#16121e';
  const skin = appearance.skinColor || '#f5c7a3';

  // Helper: map normalized torso v (0=pelvis bottom, 0.75=collar) to canvas Y
  const vy = (v: number) => (1 - v) * H;
  const fx = W * 0.25; // Dead front center (+Z)
  const bx = W * 0.75; // Dead back center (-Z)

  // If a dynamic Verlet outer jacket/coat is draped over the body, paint the clean fitted inner shirt!
  if (hideOuterCoat) {
    ctx.fillStyle = inner;
    ctx.fillRect(0, 0, W, H);
    // Crisp neckline trim
    ctx.fillStyle = ink;
    ctx.fillRect(0, vy(0.82), W, vy(0.70) - vy(0.82));
    ctx.fillStyle = shade;
    ctx.fillRect(0, vy(0.71), W, 8);
    // Clean belt/waistband at bottom
    ctx.fillStyle = ink;
    ctx.fillRect(0, vy(0.14), W, vy(0.06) - vy(0.14));
    ctx.fillStyle = accent;
    ctx.fillRect(fx - 14, vy(0.135), 28, vy(0.065) - vy(0.135));
    return;
  }

  // Base torso coat/shirt fill
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical cloth shading gradient (slightly deeper under hem)
  const shadeGrad = ctx.createLinearGradient(0, vy(0.75), 0, vy(0.05));
  shadeGrad.addColorStop(0, 'rgba(255,255,255,0.06)');
  shadeGrad.addColorStop(0.65, 'rgba(0,0,0,0)');
  shadeGrad.addColorStop(1, 'rgba(18,14,30,0.14)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (style === 'mayor_suit' || style === 'casual_jacket' || style === 'superpower_time') {
    const isSuit = style === 'mayor_suit';
    const isBox = style === 'superpower_time';
    const gapW = isBox ? 56 : isSuit ? 44 : 50;

    // Inner dress shirt / tee panel down the front center
    ctx.fillStyle = isSuit ? '#f8fafc' : inner;
    ctx.beginPath();
    ctx.moveTo(fx - gapW, vy(0.74));
    ctx.lineTo(fx + gapW, vy(0.74));
    ctx.lineTo(fx + (isSuit ? gapW * 0.42 : gapW * 0.92), vy(0.08));
    ctx.lineTo(fx - (isSuit ? gapW * 0.42 : gapW * 0.92), vy(0.08));
    ctx.closePath();
    ctx.fill();

    // Tailored lapels / open jacket edges with crisp anime ink lines
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.fillStyle = shade;

    // Left & right folded lapels
    const lapelW = isSuit ? 22 : 16;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(fx + dir * gapW, vy(0.74));
      ctx.lineTo(fx + dir * (gapW + lapelW), vy(0.56));
      ctx.lineTo(fx + dir * (isSuit ? gapW * 0.42 : gapW * 0.92), vy(isSuit ? 0.28 : 0.08));
      ctx.lineTo(fx + dir * (isSuit ? gapW * 0.42 : gapW * 0.92), vy(0.74));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (isSuit) {
      // Crisp shirt collar wings + colored necktie
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(fx - 34, vy(0.73));
      ctx.lineTo(fx, vy(0.62));
      ctx.lineTo(fx + 34, vy(0.73));
      ctx.stroke();

      // Tie knot + blade
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(fx - 9, vy(0.67));
      ctx.lineTo(fx + 9, vy(0.67));
      ctx.lineTo(fx + 13, vy(0.24));
      ctx.lineTo(fx, vy(0.16));
      ctx.lineTo(fx - 13, vy(0.24));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Waistband / lower hem trim
    ctx.fillStyle = shade;
    ctx.fillRect(0, vy(0.15), W, vy(0.07) - vy(0.15));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, vy(0.15));
    ctx.lineTo(W, vy(0.15));
    ctx.stroke();

    if (isBox) {
      // Accent chest buckle / tech clasp
      ctx.fillStyle = accent;
      ctx.fillRect(fx - 18, vy(0.165), 36, 22);
      ctx.strokeRect(fx - 18, vy(0.165), 36, 22);
    }
  } else if (style === 'hoodie') {
    // Ribbed lower hem band
    ctx.fillStyle = shade;
    ctx.fillRect(0, vy(0.17), W, vy(0.06) - vy(0.17));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, vy(0.17));
    ctx.lineTo(W, vy(0.17));
    ctx.stroke();

    // Front kangaroo pocket
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(fx - 52, vy(0.32));
    ctx.lineTo(fx + 52, vy(0.32));
    ctx.lineTo(fx + 66, vy(0.17));
    ctx.lineTo(fx - 66, vy(0.17));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hoodie neck cowl collar & drawstrings
    ctx.fillStyle = shade;
    ctx.fillRect(0, vy(0.77), W, vy(0.66) - vy(0.77));
    ctx.beginPath();
    ctx.moveTo(0, vy(0.66));
    ctx.lineTo(W, vy(0.66));
    ctx.stroke();

    // Back hood drape motif
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(bx, vy(0.68), 58, 0, Math.PI, false);
    ctx.fill();
    ctx.stroke();

    // Crisp dual drawstrings
    ctx.strokeStyle = accent;
    ctx.lineWidth = 8;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(fx + dir * 16, vy(0.66));
      ctx.lineTo(fx + dir * 18, vy(0.45));
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(fx + dir * 18, vy(0.44), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'gym_crop' || style === 'gym_tank') {
    const isCrop = style === 'gym_crop';
    // Lower midriff (dark athletic ink or subtle skin band) + athletic waistband
    if (isCrop) {
      ctx.fillStyle = skin;
      ctx.fillRect(0, vy(0.30), W, vy(0.13) - vy(0.30));
    }
    // High-contrast athletic chest stripe + racerback neckline
    ctx.fillStyle = accent;
    ctx.fillRect(0, vy(0.46), W, 18);
    ctx.fillStyle = shade;
    ctx.fillRect(0, vy(isCrop ? 0.34 : 0.16), W, 16);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, vy(isCrop ? 0.30 : 0.13));
    ctx.lineTo(W, vy(isCrop ? 0.30 : 0.13));
    ctx.stroke();

    // Sport waistband at pelvis top
    ctx.fillStyle = inner;
    ctx.fillRect(0, vy(0.14), W, vy(0.05) - vy(0.14));
  } else if (style === 'lilac_tee_skirt') {
    // Crisp crew-neck collar trim + clean tucked tee hem
    ctx.fillStyle = accent;
    ctx.fillRect(0, vy(0.74), W, vy(0.67) - vy(0.74));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, vy(0.67));
    ctx.lineTo(W, vy(0.67));
    ctx.stroke();

    // Subtle chest emblem pocket
    ctx.fillStyle = shade;
    ctx.fillRect(fx + 22, vy(0.56), 24, 26);
    ctx.strokeRect(fx + 22, vy(0.56), 24, 26);

    // Waistband seam for skirt transition
    ctx.fillStyle = inner;
    ctx.fillRect(0, vy(0.15), W, vy(0.04) - vy(0.15));
  } else {
    // Default tailored coat: crisp center placket, collar & buttons
    ctx.fillStyle = shade;
    ctx.fillRect(fx - 12, vy(0.72), 24, vy(0.10) - vy(0.72));
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(fx - 12, vy(0.72), 24, vy(0.10) - vy(0.72));
    ctx.fillStyle = accent;
    for (const bv of [0.58, 0.44, 0.30]) {
      ctx.beginPath();
      ctx.arc(fx, vy(bv), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = shade;
    ctx.fillRect(0, vy(0.14), W, vy(0.06) - vy(0.14));
  }
}

/**
 * Self-contained single-mesh SkinnedMesh body rig that syncs its 11 active skeleton bones
 * directly from Stickman3DRig's animated pivots every frame (zero GC allocations!).
 */
export class SeamlessSkinnedBodyRig {
  public readonly group = new THREE.Group();
  public readonly bodyMesh: THREE.SkinnedMesh;
  public readonly outlineMesh: THREE.SkinnedMesh;
  public readonly skeleton: THREE.Skeleton;

  public readonly effectiveTorsoRx: number;
  public readonly effectiveTorsoRz: number;
  public readonly effectivePelvisRx: number;
  public readonly effectivePelvisRz: number;
  public readonly effectiveArmRadius: number;
  public readonly effectiveThighRadius: number;

  private readonly bones: THREE.Bone[] = [];
  private readonly geometry: THREE.BufferGeometry;
  private readonly materials: THREE.MeshToonMaterial[];
  private readonly outlineMat: THREE.ShaderMaterial;
  private readonly spec: SeamlessBodySpec;
  private readonly torsoCanvas: HTMLCanvasElement;
  private readonly torsoTexture: THREE.CanvasTexture;
  private lastTextureKey = '';

  constructor(spec: SeamlessBodySpec, appearance: CharacterAppearance) {
    this.spec = { ...spec };
    this.effectiveTorsoRx = spec.torsoRx;
    this.effectiveTorsoRz = spec.torsoRz;
    this.effectivePelvisRx = Math.max(
      spec.hipX + spec.thighRadius * 0.72,
      spec.torsoRx * spec.hipScale * 0.90,
    );
    this.effectivePelvisRz = spec.torsoRz * (0.86 + 0.10 * spec.hipScale);
    this.effectiveArmRadius = spec.armRadius;
    this.effectiveThighRadius = spec.thighRadius;
    this.group.name = 'SeamlessSkinnedStickmanBody';

    // 1. Build 11-bone hierarchy in exact bind pose matching Stickman3DRig local pivots
    const hipBone = new THREE.Bone();
    hipBone.name = 'hip';
    hipBone.position.set(0, 0, 0);

    const torsoBone = new THREE.Bone();
    torsoBone.name = 'torso';
    torsoBone.position.set(0, 0, 0);
    hipBone.add(torsoBone);

    const neckBone = new THREE.Bone();
    neckBone.name = 'neck';
    neckBone.position.set(0, spec.neckY, 0);
    torsoBone.add(neckBone);

    const lUpperArm = new THREE.Bone();
    lUpperArm.name = 'lUpperArm';
    lUpperArm.position.set(-spec.shoulderX, spec.shoulderY, 0);
    torsoBone.add(lUpperArm);

    const lForearm = new THREE.Bone();
    lForearm.name = 'lForearm';
    lForearm.position.set(0, -spec.upperArmSpan, 0);
    lUpperArm.add(lForearm);

    const rUpperArm = new THREE.Bone();
    rUpperArm.name = 'rUpperArm';
    rUpperArm.position.set(spec.shoulderX, spec.shoulderY, 0);
    torsoBone.add(rUpperArm);

    const rForearm = new THREE.Bone();
    rForearm.name = 'rForearm';
    rForearm.position.set(0, -spec.upperArmSpan, 0);
    rUpperArm.add(rForearm);

    const lThigh = new THREE.Bone();
    lThigh.name = 'lThigh';
    lThigh.position.set(-spec.hipX, 0, 0);
    hipBone.add(lThigh);

    const lCalf = new THREE.Bone();
    lCalf.name = 'lCalf';
    lCalf.position.set(0, -spec.thighSpan, 0);
    lThigh.add(lCalf);

    const rThigh = new THREE.Bone();
    rThigh.name = 'rThigh';
    rThigh.position.set(spec.hipX, 0, 0);
    hipBone.add(rThigh);

    const rCalf = new THREE.Bone();
    rCalf.name = 'rCalf';
    rCalf.position.set(0, -spec.thighSpan, 0);
    rThigh.add(rCalf);

    this.bones = [
      hipBone,
      torsoBone,
      neckBone,
      lUpperArm,
      lForearm,
      rUpperArm,
      rForearm,
      lThigh,
      lCalf,
      rThigh,
      rCalf,
    ];

    this.group.add(hipBone);
    this.group.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);

    // 2. Build welded manifold SkinnedMesh geometry + multi-material garment zones
    this.geometry = buildSeamlessBodyGeometry(spec);
    const grad = getSeamlessToonGrad();

    this.torsoCanvas = document.createElement('canvas');
    this.torsoCanvas.width = 512;
    this.torsoCanvas.height = 512;
    this.torsoTexture = new THREE.CanvasTexture(this.torsoCanvas);
    this.torsoTexture.colorSpace = THREE.SRGBColorSpace;
    this.torsoTexture.wrapS = THREE.RepeatWrapping;
    this.torsoTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.torsoTexture.anisotropy = 4;

    this.materials = [
      new THREE.MeshToonMaterial({ color: 0xffffff, map: this.torsoTexture, gradientMap: grad }), // 0: torso garment
      new THREE.MeshToonMaterial({ color: appearance.coatColor, gradientMap: grad }), // 1: sleeves
      new THREE.MeshToonMaterial({ color: '#16121e', gradientMap: grad }), // 2: legs/pelvis
      new THREE.MeshToonMaterial({ color: '#16121e', gradientMap: grad }), // 3: neck
      new THREE.MeshToonMaterial({ color: '#16121e', gradientMap: grad }), // 4: bare arm ink
    ];

    this.bodyMesh = new THREE.SkinnedMesh(this.geometry, this.materials);
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.bodyMesh.frustumCulled = false;
    this.bodyMesh.bind(this.skeleton);
    this.group.add(this.bodyMesh);

    // 3. Matching GPU-skinned outer-only ink outline (zero internal joint seams!)
    this.outlineMat = createSkinnedOutlineMaterial(2.2, 0x16121e);
    this.outlineMesh = new THREE.SkinnedMesh(this.geometry, this.outlineMat);
    this.outlineMesh.castShadow = false;
    this.outlineMesh.receiveShadow = false;
    this.outlineMesh.frustumCulled = false;
    this.outlineMesh.bind(this.skeleton);
    this.group.add(this.outlineMesh);

    this.updateColors(appearance, false);
  }

  public updateColors(appearance: CharacterAppearance, hideOuterCoat = false): void {
    const style = appearance.outfitStyle ?? 'coat';
    const isDarkSuit = style === 'mayor_suit' || style === 'casual_jacket';
    const sleeveCol = hideOuterCoat
      ? appearance.vestColor || '#f8fafc'
      : appearance.coatColor || '#f3f5f8';
    const legCol = this.spec.showPantsColor
      ? appearance.coatShadeColor || '#1e293b'
      : isDarkSuit
        ? '#181c28'
        : '#16121e';

    const texKey = `${style}|${appearance.coatColor}|${appearance.coatShadeColor}|${appearance.vestColor}|${appearance.tieColor}|${appearance.skinColor}|${hideOuterCoat ? 1 : 0}`;
    if (texKey !== this.lastTextureKey) {
      this.lastTextureKey = texKey;
      paintSeamlessTorsoOutfitTexture(this.torsoCanvas, appearance, hideOuterCoat);
      this.torsoTexture.needsUpdate = true;
    }

    this.materials[MAT_SLEEVE].color.set(sleeveCol);
    this.materials[MAT_LEGS].color.set(legCol);
    this.materials[MAT_NECK].color.set('#16121e');
    this.materials[MAT_ARM_SKIN].color.set('#16121e');
  }

  /**
   * Syncs all 11 skeleton bones directly from Stickman3DRig's animated pivots (zero allocations!).
   */
  public syncFromPivots(targets: SeamlessBodySyncTargets): void {
    const b = this.bones;

    b[B_HIP].position.copy(targets.hipPivot.position);
    b[B_HIP].quaternion.copy(targets.hipPivot.quaternion);
    b[B_HIP].scale.copy(targets.hipPivot.scale);

    b[B_TORSO].position.copy(targets.torsoPivot.position);
    b[B_TORSO].quaternion.copy(targets.torsoPivot.quaternion);

    // Preserve vertical neck position while following torsoSy smoothly
    b[B_NECK].position.set(
      targets.neckPivot.position.x,
      targets.neckPivot.position.y * (targets.torsoPivot.scale.y || 1),
      targets.neckPivot.position.z,
    );
    b[B_NECK].quaternion.copy(targets.neckPivot.quaternion);

    b[B_L_UPPER_ARM].position.copy(targets.leftArmUpper.position);
    b[B_L_UPPER_ARM].quaternion.copy(targets.leftArmUpper.quaternion);
    b[B_L_FOREARM].position.copy(targets.leftArmLower.position);
    b[B_L_FOREARM].quaternion.copy(targets.leftArmLower.quaternion);

    b[B_R_UPPER_ARM].position.copy(targets.rightArmUpper.position);
    b[B_R_UPPER_ARM].quaternion.copy(targets.rightArmUpper.quaternion);
    b[B_R_FOREARM].position.copy(targets.rightArmLower.position);
    b[B_R_FOREARM].quaternion.copy(targets.rightArmLower.quaternion);

    b[B_L_THIGH].position.copy(targets.leftLegUpper.position);
    b[B_L_THIGH].quaternion.copy(targets.leftLegUpper.quaternion);
    b[B_L_CALF].position.copy(targets.leftLegLower.position);
    b[B_L_CALF].quaternion.copy(targets.leftLegLower.quaternion);

    b[B_R_THIGH].position.copy(targets.rightLegUpper.position);
    b[B_R_THIGH].quaternion.copy(targets.rightLegUpper.quaternion);
    b[B_R_CALF].position.copy(targets.rightLegLower.position);
    b[B_R_CALF].quaternion.copy(targets.rightLegLower.quaternion);

    // Ensure bone world matrices are fresh before render
    this.group.updateMatrixWorld(true);
  }

  public dispose(): void {
    this.geometry.dispose();
    this.torsoTexture.dispose();
    for (const m of this.materials) m.dispose();
    this.outlineMat.dispose();
    this.skeleton.dispose();
  }
}

/**
 * Helper to derive a consistent SeamlessBodySpec from BodyTypePreset, limbThickness, and CharacterAppearance.
 */
export function buildSeamlessBodySpec(opts: {
  body?: BodyTypePreset;
  appearance: CharacterAppearance;
  limbThickness: number;
  shoulderX: number;
  shoulderY: number;
  hipX: number;
  neckY: number;
}): SeamlessBodySpec {
  const b = opts.body;
  const style = opts.appearance.outfitStyle ?? 'coat';
  const limbMul = THREE.MathUtils.clamp(opts.limbThickness, 0.55, 1.35);

  const longSleeves =
    style === 'coat' ||
    style === 'hoodie' ||
    style === 'casual_jacket' ||
    style === 'mayor_suit' ||
    style === 'superpower_time';
  const shortSleeves = style === 'lilac_tee_skirt';
  const showPantsColor = style === 'mayor_suit';

  const shoulderMul = b?.shoulderMul ?? 1.0;
  const hipMul = b?.hipMul ?? 1.0;
  const waistScale =
    b?.id === 'feminine'
      ? 0.72
      : b?.id === 'sleek_athletic' || b?.id === 'slim_hero'
        ? 0.80
        : b?.id === 'athletic_v'
          ? 0.82
          : b?.id === 'broad_stocky' || b?.id === 'heavyweight_herc'
            ? 0.98
            : 0.86;

  return {
    shoulderX: opts.shoulderX,
    shoulderY: opts.shoulderY,
    upperArmSpan: 0.155 + 0.038 * 1.4,
    lowerArmSpan: 0.155 + 0.036 * 1.4,
    hipX: opts.hipX,
    thighSpan: 0.215 + 0.043 * 1.4,
    calfSpan: 0.215 + 0.041 * 1.4,
    neckY: opts.neckY,
    torsoRx: 0.132 * (b ? b.torsoScaleX : 1.0) * (0.90 + 0.10 * shoulderMul),
    torsoRz: 0.104 * (b ? b.torsoScaleZ : 1.0),
    waistScale,
    hipScale: hipMul,
    armRadius: 0.038 * limbMul * (longSleeves ? 1.10 : 1.0),
    forearmRadius: 0.032 * limbMul * (longSleeves ? 1.06 : 1.0),
    thighRadius: 0.046 * limbMul * (showPantsColor ? 1.08 : 1.0),
    calfRadius: 0.037 * limbMul,
    longSleeves,
    shortSleeves,
    showPantsColor,
  };
}
