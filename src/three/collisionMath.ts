import * as THREE from 'three';

/**
 * Exact Oriented Bounding Box (OBB) in world space.
 * Eliminates the rotation bloat caused by applying matrixWorld to local AABBs.
 */
export interface ObbVolume {
  center: THREE.Vector3;
  axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  halfExtents: THREE.Vector3;
  aabb: THREE.Box3;
}

/**
 * World-space capsule segment (a -> b) with radius.
 * Used for anatomical character collision (head, torso, upper/lower limbs).
 */
export interface CapsuleVolume {
  a: THREE.Vector3;
  b: THREE.Vector3;
  radius: number;
  partName: string;
  aabb: THREE.Box3;
}

/**
 * Multi-zone floor surface descriptor so elevated rings, stages, and lower
 * arena floors resolve accurate ground elevation per (x, z) or explicit zoneId.
 */
export interface FloorSurfaceZone {
  id: string;
  label: string;
  topY: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function createObbVolume(): ObbVolume {
  return {
    center: new THREE.Vector3(),
    axes: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
    halfExtents: new THREE.Vector3(),
    aabb: new THREE.Box3(),
  };
}

export function createCapsuleVolume(partName = 'body'): CapsuleVolume {
  return {
    a: new THREE.Vector3(),
    b: new THREE.Vector3(),
    radius: 0.1,
    partName,
    aabb: new THREE.Box3(),
  };
}

export function updateCapsuleAabb(cap: CapsuleVolume): void {
  const r = cap.radius;
  cap.aabb.min.set(
    Math.min(cap.a.x, cap.b.x) - r,
    Math.min(cap.a.y, cap.b.y) - r,
    Math.min(cap.a.z, cap.b.z) - r,
  );
  cap.aabb.max.set(
    Math.max(cap.a.x, cap.b.x) + r,
    Math.max(cap.a.y, cap.b.y) + r,
    Math.max(cap.a.z, cap.b.z) + r,
  );
}

// Module-level zero-GC scratch variables
const _localCenter = new THREE.Vector3();
const _localHalf = new THREE.Vector3();
const _vDiff = new THREE.Vector3();
const _tVec = new THREE.Vector3();
const _crossAxis = new THREE.Vector3();
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();
const _rSeg = new THREE.Vector3();
const _localA = new THREE.Vector3();
const _localB = new THREE.Vector3();
const _localBestSeg = new THREE.Vector3();
const _localBestBox = new THREE.Vector3();
const _localSample = new THREE.Vector3();
const _localClamped = new THREE.Vector3();
const _rayLocalOrigin = new THREE.Vector3();
const _rayLocalDir = new THREE.Vector3();
const _rayDiff = new THREE.Vector3();
const _ndcPt = new THREE.Vector3();
const _viewPt = new THREE.Vector3();

/**
 * Extracts a tight world-space OBB directly from a mesh's local boundingBox and matrixWorld.
 * Returns false if the mesh is degenerate or razor-thin floor decal.
 */
export function buildObbFromMesh(mesh: THREE.Mesh, out: ObbVolume): boolean {
  const geom = mesh.geometry;
  if (!geom) return false;
  if (!geom.boundingBox) geom.computeBoundingBox();
  const bb = geom.boundingBox;
  if (!bb || bb.isEmpty()) return false;

  bb.getCenter(_localCenter);
  bb.getSize(_localHalf).multiplyScalar(0.5);

  const m = mesh.matrixWorld.elements;
  // Extract basis columns and their world-space scale lengths
  const ax = out.axes[0].set(m[0], m[1], m[2]);
  const ay = out.axes[1].set(m[4], m[5], m[6]);
  const az = out.axes[2].set(m[8], m[9], m[10]);

  const sx = ax.length();
  const sy = ay.length();
  const sz = az.length();
  if (sx < 1e-5 || sy < 1e-5 || sz < 1e-5) return false;

  ax.divideScalar(sx);
  ay.divideScalar(sy);
  az.divideScalar(sz);

  out.halfExtents.set(_localHalf.x * sx, _localHalf.y * sy, _localHalf.z * sz);
  if (out.halfExtents.x < 0.0025 && out.halfExtents.y < 0.0025 && out.halfExtents.z < 0.0025) {
    return false;
  }

  out.center.copy(_localCenter).applyMatrix4(mesh.matrixWorld);

  // Tight AABB around OBB: extent_k = sum_i |axis_i[k]| * halfExtents[i]
  const ex =
    Math.abs(ax.x) * out.halfExtents.x +
    Math.abs(ay.x) * out.halfExtents.y +
    Math.abs(az.x) * out.halfExtents.z;
  const ey =
    Math.abs(ax.y) * out.halfExtents.x +
    Math.abs(ay.y) * out.halfExtents.y +
    Math.abs(az.y) * out.halfExtents.z;
  const ez =
    Math.abs(ax.z) * out.halfExtents.x +
    Math.abs(ay.z) * out.halfExtents.y +
    Math.abs(az.z) * out.halfExtents.z;

  out.aabb.min.set(out.center.x - ex, out.center.y - ey, out.center.z - ez);
  out.aabb.max.set(out.center.x + ex, out.center.y + ey, out.center.z + ez);

  // Skip razor-thin flat decals sitting flush on the floor (y ~ 0)
  const height = ey * 2;
  if (height < 0.015 && out.aabb.min.y > -0.025 && out.aabb.max.y < 0.04) {
    return false;
  }

  return true;
}

/**
 * Full 15-axis Separating Axis Theorem (SAT) test between two OBBs.
 * Returns exact penetration depth (> 0 if overlapping, <= 0 if separated).
 * Writes push-out normal (pointing from B to A) into outNormal and approximate contact into outContact.
 */
export function testObbVsObb(
  a: ObbVolume,
  b: ObbVolume,
  outNormal: THREE.Vector3,
  outContact: THREE.Vector3,
): number {
  // Fast broad-phase rejection
  if (!a.aabb.intersectsBox(b.aabb)) return 0;

  _tVec.subVectors(b.center, a.center);

  // Rotation matrix expressing B in A's coordinate frame: R[i][j] = dot(A_i, B_j)
  const aA = a.axes;
  const bA = b.axes;
  const aE = [a.halfExtents.x, a.halfExtents.y, a.halfExtents.z];
  const bE = [b.halfExtents.x, b.halfExtents.y, b.halfExtents.z];

  const r00 = aA[0].dot(bA[0]);
  const r01 = aA[0].dot(bA[1]);
  const r02 = aA[0].dot(bA[2]);
  const r10 = aA[1].dot(bA[0]);
  const r11 = aA[1].dot(bA[1]);
  const r12 = aA[1].dot(bA[2]);
  const r20 = aA[2].dot(bA[0]);
  const r21 = aA[2].dot(bA[1]);
  const r22 = aA[2].dot(bA[2]);

  const EPS = 1e-5;
  const ar00 = Math.abs(r00) + EPS;
  const ar01 = Math.abs(r01) + EPS;
  const ar02 = Math.abs(r02) + EPS;
  const ar10 = Math.abs(r10) + EPS;
  const ar11 = Math.abs(r11) + EPS;
  const ar12 = Math.abs(r12) + EPS;
  const ar20 = Math.abs(r20) + EPS;
  const ar21 = Math.abs(r21) + EPS;
  const ar22 = Math.abs(r22) + EPS;

  const t0 = _tVec.dot(aA[0]);
  const t1 = _tVec.dot(aA[1]);
  const t2 = _tVec.dot(aA[2]);

  let minPen = Infinity;
  let bestAxisX = 0;
  let bestAxisY = 1;
  let bestAxisZ = 0;

  const checkAxis = (
    ra: number,
    rb: number,
    dist: number,
    ax: number,
    ay: number,
    az: number,
    axisLen = 1,
  ): boolean => {
    const overlap = (ra + rb - Math.abs(dist)) / axisLen;
    if (overlap <= 0) return false;
    if (overlap < minPen) {
      minPen = overlap;
      const sign = dist < 0 ? 1 : -1; // normal points from B to A
      bestAxisX = (ax / axisLen) * sign;
      bestAxisY = (ay / axisLen) * sign;
      bestAxisZ = (az / axisLen) * sign;
    }
    return true;
  };

  // 3 axes of A
  if (!checkAxis(aE[0], bE[0] * ar00 + bE[1] * ar01 + bE[2] * ar02, t0, aA[0].x, aA[0].y, aA[0].z)) return 0;
  if (!checkAxis(aE[1], bE[0] * ar10 + bE[1] * ar11 + bE[2] * ar12, t1, aA[1].x, aA[1].y, aA[1].z)) return 0;
  if (!checkAxis(aE[2], bE[0] * ar20 + bE[1] * ar21 + bE[2] * ar22, t2, aA[2].x, aA[2].y, aA[2].z)) return 0;

  // 3 axes of B
  const tb0 = t0 * r00 + t1 * r10 + t2 * r20;
  const tb1 = t0 * r01 + t1 * r11 + t2 * r21;
  const tb2 = t0 * r02 + t1 * r12 + t2 * r22;
  if (!checkAxis(aE[0] * ar00 + aE[1] * ar10 + aE[2] * ar20, bE[0], tb0, bA[0].x, bA[0].y, bA[0].z)) return 0;
  if (!checkAxis(aE[0] * ar01 + aE[1] * ar11 + aE[2] * ar21, bE[1], tb1, bA[1].x, bA[1].y, bA[1].z)) return 0;
  if (!checkAxis(aE[0] * ar02 + aE[1] * ar12 + aE[2] * ar22, bE[2], tb2, bA[2].x, bA[2].y, bA[2].z)) return 0;

  // 9 cross-product axes A_i x B_j (skip near-parallel degenerate pairs)
  const R = [
    [r00, r01, r02],
    [r10, r11, r12],
    [r20, r21, r22],
  ];
  const AR = [
    [ar00, ar01, ar02],
    [ar10, ar11, ar12],
    [ar20, ar21, ar22],
  ];
  const T = [t0, t1, t2];

  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3;
    const i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      _crossAxis.crossVectors(aA[i], bA[j]);
      const lenSq = _crossAxis.lengthSq();
      if (lenSq < 1e-4) continue;
      const len = Math.sqrt(lenSq);
      const j1 = (j + 1) % 3;
      const j2 = (j + 2) % 3;
      const ra = aE[i1] * AR[i2][j] + aE[i2] * AR[i1][j];
      const rb = bE[j1] * AR[i][j2] + bE[j2] * AR[i][j1];
      const dist = T[i2] * R[i1][j] - T[i1] * R[i2][j];
      if (!checkAxis(ra, rb, dist, _crossAxis.x, _crossAxis.y, _crossAxis.z, len)) return 0;
    }
  }

  if (!Number.isFinite(minPen) || minPen <= 0) return 0;
  outNormal.set(bestAxisX, bestAxisY, bestAxisZ);
  // Midpoint of AABB intersection provides a tight visual contact center
  outContact.set(
    (Math.max(a.aabb.min.x, b.aabb.min.x) + Math.min(a.aabb.max.x, b.aabb.max.x)) * 0.5,
    (Math.max(a.aabb.min.y, b.aabb.min.y) + Math.min(a.aabb.max.y, b.aabb.max.y)) * 0.5,
    (Math.max(a.aabb.min.z, b.aabb.min.z) + Math.min(a.aabb.max.z, b.aabb.max.z)) * 0.5,
  );
  return minPen;
}

