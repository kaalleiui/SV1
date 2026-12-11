import * as THREE from 'three';
import { addInkOutline, createToonGradient } from './shaders';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';

const INK = 0x16121e;

let _toonGrad: THREE.DataTexture | null = null;
function toonGrad(): THREE.DataTexture {
  if (!_toonGrad) {
    _toonGrad = createToonGradient([105, 185, 255]);
  }
  return _toonGrad;
}

function toonMat(color: string | number, opts?: { side?: THREE.Side }): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: new THREE.Color(color),
    gradientMap: toonGrad(),
    side: opts?.side ?? THREE.FrontSide,
  });
}

function makeWoodFloorTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#b98b5d';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8; i++) {
    const y = i * 64;
    ctx.fillStyle = i % 2 === 0 ? '#c39567' : '#ad7f52';
    ctx.fillRect(0, y, 512, 62);
    ctx.fillStyle = 'rgba(84, 52, 26, 0.16)';
    ctx.fillRect(0, y + 16, 512, 3);
    ctx.fillRect(0, y + 40, 512, 2);
    ctx.fillStyle = '#4a311e';
    ctx.fillRect(0, y + 61, 512, 3);
    const jx = ((i * 197 + 90) % 410) + 40;
    ctx.fillRect(jx, y, 3, 64);
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

/**
 * Pure minimalist geometric clock face — crisp tick marks ONLY, ZERO numbers or letters.
 */
function makeMinimalClockDialTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c);
  ctx.clearRect(0, 0, 512, 512);

  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.arc(256, 256, 244, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#181420';
  ctx.stroke();

  // Inner subtle ring
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#d4cfc5';
  ctx.beginPath();
  ctx.arc(256, 256, 176, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isQuarter = i % 15 === 0;
    const isHour = i % 5 === 0;
    const rOuter = 224;
    const rInner = isQuarter ? 168 : isHour ? 186 : 210;
    ctx.strokeStyle = isQuarter ? '#d92b3a' : isHour ? '#181420' : '#8a8494';
    ctx.lineWidth = isQuarter ? 15 : isHour ? 10 : 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(ang) * rInner, 256 + Math.sin(ang) * rInner);
    ctx.lineTo(256 + Math.cos(ang) * rOuter, 256 + Math.sin(ang) * rOuter);
    ctx.stroke();
  }

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Pure graphic framed wall art (abstract horizon + sun shapes, ZERO letters or numbers).
 */
function makeWallArtTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(256, 320);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#f8f2e7';
  ctx.fillRect(0, 0, 256, 320);

  // Abstract warm sun & geometric hills
  ctx.fillStyle = '#e76f51';
  ctx.beginPath();
  ctx.arc(160, 108, 48, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2a9d8f';
  ctx.beginPath();
  ctx.moveTo(0, 225);
  ctx.quadraticCurveTo(90, 165, 256, 210);
  ctx.lineTo(256, 320);
  ctx.lineTo(0, 320);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#264653';
  ctx.beginPath();
  ctx.moveTo(0, 265);
  ctx.quadraticCurveTo(155, 215, 256, 255);
  ctx.lineTo(256, 320);
  ctx.lineTo(0, 320);
  ctx.closePath();
  ctx.fill();

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Pure graphic legal separation document — bold red broken-heart wax seal,
 * clean horizontal clause bars, and signature squiggle. ZERO letters or numbers!
 */
function makeGraphicDivorcePaperTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(512, 640);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#fdfaf2';
  ctx.fillRect(0, 0, 512, 640);

  // Crisp comic border & red top header bar
  ctx.fillStyle = '#d92b3a';
  ctx.fillRect(16, 16, 480, 34);
  ctx.strokeStyle = '#181420';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 624);

  // Bold Red Broken-Heart Seal Emblem (instantly reads divorce/breakup with zero text!)
  ctx.save();
  ctx.translate(256, 178);
  ctx.strokeStyle = '#d92b3a';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.stroke();

  // Left half of broken heart
  ctx.fillStyle = '#d92b3a';
  ctx.beginPath();
  ctx.moveTo(-8, 52);
  ctx.bezierCurveTo(-76, 10, -74, -52, -32, -52);
  ctx.bezierCurveTo(-12, -52, -6, -34, -4, -22);
  ctx.lineTo(-16, -2);
  ctx.lineTo(-2, 18);
  ctx.lineTo(-14, 34);
  ctx.closePath();
  ctx.fill();

  // Right half of broken heart (split away cleanly)
  ctx.beginPath();
  ctx.moveTo(10, 52);
  ctx.bezierCurveTo(78, 10, 76, -52, 34, -52);
  ctx.bezierCurveTo(14, -52, 8, -34, 6, -22);
  ctx.lineTo(-4, -2);
  ctx.lineTo(10, 18);
  ctx.lineTo(-2, 34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Graphic legal clause lines (no text)
  ctx.fillStyle = '#474252';
  const widths = [390, 350, 390, 290, 390, 330];
  for (let i = 0; i < widths.length; i++) {
    ctx.fillRect(60, 312 + i * 34, widths[i], 13);
  }

  // Red highlight bar + signature squiggle
  ctx.fillStyle = '#d92b3a';
  ctx.fillRect(60, 520, 140, 14);

  ctx.strokeStyle = '#181420';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(60, 582);
  ctx.lineTo(452, 582);
  ctx.stroke();

  // Signature flourish squiggle
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(92, 570);
  ctx.bezierCurveTo(120, 534, 152, 586, 186, 556);
  ctx.bezierCurveTo(212, 534, 240, 578, 286, 558);
  ctx.stroke();

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ApartmentShellHandles {
  group: THREE.Group;
  wallClock: THREE.Group;
  clockHourHand: THREE.Group;
  clockMinuteHand: THREE.Group;
  clockSecondHand: THREE.Group;
  doorLeaf: THREE.Group;
  windowSkyMat: THREE.MeshBasicMaterial;
  sunbeamMesh: THREE.Mesh;
  disposables: { dispose: () => void }[];
}

export function buildApartmentShell(): ApartmentShellHandles {
  const group = new THREE.Group();
  group.name = 'apartment_shell';
  const disposables: { dispose: () => void }[] = [];

  const floorTex = makeWoodFloorTexture();
  disposables.push(floorTex);

  // Floor (y = 0)
  const floorGeo = new THREE.PlaneGeometry(18, 18);
  const floorMat = new THREE.MeshToonMaterial({
    map: floorTex,
    gradientMap: toonGrad(),
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(floorGeo, floorMat);

  // Woven living room rug (y = 0.015 to avoid coplanar Z-fighting)
  const rugGeo = new THREE.BoxGeometry(4.2, 0.02, 3.0);
  const rugMat = toonMat('#d8cbb8');
  const rug = new THREE.Mesh(rugGeo, rugMat);
  rug.position.set(-0.2, 0.01, -0.35);
  rug.receiveShadow = true;
  addInkOutline(rug, 0.018, INK);
  group.add(rug);
  disposables.push(rugGeo, rugMat);

  const rugBorderGeo = new THREE.BoxGeometry(3.85, 0.022, 2.65);
  const rugBorderMat = toonMat('#c5b093');
  const rugBorder = new THREE.Mesh(rugBorderGeo, rugBorderMat);
  rugBorder.position.set(-0.2, 0.011, -0.35);
  rugBorder.receiveShadow = true;
  group.add(rugBorder);
  disposables.push(rugBorderGeo, rugBorderMat);

  // Walls (warm cream apartment plaster)
  const wallMat = toonMat('#f2eadf');
  const trimMat = toonMat('#ffffff');
  const wainscotMat = toonMat('#e5dacb');
  disposables.push(wallMat, trimMat, wainscotMat);

  // Back wall split around doorway at x in [1.35, 2.55]
  const backLeftGeo = new THREE.BoxGeometry(6.8, 4.6, 0.16);
  const backLeft = new THREE.Mesh(backLeftGeo, wallMat);
  backLeft.position.set(-2.05, 2.3, -3.4);
  backLeft.receiveShadow = true;
  group.add(backLeft);
  disposables.push(backLeftGeo);

  const backRightGeo = new THREE.BoxGeometry(3.2, 4.6, 0.16);
  const backRight = new THREE.Mesh(backRightGeo, wallMat);
  backRight.position.set(4.15, 2.3, -3.4);
  backRight.receiveShadow = true;
  group.add(backRight);
  disposables.push(backRightGeo);

  // Header above doorway
  const doorHeaderGeo = new THREE.BoxGeometry(1.24, 2.35, 0.16);
  const doorHeader = new THREE.Mesh(doorHeaderGeo, wallMat);
  doorHeader.position.set(1.95, 3.425, -3.4);
  group.add(doorHeader);
  disposables.push(doorHeaderGeo);

  // Dark hallway recess behind doorway (framing-within-a-frame for Scene 2!)
  const hallBackGeo = new THREE.BoxGeometry(2.6, 3.8, 0.14);
  const hallMat = toonMat('#3d465a');
  const hallBack = new THREE.Mesh(hallBackGeo, hallMat);
  hallBack.position.set(1.95, 1.9, -5.1);
  group.add(hallBack);
  disposables.push(hallBackGeo, hallMat);

  const hallSideGeo = new THREE.BoxGeometry(0.14, 3.8, 1.8);
  const hallLeft = new THREE.Mesh(hallSideGeo, hallMat);
  hallLeft.position.set(0.9, 1.9, -4.25);
  group.add(hallLeft);
  const hallRight = new THREE.Mesh(hallSideGeo, hallMat);
  hallRight.position.set(3.0, 1.9, -4.25);
  group.add(hallRight);
  disposables.push(hallSideGeo);

  // Doorway frame molding
  const frameVGeo = new THREE.BoxGeometry(0.11, 2.28, 0.22);
  const frameL = new THREE.Mesh(frameVGeo, trimMat);
  frameL.position.set(1.33, 1.14, -3.38);
  addInkOutline(frameL, 0.014, INK);
  group.add(frameL);
  const frameR = new THREE.Mesh(frameVGeo, trimMat);
  frameR.position.set(2.57, 1.14, -3.38);
  addInkOutline(frameR, 0.014, INK);
  group.add(frameR);
  const frameTopGeo = new THREE.BoxGeometry(1.36, 0.12, 0.22);
  const frameTop = new THREE.Mesh(frameTopGeo, trimMat);
  frameTop.position.set(1.95, 2.28, -3.38);
  addInkOutline(frameTop, 0.014, INK);
  group.add(frameTop);
  disposables.push(frameVGeo, frameTopGeo);

  // Hinged wooden door leaf (ajar into hallway)
  const doorLeaf = new THREE.Group();
  doorLeaf.position.set(2.51, 0, -3.44);
  const doorGeo = new THREE.BoxGeometry(1.12, 2.2, 0.06);
  const doorMat = toonMat('#8e6242');
  const doorMesh = new THREE.Mesh(doorGeo, doorMat);
  doorMesh.position.set(-0.56, 1.1, 0);
  addInkOutline(doorMesh, 0.014, INK);
  doorLeaf.add(doorMesh);
  const knobGeo = new THREE.SphereGeometry(0.045, 10, 10);
  const brassMat = toonMat('#eab308');
  const knob = new THREE.Mesh(knobGeo, brassMat);
  knob.position.set(-0.96, 1.02, 0.05);
  doorLeaf.add(knob);
  doorLeaf.rotation.y = 0.92;
  group.add(doorLeaf);
  disposables.push(doorGeo, doorMat, knobGeo, brassMat);

  // Left & Right side walls
  const sideWallGeo = new THREE.BoxGeometry(0.16, 4.6, 12.0);
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-4.6, 2.3, 2.0);
  leftWall.receiveShadow = true;
  group.add(leftWall);
  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(4.6, 2.3, 2.0);
  rightWall.receiveShadow = true;
  group.add(rightWall);
  disposables.push(sideWallGeo);

  // Baseboard & wainscot strip along back wall
  const baseGeo = new THREE.BoxGeometry(6.6, 0.22, 0.06);
  const baseMesh = new THREE.Mesh(baseGeo, trimMat);
  baseMesh.position.set(-2.05, 0.11, -3.3);
  group.add(baseMesh);
  const wainGeo = new THREE.BoxGeometry(6.6, 0.85, 0.04);
  const wainMesh = new THREE.Mesh(wainGeo, wainscotMat);
  wainMesh.position.set(-2.05, 0.56, -3.31);
  group.add(wainMesh);
  disposables.push(baseGeo, wainGeo);

  // Framed Window on Back-Left Wall
  const windowGroup = new THREE.Group();
  windowGroup.position.set(-2.05, 1.95, -3.31);
  const winSkyGeo = new THREE.PlaneGeometry(1.72, 1.38);
  const windowSkyMat = new THREE.MeshBasicMaterial({ color: '#9cd2ff' });
  const winSky = new THREE.Mesh(winSkyGeo, windowSkyMat);
  winSky.position.z = 0.02;
  windowGroup.add(winSky);
  disposables.push(winSkyGeo, windowSkyMat);

  const sillGeo = new THREE.BoxGeometry(1.94, 0.09, 0.16);
  const sill = new THREE.Mesh(sillGeo, trimMat);
  sill.position.set(0, -0.72, 0.05);
  addInkOutline(sill, 0.012, INK);
  windowGroup.add(sill);
  const topFrame = new THREE.Mesh(sillGeo, trimMat);
  topFrame.position.set(0, 0.72, 0.04);
  addInkOutline(topFrame, 0.012, INK);
  windowGroup.add(topFrame);

  const winSideGeo = new THREE.BoxGeometry(0.09, 1.48, 0.12);
  const winL = new THREE.Mesh(winSideGeo, trimMat);
  winL.position.set(-0.9, 0, 0.04);
  windowGroup.add(winL);
  const winR = new THREE.Mesh(winSideGeo, trimMat);
  winR.position.set(0.9, 0, 0.04);
  windowGroup.add(winR);
  const mullVGeo = new THREE.BoxGeometry(0.05, 1.38, 0.08);
  const mullV = new THREE.Mesh(mullVGeo, trimMat);
  mullV.position.set(0, 0, 0.04);
  windowGroup.add(mullV);
  const mullHGeo = new THREE.BoxGeometry(1.74, 0.05, 0.08);
  const mullH = new THREE.Mesh(mullHGeo, trimMat);
  mullH.position.set(0, 0.08, 0.04);
  windowGroup.add(mullH);
  group.add(windowGroup);
  disposables.push(sillGeo, winSideGeo, mullVGeo, mullHGeo);

  // Soft morning sunbeam shaft from window (ignored in rewind mask)
  const beamGeo = new THREE.PlaneGeometry(2.1, 3.6);
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#fff4cc',
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const sunbeamMesh = new THREE.Mesh(beamGeo, beamMat);
  sunbeamMesh.position.set(-1.35, 1.45, -1.9);
  sunbeamMesh.rotation.set(-0.32, 0.42, -0.25);
  sunbeamMesh.userData.ignoreRewindMask = true;
  group.add(sunbeamMesh);
  disposables.push(beamGeo, beamMat);

  // Large Minimalist Analog Wall Clock (bold tick marks ONLY, zero numbers!)
  const wallClock = new THREE.Group();
  wallClock.position.set(0.18, 2.38, -3.28);

  const rimGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.09, 30);
  rimGeo.rotateX(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, brassMat);
  addInkOutline(rimMesh, 0.016, INK);
  wallClock.add(rimMesh);

  const dialTex = makeMinimalClockDialTexture();
  const dialGeo = new THREE.CircleGeometry(0.45, 30);
  const dialMat = new THREE.MeshBasicMaterial({ map: dialTex });
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.position.z = 0.048;
  wallClock.add(dialMesh);

  const handMat = toonMat('#16121e');
  const redHandMat = toonMat('#e11d48');

  const clockHourHand = new THREE.Group();
  clockHourHand.position.z = 0.056;
  const hGeo = new THREE.BoxGeometry(0.04, 0.24, 0.012);
  const hMesh = new THREE.Mesh(hGeo, handMat);
  hMesh.position.y = 0.1;
  clockHourHand.add(hMesh);
  wallClock.add(clockHourHand);

  const clockMinuteHand = new THREE.Group();
  clockMinuteHand.position.z = 0.064;
  const mGeo = new THREE.BoxGeometry(0.028, 0.34, 0.012);
  const mMesh = new THREE.Mesh(mGeo, handMat);
  mMesh.position.y = 0.15;
  clockMinuteHand.add(mMesh);
  wallClock.add(clockMinuteHand);

  const clockSecondHand = new THREE.Group();
  clockSecondHand.position.z = 0.072;
  const sGeo = new THREE.BoxGeometry(0.016, 0.38, 0.01);
  const sMesh = new THREE.Mesh(sGeo, redHandMat);
  sMesh.position.y = 0.14;
  clockSecondHand.add(sMesh);
  wallClock.add(clockSecondHand);

  const pinGeo = new THREE.SphereGeometry(0.034, 10, 10);
  const pin = new THREE.Mesh(pinGeo, redHandMat);
  pin.position.z = 0.076;
  wallClock.add(pin);
  group.add(wallClock);
  disposables.push(rimGeo, dialTex, dialGeo, dialMat, handMat, redHandMat, hGeo, mGeo, sGeo, pinGeo);

  // Clean Text-Free Framed Wall Art (replaces old Rewind Log calendar)
  const artTex = makeWallArtTexture();
  const artFrameGeo = new THREE.BoxGeometry(0.68, 0.84, 0.045);
  const artFrameMat = toonMat('#4a3425');
  const artFrame = new THREE.Mesh(artFrameGeo, artFrameMat);
  artFrame.position.set(-0.74, 1.88, -3.3);
  addInkOutline(artFrame, 0.012, INK);
  const artCanvasGeo = new THREE.PlaneGeometry(0.56, 0.72);
  const artCanvasMat = new THREE.MeshBasicMaterial({ map: artTex });
  const artCanvas = new THREE.Mesh(artCanvasGeo, artCanvasMat);
  artCanvas.position.z = 0.026;
  artFrame.add(artCanvas);
  group.add(artFrame);
  disposables.push(artTex, artFrameGeo, artFrameMat, artCanvasGeo, artCanvasMat);

  return {
    group,
    wallClock,
    clockHourHand,
    clockMinuteHand,
    clockSecondHand,
    doorLeaf,
    windowSkyMat,
    sunbeamMesh,
    disposables,
  };
}

export interface BedroomSetHandles {
  group: THREE.Group;
  alarmHand: THREE.Group;
  alarmMinuteHand: THREE.Group;
  fallingMug: THREE.Group;
  spillPuddle: THREE.Mesh;
  splashDrops: THREE.Mesh[];
  disposables: { dispose: () => void }[];
}

export function buildBedroomSet(): BedroomSetHandles {
  const group = new THREE.Group();
  group.name = 'bedroom_set';
  const disposables: { dispose: () => void }[] = [];

  const woodMat = toonMat('#8c5a37');
  const mattressMat = toonMat('#f8fafc');
  const duvetMat = toonMat('#3b6aa0');
  const pillowMat = toonMat('#fffdf7');
  disposables.push(woodMat, mattressMat, duvetMat, pillowMat);

  // Bed (grounded at y = 0, centered around x = -0.35, z = -1.65)
  const bed = new THREE.Group();
  bed.position.set(-0.35, 0, -1.65);

  const frameGeo = new THREE.BoxGeometry(1.75, 0.24, 2.25);
  const frame = new THREE.Mesh(frameGeo, woodMat);
  frame.position.set(0, 0.24, 0);
  frame.castShadow = true;
  frame.receiveShadow = true;
  addInkOutline(frame, 0.016, INK);
  bed.add(frame);

  const legGeo = new THREE.BoxGeometry(0.11, 0.16, 0.11);
  for (const [lx, lz] of [
    [-0.8, -1.04],
    [0.8, -1.04],
    [-0.8, 1.04],
    [0.8, 1.04],
  ]) {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, 0.08, lz);
    bed.add(leg);
  }

  const headGeo = new THREE.BoxGeometry(1.82, 1.08, 0.12);
  const headboard = new THREE.Mesh(headGeo, woodMat);
  headboard.position.set(0, 0.62, -1.1);
  headboard.castShadow = true;
  addInkOutline(headboard, 0.016, INK);
  bed.add(headboard);

  const mattGeo = new THREE.BoxGeometry(1.66, 0.22, 2.12);
  const mattress = new THREE.Mesh(mattGeo, mattressMat);
  mattress.position.set(0, 0.45, 0);
  addInkOutline(mattress, 0.014, INK);
  bed.add(mattress);

  const duvetGeo = new THREE.BoxGeometry(1.7, 0.18, 1.48);
  const duvet = new THREE.Mesh(duvetGeo, duvetMat);
  duvet.position.set(0, 0.52, 0.34);
  addInkOutline(duvet, 0.015, INK);
  bed.add(duvet);

  const pillGeo = new THREE.BoxGeometry(0.62, 0.14, 0.38);
  for (const px of [-0.42, 0.42]) {
    const pillow = new THREE.Mesh(pillGeo, pillowMat);
    pillow.position.set(px, 0.61, -0.76);
    pillow.rotation.x = 0.14;
    addInkOutline(pillow, 0.012, INK);
    bed.add(pillow);
  }
  group.add(bed);
  disposables.push(frameGeo, legGeo, headGeo, mattGeo, duvetGeo, pillGeo);

  // Nightstand (x = 0.96, z = -2.05)
  const stand = new THREE.Group();
  stand.position.set(0.96, 0, -2.05);
  const standBodyGeo = new THREE.BoxGeometry(0.68, 0.58, 0.56);
  const standBody = new THREE.Mesh(standBodyGeo, woodMat);
  standBody.position.y = 0.33;
  standBody.castShadow = true;
  addInkOutline(standBody, 0.014, INK);
  stand.add(standBody);
  const standTopGeo = new THREE.BoxGeometry(0.74, 0.06, 0.62);
  const standTop = new THREE.Mesh(standTopGeo, woodMat);
  standTop.position.y = 0.65;
  addInkOutline(standTop, 0.013, INK);
  stand.add(standTop);
  const sLegGeo = new THREE.BoxGeometry(0.07, 0.08, 0.07);
  for (const [sx, sz] of [
    [-0.28, -0.22],
    [0.28, -0.22],
    [-0.28, 0.22],
    [0.28, 0.22],
  ]) {
    const sl = new THREE.Mesh(sLegGeo, woodMat);
    sl.position.set(sx, 0.04, sz);
    stand.add(sl);
  }
  group.add(stand);
  disposables.push(standBodyGeo, standTopGeo, sLegGeo);

  // Classic Twin-Bell Analog Alarm Clock on Nightstand (ZERO digits/text!)
  const alarmClock = new THREE.Group();
  alarmClock.position.set(0.84, 0.79, -2.06);
  alarmClock.rotation.y = 0.35;

  const alarmBodyMat = toonMat('#e11d48');
  const alarmBrassMat = toonMat('#facc15');
  const alarmHandMat = toonMat('#16121e');
  const alarmDialTex = makeMinimalClockDialTexture();
  const alarmDialMat = new THREE.MeshBasicMaterial({ map: alarmDialTex });

  const bodyGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 22);
  bodyGeo.rotateX(Math.PI / 2);
  const bodyMesh = new THREE.Mesh(bodyGeo, alarmBodyMat);
  addInkOutline(bodyMesh, 0.008, INK);
  alarmClock.add(bodyMesh);

  const faceGeo = new THREE.CircleGeometry(0.095, 22);
  const faceMesh = new THREE.Mesh(faceGeo, alarmDialMat);
  faceMesh.position.z = 0.043;
  alarmClock.add(faceMesh);

  const bellGeo = new THREE.SphereGeometry(0.042, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  for (const side of [-1, 1]) {
    const bell = new THREE.Mesh(bellGeo, alarmBrassMat);
    bell.position.set(side * 0.085, 0.095, 0);
    bell.rotation.z = -side * 0.55;
    addInkOutline(bell, 0.005, INK);
    alarmClock.add(bell);
  }

  const alarmMinuteHand = new THREE.Group();
  alarmMinuteHand.position.z = 0.049;
  const amGeo = new THREE.BoxGeometry(0.012, 0.068, 0.006);
  const amMesh = new THREE.Mesh(amGeo, alarmHandMat);
  amMesh.position.y = 0.028;
  alarmMinuteHand.add(amMesh);
  alarmClock.add(alarmMinuteHand);

  const alarmHand = new THREE.Group();
  alarmHand.position.z = 0.054;
  const ahGeo = new THREE.BoxGeometry(0.008, 0.08, 0.006);
  const ahMesh = new THREE.Mesh(ahGeo, alarmBodyMat);
  ahMesh.position.y = 0.032;
  alarmHand.add(ahMesh);
  alarmClock.add(alarmHand);

  group.add(alarmClock);
  disposables.push(
    alarmBodyMat,
    alarmBrassMat,
    alarmHandMat,
    alarmDialTex,
    alarmDialMat,
    bodyGeo,
    faceGeo,
    bellGeo,
    amGeo,
    ahGeo,
  );

  // Falling Coffee Mug (starts at nightstand edge x=1.18, y=0.745, z=-1.86)
  const fallingMug = new THREE.Group();
  const mugGeo = new THREE.CylinderGeometry(0.066, 0.058, 0.14, 16);
  const mugMat = toonMat('#ef4444');
  const mugMesh = new THREE.Mesh(mugGeo, mugMat);
  mugMesh.castShadow = true;
  addInkOutline(mugMesh, 0.009, INK);
  fallingMug.add(mugMesh);

  const coffeeGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.012, 14);
  const coffeeMat = toonMat('#422515');
  const coffeeTop = new THREE.Mesh(coffeeGeo, coffeeMat);
  coffeeTop.position.y = 0.062;
  fallingMug.add(coffeeTop);

  const handleGeo = new THREE.TorusGeometry(0.038, 0.012, 8, 14, Math.PI);
  const handle = new THREE.Mesh(handleGeo, mugMat);
  handle.position.set(0.064, 0, 0);
  handle.rotation.z = -Math.PI / 2;
  fallingMug.add(handle);

  fallingMug.position.set(1.18, 0.745, -1.86);
  group.add(fallingMug);
  disposables.push(mugGeo, mugMat, coffeeGeo, coffeeMat, handleGeo);

  // Coffee spill puddle on floor + dynamic droplets
  const puddleGeo = new THREE.CylinderGeometry(0.32, 0.34, 0.012, 20);
  const spillPuddle = new THREE.Mesh(puddleGeo, coffeeMat);
  spillPuddle.position.set(1.48, 0.018, -1.52);
  spillPuddle.scale.set(0.01, 1, 0.01);
  group.add(spillPuddle);
  disposables.push(puddleGeo);

  const dropGeo = new THREE.SphereGeometry(0.028, 8, 8);
  const splashDrops: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new THREE.Mesh(dropGeo, coffeeMat);
    d.visible = false;
    group.add(d);
    splashDrops.push(d);
  }
  disposables.push(dropGeo);

  return {
    group,
    alarmHand,
    alarmMinuteHand,
    fallingMug,
    spillPuddle,
    splashDrops,
    disposables,
  };
}

