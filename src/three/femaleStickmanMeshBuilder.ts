import * as THREE from 'three';
import { addScreenSpaceOutline } from './shaders';

const INK_COLOR = 0x16121e;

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
 * Builds a closed, variable-radius swept 3D mesh along a CatmullRomCurve3.
 * Used for the lush, organically curved high ponytail silhouette so it reads
 * cleanly from FRONT, SIDE, and BACK turnaround angles with zero seam cracks.
 */
function createSweptTaperedVolumeGeometry(
  curve: THREE.CatmullRomCurve3,
  radiusXFn: (t: number) => number,
  radiusZFn: (t: number) => number,
  tubularSegments = 26,
  radialSegments = 16,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const ringStride = radialSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, pt);
    nVec.copy(frames.normals[i]);
    bVec.copy(frames.binormals[i]);

    const rx = Math.max(0.002, radiusXFn(t));
    const rz = Math.max(0.002, radiusZFn(t));

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      const vx = pt.x + (nVec.x * c * rx + bVec.x * s * rz);
      const vy = pt.y + (nVec.y * c * rx + bVec.y * s * rz);
      const vz = pt.z + (nVec.z * c * rx + bVec.z * s * rz);
      positions.push(vx, vy, vz);
      uvs.push(u, t);
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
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
 * Curved tapered hair lock (bangs or cheek-framing strands) anchored at y = 0 pointing downward (-Y).
 */
