import * as THREE from 'three';
import { addScreenSpaceOutline } from './shaders';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';

export type MagicElementId = 'fire' | 'water' | 'wind' | 'earth' | 'lightning';

export interface ElementPalette {
  id: MagicElementId;
  name: string;
  primary: string;
  secondary: string;
  glow: string;
  dark: string;
}

export const MAGIC_ELEMENT_PALETTES: Record<MagicElementId, ElementPalette> = {
  fire: {
    id: 'fire',
    name: 'Fire',
    primary: '#ff5a1f',
    secondary: '#ffd13b',
    glow: '#fff3b0',
    dark: '#7c1d0a',
  },
  water: {
    id: 'water',
    name: 'Water',
    primary: '#0ea5e9',
    secondary: '#67e8f9',
    glow: '#e0f2fe',
    dark: '#0c4a6e',
  },
  wind: {
    id: 'wind',
    name: 'Wind',
    primary: '#34d399',
    secondary: '#a7f3d0',
    glow: '#ecfdf5',
    dark: '#065f46',
  },
  earth: {
    id: 'earth',
    name: 'Earth',
    primary: '#b45309',
    secondary: '#f59e0b',
    glow: '#fde68a',
    dark: '#451a03',
  },
  lightning: {
    id: 'lightning',
    name: 'Lightning',
    primary: '#a855f7',
    secondary: '#facc15',
    glow: '#fef9c3',
    dark: '#3b0764',
  },
};

export const MAGIC_ELEMENT_LIST: ElementPalette[] = [
  MAGIC_ELEMENT_PALETTES.fire,
  MAGIC_ELEMENT_PALETTES.water,
  MAGIC_ELEMENT_PALETTES.wind,
  MAGIC_ELEMENT_PALETTES.earth,
  MAGIC_ELEMENT_PALETTES.lightning,
];

const INK_COLOR = 0x16121e;

/**
 * Generates a crisp procedural CanvasTexture for arcane rune circles & grimoire seals.
 */
