import * as THREE from 'three';
import {
  buildObbFromMesh,
  type CapsuleVolume,
  createObbVolume,
  type FloorSurfaceZone,
  intersectRayCapsule,
  intersectRayObb,
  type ObbVolume,
  resolveFloorYAt,
  testCapsuleVsCapsule,
  testCapsuleVsObb,
  testObbVsObb,
} from './collisionMath';

export type ClippingColliderKind = 'character' | 'equipment' | 'prop' | 'wall' | 'architecture';

export interface ClippingCollider {
  id: string;
  label: string;
  kind: ClippingColliderKind;
  object: THREE.Object3D;
  /** Optional editable object id so clicking an issue in the Director Panel can select it. */
  editableId?: string;
  /** Optional custom floor plane height for this collider (defaults to resolved zone or world floorY = 0). */
  floorY?: number;
  /** Optional multi-zone floor ID override (e.g. 'ring_canvas' vs 'ringside_floor'). */
  floorZoneId?: string;
  /** Whether to test floor penetration for this collider (defaults true for character/prop/equipment, false for wall/architecture). */
  checkFloor?: boolean;
  /** Whether this collider can occlude the camera line-of-sight (defaults true except thin props explicitly marked false). */
  blocksCamera?: boolean;
  /** When true, narrow-phase checks individual solid child OBBs (ideal for hollow/multi-part gear). */
  useSubMeshes?: boolean;
  /** Optional collider IDs intentionally paired with this collider (e.g. a runner assigned to a treadmill). */
  ignoreIds?: string[];
}

export interface ClippingIssue {
  id: string;
  kind: 'floor' | 'overlap';
  label: string;
  detail: string;
  depthCm: number;
  editableId?: string;
  colliderIdA?: string;
  colliderIdB?: string;
  contactPoint?: [number, number, number];
  boxMin?: [number, number, number];
  boxMax?: [number, number, number];
}

export interface CameraOcclusionResult {
  occluded: boolean;
  cameraInsideSolid: boolean;
  blockingColliderId?: string;
  blockingLabel?: string;
  blockingEditableId?: string;
  hitPoint?: [number, number, number];
  rayStart: [number, number, number];
  rayEnd: [number, number, number];
  hitFraction: number;
  minSolidClearanceM: number;
}

export interface QaInspectOverlayPayload {
  kind: 'overlap' | 'floor' | 'occlusion' | 'framing';
  focusPoint: [number, number, number];
  boxMin?: [number, number, number];
  boxMax?: [number, number, number];
  rayStart?: [number, number, number];
  rayHit?: [number, number, number];
  rayEnd?: [number, number, number];
}

export interface ColliderCoverageSummary {
  total: number;
  characters: number;
  props: number;
  equipment: number;
  architecture: number;
  floorZones: number;
}

interface V2RigLike {
  root: THREE.Object3D;
  extractAnatomicalCapsules: (pool: CapsuleVolume[]) => number;
  getFootSoleBottomY: () => number;
}

const MAX_HIGHLIGHT_BOXES = 28;
const FLOOR_PENETRATION_EPS = 0.015; // 1.5 cm below floor triggers highlight (matches QA warn threshold)
const OVERLAP_MIN_DEPTH = 0.025; // 2.5 cm true SAT/capsule penetration depth triggers highlight
const MIN_DISPLAY_SIZE = 0.08;

function isNonSolidMaterial(mat: THREE.Material | THREE.Material[]): boolean {
  if (Array.isArray(mat)) {
    return mat.every((m) => isNonSolidMaterial(m));
  }
  if (mat.side === THREE.BackSide) return true;
  if (mat.blending === THREE.AdditiveBlending) return true;
  if (mat.transparent && mat.depthWrite === false) return true;
  if (mat.opacity <= 0.08) return true;
  return false;
}

function hasNonSolidAncestor(obj: THREE.Object3D, stopAt?: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const ud = cur.userData;
    if (
      ud &&
      (ud.isNonSolid ||
        ud.isHair ||
        ud.isCloth ||
        ud.isVfx ||
        ud.isOutline ||
        ud.isContactShadow)
    ) {
      return true;
    }
    if (cur === stopAt) break;
    cur = cur.parent;
  }
  return false;
}

