import * as THREE from 'three';
import type { SchoolCharacterRig } from './schoolCharacterRig';

export interface SolidWorldBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'wall' | 'desk' | 'prop';
}

// Preallocated zero-GC scratch vectors
const _headA = new THREE.Vector3();
const _headB = new THREE.Vector3();
const _torsoA = new THREE.Vector3();
const _torsoB = new THREE.Vector3();
const _lHandA = new THREE.Vector3();
const _rHandA = new THREE.Vector3();
const _lElbowA = new THREE.Vector3();
const _rElbowA = new THREE.Vector3();
const _partPos = new THREE.Vector3();
const _rootPosA = new THREE.Vector3();
const _rootPosB = new THREE.Vector3();

function getHeadRadius(rig: SchoolCharacterRig): number {
  const liveHeadScale = Math.max(rig.headScale, rig.headGroup.scale.x, rig.headGroup.scale.y);
  return 0.238 * liveHeadScale * rig.baseScaleY;
}

function getTorsoRadius(rig: SchoolCharacterRig): number {
  const liveTorsoScale = Math.max(1.0, rig.torsoMesh.scale.x, rig.torsoMesh.scale.z);
  return 0.172 * rig.widthScale * liveTorsoScale * rig.baseScaleY;
}

function getHandRadius(rig: SchoolCharacterRig): number {
  return 0.056 * rig.baseScaleY;
}

function getElbowRadius(rig: SchoolCharacterRig): number {
  return 0.048 * rig.baseScaleY;
}

/**
 * Push a sphere (cx, cy, cz, r) out of an axis-aligned solid box along XZ (horizontal)
 * if it overlaps in 3D. Returns true if a correction was applied.
 */
function resolveSphereBoxXZ(
  cx: number,
  cy: number,
  cz: number,
  r: number,
  box: SolidWorldBox,
  outDelta: THREE.Vector3,
): boolean {
  if (cy + r <= box.minY + 0.01 || cy - r >= box.maxY - 0.01) {
    return false;
  }
  const closestX = Math.max(box.minX, Math.min(cx, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ));
  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;
  if (distSq >= r * r) {
    return false;
  }

  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    const push = r - dist + 0.008;
    outDelta.set((dx / dist) * push, 0, (dz / dist) * push);
    return true;
  }

  // Center is deeply inside box footprint: pick shortest axis out
  const penLeft = Math.abs(cx - box.minX);
  const penRight = Math.abs(box.maxX - cx);
  const penNear = Math.abs(cz - box.minZ);
  const penFar = Math.abs(box.maxZ - cz);
  const minPen = Math.min(penLeft, penRight, penNear, penFar);
  if (minPen === penLeft) outDelta.set(-(penLeft + r + 0.008), 0, 0);
  else if (minPen === penRight) outDelta.set(penRight + r + 0.008, 0, 0);
  else if (minPen === penNear) outDelta.set(0, 0, -(penNear + r + 0.008));
  else outDelta.set(0, 0, penFar + r + 0.008);
  return true;
}

/**
 * Resolves a stickman's arm (elbow + hand) against solid desk tops, walls, and the floor
 * by lifting shoulder/elbow joints smoothly out of penetration.
 */
