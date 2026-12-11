import * as THREE from 'three';
import { addScreenSpaceOutline } from './shaders';

const INK_COLOR = 0x16121e;

/**
 * Creates a clean, beveled 3D heart emblem geometry centered on origin (+Z facing front).
 * Used for MC Superpower Time's forehead headband heart and waist belt buckle heart.
 */
export function createBeveledHeartGeometry(size = 0.052, depth = 0.018): THREE.ExtrudeGeometry {
  const s = size;
  const shape = new THREE.Shape();
  shape.moveTo(0, -s * 0.92);
  shape.bezierCurveTo(s * 0.56, -s * 0.42, s * 1.06, s * 0.14, s * 0.94, s * 0.62);
  shape.bezierCurveTo(s * 0.84, s * 1.02, s * 0.28, s * 1.04, 0, s * 0.54);
  shape.bezierCurveTo(-s * 0.28, s * 1.04, -s * 0.84, s * 1.02, -s * 0.94, s * 0.62);
  shape.bezierCurveTo(-s * 1.06, s * 0.14, -s * 0.56, -s * 0.42, 0, -s * 0.92);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.28,
    bevelSize: s * 0.08,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.center();
  return geo;
}

/**
 * Creates a sculpted, curved anime hair lock along +Y with graceful dual-axis sweep (bendZ, bendX)
 * and fuller mid-blade volume tapering to a sharp comic tip.
 * Reads crisply from front, 3/4, side, and back 360° turnaround views.
 */
