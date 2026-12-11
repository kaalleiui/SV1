import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createToonGradient,
  sharedOutlineBoilAmp,
  sharedOutlineBoilTime,
  sharedOutlineResolution,
} from './shaders';

// ============================================================================
// V2 3D VERLET ANIME HAIR SYSTEM (10 SCULPTED STYLES + BALD, NO SIDE PONYTAIL)
// - Solid tail core + wrapped surface clumps + scrunchies/bows
// - 6-cut bangs library with forehead/3D-face & headband anti-clipping clearance
// - Multi-spine Verlet cage with ellipsoid head + torso anti-clipping solver
// - Studio Plan B Ben-Day halftone shadow shader + matching screen-space lineart
// - Deterministic seed + Randomize helpers for effortless background extras
// ============================================================================

export type VerletHairStyleId =
  | 'bob'
  | 'spiky'
  | 'messy'
  | 'pixie'
  | 'undercut_sweep'
  | 'layered_warrior'
  | 'fluffy_crown'
  | 'hime'
  | 'ponytail'
  | 'twintails'
  | 'drills'
  | 'braid'
  | 'bun'
  | 'bald';

export type BangsPresetId =
  | 'swept'
  | 'blunt'
  | 'curtain'
  | 'choppy'
  | 'wispy'
  | 'deeppart';

export interface VerletHairSculptParams {
  seed: number;
  bangs: BangsPresetId;
  density: number;
  sweepGravity: number;
  curl: number;
  tipFlick: number;
  bangLength: number;
  bangHug: number;
  tailLength: number;
  tailVolume: number;
  tailDroop: number;
  clumpCount: number;
  hairLength: number;
  flex: number;
}

export const DEFAULT_VERLET_HAIR_PARAMS: VerletHairSculptParams = {
  seed: 11,
  bangs: 'swept',
  density: 1.0,
  sweepGravity: 1.0,
  curl: 0.90,
  tipFlick: 0.50,
  bangLength: 0.72,
  bangHug: 0.76,
  tailLength: 1.0,
  tailVolume: 1.0,
  tailDroop: 1.0,
  clumpCount: 6,
  hairLength: 1.0,
  flex: 1.0,
};

export interface VerletHairConfig {
  style: VerletHairStyleId;
  /** Shadow / darker tone (compatible with rootColor) */
  rootColor: string;
  /** Base / main bright hair color (compatible with tipColor) */
  tipColor: string;
  /** Scrunchie / ribbon / tie accent color */
  scrunchieColor?: string;
  headRx?: number;
  headRy?: number;
  headRz?: number;
  /** Extra headband clearance mode so forehead bangs & heart emblem never clip */
  hasHeadband?: boolean;
  /** Keep studio Plan B Ben-Day halftone shadow shader (default true) */
  halftoneShadow?: boolean;
  /** Screen-space ink outline width in pixels matching studio lineart (default 2.05) */
  outlineWidthPx?: number;
  /** Optional sculpt/seed overrides */
  params?: Partial<VerletHairSculptParams>;
}

export interface VerletHairUpdateOptions {
  frozen?: boolean;
  windStrength?: number;
  gravity?: number;
  timeSec?: number;
  snapToRest?: boolean;
  headbandPadding?: number;
  /** Live body-type shoulder width multiplier for long-hair shoulder draping */
  shoulderWidthMul?: number;
  /** Live body-type torso depth multiplier */
  torsoDepthMul?: number;
}

export const NON_BALD_HAIR_STYLES: VerletHairStyleId[] = [
  'bob',
  'spiky',
  'messy',
  'pixie',
  'undercut_sweep',
  'layered_warrior',
  'fluffy_crown',
  'hime',
  'ponytail',
  'twintails',
  'drills',
  'braid',
  'bun',
];

export const BANGS_PRESET_ORDER: BangsPresetId[] = [
  'swept',
  'blunt',
  'curtain',
  'choppy',
  'wispy',
  'deeppart',
];

interface BangsCfg {
  label: string;
  count: number;
  span: number;
  part: number;
  length: number;
  stretch: number;
  width: number;
  sweep: number;
  curl: number;
  blunt: number;
  hug: number;
  centerBonus: number;
  panel?: boolean;
  tilt?: number;
  heavy?: number;
}

export const BANGS_PRESETS: Record<BangsPresetId, BangsCfg> = {
  swept: {
    label: 'Side Swept',
    count: 9,
    span: 0.88,
    part: 0.0,
    length: 0.72,
    stretch: 0.20,
    width: 0.165,
    sweep: 1.0,
    curl: 0.85,
    blunt: 0,
    hug: 0.72,
    centerBonus: 0.10,
  },
  blunt: {
    label: 'Straight Blunt',
    count: 12,
    span: 0.82,
    part: 0.0,
    length: 0.56,
    stretch: 0.03,
    width: 0.105,
    sweep: 0.10,
    curl: 0.18,
    blunt: 0.8,
    hug: 0.94,
    centerBonus: 0.0,
    panel: true,
  },
  curtain: {
    label: 'Center Curtain',
    count: 10,
    span: 0.95,
    part: 0.0,
    length: 0.78,
    stretch: 0.16,
    width: 0.16,
    sweep: 1.9,
    curl: 1.15,
    blunt: 0,
    hug: 0.66,
    centerBonus: 0.08,
  },
  choppy: {
    label: 'Choppy',
    count: 10,
    span: 0.86,
    part: 0.04,
    length: 0.68,
    stretch: 0.28,
    width: 0.17,
    sweep: 0.7,
    curl: 0.55,
    blunt: 0.35,
    hug: 0.78,
    centerBonus: 0.05,
    tilt: 0.35,
  },
  wispy: {
    label: 'Wispy',
    count: 6,
    span: 0.90,
    part: 0.0,
    length: 0.80,
    stretch: 0.30,
    width: 0.095,
    sweep: 0.85,
    curl: 0.80,
    blunt: 0,
    hug: 0.74,
    centerBonus: 0.08,
  },
  deeppart: {
    label: 'Deep Side Part',
    count: 9,
    span: 1.02,
    part: 0.42,
    length: 0.76,
    stretch: 0.20,
    width: 0.165,
    sweep: 1.5,
    curl: 1.0,
    blunt: 0,
    hug: 0.70,
    centerBonus: 0.05,
    heavy: 0.3,
  },
};

export interface StyleMetaEntry {
  name: string;
  title: string;
  tagline: string;
  defaultBangs: BangsPresetId;
  mob: ['skirt' | 'radial', number, number];
}

export const VERLET_HAIR_STYLE_META: Record<VerletHairStyleId, StyleMetaEntry> = {
  bob: {
    name: 'S-Curve Bob',
    title: 'Asymmetrical S-Curve Bob',
    tagline: 'Off-center part + outward-wound bell shell + S-curve curtains',
    defaultBangs: 'swept',
    mob: ['skirt', 0, 1.85],
  },
  spiky: {
    name: 'Spiky Anime',
    title: 'Spiky Anime',
    tagline: 'Golden-angle flow-field blades + forehead-hugging fringe',
    defaultBangs: 'swept',
    mob: ['radial', 1.04, 0.75],
  },
  messy: {
    name: 'Messy Tousled',
    title: 'Messy Tousled',
    tagline: 'Multi-directional curly blades + layered choppy bangs',
    defaultBangs: 'choppy',
    mob: ['radial', 1.04, 0.75],
  },
  pixie: {
    name: 'Pixie + Ahoge',
    title: 'Short Pixie + Ahoge',
    tagline: 'Close-cropped flow blades + one springy cowlick',
    defaultBangs: 'choppy',
    mob: ['radial', 1.03, 0.45],
  },
  hime: {
    name: 'Hime Long',
    title: 'Hime Cut (Long)',
    tagline: 'Blunt bangs + straight cheek locks + draped solid back sheet',
    defaultBangs: 'blunt',
    mob: ['skirt', 0, 2.6],
  },
  ponytail: {
    name: 'High Ponytail',
    title: 'High Ponytail',
    tagline: 'Gathered skull clumps + solid teardrop tail & scrunchie',
    defaultBangs: 'swept',
    mob: ['radial', 1.08, 0.5],
  },
  twintails: {
    name: 'Twin-Tails',
    title: 'Twin-Tails',
    tagline: 'Parted fringe + two independent solid tails with bows',
    defaultBangs: 'curtain',
    mob: ['radial', 1.08, 0.5],
  },
  drills: {
    name: 'Drill Ringlets',
    title: 'Drill Ringlets',
    tagline: 'Spiral ribbons wound on solid cones (ojou-sama twintails)',
    defaultBangs: 'blunt',
    mob: ['radial', 1.08, 0.5],
  },
  braid: {
    name: 'Braid',
    title: 'Braid',
    tagline: 'Nape gather + alternating tilted plaits + end tie',
    defaultBangs: 'blunt',
    mob: ['radial', 1.08, 0.6],
  },
  bun: {
    name: 'Messy Bun',
    title: 'Messy Bun',
    tagline: 'Topknot sphere cluster + loose wisps + fringe',
    defaultBangs: 'wispy',
    mob: ['radial', 1.06, 0.32],
  },
  undercut_sweep: {
    name: 'Undercut Sweep',
    title: 'Asymmetrical Undercut Sweep',
    tagline: 'Spider-Verse inspired deep side-swept layered clumps + tapered undercut',
    defaultBangs: 'deeppart',
    mob: ['skirt', 0, 1.72],
  },
  layered_warrior: {
    name: 'Layered Warrior',
    title: 'Layered Faceted Warrior',
    tagline: 'Sharp windswept faceted crown tufts, cheek locks & layered nape spikes',
    defaultBangs: 'choppy',
    mob: ['radial', 1.03, 0.72],
  },
  fluffy_crown: {
    name: 'Fluffy Crown',
    title: 'Volumetric Fluffy Crown',
    tagline: 'Plush layered 3D turnaround crown volume + soft sculpted side tufts',
    defaultBangs: 'curtain',
    mob: ['radial', 1.04, 0.56],
  },
  bald: {
    name: 'No Hair',
    title: 'No Hair',
    tagline: 'Clean classic stickman silhouette',
    defaultBangs: 'swept',
    mob: ['radial', 1.04, 0.5],
  },
};

// ============================================================================
// 1. DETERMINISTIC PRNG & RANDOMIZE FUNCTIONS (FOR EXTRAS & VARIATIONS)
// ============================================================================
function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns a random deterministic flow seed in [1..999]. */
export function randomizeHairSeed(): number {
  return Math.floor(Math.random() * 999) + 1;
}

export interface RandomizedExtraHairResult {
  style: VerletHairStyleId;
  bangs: BangsPresetId;
  seed: number;
  params: Partial<VerletHairSculptParams>;
}

/**
 * Generates a complete randomized hairstyle recipe (excluding side ponytail & bald)
 * so creating varied background extras for episodes takes a single call.
 */
export function randomizeExtraHairPreset(customSeed?: number): RandomizedExtraHairResult {
  const seed = customSeed ?? randomizeHairSeed();
  const rng = mulberry32(seed * 7919 + 131);
  const style = NON_BALD_HAIR_STYLES[Math.floor(rng() * NON_BALD_HAIR_STYLES.length)];
  const bangs = BANGS_PRESET_ORDER[Math.floor(rng() * BANGS_PRESET_ORDER.length)];
  return {
    style,
    bangs,
    seed,
    params: {
      seed,
      bangs,
      density: Number((0.85 + rng() * 0.35).toFixed(2)),
      sweepGravity: Number((0.82 + rng() * 0.36).toFixed(2)),
      curl: Number((0.65 + rng() * 0.55).toFixed(2)),
      tipFlick: Number((0.30 + rng() * 0.45).toFixed(2)),
      bangLength: Number((0.60 + rng() * 0.24).toFixed(2)),
      bangHug: Number((0.72 + rng() * 0.16).toFixed(2)),
      tailLength: Number((0.85 + rng() * 0.35).toFixed(2)),
      tailVolume: Number((0.88 + rng() * 0.30).toFixed(2)),
      hairLength: Number((0.85 + rng() * 0.35).toFixed(2)),
      flex: Number((0.85 + rng() * 0.40).toFixed(2)),
    },
  };
}

// ============================================================================
// 2. GEOMETRY MATH & MERGE HELPERS
// ============================================================================
const sstep = (a: number, b: number, x: number): number => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function tangentProject(v: THREE.Vector3, n: THREE.Vector3): THREE.Vector3 {
  return v.clone().addScaledVector(n, -v.dot(n));
}

function perpTo(t: THREE.Vector3): THREE.Vector3 {
  const a = Math.abs(t.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  return a.addScaledVector(t, -a.dot(t)).normalize();
}

// +Z = front, +X = viewer's right
function sphereDir(phi: number, az: number): THREE.Vector3 {
  return new THREE.Vector3(
    Math.sin(phi) * Math.sin(az),
    Math.cos(phi),
    Math.sin(phi) * Math.cos(az),
  );
}

function hairlinePhi(az: number, front = 0.27, back = 0.70): number {
  const frontMask = Math.pow(Math.max(0, Math.cos(az)), 1.4);
  return THREE.MathUtils.lerp(back * Math.PI, front * Math.PI, frontMask);
}

function normalizeAndMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  const normalized: THREE.BufferGeometry[] = [];
  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      const count = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Strip any stray attributes so mergeGeometries never fails
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    normalized.push(g);
    raw.dispose();
  }
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

// ============================================================================
// 3. CORE RIBBON / BLADE STRIP SWEEPER & SKULL CAP
// ============================================================================
function sweepStrip(
  points: THREE.Vector3[],
  normalHints: THREE.Vector3[],
  halfW: number[],
  halfT: number[],
  { radial = 6, flattenInner = 0.4 } = {},
): THREE.BufferGeometry {
  const n = points.length;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const W = new THREE.Vector3();

  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    T.subVectors(b, a);
    if (T.lengthSq() < 1e-10) T.set(0, -1, 0);
    else T.normalize();

    N.copy(normalHints[i]);
    N.addScaledVector(T, -N.dot(T));
    if (N.lengthSq() < 1e-8) N.copy(perpTo(T));
    N.normalize();
    W.crossVectors(T, N).normalize();

    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const x = Math.cos(th) * halfW[i];
      let y = Math.sin(th) * halfT[i];
      if (y < 0) y *= flattenInner;

      pos.push(
        points[i].x + W.x * x + N.x * y,
        points[i].y + W.y * x + N.y * y,
        points[i].z + W.z * x + N.z * y,
      );
      uvs.push(j / radial, i / Math.max(1, n - 1));
    }
  }

  const ring = radial + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * ring + j;
      const b = (i + 1) * ring + j;
      const c = (i + 1) * ring + j + 1;
      const d = i * ring + j + 1;
      idx.push(a, b, d, b, c, d);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeBlade(
  rootDir: THREE.Vector3,
  aim: THREE.Vector3,
  R: number,
  {
    length,
    halfWidth,
    lift,
    yaw,
    tipPitch,
    taper = 0.9,
    segs = 9,
    thickness = 0.32,
  }: {
    length: number;
    halfWidth: number;
    lift: number;
    yaw: number;
    tipPitch: number;
    taper?: number;
    segs?: number;
    thickness?: number;
  },
): THREE.BufferGeometry {
  const n = rootDir.clone().normalize();
  const aimT = tangentProject(aim, n);
  if (aimT.lengthSq() < 1e-6) aimT.copy(perpTo(n));
  aimT.normalize();

  const T = aimT
    .clone()
    .multiplyScalar(Math.cos(lift))
    .addScaledVector(n, Math.sin(lift))
    .normalize();
  const p = n.clone().multiplyScalar(R * 1.01);
  const step = length / segs;

  const pts: THREE.Vector3[] = [];
  const hints: THREE.Vector3[] = [];
  const hw: number[] = [];
  const ht: number[] = [];
  const cum = (t: number) => Math.pow(t, 1.7);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;

    const q = p.clone();
    const minR = R * 1.045;
    if (i > 0 && q.length() < minR) q.setLength(minR);
    pts.push(q);
    hints.push(q.clone().normalize());

    const w = Math.max(0.004 * R, halfWidth * Math.pow(1 - t, taper));
    hw.push(w);
    ht.push(w * thickness);

    if (i === segs) break;

    const N = hints[i].clone().addScaledVector(T, -hints[i].dot(T)).normalize();
    const W = new THREE.Vector3().crossVectors(T, N).normalize();
    const dt = cum((i + 1) / segs) - cum(t);

    T.applyAxisAngle(N, yaw * dt);
    T.applyAxisAngle(W, tipPitch * dt - (lift * 0.35) / segs);
    T.normalize();

    p.addScaledVector(T, step);
  }

  return sweepStrip(pts, hints, hw, ht);
}

