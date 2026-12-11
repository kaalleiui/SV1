import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BangsPresetId, VerletHairStyleId } from './verletHairSystem';
import {
  createToonGradient,
  sharedOutlineBoilAmp,
  sharedOutlineBoilTime,
  sharedOutlineResolution,
} from './shaders';

// ============================================================================
// SOLID SCULPTED ANIME HAIR ENGINE V4
// Shell-Displacement Welded Icosphere + Smooth Per-Pixel aCover Hairline Discard
// + Live Verlet Physics Rope Strands with Ellipsoid Head & Bust Collision
//
// Key architectural guarantees:
// - ONE welded icosphere (no UV seam, no pole fan) -> 100% seamless crown blending
// - Per-pixel `aCover` discard on BOTH toon shell and screen-space BackSide outline
//   -> razor-smooth curved hairline hugging the skin with zero triangle staircases
// - Stickman ellipsoid head adaptation (HEAD_RX=0.26, HEAD_RY=0.245, HEAD_RZ=0.23)
//   with eyes (+0.115) & brows (+0.28..+0.40) cleanly unobstructed on all styles
// - Full 360° spiky crown + back + nape Fibonacci L4-norm cone field
// - Seamless Long hair (`hime`, `layered_warrior`): smooth moderate upper drape
//   (ZERO E-Long equator shelf/pinch) seamlessly handing off to tucked Verlet
//   physics strands that collide cleanly over the head & shoulders/bust
// - Zero per-frame GC allocations in update() and proper dispose() cleanup
// ============================================================================

export interface SolidSculptedHairConfig {
  style: VerletHairStyleId;
  bangs: BangsPresetId;
  rootColor: string;
  tipColor: string;
  scrunchieColor?: string;
  headRx?: number;
  headRy?: number;
  headRz?: number;
  hasHeadband?: boolean;
  outlineWidthPx?: number;
  seed?: number;
}

export interface SolidSculptedHairUpdateOpts {
  frozen?: boolean;
  windStrength?: number;
  timeSec?: number;
  shoulderWidthMul?: number;
  torsoDepthMul?: number;
}

type RopeProfileKind = 'tail' | 'ribbon' | 'drill' | 'braid';

interface VerletRopeStrand {
  pts: THREE.Vector3[];
  prev: THREE.Vector3[];
  anchor: THREE.Vector3;
  segLen: number;
  geo: THREE.BufferGeometry;
  posArr: Float32Array;
  norArr: Float32Array;
  tubSegs: number;
  radSegs: number;
  sy: number;
  baseRadius: number;
  profileKind: RopeProfileKind;
  helixSign: number;
  leanX: number;
  leanZ: number;
  phase: number;
  gravityMul: number;
  windMul: number;
  /** Optional bobble/tie mesh anchored near the tip of braided strands */
  tipAccessory?: THREE.Object3D;
}

let cachedHairToonGrad: THREE.DataTexture | null = null;
function getSolidHairToonGrad(): THREE.DataTexture {
  if (!cachedHairToonGrad) {
    cachedHairToonGrad = createToonGradient([106, 164, 218, 255]);
  }
  return cachedHairToonGrad;
}

function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ss(x: number, edge0: number, edge1: number): number {
  return THREE.MathUtils.smoothstep(x, edge0, edge1);
}

function randomPerp(v: THREE.Vector3, rng: () => number): THREE.Vector3 {
  const t = new THREE.Vector3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1);
  t.addScaledVector(v, -t.dot(v));
  if (t.lengthSq() < 1e-6) t.set(1, 0, 0);
  return t.normalize();
}

function fibHemisphere(
  n: number,
  minY: number,
  rng: () => number,
  jitter: number,
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * (1 - minY);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = ga * i + (rng() - 0.5) * 0.32;
    const v = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
    const j = randomPerp(v, rng).multiplyScalar((rng() - 0.5) * jitter);
    v.add(j).normalize();
    pts.push(v);
  }
  return pts;
}

/**
 * Welded icosphere: zero UV seams, zero pole fans -> glass-smooth vertex normals
 * across the entire crown after displacement.
 */
function weldIcosa(detail: number): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1.0, detail);
  raw.deleteAttribute('normal');
  raw.deleteAttribute('uv');
  const merged = mergeVertices(raw, 1e-4);
  raw.dispose();
  return merged;
}

/**
 * Drops triangles whose pre-displacement unit direction satisfies `cut(dir)`.
 * Because we evaluate on the original unit sphere directions, downward-draping
 * bob/long styles keep exact forehead & nape cutouts.
 */
function cutTrianglesByOrigDir(
  geo: THREE.BufferGeometry,
  origDirs: Float32Array,
  cut: (dir: THREE.Vector3) => boolean,
): void {
  const indexAttr = geo.index;
  if (!indexAttr) return;
  const idx = indexAttr.array;
  const cen = new THREE.Vector3();
  const keep: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i] * 3;
    const ib = idx[i + 1] * 3;
    const ic = idx[i + 2] * 3;
    cen
      .set(
        origDirs[ia] + origDirs[ib] + origDirs[ic],
        origDirs[ia + 1] + origDirs[ib + 1] + origDirs[ic + 1],
        origDirs[ia + 2] + origDirs[ib + 2] + origDirs[ic + 2],
      )
      .normalize();
    if (!cut(cen)) {
      keep.push(idx[i], idx[i + 1], idx[i + 2]);
    }
  }
  geo.setIndex(keep);
}

/**
 * Creates a MeshToonMaterial with:
 * - Optional per-pixel `aCover < 0.5` fragment discard for razor-smooth curved hairlines
 * - Smooth root-to-tip color gradient (`uRootColor` -> `uTipColor`) driven by `aTip` (0..1)
 * - Soft anime crown angel-ring highlight band so the hair reads sculpted & glossy
 */
function createHairShellMaterial(
  rootColorHex: string,
  tipColorHex: string,
  useCoverDiscard: boolean,
): {
  material: THREE.MeshToonMaterial;
  uniforms: {
    uRootColor: { value: THREE.Color };
    uTipColor: { value: THREE.Color };
  };
} {
  const baseCol = new THREE.Color(tipColorHex || rootColorHex || '#f5dc5c');
  const rootCol = new THREE.Color(rootColorHex || tipColorHex || '#c9a124');
  // Blend root tone closer to base so crown looks cohesive without muddy dark scalp patches
  const blendedRoot = baseCol.clone().lerp(rootCol, 0.34);

  const uniforms = {
    uRootColor: { value: blendedRoot },
    uTipColor: { value: baseCol.clone() },
  };

  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    gradientMap: getSolidHairToonGrad(),
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRootColor = uniforms.uRootColor;
    shader.uniforms.uTipColor = uniforms.uTipColor;

    shader.vertexShader =
      (useCoverDiscard ? 'attribute float aCover;\nvarying float vCover;\n' : '') +
      'attribute float aTip;\nvarying float vTip;\nvarying vec3 vLocalDir;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        ${useCoverDiscard ? 'vCover = aCover;' : ''}
        vTip = aTip;
        vLocalDir = normalize(position);
        `,
      );

    shader.fragmentShader =
      (useCoverDiscard ? 'varying float vCover;\n' : '') +
      'uniform vec3 uRootColor;\nuniform vec3 uTipColor;\nvarying float vTip;\nvarying vec3 vLocalDir;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          #include <color_fragment>
          vec3 hairCol = mix(uRootColor, uTipColor, smoothstep(0.0, 0.72, vTip));
          // Soft anime angel-ring sheen along the upper crown contour
          float ringBand = exp(-pow((vLocalDir.y - 0.58) / 0.14, 2.0)) * smoothstep(-0.35, 0.45, vLocalDir.z + 0.35);
          hairCol = mix(hairCol, mix(hairCol, vec3(1.0), 0.34), ringBand * 0.42);
          diffuseColor.rgb *= hairCol;
          `,
        )
        .replace(
          '#include <dithering_fragment>',
          /* glsl */ `
          #include <dithering_fragment>
          ${useCoverDiscard ? 'if (vCover < 0.5) discard;' : ''}
          `,
        );
  };

  mat.customProgramCacheKey = () =>
    useCoverDiscard ? 'solid_sculpt_hair_shell_cover_v4' : 'solid_sculpt_hair_rope_v4';

  return { material: mat, uniforms };
}