export function createRuneCircleTexture(
  accentHex: string,
  glowHex: string,
): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c) as CanvasRenderingContext2D;
  const cx = 256;
  const cy = 256;
  ctx.clearRect(0, 0, 512, 512);

  // Soft outer aura ring
  const rad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 245);
  rad.addColorStop(0, `${glowHex}28`);
  rad.addColorStop(0.68, `${accentHex}34`);
  rad.addColorStop(0.88, `${accentHex}12`);
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rad;
  ctx.beginPath();
  ctx.arc(cx, cy, 246, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = glowHex;
  ctx.lineCap = 'round';

  // Concentric double outer circles
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 198, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 134, 0, Math.PI * 2);
  ctx.stroke();

  // Inscribed 6-point hexagram star
  ctx.strokeStyle = glowHex;
  ctx.lineWidth = 4.5;
  for (let tri = 0; tri < 2; tri++) {
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = (i * (Math.PI * 2)) / 3 + (tri * Math.PI) / 3 - Math.PI / 2;
      const x = cx + Math.cos(a) * 194;
      const y = cy + Math.sin(a) * 194;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // 12 radial rune tick glyphs in the outer band
  ctx.strokeStyle = glowHex;
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const x0 = cx + Math.cos(a) * 198;
    const y0 = cy + Math.sin(a) * 198;
    const x1 = cx + Math.cos(a) * 224;
    const y1 = cy + Math.sin(a) * 224;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Small geometric rune diamonds between ticks
    const mid = a + Math.PI / 12;
    const rx = cx + Math.cos(mid) * 211;
    const ry = cy + Math.sin(mid) * 211;
    ctx.fillStyle = glowHex;
    ctx.beginPath();
    ctx.arc(rx, ry, i % 2 === 0 ? 5.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Inner core diamond & ring
  ctx.strokeStyle = glowHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `${glowHex}cc`;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an illuminated parchment page texture with faux arcane script & diagram.
 */
function createGrimoirePageTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(256, 320);
  const ctx = get2dContext(c) as CanvasRenderingContext2D;
  ctx.fillStyle = '#f6ebd2';
  ctx.fillRect(0, 0, 256, 320);

  // Subtle parchment border
  ctx.strokeStyle = '#b48a4e';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, 228, 292);

  // Mini magic diagram at top of page
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 86, 44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(128, 44);
  ctx.lineTo(166, 108);
  ctx.lineTo(90, 108);
  ctx.closePath();
  ctx.stroke();

  // Horizontal calligraphic lines
  ctx.fillStyle = '#47301b';
  for (let row = 0; row < 8; row++) {
    const y = 152 + row * 17;
    const w = row % 3 === 2 ? 128 : 178;
    ctx.fillRect(36, y, w, 4);
    ctx.fillRect(36, y + 7, Math.max(60, w - 42), 2.5);
  }

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ArcaneGrimoireRig {
  group: THREE.Group;
  tipAnchor: THREE.Object3D;
  setElement: (el: MagicElementId) => void;
  update: (timeSec: number, openAmount?: number, channelBoost?: number) => void;
  disposables: Array<{ dispose(): void }>;
}

/**
 * Composite 10-part Arcane Grimoire:
 * - Articulated left/right hinged leather covers with brass corner clasps & embossed spine ribs
 * - Cream parchment page blocks + 3 independently flipping animated leaves
 * - Floating glowing elemental rune circle hovering above the open pages
 */
export function buildArcaneGrimoireRig(
  toonGrad: THREE.DataTexture,
  initialElement: MagicElementId = 'fire',
  scale = 1.0,
): ArcaneGrimoireRig {
  const disposables: Array<{ dispose(): void }> = [];
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const bookPivot = new THREE.Group();
  root.add(bookPivot);

  const leatherMat = new THREE.MeshToonMaterial({ color: '#3b1d52', gradientMap: toonGrad });
  const spineLeatherMat = new THREE.MeshToonMaterial({ color: '#2b133d', gradientMap: toonGrad });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#e8b931',
    metalness: 0.72,
    roughness: 0.28,
  });
  const pageTex = createGrimoirePageTexture();
  const pageMat = new THREE.MeshToonMaterial({
    color: '#fbf3e0',
    map: pageTex,
    gradientMap: toonGrad,
    side: THREE.DoubleSide,
  });
  const pageEdgeMat = new THREE.MeshToonMaterial({ color: '#e9d8b4', gradientMap: toonGrad });

  const pal = MAGIC_ELEMENT_PALETTES[initialElement];
  const gemMat = new THREE.MeshStandardMaterial({
    color: pal.primary,
    emissive: pal.primary,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.25,
  });

  const runeTex = createRuneCircleTexture(pal.primary, pal.glow);
  const runeMat = new THREE.MeshBasicMaterial({
    map: runeTex,
    color: pal.glow,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  disposables.push(
    leatherMat,
    spineLeatherMat,
    goldMat,
    pageTex,
    pageMat,
    pageEdgeMat,
    gemMat,
    runeTex,
    runeMat,
  );

  // 1. Spine + 3 embossed brass ribs
  const spineGeo = new THREE.BoxGeometry(0.052, 0.036, 0.27);
  const spineMesh = new THREE.Mesh(spineGeo, spineLeatherMat);
  spineMesh.castShadow = true;
  addScreenSpaceOutline(spineMesh, 1.8, INK_COLOR);
  bookPivot.add(spineMesh);
  disposables.push(spineGeo);

  const ribGeo = new THREE.BoxGeometry(0.058, 0.04, 0.016);
  disposables.push(ribGeo);
  for (const rz of [-0.085, 0, 0.085]) {
    const rib = new THREE.Mesh(ribGeo, goldMat);
    rib.position.set(0, -0.002, rz);
    bookPivot.add(rib);
  }

  // 2. Left & Right Articulated Covers + Page Halves
  const coverW = 0.19;
  const coverD = 0.265;
  const coverGeo = new THREE.BoxGeometry(coverW, 0.014, coverD);
  const blockGeo = new THREE.BoxGeometry(coverW - 0.018, 0.024, coverD - 0.022);
  const cornerGeo = new THREE.BoxGeometry(0.036, 0.019, 0.036);
  const gemGeo = new THREE.OctahedronGeometry(0.026, 0);
  disposables.push(coverGeo, blockGeo, cornerGeo, gemGeo);

  const coverLeftPivot = new THREE.Group();
  coverLeftPivot.position.set(-0.022, 0.004, 0);
  const leftCover = new THREE.Mesh(coverGeo, leatherMat);
  leftCover.position.set(-coverW * 0.5, 0, 0);
  leftCover.castShadow = true;
  addScreenSpaceOutline(leftCover, 1.8, INK_COLOR);
  const leftBlock = new THREE.Mesh(blockGeo, pageEdgeMat);
  leftBlock.position.set(-coverW * 0.5 + 0.005, 0.018, 0);
  addScreenSpaceOutline(leftBlock, 1.4, INK_COLOR);
  coverLeftPivot.add(leftCover, leftBlock);

  for (const cz of [-coverD * 0.44, coverD * 0.44]) {
    const clasp = new THREE.Mesh(cornerGeo, goldMat);
    clasp.position.set(-coverW + 0.016, 0, cz);
    coverLeftPivot.add(clasp);
  }
  // Front cover gem seal (visible when tilted/closed)
  const coverGem = new THREE.Mesh(gemGeo, gemMat);
  coverGem.scale.set(1.0, 0.45, 1.3);
  coverGem.position.set(-coverW * 0.5, -0.011, 0);
  coverLeftPivot.add(coverGem);
  bookPivot.add(coverLeftPivot);

  const coverRightPivot = new THREE.Group();
  coverRightPivot.position.set(0.022, 0.004, 0);
  const rightCover = new THREE.Mesh(coverGeo, leatherMat);
  rightCover.position.set(coverW * 0.5, 0, 0);
  rightCover.castShadow = true;
  addScreenSpaceOutline(rightCover, 1.8, INK_COLOR);
  const rightBlock = new THREE.Mesh(blockGeo, pageEdgeMat);
  rightBlock.position.set(coverW * 0.5 - 0.005, 0.018, 0);
  addScreenSpaceOutline(rightBlock, 1.4, INK_COLOR);
  coverRightPivot.add(rightCover, rightBlock);

  for (const cz of [-coverD * 0.44, coverD * 0.44]) {
    const clasp = new THREE.Mesh(cornerGeo, goldMat);
    clasp.position.set(coverW - 0.016, 0, cz);
    coverRightPivot.add(clasp);
  }
  bookPivot.add(coverRightPivot);

  // 3. Three animated flipping parchment leaves pivoted at the spine
  const leafGeo = new THREE.PlaneGeometry(coverW - 0.024, coverD - 0.028);
  leafGeo.rotateX(-Math.PI / 2);
  leafGeo.translate((coverW - 0.024) * 0.5, 0, 0);
  disposables.push(leafGeo);

  const pageFlipPivots: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Group();
    p.position.set(0, 0.032 + i * 0.002, 0);
    const leaf = new THREE.Mesh(leafGeo, pageMat);
    p.add(leaf);
    bookPivot.add(p);
    pageFlipPivots.push(p);
  }

  // 4. Floating Glowing Rune Circle & Cast Anchor hovering above the open pages
  const runeGeo = new THREE.PlaneGeometry(0.38, 0.38);
  runeGeo.rotateX(-Math.PI / 2);
  const runeMesh = new THREE.Mesh(runeGeo, runeMat);
  runeMesh.position.set(0, 0.145, 0);
  runeMesh.renderOrder = 6;
  bookPivot.add(runeMesh);
  disposables.push(runeGeo);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0, 0.18, 0);
  bookPivot.add(tipAnchor);

  let currentEl = initialElement;
  let currentRuneTex = runeTex;

  const setElement = (el: MagicElementId) => {
    if (el === currentEl) return;
    currentEl = el;
    const p = MAGIC_ELEMENT_PALETTES[el];
    gemMat.color.set(p.primary);
    gemMat.emissive.set(p.primary);
    runeMat.color.set(p.glow);
    const nextTex = createRuneCircleTexture(p.primary, p.glow);
    runeMat.map = nextTex;
    runeMat.needsUpdate = true;
    currentRuneTex.dispose();
    currentRuneTex = nextTex;
    disposables.push(nextTex);
  };

  const update = (timeSec: number, openAmount = 0.88, channelBoost = 0) => {
    const open = THREE.MathUtils.clamp(openAmount, 0, 1);
    // Open angle: 0 = closed upright sandwich, 1 = wide flat open V-cradle
    const wingAngle = THREE.MathUtils.lerp(1.42, 0.24, open);
    coverLeftPivot.rotation.z = -wingAngle;
    coverRightPivot.rotation.z = wingAngle;

    // Gentle levitation bob + rhythmic page flips
    bookPivot.position.y = Math.sin(timeSec * 2.6) * 0.018;
    bookPivot.rotation.z = Math.sin(timeSec * 1.4) * 0.05;

    for (let i = 0; i < pageFlipPivots.length; i++) {
      const cycle = ((timeSec * (0.65 + channelBoost * 0.6) + i * 0.33) % 1);
      // Smooth ease-in-out flip from right cover to left cover
      const eased = cycle < 0.72
        ? 0.5 - 0.5 * Math.cos((cycle / 0.72) * Math.PI)
        : 1;
      const startAng = wingAngle + 0.06;
      const endAng = Math.PI - wingAngle - 0.06;
      pageFlipPivots[i].rotation.z = THREE.MathUtils.lerp(startAng, endAng, eased);
      pageFlipPivots[i].visible = open > 0.25;
    }

    runeMesh.visible = open > 0.35;
    runeMesh.rotation.y = timeSec * (1.2 + channelBoost * 2.0);
    const pulse = (0.85 + Math.sin(timeSec * 5.2) * 0.1 + channelBoost * 0.35) * open;
    runeMesh.scale.setScalar(pulse);
    runeMat.opacity = Math.min(0.95, 0.65 + channelBoost * 0.3) * open;
    gemMat.emissiveIntensity = 0.85 + Math.sin(timeSec * 4.5) * 0.25 + channelBoost * 1.1;
  };

  update(0, 0.88, 0);

  return { group: root, tipAnchor, setElement, update, disposables };
}