function createCurvedStrandGeometry(
  baseRadius: number,
  length: number,
  bendZ = 0.025,
  bendX = 0.0,
  flattenZ = 0.56,
): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(baseRadius, length, 8, 6);
  // Flip cone so base is at y = 0 and tip points down along -Y
  geo.rotateX(Math.PI);
  geo.translate(0, -length * 0.5, 0);

  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(-y / Math.max(0.001, length), 0, 1);
    const swell = 1 + Math.sin(t * Math.PI) * 0.24;
    const dx = bendX * t * t;
    const dz = bendZ * Math.sin(t * Math.PI * 0.85);
    pos.setXYZ(i, x * swell + dx, y, z * flattenZ * swell + dz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export interface HighPonytailHairHandles {
  group: THREE.Group;
  tailPivot: THREE.Group;
}

/**
 * Builds the Female Stickman's dark brown high-ponytail hair with:
 * - Seamless full crown & rear scalp wrap (clean solid brown back view)
 * - Parted wispy forehead bangs (strictly above eyebrows, zero eye clipping)
 * - Cheek-framing side locks hugging both sides of the face
 * - Burgundy ruffled scrunchie high on upper-back-right (-X, +Y, -Z: matches Front/Side/Back!)
 * - Voluminous sweeping high ponytail with curved flicked tip inside an animatable pivot
 */
export function buildHighPonytailHairGroup(
  headRx: number,
  headRy: number,
  headRz: number,
  hairMat: THREE.Material,
  scrunchieMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): HighPonytailHairHandles {
  const group = new THREE.Group();
  group.name = 'female_high_ponytail_hair';

  // 1. Upper Crown Hair Cap (smooth dome covering top & temples, leaving face crisp)
  const topCapGeo = new THREE.SphereGeometry(1, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
  topCapGeo.scale(headRx + 0.017, headRy + 0.017, headRz + 0.017);
  disposables.push(topCapGeo);
  const topCap = new THREE.Mesh(topCapGeo, hairMat);
  topCap.userData.femaleMatRole = 'hair';
  topCap.rotation.x = -0.32;
  topCap.castShadow = true;
  attachOutline(topCap, 2.2, outlineMat);
  group.add(topCap);

  // 2. Full Rear Hair Wrap (covers entire back of skull smoothly down to nape, matching BACK VIEW!)
  const backCapGeo = new THREE.SphereGeometry(1, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
  backCapGeo.scale(headRx + 0.018, headRy * 1.0, headRz + 0.019);
  disposables.push(backCapGeo);
  const backCap = new THREE.Mesh(backCapGeo, hairMat);
  backCap.userData.femaleMatRole = 'hair';
  backCap.rotation.x = -Math.PI * 0.53;
  backCap.position.set(0, -0.016, -0.010);
  backCap.castShadow = true;
  attachOutline(backCap, 2.2, outlineMat);
  group.add(backCap);

  // 3. Parted Wispy Forehead Bangs (curated cleanly ABOVE brow height y ≈ 0.095 so zero eye/brow clipping!)
  const bangCenterGeo = createCurvedStrandGeometry(0.048, 0.125, 0.032, 0.016, 0.45);
  const bangSideGeo = createCurvedStrandGeometry(0.056, 0.145, 0.028, 0.024, 0.48);
  disposables.push(bangCenterGeo, bangSideGeo);

  // Sweeping left & right forehead bangs framing the brow line with a charming off-center part
  const addBang = (
    geo: THREE.BufferGeometry,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const m = new THREE.Mesh(geo, hairMat);
    m.userData.femaleMatRole = 'hair';
    m.position.set(pos[0], pos[1], pos[2]);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.castShadow = true;
    attachOutline(m, 1.9, outlineMat);
    group.add(m);
  };

  // Left-of-center sweeping bang (sweeps down-left over left brow)
  addBang(bangSideGeo, [-0.055, headRy * 0.88, headRz * 0.52], [-0.46, 0.22, -0.44], [1.05, 0.96, 1.0]);
  // Right-of-center sweeping bang (sweeps down-right across forehead)
  addBang(bangSideGeo, [0.048, headRy * 0.88, headRz * 0.54], [-0.48, -0.20, 0.46], [1.08, 0.98, 1.0]);
  // Delicate central V-wisp tips matching the reference bangs
  addBang(bangCenterGeo, [0.004, headRy * 0.87, headRz * 0.58], [-0.52, -0.05, 0.22], [0.85, 0.88, 0.95]);
  addBang(bangCenterGeo, [-0.118, headRy * 0.72, headRz * 0.52], [-0.34, 0.52, -0.32], [0.88, 0.92, 0.95]);
  addBang(bangCenterGeo, [0.118, headRy * 0.72, headRz * 0.52], [-0.34, -0.52, 0.32], [0.88, 0.92, 0.95]);

  // 4. Cheek-Framing Side Locks (visible in FRONT, SIDE, and BACK views!)
  const cheekLockLGeo = createCurvedStrandGeometry(0.042, 0.245, 0.018, 0.026, 0.52);
  const cheekLockRGeo = createCurvedStrandGeometry(0.042, 0.245, 0.018, -0.026, 0.52);
  disposables.push(cheekLockLGeo, cheekLockRGeo);

  const leftLock = new THREE.Mesh(cheekLockLGeo, hairMat);
  leftLock.userData.femaleMatRole = 'hair';
  leftLock.position.set(-(headRx + 0.006), 0.052, headRz * 0.16);
  leftLock.rotation.set(-0.08, 0.14, 0.08);
  leftLock.castShadow = true;
  attachOutline(leftLock, 2.0, outlineMat);
  group.add(leftLock);

  const rightLock = new THREE.Mesh(cheekLockRGeo, hairMat);
  rightLock.userData.femaleMatRole = 'hair';
  rightLock.position.set(headRx + 0.006, 0.052, headRz * 0.16);
  rightLock.rotation.set(-0.08, -0.14, -0.08);
  rightLock.castShadow = true;
  attachOutline(rightLock, 2.0, outlineMat);
  group.add(rightLock);

  // Subtle side-ear tuck lock on each temple for clean SIDE VIEW contour
  const sideTuckGeo = createCurvedStrandGeometry(0.036, 0.175, -0.012, 0.0, 0.54);
  disposables.push(sideTuckGeo);
  for (const side of [-1, 1]) {
    const tuck = new THREE.Mesh(sideTuckGeo, hairMat);
    tuck.userData.femaleMatRole = 'hair';
    tuck.position.set(side * (headRx + 0.004), 0.068, -headRz * 0.10);
    tuck.rotation.set(0.12, -side * 0.18, side * 0.08);
    tuck.castShadow = true;
    attachOutline(tuck, 1.8, outlineMat);
    group.add(tuck);
  }

  // 5. Burgundy-Crimson Ruffled Scrunchie + Animatable High Curved Ponytail Pivot
  // Anchor positioned at high upper-back-right (-X, +Y, -Z):
  //   - FRONT VIEW (+Z camera): appears on viewer's LEFT (-X)
  //   - SIDE VIEW (facing left): appears high on BACK (-Z)
  //   - BACK VIEW (-Z camera): appears on viewer's RIGHT (-X)
  const tailPivot = new THREE.Group();
  tailPivot.name = 'female_ponytail_pivot';
  tailPivot.position.set(-0.076, headRy * 0.78, -headRz * 0.58);
  group.add(tailPivot);

  // Ruffled scrunchie ring tilted perpendicular to the ponytail exit vector
  const scrunchieGroup = new THREE.Group();
  scrunchieGroup.rotation.set(0.72, 0.36, 0.44);

  const bandCoreGeo = new THREE.TorusGeometry(0.052, 0.020, 10, 20);
  disposables.push(bandCoreGeo);
  const bandCore = new THREE.Mesh(bandCoreGeo, scrunchieMat);
  bandCore.userData.femaleMatRole = 'scrunchie';
  bandCore.castShadow = true;
  attachOutline(bandCore, 1.9, outlineMat);
  scrunchieGroup.add(bandCore);

  // 7 soft ruffled scrunchie gathers around the hair tie
  const ruffleGeo = new THREE.SphereGeometry(0.026, 10, 8);
  ruffleGeo.scale(1.15, 0.92, 0.85);
  disposables.push(ruffleGeo);
  const ruffleCount = 7;
  for (let i = 0; i < ruffleCount; i++) {
    const ang = (i / ruffleCount) * Math.PI * 2;
    const puff = new THREE.Mesh(ruffleGeo, scrunchieMat);
    puff.userData.femaleMatRole = 'scrunchie';
    puff.position.set(Math.cos(ang) * 0.056, Math.sin(ang) * 0.056, 0.004 * (i % 2 === 0 ? 1 : -1));
    puff.rotation.z = ang;
    puff.castShadow = true;
    attachOutline(puff, 1.7, outlineMat);
    scrunchieGroup.add(puff);
  }
  tailPivot.add(scrunchieGroup);

  // Lush sweeping high ponytail volume arching up, out (-X, -Z), swelling full, then curving down to flicked tip
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(-0.055, 0.072, -0.072),
    new THREE.Vector3(-0.145, 0.055, -0.155),
    new THREE.Vector3(-0.195, -0.075, -0.185),
    new THREE.Vector3(-0.195, -0.235, -0.150),
    new THREE.Vector3(-0.242, -0.352, -0.185),
  ]);

  const tailGeo = createSweptTaperedVolumeGeometry(
    tailCurve,
    (t) => {
      if (t < 0.14) return THREE.MathUtils.lerp(0.044, 0.092, t / 0.14);
      if (t < 0.48) return THREE.MathUtils.lerp(0.092, 0.118, (t - 0.14) / 0.34);
      if (t < 0.84) return THREE.MathUtils.lerp(0.118, 0.068, (t - 0.48) / 0.36);
      return THREE.MathUtils.lerp(0.068, 0.008, (t - 0.84) / 0.16);
    },
    (t) => {
      if (t < 0.14) return THREE.MathUtils.lerp(0.042, 0.088, t / 0.14);
      if (t < 0.48) return THREE.MathUtils.lerp(0.088, 0.106, (t - 0.14) / 0.34);
      if (t < 0.84) return THREE.MathUtils.lerp(0.106, 0.058, (t - 0.48) / 0.36);
      return THREE.MathUtils.lerp(0.058, 0.006, (t - 0.84) / 0.16);
    },
    26,
    16,
  );
  disposables.push(tailGeo);
  const tailMesh = new THREE.Mesh(tailGeo, hairMat);
  tailMesh.userData.femaleMatRole = 'hair';
  tailMesh.castShadow = true;
  tailMesh.receiveShadow = true;
  attachOutline(tailMesh, 2.3, outlineMat);
  tailPivot.add(tailMesh);

  // Secondary flicked hair wisp at the ponytail tip (gives the crisp double-flick end from FRONT & SIDE views!)
  const tipFlickGeo = createCurvedStrandGeometry(0.042, 0.135, -0.042, -0.055, 0.62);
  disposables.push(tipFlickGeo);
  const tipFlick = new THREE.Mesh(tipFlickGeo, hairMat);
  tipFlick.userData.femaleMatRole = 'hair';
  tipFlick.position.set(-0.202, -0.245, -0.155);
  tipFlick.rotation.set(0.28, -0.32, -0.58);
  tipFlick.castShadow = true;
  attachOutline(tipFlick, 2.0, outlineMat);
  tailPivot.add(tipFlick);

  return { group, tailPivot };
}

/**
 * Builds the Female Stickman's iconic outfit:
 * - Soft lilac/lavender crew-neck short-sleeve T-shirt torso with subtle feminine contour
 * - Crisp crew collar neckline rim showing white stickman neck cleanly
 * - Dark charcoal/slate pleated mini skirt with 12 sculpted 3D vertical pleated folds
 */
export function buildLilacTeeSkirtOutfitGroup(
  shirtMat: THREE.Material,
  skirtMat: THREE.Material,
  skinMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'female_lilac_tee_skirt_outfit';

  // 1. Lilac Crew-Neck T-Shirt Torso Body (lathed silhouette + subtle feminine front bust contour)
  const teePts = [
    new THREE.Vector2(0.001, 0.056),
    new THREE.Vector2(0.132, 0.056), // crisp shirt hem just above pleated skirt
    new THREE.Vector2(0.128, 0.115),
    new THREE.Vector2(0.120, 0.215), // gentle waist taper
    new THREE.Vector2(0.126, 0.325), // upper chest
    new THREE.Vector2(0.122, 0.402), // shoulder slope
    new THREE.Vector2(0.072, 0.436), // crew collar neckline
    new THREE.Vector2(0.001, 0.436),
  ];
  const teeGeo = new THREE.LatheGeometry(teePts, 28);
  teeGeo.scale(1.06, 1.0, 0.76);

  // Subtle sculpted feminine chest contour visible cleanly in SIDE VIEW
  const pos = teeGeo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (z > 0.01 && y > 0.19 && y < 0.39) {
      const yNorm = (y - 0.19) / 0.20;
      const bustCurve = Math.sin(yNorm * Math.PI);
      const xFalloff = Math.max(0, 1 - (x * x) / (0.145 * 0.145));
      pos.setZ(i, z + bustCurve * xFalloff * 0.032);
    }
  }
  pos.needsUpdate = true;
  teeGeo.computeVertexNormals();
  disposables.push(teeGeo);

  const teeMesh = new THREE.Mesh(teeGeo, shirtMat);
  teeMesh.userData.femaleMatRole = 'shirt';
  teeMesh.userData.outfitMatRole = 'primary';
  teeMesh.userData.outfitLayer = 'base';
  teeMesh.castShadow = true;
  teeMesh.receiveShadow = true;
  attachOutline(teeMesh, 2.3, outlineMat);
  group.add(teeMesh);

  // Crisp crew-neck rib collar trim ring + clean white neck scoop inset
  const collarRingGeo = new THREE.TorusGeometry(0.068, 0.011, 8, 24);
  collarRingGeo.rotateX(Math.PI / 2);
  collarRingGeo.scale(1.06, 1.0, 0.84);
  disposables.push(collarRingGeo);
  const collarRing = new THREE.Mesh(collarRingGeo, shirtMat);
  collarRing.userData.femaleMatRole = 'shirt';
  collarRing.userData.outfitMatRole = 'primary';
  collarRing.userData.outfitLayer = 'base';
  collarRing.userData.counterScaleEmblem = true;
  collarRing.position.set(0, 0.434, 0.005);
  attachOutline(collarRing, 1.8, outlineMat);
  group.add(collarRing);

  const scoopGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.016, 18);
  scoopGeo.scale(1.04, 1.0, 0.84);
  disposables.push(scoopGeo);
  const scoopMesh = new THREE.Mesh(scoopGeo, skinMat);
  scoopMesh.userData.outfitMatRole = 'skin';
  scoopMesh.userData.outfitLayer = 'base';
  scoopMesh.position.set(0, 0.436, 0.005);
  group.add(scoopMesh);

  // (The 14-pleat sinusoidal fluted mini skirt is now anchored to hipPivot in Stickman3DRig for stride clearance!)
  return group;
}

