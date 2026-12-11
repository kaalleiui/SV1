import * as THREE from 'three';
import { addScreenSpaceOutline, createToonGradient } from './shaders';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import { SchoolCharacterRig } from './schoolCharacterRig';
import type { WorldHandles } from './worldBuilder';
import {
  CustomBlockItem,
  CustomBlockKind,
  DirectorOverrides,
  getObjectOverride,
} from '../story/directorStore';

interface SpawnedBlockEntry {
  id: string;
  kind: CustomBlockKind;
  name: string;
  group: THREE.Group;
  color: string;
  accentColor: string;
  // Dynamic update hook for extrude size/color without rebuilding mesh every frame
  applyDimensions: (size: [number, number, number]) => void;
  updateAnimation?: (t: number, dt: number, anim: CustomBlockItem['stickmanAnim']) => void;
  dispose: () => void;
}

function makeBuildingFacadeTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle vertical architectural bands
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(0, 0, 12, 256);
  ctx.fillRect(244, 0, 12, 256);

  // Floor cornice line
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.fillRect(0, 240, 256, 16);

  // Two stylized cel-shaded windows per tile (repeats cleanly as building extrudes!)
  const winXs = [36, 146];
  const winYs = [24, 132];
  for (const wy of winYs) {
    for (const wx of winXs) {
      // Dark window frame
      ctx.fillStyle = '#18181b';
      ctx.fillRect(wx - 4, wy - 4, 82, 82);
      // Warm/accent lit window glass
      ctx.fillStyle = accentHex;
      ctx.fillRect(wx, wy, 74, 74);
      // Glossy diagonal cel highlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 42, wy);
      ctx.lineTo(wx, wy + 46);
      ctx.closePath();
      ctx.fill();
      // Window muntin cross
      ctx.fillStyle = '#18181b';
      ctx.fillRect(wx + 35, wy, 4, 74);
      ctx.fillRect(wx, wy + 38, 74, 4);
    }
  }

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function buildCustomBlockEntry(
  item: CustomBlockItem,
  toonGrad: THREE.DataTexture,
): SpawnedBlockEntry {
  const group = new THREE.Group();
  group.name = `CustomBlock_${item.id}`;
  const disposables: { dispose: () => void }[] = [];

  const track = <T extends { dispose: () => void }>(r: T): T => {
    disposables.push(r);
    return r;
  };

  const baseMat = track(
    new THREE.MeshToonMaterial({ color: item.color, gradientMap: toonGrad }),
  );
  const accentMat = track(
    new THREE.MeshToonMaterial({ color: item.accentColor, gradientMap: toonGrad }),
  );
  const darkTrimMat = track(
    new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: toonGrad }),
  );

  let applyDimensions: (size: [number, number, number]) => void = () => {};
  let updateAnimation: SpawnedBlockEntry['updateAnimation'];

  switch (item.kind) {
    case 'building': {
      const facadeTex = track(makeBuildingFacadeTexture(item.color, item.accentColor));
      const facadeMat = track(
        new THREE.MeshToonMaterial({
          map: facadeTex,
          color: '#ffffff',
          gradientMap: toonGrad,
        }),
      );
      const bodyGeo = track(new THREE.BoxGeometry(1, 1, 1));
      const bodyMesh = new THREE.Mesh(bodyGeo, [
        facadeMat,
        facadeMat,
        baseMat,
        darkTrimMat,
        facadeMat,
        facadeMat,
      ]);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      addScreenSpaceOutline(bodyMesh, 1.8);
      group.add(bodyMesh);

      // Roof parapet rim + mechanical penthouse
      const parapetGeo = track(new THREE.BoxGeometry(1, 0.16, 1));
      const parapet = new THREE.Mesh(parapetGeo, darkTrimMat);
      parapet.castShadow = true;
      addScreenSpaceOutline(parapet, 1.5);
      group.add(parapet);

      const roofUnitGeo = track(new THREE.BoxGeometry(0.36, 0.32, 0.34));
      const roofUnit = new THREE.Mesh(roofUnitGeo, accentMat);
      roofUnit.castShadow = true;
      addScreenSpaceOutline(roofUnit, 1.3);
      group.add(roofUnit);

      // Ground entrance canopy
      const doorGeo = track(new THREE.BoxGeometry(0.36, 0.52, 0.08));
      const door = new THREE.Mesh(doorGeo, darkTrimMat);
      group.add(door);

      applyDimensions = ([w, h, d]) => {
        bodyMesh.scale.set(w, h, d);
        bodyMesh.position.set(0, h * 0.5, 0);
        parapet.scale.set(w + 0.08, 1, d + 0.08);
        parapet.position.set(0, h + 0.08, 0);
        roofUnit.scale.set(Math.min(w * 0.5, 1.2), 1, Math.min(d * 0.5, 1.2));
        roofUnit.position.set(-w * 0.14, h + 0.30, -d * 0.12);
        door.scale.set(Math.min(w * 0.55, 1.1), Math.min(h * 0.45, 1.2), 1);
        door.position.set(0, Math.min(h * 0.45, 1.2) * 0.26, d * 0.5 + 0.02);
        facadeTex.repeat.set(Math.max(1, Math.round(w / 1.35)), Math.max(1, Math.round(h / 1.65)));
      };
      break;
    }

    case 'wall': {
      const wallGeo = track(new THREE.BoxGeometry(1, 1, 1));
      const wall = new THREE.Mesh(wallGeo, baseMat);
      wall.castShadow = true;
      wall.receiveShadow = true;
      addScreenSpaceOutline(wall, 1.6);
      group.add(wall);

      const capGeo = track(new THREE.BoxGeometry(1, 0.12, 1));
      const topCap = new THREE.Mesh(capGeo, accentMat);
      const basePlinth = new THREE.Mesh(capGeo, darkTrimMat);
      topCap.castShadow = true;
      addScreenSpaceOutline(topCap, 1.4);
      group.add(topCap, basePlinth);

      applyDimensions = ([w, h, d]) => {
        wall.scale.set(w, h, d);
        wall.position.set(0, h * 0.5, 0);
        topCap.scale.set(w + 0.06, 1, d + 0.08);
        topCap.position.set(0, h + 0.06, 0);
        basePlinth.scale.set(w + 0.06, 1, d + 0.08);
        basePlinth.position.set(0, 0.06, 0);
      };
      break;
    }

    case 'pillar': {
      const colGeo = track(new THREE.CylinderGeometry(0.45, 0.48, 1, 16));
      const col = new THREE.Mesh(colGeo, baseMat);
      col.castShadow = true;
      col.receiveShadow = true;
      addScreenSpaceOutline(col, 1.6);
      group.add(col);

      const plinthGeo = track(new THREE.BoxGeometry(1, 0.16, 1));
      const baseBox = new THREE.Mesh(plinthGeo, accentMat);
      const topBox = new THREE.Mesh(plinthGeo, accentMat);
      addScreenSpaceOutline(baseBox, 1.3);
      addScreenSpaceOutline(topBox, 1.3);
      group.add(baseBox, topBox);

      applyDimensions = ([w, h, d]) => {
        col.scale.set(w, Math.max(0.1, h - 0.16), d);
        col.position.set(0, h * 0.5, 0);
        baseBox.scale.set(w * 1.15, 1, d * 1.15);
        baseBox.position.set(0, 0.08, 0);
        topBox.scale.set(w * 1.15, 1, d * 1.15);
        topBox.position.set(0, Math.max(0.16, h - 0.08), 0);
      };
      break;
    }

    case 'platform': {
      const slabGeo = track(new THREE.BoxGeometry(1, 1, 1));
      const slab = new THREE.Mesh(slabGeo, baseMat);
      slab.castShadow = true;
      slab.receiveShadow = true;
      addScreenSpaceOutline(slab, 1.6);
      group.add(slab);

      const topLipGeo = track(new THREE.BoxGeometry(1, 0.06, 1));
      const topLip = new THREE.Mesh(topLipGeo, accentMat);
      topLip.receiveShadow = true;
      group.add(topLip);

      applyDimensions = ([w, h, d]) => {
        slab.scale.set(w, h, d);
        slab.position.set(0, h * 0.5, 0);
        topLip.scale.set(w + 0.04, 1, d + 0.04);
        topLip.position.set(0, h + 0.03, 0);
      };
      break;
    }

    case 'sphere': {
      const sphGeo = track(new THREE.SphereGeometry(0.5, 22, 16));
      const sph = new THREE.Mesh(sphGeo, baseMat);
      sph.castShadow = true;
      sph.receiveShadow = true;
      addScreenSpaceOutline(sph, 1.7);
      group.add(sph);

      const ringGeo = track(new THREE.TorusGeometry(0.52, 0.04, 10, 24));
      const ring = new THREE.Mesh(ringGeo, accentMat);
      ring.rotation.x = Math.PI * 0.5;
      group.add(ring);

      applyDimensions = ([w, h, d]) => {
        sph.scale.set(w, h, d);
        sph.position.set(0, h * 0.5, 0);
        ring.scale.set(w, d, 1);
        ring.position.set(0, h * 0.5, 0);
      };
      break;
    }

    case 'tree': {
      const trunkGeo = track(new THREE.CylinderGeometry(0.12, 0.18, 0.65, 10));
      const trunkMat = track(
        new THREE.MeshToonMaterial({ color: item.accentColor || '#784824', gradientMap: toonGrad }),
      );
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.castShadow = true;
      addScreenSpaceOutline(trunk, 1.5);
      group.add(trunk);

      const leafGeo = track(new THREE.SphereGeometry(0.45, 16, 12));
      const crownA = new THREE.Mesh(leafGeo, baseMat);
      const crownB = new THREE.Mesh(leafGeo, baseMat);
      const crownC = new THREE.Mesh(leafGeo, baseMat);
      [crownA, crownB, crownC].forEach((m) => {
        m.castShadow = true;
        addScreenSpaceOutline(m, 1.6);
        group.add(m);
      });

      applyDimensions = ([w, h, d]) => {
        const trunkH = h * 0.55;
        trunk.scale.set(Math.max(0.5, w * 0.5), trunkH / 0.65, Math.max(0.5, d * 0.5));
        trunk.position.set(0, trunkH * 0.5, 0);

        crownA.scale.set(w * 0.95, h * 0.48, d * 0.95);
        crownA.position.set(0, h * 0.72, 0);
        crownB.scale.set(w * 0.68, h * 0.36, d * 0.68);
        crownB.position.set(-w * 0.28, h * 0.60, d * 0.14);
        crownC.scale.set(w * 0.64, h * 0.34, d * 0.64);
        crownC.position.set(w * 0.28, h * 0.62, -d * 0.12);
      };
      break;
    }

    case 'desk': {
      const topGeo = track(new THREE.BoxGeometry(1, 0.08, 1));
      const top = new THREE.Mesh(topGeo, baseMat);
      top.castShadow = true;
      top.receiveShadow = true;
      addScreenSpaceOutline(top, 1.5);
      group.add(top);

      const legGeo = track(new THREE.CylinderGeometry(0.035, 0.032, 1, 8));
      const legs: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const leg = new THREE.Mesh(legGeo, accentMat);
        leg.castShadow = true;
        group.add(leg);
        legs.push(leg);
      }

      applyDimensions = ([w, h, d]) => {
        const legH = Math.max(0.15, h - 0.08);
        top.scale.set(w, 1, d);
        top.position.set(0, h - 0.04, 0);
        const ox = Math.max(0.08, w * 0.44);
        const oz = Math.max(0.08, d * 0.44);
        const coords: [number, number][] = [
          [-ox, -oz],
          [ox, -oz],
          [-ox, oz],
          [ox, oz],
        ];
        legs.forEach((leg, i) => {
          leg.scale.set(1, legH, 1);
          leg.position.set(coords[i][0], legH * 0.5, coords[i][1]);
        });
      };
      break;
    }

    case 'stickman': {
      const rig = new SchoolCharacterRig(
        {
          id: item.id,
          name: item.name,
          role: 'student_male',
          heightMeters: 1.62,
          widthScale: 1.0,
          headScale: 1.0,
          skinColor: '#fbf9f5',
          hairColor: '#18181b',
          hairStyle: 'cepak',
          hasOutline: true,
        },
        toonGrad,
      );
      // Tint shirt & pants from custom block colors!
      rig.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshToonMaterial) {
          const hex = o.material.color.getHex();
          if (hex === 0xf4f1ea) {
            o.material.color.set(item.color);
          } else if (hex === 0x8a8f98) {
            o.material.color.set(item.accentColor);
          }
        }
      });
      group.add(rig.group);
      disposables.push({ dispose: () => rig.dispose() });

      applyDimensions = ([w, h, d]) => {
        const uniformY = Math.max(0.35, h / 1.62);
        const uniformX = Math.max(0.35, w / 0.75);
        const uniformZ = Math.max(0.35, d / 0.75);
        rig.group.scale.set(uniformX, uniformY, uniformZ);
      };

      updateAnimation = (t, dt, anim = 'dance_ragdoll') => {
        if (anim === 'wave') {
          rig.applyPose(
            {
              seated: false,
              headRoll: Math.sin(t * 5) * 0.14,
              rShoulderX: -2.65,
              rShoulderZ: -0.25 + Math.sin(t * 11) * 0.25,
              rElbowX: 0.45 + Math.sin(t * 11) * 0.28,
              lShoulderX: -0.22,
              lElbowX: 0.35,
              expression: 'E1_wide',
              ragdollStrength: 1.35,
              ragdollTime: t,
            },
            dt,
          );
        } else if (anim === 'walk') {
          const stride = Math.sin(t * 7.2);
          rig.applyPose(
            {
              seated: false,
              spinePitch: 0.06,
              lShoulderX: -0.45 * stride,
              lElbowX: 0.42,
              rShoulderX: 0.45 * stride,
              rElbowX: 0.42,
              lHipX: 0.48 * stride,
              lKneeX: Math.max(0, -0.55 * stride),
              rHipX: -0.48 * stride,
              rKneeX: Math.max(0, 0.55 * stride),
              expression: 'E1',
              ragdollStrength: 1.45,
              ragdollTime: t,
            },
            dt,
          );
        } else if (anim === 'cheer') {
          const hop = Math.abs(Math.sin(t * 7.5));
          rig.applyPose(
            {
              seated: false,
              pelvisY: 0.74 + hop * 0.16,
              spineRoll: Math.sin(t * 7.5) * 0.12,
              headPitch: -0.18,
              lShoulderX: -2.78,
              lShoulderZ: 0.32,
              lElbowX: 0.22 + Math.sin(t * 14) * 0.2,
              rShoulderX: -2.78,
              rShoulderZ: -0.32,
              rElbowX: 0.22 - Math.sin(t * 14) * 0.2,
              expression: 'E1_wide',
              ragdollStrength: 1.7,
              ragdollTime: t,
            },
            dt,
          );
        } else if (anim === 'dance_ragdoll') {
          const sway = Math.sin(t * 6.5);
          const bounce = Math.abs(Math.sin(t * 6.5));
          rig.applyPose(
            {
              seated: false,
              pelvisY: 0.70 + bounce * 0.12,
              spineRoll: sway * 0.26,
              spinePitch: Math.cos(t * 6.5) * 0.14,
              headYaw: sway * 0.35,
              headRoll: -sway * 0.25,
              lShoulderX: -1.8 + sway * 0.85,
              lShoulderZ: 0.45 + Math.cos(t * 9) * 0.35,
              lElbowX: 0.45 + Math.sin(t * 11) * 0.35,
              rShoulderX: -1.8 - sway * 0.85,
              rShoulderZ: -0.45 - Math.cos(t * 9) * 0.35,
              rElbowX: 0.45 + Math.cos(t * 11) * 0.35,
              lHipX: sway * 0.28,
              rHipX: -sway * 0.28,
              expression: 'E2',
              ragdollStrength: 2.0,
              ragdollTime: t,
            },
            dt,
          );
        } else {
          rig.applyPose(
            {
              seated: false,
              headYaw: Math.sin(t * 1.4) * 0.18,
              breathScaleY: 1 + Math.sin(t * 2.2) * 0.02,
              expression: 'E1',
              ragdollStrength: 1.15,
              ragdollTime: t,
            },
            dt,
          );
        }
      };
      break;
    }

    case 'box':
    default: {
      const boxGeo = track(new THREE.BoxGeometry(1, 1, 1));
      const box = new THREE.Mesh(boxGeo, baseMat);
      box.castShadow = true;
      box.receiveShadow = true;
      addScreenSpaceOutline(box, 1.7);
      group.add(box);

      const bandGeo = track(new THREE.BoxGeometry(1.03, 0.14, 1.03));
      const band = new THREE.Mesh(bandGeo, accentMat);
      group.add(band);

      applyDimensions = ([w, h, d]) => {
        box.scale.set(w, h, d);
        box.position.set(0, h * 0.5, 0);
        band.scale.set(w, 1, d);
        band.position.set(0, h * 0.5, 0);
      };
      break;
    }
  }

  applyDimensions(item.size);

  return {
    id: item.id,
    kind: item.kind,
    name: item.name,
    group,
    color: item.color,
    accentColor: item.accentColor,
    applyDimensions,
    updateAnimation,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export class CustomDirectorBlocksManager {
  public readonly root = new THREE.Group();
  private readonly toonGrad: THREE.DataTexture;
  private readonly entries = new Map<string, SpawnedBlockEntry>();
  private readonly world: WorldHandles;

  constructor(scene: THREE.Scene, world: WorldHandles) {
    this.root.name = 'CustomDirectorBlocksRoot';
    scene.add(this.root);
    this.world = world;
    this.toonGrad = createToonGradient([115, 190, 255]);
  }

  public sync(
    blocks: CustomBlockItem[] | undefined,
    sceneId: number,
    t: number,
    dt: number,
    overrides?: DirectorOverrides,
  ): boolean {
    const list = blocks ?? [];
    const seen = new Set<string>();
    let catalogChanged = false;

    for (const item of list) {
      seen.add(item.id);
      let entry = this.entries.get(item.id);

      // Rebuild mesh only if kind or base/accent colors changed
      if (
        entry &&
        (entry.kind !== item.kind ||
          entry.color !== item.color ||
          entry.accentColor !== item.accentColor)
      ) {
        this.root.remove(entry.group);
        entry.dispose();
        this.entries.delete(item.id);
        entry = undefined;
      }

      if (!entry) {
        entry = buildCustomBlockEntry(item, this.toonGrad);
        this.entries.set(item.id, entry);
        this.root.add(entry.group);
        this.world.editableObjects[item.id] = entry.group;
        if (!this.world.editableLabels) {
          this.world.editableLabels = {};
        }
        this.world.editableLabels[item.id] = `${item.name} (${item.kind})`;
        this.world.baseTransforms[item.id] = {
          pos: new THREE.Vector3(...item.position),
          rotY: item.rotY,
          scale: 1,
        };
        catalogChanged = true;
      } else if (entry.name !== item.name) {
        entry.name = item.name;
        if (this.world.editableLabels) {
          this.world.editableLabels[item.id] = `${item.name} (${item.kind})`;
        }
        catalogChanged = true;
      }

      // Visibility by sceneScope
      const visibleInScene = item.sceneScope === 'all' || item.sceneScope === sceneId;
      entry.group.visible = visibleInScene;

      // Update live extruded dimensions (width, height, depth)
      entry.applyDimensions(item.size);

      // Update base transform & apply any per-scene gizmo overrides on top
      const base = this.world.baseTransforms[item.id];
      base.pos.set(item.position[0], item.position[1], item.position[2]);
      base.rotX = 0;
      base.rotY = item.rotY;
      base.rotZ = 0;
      base.scale = 1;

      const ov = overrides ? getObjectOverride(overrides, sceneId, item.id) : undefined;
      entry.group.position.set(
        base.pos.x + (ov?.posDelta[0] ?? 0),
        base.pos.y + (ov?.posDelta[1] ?? 0),
        base.pos.z + (ov?.posDelta[2] ?? 0),
      );
      entry.group.rotation.set(
        (base.rotX ?? 0) + (ov?.rotXDelta ?? 0),
        base.rotY + (ov?.rotYDelta ?? 0),
        (base.rotZ ?? 0) + (ov?.rotZDelta ?? 0),
      );
      const sx = (ov?.scaleXYZ?.[0] ?? 1) * (ov?.scaleMul ?? 1);
      const sy = (ov?.scaleXYZ?.[1] ?? 1) * (ov?.scaleMul ?? 1);
      const sz = (ov?.scaleXYZ?.[2] ?? 1) * (ov?.scaleMul ?? 1);
      entry.group.scale.set(sx, sy, sz);

      if (visibleInScene && entry.updateAnimation) {
        entry.updateAnimation(t, dt, item.stickmanAnim);
      }
    }

    // Remove deleted blocks cleanly
    for (const [id, entry] of this.entries.entries()) {
      if (!seen.has(id)) {
        this.root.remove(entry.group);
        entry.dispose();
        this.entries.delete(id);
        delete this.world.editableObjects[id];
        if (this.world.editableLabels) {
          delete this.world.editableLabels[id];
        }
        delete this.world.baseTransforms[id];
        catalogChanged = true;
      }
    }

    return catalogChanged;
  }

  public getVisibleBlockIds(): string[] {
    const out: string[] = [];
    for (const [id, entry] of this.entries.entries()) {
      if (entry.group.visible) {
        out.push(id);
      }
    }
    return out;
  }

  public dispose(): void {
    for (const entry of this.entries.values()) {
      this.root.remove(entry.group);
      entry.dispose();
    }
    this.entries.clear();
    this.toonGrad.dispose();
  }
}
