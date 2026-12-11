import * as THREE from 'three';

const cachedToonGradients = new Map<string, THREE.DataTexture>();

export function createToonGradient(steps: number[] = [115, 190, 255]): THREE.DataTexture {
  const key = steps.join(',');
  const existing = cachedToonGradients.get(key);
  if (existing) return existing;

  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    const v = steps[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  tex.userData.isSharedResource = true;
  cachedToonGradients.set(key, tex);
  return tex;
}

export const sharedOutlineResolution: THREE.IUniform<THREE.Vector2> = {
  value: new THREE.Vector2(540, 960),
};

export const sharedOutlineBoilTime: THREE.IUniform<number> = { value: 0 };
export const sharedOutlineBoilAmp: THREE.IUniform<number> = { value: 0 };

export function updateOutlineViewportResolution(width: number, height: number): void {
  sharedOutlineResolution.value.set(Math.max(1, width), Math.max(1, height));
}

export function updateOutlineBoilState(timeSec: number, boilAmp: number): void {
  sharedOutlineBoilTime.value = Math.floor(timeSec * 12) / 12;
  sharedOutlineBoilAmp.value = boilAmp;
}

const smoothOutlineGeomCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

function buildSmoothOutlineGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const cached = smoothOutlineGeomCache.get(src);
  if (cached) return cached;

  const posAttr = src.getAttribute('position');
  const normAttr = src.getAttribute('normal');
  if (!posAttr || !normAttr || posAttr.count > 6000) {
    return src;
  }
  const geom = src.clone();
  const pos = geom.getAttribute('position');
  const accum = new Map<string, [number, number, number]>();

  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 2000)}_${Math.round(pos.getY(i) * 2000)}_${Math.round(pos.getZ(i) * 2000)}`;
    const nx = normAttr.getX(i);
    const ny = normAttr.getY(i);
    const nz = normAttr.getZ(i);
    const cur = accum.get(key);
    if (cur) {
      cur[0] += nx;
      cur[1] += ny;
      cur[2] += nz;
    } else {
      accum.set(key, [nx, ny, nz]);
    }
  }

  const smoothNormals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 2000)}_${Math.round(pos.getY(i) * 2000)}_${Math.round(pos.getZ(i) * 2000)}`;
    const sum = accum.get(key)!;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    smoothNormals[i * 3] = sum[0] / len;
    smoothNormals[i * 3 + 1] = sum[1] / len;
    smoothNormals[i * 3 + 2] = sum[2] / len;
  }
  geom.setAttribute('normal', new THREE.BufferAttribute(smoothNormals, 3));
  geom.userData.isSharedResource = true;
  smoothOutlineGeomCache.set(src, geom);
  return geom;
}

const outlineMatPool = new Map<string, THREE.ShaderMaterial>();
const _outlineColorScratch = new THREE.Color();

