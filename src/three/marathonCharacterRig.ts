import * as THREE from 'three';
import { create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import { createScreenSpaceOutlineMaterial, createToonGradient } from './shaders';
import {
  ArticulatedMittenParts,
  buildArticulatedMitten,
  buildChunkySneaker,
  ChunkySneakerParts,
  ComicEmotes3DRig,
  createStyledStickmanMaterial,
  enforceArmSelfClearance,
  Expressive3DFaceRig,
  getBodyShapeMetrics,
  resolveAutoComicEmote,
  RubberHoseLimbMesh,
} from './stickmanStyleEngine';
import { getPadangWrapperPaperTexture } from './marathonPropsBuilder';
import type { StickmanStyleConfig } from '../story/directorStore';

export type MarathonRole =
  | 'protagonist'
  | 'runner'
  | 'official'
  | 'medic'
  | 'crew'
  | 'spectator'
  | 'cleaner'
  | 'guard';

export type MarathonPoseName =
  | 'idle_stand'
  | 'run'
  | 'brake_hard'
  | 'high_knees'
  | 'warmup_bounce'
  | 'pant_hips'
  | 'eat_nasi_padang'
  | 'wipe_mouth'
  | 'show_watch'
  | 'thumbs_up'
  | 'trudge_tired'
  | 'hold_seven_fingers'
  | 'cross_arms_stop'
  | 'megaphone_shout'
  | 'facepalm'
  | 'medic_inspect'
  | 'medal_drink'
  | 'pack_up'
  | 'cheer_wave'
  | 'sweep_broom'
  | 'sleep_chair'
  | 'shake_basket'
  | 'hand_over_wrap'
  | 'tally_write';

export type MarathonHeldProp =
  | 'none'
  | 'wrap_closed'
  | 'wrap_open'
  | 'megaphone'
  | 'broom'
  | 'flashlight'
  | 'flag'
  | 'phone'
  | 'water_bottle'
  | 'medal_basket'
  | 'first_aid_bag'
  | 'chalk_marker';

export interface MarathonCharacterSpec {
  id: string;
  role: MarathonRole;
  jacketColor: string;
  accentColor: string;
  pantsColor: string;
  skinColor?: string;
  sneakerColor?: string;
  bibNumber?: string;
  heightScale?: number;
  lightweight?: boolean;
  seed?: number;
  hasCap?: boolean;
  capColor?: string;
  hasHeadband?: boolean;
  headbandColor?: string;
  hasMedal?: boolean;
  hasWatch?: boolean;
}

const INK_HEX = '#16121e';
const B2_METRICS = getBodyShapeMetrics('cropped_jacket');
const HEAD_RX = 0.21;
const HEAD_RY = 0.225;
const HEAD_RZ = 0.195;

// Shared cached geometries across all B2 Jacket marathon characters (clean bald heads!)
interface SharedB2Geos {
  jacket: THREE.LatheGeometry;
  hem: THREE.CylinderGeometry;
  collar: THREE.CylinderGeometry;
  zip: THREE.BoxGeometry;
  pelvis: THREE.LatheGeometry;
  neck: THREE.CapsuleGeometry;
  head: THREE.SphereGeometry;
  limb: THREE.CapsuleGeometry;
  handSphere: THREE.SphereGeometry;
  bibPlane: THREE.PlaneGeometry;
  headband: THREE.TorusGeometry;
  capDome: THREE.SphereGeometry;
  capBrim: THREE.CylinderGeometry;
  vestStripe: THREE.BoxGeometry;
  medalRibbon: THREE.TorusGeometry;
  medalDisc: THREE.CylinderGeometry;
}

let sharedB2Geos: SharedB2Geos | null = null;
let sharedOutlineMat: THREE.ShaderMaterial | null = null;
let sharedInkLimbMat: THREE.Material | null = null;
let sharedCrowdFaces: THREE.CanvasTexture[] | null = null;

function getSharedB2Geos(): SharedB2Geos {
  if (sharedB2Geos) return sharedB2Geos;

  // Exact B2 Cropped Jacket Lathe silhouette
  const jacketPts = [
    new THREE.Vector2(0.001, 0.03),
    new THREE.Vector2(0.168, 0.035),
    new THREE.Vector2(0.162, 0.14),
    new THREE.Vector2(0.15, 0.29),
    new THREE.Vector2(0.142, 0.375),
    new THREE.Vector2(0.088, 0.42),
    new THREE.Vector2(0.046, 0.43),
    new THREE.Vector2(0.001, 0.432),
  ];
  const jacket = new THREE.LatheGeometry(jacketPts, 20);
  jacket.scale(1.08, 1.0, 0.84);

  const hem = new THREE.CylinderGeometry(0.171, 0.174, 0.042, 20);
  hem.scale(1.08, 1.0, 0.845);

  const collar = new THREE.CylinderGeometry(0.088, 0.108, 0.065, 16);
  collar.scale(1.05, 1.0, 0.9);

  const zip = new THREE.BoxGeometry(0.022, 0.34, 0.022);

  const hipPts = [
    new THREE.Vector2(0.001, -0.055),
    new THREE.Vector2(0.088, -0.048),
    new THREE.Vector2(0.112, 0.005),
    new THREE.Vector2(0.102, 0.055),
    new THREE.Vector2(0.001, 0.062),
  ];
  const pelvis = new THREE.LatheGeometry(hipPts, 16);
  pelvis.scale(1.04, 1.0, 0.82);

  const neck = new THREE.CapsuleGeometry(0.03, 0.078, 5, 8);
  const head = new THREE.SphereGeometry(1, 20, 16);
  head.scale(HEAD_RX, HEAD_RY, HEAD_RZ);

  const limb = new THREE.CapsuleGeometry(0.025, 0.21, 5, 8);
  const handSphere = new THREE.SphereGeometry(0.042, 10, 8);
  const bibPlane = new THREE.PlaneGeometry(0.19, 0.14);

  // Raised headband clearly above brow line (zero clipping with eyes/eyebrows!)
  const headband = new THREE.TorusGeometry(0.175, 0.02, 8, 22);
  headband.rotateX(Math.PI / 2);
  headband.scale(1.06, 1.0, 0.96);

  // High-seated cap crown & raised brim so eyes & eyebrows are 100% unobstructed!
  const capDome = new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.44);
  capDome.scale(1.02, 0.9, 0.96);
  const capBrim = new THREE.CylinderGeometry(0.175, 0.195, 0.016, 16, 1, false, -0.82, 1.64);
  capBrim.scale(1.0, 1.0, 1.32);

  const vestStripe = new THREE.BoxGeometry(0.31, 0.036, 0.29);
  const medalRibbon = new THREE.TorusGeometry(0.075, 0.012, 6, 14);
  medalRibbon.rotateX(Math.PI / 2);
  const medalDisc = new THREE.CylinderGeometry(0.044, 0.044, 0.012, 16);
  medalDisc.rotateX(Math.PI / 2);

  sharedB2Geos = {
    jacket,
    hem,
    collar,
    zip,
    pelvis,
    neck,
    head,
    limb,
    handSphere,
    bibPlane,
    headband,
    capDome,
    capBrim,
    vestStripe,
    medalRibbon,
    medalDisc,
  };
  return sharedB2Geos;
}

function getSharedOutlineMat(): THREE.ShaderMaterial {
  if (!sharedOutlineMat) {
    sharedOutlineMat = createScreenSpaceOutlineMaterial(2.4, INK_HEX, 0.0075);
  }
  return sharedOutlineMat;
}

function getSharedInkLimbMat(): THREE.Material {
  if (!sharedInkLimbMat) {
    sharedInkLimbMat = createStyledStickmanMaterial(INK_HEX, 'plan_b_jacket', { isInkLimb: true });
  }
  return sharedInkLimbMat;
}