// Skull cap base shell (outward counter-clockwise winding, strictly above brow line)
function buildCap(R: number, segsU = 44, segsV = 18, hasHeadband = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const frontLimit = hasHeadband ? 0.24 : 0.26;
  const capRadius = hasHeadband ? R * 1.048 : R * 1.056;
  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    for (let iu = 0; iu <= segsU; iu++) {
      const az = (iu / segsU) * Math.PI * 2;
      const phi = v * hairlinePhi(az, frontLimit, 0.70);
      const d = sphereDir(phi, az).multiplyScalar(capRadius);
      pos.push(d.x, d.y, d.z);
      uvs.push(0.25, v * 0.5);
    }
  }
  const row = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * row + iu;
      const b = (iv + 1) * row + iu;
      const c = b + 1;
      const d = a + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ============================================================================
// 4. DOUBLE-SIDED CLOSED SHELL BUILDER (For Hime Back Sheet & Blunt Bangs Panel)
// ============================================================================
function buildShell(
  fn: (u: number, v: number) => THREE.Vector3,
  nu: number,
  nv: number,
  thick: number,
  hint: (p: THREE.Vector3) => THREE.Vector3,
): THREE.BufferGeometry {
  const W = nu + 1;
  const G: THREE.Vector3[][] = [];
  const N: THREE.Vector3[][] = [];
  for (let i = 0; i <= nv; i++) {
    const row: THREE.Vector3[] = [];
    for (let j = 0; j <= nu; j++) row.push(fn(j / nu, i / nv));
    G.push(row);
    N.push([]);
  }
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  for (let i = 0; i <= nv; i++) {
    for (let j = 0; j <= nu; j++) {
      du.subVectors(G[i][Math.min(nu, j + 1)], G[i][Math.max(0, j - 1)]);
      dv.subVectors(G[Math.min(nv, i + 1)][j], G[Math.max(0, i - 1)][j]);
      const n = new THREE.Vector3().crossVectors(du, dv);
      if (n.lengthSq() < 1e-10) n.set(0, 0, -1);
      N[i].push(n.normalize());
    }
  }
  const mi = nv >> 1;
  const mj = nu >> 1;
  const flip = N[mi][mj].dot(hint(G[mi][mj])) < 0;
  if (flip) {
    for (let i = 0; i <= nv; i++) {
      for (let j = 0; j <= nu; j++) N[i][j].negate();
    }
  }

  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const half = thick * 0.5;
  for (let pass = 0; pass < 2; pass++) {
    const sgn = pass === 0 ? 1 : -1;
    for (let i = 0; i <= nv; i++) {
      for (let j = 0; j <= nu; j++) {
        const p = G[i][j];
        const n = N[i][j];
        pos.push(p.x + n.x * half * sgn, p.y + n.y * half * sgn, p.z + n.z * half * sgn);
        uvs.push(j / nu, i / nv);
      }
    }
  }
  const inner = W * (nv + 1);

  const pushQuad = (a: number, b: number, c: number, d: number, wx: number, wy: number, wz: number) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const dot = (uy * vz - uz * vy) * wx + (uz * vx - ux * vz) * wy + (ux * vy - uy * vx) * wz;
    if (dot >= 0) idx.push(a, b, d, b, c, d);
    else idx.push(a, d, b, b, d, c);
  };

  for (let i = 0; i < nv; i++) {
    for (let j = 0; j < nu; j++) {
      const a = i * W + j, b = (i + 1) * W + j, c = b + 1, d = a + 1;
      const n = N[i][j];
      pushQuad(a, b, c, d, n.x, n.y, n.z);
      pushQuad(inner + a, inner + b, inner + c, inner + d, -n.x, -n.y, -n.z);
    }
  }
  const away = new THREE.Vector3();
  for (let j = 0; j < nu; j++) {
    away.subVectors(G[0][j], G[1][j]);
    pushQuad(j, j + 1, inner + j + 1, inner + j, away.x, away.y, away.z);
    away.subVectors(G[nv][j], G[nv - 1][j]);
    const a = nv * W + j;
    pushQuad(a, a + 1, inner + a + 1, inner + a, away.x, away.y, away.z);
  }
  for (let i = 0; i < nv; i++) {
    away.subVectors(G[i][0], G[i][1]);
    const a = i * W;
    pushQuad(a, a + W, inner + a + W, inner + a, away.x, away.y, away.z);
    away.subVectors(G[i][nu], G[i][nu - 1]);
    const b = i * W + nu;
    pushQuad(b, b + W, inner + b + W, inner + b, away.x, away.y, away.z);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ============================================================================
// 5. BANGS LIBRARY (6 CUTS + ANTI-CLIPPING CLEARANCE FOR 3D FACE & HEADBAND)
// ============================================================================
function buildBangsPanel(R: number, cfg: BangsCfg, part: number, hasHeadband: boolean): THREE.BufferGeometry {
  const span = Math.min(1.18, cfg.span * 1.02);
  const bandClear = hasHeadband ? 0.085 : 0.04;
  const surf = (u: number, v: number) => {
    const az = part + (u * 2 - 1) * span;
    const edge = Math.abs(u * 2 - 1);
    const phiTop = Math.PI * 0.125;
    const phiBot = Math.PI * (0.265 + 0.15 * edge * edge);
    const phi = THREE.MathUtils.lerp(phiTop, phiBot, v);
    const r = R * (1.038 + bandClear * v + 0.012 * Math.sin(u * Math.PI));
    return sphereDir(phi, az).multiplyScalar(r);
  };
  return buildShell(surf, 30, 14, 0.042 * R, (p) => p.clone().normalize());
}

function buildBangs(
  R: number,
  rng: () => number,
  key: BangsPresetId,
  {
    bangLength = 0.72,
    bangHug = 0.76,
    partAz = 0.0,
    curlStrength = 0.75,
    tipFlick = 0.35,
    hasHeadband = false,
  }: {
    bangLength?: number;
    bangHug?: number;
    partAz?: number;
    curlStrength?: number;
    tipFlick?: number;
    hasHeadband?: boolean;
  } = {},
): THREE.BufferGeometry[] {
  const cfg = BANGS_PRESETS[key] || BANGS_PRESETS.swept;
  const geos: THREE.BufferGeometry[] = [];
  const lenMul = (bangLength / 0.72) * (hasHeadband ? 0.84 : 1.0);
  const hugMul = bangHug / 0.76;
  const n = Math.max(3, cfg.count);
  const part = partAz + cfg.part * 0.55;

  if (cfg.panel && !hasHeadband) {
    geos.push(buildBangsPanel(R, cfg, part, hasHeadband));
  }

  for (let k = 0; k < n; k++) {
    const s = n === 1 ? 0 : (k / (n - 1)) * 2 - 1;
    let az = part + s * cfg.span;

    // When wearing the green heart headband, gently part center bangs left/right
    // so the 3D heart emblem stays proudly visible with zero clipping!
    if (hasHeadband && Math.abs(az) < 0.24) {
      az = (az < 0 ? -1 : 1) * (0.24 + Math.abs(az) * 0.45);
    }

    const phi = Math.PI * 0.15 + Math.abs(s) * 0.055;
    const u = sphereDir(phi, az);

    const dPhi = sphereDir(phi + 0.01, az).sub(u).normalize();
    const dAz = sphereDir(phi, az + 0.01).sub(u).normalize();
    const side = Math.sign(az - part) || 1;
    const heavy = cfg.heavy ? 1 + cfg.heavy * Math.max(0, s * side) : 1;
    const sweepBoost = hasHeadband ? Math.max(1.15, cfg.sweep) : cfg.sweep;
    const aim = dPhi
      .multiplyScalar(1.0)
      .addScaledVector(dAz, side * (0.28 + Math.abs(s) * 0.75) * sweepBoost);

    let len =
      R *
      (cfg.length + rng() * cfg.stretch + (1 - Math.abs(s)) * cfg.centerBonus) *
      lenMul *
      heavy;
    if (cfg.tilt) len *= 1 + cfg.tilt * 0.35 * s;
    const halfW = R * cfg.width * (0.9 + rng() * 0.2);
    const hug = Math.min(1, cfg.hug * hugMul);
    const segs = 12;
    const pts: THREE.Vector3[] = [];
    const hints: THREE.Vector3[] = [];
    const hw: number[] = [];
    const ht: number[] = [];

    const nrm = u.clone().normalize();
    const aimT = tangentProject(aim, nrm).normalize();
    const initLift = hasHeadband ? 0.24 : 0.16;
    const T = aimT
      .clone()
      .multiplyScalar(Math.cos(initLift))
      .addScaledVector(nrm, Math.sin(initLift))
      .normalize();
    const p = nrm.clone().multiplyScalar(R * 1.025);
    const stepLen = len / segs;
    const yaw = -side * (cfg.curl * curlStrength * 0.85 + (rng() - 0.5) * 0.42);

    // Extra radial clearance over 3D eyebrows (+0.075) and headband strap (+0.145)
    const radialPad = hasHeadband ? 0.14 : 0.068;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const q = p.clone();
      const targetR = R * (1.035 + radialPad * Math.sin(t * Math.PI * 0.85) + 0.025 * t);
      if (i > 0) {
        const curLen = q.length();
        const desiredLen = Math.max(targetR, THREE.MathUtils.lerp(curLen, targetR, hug));
        q.setLength(desiredLen);
      }

      pts.push(q);
      hints.push(q.clone().normalize());

      let w: number;
      if (cfg.blunt > 0) w = halfW * (1 - cfg.blunt * 0.45 * Math.pow(t, 1.5));
      else w = halfW * Math.pow(1 - t, 0.82);
      w = Math.max(0.004 * R, w);
      hw.push(w);
      ht.push(Math.max(0.003 * R, w * 0.32));

      if (i === segs) break;

      const N = hints[i].clone().addScaledVector(T, -hints[i].dot(T)).normalize();
      const W = new THREE.Vector3().crossVectors(T, N).normalize();
      const dt = 1 / segs;
      T.applyAxisAngle(N, yaw * dt * 1.35);
      const contourPitch = t < 0.7 ? -0.48 : tipFlick * (cfg.blunt > 0 ? 0.25 : 1);
      T.applyAxisAngle(W, contourPitch * dt);
      T.normalize();
      p.addScaledVector(T, stepLen);
    }

    geos.push(sweepStrip(pts, hints, hw, ht));
  }
  return geos;
}

