import * as THREE from 'three';
import { addScreenSpaceOutline, createToonGradient } from './shaders';

export interface DentistDisposable {
  dispose(): void;
}

const INK = 0x16121e;

let cachedClinicToonGrad: THREE.DataTexture | null = null;
function getClinicToonGrad(): THREE.DataTexture {
  if (!cachedClinicToonGrad) {
    cachedClinicToonGrad = createToonGradient([130, 198, 255]);
  }
  return cachedClinicToonGrad;
}

/**
 * Generates a subtle glossy clinic tile floor CanvasTexture (pure geometric seams, ZERO text!).
 */
function createClinicFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#eef4f8';
    ctx.fillRect(0, 0, 512, 512);
    // Faint warm-cool tile sheen variation
    ctx.fillStyle = 'rgba(210, 228, 242, 0.28)';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillRect(256, 256, 256, 256);
    // Delicate grout lines
    ctx.strokeStyle = 'rgba(155, 178, 198, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 253, 253);
    ctx.strokeRect(257.5, 1.5, 253, 253);
    ctx.strokeRect(1.5, 257.5, 253, 253);
    ctx.strokeRect(257.5, 257.5, 253, 253);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  return tex;
}

export interface DentistClinicEnvironmentHandles {
  root: THREE.Group;
  dentalUnitGroup: THREE.Group;
  instrumentTrayGroup: THREE.Group;
  traySyringeRestPos: THREE.Vector3;
  doctorStoolGroup: THREE.Group;
  cabinetGroup: THREE.Group;
  tissueBoxGroup: THREE.Group;
  tissueBoxPopupSheet: THREE.Mesh;
  exitDoorPivot: THREE.Group;
  examLampLight: THREE.SpotLight | THREE.PointLight;
  disposables: DentistDisposable[];
}

/**
 * Builds the entire text-free, UI-free 3D Dental Clinic environment:
 * - Warm-white / pastel-blue walls, glossy low-roughness floor, frosted-glass window, minimalist cabinet
 * - Multi-part light-blue synthetic leather Dental Chair + articulated stainless tray + mouth mirror + overhead exam lamp
 * - 5-wheel rolling swivel Doctor Stool beside the chair
 * - Plain white Tissue Box on the cabinet counter + exit door on right wall
 */