export interface MagicWandRig {
  group: THREE.Group;
  tipAnchor: THREE.Object3D;
  setElement: (el: MagicElementId) => void;
  update: (timeSec: number, chargeBoost?: number) => void;
  disposables: Array<{ dispose(): void }>;
}

/**
 * Composite 9-part Astral Magic Wand:
 * - Sculpted turned hardwood handle & tapered shaft (`LatheGeometry`)
 * - Ornate brass pommel, spiral grip rings & 4-prong crystal cradle
 * - Floating octahedral elemental crystal core + counter-rotating arcane gyro ring + tip glow halo
 */
export function buildMagicWandRig(
  toonGrad: THREE.DataTexture,
  initialElement: MagicElementId = 'lightning',
  scale = 1.0,
): MagicWandRig {
  const disposables: Array<{ dispose(): void }> = [];
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const woodMat = new THREE.MeshToonMaterial({ color: '#5c3317', gradientMap: toonGrad });
  const gripMat = new THREE.MeshToonMaterial({ color: '#3b1d0d', gradientMap: toonGrad });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#f2c14e',
    metalness: 0.78,
    roughness: 0.24,
  });

  const pal = MAGIC_ELEMENT_PALETTES[initialElement];
  const crystalMat = new THREE.MeshStandardMaterial({
    color: pal.primary,
    emissive: pal.primary,
    emissiveIntensity: 1.05,
    roughness: 0.12,
    metalness: 0.2,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: pal.glow,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  disposables.push(woodMat, gripMat, goldMat, crystalMat, haloMat);

  // 1. Turned wooden shaft using LatheGeometry (pivoted at grip origin y=0, tip up along +Y)
  const lathePts = [
    new THREE.Vector2(0.001, -0.10),
    new THREE.Vector2(0.022, -0.092),
    new THREE.Vector2(0.017, -0.04),
    new THREE.Vector2(0.020, 0.02),
    new THREE.Vector2(0.015, 0.14),
    new THREE.Vector2(0.012, 0.28),
    new THREE.Vector2(0.016, 0.34),
    new THREE.Vector2(0.008, 0.365),
  ];
  const shaftGeo = new THREE.LatheGeometry(lathePts, 14);
  const shaftMesh = new THREE.Mesh(shaftGeo, woodMat);
  shaftMesh.castShadow = true;
  addScreenSpaceOutline(shaftMesh, 1.8, INK_COLOR);
  root.add(shaftMesh);
  disposables.push(shaftGeo);

  // 2. Pommel & brass guard rings
  const pommelGeo = new THREE.SphereGeometry(0.024, 12, 10);
  const pommel = new THREE.Mesh(pommelGeo, goldMat);
  pommel.position.y = -0.102;
  addScreenSpaceOutline(pommel, 1.6, INK_COLOR);
  root.add(pommel);
  disposables.push(pommelGeo);

  const collarGeo = new THREE.TorusGeometry(0.024, 0.0065, 8, 18);
  collarGeo.rotateX(Math.PI / 2);
  const guardCollar = new THREE.Mesh(collarGeo, goldMat);
  guardCollar.position.y = 0.045;
  addScreenSpaceOutline(guardCollar, 1.5, INK_COLOR);
  const headCollar = new THREE.Mesh(collarGeo, goldMat);
  headCollar.scale.setScalar(0.88);
  headCollar.position.y = 0.34;
  addScreenSpaceOutline(headCollar, 1.5, INK_COLOR);
  root.add(guardCollar, headCollar);
  disposables.push(collarGeo);

  // Grip leather wrap bands
  const wrapGeo = new THREE.CylinderGeometry(0.0195, 0.0195, 0.085, 12);
  const wrap = new THREE.Mesh(wrapGeo, gripMat);
  wrap.position.y = -0.01;
  root.add(wrap);
  disposables.push(wrapGeo);

  // 3. 4-Prong metallic crystal cradle at wand tip
  const prongGeo = new THREE.ConeGeometry(0.008, 0.072, 6);
  disposables.push(prongGeo);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const prong = new THREE.Mesh(prongGeo, goldMat);
    prong.position.set(Math.cos(a) * 0.024, 0.378, Math.sin(a) * 0.024);
    prong.rotation.z = -Math.cos(a) * 0.34;
    prong.rotation.x = Math.sin(a) * 0.34;
    addScreenSpaceOutline(prong, 1.3, INK_COLOR);
    root.add(prong);
  }

  // 4. Floating Elemental Crystal Core + Orbiting Gyro Ring + Tip Glow Halo
  const crystalGeo = new THREE.OctahedronGeometry(0.036, 0);
  const crystal = new THREE.Mesh(crystalGeo, crystalMat);
  crystal.scale.set(0.85, 1.38, 0.85);
  crystal.position.y = 0.42;
  addScreenSpaceOutline(crystal, 1.6, INK_COLOR);
  root.add(crystal);
  disposables.push(crystalGeo);

  const gyroGeo = new THREE.TorusGeometry(0.058, 0.0045, 8, 24);
  const gyroRing = new THREE.Mesh(gyroGeo, goldMat);
  gyroRing.position.y = 0.42;
  root.add(gyroRing);
  disposables.push(gyroGeo);

  const haloGeo = new THREE.SphereGeometry(0.068, 12, 10);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.42;
  halo.renderOrder = 6;
  root.add(halo);
  disposables.push(haloGeo);

  const tipAnchor = new THREE.Object3D();
  tipAnchor.position.set(0, 0.45, 0);
  root.add(tipAnchor);

  const setElement = (el: MagicElementId) => {
    const p = MAGIC_ELEMENT_PALETTES[el];
    crystalMat.color.set(p.primary);
    crystalMat.emissive.set(p.primary);
    haloMat.color.set(p.glow);
  };

  const update = (timeSec: number, chargeBoost = 0) => {
    crystal.rotation.y = timeSec * (2.4 + chargeBoost * 4.5);
    crystal.position.y = 0.42 + Math.sin(timeSec * 4.2) * 0.008;
    gyroRing.rotation.x = timeSec * (1.8 + chargeBoost * 3.0) + 0.5;
    gyroRing.rotation.y = -timeSec * (2.2 + chargeBoost * 3.2);
    const glowScale = 0.92 + Math.sin(timeSec * 7.5) * 0.14 + chargeBoost * 0.55;
    halo.scale.setScalar(glowScale);
    haloMat.opacity = Math.min(0.85, 0.36 + chargeBoost * 0.45);
    crystalMat.emissiveIntensity = 1.0 + chargeBoost * 1.4;
  };

  return { group: root, tipAnchor, setElement, update, disposables };
}