/**
 * Screen-space inverted-hull BackSide ink outline matching studio lineart,
 * with per-pixel `aCover < 0.5` discard so hairlines stay crisp with zero black rim steps.
 */
function createHairOutlineMaterial(
  outlineWidthPx: number,
  useCoverDiscard: boolean,
  colorHex: THREE.ColorRepresentation = 0x16121e,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOutlineColor: { value: new THREE.Color(colorHex) },
      uOutlineWidthPixels: { value: outlineWidthPx },
      uViewportResolution: sharedOutlineResolution,
      uBoilTime: sharedOutlineBoilTime,
      uBoilAmp: sharedOutlineBoilAmp,
    },
    side: THREE.BackSide,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 3.5,
    polygonOffsetUnits: 3.5,
    vertexShader: /* glsl */ `
      ${useCoverDiscard ? 'attribute float aCover;\nvarying float vCover;' : ''}
      uniform float uOutlineWidthPixels;
      uniform vec2 uViewportResolution;
      uniform float uBoilTime;
      uniform float uBoilAmp;
      void main() {
        vec3 p = position;
        ${useCoverDiscard ? 'vCover = aCover;\nfloat edgeFade = smoothstep(0.42, 0.78, aCover);' : 'float edgeFade = 1.0;'}
        if (uBoilAmp > 0.0001 && edgeFade > 0.01) {
          float phase = uBoilTime * 19.3;
          float n1 = sin(p.x * 38.0 + p.y * 27.0 + phase);
          float n2 = cos(p.y * 44.0 - p.z * 31.0 + phase * 1.37);
          p += normal * (n1 * 0.5 + n2 * 0.5) * uBoilAmp * edgeFade;
        }
        vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vec3 viewNormal = normalize(normalMatrix * normal);
        vec4 clipNormal = projectionMatrix * vec4(viewNormal, 0.0);
        vec2 screenNormal = clipNormal.xy;
        float len = length(screenNormal);
        if (len > 0.0001 && edgeFade > 0.001) {
          screenNormal /= len;
          float boilPx = uOutlineWidthPixels * edgeFade * (1.0 + uBoilAmp * 16.0 * sin(p.y * 25.0 + uBoilTime * 15.0));
          vec2 offset = screenNormal * (boilPx / max(uViewportResolution, vec2(1.0))) * (2.0 * clipPosition.w);
          clipPosition.xy += offset;
        }
        gl_Position = clipPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      ${useCoverDiscard ? 'varying float vCover;' : ''}
      uniform vec3 uOutlineColor;
      void main() {
        ${useCoverDiscard ? 'if (vCover < 0.5) discard;' : ''}
        gl_FragColor = vec4(uOutlineColor, 1.0);
      }
    `,
  });
}

// ============================================================================
// BANGS & FOREHEAD ARCH MODULATION (ALL SCULPTED ON ONE WELDED ICOSPHERE!)
// Stickman eyes sit at ny ≈ +0.115 (top lid ~+0.24), brows at +0.28..+0.40.
// Every bang style cleanly frames ABOVE the eyes with zero eye occlusion!
// ============================================================================

function computeFaceOpen(n: THREE.Vector3, bangs: BangsPresetId, hasHeadband: boolean): number {
  const bandLift = hasHeadband ? 0.08 : 0.0;
  // Base curved forehead arch: higher in center, curving softly down toward temples
  let browLine = 0.44 - 0.14 * n.x * n.x + bandLift;

  if (bangs === 'blunt') {
    // Crisp anime blunt fringe hovering right above the brows
    browLine = 0.37 - 0.04 * n.x * n.x + bandLift;
  } else if (bangs === 'swept') {
    // Diagonal anime side sweep (higher on left +X, sweeps gently lower on right -X)
    browLine = 0.41 + 0.10 * n.x - 0.12 * n.x * n.x + bandLift;
  } else if (bangs === 'curtain') {
    // Center-parted M-arch: open forehead middle, soft temple curtains framing cheekbones
    const centerOpen = Math.exp(-(n.x * n.x) / 0.085);
    browLine = 0.34 + 0.24 * centerOpen + bandLift;
  } else if (bangs === 'choppy') {
    // Playful multi-scallop spiky fringe notches above the brows
    const az = Math.atan2(n.x, Math.max(0.05, n.z));
    const scallop = Math.sin(az * 7.5 + 0.4) * 0.055 + Math.cos(az * 13.0) * 0.022;
    browLine = 0.39 + scallop - 0.08 * n.x * n.x + bandLift;
  } else if (bangs === 'wispy') {
    // Light airy forehead reveal with delicate tapered center wisp
    const az = Math.atan2(n.x, Math.max(0.05, n.z));
    const wisp = Math.cos(az * 5.0) * 0.048;
    browLine = 0.44 + wisp - 0.10 * n.x * n.x + bandLift;
  } else if (bangs === 'deeppart') {
    // Dramatic side part on left (-X) sweeping generously across right (+X)
    const partDist = n.x + 0.32;
    browLine = 0.46 - 0.14 * ss(partDist, 0.05, 0.65) + 0.10 * Math.exp(-(partDist * partDist) / 0.03) + bandLift;
  }

  // Steep, clean forehead opening fade so the hairline cuts crisp per-pixel
  const frontMask = ss(n.z, 0.30, 0.62);
  const belowBrow = 1.0 - ss(n.y, browLine, browLine + 0.22);
  return frontMask * belowBrow;
}

function computeFringeVolume(n: THREE.Vector3, bangs: BangsPresetId, hasHeadband: boolean): number {
  if (hasHeadband) return 0;
  const frontZone = ss(n.z, 0.32, 0.72);
  if (frontZone <= 0.001) return 0;

  if (bangs === 'blunt') {
    return 0.11 * frontZone * ss(n.y, 0.30, 0.42) * (1 - ss(n.y, 0.56, 0.84));
  }
  if (bangs === 'swept') {
    const sweepSide = ss(-n.x, -0.35, 0.45);
    return (0.05 + 0.08 * sweepSide) * frontZone * ss(n.y, 0.30, 0.44) * (1 - ss(n.y, 0.58, 0.85));
  }
  if (bangs === 'curtain') {
    const temple = ss(Math.abs(n.x), 0.16, 0.48) * (1 - ss(Math.abs(n.x), 0.56, 0.82));
    return 0.10 * frontZone * temple * ss(n.y, 0.22, 0.42) * (1 - ss(n.y, 0.62, 0.86));
  }
  if (bangs === 'choppy') {
    const az = Math.atan2(n.x, Math.max(0.05, n.z));
    const ridge = 0.5 + 0.5 * Math.sin(az * 7.5 + 0.4);
    return (0.05 + 0.08 * ridge) * frontZone * ss(n.y, 0.30, 0.44) * (1 - ss(n.y, 0.58, 0.85));
  }
  if (bangs === 'deeppart') {
    const sweep = ss(n.x + 0.30, 0.0, 0.65);
    return 0.11 * frontZone * sweep * ss(n.y, 0.32, 0.46) * (1 - ss(n.y, 0.60, 0.86));
  }
  // wispy
  return 0.06 * frontZone * ss(n.y, 0.34, 0.48) * (1 - ss(n.y, 0.62, 0.86));
}

// ============================================================================
// VERLET ROPE STRAND BUILDER & ZERO-GC PHYSICS UPDATER
// Ported from reference makeRopeMesh / fillTube / stepRopes, adapted to
// stickman head ellipsoid + live shoulder/bust collision + head motion inertia!
// ============================================================================

function buildTubeIndex(tubSegs: number, radSegs: number): Uint16Array {
  const idx = new Uint16Array(tubSegs * radSegs * 6);
  let k = 0;
  for (let i = 0; i < tubSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * (radSegs + 1) + j;
      const b = a + radSegs + 1;
      idx[k++] = a;
      idx[k++] = a + 1;
      idx[k++] = b;
      idx[k++] = a + 1;
      idx[k++] = b + 1;
      idx[k++] = b;
    }
  }
  return idx;
}

