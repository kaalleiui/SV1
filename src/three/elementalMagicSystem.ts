import * as THREE from 'three';
import { addScreenSpaceOutline } from './shaders';
import {
  buildElementalOrbAsset,
  createRuneCircleTexture,
  MAGIC_ELEMENT_PALETTES,
  type MagicElementId,
} from './magicWeaponsAndAssets';

export type ElementalReactionId =
  | 'vaporize'
  | 'firestorm'
  | 'magma'
  | 'overload'
  | 'typhoon'
  | 'mud_quagmire'
  | 'electro_charged'
  | 'sandstorm'
  | 'thunder_gale'
  | 'fulgurite'
  | 'resonance_fire'
  | 'resonance_water'
  | 'resonance_wind'
  | 'resonance_earth'
  | 'resonance_lightning';

export interface ElementalReactionSpec {
  id: ElementalReactionId;
  pair: [MagicElementId, MagicElementId];
  title: string;
  outcome: string;
  physicsBehavior: 'cancel_steam' | 'amplify_vortex' | 'molten_chunks' | 'detonate' | 'ground_zone' | 'chain_arc' | 'crystal_spire' | 'resonance';
  primaryHex: string;
  secondaryHex: string;
  glowHex: string;
}

const REACTION_LOOKUP: Record<string, ElementalReactionSpec> = {
  // 10 Cross-Element Collisions (unordered canonical key: sorted alphabetically)
  'fire+water': {
    id: 'vaporize',
    pair: ['fire', 'water'],
    title: 'Evaporate (Steam Cloud)',
    outcome: 'Fire & Water neutralize each other into a billowing rising steam cloud and hissing mist.',
    physicsBehavior: 'cancel_steam',
    primaryHex: '#e2e8f0',
    secondaryHex: '#bae6fd',
    glowHex: '#ffffff',
  },
  'fire+wind': {
    id: 'firestorm',
    pair: ['fire', 'wind'],
    title: 'Firestorm Vortex',
    outcome: 'Wind feeds oxygen into Fire, whipping both into a towering spiraling flame tornado.',
    physicsBehavior: 'amplify_vortex',
    primaryHex: '#ff4500',
    secondaryHex: '#facc15',
    glowHex: '#fef08a',
  },
  'earth+fire': {
    id: 'magma',
    pair: ['fire', 'earth'],
    title: 'Molten Magma',
    outcome: 'Intense heat melts Earth stone into incandescent falling lava boulders and a glowing slag pool.',
    physicsBehavior: 'molten_chunks',
    primaryHex: '#ea580c',
    secondaryHex: '#44403c',
    glowHex: '#fde047',
  },
  'fire+lightning': {
    id: 'overload',
    pair: ['fire', 'lightning'],
    title: 'Plasma Overload',
    outcome: 'Thermal energy and high voltage detonate into a violent radial shockwave and shrapnel.',
    physicsBehavior: 'detonate',
    primaryHex: '#f43f5e',
    secondaryHex: '#facc15',
    glowHex: '#fbcfe8',
  },
  'water+wind': {
    id: 'typhoon',
    pair: ['water', 'wind'],
    title: 'Mist Typhoon',
    outcome: 'Wind shears Water into a swirling waterspout cyclone ringed by cool cyan spray.',
    physicsBehavior: 'amplify_vortex',
    primaryHex: '#06b6d4',
    secondaryHex: '#a5f3fc',
    glowHex: '#ecfeff',
  },
  'earth+water': {
    id: 'mud_quagmire',
    pair: ['water', 'earth'],
    title: 'Mud Quagmire',
    outcome: 'Water saturates Earth into heavy splashing mud clods and a thick earthen mire ring.',
    physicsBehavior: 'ground_zone',
    primaryHex: '#78350f',
    secondaryHex: '#451a03',
    glowHex: '#38bdf8',
  },
  'lightning+water': {
    id: 'electro_charged',
    pair: ['water', 'lightning'],
    title: 'Electro-Charged Chain',
    outcome: 'Water conducts Lightning across the surface, spawning branching high-voltage chain arcs.',
    physicsBehavior: 'chain_arc',
    primaryHex: '#38bdf8',
    secondaryHex: '#c084fc',
    glowHex: '#fef08a',
  },
  'earth+wind': {
    id: 'sandstorm',
    pair: ['wind', 'earth'],
    title: 'Sandstorm Funnel',
    outcome: 'Wind erodes Earth into a whirling golden dust-devil filled with orbiting rock grit.',
    physicsBehavior: 'amplify_vortex',
    primaryHex: '#d97706',
    secondaryHex: '#fcd34d',
    glowHex: '#fef3c7',
  },
  'lightning+wind': {
    id: 'thunder_gale',
    pair: ['wind', 'lightning'],
    title: 'Tempest Squall',
    outcome: 'Gale winds accelerate static charge into a howling storm funnel laced with thunderbolts.',
    physicsBehavior: 'amplify_vortex',
    primaryHex: '#8b5cf6',
    secondaryHex: '#34d399',
    glowHex: '#fef08a',
  },
  'earth+lightning': {
    id: 'fulgurite',
    pair: ['earth', 'lightning'],
    title: 'Fulgurite Crystallize',
    outcome: 'Earth grounds the Lightning bolt, fusing sand and rock into glowing glass-crystal spikes.',
    physicsBehavior: 'crystal_spire',
    primaryHex: '#f59e0b',
    secondaryHex: '#c084fc',
    glowHex: '#fef9c3',
  },
  // 5 Same-Element Resonance Collisions
  'fire+fire': {
    id: 'resonance_fire',
    pair: ['fire', 'fire'],
    title: 'Supernova Flare',
    outcome: 'Twin Fire spells merge into a blazing solar ring and rising ember crown.',
    physicsBehavior: 'resonance',
    primaryHex: '#ff5a1f',
    secondaryHex: '#fde047',
    glowHex: '#ffffff',
  },
  'water+water': {
    id: 'resonance_water',
    pair: ['water', 'water'],
    title: 'Tidal Surge',
    outcome: 'Twin Water orbs amplify into a cresting radial wave ring and fountain spray.',
    physicsBehavior: 'resonance',
    primaryHex: '#0284c7',
    secondaryHex: '#67e8f9',
    glowHex: '#e0f2fe',
  },
  'wind+wind': {
    id: 'resonance_wind',
    pair: ['wind', 'wind'],
    title: 'Sonic Gale Burst',
    outcome: 'Twin Wind streams collide into a twin-ring supersonic air pressure blast.',
    physicsBehavior: 'resonance',
    primaryHex: '#10b981',
    secondaryHex: '#a7f3d0',
    glowHex: '#ecfdf5',
  },
  'earth+earth': {
    id: 'resonance_earth',
    pair: ['earth', 'earth'],
    title: 'Tectonic Quake',
    outcome: 'Twin Earth boulders shatter on impact, erupting jagged basalt spires from the arena floor.',
    physicsBehavior: 'crystal_spire',
    primaryHex: '#92400e',
    secondaryHex: '#78716c',
    glowHex: '#fcd34d',
  },
  'lightning+lightning': {
    id: 'resonance_lightning',
    pair: ['lightning', 'lightning'],
    title: 'Sky Superbolt',
    outcome: 'Twin Lightning charges bridge into a towering vertical thunder pillar and plasma ring.',
    physicsBehavior: 'chain_arc',
    primaryHex: '#9333ea',
    secondaryHex: '#facc15',
    glowHex: '#ffffff',
  },
};