function createCurvedHairSpikeGeometry(
  baseRadius: number,
  length: number,
  bendZ = -0.055,
  flattenZ = 0.66,
  bendX = 0.0,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(baseRadius, length, 8, 6);
  // Shift base to y = 0 so rotation pivots cleanly at the root embedded in the hair cap
  geo.translate(0, length * 0.5, 0);

  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / Math.max(0.001, length), 0, 1);
    const curveOffsetZ = bendZ * t * t;
    const curveOffsetX = bendX * t * t;
    // Fuller anime hair blade swell through the lower-mid body, snapping cleanly to a sharp point
    const midSwell = 1 + Math.sin(Math.pow(t, 0.78) * Math.PI) * 0.28;
    pos.setXYZ(i, x * midSwell + curveOffsetX, y, z * flattenZ * midSwell + curveOffsetZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function attachOutline(
  mesh: THREE.Mesh,
  thickness: number,
  customOutlineMat?: THREE.Material | null,
): void {
  if (customOutlineMat) {
    const out = new THREE.Mesh(mesh.geometry, customOutlineMat);
    out.renderOrder = -1;
    mesh.add(out);
  } else {
    addScreenSpaceOutline(mesh, thickness, INK_COLOR);
  }
}

/**
 * Builds MC Superpower Time's wild, dense, swept-back spiky blonde anime hair.
 * Multi-tiered overlapping flame-crown, temple flares, sweeping rear mane, and jagged nape fringe
 * sculpted for FRONT, SIDE, and BACK turnaround views while keeping eyes, brows, and green heart
 * headband 100% unobstructed.
 */
export function buildSpikyBlondeHairGroup(
  headRx: number,
  headRy: number,
  headRz: number,
  hairMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'mc_superpower_spiky_hair';

  // 1. Contoured upper-crown & full-rear skull hair base (eliminates any gaps between spikes)
  const capGeo = new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.58);
  capGeo.scale(headRx + 0.017, headRy + 0.017, headRz + 0.018);
  disposables.push(capGeo);
  const capMesh = new THREE.Mesh(capGeo, hairMat);
  capMesh.userData.superpowerMatRole = 'hair';
  capMesh.rotation.x = -0.58;
  capMesh.castShadow = true;
  attachOutline(capMesh, 2.3, outlineMat);
  group.add(capMesh);

  // Lower-back fill dome so BACK VIEW has complete seamless blonde volume down to the nape
  const backFillGeo = new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.50);
  backFillGeo.scale(headRx * 0.99, headRy * 0.97, headRz + 0.020);
  disposables.push(backFillGeo);
  const backFill = new THREE.Mesh(backFillGeo, hairMat);
  backFill.userData.superpowerMatRole = 'hair';
  backFill.rotation.x = -Math.PI * 0.55;
  backFill.position.set(0, -0.022, -0.018);
  backFill.castShadow = true;
  attachOutline(backFill, 2.2, outlineMat);
  group.add(backFill);

  // Shared curved anime lock geometries (varied sweeps & silhouettes for lively organic layering)
  const heroCrestGeo = createCurvedHairSpikeGeometry(0.074, 0.255, -0.088, 0.68, 0.022);
  const tallSpikeGeo = createCurvedHairSpikeGeometry(0.068, 0.235, -0.076, 0.66, -0.018);
  const medSpikeGeo = createCurvedHairSpikeGeometry(0.062, 0.195, -0.060, 0.64, 0.014);
  const flareSpikeGeo = createCurvedHairSpikeGeometry(0.052, 0.172, -0.044, 0.60, 0.026);
  const bangSpikeGeo = createCurvedHairSpikeGeometry(0.042, 0.128, 0.020, 0.56, 0.016);
  const maneLongGeo = createCurvedHairSpikeGeometry(0.072, 0.248, -0.064, 0.64, 0.0);
  const napeSpikeGeo = createCurvedHairSpikeGeometry(0.048, 0.168, -0.032, 0.58, 0.0);
  disposables.push(
    heroCrestGeo,
    tallSpikeGeo,
    medSpikeGeo,
    flareSpikeGeo,
    bangSpikeGeo,
    maneLongGeo,
    napeSpikeGeo,
  );

  const addSpike = (
    geo: THREE.BufferGeometry,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const m = new THREE.Mesh(geo, hairMat);
    m.userData.superpowerMatRole = 'hair';
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    attachOutline(m, 2.1, outlineMat);
    group.add(m);
  };

  // 2. DENSE JAGGED UPPER CROWN CREST (Double-row flame crown matching FRONT, SIDE & BACK views!)
  // Front-row tall iconic jagged peaks above the green headband
  addSpike(heroCrestGeo, [-0.012, headRy * 0.72, 0.078], [-0.42, 0.08, 0.14], [1.08, 1.12, 1.0]);
  addSpike(tallSpikeGeo, [0.068, headRy * 0.71, 0.064], [-0.38, -0.14, -0.26], [1.02, 1.06, 0.98]);
  addSpike(tallSpikeGeo, [-0.095, headRy * 0.69, 0.060], [-0.38, 0.16, 0.36], [1.0, 1.02, 0.98]);
  addSpike(medSpikeGeo, [0.142, headRy * 0.62, 0.044], [-0.32, -0.24, -0.62], [1.02, 1.04, 0.96]);
  addSpike(medSpikeGeo, [-0.152, headRy * 0.62, 0.044], [-0.32, 0.24, 0.64], [1.02, 1.04, 0.96]);
  addSpike(medSpikeGeo, [0.195, headRy * 0.48, 0.015], [-0.26, -0.30, -0.96], [0.96, 0.98, 0.94]);
  addSpike(medSpikeGeo, [-0.195, headRy * 0.48, 0.015], [-0.26, 0.30, 0.96], [0.96, 0.98, 0.94]);

  // Second staggered high-crown row right behind the front crest (creates dramatic layered height & thickness!)
  addSpike(heroCrestGeo, [0.025, headRy * 0.76, -0.015], [-0.66, -0.06, -0.10], [1.14, 1.14, 1.05]);
  addSpike(tallSpikeGeo, [-0.062, headRy * 0.74, -0.020], [-0.68, 0.12, 0.24], [1.06, 1.08, 1.0]);
  addSpike(tallSpikeGeo, [0.118, headRy * 0.68, -0.028], [-0.62, -0.22, -0.48], [1.02, 1.04, 0.98]);
  addSpike(tallSpikeGeo, [-0.135, headRy * 0.66, -0.028], [-0.62, 0.22, 0.52], [1.02, 1.04, 0.98]);
  addSpike(medSpikeGeo, [0.188, headRy * 0.54, -0.042], [-0.54, -0.30, -0.86], [0.98, 1.0, 0.94]);
  addSpike(medSpikeGeo, [-0.188, headRy * 0.54, -0.042], [-0.54, 0.30, 0.86], [0.98, 1.0, 0.94]);

  // 3. HEADBAND-FRAMING FOREHEAD BANGS (flanking the central green heart cleanly — zero brow/eye clipping!)
  addSpike(bangSpikeGeo, [-0.095, headRy * 0.68, 0.145], [0.34, 0.18, 0.46], [0.84, 0.80, 0.82]);
  addSpike(bangSpikeGeo, [0.095, headRy * 0.68, 0.145], [0.34, -0.18, -0.46], [0.84, 0.80, 0.82]);
  addSpike(bangSpikeGeo, [-0.168, headRy * 0.58, 0.120], [0.38, 0.32, 0.82], [0.90, 0.86, 0.86]);
  addSpike(bangSpikeGeo, [0.168, headRy * 0.58, 0.120], [0.38, -0.32, -0.82], [0.90, 0.86, 0.86]);

  // 4. MULTI-TIERED SIDE TEMPLE & CHEEK FLARE SPIKES (iconic spiky side silhouette in FRONT & SIDE views!)
  // Upper-temple outward spikes flaring past the headband sides
  addSpike(flareSpikeGeo, [-headRx + 0.008, headRy * 0.36, 0.015], [-0.22, 0.24, 1.38], [0.96, 1.02, 0.92]);
  addSpike(flareSpikeGeo, [headRx - 0.008, headRy * 0.36, 0.015], [-0.22, -0.24, -1.38], [0.96, 1.02, 0.92]);
  // Mid-cheek downward-swept sideburn spikes
  addSpike(flareSpikeGeo, [-headRx - 0.002, 0.088, 0.035], [-0.18, 0.22, 2.52], [0.92, 0.98, 0.90]);
  addSpike(flareSpikeGeo, [headRx + 0.002, 0.088, 0.035], [-0.18, -0.22, -2.52], [0.92, 0.98, 0.90]);
  // Lower-cheek & behind-ear flaring spikes (visible peeking out beside jaw in FRONT VIEW!)
  addSpike(flareSpikeGeo, [-headRx + 0.004, 0.020, -0.055], [-0.42, 0.20, 2.38], [0.98, 1.06, 0.94]);
  addSpike(flareSpikeGeo, [headRx - 0.004, 0.020, -0.055], [-0.42, -0.20, -2.38], [0.98, 1.06, 0.94]);
  addSpike(flareSpikeGeo, [-headRx + 0.025, -0.068, -0.085], [-0.62, 0.26, 2.18], [0.94, 1.02, 0.90]);
  addSpike(flareSpikeGeo, [headRx - 0.025, -0.068, -0.085], [-0.62, -0.26, -2.18], [0.94, 1.02, 0.90]);

  // 5. LUSH SWEPT-BACK ANIME MANE TIERS (3 rich overlapping rows for dramatic SIDE & BACK views!)
  // Row A: Upper-rear sweeping crown mane (5 spikes)
  addSpike(maneLongGeo, [0.0, headRy * 0.68, -0.092], [-1.02, 0.0, -0.04], [1.18, 1.16, 1.06]);
  addSpike(maneLongGeo, [-0.105, headRy * 0.62, -0.085], [-0.98, 0.22, 0.34], [1.08, 1.10, 1.02]);
  addSpike(maneLongGeo, [0.105, headRy * 0.62, -0.085], [-0.98, -0.22, -0.34], [1.08, 1.10, 1.02]);
  addSpike(medSpikeGeo, [-0.188, headRy * 0.44, -0.072], [-0.92, 0.36, 0.68], [1.0, 1.04, 0.96]);
  addSpike(medSpikeGeo, [0.188, headRy * 0.44, -0.072], [-0.92, -0.36, -0.68], [1.0, 1.04, 0.96]);

  // Row B: Mid-rear horizontal sweeping mane (5 spikes)
  addSpike(maneLongGeo, [0.0, 0.082, -0.145], [-1.38, 0.0, 0.04], [1.18, 1.12, 1.04]);
  addSpike(maneLongGeo, [-0.118, 0.068, -0.128], [-1.32, 0.26, 0.34], [1.06, 1.08, 1.0]);
  addSpike(maneLongGeo, [0.118, 0.068, -0.128], [-1.32, -0.26, -0.34], [1.06, 1.08, 1.0]);
  addSpike(medSpikeGeo, [-0.195, 0.025, -0.095], [-1.24, 0.42, 0.66], [0.98, 1.02, 0.95]);
  addSpike(medSpikeGeo, [0.195, 0.025, -0.095], [-1.24, -0.42, -0.66], [0.98, 1.02, 0.95]);

  // Row C: Lower-rear dramatic flare mane (4 spikes)
  addSpike(maneLongGeo, [-0.055, -0.048, -0.158], [-1.72, 0.14, 0.16], [1.08, 1.10, 1.0]);
  addSpike(maneLongGeo, [0.055, -0.048, -0.158], [-1.72, -0.14, -0.16], [1.08, 1.10, 1.0]);
  addSpike(medSpikeGeo, [-0.155, -0.062, -0.128], [-1.66, 0.34, 0.46], [1.02, 1.06, 0.96]);
  addSpike(medSpikeGeo, [0.155, -0.062, -0.128], [-1.66, -0.34, -0.46], [1.02, 1.06, 0.96]);

  // 6. FULL JAGGED SAWTOOTH NAPE MULLET FRINGE (7 overlapping spikes wrapping lower-back hairline!)
  const napePositions: Array<[number, number, number, number, number, number]> = [
    [-0.175, -0.095, -0.062, -2.26, 0.56, 0.96],
    [-0.122, -0.128, -0.105, -2.42, 0.34, 1.04],
    [-0.062, -0.148, -0.132, -2.54, 0.14, 1.08],
    [0.0, -0.155, -0.140, -2.60, 0.0, 1.12],
    [0.062, -0.148, -0.132, -2.54, -0.14, 1.08],
    [0.122, -0.128, -0.105, -2.42, -0.34, 1.04],
    [0.175, -0.095, -0.062, -2.26, -0.56, 0.96],
  ];
  for (const [nx, ny, nz, rx, rz, sc] of napePositions) {
    addSpike(napeSpikeGeo, [nx, ny, nz], [rx, 0, rz], [sc, sc * 1.04, 0.94]);
  }

  return group;
}