// 4 Distinct varied crowd expressions (focused, neutral, determined, gentle smile — normal eyes, NO blush!)
function getSharedCrowdFaces(): THREE.CanvasTexture[] {
  if (sharedCrowdFaces) return sharedCrowdFaces;
  const variants: Array<'focused' | 'neutral' | 'determined' | 'smile'> = [
    'focused',
    'neutral',
    'determined',
    'smile',
  ];
  sharedCrowdFaces = variants.map((variant) => {
    const c = create2dCanvas(256, 256);
    const ctx = get2dContext(c);
    ctx.clearRect(0, 0, 256, 256);

    // Normal relaxed eyes (not overly wide!)
    const eyeH = variant === 'focused' ? 18 : variant === 'determined' ? 16 : 21;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK_HEX;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(92, 118, 19, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(164, 118, 19, eyeH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = INK_HEX;
    ctx.beginPath();
    ctx.arc(94, 119, 9, 0, Math.PI * 2);
    ctx.arc(166, 119, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(98, 114, 3.5, 0, Math.PI * 2);
    ctx.arc(170, 114, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Varied eyebrows
    ctx.strokeStyle = INK_HEX;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (variant === 'focused' || variant === 'determined') {
      ctx.moveTo(72, 84);
      ctx.lineTo(112, 92);
      ctx.moveTo(184, 84);
      ctx.lineTo(144, 92);
    } else if (variant === 'neutral') {
      ctx.moveTo(74, 88);
      ctx.lineTo(110, 88);
      ctx.moveTo(146, 88);
      ctx.lineTo(182, 88);
    } else {
      ctx.moveTo(72, 86);
      ctx.lineTo(112, 82);
      ctx.moveTo(144, 82);
      ctx.lineTo(184, 86);
    }
    ctx.stroke();

    // Closed calm mouths (never stuck wide open!)
    ctx.lineWidth = 7;
    ctx.beginPath();
    if (variant === 'smile') {
      ctx.arc(128, 152, 22, 0.16 * Math.PI, 0.84 * Math.PI);
    } else if (variant === 'determined') {
      ctx.moveTo(108, 166);
      ctx.quadraticCurveTo(128, 160, 148, 166);
    } else {
      ctx.moveTo(108, 164);
      ctx.lineTo(148, 164);
    }
    ctx.stroke();

    const tex = createCanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.isSharedResource = true;
    return tex;
  });
  return sharedCrowdFaces;
}

function makeBibTexture(numStr: string): THREE.CanvasTexture {
  const c = create2dCanvas(160, 120);
  const ctx = get2dContext(c);
  ctx.fillStyle = '#fcfbfa';
  ctx.fillRect(0, 0, 160, 120);
  ctx.strokeStyle = '#16121e';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 152, 112);
  ctx.fillStyle = '#e63946';
  ctx.fillRect(8, 8, 144, 24);
  ctx.fillStyle = '#16121e';
  ctx.font = '900 58px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(numStr, 80, 76);
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// HELD MINI PROPS BUILDER (AUTHENTIC REFERENCE NASI PADANG WRAPS & OPEN LEAF!)
// ============================================================================
function buildHandPropMesh(
  kind: Exclude<MarathonHeldProp, 'none'>,
  disposables: Array<{ dispose(): void }>,
): THREE.Group {
  const g = new THREE.Group();
  const grad = createToonGradient([110, 200, 255]);
  const outline = getSharedOutlineMat();

  if (kind === 'wrap_closed') {
    // Matches reference: folded white-cream paper w/ red Minang emblem + vertical yellow rubber band!
    const paperMat = new THREE.MeshToonMaterial({
      color: '#ffffff',
      map: getPadangWrapperPaperTexture(),
      gradientMap: grad,
    });
    const bandMat = new THREE.MeshToonMaterial({ color: '#d4a72c', gradientMap: grad });
    const parcelGeo = new THREE.BoxGeometry(0.16, 0.18, 0.13, 2, 2, 2);
    const pos = parcelGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const pinch = y > 0.03 ? 0.74 : 1.04;
      pos.setXYZ(i, x * pinch, y, z * (y > 0.03 ? 0.85 : 1.05));
    }
    parcelGeo.computeVertexNormals();
    const bandGeo = new THREE.TorusGeometry(0.092, 0.0055, 6, 18);
    bandGeo.scale(0.84, 1.08, 1.0);
    bandGeo.rotateY(Math.PI / 2);
    disposables.push(paperMat, bandMat, parcelGeo, bandGeo);

    const parcel = new THREE.Mesh(parcelGeo, paperMat);
    parcel.position.y = 0.085;
    parcel.add(new THREE.Mesh(parcelGeo, outline));
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.set(0.005, 0.085, 0);
    g.add(parcel, band);
  } else if (kind === 'wrap_open') {
    // Matches user reference photo: dark-green banana leaf liner + golden-orange gulai gravy +
    // white gulai-tinted rice + dark-brown rendang chunk + spiced boiled egg + green cucumber slice + cassava leaves + crispy chips!
    const paperUnderMat = new THREE.MeshToonMaterial({
      color: '#f2efe9',
      map: getPadangWrapperPaperTexture(),
      gradientMap: grad,
      side: THREE.DoubleSide,
    });
    const bananaLeafMat = new THREE.MeshStandardMaterial({
      color: '#1e4620',
      roughness: 0.34,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const gulaiSauceMat = new THREE.MeshStandardMaterial({
      color: '#d97706',
      roughness: 0.24,
      metalness: 0.04,
    });
    const riceMat = new THREE.MeshToonMaterial({ color: '#faf6ec', gradientMap: grad });
    const rendangMat = new THREE.MeshStandardMaterial({ color: '#5b3118', roughness: 0.52 });
    const eggMat = new THREE.MeshToonMaterial({ color: '#eab308', gradientMap: grad });
    const cucumberMat = new THREE.MeshToonMaterial({ color: '#bbf7d0', gradientMap: grad });
    const cucumberRimMat = new THREE.MeshToonMaterial({ color: '#22c55e', gradientMap: grad });
    const cassavaMat = new THREE.MeshToonMaterial({ color: '#2d6a32', gradientMap: grad });
    const chipMat = new THREE.MeshToonMaterial({ color: '#d97742', gradientMap: grad });

    const outerGeo = new THREE.CylinderGeometry(0.165, 0.125, 0.018, 8);
    const leafGeo = new THREE.CylinderGeometry(0.148, 0.112, 0.016, 7);
    const sauceGeo = new THREE.CircleGeometry(0.115, 14);
    sauceGeo.rotateX(-Math.PI / 2);
    const riceGeo = new THREE.SphereGeometry(0.082, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
    riceGeo.scale(0.95, 0.78, 1.15);
    const rendangGeo = new THREE.DodecahedronGeometry(0.048, 0);
    rendangGeo.scale(1.25, 0.72, 0.95);
    const eggGeo = new THREE.SphereGeometry(0.036, 10, 8);
    eggGeo.scale(1.18, 0.9, 0.92);
    const cucGeo = new THREE.CylinderGeometry(0.038, 0.038, 0.012, 12);
    const cucRimGeo = new THREE.TorusGeometry(0.038, 0.005, 6, 12);
    cucRimGeo.rotateX(Math.PI / 2);
    const leafBitGeo = new THREE.SphereGeometry(0.034, 8, 6);
    leafBitGeo.scale(1.3, 0.35, 0.9);
    const chipGeo = new THREE.BoxGeometry(0.032, 0.012, 0.052);

    disposables.push(
      paperUnderMat,
      bananaLeafMat,
      gulaiSauceMat,
      riceMat,
      rendangMat,
      eggMat,
      cucumberMat,
      cucumberRimMat,
      cassavaMat,
      chipMat,
      outerGeo,
      leafGeo,
      sauceGeo,
      riceGeo,
      rendangGeo,
      eggGeo,
      cucGeo,
      cucRimGeo,
      leafBitGeo,
      chipGeo,
    );

    const outerPaper = new THREE.Mesh(outerGeo, paperUnderMat);
    outerPaper.add(new THREE.Mesh(outerGeo, outline));

    const bananaLeaf = new THREE.Mesh(leafGeo, bananaLeafMat);
    bananaLeaf.position.y = 0.012;

    const gulai = new THREE.Mesh(sauceGeo, gulaiSauceMat);
    gulai.position.set(-0.015, 0.023, 0.01);

    // White rice mound on right half
    const rice = new THREE.Mesh(riceGeo, riceMat);
    rice.position.set(0.042, 0.022, 0.018);

    // Rich dark-brown rendang slab sitting in gulai gravy on lower-left
    const rendang = new THREE.Mesh(rendangGeo, rendangMat);
    rendang.position.set(-0.042, 0.048, 0.038);
    rendang.rotation.set(0.15, 0.4, -0.1);

    // Golden-orange spiced egg nestled in center
    const egg = new THREE.Mesh(eggGeo, eggMat);
    egg.position.set(0.012, 0.056, -0.028);

    // Sliced green cucumber tucked at top-back
    const cucumber = new THREE.Mesh(cucGeo, cucumberMat);
    cucumber.position.set(-0.028, 0.042, -0.072);
    cucumber.rotation.x = 0.25;
    const cucRim = new THREE.Mesh(cucRimGeo, cucumberRimMat);
    cucumber.add(cucRim);

    // Green cassava leaves + crispy keripik/balado pieces
    const cassava = new THREE.Mesh(leafBitGeo, cassavaMat);
    cassava.position.set(0.018, 0.048, 0.016);
    const chip1 = new THREE.Mesh(chipGeo, chipMat);
    chip1.position.set(0.048, 0.068, -0.056);
    chip1.rotation.set(0.45, 0.3, 0.25);
    const chip2 = new THREE.Mesh(chipGeo, chipMat);
    chip2.position.set(-0.046, 0.058, -0.022);
    chip2.rotation.set(-0.2, 0.7, 0.3);

    g.add(outerPaper, bananaLeaf, gulai, rice, rendang, egg, cucumber, cassava, chip1, chip2);
  } else if (kind === 'megaphone') {
    const bodyMat = new THREE.MeshToonMaterial({ color: '#f4f6fa', gradientMap: grad });
    const trimMat = new THREE.MeshToonMaterial({ color: '#e63946', gradientMap: grad });
    const darkMat = new THREE.MeshToonMaterial({ color: '#262b38', gradientMap: grad });
    const coneGeo = new THREE.ConeGeometry(0.12, 0.26, 14, 1, false);
    coneGeo.rotateX(Math.PI / 2);
    const handleGeo = new THREE.BoxGeometry(0.036, 0.12, 0.042);
    const ringGeo = new THREE.TorusGeometry(0.12, 0.014, 6, 16);
    disposables.push(bodyMat, trimMat, darkMat, coneGeo, handleGeo, ringGeo);
    const cone = new THREE.Mesh(coneGeo, bodyMat);
    cone.position.z = 0.14;
    cone.add(new THREE.Mesh(coneGeo, outline));
    const rim = new THREE.Mesh(ringGeo, trimMat);
    rim.position.z = 0.27;
    const handle = new THREE.Mesh(handleGeo, darkMat);
    handle.position.set(0, -0.06, 0.04);
    handle.rotation.x = 0.25;
    g.add(cone, rim, handle);
  } else if (kind === 'broom') {
    const woodMat = new THREE.MeshToonMaterial({ color: '#c49052', gradientMap: grad });
    const bristleMat = new THREE.MeshToonMaterial({ color: '#d8b468', gradientMap: grad });
    const poleGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.18, 8);
    const headGeo = new THREE.ConeGeometry(0.13, 0.22, 8);
    headGeo.scale(1.3, 1, 0.35);
    disposables.push(woodMat, bristleMat, poleGeo, headGeo);
    const pole = new THREE.Mesh(poleGeo, woodMat);
    pole.position.y = -0.15;
    const bristles = new THREE.Mesh(headGeo, bristleMat);
    bristles.position.y = -0.78;
    bristles.add(new THREE.Mesh(headGeo, outline));
    g.add(pole, bristles);
  } else if (kind === 'flashlight') {
    const bodyMat = new THREE.MeshToonMaterial({ color: '#1f2937', gradientMap: grad });
    const coneMat = new THREE.MeshBasicMaterial({
      color: '#fff6c2',
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const tubeGeo = new THREE.CylinderGeometry(0.022, 0.028, 0.18, 10);
    tubeGeo.rotateX(Math.PI / 2);
    const beamGeo = new THREE.ConeGeometry(0.45, 2.2, 12, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    disposables.push(bodyMat, coneMat, tubeGeo, beamGeo);
    const tube = new THREE.Mesh(tubeGeo, bodyMat);
    tube.position.z = 0.08;
    const beam = new THREE.Mesh(beamGeo, coneMat);
    beam.position.z = 1.25;
    g.add(tube, beam);
  } else if (kind === 'flag') {
    const poleMat = new THREE.MeshToonMaterial({ color: '#e2e8f0', gradientMap: grad });
    const flagMat = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: grad, side: THREE.DoubleSide });
    const poleGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.42, 6);
    const clothGeo = new THREE.PlaneGeometry(0.24, 0.15);
    disposables.push(poleMat, flagMat, poleGeo, clothGeo);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 0.18;
    const cloth = new THREE.Mesh(clothGeo, flagMat);
    cloth.position.set(0.12, 0.31, 0);
    g.add(pole, cloth);
  } else if (kind === 'phone') {
    const bodyMat = new THREE.MeshToonMaterial({ color: '#18181b', gradientMap: grad });
    const screenMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc' });
    const geo = new THREE.BoxGeometry(0.068, 0.125, 0.012);
    const scrGeo = new THREE.PlaneGeometry(0.056, 0.105);
    disposables.push(bodyMat, screenMat, geo, scrGeo);
    const body = new THREE.Mesh(geo, bodyMat);
    body.position.y = 0.04;
    const scr = new THREE.Mesh(scrGeo, screenMat);
    scr.position.set(0, 0.04, 0.007);
    g.add(body, scr);
  } else if (kind === 'water_bottle') {
    const mat = new THREE.MeshToonMaterial({ color: '#93c5fd', gradientMap: grad });
    const capMat = new THREE.MeshToonMaterial({ color: '#1d4ed8', gradientMap: grad });
    const geo = new THREE.CylinderGeometry(0.032, 0.034, 0.17, 10);
    const capGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.028, 8);
    disposables.push(mat, capMat, geo, capGeo);
    const b = new THREE.Mesh(geo, mat);
    b.position.y = 0.04;
    const c = new THREE.Mesh(capGeo, capMat);
    c.position.y = 0.135;
    g.add(b, c);
  } else if (kind === 'medal_basket') {
    const basketMat = new THREE.MeshToonMaterial({ color: '#a16207', gradientMap: grad, side: THREE.DoubleSide });
    const geo = new THREE.CylinderGeometry(0.18, 0.13, 0.14, 12, 1, true);
    const botGeo = new THREE.CircleGeometry(0.13, 12);
    botGeo.rotateX(-Math.PI / 2);
    disposables.push(basketMat, geo, botGeo);
    const wall = new THREE.Mesh(geo, basketMat);
    wall.add(new THREE.Mesh(geo, outline));
    const bot = new THREE.Mesh(botGeo, basketMat);
    bot.position.y = -0.07;
    g.add(wall, bot);
  } else if (kind === 'first_aid_bag') {
    const bagMat = new THREE.MeshToonMaterial({ color: '#dc2626', gradientMap: grad });
    const crossMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const boxGeo = new THREE.BoxGeometry(0.24, 0.18, 0.11);
    const c1Geo = new THREE.BoxGeometry(0.08, 0.026, 0.01);
    const c2Geo = new THREE.BoxGeometry(0.026, 0.08, 0.01);
    disposables.push(bagMat, crossMat, boxGeo, c1Geo, c2Geo);
    const bag = new THREE.Mesh(boxGeo, bagMat);
    bag.position.y = -0.09;
    bag.add(new THREE.Mesh(boxGeo, outline));
    const h = new THREE.Mesh(c1Geo, crossMat);
    h.position.set(0, -0.09, 0.058);
    const v = new THREE.Mesh(c2Geo, crossMat);
    v.position.set(0, -0.09, 0.058);
    g.add(bag, h, v);
  } else if (kind === 'chalk_marker') {
    const mat = new THREE.MeshToonMaterial({ color: '#f8fafc', gradientMap: grad });
    const geo = new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8);
    geo.rotateX(Math.PI / 2);
    disposables.push(mat, geo);
    const chalk = new THREE.Mesh(geo, mat);
    chalk.position.z = 0.04;
    g.add(chalk);
  }
  return g;
}

// ============================================================================
// MARATHON B2 JACKET STICKMAN RIG (BALD, BOUNCY RAGDOLL RUN, ZERO CLIPPING!)
// ============================================================================
const _hoseP0 = new THREE.Vector3();
const _hoseP1 = new THREE.Vector3();
const _hoseP2 = new THREE.Vector3();
const _footLWorld = new THREE.Vector3();
const _footRWorld = new THREE.Vector3();

function updateHoseFromJoints(
  hose: RubberHoseLimbMesh,
  localRoot: THREE.Object3D,
  j0: THREE.Object3D,
  j1: THREE.Object3D,
  j2: THREE.Object3D,
  radMul = 1.0,
): void {
  j0.getWorldPosition(_hoseP0);
  j1.getWorldPosition(_hoseP1);
  j2.getWorldPosition(_hoseP2);
  localRoot.worldToLocal(_hoseP0);
  localRoot.worldToLocal(_hoseP1);
  localRoot.worldToLocal(_hoseP2);
  hose.updateCurve(
    _hoseP0.x,
    _hoseP0.y,
    _hoseP0.z,
    _hoseP1.x,
    _hoseP1.y,
    _hoseP1.z,
    _hoseP2.x,
    _hoseP2.y,
    _hoseP2.z,
    radMul,
  );
}

export class MarathonB2Rig {
  public readonly group: THREE.Group;
  public readonly spec: MarathonCharacterSpec;

  public readonly bodyScaleRoot: THREE.Group;
  public readonly pelvisPivot: THREE.Group;
  public readonly spinePivot: THREE.Group;
  public readonly neckPivot: THREE.Group;
  public readonly headGroup: THREE.Group;
  public readonly lShoulderPivot: THREE.Group;
  public readonly lElbowPivot: THREE.Group;
  public readonly lHandAnchor: THREE.Group;
  public readonly rShoulderPivot: THREE.Group;
  public readonly rElbowPivot: THREE.Group;
  public readonly rHandAnchor: THREE.Group;
  public readonly lHipPivot: THREE.Group;
  public readonly lKneePivot: THREE.Group;
  public readonly rHipPivot: THREE.Group;
  public readonly rKneePivot: THREE.Group;
  public readonly watchGroup?: THREE.Group;

  private readonly lArmHose?: RubberHoseLimbMesh;
  private readonly rArmHose?: RubberHoseLimbMesh;
  private readonly lLegHose?: RubberHoseLimbMesh;
  private readonly rLegHose?: RubberHoseLimbMesh;
  private readonly rigidLimbMeshes: THREE.Mesh[] = [];

  private readonly face3D?: Expressive3DFaceRig;
  private readonly simpleFaceMesh?: THREE.Mesh;
  private readonly emotes3D?: ComicEmotes3DRig;

  private readonly lMitten?: ArticulatedMittenParts;
  private readonly rMitten?: ArticulatedMittenParts;
  private readonly lSneaker: ChunkySneakerParts;
  private readonly rSneaker: ChunkySneakerParts;

  private readonly headbandMesh?: THREE.Mesh;
  private readonly sweatGroup?: THREE.Group;
  private readonly stainGroup?: THREE.Group;
  private readonly medalGroup?: THREE.Group;
  private readonly watchCanvas?: HTMLCanvasElement | OffscreenCanvas;
  private readonly watchTex?: THREE.CanvasTexture;
  private lastWatchText = '';

  private readonly rightProps = new Map<MarathonHeldProp, THREE.Group>();
  private readonly leftProps = new Map<MarathonHeldProp, THREE.Group>();
  private currentRightProp: MarathonHeldProp = 'none';
  private currentLeftProp: MarathonHeldProp = 'none';

  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly seed: number;
  private readonly baseHeightScale: number;

  constructor(spec: MarathonCharacterSpec) {
    this.spec = spec;
    this.seed = spec.seed ?? 1;
    this.baseHeightScale = spec.heightScale ?? 1.0;
    this.group = new THREE.Group();
    this.bodyScaleRoot = new THREE.Group();
    this.bodyScaleRoot.scale.setScalar(this.baseHeightScale);
    this.group.add(this.bodyScaleRoot);

    const geos = getSharedB2Geos();
    const outlineMat = getSharedOutlineMat();
    const inkLimbMat = getSharedInkLimbMat();
    const isLite = Boolean(spec.lightweight);

    const skinMat = createStyledStickmanMaterial(spec.skinColor ?? '#f6d6b8', 'plan_b_jacket', {
      rimColor: spec.accentColor,
    });
    const jacketMat = createStyledStickmanMaterial(spec.jacketColor, 'plan_b_jacket', {
      rimColor: spec.accentColor,
    });
    const accentMat = createStyledStickmanMaterial(spec.accentColor, 'plan_b_jacket', {
      rimColor: '#ffffff',
    });
    const pantsMat = createStyledStickmanMaterial(spec.pantsColor, 'plan_b_jacket', {
      rimColor: spec.accentColor,
    });
    this.disposables.push(skinMat, jacketMat, accentMat, pantsMat);

    // Pelvis
    this.pelvisPivot = new THREE.Group();
    this.pelvisPivot.position.set(0, B2_METRICS.pelvisY, 0);
    this.bodyScaleRoot.add(this.pelvisPivot);

    const pelvisMesh = new THREE.Mesh(geos.pelvis, pantsMat);
    pelvisMesh.castShadow = !isLite;
    pelvisMesh.receiveShadow = true;
    pelvisMesh.add(new THREE.Mesh(geos.pelvis, outlineMat));
    this.pelvisPivot.add(pelvisMesh);

    // Spine + B2 Cropped Jacket Torso
    this.spinePivot = new THREE.Group();
    this.spinePivot.position.set(0, 0.035, 0);
    this.pelvisPivot.add(this.spinePivot);

    const torsoGroup = new THREE.Group();
    const jacketMesh = new THREE.Mesh(geos.jacket, jacketMat);
    jacketMesh.castShadow = !isLite;
    jacketMesh.receiveShadow = true;
    jacketMesh.add(new THREE.Mesh(geos.jacket, outlineMat));
    torsoGroup.add(jacketMesh);

    const hemMesh = new THREE.Mesh(geos.hem, accentMat);
    hemMesh.position.y = 0.052;
    const collarMesh = new THREE.Mesh(geos.collar, accentMat);
    collarMesh.position.y = 0.41;
    collarMesh.add(new THREE.Mesh(geos.collar, outlineMat));
    const zipMesh = new THREE.Mesh(geos.zip, accentMat);
    zipMesh.position.set(0, 0.22, 0.132);
    torsoGroup.add(hemMesh, collarMesh, zipMesh);

    if (spec.role === 'official' || spec.role === 'cleaner') {
      const reflMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
      this.disposables.push(reflMat);
      const stripe = new THREE.Mesh(geos.vestStripe, reflMat);
      stripe.position.y = 0.15;
      torsoGroup.add(stripe);
    }

    if (spec.role === 'medic') {
      const redMat = new THREE.MeshBasicMaterial({ color: '#dc2626' });
      const cH = new THREE.BoxGeometry(0.11, 0.034, 0.014);
      const cV = new THREE.BoxGeometry(0.034, 0.11, 0.014);
      this.disposables.push(redMat, cH, cV);
      const mH = new THREE.Mesh(cH, redMat);
      const mV = new THREE.Mesh(cV, redMat);
      mH.position.set(0, 0.24, 0.145);
      mV.position.set(0, 0.24, 0.145);
      torsoGroup.add(mH, mV);
    }

    if (spec.bibNumber) {
      const bibTex = makeBibTexture(spec.bibNumber);
      const bibMat = new THREE.MeshBasicMaterial({ map: bibTex });
      this.disposables.push(bibTex, bibMat);
      const bib = new THREE.Mesh(geos.bibPlane, bibMat);
      bib.position.set(0, 0.23, 0.146);
      torsoGroup.add(bib);
    }

    if (spec.role === 'protagonist') {
      const sweatMat = new THREE.MeshBasicMaterial({
        color: '#b8860b',
        transparent: true,
        opacity: 0.42,
      });
      const sweatGeo = new THREE.CircleGeometry(0.048, 10);
      this.disposables.push(sweatMat, sweatGeo);
      const sg = new THREE.Group();
      const s1 = new THREE.Mesh(sweatGeo, sweatMat);
      s1.position.set(0.09, 0.28, 0.142);
      const s2 = new THREE.Mesh(sweatGeo, sweatMat);
      s2.position.set(-0.085, 0.24, 0.142);
      s2.scale.setScalar(0.8);
      sg.add(s1, s2);
      sg.visible = false;
      torsoGroup.add(sg);
      this.sweatGroup = sg;

      const sambalRedMat = new THREE.MeshBasicMaterial({ color: '#b91c1c' });
      const sambalGreenMat = new THREE.MeshBasicMaterial({ color: '#3f7d20' });
      const oilMat = new THREE.MeshBasicMaterial({ color: '#92400e', transparent: true, opacity: 0.7 });
      const blobGeo = new THREE.CircleGeometry(0.036, 9);
      this.disposables.push(sambalRedMat, sambalGreenMat, oilMat, blobGeo);
      const stg = new THREE.Group();
      const st1 = new THREE.Mesh(blobGeo, sambalRedMat);
      st1.position.set(0.055, 0.14, 0.152);
      st1.scale.set(1.2, 0.85, 1);
      const st2 = new THREE.Mesh(blobGeo, sambalGreenMat);
      st2.position.set(-0.068, 0.18, 0.151);
      st2.scale.set(0.8, 1.1, 1);
      const st3 = new THREE.Mesh(blobGeo, oilMat);
      st3.position.set(0.015, 0.1, 0.154);
      st3.scale.set(1.4, 0.7, 1);
      stg.add(st1, st2, st3);
      stg.visible = false;
      torsoGroup.add(stg);
      this.stainGroup = stg;
    }

    if (spec.hasMedal || spec.role === 'runner') {
      const goldMat = new THREE.MeshStandardMaterial({
        color: '#f5b800',
        metalness: 0.72,
        roughness: 0.24,
      });
      const ribMat = new THREE.MeshToonMaterial({ color: '#dc2626' });
      this.disposables.push(goldMat, ribMat);
      const mg = new THREE.Group();
      const rib = new THREE.Mesh(geos.medalRibbon, ribMat);
      rib.position.set(0, 0.4, 0.02);
      const disc = new THREE.Mesh(geos.medalDisc, goldMat);
      disc.position.set(0, 0.27, 0.156);
      mg.add(rib, disc);
      mg.visible = Boolean(spec.hasMedal);
      torsoGroup.add(mg);
      this.medalGroup = mg;
    }

    this.spinePivot.add(torsoGroup);

    // Neck + Clean Bald Oval Head (NO hair tufts!)
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, B2_METRICS.neckY, 0);
    this.spinePivot.add(this.neckPivot);

    const neckMesh = new THREE.Mesh(geos.neck, skinMat);
    neckMesh.position.y = 0.056;
    neckMesh.add(new THREE.Mesh(geos.neck, outlineMat));
    this.neckPivot.add(neckMesh);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.265, 0);
    this.neckPivot.add(this.headGroup);

    const headMesh = new THREE.Mesh(geos.head, skinMat);
    headMesh.castShadow = !isLite;
    headMesh.receiveShadow = true;
    headMesh.add(new THREE.Mesh(geos.head, outlineMat));
    this.headGroup.add(headMesh);

    // Headband positioned cleanly HIGH on forehead (y=0.145) — zero overlap with brows/eyes!
    if (spec.hasHeadband) {
      const hbMat = createStyledStickmanMaterial(spec.headbandColor ?? '#f8fafc', 'plan_b_jacket');
      this.disposables.push(hbMat);
      const hb = new THREE.Mesh(geos.headband, hbMat);
      hb.position.set(0, 0.146, -0.004);
      hb.add(new THREE.Mesh(geos.headband, outlineMat));
      this.headGroup.add(hb);
      this.headbandMesh = hb;
    }

    // Cap positioned cleanly HIGH on crown (y=0.142) with lifted visor — zero overlap with eyes/brows!
    if (spec.hasCap) {
      const capMat = createStyledStickmanMaterial(spec.capColor ?? '#ffffff', 'plan_b_jacket');
      this.disposables.push(capMat);
      const dome = new THREE.Mesh(geos.capDome, capMat);
      dome.position.set(0, 0.125, -0.015);
      dome.add(new THREE.Mesh(geos.capDome, outlineMat));
      const brim = new THREE.Mesh(geos.capBrim, capMat);
      brim.position.set(0, 0.158, 0.118);
      brim.rotation.x = -0.1; // tilted slightly up so face & brows stay 100% visible!
      brim.add(new THREE.Mesh(geos.capBrim, outlineMat));
      this.headGroup.add(dome, brim);
    }

    // Face: Full 3D Expressive Face (normal eyes, no blush!) vs Varied Crowd Face
    if (!isLite) {
      this.face3D = new Expressive3DFaceRig(HEAD_RX, HEAD_RY, HEAD_RZ, 0.006);
      this.headGroup.add(this.face3D.group);
      this.emotes3D = new ComicEmotes3DRig(HEAD_RY + 0.14);
      this.headGroup.add(this.emotes3D.group);
    } else {
      const faces = getSharedCrowdFaces();
      const facePlaneGeo = new THREE.PlaneGeometry(0.28, 0.28);
      const faceMat = new THREE.MeshBasicMaterial({
        map: faces[this.seed % faces.length],
        transparent: true,
        depthWrite: false,
      });
      this.disposables.push(facePlaneGeo, faceMat);
      const fm = new THREE.Mesh(facePlaneGeo, faceMat);
      fm.position.set(0, 0.0, HEAD_RZ + 0.012);
      this.headGroup.add(fm);
      this.simpleFaceMesh = fm;
    }

    // Dynamic outer-edge shoulder binding
    const shX = B2_METRICS.shoulderOuterHalfX + 0.025 + 0.01;
    const shY = B2_METRICS.shoulderY;
    const armLen = B2_METRICS.armSegLen;
    const legLen = B2_METRICS.legSegLen;
    const hipX = B2_METRICS.hipX;

    this.lShoulderPivot = new THREE.Group();
    this.lShoulderPivot.position.set(-shX, shY, 0);
    this.spinePivot.add(this.lShoulderPivot);
    this.lElbowPivot = new THREE.Group();
    this.lElbowPivot.position.set(0, -armLen, 0);
    this.lShoulderPivot.add(this.lElbowPivot);
    this.lHandAnchor = new THREE.Group();
    this.lHandAnchor.position.set(0, -armLen, 0);
    this.lElbowPivot.add(this.lHandAnchor);

    this.rShoulderPivot = new THREE.Group();
    this.rShoulderPivot.position.set(shX, shY, 0);
    this.spinePivot.add(this.rShoulderPivot);
    this.rElbowPivot = new THREE.Group();
    this.rElbowPivot.position.set(0, -armLen, 0);
    this.rShoulderPivot.add(this.rElbowPivot);
    this.rHandAnchor = new THREE.Group();
    this.rHandAnchor.position.set(0, -armLen, 0);
    this.rElbowPivot.add(this.rHandAnchor);

    // Wristwatch P5 on left wrist (larger crisp dial oriented cleanly toward front in show_watch!)
    if (spec.hasWatch) {
      const strapMat = new THREE.MeshToonMaterial({ color: '#18181b' });
      const bezelMat = new THREE.MeshToonMaterial({ color: '#334155' });
      const strapGeo = new THREE.TorusGeometry(0.04, 0.013, 6, 14);
      strapGeo.rotateX(Math.PI / 2);
      const bezelGeo = new THREE.BoxGeometry(0.088, 0.098, 0.028);
      const scrGeo = new THREE.PlaneGeometry(0.074, 0.082);
      const watchCanvas = create2dCanvas(180, 180);
      const watchTex = createCanvasTexture(watchCanvas);
      watchTex.colorSpace = THREE.SRGBColorSpace;
      const watchScreenMat = new THREE.MeshBasicMaterial({ map: watchTex });
      this.disposables.push(strapMat, bezelMat, strapGeo, bezelGeo, scrGeo, watchTex, watchScreenMat);

      const watchGroup = new THREE.Group();
      watchGroup.position.set(0, 0.048, 0);
      const strap = new THREE.Mesh(strapGeo, strapMat);
      // Dial faces +Z of hand anchor so when forearm raises horizontally, watch dial faces camera!
      const bezel = new THREE.Mesh(bezelGeo, bezelMat);
      bezel.position.set(0, 0, 0.036);
      const scr = new THREE.Mesh(scrGeo, watchScreenMat);
      scr.position.set(0, 0, 0.052);
      watchGroup.add(strap, bezel, scr);
      this.lHandAnchor.add(watchGroup);
      this.watchGroup = watchGroup;
      this.watchCanvas = watchCanvas;
      this.watchTex = watchTex;
      this.setWatchDisplay('00:00', '#22ff66');
    }

    // Legs
    this.lHipPivot = new THREE.Group();
    this.lHipPivot.position.set(-hipX, -0.02, 0);
    this.pelvisPivot.add(this.lHipPivot);
    this.lKneePivot = new THREE.Group();
    this.lKneePivot.position.set(0, -legLen, 0);
    this.lHipPivot.add(this.lKneePivot);

    this.rHipPivot = new THREE.Group();
    this.rHipPivot.position.set(hipX, -0.02, 0);
    this.pelvisPivot.add(this.rHipPivot);
    this.rKneePivot = new THREE.Group();
    this.rKneePivot.position.set(0, -legLen, 0);
    this.rHipPivot.add(this.rKneePivot);

    if (!isLite) {
      this.lArmHose = new RubberHoseLimbMesh(inkLimbMat, 0.023, 8, 8);
      this.rArmHose = new RubberHoseLimbMesh(inkLimbMat, 0.023, 8, 8);
      this.lLegHose = new RubberHoseLimbMesh(inkLimbMat, 0.026, 8, 8);
      this.rLegHose = new RubberHoseLimbMesh(inkLimbMat, 0.026, 8, 8);
      this.bodyScaleRoot.add(
        this.lArmHose.mesh,
        this.rArmHose.mesh,
        this.lLegHose.mesh,
        this.rLegHose.mesh,
      );
      const skinHex = spec.skinColor ?? '#f6d6b8';
      this.lMitten = buildArticulatedMitten(skinHex, spec.accentColor, -1, 'plan_b_jacket', 0.006);
      this.rMitten = buildArticulatedMitten(skinHex, spec.accentColor, 1, 'plan_b_jacket', 0.006);
      this.disposables.push(...this.lMitten.disposables, ...this.rMitten.disposables);
      this.lHandAnchor.add(this.lMitten.group);
      this.rHandAnchor.add(this.rMitten.group);
    } else {
      const addSeg = (parent: THREE.Group, len: number) => {
        const m = new THREE.Mesh(geos.limb, inkLimbMat);
        m.position.y = -len * 0.5;
        m.scale.set(0.95, len / 0.25, 0.95);
        parent.add(m);
        this.rigidLimbMeshes.push(m);
      };
      addSeg(this.lShoulderPivot, armLen);
      addSeg(this.lElbowPivot, armLen);
      addSeg(this.rShoulderPivot, armLen);
      addSeg(this.rElbowPivot, armLen);
      addSeg(this.lHipPivot, legLen);
      addSeg(this.lKneePivot, legLen);
      addSeg(this.rHipPivot, legLen);
      addSeg(this.rKneePivot, legLen);

      const lHand = new THREE.Mesh(geos.handSphere, skinMat);
      const rHand = new THREE.Mesh(geos.handSphere, skinMat);
      this.lHandAnchor.add(lHand);
      this.rHandAnchor.add(rHand);
    }

    const sneakerCol = spec.sneakerColor ?? spec.accentColor;
    this.lSneaker = buildChunkySneaker(sneakerCol, 'plan_b_jacket', 0.006);
    this.rSneaker = buildChunkySneaker(sneakerCol, 'plan_b_jacket', 0.006);
    this.disposables.push(...this.lSneaker.disposables, ...this.rSneaker.disposables);
    this.lSneaker.group.position.set(0, -legLen, 0.02);
    this.rSneaker.group.position.set(0, -legLen, 0.02);
    this.lKneePivot.add(this.lSneaker.group);
    this.rKneePivot.add(this.rSneaker.group);
  }

  public setWatchDisplay(text: string, colorHex = '#22ff66'): void {
    if (!this.watchCanvas || !this.watchTex || this.lastWatchText === `${text}:${colorHex}`) return;
    this.lastWatchText = `${text}:${colorHex}`;
    const ctx = get2dContext(this.watchCanvas);
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, 180, 180);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, 168, 168);
    ctx.fillStyle = colorHex;
    ctx.font = '900 54px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 90, 92);
    this.watchTex.needsUpdate = true;
  }

  public setWearState(state: 'clean' | 'sweaty' | 'sambal'): void {
    if (this.sweatGroup) {
      this.sweatGroup.visible = state === 'sweaty' || state === 'sambal';
    }
    if (this.stainGroup) {
      this.stainGroup.visible = state === 'sambal';
    }
    if (this.headbandMesh) {
      this.headbandMesh.rotation.z = state === 'sambal' ? 0.14 : 0;
    }
  }

  public setMedalVisible(vis: boolean): void {
    if (this.medalGroup) this.medalGroup.visible = vis;
  }

  public setHeldProps(right: MarathonHeldProp, left: MarathonHeldProp = 'none'): void {
    if (right !== this.currentRightProp) {
      const prev = this.rightProps.get(this.currentRightProp);
      if (prev) prev.visible = false;
      this.currentRightProp = right;
      if (right !== 'none') {
        let mesh = this.rightProps.get(right);
        if (!mesh) {
          mesh = buildHandPropMesh(right, this.disposables);
          this.rHandAnchor.add(mesh);
          this.rightProps.set(right, mesh);
        }
        mesh.visible = true;
      }
    }
    if (left !== this.currentLeftProp) {
      const prev = this.leftProps.get(this.currentLeftProp);
      if (prev) prev.visible = false;
      this.currentLeftProp = left;
      if (left !== 'none') {
        let mesh = this.leftProps.get(left);
        if (!mesh) {
          mesh = buildHandPropMesh(left, this.disposables);
          this.lHandAnchor.add(mesh);
          this.leftProps.set(left, mesh);
        }
        mesh.visible = true;
      }
    }
  }

  public applyPose(
    pose: MarathonPoseName,
    rawTime: number,
    opts?: {
      expression?: string;
      isTalking?: boolean;
      speed?: number;
      phaseOffset?: number;
      style?: StickmanStyleConfig;
      ragdollEnabled?: boolean;
      ragdollStrength?: number;
    },
  ): void {
    const stepFps =
      opts?.style?.steppedAnimation !== false ? (opts?.style?.steppedFps ?? 12) : 60;
    const t =
      stepFps < 55
        ? Math.floor((rawTime + (opts?.phaseOffset ?? 0)) * stepFps) / stepFps
        : rawTime + (opts?.phaseOffset ?? 0);

    const speed = opts?.speed ?? 1.0;

    // Subtle organic breathing on every character (chest rises/falls gently!)
    const breathPhase = rawTime * 2.9 + this.seed * 1.13;
    const breathWave = Math.sin(breathPhase);

    this.bodyScaleRoot.scale.set(this.baseHeightScale, this.baseHeightScale, this.baseHeightScale);
    this.pelvisPivot.position.set(0, B2_METRICS.pelvisY, 0);
    this.pelvisPivot.rotation.set(0, 0, 0);
    this.spinePivot.rotation.set(0, 0, 0);
    this.spinePivot.scale.set(1 - breathWave * 0.012, 1 + breathWave * 0.022, 1 + breathWave * 0.014);
    this.neckPivot.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);
    this.lHandAnchor.rotation.set(0, 0, 0);
    this.rHandAnchor.rotation.set(0, 0, 0);

    const shX = B2_METRICS.shoulderOuterHalfX + 0.025 + 0.01;
    const shY = B2_METRICS.shoulderY;
    this.lShoulderPivot.position.set(-shX, shY, 0);
    this.rShoulderPivot.position.set(shX, shY, 0);
    this.lHandAnchor.position.set(0, -B2_METRICS.armSegLen, 0);
    this.rHandAnchor.position.set(0, -B2_METRICS.armSegLen, 0);

    let lShX = 0.06;
    let lShY = 0;
    let lShZ = -0.14 - breathWave * 0.025;
    let lElbX = -0.16;
    let rShX = 0.06;
    let rShY = 0;
    let rShZ = 0.14 + breathWave * 0.025;
    let rElbX = -0.16;
    let lHipX = 0;
    let lKneeX = 0.04;
    let rHipX = 0;
    let rKneeX = 0.04;
    let spineX = 0.03 + breathWave * 0.015;
    let spineY = 0;
    let spineZ = 0;
    let headX = -breathWave * 0.018;
    let headY = 0;
    let headZ = 0;
    let pelY = B2_METRICS.pelvisY;
    let mouthOpenAmount = 0; // Closed natural mouth by default!

    switch (pose) {
      case 'run': {
        // Bouncy comedy RAGDOLL running animation! Loose bouncy torso, floppy lagging head & elbows, springy squash & stretch!
        const cyc = t * 10.2 * speed;
        const s = Math.sin(cyc);
        const c = Math.cos(cyc);
        const bounce = Math.abs(Math.sin(cyc));
        const lag = Math.sin(cyc - 0.65);

        pelY = B2_METRICS.pelvisY + bounce * 0.125;
        // Springy rubber squash & stretch on every footfall!
        const stretchY = 1 + (bounce - 0.45) * 0.095;
        const squashXZ = 1 / Math.sqrt(stretchY);
        this.bodyScaleRoot.scale.set(
          this.baseHeightScale * squashXZ,
          this.baseHeightScale * stretchY,
          this.baseHeightScale * squashXZ,
        );

        spineX = 0.24 + Math.cos(cyc * 2) * 0.09;
        spineY = -s * 0.26;
        spineZ = lag * 0.18; // floppy lateral ragdoll sway!
        // Lagging bouncy head wobble
        headX = -0.1 + Math.sin(cyc * 2 - 0.8) * 0.14;
        headZ = -lag * 0.22;
        headY = s * 0.1;

        lHipX = s * 1.05;
        lKneeX = Math.max(0.06, -c * 1.38);
        rHipX = -s * 1.05;
        rKneeX = Math.max(0.06, c * 1.38);

        // Loose flailing ragdoll arms with springy elbow whip
        lShX = -s * 1.08 + lag * 0.18;
        lShZ = -0.26 - Math.abs(lag) * 0.22;
        lElbX = -1.15 - Math.abs(c) * 0.48;
        rShX = s * 1.08 - lag * 0.18;
        rShZ = 0.26 + Math.abs(lag) * 0.22;
        rElbX = -1.15 - Math.abs(c) * 0.48;
        break;
      }
      case 'brake_hard': {
        const wobble = Math.sin(t * 20) * 0.04;
        pelY = B2_METRICS.pelvisY - 0.08;
        spineX = -0.22 + wobble;
        lHipX = -0.62;
        lKneeX = 0.28;
        rHipX = 0.34;
        rKneeX = 0.58;
        lShX = -0.48;
        lShZ = -0.64;
        lElbX = -0.42;
        rShX = -0.48;
        rShZ = 0.64;
        rElbX = -0.42;
        headX = 0.14;
        break;
      }
      case 'high_knees': {
        const cyc = t * 11.5;
        const s = Math.sin(cyc);
        pelY = B2_METRICS.pelvisY + Math.abs(s) * 0.1;
        spineX = 0.08;
        spineZ = s * 0.08;
        headZ = -s * 0.08;
        lHipX = s > 0 ? -1.18 * s : 0.12;
        lKneeX = s > 0 ? 1.38 * s : 0.1;
        rHipX = s < 0 ? 1.18 * s : 0.12;
        rKneeX = s < 0 ? -1.38 * s : 0.1;
        lShX = -0.65 - s * 0.48;
        lShZ = -0.24;
        lElbX = -1.35;
        rShX = -0.65 + s * 0.48;
        rShZ = 0.24;
        rElbX = -1.35;
        break;
      }
      case 'warmup_bounce': {
        const b = Math.abs(Math.sin(t * 7.2));
        pelY = B2_METRICS.pelvisY - 0.03 + b * 0.06;
        lHipX = -0.15 * (1 - b);
        lKneeX = 0.3 * (1 - b);
        rHipX = -0.15 * (1 - b);
        rKneeX = 0.3 * (1 - b);
        lShX = -0.35;
        lShZ = -0.28;
        lElbX = -1.1;
        rShX = -0.35;
        rShZ = 0.28;
        rElbX = -1.1;
        break;
      }
      case 'pant_hips': {
        const breath = Math.sin(t * 7.8);
        pelY = B2_METRICS.pelvisY - 0.03 + breath * 0.015;
        spineX = 0.24 + breath * 0.045;
        lHipX = -0.12;
        lKneeX = 0.24;
        rHipX = -0.12;
        rKneeX = 0.24;
        lShX = 0.12;
        lShZ = -0.5;
        lElbX = -0.88;
        rShX = 0.12;
        rShZ = 0.5;
        rElbX = -0.88;
        headX = -0.08 + breath * 0.04;
        mouthOpenAmount = Math.max(0, breath * 0.48); // opens gently on exhale only!
        break;
      }
      case 'eat_nasi_padang': {
        const scoop = 0.5 + 0.5 * Math.sin(t * 6.5);
        const chew = 0.5 + 0.5 * Math.sin(t * 14);
        pelY = B2_METRICS.pelvisY - 0.02;
        spineX = 0.1;
        // Left hand holds open banana-leaf Nasi Padang cleanly at chest height
        lShX = -0.78;
        lShZ = -0.16;
        lElbX = -0.96;
        // Right hand scoops toward mouth without clipping face
        rShX = -0.74 - scoop * 0.54;
        rShZ = 0.18;
        rElbX = -1.16 - scoop * 0.32;
        headX = 0.06 + (chew - 0.5) * 0.08;
        mouthOpenAmount = scoop > 0.65 ? 0.62 : chew * 0.28; // natural rhythmic chewing!
        break;
      }
      case 'show_watch': {
        // Dedicated hero wrist-check pose: extends left wristwatch cleanly forward-center facing camera!
        pelY = B2_METRICS.pelvisY;
        spineX = 0.04;
        headX = 0.16;
        headY = 0.04;
        lShX = -1.05;
        lShY = 0.38;
        lShZ = 0.06;
        lElbX = -0.55;
        rShX = 0.08;
        rShZ = 0.2;
        rElbX = -0.25;
        break;
      }
      case 'wipe_mouth': {
        const wipe = Math.sin(t * 11) * 0.18;
        lShX = 0.08;
        lShZ = -0.18;
        lElbX = -0.3;
        rShX = -1.25;
        rShZ = 0.26 + wipe;
        rElbX = -1.25;
        headY = -wipe * 0.4;
        break;
      }
      case 'thumbs_up': {
        const bounce = Math.sin(t * 7) * 0.03;
        pelY = B2_METRICS.pelvisY + bounce;
        spineX = -0.05;
        rShX = -1.05;
        rShZ = 0.35;
        rElbX = -0.85;
        lShX = 0.12;
        lShZ = -0.22;
        lElbX = -0.45;
        headZ = -0.08;
        break;
      }
      case 'trudge_tired': {
        const cyc = t * 3.6 * speed;
        const s = Math.sin(cyc);
        pelY = B2_METRICS.pelvisY - 0.04 + Math.abs(Math.cos(cyc)) * 0.028;
        spineX = 0.26;
        spineZ = s * 0.08;
        lHipX = s * 0.42;
        lKneeX = Math.max(0.08, -Math.cos(cyc) * 0.42);
        rHipX = -s * 0.42;
        rKneeX = Math.max(0.08, Math.cos(cyc) * 0.42);
        lShX = -s * 0.25 + 0.18;
        lShZ = -0.16;
        lElbX = -0.24;
        rShX = s * 0.25 + 0.18;
        rShZ = 0.16;
        rElbX = -0.24;
        headX = 0.2;
        break;
      }
      case 'hold_seven_fingers': {
        const nod = Math.sin(t * 4.5) * 0.05;
        lShX = -1.28;
        lShZ = -0.34;
        lElbX = -0.78;
        rShX = -1.36;
        rShZ = 0.34;
        rElbX = -0.68;
        headX = nod;
        break;
      }
      case 'cross_arms_stop': {
        const pulse = Math.sin(t * 8.5) * 0.08;
        lShX = -1.05;
        lShZ = 0.24 + pulse;
        lElbX = -1.15;
        rShX = -1.05;
        rShZ = -0.24 - pulse;
        rElbX = -1.15;
        spineX = 0.08;
        headY = Math.sin(t * 10) * 0.18;
        break;
      }
      case 'megaphone_shout': {
        const shout = Math.sin(t * 12) * 0.06;
        rShX = -1.28;
        rShZ = 0.22;
        rElbX = -1.12;
        lShX = -0.82;
        lShZ = -0.32;
        lElbX = -0.85;
        spineX = -0.06 + shout;
        headX = -0.06;
        mouthOpenAmount = 0.4 + Math.abs(Math.sin(t * 14)) * 0.45;
        break;
      }
      case 'facepalm': {
        spineX = 0.14;
        rShX = -1.45;
        rShZ = 0.24;
        rElbX = -1.32;
        lShX = 0.12;
        lShZ = -0.18;
        lElbX = -0.22;
        headX = 0.14;
        break;
      }
      case 'medic_inspect': {
        // Clean grounded crouch (zero clipping into asphalt road!)
        pelY = B2_METRICS.pelvisY - 0.1;
        spineX = 0.46;
        lHipX = -0.48;
        lKneeX = 0.84;
        rHipX = -0.36;
        rKneeX = 0.68;
        lShX = -0.62;
        lShZ = -0.22;
        lElbX = -0.45;
        rShX = -0.32;
        rShZ = 0.28;
        rElbX = -0.35;
        headX = -0.16;
        headY = Math.sin(t * 6.5) * 0.24;
        break;
      }
      case 'medal_drink': {
        const sip = 0.5 + 0.5 * Math.sin(t * 4.5);
        rShX = -0.95 - sip * 0.35;
        rShZ = 0.22;
        rElbX = -1.15;
        lShX = 0.1;
        lShZ = -0.2;
        lElbX = -0.25;
        headX = -0.12 * sip;
        break;
      }
      case 'pack_up': {
        const bend = 0.5 + 0.5 * Math.sin(t * 4.2);
        pelY = B2_METRICS.pelvisY - 0.08 * bend;
        spineX = 0.38 * bend;
        lHipX = -0.24 * bend;
        lKneeX = 0.44 * bend;
        rHipX = -0.24 * bend;
        rKneeX = 0.44 * bend;
        lShX = -0.68 - 0.3 * bend;
        lShZ = -0.22;
        lElbX = -0.45;
        rShX = -0.68 - 0.3 * bend;
        rShZ = 0.22;
        rElbX = -0.45;
        break;
      }
      case 'cheer_wave': {
        const wave = Math.sin(t * 8.5);
        pelY = B2_METRICS.pelvisY + Math.max(0, wave) * 0.045;
        lShX = -2.1 + wave * 0.24;
        lShZ = -0.36;
        lElbX = -0.35;
        rShX = -2.1 - wave * 0.24;
        rShZ = 0.36;
        rElbX = -0.35;
        break;
      }
      case 'sweep_broom': {
        const sw = Math.sin(t * 4.8);
        spineX = 0.22;
        spineY = sw * 0.25;
        rShX = -0.65;
        rShZ = 0.18 + sw * 0.18;
        rElbX = -0.55;
        lShX = -0.78;
        lShZ = -0.08 + sw * 0.18;
        lElbX = -0.65;
        break;
      }
      case 'sleep_chair': {
        pelY = B2_METRICS.pelvisY - 0.12;
        spineX = 0.16;
        lHipX = -1.35;
        lKneeX = 1.32;
        rHipX = -1.35;
        rKneeX = 1.32;
        rShX = -0.42;
        rShZ = 0.2;
        rElbX = -0.55;
        lShX = -0.3;
        lShZ = -0.18;
        lElbX = -0.4;
        headX = 0.32 + Math.sin(t * 2.2) * 0.08;
        headZ = 0.18;
        break;
      }
      case 'shake_basket': {
        const sh = Math.sin(t * 16) * 0.28;
        rShX = -1.15;
        rShZ = 0.22 + sh;
        rElbX = -0.65;
        lShX = -0.82;
        lShZ = -0.25;
        lElbX = -0.85;
        headZ = -0.12;
        break;
      }
      case 'hand_over_wrap': {
        spineX = 0.12;
        rShX = -1.1;
        rShZ = 0.14;
        rElbX = -0.3;
        lShX = -0.45;
        lShZ = -0.24;
        lElbX = -0.65;
        break;
      }
      case 'tally_write': {
        const stroke = Math.sin(t * 12) * 0.16;
        rShX = -1.18 + stroke;
        rShZ = 0.22;
        rElbX = -0.78;
        lShX = -0.5;
        lShZ = -0.22;
        lElbX = -0.75;
        break;
      }
      default: {
        break;
      }
    }

    // Extra Director Panel ragdoll toggle wobble
    if (opts?.ragdollEnabled) {
      const k = opts.ragdollStrength ?? 1.0;
      const w1 = Math.sin(rawTime * 9.5 + this.seed * 1.7) * 0.24 * k;
      const w2 = Math.cos(rawTime * 11.2 + this.seed * 2.3) * 0.22 * k;
      spineZ += w1;
      headZ -= w2 * 1.2;
      lShZ -= Math.abs(w1) * 0.6;
      rShZ += Math.abs(w2) * 0.6;
      lElbX += w2 * 0.4;
      rElbX -= w1 * 0.4;
    }

    this.pelvisPivot.position.y = pelY;
    this.spinePivot.rotation.set(spineX, spineY, spineZ);
    this.headGroup.rotation.set(headX, headY, headZ);

    this.lShoulderPivot.rotation.set(lShX, lShY, lShZ);
    this.lElbowPivot.rotation.set(lElbX, 0, 0);
    if (this.watchGroup) {
      if (pose === 'show_watch') {
        // Counter-rotate watch dial so screen faces dead-straight toward +Z camera!
        this.watchGroup.rotation.set(1.56, -0.38, 0);
      } else {
        this.watchGroup.rotation.set(0, 0, 0);
      }
    }
    this.rShoulderPivot.rotation.set(rShX, rShY, rShZ);
    this.rElbowPivot.rotation.set(rElbX, 0, 0);

    this.lHipPivot.rotation.set(lHipX, 0, 0);
    this.lKneePivot.rotation.set(lKneeX, 0, 0);
    this.rHipPivot.rotation.set(rHipX, 0, 0);
    this.rKneePivot.rotation.set(rKneeX, 0, 0);

    // Automatic zero-GC floor-contact clamp: guarantees feet NEVER sink below ground (fixes Scene 3 medic & all crouches!)
    this.bodyScaleRoot.updateMatrixWorld(true);
    this.lSneaker.group.getWorldPosition(_footLWorld);
    this.rSneaker.group.getWorldPosition(_footRWorld);
    const minFootY = Math.min(_footLWorld.y, _footRWorld.y);
    const floorLevel = this.group.position.y;
    if (minFootY < floorLevel + 0.004) {
      const lift = (floorLevel + 0.004 - minFootY) / Math.max(0.5, this.bodyScaleRoot.scale.y);
      this.pelvisPivot.position.y += lift;
    }

    // Zero-GC self-clearance for featured cast (skip left arm during show_watch so dial stays squarely aimed!)
    if (!this.spec.lightweight) {
      const commonClearance = {
        rootForWorldUpdate: this.bodyScaleRoot,
        spineSpace: this.spinePivot,
        headGroup: this.headGroup,
        torsoOuterHalfX: B2_METRICS.lowerOuterHalfX,
        torsoFrontHalfZ: B2_METRICS.torsoFrontHalfZ,
        torsoMinY: 0.02,
        torsoMaxY: 0.43,
        headRx: HEAD_RX,
        headRy: HEAD_RY,
        headRz: HEAD_RZ,
        eyeProtrusionZ: 0.068,
        handRadius: 0.048,
        elbowRadius: 0.028,
      };
      if (pose !== 'show_watch') {
        enforceArmSelfClearance({
          ...commonClearance,
          shoulderPivot: this.lShoulderPivot,
          elbowPivot: this.lElbowPivot,
          handAnchor: this.lHandAnchor,
          side: -1,
        });
      }
      enforceArmSelfClearance({
        ...commonClearance,
        shoulderPivot: this.rShoulderPivot,
        elbowPivot: this.rElbowPivot,
        handAnchor: this.rHandAnchor,
        side: 1,
      });
    }

    // Update curved rubber-hose noodle tubes
    if (this.lArmHose && this.rArmHose && this.lLegHose && this.rLegHose) {
      this.bodyScaleRoot.updateMatrixWorld(true);
      updateHoseFromJoints(
        this.lArmHose,
        this.bodyScaleRoot,
        this.lShoulderPivot,
        this.lElbowPivot,
        this.lHandAnchor,
        1.0,
      );
      updateHoseFromJoints(
        this.rArmHose,
        this.bodyScaleRoot,
        this.rShoulderPivot,
        this.rElbowPivot,
        this.rHandAnchor,
        1.0,
      );
      updateHoseFromJoints(
        this.lLegHose,
        this.bodyScaleRoot,
        this.lHipPivot,
        this.lKneePivot,
        this.lSneaker.group,
        1.0,
      );
      updateHoseFromJoints(
        this.rLegHose,
        this.bodyScaleRoot,
        this.rHipPivot,
        this.rKneePivot,
        this.rSneaker.group,
        1.0,
      );
    }

    // Natural staggered periodic blink for ALL characters (featured + crowd!)
    const blinkCycle = (rawTime * 0.34 + this.seed * 0.41) % 1;
    const isBlinking = blinkCycle > 0.945;

    // Update 3D Expressive Face: normal eyes, natural blinking, closed default mouth, ZERO blush!
    const expr = opts?.expression ?? 'neutral';
    if (this.face3D) {
      const talkMouth = opts?.isTalking
        ? 0.35 + Math.abs(Math.sin(rawTime * 15)) * 0.45
        : mouthOpenAmount;
      this.face3D.update(
        expr,
        Boolean(opts?.isTalking),
        isBlinking,
        rawTime,
        0.016,
        Math.sin(rawTime * 0.85 + this.seed) * 0.35,
        {
          noBlush: true,
          naturalEyes: true,
          mouthOpenAmount: talkMouth,
        },
      );
    } else if (this.simpleFaceMesh) {
      // Crowd face also blinks naturally!
      this.simpleFaceMesh.scale.y = isBlinking ? 0.18 : 1.0;
    }

    if (this.emotes3D) {
      const showEmotes = opts?.style?.comicEmotes3D !== false;
      const emote = resolveAutoComicEmote(expr);
      const wantEmote =
        showEmotes && (expr === 'exhausted' || expr === 'strained' || expr === 'shocked');
      this.emotes3D.update(wantEmote ? emote : 'none', rawTime);
    }
  }

  public dispose(): void {
    this.lArmHose?.dispose();
    this.rArmHose?.dispose();
    this.lLegHose?.dispose();
    this.rLegHose?.dispose();
    this.face3D?.dispose();
    this.emotes3D?.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