export function getElementalReaction(
  a: MagicElementId,
  b: MagicElementId,
): ElementalReactionSpec {
  const key = a <= b ? `${a}+${b}` : `${b}+${a}`;
  return REACTION_LOOKUP[key] ?? REACTION_LOOKUP['fire+water'];
}

export const ALL_CROSS_ELEMENT_COMBOS: Array<[MagicElementId, MagicElementId]> = [
  ['fire', 'water'],
  ['fire', 'wind'],
  ['fire', 'earth'],
  ['fire', 'lightning'],
  ['water', 'wind'],
  ['water', 'earth'],
  ['water', 'lightning'],
  ['wind', 'earth'],
  ['wind', 'lightning'],
  ['earth', 'lightning'],
];

// ============================================================================
// PROCEDURAL WEB AUDIO SYNTHESIZER FOR ELEMENTAL CASTS & REACTIONS
// ============================================================================

let _sharedAudioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!_sharedAudioCtx) {
    try {
      _sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (_sharedAudioCtx.state === 'suspended') {
    _sharedAudioCtx.resume().catch(() => {});
  }
  return _sharedAudioCtx;
}

export function playElementalReactionSfx(
  reaction: ElementalReactionSpec,
  enabled: boolean,
): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.18, now);
  master.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
  master.connect(ctx.destination);

  // White noise burst buffer for steam hiss, wind swirl, or explosion crack
  const bufLen = Math.floor(ctx.sampleRate * 0.75);
  const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
  }
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;

  const filter = ctx.createBiquadFilter();
  if (reaction.id === 'vaporize') {
    // Crisp high-pass steam evaporation hiss!
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(950, now + 0.7);
    filter.Q.value = 1.6;
  } else if (reaction.physicsBehavior === 'amplify_vortex') {
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1150, now + 0.55);
    filter.Q.value = 2.4;
  } else if (reaction.physicsBehavior === 'detonate') {
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + 0.6);
  } else {
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.55);
  }
  noise.connect(filter);
  filter.connect(master);
  noise.start(now);

  // Harmonic tone cue
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  if (reaction.physicsBehavior === 'chain_arc' || reaction.id === 'overload') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.35);
    oscGain.gain.setValueAtTime(0.14, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
  } else if (reaction.physicsBehavior === 'crystal_spire' || reaction.id === 'fulgurite') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.45);
    oscGain.gain.setValueAtTime(0.16, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
  } else {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.42);
    oscGain.gain.setValueAtTime(0.18, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
  }
  osc.connect(oscGain);
  oscGain.connect(master);
  osc.start(now);
  osc.stop(now + 0.5);
}

