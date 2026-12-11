import * as THREE from 'three';
import { addScreenSpaceOutline } from './shaders';

const INK_COLOR = 0x16121e;

export type OutfitMatRole = 'primary' | 'shade' | 'inner' | 'accent' | 'trim' | 'skin';
export type OutfitLayerTag = 'base' | 'outer_shell' | 'hood_cowl' | 'hip_skirt';
export type OutfitSleeveMode =
  | 'armhole_cap'
  | 'short_tee'
  | 'long_hoodie'
  | 'long_jacket'
  | 'long_suit';

export interface OutfitFitSpec {
  baseHalfX: number;
  frontZ: number;
  baseShoulderY: number;
  socketEmbed: number;
  shoulderPad: number;
  sleeveMode: OutfitSleeveMode;
}

/**
 * Contract 5: Derived Shoulder-Fit Specs for every outfit.
 * One invariant formula handles all 36 (6 outfits x 6 body types) shoulder placements:
 *   shoulderX = baseHalfX * torsoSx + armRadius * (1 - socketEmbed) + shoulderPad
 *   shoulderY = baseShoulderY * torsoSy
 */
export const OUTFIT_FIT_SPECS: Record<string, OutfitFitSpec> = {
  superpower_time: {
    baseHalfX: 0.164,
    frontZ: 0.122,
    baseShoulderY: 0.402,
    socketEmbed: 0.55,
    shoulderPad: 0.004,
    sleeveMode: 'armhole_cap',
  },
  lilac_tee_skirt: {
    baseHalfX: 0.132,
    frontZ: 0.112,
    baseShoulderY: 0.395,
    socketEmbed: 0.72,
    shoulderPad: 0.002,
    sleeveMode: 'short_tee',
  },
  hoodie: {
    baseHalfX: 0.148,
    frontZ: 0.128,
    baseShoulderY: 0.404,
    socketEmbed: 0.72,
    shoulderPad: 0.004,
    sleeveMode: 'long_hoodie',
  },
  casual_jacket: {
    baseHalfX: 0.150,
    frontZ: 0.124,
    baseShoulderY: 0.404,
    socketEmbed: 0.72,
    shoulderPad: 0.004,
    sleeveMode: 'long_jacket',
  },
  gym_crop: {
    baseHalfX: 0.132,
    frontZ: 0.110,
    baseShoulderY: 0.398,
    socketEmbed: 0.55,
    shoulderPad: 0.003,
    sleeveMode: 'armhole_cap',
  },
  mayor_suit: {
    baseHalfX: 0.152,
    frontZ: 0.124,
    baseShoulderY: 0.408,
    socketEmbed: 0.72,
    shoulderPad: 0.004,
    sleeveMode: 'long_suit',
  },
  gym_tank: {
    baseHalfX: 0.142,
    frontZ: 0.118,
    baseShoulderY: 0.400,
    socketEmbed: 0.55,
    shoulderPad: 0.003,
    sleeveMode: 'armhole_cap',
  },
  coat: {
    baseHalfX: 0.152,
    frontZ: 0.126,
    baseShoulderY: 0.406,
    socketEmbed: 0.72,
    shoulderPad: 0.004,
    sleeveMode: 'long_jacket',
  },
};

export interface RigidOutfitMaterials {
  primary: THREE.Material;
  shade: THREE.Material;
  inner: THREE.Material;
  accent: THREE.Material;
  trim: THREE.Material;
  skin: THREE.Material;
}

function tagMesh(
  mesh: THREE.Mesh,
  role: OutfitMatRole,
  layer: OutfitLayerTag = 'base',
  counterScale = false,
): THREE.Mesh {
  mesh.userData.outfitMatRole = role;
  mesh.userData.outfitLayer = layer;
  if (counterScale) mesh.userData.counterScaleEmblem = true;
  return mesh;
}

/**
 * Builds a single continuous C-shaped open-front jacket/blazer shell with ZERO internal seam lines.
 * Extrudes a single closed U-profile in XZ vertically along Y, then applies subtle lapel/shoulder shaping.
 */
