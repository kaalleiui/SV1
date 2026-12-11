import * as THREE from 'three';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import {
  createDeterministicExtraSpec,
  DIVERSE_SKIN_PALETTE,
  getExamPaperZeroTexture,
  SchoolCharacterRig,
} from './schoolCharacterRig';
import {
  createBackdropShader,
  createReflectiveGlassShaderMaterial,
  createReflectiveMetalShaderMaterial,
} from './shaders';
import type { ClippingCollider } from './clippingDebugger';
import type { SolidWorldBox } from './characterCollisionSolver';

export interface SeatCoord {
  index: number;
  col: number; // 0..3 (K1..K4)
  row: number; // 0..7 (B1..B8)
  deskX: number;
  deskZ: number;
  seatX: number;
  seatZ: number;
  keyId?: 'sari' | 'nisa' | 'budi' | 'dika';
}

export const CLASSROOM_COLS_X = [-1.87, -0.77, 0.77, 1.87] as const;
export const CLASSROOM_ROWS_Z = [-2.6, -1.6, -0.6, 0.4, 1.4, 2.4, 3.4, 4.4] as const;
export const DESK_HEIGHT = 0.72;
export const CHAIR_SEAT_HEIGHT = 0.45;

export function buildSeatGrid(): SeatCoord[] {
  const seats: SeatCoord[] = [];
  let idx = 0;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 4; col++) {
      let keyId: SeatCoord['keyId'];
      if (col === 2 && row === 0) keyId = 'sari'; // K3-B1
      else if (col === 3 && row === 0) keyId = 'nisa'; // K4-B1
      else if (col === 2 && row === 1) keyId = 'budi'; // K3-B2
      else if (col === 3 && row === 1) keyId = 'dika'; // K4-B2

      const deskX = CLASSROOM_COLS_X[col];
      const deskZ = CLASSROOM_ROWS_Z[row];
      seats.push({
        index: idx,
        col,
        row,
        deskX,
        deskZ,
        seatX: deskX,
        seatZ: deskZ + 0.40, // Seated pelvis cleanly behind desk edge (chest >= 0.12m clear)
        keyId,
      });
      idx += 1;
    }
  }
  return seats;
}

export type ChalkboardMode = 'clean' | 'math_prompt' | 'math_five' | 'letter_a';

export interface SchoolSetsBundle {
  setA: THREE.Group;
  setB: THREE.Group;
  setC: THREE.Group;
  setD: THREE.Group;
  seats: SeatCoord[];
  doorPivotA: THREE.Group;
  dikaDeskPaper: THREE.Group;
  dikaDeskPencil: THREE.Group;
  officeLampSpot: THREE.SpotLight;
  officeRoomLight: THREE.PointLight;
  officeLampGroup: THREE.Group;
  officeLampBulbMat: THREE.MeshBasicMaterial;
  officePaperStack: THREE.Group;
  officeActivePaper: THREE.Mesh;
  officeFanningPapers: THREE.Group;
  officeDeskBag: THREE.Group;
  exteriorSchoolGroup: THREE.Group;
  exteriorFlagGroup: THREE.Group;
  exteriorFlagGeo: THREE.PlaneGeometry;
  exteriorWalkers: {
    rig: SchoolCharacterRig;
    group: THREE.Group;
    baseX: number;
    baseZ: number;
    speed: number;
    phase: number;
  }[];
  setChalkboard: (mode: ChalkboardMode, drawProgress?: number) => void;
  updateFanningPapers: (spread: number) => void;
  updateExterior: (t: number, dt?: number) => void;
  solidBoxes: {
    setA: SolidWorldBox[];
    setB: SolidWorldBox[];
    setC: SolidWorldBox[];
    setD: SolidWorldBox[];
  };
  colliders: ClippingCollider[];
  dispose: () => void;
}

function makeFloorTileTexture(baseA: string, baseB: string, grout: string, repeatX: number, repeatY: number): THREE.CanvasTexture {
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);
  ctx.fillStyle = grout;
  ctx.fillRect(0, 0, 256, 256);
  const step = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? baseA : baseB;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function makeGoldTrophy(goldMat: THREE.Material, baseMat: THREE.Material, disposables: { dispose: () => void }[]): THREE.Group {
  const g = new THREE.Group();
  const baseGeo = new THREE.CylinderGeometry(0.052, 0.062, 0.055, 14);
  const cupPts = [
    new THREE.Vector2(0.015, 0.0),
    new THREE.Vector2(0.020, 0.055),
    new THREE.Vector2(0.058, 0.11),
    new THREE.Vector2(0.068, 0.19),
    new THREE.Vector2(0.058, 0.19),
    new THREE.Vector2(0.042, 0.12),
    new THREE.Vector2(0.004, 0.08),
  ];
  const cupGeo = new THREE.LatheGeometry(cupPts, 18);
  const handleGeo = new THREE.TorusGeometry(0.032, 0.007, 6, 12, Math.PI);
  disposables.push(baseGeo, cupGeo, handleGeo);

  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.0275;
  const cup = new THREE.Mesh(cupGeo, goldMat);
  cup.position.y = 0.055;
  const hL = new THREE.Mesh(handleGeo, goldMat);
  hL.position.set(-0.058, 0.195, 0);
  hL.rotation.z = Math.PI * 0.5;
  const hR = new THREE.Mesh(handleGeo, goldMat);
  hR.position.set(0.058, 0.195, 0);
  hR.rotation.z = -Math.PI * 0.5;
  g.add(base, cup, hL, hR);
  return g;
}

function buildExtrudedIndonesiaMap(
  toonGrad: THREE.DataTexture,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const mapGroup = new THREE.Group();

  // Wooden map frame + ocean blue backing (1.2 x 0.8m)
  const frameGeo = new THREE.BoxGeometry(1.26, 0.86, 0.035);
  const oceanGeo = new THREE.BoxGeometry(1.18, 0.78, 0.02);
  const frameMat = new THREE.MeshToonMaterial({ color: '#78350f', gradientMap: toonGrad });
  const oceanMat = new THREE.MeshToonMaterial({ color: '#60a5fa', gradientMap: toonGrad });
  const landMat = new THREE.MeshToonMaterial({ color: '#4ade80', gradientMap: toonGrad });
  const pinMat = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: toonGrad });
  disposables.push(frameGeo, oceanGeo, frameMat, oceanMat, landMat, pinMat);

  const frame = new THREE.Mesh(frameGeo, frameMat);
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.z = 0.015;
  mapGroup.add(frame, ocean);

  const addIsland = (pts: [number, number][]) => {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], pts[i][1]);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, landMat);
    mesh.position.z = 0.026;
    mapGroup.add(mesh);
  };

  // Stylized Indonesian archipelago silhouettes (normalized within 1.16 x 0.76)
  // Sumatra
  addIsland([
    [-0.52, 0.24],
    [-0.45, 0.26],
    [-0.32, 0.04],
    [-0.26, -0.10],
    [-0.31, -0.14],
    [-0.42, 0.04],
  ]);
  // Java (West Java around x = -0.21, y = -0.17)
  addIsland([
    [-0.26, -0.15],
    [-0.02, -0.18],
    [-0.01, -0.23],
    [-0.25, -0.20],
  ]);
  // Bali / Nusa Tenggara chain
  addIsland([
    [0.01, -0.19],
    [0.14, -0.21],
    [0.14, -0.25],
    [0.01, -0.23],
  ]);
  // Kalimantan
  addIsland([
    [-0.18, 0.19],
    [-0.04, 0.22],
    [0.02, 0.08],
    [-0.02, -0.06],
    [-0.17, -0.04],
    [-0.20, 0.09],
  ]);
  // Sulawesi
  addIsland([
    [0.08, 0.15],
    [0.17, 0.16],
    [0.13, 0.04],
    [0.18, -0.07],
    [0.12, -0.10],
    [0.07, 0.02],
  ]);
  // Papua
  addIsland([
    [0.27, 0.07],
    [0.49, 0.02],
    [0.52, -0.14],
    [0.37, -0.13],
    [0.26, -0.02],
  ]);

  // Bright Red 3D Pin on Jawa Barat (Bandung)!
  const pinGroup = new THREE.Group();
  pinGroup.position.set(-0.20, -0.17, 0.044);
  const pinShaftGeo = new THREE.ConeGeometry(0.012, 0.045, 10);
  pinShaftGeo.rotateX(-Math.PI / 2);
  const pinHeadGeo = new THREE.SphereGeometry(0.024, 14, 12);
  disposables.push(pinShaftGeo, pinHeadGeo);
  const pinShaft = new THREE.Mesh(pinShaftGeo, pinMat);
  const pinHead = new THREE.Mesh(pinHeadGeo, pinMat);
  pinHead.position.z = 0.028;
  pinGroup.add(pinShaft, pinHead);
  mapGroup.add(pinGroup);

  return mapGroup;
}