// ============================================================================
// 6. SCULPTED CLUMP HELPER & ASYMMETRICAL S-CURVE BOB
// ============================================================================
function createSculptedClump(
  points: THREE.Vector3[],
  widths: number[],
  thicknesses: number[],
  options: {
    radialSegs?: number;
    lengthSegs?: number;
    crownLift?: number;
    flattenInner?: number;
    twistAngle?: number;
    edgeCrease?: number;
  } = {},
): THREE.BufferGeometry {
  const {
    radialSegs = 12,
    lengthSegs = 26,
    crownLift = 0.0,
    flattenInner = 0.45,
    twistAngle = 0.0,
    edgeCrease = 0.15,
  } = options;

  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.45);
  const frames = curve.computeFrenetFrames(lengthSegs, false);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const p0 = curve.getPointAt(0);
  const initT = frames.tangents[0].clone().normalize();
  let refN = p0.clone();
  if (refN.lengthSq() < 1e-5) refN.set(0, 1, 0);
  refN.sub(initT.clone().multiplyScalar(refN.dot(initT))).normalize();
  if (refN.lengthSq() < 1e-5) refN.set(0, 0, 1);

  const prevT = initT.clone();
  const prevN = refN.clone();

  for (let i = 0; i <= lengthSegs; i++) {
    const t = i / lengthSegs;
    const pos = curve.getPointAt(t);
    const T = frames.tangents[i].clone().normalize();

    const rotAxis = new THREE.Vector3().crossVectors(prevT, T);
    if (rotAxis.lengthSq() > 1e-8) {
      rotAxis.normalize();
      const angle = Math.acos(THREE.MathUtils.clamp(prevT.dot(T), -1, 1));
      prevN.applyAxisAngle(rotAxis, angle).normalize();
    }
    prevN.sub(T.clone().multiplyScalar(prevN.dot(T))).normalize();
    prevT.copy(T);

    const B = new THREE.Vector3().crossVectors(T, prevN).normalize();
    const N = prevN.clone();

    const twist = twistAngle * t;
    const cosTw = Math.cos(twist);
    const sinTw = Math.sin(twist);
    const rotN = N.clone().multiplyScalar(cosTw).addScaledVector(B, sinTw);
    const rotB = B.clone().multiplyScalar(cosTw).addScaledVector(N, -sinTw);

    const wIdx = t * (widths.length - 1);
    const w0 = Math.floor(wIdx);
    const w1 = Math.min(widths.length - 1, w0 + 1);
    const halfW = THREE.MathUtils.lerp(widths[w0], widths[w1], wIdx - w0);

    const thIdx = t * (thicknesses.length - 1);
    const th0 = Math.floor(thIdx);
    const th1 = Math.min(thicknesses.length - 1, th0 + 1);
    const halfTh = THREE.MathUtils.lerp(thicknesses[th0], thicknesses[th1], thIdx - th0);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;

      const localX = Math.cos(theta) * halfW;
      let localY = Math.sin(theta) * halfTh;

      if (localY < 0) localY *= flattenInner;
      if (localY > 0) localY += Math.pow(Math.max(0, Math.sin(theta)), 2.2) * edgeCrease * halfTh;
      localY += crownLift * Math.sin(Math.PI * Math.min(1, t * 2.2));

      const vPos = pos.clone().addScaledVector(rotB, localX).addScaledVector(rotN, localY);

      positions.push(vPos.x, vPos.y, vPos.z);
      uvs.push(u, t);
    }
  }

  const ringVerts = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildAsymmetricalSCurveBob(
  R = 1.0,
  opts: {
    partX?: number;
    bellFlare?: number;
    curtainSweep?: number;
    bangLength?: number;
  } = {},
): THREE.BufferGeometry | null {
  const {
    partX = -0.22 * R,
    bellFlare = 1.0,
    curtainSweep = 1.0,
    bangLength = 1.0,
  } = opts;

  const parts: THREE.BufferGeometry[] = [];
  const heavySign = partX <= 0 ? 1 : -1;
  const oppSign = -heavySign;

  // A. Sculpted Rounded Back & Crown Bob Bell Shell (CCW outward winding)
  const capSegsU = 40;
  const capSegsV = 28;
  const capPos: number[] = [];
  const capUvs: number[] = [];
  const capIdx: number[] = [];

  for (let iv = 0; iv <= capSegsV; iv++) {
    const v = iv / capSegsV;
    for (let iu = 0; iu <= capSegsU; iu++) {
      const u = iu / capSegsU;
      const azimuth = u * Math.PI * 2;
      const sinA = Math.sin(azimuth);
      const cosA = Math.cos(azimuth);

      const frontMask = Math.pow(Math.max(0, cosA), 1.4);
      const maxPhi = THREE.MathUtils.lerp(Math.PI * 0.72, Math.PI * 0.25, frontMask);
      const phi = v * maxPhi;

      const flare = Math.sin(v * Math.PI * 0.82) * (0.14 * bellFlare) * R * (1.0 - 0.55 * frontMask);
      const backVolume = Math.max(0, -cosA) * Math.sin(v * Math.PI * 0.9) * (0.16 * bellFlare) * R;

      const distFromPart = Math.abs(sinA * Math.sin(phi) * R - partX);
      const partRidge = Math.exp(-distFromPart * distFromPart * 14.0) * Math.sin(v * Math.PI) * 0.085 * R;

      const r = R * 1.045 + flare + backVolume + partRidge;

      let x = r * Math.sin(phi) * sinA;
      const y = r * Math.cos(phi);
      let z = r * Math.sin(phi) * cosA;

      x += partX * (1.0 - v) * 0.55;

      const sideMask = Math.pow(Math.abs(sinA), 2.0) * (1.0 - frontMask);
      if (v > 0.45 && sideMask > 0.3) {
        const earCut = Math.sin(((v - 0.45) / 0.55) * Math.PI) * 0.04 * R * sideMask;
        x -= Math.sign(sinA) * earCut;
      }

      if (v > 0.85) {
        const hemT = (v - 0.85) / 0.15;
        x *= 1.0 - hemT * 0.03;
        z *= 1.0 - hemT * 0.03;
      }

      capPos.push(x, y, z);
      capUvs.push(u, v * 0.85);
    }
  }

  const rowStride = capSegsU + 1;
  for (let iv = 0; iv < capSegsV; iv++) {
    for (let iu = 0; iu < capSegsU; iu++) {
      const a = iv * rowStride + iu;
      const b = (iv + 1) * rowStride + iu;
      const c = (iv + 1) * rowStride + (iu + 1);
      const d = iv * rowStride + (iu + 1);
      capIdx.push(a, b, d, b, c, d);
    }
  }

  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
  capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUvs, 2));
  capGeo.setIndex(capIdx);
  capGeo.computeVertexNormals();
  parts.push(capGeo);

  // B. Heavy Swept S-Curve Front Curtain (+X Side, gently wider to never clip 3D face)
  const sw = curtainSweep;
  const bl = bangLength;
  parts.push(
    createSculptedClump(
      [
        new THREE.Vector3(partX + heavySign * 0.02 * R, 1.01 * R, 0.24 * R),
        new THREE.Vector3(heavySign * 0.22 * sw * R, 1.09 * R, 0.66 * R),
        new THREE.Vector3(heavySign * 0.60 * sw * R, 0.76 * R, 0.88 * R),
        new THREE.Vector3(heavySign * 0.92 * R, 0.22 * R, 0.76 * R),
        new THREE.Vector3(heavySign * 0.98 * R, -0.34 * bl * R, 0.56 * R),
        new THREE.Vector3(heavySign * (0.98 + 0.12 * sw) * R, -0.74 * bl * R, 0.44 * R),
      ],
      [0.18 * R, 0.34 * R, 0.36 * R, 0.28 * R, 0.16 * R, 0.015 * R],
      [0.09 * R, 0.14 * R, 0.13 * R, 0.10 * R, 0.06 * R, 0.01 * R],
      { lengthSegs: 28, radialSegs: 14, edgeCrease: 0.22, twistAngle: -heavySign * 0.25 },
    ),
  );

  // Secondary layered under-lock behind the main heavy S-curve sweep
  parts.push(
    createSculptedClump(
      [
        new THREE.Vector3(partX + heavySign * 0.08 * R, 0.98 * R, 0.05 * R),
        new THREE.Vector3(heavySign * 0.48 * R, 0.97 * R, 0.44 * R),
        new THREE.Vector3(heavySign * 0.88 * R, 0.48 * R, 0.50 * R),
        new THREE.Vector3(heavySign * 1.06 * R, -0.12 * R, 0.36 * R),
        new THREE.Vector3(heavySign * 1.10 * R, -0.66 * bl * R, 0.20 * R),
        new THREE.Vector3(heavySign * 1.00 * R, -0.86 * bl * R, 0.08 * R),
      ],
      [0.20 * R, 0.32 * R, 0.34 * R, 0.28 * R, 0.18 * R, 0.02 * R],
      [0.08 * R, 0.12 * R, 0.12 * R, 0.10 * R, 0.07 * R, 0.01 * R],
      { lengthSegs: 24, radialSegs: 12, edgeCrease: 0.15 },
    ),
  );

  // C. Shorter Tucked Cheek-Framing S-Curve Lock (-X Side)
  parts.push(
    createSculptedClump(
      [
        new THREE.Vector3(partX + oppSign * 0.03 * R, 0.99 * R, 0.26 * R),
        new THREE.Vector3(oppSign * 0.52 * R, 0.88 * R, 0.68 * R),
        new THREE.Vector3(oppSign * 0.84 * R, 0.42 * R, 0.72 * R),
        new THREE.Vector3(oppSign * 0.96 * R, -0.10 * R, 0.58 * R),
        new THREE.Vector3(oppSign * 0.88 * R, -0.54 * bl * R, 0.48 * R),
        new THREE.Vector3(oppSign * 0.74 * R, -0.72 * bl * R, 0.50 * R),
      ],
      [0.16 * R, 0.28 * R, 0.30 * R, 0.24 * R, 0.14 * R, 0.015 * R],
      [0.08 * R, 0.11 * R, 0.11 * R, 0.09 * R, 0.05 * R, 0.01 * R],
      { lengthSegs: 24, radialSegs: 12, edgeCrease: 0.18, twistAngle: -oppSign * 0.2 },
    ),
  );

  // D. Lower Back/Side Flared Bob Tips
  for (const side of [-1, 1]) {
    parts.push(
      createSculptedClump(
        [
          new THREE.Vector3(side * 0.58 * R, 0.66 * R, -0.46 * R),
          new THREE.Vector3(side * 0.92 * R, 0.15 * R, -0.44 * R),
          new THREE.Vector3(side * (0.98 + 0.08 * bellFlare) * R, -0.38 * R, -0.34 * R),
          new THREE.Vector3(side * (1.02 + 0.10 * bellFlare) * R, -0.78 * R, -0.20 * R),
          new THREE.Vector3(side * 0.98 * R, -0.92 * R, -0.06 * R),
        ],
        [0.26 * R, 0.36 * R, 0.36 * R, 0.22 * R, 0.02 * R],
        [0.10 * R, 0.14 * R, 0.14 * R, 0.08 * R, 0.01 * R],
        { lengthSegs: 20, radialSegs: 12, edgeCrease: 0.14 },
      ),
    );
  }

  return normalizeAndMerge(parts);
}

// ============================================================================
// 7. SPIKY ANIME & MESSY TOUSLED & PIXIE + AHOGE
// ============================================================================
function buildSpikyAnimeHair(
  R = 1.0,
  opts: {
    seed?: number;
    count?: number;
    whorl?: THREE.Vector3;
    sweep?: THREE.Vector3;
    sweepAmount?: number;
    gravityAmount?: number;
    lenTop?: [number, number];
    lenLow?: [number, number];
    halfWidth?: number;
    liftTop?: number;
    liftLow?: number;
    curl?: number;
    swirlBias?: number;
    tipFlick?: number;
    fringe?: boolean;
    bangs?: BangsPresetId;
    bangLength?: number;
    bangHug?: number;
    hasHeadband?: boolean;
  } = {},
): THREE.BufferGeometry | null {
  const {
    seed = 11,
    count = 120,
    whorl = new THREE.Vector3(0.15, 1.0, 0.25).normalize(),
    sweep = new THREE.Vector3(0, 0.35, -1).normalize(),
    sweepAmount = 0.9,
    gravityAmount = 0.35,
    lenTop = [0.55, 0.95],
    lenLow = [0.85, 1.45],
    halfWidth = 0.17,
    liftTop = 1.0,
    liftLow = 0.38,
    curl = 0.9,
    swirlBias = 0.35,
    tipFlick = 0.55,
    fringe = true,
    bangs = 'swept',
    bangLength = 0.72,
    bangHug = 0.76,
    hasHeadband = false,
  } = opts;

  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const down = new THREE.Vector3(0, -1, 0);

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 1.55;
    const phi0 = Math.acos(THREE.MathUtils.clamp(y, -1, 1));
    const az = i * golden;
    const phi = phi0 + (rng() - 0.5) * 0.12;
    const azJ = az + (rng() - 0.5) * 0.18;

    const azN = ((azJ % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const maxPhi = hairlinePhi(azN, hasHeadband ? 0.22 : 0.27, 0.70);
    if (phi > maxPhi) continue;

    const u = sphereDir(phi, azJ);
    const v = THREE.MathUtils.clamp(phi / maxPhi, 0, 1);

    const away = tangentProject(u.clone().sub(whorl), u);
    if (away.lengthSq() < 1e-6) away.copy(perpTo(u));
    away.normalize();
    const comb = tangentProject(sweep, u);
    const grav = tangentProject(down, u);
    const aim = away
      .multiplyScalar(1.0)
      .addScaledVector(comb, sweepAmount)
      .addScaledVector(grav, gravityAmount * v);
    aim.add(perpTo(u).applyAxisAngle(u, rng() * 6.283).multiplyScalar(0.35));

    const lr = v < 0.5 ? lenTop : lenLow;
    const length = R * THREE.MathUtils.lerp(lr[0], lr[1], rng());
    const sgn = rng() < 0.5 + swirlBias * 0.5 ? 1 : -1;

    parts.push(
      makeBlade(u, aim, R, {
        length,
        halfWidth: R * halfWidth * (0.8 + rng() * 0.5),
        lift: THREE.MathUtils.lerp(liftTop, liftLow, v) + (rng() - 0.5) * 0.25,
        yaw: sgn * curl * (0.5 + rng() * 0.7),
        tipPitch: tipFlick * (0.4 + rng() * 0.9),
      }),
    );
  }

  if (fringe) {
    parts.push(
      ...buildBangs(R, rng, bangs, {
        bangLength,
        bangHug,
        partAz: 0.0,
        curlStrength: curl,
        tipFlick: tipFlick * 0.65,
        hasHeadband,
      }),
    );
  }

  return normalizeAndMerge(parts);
}

function buildMessyTousledHair(
  R = 1.0,
  opts: {
    seed?: number;
    count?: number;
    sweepAmount?: number;
    gravityAmount?: number;
    curl?: number;
    tipFlick?: number;
    bangs?: BangsPresetId;
    bangLength?: number;
    bangHug?: number;
    hasHeadband?: boolean;
  } = {},
): THREE.BufferGeometry | null {
  const {
    seed = 27,
    count = 135,
    sweepAmount = 0.45,
    gravityAmount = 0.65,
    curl = 1.35,
    tipFlick = 0.65,
    bangs = 'choppy',
    bangLength = 0.72,
    bangHug = 0.74,
    hasHeadband = false,
  } = opts;

  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const down = new THREE.Vector3(0, -1, 0);
  const whorl = new THREE.Vector3(-0.22, 0.96, -0.18).normalize();
  const sweep = new THREE.Vector3(0.15, -0.1, -0.95).normalize();

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / Math.max(1, count - 1)) * 1.62;
    const phi0 = Math.acos(THREE.MathUtils.clamp(y, -1, 1));
    const az = i * golden;
    const phi = phi0 + (rng() - 0.5) * 0.15;
    const azJ = az + (rng() - 0.5) * 0.25;

    const azN = ((azJ % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const maxPhi = hairlinePhi(azN, hasHeadband ? 0.22 : 0.28, 0.74);
    if (phi > maxPhi) continue;

    const u = sphereDir(phi, azJ);
    const v = THREE.MathUtils.clamp(phi / maxPhi, 0, 1);

    const away = tangentProject(u.clone().sub(whorl), u);
    if (away.lengthSq() < 1e-6) away.copy(perpTo(u));
    away.normalize();
    const comb = tangentProject(sweep, u);
    const grav = tangentProject(down, u);
    const aim = away
      .multiplyScalar(0.85)
      .addScaledVector(comb, sweepAmount)
      .addScaledVector(grav, gravityAmount * (0.4 + 0.6 * v));
    aim.add(perpTo(u).applyAxisAngle(u, rng() * 6.283).multiplyScalar(0.72));

    const length = R * THREE.MathUtils.lerp(0.45, 0.85, rng());
    const sgn = rng() < 0.5 ? 1 : -1;

    parts.push(
      makeBlade(u, aim, R, {
        length,
        halfWidth: R * (0.18 + rng() * 0.08),
        lift: THREE.MathUtils.lerp(0.55, 0.22, v) + (rng() - 0.5) * 0.22,
        yaw: sgn * curl * (0.6 + rng() * 0.8),
        tipPitch: tipFlick * (0.3 + rng() * 0.9),
        taper: 0.85,
      }),
    );
  }

  parts.push(
    ...buildBangs(R, rng, bangs, {
      bangLength,
      bangHug,
      partAz: 0.12,
      curlStrength: curl * 0.85,
      tipFlick: tipFlick * 0.55,
      hasHeadband,
    }),
  );

  return normalizeAndMerge(parts);
}

interface SpineDef {
  pts: THREE.Vector3[];
  stiff: number[];
}

function buildAhoge(R = 1.0): { geo: THREE.BufferGeometry; spines: SpineDef[] } {
  const pts = [
    new THREE.Vector3(0.04, 1.03, 0.12),
    new THREE.Vector3(0.15, 1.27, 0.06),
    new THREE.Vector3(0.10, 1.49, -0.06),
    new THREE.Vector3(-0.10, 1.59, -0.10),
    new THREE.Vector3(-0.25, 1.47, 0.02),
    new THREE.Vector3(-0.15, 1.36, 0.12),
  ].map((p) => p.multiplyScalar(R));
  const w = [0.075, 0.068, 0.056, 0.040, 0.022, 0.004];
  const th = [0.040, 0.036, 0.030, 0.020, 0.012, 0.003];
  const geo = createSculptedClump(
    pts,
    w.map((x) => x * R),
    th.map((x) => x * R),
    { lengthSegs: 28, radialSegs: 10 },
  );
  return {
    geo,
    spines: [{ pts: [pts[0], pts[2], pts[4], pts[5]], stiff: [0.97, 0.30, 0.10, 0.04] }],
  };
}

// ============================================================================
// 8. SOLID TAIL SYSTEM — ONE CLOSED CORE + WRAPPED CLUMPS + SCRUNCHIES/BOWS
// ============================================================================
function sampleProfile(profile: ReadonlyArray<readonly [number, number]>, t: number): number {
  const tt = THREE.MathUtils.clamp(t, 0, 1);
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    if (tt <= b[0]) {
      let k = (tt - a[0]) / Math.max(1e-6, b[0] - a[0]);
      k = k * k * (3 - 2 * k);
      return THREE.MathUtils.lerp(a[1], b[1], k);
    }
  }
  return profile[profile.length - 1][1];
}

const TAIL_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.05, 0.55],
  [0.16, 0.88],
  [0.36, 1.0],
  [0.60, 0.96],
  [0.78, 0.82],
  [0.90, 0.60],
  [0.97, 0.34],
  [1, 0],
];

interface TailAxis {
  pts: THREE.Vector3[];
  tans: THREE.Vector3[];
}