export function createUnifiedOpenJacketShellGeometry(opts: {
  outerHalfX: number;
  outerFrontZ: number;
  outerBackZ: number;
  wallThick: number;
  openHalfGapX: number;
  bottomY: number;
  topY: number;
  roundCorner?: number;
  lapelFlare?: number;
  taperWaist?: number;
}): THREE.BufferGeometry {
  const {
    outerHalfX: ox,
    outerFrontZ: fz,
    outerBackZ: bz,
    wallThick: wt,
    openHalfGapX: gx,
    bottomY,
    topY,
    roundCorner = 0.022,
    lapelFlare = 0.0,
    taperWaist = 0.0,
  } = opts;

  const ix = Math.max(gx + 0.014, ox - wt);
  const ibz = bz - wt;
  const ifz = fz - wt;
  const r = Math.min(roundCorner, wt * 0.85, (ox - gx) * 0.45);

  // Single closed U-profile in 2D shape space (shape X = world X, shape Y = world -Z after rotateX(-PI/2))
  // Wait: rotateX(-PI/2) maps (sx, sy, sz) -> (sx, sz, -sy)!
  // So sy = -worldZ: front (+fz) is sy = -fz; back (-bz) is sy = +bz!
  const s = new THREE.Shape();
  // Start at right front inner edge
  s.moveTo(gx, -ifz);
  s.lineTo(gx, -fz);
  s.lineTo(ox - r, -fz);
  s.quadraticCurveTo(ox, -fz, ox, -fz + r);
  s.lineTo(ox, bz - r);
  s.quadraticCurveTo(ox, bz, ox - r, bz);
  s.lineTo(-ox + r, bz);
  s.quadraticCurveTo(-ox, bz, -ox, bz - r);
  s.lineTo(-ox, -fz + r);
  s.quadraticCurveTo(-ox, -fz, -ox + r, -fz);
  s.lineTo(-gx, -fz);
  s.lineTo(-gx, -ifz);
  // Inner cavity wall (back to right front inner edge)
  s.lineTo(-ix, -ifz);
  s.lineTo(-ix, ibz);
  s.lineTo(ix, ibz);
  s.lineTo(ix, -ifz);
  s.closePath();

  const height = topY - bottomY;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: height,
    steps: 6,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 8,
  });

  // Map extrusion depth (+Z) -> world +Y, shape +Y -> world -Z
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bottomY, 0);

  // Optional subtle anatomical taper + angled cropped/lapel contour
  if (lapelFlare !== 0 || taperWaist !== 0) {
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);
      const ty = THREE.MathUtils.clamp((y - bottomY) / Math.max(0.01, height), 0, 1);

      if (taperWaist !== 0) {
        // Gentle hourglass/tailored waist taper near lower-mid torso
        const waistCurve = Math.sin(ty * Math.PI);
        const sFactor = 1 - taperWaist * (1 - ty * 0.45) * waistCurve;
        x *= sFactor;
        z *= 1 - taperWaist * 0.5 * waistCurve;
      }

      if (lapelFlare !== 0 && z > 0.02 && Math.abs(x) < gx + 0.03) {
        // Open V-lapel sweep near upper chest OR angled lower crop
        const openPush = lapelFlare * ty;
        x += Math.sign(x || 1) * openPush;
      }

      pos.setXYZ(i, x, y, z);
    }
    pos.needsUpdate = true;
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: Creates a sleek inner torso base (used inside open jackets/suits/hoodies so
 * swapping to Verlet cloth keeps a clean fitted shirt underneath!).
 */
function createInnerTorsoLathe(
  scaleX: number,
  scaleZ: number,
  topY = 0.442,
): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.001, -0.025),
    new THREE.Vector2(0.118, -0.020),
    new THREE.Vector2(0.124, 0.050),
    new THREE.Vector2(0.118, 0.175),
    new THREE.Vector2(0.124, 0.315),
    new THREE.Vector2(0.116, 0.402),
    new THREE.Vector2(0.068, topY),
    new THREE.Vector2(0.001, topY + 0.004),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.scale(scaleX, 1.0, scaleZ);
  return geo;
}

/**
 * 1. OVERHAULED STREET HOODIE
 * Sculpted tapered hoodie torso + ribbed hem + curved chest kangaroo pouch + resting draped hood behind neck + drawstrings.
 */