export function buildDentistClinicEnvironment(lowSpec = false): DentistClinicEnvironmentHandles {
  const root = new THREE.Group();
  root.name = 'dentist_clinic_environment';
  const disposables: DentistDisposable[] = [];
  const grad = getClinicToonGrad();

  const reg = <T extends DentistDisposable>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // --- Shared PBR & Stylized Clinic Materials (ZERO text/decals anywhere) ---
  const floorTex = reg(createClinicFloorTexture());
  const floorMat = reg(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.05,
    }),
  );
  const wallUpperMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf7f9fc,
      roughness: 0.78,
      metalness: 0.0,
    }),
  );
  const wallPastelMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xdbeeff,
      roughness: 0.65,
      metalness: 0.0,
    }),
  );
  const trimWhiteMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.04,
    }),
  );
  const ceilingMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf9fbfd,
      roughness: 0.85,
    }),
  );
  const chromeMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xe6edf4,
      roughness: 0.16,
      metalness: 0.9,
    }),
  );
  const darkMetalMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.34,
      metalness: 0.62,
    }),
  );
  const unitShellMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf2f6fa,
      roughness: 0.28,
      metalness: 0.08,
    }),
  );
  const chairLeatherMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x6ec4e8, // Synthetic light-blue dental leather
      roughness: 0.34,
      metalness: 0.04,
    }),
  );
  const chairLeatherShadeMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x52add6,
      roughness: 0.38,
      metalness: 0.04,
    }),
  );
  const cabinetBodyMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xf4f8fc,
      roughness: 0.36,
      metalness: 0.04,
    }),
  );
  const counterTopMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xdce6f0,
      roughness: 0.22,
      metalness: 0.08,
    }),
  );
  const frostedGlassMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xdff3ff,
      emissive: 0xbfe6ff,
      emissiveIntensity: 0.42,
      roughness: 0.56,
      metalness: 0.05,
    }),
  );
  const doorWoodMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xe2d5c4,
      roughness: 0.52,
      metalness: 0.02,
    }),
  );
  const lampGlowMat = reg(
    new THREE.MeshBasicMaterial({
      color: 0xfffdf2,
    }),
  );
  const tissueBoxMat = reg(
    new THREE.MeshToonMaterial({
      color: 0xf1f7fc,
      gradientMap: grad,
    }),
  );
  const tissuePaperMat = reg(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      side: THREE.DoubleSide,
    }),
  );

  // =========================================================================
  // 1. ROOM ARCHITECTURE (Glossy Floor, Pastel Walls, Frosted Window, Door)
  // =========================================================================
  const floorGeo = reg(new THREE.PlaneGeometry(9.6, 8.8));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceilGeo = reg(new THREE.PlaneGeometry(9.6, 8.8));
  const ceil = new THREE.Mesh(ceilGeo, ceilingMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.5;
  root.add(ceil);

  // Recessed ceiling light panels
  const panelGeo = reg(new THREE.PlaneGeometry(1.4, 0.55));
  for (const [px, pz] of [
    [-0.9, -0.3],
    [1.1, -0.3],
    [0.1, 1.3],
  ]) {
    const lp = new THREE.Mesh(panelGeo, lampGlowMat);
    lp.rotation.x = Math.PI / 2;
    lp.position.set(px, 3.48, pz);
    root.add(lp);
  }

  // Helper for two-tone clinic wall (pastel blue wainscot + warm white upper)
  const addClinicWall = (
    w: number,
    x: number,
    z: number,
    rotY: number,
  ) => {
    const wg = new THREE.Group();
    wg.position.set(x, 0, z);
    wg.rotation.y = rotY;

    const lowerGeo = reg(new THREE.BoxGeometry(w, 1.15, 0.12));
    const lower = new THREE.Mesh(lowerGeo, wallPastelMat);
    lower.position.set(0, 0.575, 0);
    lower.receiveShadow = true;
    wg.add(lower);

    const upperGeo = reg(new THREE.BoxGeometry(w, 2.38, 0.12));
    const upper = new THREE.Mesh(upperGeo, wallUpperMat);
    upper.position.set(0, 1.15 + 1.19, 0);
    upper.receiveShadow = true;
    wg.add(upper);

    const railGeo = reg(new THREE.BoxGeometry(w, 0.055, 0.145));
    const rail = new THREE.Mesh(railGeo, trimWhiteMat);
    rail.position.set(0, 1.15, 0);
    wg.add(rail);

    const baseGeo = reg(new THREE.BoxGeometry(w, 0.09, 0.145));
    const base = new THREE.Mesh(baseGeo, trimWhiteMat);
    base.position.set(0, 0.045, 0);
    wg.add(base);

    root.add(wg);
  };

  addClinicWall(8.6, 0, -2.55, 0); // Back wall
  addClinicWall(7.8, -3.55, 0.6, Math.PI / 2); // Left wall
  addClinicWall(7.8, 3.35, 0.6, -Math.PI / 2); // Right wall
  addClinicWall(8.6, 0, 4.35, Math.PI); // Rear enclosure behind camera

  // --- Large Frosted-Glass Window on Back Wall (left/center-left) ---
  const windowGroup = new THREE.Group();
  windowGroup.position.set(-1.15, 2.02, -2.47);
  const winW = 2.05;
  const winH = 1.48;
  const glassGeo = reg(new THREE.PlaneGeometry(winW - 0.1, winH - 0.1));
  const glassMesh = new THREE.Mesh(glassGeo, frostedGlassMat);
  glassMesh.position.z = 0.02;
  windowGroup.add(glassMesh);

  const frameThick = 0.065;
  const frameDepth = 0.08;
  const topBotFrameGeo = reg(new THREE.BoxGeometry(winW, frameThick, frameDepth));
  const sideFrameGeo = reg(new THREE.BoxGeometry(frameThick, winH, frameDepth));
  const topF = new THREE.Mesh(topBotFrameGeo, trimWhiteMat);
  topF.position.y = winH * 0.5;
  const botF = new THREE.Mesh(topBotFrameGeo, trimWhiteMat);
  botF.position.y = -winH * 0.5;
  const leftF = new THREE.Mesh(sideFrameGeo, trimWhiteMat);
  leftF.position.x = -winW * 0.5;
  const rightF = new THREE.Mesh(sideFrameGeo, trimWhiteMat);
  rightF.position.x = winW * 0.5;
  const midMullionV = new THREE.Mesh(reg(new THREE.BoxGeometry(0.036, winH - 0.08, 0.05)), trimWhiteMat);
  const midMullionH = new THREE.Mesh(reg(new THREE.BoxGeometry(winW - 0.08, 0.032, 0.05)), trimWhiteMat);
  midMullionH.position.y = 0.12;
  windowGroup.add(topF, botF, leftF, rightF, midMullionV, midMullionH);
  root.add(windowGroup);

  // --- Clinic Exit Door on Right Wall (x = 3.26, z = -0.55) for Scene 4C ---
  const doorFrameGroup = new THREE.Group();
  doorFrameGroup.position.set(3.26, 0, -0.55);
  doorFrameGroup.rotation.y = -Math.PI / 2;

  const doorW = 1.02;
  const doorH = 2.22;
  const jambVGeo = reg(new THREE.BoxGeometry(0.08, doorH + 0.06, 0.14));
  const jambTopGeo = reg(new THREE.BoxGeometry(doorW + 0.16, 0.08, 0.14));
  const jambL = new THREE.Mesh(jambVGeo, trimWhiteMat);
  jambL.position.set(-doorW * 0.5 - 0.04, (doorH + 0.06) * 0.5, 0);
  const jambR = new THREE.Mesh(jambVGeo, trimWhiteMat);
  jambR.position.set(doorW * 0.5 + 0.04, (doorH + 0.06) * 0.5, 0);
  const jambT = new THREE.Mesh(jambTopGeo, trimWhiteMat);
  jambT.position.set(0, doorH + 0.04, 0);
  doorFrameGroup.add(jambL, jambR, jambT);

  const exitDoorPivot = new THREE.Group();
  exitDoorPivot.position.set(-doorW * 0.5, 0, 0);
  const doorLeafGeo = reg(new THREE.BoxGeometry(doorW - 0.02, doorH - 0.02, 0.055));
  const doorLeaf = new THREE.Mesh(doorLeafGeo, doorWoodMat);
  doorLeaf.position.set(doorW * 0.5, doorH * 0.5, 0);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  addScreenSpaceOutline(doorLeaf, 1.5, INK);
  exitDoorPivot.add(doorLeaf);

  // Small frosted vertical window strip in the clinic door (zero text)
  const doorGlass = new THREE.Mesh(reg(new THREE.BoxGeometry(0.24, 0.72, 0.062)), frostedGlassMat);
  doorGlass.position.set(doorW * 0.65, 1.48, 0);
  exitDoorPivot.add(doorGlass);

  // Chrome lever handle
  const handleBase = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 12)), chromeMat);
  handleBase.rotation.x = Math.PI / 2;
  handleBase.position.set(doorW - 0.12, 1.0, 0);
  const handleLever = new THREE.Mesh(reg(new THREE.BoxGeometry(0.12, 0.024, 0.024)), chromeMat);
  handleLever.position.set(doorW - 0.17, 1.0, 0.05);
  exitDoorPivot.add(handleBase, handleLever);

  doorFrameGroup.add(exitDoorPivot);
  root.add(doorFrameGroup);

  // =========================================================================
  // 2. MINIMALIST MEDICAL CABINET & PLAIN TISSUE BOX (Zero Labels/Text!)
  // =========================================================================
  const cabinetGroup = new THREE.Group();
  cabinetGroup.name = 'medical_cabinet';
  cabinetGroup.position.set(1.42, 0, -2.06);

  const cabW = 1.82;
  const cabH = 0.86;
  const cabD = 0.58;
  const cabBody = new THREE.Mesh(reg(new THREE.BoxGeometry(cabW, cabH, cabD)), cabinetBodyMat);
  cabBody.position.set(0, cabH * 0.5, 0);
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  addScreenSpaceOutline(cabBody, 1.5, INK);
  cabinetGroup.add(cabBody);

  const counterMesh = new THREE.Mesh(reg(new THREE.BoxGeometry(cabW + 0.04, 0.045, cabD + 0.04)), counterTopMat);
  counterMesh.position.set(0, cabH + 0.022, 0.01);
  counterMesh.receiveShadow = true;
  addScreenSpaceOutline(counterMesh, 1.3, INK);
  cabinetGroup.add(counterMesh);

  // Clean minimalist drawers & chrome bar handles (3 bays, zero text)
  const handleGeo = reg(new THREE.BoxGeometry(0.18, 0.018, 0.024));
  const doorLineGeo = reg(new THREE.BoxGeometry(0.008, cabH - 0.12, 0.01));
  for (const bx of [-0.58, 0.0, 0.58]) {
    const hTop = new THREE.Mesh(handleGeo, chromeMat);
    hTop.position.set(bx, 0.72, cabD * 0.5 + 0.014);
    const hLow = new THREE.Mesh(handleGeo, chromeMat);
    hLow.position.set(bx, 0.44, cabD * 0.5 + 0.014);
    cabinetGroup.add(hTop, hLow);
  }
  for (const sx of [-0.30, 0.30]) {
    const seam = new THREE.Mesh(doorLineGeo, darkMetalMat);
    seam.position.set(sx, cabH * 0.5, cabD * 0.5 + 0.004);
    cabinetGroup.add(seam);
  }

  // Minimalist stainless sink basin & arched faucet on right side of cabinet
  const sinkBasin = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.17, 0.15, 0.02, 20)), chromeMat);
  sinkBasin.position.set(0.54, cabH + 0.046, 0.0);
  const faucetStem = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 12)), chromeMat);
  faucetStem.position.set(0.54, cabH + 0.15, -0.18);
  const faucetSpout = new THREE.Mesh(reg(new THREE.TorusGeometry(0.075, 0.012, 8, 16, Math.PI)), chromeMat);
  faucetSpout.position.set(0.54, cabH + 0.25, -0.105);
  faucetSpout.rotation.y = Math.PI / 2;
  cabinetGroup.add(sinkBasin, faucetStem, faucetSpout);

  // Upper wall storage cabinet (plain white doors, zero text)
  const upperCab = new THREE.Mesh(reg(new THREE.BoxGeometry(1.76, 0.68, 0.36)), cabinetBodyMat);
  upperCab.position.set(0, 2.02, -0.12);
  upperCab.castShadow = true;
  addScreenSpaceOutline(upperCab, 1.4, INK);
  cabinetGroup.add(upperCab);
  for (const bx of [-0.55, 0.0, 0.55]) {
    const uh = new THREE.Mesh(handleGeo, chromeMat);
    uh.position.set(bx, 1.76, 0.075);
    cabinetGroup.add(uh);
  }

  // --- Plain White Tissue Box on Left Side of Cabinet Counter ---
  // World position: (1.42 - 0.56 = 0.86, 0.905, -2.06 + 0.14 = -1.92)
  const tissueBoxGroup = new THREE.Group();
  tissueBoxGroup.name = 'plain_tissue_box';
  tissueBoxGroup.position.set(-0.56, cabH + 0.045, 0.12);

  const boxW = 0.24;
  const boxH = 0.105;
  const boxD = 0.135;
  const tBox = new THREE.Mesh(reg(new THREE.BoxGeometry(boxW, boxH, boxD)), tissueBoxMat);
  tBox.position.y = boxH * 0.5;
  tBox.castShadow = true;
  tBox.receiveShadow = true;
  addScreenSpaceOutline(tBox, 1.7, INK);
  tissueBoxGroup.add(tBox);

  // Dark oval dispenser slot on top
  const slotMesh = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(0.11, 0.032)),
    reg(new THREE.MeshBasicMaterial({ color: 0x334155 })),
  );
  slotMesh.rotation.x = -Math.PI / 2;
  slotMesh.position.y = boxH + 0.002;
  tissueBoxGroup.add(slotMesh);

  // Thin white pop-up tissue peak ready to be pulled!
  const popupGeo = reg(new THREE.PlaneGeometry(0.095, 0.095, 4, 4));
  const ppPos = popupGeo.attributes.position;
  for (let i = 0; i < ppPos.count; i++) {
    const x = ppPos.getX(i);
    const y = ppPos.getY(i);
    const zWave = Math.sin(x * 38) * 0.012 + (y + 0.045) * 0.18;
    ppPos.setZ(i, zWave);
  }
  popupGeo.computeVertexNormals();
  const tissueBoxPopupSheet = new THREE.Mesh(popupGeo, tissuePaperMat);
  tissueBoxPopupSheet.position.set(0, boxH + 0.042, 0);
  tissueBoxPopupSheet.rotation.y = 0.22;
  addScreenSpaceOutline(tissueBoxPopupSheet, 1.3, INK);
  tissueBoxGroup.add(tissueBoxPopupSheet);

  cabinetGroup.add(tissueBoxGroup);
  root.add(cabinetGroup);

  // =========================================================================
  // 3. DENTAL UNIT / KURSI PASIEN (Multi-part Composite Group)
  // =========================================================================
  const dentalUnitGroup = new THREE.Group();
  dentalUnitGroup.name = 'dental_unit_chair';
  dentalUnitGroup.position.set(-0.42, 0, -0.08);
  dentalUnitGroup.rotation.y = 0.22;

  // Heavy contoured pedestal base & lift column
  const pedBase = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.36, 0.42, 0.09, 24)), unitShellMat);
  pedBase.scale.set(1.0, 1.0, 1.38);
  pedBase.position.set(0, 0.045, -0.08);
  pedBase.castShadow = true;
  pedBase.receiveShadow = true;
  addScreenSpaceOutline(pedBase, 1.7, INK);
  dentalUnitGroup.add(pedBase);

  const liftCol = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.14, 0.18, 0.36, 18)), unitShellMat);
  liftCol.position.set(0, 0.24, -0.10);
  liftCol.rotation.x = 0.12;
  liftCol.castShadow = true;
  addScreenSpaceOutline(liftCol, 1.5, INK);
  dentalUnitGroup.add(liftCol);

  // Under-seat mechanical pan
  const seatPan = new THREE.Mesh(reg(new THREE.BoxGeometry(0.52, 0.07, 0.52)), unitShellMat);
  seatPan.position.set(0, 0.41, 0.02);
  addScreenSpaceOutline(seatPan, 1.4, INK);
  dentalUnitGroup.add(seatPan);

  // Contoured Light-Blue Synthetic Leather Seat Cushion
  const seatCushion = new THREE.Mesh(reg(new THREE.BoxGeometry(0.56, 0.11, 0.56)), chairLeatherMat);
  seatCushion.position.set(0, 0.49, 0.04);
  seatCushion.castShadow = true;
  seatCushion.receiveShadow = true;
  addScreenSpaceOutline(seatCushion, 1.9, INK);
  dentalUnitGroup.add(seatCushion);

  // Reclined Backrest Cushion (angled smoothly back so Patient reclines naturally!)
  const backrestGroup = new THREE.Group();
  backrestGroup.position.set(0, 0.52, -0.22);
  backrestGroup.rotation.x = -0.46; // Comfortable dental recline

  const backShell = new THREE.Mesh(reg(new THREE.BoxGeometry(0.50, 0.68, 0.06)), unitShellMat);
  backShell.position.set(0, 0.34, -0.055);
  addScreenSpaceOutline(backShell, 1.5, INK);
  const backPad = new THREE.Mesh(reg(new THREE.BoxGeometry(0.54, 0.66, 0.10)), chairLeatherMat);
  backPad.position.set(0, 0.34, 0.01);
  backPad.castShadow = true;
  backPad.receiveShadow = true;
  addScreenSpaceOutline(backPad, 1.9, INK);

  // Side bolsters along backrest
  const bolsterGeo = reg(new THREE.CapsuleGeometry(0.055, 0.52, 6, 10));
  for (const sx of [-0.25, 0.25]) {
    const bol = new THREE.Mesh(bolsterGeo, chairLeatherShadeMat);
    bol.position.set(sx, 0.34, 0.04);
    backrestGroup.add(bol);
  }

  // Contoured Headrest Pillow on chrome stem
  const headStem = new THREE.Mesh(reg(new THREE.BoxGeometry(0.06, 0.16, 0.025)), chromeMat);
  headStem.position.set(0, 0.72, -0.01);
  const headrest = new THREE.Mesh(reg(new THREE.BoxGeometry(0.32, 0.19, 0.10)), chairLeatherShadeMat);
  headrest.position.set(0, 0.82, 0.035);
  headrest.rotation.x = 0.24;
  headrest.castShadow = true;
  addScreenSpaceOutline(headrest, 1.8, INK);
  backrestGroup.add(backShell, backPad, headStem, headrest);
  dentalUnitGroup.add(backrestGroup);

  // Front Legrest / Footrest Cushion (sloped gently forward so legs drape & swing!)
  const legrestGroup = new THREE.Group();
  legrestGroup.position.set(0, 0.48, 0.31);
  legrestGroup.rotation.x = 0.68;
  const legPad = new THREE.Mesh(reg(new THREE.BoxGeometry(0.50, 0.09, 0.44)), chairLeatherMat);
  legPad.position.set(0, -0.02, 0.20);
  legPad.castShadow = true;
  addScreenSpaceOutline(legPad, 1.8, INK);
  const footGuard = new THREE.Mesh(reg(new THREE.BoxGeometry(0.46, 0.06, 0.14)), darkMetalMat);
  footGuard.position.set(0, -0.01, 0.42);
  legrestGroup.add(legPad, footGuard);
  dentalUnitGroup.add(legrestGroup);

  // Dual Padded Armrests
  for (const sx of [-0.33, 0.33]) {
    const armStrut = new THREE.Mesh(reg(new THREE.BoxGeometry(0.045, 0.22, 0.06)), unitShellMat);
    armStrut.position.set(sx, 0.56, -0.02);
    const armPad = new THREE.Mesh(reg(new THREE.BoxGeometry(0.10, 0.065, 0.42)), chairLeatherShadeMat);
    armPad.position.set(sx, 0.68, 0.06);
    armPad.castShadow = true;
    addScreenSpaceOutline(armPad, 1.7, INK);
    dentalUnitGroup.add(armStrut, armPad);
  }

  // Side Dental Cuspidor & Lamp Post on Left Side of Unit
  const sidePod = new THREE.Mesh(reg(new THREE.BoxGeometry(0.24, 0.52, 0.34)), unitShellMat);
  sidePod.position.set(-0.46, 0.52, -0.02);
  sidePod.castShadow = true;
  addScreenSpaceOutline(sidePod, 1.6, INK);
  dentalUnitGroup.add(sidePod);

  const bowlMesh = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.11, 0.07, 0.11, 18)), trimWhiteMat);
  bowlMesh.position.set(-0.46, 0.82, 0.02);
  addScreenSpaceOutline(bowlMesh, 1.5, INK);
  dentalUnitGroup.add(bowlMesh);

  // Overhead Examination Spotlight Arm & Glowing Lamp Head
  const lampPost = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.024, 0.028, 1.48, 14)), chromeMat);
  lampPost.position.set(-0.48, 1.38, -0.10);
  const lampArm1 = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 12)), chromeMat);
  lampArm1.position.set(-0.26, 2.08, 0.02);
  lampArm1.rotation.z = Math.PI * 0.46;
  lampArm1.rotation.y = -0.35;

  const lampHeadGroup = new THREE.Group();
  lampHeadGroup.position.set(-0.02, 1.98, 0.14);
  lampHeadGroup.rotation.x = 0.42;
  const lampCasing = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.14, 0.19, 0.08, 22)), unitShellMat);
  addScreenSpaceOutline(lampCasing, 1.7, INK);
  const lampLens = new THREE.Mesh(reg(new THREE.CircleGeometry(0.155, 22)), lampGlowMat);
  lampLens.rotation.x = Math.PI / 2;
  lampLens.position.y = -0.042;
  // Side grab handles on exam lamp
  for (const sx of [-0.19, 0.19]) {
    const lh = new THREE.Mesh(reg(new THREE.TorusGeometry(0.04, 0.009, 8, 14)), chromeMat);
    lh.position.set(sx, -0.01, 0);
    lampHeadGroup.add(lh);
  }
  lampHeadGroup.add(lampCasing, lampLens);
  dentalUnitGroup.add(lampPost, lampArm1, lampHeadGroup);

  const examLampLight = lowSpec
    ? new THREE.PointLight(0xfffef2, 1.15, 4.5, 1.6)
    : new THREE.PointLight(0xfffef2, 1.45, 5.0, 1.5);
  examLampLight.position.set(-0.02, 1.85, 0.16);
  dentalUnitGroup.add(examLampLight);

  // --- Articulated Stainless Steel Instrument Tray (Nampan Instrumen & Kaca Mulut) ---
  // Mounted on right side of chair so it sits directly in front of Dentist's rolling stool!
  const trayBoom = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.016, 0.016, 0.56, 12)), chromeMat);
  trayBoom.rotation.z = Math.PI * 0.5;
  trayBoom.position.set(0.46, 0.72, 0.24);
  dentalUnitGroup.add(trayBoom);

  const instrumentTrayGroup = new THREE.Group();
  instrumentTrayGroup.name = 'instrument_tray';
  instrumentTrayGroup.position.set(0.66, 0.79, 0.26);

  const traySupport = new THREE.Mesh(reg(new THREE.BoxGeometry(0.36, 0.032, 0.26)), unitShellMat);
  traySupport.position.y = -0.018;
  addScreenSpaceOutline(traySupport, 1.5, INK);
  instrumentTrayGroup.add(traySupport);

  // Gleaming stainless steel lipped tray
  const trayBase = new THREE.Mesh(reg(new THREE.BoxGeometry(0.32, 0.012, 0.22)), chromeMat);
  trayBase.position.y = 0.004;
  trayBase.castShadow = true;
  trayBase.receiveShadow = true;
  addScreenSpaceOutline(trayBase, 1.6, INK);
  instrumentTrayGroup.add(trayBase);

  // Rim walls of stainless tray
  const rimFBGeo = reg(new THREE.BoxGeometry(0.32, 0.022, 0.01));
  const rimLRGeo = reg(new THREE.BoxGeometry(0.01, 0.022, 0.22));
  const rimF = new THREE.Mesh(rimFBGeo, chromeMat);
  rimF.position.set(0, 0.012, 0.105);
  const rimB = new THREE.Mesh(rimFBGeo, chromeMat);
  rimB.position.set(0, 0.012, -0.105);
  const rimL = new THREE.Mesh(rimLRGeo, chromeMat);
  rimL.position.set(-0.155, 0.012, 0);
  const rimR = new THREE.Mesh(rimLRGeo, chromeMat);
  rimR.position.set(0.155, 0.012, 0);
  instrumentTrayGroup.add(rimF, rimB, rimL, rimR);

  // Mouth Mirror (Kaca Mulut) resting on left side of tray
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(-0.07, 0.018, 0.0);
  mirrorGroup.rotation.y = 0.25;
  const mirrorHandle = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.0055, 0.0055, 0.15, 10)), chromeMat);
  mirrorHandle.rotation.x = Math.PI / 2;
  const mirrorHead = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.018, 0.018, 0.005, 16)), chromeMat);
  mirrorHead.position.set(0, 0.004, 0.085);
  mirrorGroup.add(mirrorHandle, mirrorHead);
  instrumentTrayGroup.add(mirrorGroup);

  // Dental Probe resting beside mouth mirror
  const probeMesh = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.004, 0.004, 0.145, 8)), chromeMat);
  probeMesh.rotation.x = Math.PI / 2;
  probeMesh.rotation.z = -0.14;
  probeMesh.position.set(-0.015, 0.016, -0.005);
  instrumentTrayGroup.add(probeMesh);

  dentalUnitGroup.add(instrumentTrayGroup);
  root.add(dentalUnitGroup);

  // Compute exact world-space rest coordinate of syringe on tray
  root.updateMatrixWorld(true);
  const traySyringeRestPos = new THREE.Vector3(0.06, 0.022, 0.0).applyMatrix4(
    instrumentTrayGroup.matrixWorld,
  );

  // =========================================================================
  // 4. KURSI DOKTER (Rolling Swivel Medical Stool)
  // =========================================================================
  const doctorStoolGroup = new THREE.Group();
  doctorStoolGroup.name = 'doctor_rolling_stool';
  doctorStoolGroup.position.set(0.84, 0, 0.10);

  // 5-spoke chrome caster base
  const hubMesh = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 14)), chromeMat);
  hubMesh.position.y = 0.075;
  doctorStoolGroup.add(hubMesh);

  const spokeGeo = reg(new THREE.BoxGeometry(0.032, 0.024, 0.25));
  const casterGeo = reg(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 12));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const sp = new THREE.Mesh(spokeGeo, chromeMat);
    sp.position.set(Math.sin(a) * 0.125, 0.062, Math.cos(a) * 0.125);
    sp.rotation.y = a;
    doctorStoolGroup.add(sp);

    const wheel = new THREE.Mesh(casterGeo, darkMetalMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.rotation.y = a;
    wheel.position.set(Math.sin(a) * 0.235, 0.026, Math.cos(a) * 0.235);
    doctorStoolGroup.add(wheel);
  }

  // Pneumatic center lift cylinder
  const stoolStem = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.028, 0.034, 0.39, 14)), chromeMat);
  stoolStem.position.y = 0.28;
  doctorStoolGroup.add(stoolStem);

  // Light-blue cushioned round seat
  const stoolSeat = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.21, 0.20, 0.085, 22)), chairLeatherMat);
  stoolSeat.position.y = 0.50;
  stoolSeat.castShadow = true;
  stoolSeat.receiveShadow = true;
  addScreenSpaceOutline(stoolSeat, 1.8, INK);
  doctorStoolGroup.add(stoolSeat);

  // Curved low backrest on rear (+X/+Z side behind dentist)
  const backBracket = new THREE.Mesh(reg(new THREE.BoxGeometry(0.035, 0.30, 0.035)), chromeMat);
  backBracket.position.set(0.21, 0.62, 0);
  const backLumbar = new THREE.Mesh(reg(new THREE.BoxGeometry(0.06, 0.18, 0.30)), chairLeatherShadeMat);
  backLumbar.position.set(0.21, 0.78, 0);
  addScreenSpaceOutline(backLumbar, 1.7, INK);
  doctorStoolGroup.add(backBracket, backLumbar);

  root.add(doctorStoolGroup);

  return {
    root,
    dentalUnitGroup,
    instrumentTrayGroup,
    traySyringeRestPos,
    doctorStoolGroup,
    cabinetGroup,
    tissueBoxGroup,
    tissueBoxPopupSheet,
    exitDoorPivot,
    examLampLight,
    disposables,
  };
}