function integrateTailAxis(
  start: THREE.Vector3,
  T0: THREE.Vector3,
  length: number,
  segs: number,
  {
    steer = null,
    steerAmount = 0,
    bendAxis = null,
    bend = 0,
  }: {
    steer?: THREE.Vector3 | null;
    steerAmount?: number;
    bendAxis?: THREE.Vector3 | null;
    bend?: number;
  } = {},
): TailAxis {
  const pts: THREE.Vector3[] = [];
  const tans: THREE.Vector3[] = [];
  const T = T0.clone().normalize();
  const p = start.clone();
  const stepLen = length / segs;
  for (let i = 0; i <= segs; i++) {
    pts.push(p.clone());
    tans.push(T.clone());
    if (i === segs) break;
    if (steer && steerAmount > 0) T.addScaledVector(steer, steerAmount / segs).normalize();
    if (bendAxis && bend !== 0) {
      T.applyAxisAngle(bendAxis, bend * Math.cos((i / segs) * Math.PI) * (2.0 / segs));
    }
    T.normalize();
    p.addScaledVector(T, stepLen);
  }
  return { pts, tans };
}

function tailFrames(axis: TailAxis): { thin: THREE.Vector3[]; wide: THREE.Vector3[] } {
  const thin: THREE.Vector3[] = [];
  const wide: THREE.Vector3[] = [];
  let cur: THREE.Vector3 | null = null;
  for (let i = 0; i < axis.pts.length; i++) {
    const T = axis.tans[i];
    if (!cur) cur = new THREE.Vector3(1, 0, 0).addScaledVector(T, -T.x);
    else cur.addScaledVector(T, -cur.dot(T));
    if (cur.lengthSq() < 0.05) cur = new THREE.Vector3(0, 1, 0).addScaledVector(T, -T.y);
    if (cur.lengthSq() < 0.05) cur = new THREE.Vector3(0, 0, 1).addScaledVector(T, -T.z);
    cur.normalize();
    thin.push(cur.clone());
    wide.push(new THREE.Vector3().crossVectors(T, cur).normalize());
  }
  return { thin, wide };
}

type AxisSample = {
  p: THREE.Vector3;
  T: THREE.Vector3;
  thin: THREE.Vector3;
  wide: THREE.Vector3;
};

function makeAxisSampler(
  axis: TailAxis,
  frames: { thin: THREE.Vector3[]; wide: THREE.Vector3[] },
): (tt: number) => AxisSample {
  const AX = axis.pts.length - 1;
  return (tt: number) => {
    const f = THREE.MathUtils.clamp(tt, 0, 1) * AX;
    const i0 = Math.floor(f);
    const i1 = Math.min(AX, i0 + 1);
    const k = f - i0;
    return {
      p: axis.pts[i0].clone().lerp(axis.pts[i1], k),
      T: axis.tans[i0].clone().lerp(axis.tans[i1], k).normalize(),
      thin: frames.thin[i0].clone().lerp(frames.thin[i1], k).normalize(),
      wide: frames.wide[i0].clone().lerp(frames.wide[i1], k).normalize(),
    };
  };
}

function buildTailCore(
  sample: (tt: number) => AxisSample,
  radiusAt: (t: number) => number,
  { segs = 32, radial = 14, aspect = 0.72, end = 0.88 } = {},
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const hints: THREE.Vector3[] = [];
  const hw: number[] = [];
  const ht: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * end;
    const s = sample(t);
    const r = Math.max(0.003, radiusAt(t));
    pts.push(s.p);
    hints.push(s.thin);
    hw.push(r);
    ht.push(Math.max(0.002, r * aspect));
  }
  return sweepStrip(pts, hints, hw, ht, { radial, flattenInner: 1.0 });
}

function buildTailClump(
  sample: (tt: number) => AxisSample,
  radiusAt: (t: number) => number,
  {
    t0,
    t1,
    angCenter,
    angSpan,
    lift,
    layer,
    flick,
    aspect,
    segs = 24,
    across = 8,
  }: {
    t0: number;
    t1: number;
    angCenter: number;
    angSpan: number;
    lift: number;
    layer: number;
    flick: number;
    aspect: number;
    segs?: number;
    across?: number;
  },
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const t = THREE.MathUtils.lerp(t0, t1, s);
    const f = sample(t);
    const coreR = radiusAt(t);
    const span =
      angSpan *
      Math.pow(sstep(0, 0.12, s), 0.6) *
      Math.pow(1 - sstep(0.45, 1.0, s), 0.75);
    const bump = lift * Math.pow(Math.sin(Math.PI * s), 0.8);
    const rw = coreR + layer + bump;
    const rt = coreR * aspect + layer + bump;
    const fl = flick * s * s * s;
    const ca = Math.cos(angCenter);
    const sa = Math.sin(angCenter);
    const fx = (f.wide.x * ca + f.thin.x * sa) * fl;
    const fy = (f.wide.y * ca + f.thin.y * sa) * fl;
    const fz = (f.wide.z * ca + f.thin.z * sa) * fl;
    for (let j = 0; j <= across; j++) {
      const u = j / across;
      const th = angCenter + (u - 0.5) * span;
      const c = Math.cos(th) * rw;
      const sn = Math.sin(th) * rt;
      pos.push(
        f.p.x + f.wide.x * c + f.thin.x * sn + fx,
        f.p.y + f.wide.y * c + f.thin.y * sn + fy,
        f.p.z + f.wide.z * c + f.thin.z * sn + fz,
      );
      uvs.push(u, s);
    }
  }
  const ring = across + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * ring + j;
      const b = (i + 1) * ring + j;
      const c = (i + 1) * ring + j + 1;
      const d = i * ring + j + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function buildTail(
  R: number,
  {
    start,
    T0,
    length,
    steer = null,
    steerAmount = 0,
    bendAxis = null,
    bend = 0,
    thick = 0.30,
    aspect = 0.72,
    clumps = 6,
    seed = 7,
    coreEnd = 0.88,
    tipFlick = 0.5,
    stiff = [0.97, 0.40, 0.18, 0.08, 0.035],
  }: {
    start: THREE.Vector3;
    T0: THREE.Vector3;
    length: number;
    steer?: THREE.Vector3 | null;
    steerAmount?: number;
    bendAxis?: THREE.Vector3 | null;
    bend?: number;
    thick?: number;
    aspect?: number;
    clumps?: number;
    seed?: number;
    coreEnd?: number;
    tipFlick?: number;
    stiff?: number[];
  },
): { parts: THREE.BufferGeometry[]; spines: SpineDef[] } {
  const rng = mulberry32(seed);
  const SEG = 30;
  const axis = integrateTailAxis(start, T0, length * R, SEG, {
    steer,
    steerAmount,
    bendAxis,
    bend,
  });
  const frames = tailFrames(axis);
  const sample = makeAxisSampler(axis, frames);
  const radiusAt = (t: number) =>
    t <= coreEnd ? thick * R * sampleProfile(TAIL_PROFILE, t / coreEnd) : 0;

  const parts: THREE.BufferGeometry[] = [
    buildTailCore(sample, radiusAt, { aspect, end: coreEnd }),
  ];
  for (let k = 0; k < clumps; k++) {
    parts.push(
      buildTailClump(sample, radiusAt, {
        t0: 0.03 + rng() * 0.18,
        t1: 0.80 + rng() * 0.07,
        angCenter: (k / clumps) * Math.PI * 2 + (rng() - 0.5) * 0.5,
        angSpan: ((Math.PI * 2) / clumps) * (1.8 + rng() * 0.5),
        lift: thick * R * (0.14 + rng() * 0.10),
        layer: thick * R * (0.04 + 0.02 * (k % 3)),
        flick: thick * R * 0.16 * tipFlick * (k % 2 ? 1 : -1),
        aspect,
      }),
    );
  }
  const spines: SpineDef[] = [
    {
      pts: [0, 8, 15, 23, 30].map((i) => axis.pts[i].clone()),
      stiff: stiff.slice(),
    },
  ];
  return { parts, spines };
}

function buildGatherClumps(
  R: number,
  rng: () => number,
  tieDir: THREE.Vector3,
  { count = 18, sideSign = 0 } = {},
): THREE.BufferGeometry[] {
  const geos: THREE.BufferGeometry[] = [];
  for (let g = 0; g < count; g++) {
    let az: number;
    if (sideSign === 0) az = (g / count) * Math.PI * 2 + (rng() - 0.5) * 0.15;
    else az = sideSign * (0.25 + (g / count) * (Math.PI - 0.35)) + (rng() - 0.5) * 0.14;
    const maxPhi = hairlinePhi(az);
    const phi = maxPhi * (0.35 + rng() * 0.6);
    const rootDir = sphereDir(phi, az);
    if (rootDir.dot(tieDir) > 0.97) continue;

    const pts: THREE.Vector3[] = [];
    const hints: THREE.Vector3[] = [];
    const hw: number[] = [];
    const ht: number[] = [];
    const segs = 10;
    const wRoot = R * (0.12 + rng() * 0.03);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const d = rootDir.clone().lerp(tieDir, Math.pow(t, 0.9)).normalize();
      pts.push(d.clone().multiplyScalar(R * (1.045 + 0.035 * Math.sin(Math.PI * t))));
      hints.push(d.clone());
      const w = Math.max(0.012 * R, THREE.MathUtils.lerp(wRoot, wRoot * 0.42, t));
      hw.push(w);
      ht.push(w * 0.3);
    }
    geos.push(sweepStrip(pts, hints, hw, ht));
  }
  return geos;
}

function makeTie(center: THREE.Vector3, normal: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(radius, radius * 0.34, 10, 24);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      normal.clone().normalize(),
    ),
  );
  g.translate(center.x, center.y, center.z);
  return g;
}

function makeBow(
  center: THREE.Vector3,
  normal: THREE.Vector3,
  size: number,
  sideHint = new THREE.Vector3(1, 0, 0),
): THREE.BufferGeometry | null {
  const n = normal.clone().normalize();
  const side = sideHint.clone().addScaledVector(n, -sideHint.dot(n)).normalize();
  const xAxis = new THREE.Vector3().crossVectors(side, n).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(xAxis, side, n),
  );
  const geos: THREE.BufferGeometry[] = [];
  for (const sgn of [-1, 1]) {
    const g = new THREE.ConeGeometry(size * 0.52, size * 1.05, 4, 1);
    g.rotateY(Math.PI / 4);
    g.translate(0, sgn * size * 0.5, 0);
    g.applyMatrix4(new THREE.Matrix4().makeRotationX(sgn * 0.28));
    g.applyMatrix4(new THREE.Matrix4().compose(center, q, new THREE.Vector3(1, 1, 0.36)));
    geos.push(g);
  }
  const knot = new THREE.SphereGeometry(size * 0.2, 12, 8);
  knot.translate(center.x, center.y, center.z);
  geos.push(knot);
  return normalizeAndMerge(geos);
}

// ============================================================================
// 9. TIED & LONG STYLES (PONYTAIL, TWINTAILS, DRILLS, BRAID, BUN, HIME)
//    (Side ponytail intentionally excluded per user direction)
// ============================================================================
interface StyleBuildResult {
  geo: THREE.BufferGeometry | null;
  ties?: THREE.BufferGeometry[];
  spines?: SpineDef[];
}

function buildPonytail(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const rng = mulberry32(P.seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];

  const tieHeight = 0.46;
  const tieDir = new THREE.Vector3(
    0,
    tieHeight,
    -Math.sqrt(Math.max(0.01, 1 - tieHeight * tieHeight)),
  ).normalize();
  const tie = tieDir.clone().multiplyScalar(R * 1.05);
  const gather = Math.max(10, Math.round(18 * P.density));
  const thick = 0.30 * P.tailVolume;

  parts.push(...buildGatherClumps(R, rng, tieDir, { count: gather }));
  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.92,
      bangHug: P.bangHug,
      partAz: -0.12,
      curlStrength: P.curl * 0.82,
      tipFlick: P.tipFlick * 0.7,
      hasHeadband,
    }),
  );

  const T0 = new THREE.Vector3(0, 0.78, -0.63).normalize();
  const tail = buildTail(R, {
    start: tie.clone().addScaledVector(T0, -0.05 * R),
    T0,
    length: 2.5 * P.tailLength,
    thick,
    clumps: Math.round(P.clumpCount),
    seed: P.seed,
    tipFlick: P.tipFlick,
    aspect: 0.80,
    steer: new THREE.Vector3(0, -1, -0.10).normalize(),
    steerAmount: 3.4 * P.tailDroop,
  });
  parts.push(...tail.parts);

  const ties = [
    makeTie(tie.clone().addScaledVector(T0, 0.03 * R), T0, thick * R * 0.62 + 0.05 * R),
  ];
  return { geo: normalizeAndMerge(parts), ties, spines: tail.spines };
}

function buildTwinTails(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const rng = mulberry32(P.seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];
  const ties: THREE.BufferGeometry[] = [];
  const spines: SpineDef[] = [];

  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.94,
      bangHug: P.bangHug,
      partAz: 0.0,
      curlStrength: P.curl * 0.85,
      tipFlick: P.tipFlick * 0.7,
      hasHeadband,
    }),
  );

  const thick = 0.22 * P.tailVolume;
  const gather = Math.max(8, Math.round(13 * P.density));
  for (const sgn of [-1, 1]) {
    const tieDir = new THREE.Vector3(sgn * 0.64, 0.44, -0.63).normalize();
    const tie = tieDir.clone().multiplyScalar(R * 1.05);
    parts.push(...buildGatherClumps(R, rng, tieDir, { count: gather, sideSign: sgn }));

    const T0 = new THREE.Vector3(sgn * 0.44, 0.72, -0.54).normalize();
    const tail = buildTail(R, {
      start: tie.clone().addScaledVector(T0, -0.05 * R),
      T0,
      length: 2.4 * P.tailLength,
      thick,
      clumps: Math.round(P.clumpCount),
      seed: P.seed + sgn * 7,
      tipFlick: P.tipFlick,
      aspect: 0.88,
      steer: new THREE.Vector3(sgn * 0.14, -1, -0.04).normalize(),
      steerAmount: 3.6 * P.tailDroop,
      bendAxis: new THREE.Vector3(0, 0, 1),
      bend: -sgn * 0.6 * P.curl,
    });
    parts.push(...tail.parts);
    spines.push(...tail.spines);

    ties.push(makeTie(tie.clone().addScaledVector(T0, 0.03 * R), T0, thick * R * 0.62 + 0.05 * R));
    const bow = makeBow(
      tie.clone().addScaledVector(T0, 0.10 * R),
      T0,
      0.26 * R,
      new THREE.Vector3(0, 1, 0),
    );
    if (bow) ties.push(bow);
  }

  return { geo: normalizeAndMerge(parts), ties, spines };
}

function buildDrillTails(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const rng = mulberry32(P.seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];
  const ties: THREE.BufferGeometry[] = [];
  const spines: SpineDef[] = [];

  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.92,
      bangHug: P.bangHug,
      partAz: 0.0,
      curlStrength: 0.5,
      tipFlick: 0.25,
      hasHeadband,
    }),
  );

  const length = 2.0 * P.tailLength;
  const thick = 0.25 * P.tailVolume;
  const turns = 5;
  const rC = (s: number) =>
    (Math.pow(Math.max(0, s), 0.5) * Math.pow(Math.max(0, 1 - s), 0.6)) / 0.452;

  for (const sgn of [-1, 1]) {
    const tieDir = new THREE.Vector3(sgn * 0.72, 0.46, -0.52).normalize();
    const tie = tieDir.clone().multiplyScalar(R * 1.05);
    parts.push(...buildGatherClumps(R, rng, tieDir, { count: 13, sideSign: sgn }));

    const T0 = new THREE.Vector3(sgn * 0.58, -0.22, -0.35).normalize();
    const axis = integrateTailAxis(tie.clone(), T0, length * R, 30, {
      steer: new THREE.Vector3(sgn * 0.10, -1, -0.06).normalize(),
      steerAmount: 2.4,
    });
    const frames = tailFrames(axis);
    const sample = makeAxisSampler(axis, frames);

    parts.push(buildTailCore(sample, (t) => thick * R * 0.90 * rC(t), { aspect: 0.86, end: 1.0 }));

    const N = 160;
    const pts: THREE.Vector3[] = [];
    const hints: THREE.Vector3[] = [];
    const hw: number[] = [];
    const ht: number[] = [];
    const pitch = (length * R) / turns;
    for (let i = 0; i <= N; i++) {
      const s = i / N;
      const f = sample(s);
      const r = thick * R * rC(s);
      const th = s * turns * Math.PI * 2 * sgn + 0.6;
      const radial = f.wide
        .clone()
        .multiplyScalar(Math.cos(th))
        .addScaledVector(f.thin, Math.sin(th) * 0.9)
        .normalize();
      pts.push(f.p.clone().addScaledVector(radial, r));
      hints.push(radial);
      hw.push(
        pitch *
          0.44 *
          (0.30 + 0.70 * (1 - sstep(0.62, 1, s))) *
          (0.86 + 0.14 * Math.sin(s * Math.PI)),
      );
      ht.push(0.036 * R * (0.35 + 0.65 * (1 - sstep(0.72, 1, s))));
    }
    parts.push(sweepStrip(pts, hints, hw, ht, { radial: 8, flattenInner: 0.5 }));

    spines.push({
      pts: [0, 10, 20, 30].map((i) => axis.pts[i].clone()),
      stiff: [0.97, 0.50, 0.25, 0.10],
    });
    ties.push(makeTie(tie.clone().addScaledVector(T0, 0.03 * R), T0, 0.13 * R));
    const bow = makeBow(
      tie.clone().addScaledVector(T0, 0.09 * R),
      T0,
      0.24 * R,
      new THREE.Vector3(0, 1, 0),
    );
    if (bow) ties.push(bow);
  }

  return { geo: normalizeAndMerge(parts), ties, spines };
}