export interface ElementalMagicAssetRig {
  group: THREE.Group;
  update: (timeSec: number) => void;
  disposables: Array<{ dispose(): void }>;
}

/**
 * Builds stylized Plan B 3D Magic Assets for each of the 5 elements + Rune Circle + Elemental Crystal Orb.
 * Used both as standalone inspectable Assets Library props and as live projectile/aura cores!
 */
export function buildElementalOrbAsset(
  element: MagicElementId,
  toonGrad: THREE.DataTexture,
  scale = 1.0,
): ElementalMagicAssetRig {
  const disposables: Array<{ dispose(): void }> = [];
  const group = new THREE.Group();
  group.scale.setScalar(scale);
  const pal = MAGIC_ELEMENT_PALETTES[element];

  const primaryMat = new THREE.MeshToonMaterial({
    color: pal.primary,
    emissive: pal.primary,
    emissiveIntensity: 0.42,
    gradientMap: toonGrad,
  });
  const secondaryMat = new THREE.MeshToonMaterial({
    color: pal.secondary,
    emissive: pal.secondary,
    emissiveIntensity: 0.55,
    gradientMap: toonGrad,
  });
  const glowMat = new THREE.MeshBasicMaterial({
    color: pal.glow,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(primaryMat, secondaryMat, glowMat);

  const animatedParts: THREE.Object3D[] = [];

  if (element === 'fire') {
    const coreGeo = new THREE.IcosahedronGeometry(0.15, 1);
    const core = new THREE.Mesh(coreGeo, secondaryMat);
    addScreenSpaceOutline(core, 1.9, INK_COLOR);
    const shellGeo = new THREE.DodecahedronGeometry(0.19, 0);
    const shellMat = new THREE.MeshToonMaterial({
      color: pal.primary,
      emissive: pal.primary,
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.85,
      gradientMap: toonGrad,
    });
    const shell = new THREE.Mesh(shellGeo, shellMat);
    const flameGroup = new THREE.Group();
    const tongueGeo = new THREE.ConeGeometry(0.055, 0.22, 6);
    disposables.push(coreGeo, shellGeo, shellMat, tongueGeo);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const t = new THREE.Mesh(tongueGeo, i % 2 === 0 ? primaryMat : secondaryMat);
      t.position.set(Math.cos(a) * 0.14, 0.08 + (i % 2) * 0.06, Math.sin(a) * 0.14);
      t.rotation.z = -Math.cos(a) * 0.45;
      t.rotation.x = Math.sin(a) * 0.45;
      flameGroup.add(t);
    }
    const haloGeo = new THREE.SphereGeometry(0.24, 12, 10);
    const halo = new THREE.Mesh(haloGeo, glowMat);
    disposables.push(haloGeo);
    group.add(core, shell, flameGroup, halo);
    animatedParts.push(core, shell, flameGroup, halo);
  } else if (element === 'water') {
    const coreGeo = new THREE.SphereGeometry(0.175, 18, 14);
    const waterMat = new THREE.MeshStandardMaterial({
      color: pal.primary,
      emissive: pal.dark,
      emissiveIntensity: 0.4,
      roughness: 0.12,
      metalness: 0.15,
      transparent: true,
      opacity: 0.86,
    });
    const core = new THREE.Mesh(coreGeo, waterMat);
    addScreenSpaceOutline(core, 1.8, INK_COLOR);
    const ribbonGeo = new THREE.TorusGeometry(0.23, 0.022, 8, 28, Math.PI * 1.45);
    const ribbon1 = new THREE.Mesh(ribbonGeo, secondaryMat);
    ribbon1.rotation.x = 0.7;
    const ribbon2 = new THREE.Mesh(ribbonGeo, primaryMat);
    ribbon2.rotation.x = -0.6;
    ribbon2.rotation.y = Math.PI;
    const dropsGroup = new THREE.Group();
    const dropGeo = new THREE.SphereGeometry(0.032, 8, 8);
    disposables.push(coreGeo, waterMat, ribbonGeo, dropGeo);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      const d = new THREE.Mesh(dropGeo, secondaryMat);
      d.position.set(Math.cos(a) * 0.27, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.27);
      dropsGroup.add(d);
    }
    group.add(core, ribbon1, ribbon2, dropsGroup);
    animatedParts.push(core, ribbon1, ribbon2, dropsGroup);
  } else if (element === 'wind') {
    const vortexGroup = new THREE.Group();
    for (let s = 0; s < 3; s++) {
      const pts: THREE.Vector3[] = [];
      const baseAngle = (s * Math.PI * 2) / 3;
      for (let i = 0; i <= 18; i++) {
        const u = i / 18;
        const r = 0.055 + u * 0.22;
        const ang = baseAngle + u * Math.PI * 3.1;
        pts.push(new THREE.Vector3(Math.cos(ang) * r, (u - 0.5) * 0.46, Math.sin(ang) * r));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, 22, 0.016, 6, false);
      const ribbon = new THREE.Mesh(tubeGeo, s === 0 ? primaryMat : secondaryMat);
      addScreenSpaceOutline(ribbon, 1.3, INK_COLOR);
      vortexGroup.add(ribbon);
      disposables.push(tubeGeo);
    }
    const ringGeo = new THREE.TorusGeometry(0.24, 0.011, 6, 26);
    ringGeo.rotateX(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, glowMat);
    disposables.push(ringGeo);
    group.add(vortexGroup, ring);
    animatedParts.push(vortexGroup, ring);
  } else if (element === 'earth') {
    const stoneMat = new THREE.MeshToonMaterial({ color: '#78716c', gradientMap: toonGrad });
    const darkStoneMat = new THREE.MeshToonMaterial({ color: '#57534e', gradientMap: toonGrad });
    const coreGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const core = new THREE.Mesh(coreGeo, stoneMat);
    core.scale.set(1.0, 1.25, 0.92);
    addScreenSpaceOutline(core, 2.2, INK_COLOR);
    const veinGeo = new THREE.OctahedronGeometry(0.14, 0);
    const vein = new THREE.Mesh(veinGeo, secondaryMat);
    vein.scale.set(1.38, 0.42, 1.38);
    const orbitGroup = new THREE.Group();
    const rockGeo = new THREE.TetrahedronGeometry(0.068, 0);
    disposables.push(stoneMat, darkStoneMat, coreGeo, veinGeo, rockGeo);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI * 2) / 4;
      const rock = new THREE.Mesh(rockGeo, i % 2 === 0 ? stoneMat : darkStoneMat);
      rock.position.set(Math.cos(a) * 0.27, (i % 2 === 0 ? 1 : -1) * 0.07, Math.sin(a) * 0.27);
      rock.rotation.set(i, i * 1.4, 0);
      addScreenSpaceOutline(rock, 1.6, INK_COLOR);
      orbitGroup.add(rock);
    }
    group.add(core, vein, orbitGroup);
    animatedParts.push(core, vein, orbitGroup);
  } else {
    // Lightning
    const coreGeo = new THREE.OctahedronGeometry(0.145, 0);
    const core = new THREE.Mesh(coreGeo, secondaryMat);
    addScreenSpaceOutline(core, 1.8, INK_COLOR);
    const arcGroup = new THREE.Group();
    const boltMat = new THREE.MeshBasicMaterial({ color: pal.glow });
    disposables.push(coreGeo, boltMat);
    for (let b = 0; b < 4; b++) {
      const a = (b * Math.PI * 2) / 4;
      const pts = [
        new THREE.Vector3(Math.cos(a) * 0.09, -0.18, Math.sin(a) * 0.09),
        new THREE.Vector3(Math.cos(a + 0.35) * 0.24, -0.05, Math.sin(a + 0.35) * 0.24),
        new THREE.Vector3(Math.cos(a - 0.25) * 0.16, 0.08, Math.sin(a - 0.25) * 0.16),
        new THREE.Vector3(Math.cos(a + 0.15) * 0.25, 0.21, Math.sin(a + 0.15) * 0.25),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const boltGeo = new THREE.TubeGeometry(curve, 12, 0.012, 5, false);
      const bolt = new THREE.Mesh(boltGeo, b % 2 === 0 ? boltMat : primaryMat);
      arcGroup.add(bolt);
      disposables.push(boltGeo);
    }
    const haloGeo = new THREE.SphereGeometry(0.24, 12, 10);
    const halo = new THREE.Mesh(haloGeo, glowMat);
    disposables.push(haloGeo);
    group.add(core, arcGroup, halo);
    animatedParts.push(core, arcGroup, halo);
  }

  const update = (timeSec: number) => {
    if (element === 'fire') {
      animatedParts[0].rotation.y = timeSec * 2.2;
      animatedParts[1].rotation.x = timeSec * 1.6;
      animatedParts[2].rotation.y = -timeSec * 3.8;
      animatedParts[3].scale.setScalar(0.95 + Math.sin(timeSec * 10) * 0.12);
    } else if (element === 'water') {
      animatedParts[1].rotation.z = timeSec * 3.1;
      animatedParts[2].rotation.z = -timeSec * 2.6;
      animatedParts[3].rotation.y = timeSec * 2.0;
    } else if (element === 'wind') {
      animatedParts[0].rotation.y = timeSec * 6.2;
      animatedParts[1].scale.setScalar(0.92 + Math.sin(timeSec * 6) * 0.14);
    } else if (element === 'earth') {
      animatedParts[0].rotation.y = timeSec * 0.8;
      animatedParts[1].rotation.y = -timeSec * 1.4;
      animatedParts[2].rotation.y = timeSec * 1.9;
    } else {
      animatedParts[0].rotation.y = timeSec * 4.8;
      animatedParts[0].rotation.x = timeSec * 3.2;
      animatedParts[1].rotation.y = -timeSec * 7.5;
      animatedParts[2].scale.setScalar(0.9 + Math.abs(Math.sin(timeSec * 15)) * 0.26);
    }
  };

  return { group, update, disposables };
}