/**
 * Builds MC Superpower Time's green headband + sculpted 3D beveled green heart emblem.
 * Positioned strictly above the eyebrow line with generous surface clearance so zero clipping occurs.
 */
export function buildHeartHeadbandGroup(
  headRx: number,
  headRy: number,
  headRz: number,
  bandMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'mc_superpower_heart_headband';

  // Headband wraps cleanly at y = 0.122 (strictly above eyebrow top y ≈ 0.095)
  const bandY = headRy * 0.50;
  const sliceScale = Math.sqrt(Math.max(0.25, 1 - (bandY / headRy) * (bandY / headRy)));
  const bandRx = headRx * sliceScale + 0.017;
  const bandRz = headRz * sliceScale + 0.017;

  const strapGeo = new THREE.CylinderGeometry(1, 1.018, 0.042, 32, 1, false);
  strapGeo.scale(bandRx, 1, bandRz);
  disposables.push(strapGeo);
  const strap = new THREE.Mesh(strapGeo, bandMat);
  strap.userData.superpowerMatRole = 'green';
  strap.position.set(0, bandY, 0);
  strap.rotation.x = -0.09;
  strap.castShadow = true;
  attachOutline(strap, 2.0, outlineMat);
  group.add(strap);

  // Subtle solid rounded rim torus along top & bottom edges for clean 3D silhouette
  const rimGeo = new THREE.TorusGeometry(1, 0.0085, 8, 32);
  rimGeo.rotateX(Math.PI / 2);
  rimGeo.scale(bandRx + 0.002, 1, bandRz + 0.002);
  disposables.push(rimGeo);
  const topRim = new THREE.Mesh(rimGeo, bandMat);
  topRim.userData.superpowerMatRole = 'green';
  topRim.position.set(0, bandY + 0.018, -0.002);
  topRim.rotation.x = -0.09;
  group.add(topRim);

  // Center 3D beveled green heart emblem sitting proudly on front of the headband
  const heartGeo = createBeveledHeartGeometry(0.053, 0.020);
  disposables.push(heartGeo);
  const heartMesh = new THREE.Mesh(heartGeo, bandMat);
  heartMesh.userData.superpowerMatRole = 'green';
  heartMesh.position.set(0, bandY + 0.004, bandRz + 0.014);
  heartMesh.rotation.x = -0.22;
  heartMesh.castShadow = true;
  attachOutline(heartMesh, 2.0, outlineMat);
  group.add(heartMesh);

  return group;
}