export function createScreenSpaceOutlineMaterial(
  widthPx = 2.5,
  colorHex: THREE.ColorRepresentation = 0x16121e,
  perMeshBoilAmp?: number,
): THREE.ShaderMaterial {
  _outlineColorScratch.set(colorHex);
  const boilKey = perMeshBoilAmp !== undefined ? `_b${perMeshBoilAmp.toFixed(2)}` : '';
  const key = `${widthPx.toFixed(2)}_${_outlineColorScratch.getHexString()}${boilKey}`;
  const pooled = outlineMatPool.get(key);
  if (pooled) return pooled;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uOutlineColor: { value: _outlineColorScratch.clone() },
      uOutlineWidthPixels: { value: widthPx },
      uViewportResolution: sharedOutlineResolution,
      uBoilTime: sharedOutlineBoilTime,
      uBoilAmp:
        perMeshBoilAmp !== undefined
          ? { value: perMeshBoilAmp }
          : sharedOutlineBoilAmp,
    },
    side: THREE.BackSide,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    vertexShader: /* glsl */ `
      uniform float uOutlineWidthPixels;
      uniform vec2 uViewportResolution;
      uniform float uBoilTime;
      uniform float uBoilAmp;
      void main() {
        vec3 p = position;
        if (uBoilAmp > 0.0001) {
          float phase = uBoilTime * 19.3;
          float n1 = sin(p.x * 38.0 + p.y * 27.0 + phase);
          float n2 = cos(p.y * 44.0 - p.z * 31.0 + phase * 1.37);
          p += normal * (n1 * 0.5 + n2 * 0.5) * uBoilAmp;
        }
        vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vec3 viewNormal = normalize(normalMatrix * normal);
        vec4 clipNormal = projectionMatrix * vec4(viewNormal, 0.0);
        vec2 screenNormal = clipNormal.xy;
        float len = length(screenNormal);
        if (len > 0.0001) {
          screenNormal /= len;
          float boilPx = uOutlineWidthPixels * (1.0 + uBoilAmp * 18.0 * sin(p.y * 25.0 + uBoilTime * 15.0));
          vec2 offset = screenNormal * (boilPx / uViewportResolution) * (2.0 * clipPosition.w);
          clipPosition.xy += offset;
        }
        gl_Position = clipPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uOutlineColor;
      void main() {
        gl_FragColor = vec4(uOutlineColor, 1.0);
      }
    `,
  });
  mat.userData.isSharedResource = true;
  outlineMatPool.set(key, mat);
  return mat;
}

export function addScreenSpaceOutline(
  mesh: THREE.Mesh,
  widthPx = 2.5,
  colorHex: THREE.ColorRepresentation = 0x16121e,
): THREE.Mesh {
  const outlineMat = createScreenSpaceOutlineMaterial(widthPx, colorHex);
  const outlineGeom = buildSmoothOutlineGeometry(mesh.geometry);
  const outline = new THREE.Mesh(outlineGeom, outlineMat);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.userData.isInkOutline = true;
  mesh.add(outline);
  return outline;
}

export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 1.045,
  colorHex: THREE.ColorRepresentation = 0x16121e,
): THREE.Mesh {
  const widthPx =
    thickness >= 1.5
      ? thickness
      : THREE.MathUtils.clamp(1.6 + (thickness - 1.0) * 20, 1.8, 3.4);
  return addScreenSpaceOutline(mesh, widthPx, colorHex);
}

export interface PetriShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uMoldGrowth: THREE.IUniform<number>;
  uZoneRadius: THREE.IUniform<number>;
  uBacteriaGrowth: THREE.IUniform<number>;
  uWavePulse: THREE.IUniform<number>;
  uThermalMix: THREE.IUniform<number>;
}

