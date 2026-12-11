import * as THREE from 'three';
import { addScreenSpaceOutline, createToonGradient } from './shaders';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';

const INK_COLOR = 0x16121e;

export interface DisposableItem {
  dispose: () => void;
}

export interface BankStanchionHandle {
  group: THREE.Group;
  basePos: THREE.Vector3;
}

export interface BankLobbyHandles {
  group: THREE.Group;
  leftDoorPivot: THREE.Group;
  rightDoorPivot: THREE.Group;
  vaultWheel: THREE.Group;
  cashDrawer: THREE.Group;
  stanchions: BankStanchionHandle[];
  belts: THREE.Mesh[];
  updateStanchionBelts: () => void;
  kioskGroup: THREE.Group;
  kioskButtonGlow: THREE.Mesh;
  kioskButtonMat: THREE.MeshStandardMaterial;
  kioskTicket: THREE.Group;
  clockGroup: THREE.Group;
  hourHandPivot: THREE.Group;
  minuteHandPivot: THREE.Group;
  secondHandPivot: THREE.Group;
  setClockTime: (hours: number, minutes: number, seconds?: number) => void;
  counterCashTeller: THREE.Group;
  counterCashDeposit: THREE.Group;
  worldDuffel: DuffelBagHandles;
  disposables: DisposableItem[];
}

export interface DuffelBagHandles {
  group: THREE.Group;
  zipperFlap: THREE.Group;
  innerCash: THREE.Group;
  strapGroup: THREE.Group;
  setOpenAmount: (open01: number) => void;
}

function track<T extends { dispose: () => void }>(list: DisposableItem[], obj: T): T {
  list.push(obj);
  return obj;
}

function outlineMesh(mesh: THREE.Mesh, px = 1.9): THREE.Mesh {
  addScreenSpaceOutline(mesh, px, INK_COLOR);
  return mesh;
}

// ============================================================================
// PROCEDURAL ZERO-TEXT TEXTURES (MARBLE, WOOD SLATS, TICKET, KIOSK SCREEN, KNIT)
// ============================================================================

function createMarbleFloorTexture(disposables: DisposableItem[]): THREE.CanvasTexture {
  const canvas = create2dCanvas(512, 512);
  const ctx = get2dContext(canvas);

  ctx.fillStyle = '#e9ecef';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle tile checkerboard tonal variation (2x2 large marble tiles)
  const tileColors = ['#edf0f3', '#e4e8ed', '#e6eaef', '#eff2f5'];
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      ctx.fillStyle = tileColors[ty * 2 + tx];
      ctx.fillRect(tx * 256, ty * 256, 256, 256);
    }
  }

  // Soft diagonal marble veining (pure abstract lines, zero text)
  ctx.strokeStyle = 'rgba(155, 168, 184, 0.22)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    const sx = (i * 97) % 512;
    const sy = (i * 151) % 512;
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(sx + 60, sy + 28, sx + 115, sy - 20, sx + 190, sy + 52);
    ctx.stroke();
  }

  // Crisp subtle tile grout seams
  ctx.strokeStyle = 'rgba(120, 132, 148, 0.36)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);
  ctx.strokeRect(257, 1, 254, 254);
  ctx.strokeRect(1, 257, 254, 254);
  ctx.strokeRect(257, 257, 254, 254);

  const tex = createCanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 7);
  tex.needsUpdate = true;
  return track(disposables, tex);
}

function createWoodPanelTexture(disposables: DisposableItem[]): THREE.CanvasTexture {
  const canvas = create2dCanvas(256, 256);
  const ctx = get2dContext(canvas);
  ctx.fillStyle = '#8b6343';
  ctx.fillRect(0, 0, 256, 256);

  const slats = 16;
  const sw = 256 / slats;
  for (let i = 0; i < slats; i++) {
    const shade = i % 2 === 0 ? '#976c4a' : '#855c3d';
    ctx.fillStyle = shade;
    ctx.fillRect(i * sw + 2, 0, sw - 4, 256);
    // Dark recessed gap between vertical wood slats
    ctx.fillStyle = '#3a2719';
    ctx.fillRect(i * sw, 0, 2.5, 256);
  }

  const tex = createCanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.needsUpdate = true;
  return track(disposables, tex);
}

function createKioskScreenTexture(disposables: DisposableItem[]): THREE.CanvasTexture {
  // ZERO letters, ZERO numbers — pure crisp geometric green/blue icon buttons!
  const canvas = create2dCanvas(256, 320);
  const ctx = get2dContext(canvas);

  // Clean modern UI dark-slate screen background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 320);

  // Top header accent bar (pure color block, no text)
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(14, 14, 228, 36);
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(36, 32, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#64748b';
  ctx.fillRect(58, 27, 92, 10);

  // Large Primary GREEN Touch Button (with clean geometric ticket/arrow icon)
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.roundRect(22, 68, 212, 94, 14);
  ctx.fill();
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 4;
  ctx.stroke();
  // Pure icon: white circle + ticket notch shape inside button
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(92, 92, 72, 46, 8);
  ctx.fill();
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(104, 105, 48, 6);
  ctx.fillRect(104, 119, 34, 6);

  // Secondary BLUE Touch Buttons (bottom row, pure geometric icons)
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.roundRect(22, 178, 98, 76, 12);
  ctx.fill();
  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.arc(71, 216, 16, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.roundRect(136, 178, 98, 76, 12);
  ctx.fill();
  ctx.fillStyle = '#dbeafe';
  ctx.fillRect(169, 200, 32, 32);

  // Bottom progress bar dots
  ctx.fillStyle = '#334155';
  ctx.fillRect(22, 274, 212, 12);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(22, 274, 84, 12);

  const tex = createCanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return track(disposables, tex);
}

function createAbstractTicketTexture(disposables: DisposableItem[]): THREE.CanvasTexture {
  // White plain paper slip with abstract black horizontal bars ONLY (ZERO letters/numbers!)
  const canvas = create2dCanvas(128, 192);
  const ctx = get2dContext(canvas);

  ctx.fillStyle = '#fcfcfd';
  ctx.fillRect(0, 0, 128, 192);

  ctx.strokeStyle = '#16121e';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 186);

  // Top abstract bar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(24, 24, 80, 10);
  // Thick center graphic block (abstract queue marker, no digits)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(28, 56, 72, 26);
  ctx.fillStyle = '#fcfcfd';
  ctx.fillRect(36, 65, 56, 8);
  // Thin abstract lines below
  ctx.fillStyle = '#475569';
  ctx.fillRect(22, 104, 84, 7);
  ctx.fillRect(30, 122, 68, 7);
  ctx.fillRect(22, 140, 84, 7);
  ctx.fillRect(38, 158, 52, 6);

  const tex = createCanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return track(disposables, tex);
}

function createAnalogClockFaceTexture(disposables: DisposableItem[]): THREE.CanvasTexture {
  // Large analog dial with 12 clean tick marks ONLY — ZERO numbers or text!
  const canvas = create2dCanvas(512, 512);
  const ctx = get2dContext(canvas);
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 512);

  // Crisp subtle inner track ring
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  // 60 minute ticks + 12 bold hour ticks (pure geometric dashes, zero digits!)
  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isQuarter = i % 15 === 0;
    const isHour = i % 5 === 0;
    const rOuter = 216;
    const rInner = isQuarter ? 168 : isHour ? 182 : 204;
    ctx.strokeStyle = isQuarter ? '#0f172a' : isHour ? '#1e293b' : '#94a3b8';
    ctx.lineWidth = isQuarter ? 13 : isHour ? 8 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner);
    ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter);
    ctx.stroke();
  }

  const tex = createCanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return track(disposables, tex);
}