/**
 * Builds the gleaming metallic Dental Syringe (Alat Suntik Medis) — zero text!
 * Origin at finger-grip center, pointing along +Y / +Z cleanly when held in hand.
 */
export function buildDentalSyringeGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'dental_syringe';

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2fa,
    roughness: 0.14,
    metalness: 0.92,
  });
  const needleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.1,
    metalness: 0.96,
  });
  const glassBarrelMat = new THREE.MeshStandardMaterial({
    color: 0xd8f3ff,
    roughness: 0.18,
    metalness: 0.12,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(metalMat, needleMat, glassBarrelMat);

  // Main shiny stainless syringe barrel (along Y axis)
  const barrelGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.14, 14);
  const barrel = new THREE.Mesh(barrelGeo, metalMat);
  barrel.castShadow = true;
  addScreenSpaceOutline(barrel, 1.6, INK);
  g.add(barrel);

  // Translucent anesthetic cartridge window inside barrel
  const cartGeo = new THREE.CylinderGeometry(0.0118, 0.0118, 0.068, 12);
  const cart = new THREE.Mesh(cartGeo, glassBarrelMat);
  cart.position.y = 0.01;
  g.add(cart);

  // Finger grip crossbar
  const gripGeo = new THREE.BoxGeometry(0.056, 0.012, 0.016);
  const grip = new THREE.Mesh(gripGeo, metalMat);
  grip.position.y = -0.068;
  addScreenSpaceOutline(grip, 1.4, INK);
  g.add(grip);

  // Plunger rod + thumb ring at bottom (-Y)
  const rodGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.065, 10);
  const rod = new THREE.Mesh(rodGeo, metalMat);
  rod.position.y = -0.10;
  const ringGeo = new THREE.TorusGeometry(0.018, 0.0042, 8, 18);
  const ring = new THREE.Mesh(ringGeo, metalMat);
  ring.position.y = -0.146;
  addScreenSpaceOutline(ring, 1.3, INK);
  g.add(rod, ring);

  // Tapered needle hub + fine needle tip (+Y)
  const hubGeo = new THREE.ConeGeometry(0.011, 0.026, 12);
  const hub = new THREE.Mesh(hubGeo, metalMat);
  hub.position.y = 0.082;
  const needleGeo = new THREE.CylinderGeometry(0.0014, 0.0022, 0.088, 8);
  const needle = new THREE.Mesh(needleGeo, needleMat);
  needle.position.y = 0.136;
  g.add(hub, needle);

  disposables.push(barrelGeo, cartGeo, gripGeo, rodGeo, ringGeo, hubGeo, needleGeo);
  return g;
}