export function createPetriDishShaderMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: PetriShaderUniforms;
} {
  const uniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 1 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0.5 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMoldGrowth;
      uniform float uZoneRadius;
      uniform float uBacteriaGrowth;
      uniform float uWavePulse;
      uniform float uThermalMix;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 0.99) discard;

        // Agar base: subtle cool vs warm thermal tint + radial glass depth
        vec3 coolAgar = vec3(0.76, 0.89, 0.96);
        vec3 warmAgar = vec3(0.95, 0.88, 0.72);
        vec3 agarColor = mix(coolAgar, warmAgar, uThermalMix);
        agarColor *= 0.92 + 0.08 * (1.0 - r * r);

        // Mold colony offset slightly off-center for organic composition
        vec2 moldCenter = vec2(-0.18, 0.14);
        float dMold = length(p - moldCenter);
        float organicEdge = (fbm(p * 7.5 + vec2(0.4, 0.7)) - 0.5) * 0.12;
        float moldLimit = uMoldGrowth * 0.27;
        float moldMask = 1.0 - smoothstep(moldLimit - 0.03, moldLimit + 0.02, dMold + organicEdge);

        // Inhibition zone ring around the mold (crystal clear area!)
        float zoneLimit = max(moldLimit + 0.02, uZoneRadius * 0.64);
        float insideZone = 1.0 - smoothstep(zoneLimit - 0.04, zoneLimit + 0.04, dMold);

        // Glowing antimicrobial barrier ripple
        float ringWave = 0.0;
        if (uZoneRadius > 0.05) {
          float wavePos = mix(moldLimit, zoneLimit, fract(uTime * 0.55));
          float ringDist = abs(dMold - wavePos);
          ringWave = exp(-ringDist * 38.0) * (1.0 - fract(uTime * 0.55)) * uWavePulse;
        }
        float perimeterHalo = exp(-abs(dMold - zoneLimit) * 26.0) * step(0.05, uZoneRadius);

        // Golden Staphylococcus bacteria dots scattered in outer region
        vec2 cellUv = p * 9.5;
        vec2 cellId = floor(cellUv);
        vec2 cellF = fract(cellUv) - 0.5;
        float rnd = hash(cellId);
        vec2 jitter = vec2(hash(cellId + 3.1), hash(cellId + 7.4)) - 0.5;
        float dotDist = length(cellF - jitter * 0.45);
        float dotSize = (0.14 + 0.16 * rnd) * uBacteriaGrowth;
        float dotMask = (1.0 - smoothstep(dotSize - 0.04, dotSize + 0.02, dotDist)) * step(0.32, rnd);
        // Keep bacteria strictly outside the inhibition zone & dish rim
        dotMask *= (1.0 - insideZone) * (1.0 - smoothstep(0.84, 0.95, r));

        // Cel-shaded bacteria color (gold/amber)
        vec3 bacteriaCol = mix(vec3(0.92, 0.58, 0.08), vec3(1.15, 0.85, 0.25), rnd);
        vec3 col = mix(agarColor, bacteriaCol, dotMask);

        // Clean crystal tint inside the inhibition zone
        vec3 clearZoneTint = vec3(0.82, 0.98, 1.05);
        col = mix(col, clearZoneTint, insideZone * uZoneRadius * 0.42);

        // Blue-green Penicillium mold with cel ring & bloomable edge
        float moldRadial = clamp(dMold / max(0.001, moldLimit), 0.0, 1.0);
        vec3 moldCore = vec3(0.05, 0.46, 0.44);
        vec3 moldMid = vec3(0.09, 0.78, 0.66);
        vec3 moldRim = vec3(0.55, 1.35, 1.25); // >1.0 triggers crisp UnrealBloom!
        vec3 moldCol = mix(moldCore, moldMid, step(0.42, moldRadial));
        moldCol = mix(moldCol, moldRim, smoothstep(0.76, 0.98, moldRadial));
        col = mix(col, moldCol, moldMask);

        // Add glowing inhibition wave & halo
        col += vec3(0.25, 1.15, 1.05) * (ringWave * 0.95 + perimeterHalo * 0.55);

        // Cel-shaded glass rim highlight
        float rimHighlight = smoothstep(0.89, 0.96, r) * 0.32;
        col += vec3(0.8, 0.92, 1.0) * rimHighlight;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  return { material, uniforms };
}

export interface BackdropShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTopColor: THREE.IUniform<THREE.Color>;
  uHorizonColor: THREE.IUniform<THREE.Color>;
  uTime: THREE.IUniform<number>;
  uCloudOpacity: THREE.IUniform<number>;
  uSunDir: THREE.IUniform<THREE.Vector3>;
}