export function isIgnorableCollisionMesh(mesh: THREE.Mesh, rootStop?: THREE.Object3D): boolean {
  if (!mesh.visible) return true;
  if (hasNonSolidAncestor(mesh, rootStop)) return true;
  if (isNonSolidMaterial(mesh.material)) return true;
  // Flat contact shadow discs placed right on the floor
  if (mesh.geometry?.type === 'CircleGeometry') return true;
  return false;
}

function isObjectWorldVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function isAncestorOrSelf(a: THREE.Object3D, b: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = b;
  while (cur) {
    if (cur === a) return true;
    cur = cur.parent;
  }
  cur = a;
  while (cur) {
    if (cur === b) return true;
    cur = cur.parent;
  }
  return false;
}

function resolveV2Rig(obj: THREE.Object3D): V2RigLike | null {
  const direct = obj.userData?.v2RigRef as V2RigLike | undefined;
  if (direct && typeof direct.extractAnatomicalCapsules === 'function' && direct.root.visible) {
    return direct;
  }
  return null;
}

export function summarizeColliderCoverage(
  colliders: ClippingCollider[] | undefined,
  floorZones: FloorSurfaceZone[] | undefined,
): ColliderCoverageSummary {
  const list = colliders ?? [];
  let characters = 0;
  let props = 0;
  let equipment = 0;
  let architecture = 0;
  for (let i = 0; i < list.length; i++) {
    const k = list[i].kind;
    if (k === 'character') characters += 1;
    else if (k === 'prop') props += 1;
    else if (k === 'equipment') equipment += 1;
    else architecture += 1;
  }
  return {
    total: list.length,
    characters,
    props,
    equipment,
    architecture,
    floorZones: floorZones?.length ?? 0,
  };
}

interface ActiveColliderEntry {
  collider: ClippingCollider;
  broadBox: THREE.Box3;
  v2Rig: V2RigLike | null;
  capsules: CapsuleVolume[];
  capsuleCount: number;
  obbs: ObbVolume[];
  obbCount: number;
}

interface HighlightBoxSlot {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  edgeLines: THREE.LineSegments;
}

export class ClippingDebugOverlay {
  public readonly group: THREE.Group;

  private readonly unitBoxGeo: THREE.BoxGeometry;
  private readonly unitEdgesGeo: THREE.EdgesGeometry;
  private readonly markerSphereGeo: THREE.SphereGeometry;

  // Color-coded semantic materials (Crimson overlap, Amber floor, Emerald focus, Cyan ray, Orange hit)
  private readonly overlapFillMat: THREE.MeshBasicMaterial;
  private readonly overlapEdgeMat: THREE.LineBasicMaterial;
  private readonly floorFillMat: THREE.MeshBasicMaterial;
  private readonly floorEdgeMat: THREE.LineBasicMaterial;
  private readonly focusFillMat: THREE.MeshBasicMaterial;
  private readonly focusEdgeMat: THREE.LineBasicMaterial;
  private readonly rayHitMat: THREE.MeshBasicMaterial;
  private readonly rayLineMat: THREE.LineBasicMaterial;
  private readonly rayAfterMat: THREE.LineBasicMaterial;

  private readonly slots: HighlightBoxSlot[] = [];

  // Dedicated inspection overlay elements (shown when clicking a QA issue in 3D)
  private readonly inspectGroup: THREE.Group;
  private readonly inspectBoxGroup: THREE.Group;
  private readonly inspectFillMesh: THREE.Mesh;
  private readonly inspectEdgeLines: THREE.LineSegments;
  private readonly inspectMarkerMesh: THREE.Mesh;
  private readonly inspectRayLineGeo: THREE.BufferGeometry;
  private readonly inspectRayLine: THREE.Line;
  private readonly inspectRayAfterGeo: THREE.BufferGeometry;
  private readonly inspectRayAfter: THREE.Line;
  private inspectedPayload: QaInspectOverlayPayload | null = null;

  // Pre-allocated scratch structures for zero per-frame GC allocations
  private readonly entriesPool: ActiveColliderEntry[] = [];
  private readonly obbPool: ObbVolume[] = [];
  private obbCursor = 0;

