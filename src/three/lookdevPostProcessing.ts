import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  DEFAULT_LOOKDEV_CONFIG,
  isLookdevNeutral,
  LookdevConfig,
} from '../story/cinemaGrammar';
import type { CameraFocusContext } from './cameraMath';

/**
 * Single-pass Color Grading & Radial Vignette shader.
 * Guaranteed exact mathematical identity at neutral defaults:
 * exposure = 1.0, contrast = 1.0, saturation = 1.0, warmth = 0.0, vignette = 0.0
 */
const LookdevGradingShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uExposure: { value: 1.0 },
    uContrast: { value: 1.0 },
    uSaturation: { value: 1.0 },
    uWarmth: { value: 0.0 },
    uVignette: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;

      // 1. Exposure multiplier (linear space before OutputPass tone-mapping)
      c *= uExposure;

      // 2. Warmth / cool tint shift (preserves neutral grey when uWarmth == 0.0)
      vec3 tempGain = vec3(1.0 + uWarmth * 0.42, 1.0 + uWarmth * 0.06, 1.0 - uWarmth * 0.48);
      c *= max(tempGain, vec3(0.35));

      // 3. Mid-pivot contrast
      c = max(vec3(0.0), (c - 0.18) * uContrast + 0.18);

      // 4. Luma-preserving saturation
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, uSaturation);

      // 5. Smooth radial vignette (exact 1.0 when uVignette == 0.0)
      if (uVignette > 0.001) {
        vec2 centered = (vUv - 0.5) * vec2(1.0, 1.15);
        float dist = length(centered);
        float vig = smoothstep(0.32, 0.92, dist);
        c *= mix(1.0, 1.0 - uVignette * 0.72, vig);
      }

      gl_FragColor = vec4(max(c, vec3(0.0)), tex.a);
    }
  `,
};

/**
 * Selective Time-Rewind Ripple & Monochrome ShaderPass:
 * - Expands a crisp dual-ring refractive shockwave from uCenter (aspect-corrected circle).
 * - Turns the entire world behind the ripple wavefront into high-contrast comic B&W.
 * - Keeps the protagonist (marked white in tExemptMask with full depth occlusion) in 100% vivid color!
 */
const TimeRewindShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tExemptMask: { value: null as THREE.Texture | null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 9 / 16 },
    uRippleRadius: { value: 0.0 },
    uRippleStrength: { value: 0.0 },
    uDesaturate: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tExemptMask;
    uniform vec2 uCenter;
    uniform float uAspect;
    uniform float uRippleRadius;
    uniform float uRippleStrength;
    uniform float uDesaturate;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 delta = vUv - uCenter;
      vec2 aspectDelta = vec2(delta.x * uAspect, delta.y);
      float dist = length(aspectDelta);
      vec2 dir = dist > 0.0001 ? (aspectDelta / dist) : vec2(0.0, 1.0);

      // Exempt mask for MC Superpower Time (1.0 = vivid protagonist, 0.0 = world)
      float exemptMask = texture2D(tExemptMask, vUv).r;
      float exemptBlend = smoothstep(0.22, 0.72, exemptMask);

      // Dual concentric refractive shockwave rings
      float ring1Dist = dist - uRippleRadius;
      float ring1 = exp(-pow(ring1Dist / 0.052, 2.0)) * uRippleStrength;
      float ring2Dist = dist - max(0.0, uRippleRadius - 0.145);
      float ring2 = exp(-pow(ring2Dist / 0.038, 2.0)) * uRippleStrength * 0.58 * step(0.10, uRippleRadius);

      // Refractive wave UV offset (world warps dramatically; protagonist stays razor sharp)
      float waveDisp = (sin(ring1Dist * 52.0 - uTime * 3.0) * ring1 + sin(ring2Dist * 44.0) * ring2) * 0.026;
      vec2 uvOffset = vec2(dir.x / max(uAspect, 0.2), dir.y) * waveDisp * (1.0 - exemptBlend);
      vec2 worldUv = clamp(vUv + uvOffset, 0.001, 0.999);

      // Crisp unwarped protagonist sample
      vec4 baseTex = texture2D(tDiffuse, vUv);

      // World sample with subtle chromatic split along the ripple crest
      float chroma = (ring1 + ring2 * 0.65) * 0.009 * (1.0 - exemptBlend);
      vec2 chromaShift = vec2(dir.x / max(uAspect, 0.2), dir.y) * chroma;
      vec3 worldCol;
      if (chroma > 0.0002) {
        worldCol.r = texture2D(tDiffuse, clamp(worldUv + chromaShift, 0.001, 0.999)).r;
        worldCol.g = texture2D(tDiffuse, worldUv).g;
        worldCol.b = texture2D(tDiffuse, clamp(worldUv - chromaShift, 0.001, 0.999)).b;
      } else {
        worldCol = texture2D(tDiffuse, worldUv).rgb;
      }

      // World turns black & white behind the expanding ripple wavefront
      float insideWave = (1.0 - smoothstep(uRippleRadius - 0.055, uRippleRadius + 0.025, dist)) * uDesaturate;
      float luma = dot(worldCol, vec3(0.299, 0.587, 0.114));
      // Graphic high-contrast comic monochrome
      float bw = clamp((luma - 0.16) * 1.22 + 0.16, 0.0, 1.0);
      vec3 worldMono = vec3(bw);
      vec3 worldFinal = mix(worldCol, worldMono, insideWave);

      // Subtle dramatic corner darkening while time is stopped/rewinding so vivid MC pops
      float edgeVig = smoothstep(0.42, 1.25, dist) * insideWave * 0.20 * (1.0 - exemptBlend);
      worldFinal *= (1.0 - edgeVig);

      // Crisp luminous shockwave wavefront crest
      float ringGlow = (ring1 * 0.48 + ring2 * 0.24) * (1.0 - exemptBlend * 0.72);
      worldFinal += vec3(0.94, 0.97, 1.0) * ringGlow;

      // Composite vivid protagonist seamlessly over B&W world
      vec3 finalRgb = mix(worldFinal, baseTex.rgb, exemptBlend);
      gl_FragColor = vec4(max(finalRgb, vec3(0.0)), baseTex.a);
    }
  `,
};

function smootherstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export interface TimeRewindRenderInput {
  active: boolean;
  desaturate: number;
  rippleRadius: number;
  rippleStrength: number;
  rippleCenterUv: THREE.Vector2;
  time: number;
  exemptObject: THREE.Object3D | null;
}

export interface LookdevRenderParams {
  bloomEnabled: boolean;
  bloomStrength: number;
  isFinale: boolean;
  lookdev?: LookdevConfig;
  animaticMode?: boolean;
  beatU?: number;
  cameraTarget?: THREE.Vector3;
  focusCtx?: CameraFocusContext;
  timeRewind?: TimeRewindRenderInput | null;
}

export interface LookdevComposerOptions {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  /** True on hardware WebGL and ALWAYS true on offline MP4 export for guaranteed export parity. */
  allowHeavyPasses: boolean;
}

export class LookdevComposerManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly allowHeavyPasses: boolean;

  private width: number;
  private height: number;
  private composer: EffectComposer | null = null;
  private bokehPass: BokehPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradingPass: ShaderPass | null = null;
  private timeRewindPass: ShaderPass | null = null;
  private maskTarget: THREE.WebGLRenderTarget | null = null;

  // Pre-allocated mask pass resources (zero GC per frame)
  private readonly maskBlackMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    depthTest: true,
    depthWrite: true,
  });
  private readonly maskBlackDoubleMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
  });
  private readonly maskWhiteMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    depthTest: true,
    depthWrite: true,
  });
  private readonly maskWhiteDoubleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
  });
  private readonly blackClearColor = new THREE.Color(0x000000);
  private readonly exemptObjectSet = new Set<THREE.Object3D>();
  private readonly savedMeshes: THREE.Mesh[] = [];
  private readonly savedMaterials: (THREE.Material | THREE.Material[])[] = [];
  private readonly savedVisibility: boolean[] = [];

  // Shared preview-only matte clay material for fast Animatic Timing Mode
  private readonly clayMaterial: THREE.MeshLambertMaterial;

  constructor(opts: LookdevComposerOptions) {
    this.renderer = opts.renderer;
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.width = Math.max(64, Math.floor(opts.width));
    this.height = Math.max(64, Math.floor(opts.height));
    this.allowHeavyPasses = opts.allowHeavyPasses;

    this.clayMaterial = new THREE.MeshLambertMaterial({
      color: new THREE.Color('#c8d0dc'),
      emissive: new THREE.Color('#1a2230'),
      emissiveIntensity: 0.12,
    });
  }

  private ensureMaskTarget(): THREE.WebGLRenderTarget {
    if (this.maskTarget) return this.maskTarget;
    this.maskTarget = new THREE.WebGLRenderTarget(this.width, this.height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    return this.maskTarget;
  }

  private renderExemptMask(exemptObject: THREE.Object3D | null): THREE.Texture {
    const target = this.ensureMaskTarget();
    this.exemptObjectSet.clear();
    if (exemptObject) {
      exemptObject.traverse((child) => {
        this.exemptObjectSet.add(child);
      });
    }

    this.savedMeshes.length = 0;
    this.savedMaterials.length = 0;
    this.savedVisibility.length = 0;

    this.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const isExempt = this.exemptObjectSet.has(obj);
      const origMat = obj.material;
      const firstMat = Array.isArray(origMat) ? origMat[0] : origMat;

      this.savedMeshes.push(obj);
      this.savedMaterials.push(origMat);
      this.savedVisibility.push(obj.visible);

      // Transparent VFX (3D ripple rings, steam, ghost cards) never punch holes in MC's mask
      if (obj.userData?.ignoreRewindMask) {
        obj.visible = false;
        return;
      }

      // Skip non-depth-writing transparent decals/overlays (face quads, comic emotes, haze)
      if (firstMat && firstMat.transparent && !firstMat.depthWrite) {
        obj.visible = false;
        return;
      }

      if (!isExempt) {
        // Skip BackSide ink outlines on world objects so silhouettes never over-occlude MC
        if (firstMat && firstMat.side === THREE.BackSide) {
          obj.visible = false;
          return;
        }
        obj.material =
          firstMat && firstMat.side === THREE.DoubleSide
            ? this.maskBlackDoubleMat
            : this.maskBlackMat;
      } else {
        obj.material =
          firstMat && firstMat.side === THREE.DoubleSide
            ? this.maskWhiteDoubleMat
            : this.maskWhiteMat;
      }
    });

    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevTarget = this.renderer.getRenderTarget();
    const prevAutoClear = this.renderer.autoClear;

    try {
      this.scene.background = this.blackClearColor;
      this.scene.fog = null;
      this.renderer.autoClear = true;
      this.renderer.setRenderTarget(target);
      this.renderer.clear(true, true, false);
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.renderer.setRenderTarget(prevTarget);
      this.renderer.autoClear = prevAutoClear;
      this.scene.background = prevBg;
      this.scene.fog = prevFog;

      for (let i = 0; i < this.savedMeshes.length; i++) {
        const m = this.savedMeshes[i];
        m.material = this.savedMaterials[i];
        m.visible = this.savedVisibility[i];
      }
      this.savedMeshes.length = 0;
      this.savedMaterials.length = 0;
      this.savedVisibility.length = 0;
      this.exemptObjectSet.clear();
    }

    return target.texture;
  }

  private ensureComposer(): EffectComposer {
    if (this.composer) return this.composer;

    const composer = new EffectComposer(this.renderer);
    composer.setSize(this.width, this.height);

    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);

    if (this.allowHeavyPasses) {
      const bokehPass = new BokehPass(this.scene, this.camera, {
        focus: DEFAULT_LOOKDEV_CONFIG.dofFocusDist,
        aperture: DEFAULT_LOOKDEV_CONFIG.dofAperture,
        maxblur: DEFAULT_LOOKDEV_CONFIG.dofMaxBlur,
      });
      bokehPass.enabled = false;
      composer.addPass(bokehPass);
      this.bokehPass = bokehPass;

      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(
          Math.max(128, Math.floor(this.width / 2)),
          Math.max(128, Math.floor(this.height / 2)),
        ),
        0.46,
        0.52,
        0.92,
      );
      bloomPass.enabled = false;
      composer.addPass(bloomPass);
      this.bloomPass = bloomPass;
    }

    const gradingPass = new ShaderPass(LookdevGradingShader);
    gradingPass.enabled = false;
    composer.addPass(gradingPass);
    this.gradingPass = gradingPass;

    const timeRewindPass = new ShaderPass(TimeRewindShader);
    timeRewindPass.enabled = false;
    composer.addPass(timeRewindPass);
    this.timeRewindPass = timeRewindPass;

    composer.addPass(new OutputPass());

    this.composer = composer;
    return composer;
  }

  public setSize(width: number, height: number): void {
    this.width = Math.max(64, Math.floor(width));
    this.height = Math.max(64, Math.floor(height));
    if (this.composer) {
      this.composer.setSize(this.width, this.height);
    }
    if (this.maskTarget) {
      this.maskTarget.setSize(this.width, this.height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(
        Math.max(128, Math.floor(this.width / 2)),
        Math.max(128, Math.floor(this.height / 2)),
      );
    }
    if (this.bokehPass) {
      this.bokehPass.setSize(this.width, this.height);
    }
  }

  private computeFocusDistance(
    cfg: LookdevConfig,
    beatU: number,
    cameraTarget?: THREE.Vector3,
    focusCtx?: CameraFocusContext,
  ): number {
    const camPos = this.camera.position;

    if (cfg.rackFocusMode !== 'off') {
      const e = smootherstep(beatU);
      let dNear = cfg.rackFocusNearDist;
      let dFar = cfg.rackFocusFarDist;
      if (cfg.rackFocusMode === 'head_to_prop') {
        if (focusCtx?.headPos) dNear = camPos.distanceTo(focusCtx.headPos);
        if (focusCtx?.propPos) dFar = camPos.distanceTo(focusCtx.propPos);
      } else if (cfg.rackFocusMode === 'far_to_near') {
        const tmp = dNear;
        dNear = dFar;
        dFar = tmp;
      }
      return THREE.MathUtils.clamp(THREE.MathUtils.lerp(dNear, dFar, e), 0.4, 35);
    }

    if (cfg.dofAutoFocus) {
      const anchor = focusCtx?.headPos ?? focusCtx?.chestPos ?? cameraTarget;
      if (anchor) {
        return THREE.MathUtils.clamp(camPos.distanceTo(anchor), 0.4, 35);
      }
    }

    return THREE.MathUtils.clamp(cfg.dofFocusDist, 0.4, 35);
  }

  public render(params: LookdevRenderParams): void {
    const {
      bloomEnabled,
      bloomStrength,
      isFinale,
      lookdev,
      animaticMode = false,
      beatU = 0.5,
      cameraTarget,
      focusCtx,
      timeRewind,
    } = params;

    // 1. Fast Animatic Timing Mode: completely bypass EffectComposer (prevents BokehPass
    // from wiping scene.overrideMaterial) and render directly with flat matte clay.
    if (animaticMode) {
      const prevOverride = this.scene.overrideMaterial;
      try {
        this.scene.overrideMaterial = this.clayMaterial;
        this.renderer.render(this.scene, this.camera);
      } finally {
        this.scene.overrideMaterial = prevOverride;
      }
      return;
    }

    const cfg = lookdev ?? DEFAULT_LOOKDEV_CONFIG;
    const wantDof = Boolean(cfg.dofEnabled && this.allowHeavyPasses);
    const wantBloom = Boolean(bloomEnabled && this.allowHeavyPasses);
    const wantGrade = !isLookdevNeutral({ ...cfg, dofEnabled: false });
    const wantTimeRewind = Boolean(
      timeRewind?.active && (timeRewind.desaturate > 0.005 || timeRewind.rippleStrength > 0.005),
    );

    // Fast path: neutral lookdev + no bloom + no active rewind -> direct MSAA render
    if (!wantDof && !wantBloom && !wantGrade && !wantTimeRewind) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const composer = this.ensureComposer();

    if (this.bokehPass) {
      this.bokehPass.enabled = wantDof;
      if (wantDof) {
        const focusDist = this.computeFocusDistance(cfg, beatU, cameraTarget, focusCtx);
        const uniforms = this.bokehPass.uniforms as Record<string, THREE.IUniform<number>>;
        if (uniforms.focus) uniforms.focus.value = focusDist;
        if (uniforms.aperture) uniforms.aperture.value = cfg.dofAperture;
        if (uniforms.maxblur) uniforms.maxblur.value = cfg.dofMaxBlur;
      }
    }

    if (this.bloomPass) {
      this.bloomPass.enabled = wantBloom;
      if (wantBloom) {
        this.bloomPass.strength = isFinale ? Math.min(2.0, bloomStrength * 1.3) : bloomStrength;
      }
    }

    if (this.gradingPass) {
      this.gradingPass.enabled = wantGrade;
      if (wantGrade) {
        const u = this.gradingPass.uniforms;
        u.uExposure.value = cfg.exposure;
        u.uContrast.value = cfg.contrast;
        u.uSaturation.value = cfg.saturation;
        u.uWarmth.value = cfg.warmth;
        u.uVignette.value = cfg.vignette;
      }
    }

    if (this.timeRewindPass) {
      this.timeRewindPass.enabled = wantTimeRewind;
      if (wantTimeRewind && timeRewind) {
        const maskTex = this.renderExemptMask(timeRewind.exemptObject);
        const u = this.timeRewindPass.uniforms;
        u.tExemptMask.value = maskTex;
        (u.uCenter.value as THREE.Vector2).copy(timeRewind.rippleCenterUv);
        u.uAspect.value = this.width / Math.max(1, this.height);
        u.uRippleRadius.value = timeRewind.rippleRadius;
        u.uRippleStrength.value = timeRewind.rippleStrength;
        u.uDesaturate.value = timeRewind.desaturate;
        u.uTime.value = timeRewind.time;
      }
    }

    // Defensively preserve scene.overrideMaterial across BokehPass render
    const prevOverride = this.scene.overrideMaterial;
    try {
      composer.render();
    } finally {
      this.scene.overrideMaterial = prevOverride;
    }
  }

  public dispose(): void {
    this.bokehPass?.dispose();
    this.bloomPass?.dispose();
    this.gradingPass?.dispose();
    this.timeRewindPass?.dispose();
    this.maskTarget?.dispose();
    this.maskBlackMat.dispose();
    this.maskBlackDoubleMat.dispose();
    this.maskWhiteMat.dispose();
    this.maskWhiteDoubleMat.dispose();
    this.composer?.dispose();
    this.clayMaterial.dispose();
  }
}