export function buildStreetHoodieOutfitGroup(
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rigid_street_hoodie';

  // Inner fitted tee base (remains visible cleanly if Verlet jacket/trench coat replaces outer hoodie shell)
  const innerGeo = createInnerTorsoLathe(1.02, 0.82, 0.438);
  disposables.push(innerGeo);
  const innerBase = tagMesh(new THREE.Mesh(innerGeo, mats.inner), 'inner', 'base');
  innerBase.castShadow = true;
  innerBase.receiveShadow = true;
  addScreenSpaceOutline(innerBase, 2.1, INK_COLOR);
  group.add(innerBase);

  // Relaxed sculpted hoodie outer torso (Lathe silhouette with ribbed lower hem taper)
  const hoodiePts = [
    new THREE.Vector2(0.001, 0.028),
    new THREE.Vector2(0.126, 0.028),
    new THREE.Vector2(0.132, 0.075), // ribbed waistband top
    new THREE.Vector2(0.146, 0.140), // relaxed lower pouch fullness
    new THREE.Vector2(0.148, 0.285), // chest
    new THREE.Vector2(0.142, 0.398), // shoulder slope
    new THREE.Vector2(0.088, 0.448), // collar opening
    new THREE.Vector2(0.001, 0.448),
  ];
  const hoodieGeo = new THREE.LatheGeometry(hoodiePts, 28);
  hoodieGeo.scale(1.04, 1.0, 0.88);
  disposables.push(hoodieGeo);
  const hoodieBody = tagMesh(new THREE.Mesh(hoodieGeo, mats.primary), 'primary', 'outer_shell');
  hoodieBody.castShadow = true;
  hoodieBody.receiveShadow = true;
  addScreenSpaceOutline(hoodieBody, 2.35, INK_COLOR);
  group.add(hoodieBody);

  // Dark ribbed waist hem band
  const hemGeo = new THREE.CylinderGeometry(0.136, 0.128, 0.052, 24);
  hemGeo.scale(1.04, 1.0, 0.88);
  disposables.push(hemGeo);
  const hemBand = tagMesh(new THREE.Mesh(hemGeo, mats.shade), 'shade', 'outer_shell');
  hemBand.position.set(0, 0.052, 0);
  addScreenSpaceOutline(hemBand, 2.0, INK_COLOR);
  group.add(hemBand);

  // Contoured curved front kangaroo pocket (cylindrical shell arc hugging front belly — zero protruding box!)
  const pocketGeo = new THREE.CylinderGeometry(
    0.151,
    0.148,
    0.105,
    18,
    1,
    true,
    -Math.PI * 0.28,
    Math.PI * 0.56,
  );
  pocketGeo.scale(1.04, 1.0, 0.89);
  // Give subtle outward depth by solidifying via radial offset + beveled top lip
  disposables.push(pocketGeo);
  const pocketShell = tagMesh(new THREE.Mesh(pocketGeo, mats.shade), 'shade', 'outer_shell');
  pocketShell.position.set(0, 0.158, 0.005);
  pocketShell.castShadow = true;
  addScreenSpaceOutline(pocketShell, 1.8, INK_COLOR);
  group.add(pocketShell);

  // Draped resting hood cowl + back hood pouch (hidden when cape/poncho Verlet cloth is active!)
  const cowlGeo = new THREE.TorusGeometry(0.098, 0.036, 10, 22);
  cowlGeo.rotateX(Math.PI / 2 - 0.22);
  disposables.push(cowlGeo);
  const cowl = tagMesh(new THREE.Mesh(cowlGeo, mats.shade), 'shade', 'hood_cowl', true);
  cowl.position.set(0, 0.448, -0.018);
  cowl.castShadow = true;
  addScreenSpaceOutline(cowl, 2.0, INK_COLOR);
  group.add(cowl);

  // Sculpted resting hood drape resting down upper back (visible cleanly in 3/4, side & back views!)
  const backHoodGeo = new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.72);
  backHoodGeo.scale(1.06, 0.82, 0.62);
  disposables.push(backHoodGeo);
  const backHood = tagMesh(new THREE.Mesh(backHoodGeo, mats.primary), 'primary', 'hood_cowl');
  backHood.position.set(0, 0.395, -0.125);
  backHood.rotation.x = -0.35;
  backHood.castShadow = true;
  addScreenSpaceOutline(backHood, 2.1, INK_COLOR);
  group.add(backHood);

  // Drawstring cords with rounded aglet tips
  const cordGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.115, 6);
  const tipGeo = new THREE.SphereGeometry(0.009, 8, 6);
  disposables.push(cordGeo, tipGeo);
  for (const side of [-1, 1]) {
    const cord = tagMesh(new THREE.Mesh(cordGeo, mats.accent), 'accent', 'outer_shell');
    cord.position.set(side * 0.034, 0.365, 0.132);
    cord.rotation.z = side * 0.06;
    const tip = tagMesh(new THREE.Mesh(tipGeo, mats.accent), 'accent', 'outer_shell');
    tip.position.set(side * 0.038, 0.306, 0.133);
    group.add(cord, tip);
  }

  return group;
}

/**
 * 2. OVERHAULED CASUAL JACKET
 * Fitted contrasting inner crew-neck tee + unified open-front bomber jacket shell (zero box seams) + stand collar + ribbed hem.
 */