function resolveArmVsWorld(
  rig: SchoolCharacterRig,
  side: 'left' | 'right',
  boxes: readonly SolidWorldBox[],
  floorY: number,
): void {
  const shoulderPivot = side === 'left' ? rig.lShoulderPivot : rig.rShoulderPivot;
  const elbowPivot = side === 'left' ? rig.lElbowPivot : rig.rElbowPivot;
  const handGrip = side === 'left' ? rig.lHandGrip : rig.rHandGrip;
  const handR = getHandRadius(rig);
  const elbowR = getElbowRadius(rig);

  // Check hand & elbow against floor + desk tops
  for (let pass = 0; pass < 2; pass++) {
    rig.group.updateMatrixWorld(true);
    handGrip.getWorldPosition(_partPos);

    // 1. Floor clearance for hand
    const floorPen = floorY + handR - _partPos.y;
    if (floorPen > 0.004) {
      shoulderPivot.rotation.x = THREE.MathUtils.clamp(
        shoulderPivot.rotation.x - floorPen * 3.4,
        -2.95,
        1.4,
      );
      elbowPivot.rotation.x = THREE.MathUtils.clamp(
        elbowPivot.rotation.x - floorPen * 1.8,
        -2.65,
        0,
      );
      continue;
    }

    // 2. Desk / prop top clearance for hand & elbow
    let lifted = false;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.kind === 'wall') {
        // Deflect arm inward away from wall if hand penetrates wall plane
        if (resolveSphereBoxXZ(_partPos.x, _partPos.y, _partPos.z, handR, box, _rootPosA)) {
          const zSign = side === 'left' ? 1 : -1;
          shoulderPivot.rotation.z = THREE.MathUtils.clamp(
            shoulderPivot.rotation.z - zSign * 0.24,
            -1.35,
            1.35,
          );
          elbowPivot.rotation.x = THREE.MathUtils.clamp(elbowPivot.rotation.x - 0.18, -2.55, 0);
          lifted = true;
          break;
        }
        continue;
      }

      // Desk slab / furniture top: if hand or elbow dips inside desk top volume, lift cleanly above top!
      const inFootprintHand =
        _partPos.x >= box.minX - handR &&
        _partPos.x <= box.maxX + handR &&
        _partPos.z >= box.minZ - handR &&
        _partPos.z <= box.maxZ + handR;

      if (inFootprintHand && _partPos.y < box.maxY + handR && _partPos.y > box.minY - 0.06) {
        const penY = box.maxY + handR + 0.012 - _partPos.y;
        shoulderPivot.rotation.x = THREE.MathUtils.clamp(
          shoulderPivot.rotation.x - penY * 3.3,
          -2.85,
          1.4,
        );
        elbowPivot.rotation.x = THREE.MathUtils.clamp(
          elbowPivot.rotation.x - penY * 1.45,
          -2.55,
          0,
        );
        lifted = true;
        break;
      }

      elbowPivot.getWorldPosition(_lElbowA);
      const inFootprintElbow =
        _lElbowA.x >= box.minX - elbowR &&
        _lElbowA.x <= box.maxX + elbowR &&
        _lElbowA.z >= box.minZ - elbowR &&
        _lElbowA.z <= box.maxZ + elbowR;
      if (inFootprintElbow && _lElbowA.y < box.maxY + elbowR && _lElbowA.y > box.minY - 0.06) {
        const penY = box.maxY + elbowR + 0.012 - _lElbowA.y;
        shoulderPivot.rotation.x = THREE.MathUtils.clamp(
          shoulderPivot.rotation.x - penY * 3.6,
          -2.85,
          1.4,
        );
        lifted = true;
        break;
      }
    }
    if (!lifted) break;
  }
}

/**
 * Resolves per-part collisions for all active stickman characters against:
 * 1) Floor and solid world geometry (walls, desks, furniture)
 * 2) Other characters (head-to-head, torso-to-torso, hand-to-head/torso)
 * Zero per-frame heap allocations.
 */
