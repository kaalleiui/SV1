import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  getStickmanStylePresetConfig,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { CharacterAppearance, ShortProject, StudioSceneBeat } from './studioTypes';

export const BOXING_TIME_FREEZE_PROJECT_ID = 'boxing-time-freeze';
export const BOXING_TIME_FREEZE_DURATION = 42.0;

function estimateEnglishSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const vowelGroups = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, vowelGroups ? vowelGroups.length : 1);
}

function buildWordTimingsFromScenes(scenes: StudioSceneBeat[]): WordTiming[] {
  const timings: WordTiming[] = [];
  for (const sc of scenes) {
    const tokens = sc.phrase.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const weights = tokens.map((tok) => {
      const base = estimateEnglishSyllables(tok);
      const pauseBoost = /[.,!?—"]$/.test(tok) ? 0.55 : 0;
      return base + pauseBoost;
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    const speakStart = sc.start + 0.05;
    const speakEnd = Math.max(speakStart + 0.14, sc.end - 0.05);
    const span = speakEnd - speakStart;
    let cursor = speakStart;
    for (let i = 0; i < tokens.length; i++) {
      const dur = (weights[i] / totalW) * span;
      const wStart = Number(cursor.toFixed(3));
      const wEnd = Number((i === tokens.length - 1 ? speakEnd : cursor + dur).toFixed(3));
      timings.push({ word: tokens[i], start: wStart, end: wEnd, sceneId: sc.id });
      cursor += dur;
    }
  }
  return timings;
}

/**
 * Procedural 24kHz mono 16-bit WAV foley track synchronized to all 15 beats (1A-7B):
 * boxing bell, glove thuds, deep inhale + bass time-freeze drops, crystalline static hum,
 * bicep slap, water pour, exhale snap-back, whiff whoosh, slip squeak, and heavy canvas KO!
 */
export function createBoxingTimeFreezeFoleyWavBlob(
  durationSec = BOXING_TIME_FREEZE_DURATION,
): Blob {
  const sampleRate = 24000;
  const numSamples = Math.max(sampleRate, Math.floor(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let noiseState = 884217;
  const nextNoise = () => {
    noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // 1A (0.12s): Classic boxing ring bell DING!
    if (t >= 0.12 && t < 1.8) {
      const dt = t - 0.12;
      const env = Math.exp(-dt * 2.6);
      const bell =
        Math.sin(2 * Math.PI * 842 * dt) * 0.55 +
        Math.sin(2 * Math.PI * 1690 * dt) * 0.25 +
        Math.sin(2 * Math.PI * 2410 * dt) * 0.14;
      sample += bell * env * 0.22;
    }

    // 1B (2.85s & 3.45s): Heavy leather boxing gloves slamming together
    for (const clashT of [2.85, 3.45]) {
      const dt = t - clashT;
      if (dt >= 0 && dt < 0.22) {
        const env = Math.exp(-dt * 22);
        const thud = Math.sin(2 * Math.PI * (125 - dt * 180) * dt) * 0.34;
        const leather = nextNoise() * Math.exp(-dt * 38) * 0.18;
        sample += (thud + leather) * env;
      }
    }

    // Time-freeze bass drop + airy inhale at 2A (5.45s) and dramatic 4B (18.95s)
    for (const freezeT of [5.45, 18.95]) {
      const inhaleDt = t - (freezeT - 0.38);
      if (inhaleDt >= 0 && inhaleDt < 0.38) {
        const inEnv = Math.sin((inhaleDt / 0.38) * Math.PI);
        sample += nextNoise() * inEnv * 0.08;
      }
      const dt = t - freezeT;
      if (dt >= 0 && dt < 0.95) {
        const bassEnv = Math.exp(-dt * 3.8) * Math.min(1, dt * 65);
        const freq = 155 * Math.pow(0.24, dt / 0.95);
        sample += Math.sin(2 * Math.PI * freq * dt) * bassEnv * 0.38;
        const crystalEnv = Math.exp(-dt * 4.5) * 0.09;
        sample += Math.sin(2 * Math.PI * (1120 - dt * 320) * dt) * crystalEnv;
      }
    }

    // Subtle cold ethereal drone during frozen windows (5.8..13.9s & 19.3..35.3s)
    const isFrozenAudio = (t >= 5.8 && t <= 13.9) || (t >= 19.3 && t <= 35.3);
    if (isFrozenAudio) {
      sample +=
        (Math.sin(2 * Math.PI * 108 * t) * 0.022 + Math.sin(2 * Math.PI * 324 * t) * 0.011) *
        (0.85 + 0.15 * Math.sin(t * 2.1));
    }

    // Time snap-back exhale whoosh at 3B (13.95s) and 7A (35.35s)
    for (const resumeT of [13.95, 35.35]) {
      const dt = t - resumeT;
      if (dt >= 0 && dt < 0.55) {
        const env = Math.sin((dt / 0.55) * Math.PI);
        const sweepFreq = 180 + (dt / 0.55) * 620;
        sample += (Math.sin(2 * Math.PI * sweepFreq * dt) * 0.14 + nextNoise() * 0.09) * env;
      }
    }

    // 4A (16.2s, 16.75s, 17.3s): Heavy heavyweight charging footsteps on ring canvas
    for (const stepT of [16.2, 16.75, 17.3]) {
      const dt = t - stepT;
      if (dt >= 0 && dt < 0.18) {
        const env = Math.exp(-dt * 24);
        sample += Math.sin(2 * Math.PI * (82 - dt * 110) * dt) * env * 0.28;
      }
    }

    // 5A (22.65s): Comedic dull thud tapping champion's rock-hard frozen bicep
    if (t >= 22.65 && t < 22.88) {
      const dt = t - 22.65;
      const env = Math.exp(-dt * 28);
      sample += Math.sin(2 * Math.PI * 195 * dt) * env * 0.24;
    }

    // 6A (27.4s, 28.05s): Quick fabric tug / shoelace knot cinch
    for (const tieT of [27.4, 28.05]) {
      const dt = t - tieT;
      if (dt >= 0 && dt < 0.14) {
        const env = Math.sin((dt / 0.14) * Math.PI);
        sample += nextNoise() * env * 0.11;
      }
    }

    // 6B (29.8s..31.5s): Soft glugging water pour onto canvas
    if (t >= 29.8 && t < 31.5) {
      const dt = t - 29.8;
      const env = Math.sin((dt / 1.7) * Math.PI);
      const glug = Math.sin(2 * Math.PI * (420 + Math.sin(dt * 22) * 140) * dt) * 0.06;
      sample += (glug + nextNoise() * 0.05) * env;
    }

    // 7A (36.1s): Massive right hook whiffing furiously through empty air!
    if (t >= 36.1 && t < 36.65) {
      const dt = t - 36.1;
      const env = Math.sin((dt / 0.55) * Math.PI);
      sample += (nextNoise() * 0.22 + Math.sin(2 * Math.PI * (240 - dt * 210) * dt) * 0.12) * env;
    }

    // 7B (37.55s): Wet sneaker slip squeak + (38.85s): MASSIVE Heavyweight Faceplant KO Boom!
    if (t >= 37.55 && t < 37.92) {
      const dt = t - 37.55;
      const env = Math.sin((dt / 0.37) * Math.PI);
      const freq = 920 + (dt / 0.37) * 580;
      sample += Math.sin(2 * Math.PI * freq * dt) * env * 0.16;
    }
    if (t >= 38.85 && t < 39.75) {
      const dt = t - 38.85;
      const boomEnv = Math.exp(-dt * 5.2);
      const boom = Math.sin(2 * Math.PI * (76 - dt * 42) * dt) * boomEnv * 0.52;
      const canvasSlap = nextNoise() * Math.exp(-dt * 18) * 0.28;
      sample += boom + canvasSlap;
    }

    const clamped = Math.max(-0.92, Math.min(0.92, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const BOXING_PROTAGONIST_APPEARANCE: CharacterAppearance = {
  id: 'boxing_time_protagonist',
  name: 'Protagonis (Pengendali Waktu)',
  skinColor: '#ffffff',
  hairColor: '#222028',
  coatColor: '#cbd5e1', // Plain light grey short-sleeve t-shirt
  coatShadeColor: '#94a3b8',
  vestColor: '#1e293b', // Dark athletic track pants
  tieColor: '#e2e8f0',
  headgear: 'none',
  hatColor: '#334155',
  hatBandColor: '#64748b',
  glasses: false,
  mustache: false,
  outfitStyle: 'gym_crop',
  hairStyle: 'bald', // Handled dynamically by VerletHairRig (short messy hair)
  footwearStyle: 'sneaker',
};

export const BOXING_TIME_FREEZE_SCENES: StudioSceneBeat[] = [
  {
    id: 1,
    title: '1A · Heavyweight vs Average Guy (Wide)',
    start: 0.0,
    end: 2.6,
    phrase: 'A man won a fight against a heavyweight champion...',
    emphasisWords: ['won', 'heavyweight', 'champion...'],
    cameraMove: 'Low Angle Wide Shot from Protagonist Corner',
    mathFormula: 'box_s1a_low_wide(u)',
    lightPreset: 'hero_penicillin',
    lightingLabel: 'Warm Overhead Arena Spotlights',
    lightMood: 'spotlight_hero',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 2,
    title: '1B · Without Throwing a Single Punch',
    start: 2.6,
    end: 5.1,
    phrase: '...without throwing a single punch.',
    emphasisWords: ['without', 'single', 'punch.'],
    cameraMove: 'Cut MS Glove Clash -> Whip Pan to Protagonist',
    mathFormula: 'box_s1b_clash_whip(u)',
    lightPreset: 'hero_penicillin',
    lightingLabel: 'Dramatic Ring Contrast',
    lightMood: 'spotlight_hero',
  },
  {
    id: 3,
    title: '2A · Freeze Time (Inhale & Shockwave)',
    start: 5.1,
    end: 7.7,
    phrase: 'His superpower was simple: he could freeze time...',
    emphasisWords: ['superpower', 'freeze', 'time...'],
    cameraMove: 'MCU Slow Push-In + Cold Freeze Grading Shift',
    mathFormula: 'box_s2a_freeze_push(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Warm Arena -> Cold Static Time-Freeze',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 4,
    title: '2B · Walking Past Frozen Referee & Crowd',
    start: 7.7,
    end: 10.4,
    phrase: '...for as long as he wanted.',
    emphasisWords: ['long', 'wanted.'],
    cameraMove: 'Lateral Tracking Shot Past Frozen Statues',
    mathFormula: 'box_s2b_lateral_track(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Cold Static Time-Freeze',
    lightMood: 'cool_mystery',
  },
  {
    id: 5,
    title: '3A · Weird Side Effect (180° Arc)',
    start: 10.4,
    end: 13.2,
    phrase: 'But the weird side effect was that time only stayed frozen...',
    emphasisWords: ['weird', 'side', 'effect', 'frozen...'],
    cameraMove: '180° Orbit / Arc Shot Around Protagonist',
    mathFormula: 'box_s3a_orbit_180(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Still Cyan Arena Freeze',
    lightMood: 'cool_mystery',
  },
  {
    id: 6,
    title: '3B · While He Held His Breath (Exhale)',
    start: 13.2,
    end: 15.8,
    phrase: '...while he held his breath.',
    emphasisWords: ['held', 'breath.'],
    cameraMove: 'Close-Up Exhale -> Rack Focus to Referee Resuming',
    mathFormula: 'box_s3b_exhale_rack(u)',
    lightPreset: 'hero_penicillin',
    lightingLabel: 'Cold Freeze -> Warm Arena Snap-Back',
    lightMood: 'spotlight_hero',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 7,
    title: '4A · Champion Charges In (Handheld)',
    start: 15.8,
    end: 18.4,
    phrase: 'When the champion charged at him,',
    emphasisWords: ['champion', 'charged'],
    cameraMove: 'Dynamic Handheld Tracking -> Cut Over-the-Shoulder',
    mathFormula: 'box_s4a_charge_ots(u)',
    lightPreset: 'thermal_split',
    lightingLabel: 'High-Intensity Arena Key',
    lightMood: 'sunset_drama',
    sfxId: 'sfx_riser_tension',
  },
  {
    id: 8,
    title: '4B · Deep Breath & Bullet-Time Fist Freeze',
    start: 18.4,
    end: 21.6,
    phrase: '...he took one deep breath and froze the entire room.',
    emphasisWords: ['deep', 'breath', 'froze', 'room.'],
    cameraMove: 'ECU Inhale -> Bullet-Time Orbit Around Frozen Fist',
    mathFormula: 'box_s4b_ecu_bullet_orbit(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Shockwave Burst -> Frozen Bullet-Time',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 9,
    title: '5A · Rock-Hard Arm (Ouch!)',
    start: 21.6,
    end: 24.3,
    phrase: "He knew he couldn't knock the guy out...",
    emphasisWords: ["couldn't", 'knock', 'out...'],
    cameraMove: 'Side Medium Two-Shot Testing Frozen Arm',
    mathFormula: 'box_s5a_bicep_twoshot(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Cold Static Time-Freeze',
    lightMood: 'cool_mystery',
  },
  {
    id: 10,
    title: '5B · Running Out of Air (Urgency)',
    start: 24.3,
    end: 26.6,
    phrase: '...before running out of air.',
    emphasisWords: ['running', 'out', 'air.'],
    cameraMove: 'MCU Subtle Handheld + Tilt Up Urgency',
    mathFormula: 'box_s5b_air_urgency(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Tense Cold Spotlight',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_heartbeat_thump',
  },
  {
    id: 11,
    title: '6A · Tying the Champion’s Shoelaces Together',
    start: 26.6,
    end: 29.4,
    phrase: "So instead, he tied the champion's shoelaces together,",
    emphasisWords: ['tied', 'shoelaces', 'together,'],
    cameraMove: 'Low Angle Canvas Close-Up on White Laces',
    mathFormula: 'box_s6a_shoelace_cu(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Crisp Low Floor Spotlight',
    lightMood: 'cool_mystery',
  },
  {
    id: 12,
    title: '6B · Spilling Water Under His Front Foot',
    start: 29.4,
    end: 32.3,
    phrase: '...spilled a water bottle under his front foot,',
    emphasisWords: ['spilled', 'water', 'front', 'foot,'],
    cameraMove: 'Insert Close-Up Tilted Bottle & Reflective Puddle',
    mathFormula: 'box_s6b_water_insert(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Glossy Puddle Specular Highlight',
    lightMood: 'cool_mystery',
  },
  {
    id: 13,
    title: '6C · Stepping Calmly Behind Him',
    start: 32.3,
    end: 35.0,
    phrase: '...and stepped behind him.',
    emphasisWords: ['stepped', 'behind', 'him.'],
    cameraMove: 'Medium Wide Shot from Champion Front',
    mathFormula: 'box_s6c_step_behind(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Cold Static Time-Freeze',
    lightMood: 'cool_mystery',
  },
  {
    id: 14,
    title: '7A · Exhale & Time Snaps Back (Whiff!)',
    start: 35.0,
    end: 37.6,
    phrase: 'The second he exhaled, time snapped back—',
    emphasisWords: ['exhaled,', 'snapped', 'back—'],
    cameraMove: 'Close-Up Exhale -> Quick Cut MS Wild Whiff',
    mathFormula: 'box_s7a_exhale_whiff(u)',
    lightPreset: 'hero_penicillin',
    lightingLabel: 'Instant Warm Arena Restoration',
    lightMood: 'spotlight_hero',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 15,
    title: '7B · Trip, Slip & Knocked Out Cold',
    start: 37.6,
    end: BOXING_TIME_FREEZE_DURATION,
    phrase: '...and the champion knocked himself out cold.',
    emphasisWords: ['knocked', 'himself', 'out', 'cold.'],
    cameraMove: 'Wide Action Fall -> Low Angle Canvas KO Finale',
    mathFormula: 'box_s7b_ko_finale(u)',
    lightPreset: 'hero_penicillin',
    lightingLabel: 'Dramatic Overhead KO Spotlight',
    lightMood: 'spotlight_hero',
    sfxId: 'sfx_boom_hit',
  },
];

export function buildBoxingTimeFreezeProject(): ShortProject {
  const now = new Date().toISOString();
  const overrides = createEmptyOverrides();
  // Clean Plan B lineart & halftone style, zero floating comic emotes or text!
  overrides.stickmanStyle = {
    ...getStickmanStylePresetConfig('plan_b_wire'),
    preset: 'plan_b_wire',
    expressive3DFace: true,
    curvedLimbs: true,
    chunkyFootwearAndMittens: false,
    comicEmotes3D: false,
    comicEmoteOverride: 'none',
    steppedAnimation: false,
    steppedFps: 60,
  };

  return {
    id: BOXING_TIME_FREEZE_PROJECT_ID,
    title: 'Time-Freeze Boxing KO (15 Scenes)',
    topic:
      'An ordinary guy beats a towering heavyweight boxing champion without throwing a single punch—by holding his breath to freeze time, tying the champion’s shoelaces together, pouring water under his front boot, and stepping behind him before exhaling.',
    folder: 'Superpower Time',
    language: 'English',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 1,
    noOnScreenText: true,
    stageTheme: 'boxing_time_freeze',
    palette: {
      wall: '#0e1320',
      floor: '#475569',
      accent: '#dc2626',
      skyTop: '#070a12',
      skyHorizon: '#162033',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: BOXING_PROTAGONIST_APPEARANCE,
    voiceName: 'Charon',
    voiceStyle: 'crisp cinematic storytelling with deadpan comedic payoff',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_dark_tension',
    bgmVolume: 0.14,
    sfxVolume: 0.78,
    durationSec: BOXING_TIME_FREEZE_DURATION,
    audioSource: {
      kind: 'blob',
      blob: createBoxingTimeFreezeFoleyWavBlob(BOXING_TIME_FREEZE_DURATION),
    },
    scenes: BOXING_TIME_FREEZE_SCENES,
    wordTimings: buildWordTimingsFromScenes(BOXING_TIME_FREEZE_SCENES),
    directorOverrides: overrides,
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