function evalRopeRadius(t: number, baseR: number, kind: RopeProfileKind): number {
  const tipCap = Math.sin(Math.min(1, (1 - t) / 0.11) * (Math.PI * 0.5));
  if (kind === 'ribbon') {
    // Seamless long hair drape strand: slightly fuller near shoulder mid-length, silky tapered tip
    const grow = 0.72 + 0.28 * ss(t, 0.0, 0.18);
    const taper = 1.0 - 0.76 * Math.pow(Math.max(0, (t - 0.22) / 0.78), 1.45);
    return Math.max(0.004, baseR * grow * taper * tipCap);
  }
  if (kind === 'drill') {
    // Bouncy tapered corkscrew drill curl
    const grow = 0.62 + 0.38 * ss(t, 0.0, 0.14);
    const taper = 1.0 - 0.72 * Math.pow(Math.max(0, (t - 0.12) / 0.88), 1.25);
    return Math.max(0.004, baseR * grow * taper * tipCap);
  }
  if (kind === 'braid') {
    // Braided plait with rhythmic weave lobes + tapered tassel below t=0.84
    const weave = 0.84 + 0.22 * Math.abs(Math.sin(t * Math.PI * 9.5));
    const taper = t < 0.84 ? 1.0 - 0.32 * t : (1.0 - (t - 0.84) / 0.16) * 0.92;
    return Math.max(0.0035, baseR * weave * Math.max(0.15, taper) * tipCap);
  }
  // Classic lush ponytail / twintail profile (matches reference tailProfilePhys!)
  const grow = 0.58 + 0.42 * ss(t, 0.0, 0.18);
  const taper = 1.0 - 0.78 * Math.pow(Math.max(0, (t - 0.18) / 0.82), 1.35);
  return Math.max(0.004, baseR * grow * taper * tipCap);
}

// Preallocated scratch vectors for zero-GC fillTube & stepRopes
const _upVec = new THREE.Vector3(0, 1, 0);
const _sideVec = new THREE.Vector3(1, 0, 0);
const _ftS = new THREE.Vector3();
const _ftU = new THREE.Vector3();
const _ftP = new THREE.Vector3();
const _ftT = new THREE.Vector3();
const _ftPrevP = new THREE.Vector3();
const _ftNextP = new THREE.Vector3();
const _ftTmp = new THREE.Vector3();
const _tc = new THREE.Vector3();

/**
 * Evaluates a Catmull-Rom point along `pts` with ZERO allocations (replaces `new CatmullRomCurve3` per frame!).
 */
