import * as THREE from 'three';

/**
 * Procedural Stylized Body & Head Geometries inspired by:
 * - Faceted / anime turnaround models (sculpted jaw/chin taper, stylized ears,
 *   defined neck & traps, anatomical V-taper & hourglass silhouettes, defined calves,
 *   stylized flared hands & chunky boots).
 *
 * All builders preserve exact coordinate & scale envelopes of Stickman3DRig so
 * CurvedAnimeFaceRig, Expressive3DFaceRig, VerletHairRig, Arm IK, and Outfit builders
 * align flush with zero clipping or z-fighting.
 */

const _geoCache = new Map<string, THREE.BufferGeometry>();

function cachedGeometry(key: string, factory: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = _geoCache.get(key);
  if (!g) {
    g = factory();
    _geoCache.set(key, g);
  }
  return g;
}

/**
 * Sculpted unit-scale anime / stylized cranium compatible with `headMesh.scale.set(HEAD_RX, HEAD_RY, HEAD_RZ)`.
 * - Front eye/mouth region (`z > 0.25, y ∈ [-0.42, 0.72]`) stays strictly flush with the unit sphere
 *   so CurvedAnimeFaceRig, 2D face plates, and Verlet hair anti-clipping stay 100% flush.
 * - Jawline (`y < -0.18`) tapers smoothly to a clean stylized chin with soft cheek planes.
 * - Upper back cranium (`z < -0.1, y > 0.05`) has subtle anime occipital volume for clean side profiles.
 */