export function buildCasualJacketOutfitGroup(
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rigid_casual_jacket';

  // Fitted inner crew-neck tee (clean base layer!)
  const innerTeeGeo = createInnerTorsoLathe(1.04, 0.80, 0.440);
  disposables.push(innerTeeGeo);
  const innerTee = tagMesh(new THREE.Mesh(innerTeeGeo, mats.inner), 'inner', 'base');
  innerTee.castShadow = true;
  innerTee.receiveShadow = true;
  addScreenSpaceOutline(innerTee, 2.1, INK_COLOR);
  group.add(innerTee);

  // Unified single-shell open-front casual jacket (NO intersecting box seams!)
  const shellGeo = createUnifiedOpenJacketShellGeometry({
    outerHalfX: 0.154,
    outerFrontZ: 0.122,
    outerBackZ: 0.116,
    wallThick: 0.030,
    openHalfGapX: 0.048,
    bottomY: 0.055,
    topY: 0.430,
    roundCorner: 0.032,
    lapelFlare: 0.012,
    taperWaist: 0.06,
  });
  disposables.push(shellGeo);
  const jacketShell = tagMesh(new THREE.Mesh(shellGeo, mats.primary), 'primary', 'outer_shell');
  jacketShell.castShadow = true;
  jacketShell.receiveShadow = true;
  addScreenSpaceOutline(jacketShell, 2.35, INK_COLOR);
  group.add(jacketShell);

  // Clean bomber stand collar wrapping back/sides of neck
  const collarGeo = new THREE.TorusGeometry(0.088, 0.022, 10, 22, Math.PI * 1.48);
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.rotateY(Math.PI * 0.76);
  disposables.push(collarGeo);
  const collar = tagMesh(new THREE.Mesh(collarGeo, mats.shade), 'shade', 'outer_shell', true);
  collar.position.set(0, 0.436, -0.008);
  addScreenSpaceOutline(collar, 1.9, INK_COLOR);
  group.add(collar);

  // Subtle metallic zipper accent strips along inner front jacket edges
  const zipGeo = new THREE.BoxGeometry(0.010, 0.34, 0.010);
  disposables.push(zipGeo);
  for (const side of [-1, 1]) {
    const zip = tagMesh(new THREE.Mesh(zipGeo, mats.accent), 'accent', 'outer_shell');
    zip.position.set(side * 0.050, 0.242, 0.121);
    group.add(zip);
  }

  return group;
}

/**
 * 3. OVERHAULED ATHLETIC SPORT (Torso Top)
 * Contoured athletic cropped jersey with clean sporty chest trim & midriff transition.
 * (Shorts are built separately and anchored to hipPivot so legs clear cleanly during sprints!)
 */
export function buildAthleticCropTorsoGroup(
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rigid_athletic_crop_torso';

  // Sleek tapered midriff
  const midPts = [
    new THREE.Vector2(0.001, 0.02),
    new THREE.Vector2(0.106, 0.04),
    new THREE.Vector2(0.102, 0.14),
    new THREE.Vector2(0.108, 0.22),
    new THREE.Vector2(0.001, 0.23),
  ];
  const midGeo = new THREE.LatheGeometry(midPts, 22);
  midGeo.scale(1.02, 1.0, 0.80);
  disposables.push(midGeo);
  const midriff = tagMesh(new THREE.Mesh(midGeo, mats.skin), 'skin', 'base');
  midriff.castShadow = true;
  addScreenSpaceOutline(midriff, 2.0, INK_COLOR);
  group.add(midriff);

  // Contoured sporty crop top jersey
  const topPts = [
    new THREE.Vector2(0.001, 0.185),
    new THREE.Vector2(0.118, 0.185),
    new THREE.Vector2(0.128, 0.255),
    new THREE.Vector2(0.132, 0.350),
    new THREE.Vector2(0.124, 0.410),
    new THREE.Vector2(0.072, 0.438),
    new THREE.Vector2(0.001, 0.438),
  ];
  const topGeo = new THREE.LatheGeometry(topPts, 26);
  topGeo.scale(1.04, 1.0, 0.82);
  disposables.push(topGeo);
  const cropTop = tagMesh(new THREE.Mesh(topGeo, mats.primary), 'primary', 'base');
  cropTop.castShadow = true;
  cropTop.receiveShadow = true;
  addScreenSpaceOutline(cropTop, 2.3, INK_COLOR);
  group.add(cropTop);

  // Elastic sporty bottom band on crop top
  const bandGeo = new THREE.CylinderGeometry(0.121, 0.120, 0.026, 24);
  bandGeo.scale(1.04, 1.0, 0.82);
  disposables.push(bandGeo);
  const elasticBand = tagMesh(new THREE.Mesh(bandGeo, mats.trim), 'trim', 'base');
  elasticBand.position.set(0, 0.196, 0);
  addScreenSpaceOutline(elasticBand, 1.7, INK_COLOR);
  group.add(elasticBand);

  // Crisp crew neckline ring
  const neckRingGeo = new THREE.TorusGeometry(0.072, 0.011, 8, 22);
  neckRingGeo.rotateX(Math.PI / 2);
  disposables.push(neckRingGeo);
  const neckRing = tagMesh(new THREE.Mesh(neckRingGeo, mats.trim), 'trim', 'base', true);
  neckRing.position.set(0, 0.436, 0.002);
  addScreenSpaceOutline(neckRing, 1.6, INK_COLOR);
  group.add(neckRing);

  return group;
}