function buildBraid(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const rng = mulberry32(P.seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];

  const napeDir = new THREE.Vector3(0, -0.16, -0.99).normalize();
  const nape = napeDir.clone().multiplyScalar(R * 1.05);
  parts.push(...buildGatherClumps(R, rng, napeDir, { count: 22 }));
  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.92,
      bangHug: P.bangHug,
      partAz: 0.0,
      curlStrength: 0.45,
      tipFlick: 0.2,
      hasHeadband,
    }),
  );

  const length = 2.0 * P.hairLength;
  const thick = P.tailVolume;
  const axis = integrateTailAxis(
    nape.clone(),
    new THREE.Vector3(0, -0.28, -0.96).normalize(),
    length * R,
    24,
    { steer: new THREE.Vector3(0, -1, -0.05).normalize(), steerAmount: 2.2 },
  );
  const sample = makeAxisSampler(axis, tailFrames(axis));

  parts.push(
    buildTailCore(sample, (t) => 0.15 * thick * R * Math.pow(1 - t, 0.42), {
      aspect: 0.84,
      end: 0.97,
      segs: 24,
      radial: 10,
    }),
  );

  const nP = 10;
  for (let k = 0; k < nP; k++) {
    const s = (k + 0.55) / (nP + 0.3);
    const f = sample(s);
    const size = THREE.MathUtils.lerp(1.0, 0.40, s) * thick * R;
    const side = k % 2 ? 1 : -1;
    const g = new THREE.SphereGeometry(1, 16, 12);
    g.scale(0.225 * size, 0.170 * size, 0.150 * size);
    g.rotateZ(side * 0.62);
    g.rotateX(side * 0.18);
    g.translate(f.p.x + side * 0.055 * size, f.p.y, f.p.z);
    parts.push(g);
  }

  const end = sample(1.0);
  const tuft = new THREE.SphereGeometry(1, 14, 10);
  tuft.scale(0.105 * R, 0.24 * R, 0.095 * R);
  tuft.translate(end.p.x, end.p.y - 0.14 * R, end.p.z);
  parts.push(tuft);

  const tieP = sample(0.95);
  const ties = [makeTie(tieP.p, tieP.T, 0.105 * R)];
  const spines: SpineDef[] = [
    {
      pts: [0, 8, 16, 24].map((i) => axis.pts[i].clone()),
      stiff: [0.97, 0.50, 0.22, 0.09],
    },
  ];

  return { geo: normalizeAndMerge(parts), ties, spines };
}

function buildWisp(
  origin: THREE.Vector3,
  center: THREE.Vector3,
  dir: THREE.Vector3,
  len: number,
  R: number,
): THREE.BufferGeometry {
  const segs = 7;
  const T = dir.clone().normalize();
  const axis = perpTo(T);
  let p = origin.clone();
  const pts: THREE.Vector3[] = [];
  const hints: THREE.Vector3[] = [];
  const hw: number[] = [];
  const ht: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(p.clone());
    hints.push(p.clone().sub(center).normalize());
    const w = Math.max(0.004 * R, 0.055 * R * Math.pow(1 - t, 0.9));
    hw.push(w);
    ht.push(w * 0.3);
    T.applyAxisAngle(axis, 0.30);
    p = p.clone().addScaledVector(T, len / segs);
  }
  return sweepStrip(pts, hints, hw, ht);
}

function buildMessyBun(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const rng = mulberry32(P.seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];

  const tieDir = new THREE.Vector3(0, 0.78, -0.63).normalize();
  const tie = tieDir.clone().multiplyScalar(R * 1.05);
  parts.push(...buildGatherClumps(R, rng, tieDir, { count: 18 }));
  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.9,
      bangHug: P.bangHug,
      partAz: 0.1,
      curlStrength: P.curl * 0.85,
      tipFlick: 0.35,
      hasHeadband,
    }),
  );

  const size = P.tailVolume;
  const c = tie.clone().addScaledVector(tieDir, 0.24 * R * size);
  const s = 0.38 * R * size;
  const lobes: Array<[number, number, number, number]> = [
    [0, 0, 0, 1],
    [0.52, 0.16, 0.10, 0.66],
    [-0.46, -0.10, 0.26, 0.62],
    [0.10, 0.42, -0.30, 0.52],
    [-0.08, -0.38, -0.16, 0.48],
  ];
  for (const [x, y, z, k] of lobes) {
    const g = new THREE.SphereGeometry(s * k, 18, 12);
    g.scale(1.06, 0.92, 1.0);
    g.translate(c.x + x * s, c.y + y * s, c.z + z * s);
    parts.push(g);
  }

  const wispN = Math.max(3, Math.round(8 * P.density * 0.6));
  for (let w = 0; w < wispN; w++) {
    const dir = new THREE.Vector3(
      rng() * 2 - 1,
      rng() * 0.9 - 0.25,
      rng() * 1.6 - 1.0,
    ).normalize();
    dir.lerp(perpTo(tieDir), 0.45).normalize();
    parts.push(
      buildWisp(
        c.clone().addScaledVector(dir, s * 0.88),
        c,
        dir,
        (0.18 + rng() * 0.24) * R,
        R,
      ),
    );
  }

  const ties = [makeTie(tie.clone().addScaledVector(tieDir, 0.03 * R), tieDir, 0.17 * R * size)];
  const spines: SpineDef[] = [
    {
      pts: [tie.clone(), c.clone(), c.clone().addScaledVector(tieDir, s * 1.1)],
      stiff: [0.97, 0.50, 0.20],
    },
  ];
  return { geo: normalizeAndMerge(parts), ties, spines };
}

function buildHimeLong(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const rng = mulberry32(P.seed);
  const parts: THREE.BufferGeometry[] = [buildCap(R, 44, 18, hasHeadband)];

  const length = 1.85 * P.hairLength;
  const flare = P.sweepGravity;
  const OPEN = 0.92;
  const hemN = 11;
  const capT = 0.24;

  const surf = (u: number, v: number) => {
    const az = OPEN + u * (Math.PI * 2 - OPEN * 2);
    const phiMax = hairlinePhi(az, 0.27, 0.80);
    if (v < capT) {
      const phi = THREE.MathUtils.lerp(phiMax * 0.40, phiMax, v / capT);
      return sphereDir(phi, az).multiplyScalar(R * 1.045);
    }
    const k = (v - capT) / (1 - capT);
    const rim = sphereDir(phiMax, az).multiplyScalar(R * 1.045);
    const zig = Math.abs((((u * hemN * 2) % 2) + 2) % 2 - 1);
    const drop = length * R * (1 - 0.035 * zig);
    // Keep back sheet sweeping gracefully behind the torso/shoulders (zero torso clipping!)
    const lat = THREE.MathUtils.lerp(1.02, 0.94, sstep(0, 0.6, k)) + flare * 0.14 * k * k;
    return new THREE.Vector3(
      rim.x * lat,
      rim.y - drop * k,
      rim.z * lat - 0.28 * R * sstep(0, 1, k),
    );
  };
  parts.push(buildShell(surf, 56, 30, 0.06 * R, (p) => new THREE.Vector3(p.x, 0, p.z)));

  // Combed strand ridges over the back sheet
  const ridges = 10;
  for (let i = 0; i < ridges; i++) {
    const u = (i + 0.5) / ridges;
    const az = OPEN + u * (Math.PI * 2 - OPEN * 2);
    const phiMax = hairlinePhi(az, 0.27, 0.80);
    const rim = sphereDir(phiMax, az).multiplyScalar(R * 1.055);
    const out = new THREE.Vector3(rim.x, 0, rim.z).normalize();
    const drop = length * R * (0.80 + rng() * 0.20) * 0.72;
    const lat = 1.02 + flare * 0.14;
    const pts: THREE.Vector3[] = [];
    const w: number[] = [];
    const th: number[] = [];
    for (let k = 0; k < 5; k++) {
      const t = k / 4;
      const sway = Math.sin(t * Math.PI) * (rng() - 0.5) * 0.05 * R;
      const spread = 1 + (lat - 1) * t * t;
      pts.push(
        new THREE.Vector3(
          rim.x * spread + out.x * 0.052 * R + sway,
          rim.y - drop * t,
          rim.z * spread - 0.28 * R * t * t + out.z * 0.052 * R,
        ),
      );
      const taper = Math.pow(1 - t, 0.25);
      w.push(0.115 * R * (0.72 + 0.28 * taper) * taper + 0.060 * R);
      th.push(0.040 * R * taper + 0.016 * R);
    }
    parts.push(createSculptedClump(pts, w, th, { lengthSegs: 16, radialSegs: 8, edgeCrease: 0.12 }));
  }

  // Comb lines over crown
  for (let i = 0; i < 9; i++) {
    const az = OPEN + ((i + 0.5) / 9) * (Math.PI * 2 - OPEN * 2) + (rng() - 0.5) * 0.06;
    const phiMax = hairlinePhi(az, 0.27, 0.80);
    const pts: THREE.Vector3[] = [];
    const w: number[] = [];
    const th: number[] = [];
    for (let k = 0; k < 5; k++) {
      const t = k / 4;
      const phi = THREE.MathUtils.lerp(0.17, phiMax * 0.99, t);
      const drift = (rng() - 0.5) * 0.05;
      pts.push(sphereDir(phi, az + drift).multiplyScalar(R * (1.048 + 0.012 * t)));
      const taper = Math.sin(Math.PI * (0.12 + 0.88 * t));
      w.push(0.085 * R * (0.45 + 0.55 * taper) + 0.006 * R);
      th.push(0.026 * R * taper + 0.003 * R);
    }
    parts.push(createSculptedClump(pts, w, th, { lengthSegs: 14, radialSegs: 8, edgeCrease: 0.10 }));
  }

  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.82,
      bangHug: Math.max(0.80, P.bangHug),
      partAz: 0.0,
      curlStrength: 0.24,
      tipFlick: 0.14,
      hasHeadband,
    }),
  );

  // Straight cheek-length side locks (widened slightly so they frame the cheeks cleanly)
  for (const sgn of [-1, 1]) {
    parts.push(
      createSculptedClump(
        [
          new THREE.Vector3(sgn * 0.14 * R, 0.99 * R, 0.26 * R),
          new THREE.Vector3(sgn * 0.60 * R, 0.82 * R, 0.62 * R),
          new THREE.Vector3(sgn * 0.94 * R, 0.30 * R, 0.70 * R),
          new THREE.Vector3(sgn * 0.98 * R, -0.40 * R, 0.64 * R),
          new THREE.Vector3(sgn * 0.94 * R, -1.05 * R, 0.58 * R),
          new THREE.Vector3(sgn * 0.88 * R, -1.36 * R, 0.52 * R),
        ],
        [0.14 * R, 0.22 * R, 0.22 * R, 0.20 * R, 0.14 * R, 0.012 * R],
        [0.07 * R, 0.10 * R, 0.10 * R, 0.09 * R, 0.06 * R, 0.01 * R],
        { lengthSegs: 24, radialSegs: 12, edgeCrease: 0.15 },
      ),
    );
  }

  const spines: SpineDef[] = [
    {
      pts: [
        new THREE.Vector3(0, 0.6, -0.98),
        new THREE.Vector3(0, -0.3, -1.10),
        new THREE.Vector3(0, -1.2, -1.22),
        new THREE.Vector3(0, -2.0, -1.18),
      ].map((p) => p.multiplyScalar(R)),
      stiff: [0.92, 0.40, 0.16, 0.06],
    },
  ];
  for (const sgn of [-1, 1]) {
    spines.push({
      pts: [
        new THREE.Vector3(sgn * 0.72, 0.4, -0.78),
        new THREE.Vector3(sgn * 0.82, -0.4, -0.84),
        new THREE.Vector3(sgn * 0.84, -1.2, -0.90),
        new THREE.Vector3(sgn * 0.82, -1.9, -0.86),
      ].map((p) => p.multiplyScalar(R)),
      stiff: [0.92, 0.38, 0.15, 0.06],
    });
    spines.push({
      pts: [
        new THREE.Vector3(sgn * 0.58, 0.8, 0.64),
        new THREE.Vector3(sgn * 0.94, 0.1, 0.70),
        new THREE.Vector3(sgn * 0.90, -1.0, 0.60),
      ].map((p) => p.multiplyScalar(R)),
      stiff: [0.92, 0.36, 0.12],
    });
  }

  return { geo: normalizeAndMerge(parts), ties: [], spines };
}

/**
 * Asymmetrical Undercut Side-Sweep (Spider-Verse Gwen Stacy inspired turnaround):
 * - Deep off-center part sweeping layered ribbon clumps cleanly across the heavy side down past jawline
 * - Tapered cropped buzz/undercut side + sculpted nape wisps so side & back profiles stay razor-sharp
 */