  private readonly _normal = new THREE.Vector3();
  private readonly _contact = new THREE.Vector3();
  private readonly _interBox = new THREE.Box3();
  private readonly _pairUnionBox = new THREE.Box3();
  private readonly _floorSlabBox = new THREE.Box3();
  private readonly _size = new THREE.Vector3();
  private readonly _center = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _rayOrigin = new THREE.Vector3();
  private readonly _rayTarget = new THREE.Vector3();
  private readonly _hitPos = new THREE.Vector3();

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'ClippingDebugOverlay';
    this.group.userData.isNonSolid = true;
    this.group.visible = false;

    this.unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.unitEdgesGeo = new THREE.EdgesGeometry(this.unitBoxGeo);
    this.markerSphereGeo = new THREE.SphereGeometry(0.065, 14, 12);

    this.overlapFillMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.overlapEdgeMat = new THREE.LineBasicMaterial({
      color: 0xf87171,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
    });

    this.floorFillMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.floorEdgeMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
    });

    this.focusFillMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.focusEdgeMat = new THREE.LineBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });

    this.rayHitMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.rayLineMat = new THREE.LineBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.96,
      depthTest: false,
    });
    this.rayAfterMat = new THREE.LineBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.55,
      depthTest: false,
    });

    for (let i = 0; i < MAX_HIGHLIGHT_BOXES; i++) {
      const slotGroup = new THREE.Group();
      slotGroup.visible = false;

      const fillMesh = new THREE.Mesh(this.unitBoxGeo, this.overlapFillMat);
      fillMesh.renderOrder = 900;
      fillMesh.frustumCulled = false;

      const edgeLines = new THREE.LineSegments(this.unitEdgesGeo, this.overlapEdgeMat);
      edgeLines.renderOrder = 901;
      edgeLines.frustumCulled = false;

      slotGroup.add(fillMesh, edgeLines);
      this.group.add(slotGroup);
      this.slots.push({ group: slotGroup, fillMesh, edgeLines });
    }

    // Dedicated QA Click-to-Inspect Overlay group
    this.inspectGroup = new THREE.Group();
    this.inspectGroup.visible = false;

    this.inspectBoxGroup = new THREE.Group();
    this.inspectFillMesh = new THREE.Mesh(this.unitBoxGeo, this.focusFillMat);
    this.inspectFillMesh.renderOrder = 910;
    this.inspectFillMesh.frustumCulled = false;
    this.inspectEdgeLines = new THREE.LineSegments(this.unitEdgesGeo, this.focusEdgeMat);
    this.inspectEdgeLines.renderOrder = 911;
    this.inspectEdgeLines.frustumCulled = false;
    this.inspectBoxGroup.add(this.inspectFillMesh, this.inspectEdgeLines);

    this.inspectMarkerMesh = new THREE.Mesh(this.markerSphereGeo, this.rayHitMat);
    this.inspectMarkerMesh.renderOrder = 915;
    this.inspectMarkerMesh.frustumCulled = false;

    this.inspectRayLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    this.inspectRayLine = new THREE.Line(this.inspectRayLineGeo, this.rayLineMat);
    this.inspectRayLine.renderOrder = 912;
    this.inspectRayLine.frustumCulled = false;

    this.inspectRayAfterGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0, 1),
    ]);
    this.inspectRayAfter = new THREE.Line(this.inspectRayAfterGeo, this.rayAfterMat);
    this.inspectRayAfter.renderOrder = 912;
    this.inspectRayAfter.frustumCulled = false;

    this.inspectGroup.add(
      this.inspectBoxGroup,
      this.inspectMarkerMesh,
      this.inspectRayLine,
      this.inspectRayAfter,
    );
    this.group.add(this.inspectGroup);
  }

  private allocObb(): ObbVolume {
    let obb = this.obbPool[this.obbCursor];
    if (!obb) {
      obb = createObbVolume();
      this.obbPool[this.obbCursor] = obb;
    }
    this.obbCursor += 1;
    return obb;
  }

  private collectSolidObbs(
    root: THREE.Object3D,
    broadOut: THREE.Box3,
    obbList: ObbVolume[],
  ): number {
    broadOut.makeEmpty();
    let count = 0;

    const visit = (node: THREE.Object3D) => {
      if (!node.visible) return;
      if (hasNonSolidAncestor(node, node)) return;
      if (node instanceof THREE.Mesh && !isIgnorableCollisionMesh(node, root)) {
        const obb = this.allocObb();
        if (buildObbFromMesh(node, obb)) {
          broadOut.union(obb.aabb);
          obbList[count] = obb;
          count += 1;
        } else {
          // Reclaim unused scratch OBB slot
          this.obbCursor -= 1;
        }
      }
      const children = node.children;
      for (let i = 0; i < children.length; i++) {
        visit(children[i]);
      }
    };

    root.updateWorldMatrix(true, true);
    visit(root);
    return count;
  }

  private buildActiveEntries(colliders: ClippingCollider[]): number {
    this.obbCursor = 0;
    let activeCount = 0;

    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (!isObjectWorldVisible(c.object)) continue;

      let entry = this.entriesPool[activeCount];
      if (!entry) {
        entry = {
          collider: c,
          broadBox: new THREE.Box3(),
          v2Rig: null,
          capsules: [],
          capsuleCount: 0,
          obbs: [],
          obbCount: 0,
        };
        this.entriesPool[activeCount] = entry;
      } else {
        entry.collider = c;
      }

      const v2 = c.kind === 'character' ? resolveV2Rig(c.object) : null;
      entry.v2Rig = v2;
      entry.broadBox.makeEmpty();

      if (v2) {
        entry.capsuleCount = v2.extractAnatomicalCapsules(entry.capsules);
        entry.obbCount = 0;
        for (let k = 0; k < entry.capsuleCount; k++) {
          entry.broadBox.union(entry.capsules[k].aabb);
        }
      } else {
        entry.capsuleCount = 0;
        entry.obbCount = this.collectSolidObbs(c.object, entry.broadBox, entry.obbs);
      }

      if (!entry.broadBox.isEmpty()) {
        activeCount += 1;
      }
    }

    return activeCount;
  }

  private placeHighlightBox(slotIndex: number, box: THREE.Box3, style: 'overlap' | 'floor'): void {
    if (slotIndex >= this.slots.length) return;
    box.getCenter(this._center);
    box.getSize(this._size);

    const sx = Math.max(MIN_DISPLAY_SIZE, this._size.x);
    const sy = Math.max(MIN_DISPLAY_SIZE, this._size.y);
    const sz = Math.max(MIN_DISPLAY_SIZE, this._size.z);

    const slot = this.slots[slotIndex];
    slot.fillMesh.material = style === 'floor' ? this.floorFillMat : this.overlapFillMat;
    slot.edgeLines.material = style === 'floor' ? this.floorEdgeMat : this.overlapEdgeMat;
    slot.group.position.copy(this._center);
    slot.group.scale.set(sx, sy, sz);
    slot.group.visible = true;
  }

  private hideUnusedSlots(usedCount: number): void {
    for (let i = usedCount; i < this.slots.length; i++) {
      this.slots[i].group.visible = false;
    }
  }

  /**
   * Pins or clears a specific QA diagnostic finding for Click-to-Inspect 3D visualization.
   */
  public setInspectedPayload(payload: QaInspectOverlayPayload | null): void {
    this.inspectedPayload = payload;
    this.syncInspectVisuals();
  }

  private syncInspectVisuals(): void {
    const p = this.inspectedPayload;
    if (!p) {
      this.inspectGroup.visible = false;
      return;
    }
    this.inspectGroup.visible = true;
    this.inspectBoxGroup.visible = false;
    this.inspectMarkerMesh.visible = false;
    this.inspectRayLine.visible = false;
    this.inspectRayAfter.visible = false;

    if (p.kind === 'occlusion' && p.rayStart && p.rayEnd) {
      const hit = p.rayHit ?? p.focusPoint;
      const posAttr1 = this.inspectRayLineGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr1.setXYZ(0, p.rayStart[0], p.rayStart[1], p.rayStart[2]);
      posAttr1.setXYZ(1, hit[0], hit[1], hit[2]);
      posAttr1.needsUpdate = true;
      this.inspectRayLine.visible = true;

      const posAttr2 = this.inspectRayAfterGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr2.setXYZ(0, hit[0], hit[1], hit[2]);
      posAttr2.setXYZ(1, p.rayEnd[0], p.rayEnd[1], p.rayEnd[2]);
      posAttr2.needsUpdate = true;
      this.inspectRayAfter.visible = true;

      this.inspectMarkerMesh.position.set(hit[0], hit[1], hit[2]);
      this.inspectMarkerMesh.scale.setScalar(1.25);
      this.inspectMarkerMesh.visible = true;
      return;
    }

    if (p.boxMin && p.boxMax) {
      this._interBox.min.set(p.boxMin[0], p.boxMin[1], p.boxMin[2]);
      this._interBox.max.set(p.boxMax[0], p.boxMax[1], p.boxMax[2]);
      this._interBox.getCenter(this._center);
      this._interBox.getSize(this._size);
      this.inspectBoxGroup.position.copy(this._center);
      this.inspectBoxGroup.scale.set(
        Math.max(MIN_DISPLAY_SIZE, this._size.x),
        Math.max(MIN_DISPLAY_SIZE, this._size.y),
        Math.max(MIN_DISPLAY_SIZE, this._size.z),
      );
      if (p.kind === 'floor') {
        this.inspectFillMesh.material = this.floorFillMat;
        this.inspectEdgeLines.material = this.floorEdgeMat;
      } else if (p.kind === 'framing') {
        this.inspectFillMesh.material = this.focusFillMat;
        this.inspectEdgeLines.material = this.focusEdgeMat;
      } else {
        this.inspectFillMesh.material = this.overlapFillMat;
        this.inspectEdgeLines.material = this.overlapEdgeMat;
      }
      this.inspectBoxGroup.visible = true;
    }

    this.inspectMarkerMesh.position.set(p.focusPoint[0], p.focusPoint[1], p.focusPoint[2]);
    this.inspectMarkerMesh.scale.setScalar(0.95);
    this.inspectMarkerMesh.visible = true;
  }

  /**
   * Tests narrow-phase solid collision (anatomical capsules + SAT OBBs) and multi-zone floor penetration.
   * Zero per-frame allocations in steady state.
   */
  public update(
    enabled: boolean,
    colliders: ClippingCollider[] | undefined,
    defaultFloorY = 0,
    floorZones?: FloorSurfaceZone[],
  ): ClippingIssue[] {
    const hasInspect = this.inspectedPayload !== null;
    if (!enabled) {
      this.hideUnusedSlots(0);
      this.syncInspectVisuals();
      this.group.visible = hasInspect;
      return [];
    }
    if (!colliders || colliders.length === 0) {
      this.hideUnusedSlots(0);
      this.syncInspectVisuals();
      this.group.visible = hasInspect;
      return [];
    }

    this.group.visible = true;
    this.syncInspectVisuals();
    const activeCount = this.buildActiveEntries(colliders);
    const issues: ClippingIssue[] = [];
    let slotUsed = 0;

    // 1. Multi-Zone Floor Penetration Detection
    for (let i = 0; i < activeCount; i++) {
      const entry = this.entriesPool[i];
      const c = entry.collider;
      const shouldCheckFloor =
        c.checkFloor ?? (c.kind !== 'wall' && c.kind !== 'architecture');
      if (!shouldCheckFloor) continue;

      entry.broadBox.getCenter(this._center);
      const baseFloor = c.floorY ?? defaultFloorY;
      const floorY =
        c.floorY !== undefined
          ? c.floorY
          : resolveFloorYAt(this._center.x, this._center.z, floorZones, baseFloor, c.floorZoneId);

      // For V2 character rigs, measure exact foot sole Y (prevents wide boot/skirt AABB noise)
      const lowestY = entry.v2Rig ? entry.v2Rig.getFootSoleBottomY() : entry.broadBox.min.y;
      const pen = floorY - lowestY;

      if (pen > FLOOR_PENETRATION_EPS) {
        this._floorSlabBox.makeEmpty();
        if (entry.v2Rig) {
          // Highlight tightly around the ankles/lower legs
          const footHalf = 0.22;
          this._floorSlabBox.min.set(this._center.x - footHalf, lowestY, this._center.z - footHalf);
          this._floorSlabBox.max.set(this._center.x + footHalf, floorY + 0.025, this._center.z + footHalf);
        } else {
          for (let s = 0; s < entry.obbCount; s++) {
            const sb = entry.obbs[s].aabb;
            if (sb.min.y < floorY - FLOOR_PENETRATION_EPS) {
              this._interBox.min.set(sb.min.x, sb.min.y, sb.min.z);
              this._interBox.max.set(sb.max.x, Math.min(sb.max.y, floorY + 0.02), sb.max.z);
              this._floorSlabBox.union(this._interBox);
            }
          }
          if (this._floorSlabBox.isEmpty()) {
            this._floorSlabBox.min.set(entry.broadBox.min.x, lowestY, entry.broadBox.min.z);
            this._floorSlabBox.max.set(entry.broadBox.max.x, floorY + 0.02, entry.broadBox.max.z);
          }
        }

        if (slotUsed < MAX_HIGHLIGHT_BOXES) {
          this.placeHighlightBox(slotUsed, this._floorSlabBox, 'floor');
          slotUsed += 1;
        }

        this._floorSlabBox.getCenter(this._contact);
        const depthCm = Math.round(pen * 1000) / 10;
        issues.push({
          id: `floor:${c.id}`,
          kind: 'floor',
          label: `${c.label} -> Floor`,
          detail: `${depthCm.toFixed(1)} cm below floor`,
          depthCm,
          editableId: c.editableId,
          colliderIdA: c.id,
          contactPoint: [this._contact.x, floorY, this._contact.z],
          boxMin: [this._floorSlabBox.min.x, this._floorSlabBox.min.y, this._floorSlabBox.min.z],
          boxMax: [this._floorSlabBox.max.x, this._floorSlabBox.max.y, this._floorSlabBox.max.z],
        });
      }
    }

    // 2. Pairwise Narrow-Phase Solid Intersection Detection (Capsule/Capsule, Capsule/OBB, OBB/OBB)
    for (let i = 0; i < activeCount; i++) {
      const a = this.entriesPool[i];
      for (let j = i + 1; j < activeCount; j++) {
        const b = this.entriesPool[j];

        // Skip static architecture/equipment pairs against each other
        const aStatic = a.collider.kind === 'equipment' || a.collider.kind === 'wall' || a.collider.kind === 'architecture';
        const bStatic = b.collider.kind === 'equipment' || b.collider.kind === 'wall' || b.collider.kind === 'architecture';
        if (aStatic && bStatic) continue;
        if (a.collider.kind === 'prop' && b.collider.kind === 'prop') continue;

        if (
          a.collider.ignoreIds?.includes(b.collider.id) ||
          b.collider.ignoreIds?.includes(a.collider.id)
        ) {
          continue;
        }

        if (isAncestorOrSelf(a.collider.object, b.collider.object)) continue;

        // Fast broad-phase rejection
        if (!a.broadBox.intersectsBox(b.broadBox)) continue;

        this._pairUnionBox.makeEmpty();
        let maxPen = 0;
        let bestContactX = 0;
        let bestContactY = 0;
        let bestContactZ = 0;
        let hitPartDetail = '';

        if (a.capsuleCount > 0 && b.capsuleCount > 0) {
          // Character (Capsule) vs Character (Capsule)
          for (let ai = 0; ai < a.capsuleCount; ai++) {
            const capA = a.capsules[ai];
            if (!capA.aabb.intersectsBox(b.broadBox)) continue;
            for (let bi = 0; bi < b.capsuleCount; bi++) {
              const capB = b.capsules[bi];
              const pen = testCapsuleVsCapsule(capA, capB, this._normal, this._contact);
              if (pen >= OVERLAP_MIN_DEPTH) {
                this._interBox.copy(capA.aabb).intersect(capB.aabb);
                this._pairUnionBox.union(this._interBox);
                if (pen > maxPen) {
                  maxPen = pen;
                  bestContactX = this._contact.x;
                  bestContactY = this._contact.y;
                  bestContactZ = this._contact.z;
                  hitPartDetail = `${capA.partName.replace(/_/g, ' ')} / ${capB.partName.replace(/_/g, ' ')}`;
                }
              }
            }
          }
        } else if (a.capsuleCount > 0 && b.obbCount > 0) {
          // Character (Capsule) vs Solid OBB
          for (let ai = 0; ai < a.capsuleCount; ai++) {
            const capA = a.capsules[ai];
            if (!capA.aabb.intersectsBox(b.broadBox)) continue;
            for (let bi = 0; bi < b.obbCount; bi++) {
              const obbB = b.obbs[bi];
              const pen = testCapsuleVsObb(capA, obbB, this._normal, this._contact);
              if (pen >= OVERLAP_MIN_DEPTH) {
                this._interBox.copy(capA.aabb).intersect(obbB.aabb);
                this._pairUnionBox.union(this._interBox);
                if (pen > maxPen) {
                  maxPen = pen;
                  bestContactX = this._contact.x;
                  bestContactY = this._contact.y;
                  bestContactZ = this._contact.z;
                  hitPartDetail = capA.partName.replace(/_/g, ' ');
                }
              }
            }
          }
        } else if (b.capsuleCount > 0 && a.obbCount > 0) {
          // Solid OBB vs Character (Capsule)
          for (let bi = 0; bi < b.capsuleCount; bi++) {
            const capB = b.capsules[bi];
            if (!capB.aabb.intersectsBox(a.broadBox)) continue;
            for (let ai = 0; ai < a.obbCount; ai++) {
              const obbA = a.obbs[ai];
              const pen = testCapsuleVsObb(capB, obbA, this._normal, this._contact);
              if (pen >= OVERLAP_MIN_DEPTH) {
                this._interBox.copy(capB.aabb).intersect(obbA.aabb);
                this._pairUnionBox.union(this._interBox);
                if (pen > maxPen) {
                  maxPen = pen;
                  bestContactX = this._contact.x;
                  bestContactY = this._contact.y;
                  bestContactZ = this._contact.z;
                  hitPartDetail = capB.partName.replace(/_/g, ' ');
                }
              }
            }
          }
        } else {
          // SAT OBB vs OBB (zero rotation bloat!)
          for (let ai = 0; ai < a.obbCount; ai++) {
            const obbA = a.obbs[ai];
            if (!obbA.aabb.intersectsBox(b.broadBox)) continue;
            for (let bi = 0; bi < b.obbCount; bi++) {
              const obbB = b.obbs[bi];
              const pen = testObbVsObb(obbA, obbB, this._normal, this._contact);
              if (pen >= OVERLAP_MIN_DEPTH) {
                this._interBox.copy(obbA.aabb).intersect(obbB.aabb);
                this._pairUnionBox.union(this._interBox);
                if (pen > maxPen) {
                  maxPen = pen;
                  bestContactX = this._contact.x;
                  bestContactY = this._contact.y;
                  bestContactZ = this._contact.z;
                }
              }
            }
          }
        }

        if (!this._pairUnionBox.isEmpty() && maxPen >= OVERLAP_MIN_DEPTH) {
          if (slotUsed < MAX_HIGHLIGHT_BOXES) {
            this.placeHighlightBox(slotUsed, this._pairUnionBox, 'overlap');
            slotUsed += 1;
          }

          const depthCm = Math.round(maxPen * 1000) / 10;
          const preferredEditable =
            a.collider.kind === 'character'
              ? a.collider.editableId ?? b.collider.editableId
              : b.collider.kind === 'character'
                ? b.collider.editableId ?? a.collider.editableId
                : a.collider.editableId ?? b.collider.editableId;

          issues.push({
            id: `overlap:${a.collider.id}:${b.collider.id}`,
            kind: 'overlap',
            label: `${a.collider.label} x ${b.collider.label}`,
            detail: hitPartDetail
              ? `${depthCm.toFixed(1)} cm (${hitPartDetail})`
              : `${depthCm.toFixed(1)} cm overlap`,
            depthCm,
            editableId: preferredEditable,
            colliderIdA: a.collider.id,
            colliderIdB: b.collider.id,
            contactPoint: [bestContactX, bestContactY, bestContactZ],
            boxMin: [this._pairUnionBox.min.x, this._pairUnionBox.min.y, this._pairUnionBox.min.z],
            boxMax: [this._pairUnionBox.max.x, this._pairUnionBox.max.y, this._pairUnionBox.max.z],
          });
        }
      }
    }

    this.hideUnusedSlots(slotUsed);
    return issues;
  }

  /**
   * Casts a fast analytical line-of-sight ray from cameraPos to targetPos against all solid
   * registered colliders (OBBs & character capsules), ignoring non-solid hair/cloth/VFX and exemptIds.
   */
  public evaluateCameraOcclusion(
    cameraPos: THREE.Vector3,
    targetPos: THREE.Vector3,
    colliders: ClippingCollider[] | undefined,
    exemptColliderIds?: Set<string>,
  ): CameraOcclusionResult {
    this._rayOrigin.copy(cameraPos);
    this._rayTarget.copy(targetPos);
    this._rayDir.subVectors(this._rayTarget, this._rayOrigin);
    const totalDist = this._rayDir.length();

    const baseResult: CameraOcclusionResult = {
      occluded: false,
      cameraInsideSolid: false,
      rayStart: [cameraPos.x, cameraPos.y, cameraPos.z],
      rayEnd: [targetPos.x, targetPos.y, targetPos.z],
      hitFraction: 1,
      minSolidClearanceM: totalDist,
    };

    if (!colliders || colliders.length === 0 || totalDist < 0.08) {
      return baseResult;
    }

    this._rayDir.divideScalar(totalDist);
    // Trim ray slightly before target surface so grazing the target itself does not self-occlude
    const maxRayDist = Math.max(0.05, totalDist - 0.18);
    const activeCount = this.buildActiveEntries(colliders);

    let bestFrac = 1;
    let bestEntry: ActiveColliderEntry | null = null;
    let minSolidClearance = totalDist;
    let insideSolid = false;

    for (let i = 0; i < activeCount; i++) {
      const entry = this.entriesPool[i];
      const c = entry.collider;
      if (c.blocksCamera === false) continue;
      if (exemptColliderIds?.has(c.id)) continue;

      // Check distance from camera to collider broadBox for camera-inside-solid detection
      const distToBroad = entry.broadBox.distanceToPoint(this._rayOrigin);
      if (distToBroad < minSolidClearance) {
        minSolidClearance = distToBroad;
      }

      if (entry.capsuleCount > 0) {
        for (let k = 0; k < entry.capsuleCount; k++) {
          const cap = entry.capsules[k];
          const frac = intersectRayCapsule(this._rayOrigin, this._rayDir, maxRayDist, cap);
          if (frac >= 0 && frac < bestFrac) {
            bestFrac = frac;
            bestEntry = entry;
            if (frac * maxRayDist < 0.12) insideSolid = true;
          }
        }
      } else {
        for (let k = 0; k < entry.obbCount; k++) {
          const obb = entry.obbs[k];
          const frac = intersectRayObb(this._rayOrigin, this._rayDir, maxRayDist, obb);
          if (frac >= 0 && frac < bestFrac) {
            bestFrac = frac;
            bestEntry = entry;
            if (frac * maxRayDist < 0.12) insideSolid = true;
          }
        }
      }
    }

    if (bestEntry) {
      const hitDist = bestFrac * maxRayDist;
      this._hitPos.copy(this._rayOrigin).addScaledVector(this._rayDir, hitDist);
      return {
        occluded: true,
        cameraInsideSolid: insideSolid,
        blockingColliderId: bestEntry.collider.id,
        blockingLabel: bestEntry.collider.label,
        blockingEditableId: bestEntry.collider.editableId,
        hitPoint: [this._hitPos.x, this._hitPos.y, this._hitPos.z],
        rayStart: [cameraPos.x, cameraPos.y, cameraPos.z],
        rayEnd: [targetPos.x, targetPos.y, targetPos.z],
        hitFraction: Math.round(bestFrac * 1000) / 1000,
        minSolidClearanceM: Math.round(minSolidClearance * 100) / 100,
      };
    }

    baseResult.minSolidClearanceM = Math.round(minSolidClearance * 100) / 100;
    return baseResult;
  }

  public dispose(): void {
    this.unitBoxGeo.dispose();
    this.unitEdgesGeo.dispose();
    this.markerSphereGeo.dispose();
    this.overlapFillMat.dispose();
    this.overlapEdgeMat.dispose();
    this.floorFillMat.dispose();
    this.floorEdgeMat.dispose();
    this.focusFillMat.dispose();
    this.focusEdgeMat.dispose();
    this.rayHitMat.dispose();
    this.rayLineMat.dispose();
    this.rayAfterMat.dispose();
    this.inspectRayLineGeo.dispose();
    this.inspectRayAfterGeo.dispose();
  }
}