/**
 * Builds an articulated lilac short T-shirt sleeve attached directly to upper arm pivot
 * so the sleeve naturally follows arm poses (hands on hips, crossed arms, gestures) with zero clipping.
 */
export function buildLilacShortSleeveGroup(
  side: -1 | 1,
  shirtMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = side === -1 ? 'female_sleeve_left' : 'female_sleeve_right';

  // Rounded shoulder cap bridging seamlessly into torso shoulder
  const capGeo = new THREE.SphereGeometry(0.054, 14, 12);
  capGeo.scale(1.02, 0.96, 0.94);
  disposables.push(capGeo);
  const cap = new THREE.Mesh(capGeo, shirtMat);
  cap.userData.femaleMatRole = 'shirt';
  cap.position.set(-side * 0.012, 0.002, 0);
  cap.castShadow = true;
  attachOutline(cap, 2.0, outlineMat);
  group.add(cap);

  // Flared boxy short-sleeve tube descending cleanly along upper arm (-Y)
  const tubeGeo = new THREE.CylinderGeometry(0.050, 0.064, 0.156, 16);
  tubeGeo.scale(1.02, 1.0, 0.92);
  disposables.push(tubeGeo);
  const tube = new THREE.Mesh(tubeGeo, shirtMat);
  tube.userData.femaleMatRole = 'shirt';
  tube.position.set(0, -0.078, 0);
  tube.castShadow = true;
  tube.receiveShadow = true;
  attachOutline(tube, 2.2, outlineMat);
  group.add(tube);

  // Subtle dark inner sleeve cuff opening so arm emerges cleanly from inside the sleeve
  const cuffDarkGeo = new THREE.CircleGeometry(0.056, 14);
  cuffDarkGeo.rotateX(Math.PI / 2);
  const cuffDarkMat = new THREE.MeshBasicMaterial({ color: INK_COLOR });
  disposables.push(cuffDarkGeo, cuffDarkMat);
  const cuffDark = new THREE.Mesh(cuffDarkGeo, cuffDarkMat);
  cuffDark.position.set(0, -0.157, 0);
  group.add(cuffDark);

  return group;
}