// ============================================================================
// LIVE 3D ELEMENTAL PROJECTILE, COLLISION & REACTION SIMULATION ARENA
// ============================================================================

const INK_COLOR = 0x16121e;
const _tmpDelta = new THREE.Vector3();

interface ActiveProjectile {
  id: number;
  element: MagicElementId;
  team: 'A' | 'B';
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  age: number;
  maxAge: number;
  alive: boolean;
  meshRig: {
    group: THREE.Group;
    update: (t: number) => void;
    disposables: Array<{ dispose(): void }>;
  };
  trailPositions: THREE.Vector3[];
  trailMeshes: THREE.Mesh[];
}

interface ParticlePiece {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotSpeed: THREE.Vector3;
  gravity: number;
  baseScale: number;
  growRate: number;
  swirlRadius: number;
  swirlAngle: number;
  swirlSpeed: number;
  riseSpeed: number;
  baseY: number;
}

interface ActiveReactionBurst {
  spec: ElementalReactionSpec;
  origin: THREE.Vector3;
  age: number;
  duration: number;
  group: THREE.Group;
  ringMesh?: THREE.Mesh;
  coreMesh?: THREE.Mesh;
  vortexGroup?: THREE.Group;
  pieces: ParticlePiece[];
  disposables: Array<{ dispose(): void }>;
}

interface ActiveElementalField {
  element: MagicElementId;
  origin: THREE.Vector3;
  radius: number;
  age: number;
  maxAge: number;
  group: THREE.Group;
  disposables: Array<{ dispose(): void }>;
}

export interface ElementalArenaUpdateResult {
  lastReaction: ElementalReactionSpec | null;
  reactionCount: number;
  activeProjectiles: number;
  activeFields: number;
}

export class ElementalMagicArena {
  public readonly group: THREE.Group;
  private readonly toonGrad: THREE.DataTexture;
  private readonly projectiles: ActiveProjectile[] = [];
  private readonly bursts: ActiveReactionBurst[] = [];
  private readonly fields: ActiveElementalField[] = [];
  private nextId = 1;
  private reactionCounter = 0;
  private latestReaction: ElementalReactionSpec | null = null;
  public soundEnabled = true;
  public onReaction?: (spec: ElementalReactionSpec, count: number) => void;

  // Shared lightweight particle geometries (disposed cleanly with arena)
  private readonly sharedTrailGeo: THREE.SphereGeometry;
  private readonly sharedPuffGeo: THREE.IcosahedronGeometry;
  private readonly sharedRockGeo: THREE.DodecahedronGeometry;
  private readonly sharedSpikeGeo: THREE.ConeGeometry;
  private readonly sharedRingGeo: THREE.TorusGeometry;
  private readonly sharedDropGeo: THREE.SphereGeometry;
  private readonly sharedDisposables: Array<{ dispose(): void }> = [];

  constructor(toonGrad: THREE.DataTexture) {
    this.toonGrad = toonGrad;
    this.group = new THREE.Group();
    this.group.name = 'elemental_magic_arena';

    this.sharedTrailGeo = new THREE.SphereGeometry(0.055, 8, 6);
    this.sharedPuffGeo = new THREE.IcosahedronGeometry(0.16, 1);
    this.sharedRockGeo = new THREE.DodecahedronGeometry(0.11, 0);
    this.sharedSpikeGeo = new THREE.ConeGeometry(0.085, 0.56, 5);
    this.sharedRingGeo = new THREE.TorusGeometry(0.32, 0.032, 8, 32);
    this.sharedRingGeo.rotateX(Math.PI / 2);
    this.sharedDropGeo = new THREE.SphereGeometry(0.048, 8, 6);

    this.sharedDisposables.push(
      this.sharedTrailGeo,
      this.sharedPuffGeo,
      this.sharedRockGeo,
      this.sharedSpikeGeo,
      this.sharedRingGeo,
      this.sharedDropGeo,
    );
  }

