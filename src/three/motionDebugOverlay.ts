import * as THREE from 'three';
import type { RigMotionDebugSnapshot } from './animeAnimationEngine';

const MAX_ACTORS = 8;
const MAX_TRAIL_POINTS = 28;

interface ActorDebugSlot {
  group: THREE.Group;
  trailLine: THREE.Line;
  trailPositions: Float32Array;
  leftFootRing: THREE.Mesh;
  rightFootRing: THREE.Mesh;
  leftFootMat: THREE.MeshBasicMaterial;
  rightFootMat: THREE.MeshBasicMaterial;
  leftIkPin: THREE.Mesh;
  leftIkLine: THREE.Line;
  leftIkPositions: Float32Array;
  rightIkPin: THREE.Mesh;
  rightIkLine: THREE.Line;
  rightIkPositions: Float32Array;
  lookAtLine: THREE.Line;
  lookAtPositions: Float32Array;
  lookAtPin: THREE.Mesh;
}

/**
 * Live 3D Viewport Motion & IK Visualizer for Director Mode.
 * Pre-allocates zero-GC Three.js geometry/materials for up to 8 actors:
 *  - Emerald ground motion trail spline
 *  - Grounded foot contact rings (emerald = planted, dim slate = airborne)
 *  - Left Hand IK (cyan) & Right Hand IK (amber) diamond pins + reach guides
 *  - Head Look-At sightline ray (violet) + target pin
 * Always auto-hidden when Director Mode is off or during MP4 video export.
 */