/**
 * Builds MC Superpower Time's iconic outfit:
 * - Matte black high-neck turtleneck bodysuit underneath
 * - Bright yellow open sleeveless boxy cropped jacket (squared shoulders, wide open center front
 *   with angled cropped lapels, solid boxy yellow back with raised nape collar tab)
 * - Green waist belt wrapping 360° around the lower black waist + 3D beveled green heart buckle
 */
export function buildSuperpowerTimeOutfitGroup(
  jacketMat: THREE.Material,
  turtleneckMat: THREE.Material,
  beltMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'mc_superpower_outfit';

  // 1. Matte Black High-Neck Turtleneck / Bodysuit Torso Core
  const torsoPts = [
    new THREE.Vector2(0.001, -0.032),
    new THREE.Vector2(0.118, -0.025),
    new THREE.Vector2(0.125, 0.04),
    new THREE.Vector2(0.121, 0.16),
    new THREE.Vector2(0.122, 0.31),
    new THREE.Vector2(0.114, 0.405),
    new THREE.Vector2(0.068, 0.442),
    new THREE.Vector2(0.001, 0.446),
  ];
  const bodysuitGeo = new THREE.LatheGeometry(torsoPts, 24);
  bodysuitGeo.scale(1.02, 1.0, 0.78);
  disposables.push(bodysuitGeo);
  const bodysuit = new THREE.Mesh(bodysuitGeo, turtleneckMat);
  bodysuit.userData.superpowerMatRole = 'turtleneck';
  bodysuit.userData.outfitMatRole = 'inner';
  bodysuit.userData.outfitLayer = 'base';
  bodysuit.castShadow = true;
  bodysuit.receiveShadow = true;
  attachOutline(bodysuit, 2.2, outlineMat);
  group.add(bodysuit);

  // High black turtleneck collar wrapping lower neck cleanly
  const turtleNeckGeo = new THREE.CylinderGeometry(0.058, 0.066, 0.095, 18);
  disposables.push(turtleNeckGeo);
  const turtleNeck = new THREE.Mesh(turtleNeckGeo, turtleneckMat);
  turtleNeck.userData.superpowerMatRole = 'turtleneck';
  turtleNeck.userData.outfitMatRole = 'inner';
  turtleNeck.userData.outfitLayer = 'base';
  turtleNeck.position.set(0, 0.462, 0);
  turtleNeck.castShadow = true;
  group.add(turtleNeck);

  // 2. Bright Yellow Boxy Cropped Open Sleeveless Jacket — SINGLE UNIFIED SHELL (ZERO internal box seams!)
  // Exact dimensions: outer X = ±0.166, top shoulder Y = 0.435, cropped hem Y = 0.105, open front gap X ∈ [-0.064, +0.064]
  const ox = 0.166;
  const fz = 0.118;
  const bz = 0.116;
  const wt = 0.042;
  const gx = 0.064;
  const r = 0.016;
  const ix = ox - wt;
  const ibz = bz - wt;
  const ifz = fz - 0.030;

  const jacketShape = new THREE.Shape();
  jacketShape.moveTo(gx, -ifz);
  jacketShape.lineTo(gx, -fz);
  jacketShape.lineTo(ox - r, -fz);
  jacketShape.quadraticCurveTo(ox, -fz, ox, -fz + r);
  jacketShape.lineTo(ox, bz - r);
  jacketShape.quadraticCurveTo(ox, bz, ox - r, bz);
  jacketShape.lineTo(-ox + r, bz);
  jacketShape.quadraticCurveTo(-ox, bz, -ox, bz - r);
  jacketShape.lineTo(-ox, -fz + r);
  jacketShape.quadraticCurveTo(-ox, -fz, -ox + r, -fz);
  jacketShape.lineTo(-gx, -fz);
  jacketShape.lineTo(-gx, -ifz);
  jacketShape.lineTo(-ix, -ifz);
  jacketShape.lineTo(-ix, ibz);
  jacketShape.lineTo(ix, ibz);
  jacketShape.lineTo(ix, -ifz);
  jacketShape.closePath();

  const jacketHeight = 0.330; // y = 0.105 -> 0.435
  const unifiedJacketGeo = new THREE.ExtrudeGeometry(jacketShape, {
    depth: jacketHeight,
    steps: 4,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 6,
  });
  unifiedJacketGeo.rotateX(-Math.PI / 2);
  unifiedJacketGeo.translate(0, 0.105, 0);

  // Subtle angled cropped front lapel corner cut at bottom inner front edges
  const jPos = unifiedJacketGeo.getAttribute('position');
  for (let i = 0; i < jPos.count; i++) {
    const x = jPos.getX(i);
    const y = jPos.getY(i);
    const z = jPos.getZ(i);
    if (z > 0.05 && y < 0.19 && Math.abs(x) < 0.125) {
      const lift = (1 - Math.abs(x - Math.sign(x) * gx) / 0.065) * 0.072;
      if (lift > 0) {
        jPos.setY(i, Math.max(y, 0.105 + lift));
      }
    }
  }
  jPos.needsUpdate = true;
  unifiedJacketGeo.computeVertexNormals();
  disposables.push(unifiedJacketGeo);

  const unifiedJacket = new THREE.Mesh(unifiedJacketGeo, jacketMat);
  unifiedJacket.userData.superpowerMatRole = 'jacket';
  unifiedJacket.userData.outfitMatRole = 'primary';
  unifiedJacket.userData.outfitLayer = 'outer_shell';
  unifiedJacket.castShadow = true;
  unifiedJacket.receiveShadow = true;
  attachOutline(unifiedJacket, 2.35, outlineMat);
  group.add(unifiedJacket);

  // Subtle raised yellow jacket collar lip behind the black turtleneck (visible in SIDE & BACK views)
  const collarTabGeo = new THREE.BoxGeometry(0.152, 0.034, 0.044);
  disposables.push(collarTabGeo);
  const collarTab = new THREE.Mesh(collarTabGeo, jacketMat);
  collarTab.userData.superpowerMatRole = 'jacket';
  collarTab.userData.outfitMatRole = 'primary';
  collarTab.userData.outfitLayer = 'outer_shell';
  collarTab.position.set(0, 0.448, -0.062);
  collarTab.castShadow = true;
  attachOutline(collarTab, 2.0, outlineMat);
  group.add(collarTab);

  // 3. Green Waist Belt wrapping 360° cleanly around lower black bodysuit + Counter-Scaled 3D Heart Buckle
  const beltGeo = new THREE.CylinderGeometry(1, 1.015, 0.046, 28);
  beltGeo.scale(0.132, 1, 0.104);
  disposables.push(beltGeo);
  const belt = new THREE.Mesh(beltGeo, beltMat);
  belt.userData.superpowerMatRole = 'green';
  belt.userData.outfitMatRole = 'accent';
  belt.userData.outfitLayer = 'base';
  belt.position.set(0, 0.024, 0);
  belt.castShadow = true;
  attachOutline(belt, 2.1, outlineMat);
  group.add(belt);

  const buckleHeartGeo = createBeveledHeartGeometry(0.050, 0.022);
  disposables.push(buckleHeartGeo);
  const buckleHeart = new THREE.Mesh(buckleHeartGeo, beltMat);
  buckleHeart.userData.superpowerMatRole = 'green';
  buckleHeart.userData.outfitMatRole = 'accent';
  buckleHeart.userData.outfitLayer = 'base';
  buckleHeart.userData.counterScaleEmblem = true;
  buckleHeart.position.set(0, 0.024, 0.112);
  buckleHeart.castShadow = true;
  attachOutline(buckleHeart, 2.0, outlineMat);
  group.add(buckleHeart);

  return group;
}

