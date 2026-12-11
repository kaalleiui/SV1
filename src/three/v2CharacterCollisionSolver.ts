import * as THREE from 'three';
import type { Stickman3DRig } from './stickman3DRig';
import { type FloorSurfaceZone, resolveFloorYAt } from './collisionMath';

export interface V2CharacterSolverAgent {
  id: string;
  group: THREE.Object3D;
  v2Rig: Stickman3DRig;
  /** Horizontal torso collision radius in meters (e.g. 0.24 slim, 0.36 broad). */
  bodyRadius: number;
  /** Optional floor zone ID override (e.g. 'ring_canvas' vs 'ringside_floor'). */
  floorZoneId?: string;
  /** Explicit ground Y override (takes precedence over floorZones). */
  floorY?: number;
  /** When true, character is locked as an immovable statue (e.g. Time-Freeze active). */
  frozen?: boolean;
  /** When true, skips innerArenaBounds clamping (e.g. ringside spectators outside the ropes). */
  outsideArena?: boolean;
  /** When true, skips standard foot-sole floor clamping (e.g. prone/faceplant pose using full minY guard). */
  pronePose?: boolean;
  /** Optional agent IDs allowed to stand within close proximity (staged interactions like tying laces). */
  allowContactWith?: string[];
}

export interface V2SolverSolidBox {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  ignoreIds?: string[];
}

export interface V2SolverEnvironment {
  defaultFloorY?: number;
  floorZones?: FloorSurfaceZone[];
  /** Optional horizontal containment perimeter (e.g. inside boxing ring ropes). */
  innerArenaBounds?: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  /** Solid architectural obstacles / furniture / props that agents cannot pass through. */
  solidBoxes?: V2SolverSolidBox[];
}

const _headPos = new THREE.Vector3();
const _chestPos = new THREE.Vector3();
const _lFoot = new THREE.Vector3();
const _rFoot = new THREE.Vector3();

function isWorldVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Runtime Collision Solver for V2 Stickman3DRig characters.
 *
 * Enforces:
 * 1. Multi-zone floor/platform elevation clamping (zero sinking soles or prone torsos).
 * 2. Solid world obstacle push-out and optional arena perimeter containment.
 * 3. Freeze-aware pairwise character separation with intentional-contact exemptions.
 */