function evalCatmullRom(pts: readonly THREE.Vector3[], t: number, out: THREE.Vector3): THREE.Vector3 {
  const n = pts.length;
  const last = n - 1;
  const scaled = Math.max(0, Math.min(1, t)) * last;
  const i1 = Math.min(last - 1, Math.floor(scaled));
  const u = scaled - i1;

  const p0 = pts[Math.max(0, i1 - 1)];
  const p1 = pts[i1];
  const p2 = pts[Math.min(last, i1 + 1)];
  const p3 = pts[Math.min(last, i1 + 2)];

  const u2 = u * u;
  const u3 = u2 * u;

  out.set(
    0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * u +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
    0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * u +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
    0.5 *
      (2 * p1.z +
        (-p0.z + p2.z) * u +
        (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 +
        (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3),
  );
  return out;
}

function fillRopeTubeZeroGC(strand: VerletRopeStrand): void {
  const { pts, posArr, norArr, tubSegs, radSegs, sy, baseRadius, profileKind, helixSign } = strand;
  let k = 0;
  const eps = 1 / (tubSegs * 2);

  for (let i = 0; i <= tubSegs; i++) {
    const t = i / tubSegs;
    evalCatmullRom(pts, t, _ftP);
    evalCatmullRom(pts, Math.max(0, t - eps), _ftPrevP);
    evalCatmullRom(pts, Math.min(1, t + eps), _ftNextP);

    _ftT.subVectors(_ftNextP, _ftPrevP);
    if (_ftT.lengthSq() < 1e-8) {
      _ftT.set(0, -1, 0);
    } else {
      _ftT.normalize();
    }

    _ftS.crossVectors(_upVec, _ftT);
    if (_ftS.lengthSq() < 1e-4) _ftS.copy(_sideVec);
    _ftS.normalize();
    _ftU.crossVectors(_ftT, _ftS).normalize();

    // Helical spiral centerline offset for corkscrew drills (stays bouncy with physics!)
    if (profileKind === 'drill') {
      const env = ss(t, 0.04, 0.24) * (1.0 - 0.65 * ss(t, 0.68, 1.0));
      const spiralR = baseRadius * 0.62 * env;
      const ang = t * Math.PI * 8.5 * helixSign;
      _ftP.addScaledVector(_ftS, Math.cos(ang) * spiralR);
      _ftP.addScaledVector(_ftU, Math.sin(ang) * spiralR);
    } else if (profileKind === 'braid') {
      // Subtle zigzag plait weave
      const env = ss(t, 0.04, 0.14) * (1.0 - ss(t, 0.80, 0.90));
      const zig = Math.sin(t * Math.PI * 9.5) * baseRadius * 0.20 * env;
      _ftP.addScaledVector(_ftS, zig);
    }

    const r = evalRopeRadius(t, baseRadius, profileKind);
    const rY = r * sy;
    const invR = 1 / Math.max(1e-4, r);
    const invRY = 1 / Math.max(1e-4, rY);

    for (let j = 0; j <= radSegs; j++) {
      const a = (j / radSegs) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);

      posArr[k] = _ftP.x + _ftS.x * cos * r + _ftU.x * sin * rY;
      posArr[k + 1] = _ftP.y + _ftS.y * cos * r + _ftU.y * sin * rY;
      posArr[k + 2] = _ftP.z + _ftS.z * cos * r + _ftU.z * sin * rY;

      const nx = _ftS.x * cos * invR + _ftU.x * sin * invRY;
      const ny = _ftS.y * cos * invR + _ftU.y * sin * invRY;
      const nz = _ftS.z * cos * invR + _ftU.z * sin * invRY;
      const nl = Math.hypot(nx, ny, nz) || 1;
      norArr[k] = nx / nl;
      norArr[k + 1] = ny / nl;
      norArr[k + 2] = nz / nl;
      k += 3;
    }
  }

  if (strand.tipAccessory) {
    evalCatmullRom(pts, 0.83, _ftP);
    strand.tipAccessory.position.copy(_ftP);
  }
}

// ============================================================================
// MAIN RIG CLASS
// ============================================================================

export class SolidSculptedHairRig {
  public readonly group = new THREE.Group();

  private readonly bounceGroup = new THREE.Group();
  private readonly disposables: Array<{ dispose(): void }> = [];

  private readonly shellMat: THREE.MeshToonMaterial;
  private readonly shellUniforms: {
    uRootColor: { value: THREE.Color };
    uTipColor: { value: THREE.Color };
  };
  private readonly ropeMat: THREE.MeshToonMaterial;
  private readonly ropeUniforms: {
    uRootColor: { value: THREE.Color };
    uTipColor: { value: THREE.Color };
  };
  private readonly shellOutlineMat: THREE.ShaderMaterial;
  private readonly ropeOutlineMat: THREE.ShaderMaterial;
  private readonly accentMat: THREE.MeshToonMaterial;

  private readonly rx: number;
  private readonly ry: number;
  private readonly rz: number;
  private readonly avgR: number;

  private readonly ropes: VerletRopeStrand[] = [];

  // Subtle whole-crown secondary spring motion
  private hasPrevTransform = false;
  private readonly prevHeadWorldPos = new THREE.Vector3();
  private readonly prevHeadWorldQuat = new THREE.Quaternion();
  private readonly curHeadWorldPos = new THREE.Vector3();
  private readonly curHeadWorldQuat = new THREE.Quaternion();
  private readonly invHeadQuat = new THREE.Quaternion();
  private readonly deltaPos = new THREE.Vector3();
  private readonly localDeltaPos = new THREE.Vector3();
  private readonly deltaQuat = new THREE.Quaternion();
  private readonly deltaEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  private crownRotX = 0;
  private crownRotZ = 0;
  private crownVelX = 0;
  private crownVelZ = 0;
  private crownSquash = 0;
  private crownSquashVel = 0;

  constructor(config: SolidSculptedHairConfig) {
    this.rx = config.headRx ?? 0.26;
    this.ry = config.headRy ?? 0.245;
    this.rz = config.headRz ?? 0.23;
    this.avgR = (this.rx + this.ry + this.rz) / 3;

    this.group.name = `SolidSculptedHair_${config.style}`;
    this.group.add(this.bounceGroup);

    const outlinePx = config.outlineWidthPx ?? 2.0;
    const shellSetup = createHairShellMaterial(config.rootColor, config.tipColor, true);
    this.shellMat = shellSetup.material;
    this.shellUniforms = shellSetup.uniforms;

    const ropeSetup = createHairShellMaterial(config.rootColor, config.tipColor, false);
    this.ropeMat = ropeSetup.material;
    this.ropeUniforms = ropeSetup.uniforms;

    this.shellOutlineMat = createHairOutlineMaterial(outlinePx, true, 0x16121e);
    this.ropeOutlineMat = createHairOutlineMaterial(outlinePx, false, 0x16121e);

    this.accentMat = new THREE.MeshToonMaterial({
      color: new THREE.Color(config.scrunchieColor || '#3fae55'),
      gradientMap: getSolidHairToonGrad(),
    });

    this.disposables.push(
      this.shellMat,
      this.ropeMat,
      this.shellOutlineMat,
      this.ropeOutlineMat,
      this.accentMat,
    );

    if (config.style !== 'bald') {
      this.buildStyle(config);
    }
  }

  /** Point on stickman head ellipsoid along unit direction n */
  private headSurfacePt(n: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.set(n.x * this.rx, n.y * this.ry, n.z * this.rz);
  }

  /** Outward surface normal of stickman head ellipsoid at unit direction n */
  private headSurfaceNormal(n: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.set(n.x / this.rx, n.y / this.ry, n.z / this.rz).normalize();
  }

  /**
   * Builds a single welded icosphere displaced by `evalField(n)` (in demo-normalized
   * units where 1.0 = avgR), with smooth per-pixel `aCover` hairline discard and `aTip` shading!
   */
  private addShellFromField(
    detail: number,
    evalField: (
      n: THREE.Vector3,
      outDir: THREE.Vector3,
    ) => { len: number; tip: number; tuck?: number; pullIn?: number },
    cutThreshold = 0.02,
    coverLo = 0.012,
    coverHi = 0.044,
    hasHeadband = false,
  ): void {
    const geo = weldIcosa(detail);
    const pos = geo.attributes.position;
    const count = pos.count;

    const origDirs = new Float32Array(count * 3);
    const coverArr = new Float32Array(count);
    const tipArr = new Float32Array(count);

    const n = new THREE.Vector3();
    const basePt = new THREE.Vector3();
    const surfN = new THREE.Vector3();
    const growDir = new THREE.Vector3();
    const v = new THREE.Vector3();

    const S = this.avgR;
    const bandPad = hasHeadband ? 0.024 : 0.008;

    for (let i = 0; i < count; i++) {
      n.fromBufferAttribute(pos, i).normalize();
      origDirs[i * 3] = n.x;
      origDirs[i * 3 + 1] = n.y;
      origDirs[i * 3 + 2] = n.z;

      this.headSurfaceNormal(n, surfN);
      growDir.copy(surfN);
      const res = evalField(n, growDir);
      const L = Math.max(0, res.len);

      // Compute smooth per-pixel coverage strictly from the clean length field
      coverArr[i] = ss(L, coverLo, coverHi);
      tipArr[i] = THREE.MathUtils.clamp(res.tip, 0, 1);

      // Base sits flush on ellipsoid skin; hair extends outward along growDir
      this.headSurfacePt(n, basePt);
      const skinOffset = bandPad * ss(L, 0.005, 0.05) * S;
      v.copy(basePt)
        .addScaledVector(surfN, skinOffset)
        .addScaledVector(growDir, L * S);

      // Optional gentle inward curl/tuck at lower bob tips
      if (res.tuck && res.tuck > 0) {
        const shrink = 1 - res.tuck * 0.24;
        v.x *= shrink;
        v.z *= shrink;
      }

      // Guarantee vertices stay outside the head ellipsoid (zero skin z-fighting!)
      const ex = v.x / this.rx;
      const ey = v.y / this.ry;
      const ez = v.z / this.rz;
      const ed = Math.hypot(ex, ey, ez);
      const minEllip = 1.0 + (hasHeadband ? 0.032 : 0.016) * ss(L, 0.01, 0.05);
      if (ed > 1e-5 && ed < minEllip) {
        const push = minEllip / ed;
        v.multiplyScalar(push);
      }

      pos.setXYZ(i, v.x, v.y, v.z);
    }

    const tmpDir = new THREE.Vector3();
    cutTrianglesByOrigDir(geo, origDirs, (dir) => {
      this.headSurfaceNormal(dir, tmpDir);
      return evalField(dir, tmpDir).len < cutThreshold;
    });

    geo.setAttribute('aCover', new THREE.BufferAttribute(coverArr, 1));
    geo.setAttribute('aTip', new THREE.BufferAttribute(tipArr, 1));
    geo.computeVertexNormals();
    this.disposables.push(geo);

    const mesh = new THREE.Mesh(geo, this.shellMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.bounceGroup.add(mesh);

    const outline = new THREE.Mesh(geo, this.shellOutlineMat);
    outline.castShadow = false;
    outline.receiveShadow = false;
    outline.userData.isInkOutline = true;
    this.bounceGroup.add(outline);
  }

  /**
   * Adds a live Verlet physics rope strand (ponytail, twintail, drill, braid, or long-hair drape)
   * with head ellipsoid & shoulder/bust collision.
   */
  private addVerletRope(opts: {
    anchor: THREE.Vector3;
    nodes: number;
    segLen: number;
    baseRadius: number;
    sy?: number;
    tubSegs?: number;
    radSegs?: number;
    profileKind: RopeProfileKind;
    helixSign?: number;
    leanX?: number;
    leanZ?: number;
    phase: number;
    gravityMul?: number;
    windMul?: number;
    initialDir?: THREE.Vector3;
    addTipBobble?: boolean;
  }): void {
    const N = opts.nodes;
    const tubSegs = opts.tubSegs ?? 26;
    const radSegs = opts.radSegs ?? 12;
    const sy = opts.sy ?? 1.15;
    const initDir = (opts.initialDir ?? new THREE.Vector3(0, -1, -0.18)).clone().normalize();

    const pts: THREE.Vector3[] = [];
    const prev: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) {
      const p = opts.anchor.clone().addScaledVector(initDir, i * opts.segLen);
      // Push initial points cleanly outside head & bust so first frame is settled
      this.collidePointWithHeadAndBust(p, 1.0, 1.0);
      pts.push(p);
      prev.push(p.clone());
    }

    const vertCount = (tubSegs + 1) * (radSegs + 1);
    const posArr = new Float32Array(vertCount * 3);
    const norArr = new Float32Array(vertCount * 3);
    const tipArr = new Float32Array(vertCount);
    let tk = 0;
    for (let i = 0; i <= tubSegs; i++) {
      const t = i / tubSegs;
      for (let j = 0; j <= radSegs; j++) {
        tipArr[tk++] = 0.2 + 0.8 * t;
      }
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(posArr, 3);
    const norAttr = new THREE.BufferAttribute(norArr, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    norAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', norAttr);
    geo.setAttribute('aTip', new THREE.BufferAttribute(tipArr, 1));
    geo.setIndex(new THREE.BufferAttribute(buildTubeIndex(tubSegs, radSegs), 1));
    this.disposables.push(geo);

    let tipAccessory: THREE.Object3D | undefined;
    if (opts.addTipBobble) {
      const bobGeo = new THREE.TorusGeometry(opts.baseRadius * 0.72, opts.baseRadius * 0.24, 8, 16);
      this.disposables.push(bobGeo);
      const bobMesh = new THREE.Mesh(bobGeo, this.accentMat);
      bobMesh.rotation.x = Math.PI * 0.5;
      bobMesh.castShadow = true;
      const bobOut = new THREE.Mesh(bobGeo, this.ropeOutlineMat);
      bobOut.userData.isInkOutline = true;
      bobMesh.add(bobOut);
      this.bounceGroup.add(bobMesh);
      tipAccessory = bobMesh;
    }

    const strand: VerletRopeStrand = {
      pts,
      prev,
      anchor: opts.anchor.clone(),
      segLen: opts.segLen,
      geo,
      posArr,
      norArr,
      tubSegs,
      radSegs,
      sy,
      baseRadius: opts.baseRadius,
      profileKind: opts.profileKind,
      helixSign: opts.helixSign ?? 1,
      leanX: opts.leanX ?? 0,
      leanZ: opts.leanZ ?? -0.45,
      phase: opts.phase,
      gravityMul: opts.gravityMul ?? 1.0,
      windMul: opts.windMul ?? 1.0,
      tipAccessory,
    };

    fillRopeTubeZeroGC(strand);

    const mesh = new THREE.Mesh(geo, this.ropeMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.bounceGroup.add(mesh);

    const outline = new THREE.Mesh(geo, this.ropeOutlineMat);
    outline.castShadow = false;
    outline.receiveShadow = false;
    outline.frustumCulled = false;
    outline.userData.isInkOutline = true;
    this.bounceGroup.add(outline);

    this.ropes.push(strand);
  }

  /** Adds a crisp toon scrunchie torus ring oriented perpendicular to tieDir */
  private addScrunchie(tieDir: THREE.Vector3, radius: number, tube: number, surfacePush = 1.08): void {
    const torusGeo = new THREE.TorusGeometry(radius, tube, 10, 22);
    this.disposables.push(torusGeo);
    const mesh = new THREE.Mesh(torusGeo, this.accentMat);
    this.headSurfacePt(tieDir, mesh.position).multiplyScalar(surfacePush);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tieDir);
    mesh.castShadow = true;
    this.bounceGroup.add(mesh);

    const outline = new THREE.Mesh(torusGeo, this.ropeOutlineMat);
    outline.position.copy(mesh.position);
    outline.quaternion.copy(mesh.quaternion);
    outline.userData.isInkOutline = true;
    this.bounceGroup.add(outline);
  }

  /**
   * Resolves a head-local Verlet strand node against:
   *  1. The stickman head ellipsoid (rx, ry, rz) with gentle padding
   *  2. The neck cylinder & shoulder/torso bust ellipsoid underneath the head
   */
  private collidePointWithHeadAndBust(
    p: THREE.Vector3,
    shoulderWidthMul: number,
    torsoDepthMul: number,
  ): void {
    // 1. Head ellipsoid clearance
    const hRx = this.rx * 1.11;
    const hRy = this.ry * 1.11;
    const hRz = this.rz * 1.11;
    _tc.set(p.x / hRx, p.y / hRy, p.z / hRz);
    const hd2 = _tc.lengthSq();
    if (hd2 < 1.0) {
      const k = 1.02 / Math.max(Math.sqrt(hd2), 1e-4);
      p.set(_tc.x * k * hRx, _tc.y * k * hRy, _tc.z * k * hRz);
    }

    // 2. Shoulder / torso bust ellipsoid directly beneath head (matches stickman torso!)
    const bustY = -this.ry - 0.165;
    const bustRx = 0.22 * shoulderWidthMul;
    const bustRy = 0.145;
    const bustRz = 0.155 * torsoDepthMul;
    _tc.set(p.x / bustRx, (p.y - bustY) / bustRy, p.z / bustRz);
    const bd2 = _tc.lengthSq();
    if (bd2 < 1.0) {
      const k = 1.03 / Math.max(Math.sqrt(bd2), 1e-4);
      p.set(_tc.x * k * bustRx, _tc.y * k * bustRy + bustY, _tc.z * k * bustRz);
    }

    // 3. Lower torso back cylinder guard so long strands rest outside the back & waist
    if (p.y < -this.ry - 0.08) {
      const tRx = 0.165 * shoulderWidthMul;
      const tRz = 0.135 * torsoDepthMul;
      const ex = p.x / tRx;
      const ez = p.z / tRz;
      const d2 = ex * ex + ez * ez;
      if (d2 < 1.0) {
        const k = 1.03 / Math.max(Math.sqrt(d2), 1e-4);
        p.x = ex * k * tRx;
        p.z = ez * k * tRz;
      }
    }
  }

  private buildStyle(config: SolidSculptedHairConfig): void {
    const { style, bangs } = config;
    const hasBand = Boolean(config.hasHeadband);
    const seed = config.seed ?? 11;
    const rng = mulberry32(seed * 977 + 17);
    const S = this.avgR;
    const DOWN = new THREE.Vector3(0, -1, 0);

    // ------------------------------------------------------------------
    // A · SPIKY & MESSY (Reference A: L4-norm Fibonacci cone field on ONE
    // welded icosphere — extended down to minY = -0.26 so the BACK & NAPE
    // are spiky too, while top blends 100% seamlessly!)
    // ------------------------------------------------------------------
    if (style === 'spiky' || style === 'messy') {
      const isMessy = style === 'messy';
      const clumpCount = isMessy ? 26 : 22;
      const sharpness = isMessy ? 6.4 : 10.2;
      const spikeLen = isMessy ? 0.56 : 0.78;
      const dirs = fibHemisphere(clumpCount, -0.26, rng, isMessy ? 0.42 : 0.28);
      // Add 4 dedicated nape/back-lower spikes so rear silhouette reads unmistakably spiky!
      dirs.push(
        new THREE.Vector3(-0.42, -0.28, -0.86).normalize(),
        new THREE.Vector3(0.0, -0.34, -0.94).normalize(),
        new THREE.Vector3(0.42, -0.28, -0.86).normalize(),
        new THREE.Vector3(0.0, 0.94, 0.32).normalize(),
      );
      const spread = 1.55 / Math.sqrt(sharpness);

      const spikeField = (n: THREE.Vector3): number => {
        let acc4 = 0;
        for (let i = 0; i < dirs.length; i++) {
          const c = Math.max(-1, Math.min(1, n.dot(dirs[i])));
          let w = 1 - Math.acos(c) / spread;
          if (w > 0) {
            w = Math.pow(w, 1.32);
            acc4 += w * w * w * w;
          }
        }
        return Math.pow(acc4, 0.25);
      };

      this.addShellFromField(
        20,
        (n, growDir) => {
          const back = Math.max(0, -n.z);
          const minY = -0.52 + 0.38 * (1 - back); // low spiky nape, crisp above-ear sides
          const cover = ss(n.y, minY, minY + 0.26);
          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          // Allow spikes across BOTH crown AND lower back/nape (fade gently at temples)
          const spikeZone = Math.max(ss(n.y, -0.18, 0.14), back * ss(n.y, -0.46, -0.12));
          const sw = spikeField(n);
          const base = 0.048 + 0.024 * spikeZone;
          const fringe = computeFringeVolume(n, bangs, hasBand);
          const len = (base + spikeZone * spikeLen * sw) * cover * (1 - faceOpen) + fringe * (1 - faceOpen);

          // Slightly sweep crown/back spikes backward-upward for heroic anime flow
          if (sw > 0.15) {
            growDir.y += 0.14 * ss(n.y, -0.2, 0.6);
            growDir.z -= 0.16 * (1 - ss(n.z, 0.35, 0.75));
            growDir.normalize();
          }
          return { len, tip: Math.min(1, 0.18 + sw * 0.85) };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );
      return;
    }

    // ------------------------------------------------------------------
    // B · PONYTAIL (Reference B: sleek pulled-back scalp shell + scrunchie
    // + live Verlet physics rope tail colliding cleanly with head & bust!)
    // ------------------------------------------------------------------
    if (style === 'ponytail') {
      const tieDir = new THREE.Vector3(0, 0.32, -0.946).normalize();
      this.addShellFromField(
        18,
        (n) => {
          const back = Math.max(0, -n.z);
          const minY = -0.50 + 0.40 * (1 - back);
          const cover = ss(n.y, minY, minY + 0.28);
          const gather = Math.pow(Math.max(0, n.dot(tieDir)), 5);
          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          const fringe = computeFringeVolume(n, bangs, hasBand);
          const len = (0.062 + 0.24 * gather) * cover * (1 - faceOpen) + fringe * (1 - faceOpen);
          return { len, tip: 0.12 + 0.55 * gather };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );

      this.addScrunchie(tieDir, 0.32 * S, 0.068 * S, 1.15);

      const anchor = this.headSurfacePt(tieDir, new THREE.Vector3()).multiplyScalar(1.12);
      this.addVerletRope({
        anchor,
        nodes: 9,
        segLen: 0.185 * S,
        baseRadius: 0.40 * S,
        sy: 1.24,
        tubSegs: 28,
        radSegs: 14,
        profileKind: 'tail',
        leanX: 0,
        leanZ: -0.55,
        phase: seed * 0.37 + 1.4,
        initialDir: new THREE.Vector3(0, -0.82, -0.57),
      });
      return;
    }

    // ------------------------------------------------------------------
    // TWINTAILS / DRILLS (Dual gathered sleek scalp shell + twin scrunchies
    // + TWO live Verlet physics rope tails or corkscrew drills!)
    // ------------------------------------------------------------------
    if (style === 'twintails' || style === 'drills') {
      const isDrills = style === 'drills';
      const tieL = new THREE.Vector3(-0.72, 0.24, -0.65).normalize();
      const tieR = new THREE.Vector3(0.72, 0.24, -0.65).normalize();

      this.addShellFromField(
        18,
        (n) => {
          const back = Math.max(0, -n.z);
          const minY = -0.46 + 0.34 * (1 - back);
          const cover = ss(n.y, minY, minY + 0.28);
          const gL = Math.pow(Math.max(0, n.dot(tieL)), 5.5);
          const gR = Math.pow(Math.max(0, n.dot(tieR)), 5.5);
          const gather = Math.max(gL, gR);
          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          const fringe = computeFringeVolume(n, bangs, hasBand);
          const len = (0.062 + 0.21 * gather) * cover * (1 - faceOpen) + fringe * (1 - faceOpen);
          return { len, tip: 0.14 + 0.52 * gather };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );

      for (const [tieDir, side] of [
        [tieL, -1],
        [tieR, 1],
      ] as const) {
        this.addScrunchie(tieDir, 0.25 * S, 0.056 * S, 1.13);
        const anchor = this.headSurfacePt(tieDir, new THREE.Vector3()).multiplyScalar(1.11);
        this.addVerletRope({
          anchor,
          nodes: 9,
          segLen: (isDrills ? 0.165 : 0.19) * S,
          baseRadius: (isDrills ? 0.27 : 0.31) * S,
          sy: isDrills ? 1.05 : 1.18,
          tubSegs: isDrills ? 34 : 26,
          radSegs: 12,
          profileKind: isDrills ? 'drill' : 'tail',
          helixSign: side,
          leanX: side * 0.65,
          leanZ: -0.35,
          phase: seed * 0.41 + side * 1.9,
          initialDir: new THREE.Vector3(side * 0.42, -0.84, -0.34),
        });
      }
      return;
    }

    // ------------------------------------------------------------------
    // BRAID (Gathered sleek scalp shell + top tie + long braided Verlet rope
    // + bottom ribbon bobble)
    // ------------------------------------------------------------------
    if (style === 'braid') {
      const tieDir = new THREE.Vector3(0, -0.14, -0.99).normalize();
      this.addShellFromField(
        18,
        (n) => {
          const back = Math.max(0, -n.z);
          const minY = -0.52 + 0.38 * (1 - back);
          const cover = ss(n.y, minY, minY + 0.26);
          const gather = Math.pow(Math.max(0, n.dot(tieDir)), 5);
          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          const fringe = computeFringeVolume(n, bangs, hasBand);
          const len = (0.068 + 0.18 * gather) * cover * (1 - faceOpen) + fringe * (1 - faceOpen);
          return { len, tip: 0.14 + 0.45 * gather };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );

      this.addScrunchie(tieDir, 0.24 * S, 0.055 * S, 1.10);
      const anchor = this.headSurfacePt(tieDir, new THREE.Vector3()).multiplyScalar(1.07);
      this.addVerletRope({
        anchor,
        nodes: 10,
        segLen: 0.175 * S,
        baseRadius: 0.24 * S,
        sy: 1.05,
        tubSegs: 34,
        radSegs: 12,
        profileKind: 'braid',
        leanX: 0,
        leanZ: -0.42,
        phase: seed * 0.29 + 0.8,
        gravityMul: 1.15,
        initialDir: new THREE.Vector3(0, -0.92, -0.38),
        addTipBobble: true,
      });
      return;
    }

    // ------------------------------------------------------------------
    // C · BOB (Reference C: smooth rounded crown + hanging jaw-framing
    // side locks + gentle inward tip tuck + crisp bangs!)
    // ------------------------------------------------------------------
    if (style === 'bob') {
      this.addShellFromField(
        24,
        (n, growDir) => {
          const horiz = Math.hypot(n.x, n.z);
          const fz = horiz > 1e-4 ? n.z / horiz : 0;
          let L = 0.088 * ss(n.y, -0.05, 0.48);
          const hang = (1 - ss(n.z, 0.34, 0.72)) * ss(horiz, 0.18, 0.46);
          const band = ss(0.54 - n.y, 0.0, 0.56) * (1 - ss(-n.y, 0.50, 0.88));
          L += 0.34 * hang * band;

          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          L *= 1 - faceOpen;
          L += computeFringeVolume(n, bangs, hasBand) * (1 - faceOpen * 0.7);

          // Wide, smooth downward blend so zero horizontal shelf ever appears!
          const hangW = ss(-n.y, -0.30, 0.18) * (1 - ss(fz, 0.34, 0.72));
          growDir.lerp(DOWN, hangW * 0.88).normalize();
          const tuck = ss(-n.y, 0.15, 0.62) * (1 - ss(fz, 0.35, 0.75));
          return { len: L, tip: Math.min(1, 0.15 + hangW * 0.72), tuck };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );
      return;
    }

    // ------------------------------------------------------------------
    // D · PIXIE / UNDERCUT SWEEP / FLUFFY CROWN
    // (Reference D smooth side-part / undercut / plush cloud crown on ONE
    // welded icosphere — zero seams!)
    // ------------------------------------------------------------------
    if (style === 'pixie' || style === 'undercut_sweep' || style === 'fluffy_crown') {
      if (style === 'fluffy_crown') {
        // Soft plush billowing curls all around crown & back
        const dirs = fibHemisphere(20, -0.18, rng, 0.32);
        const spread = 1.65 / Math.sqrt(3.8);
        const puffField = (n: THREE.Vector3): number => {
          let acc4 = 0;
          for (let i = 0; i < dirs.length; i++) {
            const c = Math.max(-1, Math.min(1, n.dot(dirs[i])));
            let w = 1 - Math.acos(c) / spread;
            if (w > 0) {
              w = Math.pow(w, 1.15);
              acc4 += w * w * w * w;
            }
          }
          return Math.pow(acc4, 0.25);
        };

        this.addShellFromField(
          20,
          (n) => {
            const back = Math.max(0, -n.z);
            const minY = -0.46 + 0.34 * (1 - back);
            const cover = ss(n.y, minY, minY + 0.30);
            const faceOpen = computeFaceOpen(n, bangs, hasBand);
            const puff = puffField(n);
            const crown = ss(n.y, -0.22, 0.32);
            const fringe = computeFringeVolume(n, bangs, hasBand);
            const len = (0.095 + 0.24 * crown * (0.45 + 0.55 * puff)) * cover * (1 - faceOpen) + fringe * (1 - faceOpen);
            return { len, tip: 0.2 + 0.65 * puff };
          },
          0.02,
          0.012,
          0.044,
          hasBand,
        );
        return;
      }

      const isUndercut = style === 'undercut_sweep';
      const partDir = new THREE.Vector3(isUndercut ? -0.58 : -0.44, 0.78, 0.32).normalize();
      this.addShellFromField(
        22,
        (n, growDir) => {
          const back = Math.max(0, -n.z);
          const shavedSide = isUndercut ? ss(-n.x, 0.15, 0.65) * (1 - ss(n.y, 0.20, 0.52)) : 0;
          const minY = -0.44 + 0.36 * (1 - back) + (isUndercut ? 0.22 * shavedSide : 0);
          const cover = ss(n.y, minY, minY + 0.28);

          const dPart = Math.acos(Math.max(-1, Math.min(1, n.dot(partDir))));
          const sweep = ss(dPart, 0.28, 1.18);
          const top = ss(n.y, 0.02, 0.46);
          const sweepSideDrape = isUndercut
            ? ss(n.x, 0.10, 0.72) * (1 - ss(n.z, 0.45, 0.78)) * ss(0.45 - n.y, 0.0, 0.48) * (1 - ss(-n.y, 0.48, 0.84))
            : 0;

          let L = (0.048 + (isUndercut ? 0.025 * (1 - shavedSide) : 0.036)) + (isUndercut ? 0.22 : 0.17) * top * sweep;
          L += 0.28 * sweepSideDrape;

          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          L = L * cover * (1 - faceOpen) + computeFringeVolume(n, bangs, hasBand) * (1 - faceOpen);

          if (sweepSideDrape > 0.02) {
            growDir.lerp(DOWN, sweepSideDrape * 0.85).normalize();
          }
          return { len: L, tip: Math.min(1, 0.18 + sweep * 0.58 + sweepSideDrape * 0.35) };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );
      return;
    }

    // ------------------------------------------------------------------
    // E · LONG UPGRADED (`hime` & `layered_warrior`)
    // FIXES THE E · LONG BLENDING ISSUE FROM THE REFERENCE!
    // Instead of stretching icosphere triangles 1.15 units across a harsh
    // equator shelf, we sculpt ONE silky-smooth upper/mid shell tapering
    // cleanly past the ears, and seamlessly tuck 5-7 overlapping Verlet
    // physics ribbon strands underneath the back/side shell rim so long
    // hair flows organically over shoulders & bust with ZERO crease!
    // ------------------------------------------------------------------
    if (style === 'hime' || style === 'layered_warrior') {
      const isWarrior = style === 'layered_warrior';
      const warriorDirs = isWarrior ? fibHemisphere(14, -0.05, rng, 0.30) : [];
      const wSpread = 1.55 / Math.sqrt(7.5);
      const warriorTuft = (n: THREE.Vector3): number => {
        if (!isWarrior) return 0;
        let acc4 = 0;
        for (let i = 0; i < warriorDirs.length; i++) {
          const c = Math.max(-1, Math.min(1, n.dot(warriorDirs[i])));
          let w = 1 - Math.acos(c) / wSpread;
          if (w > 0) {
            w = Math.pow(w, 1.3);
            acc4 += w * w * w * w;
          }
        }
        return Math.pow(acc4, 0.25);
      };

      // 1. Seamless upper + mid-length sculpted shell (ZERO equator crease!)
      this.addShellFromField(
        24,
        (n, growDir) => {
          const horiz = Math.hypot(n.x, n.z);
          const fz = horiz > 1e-4 ? n.z / horiz : 0;

          // Smooth continuous crown thickness flowing gently down past ear/jaw line
          let L = 0.085 * ss(n.y, -0.15, 0.45);
          const hang = (1 - ss(fz, 0.28, 0.64)) * ss(horiz, 0.18, 0.46);
          // Wide, gentle vertical bell curve — NO sudden equator jump!
          const smoothDrape = ss(0.62 - n.y, 0.0, 0.72) * (1 - ss(-n.y, 0.45, 0.85));
          L += (isWarrior ? 0.28 : 0.34) * hang * smoothDrape;

          // Classic cheek-framing hime sidelocks on left/right temples
          if (!isWarrior) {
            const sideLock =
              ss(Math.abs(n.x), 0.48, 0.76) *
              ss(n.z, -0.05, 0.42) *
              (1 - ss(n.z, 0.48, 0.72)) *
              ss(0.32 - n.y, 0.0, 0.48) *
              (1 - ss(-n.y, 0.55, 0.88));
            L += 0.22 * sideLock;
          } else {
            // Layered wolf-cut shaggy crown tufts
            const crownZone = ss(n.y, -0.12, 0.30);
            L += 0.30 * crownZone * warriorTuft(n);
          }

          const faceOpen = computeFaceOpen(n, bangs, hasBand);
          L *= 1 - faceOpen;
          L += computeFringeVolume(n, bangs, hasBand) * (1 - faceOpen * 0.75);

          // Ultra-wide downward blend (from n.y = +0.32 down to -0.32) -> 100% seamless silhouette!
          const hangW = ss(-n.y, -0.32, 0.32) * (1 - ss(fz, 0.26, 0.62));
          growDir.lerp(DOWN, hangW * 0.82).normalize();
          const tuck = !isWarrior ? ss(-n.y, 0.20, 0.65) * 0.35 : 0;
          return { len: L, tip: Math.min(1, 0.16 + hangW * 0.65), tuck };
        },
        0.02,
        0.012,
        0.044,
        hasBand,
      );

      // 2. Overlapping tucked Verlet physics back/side drape strands resting cleanly on bust!
      // Anchors tuck INSIDE the lower back shell rim so roots blend invisibly beneath the dome.
      const drapeAzimuths = isWarrior
        ? [-1.92, -2.35, -2.78, Math.PI, 2.78, 2.35, 1.92]
        : [-1.85, -2.28, -2.72, Math.PI, 2.72, 2.28, 1.85];
      for (let i = 0; i < drapeAzimuths.length; i++) {
        const az = drapeAzimuths[i];
        const sideFactor = Math.sin(az); // -1..+1
        const backFactor = -Math.cos(az); // +1 at dead back
        const anchorDir = new THREE.Vector3(
          Math.sin(az) * 0.94,
          -0.12 - 0.04 * backFactor,
          Math.cos(az) * 0.94,
        ).normalize();
        const anchor = this.headSurfacePt(anchorDir, new THREE.Vector3()).multiplyScalar(1.04);
        const isCenter = Math.abs(sideFactor) < 0.25;
        const lenScale = isWarrior
          ? isCenter
            ? 1.05
            : 0.82 + 0.16 * backFactor
          : isCenter
            ? 1.12
            : 0.96 + 0.12 * backFactor;

        this.addVerletRope({
          anchor,
          nodes: 8,
          segLen: 0.18 * lenScale * S,
          baseRadius: (isWarrior ? 0.25 : 0.30) * S,
          sy: 0.56, // wide ribbon-like cross section overlaps neighbor locks seamlessly!
          tubSegs: 22,
          radSegs: 10,
          profileKind: 'ribbon',
          leanX: sideFactor * 0.32,
          leanZ: -0.35 - 0.25 * backFactor,
          phase: seed * 0.23 + i * 0.95,
          gravityMul: 1.08,
          windMul: 0.9,
          initialDir: new THREE.Vector3(sideFactor * 0.22, -0.92, -0.32 * backFactor),
        });
      }
      return;
    }

    // ------------------------------------------------------------------
    // F · BUN (Reference F: sleek undercut/swept-back shell + sculpted
    // toon bun + tie band)
    // ------------------------------------------------------------------
    const bunDir = new THREE.Vector3(0, 0.58, -0.815).normalize();
    this.addShellFromField(
      18,
      (n) => {
        const back = Math.max(0, -n.z);
        const minY = -0.38 + 0.30 * (1 - back);
        const cover = ss(n.y, minY, minY + 0.34);
        const gather = Math.pow(Math.max(0, n.dot(bunDir)), 4.5);
        const sweep = ss(n.y, 0.04, 0.44);
        const faceOpen = computeFaceOpen(n, bangs, hasBand);
        const fringe = computeFringeVolume(n, bangs, hasBand);
        const len = (0.044 + 0.11 * sweep + 0.08 * gather) * cover * (1 - faceOpen) + fringe * (1 - faceOpen);
        return { len, tip: 0.14 + 0.45 * sweep + 0.3 * gather };
      },
      0.02,
      0.012,
      0.044,
      hasBand,
    );

    const bunGeo = new THREE.SphereGeometry(0.32 * S, 20, 16);
    const bunCount = bunGeo.attributes.position.count;
    const bunTip = new Float32Array(bunCount).fill(0.75);
    bunGeo.setAttribute('aTip', new THREE.BufferAttribute(bunTip, 1));
    this.disposables.push(bunGeo);

    const bunMesh = new THREE.Mesh(bunGeo, this.ropeMat);
    this.headSurfacePt(bunDir, bunMesh.position).multiplyScalar(1.24);
    bunMesh.scale.set(1.04, 0.86, 1.04);
    bunMesh.castShadow = true;
    this.bounceGroup.add(bunMesh);

    const bunOutline = new THREE.Mesh(bunGeo, this.ropeOutlineMat);
    bunOutline.position.copy(bunMesh.position);
    bunOutline.scale.copy(bunMesh.scale);
    bunOutline.userData.isInkOutline = true;
    this.bounceGroup.add(bunOutline);

    this.addScrunchie(bunDir, 0.25 * S, 0.055 * S, 1.15);
  }

  public setColors(rootColor: string, tipColor: string, scrunchieColor?: string): void {
    const baseCol = new THREE.Color(tipColor || rootColor || '#f5dc5c');
    const rootCol = new THREE.Color(rootColor || tipColor || '#c9a124');
    const blendedRoot = baseCol.clone().lerp(rootCol, 0.34);

    this.shellUniforms.uRootColor.value.copy(blendedRoot);
    this.shellUniforms.uTipColor.value.copy(baseCol);
    this.ropeUniforms.uRootColor.value.copy(blendedRoot);
    this.ropeUniforms.uTipColor.value.copy(baseCol);

    if (scrunchieColor) {
      this.accentMat.color.set(scrunchieColor);
    }
  }

  public applyImpulse(vx: number, vy: number, vz: number): void {
    this.crownVelZ += vx * 0.42;
    this.crownSquashVel += vy * 0.32;
    this.crownVelX += vz * 0.38;

    for (const s of this.ropes) {
      for (let i = 1; i < s.pts.length; i++) {
        const w = i / (s.pts.length - 1);
        // Inject velocity into Verlet previous position (opposite sign of delta!)
        s.prev[i].x -= vx * 0.012 * w;
        s.prev[i].y -= vy * 0.012 * w;
        s.prev[i].z -= vz * 0.012 * w;
      }
    }
  }

  public update(
    headSocket: THREE.Object3D,
    dt: number,
    opts?: SolidSculptedHairUpdateOpts,
  ): void {
    const frozen = Boolean(opts?.frozen);
    const wind = opts?.windStrength ?? 0.38;
    const t = opts?.timeSec ?? 0;
    const shoulderMul = opts?.shoulderWidthMul ?? 1.0;
    const torsoDepthMul = opts?.torsoDepthMul ?? 1.0;

    headSocket.getWorldPosition(this.curHeadWorldPos);
    headSocket.getWorldQuaternion(this.curHeadWorldQuat);

    if (!this.hasPrevTransform || frozen || dt <= 0) {
      this.prevHeadWorldPos.copy(this.curHeadWorldPos);
      this.prevHeadWorldQuat.copy(this.curHeadWorldQuat);
      this.hasPrevTransform = true;
      return;
    }

    const safeDt = Math.min(0.033, Math.max(0.002, dt));

    this.deltaPos.subVectors(this.curHeadWorldPos, this.prevHeadWorldPos);
    this.invHeadQuat.copy(this.curHeadWorldQuat).invert();
    this.localDeltaPos.copy(this.deltaPos).applyQuaternion(this.invHeadQuat);

    this.deltaQuat.copy(this.prevHeadWorldQuat).invert().multiply(this.curHeadWorldQuat);
    this.deltaEuler.setFromQuaternion(this.deltaQuat, 'YXZ');

    this.prevHeadWorldPos.copy(this.curHeadWorldPos);
    this.prevHeadWorldQuat.copy(this.curHeadWorldQuat);

    const linVelX = THREE.MathUtils.clamp(this.localDeltaPos.x / safeDt, -5, 5);
    const linVelY = THREE.MathUtils.clamp(this.localDeltaPos.y / safeDt, -5, 5);
    const linVelZ = THREE.MathUtils.clamp(this.localDeltaPos.z / safeDt, -5, 5);
    const angYawVel = THREE.MathUtils.clamp(this.deltaEuler.y / safeDt, -10, 10);

    // 1. Subtle whole-crown spring bounce
    const tgtCrownX = THREE.MathUtils.clamp(
      -linVelZ * 0.012 + Math.sin(t * 2.6) * 0.006 * wind,
      -0.042,
      0.042,
    );
    const tgtCrownZ = THREE.MathUtils.clamp(
      linVelX * 0.014 - angYawVel * 0.007 + Math.cos(t * 2.1) * 0.006 * wind,
      -0.045,
      0.045,
    );
    const tgtSquash = THREE.MathUtils.clamp(-linVelY * 0.015, -0.038, 0.038);

    const kCrown = 115;
    const cCrown = 15;
    this.crownVelX += ((tgtCrownX - this.crownRotX) * kCrown - this.crownVelX * cCrown) * safeDt;
    this.crownRotX = THREE.MathUtils.clamp(this.crownRotX + this.crownVelX * safeDt, -0.045, 0.045);

    this.crownVelZ += ((tgtCrownZ - this.crownRotZ) * kCrown - this.crownVelZ * cCrown) * safeDt;
    this.crownRotZ = THREE.MathUtils.clamp(this.crownRotZ + this.crownVelZ * safeDt, -0.048, 0.048);

    this.crownSquashVel += ((tgtSquash - this.crownSquash) * 145 - this.crownSquashVel * 16) * safeDt;
    this.crownSquash = THREE.MathUtils.clamp(this.crownSquash + this.crownSquashVel * safeDt, -0.042, 0.042);

    this.bounceGroup.rotation.set(this.crownRotX, 0, this.crownRotZ);
    this.bounceGroup.scale.set(
      1 - this.crownSquash * 0.4,
      1 + this.crownSquash,
      1 - this.crownSquash * 0.4,
    );

    // 2. Live Verlet physics strands (ponytail, twintails, drills, braid, long hair drape)
    if (this.ropes.length === 0) return;

    const damp = 0.945;
    const dt2 = safeDt * safeDt;
    const baseGy = -6.8;
    const inertiaX = -linVelX * 1.45 - angYawVel * 0.35;
    const inertiaY = -linVelY * 1.35;
    const inertiaZ = -linVelZ * 1.55;

    for (let si = 0; si < this.ropes.length; si++) {
      const s = this.ropes[si];
      const wx = Math.sin(t * 2.1 + s.phase) * 1.65 * wind * s.windMul;
      const wz = Math.cos(t * 1.55 + s.phase * 1.4) * 1.25 * wind * s.windMul;
      const ax = s.leanX + wx + inertiaX;
      const ay = baseGy * s.gravityMul + inertiaY;
      const az = s.leanZ + wz + inertiaZ;

      for (let i = 1; i < s.pts.length; i++) {
        const p = s.pts[i];
        const q = s.prev[i];
        const vx = THREE.MathUtils.clamp((p.x - q.x) * damp, -0.045, 0.045);
        const vy = THREE.MathUtils.clamp((p.y - q.y) * damp, -0.045, 0.045);
        const vz = THREE.MathUtils.clamp((p.z - q.z) * damp, -0.045, 0.045);
        q.copy(p);
        p.set(p.x + vx + ax * dt2, p.y + vy + ay * dt2, p.z + vz + az * dt2);
      }

      s.pts[0].copy(s.anchor);

      for (let iter = 0; iter < 4; iter++) {
        for (let i = 0; i < s.pts.length - 1; i++) {
          const a = s.pts[i];
          const b = s.pts[i + 1];
          const d = a.distanceTo(b) || 1e-6;
          const diff = (d - s.segLen) / d;
          _ftTmp.subVectors(b, a);
          if (i === 0) {
            b.addScaledVector(_ftTmp, -diff);
          } else {
            a.addScaledVector(_ftTmp, diff * 0.5);
            b.addScaledVector(_ftTmp, -diff * 0.5);
          }
        }

        for (let i = 1; i < s.pts.length; i++) {
          this.collidePointWithHeadAndBust(s.pts[i], shoulderMul, torsoDepthMul);
        }
      }

      fillRopeTubeZeroGC(s);
      (s.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (s.geo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.ropes.length = 0;
  }
}