export class MotionDebugOverlay {
  public readonly group = new THREE.Group();
  private readonly slots: ActorDebugSlot[] = [];
  private readonly sharedGeoms: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];

  constructor() {
    this.group.name = 'MotionDebugOverlay';
    this.group.visible = false;
    this.group.renderOrder = 950;

    const footRingGeom = new THREE.RingGeometry(0.06, 0.095, 20);
    footRingGeom.rotateX(-Math.PI / 2);
    const ikPinGeom = new THREE.OctahedronGeometry(0.055, 0);
    const lookPinGeom = new THREE.SphereGeometry(0.042, 10, 8);
    this.sharedGeoms.push(footRingGeom, ikPinGeom, lookPinGeom);

    const trailMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.78,
      depthTest: false,
    });
    const leftIkMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      wireframe: true,
    });
    const leftIkLineMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    const rightIkMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      wireframe: true,
    });
    const rightIkLineMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    });
    const lookLineMat = new THREE.LineBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.75,
      depthTest: false,
    });
    const lookPinMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
      wireframe: true,
    });
    this.sharedMats.push(
      trailMat,
      leftIkMat,
      leftIkLineMat,
      rightIkMat,
      rightIkLineMat,
      lookLineMat,
      lookPinMat,
    );

    for (let i = 0; i < MAX_ACTORS; i++) {
      const slotGroup = new THREE.Group();
      slotGroup.visible = false;

      // Ground motion trail
      const trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
      const trailGeom = new THREE.BufferGeometry();
      trailGeom.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
      trailGeom.setDrawRange(0, 0);
      this.sharedGeoms.push(trailGeom);
      const trailLine = new THREE.Line(trailGeom, trailMat);
      trailLine.frustumCulled = false;
      trailLine.renderOrder = 951;
      slotGroup.add(trailLine);

      // Left / Right foot contact rings
      const leftFootMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      const rightFootMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      this.sharedMats.push(leftFootMat, rightFootMat);
      const leftFootRing = new THREE.Mesh(footRingGeom, leftFootMat);
      const rightFootRing = new THREE.Mesh(footRingGeom, rightFootMat);
      leftFootRing.renderOrder = 952;
      rightFootRing.renderOrder = 952;
      slotGroup.add(leftFootRing, rightFootRing);

      // Left Hand IK pin + reach line (elbow -> hand -> target)
      const leftIkPin = new THREE.Mesh(ikPinGeom, leftIkMat);
      leftIkPin.visible = false;
      leftIkPin.renderOrder = 955;
      const leftIkPositions = new Float32Array(3 * 3);
      const leftIkGeom = new THREE.BufferGeometry();
      leftIkGeom.setAttribute('position', new THREE.BufferAttribute(leftIkPositions, 3));
      this.sharedGeoms.push(leftIkGeom);
      const leftIkLine = new THREE.Line(leftIkGeom, leftIkLineMat);
      leftIkLine.visible = false;
      leftIkLine.frustumCulled = false;
      leftIkLine.renderOrder = 954;
      slotGroup.add(leftIkPin, leftIkLine);

      // Right Hand IK pin + reach line
      const rightIkPin = new THREE.Mesh(ikPinGeom, rightIkMat);
      rightIkPin.visible = false;
      rightIkPin.renderOrder = 955;
      const rightIkPositions = new Float32Array(3 * 3);
      const rightIkGeom = new THREE.BufferGeometry();
      rightIkGeom.setAttribute('position', new THREE.BufferAttribute(rightIkPositions, 3));
      this.sharedGeoms.push(rightIkGeom);
      const rightIkLine = new THREE.Line(rightIkGeom, rightIkLineMat);
      rightIkLine.visible = false;
      rightIkLine.frustumCulled = false;
      rightIkLine.renderOrder = 954;
      slotGroup.add(rightIkPin, rightIkLine);

      // Head Look-At sightline ray + target sphere
      const lookAtPositions = new Float32Array(2 * 3);
      const lookAtGeom = new THREE.BufferGeometry();
      lookAtGeom.setAttribute('position', new THREE.BufferAttribute(lookAtPositions, 3));
      this.sharedGeoms.push(lookAtGeom);
      const lookAtLine = new THREE.Line(lookAtGeom, lookLineMat);
      lookAtLine.visible = false;
      lookAtLine.frustumCulled = false;
      lookAtLine.renderOrder = 953;
      const lookAtPin = new THREE.Mesh(lookPinGeom, lookPinMat);
      lookAtPin.visible = false;
      lookAtPin.renderOrder = 954;
      slotGroup.add(lookAtLine, lookAtPin);

      this.group.add(slotGroup);
      this.slots.push({
        group: slotGroup,
        trailLine,
        trailPositions,
        leftFootRing,
        rightFootRing,
        leftFootMat,
        rightFootMat,
        leftIkPin,
        leftIkLine,
        leftIkPositions,
        rightIkPin,
        rightIkLine,
        rightIkPositions,
        lookAtLine,
        lookAtPositions,
        lookAtPin,
      });
    }
  }

  public update(
    enabled: boolean,
    snapshots: readonly RigMotionDebugSnapshot[] | undefined,
    floorY = 0,
  ): void {
    if (!enabled || !snapshots || snapshots.length === 0) {
      this.group.visible = false;
      return;
    }

    this.group.visible = true;
    const count = Math.min(snapshots.length, this.slots.length);

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (i >= count) {
        slot.group.visible = false;
        continue;
      }

      const snap = snapshots[i];
      if (!snap.visible) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;

      // 1. Ground motion path trail
      const tpCount = Math.min(snap.trailPoints.length, MAX_TRAIL_POINTS);
      if (tpCount >= 2) {
        for (let p = 0; p < tpCount; p++) {
          const pt = snap.trailPoints[p];
          slot.trailPositions[p * 3] = pt.x;
          slot.trailPositions[p * 3 + 1] = Math.max(floorY + 0.018, pt.y);
          slot.trailPositions[p * 3 + 2] = pt.z;
        }
        slot.trailLine.geometry.setDrawRange(0, tpCount);
        (slot.trailLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        slot.trailLine.visible = true;
      } else {
        slot.trailLine.visible = false;
      }

      // 2. Foot contact rings (bright emerald when planted, dim slate when lifted)
      slot.leftFootRing.position.set(
        snap.leftFootWorld.x,
        Math.max(floorY + 0.015, snap.leftFootWorld.y * 0.15 + floorY * 0.85),
        snap.leftFootWorld.z,
      );
      slot.leftFootMat.color.setHex(snap.leftFootGrounded ? 0x10b981 : 0x64748b);
      slot.leftFootMat.opacity = snap.leftFootGrounded ? 0.92 : 0.35;
      slot.leftFootRing.scale.setScalar(snap.leftFootGrounded ? 1.08 : 0.78);

      slot.rightFootRing.position.set(
        snap.rightFootWorld.x,
        Math.max(floorY + 0.015, snap.rightFootWorld.y * 0.15 + floorY * 0.85),
        snap.rightFootWorld.z,
      );
      slot.rightFootMat.color.setHex(snap.rightFootGrounded ? 0x10b981 : 0x64748b);
      slot.rightFootMat.opacity = snap.rightFootGrounded ? 0.92 : 0.35;
      slot.rightFootRing.scale.setScalar(snap.rightFootGrounded ? 1.08 : 0.78);

      // 3. Left Hand IK visual
      if (snap.leftHandIKActive) {
        slot.leftIkPin.visible = true;
        slot.leftIkPin.position.copy(snap.leftHandTargetWorld);
        slot.leftIkPin.rotation.y += 0.04;
        slot.leftIkPositions[0] = snap.leftElbowWorld.x;
        slot.leftIkPositions[1] = snap.leftElbowWorld.y;
        slot.leftIkPositions[2] = snap.leftElbowWorld.z;
        slot.leftIkPositions[3] = snap.leftHandWorld.x;
        slot.leftIkPositions[4] = snap.leftHandWorld.y;
        slot.leftIkPositions[5] = snap.leftHandWorld.z;
        slot.leftIkPositions[6] = snap.leftHandTargetWorld.x;
        slot.leftIkPositions[7] = snap.leftHandTargetWorld.y;
        slot.leftIkPositions[8] = snap.leftHandTargetWorld.z;
        (slot.leftIkLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        slot.leftIkLine.visible = true;
      } else {
        slot.leftIkPin.visible = false;
        slot.leftIkLine.visible = false;
      }

      // 4. Right Hand IK visual
      if (snap.rightHandIKActive) {
        slot.rightIkPin.visible = true;
        slot.rightIkPin.position.copy(snap.rightHandTargetWorld);
        slot.rightIkPin.rotation.y -= 0.04;
        slot.rightIkPositions[0] = snap.rightElbowWorld.x;
        slot.rightIkPositions[1] = snap.rightElbowWorld.y;
        slot.rightIkPositions[2] = snap.rightElbowWorld.z;
        slot.rightIkPositions[3] = snap.rightHandWorld.x;
        slot.rightIkPositions[4] = snap.rightHandWorld.y;
        slot.rightIkPositions[5] = snap.rightHandWorld.z;
        slot.rightIkPositions[6] = snap.rightHandTargetWorld.x;
        slot.rightIkPositions[7] = snap.rightHandTargetWorld.y;
        slot.rightIkPositions[8] = snap.rightHandTargetWorld.z;
        (slot.rightIkLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        slot.rightIkLine.visible = true;
      } else {
        slot.rightIkPin.visible = false;
        slot.rightIkLine.visible = false;
      }

      // 5. Head Look-At ray
      if (snap.headLookAtActive) {
        slot.lookAtLine.visible = true;
        slot.lookAtPin.visible = true;
        slot.lookAtPin.position.copy(snap.headLookAtTargetWorld);
        slot.lookAtPositions[0] = snap.headWorld.x;
        slot.lookAtPositions[1] = snap.headWorld.y;
        slot.lookAtPositions[2] = snap.headWorld.z;
        slot.lookAtPositions[3] = snap.headLookAtTargetWorld.x;
        slot.lookAtPositions[4] = snap.headLookAtTargetWorld.y;
        slot.lookAtPositions[5] = snap.headLookAtTargetWorld.z;
        (slot.lookAtLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      } else {
        slot.lookAtLine.visible = false;
        slot.lookAtPin.visible = false;
      }
    }
  }

  public dispose(): void {
    this.sharedGeoms.forEach((g) => g.dispose());
    this.sharedMats.forEach((m) => m.dispose());
  }
}