export function solveV2CharacterCollisions(
  agents: V2CharacterSolverAgent[],
  env: V2SolverEnvironment,
): void {
  const defaultFloorY = env.defaultFloorY ?? 0;
  const zones = env.floorZones;
  const solidBoxes = env.solidBoxes;
  const bounds = env.innerArenaBounds;

  const active: V2CharacterSolverAgent[] = [];
  for (let i = 0; i < agents.length; i++) {
    const a = agents[i];
    if (isWorldVisible(a.group) && a.v2Rig.root.visible) {
      active.push(a);
    }
  }
  if (active.length === 0) return;

  // 1. Pairwise Character-to-Character Horizontal Separation (2 relaxed iterations)
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (a.frozen && b.frozen) continue;

        // Skip characters on completely different vertical levels (> 0.9m apart)
        if (Math.abs(a.group.position.y - b.group.position.y) > 0.9) continue;

        const isIntentionalPair =
          Boolean(a.allowContactWith?.includes(b.id)) ||
          Boolean(b.allowContactWith?.includes(a.id));

        const minSep = isIntentionalPair
          ? Math.max(0.22, (a.bodyRadius + b.bodyRadius) * 0.44)
          : a.bodyRadius + b.bodyRadius;

        let dx = a.group.position.x - b.group.position.x;
        let dz = a.group.position.z - b.group.position.z;
        const distSq = dx * dx + dz * dz;

        if (distSq >= minSep * minSep) continue;

        let dist = Math.sqrt(distSq);
        if (dist < 1e-4) {
          dx = 1;
          dz = 0;
          dist = 1;
        }
        const push = minSep - dist;
        const nx = dx / dist;
        const nz = dz / dist;

        if (a.frozen && !b.frozen) {
          // Time-Freeze Immunity: frozen actor stays locked; active actor deflects 100%
          b.group.position.x -= nx * push;
          b.group.position.z -= nz * push;
        } else if (b.frozen && !a.frozen) {
          a.group.position.x += nx * push;
          a.group.position.z += nz * push;
        } else {
          a.group.position.x += nx * push * 0.5;
          a.group.position.z += nz * push * 0.5;
          b.group.position.x -= nx * push * 0.5;
          b.group.position.z -= nz * push * 0.5;
        }
      }
    }

    // 2. Solid World Obstacle Push-Out & Arena Perimeter Containment
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (a.frozen) continue;

      if (bounds && !a.outsideArena) {
        const pad = a.bodyRadius * 0.85;
        if (a.group.position.x < bounds.minX + pad) a.group.position.x = bounds.minX + pad;
        if (a.group.position.x > bounds.maxX - pad) a.group.position.x = bounds.maxX - pad;
        if (a.group.position.z < bounds.minZ + pad) a.group.position.z = bounds.minZ + pad;
        if (a.group.position.z > bounds.maxZ - pad) a.group.position.z = bounds.maxZ - pad;
      }

      if (solidBoxes && solidBoxes.length > 0) {
        const charBaseY = a.group.position.y;
        const charTopY = charBaseY + 1.85;
        const r = a.bodyRadius * 0.92;

        for (let bi = 0; bi < solidBoxes.length; bi++) {
          const box = solidBoxes[bi];
          if (box.ignoreIds?.includes(a.id)) continue;
          if (charTopY < box.minY || charBaseY > box.maxY) continue;

          const cx = THREE.MathUtils.clamp(a.group.position.x, box.minX, box.maxX);
          const cz = THREE.MathUtils.clamp(a.group.position.z, box.minZ, box.maxZ);
          const dx = a.group.position.x - cx;
          const dz = a.group.position.z - cz;
          const dSq = dx * dx + dz * dz;

          if (dSq < r * r) {
            if (dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              const push = r - d;
              a.group.position.x += (dx / d) * push;
              a.group.position.z += (dz / d) * push;
            } else {
              // Center is inside solid box XZ footprint: push out along nearest edge
              const penLeft = Math.abs(a.group.position.x - box.minX);
              const penRight = Math.abs(box.maxX - a.group.position.x);
              const penBack = Math.abs(a.group.position.z - box.minZ);
              const penFront = Math.abs(box.maxZ - a.group.position.z);
              const minPen = Math.min(penLeft, penRight, penBack, penFront);
              if (minPen === penLeft) a.group.position.x = box.minX - r;
              else if (minPen === penRight) a.group.position.x = box.maxX + r;
              else if (minPen === penBack) a.group.position.z = box.minZ - r;
              else a.group.position.z = box.maxZ + r;
            }
          }
        }
      }
    }
  }

  // 3. Multi-Zone Floor Clamping (exact foot-sole or prone body guard)
  for (let i = 0; i < active.length; i++) {
    const a = active[i];
    a.group.updateMatrixWorld(true);

    const targetFloorY =
      a.floorY !== undefined
        ? a.floorY
        : resolveFloorYAt(
            a.group.position.x,
            a.group.position.z,
            zones,
            defaultFloorY,
            a.floorZoneId,
          );

    if (a.pronePose) {
      // Prone / KO faceplant pose: prevent head, chest, and feet from sinking below floor
      a.v2Rig.getHeadWorldPosition(_headPos);
      a.v2Rig.getChestWorldPosition(_chestPos);
      a.v2Rig.getFootWorldPositions(_lFoot, _rFoot);
      const lowestBodyY = Math.min(
        _headPos.y - 0.17,
        _chestPos.y - 0.14,
        _lFoot.y - 0.06,
        _rFoot.y - 0.06,
      );
      if (lowestBodyY < targetFloorY - 0.004) {
        a.group.position.y += targetFloorY - lowestBodyY;
        a.group.updateMatrixWorld(true);
      }
    } else {
      const soleY = a.v2Rig.getFootSoleBottomY();
      if (soleY < targetFloorY - 0.004) {
        a.group.position.y += targetFloorY - soleY;
        a.group.updateMatrixWorld(true);
      }
    }
  }
}