/**
 * Hip-anchored Athletic Shorts (moves cleanly with hips/pelvis during runs & jumps!)
 */
export function buildHipAthleticShortsGroup(
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rigid_hip_athletic_shorts';

  const waistGeo = new THREE.CylinderGeometry(0.118, 0.136, 0.108, 24);
  waistGeo.scale(1.04, 1.0, 0.84);
  disposables.push(waistGeo);
  const waist = tagMesh(new THREE.Mesh(waistGeo, mats.inner), 'inner', 'hip_skirt');
  waist.position.set(0, -0.005, 0);
  waist.castShadow = true;
  addScreenSpaceOutline(waist, 2.15, INK_COLOR);
  group.add(waist);

  // Crisp athletic waistband trim
  const trimGeo = new THREE.CylinderGeometry(0.120, 0.120, 0.022, 24);
  trimGeo.scale(1.04, 1.0, 0.84);
  disposables.push(trimGeo);
  const trim = tagMesh(new THREE.Mesh(trimGeo, mats.trim), 'trim', 'hip_skirt');
  trim.position.set(0, 0.045, 0);
  group.add(trim);

  // Smooth side racing stripes hugging shorts contour
  const stripeGeo = new THREE.BoxGeometry(0.014, 0.095, 0.026);
  disposables.push(stripeGeo);
  for (const side of [-1, 1]) {
    const stripe = tagMesh(new THREE.Mesh(stripeGeo, mats.trim), 'trim', 'hip_skirt');
    stripe.position.set(side * 0.134, -0.006, 0);
    stripe.rotation.z = -side * 0.12;
    group.add(stripe);
  }

  return group;
}

/**
 * 4. OVERHAULED TAILORED SUIT (Mayor Sash Removed!)
 * Crisp white dress shirt + tailored V-collar + sleek necktie + unified sculpted open-front blazer shell + pocket square.
 */