  public spawnProjectile(
    element: MagicElementId,
    team: 'A' | 'B',
    origin: THREE.Vector3,
    target: THREE.Vector3,
    speed = 2.65,
  ): void {
    const pal = MAGIC_ELEMENT_PALETTES[element];
    const rig = buildElementalOrbAsset(element, this.toonGrad, 0.82);
    rig.group.position.copy(origin);
    this.group.add(rig.group);

    const dir = target.clone().sub(origin);
    if (dir.lengthSq() < 1e-5) dir.set(team === 'A' ? 1 : -1, 0, 0);
    dir.normalize();

    const trailMat = new THREE.MeshBasicMaterial({
      color: pal.secondary,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    rig.disposables.push(trailMat);

    const trailPositions: THREE.Vector3[] = [];
    const trailMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      trailPositions.push(origin.clone());
      const tm = new THREE.Mesh(this.sharedTrailGeo, trailMat);
      tm.scale.setScalar(1 - i * 0.14);
      tm.position.copy(origin);
      this.group.add(tm);
      trailMeshes.push(tm);
    }

    this.projectiles.push({
      id: this.nextId++,
      element,
      team,
      pos: origin.clone(),
      vel: dir.multiplyScalar(speed),
      radius: 0.24,
      age: 0,
      maxAge: 2.8,
      alive: true,
      meshRig: rig,
      trailPositions,
      trailMeshes,
    });
  }

  /**
   * Spawns a lingering ground elemental field (e.g. Water pool, Fire patch, Earth rune) so a follow-up spell collides with it!
   */
  public spawnElementalField(element: MagicElementId, origin: THREE.Vector3): void {
    // Cap lingering fields so arena stays crisp & performant
    if (this.fields.length >= 4) {
      const oldest = this.fields.shift();
      if (oldest) this.disposeField(oldest);
    }
    const pal = MAGIC_ELEMENT_PALETTES[element];
    const fieldGroup = new THREE.Group();
    fieldGroup.position.set(origin.x, 0.03, origin.z);

    const tex = createRuneCircleTexture(pal.primary, pal.glow);
    const discGeo = new THREE.PlaneGeometry(1.15, 1.15);
    discGeo.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshBasicMaterial({
      map: tex,
      color: pal.primary,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    fieldGroup.add(disc);

    const core = buildElementalOrbAsset(element, this.toonGrad, 0.55);
    core.group.position.y = 0.24;
    fieldGroup.add(core.group);

    this.group.add(fieldGroup);
    this.fields.push({
      element,
      origin: new THREE.Vector3(origin.x, 0.35, origin.z),
      radius: 0.52,
      age: 0,
      maxAge: 6.5,
      group: fieldGroup,
      disposables: [tex, discGeo, discMat, ...core.disposables],
    });
  }

  public triggerReactionAt(
    a: MagicElementId,
    b: MagicElementId,
    impactPos: THREE.Vector3,
  ): ElementalReactionSpec {
    const spec = getElementalReaction(a, b);
    this.latestReaction = spec;
    this.reactionCounter += 1;
    playElementalReactionSfx(spec, this.soundEnabled);
    this.spawnReactionVfx(spec, impactPos);
    this.onReaction?.(spec, this.reactionCounter);
    return spec;
  }

  private spawnReactionVfx(
    spec: ElementalReactionSpec,
    impactPos: THREE.Vector3,
  ): void {
    const disposables: Array<{ dispose(): void }> = [];
    const burstGroup = new THREE.Group();
    burstGroup.position.copy(impactPos);
    this.group.add(burstGroup);

    const primaryMat = new THREE.MeshToonMaterial({
      color: spec.primaryHex,
      emissive: spec.primaryHex,
      emissiveIntensity: spec.id === 'vaporize' || spec.id === 'mud_quagmire' ? 0.12 : 0.55,
      transparent: true,
      opacity: 0.92,
      gradientMap: this.toonGrad,
    });
    const secondaryMat = new THREE.MeshToonMaterial({
      color: spec.secondaryHex,
      emissive: spec.secondaryHex,
      emissiveIntensity: spec.id === 'vaporize' || spec.id === 'mud_quagmire' ? 0.08 : 0.45,
      transparent: true,
      opacity: 0.9,
      gradientMap: this.toonGrad,
    });
    const glowMat = new THREE.MeshBasicMaterial({
      color: spec.glowHex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    disposables.push(primaryMat, secondaryMat, glowMat);

    const pieces: ParticlePiece[] = [];
    let ringMesh: THREE.Mesh | undefined;
    let coreMesh: THREE.Mesh | undefined;
    let vortexGroup: THREE.Group | undefined;

    // Expanding horizontal shockwave ring
    ringMesh = new THREE.Mesh(this.sharedRingGeo, glowMat);
    ringMesh.position.y = Math.max(-impactPos.y + 0.08, -0.35);
    burstGroup.add(ringMesh);

    if (spec.id === 'vaporize') {
      // FIRE + WATER -> EVAPORATE: Billowing white-blue rising steam puffs + condensation droplets!
      const steamMat = new THREE.MeshToonMaterial({
        color: '#f1f5f9',
        emissive: '#bae6fd',
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.84,
        gradientMap: this.toonGrad,
      });
      disposables.push(steamMat);

      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
        const r = 0.08 + Math.random() * 0.28;
        const puff = new THREE.Mesh(this.sharedPuffGeo, i % 3 === 0 ? secondaryMat : steamMat);
        puff.position.set(Math.cos(ang) * r, (Math.random() - 0.3) * 0.25, Math.sin(ang) * r);
        burstGroup.add(puff);
        pieces.push({
          mesh: puff,
          vel: new THREE.Vector3(Math.cos(ang) * (0.35 + Math.random() * 0.55), 0.95 + Math.random() * 0.9, Math.sin(ang) * (0.35 + Math.random() * 0.55)),
          rotSpeed: new THREE.Vector3(0.6, 1.1, 0.5),
          gravity: -0.25, // Buoyant steam rises upward!
          baseScale: 0.55 + Math.random() * 0.55,
          growRate: 1.45,
          swirlRadius: 0,
          swirlAngle: ang,
          swirlSpeed: 0,
          riseSpeed: 0,
          baseY: puff.position.y,
        });
      }
      // Subtle falling condensation droplets
      for (let i = 0; i < 10; i++) {
        const ang = Math.random() * Math.PI * 2;
        const drop = new THREE.Mesh(this.sharedDropGeo, secondaryMat);
        burstGroup.add(drop);
        pieces.push({
          mesh: drop,
          vel: new THREE.Vector3(Math.cos(ang) * (0.7 + Math.random() * 0.8), 0.7 + Math.random() * 0.7, Math.sin(ang) * (0.7 + Math.random() * 0.8)),
          rotSpeed: new THREE.Vector3(0, 0, 0),
          gravity: 4.5,
          baseScale: 0.65,
          growRate: -0.25,
          swirlRadius: 0,
          swirlAngle: 0,
          swirlSpeed: 0,
          riseSpeed: 0,
          baseY: 0,
        });
      }
    } else if (spec.physicsBehavior === 'amplify_vortex') {
      // FIRESTORM / TYPHOON / SANDSTORM / THUNDER GALE -> Towering swirling elemental funnel!
      vortexGroup = new THREE.Group();
      vortexGroup.position.y = -impactPos.y + 0.08;
      burstGroup.add(vortexGroup);

      for (let s = 0; s < 4; s++) {
        const pts: THREE.Vector3[] = [];
        const a0 = (s * Math.PI * 2) / 4;
        for (let k = 0; k <= 20; k++) {
          const u = k / 20;
          const r = 0.14 + u * 0.68;
          const a = a0 + u * Math.PI * 4.2;
          pts.push(new THREE.Vector3(Math.cos(a) * r, u * 1.95, Math.sin(a) * r));
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tubeGeo = new THREE.TubeGeometry(curve, 26, 0.032, 6, false);
        const strand = new THREE.Mesh(tubeGeo, s % 2 === 0 ? primaryMat : secondaryMat);
        vortexGroup.add(strand);
        disposables.push(tubeGeo);
      }

      const debrisGeo = spec.id === 'sandstorm' ? this.sharedRockGeo : this.sharedPuffGeo;
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const m = new THREE.Mesh(debrisGeo, i % 2 === 0 ? primaryMat : secondaryMat);
        burstGroup.add(m);
        pieces.push({
          mesh: m,
          vel: new THREE.Vector3(0, 0, 0),
          rotSpeed: new THREE.Vector3(2.8, 4.2, 2.1),
          gravity: 0,
          baseScale: spec.id === 'sandstorm' ? 0.55 : 0.42,
          growRate: 0.45,
          swirlRadius: 0.22 + (i % 5) * 0.11,
          swirlAngle: ang,
          swirlSpeed: 6.8 + (i % 3) * 1.4,
          riseSpeed: 0.72,
          baseY: -impactPos.y + 0.15 + (i % 4) * 0.25,
        });
      }
    } else if (spec.physicsBehavior === 'molten_chunks' || spec.physicsBehavior === 'ground_zone') {
      // MAGMA / MUD QUAGMIRE -> Heavy parabolic chunks + glowing floor puddle!
      const puddleGeo = new THREE.CylinderGeometry(0.68, 0.76, 0.05, 18);
      const puddle = new THREE.Mesh(puddleGeo, primaryMat);
      puddle.position.y = -impactPos.y + 0.035;
      addScreenSpaceOutline(puddle, 1.8, INK_COLOR);
      burstGroup.add(puddle);
      disposables.push(puddleGeo);
      coreMesh = puddle;

      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
        const speed = 0.75 + Math.random() * 1.35;
        const chunk = new THREE.Mesh(
          i % 3 === 0 ? this.sharedPuffGeo : this.sharedRockGeo,
          i % 2 === 0 ? primaryMat : secondaryMat,
        );
        addScreenSpaceOutline(chunk, 1.4, INK_COLOR);
        burstGroup.add(chunk);
        pieces.push({
          mesh: chunk,
          vel: new THREE.Vector3(Math.cos(ang) * speed, 1.4 + Math.random() * 1.6, Math.sin(ang) * speed),
          rotSpeed: new THREE.Vector3(4.2, 3.6, 5.1),
          gravity: 6.2,
          baseScale: 0.68 + Math.random() * 0.5,
          growRate: -0.1,
          swirlRadius: 0,
          swirlAngle: 0,
          swirlSpeed: 0,
          riseSpeed: 0,
          baseY: 0,
        });
      }
    } else if (spec.physicsBehavior === 'chain_arc') {
      // ELECTRO-CHARGED / SKY SUPERBOLT -> Branching jagged lightning bolts + ionized flash!
      const flashGeo = new THREE.OctahedronGeometry(0.26, 0);
      coreMesh = new THREE.Mesh(flashGeo, glowMat);
      burstGroup.add(coreMesh);
      disposables.push(flashGeo);

      const boltCount = spec.id === 'resonance_lightning' ? 7 : 6;
      for (let b = 0; b < boltCount; b++) {
        const ang = (b / boltCount) * Math.PI * 2;
        const pts: THREE.Vector3[] = [];
        const isVertical = spec.id === 'resonance_lightning' && b < 2;
        for (let s = 0; s <= 5; s++) {
          const u = s / 5;
          if (isVertical) {
            pts.push(
              new THREE.Vector3(
                (Math.random() - 0.5) * 0.22,
                -impactPos.y + u * 2.6,
                (Math.random() - 0.5) * 0.22,
              ),
            );
          } else {
            const r = u * 1.15;
            pts.push(
              new THREE.Vector3(
                Math.cos(ang) * r + (Math.random() - 0.5) * 0.16,
                Math.sin(u * Math.PI) * 0.45 - u * (impactPos.y * 0.72) + (Math.random() - 0.5) * 0.12,
                Math.sin(ang) * r + (Math.random() - 0.5) * 0.16,
              ),
            );
          }
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const boltGeo = new THREE.TubeGeometry(curve, 14, isVertical ? 0.036 : 0.022, 5, false);
        const bolt = new THREE.Mesh(boltGeo, b % 2 === 0 ? glowMat : secondaryMat);
        burstGroup.add(bolt);
        disposables.push(boltGeo);
      }

      for (let i = 0; i < 12; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spark = new THREE.Mesh(this.sharedDropGeo, i % 2 === 0 ? glowMat : primaryMat);
        burstGroup.add(spark);
        pieces.push({
          mesh: spark,
          vel: new THREE.Vector3(Math.cos(ang) * 2.2, 0.8 + Math.random() * 1.4, Math.sin(ang) * 2.2),
          rotSpeed: new THREE.Vector3(0, 0, 0),
          gravity: 3.4,
          baseScale: 0.7,
          growRate: -0.35,
          swirlRadius: 0,
          swirlAngle: 0,
          swirlSpeed: 0,
          riseSpeed: 0,
          baseY: 0,
        });
      }
    } else if (spec.physicsBehavior === 'crystal_spire') {
      // FULGURITE / TECTONIC QUAKE -> Jagged crystal/basalt spires bursting out of the floor!
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const r = i === 0 ? 0 : 0.26 + (i % 3) * 0.14;
        const spike = new THREE.Mesh(this.sharedSpikeGeo, i % 2 === 0 ? primaryMat : secondaryMat);
        spike.position.set(Math.cos(ang) * r, -impactPos.y + 0.26, Math.sin(ang) * r);
        spike.rotation.z = i === 0 ? 0 : -Math.cos(ang) * 0.34;
        spike.rotation.x = i === 0 ? 0 : Math.sin(ang) * 0.34;
        addScreenSpaceOutline(spike, 1.7, INK_COLOR);
        burstGroup.add(spike);
        pieces.push({
          mesh: spike,
          vel: new THREE.Vector3(0, 0, 0),
          rotSpeed: new THREE.Vector3(0, 0, 0),
          gravity: 0,
          baseScale: i === 0 ? 1.45 : 0.8 + (i % 3) * 0.25,
          growRate: 0.35,
          swirlRadius: 0,
          swirlAngle: 0,
          swirlSpeed: 0,
          riseSpeed: 0,
          baseY: spike.position.y,
        });
      }
    } else {
      // OVERLOAD / RESONANCE -> High-energy flash sphere + radial shrapnel & wave!
      const coreGeo = new THREE.IcosahedronGeometry(0.32, 1);
      coreMesh = new THREE.Mesh(coreGeo, glowMat);
      burstGroup.add(coreMesh);
      disposables.push(coreGeo);

      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        const elev = (Math.random() - 0.25) * 1.4;
        const spd = 1.6 + Math.random() * 1.8;
        const p = new THREE.Mesh(
          i % 2 === 0 ? this.sharedPuffGeo : this.sharedDropGeo,
          i % 3 === 0 ? glowMat : i % 2 === 0 ? primaryMat : secondaryMat,
        );
        burstGroup.add(p);
        pieces.push({
          mesh: p,
          vel: new THREE.Vector3(Math.cos(ang) * spd, elev + 0.8, Math.sin(ang) * spd),
          rotSpeed: new THREE.Vector3(4, 5, 3),
          gravity: 2.6,
          baseScale: 0.65,
          growRate: -0.25,
          swirlRadius: 0,
          swirlAngle: 0,
          swirlSpeed: 0,
          riseSpeed: 0,
          baseY: 0,
        });
      }
    }

    this.bursts.push({
      spec,
      origin: impactPos.clone(),
      age: 0,
      duration: spec.physicsBehavior === 'amplify_vortex' || spec.id === 'vaporize' ? 2.6 : 2.0,
      group: burstGroup,
      ringMesh,
      coreMesh,
      vortexGroup,
      pieces,
      disposables,
    });
  }

  public update(dt: number, timeSec: number): ElementalArenaUpdateResult {
    const safeDt = Math.min(0.05, Math.max(0, dt));

    // 1. Advance active projectiles
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;
      p.age += safeDt;
      p.pos.addScaledVector(p.vel, safeDt);
      p.meshRig.group.position.copy(p.pos);
      p.meshRig.update(timeSec + p.id * 0.37);

      // Update ribbon trail behind projectile
      for (let t = p.trailPositions.length - 1; t > 0; t--) {
        p.trailPositions[t].lerp(p.trailPositions[t - 1], Math.min(1, safeDt * 24));
        p.trailMeshes[t].position.copy(p.trailPositions[t]);
      }
      p.trailPositions[0].copy(p.pos);
      p.trailMeshes[0].position.copy(p.pos);

      if (p.age >= p.maxAge || p.pos.lengthSq() > 64) {
        p.alive = false;
      }
    }

    // 2. Projectile-vs-Projectile Elemental Collision Detection!
    for (let i = 0; i < this.projectiles.length; i++) {
      const a = this.projectiles[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.projectiles.length; j++) {
        const b = this.projectiles[j];
        if (!b.alive) continue;
        if (a.team === b.team) continue;

        _tmpDelta.subVectors(b.pos, a.pos);
        const hitDist = a.radius + b.radius;
        if (_tmpDelta.lengthSq() <= hitDist * hitDist) {
          const mid = a.pos.clone().add(b.pos).multiplyScalar(0.5);
          a.alive = false;
          b.alive = false;
          this.triggerReactionAt(a.element, b.element, mid);
          break;
        }
      }
    }

    // 3. Projectile-vs-Lingering-Field Elemental Collision Detection!
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.alive) continue;
      for (let f = this.fields.length - 1; f >= 0; f--) {
        const field = this.fields[f];
        const dx = p.pos.x - field.origin.x;
        const dz = p.pos.z - field.origin.z;
        const hitR = p.radius + field.radius;
        if (dx * dx + dz * dz <= hitR * hitR) {
          p.alive = false;
          this.triggerReactionAt(p.element, field.element, field.origin.clone());
          this.disposeField(field);
          this.fields.splice(f, 1);
          break;
        }
      }
    }