// ============================================================================
// STANDALONE INTERACTIVE PROP BUILDERS (CASH, TICKETS, DUFFEL, PISTOL, MASKS)
// ============================================================================

export function buildQueueTicketMesh(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  const tex = createAbstractTicketTexture(disposables);
  const mat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.72,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const geo = track(disposables, new THREE.PlaneGeometry(0.11, 0.165));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

export function buildCashBundleGroup(
  disposables: DisposableItem[],
  variant: 'green' | 'red' | 'mixed' = 'mixed',
): THREE.Group {
  const g = new THREE.Group();
  const toonGrad = track(disposables, createToonGradient([95, 190, 255]));
  const greenMat = track(
    disposables,
    new THREE.MeshToonMaterial({ color: '#2f9e5b', gradientMap: toonGrad }),
  );
  const redMat = track(
    disposables,
    new THREE.MeshToonMaterial({ color: '#d14b52', gradientMap: toonGrad }),
  );
  const bandMat = track(
    disposables,
    new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: toonGrad }),
  );

  const stackGeo = track(disposables, new THREE.BoxGeometry(0.18, 0.042, 0.088));
  const bandGeo = track(disposables, new THREE.BoxGeometry(0.042, 0.046, 0.093));

  const layers = variant === 'mixed' ? 3 : 2;
  for (let i = 0; i < layers; i++) {
    const mat =
      variant === 'green'
        ? greenMat
        : variant === 'red'
          ? redMat
          : i % 2 === 0
            ? greenMat
            : redMat;
    const block = outlineMesh(new THREE.Mesh(stackGeo, mat), 1.55);
    block.position.set(
      (i - (layers - 1) * 0.5) * 0.008,
      0.021 + i * 0.043,
      (i % 2 === 0 ? 1 : -1) * 0.005,
    );
    block.rotation.y = (i - 1) * 0.08;
    block.castShadow = true;
    const band = new THREE.Mesh(bandGeo, bandMat);
    block.add(band);
    g.add(block);
  }
  return g;
}

export function buildMattePistolGroup(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#1b1d24',
      roughness: 0.82,
      metalness: 0.22,
    }),
  );
  const metalMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#2b2f3a',
      roughness: 0.65,
      metalness: 0.45,
    }),
  );

  // Slide & barrel pointing along +Z
  const slide = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.036, 0.048, 0.23)), metalMat),
    1.7,
  );
  slide.position.set(0, 0.045, 0.07);
  slide.castShadow = true;

  // Muzzle tip
  const muzzle = new THREE.Mesh(
    track(disposables, new THREE.CylinderGeometry(0.011, 0.011, 0.024, 10)),
    bodyMat,
  );
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.048, 0.19);

  // Angled handle grip
  const grip = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.032, 0.115, 0.056)), bodyMat),
    1.6,
  );
  grip.position.set(0, -0.022, -0.018);
  grip.rotation.x = 0.24;

  // Trigger guard loop
  const guard = new THREE.Mesh(
    track(disposables, new THREE.TorusGeometry(0.022, 0.005, 6, 12)),
    bodyMat,
  );
  guard.rotation.y = Math.PI / 2;
  guard.position.set(0, 0.005, 0.034);

  g.add(slide, muzzle, grip, guard);
  return g;
}

export function buildDuffelBagGroup(disposables: DisposableItem[]): DuffelBagHandles {
  const group = new THREE.Group();
  const bagMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#1a1c24',
      roughness: 0.86,
      metalness: 0.08,
    }),
  );
  const trimMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#2d313d',
      roughness: 0.72,
      metalness: 0.18,
    }),
  );
  const zipMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.35,
      metalness: 0.8,
    }),
  );

  // Main barrel body resting flush on Y = 0
  const body = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.CylinderGeometry(0.175, 0.185, 0.54, 16)), bagMat),
    2.1,
  );
  body.rotation.z = Math.PI / 2;
  body.scale.set(0.88, 1.0, 0.92);
  body.position.set(0, 0.16, 0);
  body.castShadow = true;
  group.add(body);

  // End caps + side zippered pockets
  for (const s of [-1, 1]) {
    const pocket = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.CylinderGeometry(0.145, 0.155, 0.055, 14)), trimMat),
      1.6,
    );
    pocket.rotation.z = Math.PI / 2;
    pocket.position.set(s * 0.275, 0.16, 0);
    group.add(pocket);
  }

  // Dark inner cavity visible when flap opens
  const cavity = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.42, 0.04, 0.16)),
    track(disposables, new THREE.MeshBasicMaterial({ color: '#090a0e' })),
  );
  cavity.position.set(0, 0.295, 0);
  group.add(cavity);

  // Hinged top zipper flap
  const zipperFlap = new THREE.Group();
  zipperFlap.position.set(0, 0.305, -0.075);
  const flapMesh = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.44, 0.028, 0.17)), trimMat),
    1.5,
  );
  flapMesh.position.set(0, 0.008, 0.075);
  const zipTrack = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.42, 0.012, 0.018)),
    zipMat,
  );
  zipTrack.position.set(0, 0.022, 0.148);
  zipperFlap.add(flapMesh, zipTrack);
  group.add(zipperFlap);

  // Stacked cash visible inside duffel when unzipped!
  const innerCash = new THREE.Group();
  innerCash.position.set(0, 0.26, 0.0);
  const cashA = buildCashBundleGroup(disposables, 'green');
  cashA.position.set(-0.09, 0, 0);
  const cashB = buildCashBundleGroup(disposables, 'red');
  cashB.position.set(0.09, 0.01, 0.01);
  innerCash.add(cashA, cashB);
  innerCash.visible = false;
  group.add(innerCash);

  // Twin top carry handles
  const handleGeo = track(disposables, new THREE.TorusGeometry(0.09, 0.014, 8, 16, Math.PI));
  for (const sz of [-0.085, 0.085]) {
    const h = outlineMesh(new THREE.Mesh(handleGeo, trimMat), 1.4);
    h.position.set(0, 0.29, sz);
    group.add(h);
  }

  // Shoulder strap loop
  const strapGroup = new THREE.Group();
  const strap = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.TorusGeometry(0.24, 0.016, 8, 22, Math.PI)), trimMat),
    1.5,
  );
  strap.position.set(0, 0.23, 0);
  strapGroup.add(strap);
  group.add(strapGroup);

  const setOpenAmount = (open01: number) => {
    const v = THREE.MathUtils.clamp(open01, 0, 1);
    zipperFlap.rotation.x = -v * 1.65;
    innerCash.visible = v > 0.15;
    innerCash.position.y = 0.24 + v * 0.055;
  };

  return { group, zipperFlap, innerCash, strapGroup, setOpenAmount };
}