export function createBackdropShader(
  topColor = '#284b8c',
  horizonColor = '#b7d4ee',
  opts?: { cloudOpacity?: number; sunDir?: THREE.Vector3 },
): {
  material: THREE.ShaderMaterial;
  uniforms: BackdropShaderUniforms;
} {
  const uniforms: BackdropShaderUniforms = {
    uTopColor: { value: new THREE.Color(topColor) },
    uHorizonColor: { value: new THREE.Color(horizonColor) },
    uTime: { value: 0 },
    uCloudOpacity: { value: opts?.cloudOpacity ?? 0.92 },
    uSunDir: {
      value: (opts?.sunDir ?? new THREE.Vector3(-0.48, 0.34, -0.81)).clone().normalize(),
    },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vLocalDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vLocalDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform float uTime;
      uniform float uCloudOpacity;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      varying vec3 vLocalDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.04 + vec2(17.1, 31.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vLocalDir);
        float elev = clamp(dir.y, -0.25, 1.0);
        float h = clamp((elev + 0.10) / 0.92, 0.0, 1.0);
        vec3 skyCol = mix(uHorizonColor, uTopColor, smoothstep(0.0, 0.85, h));

        // Detect day vs night from sky luminance
        float skyLuma = dot(uTopColor, vec3(0.299, 0.587, 0.114));
        float dayFactor = smoothstep(0.14, 0.34, skyLuma);

        // Warm horizon atmospheric glow
        float horizonGlow = exp(-abs(dir.y - 0.02) * 8.5) * 0.24 * dayFactor;
        skyCol += mix(uHorizonColor, vec3(1.0, 0.94, 0.82), 0.55) * horizonGlow;

        // Soft sun disc + halo during daytime/golden hour
        vec3 sunD = normalize(uSunDir);
        float sunDot = max(dot(dir, sunD), 0.0);
        float sunHalo = pow(sunDot, 12.0) * 0.28 + pow(sunDot, 96.0) * 0.52;
        float sunDisc = smoothstep(0.9965, 0.9988, sunDot);
        vec3 sunTint = mix(vec3(1.0, 0.86, 0.62), vec3(1.0, 0.98, 0.92), smoothstep(0.2, 0.6, sunD.y));
        skyCol += sunTint * (sunHalo + sunDisc * 1.15) * dayFactor;

        // Subtle twinkling stars when sky is dark (night scenes)
        float nightFactor = 1.0 - dayFactor;
        if (nightFactor > 0.02 && dir.y > 0.04) {
          vec2 starUv = dir.xz / (dir.y + 0.25) * 42.0;
          vec2 cell = floor(starUv);
          vec2 f = fract(starUv) - 0.5;
          float rnd = hash21(cell);
          if (rnd > 0.955) {
            float twinkle = 0.65 + 0.35 * sin(uTime * (2.5 + rnd * 4.0) + rnd * 40.0);
            float star = smoothstep(0.14, 0.02, length(f)) * twinkle * smoothstep(0.04, 0.28, dir.y);
            skyCol += vec3(0.88, 0.94, 1.0) * star * nightFactor;
          }
        }

        // Animated layered procedural clouds projected across upper sky hemisphere
        if (uCloudOpacity > 0.01 && dir.y > 0.01) {
          vec2 skyPlane = dir.xz / (dir.y + 0.20);
          vec2 wind1 = vec2(uTime * 0.018, uTime * 0.007);
          vec2 wind2 = vec2(uTime * 0.032, -uTime * 0.011);

          // Main fluffy cumulus layer with slight 2-step cel-shaded volume
          float n1 = fbm(skyPlane * 1.15 + wind1);
          float nDetail = fbm(skyPlane * 2.75 - wind1 * 1.4 + vec2(4.2, 1.9));
          float density = n1 * 0.72 + nDetail * 0.28;
          float cloudMask = smoothstep(0.47, 0.68, density);

          // Sun-shifted density sample for sunlit cloud tops vs cool shaded bellies
          vec2 sunOff = sunD.xz * 0.14;
          float nLit = fbm((skyPlane + sunOff) * 1.15 + wind1) * 0.72 + nDetail * 0.28;
          float selfShadow = clamp((density - nLit) * 3.8 + 0.55, 0.0, 1.0);
          float celLight = smoothstep(0.28, 0.72, selfShadow);

          // Secondary high-altitude wispy clouds
          float cirrus = fbm(skyPlane * 2.2 + wind2 + vec2(11.3, 6.4));
          float cirrusMask = smoothstep(0.56, 0.80, cirrus) * 0.42;

          // Fade clouds smoothly near the horizon so they never clip harshly
          float horizonFade = smoothstep(0.015, 0.22, dir.y) * smoothstep(0.99, 0.35, length(skyPlane) * 0.12);

          vec3 cloudBright = mix(
            mix(uHorizonColor * 0.65, vec3(0.42, 0.50, 0.68), 0.4),
            mix(vec3(1.0, 0.99, 0.97), sunTint, 0.22 + pow(sunDot, 4.0) * 0.35),
            dayFactor
          );
          vec3 cloudShadow = mix(
            uTopColor * 0.85,
            mix(uTopColor, uHorizonColor, 0.55) * 0.88 + vec3(0.08, 0.10, 0.14),
            dayFactor
          );

          vec3 cumulusCol = mix(cloudShadow, cloudBright, celLight);
          float finalAlpha = clamp((cloudMask * 0.92 + cirrusMask) * horizonFade * uCloudOpacity, 0.0, 0.96);
          skyCol = mix(skyCol, cumulusCol, finalAlpha);
        }

        gl_FragColor = vec4(skyCol, 1.0);
      }
    `,
  });

  return { material, uniforms };
}

export interface ReflectiveMirrorUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uSkyTop: THREE.IUniform<THREE.Color>;
  uSkyHorizon: THREE.IUniform<THREE.Color>;
  uFloorColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uKeyLightDir: THREE.IUniform<THREE.Vector3>;
  uKeyLightColor: THREE.IUniform<THREE.Color>;
  uTint: THREE.IUniform<THREE.Color>;
  uReflectivity: THREE.IUniform<number>;
}

export function createMirrorReflectiveShaderMaterial(opts?: {
  skyTop?: string;
  skyHorizon?: string;
  floorColor?: string;
  accentColor?: string;
  tint?: string;
  reflectivity?: number;
}): {
  material: THREE.ShaderMaterial;
  uniforms: ReflectiveMirrorUniforms;
} {
  const uniforms: ReflectiveMirrorUniforms = {
    uTime: { value: 0 },
    uSkyTop: { value: new THREE.Color(opts?.skyTop ?? '#334155') },
    uSkyHorizon: { value: new THREE.Color(opts?.skyHorizon ?? '#94a3b8') },
    uFloorColor: { value: new THREE.Color(opts?.floorColor ?? '#5c6472') },
    uAccentColor: { value: new THREE.Color(opts?.accentColor ?? '#f97316') },
    uKeyLightDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uKeyLightColor: { value: new THREE.Color('#ffe7bd') },
    uTint: { value: new THREE.Color(opts?.tint ?? '#c8e0f0') },
    uReflectivity: { value: opts?.reflectivity ?? 0.84 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFloorColor;
      uniform vec3 uAccentColor;
      uniform vec3 uKeyLightDir;
      uniform vec3 uKeyLightColor;
      uniform vec3 uTint;
      uniform float uReflectivity;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);

        // 1. Reflected environment split: ceiling/walls above horizon vs tiled studio floor below
        float upMix = smoothstep(-0.04, 0.55, R.y);
        vec3 upperEnv = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.78, max(0.0, R.y)));

        // Subtle perspective floor-tile reflection in lower hemisphere
        float floorDepth = max(0.22, -R.y);
        vec2 floorCoord = R.xz / floorDepth;
        float tileGrid = smoothstep(0.42, 0.48, abs(fract(floorCoord.x * 0.55) - 0.5))
                       + smoothstep(0.42, 0.48, abs(fract(floorCoord.y * 0.55) - 0.5));
        vec3 lowerEnv = mix(uFloorColor * 0.72, uFloorColor * 0.92, 1.0 - clamp(tileGrid, 0.0, 1.0) * 0.35);

        vec3 envColor = mix(lowerEnv, upperEnv, upMix);

        // 2. Reflected overhead studio LED light strips
        float ceilBand1 = exp(-abs(R.y - 0.52) * 16.0) * smoothstep(0.85, 0.15, abs(R.x));
        float ceilBand2 = exp(-abs(R.y - 0.28) * 20.0) * smoothstep(0.95, 0.25, abs(R.x));
        envColor += vec3(0.95, 0.98, 1.06) * (ceilBand1 * 0.42 + ceilBand2 * 0.22);

        // Subtle warm/accent horizon band reflection
        float horizonGlow = exp(-abs(R.y) * 9.0);
        envColor = mix(envColor, uAccentColor * 0.85 + vec3(0.25), horizonGlow * 0.2);

        // 3. Directional key-light specular reflection
        vec3 L = normalize(uKeyLightDir);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 42.0);
        envColor += uKeyLightColor * spec * 0.55;

        // 4. View-parallax architectural glass sheen streaks + subtle shimmer
        float diag = vUv.x * 0.75 + vUv.y * 0.45 + dot(V.xy, vec2(0.16, -0.08)) + sin(uTime * 0.35) * 0.012;
        float sheenA = smoothstep(0.065, 0.01, abs(fract(diag * 1.15) - 0.32));
        float sheenB = smoothstep(0.032, 0.006, abs(fract(diag * 1.15) - 0.41));
        vec3 glassSheen = vec3(0.92, 0.97, 1.05) * (sheenA * 0.22 + sheenB * 0.14);

        // 5. Fresnel rim reflectivity + crisp inner glass edge bevel
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
        float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float innerBevel = 1.0 - smoothstep(0.0, 0.025, edgeDist);

        vec3 baseMirror = mix(uTint * 0.68, envColor, uReflectivity);
        vec3 col = baseMirror + glassSheen + mix(uTint, vec3(1.0), 0.5) * (fresnel * 0.28 + innerBevel * 0.24);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  material.userData.isReflectiveMirror = true;
  material.userData.mirrorUniforms = uniforms;

  return { material, uniforms };
}

/**
 * Translucent architectural reflective glass shader (classroom windows, corridor glass,
 * exterior school facade windows). Auto-updates via StageSimulation reflectiveMirrors!
 */
export function createReflectiveGlassShaderMaterial(opts?: {
  tint?: string;
  baseAlpha?: number;
  reflectivity?: number;
  opaque?: boolean;
}): {
  material: THREE.ShaderMaterial;
  uniforms: ReflectiveMirrorUniforms & { uBaseAlpha: THREE.IUniform<number> };
} {
  const opaque = Boolean(opts?.opaque);
  const uniforms: ReflectiveMirrorUniforms & { uBaseAlpha: THREE.IUniform<number> } = {
    uTime: { value: 0 },
    uSkyTop: { value: new THREE.Color('#6ca8e6') },
    uSkyHorizon: { value: new THREE.Color('#e6f2ff') },
    uFloorColor: { value: new THREE.Color('#8c96a5') },
    uAccentColor: { value: new THREE.Color('#ffe5b4') },
    uKeyLightDir: { value: new THREE.Vector3(-0.5, 0.7, -0.2).normalize() },
    uKeyLightColor: { value: new THREE.Color('#fff2d6') },
    uTint: { value: new THREE.Color(opts?.tint ?? '#bae6fd') },
    uReflectivity: { value: opts?.reflectivity ?? 0.78 },
    uBaseAlpha: { value: opaque ? 1.0 : (opts?.baseAlpha ?? 0.34) },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: !opaque,
    depthWrite: opaque,
    side: opaque ? THREE.FrontSide : THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFloorColor;
      uniform vec3 uAccentColor;
      uniform vec3 uKeyLightDir;
      uniform vec3 uKeyLightColor;
      uniform vec3 uTint;
      uniform float uReflectivity;
      uniform float uBaseAlpha;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);

        // Sky + animated cloud reflection across glass surface
        float upMix = smoothstep(-0.08, 0.55, R.y);
        vec3 skyRefl = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.85, max(0.0, R.y)));
        vec2 cloudUv = R.xz / (abs(R.y) + 0.35) * 1.4 + vec2(uTime * 0.04, uTime * 0.015);
        float cloudWisp = smoothstep(0.48, 0.78, vnoise(cloudUv) * 0.65 + vnoise(cloudUv * 2.2) * 0.35);
        float dayness = smoothstep(0.12, 0.35, dot(uSkyTop, vec3(0.299, 0.587, 0.114)));
        skyRefl = mix(skyRefl, vec3(1.0, 0.99, 0.97), cloudWisp * 0.45 * dayness * smoothstep(-0.05, 0.35, R.y));

        vec3 env = mix(uFloorColor * 0.78, skyRefl, upMix);

        // Specular sun glint + crisp diagonal toon window sheen streaks
        vec3 L = normalize(uKeyLightDir);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 48.0);
        float diag = (vWorldPos.x * 0.32 + vWorldPos.z * 0.32 + vWorldPos.y * 0.55) + dot(V.xz, vec2(0.22, -0.14));
        float streak1 = smoothstep(0.09, 0.015, abs(fract(diag * 0.65) - 0.35));
        float streak2 = smoothstep(0.045, 0.008, abs(fract(diag * 0.65) - 0.46));

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);
        vec3 col = mix(uTint * 0.78, env, uReflectivity);
        col += uKeyLightColor * spec * 0.75;
        col += vec3(0.95, 0.98, 1.0) * (streak1 * 0.28 + streak2 * 0.18 + fresnel * 0.34);

        float alpha = clamp(uBaseAlpha + fresnel * 0.42 + streak1 * 0.18 + spec * 0.35, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  material.userData.isReflectiveMirror = true;
  material.userData.mirrorUniforms = uniforms;
  return { material, uniforms };
}

/**
 * Polished cel-metallic reflective gold/chrome shader (trophies, metallic fixtures).
 * Auto-updates via StageSimulation reflectiveMirrors!
 */
export function createReflectiveMetalShaderMaterial(opts?: {
  baseColor?: string;
  highlightColor?: string;
  reflectivity?: number;
}): {
  material: THREE.ShaderMaterial;
  uniforms: ReflectiveMirrorUniforms;
} {
  const uniforms: ReflectiveMirrorUniforms = {
    uTime: { value: 0 },
    uSkyTop: { value: new THREE.Color('#8ec5fc') },
    uSkyHorizon: { value: new THREE.Color('#fff1d6') },
    uFloorColor: { value: new THREE.Color('#7c5a1f') },
    uAccentColor: { value: new THREE.Color('#fef08a') },
    uKeyLightDir: { value: new THREE.Vector3(-0.5, 0.72, -0.2).normalize() },
    uKeyLightColor: { value: new THREE.Color('#fff5d6') },
    uTint: { value: new THREE.Color(opts?.baseColor ?? '#f59e0b') },
    uReflectivity: { value: opts?.reflectivity ?? 0.72 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;
      uniform vec3 uFloorColor;
      uniform vec3 uAccentColor;
      uniform vec3 uKeyLightDir;
      uniform vec3 uKeyLightColor;
      uniform vec3 uTint;
      uniform float uReflectivity;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        vec3 L = normalize(uKeyLightDir);

        // Stepped cel-metallic diffuse + anisotropic reflection bands
        float ndl = dot(N, L) * 0.5 + 0.5;
        float celDiff = smoothstep(0.28, 0.34, ndl) * 0.45 + smoothstep(0.62, 0.68, ndl) * 0.35 + 0.28;

        // Environment reflection tinted by metal color
        float envBand = smoothstep(-0.15, 0.45, R.y);
        vec3 envRefl = mix(uTint * 0.42, mix(uSkyHorizon, uSkyTop, max(0.0, R.y)) * (uTint * 1.15 + vec3(0.18)), envBand);

        // Crisp stylized specular bands + moving sparkle glint
        vec3 H = normalize(L + V);
        float specTight = smoothstep(0.92, 0.96, max(dot(N, H), 0.0));
        float specBroad = pow(max(dot(N, H), 0.0), 18.0) * 0.55;
        float glint = smoothstep(0.94, 0.99, sin(R.x * 5.0 + R.y * 4.0 + uTime * 1.6)) * 0.32;
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

        vec3 col = mix(uTint * celDiff, envRefl, uReflectivity * 0.65);
        col += uKeyLightColor * (specBroad + specTight * 0.85 + glint);
        col += mix(uTint, vec3(1.0, 0.97, 0.82), 0.6) * fresnel * 0.42;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  material.userData.isReflectiveMirror = true;
  material.userData.mirrorUniforms = uniforms;
  return { material, uniforms };
}


