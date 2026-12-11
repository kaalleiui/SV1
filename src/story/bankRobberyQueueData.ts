import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  getStickmanStylePresetConfig,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { CharacterAppearance, ShortProject, StudioSceneBeat } from './studioTypes';

export const BANK_ROBBERY_QUEUE_PROJECT_ID = 'bank-robbery-queue';
export const BANK_ROBBERY_QUEUE_DURATION = 38.4;

function estimateIndonesianSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 1;
  const vowelGroups = clean.match(/[aeiou]+/g);
  return Math.max(1, vowelGroups ? vowelGroups.length : 1);
}

function buildWordTimingsFromScenes(scenes: StudioSceneBeat[]): WordTiming[] {
  const timings: WordTiming[] = [];
  for (const sc of scenes) {
    const tokens = sc.phrase.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const weights = tokens.map((tok) => {
      const base = estimateIndonesianSyllables(tok);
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
 * Procedural 24kHz mono 16-bit WAV foley & comedic heist beat track
 * synced to all 16 scenes of "Perampok Bank Tertib Antrean".
 */
export function createBankRobberyFoleyWavBlob(
  durationSec = BANK_ROBBERY_QUEUE_DURATION,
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

  let noiseState = 133791;
  const nextNoise = () => {
    noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // Subtle analog wall-clock tick every 0.5s (gets louder in Scene 8B @ 35.6s!)
    const tickPhase = t % 0.5;
    if (tickPhase < 0.016) {
      const isTock = Math.floor(t / 0.5) % 2 === 1;
      const clockBoost = t >= 35.4 ? 2.6 : 0.65;
      const env = Math.exp(-tickPhase * 240);
      sample += Math.sin(2 * Math.PI * (isTock ? 1420 : 1880) * tickPhase) * env * 0.055 * clockBoost;
    }

    // Scene 1A (0.18s): Glass double-door slam burst + heavy low thud
    if (t >= 0.18 && t < 0.65) {
      const dt = t - 0.18;
      const thud = Math.sin(2 * Math.PI * (105 - dt * 95) * dt) * Math.exp(-dt * 12) * 0.42;
      const rattle = nextNoise() * Math.exp(-dt * 24) * 0.22;
      sample += thud + rattle;
    }

    // Scene 1B (2.30s): Tense dramatic bass sting as crowd drops
    if (t >= 2.30 && t < 3.45) {
      const dt = t - 2.30;
      const env = Math.exp(-dt * 2.8) * Math.min(1, dt * 40);
      sample += (Math.sin(2 * Math.PI * 72 * dt) + 0.4 * Math.sin(2 * Math.PI * 108 * dt)) * env * 0.24;
    }

    // Scene 2A (4.65s): Comedic downward sigh / record drop when he holsters pistol
    if (t >= 4.65 && t < 5.35) {
      const dt = t - 4.65;
      const freq = 340 * Math.pow(0.35, dt / 0.7);
      const env = Math.sin((dt / 0.7) * Math.PI) * 0.14;
      sample += Math.sin(2 * Math.PI * freq * dt) * env;
    }

    // Scene 2B (7.6s & 8.45s): Metallic stanchion clanks as Robber straightens queue poles
    for (const clankT of [7.6, 8.45]) {
      const dt = t - clankT;
      if (dt >= 0 && dt < 0.22) {
        const env = Math.exp(-dt * 22);
        sample += (Math.sin(2 * Math.PI * 620 * dt) + 0.6 * Math.sin(2 * Math.PI * 1190 * dt)) * env * 0.18;
      }
    }

    // Scene 4B (17.55s): Sharp angry palm slap onto top of stanchion pole!
    if (t >= 17.55 && t < 17.85) {
      const dt = t - 17.55;
      const slap = nextNoise() * Math.exp(-dt * 42) * 0.36;
      const ring = Math.sin(2 * Math.PI * 480 * dt) * Math.exp(-dt * 16) * 0.28;
      sample += slap + ring;
    }

    // Scene 6A (24.3s): Clean friendly kiosk touch beep!
    if (t >= 24.3 && t < 24.52) {
      const dt = t - 24.3;
      const env = Math.exp(-dt * 18);
      sample += Math.sin(2 * Math.PI * 1046 * dt) * env * 0.2;
    }

    // Scene 6B (25.65s): Mechanical thermal ticket printer zip
    if (t >= 25.65 && t < 26.12) {
      const dt = t - 25.65;
      const env = Math.sin((dt / 0.47) * Math.PI);
      sample += Math.sin(2 * Math.PI * (320 + Math.sin(dt * 95) * 40) * dt) * env * 0.11;
    }

    // Scene 8A (33.05s): Duffel bag zipper pull + soft cash thump on counter (34.15s)
    if (t >= 33.05 && t < 33.48) {
      const dt = t - 33.05;
      const env = Math.sin((dt / 0.43) * Math.PI);
      sample += (Math.sin(2 * Math.PI * (900 + dt * 1200) * dt) * 0.08 + nextNoise() * 0.06) * env;
    }
    if (t >= 34.15 && t < 34.35) {
      const dt = t - 34.15;
      sample += Math.sin(2 * Math.PI * 110 * dt) * Math.exp(-dt * 28) * 0.22;
    }

    // Scene 8B (37.15s): Deadpan comedic punchline pluck
    if (t >= 37.15 && t < 37.6) {
      const dt = t - 37.15;
      const env = Math.exp(-dt * 9);
      sample += Math.sin(2 * Math.PI * 220 * dt) * env * 0.22;
    }

    const clamped = Math.max(-0.92, Math.min(0.92, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const ROBBER_HERO_APPEARANCE: CharacterAppearance = {
  id: 'bank_robber_protagonist',
  name: 'Perampok (Setor Tunai)',
  skinColor: '#ffffff',
  hairColor: '#181a22',
  coatColor: '#1e2028',
  coatShadeColor: '#111218',
  vestColor: '#15171e',
  tieColor: '#374151',
  headgear: 'none',
  hatColor: '#181a22',
  hatBandColor: '#2d313d',
  glasses: false,
  mustache: false,
  outfitStyle: 'hoodie',
  hairStyle: 'bald',
  footwearStyle: 'sleek_black',
};

export const BANK_ROBBERY_QUEUE_SCENES: StudioSceneBeat[] = [
  {
    id: 1,
    title: '1A · Dobrakan Pintu Bank',
    start: 0.0,
    end: 2.25,
    phrase: 'Perampok ini berhasil bikin satu bank...',
    emphasisWords: ['Perampok', 'satu', 'bank...'],
    cameraMove: 'Low Angle Wide -> Whip Pan + Sharp Handheld Shake',
    mathFormula: 'bank_s1a_door_burst_whip(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Crisp Bright Bank Lobby',
    lightMood: 'morning_day',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 2,
    title: '1B · Satu Bank Panik Tiarap',
    start: 2.25,
    end: 4.35,
    phrase: '...panik ketakutan,',
    emphasisWords: ['panik', 'ketakutan,'],
    cameraMove: 'Quick Cut MWS -> Fast Crash Zoom In',
    mathFormula: 'bank_s1b_panic_crash_zoom(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Tense High-Contrast Lobby',
    lightMood: 'morning_day',
    sfxId: 'sfx_riser_tension',
  },
  {
    id: 3,
    title: '2A · Turunkan Pistol & Hela Napas',
    start: 4.35,
    end: 6.75,
    phrase: '...tapi bukannya ngambil uang,',
    emphasisWords: ['bukannya', 'ngambil', 'uang,'],
    cameraMove: 'Medium Shot -> Smooth 45° Orbit Arc',
    mathFormula: 'bank_s2a_holster_orbit(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Neutral Comedic Beat',
    lightMood: 'morning_day',
  },
  {
    id: 4,
    title: '2B · Sibuk Merapikan Tiang Antrean',
    start: 6.75,
    end: 9.45,
    phrase: '...dia malah sibuk merapikan antrean!',
    emphasisWords: ['sibuk', 'merapikan', 'antrean!'],
    cameraMove: 'Medium Shot -> Slow Dolly Out to Full Shot',
    mathFormula: 'bank_s2b_stanchion_dolly_out(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Glossy Lobby',
    lightMood: 'morning_day',
  },
  {
    id: 5,
    title: '3A · Kasir Gemetar Dorong Uang',
    start: 9.45,
    end: 11.75,
    phrase: 'Awalnya semua orang mengira...',
    emphasisWords: ['semua', 'orang', 'mengira...'],
    cameraMove: 'Over-the-Shoulder (OTS) -> Subtle Tension Drift',
    mathFormula: 'bank_s3a_teller_ots(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Teller Glass Reflection',
    lightMood: 'morning_day',
  },
  {
    id: 6,
    title: '3B · Lirik Brankas Baja Besar',
    start: 11.75,
    end: 14.0,
    phrase: '...dia bakal menguras brankas.',
    emphasisWords: ['menguras', 'brankas.'],
    cameraMove: 'Rack Focus Shift (Teller -> Round Steel Vault -> Teller)',
    mathFormula: 'bank_s3b_vault_rack_focus(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Steel Vault Depth Contrast',
    lightMood: 'cool_mystery',
  },
  {
    id: 7,
    title: '4A · POV Antrean Berantakan',
    start: 14.0,
    end: 16.4,
    phrase: 'Tapi pas lihat antrean nasabah berantakan,',
    emphasisWords: ['antrean', 'berantakan,'],
    cameraMove: 'Robber POV -> Slow Sweeping Pan',
    mathFormula: 'bank_s4a_messy_crowd_pov_pan(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Clean Lobby Overview',
    lightMood: 'morning_day',
  },
  {
    id: 8,
    title: '4B · Emosi Tepuk Tiang Pembatas',
    start: 16.4,
    end: 18.8,
    phrase: '...si perampok ini malah emosi karena nggak tertib.',
    emphasisWords: ['emosi', 'nggak', 'tertib.'],
    cameraMove: 'ECU Masked Eyes -> Hard Cut Low Angle Slap',
    mathFormula: 'bank_s4b_ecu_eyes_then_slap(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Dramatic Key Highlight',
    lightMood: 'spotlight_hero',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 9,
    title: '5A · Arahkan Nasabah Masuk Jalur',
    start: 18.8,
    end: 21.35,
    phrase: 'Dia langsung nyuruh nasabah berbaris rapi...',
    emphasisWords: ['berbaris', 'rapi...'],
    cameraMove: 'Smooth Lateral Truck Tracking Shot',
    mathFormula: 'bank_s5a_lateral_track(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Daylight Lobby',
    lightMood: 'morning_day',
  },
  {
    id: 10,
    title: '5B · Cek Kertas Struk & Tukar Urutan',
    start: 21.35,
    end: 23.75,
    phrase: '...sesuai nomor urut,',
    emphasisWords: ['nomor', 'urut,'],
    cameraMove: 'Front-On MWS -> Tilt Down to Tickets -> Tilt Up',
    mathFormula: 'bank_s5b_ticket_tilt_swap(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Balanced Lobby Fill',
    lightMood: 'morning_day',
  },
  {
    id: 11,
    title: '6A · Bantu Nenek di Mesin Kios',
    start: 23.75,
    end: 26.15,
    phrase: '...bahkan bantuin nenek-nenek...',
    emphasisWords: ['bantuin', 'nenek-nenek...'],
    cameraMove: 'Side Medium Two-Shot -> Comedic Slow Push-In',
    mathFormula: 'bank_s6a_grandma_kiosk_push(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Friendly Corner Glow',
    lightMood: 'golden_hour',
  },
  {
    id: 12,
    title: '6B · Ambil Struk & Antar Nenek ke Depan',
    start: 26.15,
    end: 28.65,
    phrase: '...ngambil nomor antrean di mesin.',
    emphasisWords: ['nomor', 'antrean', 'mesin.'],
    cameraMove: 'Insert CU Ticket Slot -> Cut MS Escort to Queue',
    mathFormula: 'bank_s6b_ticket_insert_cut(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Crisp Kiosk Highlight',
    lightMood: 'morning_day',
  },
  {
    id: 13,
    title: '7A · Kasir Cemas di Balik Kaca',
    start: 28.65,
    end: 30.65,
    phrase: 'Pas kasir nanya...',
    emphasisWords: ['kasir', 'nanya...'],
    cameraMove: 'MCU Behind Teller Glass + Subtle Nervous Handheld',
    mathFormula: 'bank_s7a_teller_mcu_nervous(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Glass Rim Reflection',
    lightMood: 'morning_day',
  },
  {
    id: 14,
    title: '7B · Kasir Tunjuk Uang & Tas Duffel',
    start: 30.65,
    end: 32.65,
    phrase: '...mau rampok berapa,',
    emphasisWords: ['rampok', 'berapa,'],
    cameraMove: 'OTS Behind Robber -> Gentle Zoom In',
    mathFormula: 'bank_s7b_ots_money_zoom(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Clean Counter Lighting',
    lightMood: 'morning_day',
  },
  {
    id: 15,
    title: '8A · Setor Tunai dari Tas Sendiri',
    start: 32.65,
    end: 35.45,
    phrase: 'dia cuma jawab, "Saya mau setor tunai, Mbak."',
    emphasisWords: ['setor', 'tunai,'],
    cameraMove: 'Side MS Teller Counter -> Slow Dolly In',
    mathFormula: 'bank_s8a_deposit_dolly_in(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Punchline Counter',
    lightMood: 'morning_day',
  },
  {
    id: 16,
    title: '8B · Tunjuk Jam 14.55 & Wajah Kasir Melongo',
    start: 35.45,
    end: BANK_ROBBERY_QUEUE_DURATION,
    phrase: '"Tadi buru-buru takut banknya keburu tutup."',
    emphasisWords: ['takut', 'keburu', 'tutup."'],
    cameraMove: 'Quick Tilt Up to 14:55 Wall Clock -> Hard Cut Deadpan MCU',
    mathFormula: 'bank_s8b_clock_tilt_punchline(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Deadpan Comedic Finale',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
];

export function buildBankRobberyQueueProject(): ShortProject {
  const now = new Date().toISOString();
  const overrides = createEmptyOverrides();
  // Plan B lineart & halftone shadow shader default — zero floating comic emotes!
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
    id: BANK_ROBBERY_QUEUE_PROJECT_ID,
    title: 'Perampok Bank Tertib Antrean (16 Scenes)',
    topic:
      'Seorang pria bertopeng ski mendobrak pintu bank hingga seisi ruangan panik, tetapi alih-alih merampok, ia merapikan antrean dan membantu nenek mengambil nomor antrean—ternyata ia cuma buru-buru setor tunai sebelum pukul 15.00.',
    folder: 'Comedy Bank',
    language: 'Indonesian',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 1,
    noOnScreenText: true,
    stageTheme: 'bank_robbery_queue',
    palette: {
      wall: '#dfe4ea',
      floor: '#e9ecef',
      accent: '#c92a35',
      skyTop: '#7cb5ec',
      skyHorizon: '#eef5fc',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: ROBBER_HERO_APPEARANCE,
    voiceName: 'Charon',
    voiceStyle: 'cerita komedi deadpan Indonesia dengan tempo tajam',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_warm_story',
    bgmVolume: 0.12,
    sfxVolume: 0.72,
    durationSec: BANK_ROBBERY_QUEUE_DURATION,
    audioSource: {
      kind: 'blob',
      blob: createBankRobberyFoleyWavBlob(BANK_ROBBERY_QUEUE_DURATION),
    },
    scenes: BANK_ROBBERY_QUEUE_SCENES,
    wordTimings: buildWordTimingsFromScenes(BANK_ROBBERY_QUEUE_SCENES),
    directorOverrides: overrides,
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