/**
 * Computes the closest points (outP1 on segment [p1,q1], outP2 on segment [p2,q2]).
 * Returns squared distance between the two closest points (Ericson, Real-Time Collision Detection).
 */
export function closestPointsSegmentSegment(
  p1: THREE.Vector3,
  q1: THREE.Vector3,
  p2: THREE.Vector3,
  q2: THREE.Vector3,
  outP1: THREE.Vector3,
  outP2: THREE.Vector3,
): number {
  _d1.subVectors(q1, p1);
  _d2.subVectors(q2, p2);
  _rSeg.subVectors(p1, p2);

  const a = _d1.dot(_d1);
  const e = _d2.dot(_d2);
  const f = _d2.dot(_rSeg);

  const EPS = 1e-7;
  let s = 0;
  let t = 0;

  if (a <= EPS && e <= EPS) {
    outP1.copy(p1);
    outP2.copy(p2);
    return outP1.distanceToSquared(outP2);
  }
  if (a <= EPS) {
    s = 0;
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = _d1.dot(_rSeg);
    if (e <= EPS) {
      t = 0;
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = _d1.dot(_d2);
      const denom = a * e - b * b;
      if (denom > EPS) {
        s = THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1);
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  outP1.copy(p1).addScaledVector(_d1, s);
  outP2.copy(p2).addScaledVector(_d2, t);
  return outP1.distanceToSquared(outP2);
}

/**
 * Exact Capsule-vs-Capsule penetration test.
 * Returns penetration depth (> 0 if overlapping), push-out normal (B -> A), and contact center.
 */
export function testCapsuleVsCapsule(
  c1: CapsuleVolume,
  c2: CapsuleVolume,
  outNormal: THREE.Vector3,
  outContact: THREE.Vector3,
): number {
  if (!c1.aabb.intersectsBox(c2.aabb)) return 0;

  const distSq = closestPointsSegmentSegment(c1.a, c1.b, c2.a, c2.b, _pA, _pB);
  const rSum = c1.radius + c2.radius;
  if (distSq >= rSum * rSum) return 0;

  const dist = Math.sqrt(distSq);
  const pen = rSum - dist;

  if (dist > 1e-5) {
    outNormal.subVectors(_pA, _pB).divideScalar(dist);
  } else {
    outNormal.set(1, 0, 0);
  }
  outContact.copy(_pA).add(_pB).multiplyScalar(0.5);
  return pen;
}

/**
 * Exact Capsule-vs-OBB penetration test.
 * Transforms the capsule segment into the OBB's local space and evaluates closest segment-box distance
 * (including interior depth when the segment enters the OBB).
 */
export function testCapsuleVsObb(
  cap: CapsuleVolume,
  obb: ObbVolume,
  outNormal: THREE.Vector3,
  outContact: THREE.Vector3,
): number {
  if (!cap.aabb.intersectsBox(obb.aabb)) return 0;

  const ax = obb.axes[0];
  const ay = obb.axes[1];
  const az = obb.axes[2];
  const hx = obb.halfExtents.x;
  const hy = obb.halfExtents.y;
  const hz = obb.halfExtents.z;

  // Transform capsule endpoints into OBB local coordinates
  _vDiff.subVectors(cap.a, obb.center);
  _localA.set(_vDiff.dot(ax), _vDiff.dot(ay), _vDiff.dot(az));

  _vDiff.subVectors(cap.b, obb.center);
  _localB.set(_vDiff.dot(ax), _vDiff.dot(ay), _vDiff.dot(az));

  // Evaluate candidate parameters along segment (endpoints + face-crossing intersections + 4 samples)
  let bestDistSq = Infinity;
  let deepestInside = -Infinity;
  let insideFound = false;

  const evalT = (t: number) => {
    const tc = THREE.MathUtils.clamp(t, 0, 1);
    _localSample.lerpVectors(_localA, _localB, tc);
    _localClamped.set(
      THREE.MathUtils.clamp(_localSample.x, -hx, hx),
      THREE.MathUtils.clamp(_localSample.y, -hy, hy),
      THREE.MathUtils.clamp(_localSample.z, -hz, hz),
    );
    const dx = _localSample.x - _localClamped.x;
    const dy = _localSample.y - _localClamped.y;
    const dz = _localSample.z - _localClamped.z;
    const dSq = dx * dx + dy * dy + dz * dz;

    if (dSq === 0) {
      // Sample point lies inside the OBB: measure distance to nearest face
      const fx = hx - Math.abs(_localSample.x);
      const fy = hy - Math.abs(_localSample.y);
      const fz = hz - Math.abs(_localSample.z);
      const minFace = Math.min(fx, fy, fz);
      if (!insideFound || minFace > deepestInside) {
        insideFound = true;
        deepestInside = minFace;
        bestDistSq = 0;
        _localBestSeg.copy(_localSample);
        _localBestBox.copy(_localSample);
        if (fx <= fy && fx <= fz) {
          _localBestBox.x = _localSample.x >= 0 ? hx : -hx;
        } else if (fy <= fz) {
          _localBestBox.y = _localSample.y >= 0 ? hy : -hy;
        } else {
          _localBestBox.z = _localSample.z >= 0 ? hz : -hz;
        }
      }
    } else if (!insideFound && dSq < bestDistSq) {
      bestDistSq = dSq;
      _localBestSeg.copy(_localSample);
      _localBestBox.copy(_localClamped);
    }
  };

  // Evaluate endpoints + 5 interior points + exact plane-crossing parameters
  for (let k = 0; k <= 6; k++) evalT(k / 6);

  const segDx = _localB.x - _localA.x;
  const segDy = _localB.y - _localA.y;
  const segDz = _localB.z - _localA.z;
  if (Math.abs(segDx) > 1e-5) {
    evalT((-hx - _localA.x) / segDx);
    evalT((hx - _localA.x) / segDx);
  }
  if (Math.abs(segDy) > 1e-5) {
    evalT((-hy - _localA.y) / segDy);
    evalT((hy - _localA.y) / segDy);
  }
  if (Math.abs(segDz) > 1e-5) {
    evalT((-hz - _localA.z) / segDz);
    evalT((hz - _localA.z) / segDz);
  }

  // Refine around closest point with a quick ternary step when outside
  if (!insideFound && bestDistSq > 1e-8) {
    const dist = Math.sqrt(bestDistSq);
    if (dist >= cap.radius) return 0;
    const pen = cap.radius - dist;
    // Normal in local space points from box surface to segment point
    const lx = (_localBestSeg.x - _localBestBox.x) / dist;
    const ly = (_localBestSeg.y - _localBestBox.y) / dist;
    const lz = (_localBestSeg.z - _localBestBox.z) / dist;
    outNormal
      .set(0, 0, 0)
      .addScaledVector(ax, lx)
      .addScaledVector(ay, ly)
      .addScaledVector(az, lz)
      .normalize();
    outContact
      .copy(obb.center)
      .addScaledVector(ax, (_localBestSeg.x + _localBestBox.x) * 0.5)
      .addScaledVector(ay, (_localBestSeg.y + _localBestBox.y) * 0.5)
      .addScaledVector(az, (_localBestSeg.z + _localBestBox.z) * 0.5);
    return pen;
  }

  if (insideFound) {
    const pen = deepestInside + cap.radius;
    const lx = _localBestBox.x - _localBestSeg.x;
    const ly = _localBestBox.y - _localBestSeg.y;
    const lz = _localBestBox.z - _localBestSeg.z;
    const len = Math.hypot(lx, ly, lz);
    if (len > 1e-5) {
      outNormal
        .set(0, 0, 0)
        .addScaledVector(ax, lx / len)
        .addScaledVector(ay, ly / len)
        .addScaledVector(az, lz / len)
        .normalize();
    } else {
      outNormal.set(0, 1, 0);
    }
    outContact
      .copy(obb.center)
      .addScaledVector(ax, _localBestSeg.x)
      .addScaledVector(ay, _localBestSeg.y)
      .addScaledVector(az, _localBestSeg.z);
    return pen;
  }

  return 0;
}

/**
 * Ray-vs-OBB slab intersection test.
 * Returns normalized hit fraction t in [0, 1] along segment [origin -> origin + dir * maxDist],
 * or -1 if no hit. Also returns 0 if origin starts inside the OBB.
 */
export function intersectRayObb(
  origin: THREE.Vector3,
  dirNormalized: THREE.Vector3,
  maxDist: number,
  obb: ObbVolume,
): number {
  _rayDiff.subVectors(origin, obb.center);
  const ax = obb.axes[0];
  const ay = obb.axes[1];
  const az = obb.axes[2];

  _rayLocalOrigin.set(_rayDiff.dot(ax), _rayDiff.dot(ay), _rayDiff.dot(az));
  _rayLocalDir.set(dirNormalized.dot(ax), dirNormalized.dot(ay), dirNormalized.dot(az));

  const hx = obb.halfExtents.x;
  const hy = obb.halfExtents.y;
  const hz = obb.halfExtents.z;

  let tMin = 0;
  let tMax = maxDist;

  const origins = [_rayLocalOrigin.x, _rayLocalOrigin.y, _rayLocalOrigin.z];
  const dirs = [_rayLocalDir.x, _rayLocalDir.y, _rayLocalDir.z];
  const halfs = [hx, hy, hz];

  for (let i = 0; i < 3; i++) {
    const o = origins[i];
    const d = dirs[i];
    const h = halfs[i];
    if (Math.abs(d) < 1e-6) {
      if (o < -h || o > h) return -1;
    } else {
      let t1 = (-h - o) / d;
      let t2 = (h - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tMin) tMin = t1;
      if (t2 < tMax) tMax = t2;
      if (tMin > tMax) return -1;
    }
  }

  if (tMin < 0 || tMin > maxDist) return -1;
  return maxDist > 1e-5 ? tMin / maxDist : 0;
}

/**
 * Ray-vs-Capsule intersection test along segment [origin -> origin + dir * maxDist].
 * Returns hit fraction in [0, 1], or -1 if no hit.
 */
export function intersectRayCapsule(
  origin: THREE.Vector3,
  dirNormalized: THREE.Vector3,
  maxDist: number,
  cap: CapsuleVolume,
): number {
  const end = _pA.copy(origin).addScaledVector(dirNormalized, maxDist);
  const distSq = closestPointsSegmentSegment(origin, end, cap.a, cap.b, _pB, _localSample);
  if (distSq > cap.radius * cap.radius) return -1;
  const hitDist = Math.max(0, origin.distanceTo(_pB) - Math.sqrt(Math.max(0, cap.radius * cap.radius - distSq)));
  return maxDist > 1e-5 ? THREE.MathUtils.clamp(hitDist / maxDist, 0, 1) : 0;
}

/**
 * Resolves exact floor elevation for a given world XZ coordinate across multi-zone floors.
 */
export function resolveFloorYAt(
  x: number,
  z: number,
  zones: FloorSurfaceZone[] | undefined,
  defaultFloorY: number,
  overrideZoneId?: string,
): number {
  if (!zones || zones.length === 0) return defaultFloorY;
  if (overrideZoneId) {
    for (let i = 0; i < zones.length; i++) {
      if (zones[i].id === overrideZoneId) return zones[i].topY;
    }
  }
  for (let i = 0; i < zones.length; i++) {
    const zZone = zones[i];
    if (x >= zZone.minX && x <= zZone.maxX && z >= zZone.minZ && z <= zZone.maxZ) {
      return zZone.topY;
    }
  }
  return defaultFloorY;
}

export interface SubjectFramingEvaluation {
  status: 'ok' | 'warn' | 'fail';
  reason: string;
  headNdc: [number, number, number];
  chestNdc: [number, number, number] | null;
  minNdcX: number;
  maxNdcX: number;
  minNdcY: number;
  maxNdcY: number;
  marginPct: number;
  subjectLabel: string;
  editableId?: string;
}

/**
 * Projects focal subject head & chest world coordinates into Normalized Device Coordinates ([-1, 1])
 * to detect out-of-frame subjects or forehead/chin cropping in 9:16 framing.
 */
export function evaluateSubjectFraming(
  camera: THREE.PerspectiveCamera,
  headPos: THREE.Vector3,
  chestPos: THREE.Vector3 | undefined,
  headRadius: number,
  subjectLabel: string,
  editableId?: string,
): SubjectFramingEvaluation {
  camera.updateMatrixWorld(true);

  // Check if head is behind camera in view space (OpenGL camera looks down -Z)
  _viewPt.copy(headPos).applyMatrix4(camera.matrixWorldInverse);
  _ndcPt.copy(headPos).project(camera);
  const headNdc: [number, number, number] = [_ndcPt.x, _ndcPt.y, _ndcPt.z];

  let chestNdc: [number, number, number] | null = null;
  if (chestPos) {
    _ndcPt.copy(chestPos).project(camera);
    chestNdc = [_ndcPt.x, _ndcPt.y, _ndcPt.z];
  }

  if (_viewPt.z >= -0.05) {
    return {
      status: 'fail',
      reason: `${subjectLabel} is behind the camera`,
      headNdc,
      chestNdc,
      minNdcX: headNdc[0],
      maxNdcX: headNdc[0],
      minNdcY: headNdc[1],
      maxNdcY: headNdc[1],
      marginPct: -100,
      subjectLabel,
      editableId,
    };
  }

  // Approximate projected head radius in NDC using view-space depth & camera FOV/aspect
  const depth = Math.max(0.15, -_viewPt.z);
  const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
  const halfH = Math.tan(halfFovRad) * depth;
  const halfW = halfH * Math.max(0.25, camera.aspect);
  const ndcRx = headRadius / Math.max(0.05, halfW);
  const ndcRy = headRadius / Math.max(0.05, halfH);

  const minNdcX = headNdc[0] - ndcRx;
  const maxNdcX = headNdc[0] + ndcRx;
  const minNdcY = headNdc[1] - ndcRy;
  const maxNdcY = headNdc[1] + ndcRy;

  // Margin from the 4 edges of the viewport in percentage of half-frame (0% = touching edge, <0% = cropped)
  const leftMargin = 1 + minNdcX;
  const rightMargin = 1 - maxNdcX;
  const bottomMargin = 1 + minNdcY;
  const topMargin = 1 - maxNdcY;
  const minMarginNdc = Math.min(leftMargin, rightMargin, bottomMargin, topMargin);
  const marginPct = Math.round(minMarginNdc * 50 * 10) / 10; // 2.0 NDC span = 100%

  const centerOutside = Math.abs(headNdc[0]) > 1.0 || Math.abs(headNdc[1]) > 1.0;
  const chestOutside = chestNdc ? Math.abs(chestNdc[0]) > 1.05 || Math.abs(chestNdc[1]) > 1.05 : true;

  if (centerOutside && chestOutside) {
    return {
      status: 'fail',
      reason: `${subjectLabel} out of 9:16 frame (NDC ${headNdc[0].toFixed(2)}, ${headNdc[1].toFixed(2)})`,
      headNdc,
      chestNdc,
      minNdcX,
      maxNdcX,
      minNdcY,
      maxNdcY,
      marginPct,
      subjectLabel,
      editableId,
    };
  }

  if (centerOutside) {
    return {
      status: 'fail',
      reason: `${subjectLabel} head cropped outside frame`,
      headNdc,
      chestNdc,
      minNdcX,
      maxNdcX,
      minNdcY,
      maxNdcY,
      marginPct,
      subjectLabel,
      editableId,
    };
  }

  // Warn if head clips within 4% of viewport border
  if (marginPct < 4.0) {
    const edge =
      topMargin <= bottomMargin && topMargin <= leftMargin && topMargin <= rightMargin
        ? 'top'
        : bottomMargin <= leftMargin && bottomMargin <= rightMargin
          ? 'bottom'
          : leftMargin <= rightMargin
            ? 'left'
            : 'right';
    return {
      status: 'warn',
      reason: `${subjectLabel} head tight on ${edge} edge (${marginPct.toFixed(1)}% margin)`,
      headNdc,
      chestNdc,
      minNdcX,
      maxNdcX,
      minNdcY,
      maxNdcY,
      marginPct,
      subjectLabel,
      editableId,
    };
  }

  return {
    status: 'ok',
    reason: 'Framed cleanly',
    headNdc,
    chestNdc,
    minNdcX,
    maxNdcX,
    minNdcY,
    maxNdcY,
    marginPct,
    subjectLabel,
    editableId,
  };
}