/**
 * Builds a thin crumpled white tissue sheet (PlaneGeometry) held by Patient / Dentist!
 */
export function buildTissueSheetGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'tissue_sheet';

  const geo = new THREE.PlaneGeometry(0.14, 0.14, 6, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = Math.sin(x * 32 + 0.4) * 0.014 + Math.cos(y * 28) * 0.012;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    gradientMap: getClinicToonGrad(),
    side: THREE.DoubleSide,
  });
  disposables.push(geo, mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  addScreenSpaceOutline(mesh, 1.4, INK);
  g.add(mesh);
  return g;
}

/**
 * Builds the plain light-blue Patient Dental Bib (kain penutup dada pasien) draped cleanly
 * over the front chest + delicate silver bib chain curving around the neck!
 */
export function buildDentalBibGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'patient_dental_bib';

  const bibMat = new THREE.MeshToonMaterial({
    color: 0x89d4f5, // Plain light-blue dental bib
    gradientMap: getClinicToonGrad(),
    side: THREE.DoubleSide,
  });
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xdbe5f0,
    roughness: 0.2,
    metalness: 0.85,
  });

  // Curved apron shield hugging the seamless chest smoothly (zero clipping!)
  const wSegs = 10;
  const hSegs = 8;
  const bibGeo = new THREE.PlaneGeometry(0.25, 0.30, wSegs, hSegs);
  const pos = bibGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i); // +0.15 top .. -0.15 bottom
    const normX = x / 0.125; // -1..+1
    const normY = (0.15 - y) / 0.30; // 0 top .. 1 bottom
    // Wrap gently around chest curvature (+Z outward at center, tucked at flanks)
    const curveZ = 0.118 + 0.014 * (1 - normX * normX) + normY * 0.018;
    // Slight U-scoop at top collar edge
    const collarDrop = (1 - normY) * (1 - normX * normX) * 0.022;
    pos.setXYZ(i, x * (0.94 + 0.12 * normY), 0.275 + y - collarDrop, curveZ);
  }
  bibGeo.computeVertexNormals();
  const bibMesh = new THREE.Mesh(bibGeo, bibMat);
  bibMesh.castShadow = true;
  addScreenSpaceOutline(bibMesh, 1.7, INK);
  g.add(bibMesh);

  // Silver bib-clip chain curving cleanly around the neck base
  const chainGeo = new THREE.TorusGeometry(0.088, 0.0045, 6, 20, Math.PI * 1.45);
  const chainMesh = new THREE.Mesh(chainGeo, clipMat);
  chainMesh.position.set(0, 0.425, 0.005);
  chainMesh.rotation.x = Math.PI * 0.52;
  chainMesh.rotation.z = Math.PI * 0.78;
  g.add(chainMesh);

  // Two small metallic alligator clips on upper corners of bib
  const clipGeo = new THREE.BoxGeometry(0.016, 0.024, 0.012);
  for (const sx of [-0.088, 0.088]) {
    const clip = new THREE.Mesh(clipGeo, clipMat);
    clip.position.set(sx, 0.415, 0.116);
    g.add(clip);
  }

  disposables.push(bibMat, clipMat, bibGeo, chainGeo, clipGeo);
  return g;
}