export function getStylizedHeadGeometry(): THREE.BufferGeometry {
  return cachedGeometry('stylized_head_v2', () => {
    const geo = new THREE.SphereGeometry(1, 28, 22);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Protect the front face dome where CurvedAnimeFaceRig & face plates attach
      const faceMask =
        THREE.MathUtils.smoothstep(z, 0.22, 0.62) *
        THREE.MathUtils.smoothstep(y, -0.58, -0.25) *
        (1 - THREE.MathUtils.smoothstep(y, 0.58, 0.85));

      // 1. Subtle stylized jaw & chin taper below cheek line (y < -0.14) — carves INWARD cleanly
      if (y < -0.14) {
        const jawT = THREE.MathUtils.clamp((-0.14 - y) / 0.86, 0, 1);
        const jawEase = jawT * jawT;
        const xNarrow = 1.0 - jawEase * 0.24 * (1 - faceMask * 0.45);
        x *= xNarrow;
        if (z < 0) {
          z *= 1.0 - jawEase * 0.16;
        }
        // Subtle stylized chin definition without inflating skull radius
        y -= jawEase * 0.032 * THREE.MathUtils.smoothstep(z, -0.1, 0.6);
      }

      // 2. Keep upper/back cranium strictly <= 0.992 unit radius so Verlet hair caps & drills NEVER clip!
      const len = Math.hypot(x, y, z);
      if (y > -0.15 && len > 0.992) {
        const clampScale = 0.992 / len;
        x *= clampScale;
        y *= clampScale;
        z *= clampScale;
      }

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Sculpted stylized low-poly/anime ear tucked neatly against head side.
 */
export function getStylizedEarGeometry(side: -1 | 1): THREE.BufferGeometry {
  return cachedGeometry(`stylized_ear_${side > 0 ? 'R' : 'L'}_v2`, () => {
    const geo = new THREE.SphereGeometry(1, 10, 8);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const lobeT = THREE.MathUtils.clamp((-y + 0.2) / 1.2, 0, 1);
      const scaleX = 0.021 * (1 - lobeT * 0.25);
      const scaleY = 0.048;
      const scaleZ = 0.031 * (1 - lobeT * 0.32);

      x *= scaleX;
      y *= scaleY;
      z *= scaleZ;

      const flareOut = side * (THREE.MathUtils.clamp(-z / 0.031, -1, 1) * 0.008 + Math.max(0, y / 0.048) * 0.006);
      x += flareOut;

      if (z > 0 && Math.abs(y) < 0.028) {
        z *= 0.78;
      }

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Anatomically tapered stylized neck with subtle trapezius collar flare at base.
 * Oriented along +Y centered around y = 0.095 in neckPivot space.
 */
export function getStylizedNeckGeometry(): THREE.BufferGeometry {
  return cachedGeometry('stylized_neck_v1', () => {
    const height = 0.21;
    const radSegs = 14;
    const hSegs = 8;
    const geo = new THREE.CylinderGeometry(0.052, 0.068, height, radSegs, hSegs, false);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);
      const v = (y + height * 0.5) / height; // 0 = base (traps), 1 = top (under jaw)

      // Smooth concave taper in middle of neck + broader traps flare at base
      const trapFlare = Math.pow(Math.max(0, 1 - v * 2.2), 2);
      const midPinch = 1 - Math.sin(v * Math.PI) * 0.08;
      x *= midPinch * (1 + trapFlare * 0.42);
      z *= midPinch * (1 + trapFlare * 0.16) * 0.94;

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Sculpted anatomical limb segment (upper arm, forearm, thigh, or calf) with smooth
 * hemispherical caps at both ends so joints never show flat seams at extreme bends!
 * Matches the exact total length of `CapsuleGeometry(r, straightLen)` = `straightLen + 2*r`.
 */
export function getSculptedLimbGeometry(
  kind: 'upper_arm' | 'forearm' | 'thigh' | 'calf',
  baseR: number,
  straightLen: number,
): THREE.BufferGeometry {
  const key = `limb_${kind}_${baseR.toFixed(3)}_${straightLen.toFixed(3)}_v1`;
  return cachedGeometry(key, () => {
    const geo = new THREE.CapsuleGeometry(baseR, straightLen, 8, 12);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const halfTotal = straightLen * 0.5 + baseR;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      const y = pos.getY(i);
      let z = pos.getZ(i);

      // u = 0 at top (proximal joint: shoulder/hip/elbow/knee), u = 1 at bottom (distal joint: elbow/knee/wrist/ankle)
      const u = THREE.MathUtils.clamp((halfTotal - y) / Math.max(1e-4, halfTotal * 2), 0, 1);

      let rxMul = 1.0;
      let rzMul = 1.0;
      let zShift = 0;

      if (kind === 'upper_arm') {
        // Deltoid fullness near top, sleek taper toward elbow
        const delt = Math.exp(-Math.pow((u - 0.18) / 0.24, 2)) * 0.22;
        const taper = THREE.MathUtils.lerp(1.06, 0.86, u);
        rxMul = taper + delt;
        rzMul = taper * 0.96 + delt * 0.85;
      } else if (kind === 'forearm') {
        // Athletic brachioradialis fullness near upper-mid forearm, sleek wrist taper
        const muscle = Math.exp(-Math.pow((u - 0.32) / 0.25, 2)) * 0.16;
        const wristTaper = THREE.MathUtils.lerp(1.02, 0.78, Math.pow(u, 1.15));
        rxMul = wristTaper + muscle;
        rzMul = wristTaper * 0.95 + muscle * 0.9;
      } else if (kind === 'thigh') {
        // Full stylized quad/hip taper down to crisp knee (like Spider-Verse & male/female base sheets)
        const quad = Math.exp(-Math.pow((u - 0.28) / 0.30, 2)) * 0.24;
        const taper = THREE.MathUtils.lerp(1.18, 0.82, Math.pow(u, 0.95));
        rxMul = taper + quad * 0.85;
        rzMul = taper * 1.04 + quad;
        zShift = Math.sin(u * Math.PI) * baseR * 0.10;
      } else if (kind === 'calf') {
        // Iconic stylized defined calf curve (higher posterior swell + slender tapered ankle)
        const calfSwell = Math.exp(-Math.pow((u - 0.34) / 0.23, 2));
        const taper = THREE.MathUtils.lerp(0.98, 0.68, Math.pow(u, 1.1));
        rxMul = taper + calfSwell * 0.20;
        rzMul = taper + calfSwell * 0.26;
        // Shift calf fullness slightly posterior (-Z) for authentic side turnaround silhouette!
        zShift = -calfSwell * baseR * 0.22;
      }

      x *= rxMul;
      z = z * rzMul + zShift;
      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Stylized sculpted anime/low-poly hand (rounded palm wedge + subtle sculpted thumb prominence)
 * replacing plain sphere hands while keeping identical pivot origin so held props/IK align cleanly.
 */
export function getStylizedHandGeometry(side: -1 | 1, radius = 0.052): THREE.BufferGeometry {
  const key = `stylized_hand_${side > 0 ? 'R' : 'L'}_${radius.toFixed(3)}_v1`;
  return cachedGeometry(key, () => {
    const geo = new THREE.SphereGeometry(radius, 12, 10);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const nx = x / radius;
      const ny = y / radius;
      const nz = z / radius;

      // Palm silhouette: slightly flattened across palm thickness (X), elongated fingers downward (-Y)
      x *= 0.72;
      y *= 1.18;
      z *= 0.96;

      // Subtle flared mitten/finger taper toward fingertips (-Y)
      if (ny < 0) {
        const fingerT = Math.min(1, -ny);
        z *= 1.0 + Math.sin(fingerT * Math.PI) * 0.14;
        x *= 1.0 - fingerT * 0.18;
      }

      // Sculpted forward-inner thumb bump (+Z, inward -side * X)
      const inward = -side * nx;
      const thumbMask =
        THREE.MathUtils.smoothstep(nz, 0.15, 0.85) *
        THREE.MathUtils.smoothstep(inward, -0.1, 0.7) *
        Math.exp(-Math.pow((ny + 0.08) / 0.55, 2));
      z += thumbMask * radius * 0.42;
      x += -side * thumbMask * radius * 0.24;

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Sculpted anatomical pelvis / hip saddle block anchored at hipPivot.
 * Smoothly bridges torso waist into left/right thigh sockets so there is never a thin gap
 * and morphs cleanly between narrow athletic V-taper hips and flared feminine silhouettes!
 */
export function getStylizedPelvisGeometry(): THREE.BufferGeometry {
  return cachedGeometry('stylized_pelvis_v1', () => {
    const geo = new THREE.SphereGeometry(1, 16, 12);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Base pelvis dimensions (matches standard hip width ~0.135 halfX, height ~0.095, depth ~0.105)
      const upperT = THREE.MathUtils.clamp((y + 0.2) / 1.2, 0, 1);
      const lowerT = THREE.MathUtils.clamp((-y + 0.1) / 1.1, 0, 1);

      // Taper slightly narrower at waist top and bevel inward toward groin at bottom
      const waistTaper = 1 - upperT * 0.16;
      const groinTaper = 1 - lowerT * lowerT * 0.28;

      x *= 0.132 * waistTaper * groinTaper;
      y *= 0.092;
      z *= 0.102 * (1 - upperT * 0.12);

      // Slight stylized glute curve at back (-Z)
      if (z < 0) {
        const backCurve = Math.exp(-Math.pow((y + 0.01) / 0.065, 2));
        z -= backCurve * 0.016;
      }

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Sculpted anatomical shoulder deltoid cap (teardrop shoulder swell blending upper torso to upper arm).
 */
export function getStylizedDeltoidGeometry(side: -1 | 1): THREE.BufferGeometry {
  return cachedGeometry(`stylized_deltoid_${side > 0 ? 'R' : 'L'}_v1`, () => {
    const geo = new THREE.SphereGeometry(0.052, 12, 10);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Elongate slightly downward along outer deltoid and taper smoothly
      const downT = THREE.MathUtils.clamp(-y / 0.052, 0, 1);
      y *= 1.26;
      x *= 1.05 - downT * 0.18;
      z *= 0.98 - downT * 0.12;
      // Nudge slightly outward on upper cap for clean heroic shoulder corner
      if (y > 0) {
        x += side * (y / 0.065) * 0.008;
      }

      pos.setXYZ(i, x, y, z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  });
}