/**
 * Builds sleek matte-black stickman flat shoes matching FRONT, SIDE, and BACK views.
 * Bottom sole sits flush at y = -0.012 local (= world y = 0.0).
 */
export function buildSleekBlackShoeGroup(
  shoeMat: THREE.Material,
  disposables: Array<{ dispose(): void }>,
  outlineMat?: THREE.Material | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'female_sleek_black_shoe';

  const shoeShape = new THREE.Shape();
  shoeShape.moveTo(-0.036, -0.012); // rounded heel bottom
  shoeShape.lineTo(0.112, -0.012); // flat bottom sole
  shoeShape.quadraticCurveTo(0.138, -0.008, 0.136, 0.012); // sleek rounded toe
  shoeShape.quadraticCurveTo(0.076, 0.036, 0.022, 0.046); // graceful low vamp
  shoeShape.lineTo(-0.034, 0.044); // heel back
  shoeShape.closePath();

  const shoeGeo = new THREE.ExtrudeGeometry(shoeShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.007,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 10,
  });
  shoeGeo.translate(0, 0, -0.026);
  shoeGeo.rotateY(-Math.PI / 2);
  disposables.push(shoeGeo);

  const shoeMesh = new THREE.Mesh(shoeGeo, shoeMat);
  shoeMesh.castShadow = true;
  shoeMesh.receiveShadow = true;
  attachOutline(shoeMesh, 2.0, outlineMat);
  group.add(shoeMesh);

  return group;
}