export function buildTailoredSuitOutfitGroup(
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rigid_tailored_suit';

  // Tailored trousers waist cap
  const slacksGeo = new THREE.CylinderGeometry(0.122, 0.118, 0.085, 22);
  slacksGeo.scale(1.04, 1.0, 0.84);
  disposables.push(slacksGeo);
  const slacks = tagMesh(new THREE.Mesh(slacksGeo, mats.shade), 'shade', 'base');
  slacks.position.set(0, 0.012, 0);
  slacks.castShadow = true;
  addScreenSpaceOutline(slacks, 2.1, INK_COLOR);
  group.add(slacks);

  // Crisp fitted white dress shirt underneath (stays sharp when Verlet trench coat replaces blazer!)
  const shirtGeo = createInnerTorsoLathe(1.03, 0.80, 0.442);
  disposables.push(shirtGeo);
  const dressShirt = tagMesh(new THREE.Mesh(shirtGeo, mats.trim), 'trim', 'base');
  dressShirt.castShadow = true;
  dressShirt.receiveShadow = true;
  addScreenSpaceOutline(dressShirt, 2.0, INK_COLOR);
  group.add(dressShirt);

  // Crisp pointed shirt collar tabs
  const collarTabGeo = new THREE.ConeGeometry(0.032, 0.056, 3);
  collarTabGeo.scale(1, 1, 0.25);
  disposables.push(collarTabGeo);
  for (const side of [-1, 1]) {
    const tab = tagMesh(new THREE.Mesh(collarTabGeo, mats.trim), 'trim', 'base', true);
    tab.position.set(side * 0.038, 0.422, 0.095);
    tab.rotation.z = side * 2.55;
    addScreenSpaceOutline(tab, 1.5, INK_COLOR);
    group.add(tab);
  }

  // Sleek sculpted necktie + knot
  const knotGeo = new THREE.SphereGeometry(0.017, 10, 8);
  knotGeo.scale(1.05, 0.92, 0.65);
  const tieShape = new THREE.Shape();
  tieShape.moveTo(-0.012, 0.0);
  tieShape.lineTo(0.012, 0.0);
  tieShape.lineTo(0.022, -0.175);
  tieShape.lineTo(0.0, -0.215);
  tieShape.lineTo(-0.022, -0.175);
  tieShape.closePath();
  const tieGeo = new THREE.ExtrudeGeometry(tieShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.002,
    bevelSegments: 1,
  });
  disposables.push(knotGeo, tieGeo);

  const tieKnot = tagMesh(new THREE.Mesh(knotGeo, mats.accent), 'accent', 'base', true);
  tieKnot.position.set(0, 0.415, 0.106);
  addScreenSpaceOutline(tieKnot, 1.5, INK_COLOR);

  const tieBlade = tagMesh(new THREE.Mesh(tieGeo, mats.accent), 'accent', 'base');
  tieBlade.position.set(0, 0.410, 0.102);
  addScreenSpaceOutline(tieBlade, 1.6, INK_COLOR);
  group.add(tieKnot, tieBlade);

  // Unified single-shell open-front tailored blazer (NO Mayor sash, NO overlapping box seams!)
  const blazerGeo = createUnifiedOpenJacketShellGeometry({
    outerHalfX: 0.156,
    outerFrontZ: 0.122,
    outerBackZ: 0.114,
    wallThick: 0.028,
    openHalfGapX: 0.044,
    bottomY: 0.042,
    topY: 0.432,
    roundCorner: 0.026,
    lapelFlare: 0.024,
    taperWaist: 0.09,
  });
  disposables.push(blazerGeo);
  const blazer = tagMesh(new THREE.Mesh(blazerGeo, mats.primary), 'primary', 'outer_shell');
  blazer.castShadow = true;
  blazer.receiveShadow = true;
  addScreenSpaceOutline(blazer, 2.35, INK_COLOR);
  group.add(blazer);

  // Clean notched blazer lapel collars + breast pocket square accent
  const lapelGeo = new THREE.BoxGeometry(0.026, 0.155, 0.012);
  const pocketSqGeo = new THREE.BoxGeometry(0.032, 0.014, 0.008);
  disposables.push(lapelGeo, pocketSqGeo);
  for (const side of [-1, 1]) {
    const lap = tagMesh(new THREE.Mesh(lapelGeo, mats.shade), 'shade', 'outer_shell');
    lap.position.set(side * 0.068, 0.350, 0.121);
    lap.rotation.z = -side * 0.16;
    group.add(lap);
  }
  const pocketSq = tagMesh(new THREE.Mesh(pocketSqGeo, mats.trim), 'trim', 'outer_shell');
  pocketSq.position.set(0.092, 0.312, 0.124);
  pocketSq.rotation.z = 0.08;
  group.add(pocketSq);

  return group;
}

/**
 * 5. HIP-ANCHORED 14-PLEAT SINUSOIDAL FLUTED SKIRT (Contract 6)
 * Replaces 12 colliding rigid boxes on torsoPivot with a single smooth A-line fluted mesh on hipPivot!
 * Waist r = 0.124, hem r = 0.188, height = 0.118 -> generous clearance at ±48° sprint thigh swing!
 */
export function buildFlutedHipSkirtGroup(
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'rigid_hip_fluted_skirt';

  const radialSegs = 56;
  const heightSegs = 6;
  const height = 0.118;
  const topR = 0.124;
  const botR = 0.188;
  const pleats = 14;

  const geo = new THREE.CylinderGeometry(topR, botR, height, radialSegs, heightSegs, false);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.01) {
      const downT = THREE.MathUtils.clamp((height * 0.5 - y) / height, 0, 1);
      const ang = Math.atan2(x, z);
      // Smooth 14-pleat sinusoidal fluting deepening cleanly toward the hem
      const pleatWave = Math.sin(ang * pleats) * 0.012 * (0.18 + 0.82 * downT);
      const scaleR = (r + pleatWave) / r;
      pos.setXYZ(i, x * scaleR * 1.04, y, z * scaleR * 0.84);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  disposables.push(geo);

  const skirtMesh = tagMesh(new THREE.Mesh(geo, mats.inner), 'inner', 'hip_skirt');
  skirtMesh.position.set(0, -0.010, 0);
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  addScreenSpaceOutline(skirtMesh, 2.2, INK_COLOR);
  group.add(skirtMesh);

  // Subtle waist band ring seated seamlessly below shirt hem
  const waistBandGeo = new THREE.CylinderGeometry(0.125, 0.127, 0.024, 28);
  waistBandGeo.scale(1.04, 1.0, 0.84);
  disposables.push(waistBandGeo);
  const waistBand = tagMesh(new THREE.Mesh(waistBandGeo, mats.inner), 'inner', 'hip_skirt');
  waistBand.position.set(0, 0.052, 0);
  addScreenSpaceOutline(waistBand, 1.8, INK_COLOR);
  group.add(waistBand);

  return group;
}