function buildUndercutSweepHair(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(buildCap(R, 42, 18, hasHeadband));

  const lenMul = THREE.MathUtils.clamp(P.hairLength, 0.75, 1.35);
  const curlAmt = THREE.MathUtils.clamp(P.curl, 0.4, 1.5);
  const partX = -0.34 * R;

  // 1. Heavy swept side curtain cascade (+X side, lush layered tapered ribbon clumps)
  const heavyClumps = 11;
  for (let i = 0; i < heavyClumps; i++) {
    const t = i / (heavyClumps - 1); // 0 = front temple sweep -> 1 = back nape
    const az = THREE.MathUtils.lerp(0.32, Math.PI * 0.94, t);
    const dropY = THREE.MathUtils.lerp(-0.92, -0.78, t) * lenMul * R;
    const bulge = (1.14 + Math.sin(t * Math.PI) * 0.14) * R;
    const widthScale = THREE.MathUtils.lerp(0.24, 0.21, t) * R;
    const flare = (0.14 + curlAmt * 0.08) * R;

    const p0 = new THREE.Vector3(partX + 0.12 * R, 0.98 * R, THREE.MathUtils.lerp(0.32, -0.36, t) * R);
    const p1 = new THREE.Vector3(Math.sin(az) * bulge * 0.86, 0.72 * R, Math.cos(az) * bulge * 0.92);
    const p2 = new THREE.Vector3(Math.sin(az) * bulge * 1.05, 0.06 * R, Math.cos(az) * bulge * 1.02);
    const p3 = new THREE.Vector3(
      Math.sin(az) * (bulge * 0.98 + flare * 0.45),
      dropY * 0.62,
      Math.cos(az) * (bulge * 0.96 + flare * 0.25),
    );
    const p4 = new THREE.Vector3(
      Math.sin(az) * (bulge * 0.88 + flare * 0.65) - (t < 0.3 ? 0.06 * R : 0),
      dropY,
      Math.cos(az) * (bulge * 0.86 + flare * 0.35),
    );

    parts.push(
      createSculptedClump(
        [p0, p1, p2, p3, p4],
        [widthScale * 0.62, widthScale * 1.05, widthScale * 1.02, widthScale * 0.68, 0.015 * R],
        [0.06 * R, 0.095 * R, 0.088 * R, 0.062 * R, 0.012 * R],
        { lengthSegs: 16, radialSegs: 8, edgeCrease: 0.22 },
      ),
    );
  }

  // 2. Signature sweeping front-right cheek lock (arcs across brow above eye line, tapers cleanly by jaw!)
  parts.push(
    createSculptedClump(
      [
        new THREE.Vector3(-0.24 * R, 0.96 * R, 0.48 * R),
        new THREE.Vector3(0.28 * R, 0.84 * R, 0.86 * R),
        new THREE.Vector3(0.76 * R, 0.42 * R, 0.82 * R),
        new THREE.Vector3(0.92 * R, -0.22 * R, 0.66 * R),
        new THREE.Vector3(0.84 * R, -0.88 * lenMul * R, 0.56 * R),
      ],
      [0.18 * R, 0.28 * R, 0.26 * R, 0.16 * R, 0.016 * R],
      [0.07 * R, 0.11 * R, 0.095 * R, 0.065 * R, 0.012 * R],
      { lengthSegs: 18, radialSegs: 9, edgeCrease: 0.24 },
    ),
  );

  // 3. Cropped left-side undercut & layered nape wisps (-X side)
  const rng = mulberry32(P.seed * 173 + 41);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const az = THREE.MathUtils.lerp(-Math.PI * 0.92, -0.45, t);
    const backLen = THREE.MathUtils.lerp(0.72, 0.30, t) * lenMul * R;
    const rootDir = sphereDir(THREE.MathUtils.lerp(0.32, 0.48, t) * Math.PI, az);
    const aim = new THREE.Vector3(Math.sin(az) * 0.35, -0.92, Math.cos(az) * 0.35).normalize();
    parts.push(
      makeBlade(rootDir, aim, R, {
        length: backLen * (0.9 + rng() * 0.2),
        halfWidth: THREE.MathUtils.lerp(0.18, 0.11, t) * R,
        lift: 0.14 + rng() * 0.08,
        yaw: (rng() - 0.5) * 0.24,
        tipPitch: -0.28 - curlAmt * 0.18,
        taper: 0.85,
        segs: 8,
        thickness: 0.34,
      }),
    );
  }

  // 4. Clean asymmetrical side-swept forehead locks arching cleanly ABOVE the eyes (no face clipping!)
  const sweepLocks: Array<[number, number, number, number]> = [
    [-0.28, 0.92, 0.56, 0.22],
    [-0.12, 0.94, 0.64, 0.20],
    [0.08, 0.92, 0.70, 0.19],
    [0.26, 0.88, 0.74, 0.18],
  ];
  for (let i = 0; i < sweepLocks.length; i++) {
    const [sx, sy, sz, sw] = sweepLocks[i];
    const p0 = new THREE.Vector3(-0.34 * R, 0.96 * R, (0.34 + i * 0.08) * R);
    const p1 = new THREE.Vector3((sx + 0.16) * R, sy * R, (sz + 0.24) * R);
    const p2 = new THREE.Vector3((sx + 0.48) * R, (sy - 0.34) * R, (sz + 0.36) * R);
    const p3 = new THREE.Vector3((sx + 0.64) * R, (sy - 0.72) * R, (sz + 0.26) * R);
    parts.push(
      createSculptedClump(
        [p0, p1, p2, p3],
        [sw * 0.7 * R, sw * R, sw * 0.72 * R, 0.014 * R],
        [0.065 * R, 0.085 * R, 0.062 * R, 0.012 * R],
        { lengthSegs: 12, radialSegs: 7, edgeCrease: 0.22 },
      ),
    );
  }

  const spines: SpineDef[] = [
    {
      pts: [
        new THREE.Vector3(0.45, 0.72, 0.64),
        new THREE.Vector3(0.88, 0.14, 0.66),
        new THREE.Vector3(0.88, -0.82 * lenMul, 0.50),
      ].map((p) => p.multiplyScalar(R)),
      stiff: [0.90, 0.34, 0.12],
    },
    {
      pts: [
        new THREE.Vector3(0.76, 0.56, -0.42),
        new THREE.Vector3(0.92, -0.10, -0.52),
        new THREE.Vector3(0.86, -0.82 * lenMul, -0.58),
      ].map((p) => p.multiplyScalar(R)),
      stiff: [0.90, 0.36, 0.14],
    },
    {
      pts: [
        new THREE.Vector3(0.0, 0.45, -0.96),
        new THREE.Vector3(0.0, -0.25, -1.06),
        new THREE.Vector3(0.0, -0.86 * lenMul, -0.98),
      ].map((p) => p.multiplyScalar(R)),
      stiff: [0.92, 0.38, 0.14],
    },
  ];

  return { geo: normalizeAndMerge(parts), ties: [], spines };
}

/**
 * Layered Faceted Warrior Hair (inspired by faceted warrior/scholar turnarounds #6 & #7):
 * - Crisp angular swept-back crown spikes with deliberate layered silhouette
 * - Framed temple sideburns + bold cowlick + layered nape tail spikes
 */
function buildLayeredWarriorHair(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const parts: THREE.BufferGeometry[] = [];
  const base = buildSpikyAnimeHair(R, {
    seed: P.seed + 7,
    count: Math.round(92 * P.density),
    sweepAmount: 1.05 * P.sweepGravity,
    gravityAmount: 0.28 * P.sweepGravity,
    lenTop: [0.42, 0.66],
    lenLow: [0.36, 0.54],
    halfWidth: 0.165,
    liftTop: 0.46,
    liftLow: 0.22,
    curl: 0.35 + P.curl * 0.32,
    tipFlick: 0.52 + P.tipFlick * 0.35,
    fringe: true,
    bangs: P.bangs,
    bangLength: P.bangLength * 0.86,
    bangHug: P.bangHug,
    hasHeadband,
  });
  if (base) parts.push(base);

  // Add bold sculpted swept crown ridge clumps (faceted warrior crest)
  const crestConfigs: Array<[number, number, number, number]> = [
    [-0.28, 0.96, 0.36, 0.66],
    [0.02, 1.02, 0.32, 0.74],
    [0.30, 0.95, 0.34, 0.64],
    [-0.18, 0.98, -0.18, 0.68],
    [0.20, 0.98, -0.18, 0.68],
  ];
  for (const [rx, ry, rz, len] of crestConfigs) {
    const p0 = new THREE.Vector3(rx, ry, rz).normalize().multiplyScalar(R * 0.99);
    const dirBack = new THREE.Vector3(rx * 0.45, 0.55, -0.82).normalize();
    const p1 = p0.clone().addScaledVector(dirBack, len * 0.45 * R).add(new THREE.Vector3(0, 0.18 * R, 0));
    const p2 = p1.clone().addScaledVector(dirBack, len * 0.58 * R).add(new THREE.Vector3(0, -0.06 * R, -0.08 * R));
    parts.push(
      createSculptedClump(
        [p0, p1, p2],
        [0.19 * R, 0.17 * R, 0.015 * R],
        [0.095 * R, 0.085 * R, 0.012 * R],
        { lengthSegs: 10, radialSegs: 6, edgeCrease: 0.34 },
      ),
    );
  }

  // Sculpted temple side-locks framing ears cleanly
  for (const sgn of [-1, 1]) {
    parts.push(
      createSculptedClump(
        [
          new THREE.Vector3(sgn * 0.76 * R, 0.48 * R, 0.54 * R),
          new THREE.Vector3(sgn * 0.96 * R, 0.05 * R, 0.48 * R),
          new THREE.Vector3(sgn * 0.88 * R, -0.44 * R, 0.36 * R),
        ],
        [0.14 * R, 0.12 * R, 0.014 * R],
        [0.065 * R, 0.055 * R, 0.01 * R],
        { lengthSegs: 10, radialSegs: 6, edgeCrease: 0.28 },
      ),
    );
  }

  return { geo: normalizeAndMerge(parts), ties: [], spines: [] };
}

/**
 * Volumetric Fluffy Crown (Pixar / 3D animated boy turnaround reference #5):
 * - Lush rounded multi-layered sculpted crown tufts with soft bounce
 * - Sweeping layered brow waves & cushioned ear-framing side tufts
 */
function buildFluffyCrownHair(
  R: number,
  P: VerletHairSculptParams,
  hasHeadband: boolean,
): StyleBuildResult {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(buildCap(R, 44, 20, hasHeadband));

  const rng = mulberry32(P.seed * 313 + 79);
  const vol = THREE.MathUtils.clamp(0.95 + (P.density - 1) * 0.35, 0.8, 1.3);

  // 1. Plush volumetric crown layer — wide soft overlapping ribbon pillows sweeping gently up & right
  const crownRings = [
    { count: 9, phi: 0.22 * Math.PI, len: 0.52 * vol, w: 0.24 * vol, lift: 0.36 },
    { count: 14, phi: 0.36 * Math.PI, len: 0.58 * vol, w: 0.22 * vol, lift: 0.26 },
    { count: 16, phi: 0.52 * Math.PI, len: 0.48 * vol, w: 0.19 * vol, lift: 0.16 },
  ];

  for (const ring of crownRings) {
    for (let i = 0; i < ring.count; i++) {
      const az = ((i + (rng() - 0.5) * 0.35) / ring.count) * Math.PI * 2;
      // Skip directly over eyes on lower ring
      if (ring.phi > 0.42 * Math.PI && Math.cos(az) > 0.42) continue;

      const rootDir = sphereDir(ring.phi + (rng() - 0.5) * 0.08, az);
      // Soft swooping flow: front sweeps slightly rightward & up, back wraps downward smoothly
      const isFront = Math.cos(az) > 0;
      const aim = new THREE.Vector3(
        Math.sin(az) * 0.65 + (isFront ? 0.42 : 0.12),
        isFront ? 0.25 : -0.78,
        Math.cos(az) * 0.55 - 0.25,
      ).normalize();

      parts.push(
        makeBlade(rootDir, aim, R, {
          length: ring.len * (0.86 + rng() * 0.28) * R,
          halfWidth: ring.w * (0.88 + rng() * 0.22) * R,
          lift: ring.lift + rng() * 0.10,
          yaw: (isFront ? 0.32 : -0.12) + (rng() - 0.5) * 0.25,
          tipPitch: -0.45 - P.curl * 0.22,
          taper: 0.72,
          segs: 9,
          thickness: 0.44,
        }),
      );
    }
  }

  // 2. Sculpted signature fluffy front pompadour / soft sweep clumps above brow
  const frontArcs: Array<[number, number, number]> = [
    [-0.36, 0.86, 0.54],
    [-0.10, 0.94, 0.58],
    [0.20, 0.90, 0.58],
    [0.44, 0.80, 0.52],
  ];
  for (let i = 0; i < frontArcs.length; i++) {
    const [fx, fy, fz] = frontArcs[i];
    const p0 = new THREE.Vector3(fx * 0.6, fy, fz * 0.5).normalize().multiplyScalar(R * 1.02);
    const p1 = new THREE.Vector3(fx + 0.14, fy + 0.18 * vol, fz + 0.28).multiplyScalar(R);
    const p2 = new THREE.Vector3(fx + 0.34, fy - 0.16, fz + 0.42).multiplyScalar(R);
    parts.push(
      createSculptedClump(
        [p0, p1, p2],
        [0.22 * R, 0.25 * R, 0.028 * R],
        [0.11 * R, 0.12 * R, 0.018 * R],
        { lengthSegs: 12, radialSegs: 8, edgeCrease: 0.12 },
      ),
    );
  }

  // 3. Soft layered fringe
  parts.push(
    ...buildBangs(R, rng, P.bangs, {
      bangLength: P.bangLength * 0.82,
      bangHug: Math.max(0.76, P.bangHug),
      hasHeadband,
    }),
  );

  return { geo: normalizeAndMerge(parts), ties: [], spines: [] };
}

function legacySpines(style: VerletHairStyleId, R: number): SpineDef[] {
  const P = (list: Array<[number, number, number]>, stiff: number[]): SpineDef => ({
    pts: list.map((p) => new THREE.Vector3(p[0] * R, p[1] * R, p[2] * R)),
    stiff,
  });
  if (style === 'bob' || style === 'undercut_sweep') {
    return [
      P([[-0.15, 1.02, 0.05], [0.00, 1.12, -0.35], [0.00, 0.90, -0.85]], [0.95, 0.55, 0.25]),
      P([[0, 0.55, -0.95], [0, -0.15, -1.08], [0, -0.82, -0.98]], [0.85, 0.35, 0.14]),
      P([[0.48, 0.75, 0.74], [0.92, 0.10, 0.64], [1.02, -0.72, 0.44]], [0.82, 0.28, 0.10]),
      P([[-0.58, 0.65, 0.58], [-0.92, 0.00, 0.46], [-0.80, -0.68, 0.48]], [0.85, 0.32, 0.12]),
      P([[0, 0.20, -0.70], [0, -0.45, -0.55], [0, -0.90, -0.25]], [0.85, 0.35, 0.14]),
    ];
  }
  if (
    style === 'spiky' ||
    style === 'messy' ||
    style === 'pixie' ||
    style === 'layered_warrior' ||
    style === 'fluffy_crown'
  ) {
    return [
      P([[0, 1.02, 0.10], [0, 1.48, -0.35], [0, 1.72, -0.82]], [0.94, 0.42, 0.16]),
      P([[0, 0.35, -1.00], [0, -0.25, -1.35], [0, -0.95, -1.45]], [0.90, 0.36, 0.14]),
      P([[0, 0.92, 0.65], [0, 0.50, 0.98], [0, 0.12, 1.05]], [0.92, 0.44, 0.18]),
      P([[-0.75, 0.45, 0.10], [-1.35, 0.15, -0.35], [-1.62, -0.32, -0.65]], [0.88, 0.32, 0.13]),
      P([[0.75, 0.45, 0.10], [1.35, 0.15, -0.35], [1.62, -0.32, -0.65]], [0.88, 0.32, 0.13]),
    ];
  }
  return [
    P([[0, 1.02, 0.10], [0, 1.04, -0.45]], [0.96, 0.76]),
    P([[0, 0.94, 0.55], [0, 0.58, 0.94]], [0.95, 0.48]),
    P([[0, 0.10, -0.98], [0, -0.55, -0.88]], [0.94, 0.55]),
  ];
}

// ============================================================================
// 10. STUDIO PLAN B HALFTONE SHADOW SHADER + ANIME SHEEN + SCREEN-SPACE LINEART
// ============================================================================
let cachedHairToonGrad: THREE.DataTexture | null = null;
function getHairToonGrad(): THREE.DataTexture {
  if (!cachedHairToonGrad) {
    cachedHairToonGrad = createToonGradient([112, 194, 255]);
  }
  return cachedHairToonGrad;
}

/**
 * Creates a lit MeshToonMaterial injected with:
 * - Rich root-to-tip UV tonal gradient
 * - Stylized anime / Spider-Verse anisotropic angel-ring specular sheen band + gentle rim glow
 * - Exact Plan B Comic Halftone Shadow Shader (rotated Ben-Day dots + cross-hatch in mid/deep shadows)
 */