/**
 * Knitted black ski mask (balaclava) contoured cleanly around Stickman3DRig's head ellipsoid
 * (HEAD_RX = 0.26, HEAD_RY = 0.245, HEAD_RZ = 0.23) using a smooth high-resolution equirectangular
 * alphaMask so the eye window & mouth opening have crisp, non-jagged oval edges with zero clipping.
 */
export function buildBalaclavaMaskGroup(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'robber_balaclava_mask';

  // Generate smooth pixel-exact alphaMap & subtle ribbed knit albedo matching SphereGeometry UVs
  const w = 512;
  const h = 256;
  const alphaCanvas = create2dCanvas(w, h);
  const aCtx = get2dContext(alphaCanvas);
  const aImg = aCtx.createImageData(w, h);

  const colorCanvas = create2dCanvas(w, h);
  const cCtx = get2dContext(colorCanvas);
  const cImg = cCtx.createImageData(w, h);

  for (let py = 0; py < h; py++) {
    const v = 1 - (py + 0.5) / h;
    const theta = (1 - v) * Math.PI;
    const sinT = Math.sin(theta);
    const ny = Math.cos(theta);

    for (let px = 0; px < w; px++) {
      const u = (px + 0.5) / w;
      const phi = u * Math.PI * 2;
      const nx = -Math.cos(phi) * sinT;
      const nz = Math.sin(phi) * sinT;

      // Smooth oval distance metrics on front +Z face
      const eyeD = Math.sqrt(Math.pow(nx / 0.64, 2) + Math.pow((ny - 0.13) / 0.26, 2));
      const mouthD = Math.sqrt(Math.pow(nx / 0.28, 2) + Math.pow((ny + 0.31) / 0.13, 2));

      const inEye = nz > 0.45 && eyeD < 1.0;
      const inMouth = nz > 0.58 && mouthD < 1.0;
      const onRim =
        (nz > 0.42 && eyeD >= 1.0 && eyeD < 1.13) ||
        (nz > 0.55 && mouthD >= 1.0 && mouthD < 1.18);

      const idx = (py * w + px) * 4;
      const alphaVal = inEye || inMouth ? 0 : 255;
      aImg.data[idx] = alphaVal;
      aImg.data[idx + 1] = alphaVal;
      aImg.data[idx + 2] = alphaVal;
      aImg.data[idx + 3] = 255;

      // Subtle vertical knit rib texture + slightly lighter stitched border around openings
      const rib = Math.sin(u * Math.PI * 72) * 5;
      const baseR = onRim ? 42 : 24 + rib;
      const baseG = onRim ? 46 : 27 + rib;
      const baseB = onRim ? 60 : 36 + rib;
      cImg.data[idx] = Math.max(12, Math.min(255, baseR));
      cImg.data[idx + 1] = Math.max(14, Math.min(255, baseG));
      cImg.data[idx + 2] = Math.max(18, Math.min(255, baseB));
      cImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  cCtx.putImageData(cImg, 0, 0);

  const alphaTex = track(disposables, createCanvasTexture(alphaCanvas));
  alphaTex.needsUpdate = true;
  const colorTex = track(disposables, createCanvasTexture(colorCanvas));
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.needsUpdate = true;

  const maskMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      map: colorTex,
      alphaMap: alphaTex,
      alphaTest: 0.5,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const collarMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#191c26',
      roughness: 0.92,
      metalness: 0.04,
    }),
  );

  const sphereGeo = track(disposables, new THREE.SphereGeometry(1, 40, 28));
  const posAttr = sphereGeo.attributes.position as THREE.BufferAttribute;
  const rx = 0.273;
  const ry = 0.258;
  const rz = 0.244;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const neckDrop = y < -0.55 ? (-0.55 - y) * 0.24 : 0;
    posAttr.setXYZ(i, x * rx, y * ry - neckDrop, z * rz);
  }
  sphereGeo.computeVertexNormals();

  const shell = new THREE.Mesh(sphereGeo, maskMat);
  shell.castShadow = true;
  g.add(shell);

  // Subtle knit neck collar tuck
  const collar = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.CylinderGeometry(0.11, 0.135, 0.10, 14)), collarMat),
    1.7,
  );
  collar.position.set(0, -0.275, -0.01);
  g.add(collar);

  return g;
}

/**
 * Teller plain lanyard strap + blank white ID card (ZERO text/logos) attached to torsoSocket.
 */
export function buildTellerLanyardGroup(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  const strapMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.75 }),
  );
  const cardMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 }),
  );
  const clipMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.25 }),
  );

  // V-shaped neck lanyard strips on front of chest
  for (const s of [-1, 1]) {
    const strip = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(0.016, 0.21, 0.008)),
      strapMat,
    );
    strip.position.set(s * 0.048, 0.43, 0.105);
    strip.rotation.z = s * 0.36;
    g.add(strip);
  }
  const clip = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.022, 0.022, 0.014)),
    clipMat,
  );
  clip.position.set(0, 0.33, 0.115);

  // Plain blank white badge card (zero text!)
  const badge = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.072, 0.095, 0.008)), cardMat),
    1.3,
  );
  badge.position.set(0, 0.272, 0.118);

  g.add(clip, badge);
  return g;
}