export function buildSchoolSets(toonGrad: THREE.DataTexture): SchoolSetsBundle {
  const disposables: { dispose: () => void }[] = [];
  const colliders: ClippingCollider[] = [];
  const seats = buildSeatGrid();

  const mkToon = (
    color: THREE.ColorRepresentation,
    extra?: Partial<THREE.MeshToonMaterialParameters>,
  ) => {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGrad, ...extra });
    disposables.push(m);
    return m;
  };

  const goldMat = createReflectiveMetalShaderMaterial({
    baseColor: '#f59e0b',
    reflectivity: 0.80,
  }).material;
  const darkWoodMat = mkToon('#5c3a21');
  const deskWoodMat = mkToon('#d4a373');
  const steelMat = mkToon('#475569');
  const creamWallMat = mkToon('#f5efe0');
  const wainscotMat = mkToon('#d9ccb4');
  disposables.push(goldMat);

  // ==========================================================================
  // SET A: CLASSROOM (6.0m W x 10.5m L x 3.2m H, Open Ceiling)
  // ==========================================================================
  const setA = new THREE.Group();
  setA.name = 'SetA_Classroom';

  const classFloorTex = makeFloorTileTexture('#efe8d8', '#e6dec9', '#cbbda5', 10, 18);
  disposables.push(classFloorTex);
  const classFloorGeo = new THREE.BoxGeometry(6.2, 0.16, 10.7);
  disposables.push(classFloorGeo);
  const classFloor = new THREE.Mesh(classFloorGeo, mkToon('#ffffff', { map: classFloorTex }));
  classFloor.position.set(0, -0.08, 0);
  classFloor.receiveShadow = true;
  setA.add(classFloor);

  // Subtle reflective ceramic floor sheen over Set A classroom tiles
  const floorSheenMat = createReflectiveGlassShaderMaterial({
    tint: '#fffaf0',
    baseAlpha: 0.08,
    reflectivity: 0.85,
  }).material;
  const classSheenGeo = new THREE.PlaneGeometry(6.0, 10.5);
  classSheenGeo.rotateX(-Math.PI / 2);
  disposables.push(floorSheenMat, classSheenGeo);
  const classSheen = new THREE.Mesh(classSheenGeo, floorSheenMat);
  classSheen.position.set(0, 0.003, 0);
  classSheen.userData.isNonSolid = true;
  setA.add(classSheen);

  // Front Wall (z = -5.25), Back Wall (z = +5.25)
  const frontWallGeo = new THREE.BoxGeometry(6.2, 3.2, 0.16);
  disposables.push(frontWallGeo);
  const frontWall = new THREE.Mesh(frontWallGeo, creamWallMat);
  frontWall.position.set(0, 1.6, -5.25);
  frontWall.receiveShadow = true;
  const backWall = new THREE.Mesh(frontWallGeo, creamWallMat);
  backWall.position.set(0, 1.6, 5.25);
  backWall.receiveShadow = true;
  setA.add(frontWall, backWall);

  // Left Wall (x = -3.0) with 4 tall sunlit reflective glass windows + mullions (casts L4 long shadows!)
  const leftBaseGeo = new THREE.BoxGeometry(0.16, 1.05, 10.5);
  const leftTopGeo = new THREE.BoxGeometry(0.16, 0.45, 10.5);
  const mullionVGeo = new THREE.BoxGeometry(0.14, 1.75, 0.12);
  const mullionHGeo = new THREE.BoxGeometry(0.12, 0.08, 10.2);
  const windowGlassGeo = new THREE.PlaneGeometry(10.0, 1.7);
  const windowGlassMat = createReflectiveGlassShaderMaterial({
    tint: '#bae6fd',
    baseAlpha: 0.24,
    reflectivity: 0.84,
  }).material;
  disposables.push(leftBaseGeo, leftTopGeo, mullionVGeo, mullionHGeo, windowGlassGeo, windowGlassMat);

  const leftBase = new THREE.Mesh(leftBaseGeo, wainscotMat);
  leftBase.position.set(-3.0, 0.525, 0);
  leftBase.receiveShadow = true;
  leftBase.castShadow = true;
  const leftTop = new THREE.Mesh(leftTopGeo, creamWallMat);
  leftTop.position.set(-3.0, 2.975, 0);
  leftTop.castShadow = true;
  setA.add(leftBase, leftTop);

  for (let wz = -4.6; wz <= 4.8; wz += 1.55) {
    const mV = new THREE.Mesh(mullionVGeo, darkWoodMat);
    mV.position.set(-3.0, 1.9, wz);
    mV.castShadow = true;
    setA.add(mV);
  }
  const mH = new THREE.Mesh(mullionHGeo, darkWoodMat);
  mH.position.set(-3.0, 1.95, 0);
  mH.castShadow = true;
  setA.add(mH);

  const leftGlass = new THREE.Mesh(windowGlassGeo, windowGlassMat);
  leftGlass.rotation.y = Math.PI / 2;
  leftGlass.position.set(-3.04, 1.9, 0);
  leftGlass.userData.isNonSolid = true;
  setA.add(leftGlass);

  // Right Wall (x = +3.0) with doorway cutout at z = -4.15..-3.25 (0.9m W x 2.1m H)
  const rightBackGeo = new THREE.BoxGeometry(0.16, 3.2, 8.5);
  const rightFrontGeo = new THREE.BoxGeometry(0.16, 3.2, 1.1);
  const rightHeaderGeo = new THREE.BoxGeometry(0.16, 1.1, 0.96);
  disposables.push(rightBackGeo, rightFrontGeo, rightHeaderGeo);
  const rightBack = new THREE.Mesh(rightBackGeo, creamWallMat);
  rightBack.position.set(3.0, 1.6, 1.0);
  rightBack.receiveShadow = true;
  const rightFront = new THREE.Mesh(rightFrontGeo, creamWallMat);
  rightFront.position.set(3.0, 1.6, -4.7);
  rightFront.receiveShadow = true;
  const rightHeader = new THREE.Mesh(rightHeaderGeo, creamWallMat);
  rightHeader.position.set(3.0, 2.65, -3.7);
  setA.add(rightBack, rightFront, rightHeader);

  // Door Leaf (0.9 x 2.1m) hinged at z = -4.15 with recessed small glass pane!
  const doorPivotA = new THREE.Group();
  doorPivotA.position.set(2.96, 0, -4.15);
  setA.add(doorPivotA);

  const doorLowerGeo = new THREE.BoxGeometry(0.06, 1.15, 0.9);
  const doorTopGeo = new THREE.BoxGeometry(0.06, 0.36, 0.9);
  const doorSideGeo = new THREE.BoxGeometry(0.06, 0.59, 0.27);
  const doorPaneGeo = new THREE.PlaneGeometry(0.36, 0.56);
  const doorHandleGeo = new THREE.SphereGeometry(0.032, 10, 10);
  disposables.push(doorLowerGeo, doorTopGeo, doorSideGeo, doorPaneGeo, doorHandleGeo);

  const doorMat = mkToon('#a47148');
  const dLow = new THREE.Mesh(doorLowerGeo, doorMat);
  dLow.position.set(0, 0.575, 0.45);
  const dTop = new THREE.Mesh(doorTopGeo, doorMat);
  dTop.position.set(0, 1.92, 0.45);
  const dSideL = new THREE.Mesh(doorSideGeo, doorMat);
  dSideL.position.set(0, 1.445, 0.135);
  const dSideR = new THREE.Mesh(doorSideGeo, doorMat);
  dSideR.position.set(0, 1.445, 0.765);
  const dGlass = new THREE.Mesh(doorPaneGeo, windowGlassMat);
  dGlass.rotation.y = Math.PI / 2;
  dGlass.position.set(0, 1.445, 0.45);
  dGlass.userData.isNonSolid = true;
  const dKnob = new THREE.Mesh(doorHandleGeo, goldMat);
  dKnob.position.set(-0.05, 1.02, 0.78);
  doorPivotA.add(dLow, dTop, dSideL, dSideR, dGlass, dKnob);

  // Green Chalkboard (3.6 x 1.2m, center y = 1.5m on front wall)
  const boardCanvas = create2dCanvas(1024, 340);
  const boardCtx = get2dContext(boardCanvas);
  const boardTex = createCanvasTexture(boardCanvas);
  boardTex.colorSpace = THREE.SRGBColorSpace;
  disposables.push(boardTex);

  let lastBoardKey = '';
  const setChalkboard = (mode: ChalkboardMode, drawProgress = 1) => {
    const stepProg = Math.round(THREE.MathUtils.clamp(drawProgress, 0, 1) * 20) / 20;
    const key = `${mode}:${stepProg}`;
    if (key === lastBoardKey) return;
    lastBoardKey = key;

    boardCtx.fillStyle = '#1b4332';
    boardCtx.fillRect(0, 0, 1024, 340);

    // Subtle chalk dust smudges
    boardCtx.fillStyle = 'rgba(255,255,255,0.035)';
    for (let i = 0; i < 16; i++) {
      boardCtx.beginPath();
      boardCtx.ellipse(90 + i * 58, 170 + Math.sin(i * 2.1) * 65, 48, 22, 0.2, 0, Math.PI * 2);
      boardCtx.fill();
    }

    boardCtx.strokeStyle = '#f8fafc';
    boardCtx.fillStyle = '#f8fafc';
    boardCtx.lineCap = 'round';
    boardCtx.lineJoin = 'round';

    if (mode === 'clean') {
      // Subtle geometric triangle & wave lines (non-text visual texture)
      boardCtx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
      boardCtx.lineWidth = 4;
      boardCtx.beginPath();
      boardCtx.moveTo(140, 230);
      boardCtx.lineTo(240, 95);
      boardCtx.lineTo(310, 230);
      boardCtx.closePath();
      boardCtx.stroke();
      boardCtx.beginPath();
      for (let x = 0; x <= 260; x += 10) {
        const y = 175 + Math.sin(x * 0.05) * 38;
        if (x === 0) boardCtx.moveTo(640 + x, y);
        else boardCtx.lineTo(640 + x, y);
      }
      boardCtx.stroke();
    } else if (mode === 'math_prompt' || mode === 'math_five') {
      boardCtx.font = 'bold 118px sans-serif';
      boardCtx.textAlign = 'left';
      boardCtx.textBaseline = 'middle';
      boardCtx.fillText('2 + 2 =', 190, 174);

      if (mode === 'math_five' && stepProg > 0.05) {
        boardCtx.save();
        boardCtx.strokeStyle = '#fef08a';
        boardCtx.lineWidth = 18;
        // Progressive hand-drawn big "5"
        const p = stepProg;
        boardCtx.beginPath();
        // Top bar (0..0.3)
        const p1 = Math.min(1, p / 0.3);
        boardCtx.moveTo(742, 100);
        boardCtx.lineTo(THREE.MathUtils.lerp(742, 650, p1), 100);
        if (p > 0.3) {
          const p2 = Math.min(1, (p - 0.3) / 0.25);
          boardCtx.lineTo(648, THREE.MathUtils.lerp(100, 168, p2));
        }
        if (p > 0.55) {
          const p3 = Math.min(1, (p - 0.55) / 0.45);
          const endAng = THREE.MathUtils.lerp(-Math.PI * 0.65, Math.PI * 0.72, p3);
          boardCtx.arc(690, 204, 52, -Math.PI * 0.65, endAng, false);
        }
        boardCtx.stroke();
        boardCtx.restore();
      }
    } else if (mode === 'letter_a') {
      // Giant bold chalk "A" (~0.5m tall on 1.2m board)
      boardCtx.save();
      boardCtx.strokeStyle = '#ffffff';
      boardCtx.lineWidth = 24;
      const p = stepProg;
      if (p > 0.02) {
        const p1 = Math.min(1, p / 0.42);
        boardCtx.beginPath();
        boardCtx.moveTo(412, 275);
        boardCtx.lineTo(THREE.MathUtils.lerp(412, 512, p1), THREE.MathUtils.lerp(275, 58, p1));
        boardCtx.stroke();
      }
      if (p > 0.42) {
        const p2 = Math.min(1, (p - 0.42) / 0.4);
        boardCtx.beginPath();
        boardCtx.moveTo(512, 58);
        boardCtx.lineTo(THREE.MathUtils.lerp(512, 612, p2), THREE.MathUtils.lerp(58, 275, p2));
        boardCtx.stroke();
      }
      if (p > 0.82) {
        const p3 = Math.min(1, (p - 0.82) / 0.18);
        boardCtx.beginPath();
        boardCtx.moveTo(454, 198);
        boardCtx.lineTo(THREE.MathUtils.lerp(454, 570, p3), 198);
        boardCtx.stroke();
      }
      boardCtx.restore();
    }

    boardTex.needsUpdate = true;
  };
  setChalkboard('clean', 1);

  const boardFrameGeo = new THREE.BoxGeometry(3.74, 1.34, 0.06);
  const boardFaceGeo = new THREE.PlaneGeometry(3.6, 1.2);
  const chalkTrayGeo = new THREE.BoxGeometry(3.6, 0.05, 0.12);
  disposables.push(boardFrameGeo, boardFaceGeo, chalkTrayGeo);

  const boardFrame = new THREE.Mesh(boardFrameGeo, darkWoodMat);
  boardFrame.position.set(-0.35, 1.5, -5.16);
  const boardFace = new THREE.Mesh(boardFaceGeo, new THREE.MeshBasicMaterial({ map: boardTex }));
  disposables.push(boardFace.material as THREE.Material);
  boardFace.position.set(-0.35, 1.5, -5.125);
  const chalkTray = new THREE.Mesh(chalkTrayGeo, darkWoodMat);
  chalkTray.position.set(-0.35, 0.86, -5.09);
  setA.add(boardFrame, boardFace, chalkTray);

  // Extruded Indonesia Map (1.2 x 0.8m) on front-right wall
  const indonesiaMap = buildExtrudedIndonesiaMap(toonGrad, disposables);
  indonesiaMap.position.set(2.12, 1.56, -5.15);
  setA.add(indonesiaMap);

  // Trophy Shelf on Left Wall near front (5 gold trophies!)
  const trophyShelfGroup = new THREE.Group();
  trophyShelfGroup.position.set(-2.78, 1.48, -3.55);
  const shelfPlankGeo = new THREE.BoxGeometry(0.28, 0.05, 1.48);
  disposables.push(shelfPlankGeo);
  const shelfPlank = new THREE.Mesh(shelfPlankGeo, darkWoodMat);
  trophyShelfGroup.add(shelfPlank);
  for (let i = 0; i < 5; i++) {
    const tr = makeGoldTrophy(goldMat, darkWoodMat, disposables);
    tr.position.set(0, 0.025, -0.56 + i * 0.28);
    tr.scale.setScalar(0.95 + (i === 2 ? 0.22 : (i % 2) * 0.08));
    trophyShelfGroup.add(tr);
  }
  setA.add(trophyShelfGroup);

  // Certificate frames on Right Wall
  const certFrameGeo = new THREE.BoxGeometry(0.03, 0.42, 0.34);
  const certPaperGeo = new THREE.PlaneGeometry(0.28, 0.36);
  const certPaperMat = mkToon('#fef9c3');
  disposables.push(certFrameGeo, certPaperGeo);
  for (let i = 0; i < 3; i++) {
    const cf = new THREE.Mesh(certFrameGeo, darkWoodMat);
    cf.position.set(2.90, 1.85, -1.6 + i * 0.72);
    const cp = new THREE.Mesh(certPaperGeo, certPaperMat);
    cp.rotation.y = -Math.PI / 2;
    cp.position.set(2.88, 1.85, -1.6 + i * 0.72);
    setA.add(cf, cp);
  }

  // Teacher's Desk at Front-Left (x = -1.78, z = -3.95)
  const teacherDeskGroup = new THREE.Group();
  teacherDeskGroup.position.set(-1.78, 0, -3.95);
  const tTopGeo = new THREE.BoxGeometry(1.12, 0.06, 0.62);
  const tModGeo = new THREE.BoxGeometry(1.04, 0.68, 0.05);
  const tLegGeo = new THREE.BoxGeometry(0.06, 0.72, 0.56);
  disposables.push(tTopGeo, tModGeo, tLegGeo);
  const tTop = new THREE.Mesh(tTopGeo, darkWoodMat);
  tTop.position.y = 0.74;
  tTop.castShadow = true;
  tTop.receiveShadow = true;
  const tMod = new THREE.Mesh(tModGeo, deskWoodMat);
  tMod.position.set(0, 0.38, 0.26);
  const tLegL = new THREE.Mesh(tLegGeo, darkWoodMat);
  tLegL.position.set(-0.52, 0.36, 0);
  const tLegR = new THREE.Mesh(tLegGeo, darkWoodMat);
  tLegR.position.set(0.52, 0.36, 0);
  teacherDeskGroup.add(tTop, tMod, tLegL, tLegR);
  setA.add(teacherDeskGroup);
  colliders.push({
    id: 'teacher_desk',
    label: 'Meja Guru',
    kind: 'equipment',
    object: teacherDeskGroup,
    useSubMeshes: true,
  });

  // INSTANCED 32 STUDENT DESKS, CHAIRS, BACKPACKS & EXAM PAPERS (4 cols x 8 rows)
  const deskCount = seats.length;
  const dTopGeo = new THREE.BoxGeometry(0.64, 0.04, 0.44);
  const dDrawerGeo = new THREE.BoxGeometry(0.56, 0.11, 0.36);
  const dLegGeo = new THREE.CylinderGeometry(0.016, 0.016, DESK_HEIGHT - 0.02, 8);
  const cSeatGeo = new THREE.BoxGeometry(0.38, 0.035, 0.36);
  const cBackGeo = new THREE.BoxGeometry(0.38, 0.28, 0.035);
  const cLegGeo = new THREE.CylinderGeometry(0.013, 0.013, CHAIR_SEAT_HEIGHT - 0.02, 8);
  const bagGeo = new THREE.CapsuleGeometry(0.085, 0.14, 6, 12);
  bagGeo.scale(1.25, 1.0, 0.65);
  const deskPaperGeo = new THREE.PlaneGeometry(0.24, 0.33);
  deskPaperGeo.rotateX(-Math.PI / 2);
  disposables.push(dTopGeo, dDrawerGeo, dLegGeo, cSeatGeo, cBackGeo, cLegGeo, bagGeo, deskPaperGeo);

  const deskPaperMat = new THREE.MeshBasicMaterial({ map: getExamPaperZeroTexture() });
  const bagMat = mkToon('#ffffff');
  disposables.push(deskPaperMat);

  const instDeskTops = new THREE.InstancedMesh(dTopGeo, deskWoodMat, deskCount);
  const instDeskDrawers = new THREE.InstancedMesh(dDrawerGeo, darkWoodMat, deskCount);
  const instDeskLegs = new THREE.InstancedMesh(dLegGeo, steelMat, deskCount * 4);
  const instChairSeats = new THREE.InstancedMesh(cSeatGeo, deskWoodMat, deskCount);
  const instChairBacks = new THREE.InstancedMesh(cBackGeo, deskWoodMat, deskCount);
  const instChairLegs = new THREE.InstancedMesh(cLegGeo, steelMat, deskCount * 4);
  const instBags = new THREE.InstancedMesh(bagGeo, bagMat, deskCount);
  const instPapers = new THREE.InstancedMesh(deskPaperGeo, deskPaperMat, deskCount);

  instDeskTops.receiveShadow = true;
  instDeskTops.castShadow = true;
  instChairSeats.receiveShadow = true;
  instBags.castShadow = false;
  instDeskTops.frustumCulled = false;
  instDeskDrawers.frustumCulled = false;
  instDeskLegs.frustumCulled = false;
  instChairSeats.frustumCulled = false;
  instChairBacks.frustumCulled = false;
  instChairLegs.frustumCulled = false;
  instBags.frustumCulled = false;
  instPapers.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const bagColors = ['#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0d9488', '#334155'];
  const tmpColor = new THREE.Color();

  seats.forEach((s, i) => {
    // Desk top & shelf
    dummy.position.set(s.deskX, DESK_HEIGHT - 0.02, s.deskZ);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    instDeskTops.setMatrixAt(i, dummy.matrix);

    dummy.position.set(s.deskX, DESK_HEIGHT - 0.095, s.deskZ);
    dummy.updateMatrix();
    instDeskDrawers.setMatrixAt(i, dummy.matrix);

    const legOffsets: [number, number][] = [
      [-0.28, -0.18],
      [0.28, -0.18],
      [-0.28, 0.18],
      [0.28, 0.18],
    ];
    legOffsets.forEach(([lx, lz], li) => {
      dummy.position.set(s.deskX + lx, (DESK_HEIGHT - 0.02) * 0.5, s.deskZ + lz);
      dummy.updateMatrix();
      instDeskLegs.setMatrixAt(i * 4 + li, dummy.matrix);
    });

    // Chair seat (y = 0.45) & backrest
    dummy.position.set(s.seatX, CHAIR_SEAT_HEIGHT - 0.017, s.seatZ);
    dummy.updateMatrix();
    instChairSeats.setMatrixAt(i, dummy.matrix);

    dummy.position.set(s.seatX, CHAIR_SEAT_HEIGHT + 0.22, s.seatZ + 0.175);
    dummy.updateMatrix();
    instChairBacks.setMatrixAt(i, dummy.matrix);

    const cLegOff: [number, number][] = [
      [-0.16, -0.15],
      [0.16, -0.15],
      [-0.16, 0.15],
      [0.16, 0.15],
    ];
    cLegOff.forEach(([lx, lz], li) => {
      dummy.position.set(s.seatX + lx, (CHAIR_SEAT_HEIGHT - 0.02) * 0.5, s.seatZ + lz);
      dummy.updateMatrix();
      instChairLegs.setMatrixAt(i * 4 + li, dummy.matrix);
    });

    // Rounded backpack on chair backrest
    dummy.position.set(s.seatX, CHAIR_SEAT_HEIGHT + 0.18, s.seatZ + 0.255);
    dummy.updateMatrix();
    instBags.setMatrixAt(i, dummy.matrix);
    tmpColor.set(bagColors[i % bagColors.length]);
    instBags.setColorAt(i, tmpColor);

    // Desktop exam paper (hide Dika's instance since Dika has a dedicated hero paper!)
    if (s.keyId === 'dika') {
      dummy.scale.set(0.0001, 0.0001, 0.0001);
    } else {
      dummy.position.set(s.deskX - 0.02, DESK_HEIGHT + 0.005, s.deskZ + 0.02);
      dummy.rotation.set(0, ((i * 37) % 11 - 5) * 0.02, 0);
      dummy.scale.set(1, 1, 1);
    }
    dummy.updateMatrix();
    instPapers.setMatrixAt(i, dummy.matrix);
  });

  instDeskTops.instanceMatrix.needsUpdate = true;
  instDeskDrawers.instanceMatrix.needsUpdate = true;
  instDeskLegs.instanceMatrix.needsUpdate = true;
  instChairSeats.instanceMatrix.needsUpdate = true;
  instChairBacks.instanceMatrix.needsUpdate = true;
  instChairLegs.instanceMatrix.needsUpdate = true;
  instBags.instanceMatrix.needsUpdate = true;
  if (instBags.instanceColor) instBags.instanceColor.needsUpdate = true;
  instPapers.instanceMatrix.needsUpdate = true;

  setA.add(
    instDeskTops,
    instDeskDrawers,
    instDeskLegs,
    instChairSeats,
    instChairBacks,
    instChairLegs,
    instBags,
    instPapers,
  );

  // Hero Dika Desk Paper + Pencil (for Scene 02A close-up insert)
  const dikaSeat = seats.find((s) => s.keyId === 'dika')!;
  const dikaDeskPaper = new THREE.Group();
  dikaDeskPaper.position.set(dikaSeat.deskX - 0.02, DESK_HEIGHT + 0.007, dikaSeat.deskZ + 0.02);
  const heroPaperGeo = new THREE.PlaneGeometry(0.26, 0.36);
  heroPaperGeo.rotateX(-Math.PI / 2);
  disposables.push(heroPaperGeo);
  const heroPaperMesh = new THREE.Mesh(heroPaperGeo, deskPaperMat);
  dikaDeskPaper.add(heroPaperMesh);
  setA.add(dikaDeskPaper);

  const dikaDeskPencil = new THREE.Group();
  dikaDeskPencil.position.set(dikaSeat.deskX + 0.17, DESK_HEIGHT + 0.015, dikaSeat.deskZ + 0.06);
  const dpBodyGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.20, 8);
  dpBodyGeo.rotateX(Math.PI / 2);
  const dpTipGeo = new THREE.ConeGeometry(0.007, 0.03, 8);
  dpTipGeo.rotateX(-Math.PI / 2);
  disposables.push(dpBodyGeo, dpTipGeo);
  const dpBody = new THREE.Mesh(dpBodyGeo, mkToon('#eab308'));
  const dpTip = new THREE.Mesh(dpTipGeo, mkToon('#1e293b'));
  dpTip.position.z = -0.115;
  dikaDeskPencil.add(dpBody, dpTip);
  dikaDeskPencil.rotation.y = 0.28;
  setA.add(dikaDeskPencil);

  // ==========================================================================
  // SET B: CORRIDOR (2.2m W x 9.0m L x 3.0m H, Cool Neon Lighting)
  // ==========================================================================
  const setB = new THREE.Group();
  setB.name = 'SetB_Corridor';
  setB.visible = false;

  const corrFloorTex = makeFloorTileTexture('#dce4ee', '#cfd9e6', '#94a3b8', 4, 16);
  disposables.push(corrFloorTex);
  const corrFloorGeo = new THREE.BoxGeometry(2.6, 0.16, 9.4);
  const corrCeilGeo = new THREE.BoxGeometry(2.6, 0.12, 9.4);
  const corrEndGeo = new THREE.BoxGeometry(2.4, 3.0, 0.16);
  disposables.push(corrFloorGeo, corrCeilGeo, corrEndGeo);

  const corrFloor = new THREE.Mesh(corrFloorGeo, mkToon('#ffffff', { map: corrFloorTex }));
  corrFloor.position.set(0, -0.08, 0);
  corrFloor.receiveShadow = true;
  const corrSheenGeo = new THREE.PlaneGeometry(2.3, 9.0);
  corrSheenGeo.rotateX(-Math.PI / 2);
  disposables.push(corrSheenGeo);
  const corrSheen = new THREE.Mesh(corrSheenGeo, floorSheenMat);
  corrSheen.position.set(0, 0.003, 0);
  corrSheen.userData.isNonSolid = true;
  const corrCeil = new THREE.Mesh(corrCeilGeo, mkToon('#e2e8f0'));
  corrCeil.position.set(0, 3.06, 0);
  const corrEndN = new THREE.Mesh(corrEndGeo, mkToon('#cbd5e1'));
  corrEndN.position.set(0, 1.5, -4.5);
  const corrEndS = new THREE.Mesh(corrEndGeo, mkToon('#cbd5e1'));
  corrEndS.position.set(0, 1.5, 4.5);
  setB.add(corrFloor, corrSheen, corrCeil, corrEndN, corrEndS);

  // Left Wall (x = -1.1): Long corridor reflective glass windows
  const corrWinLowGeo = new THREE.BoxGeometry(0.14, 1.05, 9.0);
  const corrWinTopGeo = new THREE.BoxGeometry(0.14, 0.45, 9.0);
  const corrPostGeo = new THREE.BoxGeometry(0.12, 1.6, 0.12);
  const corrGlassGeo = new THREE.PlaneGeometry(8.8, 1.55);
  disposables.push(corrWinLowGeo, corrWinTopGeo, corrPostGeo, corrGlassGeo);
  const cwLow = new THREE.Mesh(corrWinLowGeo, mkToon('#cbd5e1'));
  cwLow.position.set(-1.1, 0.525, 0);
  const cwTop = new THREE.Mesh(corrWinTopGeo, mkToon('#e2e8f0'));
  cwTop.position.set(-1.1, 2.775, 0);
  const corrGlass = new THREE.Mesh(corrGlassGeo, windowGlassMat);
  corrGlass.rotation.y = Math.PI / 2;
  corrGlass.position.set(-1.12, 1.8, 0);
  corrGlass.userData.isNonSolid = true;
  setB.add(cwLow, cwTop, corrGlass);
  for (let z = -3.6; z <= 3.6; z += 1.45) {
    const post = new THREE.Mesh(corrPostGeo, steelMat);
    post.position.set(-1.1, 1.8, z);
    setB.add(post);
  }

  // Right Wall (x = +1.1): Classroom wall with recessed Glass Peep-Door at z = 0.2!
  const corrRW1Geo = new THREE.BoxGeometry(0.16, 3.0, 4.3);
  const corrRW2Geo = new THREE.BoxGeometry(0.16, 3.0, 3.85);
  const corrRHeaderGeo = new THREE.BoxGeometry(0.16, 0.9, 0.96);
  disposables.push(corrRW1Geo, corrRW2Geo, corrRHeaderGeo);
  const crw1 = new THREE.Mesh(corrRW1Geo, mkToon('#e2e8f0'));
  crw1.position.set(1.1, 1.5, -2.4);
  const crw2 = new THREE.Mesh(corrRW2Geo, mkToon('#e2e8f0'));
  crw2.position.set(1.1, 1.5, 2.6);
  const crwHead = new THREE.Mesh(corrRHeaderGeo, mkToon('#e2e8f0'));
  crwHead.position.set(1.1, 2.55, 0.2);
  setB.add(crw1, crw2, crwHead);

  // Corridor door frame + recessed glass pane at x = 1.08, z = 0.2, y = 1.42
  const cdLow = new THREE.Mesh(doorLowerGeo, doorMat);
  cdLow.position.set(1.08, 0.575, 0.2);
  const cdTop = new THREE.Mesh(doorTopGeo, doorMat);
  cdTop.position.set(1.08, 1.92, 0.2);
  const cdSide1 = new THREE.Mesh(doorSideGeo, doorMat);
  cdSide1.position.set(1.08, 1.445, -0.115);
  const cdSide2 = new THREE.Mesh(doorSideGeo, doorMat);
  cdSide2.position.set(1.08, 1.445, 0.515);
  const cdGlass = new THREE.Mesh(doorPaneGeo, windowGlassMat);
  cdGlass.rotation.y = Math.PI / 2;
  cdGlass.position.set(1.08, 1.445, 0.2);
  cdGlass.userData.isNonSolid = true;
  // Dark interior backdrop behind door glass so Dika's face pops crisply
  const behindDoorGeo = new THREE.BoxGeometry(0.1, 2.6, 2.2);
  disposables.push(behindDoorGeo);
  const behindDoorWall = new THREE.Mesh(behindDoorGeo, mkToon('#475569'));
  behindDoorWall.position.set(2.15, 1.3, 0.2);
  setB.add(cdLow, cdTop, cdSide1, cdSide2, cdGlass, behindDoorWall);

  // Fluorescent ceiling tubes
  const tubeGeo = new THREE.BoxGeometry(0.16, 0.05, 1.2);
  const tubeMat = new THREE.MeshBasicMaterial({ color: '#eff6ff' });
  disposables.push(tubeGeo, tubeMat);
  for (const tz of [-2.4, 0, 2.4]) {
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    tube.position.set(0, 2.96, tz);
    setB.add(tube);
  }

  // ==========================================================================
  // SET C: SIMPLE COZY TEACHER'S OFFICE ROOM (3.4m x 3.4m x 3.0m, well-lit!)
  // ==========================================================================
  const setC = new THREE.Group();
  setC.name = 'SetC_TeacherOffice';
  setC.visible = false;

  const offFloorTex = makeFloorTileTexture('#c8a882', '#be9b74', '#8f6f4c', 6, 6);
  disposables.push(offFloorTex);
  const offFloorGeo = new THREE.BoxGeometry(3.6, 0.16, 3.6);
  const offWallGeo = new THREE.BoxGeometry(3.4, 3.0, 0.14);
  const offWainscotGeo = new THREE.BoxGeometry(3.38, 0.92, 0.04);
  const offWallMat = mkToon('#e5ddd0'); // Warm cozy cream plaster (never total darkness!)
  const offWainscotMat = mkToon('#a47c54'); // Warm wood paneling
  const offFloorMat = mkToon('#ffffff', { map: offFloorTex });
  disposables.push(offFloorGeo, offWallGeo, offWainscotGeo);

  const offFloor = new THREE.Mesh(offFloorGeo, offFloorMat);
  offFloor.position.set(0, -0.08, 0);
  offFloor.receiveShadow = true;
  const offBackWall = new THREE.Mesh(offWallGeo, offWallMat);
  offBackWall.position.set(0, 1.5, -1.55);
  offBackWall.receiveShadow = true;
  const offBackWain = new THREE.Mesh(offWainscotGeo, offWainscotMat);
  offBackWain.position.set(0, 0.46, -1.46);
  const offRightWall = new THREE.Mesh(offWallGeo, offWallMat);
  offRightWall.rotation.y = Math.PI / 2;
  offRightWall.position.set(1.55, 1.5, 0);
  const offRightWain = new THREE.Mesh(offWainscotGeo, offWainscotMat);
  offRightWain.rotation.y = Math.PI / 2;
  offRightWain.position.set(1.46, 0.46, 0);
  const offFrontWall = new THREE.Mesh(offWallGeo, offWallMat);
  offFrontWall.position.set(0, 1.5, 1.60);
  setC.add(offFloor, offBackWall, offBackWain, offRightWall, offRightWain, offFrontWall);

  // Simple cozy wall bookshelf / cabinet + corkboard on back-left wall
  const offBookcase = new THREE.Group();
  offBookcase.position.set(-0.92, 0, -1.32);
  const bcFrameGeo = new THREE.BoxGeometry(0.76, 1.55, 0.28);
  const bcShelfGeo = new THREE.BoxGeometry(0.68, 0.035, 0.25);
  const bcBookGeo = new THREE.BoxGeometry(0.055, 0.22, 0.18);
  disposables.push(bcFrameGeo, bcShelfGeo, bcBookGeo);
  const bcFrame = new THREE.Mesh(bcFrameGeo, darkWoodMat);
  bcFrame.position.y = 0.775;
  offBookcase.add(bcFrame);
  const bookColors = ['#dc2626', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0284c7'];
  for (let row = 0; row < 3; row++) {
    const shY = 0.42 + row * 0.42;
    const sh = new THREE.Mesh(bcShelfGeo, deskWoodMat);
    sh.position.set(0, shY, 0.02);
    offBookcase.add(sh);
    for (let bi = 0; bi < 7; bi++) {
      const bk = new THREE.Mesh(bcBookGeo, mkToon(bookColors[(row * 3 + bi) % bookColors.length]));
      bk.position.set(-0.24 + bi * 0.072, shY + 0.125, 0.04);
      bk.rotation.z = bi === 6 ? 0.14 : 0;
      offBookcase.add(bk);
    }
  }
  setC.add(offBookcase);

  // Simple hanging ceiling lamp + warm ambient room fill light (so Set C is ALWAYS clearly visible!)
  const offCeilShadeGeo = new THREE.ConeGeometry(0.24, 0.16, 16, 1, true);
  const offCeilBulbGeo = new THREE.SphereGeometry(0.06, 12, 10);
  const offCeilBulbMat = new THREE.MeshBasicMaterial({ color: '#fff3cf' });
  disposables.push(offCeilShadeGeo, offCeilBulbGeo, offCeilBulbMat);
  const offCeilShade = new THREE.Mesh(offCeilShadeGeo, mkToon('#e2e8f0'));
  offCeilShade.position.set(0, 2.75, -0.05);
  const offCeilBulb = new THREE.Mesh(offCeilBulbGeo, offCeilBulbMat);
  offCeilBulb.position.set(0, 2.68, -0.05);
  const officeRoomLight = new THREE.PointLight('#ffefd6', 3.4, 10.0, 1.1);
  officeRoomLight.position.set(0.18, 2.48, 0.35);
  setC.add(offCeilShade, offCeilBulb, officeRoomLight);

  // Left Wall with Cozy Evening Window (x = -1.55)
  const nwLowGeo = new THREE.BoxGeometry(0.14, 1.0, 3.4);
  const nwTopGeo = new THREE.BoxGeometry(0.14, 0.6, 3.4);
  const nwSideGeo = new THREE.BoxGeometry(0.14, 1.4, 0.90);
  const nwFrameBarGeo = new THREE.BoxGeometry(0.18, 0.06, 1.56);
  const nwFrameVertGeo = new THREE.BoxGeometry(0.18, 1.44, 0.06);
  const nightSkyGeo = new THREE.PlaneGeometry(2.0, 1.8);
  const nightSkyMat = new THREE.MeshBasicMaterial({ color: '#1b2f5c' });
  disposables.push(nwLowGeo, nwTopGeo, nwSideGeo, nwFrameBarGeo, nwFrameVertGeo, nightSkyGeo, nightSkyMat);
  const nwLow = new THREE.Mesh(nwLowGeo, offWallMat);
  nwLow.position.set(-1.55, 0.5, 0);
  const nwTop = new THREE.Mesh(nwTopGeo, offWallMat);
  nwTop.position.set(-1.55, 2.7, 0);
  const nwSide1 = new THREE.Mesh(nwSideGeo, offWallMat);
  nwSide1.position.set(-1.55, 1.7, -1.20);
  const nwSide2 = new THREE.Mesh(nwSideGeo, offWallMat);
  nwSide2.position.set(-1.55, 1.7, 1.20);
  const nwSill = new THREE.Mesh(nwFrameBarGeo, darkWoodMat);
  nwSill.position.set(-1.53, 1.02, 0);
  const nwCrossH = new THREE.Mesh(nwFrameBarGeo, darkWoodMat);
  nwCrossH.position.set(-1.53, 1.70, 0);
  const nwCrossV = new THREE.Mesh(nwFrameVertGeo, darkWoodMat);
  nwCrossV.position.set(-1.53, 1.70, 0);
  const nightSky = new THREE.Mesh(nightSkyGeo, nightSkyMat);
  nightSky.rotation.y = Math.PI / 2;
  nightSky.position.set(-1.74, 1.7, 0);
  const nightGlass = new THREE.Mesh(nightSkyGeo, windowGlassMat);
  nightGlass.rotation.y = Math.PI / 2;
  nightGlass.position.set(-1.54, 1.7, 0);
  nightGlass.userData.isNonSolid = true;
  setC.add(nwLow, nwTop, nwSide1, nwSide2, nwSill, nwCrossH, nwCrossV, nightSky, nightGlass);

  // Small Trophy Shelf behind desk on back wall (Scene 15B callback to Scene 01!)
  const offShelfGroup = new THREE.Group();
  offShelfGroup.position.set(0.68, 1.48, -1.32);
  const offShelfGeo = new THREE.BoxGeometry(0.95, 0.05, 0.24);
  disposables.push(offShelfGeo);
  const offShelfPlank = new THREE.Mesh(offShelfGeo, darkWoodMat);
  offShelfGroup.add(offShelfPlank);
  for (let i = 0; i < 3; i++) {
    const tr = makeGoldTrophy(goldMat, darkWoodMat, disposables);
    tr.position.set(-0.28 + i * 0.28, 0.025, 0);
    tr.scale.setScalar(0.95 + (i === 1 ? 0.18 : 0));
    offShelfGroup.add(tr);
  }
  setC.add(offShelfGroup);

  // Office Desk (center z = 0.08, height 0.74m) + Chair (z = -0.52)
  const offDeskGroup = new THREE.Group();
  offDeskGroup.position.set(0, 0, 0.08);
  const odTopGeo = new THREE.BoxGeometry(1.36, 0.06, 0.72);
  const odSideGeo = new THREE.BoxGeometry(0.08, 0.72, 0.66);
  const odBackGeo = new THREE.BoxGeometry(1.24, 0.60, 0.05);
  disposables.push(odTopGeo, odSideGeo, odBackGeo);
  const odTop = new THREE.Mesh(odTopGeo, darkWoodMat);
  odTop.position.y = 0.72;
  odTop.receiveShadow = true;
  odTop.castShadow = true;
  const odSideL = new THREE.Mesh(odSideGeo, darkWoodMat);
  odSideL.position.set(-0.62, 0.36, 0);
  const odSideR = new THREE.Mesh(odSideGeo, darkWoodMat);
  odSideR.position.set(0.62, 0.36, 0);
  const odBack = new THREE.Mesh(odBackGeo, darkWoodMat);
  odBack.position.set(0, 0.38, 0.30);
  offDeskGroup.add(odTop, odSideL, odSideR, odBack);
  setC.add(offDeskGroup);
  colliders.push({
    id: 'office_desk',
    label: 'Meja Ruang Guru',
    kind: 'equipment',
    object: offDeskGroup,
    useSubMeshes: true,
  });

  // Teacher's Office Chair
  const offChair = new THREE.Group();
  offChair.position.set(0, 0, -0.52);
  const ocSeatGeo = new THREE.BoxGeometry(0.46, 0.06, 0.44);
  const ocBackGeo = new THREE.BoxGeometry(0.46, 0.44, 0.06);
  const ocStemGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.42, 10);
  const ocBaseGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.04, 14);
  disposables.push(ocSeatGeo, ocBackGeo, ocStemGeo, ocBaseGeo);
  const ocMat = mkToon('#1e293b');
  const ocSeat = new THREE.Mesh(ocSeatGeo, ocMat);
  ocSeat.position.y = 0.45;
  const ocBack = new THREE.Mesh(ocBackGeo, ocMat);
  ocBack.position.set(0, 0.68, -0.20);
  const ocStem = new THREE.Mesh(ocStemGeo, steelMat);
  ocStem.position.y = 0.22;
  const ocBase = new THREE.Mesh(ocBaseGeo, steelMat);
  ocBase.position.y = 0.02;
  offChair.add(ocSeat, ocBack, ocStem, ocBase);
  setC.add(offChair);

  // Articulated Warm Desk Lamp (on desk left: x = -0.50, y = 0.75, z = 0.22)
  const lampGroup = new THREE.Group();
  lampGroup.position.set(-0.50, 0.75, 0.22);
  const lBaseGeo = new THREE.CylinderGeometry(0.09, 0.10, 0.03, 16);
  const lArm1Geo = new THREE.CylinderGeometry(0.012, 0.014, 0.34, 8);
  const lShadeGeo = new THREE.ConeGeometry(0.11, 0.15, 16, 1, true);
  const lBulbGeo = new THREE.SphereGeometry(0.038, 12, 10);
  const officeLampBulbMat = new THREE.MeshBasicMaterial({ color: '#ffdf99' });
  disposables.push(lBaseGeo, lArm1Geo, lShadeGeo, lBulbGeo, officeLampBulbMat);
  const lampMetal = mkToon('#1f2937');
  const lBase = new THREE.Mesh(lBaseGeo, lampMetal);
  lBase.position.y = 0.015;
  const lArm1 = new THREE.Mesh(lArm1Geo, lampMetal);
  lArm1.position.set(0.02, 0.17, -0.02);
  lArm1.rotation.z = -0.18;
  const lShade = new THREE.Mesh(lShadeGeo, lampMetal);
  lShade.position.set(0.10, 0.34, -0.04);
  lShade.rotation.z = -0.52;
  const lBulb = new THREE.Mesh(lBulbGeo, officeLampBulbMat);
  lBulb.position.set(0.11, 0.31, -0.04);
  lampGroup.add(lBase, lArm1, lShade, lBulb);
  setC.add(lampGroup);

  // Focused Yellow Desk SpotLight (#FFD38A with rapid falloff)
  const officeLampSpot = new THREE.SpotLight('#FFD38A', 7.5, 4.2, Math.PI * 0.36, 0.65, 1.8);
  officeLampSpot.position.set(-0.35, 1.15, 0.16);
  officeLampSpot.target.position.set(0.05, 0.75, 0.08);
  setC.add(officeLampSpot, officeLampSpot.target);

  // Stack of 32 Exam Papers (thickness ~0.024m on desk left) + Active Sheet
  const officePaperStack = new THREE.Group();
  officePaperStack.position.set(-0.24, 0.75, 0.05);
  const stackGeo = new THREE.BoxGeometry(0.24, 0.024, 0.32);
  const stackTopGeo = new THREE.PlaneGeometry(0.24, 0.32);
  stackTopGeo.rotateX(-Math.PI / 2);
  disposables.push(stackGeo, stackTopGeo);
  const stackMesh = new THREE.Mesh(stackGeo, mkToon('#f1f5f9'));
  stackMesh.position.y = 0.012;
  const stackTop = new THREE.Mesh(stackTopGeo, deskPaperMat);
  stackTop.position.y = 0.026;
  officePaperStack.add(stackMesh, stackTop);
  setC.add(officePaperStack);

  const officeActivePaper = new THREE.Mesh(stackTopGeo, deskPaperMat);
  officeActivePaper.position.set(0.08, 0.755, 0.08);
  officeActivePaper.rotation.y = -0.06;
  setC.add(officeActivePaper);

  // Fanning Deck of 10 Red-"0" Exam Sheets (Scene 14!)
  const officeFanningPapers = new THREE.Group();
  officeFanningPapers.position.set(0.04, 0.756, 0.12);
  officeFanningPapers.visible = false;
  const fanSheets: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const sh = new THREE.Mesh(stackTopGeo, deskPaperMat);
    sh.position.set(0, i * 0.0022, 0);
    officeFanningPapers.add(sh);
    fanSheets.push(sh);
  }
  setC.add(officeFanningPapers);

  const updateFanningPapers = (spread: number) => {
    const s = THREE.MathUtils.clamp(spread, 0, 1);
    fanSheets.forEach((sh, idx) => {
      const frac = (idx / (fanSheets.length - 1)) - 0.5; // -0.5..+0.5
      sh.position.set(frac * 0.62 * s, idx * 0.0024, Math.abs(frac) * 0.08 * s);
      sh.rotation.y = -frac * 0.62 * s;
    });
  };

  // Sling bag resting on right corner of office desk for Scene 17 pack-up
  const officeDeskBag = new THREE.Group();
  officeDeskBag.position.set(0.46, 0.85, 0.08);
  const obGeo = new THREE.CapsuleGeometry(0.11, 0.15, 6, 12);
  obGeo.rotateZ(Math.PI / 2);
  obGeo.scale(1.0, 1.0, 0.45);
  disposables.push(obGeo);
  const obMesh = new THREE.Mesh(obGeo, mkToon('#6b4226'));
  officeDeskBag.add(obMesh);
  setC.add(officeDeskBag);

  // ==========================================================================
  // SET D: SCHOOL EXTERIOR (2-Story Facade, Flagpole, 3 Rounded Trees, Sky Dome)
  // ==========================================================================
  const setD = new THREE.Group();
  setD.name = 'SetD_Exterior';
  setD.visible = false;

  // Extended Schoolyard Ground & Courtyard (zero floating void!)
  const yardGeo = new THREE.CircleGeometry(42, 32);
  yardGeo.rotateX(-Math.PI / 2);
  const courtGeo = new THREE.BoxGeometry(16, 0.04, 16);
  const pathGeo = new THREE.BoxGeometry(3.4, 0.05, 14);
  disposables.push(yardGeo, courtGeo, pathGeo);
  const yard = new THREE.Mesh(yardGeo, mkToon('#86b065'));
  yard.position.y = -0.02;
  yard.receiveShadow = true;
  const court = new THREE.Mesh(courtGeo, mkToon('#d6cfc2'));
  court.position.set(0, 0.0, 1.5);
  court.receiveShadow = true;
  const path = new THREE.Mesh(pathGeo, mkToon('#e7e0d4'));
  path.position.set(0, 0.005, 4.5);
  setD.add(yard, court, path);

  // Animated Procedural Cloud Sky Dome (Blue -> Warm Morning Peach with drifting clouds & sun halo)
  const skyDomeGeo = new THREE.SphereGeometry(38, 32, 22);
  const exteriorSky = createBackdropShader('#3f86d4', '#ffdbb8', {
    cloudOpacity: 0.95,
    sunDir: new THREE.Vector3(-0.52, 0.36, -0.77).normalize(),
  });
  disposables.push(skyDomeGeo, exteriorSky.material);
  const skyDome = new THREE.Mesh(skyDomeGeo, exteriorSky.material);
  setD.add(skyDome);

  // Detailed Two-Story Indonesian School Building Facade with Open Entrance & Recessed Interior Hallway (z = -6.5)
  const bldgGroup = new THREE.Group();
  bldgGroup.name = 'ExteriorSchoolBuilding';
  bldgGroup.position.set(0, 0, -6.5);

  const wallCream = mkToon('#f4ede0');
  const trimSand = mkToon('#d9c8ac');
  const roofTerracotta = mkToon('#b45309');
  const roofRidgeMat = mkToon('#92400e');
  const pillarCream = mkToon('#fbf8f1');
  const hallFloorMat = mkToon('#ece5d6');
  const hallWallMat = mkToon('#e4dac8');
  const stepStoneMat = mkToon('#cbc3b4');
  const railMat = mkToon('#475569');

  // Ground-floor LEFT & RIGHT wings (leaving a real 2.6m-wide open entrance archway in the center!)
  const wingGeo = new THREE.BoxGeometry(6.7, 3.6, 5.4);
  const upperStoryGeo = new THREE.BoxGeometry(16.0, 3.6, 5.4);
  const bRoofGeo = new THREE.ConeGeometry(12.4, 3.0, 4);
  bRoofGeo.rotateY(Math.PI / 4);
  bRoofGeo.scale(1.06, 1.0, 0.48);
  const roofRidgeGeo = new THREE.BoxGeometry(10.6, 0.24, 0.26);
  const bBalconyGeo = new THREE.BoxGeometry(16.4, 0.26, 1.15);
  const corniceGeo = new THREE.BoxGeometry(16.5, 0.22, 5.8);
  const porchCanopyGeo = new THREE.BoxGeometry(4.6, 0.28, 2.25);
  const porchPedimentGeo = new THREE.ConeGeometry(2.5, 1.05, 3);
  porchPedimentGeo.rotateY(Math.PI / 6);
  porchPedimentGeo.scale(1.15, 0.85, 0.35);
  const colGeo = new THREE.CylinderGeometry(0.15, 0.17, 3.45, 14);
  const colCapGeo = new THREE.BoxGeometry(0.42, 0.16, 0.42);
  const step1Geo = new THREE.BoxGeometry(4.6, 0.12, 2.55);
  const step2Geo = new THREE.BoxGeometry(4.2, 0.12, 2.10);
  const bWinGlassGeo = new THREE.BoxGeometry(1.12, 1.38, 0.08);
  const bWinFrameHGeo = new THREE.BoxGeometry(1.26, 0.10, 0.16);
  const bWinFrameVGeo = new THREE.BoxGeometry(0.10, 1.50, 0.16);
  const bWinMullionGeo = new THREE.BoxGeometry(0.05, 1.36, 0.12);
  const bWinSillGeo = new THREE.BoxGeometry(1.36, 0.10, 0.26);
  disposables.push(
    wingGeo,
    upperStoryGeo,
    bRoofGeo,
    roofRidgeGeo,
    bBalconyGeo,
    corniceGeo,
    porchCanopyGeo,
    porchPedimentGeo,
    colGeo,
    colCapGeo,
    step1Geo,
    step2Geo,
    bWinGlassGeo,
    bWinFrameHGeo,
    bWinFrameVGeo,
    bWinMullionGeo,
    bWinSillGeo,
  );

  // Left & right ground wings (x = -4.65 and +4.65 -> inner gap from -1.30 to +1.30!)
  const wingL = new THREE.Mesh(wingGeo, wallCream);
  wingL.position.set(-4.65, 1.8, 0);
  wingL.castShadow = true;
  wingL.receiveShadow = true;
  const wingR = new THREE.Mesh(wingGeo, wallCream);
  wingR.position.set(4.65, 1.8, 0);
  wingR.castShadow = true;
  wingR.receiveShadow = true;

  // Second story + terracotta pitched roof + ridge + horizontal trim bands
  const upperStory = new THREE.Mesh(upperStoryGeo, wallCream);
  upperStory.position.set(0, 5.4, 0);
  upperStory.castShadow = true;
  upperStory.receiveShadow = true;
  const bRoof = new THREE.Mesh(bRoofGeo, roofTerracotta);
  bRoof.position.set(0, 8.65, 0);
  const roofRidge = new THREE.Mesh(roofRidgeGeo, roofRidgeMat);
  roofRidge.position.set(0, 10.10, 0);
  const balcony = new THREE.Mesh(bBalconyGeo, trimSand);
  balcony.position.set(0, 3.60, 2.95);
  const cornice = new THREE.Mesh(corniceGeo, trimSand);
  cornice.position.set(0, 7.15, 0);
  bldgGroup.add(wingL, wingR, upperStory, bRoof, roofRidge, balcony, cornice);

  // Second-floor balcony guardrail + balusters
  const railTopGeo = new THREE.BoxGeometry(16.2, 0.07, 0.08);
  const balusterGeo = new THREE.BoxGeometry(0.06, 0.92, 0.06);
  disposables.push(railTopGeo, balusterGeo);
  const railTop = new THREE.Mesh(railTopGeo, railMat);
  railTop.position.set(0, 4.58, 3.46);
  const railMid = new THREE.Mesh(railTopGeo, railMat);
  railMid.position.set(0, 4.10, 3.46);
  bldgGroup.add(railTop, railMid);
  for (let bx = -7.8; bx <= 7.81; bx += 0.78) {
    const bal = new THREE.Mesh(balusterGeo, railMat);
    bal.position.set(bx, 4.12, 3.46);
    bldgGroup.add(bal);
  }

  // Open Entrance Porch Canopy, Steps & 4 Detailed Colonnade Pillars (NO solid blocking box!)
  const step1 = new THREE.Mesh(step1Geo, stepStoneMat);
  step1.position.set(0, 0.06, 3.45);
  step1.receiveShadow = true;
  const step2 = new THREE.Mesh(step2Geo, stepStoneMat);
  step2.position.set(0, 0.18, 3.22);
  step2.receiveShadow = true;
  const porchCanopy = new THREE.Mesh(porchCanopyGeo, trimSand);
  porchCanopy.position.set(0, 3.58, 3.72);
  porchCanopy.castShadow = true;
  const porchTrimGeo = new THREE.BoxGeometry(4.85, 0.14, 2.45);
  disposables.push(porchTrimGeo);
  const porchTrim = new THREE.Mesh(porchTrimGeo, roofTerracotta);
  porchTrim.position.set(0, 3.78, 3.72);
  const pediment = new THREE.Mesh(porchPedimentGeo, roofTerracotta);
  pediment.position.set(0, 4.28, 4.55);
  bldgGroup.add(step1, step2, porchCanopy, porchTrim, pediment);

  for (const cx of [-2.02, -1.48, 1.48, 2.02]) {
    const col = new THREE.Mesh(colGeo, pillarCream);
    col.position.set(cx, 1.85, 4.52);
    col.castShadow = true;
    const capBot = new THREE.Mesh(colCapGeo, trimSand);
    capBot.position.set(cx, 0.24, 4.52);
    const capTop = new THREE.Mesh(colCapGeo, trimSand);
    capTop.position.set(cx, 3.45, 4.52);
    bldgGroup.add(col, capBot, capTop);
  }

  // ==========================================================================
  // VISIBLE RECESSED INTERIOR SCHOOL HALLWAY + PROPPED-OPEN DOUBLE GLASS DOORS!
  // ==========================================================================
  const hallFloorGeo = new THREE.BoxGeometry(2.75, 0.16, 5.6);
  const hallCeilGeo = new THREE.BoxGeometry(2.75, 0.12, 5.6);
  const hallSideGeo = new THREE.BoxGeometry(0.14, 3.55, 5.6);
  const hallBackGeo = new THREE.BoxGeometry(2.75, 3.55, 0.14);
  const hallWainGeo = new THREE.BoxGeometry(0.18, 1.0, 5.4);
  const hallLampGeo = new THREE.BoxGeometry(0.95, 0.06, 0.22);
  const hallLampMat = new THREE.MeshBasicMaterial({ color: '#fffef2' });
  const hallInnerDoorGeo = new THREE.BoxGeometry(0.08, 2.15, 0.92);
  const hallArchTopGeo = new THREE.BoxGeometry(2.75, 0.80, 0.24);
  disposables.push(
    hallFloorGeo,
    hallCeilGeo,
    hallSideGeo,
    hallBackGeo,
    hallWainGeo,
    hallLampGeo,
    hallLampMat,
    hallInnerDoorGeo,
    hallArchTopGeo,
  );

  const hallFloor = new THREE.Mesh(hallFloorGeo, hallFloorMat);
  hallFloor.position.set(0, 0.12, 0.0);
  hallFloor.receiveShadow = true;
  const hallCeil = new THREE.Mesh(hallCeilGeo, mkToon('#f8fafc'));
  hallCeil.position.set(0, 3.52, 0.0);
  const hallWallL = new THREE.Mesh(hallSideGeo, hallWallMat);
  hallWallL.position.set(-1.32, 1.8, 0.0);
  const hallWallR = new THREE.Mesh(hallSideGeo, hallWallMat);
  hallWallR.position.set(1.32, 1.8, 0.0);
  const hallWainL = new THREE.Mesh(hallWainGeo, trimSand);
  hallWainL.position.set(-1.26, 0.65, 0.0);
  const hallWainR = new THREE.Mesh(hallWainGeo, trimSand);
  hallWainR.position.set(1.26, 0.65, 0.0);
  const hallBackWall = new THREE.Mesh(hallBackGeo, mkToon('#d9ccb4'));
  hallBackWall.position.set(0, 1.8, -2.62);
  const hallArchHeader = new THREE.Mesh(hallArchTopGeo, wallCream);
  hallArchHeader.position.set(0, 3.20, 2.60);
  bldgGroup.add(
    hallFloor,
    hallCeil,
    hallWallL,
    hallWallR,
    hallWainL,
    hallWainR,
    hallBackWall,
    hallArchHeader,
  );

  // Hallway interior classroom side doors + ceiling fluorescent lights + warm interior PointLight
  for (const hz of [1.2, -0.75]) {
    const hLamp = new THREE.Mesh(hallLampGeo, hallLampMat);
    hLamp.position.set(0, 3.44, hz);
    bldgGroup.add(hLamp);
    const sideDoorL = new THREE.Mesh(hallInnerDoorGeo, doorMat);
    sideDoorL.position.set(-1.24, 1.25, hz);
    const sideDoorR = new THREE.Mesh(hallInnerDoorGeo, doorMat);
    sideDoorR.position.set(1.24, 1.25, hz);
    bldgGroup.add(sideDoorL, sideDoorR);
  }
  // Back hallway noticeboard/window accent for depth
  const backHallWinGeo = new THREE.BoxGeometry(1.3, 1.15, 0.08);
  disposables.push(backHallWinGeo);
  const backHallWin = new THREE.Mesh(backHallWinGeo, mkToon('#bae6fd'));
  backHallWin.position.set(0, 1.95, -2.52);
  bldgGroup.add(backHallWin);

  const hallLight = new THREE.PointLight('#fff4d6', 4.2, 11.5, 1.2);
  hallLight.position.set(0, 2.95, 1.15);
  bldgGroup.add(hallLight);

  // Propped-Open Double Entrance Doors with Glass Panes framing the hallway!
  const bWinMat = createReflectiveGlassShaderMaterial({
    tint: '#7dd3fc',
    opaque: true,
    reflectivity: 0.90,
  }).material;
  disposables.push(bWinMat);

  const entryFrameVGeo = new THREE.BoxGeometry(0.14, 2.82, 0.28);
  const entryFrameTGeo = new THREE.BoxGeometry(2.68, 0.14, 0.28);
  const entryLeafGeo = new THREE.BoxGeometry(1.06, 2.62, 0.08);
  const entryLeafGlassGeo = new THREE.BoxGeometry(0.68, 1.10, 0.10);
  disposables.push(entryFrameVGeo, entryFrameTGeo, entryLeafGeo, entryLeafGlassGeo);

  const efL = new THREE.Mesh(entryFrameVGeo, darkWoodMat);
  efL.position.set(-1.26, 1.48, 2.66);
  const efR = new THREE.Mesh(entryFrameVGeo, darkWoodMat);
  efR.position.set(1.26, 1.48, 2.66);
  const efTop = new THREE.Mesh(entryFrameTGeo, darkWoodMat);
  efTop.position.set(0, 2.84, 2.66);
  bldgGroup.add(efL, efR, efTop);

  // Left door swung open inward/outward revealing the lit hallway!
  const doorHingeL = new THREE.Group();
  doorHingeL.position.set(-1.20, 0.20, 2.66);
  doorHingeL.rotation.y = 1.12;
  const leafL = new THREE.Mesh(entryLeafGeo, doorMat);
  leafL.position.set(0.53, 1.31, 0);
  const leafGlassL = new THREE.Mesh(entryLeafGlassGeo, windowGlassMat);
  leafGlassL.position.set(0.53, 1.72, 0);
  doorHingeL.add(leafL, leafGlassL);

  const doorHingeR = new THREE.Group();
  doorHingeR.position.set(1.20, 0.20, 2.66);
  doorHingeR.rotation.y = -1.12;
  const leafR = new THREE.Mesh(entryLeafGeo, doorMat);
  leafR.position.set(-0.53, 1.31, 0);
  const leafGlassR = new THREE.Mesh(entryLeafGlassGeo, windowGlassMat);
  leafGlassR.position.set(-0.53, 1.72, 0);
  doorHingeR.add(leafR, leafGlassR);
  bldgGroup.add(doorHingeL, doorHingeR);

  // Detailed Framed Reflective Windows with Mullions & Sills (Ground + 2nd Floor!)
  const addFramedWindow = (wx: number, wy: number, wz: number) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    const glass = new THREE.Mesh(bWinGlassGeo, bWinMat);
    const topBar = new THREE.Mesh(bWinFrameHGeo, darkWoodMat);
    topBar.position.y = 0.72;
    const botBar = new THREE.Mesh(bWinSillGeo, trimSand);
    botBar.position.set(0, -0.74, 0.06);
    const leftBar = new THREE.Mesh(bWinFrameVGeo, darkWoodMat);
    leftBar.position.x = -0.58;
    const rightBar = new THREE.Mesh(bWinFrameVGeo, darkWoodMat);
    rightBar.position.x = 0.58;
    const midV = new THREE.Mesh(bWinMullionGeo, darkWoodMat);
    midV.position.z = 0.02;
    wg.add(glass, topBar, botBar, leftBar, rightBar, midV);
    bldgGroup.add(wg);
  };

  for (const wx of [-6.2, -3.6, 3.6, 6.2]) {
    addFramedWindow(wx, 1.85, 2.72);
  }
  for (const wx of [-6.2, -3.6, 0.0, 3.6, 6.2]) {
    addFramedWindow(wx, 5.35, 2.72);
  }

  setD.add(bldgGroup);

  // Flagpole + Waving Red-White Flag
  const poleGeo = new THREE.CylinderGeometry(0.04, 0.06, 6.8, 10);
  const poleBaseGeo = new THREE.CylinderGeometry(0.38, 0.45, 0.35, 8);
  const exteriorFlagGeo = new THREE.PlaneGeometry(1.35, 0.85, 14, 6);
  const flagCanvas = create2dCanvas(128, 80);
  const fCtx = get2dContext(flagCanvas);
  fCtx.fillStyle = '#dc2626';
  fCtx.fillRect(0, 0, 128, 40);
  fCtx.fillStyle = '#f8fafc';
  fCtx.fillRect(0, 40, 128, 40);
  const flagTex = createCanvasTexture(flagCanvas);
  flagTex.colorSpace = THREE.SRGBColorSpace;
  const flagMat = new THREE.MeshToonMaterial({
    map: flagTex,
    gradientMap: toonGrad,
    side: THREE.DoubleSide,
  });
  disposables.push(poleGeo, poleBaseGeo, exteriorFlagGeo, flagTex, flagMat);

  const flagGroup = new THREE.Group();
  flagGroup.position.set(-2.35, 0, 1.6);
  const pole = new THREE.Mesh(poleGeo, mkToon('#e2e8f0'));
  pole.position.y = 3.4;
  const poleBase = new THREE.Mesh(poleBaseGeo, mkToon('#cbd5e1'));
  poleBase.position.y = 0.175;
  const flagMesh = new THREE.Mesh(exteriorFlagGeo, flagMat);
  flagMesh.position.set(0.68, 6.15, 0);
  flagGroup.add(pole, poleBase, flagMesh);
  setD.add(flagGroup);

  // 3 Multi-part Rounded Cartoon Trees
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 10);
  const crownGeo = new THREE.SphereGeometry(1.05, 16, 12);
  disposables.push(trunkGeo, crownGeo);
  const treeSpecs: [number, number, number, string][] = [
    [-5.4, -1.8, 1.05, '#4d9a4a'],
    [5.1, -1.2, 1.12, '#3d8b40'],
    [4.4, 3.6, 0.92, '#5ca856'],
  ];
  treeSpecs.forEach(([tx, tz, sc, col]) => {
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    tg.scale.setScalar(sc);
    const tr = new THREE.Mesh(trunkGeo, darkWoodMat);
    tr.position.y = 1.1;
    tr.castShadow = true;
    const leafMat = mkToon(col);
    const c1 = new THREE.Mesh(crownGeo, leafMat);
    c1.position.set(0, 2.75, 0);
    c1.castShadow = true;
    const c2 = new THREE.Mesh(crownGeo, leafMat);
    c2.scale.setScalar(0.76);
    c2.position.set(-0.68, 2.35, 0.25);
    const c3 = new THREE.Mesh(crownGeo, leafMat);
    c3.scale.setScalar(0.72);
    c3.position.set(0.64, 2.42, -0.22);
    tg.add(tr, c1, c2, c3);
    setD.add(tg);
  });

  // Perimeter School Fence + Open Entrance Pillars
  const pillarGeo = new THREE.BoxGeometry(0.45, 2.0, 0.45);
  const fenceGeo = new THREE.BoxGeometry(10.0, 1.35, 0.15);
  disposables.push(pillarGeo, fenceGeo);
  const pillarMat = mkToon('#e7dcc8');
  for (const px of [-2.2, 2.2]) {
    const pil = new THREE.Mesh(pillarGeo, pillarMat);
    pil.position.set(px, 1.0, 9.5);
    setD.add(pil);
  }
  const fL = new THREE.Mesh(fenceGeo, pillarMat);
  fL.position.set(-7.4, 0.675, 9.5);
  const fR = new THREE.Mesh(fenceGeo, pillarMat);
  fR.position.set(7.4, 0.675, 9.5);
  setD.add(fL, fR);

  // 6 Full Articulated Stickman Students Walking Into School Along Spaced Non-Colliding Lanes
  const exteriorWalkers: SchoolSetsBundle['exteriorWalkers'] = [];
  const laneX = [-1.95, -1.15, -0.35, 0.55, 1.35, 2.15];
  const laneZ = [8.2, 5.5, 3.1, 6.8, 4.2, 2.2];
  laneX.forEach((lx, i) => {
    const baseSpec = createDeterministicExtraSpec(40 + i * 3);
    const rig = new SchoolCharacterRig(
      {
        ...baseSpec,
        id: `ext_walker_${i + 1}`,
        name: `Murid Halaman ${i + 1}`,
        skinColor: DIVERSE_SKIN_PALETTE[(i * 2 + 1) % DIVERSE_SKIN_PALETTE.length],
        hasOutline: true,
      },
      toonGrad,
    );
    rig.group.rotation.y = Math.PI; // Walking toward school facade (-Z)
    rig.group.position.set(lx, 0, laneZ[i]);
    setD.add(rig.group);
    exteriorWalkers.push({
      rig,
      group: rig.group,
      baseX: lx,
      baseZ: laneZ[i],
      speed: 0.78 + (i % 3) * 0.14,
      phase: i * 1.35,
    });
  });

  // Precomputed Solid World Collision Boxes per Set (Zero-GC at runtime!)
  const solidBoxesSetA: SolidWorldBox[] = [
    // Classroom 4 perimeter walls
    { id: 'wall_left', minX: -3.15, maxX: -2.90, minY: 0, maxY: 3.2, minZ: -5.3, maxZ: 5.3, kind: 'wall' },
    { id: 'wall_right_back', minX: 2.90, maxX: 3.15, minY: 0, maxY: 3.2, minZ: -3.22, maxZ: 5.3, kind: 'wall' },
    { id: 'wall_right_front', minX: 2.90, maxX: 3.15, minY: 0, maxY: 3.2, minZ: -5.3, maxZ: -4.18, kind: 'wall' },
    { id: 'wall_front', minX: -3.1, maxX: 3.1, minY: 0, maxY: 3.2, minZ: -5.35, maxZ: -5.12, kind: 'wall' },
    { id: 'wall_back', minX: -3.1, maxX: 3.1, minY: 0, maxY: 3.2, minZ: 5.12, maxZ: 5.35, kind: 'wall' },
    // Teacher desk (-1.78, z=-3.95)
    { id: 'teacher_desk', minX: -2.38, maxX: -1.18, minY: 0, maxY: 0.78, minZ: -4.28, maxZ: -3.62, kind: 'desk' },
    // All 32 student desks
    ...seats.map((s): SolidWorldBox => ({
      id: `desk_${s.index}`,
      minX: s.deskX - 0.32,
      maxX: s.deskX + 0.32,
      minY: 0,
      maxY: DESK_HEIGHT,
      minZ: s.deskZ - 0.22,
      maxZ: s.deskZ + 0.22,
      kind: 'desk',
    })),
  ];

  const solidBoxesSetB: SolidWorldBox[] = [
    { id: 'corr_left', minX: -1.25, maxX: -1.00, minY: 0, maxY: 3.0, minZ: -4.5, maxZ: 4.5, kind: 'wall' },
    { id: 'corr_right_n', minX: 1.00, maxX: 1.25, minY: 0, maxY: 3.0, minZ: -4.5, maxZ: -0.28, kind: 'wall' },
    { id: 'corr_right_s', minX: 1.00, maxX: 1.25, minY: 0, maxY: 3.0, minZ: 0.68, maxZ: 4.5, kind: 'wall' },
    { id: 'corr_north', minX: -1.2, maxX: 1.2, minY: 0, maxY: 3.0, minZ: -4.6, maxZ: -4.38, kind: 'wall' },
    { id: 'corr_south', minX: -1.2, maxX: 1.2, minY: 0, maxY: 3.0, minZ: 4.38, maxZ: 4.6, kind: 'wall' },
  ];

  const solidBoxesSetC: SolidWorldBox[] = [
    { id: 'off_left', minX: -1.62, maxX: -1.40, minY: 0, maxY: 3.0, minZ: -1.6, maxZ: 1.6, kind: 'wall' },
    { id: 'off_right', minX: 1.40, maxX: 1.62, minY: 0, maxY: 3.0, minZ: -1.6, maxZ: 1.6, kind: 'wall' },
    { id: 'off_back', minX: -1.6, maxX: 1.6, minY: 0, maxY: 3.0, minZ: -1.62, maxZ: -1.40, kind: 'wall' },
    { id: 'off_front', minX: -1.6, maxX: 1.6, minY: 0, maxY: 3.0, minZ: 1.42, maxZ: 1.66, kind: 'wall' },
    { id: 'off_desk', minX: -0.68, maxX: 0.68, minY: 0, maxY: 0.75, minZ: -0.28, maxZ: 0.44, kind: 'desk' },
  ];

  const solidBoxesSetD: SolidWorldBox[] = [
    { id: 'ext_facade', minX: -8.2, maxX: 8.2, minY: 0, maxY: 7.5, minZ: -9.2, maxZ: -3.8, kind: 'wall' },
    { id: 'ext_flagpole', minX: -2.75, maxX: -1.95, minY: 0, maxY: 6.8, minZ: 1.2, maxZ: 2.0, kind: 'prop' },
  ];

  const baseFlagPos = exteriorFlagGeo.attributes.position.array.slice();
  const updateExterior = (t: number, dt = 0.016) => {
    // Animate drifting clouds in Set D exterior sky dome
    exteriorSky.uniforms.uTime.value = t;

    // Gentle waving flag vertices
    const pos = exteriorFlagGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = baseFlagPos[i * 3];
      const by = baseFlagPos[i * 3 + 1];
      const distFromPole = Math.max(0, (bx + 0.675) / 1.35);
      const wave = Math.sin(distFromPole * 5.2 - t * 4.5 + by * 1.4) * 0.11 * distFromPole;
      pos.setZ(i, wave);
    }
    pos.needsUpdate = true;
    exteriorFlagGeo.computeVertexNormals();

    // Articulated ragdoll stickman students walking & chatting toward school!
    exteriorWalkers.forEach((w, idx) => {
      const travel = (t * w.speed) % 7.2;
      const z = w.baseZ - travel * 0.58;
      const walkPhase = t * (6.2 + (idx % 3) * 0.55) + w.phase;
      const stride = Math.sin(walkPhase);
      const bounce = Math.abs(Math.cos(walkPhase)) * 0.045;
      w.group.position.set(w.baseX, bounce, z);
      w.group.rotation.y = Math.PI + Math.sin(t * 0.9 + w.phase) * 0.08;
      w.rig.applyPose(
        {
          seated: false,
          spinePitch: 0.06,
          spineRoll: stride * 0.07,
          headYaw: Math.sin(t * 1.4 + w.phase) * 0.24,
          headPitch: -0.04,
          lShoulderX: -stride * 0.55,
          lShoulderZ: 0.12,
          lElbowX: 0.34 + Math.max(0, stride) * 0.28,
          rShoulderX: stride * 0.55,
          rShoulderZ: -0.12,
          rElbowX: 0.34 + Math.max(0, -stride) * 0.28,
          lHipX: stride * 0.48,
          lKneeX: Math.max(0, -stride * 0.52),
          rHipX: -stride * 0.48,
          rKneeX: Math.max(0, stride * 0.52),
          expression: idx % 3 === 0 ? 'E1' : idx % 3 === 1 ? 'E8' : 'E1_wide',
          idleTalk: true,
          ragdollStrength: 1.1,
          ragdollTime: t,
        },
        dt,
      );
    });
  };

  const dispose = () => {
    exteriorWalkers.forEach((w) => w.rig.dispose());
    disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  };

  return {
    setA,
    setB,
    setC,
    setD,
    seats,
    doorPivotA,
    dikaDeskPaper,
    dikaDeskPencil,
    officeLampSpot,
    officeRoomLight,
    officeLampGroup: lampGroup,
    officeLampBulbMat,
    officePaperStack,
    officeActivePaper,
    officeFanningPapers,
    officeDeskBag,
    exteriorSchoolGroup: bldgGroup,
    exteriorFlagGroup: flagGroup,
    exteriorFlagGeo,
    exteriorWalkers,
    setChalkboard,
    updateFanningPapers,
    updateExterior,
    solidBoxes: {
      setA: solidBoxesSetA,
      setB: solidBoxesSetB,
      setC: solidBoxesSetC,
      setD: solidBoxesSetD,
    },
    colliders,
    dispose,
  };
}