function createStudioHalftoneHairMaterial(
  baseHex: string,
  shadowHex: string,
  enableHalftone = true,
): {
  material: THREE.MeshToonMaterial;
  shadowUniform: THREE.IUniform<THREE.Color>;
} {
  const shadowUniform: THREE.IUniform<THREE.Color> = {
    value: new THREE.Color(shadowHex),
  };

  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(baseHex),
    gradientMap: getHairToonGrad(),
    side: THREE.FrontSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHairShadowTint = shadowUniform;
    shader.vertexShader =
      `varying vec2 vHairUv;\nvarying vec3 vHairViewNormal;\nvarying vec3 vHairViewDir;\nvarying float vHairLocalY;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vHairUv = uv;
        vHairLocalY = position.y;
        vec4 hairMvPos = modelViewMatrix * vec4(transformed, 1.0);
        vHairViewNormal = normalize(normalMatrix * objectNormal);
        vHairViewDir = normalize(-hairMvPos.xyz);
        `,
      );

    const sheenAndGradientBlock = /* glsl */ `
        // 1. Rich root-to-tip & vertical tonal depth (deeper warm/cool root & nape AO)
        float rootShade = (1.0 - smoothstep(0.0, 0.48, vHairUv.y)) * 0.28;
        float napeShade = (1.0 - smoothstep(-0.24, 0.14, vHairLocalY)) * 0.14;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHairShadowTint * 0.82, clamp(rootShade + napeShade, 0.0, 0.42));

        // 2. Stylized anime / Spider-Verse crown angel-ring specular sheen + subtle rim highlight
        vec3 hN = normalize(vHairViewNormal);
        vec3 hV = normalize(vHairViewDir);
        vec3 hL = normalize(vec3(0.38, 0.78, 0.50));
        vec3 hHalf = normalize(hL + hV);
        float ndh = max(dot(hN, hHalf), 0.0);
        float strandBand = sin(vHairUv.x * 25.1327 + vHairUv.y * 5.0) * 0.5 + 0.5;
        float crownMask = smoothstep(-0.08, 0.18, vHairLocalY) * smoothstep(0.08, 0.35, vHairUv.y);
        float specRing = smoothstep(0.84, 0.94, ndh) * (0.65 + 0.35 * strandBand) * crownMask;
        float rimGlow = pow(1.0 - max(dot(hN, hV), 0.0), 3.2) * smoothstep(-0.15, 0.25, hN.y) * 0.24;
        vec3 sheenTint = mix(gl_FragColor.rgb * 1.38 + vec3(0.14), vec3(1.0, 0.98, 0.95), 0.35);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, sheenTint, clamp(specRing * 0.44 + rimGlow, 0.0, 0.52));
    `;

    const halftoneBlock = enableHalftone
      ? /* glsl */ `
        ${sheenAndGradientBlock}

        // 3. Exact Studio Plan B rotated Ben-Day halftone dots + cross-hatch in mid/deep shadows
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
      : sheenAndGradientBlock;

    shader.fragmentShader =
      `uniform vec3 uHairShadowTint;\nvarying vec2 vHairUv;\nvarying vec3 vHairViewNormal;\nvarying vec3 vHairViewDir;\nvarying float vHairLocalY;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `${halftoneBlock}\n#include <dithering_fragment>`,
      );
  };

  mat.customProgramCacheKey = () =>
    enableHalftone ? 'verlet_hair_plan_b_halftone_v3' : 'verlet_hair_toon_v3';

  return { material: mat, shadowUniform };
}

/**
 * Screen-space pixel-consistent ink lineart matching our studio's #16121e outline shader
 * (sharedOutlineResolution + line boil support), tapered gently toward sharp hair tips
 * so lineart stays crisp and clean at every zoom level while deforming live with Verlet!
 */
function createStudioHairOutlineMaterial(
  widthPx = 2.0,
  colorHex: THREE.ColorRepresentation = 0x16121e,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOutlineColor: { value: new THREE.Color(colorHex) },
      uOutlineWidthPixels: { value: widthPx },
      uViewportResolution: sharedOutlineResolution,
      uBoilTime: sharedOutlineBoilTime,
      uBoilAmp: sharedOutlineBoilAmp,
    },
    side: THREE.BackSide,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1.2,
    polygonOffsetUnits: 1.5,
    vertexShader: /* glsl */ `
      uniform float uOutlineWidthPixels;
      uniform vec2 uViewportResolution;
      uniform float uBoilTime;
      uniform float uBoilAmp;
      void main() {
        vec3 p = position;
        if (uBoilAmp > 0.0001) {
          float phase = uBoilTime * 19.3;
          float n1 = sin(p.x * 38.0 + p.y * 27.0 + phase);
          float n2 = cos(p.y * 44.0 - p.z * 31.0 + phase * 1.37);
          p += normal * (n1 * 0.5 + n2 * 0.5) * uBoilAmp;
        }
        vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vec3 viewNormal = normalize(normalMatrix * normal);
        vec4 clipNormal = projectionMatrix * vec4(viewNormal, 0.0);
        vec2 screenNormal = clipNormal.xy;
        float len = length(screenNormal);
        if (len > 0.0001) {
          screenNormal /= len;
          float tipTaper = mix(1.0, 0.42, clamp(uv.y, 0.0, 1.0));
          float boilPx = uOutlineWidthPixels * tipTaper * (1.0 + uBoilAmp * 16.0 * sin(p.y * 25.0 + uBoilTime * 15.0));
          vec2 offset = screenNormal * (boilPx / uViewportResolution) * (2.0 * clipPosition.w);
          clipPosition.xy += offset;
        }
        gl_Position = clipPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uOutlineColor;
      void main() {
        gl_FragColor = vec4(uOutlineColor, 1.0);
      }
    `,
  });
}

// ============================================================================
// 11. MULTI-SPINE VERLET CAGE (ELLIPSOID HEAD + HEADBAND + TORSO ANTI-CLIP)
// ============================================================================
interface VerletSpineNode {
  restLocal: THREE.Vector3;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  stiffness: number;
}

interface VerletSpineRuntime {
  nodes: VerletSpineNode[];
  restLengths: number[];
  offset: number;
}

// Pre-allocated scratch math helpers (zero per-frame GC allocations)
const _headMat = new THREE.Matrix4();
const _headMatInv = new THREE.Matrix4();
const _headCenterW = new THREE.Vector3();
const _targetW = new THREE.Vector3();
const _diff = new THREE.Vector3();
const _localP = new THREE.Vector3();
const _gravW = new THREE.Vector3();
const _windW = new THREE.Vector3();

class HairVerletCage {
  private readonly geometry: THREE.BufferGeometry;
  private readonly headRx: number;
  private readonly headRy: number;
  private readonly headRz: number;
  private readonly avgR: number;
  private readonly mobMode: 'skirt' | 'radial';
  private readonly mobStart: number;
  private readonly mobRange: number;
  private readonly flex: number;
  private readonly vertCount: number;
  private readonly restPositions: Float32Array;
  private readonly spines: VerletSpineRuntime[];
  private readonly nodeDelta: Float32Array;
  private readonly K: number;
  private readonly infSpine: Int16Array;
  private readonly infSeg: Int8Array;
  private readonly infU: Float32Array;
  private readonly infW: Float32Array;