/**
 * 6. CONTRACT 6: ARM-SCALED ARTICULATED SLEEVE SYSTEM
 * Built per arm (upperPivot + lowerPivot) so sleeves bend smoothly with elbow joints and scale
 * dynamically in XZ with armRadius = 0.038 * limbThickness (safe up to limbThickness = 1.20!).
 */
export interface ArticulatedArmSleeveRig {
  upperGroup: THREE.Group;
  lowerGroup: THREE.Group;
  armholeCapGroup: THREE.Group;
  shortTeeGroup: THREE.Group;
  longUpperGroup: THREE.Group;
  longForearmGroup: THREE.Group;
  wristCuffMesh: THREE.Mesh;
  shirtCuffMesh: THREE.Mesh;
  setModeAndScale: (mode: OutfitSleeveMode, armRadius: number) => void;
}

export function buildArticulatedArmSleeveRig(
  side: -1 | 1,
  mats: RigidOutfitMaterials,
  disposables: Array<{ dispose(): void }>,
): ArticulatedArmSleeveRig {
  const upperGroup = new THREE.Group();
  upperGroup.name = side === -1 ? 'arm_sleeves_upper_L' : 'arm_sleeves_upper_R';

  const lowerGroup = new THREE.Group();
  lowerGroup.name = side === -1 ? 'arm_sleeves_lower_L' : 'arm_sleeves_lower_R';

  // --- A. Sleeveless Armhole Shoulder Socket Cap (Open Box Jacket / Athletic Sport) ---
  // Base radius 0.046 -> scales proportionally with armRadius * 1.48!
  const armholeCapGroup = new THREE.Group();
  const capGeo = new THREE.SphereGeometry(0.046, 12, 10);
  capGeo.scale(1.02, 0.96, 0.94);
  disposables.push(capGeo);
  const armholeCap = tagMesh(new THREE.Mesh(capGeo, mats.inner), 'inner', 'base');
  armholeCap.position.set(-side * 0.008, 0.002, 0);
  armholeCapGroup.add(armholeCap);
  upperGroup.add(armholeCapGroup);

  // --- B. Short Tee Sleeve (Tee & Pleated Skirt: mid-bicep 0.145, flared cuff r = 0.058) ---
  const shortTeeGroup = new THREE.Group();
  const teeCapGeo = new THREE.SphereGeometry(0.052, 14, 12);
  teeCapGeo.scale(1.02, 0.96, 0.94);
  const teeTubeGeo = new THREE.CylinderGeometry(0.048, 0.058, 0.145, 16);
  const cuffDarkGeo = new THREE.CircleGeometry(0.053, 14);
  cuffDarkGeo.rotateX(Math.PI / 2);
  const cuffDarkMat = new THREE.MeshBasicMaterial({ color: INK_COLOR });
  disposables.push(teeCapGeo, teeTubeGeo, cuffDarkGeo, cuffDarkMat);

  const teeCap = tagMesh(new THREE.Mesh(teeCapGeo, mats.primary), 'primary', 'base');
  teeCap.position.set(-side * 0.010, 0.002, 0);
  teeCap.castShadow = true;
  addScreenSpaceOutline(teeCap, 2.0, INK_COLOR);

  const teeTube = tagMesh(new THREE.Mesh(teeTubeGeo, mats.primary), 'primary', 'base');
  teeTube.position.set(0, -0.072, 0);
  teeTube.castShadow = true;
  teeTube.receiveShadow = true;
  addScreenSpaceOutline(teeTube, 2.15, INK_COLOR);

  const teeDark = new THREE.Mesh(cuffDarkGeo, cuffDarkMat);
  teeDark.position.set(0, -0.144, 0);
  shortTeeGroup.add(teeCap, teeTube, teeDark);
  upperGroup.add(shortTeeGroup);

  // --- C. Long Articulated Sleeve (Hoodie / Casual Jacket / Tailored Suit) ---
  // Upper arm sleeve (length 0.195, r = 0.048) + shoulder cap
  const longUpperGroup = new THREE.Group();
  const longCapGeo = new THREE.SphereGeometry(0.052, 14, 12);
  const longUpperGeo = new THREE.CylinderGeometry(0.049, 0.047, 0.195, 16);
  disposables.push(longCapGeo, longUpperGeo);

  const longCap = tagMesh(new THREE.Mesh(longCapGeo, mats.primary), 'primary', 'base');
  longCap.position.set(-side * 0.010, 0.002, 0);
  longCap.castShadow = true;
  addScreenSpaceOutline(longCap, 2.0, INK_COLOR);

  const longUpper = tagMesh(new THREE.Mesh(longUpperGeo, mats.primary), 'primary', 'base');
  longUpper.position.set(0, -0.098, 0);
  longUpper.castShadow = true;
  longUpper.receiveShadow = true;
  addScreenSpaceOutline(longUpper, 2.15, INK_COLOR);
  longUpperGroup.add(longCap, longUpper);
  upperGroup.add(longUpperGroup);

  // Forearm sleeve attached to lowerPivot: Elbow seam sphere (r=0.048) + forearm tube (0.148) + wrist cuff!
  const longForearmGroup = new THREE.Group();
  const elbowSphereGeo = new THREE.SphereGeometry(0.048, 12, 10);
  const forearmGeo = new THREE.CylinderGeometry(0.046, 0.043, 0.148, 16);
  const wristCuffGeo = new THREE.CylinderGeometry(0.044, 0.041, 0.032, 16);
  const shirtCuffGeo = new THREE.CylinderGeometry(0.041, 0.039, 0.022, 14);
  disposables.push(elbowSphereGeo, forearmGeo, wristCuffGeo, shirtCuffGeo);

  const elbowSphere = tagMesh(new THREE.Mesh(elbowSphereGeo, mats.primary), 'primary', 'base');
  elbowSphere.castShadow = true;
  addScreenSpaceOutline(elbowSphere, 1.9, INK_COLOR);

  const forearmMesh = tagMesh(new THREE.Mesh(forearmGeo, mats.primary), 'primary', 'base');
  forearmMesh.position.set(0, -0.074, 0);
  forearmMesh.castShadow = true;
  forearmMesh.receiveShadow = true;
  addScreenSpaceOutline(forearmMesh, 2.1, INK_COLOR);

  const wristCuffMesh = tagMesh(new THREE.Mesh(wristCuffGeo, mats.shade), 'shade', 'base');
  wristCuffMesh.position.set(0, -0.156, 0);
  addScreenSpaceOutline(wristCuffMesh, 1.8, INK_COLOR);

  const shirtCuffMesh = tagMesh(new THREE.Mesh(shirtCuffGeo, mats.trim), 'trim', 'base');
  shirtCuffMesh.position.set(0, -0.166, 0);
  addScreenSpaceOutline(shirtCuffMesh, 1.6, INK_COLOR);

  longForearmGroup.add(elbowSphere, forearmMesh, wristCuffMesh, shirtCuffMesh);
  lowerGroup.add(longForearmGroup);

  const setModeAndScale = (mode: OutfitSleeveMode, armRadius: number) => {
    // Proportional radial scaling guarantees invariant cuff clearance up to limbThickness = 1.20!
    // Base radii were calibrated for armRadius = 0.031 (broad_stocky baseline)
    const radialScale = Math.max(1.0, (armRadius * 1.48) / 0.046);
    upperGroup.scale.set(radialScale, 1.0, radialScale);
    lowerGroup.scale.set(radialScale, 1.0, radialScale);

    armholeCapGroup.visible = mode === 'armhole_cap';
    shortTeeGroup.visible = mode === 'short_tee';
    const isLong = mode === 'long_hoodie' || mode === 'long_jacket' || mode === 'long_suit';
    longUpperGroup.visible = isLong;
    longForearmGroup.visible = isLong;
    wristCuffMesh.visible = mode === 'long_hoodie' || mode === 'long_jacket';
    shirtCuffMesh.visible = mode === 'long_suit';
  };

  // Start hidden until active outfit selects a sleeve mode
  setModeAndScale('armhole_cap', 0.025);
  armholeCapGroup.visible = false;

  return {
    upperGroup,
    lowerGroup,
    armholeCapGroup,
    shortTeeGroup,
    longUpperGroup,
    longForearmGroup,
    wristCuffMesh,
    shirtCuffMesh,
    setModeAndScale,
  };
}