    // Clean up dead projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (!this.projectiles[i].alive) {
        this.disposeProjectile(this.projectiles[i]);
        this.projectiles.splice(i, 1);
      }
    }

    // 4. Advance lingering elemental fields
    for (let f = this.fields.length - 1; f >= 0; f--) {
      const field = this.fields[f];
      field.age += safeDt;
      field.group.rotation.y = timeSec * 1.1;
      const fade = field.age > field.maxAge - 0.8 ? Math.max(0, (field.maxAge - field.age) / 0.8) : 1;
      field.group.scale.setScalar(0.85 + Math.sin(timeSec * 3.5) * 0.06 * fade);
      if (field.age >= field.maxAge) {
        this.disposeField(field);
        this.fields.splice(f, 1);
      }
    }

    // 5. Advance active elemental reaction VFX bursts
    for (let b = this.bursts.length - 1; b >= 0; b--) {
      const burst = this.bursts[b];
      burst.age += safeDt;
      const u = THREE.MathUtils.clamp(burst.age / burst.duration, 0, 1);
      const fade = u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3;

      if (burst.ringMesh) {
        const ringScale = 0.6 + u * 4.4;
        burst.ringMesh.scale.set(ringScale, ringScale, 1);
        (burst.ringMesh.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.82;
      }
      if (burst.coreMesh) {
        if (burst.spec.physicsBehavior === 'molten_chunks' || burst.spec.physicsBehavior === 'ground_zone') {
          const s = Math.min(1, u * 4.5) * fade;
          burst.coreMesh.scale.set(s, 1, s);
        } else {
          const s = (1 + u * 2.1) * fade;
          burst.coreMesh.scale.setScalar(Math.max(0.01, s));
        }
      }
      if (burst.vortexGroup) {
        burst.vortexGroup.rotation.y += safeDt * 8.5;
        const grow = Math.min(1, u * 3.8);
        burst.vortexGroup.scale.set(grow * (0.7 + fade * 0.3), grow * fade, grow * (0.7 + fade * 0.3));
      }

      for (let k = 0; k < burst.pieces.length; k++) {
        const pc = burst.pieces[k];
        if (pc.swirlSpeed > 0) {
          pc.swirlAngle += pc.swirlSpeed * safeDt;
          const rad = pc.swirlRadius * (0.7 + u * 1.15);
          pc.mesh.position.set(
            Math.cos(pc.swirlAngle) * rad,
            pc.baseY + burst.age * pc.riseSpeed,
            Math.sin(pc.swirlAngle) * rad,
          );
        } else {
          pc.vel.y -= pc.gravity * safeDt;
          pc.mesh.position.addScaledVector(pc.vel, safeDt);
          // Bounce softly on arena floor
          const floorLocalY = -burst.origin.y + 0.06;
          if (pc.mesh.position.y < floorLocalY && pc.gravity > 0) {
            pc.mesh.position.y = floorLocalY;
            pc.vel.y = -pc.vel.y * 0.28;
            pc.vel.x *= 0.65;
            pc.vel.z *= 0.65;
          }
        }
        pc.mesh.rotation.x += pc.rotSpeed.x * safeDt;
        pc.mesh.rotation.y += pc.rotSpeed.y * safeDt;
        pc.mesh.rotation.z += pc.rotSpeed.z * safeDt;
        const sc = Math.max(0.01, (pc.baseScale + burst.age * pc.growRate) * fade);
        pc.mesh.scale.setScalar(sc);
      }

      if (burst.age >= burst.duration) {
        this.disposeBurst(burst);
        this.bursts.splice(b, 1);
      }
    }

    return {
      lastReaction: this.latestReaction,
      reactionCount: this.reactionCounter,
      activeProjectiles: this.projectiles.length,
      activeFields: this.fields.length,
    };
  }

  public clearAll(): void {
    while (this.projectiles.length) {
      this.disposeProjectile(this.projectiles.pop()!);
    }
    while (this.bursts.length) {
      this.disposeBurst(this.bursts.pop()!);
    }
    while (this.fields.length) {
      this.disposeField(this.fields.pop()!);
    }
  }

  private disposeProjectile(p: ActiveProjectile): void {
    this.group.remove(p.meshRig.group);
    for (const tm of p.trailMeshes) this.group.remove(tm);
    for (const d of p.meshRig.disposables) d.dispose();
  }

  private disposeBurst(b: ActiveReactionBurst): void {
    this.group.remove(b.group);
    for (const d of b.disposables) d.dispose();
  }

  private disposeField(f: ActiveElementalField): void {
    this.group.remove(f.group);
    for (const d of f.disposables) d.dispose();
  }

  public dispose(): void {
    this.clearAll();
    for (const d of this.sharedDisposables) d.dispose();
  }
}