/**
 * Builds MC Superpower Time's iconic pointed yellow shoes (crisp triangular upward-pointed toes).
 * Bottom sole rests flush on y = -0.012 local (= world y = 0.0 cleanly).
 */
export function buildPointedYellowShoeGroup(
  shoeMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'mc_superpower_pointed_shoe';

  // Side profile in (z, y) coordinates: flat bottom sole, sharp pointed toe tip curving slightly up!
  const shoeShape = new THREE.Shape();
  shoeShape.moveTo(-0.044, -0.012); // heel bottom
  shoeShape.lineTo(0.118, -0.012); // front sole
  shoeShape.quadraticCurveTo(0.156, -0.008, 0.168, 0.016); // iconic upturned pointed tip!
  shoeShape.quadraticCurveTo(0.088, 0.036, 0.026, 0.056); // sleek instep slope
  shoeShape.lineTo(-0.038, 0.052); // ankle collar back
  shoeShape.closePath();

  const shoeGeo = new THREE.ExtrudeGeometry(shoeShape, {
    depth: 0.058,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Center extrusion width along X and orient shape +X -> world +Z (forward toe!)
  shoeGeo.translate(0, 0, -0.029);
  shoeGeo.rotateY(-Math.PI / 2);
  disposables.push(shoeGeo);

  const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
  shoeMesh.userData.superpowerMatRole = 'jacket';
  shoeMesh.castShadow = true;
  shoeMesh.receiveShadow = true;
  attachOutline(shoeMesh, 2.1, outlineMat);
  group.add(shoeMesh);

  return group;
}