  constructor(
    geometry: THREE.BufferGeometry,
    headRx: number,
    headRy: number,
    headRz: number,
    spineDefs: SpineDef[],
    mob: ['skirt' | 'radial', number, number],
    flex = 1.0,
  ) {
    this.geometry = geometry;
    this.headRx = headRx;
    this.headRy = headRy;
    this.headRz = headRz;
    this.avgR = (headRx + headRy + headRz) / 3;
    this.mobMode = mob[0];
    this.mobStart = mob[1] * this.avgR;
    this.mobRange = Math.max(1e-4, mob[2] * this.avgR);
    this.flex = flex;

    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    this.vertCount = posAttr.count;
    this.restPositions = new Float32Array(posAttr.array as Float32Array);

    let nodeCount = 0;
    this.spines = spineDefs.map((def) => {
      const nodes: VerletSpineNode[] = def.pts.map((p, idx) => ({
        restLocal: p.clone(),
        pos: p.clone(),
        prev: p.clone(),
        stiffness: def.stiff[idx] ?? 0.25,
      }));
      const restLengths: number[] = [];
      for (let i = 0; i < nodes.length - 1; i++) {
        restLengths.push(Math.max(1e-4, nodes[i].restLocal.distanceTo(nodes[i + 1].restLocal)));
      }
      const offset = nodeCount;
      nodeCount += nodes.length;
      return { nodes, restLengths, offset };
    });
    this.nodeDelta = new Float32Array(nodeCount * 3);

    // Distance-normalized multi-spine skinning (works identically regardless of head world radius!)
    const K = Math.min(3, this.spines.length);
    this.K = K;
    const n = this.vertCount;
    this.infSpine = new Int16Array(n * K);
    this.infSeg = new Int8Array(n * K);
    this.infU = new Float32Array(n * K);
    this.infW = new Float32Array(n * K);

    const invRSq = 1.0 / Math.max(1e-6, this.avgR * this.avgR);
    const v = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ap = new THREE.Vector3();
    const cand: Array<[number, number, number, number]> = [];

    for (let i = 0; i < n; i++) {
      v.fromArray(this.restPositions, i * 3);
      cand.length = 0;
      for (let s = 0; s < this.spines.length; s++) {
        const nodes = this.spines[s].nodes;
        let best = Infinity;
        let bestSeg = 0;
        let bestU = 0;
        for (let k = 0; k < nodes.length - 1; k++) {
          ab.subVectors(nodes[k + 1].restLocal, nodes[k].restLocal);
          ap.subVectors(v, nodes[k].restLocal);
          const u = THREE.MathUtils.clamp(ap.dot(ab) / Math.max(1e-9, ab.lengthSq()), 0, 1);
          const d = ap.distanceToSquared(ab.multiplyScalar(u)) * invRSq;
          if (d < best) {
            best = d;
            bestSeg = k;
            bestU = u;
          }
        }
        cand.push([best, s, bestSeg, bestU]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      let sumW = 0;
      for (let k = 0; k < K; k++) {
        const c = cand[k];
        const w = 1.0 / (Math.pow(c[0], 1.1) + 0.04);
        this.infSpine[i * K + k] = c[1];
        this.infSeg[i * K + k] = c[2];
        this.infU[i * K + k] = c[3];
        this.infW[i * K + k] = w;
        sumW += w;
      }
      for (let k = 0; k < K; k++) this.infW[i * K + k] /= sumW;
    }
  }

  public applyImpulse(ix: number, iy: number, iz: number): void {
    const scale = this.avgR * 0.018;
    for (const spine of this.spines) {
      const n = spine.nodes.length;
      for (let i = 1; i < n; i++) {
        const w = i / Math.max(1, n - 1);
        spine.nodes[i].prev.x -= ix * w * scale;
        spine.nodes[i].prev.y -= iy * w * scale;
        spine.nodes[i].prev.z -= iz * w * scale;
      }
    }
  }

  public resetToRest(headMatrix: THREE.Matrix4, headbandPad = 0): void {
    for (const spine of this.spines) {
      for (const n of spine.nodes) {
        n.pos.copy(n.restLocal).applyMatrix4(headMatrix);
        n.prev.copy(n.pos);
      }
    }
    const posArr = this.geometry.getAttribute('position').array as Float32Array;
    posArr.set(this.restPositions);
    this.enforceAntiClippingPass(posArr, headbandPad);
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  /**
   * Enforces zero clipping against:
   * 1) Ellipsoid skull (headRx, headRy, headRz) with 3.6% safety margin
   * 2) Front face / 3D eyebrow & optional headband clearance zone
   * 3) Body-adaptive neck + broad shoulder-shelf ellipsoid below the chin so long hair drapes over clothes!
   */
  private enforceAntiClippingPass(
    posArr: Float32Array,
    headbandPad: number,
    shoulderWidthMul = 1.0,
    torsoDepthMul = 1.0,
  ): void {
    const colRx = this.headRx * 1.058;
    const colRy = this.headRy * 1.056;
    const colRz = this.headRz * 1.060;
    const neckRx = this.headRx * 0.70;
    const neckRz = this.headRz * 0.62;
    const shoulderRx = this.headRx * 1.02 * THREE.MathUtils.clamp(shoulderWidthMul, 0.82, 1.55);
    const shoulderRz = this.headRz * 0.84 * THREE.MathUtils.clamp(torsoDepthMul, 0.82, 1.45);
    const chinY = -this.headRy * 0.94;
    const shoulderY = -this.headRy * 1.38;

    for (let i = 0; i < this.vertCount; i++) {
      const idx3 = i * 3;
      let nx = posArr[idx3];
      let ny = posArr[idx3 + 1];
      let nz = posArr[idx3 + 2];

      // 1. Ellipsoid skull collision (+ front brow/eye/headband margin + ear clearance zone!)
      const inFrontFace = nz > this.headRz * 0.22 && ny > -this.headRy * 0.32 && ny < this.headRy * 0.82;
      const inEarBand = Math.abs(nx) > this.headRx * 0.72 && Math.abs(ny + 0.025) < 0.085 && Math.abs(nz + 0.022) < 0.075;
      const extraPad = inFrontFace ? Math.max(0.012, headbandPad * 0.72) : 0;
      const earPadX = inEarBand ? 0.026 : 0;
      const rx = colRx + extraPad + earPadX;
      const ry = colRy + extraPad * 0.45;
      const rz = colRz + extraPad;

      const ex = nx / rx;
      const ey = ny / ry;
      const ez = nz / rz;
      const eSq = ex * ex + ey * ey + ez * ez;
      if (eSq < 1.0 && eSq > 1e-8) {
        const inv = 1.0 / Math.sqrt(eSq);
        nx = ex * inv * rx;
        ny = ey * inv * ry;
        nz = ez * inv * rz;
      }

      // 2. Body-adaptive neck & shoulder shelf clearance below chin so long hair & sweeps drape cleanly!
      if (ny < chinY) {
        const shoulderBlend = THREE.MathUtils.smoothstep(chinY - ny, 0, Math.abs(shoulderY - chinY));
        const curTorsoRx = THREE.MathUtils.lerp(neckRx, shoulderRx, shoulderBlend);
        const curTorsoRz = THREE.MathUtils.lerp(neckRz, shoulderRz, shoulderBlend);
        const tx = nx / curTorsoRx;
        const tz = (nz - 0.008) / curTorsoRz;
        const tSq = tx * tx + tz * tz;
        if (tSq < 1.0 && tSq > 1e-8) {
          const invT = 1.0 / Math.sqrt(tSq);
          nx = tx * invT * curTorsoRx;
          nz = tz * invT * curTorsoRz + 0.008;
        }
      }

      posArr[idx3] = nx;
      posArr[idx3 + 1] = ny;
      posArr[idx3 + 2] = nz;
    }
  }

  public update(
    dt: number,
    headMatrix: THREE.Matrix4,
    headMatrixInverse: THREE.Matrix4,
    gravity: THREE.Vector3,
    wind: THREE.Vector3,
    headbandPad = 0,
    shoulderWidthMul = 1.0,
    torsoDepthMul = 1.0,
  ): void {
    const clampedDt = Math.min(dt, 0.033);
    const substeps = 2;
    const h = clampedDt / substeps;
    const hSq = h * h;
    const flex = this.flex;

    // Account for dynamic head scale (e.g. Chibi / Tall body presets)
    const headScale =
      Math.hypot(headMatrix.elements[0], headMatrix.elements[1], headMatrix.elements[2]) || 1.0;

    for (let step = 0; step < substeps; step++) {
      for (const spine of this.spines) {
        const nodes = spine.nodes;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          _targetW.copy(n.restLocal).applyMatrix4(headMatrix);
          if (i === 0) {
            n.pos.copy(_targetW);
            n.prev.copy(_targetW);
            continue;
          }
          const vx = (n.pos.x - n.prev.x) * 0.89;
          const vy = (n.pos.y - n.prev.y) * 0.89;
          const vz = (n.pos.z - n.prev.z) * 0.89;
          n.prev.copy(n.pos);
          n.pos.x += vx + (gravity.x + wind.x) * hSq;
          n.pos.y += vy + (gravity.y + wind.y) * hSq;
          n.pos.z += vz + (gravity.z + wind.z) * hSq;

          const stiff = THREE.MathUtils.clamp(1 - (1 - n.stiffness) * flex, 0.02, 1);
          const pull = 1.0 - Math.pow(1.0 - stiff, h * 30.0);
          n.pos.lerp(_targetW, pull);
        }

        // 2-pass interleaved distance constraints + spine ellipsoid collision
        const spRx = this.headRx * 1.045;
        const spRy = this.headRy * 1.045;
        const spRz = this.headRz * 1.045;
        for (let pass = 0; pass < 2; pass++) {
          for (let i = 0; i < nodes.length - 1; i++) {
            const a = nodes[i];
            const b = nodes[i + 1];
            const restL = spine.restLengths[i] * headScale;
            _diff.subVectors(b.pos, a.pos);
            const d = _diff.length();
            if (d > 1e-6) {
              const err = (d - restL) / d;
              if (i === 0) {
                b.pos.addScaledVector(_diff, -err);
              } else {
                a.pos.addScaledVector(_diff, err * 0.25);
                b.pos.addScaledVector(_diff, -err * 0.75);
              }
            }
          }
          for (let i = 1; i < nodes.length; i++) {
            _localP.copy(nodes[i].pos).applyMatrix4(headMatrixInverse);
            const ex = _localP.x / spRx;
            const ey = _localP.y / spRy;
            const ez = _localP.z / spRz;
            const eSq = ex * ex + ey * ey + ez * ez;
            if (eSq < 1.0 && eSq > 1e-8) {
              const inv = 1.0 / Math.sqrt(eSq);
              _localP.set(ex * inv * spRx, ey * inv * spRy, ez * inv * spRz);
              nodes[i].pos.copy(_localP).applyMatrix4(headMatrix);
            }
          }
        }
      }
    }

    // Node displacement per spine in head-local space
    for (const spine of this.spines) {
      for (let k = 0; k < spine.nodes.length; k++) {
        _localP
          .copy(spine.nodes[k].pos)
          .applyMatrix4(headMatrixInverse)
          .sub(spine.nodes[k].restLocal);
        const o = (spine.offset + k) * 3;
        this.nodeDelta[o] = _localP.x;
        this.nodeDelta[o + 1] = _localP.y;
        this.nodeDelta[o + 2] = _localP.z;
      }
    }

    const posArr = this.geometry.getAttribute('position').array as Float32Array;
    const K = this.K;
    const delta = this.nodeDelta;
    const skirt = this.mobMode === 'skirt';
    const skirtTop = this.headRy * 1.05;

    for (let i = 0; i < this.vertCount; i++) {
      const idx3 = i * 3;
      const rx = this.restPositions[idx3];
      const ry = this.restPositions[idx3 + 1];
      const rz = this.restPositions[idx3 + 2];

      let mobility: number;
      if (skirt) {
        mobility = THREE.MathUtils.clamp((skirtTop - ry) / this.mobRange, 0.0, 1.0);
      } else {
        const dist = Math.hypot(rx, ry, rz);
        mobility = THREE.MathUtils.clamp((dist - this.mobStart) / this.mobRange, 0.0, 1.0);
      }
      const mobWeight = mobility * mobility;

      let dx = 0;
      let dy = 0;
      let dz = 0;
      if (mobWeight > 0.0001) {
        for (let k = 0; k < K; k++) {
          const c = i * K + k;
          const w = this.infW[c];
          const sp = this.spines[this.infSpine[c]];
          const o0 = (sp.offset + this.infSeg[c]) * 3;
          const o1 = o0 + 3;
          const u = this.infU[c];
          dx += (delta[o0] + (delta[o1] - delta[o0]) * u) * w;
          dy += (delta[o0 + 1] + (delta[o1 + 1] - delta[o0 + 1]) * u) * w;
          dz += (delta[o0 + 2] + (delta[o1 + 2] - delta[o0 + 2]) * u) * w;
        }
      }

      posArr[idx3] = rx + dx * mobWeight;
      posArr[idx3 + 1] = ry + dy * mobWeight;
      posArr[idx3 + 2] = rz + dz * mobWeight;
    }

    this.enforceAntiClippingPass(posArr, headbandPad, shoulderWidthMul, torsoDepthMul);
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}

// ============================================================================
// 12. MAIN VERLET HAIR RIG (PLUG-AND-PLAY FOR STICKMAN 3D RIG)
// ============================================================================
export class VerletHairRig {
  public readonly group: THREE.Group;
  public readonly style: VerletHairStyleId;
  public readonly params: VerletHairSculptParams;

  private readonly headRx: number;
  private readonly headRy: number;
  private readonly headRz: number;
  private readonly avgR: number;

  private readonly hairMat: THREE.MeshToonMaterial;
  private readonly hairShadowUniform: THREE.IUniform<THREE.Color>;
  private readonly outlineMat: THREE.ShaderMaterial;
  private readonly tieMat: THREE.MeshToonMaterial;
  private readonly tieOutlineMat: THREE.ShaderMaterial;

  private readonly cage: HairVerletCage | null = null;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly prevHeadCenter = new THREE.Vector3();
  private initialized = false;

  constructor(config: VerletHairConfig) {
    this.group = new THREE.Group();
    this.group.userData.isNonSolid = true;
    this.group.userData.isHair = true;
    this.style = config.style;
    this.headRx = config.headRx ?? 0.26;
    this.headRy = config.headRy ?? 0.245;
    this.headRz = config.headRz ?? 0.23;
    this.avgR = (this.headRx + this.headRy + this.headRz) / 3;

    const meta = VERLET_HAIR_STYLE_META[this.style] ?? VERLET_HAIR_STYLE_META.bob;
    this.params = {
      ...DEFAULT_VERLET_HAIR_PARAMS,
      bangs: meta.defaultBangs,
      ...config.params,
    };

    const enableHalftone = config.halftoneShadow ?? true;
    const outlinePx = config.outlineWidthPx ?? 2.05;

    // 1. Studio Plan B Halftone Shadow Material + Matching Screen-Space Lineart
    const { material: hairMat, shadowUniform } = createStudioHalftoneHairMaterial(
      config.tipColor,
      config.rootColor,
      enableHalftone,
    );
    this.hairMat = hairMat;
    this.hairShadowUniform = shadowUniform;
    this.outlineMat = createStudioHairOutlineMaterial(outlinePx, 0x16121e);

    const { material: tieMat } = createStudioHalftoneHairMaterial(
      config.scrunchieColor ?? '#d9383a',
      '#1e1624',
      enableHalftone,
    );
    this.tieMat = tieMat;
    this.tieOutlineMat = createStudioHairOutlineMaterial(Math.max(1.5, outlinePx * 0.85), 0x16121e);

    this.disposables.push(this.hairMat, this.outlineMat, this.tieMat, this.tieOutlineMat);

    if (this.style === 'bald') {
      return;
    }

    // 2. Build normalized V2 geometry at R = 1.0, then ellipsoid-scale onto our stickman head
    const hasHeadband = Boolean(config.hasHeadband);
    const built = this.buildNormalizedStyle(hasHeadband);
    const geo = built.geo;
    if (!geo) return;

    const scaleMat = new THREE.Matrix4().makeScale(this.headRx, this.headRy, this.headRz);
    geo.applyMatrix4(scaleMat);
    geo.computeVertexNormals();
    this.disposables.push(geo);

    // Scale & attach scrunchies / bows / end ties with matching studio lineart
    for (const tieGeo of built.ties ?? []) {
      tieGeo.applyMatrix4(scaleMat);
      tieGeo.computeVertexNormals();
      this.disposables.push(tieGeo);
      const tm = new THREE.Mesh(tieGeo, this.tieMat);
      tm.castShadow = true;
      tm.receiveShadow = true;
      const tOut = new THREE.Mesh(tieGeo, this.tieOutlineMat);
      tOut.renderOrder = -1;
      tm.add(tOut);
      this.group.add(tm);
    }

    // Main hair mesh + live-deforming screen-space outline sharing the exact same BufferGeometry!
    const hairMesh = new THREE.Mesh(geo, this.hairMat);
    hairMesh.castShadow = true;
    hairMesh.receiveShadow = true;
    hairMesh.frustumCulled = false;

    const outlineMesh = new THREE.Mesh(geo, this.outlineMat);
    outlineMesh.castShadow = false;
    outlineMesh.receiveShadow = false;
    outlineMesh.frustumCulled = false;
    outlineMesh.renderOrder = -1;

    this.group.add(hairMesh, outlineMesh);

    // 3. Scale Verlet spines to ellipsoid head space and bind HairVerletCage
    const rawSpines = [...legacySpines(this.style, 1.0), ...(built.spines ?? [])];
    const scaledSpines: SpineDef[] = rawSpines.map((sp) => ({
      pts: sp.pts.map((p) =>
        new THREE.Vector3(p.x * this.headRx, p.y * this.headRy, p.z * this.headRz),
      ),
      stiff: sp.stiff.slice(),
    }));

    this.cage = new HairVerletCage(
      geo,
      this.headRx,
      this.headRy,
      this.headRz,
      scaledSpines,
      meta.mob,
      this.params.flex,
    );
  }

  private buildNormalizedStyle(hasHeadband: boolean): StyleBuildResult {
    const R = 1.0;
    const P = this.params;
    const fringeOpts = {
      bangs: P.bangs,
      bangLength: P.bangLength,
      bangHug: P.bangHug,
      hasHeadband,
    };

    switch (this.style) {
      case 'bob':
        return {
          geo: buildAsymmetricalSCurveBob(R, {
            partX: -0.22 * R,
            bellFlare: P.sweepGravity,
            curtainSweep: 0.55 + P.curl * 0.5,
            bangLength: 0.52 + P.bangLength * 0.62,
          }),
        };
      case 'spiky':
        return {
          geo: buildSpikyAnimeHair(R, {
            seed: P.seed,
            count: Math.round(120 * P.density),
            sweepAmount: 0.90 * P.sweepGravity,
            gravityAmount: 0.35 * P.sweepGravity,
            curl: P.curl,
            tipFlick: P.tipFlick,
            ...fringeOpts,
          }),
        };
      case 'messy':
        return {
          geo: buildMessyTousledHair(R, {
            seed: P.seed,
            count: Math.round(135 * P.density),
            sweepAmount: 0.45 * P.sweepGravity,
            gravityAmount: 0.65 * P.sweepGravity,
            curl: P.curl * 1.35,
            tipFlick: P.tipFlick,
            ...fringeOpts,
          }),
        };
      case 'pixie': {
        const base = buildSpikyAnimeHair(R, {
          seed: P.seed,
          count: Math.round(148 * P.density),
          sweepAmount: 0.5,
          gravityAmount: 0.5,
          lenTop: [0.26, 0.40],
          lenLow: [0.32, 0.52],
          halfWidth: 0.135,
          liftTop: 0.42,
          liftLow: 0.14,
          curl: 0.35 + P.curl * 0.4,
          swirlBias: 0.3,
          tipFlick: P.tipFlick * 0.6,
          fringe: true,
          bangs: P.bangs,
          bangLength: P.bangLength * 0.85,
          bangHug: P.bangHug,
          hasHeadband,
        });
        const ah = buildAhoge(R);
        return {
          geo: base ? normalizeAndMerge([base, ah.geo]) : ah.geo,
          spines: ah.spines,
        };
      }
      case 'undercut_sweep':
        return buildUndercutSweepHair(R, P, hasHeadband);
      case 'layered_warrior':
        return buildLayeredWarriorHair(R, P, hasHeadband);
      case 'fluffy_crown':
        return buildFluffyCrownHair(R, P, hasHeadband);
      case 'hime':
        return buildHimeLong(R, P, hasHeadband);
      case 'ponytail':
        return buildPonytail(R, P, hasHeadband);
      case 'twintails':
        return buildTwinTails(R, P, hasHeadband);
      case 'drills':
        return buildDrillTails(R, P, hasHeadband);
      case 'braid':
        return buildBraid(R, P, hasHeadband);
      case 'bun':
        return buildMessyBun(R, P, hasHeadband);
      default:
        return { geo: null };
    }
  }

  /**
   * Instant recolor (base bright color + shadow/root tone + scrunchie/bow color) — zero rebuild!
   */
  public setColors(rootHex: string, tipHex: string, scrunchieHex?: string): void {
    this.hairMat.color.set(tipHex);
    this.hairShadowUniform.value.set(rootHex);
    if (scrunchieHex) {
      this.tieMat.color.set(scrunchieHex);
    }
  }

  public snapToRest(headObj: THREE.Object3D, headbandPad = 0): void {
    if (!this.cage) return;
    headObj.updateWorldMatrix(true, false);
    _headMat.copy(headObj.matrixWorld);
    _headCenterW.setFromMatrixPosition(_headMat);
    this.prevHeadCenter.copy(_headCenterW);
    this.cage.resetToRest(_headMat, headbandPad);
    this.initialized = true;
  }

  public applyImpulse(ix: number, iy: number, iz: number): void {
    if (!this.initialized || !this.cage) return;
    this.cage.applyImpulse(ix, iy, iz);
  }

  public update(headObj: THREE.Object3D, dt: number, opts?: VerletHairUpdateOptions): void {
    if (!this.cage) return;

    headObj.updateWorldMatrix(true, false);
    _headMat.copy(headObj.matrixWorld);
    _headCenterW.setFromMatrixPosition(_headMat);
    const headbandPad = opts?.headbandPadding ?? 0.006;

    // Auto-snap on first tick, explicit reset, or large scene-cut teleport
    if (
      !this.initialized ||
      opts?.snapToRest ||
      _headCenterW.distanceToSquared(this.prevHeadCenter) > 0.65
    ) {
      this.snapToRest(headObj, headbandPad);
      return;
    }

    // Compute real world-space head velocity for organic slipstream & whip inertia!
    const safeDt = Math.max(0.004, Math.min(0.05, dt || 0.016));
    const headVx = THREE.MathUtils.clamp((_headCenterW.x - this.prevHeadCenter.x) / safeDt, -5.5, 5.5);
    const headVy = THREE.MathUtils.clamp((_headCenterW.y - this.prevHeadCenter.y) / safeDt, -4.5, 4.5);
    const headVz = THREE.MathUtils.clamp((_headCenterW.z - this.prevHeadCenter.z) / safeDt, -5.5, 5.5);
    this.prevHeadCenter.copy(_headCenterW);

    if (opts?.frozen) {
      return;
    }

    _headMatInv.copy(_headMat).invert();

    // Scale gravity & wind proportionally to our stickman head radius so motion feels identically lush!
    const gravityMag = (opts?.gravity ?? 8.5) * this.avgR;
    const windAmt = (opts?.windStrength ?? 0.42) * this.avgR * 2.4;
    const dragGain = this.avgR * 3.8;
    const tSec = opts?.timeSec ?? 0;

    _gravW.set(0, -gravityMag, 0);
    _windW.set(
      (Math.sin(tSec * 2.2) * 0.65 + Math.sin(tSec * 4.5 + 1.1) * 0.35) * windAmt - headVx * dragGain,
      Math.sin(tSec * 3.1) * windAmt * 0.18 - headVy * dragGain * 0.55,
      (Math.cos(tSec * 1.8 + 0.5) * 0.55 - 0.15) * windAmt - headVz * dragGain,
    );

    this.cage.update(
      dt,
      _headMat,
      _headMatInv,
      _gravW,
      _windW,
      headbandPad,
      opts?.shoulderWidthMul ?? 1.0,
      opts?.torsoDepthMul ?? 1.0,
    );
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
