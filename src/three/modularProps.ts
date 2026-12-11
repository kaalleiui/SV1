import * as THREE from 'three';
import {
  addInkOutline,
  createMirrorReflectiveShaderMaterial,
  createPetriDishShaderMaterial,
} from './shaders';
import type { PropAssetId } from '../story/studioTypes';
import { Any2DCanvas, create2dCanvas, createCanvasTexture, get2dContext } from './canvasFactory';
import {
  buildArcaneGrimoireRig,
  buildElementalCrystalOrbAsset,
  buildElementalOrbAsset,
  buildMagicRuneCircleAsset,
  buildMagicWandRig,
} from './magicWeaponsAndAssets';

export interface BuiltProp {
  group: THREE.Group;
  update?: (t: number) => void;
  disposables: { dispose: () => void }[];
}

export function drawSignTextureToCanvas(
  c: Any2DCanvas,
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
): void {
  const ctx = get2dContext(c);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#241726';
  ctx.lineWidth = 14;
  ctx.strokeRect(8, 8, 496, 240);

  ctx.fillStyle = accent;
  ctx.fillRect(24, 24, 464, 18);

  ctx.fillStyle = fg;
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.slice(0, 18), 256, 118);

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText(subtitle.slice(0, 24), 256, 188);
}

export function makeSignTexture(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  accent: string,
): THREE.CanvasTexture {
  const c = create2dCanvas(512, 256);
  drawSignTextureToCanvas(c, title, subtitle, bg, fg, accent);
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeWoodPlankTexture(base = '#a86b3e', alt = '#9c6036'): THREE.CanvasTexture {
  const c = create2dCanvas(512, 512);
  const ctx = get2dContext(c);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i++) {
    const y = i * 64;
    ctx.fillStyle = i % 2 === 0 ? base : alt;
    ctx.fillRect(0, y, 512, 62);
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(0, y + 61, 512, 3);
    const jx = ((i * 173) % 360) + 60;
    ctx.fillRect(jx, y, 3, 64);
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function makeTileTexture(c1: string, c2: string, seam: string): THREE.CanvasTexture {
  const c = create2dCanvas(256, 256);
  const ctx = get2dContext(c);
  ctx.fillStyle = seam;
  ctx.fillRect(0, 0, 256, 256);
  const step = 64;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

export function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(128, 128);
  const ctx = get2dContext(c);
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 14, 28, 0.56)');
  grad.addColorStop(0.55, 'rgba(18, 14, 28, 0.24)');
  grad.addColorStop(1, 'rgba(18, 14, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeLightShaftTexture(): THREE.CanvasTexture {
  const c = create2dCanvas(128, 256);
  const ctx = get2dContext(c);
  const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
  vGrad.addColorStop(0, 'rgba(255, 244, 210, 0.42)');
  vGrad.addColorStop(0.55, 'rgba(255, 240, 200, 0.16)');
  vGrad.addColorStop(1, 'rgba(255, 240, 200, 0.0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 128, 256);

  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.35, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.65, 'rgba(0,0,0,1)');
  hGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, 128, 256);

  const tex = createCanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildPropMesh(propId: PropAssetId, toonGrad: THREE.DataTexture): BuiltProp {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const toon = (color: number | string, opts: Partial<THREE.MeshToonMaterialParameters> = {}) => {
    const mat = new THREE.MeshToonMaterial({
      color,
      gradientMap: toonGrad,
      ...opts,
    });
    disposables.push(mat);
    return mat;
  };

  let update: ((t: number) => void) | undefined;

  if (propId === 'microscope') {
    const darkMetal = toon('#27272a');
    const brass = toon('#eab308');

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.19, 0.06, 16), darkMetal);
    base.position.y = 0.03;
    base.castShadow = true;
    addInkOutline(base, 1.06);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.07), brass);
    arm.position.set(-0.08, 0.22, 0);
    arm.rotation.z = -0.15;
    arm.castShadow = true;
    addInkOutline(arm, 1.07);

    const stage = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.22), darkMetal);
    stage.position.set(0.02, 0.2, 0);
    stage.castShadow = true;
    addInkOutline(stage, 1.06);

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.28, 14), brass);
    tube.position.set(0.03, 0.38, 0);
    tube.rotation.z = 0.22;
    tube.castShadow = true;
    addInkOutline(tube, 1.07);

    const eyepiece = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.06, 14), darkMetal);
    eyepiece.position.set(-0.01, 0.52, 0);
    eyepiece.rotation.z = 0.22;
    eyepiece.castShadow = true;
    addInkOutline(eyepiece, 1.07);

    group.add(base, arm, stage, tube, eyepiece);
  } else if (propId === 'petri_dish') {
    const { material: shaderMat, uniforms } = createPetriDishShaderMaterial();
    disposables.push(shaderMat);
    uniforms.uMoldGrowth.value = 0.9;
    uniforms.uZoneRadius.value = 0.85;
    uniforms.uBacteriaGrowth.value = 1.0;
    uniforms.uWavePulse.value = 0.85;

    const glassRim = toon('#bae6fd', { transparent: true, opacity: 0.65 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.028, 12, 32), glassRim);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.032;
    rim.castShadow = true;
    addInkOutline(rim, 1.06);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.036, 32), glassRim);
    base.position.y = 0.018;
    base.receiveShadow = true;

    const agar = new THREE.Mesh(new THREE.CircleGeometry(0.345, 40), shaderMat);
    agar.rotation.x = -Math.PI / 2;
    agar.position.y = 0.04;

    group.add(base, agar, rim);
    update = (t) => {
      uniforms.uTime.value = t;
    };
  } else if (propId === 'dish_stack') {
    const glassMat = toon('#bae6fd', { transparent: true, opacity: 0.68 });
    const bactMat = toon('#f59e0b');
    const moldMat = toon('#10b981');
    for (let i = 0; i < 7; i++) {
      const dg = new THREE.Group();
      dg.position.set(Math.sin(i * 1.4) * 0.024, i * 0.072, Math.cos(i * 1.1) * 0.022);
      dg.rotation.y = i * 0.55;
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.058, 20), glassMat);
      glass.position.y = 0.03;
      glass.castShadow = true;
      addInkOutline(glass, 1.05);
      const fill = new THREE.Mesh(
        new THREE.CylinderGeometry(0.175, 0.175, 0.022, 20),
        i === 6 ? moldMat : bactMat,
      );
      fill.position.y = 0.034;
      dg.add(glass, fill);
      group.add(dg);
    }
  } else if (propId === 'penicillin_vial') {
    const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.05, 0.28) });
    const labelTex = makeSignTexture('PENICILLIN', 'HERO SERUM', '#ffffff', '#0f766e', '#d97706');
    const labelMat = new THREE.MeshBasicMaterial({ map: labelTex });
    disposables.push(glowMat, labelTex, labelMat);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.46, 20), glowMat);
    body.position.y = 0.23;
    body.castShadow = true;
    addInkOutline(body, 1.06);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.11, 0.11, 16), toon('#eab308'));
    neck.position.y = 0.51;
    neck.castShadow = true;
    addInkOutline(neck, 1.07);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 16), toon('#78350f'));
    cap.position.y = 0.6;
    cap.castShadow = true;
    addInkOutline(cap, 1.07);

    const rx = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.17), labelMat);
    rx.position.set(0, 0.23, 0.205);

    group.add(body, neck, cap, rx);
  } else if (propId === 'laptop') {
    const chassis = toon('#334155');
    const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 1.1, 1.45) });
    disposables.push(screenMat);

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.032, 0.38), chassis);
    base.position.set(0, 0.016, 0.04);
    base.castShadow = true;
    addInkOutline(base, 1.04);

    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.01, 0.22), toon('#0f172a'));
    kb.position.set(0, 0.034, 0.04);

    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 0.03, -0.14);
    lidPivot.rotation.x = -0.25;

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.024), chassis);
    lid.position.set(0, 0.18, 0);
    lid.castShadow = true;
    addInkOutline(lid, 1.04);

    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.49, 0.29), screenMat);
    display.position.set(0, 0.18, 0.015);

    lidPivot.add(lid, display);
    group.add(base, kb, lidPivot);
  } else if (propId === 'coffee_mug') {
    const ceramic = toon('#f8fafc');
    const coffee = toon('#451a03');
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 0.22, 18), ceramic);
    cup.position.y = 0.11;
    cup.castShadow = true;
    addInkOutline(cup, 1.06);

    const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.02, 16), coffee);
    fill.position.y = 0.205;

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.018, 10, 18, Math.PI), ceramic);
    handle.position.set(0.105, 0.11, 0);
    handle.rotation.z = -Math.PI / 2;
    addInkOutline(handle, 1.07);

    group.add(cup, fill, handle);
  } else if (propId === 'chalkboard') {
    const wood = toon('#7c4d2b');
    const slateTex = makeSignTexture('KEY IDEA', 'E = mc² · STORY', '#143b2c', '#f8fafc', '#34d399');
    const slateMat = new THREE.MeshBasicMaterial({ map: slateTex });
    disposables.push(slateTex, slateMat);

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), wood);
    legL.position.set(-0.34, 0.47, 0);
    legL.castShadow = true;
    addInkOutline(legL, 1.05);

    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.06), wood);
    legR.position.set(0.34, 0.47, 0);
    legR.castShadow = true;
    addInkOutline(legR, 1.05);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.05), wood);
    frame.position.set(0, 0.68, 0);
    frame.castShadow = true;
    addInkOutline(frame, 1.04);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.4), slateMat);
    face.position.set(0, 0.68, 0.028);

    group.add(legL, legR, frame, face);
  } else if (propId === 'spyglass') {
    const brass = toon('#eab308');
    const wood = toon('#5c3a21');
    const lens = new THREE.MeshBasicMaterial({ color: '#bae6fd' });
    disposables.push(lens);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.42, 10), wood);
      leg.position.set(Math.cos(a) * 0.1, 0.19, Math.sin(a) * 0.1);
      leg.rotation.z = Math.cos(a) * 0.35;
      leg.rotation.x = -Math.sin(a) * 0.35;
      leg.castShadow = true;
      addInkOutline(leg, 1.06);
      group.add(leg);
    }

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.036, 0.46, 16), brass);
    tube.position.set(0, 0.42, 0);
    tube.rotation.z = Math.PI / 2 - 0.32;
    tube.castShadow = true;
    addInkOutline(tube, 1.06);

    const cap = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), lens);
    cap.position.set(-0.22, 0.495, 0);
    cap.rotation.y = -Math.PI / 2;
    group.add(tube, cap);
  } else if (propId === 'ship_wheel') {
    const wood = toon('#7c4d2b');
    const brass = toon('#eab308');

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.56, 0.14), wood);
    post.position.y = 0.28;
    post.castShadow = true;
    addInkOutline(post, 1.05);

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(0, 0.58, 0.09);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 10, 24), wood);
    rim.castShadow = true;
    addInkOutline(rim, 1.06);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 14), brass);
    hub.rotation.x = Math.PI / 2;
    addInkOutline(hub, 1.06);

    wheelGroup.add(rim, hub);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.72, 8), wood);
      spoke.rotation.z = a;
      spoke.castShadow = true;
      wheelGroup.add(spoke);
    }

    group.add(post, wheelGroup);
    update = (t) => {
      wheelGroup.rotation.z = Math.sin(t * 1.1) * 0.35;
    };
  } else if (propId === 'streetlamp') {
    const iron = toon('#1f2937');
    const trim = toon('#334155');
    const lanternGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.65, 1.32, 0.62) });
    disposables.push(lanternGlow);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.28, 12), iron);
    plinth.position.y = 0.14;
    plinth.castShadow = true;
    addInkOutline(plinth, 1.05);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.22, 12), trim);
    collar.position.y = 0.39;
    collar.castShadow = true;
    addInkOutline(collar, 1.05);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 2.55, 12), iron);
    pole.position.y = 1.72;
    pole.castShadow = true;
    addInkOutline(pole, 1.04);

    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.055), trim);
    crossbar.position.set(0, 2.86, 0);
    addInkOutline(crossbar, 1.05);

    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.34, 8), lanternGlow);
    glass.position.y = 3.12;

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.2, 8), iron);
    cap.position.y = 3.38;
    addInkOutline(cap, 1.05);

    group.add(plinth, collar, pole, crossbar, glass, cap);
  } else if (propId === 'holo_cube') {
    const padMat = toon('#1e293b');
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.35, 1.65) });
    const wireMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.6, 1.5, 1.8),
      wireframe: true,
    });
    disposables.push(coreMat, wireMat);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.06, 18), padMat);
    pad.position.y = 0.03;
    pad.castShadow = true;
    addInkOutline(pad, 1.06);

    const cubeHolder = new THREE.Group();
    cubeHolder.position.y = 0.34;
    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), coreMat);
    const outer = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), wireMat);
    cubeHolder.add(inner, outer);
    group.add(pad, cubeHolder);

    update = (t) => {
      cubeHolder.rotation.y = t * 1.4;
      cubeHolder.rotation.x = Math.sin(t * 1.1) * 0.25;
      cubeHolder.position.y = 0.34 + Math.sin(t * 2.6) * 0.04;
    };
  } else if (propId === 'dumbbell_rack') {
    const steel = toon('#334155');
    const chrome = toon('#cbd5e1');
    const rubber = toon('#18181b');
    const accent = toon('#f97316');

    for (const sx of [-0.3, 0.3]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.26), steel);
      post.position.set(sx, 0.29, 0);
      post.castShadow = true;
      addInkOutline(post, 1.05);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.38), steel);
      foot.position.set(sx, 0.02, 0);
      foot.castShadow = true;
      addInkOutline(foot, 1.05);
      group.add(post, foot);
    }

    const tiers = [
      { y: 0.24, z: 0.07, tilt: 0.22, size: 0.065 },
      { y: 0.5, z: -0.03, tilt: 0.22, size: 0.052 },
    ];
    tiers.forEach((tier) => {
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.03, 0.16), steel);
      tray.position.set(0, tier.y, tier.z);
      tray.rotation.x = tier.tilt;
      tray.castShadow = true;
      addInkOutline(tray, 1.04);
      group.add(tray);

      for (const dx of [-0.2, 0.2]) {
        const db = new THREE.Group();
        db.position.set(dx, tier.y + 0.06, tier.z + 0.01);
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 10), chrome);
        bar.rotation.x = Math.PI / 2;
        db.add(bar);
        for (const wz of [-0.075, 0.075]) {
          const hex = new THREE.Mesh(new THREE.CylinderGeometry(tier.size, tier.size, 0.055, 6), rubber);
          hex.rotation.x = Math.PI / 2;
          hex.position.z = wz;
          hex.castShadow = true;
          addInkOutline(hex, 1.07);
          const ring = new THREE.Mesh(
            new THREE.CylinderGeometry(tier.size * 0.65, tier.size * 0.65, 0.06, 6),
            accent,
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.z = wz;
          db.add(hex, ring);
        }
        group.add(db);
      }
    });
  } else if (propId === 'treadmill') {
    const bodyMat = toon('#1e293b');
    const railMat = toon('#475569');
    const beltMat = toon('#0f172a');
    const stripeMat = toon('#f97316');
    const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 1.25, 1.55) });
    disposables.push(screenMat);

    // Base running deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 1.12), bodyMat);
    deck.position.set(0, 0.065, 0.04);
    deck.rotation.x = -0.05;
    deck.castShadow = true;
    deck.receiveShadow = true;
    addInkOutline(deck, 1.03);
    group.add(deck);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.02, 0.92), beltMat);
    belt.position.set(0, 0.125, 0.08);
    belt.rotation.x = -0.05;
    group.add(belt);

    // Moving belt tread bars
    const treadBars: THREE.Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.012, 0.028), stripeMat);
      bar.position.set(0, 0.136, -0.3 + i * 0.18);
      bar.rotation.x = -0.05;
      treadBars.push(bar);
      group.add(bar);
    }

    // Motor hood
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.24), railMat);
    hood.position.set(0, 0.16, -0.44);
    hood.castShadow = true;
    addInkOutline(hood, 1.04);
    group.add(hood);

    // Dual uprights + handrails
    for (const sx of [-0.27, 0.27]) {
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.88, 0.08), railMat);
      mast.position.set(sx, 0.56, -0.39);
      mast.rotation.x = -0.14;
      mast.castShadow = true;
      addInkOutline(mast, 1.05);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.34), bodyMat);
      rail.position.set(sx, 0.88, -0.2);
      rail.castShadow = true;
      addInkOutline(rail, 1.05);
      group.add(mast, rail);
    }

    // Console + glowing display
    const consoleHead = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.16, 0.2), bodyMat);
    consoleHead.position.set(0, 0.99, -0.32);
    consoleHead.rotation.x = -0.55;
    consoleHead.castShadow = true;
    addInkOutline(consoleHead, 1.04);
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.1), screenMat);
    display.position.set(0, 1.04, -0.24);
    display.rotation.x = -0.55;
    group.add(consoleHead, display);

    update = (t) => {
      treadBars.forEach((bar, i) => {
        const loop = ((t * 0.65 + i * 0.2) % 1) * 0.82 - 0.34;
        bar.position.z = loop;
        bar.position.y = 0.136 - loop * 0.05;
      });
    };
  } else if (propId === 'punching_bag') {
    const steel = toon('#1f2937');
    const bagRed = toon('#dc2626');
    const bagTrim = toon('#18181b');
    const chainMat = toon('#94a3b8');

    // Heavy tripod base + arched pole
    const baseHub = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 0.16), steel);
    baseHub.position.set(0, 0.035, -0.24);
    baseHub.castShadow = true;
    addInkOutline(baseHub, 1.04);

    for (const sx of [-0.26, 0.26]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.68), steel);
      leg.position.set(sx, 0.03, 0.04);
      leg.castShadow = true;
      addInkOutline(leg, 1.05);
      group.add(leg);
    }

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.62, 0.09), steel);
    post.position.set(0, 0.81, -0.24);
    post.castShadow = true;
    addInkOutline(post, 1.04);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.48), steel);
    arm.position.set(0, 1.58, -0.04);
    arm.castShadow = true;
    addInkOutline(arm, 1.04);

    // Swinging heavy bag pivot
    const bagPivot = new THREE.Group();
    bagPivot.position.set(0, 1.54, 0.14);

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), chainMat);
    chain.position.y = -0.12;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 16), bagTrim);
    collar.position.y = -0.28;
    addInkOutline(collar, 1.06);

    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.155, 0.72, 18), bagRed);
    bag.position.y = -0.68;
    bag.castShadow = true;
    addInkOutline(bag, 1.05);

    const bottomCap = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.14, 0.1, 16), bagTrim);
    bottomCap.position.y = -1.06;
    addInkOutline(bottomCap, 1.06);

    bagPivot.add(chain, collar, bag, bottomCap);
    group.add(baseHub, post, arm, bagPivot);

    update = (t) => {
      bagPivot.rotation.z = Math.sin(t * 2.1) * 0.075;
      bagPivot.rotation.x = Math.cos(t * 1.5) * 0.04;
    };
  } else if (propId === 'gym_mat') {
    const tealMat = toon('#0d9488');
    const stripeMat = toon('#14b8a6');
    const rollMat = toon('#f97316');
    const strapMat = toon('#18181b');

    const flatMat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.034, 1.12), tealMat);
    flatMat.position.set(0, 0.017, 0);
    flatMat.receiveShadow = true;
    flatMat.castShadow = true;
    addInkOutline(flatMat, 1.03);

    const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.008, 0.08), stripeMat);
    centerStripe.position.set(0, 0.036, 0);

    // Rolled spare yoga mat resting at the back edge
    const rolled = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.58, 16), rollMat);
    rolled.rotation.z = Math.PI / 2;
    rolled.position.set(0, 0.11, -0.42);
    rolled.castShadow = true;
    addInkOutline(rolled, 1.06);

    for (const sx of [-0.18, 0.18]) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.025, 16), strapMat);
      strap.rotation.z = Math.PI / 2;
      strap.position.set(sx, 0.11, -0.42);
      group.add(strap);
    }

    group.add(flatMat, centerStripe, rolled);
  } else if (propId === 'weight_bench') {
    const steel = toon('#334155');
    const pad = toon('#18181b');
    const chrome = toon('#e2e8f0');
    const plateRed = toon('#ef4444');
    const plateGold = toon('#f59e0b');

    // Bench frame + legs
    for (const lz of [-0.34, 0.34]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.07), steel);
      foot.position.set(0, 0.025, lz);
      foot.castShadow = true;
      addInkOutline(foot, 1.05);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), steel);
      leg.position.set(0, 0.19, lz);
      leg.castShadow = true;
      addInkOutline(leg, 1.05);
      group.add(foot, leg);
    }

    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.86), steel);
    spine.position.set(0, 0.33, 0);
    group.add(spine);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.92), pad);
    cushion.position.set(0, 0.4, 0.04);
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    addInkOutline(cushion, 1.04);
    group.add(cushion);

    // Barbell uprights
    for (const ux of [-0.26, 0.26]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.78, 0.06), steel);
      post.position.set(ux, 0.41, -0.34);
      post.castShadow = true;
      addInkOutline(post, 1.05);
      group.add(post);
    }

    // Loaded Olympic barbell
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.12, 12), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.79, -0.34);
    bar.castShadow = true;
    addInkOutline(bar, 1.07);
    group.add(bar);

    for (const side of [-1, 1]) {
      const outer = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 18), plateRed);
      outer.rotation.z = Math.PI / 2;
      outer.position.set(side * 0.4, 0.79, -0.34);
      outer.castShadow = true;
      addInkOutline(outer, 1.06);

      const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.036, 18), plateGold);
      inner.rotation.z = Math.PI / 2;
      inner.position.set(side * 0.46, 0.79, -0.34);
      inner.castShadow = true;
      addInkOutline(inner, 1.06);
      group.add(outer, inner);
    }
  } else if (propId === 'kettlebell_weights') {
    const steel = toon('#334155');
    const iron = toon('#1e293b');
    const bluePlate = toon('#3b82f6');
    const redPlate = toon('#ef4444');
    const amber = toon('#f59e0b');
    const teal = toon('#14b8a6');

    // Weight plate tree
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), steel);
    base.position.set(-0.1, 0.025, -0.05);
    base.castShadow = true;
    addInkOutline(base, 1.05);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.72, 12), steel);
    mast.position.set(-0.1, 0.38, -0.05);
    mast.castShadow = true;
    addInkOutline(mast, 1.05);

    const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 10), steel);
    peg.rotation.z = Math.PI / 2;
    peg.position.set(-0.1, 0.42, -0.05);
    group.add(base, mast, peg);

    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.045, 18), redPlate);
    p1.rotation.z = Math.PI / 2;
    p1.position.set(-0.22, 0.42, -0.05);
    p1.castShadow = true;
    addInkOutline(p1, 1.06);

    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.04, 18), bluePlate);
    p2.rotation.z = Math.PI / 2;
    p2.position.set(0.02, 0.42, -0.05);
    p2.castShadow = true;
    addInkOutline(p2, 1.06);

    // Two cast-iron kettlebells on floor
    const makeKettlebell = (x: number, z: number, r: number, collarColor: THREE.MeshToonMaterial) => {
      const kb = new THREE.Group();
      kb.position.set(x, 0, z);
      const bell = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 14), iron);
      bell.position.y = r * 0.92;
      bell.scale.set(1, 0.92, 1);
      bell.castShadow = true;
      addInkOutline(bell, 1.06);

      const handle = new THREE.Mesh(new THREE.TorusGeometry(r * 0.68, r * 0.17, 10, 16, Math.PI), collarColor);
      handle.position.y = r * 1.75;
      addInkOutline(handle, 1.07);
      kb.add(bell, handle);
      return kb;
    };

    group.add(p1, p2, makeKettlebell(0.24, 0.12, 0.13, teal), makeKettlebell(0.04, 0.24, 0.1, amber));
  } else if (propId === 'elliptical') {
    const frame = toon('#334155');
    const trim = toon('#f97316');
    const pad = toon('#0f172a');
    const chrome = toon('#cbd5e1');
    const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 1.25, 1.55) });
    disposables.push(screenMat);

    // Base rail + rear flywheel housing
    const baseRail = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 1.15), frame);
    baseRail.position.set(0, 0.04, 0);
    baseRail.castShadow = true;
    addInkOutline(baseRail, 1.03);

    const flywheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 20), pad);
    flywheel.rotation.z = Math.PI / 2;
    flywheel.position.set(0, 0.26, -0.34);
    flywheel.castShadow = true;
    addInkOutline(flywheel, 1.05);

    const flyAccent = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 16), trim);
    flyAccent.rotation.z = Math.PI / 2;
    flyAccent.position.set(0, 0.26, -0.34);

    // Front upright console mast
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.12), frame);
    mast.position.set(0, 0.56, -0.38);
    mast.rotation.x = 0.18;
    mast.castShadow = true;
    addInkOutline(mast, 1.04);

    const consoleHead = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.14), pad);
    consoleHead.position.set(0, 1.08, -0.26);
    consoleHead.rotation.x = -0.5;
    addInkOutline(consoleHead, 1.04);
    const display = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.1), screenMat);
    display.position.set(0, 1.11, -0.19);
    display.rotation.x = -0.5;

    // Animated left & right swing arms + foot pedals
    const armL = new THREE.Group();
    armL.position.set(-0.26, 0.92, -0.28);
    const armR = new THREE.Group();
    armR.position.set(0.26, 0.92, -0.28);
    for (const arm of [armL, armR]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.85, 10), chrome);
      pole.position.y = -0.12;
      addInkOutline(pole, 1.06);
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 10), trim);
      grip.position.y = 0.22;
      arm.add(pole, grip);
    }

    const pedalL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.34), pad);
    pedalL.position.set(-0.18, 0.22, 0.18);
    addInkOutline(pedalL, 1.05);
    const pedalR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.34), pad);
    pedalR.position.set(0.18, 0.22, -0.04);
    addInkOutline(pedalR, 1.05);

    group.add(baseRail, flywheel, flyAccent, mast, consoleHead, display, armL, armR, pedalL, pedalR);
    update = (t) => {
      const cyc = t * 3.4;
      armL.rotation.x = Math.sin(cyc) * 0.28;
      armR.rotation.x = -Math.sin(cyc) * 0.28;
      pedalL.position.z = 0.08 + Math.sin(cyc) * 0.18;
      pedalL.position.y = 0.22 + Math.cos(cyc) * 0.06;
      pedalR.position.z = 0.08 - Math.sin(cyc) * 0.18;
      pedalR.position.y = 0.22 - Math.cos(cyc) * 0.06;
    };
  } else if (propId === 'lat_pulldown') {
    const steel = toon('#334155');
    const stackMat = toon('#18181b');
    const accent = toon('#f97316');
    const pad = toon('#1e293b');
    const chrome = toon('#e2e8f0');

    // Base frame
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 1.05), steel);
    base.position.set(0, 0.03, 0);
    base.castShadow = true;
    addInkOutline(base, 1.03);

    // Tall rear weight stack tower
    for (const sx of [-0.22, 0.22]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.56, 0.06), steel);
      col.position.set(sx, 0.81, -0.36);
      col.castShadow = true;
      addInkOutline(col, 1.04);
      group.add(col);
    }
    const topArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.72), steel);
    topArm.position.set(0, 1.56, -0.06);
    topArm.castShadow = true;
    addInkOutline(topArm, 1.04);

    // Weight stack blocks
    for (let i = 0; i < 8; i++) {
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.065, 0.18),
        i === 7 ? accent : stackMat,
      );
      plate.position.set(0, 0.14 + i * 0.08, -0.36);
      plate.castShadow = true;
      addInkOutline(plate, 1.04);
      group.add(plate);
    }

    // Seat & thigh pad support
    const seatPost = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.07), steel);
    seatPost.position.set(0, 0.25, 0.24);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.34), pad);
    seat.position.set(0, 0.46, 0.24);
    seat.castShadow = true;
    addInkOutline(seat, 1.05);

    const kneePost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.06), steel);
    kneePost.position.set(0, 0.56, 0.04);
    const kneePads = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.38, 12), accent);
    kneePads.rotation.z = Math.PI / 2;
    kneePads.position.set(0, 0.72, 0.04);
    addInkOutline(kneePads, 1.06);

    // Cable & animated wide lat bar
    const barHolder = new THREE.Group();
    barHolder.position.set(0, 1.32, 0.24);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 8), chrome);
    cable.position.y = 0.16;
    const latBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.84, 12), chrome);
    latBar.rotation.z = Math.PI / 2;
    addInkOutline(latBar, 1.07);
    barHolder.add(cable, latBar);

    group.add(base, topArm, seatPost, seat, kneePost, kneePads, barHolder);
    update = (t) => {
      const pull = Math.sin(t * 2.2) * 0.14;
      barHolder.position.y = 1.24 - pull;
    };
  } else if (propId === 'pec_deck') {
    const steel = toon('#334155');
    const pad = toon('#18181b');
    const accent = toon('#f97316');
    const chrome = toon('#cbd5e1');

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 0.96), steel);
    base.position.set(0, 0.03, 0);
    base.castShadow = true;
    addInkOutline(base, 1.03);

    // Weight tower
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.38, 0.24), steel);
    tower.position.set(0, 0.72, -0.32);
    tower.castShadow = true;
    addInkOutline(tower, 1.03);

    for (let i = 0; i < 6; i++) {
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.07, 0.16),
        i === 5 ? accent : pad,
      );
      block.position.set(0, 0.18 + i * 0.085, -0.32);
      group.add(block);
    }

    // Seat & tall backrest
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), pad);
    seat.position.set(0, 0.44, 0.16);
    addInkOutline(seat, 1.05);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.62, 0.08), pad);
    backrest.position.set(0, 0.8, -0.02);
    backrest.castShadow = true;
    addInkOutline(backrest, 1.04);

    // Overhead pivot + animated chest fly arms
    const topCross = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 0.14), steel);
    topCross.position.set(0, 1.38, 0.02);
    addInkOutline(topCross, 1.04);

    const flyL = new THREE.Group();
    flyL.position.set(-0.34, 1.34, 0.02);
    const flyR = new THREE.Group();
    flyR.position.set(0.34, 1.34, 0.02);

    for (const [idx, arm] of [flyL, flyR].entries()) {
      const sign = idx === 0 ? -1 : 1;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 10), chrome);
      rod.position.set(0, -0.28, 0.14);
      rod.castShadow = true;
      const foam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.34, 12), accent);
      foam.position.set(0, -0.44, 0.16);
      addInkOutline(foam, 1.06);
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.18), steel);
      barTop.position.set(0, 0, 0.08);
      arm.rotation.y = sign * 0.25;
      arm.add(rod, foam, barTop);
    }

    group.add(base, tower, seat, backrest, topCross, flyL, flyR);
    update = (t) => {
      const squeeze = (Math.sin(t * 2.1) * 0.5 + 0.5) * 0.52;
      flyL.rotation.y = -0.58 + squeeze;
      flyR.rotation.y = 0.58 - squeeze;
    };
  } else if (propId === 'barbell_stand') {
    const steel = toon('#334155');
    const chrome = toon('#e2e8f0');
    const redPlate = toon('#ef4444');
    const bluePlate = toon('#3b82f6');
    const goldPlate = toon('#f59e0b');

    for (const sx of [-0.42, 0.42]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.56), steel);
      foot.position.set(sx, 0.025, 0);
      foot.castShadow = true;
      addInkOutline(foot, 1.05);
      const upright = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.28, 0.075), steel);
      upright.position.set(sx, 0.64, -0.06);
      upright.castShadow = true;
      addInkOutline(upright, 1.04);
      const jcup = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.12), goldPlate);
      jcup.position.set(sx, 1.05, 0);
      addInkOutline(jcup, 1.06);
      group.add(foot, upright, jcup);
    }

    const crossTie = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.07, 0.07), steel);
    crossTie.position.set(0, 0.18, -0.18);
    addInkOutline(crossTie, 1.04);

    // Olympic Barbell racked on J-cups
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.48, 12), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.1, 0.02);
    bar.castShadow = true;
    addInkOutline(bar, 1.06);

    for (const side of [-1, 1]) {
      const pRed = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.045, 20), redPlate);
      pRed.rotation.z = Math.PI / 2;
      pRed.position.set(side * 0.54, 1.1, 0.02);
      pRed.castShadow = true;
      addInkOutline(pRed, 1.06);

      const pBlue = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 20), bluePlate);
      pBlue.rotation.z = Math.PI / 2;
      pBlue.position.set(side * 0.6, 1.1, 0.02);
      pBlue.castShadow = true;
      addInkOutline(pBlue, 1.06);

      const pGold = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.035, 20), goldPlate);
      pGold.rotation.z = Math.PI / 2;
      pGold.position.set(side * 0.65, 1.1, 0.02);
      pGold.castShadow = true;
      addInkOutline(pGold, 1.06);

      group.add(pRed, pBlue, pGold);
    }
    group.add(crossTie, bar);
  } else if (propId === 'large_wall_mirror') {
    const steel = toon('#334155');
    const darkTrim = toon('#1e293b');
    const silverBevel = toon('#cbd5e1');
    const gymAccent = toon('#f97316');
    const { material: mirrorMat, uniforms: mirrorUniforms } = createMirrorReflectiveShaderMaterial({
      skyTop: '#334155',
      skyHorizon: '#94a3b8',
      floorColor: '#5c6472',
      accentColor: '#f97316',
      tint: '#c8e0f0',
      reflectivity: 0.88,
    });
    disposables.push(mirrorMat);

    // Wide weighted floor base rail & twin rubberized stabilizer feet
    const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 0.22), darkTrim);
    basePlinth.position.set(0, 0.04, 0);
    basePlinth.castShadow = true;
    basePlinth.receiveShadow = true;
    addInkOutline(basePlinth, 1.02);

    for (const fx of [-1.02, 1.02]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.42), steel);
      foot.position.set(fx, 0.025, 0.02);
      foot.castShadow = true;
      addInkOutline(foot, 1.04);
      group.add(foot);
    }

    // Outer steel mirror frame beams (left/right uprights + top/bottom headers)
    for (const sx of [-1.14, 1.14]) {
      const sidePost = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.82, 0.12), steel);
      sidePost.position.set(sx, 0.99, 0);
      sidePost.castShadow = true;
      addInkOutline(sidePost, 1.03);
      group.add(sidePost);
    }

    const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.1, 0.12), steel);
    bottomRail.position.set(0, 0.13, 0);
    bottomRail.castShadow = true;
    addInkOutline(bottomRail, 1.03);

    const topHeader = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.12, 0.14), steel);
    topHeader.position.set(0, 1.88, 0);
    topHeader.castShadow = true;
    addInkOutline(topHeader, 1.03);

    // Gym orange safety/style accent strip across top header + corner bolts
    const accentBar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.035, 0.155), gymAccent);
    accentBar.position.set(0, 1.88, 0);

    for (const bx of [-1.12, 1.12]) {
      for (const by of [0.14, 1.86]) {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.145, 10), silverBevel);
        bolt.rotation.x = Math.PI / 2;
        bolt.position.set(bx, by, 0);
        group.add(bolt);
      }
    }

    // Inner silver mirror bevel & rear backing panel
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.66, 0.035), darkTrim);
    backPanel.position.set(0, 1.0, -0.022);
    backPanel.castShadow = true;

    const innerBevel = new THREE.Mesh(new THREE.BoxGeometry(2.22, 1.68, 0.05), silverBevel);
    innerBevel.position.set(0, 1.0, -0.005);

    // Reflective GLSL Shader Glass Surface
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(2.14, 1.6), mirrorMat);
    glassPane.position.set(0, 1.0, 0.024);

    group.add(basePlinth, bottomRail, topHeader, accentBar, backPanel, innerBevel, glassPane);
    update = (t) => {
      mirrorUniforms.uTime.value = t;
    };
  } else if (propId === 'glass_door') {
    const aluFrame = toon('#334155');
    const chrome = toon('#e2e8f0');
    const glassMat = new THREE.MeshBasicMaterial({
      color: '#bfe3f7',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const frostedMat = new THREE.MeshBasicMaterial({
      color: '#e2e8f0',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    disposables.push(glassMat, frostedMat);

    // Threshold sill + side jambs + top transom
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.04, 0.14), aluFrame);
    sill.position.set(0, 0.02, 0);
    sill.receiveShadow = true;
    addInkOutline(sill, 1.03);

    for (const sx of [-0.72, 0.72]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.38, 0.12), aluFrame);
      jamb.position.set(sx, 1.21, 0);
      jamb.castShadow = true;
      addInkOutline(jamb, 1.03);
      group.add(jamb);
    }

    const header = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.12, 0.14), aluFrame);
    header.position.set(0, 2.42, 0);
    header.castShadow = true;
    addInkOutline(header, 1.03);

    // Door leaf frame + transparent glass pane + subtle lower frosted band + chrome pull handle
    const doorPane = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 2.28), glassMat);
    doorPane.position.set(0, 1.18, 0);

    const safetyBand = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.14), frostedMat);
    safetyBand.position.set(0, 0.68, 0.005);

    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 10), chrome);
    handleBar.position.set(0.52, 1.08, 0.07);
    addInkOutline(handleBar, 1.08);
    const handleBarBack = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 10), chrome);
    handleBarBack.position.set(0.52, 1.08, -0.07);

    group.add(sill, header, doorPane, safetyBand, handleBar, handleBarBack);
  } else if (propId === 'phone_tripod') {
    const legMat = toon('#1e293b');
    const rubberMat = toon('#0f172a');
    const silver = toon('#cbd5e1');
    const accent = toon('#475569');
    const phoneBody = toon('#0f172a');
    const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 1.05, 1.45) });
    const frameMarkMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
    const recDotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.25, 0.25) });
    disposables.push(screenMat, frameMarkMat, recDotMat);

    // Central tripod hub at y = 0.44
    const hubY = 0.44;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.065, 14), accent);
    hub.position.set(0, hubY, 0);
    hub.castShadow = true;
    addInkOutline(hub, 1.06);
    group.add(hub);

    // 3 exact point-to-point legs from floor rubber feet (r = 0.21) to central hub (y = 0.44)
    const upAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const footPos = new THREE.Vector3(Math.sin(ang) * 0.21, 0.015, Math.cos(ang) * 0.21);
      const topPos = new THREE.Vector3(Math.sin(ang) * 0.032, hubY - 0.01, Math.cos(ang) * 0.032);
      const diff = topPos.clone().sub(footPos);
      const len = diff.length();

      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.01, len, 10), legMat);
      leg.position.copy(footPos).addScaledVector(diff, 0.5);
      leg.quaternion.setFromUnitVectors(upAxis, diff.clone().normalize());
      leg.castShadow = true;
      addInkOutline(leg, 1.08);

      const footPad = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.024, 12), rubberMat);
      footPad.position.set(footPos.x, 0.012, footPos.z);
      addInkOutline(footPad, 1.06);

      group.add(leg, footPad);
    }

    // 2-stage telescopic center column + locking collar knob
    const lowerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.28, 12), legMat);
    lowerCol.position.set(0, hubY + 0.14, 0);
    lowerCol.castShadow = true;
    addInkOutline(lowerCol, 1.06);

    const lockRing = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.035, 12), accent);
    lockRing.position.set(0, hubY + 0.28, 0);
    addInkOutline(lockRing, 1.06);

    const upperCol = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 12), silver);
    upperCol.position.set(0, hubY + 0.39, 0);
    upperCol.castShadow = true;
    addInkOutline(upperCol, 1.07);

    // Ball-head gimbal + U-clamp gripping sides of smartphone
    const ballHead = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), silver);
    ballHead.position.set(0, 0.93, 0);
    addInkOutline(ballHead, 1.06);

    const clampBack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.056, 0.024), legMat);
    clampBack.position.set(0, 1.01, -0.008);
    addInkOutline(clampBack, 1.06);

    for (const sx of [-0.075, 0.075]) {
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.056, 0.044), legMat);
      jaw.position.set(sx, 1.01, 0.004);
      addInkOutline(jaw, 1.06);
      group.add(jaw);
    }

    // Mounted vertical creator phone
    const phoneTilt = 0;
    const phoneHolder = new THREE.Group();
    phoneHolder.position.set(0, 1.04, 0.016);
    phoneHolder.rotation.x = phoneTilt;

    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.245, 0.02), phoneBody);
    phone.castShadow = true;
    addInkOutline(phone, 1.05);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.118, 0.215), screenMat);
    screen.position.set(0, 0, 0.012);

    const frameBarTop = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.008), frameMarkMat);
    frameBarTop.position.set(0, 0.078, 0.013);
    const frameBarBot = new THREE.Mesh(new THREE.PlaneGeometry(0.088, 0.008), frameMarkMat);
    frameBarBot.position.set(0, -0.078, 0.013);

    const recDot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), recDotMat);
    recDot.position.set(-0.036, 0.09, 0.014);

    phoneHolder.add(phone, screen, frameBarTop, frameBarBot, recDot);
    group.add(lowerCol, lockRing, upperCol, ballHead, clampBack, phoneHolder);

    update = (t) => {
      const pulse = Math.sin(t * 5.0) > -0.2 ? 1 : 0.25;
      recDot.scale.setScalar(pulse);
    };
  } else if (propId === 'yoga_mat_flat') {
    const matMain = toon('#8b5cf6');
    const matTrim = toon('#6d28d9');
    const foamMat = toon('#ddd6fe');

    const flatBody = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.028, 1.72), matMain);
    flatBody.position.set(0, 0.014, 0);
    flatBody.receiveShadow = true;
    flatBody.castShadow = true;
    addInkOutline(flatBody, 1.02);

    const endRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.82, 14), matTrim);
    endRoll.rotation.z = Math.PI / 2;
    endRoll.position.set(0, 0.048, -0.82);
    endRoll.castShadow = true;
    addInkOutline(endRoll, 1.04);

    const centerStripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.031, 1.52), foamMat);
    centerStripe.position.set(0, 0.016, 0.04);

    group.add(flatBody, endRoll, centerStripe);
  } else if (propId === 'gym_bag_bottle') {
    const bagMat = toon('#334155');
    const bagTrim = toon('#ec4899');
    const strapMat = toon('#0f172a');
    const bottleMat = toon('#38bdf8');
    const capMat = toon('#1e293b');
    const towelMat = toon('#f8fafc');

    const bagBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 8, 16), bagMat);
    bagBody.rotation.z = Math.PI / 2;
    bagBody.scale.set(1.0, 1.0, 0.86);
    bagBody.position.set(-0.04, 0.14, 0);
    bagBody.castShadow = true;
    bagBody.receiveShadow = true;
    addInkOutline(bagBody, 1.04);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.149, 0.149, 0.06, 16), bagTrim);
    stripe.rotation.z = Math.PI / 2;
    stripe.scale.set(1.0, 1.0, 0.86);
    stripe.position.set(-0.04, 0.14, 0);

    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.014, 8, 18, Math.PI), strapMat);
    strap.position.set(-0.04, 0.22, 0);
    addInkOutline(strap, 1.05);

    const towelRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.24, 12), towelMat);
    towelRoll.rotation.z = Math.PI / 2;
    towelRoll.position.set(-0.04, 0.26, 0.04);
    towelRoll.castShadow = true;
    addInkOutline(towelRoll, 1.05);

    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.048, 0.24, 14), bottleMat);
    bottle.position.set(0.32, 0.12, 0.08);
    bottle.castShadow = true;
    addInkOutline(bottle, 1.05);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.048, 12), capMat);
    cap.position.set(0.32, 0.26, 0.08);
    addInkOutline(cap, 1.05);

    group.add(bagBody, stripe, strap, towelRoll, bottle, cap);
  } else if (propId === 'studio_bench') {
    const woodMat = toon('#d9a066');
    const steelMat = toon('#334155');
    const towelMat = toon('#f472b6');
    const speakerMat = toon('#0f172a');
    const ledRingMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    disposables.push(ledRingMat);

    for (const sx of [-0.48, 0.48]) {
      const legFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.38), steelMat);
      legFrame.position.set(sx, 0.21, 0);
      legFrame.castShadow = true;
      legFrame.receiveShadow = true;
      addInkOutline(legFrame, 1.04);
      group.add(legFrame);
    }

    for (const sz of [-0.12, 0, 0.12]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.045, 0.095), woodMat);
      slat.position.set(0, 0.44, sz);
      slat.castShadow = true;
      slat.receiveShadow = true;
      addInkOutline(slat, 1.03);
      group.add(slat);
    }

    const foldedTowel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.24), towelMat);
    foldedTowel.position.set(-0.34, 0.49, 0);
    foldedTowel.castShadow = true;
    addInkOutline(foldedTowel, 1.05);

    const speaker = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.16, 14), speakerMat);
    speaker.position.set(0.36, 0.54, 0.02);
    speaker.castShadow = true;
    addInkOutline(speaker, 1.05);

    const ledRing = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.008, 8, 18), ledRingMat);
    ledRing.rotation.x = Math.PI / 2;
    ledRing.position.set(0.36, 0.618, 0.02);

    group.add(foldedTowel, speaker, ledRing);
  } else if (propId === 'cctv_camera') {
    const housingMat = toon('#e2e8f0');
    const darkMat = toon('#1e293b');
    const lensMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const tallyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.22, 0.22) });
    disposables.push(lensMat, tallyMat);

    const mountPlate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.03), darkMat);
    mountPlate.position.set(0, 0, -0.06);
    addInkOutline(mountPlate, 1.05);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.22, 10), darkMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, 0, 0.04);
    addInkOutline(arm, 1.05);

    const camHead = new THREE.Group();
    camHead.position.set(0, 0.02, 0.16);
    camHead.rotation.set(0.36, 0.2, 0);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.26), housingMat);
    body.castShadow = true;
    addInkOutline(body, 1.05);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.035, 0.3), darkMat);
    hood.position.set(0, 0.072, 0.015);
    addInkOutline(hood, 1.05);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 14), lensMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0, 0.14);

    const tally = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), tallyMat);
    tally.position.set(0.045, 0.035, 0.135);

    camHead.add(body, hood, lens, tally);
    group.add(mountPlate, arm, camHead);

    update = (t) => {
      const blinkOn = Math.sin(t * 4.5) > 0;
      tally.scale.setScalar(blinkOn ? 1 : 0.25);
      camHead.rotation.y = Math.sin(t * 0.7) * 0.28;
    };
  } else if (propId === 'long_gym_mat') {
    const matBodyMat = toon('#0d9488');
    const matTrimMat = toon('#115e59');
    const stripeMat = toon('#5eead4');
    const padMarkerMat = toon('#f97316');

    // Extra-long 2.88m cushioned floor rolling mat spanning horizontally left-to-right along X axis
    const baseFoam = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.036, 1.38), matBodyMat);
    baseFoam.position.set(0, 0.018, 0);
    baseFoam.receiveShadow = true;
    baseFoam.castShadow = true;
    addInkOutline(baseFoam, 1.015);
    group.add(baseFoam);

    // Front & back border rails + quilted fold seams across horizontal width
    for (const sz of [-0.66, 0.66]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.042, 0.055), matTrimMat);
      sideRail.position.set(0, 0.021, sz);
      sideRail.receiveShadow = true;
      group.add(sideRail);
    }
    for (const sx of [-0.96, -0.32, 0.32, 0.96]) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.039, 1.34), matTrimMat);
      seam.position.set(sx, 0.02, 0);
      group.add(seam);
    }

    // Center teal guide stripe + orange left/right end bolsters
    const guideLine = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.039, 0.08), stripeMat);
    guideLine.position.set(0, 0.02, 0);
    group.add(guideLine);

    for (const sx of [-1.24, 1.24]) {
      const endMarker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.041, 1.12), padMarkerMat);
      endMarker.position.set(sx, 0.021, 0);
      group.add(endMarker);

      const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 1.38, 12), matTrimMat);
      bolster.rotation.x = Math.PI / 2;
      bolster.position.set(sx < 0 ? -1.44 : 1.44, 0.034, 0);
      bolster.castShadow = true;
      addInkOutline(bolster, 1.04);
      group.add(bolster);
    }
  } else if (propId === 'rolled_gym_mat') {
    const outerMat = toon('#0d9488');
    const innerMat = toon('#5eead4');
    const coreMat = toon('#134e4a');
    const strapMat = toon('#1e293b');
    const buckleMat = toon('#f97316');

    const matHolder = new THREE.Group();
    const outerCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.74, 20), outerMat);
    outerCyl.position.set(0, 0.37, 0);
    outerCyl.castShadow = true;
    outerCyl.receiveShadow = true;
    addInkOutline(outerCyl, 1.04);

    const innerRing = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.746, 18), innerMat);
    innerRing.position.set(0, 0.37, 0);

    const centerHole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.752, 14), coreMat);
    centerHole.position.set(0, 0.37, 0);

    for (const sy of [0.21, 0.53]) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.121, 0.121, 0.042, 20), strapMat);
      strap.position.set(0, sy, 0);
      addInkOutline(strap, 1.05);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.052, 0.025), buckleMat);
      buckle.position.set(0, sy, 0.122);
      matHolder.add(strap, buckle);
    }

    const carryLoop = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.012, 8, 18, Math.PI), strapMat);
    carryLoop.rotation.y = Math.PI / 2;
    carryLoop.rotation.z = -Math.PI / 2;
    carryLoop.position.set(0.12, 0.37, 0);
    addInkOutline(carryLoop, 1.06);

    matHolder.add(outerCyl, innerRing, centerHole, carryLoop);
    group.add(matHolder);
  } else if (propId === 'city_fountain') {
    const stoneMat = toon('#cbd5e1');
    const trimMat = toon('#94a3b8');
    const waterMat = toon('#38bdf8', { transparent: true, opacity: 0.84 });
    const foamMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe' });
    disposables.push(foamMat);

    // Grand circular stone park fountain centerpiece (2.8m wide, 1.4m tall)
    const stepPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.48, 1.56, 0.12, 24),
      trimMat,
    );
    stepPlinth.position.y = 0.06;
    stepPlinth.receiveShadow = true;
    addInkOutline(stepPlinth, 1.015);

    const basinWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1.28, 1.36, 0.36, 24),
      stoneMat,
    );
    basinWall.position.y = 0.28;
    basinWall.castShadow = true;
    basinWall.receiveShadow = true;
    addInkOutline(basinWall, 1.02);

    const waterPool = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.18, 0.3, 24),
      waterMat,
    );
    waterPool.position.y = 0.3;

    // Center stone pedestal & tiered bowls
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.72, 16), trimMat);
    ped.position.y = 0.62;
    ped.castShadow = true;
    addInkOutline(ped, 1.04);

    const upperBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.34, 0.18, 20), stoneMat);
    upperBowl.position.y = 1.0;
    upperBowl.castShadow = true;
    addInkOutline(upperBowl, 1.03);

    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.32, 12), trimMat);
    spout.position.y = 1.22;
    addInkOutline(spout, 1.04);

    const jets: THREE.Mesh[] = [];
    for (let j = 0; j < 8; j++) {
      const jet = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), foamMat);
      jets.push(jet);
      group.add(jet);
    }

    group.add(stepPlinth, basinWall, waterPool, ped, upperBowl, spout);
    update = (t) => {
      jets.forEach((jet, idx) => {
        const ang = (idx / jets.length) * Math.PI * 2 + t * 0.55;
        const cycle = (t * 1.35 + idx / jets.length) % 1;
        const r = cycle * 0.85;
        const y = 1.38 + Math.sin(cycle * Math.PI) * 0.45 - cycle * 0.92;
        jet.position.set(Math.cos(ang) * r, Math.max(0.45, y), Math.sin(ang) * r);
        jet.scale.setScalar(0.8 + Math.sin(cycle * Math.PI) * 0.45);
      });
    };
  } else if (propId === 'prank_camera_rig') {
    const postMat = toon('#1e293b');
    const bodyMat = toon('#334155');
    const hedgeMat = toon('#15803d');
    const potMat = toon('#78350f');
    const lensMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const recMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.2, 0.2) });
    disposables.push(lensMat, recMat);

    // Disguised planter box hiding a telescoping spy camera lens
    const pot = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.42), potMat);
    pot.position.y = 0.17;
    pot.castShadow = true;
    addInkOutline(pot, 1.03);

    for (const [bx, by, bz, r] of [
      [-0.14, 0.44, 0.02, 0.16],
      [0.14, 0.44, -0.02, 0.15],
      [0.0, 0.48, 0.04, 0.17],
    ]) {
      const bush = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), hedgeMat);
      bush.position.set(bx, by, bz);
      bush.castShadow = true;
      addInkOutline(bush, 1.04);
      group.add(bush);
    }

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.58, 12), postMat);
    mast.position.set(0, 0.56, 0);
    addInkOutline(mast, 1.05);

    const camHead = new THREE.Group();
    camHead.position.set(0, 0.88, 0.02);
    const camBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.26), bodyMat);
    camBox.castShadow = true;
    addInkOutline(camBox, 1.04);
    const camBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.14, 16), postMat);
    camBarrel.rotation.x = Math.PI / 2;
    camBarrel.position.z = 0.16;
    addInkOutline(camBarrel, 1.05);
    const camGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 14), lensMat);
    camGlass.rotation.x = Math.PI / 2;
    camGlass.position.z = 0.23;
    const recDot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), recMat);
    recDot.position.set(0.06, 0.045, 0.13);
    camHead.add(camBox, camBarrel, camGlass, recDot);

    group.add(pot, mast, camHead);
    update = (t) => {
      camHead.rotation.y = Math.sin(t * 1.1) * 0.42;
      recDot.scale.setScalar(Math.sin(t * 6.0) > -0.1 ? 1.0 : 0.35);
    };
  } else if (propId === 'prank_tv_screen') {
    const steelMat = toon('#1e293b');
    const bezelMat = toon('#0f172a');
    const signTex = makeSignTexture('PRANK TV LIVE', 'BIMA CAM #01 · ON AIR', '#090d16', '#f8fafc', '#ef4444');
    disposables.push(signTex);
    const screenMat = new THREE.MeshBasicMaterial({ map: signTex });
    const recBeaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 0.25, 0.25) });
    disposables.push(screenMat, recBeaconMat);

    // Tall outdoor steel broadcast truss posts
    for (const sx of [-1.05, 1.05]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.35, 0.11), steelMat);
      leg.position.set(sx, 1.175, 0);
      leg.castShadow = true;
      addInkOutline(leg, 1.03);
      group.add(leg);
    }

    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.32, 0.16), bezelMat);
    frame.position.set(0, 2.15, 0);
    frame.castShadow = true;
    addInkOutline(frame, 1.02);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.22, 1.12), screenMat);
    screen.position.set(0, 2.15, 0.088);

    const onAirDotL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), recBeaconMat);
    onAirDotL.position.set(-1.05, 2.86, 0.02);
    const onAirDotR = onAirDotL.clone();
    onAirDotR.position.x = 1.05;

    group.add(frame, screen, onAirDotL, onAirDotR);
    update = (t) => {
      const s = Math.sin(t * 6.5) > 0 ? 1.15 : 0.45;
      onAirDotL.scale.setScalar(s);
      onAirDotR.scale.setScalar(s);
    };
  } else if (propId === 'city_bench_planter') {
    const woodMat = toon('#d97706');
    const ironMat = toon('#1e293b');
    const potMat = toon('#64748b');
    const leafMat = toon('#22c55e');

    for (const sx of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.42), ironMat);
      leg.position.set(sx, 0.21, 0);
      leg.castShadow = true;
      addInkOutline(leg, 1.04);
      group.add(leg);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.44), woodMat);
    seat.position.set(0, 0.44, 0.02);
    seat.castShadow = true;
    addInkOutline(seat, 1.03);
    const back = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.34, 0.06), woodMat);
    back.position.set(0, 0.72, -0.18);
    back.rotation.x = -0.12;
    back.castShadow = true;
    addInkOutline(back, 1.03);

    const planter = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42), potMat);
    planter.position.set(0.86, 0.18, 0);
    planter.castShadow = true;
    addInkOutline(planter, 1.03);
    const foliage = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), leafMat);
    foliage.position.set(0.86, 0.46, 0);
    foliage.castShadow = true;
    addInkOutline(foliage, 1.04);

    group.add(seat, back, planter, foliage);
  } else if (propId === 'shock_control_box') {
    const concreteMat = toon('#64748b');
    const metalMat = toon('#475569');
    const rustMat = toon('#78350f');
    const sootMat = toon('#111827');
    const copperMat = toon('#b45309');
    const hazardMat = toon('#facc15');
    const smokeMat = toon('#94a3b8', { transparent: true, opacity: 0.72 });
    const emberMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.35, 0.05) });
    disposables.push(smokeMat, emberMat);

    // Concrete street utility plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.16, 0.66), concreteMat);
    plinth.position.y = 0.08;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    addInkOutline(plinth, 1.02);

    // Steel transformer / shock-control cabinet body
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.32, 0.52), metalMat);
    cabinet.position.set(0, 0.82, 0);
    cabinet.castShadow = true;
    cabinet.receiveShadow = true;
    addInkOutline(cabinet, 1.02);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.58), rustMat);
    roofCap.position.set(0, 1.5, 0);
    roofCap.rotation.z = -0.04;
    addInkOutline(roofCap, 1.025);

    // Charred blast cavity inside cabinet
    const cavity = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.96, 0.12), sootMat);
    cavity.position.set(0, 0.82, 0.22);

    // Scorch smudges & soot streaks up the front & top vents
    for (const [sx, sy, sz, rx, ry] of [
      [-0.22, 1.24, 0.27, 0.28, 0.22],
      [0.18, 1.34, 0.27, 0.34, 0.26],
      [0.05, 0.92, 0.275, 0.24, 0.3],
      [-0.12, 1.56, 0.14, 0.32, 0.08],
    ]) {
      const soot = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), sootMat);
      soot.scale.set(rx, ry, 0.08);
      soot.position.set(sx, sy, sz);
      group.add(soot);
    }

    // Fried coils, dead cracked dial & flickering ember inside open cavity
    for (const cy of [0.58, 0.86, 1.08]) {
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.18, 10), copperMat);
      coil.position.set(-0.18, cy, 0.24);
      coil.rotation.z = 0.18;
      group.add(coil);
    }
    const deadDial = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 14), sootMat);
    deadDial.rotation.x = Math.PI / 2;
    deadDial.position.set(0.2, 1.06, 0.26);
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), emberMat);
    ember.position.set(0.14, 0.72, 0.27);

    // Blown-open crooked left door hanging off hinge with crooked hazard plate
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-0.46, 0.82, 0.26);
    doorGroup.rotation.set(0.08, -1.05, -0.14);
    const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.06, 0.045), rustMat);
    doorPanel.position.set(0.22, 0, 0);
    doorPanel.castShadow = true;
    addInkOutline(doorPanel, 1.03);
    const hazardPlate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.02), hazardMat);
    hazardPlate.position.set(0.22, 0.18, 0.025);
    hazardPlate.rotation.z = 0.24;
    addInkOutline(hazardPlate, 1.04);
    const boltStripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, 0.025), sootMat);
    boltStripe.position.set(0.22, 0.18, 0.03);
    boltStripe.rotation.z = -0.35;
    doorGroup.add(doorPanel, hazardPlate, boltStripe);

    // Snapped dangling cables curling out
    for (const [cx, cz, rz] of [
      [-0.1, 0.28, 0.42],
      [0.24, 0.28, -0.55],
      [0.36, 0.24, -0.28],
    ]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 8), sootMat);
      cable.position.set(cx, 0.44, cz);
      cable.rotation.set(0.35, 0, rz);
      group.add(cable);
    }

    // Animated rising cartoon smoke puffs
    const puffs: THREE.Mesh[] = [];
    for (let i = 0; i < 7; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), smokeMat);
      puffs.push(puff);
      group.add(puff);
    }

    group.add(plinth, cabinet, roofCap, cavity, deadDial, ember, doorGroup);
    update = (t) => {
      ember.scale.setScalar(Math.sin(t * 14) > 0.35 ? 1.1 : 0.2);
      puffs.forEach((puff, idx) => {
        const cycle = (t * 0.55 + idx / puffs.length) % 1;
        puff.position.set(
          Math.sin(t * 1.4 + idx * 1.9) * 0.18 + cycle * 0.16,
          1.12 + cycle * 1.45,
          0.22 + Math.cos(t * 1.1 + idx) * 0.1,
        );
        const s = 0.55 + Math.sin(cycle * Math.PI) * 1.15;
        puff.scale.setScalar(s);
      });
    };
  } else if (propId === 'arcane_grimoire') {
    const grim = buildArcaneGrimoireRig(toonGrad, 'fire', 1.65);
    grim.group.position.y = 0.24;
    group.add(grim.group);
    disposables.push(...grim.disposables);
    update = (t) => {
      grim.update(t, 0.88 + Math.sin(t * 0.9) * 0.1, 0.45);
    };
  } else if (propId === 'magic_wand') {
    const wand = buildMagicWandRig(toonGrad, 'lightning', 1.55);
    wand.group.position.set(0, 0.26, 0);
    wand.group.rotation.z = -0.35;
    group.add(wand.group);
    disposables.push(...wand.disposables);
    update = (t) => {
      wand.update(t, 0.4 + Math.sin(t * 2.2) * 0.25);
    };
  } else if (propId === 'magic_rune_circle') {
    const rune = buildMagicRuneCircleAsset('lightning', 0.62);
    group.add(rune.group);
    disposables.push(...rune.disposables);
    update = rune.update;
  } else if (propId === 'elemental_crystal_orb') {
    const orb = buildElementalCrystalOrbAsset(toonGrad);
    group.add(orb.group);
    disposables.push(...orb.disposables);
    update = orb.update;
  } else if (
    propId === 'magic_fire_orb' ||
    propId === 'magic_water_orb' ||
    propId === 'magic_wind_vortex' ||
    propId === 'magic_earth_spire' ||
    propId === 'magic_lightning_arc'
  ) {
    const elMap = {
      magic_fire_orb: 'fire',
      magic_water_orb: 'water',
      magic_wind_vortex: 'wind',
      magic_earth_spire: 'earth',
      magic_lightning_arc: 'lightning',
    } as const;
    const built = buildElementalOrbAsset(elMap[propId], toonGrad, 1.55);
    built.group.position.y = 0.42;
    group.add(built.group);
    disposables.push(...built.disposables);
    update = (t) => {
      built.group.position.y = 0.42 + Math.sin(t * 2.2) * 0.04;
      built.update(t);
    };
  }

  return { group, update, disposables };
}