/**
 * Builds a standalone levitating Arcane Rune Circle asset (inspectable in Asset Library & usable as cast decal).
 */
export function buildMagicRuneCircleAsset(
  element: MagicElementId = 'lightning',
  radius = 0.56,
): ElementalMagicAssetRig {
  const disposables: Array<{ dispose(): void }> = [];
  const group = new THREE.Group();
  const pal = MAGIC_ELEMENT_PALETTES[element];

  const tex = createRuneCircleTexture(pal.primary, pal.glow);
  const discGeo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({
    map: tex,
    color: pal.glow,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = 0.04;
  disc.renderOrder = 4;

  const ringGeo = new THREE.TorusGeometry(radius * 0.78, 0.012, 8, 36);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: pal.primary,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const upperRing = new THREE.Mesh(ringGeo, ringMat);
  upperRing.position.y = 0.22;

  const wispGroup = new THREE.Group();
  const wispGeo = new THREE.OctahedronGeometry(0.03, 0);
  const wispMat = new THREE.MeshBasicMaterial({ color: pal.glow });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    const w = new THREE.Mesh(wispGeo, wispMat);
    w.position.set(Math.cos(a) * radius * 0.66, 0.14 + (i % 3) * 0.12, Math.sin(a) * radius * 0.66);
    wispGroup.add(w);
  }

  group.add(disc, upperRing, wispGroup);
  disposables.push(tex, discGeo, discMat, ringGeo, ringMat, wispGeo, wispMat);

  const update = (timeSec: number) => {
    disc.rotation.y = timeSec * 0.9;
    upperRing.rotation.y = -timeSec * 1.4;
    upperRing.position.y = 0.22 + Math.sin(timeSec * 2.8) * 0.04;
    wispGroup.rotation.y = timeSec * 1.3;
    wispGroup.children.forEach((child, idx) => {
      child.position.y = 0.12 + ((timeSec * 0.35 + idx * 0.18) % 0.45);
    });
  };

  return { group, update, disposables };
}

/**
 * Builds a multi-element Arcane Crystal Pedestal Orb (showcases all 5 elemental shards orbiting a prism).
 */
export function buildElementalCrystalOrbAsset(
  toonGrad: THREE.DataTexture,
): ElementalMagicAssetRig {
  const disposables: Array<{ dispose(): void }> = [];
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshToonMaterial({ color: '#334155', gradientMap: toonGrad });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    metalness: 0.78,
    roughness: 0.25,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: '#e0e7ff',
    emissive: '#818cf8',
    emissiveIntensity: 0.85,
    roughness: 0.1,
    metalness: 0.2,
  });

  const baseGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.14, 8);
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 0.07;
  addScreenSpaceOutline(base, 2.0, INK_COLOR);

  const ringGeo = new THREE.TorusGeometry(0.24, 0.014, 8, 28);
  const ring = new THREE.Mesh(ringGeo, goldMat);
  ring.position.y = 0.42;

  const coreGeo = new THREE.OctahedronGeometry(0.13, 0);
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.scale.set(0.85, 1.5, 0.85);
  core.position.y = 0.42;
  addScreenSpaceOutline(core, 1.9, INK_COLOR);

  const shardGroup = new THREE.Group();
  shardGroup.position.y = 0.42;
  const shardGeo = new THREE.OctahedronGeometry(0.044, 0);
  disposables.push(stoneMat, goldMat, coreMat, baseGeo, ringGeo, coreGeo, shardGeo);

  MAGIC_ELEMENT_LIST.forEach((pal, idx) => {
    const a = (idx * Math.PI * 2) / MAGIC_ELEMENT_LIST.length;
    const sm = new THREE.MeshStandardMaterial({
      color: pal.primary,
      emissive: pal.primary,
      emissiveIntensity: 0.9,
      roughness: 0.18,
    });
    disposables.push(sm);
    const shard = new THREE.Mesh(shardGeo, sm);
    shard.position.set(Math.cos(a) * 0.3, Math.sin(a * 2) * 0.07, Math.sin(a) * 0.3);
    addScreenSpaceOutline(shard, 1.4, INK_COLOR);
    shardGroup.add(shard);
  });

  group.add(base, ring, core, shardGroup);

  const update = (timeSec: number) => {
    core.rotation.y = timeSec * 1.4;
    core.position.y = 0.42 + Math.sin(timeSec * 2.5) * 0.03;
    ring.rotation.x = timeSec * 0.9;
    ring.rotation.y = timeSec * 1.2;
    shardGroup.rotation.y = -timeSec * 1.8;
  };

  return { group, update, disposables };
}