export interface KitchenSetHandles {
  group: THREE.Group;
  toastGroup: THREE.Group;
  toastMat: THREE.MeshToonMaterial;
  toasterLever: THREE.Mesh;
  smokePuffs: THREE.Mesh[];
  disposables: { dispose: () => void }[];
}

export function buildKitchenSet(): KitchenSetHandles {
  const group = new THREE.Group();
  group.name = 'kitchen_set';
  const disposables: { dispose: () => void }[] = [];

  // Counter Cabinet grounded at y = 0 (top at y = 0.92)
  const cabMat = toonMat('#d8e2dc');
  const topMat = toonMat('#f8fafc');
  const handleMat = toonMat('#334155');
  disposables.push(cabMat, topMat, handleMat);

  const cabGeo = new THREE.BoxGeometry(2.6, 0.86, 0.86);
  const cab = new THREE.Mesh(cabGeo, cabMat);
  cab.position.set(0, 0.43, -0.45);
  cab.castShadow = true;
  cab.receiveShadow = true;
  addInkOutline(cab, 0.016, INK);
  group.add(cab);

  const topGeo = new THREE.BoxGeometry(2.72, 0.07, 0.94);
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.set(0, 0.895, -0.45);
  top.receiveShadow = true;
  addInkOutline(top, 0.014, INK);
  group.add(top);

  const doorGeo = new THREE.BoxGeometry(0.76, 0.68, 0.03);
  const pullGeo = new THREE.BoxGeometry(0.14, 0.03, 0.05);
  for (const dx of [-0.82, 0, 0.82]) {
    const d = new THREE.Mesh(doorGeo, cabMat);
    d.position.set(dx, 0.44, 0.0);
    addInkOutline(d, 0.01, INK);
    group.add(d);
    const pull = new THREE.Mesh(pullGeo, handleMat);
    pull.position.set(dx, 0.68, 0.03);
    group.add(pull);
  }
  disposables.push(cabGeo, topGeo, doorGeo, pullGeo);

  // Chrome 2-Slice Toaster sitting on counter (y = 0.93)
  const toaster = new THREE.Group();
  toaster.position.set(0.32, 0.93, -0.28);

  const chromeMat = toonMat('#cbd5e1');
  const slotMat = toonMat('#181420');
  const toasterBodyGeo = new THREE.BoxGeometry(0.44, 0.3, 0.28);
  const toasterBody = new THREE.Mesh(toasterBodyGeo, chromeMat);
  toasterBody.position.y = 0.15;
  toasterBody.castShadow = true;
  addInkOutline(toasterBody, 0.013, INK);
  toaster.add(toasterBody);

  const slotGeo = new THREE.BoxGeometry(0.32, 0.02, 0.048);
  for (const sz of [-0.052, 0.052]) {
    const slot = new THREE.Mesh(slotGeo, slotMat);
    slot.position.set(0, 0.302, sz);
    toaster.add(slot);
  }

  const leverGeo = new THREE.BoxGeometry(0.06, 0.035, 0.05);
  const toasterLever = new THREE.Mesh(leverGeo, slotMat);
  toasterLever.position.set(0.23, 0.21, 0);
  toaster.add(toasterLever);

  // Dual Toast Slices (color transitions charred black <-> golden brown)
  const toastGroup = new THREE.Group();
  const toastMat = toonMat('#241812');
  const toastGeo = new THREE.BoxGeometry(0.26, 0.24, 0.034);
  for (const sz of [-0.052, 0.052]) {
    const slice = new THREE.Mesh(toastGeo, toastMat);
    slice.position.set(0, 0.28, sz);
    addInkOutline(slice, 0.009, INK);
    toastGroup.add(slice);
  }
  toaster.add(toastGroup);

  // Smoke puffs (ignored by rewind mask)
  const smokeGeo = new THREE.SphereGeometry(0.082, 10, 10);
  const smokeMat = new THREE.MeshBasicMaterial({
    color: '#4b5563',
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    puff.userData.ignoreRewindMask = true;
    puff.visible = false;
    toaster.add(puff);
    smokePuffs.push(puff);
  }

  group.add(toaster);
  disposables.push(chromeMat, slotMat, toasterBodyGeo, slotGeo, leverGeo, toastMat, toastGeo, smokeGeo, smokeMat);

  return {
    group,
    toastGroup,
    toastMat,
    toasterLever,
    smokePuffs,
    disposables,
  };
}

export interface LivingDiningHandles {
  sofaGroup: THREE.Group;
  coffeeTableGroup: THREE.Group;
  wobbleVase: THREE.Group;
  diningSetGroup: THREE.Group;
  cafeMugsGroup: THREE.Group;
  bouquetGroup: THREE.Group;
  divorceFolder: THREE.Group;
  slamImpactRing: THREE.Mesh;
  disposables: { dispose: () => void }[];
}

export function buildLivingDiningSets(): LivingDiningHandles {
  const disposables: { dispose: () => void }[] = [];

  // 1. Mid-Century Sofa
  const sofaGroup = new THREE.Group();
  sofaGroup.position.set(-1.35, 0, -2.25);
  const sofaMat = toonMat('#46637f');
  const cushionMat = toonMat('#e9c46a');
  const woodMat = toonMat('#7f4f2c');
  disposables.push(sofaMat, cushionMat, woodMat);

  const seatGeo = new THREE.BoxGeometry(2.15, 0.34, 0.84);
  const seat = new THREE.Mesh(seatGeo, sofaMat);
  seat.position.y = 0.34;
  seat.castShadow = true;
  addInkOutline(seat, 0.015, INK);
  sofaGroup.add(seat);

  const backGeo = new THREE.BoxGeometry(2.15, 0.68, 0.22);
  const back = new THREE.Mesh(backGeo, sofaMat);
  back.position.set(0, 0.72, -0.34);
  addInkOutline(back, 0.015, INK);
  sofaGroup.add(back);

  const armGeo = new THREE.BoxGeometry(0.22, 0.52, 0.84);
  for (const ax of [-1.02, 1.02]) {
    const arm = new THREE.Mesh(armGeo, sofaMat);
    arm.position.set(ax, 0.48, 0);
    addInkOutline(arm, 0.014, INK);
    sofaGroup.add(arm);
  }
  const sLegGeo = new THREE.CylinderGeometry(0.035, 0.025, 0.18, 8);
  for (const [lx, lz] of [
    [-0.95, -0.32],
    [0.95, -0.32],
    [-0.95, 0.32],
    [0.95, 0.32],
  ]) {
    const leg = new THREE.Mesh(sLegGeo, woodMat);
    leg.position.set(lx, 0.09, lz);
    sofaGroup.add(leg);
  }
  const cushGeo = new THREE.BoxGeometry(0.36, 0.34, 0.14);
  const cush = new THREE.Mesh(cushGeo, cushionMat);
  cush.position.set(-0.66, 0.68, -0.14);
  cush.rotation.z = 0.14;
  addInkOutline(cush, 0.01, INK);
  sofaGroup.add(cush);
  disposables.push(seatGeo, backGeo, armGeo, sLegGeo, cushGeo);

  // 2. Coffee Table + Wobbling Vase
  const coffeeTableGroup = new THREE.Group();
  coffeeTableGroup.position.set(0.0, 0, -0.95);
  const ctTopGeo = new THREE.BoxGeometry(1.24, 0.07, 0.68);
  const ctTop = new THREE.Mesh(ctTopGeo, woodMat);
  ctTop.position.y = 0.44;
  ctTop.castShadow = true;
  ctTop.receiveShadow = true;
  addInkOutline(ctTop, 0.013, INK);
  coffeeTableGroup.add(ctTop);
  const ctLegGeo = new THREE.CylinderGeometry(0.03, 0.024, 0.42, 8);
  for (const [lx, lz] of [
    [-0.52, -0.24],
    [0.52, -0.24],
    [-0.52, 0.24],
    [0.52, 0.24],
  ]) {
    const leg = new THREE.Mesh(ctLegGeo, woodMat);
    leg.position.set(lx, 0.21, lz);
    coffeeTableGroup.add(leg);
  }

  // Wobbling Ceramic Vase (pivoted at bottom y = 0.475)
  const wobbleVase = new THREE.Group();
  wobbleVase.position.set(0.0, 0.475, 0.0);
  const vaseMat = toonMat('#2a9d8f');
  const vasePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.095, 0.0),
    new THREE.Vector2(0.125, 0.12),
    new THREE.Vector2(0.062, 0.24),
    new THREE.Vector2(0.085, 0.31),
  ];
  const vaseGeo = new THREE.LatheGeometry(vasePts, 16);
  const vaseMesh = new THREE.Mesh(vaseGeo, vaseMat);
  vaseMesh.castShadow = true;
  addInkOutline(vaseMesh, 0.01, INK);
  wobbleVase.add(vaseMesh);

  const stemGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.18, 6);
  const stemMat = toonMat('#2d6a4f');
  const blossomGeo = new THREE.SphereGeometry(0.048, 10, 10);
  const flowerColors = ['#f43f5e', '#facc15', '#fb923c'];
  flowerColors.forEach((fc, idx) => {
    const st = new THREE.Mesh(stemGeo, stemMat);
    st.position.set((idx - 1) * 0.034, 0.36, (idx % 2) * 0.02 - 0.01);
    st.rotation.z = (idx - 1) * -0.18;
    wobbleVase.add(st);
    const fm = toonMat(fc);
    const fl = new THREE.Mesh(blossomGeo, fm);
    fl.position.set((idx - 1) * 0.062, 0.45, (idx % 2) * 0.03 - 0.015);
    addInkOutline(fl, 0.007, INK);
    wobbleVase.add(fl);
    disposables.push(fm);
  });
  coffeeTableGroup.add(wobbleVase);
  disposables.push(ctTopGeo, ctLegGeo, vaseMat, vaseGeo, stemGeo, stemMat, blossomGeo);

  // 3. Oak Dining Table
  const diningSetGroup = new THREE.Group();
  diningSetGroup.position.set(0, 0, 0.25);

  const dtTopGeo = new THREE.BoxGeometry(1.76, 0.08, 0.96);
  const dtTopMat = toonMat('#9c6644');
  const dtTop = new THREE.Mesh(dtTopGeo, dtTopMat);
  dtTop.position.y = 0.78;
  dtTop.castShadow = true;
  dtTop.receiveShadow = true;
  addInkOutline(dtTop, 0.015, INK);
  diningSetGroup.add(dtTop);

  const dtLegGeo = new THREE.BoxGeometry(0.08, 0.75, 0.08);
  for (const [lx, lz] of [
    [-0.76, -0.38],
    [0.76, -0.38],
    [-0.76, 0.38],
    [0.76, 0.38],
  ]) {
    const leg = new THREE.Mesh(dtLegGeo, woodMat);
    leg.position.set(lx, 0.375, lz);
    addInkOutline(leg, 0.009, INK);
    diningSetGroup.add(leg);
  }
  disposables.push(dtTopGeo, dtTopMat, dtLegGeo);

  // Café mugs for Scene 7
  const cafeMugsGroup = new THREE.Group();
  const cMugGeo = new THREE.CylinderGeometry(0.055, 0.05, 0.12, 12);
  const cMugMatA = toonMat('#f8fafc');
  const cMugMatB = toonMat('#38bdf8');
  const m1 = new THREE.Mesh(cMugGeo, cMugMatA);
  m1.position.set(-0.42, 0.88, 0.05);
  addInkOutline(m1, 0.008, INK);
  cafeMugsGroup.add(m1);
  const m2 = new THREE.Mesh(cMugGeo, cMugMatB);
  m2.position.set(0.36, 0.88, -0.14);
  addInkOutline(m2, 0.008, INK);
  cafeMugsGroup.add(m2);
  diningSetGroup.add(cafeMugsGroup);
  disposables.push(cMugGeo, cMugMatA, cMugMatB);

  // 4. Apology Flower Bouquet
  const bouquetGroup = new THREE.Group();
  const wrapGeo = new THREE.ConeGeometry(0.15, 0.36, 14);
  wrapGeo.rotateX(Math.PI);
  const wrapMat = toonMat('#e6ccb2');
  const wrapMesh = new THREE.Mesh(wrapGeo, wrapMat);
  addInkOutline(wrapMesh, 0.01, INK);
  bouquetGroup.add(wrapMesh);
  const roseMat = toonMat('#e11d48');
  const roseGeo = new THREE.SphereGeometry(0.062, 10, 10);
  for (const [rx, ry, rz] of [
    [0, 0.22, 0],
    [-0.075, 0.19, 0.05],
    [0.075, 0.19, 0.04],
    [-0.045, 0.2, -0.06],
    [0.055, 0.2, -0.05],
  ]) {
    const r = new THREE.Mesh(roseGeo, roseMat);
    r.position.set(rx, ry, rz);
    addInkOutline(r, 0.007, INK);
    bouquetGroup.add(r);
  }
  disposables.push(wrapGeo, wrapMat, roseMat, roseGeo);

  // 5. Pure Graphic Red-Sealed Divorce Document Folder + Fountain Pen (ZERO text/numbers!)
  const divorceFolder = new THREE.Group();
  const folderGeo = new THREE.BoxGeometry(0.48, 0.024, 0.6);
  const folderMat = toonMat('#e9c46a');
  const folderBase = new THREE.Mesh(folderGeo, folderMat);
  folderBase.castShadow = true;
  addInkOutline(folderBase, 0.009, INK);
  divorceFolder.add(folderBase);

  const paperTex = makeGraphicDivorcePaperTexture();
  const paperGeo = new THREE.PlaneGeometry(0.44, 0.56);
  const paperMat = new THREE.MeshBasicMaterial({ map: paperTex });
  const paperMesh = new THREE.Mesh(paperGeo, paperMat);
  paperMesh.rotation.x = -Math.PI / 2;
  paperMesh.position.y = 0.014;
  divorceFolder.add(paperMesh);

  const penGeo = new THREE.CylinderGeometry(0.012, 0.01, 0.24, 10);
  penGeo.rotateZ(Math.PI / 2);
  const penMat = toonMat('#1e293b');
  const pen = new THREE.Mesh(penGeo, penMat);
  pen.position.set(0.14, 0.026, 0.15);
  pen.rotation.y = 0.55;
  divorceFolder.add(pen);

  // Pure visual table slam impact ring (replaces text badge in Scene 16!)
  const slamRingGeo = new THREE.RingGeometry(0.28, 0.36, 32);
  slamRingGeo.rotateX(-Math.PI / 2);
  const slamRingMat = new THREE.MeshBasicMaterial({
    color: '#ff3b5c',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const slamImpactRing = new THREE.Mesh(slamRingGeo, slamRingMat);
  slamImpactRing.position.y = 0.022;
  slamImpactRing.userData.ignoreRewindMask = true;
  slamImpactRing.visible = false;
  divorceFolder.add(slamImpactRing);

  disposables.push(
    folderGeo,
    folderMat,
    paperTex,
    paperGeo,
    paperMat,
    penGeo,
    penMat,
    slamRingGeo,
    slamRingMat,
  );

  return {
    sofaGroup,
    coffeeTableGroup,
    wobbleVase,
    diningSetGroup,
    cafeMugsGroup,
    bouquetGroup,
    divorceFolder,
    slamImpactRing,
    disposables,
  };
}

export interface TimeVfxHandles {
  group: THREE.Group;
  rippleRingOuter: THREE.Mesh;
  rippleRingInner: THREE.Mesh;
  rippleOuterMat: THREE.MeshBasicMaterial;
  rippleInnerMat: THREE.MeshBasicMaterial;
  wakeRing: THREE.Mesh;
  disposables: { dispose: () => void }[];
}

export function buildTimeVfxGroup(): TimeVfxHandles {
  const group = new THREE.Group();
  group.name = 'time_rewind_vfx';
  const disposables: { dispose: () => void }[] = [];

  // 1. Physical 3D Expanding Ripple Shockwave Rings (ignored in exempt mask)
  const outerGeo = new THREE.TorusGeometry(1.0, 0.038, 12, 48);
  const rippleOuterMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rippleRingOuter = new THREE.Mesh(outerGeo, rippleOuterMat);
  rippleRingOuter.userData.ignoreRewindMask = true;
  rippleRingOuter.visible = false;
  group.add(rippleRingOuter);

  const innerGeo = new THREE.TorusGeometry(0.76, 0.024, 10, 44);
  const rippleInnerMat = new THREE.MeshBasicMaterial({
    color: '#fae10c',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const rippleRingInner = new THREE.Mesh(innerGeo, rippleInnerMat);
  rippleRingInner.userData.ignoreRewindMask = true;
  rippleRingInner.visible = false;
  group.add(rippleRingInner);
  disposables.push(outerGeo, rippleOuterMat, innerGeo, rippleInnerMat);

  // 2. Scene 3 Morning Awakening Temporal Hand Ring
  const wakeGeo = new THREE.TorusGeometry(0.24, 0.018, 10, 32);
  const wakeMat = new THREE.MeshBasicMaterial({
    color: '#4ade80',
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const wakeRing = new THREE.Mesh(wakeGeo, wakeMat);
  wakeRing.userData.ignoreRewindMask = true;
  wakeRing.visible = false;
  group.add(wakeRing);
  disposables.push(wakeGeo, wakeMat);

  return {
    group,
    rippleRingOuter,
    rippleRingInner,
    rippleOuterMat,
    rippleInnerMat,
    wakeRing,
    disposables,
  };
}