/**
 * Grandma's woven cloth tote bag attached to her hand socket (zero text/logos).
 */
export function buildGrandmaToteBagGroup(disposables: DisposableItem[]): THREE.Group {
  const g = new THREE.Group();
  const clothMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#c49b76', roughness: 0.88 }),
  );
  const trimMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#8f6544', roughness: 0.85 }),
  );

  const bag = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.24, 0.26, 0.11)), clothMat),
    1.8,
  );
  bag.position.set(0, -0.21, 0);
  bag.castShadow = true;

  // Decorative woven stripe band (zero text!)
  const stripe = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.246, 0.045, 0.114)),
    trimMat,
  );
  stripe.position.set(0, -0.17, 0);

  const handle = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.TorusGeometry(0.078, 0.012, 8, 16, Math.PI)), trimMat),
    1.4,
  );
  handle.position.set(0, -0.078, 0);

  g.add(bag, stripe, handle);
  return g;
}

// ============================================================================
// MAIN BANK INTERIOR LOBBY + TELLER + VAULT + STANCHIONS + KIOSK + CLOCK
// ============================================================================

export function buildBankLobbyEnvironment(lowSpec: boolean): BankLobbyHandles {
  const disposables: DisposableItem[] = [];
  const group = new THREE.Group();
  group.name = 'bank_lobby_environment';

  const toonGrad = track(disposables, createToonGradient([95, 190, 255]));
  const marbleTex = createMarbleFloorTexture(disposables);
  const woodTex = createWoodPanelTexture(disposables);
  const kioskScreenTex = createKioskScreenTexture(disposables);
  const clockFaceTex = createAnalogClockFaceTexture(disposables);

  // Materials
  const floorMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      map: marbleTex,
      roughness: 0.14,
      metalness: 0.08,
    }),
  );
  const concreteWallMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#dfe4ea',
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  const woodAccentMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      map: woodTex,
      roughness: 0.56,
      metalness: 0.04,
    }),
  );
  const ceilingMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#eef1f5',
      roughness: 0.88,
    }),
  );
  const recessedLightMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#fff6e0',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  const brushedAluminumMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.24,
      metalness: 0.85,
    }),
  );
  const darkMetalMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#2d3544',
      roughness: 0.34,
      metalness: 0.72,
    }),
  );
  const vaultSteelMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#768394',
      roughness: 0.32,
      metalness: 0.82,
    }),
  );
  const vaultDarkSteelMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#3f4957',
      roughness: 0.42,
      metalness: 0.76,
    }),
  );
  const redBeltMat = track(
    disposables,
    new THREE.MeshToonMaterial({
      color: '#c92a35',
      gradientMap: toonGrad,
      side: THREE.DoubleSide,
    }),
  );
  const counterMarbleMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#f1f3f5',
      roughness: 0.18,
      metalness: 0.05,
    }),
  );
  const counterWoodMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#5b402c',
      roughness: 0.58,
      metalness: 0.04,
    }),
  );
  // Physical transmissive teller & door glass (with software-WebGL fallback per Three.js skill!)
  const tellerGlassMat = track(
    disposables,
    new THREE.MeshPhysicalMaterial({
      color: '#e8f6ff',
      transmission: lowSpec ? 0 : 0.86,
      transparent: true,
      opacity: lowSpec ? 0.28 : 1.0,
      roughness: 0.08,
      metalness: 0.0,
      ior: 1.48,
      thickness: 0.18,
      reflectivity: 0.7,
      depthWrite: false,
    }),
  );
  const doorGlassMat = track(
    disposables,
    new THREE.MeshPhysicalMaterial({
      color: '#dff2ff',
      transmission: lowSpec ? 0 : 0.82,
      transparent: true,
      opacity: lowSpec ? 0.32 : 1.0,
      roughness: 0.1,
      ior: 1.5,
      thickness: 0.14,
      depthWrite: false,
    }),
  );

  // --------------------------------------------------------------------------
  // 1. ARCHITECTURAL SHELL (FLOOR, WALLS, WOOD PANELS, RECESSED CEILING)
  // --------------------------------------------------------------------------
  const floor = new THREE.Mesh(track(disposables, new THREE.PlaneGeometry(11.6, 12.6)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Subtle exterior concrete apron visible through glass doors
  const outsideApron = new THREE.Mesh(
    track(disposables, new THREE.PlaneGeometry(14, 6)),
    track(disposables, new THREE.MeshStandardMaterial({ color: '#c4cbd4', roughness: 0.88 })),
  );
  outsideApron.rotation.x = -Math.PI / 2;
  outsideApron.position.set(0, -0.015, 8.6);
  group.add(outsideApron);

  // Back wall behind teller & vault (z = -5.2)
  const backWall = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(11.6, 5.2, 0.25)),
    concreteWallMat,
  );
  backWall.position.set(0, 2.6, -5.25);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Vertical wood slat accent panels flanking the vault on the back wall (zero text!)
  for (const sx of [-3.4, 3.4]) {
    const slatPanel = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(3.4, 4.8, 0.12)), woodAccentMat),
      1.6,
    );
    slatPanel.position.set(sx, 2.4, -5.06);
    slatPanel.receiveShadow = true;
    group.add(slatPanel);
  }

  // Side walls (x = -5.5 and x = +5.5) with clean wainscoting trim (no posters!)
  for (const side of [-1, 1]) {
    const sWall = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(0.25, 5.2, 11.4)),
      concreteWallMat,
    );
    sWall.position.set(side * 5.55, 2.6, 0.2);
    sWall.receiveShadow = true;
    group.add(sWall);

    // Lower minimalist wood wainscoting band
    const wainscot = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(0.08, 1.35, 11.1)),
      woodAccentMat,
    );
    wainscot.position.set(side * 5.4, 0.675, 0.2);
    group.add(wainscot);

    // Architectural pilasters for clean depth rhythm
    for (const pz of [-3.4, -0.6, 2.2, 4.6]) {
      const pilaster = outlineMesh(
        new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.26, 5.0, 0.34)), concreteWallMat),
        1.5,
      );
      pilaster.position.set(side * 5.34, 2.5, pz);
      group.add(pilaster);
    }
  }

  // Ceiling with recessed glowing LED panels
  const ceiling = new THREE.Mesh(
    track(disposables, new THREE.PlaneGeometry(11.6, 11.8)),
    ceilingMat,
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 5.0, 0.2);
  group.add(ceiling);

  const lightPanelGeo = track(disposables, new THREE.BoxGeometry(1.5, 0.06, 0.52));
  const lightTrimGeo = track(disposables, new THREE.BoxGeometry(1.64, 0.08, 0.64));
  for (const lz of [-3.2, -0.8, 1.6, 3.9]) {
    for (const lx of [-2.4, 0, 2.4]) {
      const trim = new THREE.Mesh(lightTrimGeo, darkMetalMat);
      trim.position.set(lx, 4.98, lz);
      const panel = new THREE.Mesh(lightPanelGeo, recessedLightMat);
      panel.position.set(lx, 4.95, lz);
      group.add(trim, panel);
    }
  }

  // --------------------------------------------------------------------------
  // 2. FRONT DOUBLE ALUMINUM GLASS ENTRANCE DOORS (z = +5.4)
  // --------------------------------------------------------------------------
  const frontWallZ = 5.45;
  // Side glass curtain wall flanking the central double doors (door opening x in [-1.5, 1.5])
  for (const side of [-1, 1]) {
    const flankWall = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(3.9, 1.0, 0.22)),
      concreteWallMat,
    );
    flankWall.position.set(side * 3.55, 0.5, frontWallZ);
    const flankGlass = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(3.8, 3.8, 0.06)),
      doorGlassMat,
    );
    flankGlass.position.set(side * 3.55, 2.9, frontWallZ);
    flankGlass.renderOrder = 4;
    const mullion = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.12, 5.0, 0.16)), brushedAluminumMat),
      1.6,
    );
    mullion.position.set(side * 1.56, 2.5, frontWallZ);
    group.add(flankWall, flankGlass, mullion);
  }
  // Transom header beam above double doors
  const doorHeader = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(3.26, 0.22, 0.2)), brushedAluminumMat),
    1.7,
  );
  doorHeader.position.set(0, 2.95, frontWallZ);
  const transomGlass = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(3.04, 1.9, 0.06)),
    doorGlassMat,
  );
  transomGlass.position.set(0, 4.0, frontWallZ);
  transomGlass.renderOrder = 4;
  group.add(doorHeader, transomGlass);

  // Hinged Double Doors (swing INWARD toward -Z when Robber kicks them open!)
  function buildGlassDoorLeaf(hingeSide: -1 | 1): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(hingeSide * 1.48, 0, frontWallZ);
    const w = 1.44;
    const h = 2.82;
    const cx = -hingeSide * (w * 0.5);

    // Outer aluminum rails
    const topRail = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(w, 0.14, 0.09)), brushedAluminumMat),
      1.6,
    );
    topRail.position.set(cx, h - 0.07, 0);
    const botRail = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(w, 0.22, 0.09)), brushedAluminumMat),
      1.6,
    );
    botRail.position.set(cx, 0.11, 0);
    const stileHinge = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(0.11, h, 0.09)),
      brushedAluminumMat,
    );
    stileHinge.position.set(-hingeSide * 0.055, h * 0.5, 0);
    const stileCenter = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.11, h, 0.09)), brushedAluminumMat),
      1.6,
    );
    stileCenter.position.set(-hingeSide * (w - 0.055), h * 0.5, 0);

    // Glass pane
    const pane = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(w - 0.2, h - 0.36, 0.04)),
      doorGlassMat,
    );
    pane.position.set(cx, h * 0.5 + 0.04, 0);
    pane.renderOrder = 5;

    // Vertical stainless push/pull handle bar on both faces
    for (const hz of [-0.09, 0.09]) {
      const handle = outlineMesh(
        new THREE.Mesh(
          track(disposables, new THREE.CylinderGeometry(0.022, 0.022, 0.82, 10)),
          darkMetalMat,
        ),
        1.5,
      );
      handle.position.set(-hingeSide * (w - 0.22), 1.32, hz);
      pivot.add(handle);
    }

    pivot.add(topRail, botRail, stileHinge, stileCenter, pane);
    return pivot;
  }

  const leftDoorPivot = buildGlassDoorLeaf(-1);
  const rightDoorPivot = buildGlassDoorLeaf(1);
  group.add(leftDoorPivot, rightDoorPivot);

  // --------------------------------------------------------------------------
  // 3. GIANT ROUND STEEL BANK VAULT DOOR (REAR WALL BEHIND TELLER, z = -5.05)
  // --------------------------------------------------------------------------
  const vaultGroup = new THREE.Group();
  vaultGroup.position.set(0, 1.55, -5.05);

  // Heavy square reinforced steel bulkhead surround
  const vaultSurround = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(2.65, 2.75, 0.26)), vaultDarkSteelMat),
    2.2,
  );
  vaultSurround.position.set(0, 0.05, 0);
  vaultGroup.add(vaultSurround);

  // Outer thick circular steel bezel ring
  const vaultOuterRing = outlineMesh(
    new THREE.Mesh(
      track(disposables, new THREE.CylinderGeometry(1.08, 1.12, 0.22, 32)),
      vaultSteelMat,
    ),
    2.2,
  );
  vaultOuterRing.rotation.x = Math.PI / 2;
  vaultOuterRing.position.set(0, 0, 0.12);
  vaultGroup.add(vaultOuterRing);

  // Inner recessed circular steel door plate
  const vaultPlate = outlineMesh(
    new THREE.Mesh(
      track(disposables, new THREE.CylinderGeometry(0.92, 0.94, 0.16, 32)),
      brushedAluminumMat,
    ),
    2.0,
  );
  vaultPlate.rotation.x = Math.PI / 2;
  vaultPlate.position.set(0, 0, 0.22);
  vaultGroup.add(vaultPlate);

  // 10 radial steel locking lugs around rim
  const boltGeo = track(disposables, new THREE.CylinderGeometry(0.052, 0.052, 0.18, 10));
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const lug = new THREE.Mesh(boltGeo, darkMetalMat);
    lug.rotation.z = a - Math.PI / 2;
    lug.position.set(Math.cos(a) * 0.97, Math.sin(a) * 0.97, 0.24);
    vaultGroup.add(lug);
  }

  // Heavy double hinges on the right side
  for (const hy of [-0.52, 0.52]) {
    const hinge = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.32, 0.22, 0.26)), darkMetalMat),
      1.8,
    );
    hinge.position.set(1.06, hy, 0.22);
    vaultGroup.add(hinge);
  }

  // Rotating 6-spoke Vault Wheel in center!
  const vaultWheel = new THREE.Group();
  vaultWheel.position.set(0, 0, 0.36);
  const wheelRim = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.TorusGeometry(0.42, 0.044, 12, 28)), darkMetalMat),
    2.0,
  );
  const wheelHub = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.CylinderGeometry(0.11, 0.13, 0.14, 16)), vaultSteelMat),
    1.8,
  );
  wheelHub.rotation.x = Math.PI / 2;
  vaultWheel.add(wheelRim, wheelHub);

  const spokeGeo = track(disposables, new THREE.CylinderGeometry(0.026, 0.026, 0.82, 10));
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(spokeGeo, brushedAluminumMat);
    spoke.rotation.z = (i * Math.PI) / 3;
    vaultWheel.add(spoke);
  }
  vaultGroup.add(vaultWheel);
  group.add(vaultGroup);

  // --------------------------------------------------------------------------
  // 4. LONG TELLER COUNTER WITH TRANSPARENT GLASS, SECURITY BARS, SLOT & MIC
  // --------------------------------------------------------------------------
  const tellerGroup = new THREE.Group();
  tellerGroup.position.set(0, 0, -2.15);

  // Dark wood lower cabinet base (width 6.8m, ergonomic counter height 0.90m so Teller face & torso read cleanly!)
  const counterBase = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(6.8, 0.90, 0.92)), counterWoodMat),
    2.2,
  );
  counterBase.position.set(0, 0.45, 0);
  counterBase.castShadow = true;
  counterBase.receiveShadow = true;
  tellerGroup.add(counterBase);

  // Subtle dark standing riser platform behind counter so Teller sits centered inside glass pane
  const tellerRiser = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(5.8, 0.16, 1.35)),
    darkMetalMat,
  );
  tellerRiser.position.set(0, 0.08, -1.02);
  tellerRiser.receiveShadow = true;
  tellerGroup.add(tellerRiser);

  // Front decorative wood paneling strips
  for (let i = -3; i <= 3; i++) {
    const rib = new THREE.Mesh(
      track(disposables, new THREE.BoxGeometry(0.06, 0.82, 0.04)),
      darkMetalMat,
    );
    rib.position.set(i * 0.96, 0.45, 0.47);
    tellerGroup.add(rib);
  }

  // Polished marble countertop ledge (top surface at y = 0.985)
  const counterTop = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(7.02, 0.09, 1.12)), counterMarbleMat),
    2.1,
  );
  counterTop.position.set(0, 0.94, 0.04);
  counterTop.receiveShadow = true;
  tellerGroup.add(counterTop);

  // Recessed stainless transaction tray in the center counter slot (x = 0)
  const slotTray = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.76, 0.025, 0.42)),
    brushedAluminumMat,
  );
  slotTray.position.set(0, 0.992, 0.06);
  tellerGroup.add(slotTray);

  // Sliding cashier drawer on Teller's side (-Z)
  const cashDrawer = new THREE.Group();
  cashDrawer.position.set(0.45, 0.72, -0.42);
  const drawerBox = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.68, 0.16, 0.52)), darkMetalMat),
    1.7,
  );
  const drawerCashInner = buildCashBundleGroup(disposables, 'mixed');
  drawerCashInner.position.set(0, 0.04, -0.05);
  cashDrawer.add(drawerBox, drawerCashInner);
  tellerGroup.add(cashDrawer);

  // Transparent Teller Glass Partition (with open bottom transaction gap at center!)
  // Left glass bay, right glass bay, and center bay lifted 0.20m off counter for transaction slot!
  const sideGlassGeo = track(disposables, new THREE.BoxGeometry(2.35, 1.22, 0.036));
  for (const sx of [-2.05, 2.05]) {
    const sg = new THREE.Mesh(sideGlassGeo, tellerGlassMat);
    sg.position.set(sx, 1.60, 0.14);
    sg.renderOrder = 6;
    tellerGroup.add(sg);
  }
  // Center glass bay above the 0.20m bottom transaction slot (bottom y = 1.18, top y = 2.22)
  const centerGlass = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(1.74, 1.04, 0.036)),
    tellerGlassMat,
  );
  centerGlass.position.set(0, 1.70, 0.14);
  centerGlass.renderOrder = 6;
  tellerGroup.add(centerGlass);

  // Brushed aluminum top rail & vertical glass stanchions
  const glassTopRail = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(6.9, 0.075, 0.085)), brushedAluminumMat),
    1.8,
  );
  glassTopRail.position.set(0, 2.24, 0.14);
  tellerGroup.add(glassTopRail);

  const postGeo = track(disposables, new THREE.CylinderGeometry(0.032, 0.036, 1.28, 12));
  for (const px of [-3.3, -0.88, 0.88, 3.3]) {
    const post = outlineMesh(new THREE.Mesh(postGeo, brushedAluminumMat), 1.6);
    post.position.set(px, 1.60, 0.14);
    tellerGroup.add(post);
  }

  // Thin vertical metal security bars (jeruji) flanking the teller bay
  const barGeo = track(disposables, new THREE.CylinderGeometry(0.011, 0.011, 1.24, 8));
  for (const bx of [-2.85, -2.45, -2.05, -1.65, -1.25, 1.25, 1.65, 2.05, 2.45, 2.85]) {
    const bar = new THREE.Mesh(barGeo, brushedAluminumMat);
    bar.position.set(bx, 1.60, 0.08);
    tellerGroup.add(bar);
  }

  // Circular acoustic speech aperture ring embedded in center glass
  const speakRing = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.TorusGeometry(0.11, 0.014, 10, 22)), brushedAluminumMat),
    1.5,
  );
  speakRing.position.set(0, 1.66, 0.16);
  tellerGroup.add(speakRing);

  // Tabletop curved gooseneck intercom microphone (zero logos!)
  const micBase = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.CylinderGeometry(0.065, 0.078, 0.03, 14)), darkMetalMat),
    1.5,
  );
  micBase.position.set(0.56, 1.00, 0.34);
  const micNeck = new THREE.Mesh(
    track(disposables, new THREE.CylinderGeometry(0.008, 0.01, 0.24, 8)),
    darkMetalMat,
  );
  micNeck.position.set(0.56, 1.12, 0.31);
  micNeck.rotation.x = -0.25;
  const micHead = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.SphereGeometry(0.024, 10, 10)), darkMetalMat),
    1.4,
  );
  micHead.position.set(0.56, 1.24, 0.28);
  tellerGroup.add(micBase, micNeck, micHead);

  // Countertop animated cash props (Teller's pushed cash & Robber's own deposit cash)
  const counterCashTeller = buildCashBundleGroup(disposables, 'mixed');
  counterCashTeller.position.set(-0.14, 1.005, -0.18);
  counterCashTeller.visible = false;
  tellerGroup.add(counterCashTeller);

  const counterCashDeposit = buildCashBundleGroup(disposables, 'green');
  counterCashDeposit.position.set(0.12, 1.005, 0.32);
  counterCashDeposit.visible = false;
  tellerGroup.add(counterCashDeposit);

  group.add(tellerGroup);

  // --------------------------------------------------------------------------
  // 5. QUEUE AREA: 6 CHROME STANCHION POLES + DYNAMIC RETRACTABLE RED BELTS
  // --------------------------------------------------------------------------
  // Two parallel lanes leading straight to the center teller (x = -0.78 and x = +0.78)
  // Stanchions 0,1,2 on LEFT side (z = -0.35, 1.25, 2.85)
  // Stanchions 3,4,5 on RIGHT side (z = -0.35, 1.25, 2.85)
  const stanchionCoords: [number, number][] = [
    [-0.84, -0.35],
    [-0.84, 1.25],
    [-0.84, 2.85],
    [0.84, -0.35],
    [0.84, 1.25],
    [0.84, 2.85],
  ];

  const stanchions: BankStanchionHandle[] = [];
  const baseConeGeo = track(disposables, new THREE.CylinderGeometry(0.06, 0.18, 0.075, 18));
  const poleShaftGeo = track(disposables, new THREE.CylinderGeometry(0.028, 0.03, 0.88, 12));
  const capGeo = track(disposables, new THREE.CylinderGeometry(0.044, 0.044, 0.11, 14));

  for (let i = 0; i < stanchionCoords.length; i++) {
    const [sx, sz] = stanchionCoords[i];
    const sg = new THREE.Group();
    sg.position.set(sx, 0, sz);

    const base = outlineMesh(new THREE.Mesh(baseConeGeo, brushedAluminumMat), 1.7);
    base.position.y = 0.038;
    base.castShadow = true;
    const shaft = outlineMesh(new THREE.Mesh(poleShaftGeo, brushedAluminumMat), 1.6);
    shaft.position.y = 0.48;
    shaft.castShadow = true;
    const cap = outlineMesh(new THREE.Mesh(capGeo, darkMetalMat), 1.6);
    cap.position.y = 0.94;

    sg.add(base, shaft, cap);
    group.add(sg);
    stanchions.push({ group: sg, basePos: new THREE.Vector3(sx, 0, sz) });
  }

  // 4 Retractable Red Belts: (0->1), (1->2) on Left lane, and (3->4), (4->5) on Right lane
  const beltPairs: [number, number][] = [
    [0, 1],
    [1, 2],
    [3, 4],
    [4, 5],
  ];
  const belts: THREE.Mesh[] = [];
  const unitBeltGeo = track(disposables, new THREE.BoxGeometry(0.016, 0.065, 1.0));
  for (let i = 0; i < beltPairs.length; i++) {
    const belt = outlineMesh(new THREE.Mesh(unitBeltGeo, redBeltMat), 1.4);
    belt.castShadow = true;
    group.add(belt);
    belts.push(belt);
  }

  const _pA = new THREE.Vector3();
  const _pB = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const updateStanchionBelts = () => {
    for (let i = 0; i < beltPairs.length; i++) {
      const [ia, ib] = beltPairs[i];
      const stA = stanchions[ia].group;
      const stB = stanchions[ib].group;
      stA.updateMatrixWorld(false);
      stB.updateMatrixWorld(false);
      _pA.set(0, 0.90, 0).applyMatrix4(stA.matrixWorld);
      _pB.set(0, 0.90, 0).applyMatrix4(stB.matrixWorld);
      // Convert to lobby group local coordinates (lobby is at origin)
      const dist = Math.max(0.05, _pA.distanceTo(_pB));
      _mid.copy(_pA).add(_pB).multiplyScalar(0.5);
      const belt = belts[i];
      belt.position.copy(_mid);
      belt.lookAt(_pB);
      belt.scale.set(1, 1, dist);
    }
  };
  updateStanchionBelts();

  // Row of 4 Waiting Chairs along Left Wall (x = -3.95)
  const chairSeatMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#3b4a5e', roughness: 0.52 }),
  );
  const chairBenchBeam = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.10, 0.08, 3.2)), darkMetalMat),
    1.6,
  );
  chairBenchBeam.position.set(-4.05, 0.42, 1.15);
  group.add(chairBenchBeam);

  for (const lz of [-0.25, 2.55]) {
    const leg = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.46, 0.42, 0.08)), brushedAluminumMat),
      1.5,
    );
    leg.position.set(-4.05, 0.21, lz);
    group.add(leg);
  }

  for (let i = 0; i < 4; i++) {
    const cz = -0.15 + i * 0.86;
    const seat = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.48, 0.07, 0.56)), chairSeatMat),
      1.6,
    );
    seat.position.set(-3.98, 0.48, cz);
    seat.castShadow = true;
    const back = outlineMesh(
      new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.07, 0.52, 0.54)), chairSeatMat),
      1.6,
    );
    back.position.set(-4.22, 0.76, cz);
    back.rotation.z = 0.1;
    back.castShadow = true;
    group.add(seat, back);
  }

  // --------------------------------------------------------------------------
  // 6. STANDING QUEUE TICKET KIOSK (FRONT-RIGHT CORNER, FACING LOBBY CENTER!)
  // --------------------------------------------------------------------------
  const kioskGroup = new THREE.Group();
  kioskGroup.position.set(2.85, 0, 3.25);
  kioskGroup.rotation.y = -1.95; // Front touchscreen & ticket slot face straight into open lobby (-X, -Z)!

  const kioskPedestal = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.62, 0.08, 0.56)), darkMetalMat),
    1.9,
  );
  kioskPedestal.position.y = 0.04;
  // Body stops cleanly at y = 1.20 so it NEVER clips through the angled touchscreen head!
  const kioskBody = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.46, 1.16, 0.34)), brushedAluminumMat),
    2.1,
  );
  kioskBody.position.y = 0.62;
  kioskBody.castShadow = true;

  // Angled top touchscreen bezel mounted cleanly atop kioskBody
  const kioskHead = outlineMesh(
    new THREE.Mesh(track(disposables, new THREE.BoxGeometry(0.48, 0.54, 0.14)), darkMetalMat),
    2.0,
  );
  kioskHead.position.set(0, 1.44, 0.02);
  kioskHead.rotation.x = -0.34;

  // Glowing zero-text geometric icon screen
  const kioskScreenMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      map: kioskScreenTex,
      emissive: '#ffffff',
      emissiveMap: kioskScreenTex,
      emissiveIntensity: 0.72,
      roughness: 0.18,
    }),
  );
  const kioskScreen = new THREE.Mesh(
    track(disposables, new THREE.PlaneGeometry(0.40, 0.46)),
    kioskScreenMat,
  );
  kioskScreen.position.set(0, 1.44, 0.095);
  kioskScreen.rotation.x = -0.34;

  // Press highlight pulse over the big green icon button (lights up when Robber presses in 6A!)
  const kioskButtonMat = track(
    disposables,
    new THREE.MeshStandardMaterial({
      color: '#4ade80',
      emissive: '#22c55e',
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.0,
    }),
  );
  const kioskButtonGlow = new THREE.Mesh(
    track(disposables, new THREE.PlaneGeometry(0.32, 0.14)),
    kioskButtonMat,
  );
  kioskButtonGlow.position.set(0, 1.48, 0.105);
  kioskButtonGlow.rotation.x = -0.34;

  // Dark paper ticket dispenser slot
  const dispenserSlot = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.18, 0.035, 0.04)),
    track(disposables, new THREE.MeshBasicMaterial({ color: '#090a0f' })),
  );
  dispenserSlot.position.set(0, 1.06, 0.175);

  // Animated paper ticket emerging from slot (Scene 6B!)
  const kioskTicket = buildQueueTicketMesh(disposables);
  kioskTicket.position.set(0, 1.05, 0.20);
  kioskTicket.rotation.x = -0.85;
  kioskTicket.visible = false;

  kioskGroup.add(
    kioskPedestal,
    kioskBody,
    kioskHead,
    kioskScreen,
    kioskButtonGlow,
    dispenserSlot,
    kioskTicket,
  );
  group.add(kioskGroup);

  // --------------------------------------------------------------------------
  // 7. LARGE ANALOG WALL CLOCK ABOVE TELLER (14:55, ZERO NUMBERS!)
  // --------------------------------------------------------------------------
  const clockGroup = new THREE.Group();
  clockGroup.position.set(0, 3.55, -5.06);

  const clockRim = outlineMesh(
    new THREE.Mesh(
      track(disposables, new THREE.CylinderGeometry(0.56, 0.58, 0.12, 32)),
      darkMetalMat,
    ),
    2.2,
  );
  clockRim.rotation.x = Math.PI / 2;

  const clockFace = new THREE.Mesh(
    track(disposables, new THREE.CircleGeometry(0.50, 32)),
    track(
      disposables,
      new THREE.MeshStandardMaterial({
        map: clockFaceTex,
        roughness: 0.45,
        metalness: 0.02,
      }),
    ),
  );
  clockFace.position.z = 0.065;

  const handMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35 }),
  );
  const secHandMat = track(
    disposables,
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35 }),
  );

  const hourHandPivot = new THREE.Group();
  hourHandPivot.position.z = 0.078;
  const hourHand = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.036, 0.27, 0.012)),
    handMat,
  );
  hourHand.position.y = 0.11;
  hourHandPivot.add(hourHand);

  const minuteHandPivot = new THREE.Group();
  minuteHandPivot.position.z = 0.088;
  const minuteHand = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.024, 0.39, 0.012)),
    handMat,
  );
  minuteHand.position.y = 0.165;
  minuteHandPivot.add(minuteHand);

  const secondHandPivot = new THREE.Group();
  secondHandPivot.position.z = 0.096;
  const secondHand = new THREE.Mesh(
    track(disposables, new THREE.BoxGeometry(0.011, 0.42, 0.008)),
    secHandMat,
  );
  secondHand.position.y = 0.16;
  secondHandPivot.add(secondHand);

  const centerPin = new THREE.Mesh(
    track(disposables, new THREE.CylinderGeometry(0.034, 0.034, 0.04, 14)),
    darkMetalMat,
  );
  centerPin.rotation.x = Math.PI / 2;
  centerPin.position.z = 0.092;

  clockGroup.add(clockRim, clockFace, hourHandPivot, minuteHandPivot, secondHandPivot, centerPin);
  group.add(clockGroup);

  const setClockTime = (hours: number, minutes: number, seconds = 0) => {
    const hFrac = (hours % 12) + minutes / 60;
    const mFrac = minutes + seconds / 60;
    // Clockwise rotation around +Z is negative!
    hourHandPivot.rotation.z = -(hFrac / 12) * Math.PI * 2;
    minuteHandPivot.rotation.z = -(mFrac / 60) * Math.PI * 2;
    secondHandPivot.rotation.z = -(seconds / 60) * Math.PI * 2;
  };
  // Default 14:55 (nearly 3:00 PM!)
  setClockTime(14, 55, 0);

  // --------------------------------------------------------------------------
  // 8. WORLD DUFFEL BAG (PLACED ON FLOOR IN 2B–6B, LIFTED TO COUNTER IN 8A–8B)
  // --------------------------------------------------------------------------
  const worldDuffel = buildDuffelBagGroup(disposables);
  worldDuffel.group.visible = false;
  group.add(worldDuffel.group);

  return {
    group,
    leftDoorPivot,
    rightDoorPivot,
    vaultWheel,
    cashDrawer,
    stanchions,
    belts,
    updateStanchionBelts,
    kioskGroup,
    kioskButtonGlow,
    kioskButtonMat,
    kioskTicket,
    clockGroup,
    hourHandPivot,
    minuteHandPivot,
    secondHandPivot,
    setClockTime,
    counterCashTeller,
    counterCashDeposit,
    worldDuffel,
    disposables,
  };
}