export function solveSchoolCharacterCollisions(
  rigs: readonly SchoolCharacterRig[],
  worldBoxes: readonly SolidWorldBox[],
  floorY = 0,
  manualArmRigs?: ReadonlySet<SchoolCharacterRig>,
): void {
  const count = rigs.length;
  if (count === 0) return;

  // PASS 1: World Floor + Wall/Desk Resolution per active character (head, torso, arms)
  for (let i = 0; i < count; i++) {
    const rig = rigs[i];
    if (!rig.group.visible) continue;

    // Floor clamp on character root
    if (rig.group.position.y < floorY) {
      rig.group.position.y = floorY;
    }

    rig.group.updateMatrixWorld(true);
    const rHead = getHeadRadius(rig);
    const rTorso = getTorsoRadius(rig);

    // Torso & Head vs World Boxes (walls & desks)
    if (!rig.isSeatedPose) {
      rig.torsoMesh.getWorldPosition(_torsoA);
      rig.headGroup.getWorldPosition(_headA);

      for (let b = 0; b < worldBoxes.length; b++) {
        const box = worldBoxes[b];
        if (resolveSphereBoxXZ(_torsoA.x, _torsoA.y, _torsoA.z, rTorso, box, _rootPosA)) {
          const clampX = THREE.MathUtils.clamp(_rootPosA.x, -0.45, 0.45);
          const clampZ = THREE.MathUtils.clamp(_rootPosA.z, -0.45, 0.45);
          rig.group.position.x += clampX;
          rig.group.position.z += clampZ;
          _torsoA.x += clampX;
          _torsoA.z += clampZ;
          _headA.x += clampX;
          _headA.z += clampZ;
        }
        if (resolveSphereBoxXZ(_headA.x, _headA.y, _headA.z, rHead, box, _rootPosA)) {
          const clampX = THREE.MathUtils.clamp(_rootPosA.x, -0.38, 0.38);
          const clampZ = THREE.MathUtils.clamp(_rootPosA.z, -0.38, 0.38);
          rig.group.position.x += clampX;
          rig.group.position.z += clampZ;
          _torsoA.x += clampX;
          _torsoA.z += clampZ;
          _headA.x += clampX;
          _headA.z += clampZ;
        }
      }
    }

    // Floor safety on head (e.g. deep crouch / ragdoll flop)
    rig.group.updateMatrixWorld(true);
    rig.headGroup.getWorldPosition(_headA);
    if (_headA.y < floorY + rHead) {
      rig.group.position.y += floorY + rHead - _headA.y;
    }

    // Arms (hands & elbows) vs desks, walls, and floor (respect manual Director arm posing!)
    if (!manualArmRigs?.has(rig)) {
      resolveArmVsWorld(rig, 'left', worldBoxes, floorY);
      resolveArmVsWorld(rig, 'right', worldBoxes, floorY);
    }
  }

  // PASS 2: Pairwise Character-vs-Character Per-Part Separation (2 relaxation iterations)
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < count; i++) {
      const rigA = rigs[i];
      if (!rigA.group.visible) continue;
      rigA.group.updateMatrixWorld(true);
      rigA.headGroup.getWorldPosition(_headA);
      rigA.torsoMesh.getWorldPosition(_torsoA);
      const rHeadA = getHeadRadius(rigA);
      const rTorsoA = getTorsoRadius(rigA);

      for (let j = i + 1; j < count; j++) {
        const rigB = rigs[j];
        if (!rigB.group.visible) continue;

        // Fast XZ broad-phase reject (> 1.4m apart cannot touch)
        const roughDx = rigA.group.position.x - rigB.group.position.x;
        const roughDz = rigA.group.position.z - rigB.group.position.z;
        if (roughDx * roughDx + roughDz * roughDz > 1.96) continue;

        rigB.group.updateMatrixWorld(true);
        rigB.headGroup.getWorldPosition(_headB);
        rigB.torsoMesh.getWorldPosition(_torsoB);
        const rHeadB = getHeadRadius(rigB);
        const rTorsoB = getTorsoRadius(rigB);

        const weightA = rigA.isSeatedPose ? 0 : rigB.isSeatedPose ? 1 : 0.5;
        const weightB = rigB.isSeatedPose ? 0 : rigA.isSeatedPose ? 1 : 0.5;

        // 2a. Head-to-Head 3D Sphere Separation
        const hdx = _headA.x - _headB.x;
        const hdy = _headA.y - _headB.y;
        const hdz = _headA.z - _headB.z;
        const hDistSq = hdx * hdx + hdy * hdy + hdz * hdz;
        const minHeadDist = rHeadA + rHeadB + 0.025;
        if (hDistSq < minHeadDist * minHeadDist) {
          const hDist = Math.sqrt(hDistSq);
          const overlap = minHeadDist - hDist;
          let nx = 0;
          let nz = 1;
          const horiz = Math.hypot(hdx, hdz);
          if (horiz > 1e-4) {
            nx = hdx / horiz;
            nz = hdz / horiz;
          } else {
            nx = (i % 2 === 0 ? 1 : -1) * 0.7;
            nz = 0.7;
          }

          if (weightA > 0 || weightB > 0) {
            const push = Math.min(overlap * 0.78, 0.35);
            rigA.group.position.x += nx * push * weightA;
            rigA.group.position.z += nz * push * weightA;
            rigB.group.position.x -= nx * push * weightB;
            rigB.group.position.z -= nz * push * weightB;
          } else {
            // Both seated: gently lean necks slightly away from each other
            const lean = Math.min(overlap * 0.85, 0.22);
            rigA.neckPivot.rotation.z += lean * (hdx >= 0 ? -1 : 1);
            rigB.neckPivot.rotation.z += lean * (hdx >= 0 ? 1 : -1);
          }
        }

        // 2b. Torso-to-Torso Cylinder/Sphere Separation
        if (Math.abs(_torsoA.y - _torsoB.y) < 0.58) {
          const tdx = _torsoA.x - _torsoB.x;
          const tdz = _torsoA.z - _torsoB.z;
          const tDistSq = tdx * tdx + tdz * tdz;
          const minTorsoDist = rTorsoA + rTorsoB + 0.02;
          if (tDistSq < minTorsoDist * minTorsoDist && (weightA > 0 || weightB > 0)) {
            const tDist = Math.sqrt(tDistSq);
            const overlap = Math.min(minTorsoDist - tDist, 0.32);
            const nx = tDist > 1e-4 ? tdx / tDist : 1;
            const nz = tDist > 1e-4 ? tdz / tDist : 0;
            rigA.group.position.x += nx * overlap * weightA;
            rigA.group.position.z += nz * overlap * weightA;
            rigB.group.position.x -= nx * overlap * weightB;
            rigB.group.position.z -= nz * overlap * weightB;
          }
        }

        // 2c. Hands vs Neighbor's Head & Torso (deflect arms away so hands never poke into faces/chests)
        if (iter === 1) {
          rigA.lHandGrip.getWorldPosition(_lHandA);
          rigA.rHandGrip.getWorldPosition(_rHandA);
          const rHandA = getHandRadius(rigA);

          const checkHandAgainst = (
            handPos: THREE.Vector3,
            shoulder: THREE.Group,
            elbow: THREE.Group,
            sideSign: number,
            targetCenter: THREE.Vector3,
            targetR: number,
          ) => {
            const dx = handPos.x - targetCenter.x;
            const dy = handPos.y - targetCenter.y;
            const dz = handPos.z - targetCenter.z;
            const minD = rHandA + targetR + 0.015;
            if (dx * dx + dy * dy + dz * dz < minD * minD) {
              shoulder.rotation.z = THREE.MathUtils.clamp(
                shoulder.rotation.z + sideSign * 0.28,
                -1.45,
                1.45,
              );
              elbow.rotation.x = THREE.MathUtils.clamp(elbow.rotation.x - 0.22, -2.55, 0);
            }
          };

          checkHandAgainst(_lHandA, rigA.lShoulderPivot, rigA.lElbowPivot, 1, _headB, rHeadB);
          checkHandAgainst(_lHandA, rigA.lShoulderPivot, rigA.lElbowPivot, 1, _torsoB, rTorsoB);
          checkHandAgainst(_rHandA, rigA.rShoulderPivot, rigA.rElbowPivot, -1, _headB, rHeadB);
          checkHandAgainst(_rHandA, rigA.rShoulderPivot, rigA.rElbowPivot, -1, _torsoB, rTorsoB);

          // Symmetric check: B's hands vs A's head & torso
          rigB.lHandGrip.getWorldPosition(_rElbowA);
          rigB.rHandGrip.getWorldPosition(_rootPosB);
          checkHandAgainst(_rElbowA, rigB.lShoulderPivot, rigB.lElbowPivot, 1, _headA, rHeadA);
          checkHandAgainst(_rElbowA, rigB.lShoulderPivot, rigB.lElbowPivot, 1, _torsoA, rTorsoA);
          checkHandAgainst(_rootPosB, rigB.rShoulderPivot, rigB.rElbowPivot, -1, _headA, rHeadA);
          checkHandAgainst(_rootPosB, rigB.rShoulderPivot, rigB.rElbowPivot, -1, _torsoA, rTorsoA);
        }
      }
    }

    // Re-clamp non-seated characters inside room walls after peer push-outs!
    for (let i = 0; i < count; i++) {
      const rig = rigs[i];
      if (!rig.group.visible || rig.isSeatedPose) continue;
      rig.group.updateMatrixWorld(true);
      rig.torsoMesh.getWorldPosition(_torsoA);
      rig.headGroup.getWorldPosition(_headA);
      const rTorso = getTorsoRadius(rig);
      const rHead = getHeadRadius(rig);
      for (let b = 0; b < worldBoxes.length; b++) {
        const box = worldBoxes[b];
        if (box.kind !== 'wall') continue;
        if (resolveSphereBoxXZ(_torsoA.x, _torsoA.y, _torsoA.z, rTorso, box, _rootPosA)) {
          rig.group.position.x += _rootPosA.x;
          rig.group.position.z += _rootPosA.z;
          _torsoA.x += _rootPosA.x;
          _torsoA.z += _rootPosA.z;
          _headA.x += _rootPosA.x;
          _headA.z += _rootPosA.z;
        }
        if (resolveSphereBoxXZ(_headA.x, _headA.y, _headA.z, rHead, box, _rootPosA)) {
          rig.group.position.x += _rootPosA.x;
          rig.group.position.z += _rootPosA.z;
        }
      }
    }
  }
}
