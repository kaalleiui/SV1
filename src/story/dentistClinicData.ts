import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  getStickmanStylePresetConfig,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { CharacterAppearance, ShortProject, StudioSceneBeat } from './studioTypes';

export const DENTIST_CLINIC_PROJECT_ID = 'dentist-clinic-scared';
export const DENTIST_CLINIC_DURATION = 37.5;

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
      const pauseBoost = /[.,!?—'"]$/.test(tok) ? 0.55 : 0;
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
 * Procedural 24kHz mono 16-bit WAV foley track synced to all 11 comedic beats
 * of "Pasien & Dokter Gigi".
 */
export function createDentistClinicFoleyWavBlob(
  durationSec = DENTIST_CLINIC_DURATION,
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

  let noiseState = 884213;
  const nextNoise = () => {
    noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // Very soft clinic air-conditioner room tone
    sample += nextNoise() * 0.004;

    // 1B (2.85s..5.8s): Soft rhythmic sniffling / comedic crying hiccups on Hard Cut
    if (t >= 2.85 && t < 6.0) {
      const dt = t - 2.85;
      const sobCycle = dt % 0.62;
      if (sobCycle < 0.16) {
        const env = Math.sin((sobCycle / 0.16) * Math.PI);
        const pitch = 390 + Math.sin(sobCycle * 28) * 55;
        sample += (Math.sin(2 * Math.PI * pitch * sobCycle) * 0.075 + nextNoise() * 0.025) * env;
      }
    }

    // 2B (9.8s..13.1s): Rapid metallic syringe rattling & trembling shimmer against stainless tray
    if (t >= 9.8 && t < 13.1) {
      const dt = t - 9.8;
      const rattleGate = (dt * 11.5) % 1.0;
      if (rattleGate < 0.18) {
        const env = Math.exp(-rattleGate * 28) * Math.min(1, dt * 2.5);
        sample +=
          (Math.sin(2 * Math.PI * 2450 * dt) * 0.09 +
            Math.sin(2 * Math.PI * 3820 * dt) * 0.06) *
          env;
      }
    }

    // 2C (13.38s): Sharp metallic clatter as syringe drops onto stainless tray + swoon thump
    if (t >= 13.38 && t < 13.85) {
      const dt = t - 13.38;
      const env = Math.exp(-dt * 15);
      sample +=
        (Math.sin(2 * Math.PI * 1920 * dt) * 0.18 +
          Math.sin(2 * Math.PI * 3140 * dt) * 0.12 +
          nextNoise() * 0.08 * Math.exp(-dt * 35)) *
        env;
    }
    if (t >= 14.1 && t < 14.65) {
      const dt = t - 14.1;
      const freq = 260 * Math.pow(0.42, dt / 0.55);
      sample += Math.sin(2 * Math.PI * freq * dt) * Math.sin((dt / 0.55) * Math.PI) * 0.11;
    }

    // 3A (17.2s): Soft cushioned leather creak as Patient slides off dental chair
    if (t >= 17.2 && t < 17.65) {
      const dt = t - 17.2;
      sample += Math.sin(2 * Math.PI * (145 + dt * 45) * dt) * Math.sin((dt / 0.45) * Math.PI) * 0.06;
    }

    // 3B (20.35s): Crisp paper tissue pull rustle from plain box
    if (t >= 20.35 && t < 20.72) {
      const dt = t - 20.35;
      const env = Math.sin((dt / 0.37) * Math.PI);
      sample += nextNoise() * env * 0.095;
    }

    // 3B/3C (22.1s, 22.6s, 32.3s): Gentle reassuring shoulder pats
    for (const patT of [22.05, 22.58, 32.35]) {
      const dt = t - patT;
      if (dt >= 0 && dt < 0.12) {
        sample += Math.sin(2 * Math.PI * 120 * dt) * Math.exp(-dt * 36) * 0.13;
      }
    }

    // 4A (26.9s): Relieved deep exhale + small hopeful chime
    if (t >= 26.85 && t < 27.55) {
      const dt = t - 26.85;
      const env = Math.sin((dt / 0.7) * Math.PI);
      sample += nextNoise() * env * 0.032;
    }

    // 4C (34.85s): Deadpan comedic freeze pluck as Dentist stares in shock while Patient exits!
    if (t >= 34.85 && t < 35.65) {
      const dt = t - 34.85;
      const env = Math.exp(-dt * 6.5);
      sample +=
        (Math.sin(2 * Math.PI * 246.94 * dt) * 0.16 +
          Math.sin(2 * Math.PI * 369.99 * dt) * 0.07) *
        env;
    }

    const clamped = Math.max(-0.92, Math.min(0.92, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const PATIENT_HERO_APPEARANCE: CharacterAppearance = {
  id: 'dentist_patient_hero',
  name: 'Pasien (Santai)',
  skinColor: '#f7dec8',
  hairColor: '#3a2c24',
  coatColor: '#5ea89b', // Plain casual sage-teal short-sleeve tee
  coatShadeColor: '#48887d',
  vestColor: '#d9c8a9', // Casual khaki chino tone
  tieColor: '#8ecae6', // Matching light-blue bib accent
  headgear: 'none',
  hatColor: '#5ea89b',
  hatBandColor: '#48887d',
  glasses: false,
  mustache: false,
  outfitStyle: 'lilac_tee_skirt', // Short-sleeve tee silhouette (skirt hidden in world builder)
  hairStyle: 'short',
  footwearStyle: 'sneaker',
};

export const DENTIST_DOCTOR_APPEARANCE: CharacterAppearance = {
  id: 'dentist_doctor_scared',
  name: 'Dokter Gigi (Takut Jarum)',
  skinColor: '#fbe4d0',
  hairColor: '#252b38',
  coatColor: '#f8fafc', // Plain crisp white long-sleeve lab coat
  coatShadeColor: '#dce6f2',
  vestColor: '#1e293b', // Dark dress shirt underneath
  tieColor: '#7dd3fc', // Light-blue medical glove / mask accent
  headgear: 'none',
  hatColor: '#f8fafc',
  hatBandColor: '#7dd3fc',
  glasses: true, // Thin-frame glasses
  mustache: false,
  outfitStyle: 'coat', // Crisp white long-sleeve doctor lab coat + dark trousers
  hairStyle: 'short',
  footwearStyle: 'sleek_black',
};

export const DENTIST_CLINIC_SCENES: StudioSceneBeat[] = [
  {
    id: 1,
    title: '1A · Pasien Duduk Rileks di Kursi Gigi',
    start: 0.0,
    end: 2.8,
    phrase: 'Pasien ini datang mau cabut gigi,',
    emphasisWords: ['Pasien', 'cabut', 'gigi,'],
    cameraMove: 'Medium Shot (Static) pada Pasien',
    mathFormula: 'dentist_s1a_patient_static(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Clean Dental Clinic',
    lightMood: 'morning_day',
  },
  {
    id: 2,
    title: '1B · Dokter Menangis Ketakutan (Hard Cut)',
    start: 2.8,
    end: 6.2,
    phrase: '...tapi yang gemetaran dan nangis ketakutan malah dokternya sendiri!',
    emphasisWords: ['gemetaran', 'nangis', 'dokternya', 'sendiri!'],
    cameraMove: 'Hard Cut -> Medium Close-Up (Static) pada Dokter',
    mathFormula: 'dentist_s1b_doctor_cry_cut(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Hard-Cut Comedic Contrast',
    lightMood: 'morning_day',
  },
  {
    id: 3,
    title: '2A · Pasien Santai Goyang Kaki',
    start: 6.2,
    end: 9.6,
    phrase: 'Awalnya si pasien duduk santai sambil nunggu diperiksa.',
    emphasisWords: ['duduk', 'santai', 'diperiksa.'],
    cameraMove: 'Medium Wide Two-Shot (Static)',
    mathFormula: 'dentist_s2a_twoshot_static(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Pastel Clinic Wide',
    lightMood: 'morning_day',
  },
  {
    id: 4,
    title: '2B · Tangan Dokter Gemetar Pegang Suntik',
    start: 9.6,
    end: 13.2,
    phrase: 'Tapi pas dokter giginya pegang jarum suntik, tangannya langsung gemetar hebat...',
    emphasisWords: ['jarum', 'suntik,', 'gemetar', 'hebat...'],
    cameraMove: 'Cut -> Close-Up (Static) Tangan & Jarum Suntik',
    mathFormula: 'dentist_s2b_syringe_cu(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Crisp Instrument Tray Highlight',
    lightMood: 'morning_day',
  },
  {
    id: 5,
    title: '2C · Dokter Merosot Hampir Pingsan',
    start: 13.2,
    end: 16.0,
    phrase: '...sampai hampir pingsan.',
    emphasisWords: ['hampir', 'pingsan.'],
    cameraMove: 'Cut -> Medium Close-Up + Slow Zoom In',
    mathFormula: 'dentist_s2c_faint_zoom(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Slow Zoom Panic Beat',
    lightMood: 'morning_day',
  },
  {
    id: 6,
    title: '3A · Pasien Heran & Turun dari Kursi',
    start: 16.0,
    end: 19.2,
    phrase: 'Bukannya dirawat, si pasien malah turun dari kursi,',
    emphasisWords: ['malah', 'turun', 'kursi,'],
    cameraMove: 'Medium Two-Shot (Static)',
    mathFormula: 'dentist_s3a_patient_stand(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Balanced Two-Shot Clinic',
    lightMood: 'morning_day',
  },
  {
    id: 7,
    title: '3B · Ambil Tisu & Elus Pundak Dokter',
    start: 19.2,
    end: 22.8,
    phrase: '...ngambilin tisu, dan ngelus pundak dokternya...',
    emphasisWords: ['ngambilin', 'tisu,', 'ngelus', 'pundak'],
    cameraMove: 'Slow Pan mengikuti Pasien dari Kabinet ke Dokter',
    mathFormula: 'dentist_s3b_tissue_pan(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Soft Daylight Cabinet Pan',
    lightMood: 'morning_day',
  },
  {
    id: 8,
    title: '3C · Pasien Tenangkan Dokter Tarik Napas',
    start: 22.8,
    end: 26.6,
    phrase: "...sambil bilang, 'Sabar Dok, tarik napas pelan-pelan.'",
    emphasisWords: ['Sabar', 'Dok,', 'tarik', 'napas'],
    cameraMove: 'Medium Two-Shot (Static) Sudut Samping-Depan',
    mathFormula: 'dentist_s3c_breathe_twoshot(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Reassuring Two-Shot',
    lightMood: 'morning_day',
  },
  {
    id: 9,
    title: '4A · Dokter Tenang & Tunjuk Jarum Suntik',
    start: 26.6,
    end: 30.2,
    phrase: "Pas dokternya mulai tenang dan nanya, 'Jadi kita cabut sekarang?'",
    emphasisWords: ['mulai', 'tenang', 'cabut', 'sekarang?'],
    cameraMove: 'Cut -> Medium Close-Up (Static) pada Dokter',
    mathFormula: 'dentist_s4a_doctor_ask(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Hopeful Dentist MCU',
    lightMood: 'morning_day',
  },
  {
    id: 10,
    title: '4B · Pasien Jawab Santai & Tepuk Pundak',
    start: 30.2,
    end: 33.6,
    phrase: "si pasien cuma jawab, 'Nggak usah, Dok. Dokter istirahat aja...'",
    emphasisWords: ['Nggak', 'usah,', 'istirahat', 'aja...'],
    cameraMove: 'Cut -> Medium Close-Up (Static) pada Pasien (Shot-Reverse-Shot)',
    mathFormula: 'dentist_s4b_patient_reply(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Deadpan Patient Reverse Shot',
    lightMood: 'morning_day',
  },
  {
    id: 11,
    title: '4C · Cabut Sendiri di Rumah (Punchline)',
    start: 33.6,
    end: DENTIST_CLINIC_DURATION,
    phrase: "'...biar saya cabut sendiri di rumah.'",
    emphasisWords: ['cabut', 'sendiri', 'rumah.'],
    cameraMove: 'Medium Wide Two-Shot (Static) -> Slow Push-In ke Dokter Melongo',
    mathFormula: 'dentist_s4c_punchline_pushin(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Frozen Shock Punchline',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
];

export function buildDentistClinicProject(): ShortProject {
  const now = new Date().toISOString();
  const overrides = createEmptyOverrides();
  // Clean Plan B lineart + expressive 3D faces, ZERO floating comic emotes, ZERO on-screen text!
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
    id: DENTIST_CLINIC_PROJECT_ID,
    title: 'Pasien & Dokter Gigi (11 Beats)',
    topic:
      'Pasien datang santai mau cabut gigi, tapi malah dokternya yang gemetar memegang jarum suntik dan menangis ketakutan hingga harus ditenangkan pasien.',
    folder: 'Comedy Clinic',
    language: 'Indonesian',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 2,
    noOnScreenText: true,
    stageTheme: 'dentist_clinic_scared',
    palette: {
      wall: '#f5f8fb',
      floor: '#edf2f7',
      accent: '#6ec4e8',
      skyTop: '#bae6fd',
      skyHorizon: '#f0f9ff',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: PATIENT_HERO_APPEARANCE,
    voiceName: 'Charon',
    voiceStyle: 'cerita komedi deadpan Indonesia dengan ritme santai dan punchline kering',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_warm_story',
    bgmVolume: 0.11,
    sfxVolume: 0.72,
    durationSec: DENTIST_CLINIC_DURATION,
    audioSource: {
      kind: 'blob',
      blob: createDentistClinicFoleyWavBlob(DENTIST_CLINIC_DURATION),
    },
    scenes: DENTIST_CLINIC_SCENES,
    wordTimings: buildWordTimingsFromScenes(DENTIST_CLINIC_SCENES),
    directorOverrides: overrides,
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
