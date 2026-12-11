import * as THREE from 'three';
import type { StudioSceneBeat } from '../story/studioTypes';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import type { ClippingCollider } from './clippingDebugger';

const INK = 0x181020;

function addOutline(mesh: THREE.Mesh, scale = 1.045): void {
  const mat = new THREE.MeshBasicMaterial({
    color: INK,
    side: THREE.BackSide,
  });
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.scale.setScalar(scale);
  mesh.add(outline);
}

export interface GymEp3Overlay {
  group: THREE.Group;
  solidEquipment: ClippingCollider[];
  update: (
    t: number,
    u: number,
    sceneId: number,
    beat: StudioSceneBeat | undefined,
    clientPos: THREE.Vector3,
    trainerPos: THREE.Vector3,
  ) => void;
  dispose: () => void;
}

export function buildGymEp3Overlay(toonGrad: THREE.DataTexture): GymEp3Overlay {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const toon = (
    color: THREE.ColorRepresentation,
    extra?: Partial<THREE.MeshToonMaterialParameters>,
  ) => {
    const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGrad, ...extra });
    disposables.push(m);
    return m;
  };
  const basic = (
    color: THREE.ColorRepresentation,
    extra?: Partial<THREE.MeshBasicMaterialParameters>,
  ) => {
    const m = new THREE.MeshBasicMaterial({ color, ...extra });
    disposables.push(m);
    return m;
  };

  // ==========================================================
  // 1. PERSISTENT EP 3 GYM ROOM PROPS (Wall Clock, Relocated Power Rack, Right Bench, Gym Bag)
  // ==========================================================
  const roomPropsGroup = new THREE.Group();
  group.add(roomPropsGroup);

  // Wall Clock on back wall (x = -2.35, y = 3.12, z = -3.94)
  const clockGroup = new THREE.Group();
  clockGroup.position.set(-2.35, 3.12, -3.94);
  const clockRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.08, 24),
    toon('#1e293b'),
  );
  clockRim.rotation.x = Math.PI / 2;
  addOutline(clockRim, 1.05);
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.29, 24), basic('#f8fafc'));
  clockFace.position.z = 0.044;
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.15, 0.012), basic('#0f172a'));
  hourHand.position.set(0, 0.055, 0.052);
  const minuteHandPivot = new THREE.Group();
  minuteHandPivot.position.set(0, 0, 0.056);
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.21, 0.012), basic('#ef4444'));
  minuteHand.position.y = 0.09;
  minuteHandPivot.add(minuteHand);
  clockGroup.add(clockRim, clockFace, hourHand, minuteHandPivot);
  roomPropsGroup.add(clockGroup);

  // Power Rack relocated cleanly into the back-right gym corner (x = 1.92, z = -1.72)
  // so steel posts NEVER block Scene 4, Scene 13, Scene 20, or clip Scene 24's floor bottle!
  const powerRackGroup = new THREE.Group();
  powerRackGroup.position.set(1.92, 0, -1.72);
  const rackSteel = toon('#334155');
  const rackOrange = toon('#f97316');
  const postPositions: [number, number][] = [
    [-0.52, -0.36],
    [0.52, -0.36],
    [-0.52, 0.36],
    [0.52, 0.36],
  ];
  for (const [px, pz] of postPositions) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.062, 2.08, 0.062), rackSteel);
    post.position.set(px, 1.04, pz);
    post.castShadow = true;
    addOutline(post, 1.04);
    powerRackGroup.add(post);
  }
  for (const pz of [-0.36, 0.36]) {
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.062, 0.062), rackOrange);
    topBar.position.set(0, 2.05, pz);
    addOutline(topBar, 1.04);
    powerRackGroup.add(topBar);
  }
  for (const px of [-0.52, 0.52]) {
    const baseRail = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.058, 0.82), rackSteel);
    baseRail.position.set(px, 0.03, 0);
    const safetyBar = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.74), rackOrange);
    safetyBar.position.set(px, 0.72, 0);
    const topTie = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.062, 0.78), rackSteel);
    topTie.position.set(px, 2.05, 0);
    powerRackGroup.add(baseRail, safetyBar, topTie);
  }
  roomPropsGroup.add(powerRackGroup);

  // Dedicated Right Bench (Klien sits here in Scene 12 & drinks 2L soda in Scenes 18-20)
  const sodaBenchGroup = new THREE.Group();
  sodaBenchGroup.position.set(0.76, 0, 0.28);
  const benchPad = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.085, 0.40), toon('#1e293b'));
  benchPad.position.set(0, 0.42, 0);
  benchPad.castShadow = true;
  benchPad.receiveShadow = true;
  addOutline(benchPad, 1.04);
  const benchStripe = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.022, 0.41), rackOrange);
  benchStripe.position.set(0, 0.37, 0);
  for (const lx of [-0.32, 0.32]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), rackSteel);
    leg.position.set(lx, 0.19, 0);
    leg.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.038, 0.40), rackSteel);
    foot.position.set(lx, 0.02, 0);
    sodaBenchGroup.add(leg, foot);
  }
  sodaBenchGroup.add(benchPad, benchStripe);
  roomPropsGroup.add(sodaBenchGroup);

  // Gym Duffel Bag (shown neatly in open space only in Scenes 12-13)
  const gymBagGroup = new THREE.Group();
  gymBagGroup.position.set(0.18, 0, 0.86);
  gymBagGroup.rotation.y = 0.26;
  const bagBody = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.52, 16), toon('#334155'));
  bagBody.rotation.z = Math.PI / 2;
  bagBody.position.y = 0.20;
  bagBody.castShadow = true;
  addOutline(bagBody, 1.05);
  const bagPocket = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.20, 0.12), toon('#ef4444'));
  bagPocket.position.set(0, 0.20, 0.18);
  addOutline(bagPocket, 1.05);
  const bagStrap = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 8, 18, Math.PI), toon('#0f172a'));
  bagStrap.position.set(0, 0.38, 0);
  gymBagGroup.add(bagBody, bagPocket, bagStrap);
  roomPropsGroup.add(gymBagGroup);

  // ==========================================================
  // 2. FLOOR 2L SODA BOTTLE ("2 LITER" label, Scenes 24-26) & FLYING CLIPBOARD (Scenes 17, 26)
  // ==========================================================
  const floorSodaGroup = new THREE.Group();
  floorSodaGroup.position.set(0.12, 0, 0.82);
  {
    const colaMat = toon('#3b180c', { transparent: true, opacity: 0.94 });
    const glassMat = toon('#e2e8f0', { transparent: true, opacity: 0.38 });
    const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.11, 0.36, 18), colaMat);
    bBody.position.y = 0.18;
    bBody.castShadow = true;
    addOutline(bBody, 1.04);
    const bShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.105, 0.11, 16), glassMat);
    bShoulder.position.y = 0.415;
    addOutline(bShoulder, 1.04);
    const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.038, 0.052, 14), glassMat);
    bNeck.position.y = 0.495;
    const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.038, 14), toon('#ef4444'));
    bCap.position.y = 0.535;
    addOutline(bCap, 1.05);

    const floorLabelCanvas = create2dCanvas(512, 160);
    const fctx = get2dContext(floorLabelCanvas);
    fctx.fillStyle = '#dc2626';
    fctx.fillRect(0, 0, 512, 160);
    fctx.fillStyle = '#f8fafc';
    fctx.fillRect(0, 18, 512, 14);
    fctx.fillRect(0, 128, 512, 14);
    fctx.fillStyle = '#991b1b';
    fctx.fillRect(0, 32, 512, 96);
    fctx.fillStyle = '#fef08a';
    fctx.font = '900 46px "Arial Black", Impact, sans-serif';
    fctx.textAlign = 'center';
    fctx.textBaseline = 'middle';
    fctx.fillText('2 LITER', 128, 82);
    fctx.fillText('2 LITER', 384, 82);
    const floorLabelTex = createCanvasTexture(floorLabelCanvas);
    floorLabelTex.colorSpace = THREE.SRGBColorSpace;
    const floorLabelMat = new THREE.MeshToonMaterial({ map: floorLabelTex, gradientMap: toonGrad });
    disposables.push(floorLabelTex, floorLabelMat);
    const bLabel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.113, 0.113, 0.15, 22, 1, true),
      floorLabelMat,
    );
    bLabel.position.y = 0.20;
    floorSodaGroup.add(bBody, bShoulder, bNeck, bCap, bLabel);
  }
  floorSodaGroup.visible = false;
  group.add(floorSodaGroup);

  const flyingClipboard = new THREE.Group();
  {
    const cbWood = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.29, 0.018), toon('#92400e'));
    addOutline(cbWood, 1.05);
    const cbPaper = new THREE.Mesh(new THREE.BoxGeometry(0.185, 0.245, 0.008), toon('#f8fafc'));
    cbPaper.position.z = 0.013;
    const cbClip = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.032, 0.026), toon('#94a3b8'));
    cbClip.position.set(0, 0.13, 0.014);
    flyingClipboard.add(cbWood, cbPaper, cbClip);
  }
  flyingClipboard.visible = false;
  group.add(flyingClipboard);

  // ==========================================================
  // 3. CHARACTER FX (Panic Marks, Sweat, Breath, Wobbly Fire Aura, Spotlight, Shockwave, Shatter)
  // ==========================================================
  // 3 Orbiting Red Exclamation Marks (Scene 21 Panic)
  const panicMarksGroup = new THREE.Group();
  const panicMarks: THREE.Group[] = [];
  const panicRedMat = basic('#ef4444');
  for (let i = 0; i < 3; i++) {
    const mk = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.20, 0.044), panicRedMat);
    bar.position.y = 0.07;
    addOutline(bar, 1.08);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), panicRedMat);
    dot.position.y = -0.085;
    addOutline(dot, 1.08);
    mk.add(bar, dot);
    panicMarksGroup.add(mk);
    panicMarks.push(mk);
  }
  panicMarksGroup.visible = false;
  group.add(panicMarksGroup);

  // Sweat drops + floor puddle (Scene 03)
  const sweatGroup = new THREE.Group();
  const sweatDrops: THREE.Mesh[] = [];
  const sweatMat = basic('#38bdf8');
  for (let i = 0; i < 10; i++) {
    const drop = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.072, 8), sweatMat);
    drop.rotation.x = Math.PI;
    sweatGroup.add(drop);
    sweatDrops.push(drop);
  }
  const sweatPuddle = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 20),
    basic('#38bdf8', { transparent: true, opacity: 0.62 }),
  );
  sweatPuddle.rotation.x = -Math.PI / 2;
  sweatPuddle.position.y = 0.014;
  sweatGroup.add(sweatPuddle);
  sweatGroup.visible = false;
  group.add(sweatGroup);

  // Panting Breath Vapor Puffs (Scene 04)
  const breathGroup = new THREE.Group();
  const breathPuffs: THREE.Mesh[] = [];
  const breathMat = basic('#f8fafc', { transparent: true, opacity: 0.68 });
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), breathMat);
    breathGroup.add(puff);
    breathPuffs.push(puff);
  }
  breathGroup.visible = false;
  group.add(breathGroup);

  // Compact, Semi-Transparent, Wobbly Flickering Fire Aura (ONLY Scene 26 — NEVER Scene 07!)
  const fireAuraGroup = new THREE.Group();
  const fireTongues: { mesh: THREE.Mesh; baseAngle: number; radius: number; baseY: number; phase: number; speed: number }[] = [];
  const outerFireMat = basic('#ef4444', {
    transparent: true,
    opacity: 0.17,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const midFireMat = basic('#f97316', {
    transparent: true,
    opacity: 0.21,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const coreFireMat = basic('#fde047', {
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  // Soft inner flame sheath
  const fireCoreSheath = new THREE.Mesh(
    new THREE.ConeGeometry(0.46, 1.72, 14, 1, true),
    coreFireMat,
  );
  fireCoreSheath.position.y = 0.88;
  fireAuraGroup.add(fireCoreSheath);

  // 12 wavy tapered flame tongues flickering around Klien like real fire
  for (let i = 0; i < 12; i++) {
    const isOuter = i % 2 === 0;
    const tongue = new THREE.Mesh(
      new THREE.ConeGeometry(isOuter ? 0.18 : 0.13, isOuter ? 1.48 : 1.15, 7, 1, true),
      isOuter ? outerFireMat : midFireMat,
    );
    const baseAngle = (i / 12) * Math.PI * 2;
    const radius = isOuter ? 0.34 : 0.23;
    const baseY = isOuter ? 0.78 : 0.64;
    fireAuraGroup.add(tongue);
    fireTongues.push({
      mesh: tongue,
      baseAngle,
      radius,
      baseY,
      phase: i * 1.17,
      speed: 8.5 + (i % 4) * 2.2,
    });
  }
  fireAuraGroup.visible = false;
  group.add(fireAuraGroup);

  // Dramatic Red Overhead Spotlight Cone (Scenes 18-19)
  const redSpotlightGroup = new THREE.Group();
  const redConeMat = basic('#ef4444', {
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const redCone = new THREE.Mesh(new THREE.ConeGeometry(1.05, 4.0, 24, 1, true), redConeMat);
  redCone.position.y = 2.0;
  const redPool = new THREE.Mesh(
    new THREE.CircleGeometry(0.98, 24),
    basic('#ef4444', { transparent: true, opacity: 0.28, depthWrite: false }),
  );
  redPool.rotation.x = -Math.PI / 2;
  redPool.position.y = 0.018;
  redSpotlightGroup.add(redCone, redPool);
  redSpotlightGroup.visible = false;
  group.add(redSpotlightGroup);

  // Flashing Red Alarm Dome (Scene 21 Panic)
  const alarmFlashMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.25, 16, 12),
    basic('#ef4444', { transparent: true, opacity: 0.18, side: THREE.BackSide, depthWrite: false }),
  );
  alarmFlashMesh.visible = false;
  group.add(alarmFlashMesh);

  // Finale Shockwave Ring + Floor Cracks + Dust Puffs (Scene 26)
  const shockwaveGroup = new THREE.Group();
  const shockRingMat = basic('#fb923c', { transparent: true, opacity: 0.72, side: THREE.DoubleSide });
  const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.56, 32), shockRingMat);
  shockRing.rotation.x = -Math.PI / 2;
  shockRing.position.y = 0.04;
  shockwaveGroup.add(shockRing);
  const crackMat = basic('#0f172a');
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.15;
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.016, 1.15), crackMat);
    crack.position.set(Math.sin(ang) * 0.58, 0.012, Math.cos(ang) * 0.58);
    crack.rotation.y = ang;
    shockwaveGroup.add(crack);
  }
  const dustPuffs: THREE.Mesh[] = [];
  const dustMat = toon('#e2e8f0', { transparent: true, opacity: 0.72 });
  for (let i = 0; i < 8; i++) {
    const dp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), dustMat);
    shockwaveGroup.add(dp);
    dustPuffs.push(dp);
  }
  shockwaveGroup.visible = false;
  group.add(shockwaveGroup);

  // Shattering Panic Shards at start of Scene 24
  const shatterGroup = new THREE.Group();
  const shatterShards: { mesh: THREE.Mesh; dir: THREE.Vector3 }[] = [];
  const shardMat = toon('#4ade80', { transparent: true, opacity: 0.82 });
  for (let i = 0; i < 12; i++) {
    const shard = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.19, 4), shardMat);
    const ang = (i / 12) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(ang) * 1.25, Math.sin(ang) * 0.95 + 0.2, ((i % 3) - 1) * 0.4);
    shatterGroup.add(shard);
    shatterShards.push({ mesh: shard, dir });
  }
  shatterGroup.visible = false;
  group.add(shatterGroup);

  // ==========================================================
  // 4. COMPACT, NON-CLIPPING 3D THOUGHT BUBBLES (Scenes 9, 10, 11A ONLY)
  // ==========================================================
  const thoughtBubbleRoot = new THREE.Group();
  thoughtBubbleRoot.position.set(0.18, 1.88, 0.35);
  group.add(thoughtBubbleRoot);

  const cloudShell = new THREE.Group();
  const cloudMat = toon('#eff6ff');
  const cloudRimMat = toon('#93c5fd');
  const cloudBack = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.09, 22), cloudMat);
  cloudBack.rotation.x = Math.PI / 2;
  cloudBack.position.z = -0.14;
  addOutline(cloudBack, 1.04);
  cloudShell.add(cloudBack);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.145 + (i % 2) * 0.025, 10, 8), cloudRimMat);
    puff.position.set(Math.cos(a) * 0.52, Math.sin(a) * 0.45, -0.15);
    addOutline(puff, 1.05);
    cloudShell.add(puff);
  }
  for (const [dx, dy, r] of [
    [-0.48, -0.44, 0.075],
    [-0.60, -0.58, 0.05],
  ] as [number, number, number][]) {
    const td = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), cloudMat);
    td.position.set(dx, dy, -0.06);
    addOutline(td, 1.07);
    cloudShell.add(td);
  }
  thoughtBubbleRoot.add(cloudShell);

  // --- Diorama A: Compact Supplement Tub + Capsules (Scene 09) ---
  const suppDiorama = new THREE.Group();
  {
    const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.34, 16), toon('#0f172a'));
    addOutline(tub, 1.05);
    const tubLid = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.065, 16), toon('#2563eb'));
    tubLid.position.y = 0.19;
    addOutline(tubLid, 1.05);
    const tubLabel = new THREE.Mesh(new THREE.CylinderGeometry(0.176, 0.176, 0.17, 16), toon('#1d4ed8'));
    const bolt = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 4), basic('#facc15'));
    bolt.position.set(0, 0.01, 0.185);
    bolt.rotation.z = -0.22;
    suppDiorama.add(tub, tubLid, tubLabel, bolt);
  }
  const suppCapsules: THREE.Mesh[] = [];
  const capColors = ['#ef4444', '#22c55e', '#facc15', '#38bdf8', '#a855f7'];
  for (let i = 0; i < 5; i++) {
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.06, 6, 8), toon(capColors[i]));
    addOutline(cap, 1.08);
    suppDiorama.add(cap);
    suppCapsules.push(cap);
  }
  suppDiorama.visible = false;
  thoughtBubbleRoot.add(suppDiorama);

  // --- Diorama B: Compact Healthy Meal Plate + Mini Food Scale (Scene 10, NO text boxes!) ---
  const dietDiorama = new THREE.Group();
  {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.21, 0.04, 20), toon('#f8fafc'));
    plate.rotation.x = 0.48;
    plate.position.set(-0.09, -0.02, 0.04);
    addOutline(plate, 1.04);
    const chicken = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.10, 6, 10), toon('#d97706'));
    chicken.rotation.z = Math.PI / 2;
    chicken.position.set(-0.15, 0.04, 0.10);
    addOutline(chicken, 1.06);
    const broc = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), toon('#16a34a'));
    broc.position.set(0.01, 0.05, 0.10);
    addOutline(broc, 1.06);
    const eggWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.022, 14), toon('#ffffff'));
    eggWhite.rotation.x = 0.48;
    eggWhite.position.set(-0.06, -0.08, 0.14);
    const eggYolk = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), toon('#facc15'));
    eggYolk.position.set(-0.06, -0.07, 0.16);
    const scaleBase = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 0.17), toon('#cbd5e1'));
    scaleBase.position.set(0.26, -0.10, 0.04);
    scaleBase.rotation.x = 0.35;
    addOutline(scaleBase, 1.05);
    const scaleLcd = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.026, 0.025), basic('#22c55e'));
    scaleLcd.position.set(0.26, -0.10, 0.13);
    dietDiorama.add(plate, chicken, broc, eggWhite, eggYolk, scaleBase, scaleLcd);
  }
  dietDiorama.visible = false;
  thoughtBubbleRoot.add(dietDiorama);

  // --- Diorama C: Compact Glowing Super-Barbell (Scene 11A, NO "MAX POWER!" text box!) ---
  const superDiorama = new THREE.Group();
  {
    const glowBar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 12), basic('#facc15'));
    glowBar.rotation.z = Math.PI / 2;
    glowBar.position.y = 0.02;
    addOutline(glowBar, 1.06);
    superDiorama.add(glowBar);
    for (const s of [-1, 1]) {
      const megaP1 = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.058, 16), toon('#f97316'));
      megaP1.rotation.z = Math.PI / 2;
      megaP1.position.set(s * 0.28, 0.02, 0);
      addOutline(megaP1, 1.05);
      const megaP2 = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 16), toon('#facc15'));
      megaP2.rotation.z = Math.PI / 2;
      megaP2.position.set(s * 0.345, 0.02, 0);
      addOutline(megaP2, 1.05);
      superDiorama.add(megaP1, megaP2);
    }
    // Dynamic golden sparkle stars around barbell
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), basic('#fef08a'));
      star.position.set(Math.cos(ang) * 0.32, Math.sin(ang) * 0.24, 0.08);
      superDiorama.add(star);
    }
  }
  superDiorama.visible = false;
  thoughtBubbleRoot.add(superDiorama);

  // ==========================================================
  // 5. SCENE 23 — SUGAR CUBE MOUNTAIN (BACKGROUND) + BUCKET + ANIMATED GREEN VOMIT STREAM
  // ==========================================================
  const sugarMountainGroup = new THREE.Group();
  sugarMountainGroup.position.set(0, 0, 0);
  const sugarCubes: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }[] = [];
  const sugarMat = toon('#ffffff');
  // Stack of sugar cubes clearly separated behind Klien (z = -0.95..-0.65) so zero clipping!
  let scIdx = 0;
  for (let layer = 0; layer < 4; layer++) {
    const count = 4 - layer;
    for (let cx = 0; cx < count; cx++) {
      for (let cz = 0; cz < 2; cz++) {
        if (scIdx >= 18) break;
        const cube = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), sugarMat);
        const bx = -0.58 + (cx - (count - 1) * 0.5) * 0.25;
        const by = 0.11 + layer * 0.23;
        const bz = -0.92 + cz * 0.25;
        cube.position.set(bx, by, bz);
        cube.castShadow = true;
        addOutline(cube, 1.05);
        sugarMountainGroup.add(cube);
        sugarCubes.push({ mesh: cube, baseX: bx, baseY: by, baseZ: bz, phase: scIdx * 0.7 });
        scIdx++;
      }
    }
  }

  // Metallic Bucket sitting cleanly on open floor directly in front of hunched Klien (0.25, 0, 0.78)
  const bucketGroup = new THREE.Group();
  bucketGroup.position.set(0.25, 0, 0.78);
  const bucketOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.15, 0.32, 18), toon('#94a3b8'));
  bucketOuter.position.y = 0.16;
  bucketOuter.castShadow = true;
  addOutline(bucketOuter, 1.05);
  const bucketRim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.018, 8, 20), toon('#cbd5e1'));
  bucketRim.rotation.x = Math.PI / 2;
  bucketRim.position.y = 0.32;
  const bucketPool = new THREE.Mesh(
    new THREE.CircleGeometry(0.185, 16),
    basic('#4ade80'),
  );
  bucketPool.rotation.x = -Math.PI / 2;
  bucketPool.position.y = 0.295;
  const greenSplash = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), basic('#22c55e'));
  greenSplash.scale.set(1.25, 0.55, 1.25);
  greenSplash.position.y = 0.31;
  bucketGroup.add(bucketOuter, bucketRim, bucketPool, greenSplash);
  sugarMountainGroup.add(bucketGroup);

  // Animated Cartoon Green Vomit Stream arcing from Klien's mouth (0.25, 0.88, 0.48) into Bucket (0.25, 0.30, 0.78)
  const vomitStreamGroup = new THREE.Group();
  const vomitMat = basic('#4ade80', { transparent: true, opacity: 0.92 });
  const vomitDarkMat = basic('#16a34a', { transparent: true, opacity: 0.88 });
  const vomitSegments: THREE.Mesh[] = [];
  for (let i = 0; i < 8; i++) {
    const frac = i / 7;
    const rad = THREE.MathUtils.lerp(0.026, 0.048, frac);
    const seg = new THREE.Mesh(
      new THREE.SphereGeometry(rad, 10, 8),
      i % 2 === 0 ? vomitMat : vomitDarkMat,
    );
    vomitStreamGroup.add(seg);
    vomitSegments.push(seg);
  }
  const vomitDroplets: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), vomitMat);
    vomitStreamGroup.add(drop);
    vomitDroplets.push(drop);
  }
  sugarMountainGroup.add(vomitStreamGroup);
  sugarMountainGroup.visible = false;
  group.add(sugarMountainGroup);

  // ==========================================================
  // PER-FRAME UPDATE (Zero Allocations!)
  // ==========================================================
  const update = (
    t: number,
    u: number,
    sceneId: number,
    beat: StudioSceneBeat | undefined,
    clientPos: THREE.Vector3,
    trainerPos: THREE.Vector3,
  ) => {
    const target = beat?.cameraTarget;
    const effect = beat?.beatEffect;

    // Tick wall clock subtly
    minuteHandPivot.rotation.z = -t * 0.18;

    // Show gym duffel bag cleanly only during rest/clipboard scenes 12-13
    gymBagGroup.visible = sceneId === 12 || sceneId === 13;

    // Hide bench in Scene 08 (open floor push-up) and Scene 23 (vomit bucket) for zero clipping
    sodaBenchGroup.visible = sceneId !== 8 && sceneId !== 23;

    // Floor 2L soda bottle (Scenes 24-26) placed cleanly on open gym floor away from machines!
    const showFloorBottle = sceneId >= 24;
    floorSodaGroup.visible = showFloorBottle;
    if (showFloorBottle) {
      if (sceneId === 24) {
        const dropEase = Math.min(1, u * 1.8);
        const bounce =
          dropEase < 1
            ? (1 - dropEase) * 0.52
            : Math.abs(Math.sin((u - 0.55) * 14)) * 0.035 * (1 - u);
        floorSodaGroup.position.set(0.12, bounce, 0.82);
        floorSodaGroup.rotation.y = 0.25;
      } else {
        floorSodaGroup.position.set(1.24, 0, 0.42);
        floorSodaGroup.rotation.y = -0.35;
      }
    }

    // Flying / Falling Clipboard (Scene 17 drop, Scene 26 blown back)
    const showClipboardFly = sceneId === 17 || sceneId === 26;
    flyingClipboard.visible = showClipboardFly;
    if (sceneId === 17) {
      const fallY = Math.max(0.08, 1.05 - u * u * 1.45);
      flyingClipboard.position.set(trainerPos.x + 0.22, fallY, trainerPos.z + 0.25);
      flyingClipboard.rotation.set(u * 2.4, 0.3, u * 3.1);
    } else if (sceneId === 26) {
      flyingClipboard.position.set(
        trainerPos.x - 0.35 - u * 0.85,
        0.95 + Math.sin(u * Math.PI) * 0.85,
        trainerPos.z - u * 0.45,
      );
      flyingClipboard.rotation.set(u * 5.2, u * 3.1, u * 4.5);
    }

    // Panic Exclamation Marks + Red Alarm (Scene 21 ONLY)
    const isPanic = sceneId === 21 || effect === 'alarm_panic';
    panicMarksGroup.visible = isPanic;
    alarmFlashMesh.visible = isPanic && Math.sin(t * 18) > -0.15;
    if (isPanic) {
      panicMarksGroup.position.set(trainerPos.x, 1.72, trainerPos.z);
      panicMarks.forEach((mk, idx) => {
        const ang = t * 3.8 + (idx / 3) * Math.PI * 2;
        mk.position.set(Math.cos(ang) * 0.40, Math.sin(t * 8 + idx) * 0.055, Math.sin(ang) * 0.40);
      });
      alarmFlashMesh.position.set(trainerPos.x, 1.25, trainerPos.z);
    }

    // Sweat Particles + Puddle (Scene 03)
    const showSweat = sceneId === 3 || effect === 'sweat_wet';
    sweatGroup.visible = showSweat;
    if (showSweat) {
      sweatGroup.position.set(clientPos.x, 0, clientPos.z);
      sweatDrops.forEach((drop, idx) => {
        const cyc = (t * 1.45 + idx * 0.17) % 1;
        const spreadX = Math.sin(idx * 2.3) * 0.30;
        const spreadZ = Math.cos(idx * 1.9) * 0.22 + 0.14;
        drop.position.set(spreadX, 1.48 - cyc * 1.44, spreadZ);
      });
      const puddleScale = 0.35 + u * 0.90;
      sweatPuddle.scale.setScalar(puddleScale);
    }

    // Breath Vapor Puffs (Scene 04)
    breathGroup.visible = sceneId === 4;
    if (sceneId === 4) {
      breathGroup.position.set(clientPos.x, 1.26, clientPos.z);
      breathPuffs.forEach((p, idx) => {
        const cyc = (t * 1.8 + idx * 0.25) % 1;
        p.position.set(0.16 + cyc * 0.42, Math.sin(cyc * Math.PI) * 0.08, 0.12 + cyc * 0.16);
        p.scale.setScalar(0.5 + cyc * 1.15);
      });
    }

    // Wobbly Semi-Transparent Fire Aura (ONLY Scene 26 — NEVER Scene 07!)
    const showFireAura = sceneId === 26 || effect === 'aura_orange' || effect === 'shockwave_finale';
    fireAuraGroup.visible = showFireAura;
    if (showFireAura) {
      fireAuraGroup.position.set(clientPos.x, 0, clientPos.z);
      const corePulse = 0.92 + Math.sin(t * 14) * 0.10;
      fireCoreSheath.scale.set(corePulse, 0.95 + Math.cos(t * 11) * 0.12, corePulse);
      fireCoreSheath.rotation.y = t * 2.4;
      fireTongues.forEach((ft) => {
        const flicker = Math.sin(t * ft.speed + ft.phase);
        const sway = Math.cos(t * (ft.speed * 0.72) + ft.phase * 1.3);
        const ang = ft.baseAngle + sway * 0.18 + t * 0.85;
        const r = ft.radius + flicker * 0.055;
        ft.mesh.position.set(
          Math.cos(ang) * r,
          ft.baseY + flicker * 0.11,
          Math.sin(ang) * r,
        );
        ft.mesh.rotation.set(sway * 0.24, ang, flicker * 0.22);
        ft.mesh.scale.set(
          0.85 + Math.abs(flicker) * 0.28,
          0.82 + (0.5 + 0.5 * flicker) * 0.45,
          0.85 + Math.abs(sway) * 0.25,
        );
      });
    }

    // Dramatic Red Overhead Spotlight Cone (Scenes 18-19)
    const showRedSpot = effect === 'red_spotlight' || sceneId === 18 || sceneId === 19;
    redSpotlightGroup.visible = showRedSpot;
    if (showRedSpot) {
      redSpotlightGroup.position.set(clientPos.x, 0, clientPos.z);
    }

    // Finale Shockwave + Floor Cracks + Dust (Scene 26)
    const showShock = effect === 'shockwave_finale' || sceneId === 26;
    shockwaveGroup.visible = showShock;
    if (showShock) {
      shockwaveGroup.position.set(clientPos.x, 0, clientPos.z);
      const ringScale = 0.55 + u * 4.4;
      shockRing.scale.setScalar(ringScale);
      shockRingMat.opacity = Math.max(0.05, 0.78 - u * 0.72);
      dustPuffs.forEach((dp, idx) => {
        const ang = (idx / dustPuffs.length) * Math.PI * 2;
        const dist = 0.42 + u * 1.85;
        dp.position.set(Math.cos(ang) * dist, 0.14 + Math.sin(u * Math.PI) * 0.34, Math.sin(ang) * dist);
        dp.scale.setScalar(0.55 + u * 1.0);
      });
    }

    // Shattering Panic Shards at start of Scene 24
    const showShatter = (effect === 'shatter_bubble' || sceneId === 24) && u < 0.46;
    shatterGroup.visible = showShatter;
    if (showShatter) {
      const su = u / 0.46;
      shatterGroup.position.set(0.12, 1.32, 0.28);
      shatterShards.forEach((s) => {
        s.mesh.position.copy(s.dir).multiplyScalar(0.2 + su * 1.9);
        s.mesh.rotation.set(su * 5, su * 4, su * 3);
        s.mesh.scale.setScalar(Math.max(0.01, 1 - su));
      });
    }

    // Compact Non-Clipping Thought Bubble Dioramas (Scenes 09, 10, 11A ONLY)
    const isSupp = target === 'ep3_bubble_supp';
    const isDiet = target === 'ep3_bubble_diet';
    const isSuper = target === 'ep3_bubble_super' && u < 0.55;
    const showCloud = isSupp || isDiet || isSuper;
    thoughtBubbleRoot.visible = showCloud;

    if (showCloud) {
      const pop = Math.min(1, u / 0.18);
      const scaleFinal = (0.45 + pop * 0.55) * 0.88;
      if (isSupp) {
        thoughtBubbleRoot.position.set(0.14, 1.88 + Math.sin(t * 2.8) * 0.03, 0.34);
        thoughtBubbleRoot.rotation.set(0, -0.22, 0);
      } else if (isDiet) {
        thoughtBubbleRoot.position.set(-0.24, 1.86 + Math.sin(t * 2.8) * 0.03, 0.36);
        thoughtBubbleRoot.rotation.set(0, 0.34, 0);
      } else {
        thoughtBubbleRoot.position.set(0.22, 1.88 + Math.sin(t * 2.8) * 0.03, 0.36);
        thoughtBubbleRoot.rotation.set(0, -0.14, 0);
      }
      thoughtBubbleRoot.scale.setScalar(scaleFinal);
    }

    suppDiorama.visible = isSupp;
    if (isSupp) {
      suppDiorama.rotation.y = Math.sin(t * 2.0) * 0.3;
      suppCapsules.forEach((c, idx) => {
        const ang = t * 2.4 + (idx / suppCapsules.length) * Math.PI * 2;
        c.position.set(Math.cos(ang) * 0.30, Math.sin(t * 3 + idx) * 0.14, Math.sin(ang) * 0.20);
        c.rotation.set(t * 2 + idx, t * 1.5, 0);
      });
    }

    dietDiorama.visible = isDiet;
    if (isDiet) {
      dietDiorama.rotation.y = Math.sin(t * 1.8) * 0.18;
    }

    superDiorama.visible = isSuper;
    if (isSuper) {
      superDiorama.rotation.z = Math.sin(t * 6) * 0.08;
      superDiorama.position.y = Math.sin(t * 5) * 0.04;
    }

    // Scene 23: Sugar Mountain (cleanly behind) + Bucket + Animated Green Vomit Liquid Stream!
    const isSugar = target === 'ep3_bubble_sugar';
    sugarMountainGroup.visible = isSugar;
    if (isSugar) {
      sugarCubes.forEach((sc) => {
        const tumble = Math.sin(t * 5.0 + sc.phase) * 0.035;
        sc.mesh.position.set(sc.baseX + tumble, sc.baseY + Math.abs(tumble), sc.baseZ);
        sc.mesh.rotation.set(tumble * 3.5, sc.phase, tumble * 2.8);
      });
      // Position bucket cleanly in front of Klien's hunched torso
      const bx = clientPos.x;
      const bz = clientPos.z + 0.56;
      bucketGroup.position.set(bx, 0, bz);
      greenSplash.scale.set(
        1.15 + Math.sin(t * 12) * 0.24,
        0.55 + Math.cos(t * 12) * 0.25,
        1.15 + Math.sin(t * 12) * 0.24,
      );

      // Animate green liquid stream arcing from Klien's mouth down into the bucket!
      const mouthX = clientPos.x;
      const mouthY = 0.88 + Math.sin(t * 9.5) * 0.025;
      const mouthZ = clientPos.z + 0.28;
      vomitSegments.forEach((seg, i) => {
        const flow = (i / (vomitSegments.length - 1) + (t * 2.2) % (1 / vomitSegments.length)) % 1;
        const px = mouthX + Math.sin(t * 14 + i) * 0.015;
        const pz = THREE.MathUtils.lerp(mouthZ, bz, flow);
        const py = THREE.MathUtils.lerp(mouthY, 0.30, flow * flow) + Math.sin(flow * Math.PI) * 0.06;
        seg.position.set(px, py, pz);
        const pulse = 0.85 + Math.sin(t * 16 + i * 1.1) * 0.22;
        seg.scale.set(pulse, pulse * 1.25, pulse);
      });
      vomitDroplets.forEach((drop, idx) => {
        const cyc = (t * 2.6 + idx * 0.17) % 1;
        const ang = idx * 1.15 + t * 2.0;
        drop.position.set(
          bx + Math.cos(ang) * (0.04 + cyc * 0.14),
          0.32 + Math.sin(cyc * Math.PI) * 0.16,
          bz + Math.sin(ang) * (0.04 + cyc * 0.14),
        );
        drop.scale.setScalar(Math.max(0.2, 1.0 - cyc * 0.7));
      });
    }
  };

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.geometry.userData?.isSharedResource) {
        obj.geometry.dispose();
      }
    });
    disposables.forEach((d) => d.dispose());
  };

  const solidEquipment: ClippingCollider[] = [
    {
      id: 'ep3_power_rack',
      label: 'Power Rack',
      kind: 'equipment',
      object: powerRackGroup,
      useSubMeshes: true,
    },
    {
      id: 'ep3_soda_bench',
      label: 'Weight Bench',
      kind: 'equipment',
      object: sodaBenchGroup,
      useSubMeshes: true,
    },
    {
      id: 'ep3_gym_bag',
      label: 'Gym Bag',
      kind: 'prop',
      object: gymBagGroup,
      useSubMeshes: true,
    },
    {
      id: 'ep3_floor_soda',
      label: 'Floor Soda Bottle',
      kind: 'prop',
      object: floorSodaGroup,
      useSubMeshes: true,
    },
    {
      id: 'ep3_vomit_bucket',
      label: 'Bucket',
      kind: 'prop',
      object: bucketGroup,
      useSubMeshes: true,
    },
  ];

  return { group, solidEquipment, update, dispose };
}