/**
 * Builds the Dentist's pulled-down light-blue surgical mask resting cleanly under the chin
 * (masker medis yang diturunkan ke dagu), attached to `headPivot`.
 */
export function buildPulledDownMaskGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'dentist_chin_mask';

  const maskMat = new THREE.MeshToonMaterial({
    color: 0x7dd3fc,
    gradientMap: getClinicToonGrad(),
    side: THREE.DoubleSide,
  });
  const strapMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });

  // Curved pleated mask band wrapped cleanly beneath the chin/jawline
  const maskGeo = new THREE.CylinderGeometry(0.205, 0.175, 0.095, 16, 2, true, -0.78, 1.56);
  const maskMesh = new THREE.Mesh(maskGeo, maskMat);
  maskMesh.position.set(0, -0.178, 0.052);
  maskMesh.rotation.x = 0.24;
  addScreenSpaceOutline(maskMesh, 1.4, INK);
  g.add(maskMesh);

  // White elastic ear-loop straps sweeping gently toward left & right ears
  const strapGeo = new THREE.TorusGeometry(0.085, 0.004, 6, 14, Math.PI * 0.9);
  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(strapGeo, strapMat);
    strap.position.set(sx * 0.195, -0.095, 0.065);
    strap.rotation.y = sx * Math.PI * 0.48;
    strap.rotation.z = sx * 0.42;
    g.add(strap);
  }

  disposables.push(maskMat, strapMat, maskGeo, strapGeo);
  return g;
}

/**
 * Builds animated translucent glistening tear drops attached below the Dentist's eyes
 * for crying beats (1B, 2C, 3A, 3B, 3C) — clean visual comedy, zero text/floating UI!
 */
export function buildTeardropsGroup(disposables: DentistDisposable[]): {
  group: THREE.Group;
  drops: THREE.Mesh[];
} {
  const group = new THREE.Group();
  group.name = 'dentist_teardrops';

  const tearMat = new THREE.MeshStandardMaterial({
    color: 0x93e2ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.25,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
  });
  const dropGeo = new THREE.SphereGeometry(0.017, 10, 10);
  dropGeo.scale(0.85, 1.35, 0.85);
  disposables.push(tearMat, dropGeo);

  const drops: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(dropGeo, tearMat);
    m.visible = false;
    group.add(m);
    drops.push(m);
  }
  return { group, drops };
}
