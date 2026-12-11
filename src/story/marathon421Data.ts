import { getCharacterPreset } from './assetCatalog';
import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  getStickmanStylePresetConfig,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { ShortProject, StudioSceneBeat } from './studioTypes';

export const MARATHON_421_PROJECT_ID = 'marathon-421';
export const MARATHON_421_AUDIO_URL = '/assets/aistudio/1203_2__8d1448ce.MP3';
export const MARATHON_421_DURATION = 32.55;

function estimateIndonesianSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 1;
  if (clean === '421') return 8;
  if (clean === '422') return 8;
  if (clean === '35') return 5;
  if (clean === '40') return 4;
  if (clean === '7') return 2;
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
      const pauseBoost = /[.,!?—-]$/.test(tok) ? 0.5 : 0;
      return base + pauseBoost;
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    const speakStart = sc.start + 0.03;
    const speakEnd = Math.max(speakStart + 0.1, sc.end - 0.04);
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

export const MARATHON_421_SCENES: StudioSceneBeat[] = [
  {
    id: 1,
    title: '01. Hook · Rem Mendadak & Debu',
    start: 0.0,
    end: 1.35,
    phrase: 'Pelari ini harus berhenti',
    cameraMove: 'Medium Dolly-In + Roll Rem',
    mathFormula: 'marathon_s01_hook_brake(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P1 Pagi Cerah Maraton',
    lightMood: 'morning_day',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 2,
    title: '02. 60 Kerucut 100m (A/B)',
    start: 1.35,
    end: 3.45,
    phrase: '421 kali dalam satu lomba maraton,',
    cameraMove: '02A Koridor Kerucut -> 02B Crane Udara',
    mathFormula: 'marathon_s02_cones_ab(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P1 Pagi Cerah Maraton',
    lightMood: 'morning_day',
  },
  {
    id: 3,
    title: '03. Bukan Karena Cedera (Medis P3K)',
    start: 3.45,
    end: 4.75,
    phrase: 'dan bukan karena cedera.',
    cameraMove: 'Medium Static + Push Halus',
    mathFormula: 'marathon_s03_medic_check(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P1 Pagi Cerah Maraton',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 4,
    title: '04. Garis Start 40 Pelari',
    start: 4.75,
    end: 6.1,
    phrase: 'Jadi, di sebuah maraton,',
    cameraMove: 'Wide Crane Turun di Belakang Gerbang',
    mathFormula: 'marathon_s04_start_40(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P1 Pagi Cerah Maraton',
    lightMood: 'morning_day',
  },
  {
    id: 5,
    title: '05. Jam 07:00:00 & Panitia 7 Jari',
    start: 6.1,
    end: 8.15,
    phrase: 'panitia memberi batas waktu tujuh jam.',
    cameraMove: 'Jam Digital 07:00:00 -> Tilt Down Panitia',
    mathFormula: 'marathon_s05_clock_tilt(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P1 Pagi Cerah Maraton',
    lightMood: 'morning_day',
    sfxId: 'sfx_camera_shutter',
  },
  {
    id: 6,
    title: '06. Pivot · Rem di Kerucut 100m',
    start: 8.15,
    end: 9.45,
    phrase: 'Tapi tiap seratus meter,',
    cameraMove: 'Ground Level Brake -> Tilt Up Cengiran',
    mathFormula: 'marathon_s06_pivot_cone(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P1 -> P2 Siang Terik',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 7,
    title: '07. Mobil Bak & Kru Nasi Padang',
    start: 9.45,
    end: 10.45,
    phrase: 'pria ini berhenti',
    cameraMove: 'Side Medium Pan Mobil Bak + Hazard',
    mathFormula: 'marathon_s07_pickup_stop(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
  },
  {
    id: 8,
    title: '08. Lahap Nasi Padang & Papan Turus',
    start: 10.45,
    end: 12.4,
    phrase: 'dan makan satu porsi nasi padang!',
    cameraMove: 'Medium Close Push-In Suap Lahap',
    mathFormula: 'marathon_s08_eat_padang(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 9,
    title: '09. Jam Tangan 00:00 → 05:00',
    start: 12.4,
    end: 13.7,
    phrase: 'Lima menit per porsi,',
    cameraMove: 'Insert Jam Tangan -> Pull Back Lap Mulut',
    mathFormula: 'marathon_s09_watch_5min(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
    sfxId: 'sfx_camera_shutter',
  },
  {
    id: 10,
    title: '10. Time-Lapse 35 Jam & 400 Bungkus',
    start: 13.7,
    end: 16.35,
    phrase: 'jadi totalnya dia berhenti lebih dari 35 jam.',
    cameraMove: 'Orbit 40° Time-Lapse 1.5 Siklus Siang-Malam',
    mathFormula: 'marathon_s10_timelapse_400(u)',
    lightPreset: 'vacation_golden',
    lightingLabel: 'P2→P3→P4→P1→P2→P3 Time-Lapse',
    lightMood: 'golden_hour',
  },
  {
    id: 11,
    title: '11. Panitia Megafon Menyuruh Menyerah',
    start: 16.35,
    end: 17.5,
    phrase: 'Panitia menyuruhnya menyerah,',
    cameraMove: 'Over-the-Shoulder Panitia Silang Tangan X',
    mathFormula: 'marathon_s11_megaphone(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
    sfxId: 'sfx_sting_violin',
  },
  {
    id: 12,
    title: '12. Pivot · Jempol & Lari Lagi',
    start: 17.5,
    end: 18.75,
    phrase: 'tapi dia tetap lanjut.',
    cameraMove: 'Side Tracking 3m/s Pelari -> Panitia Facepalm',
    mathFormula: 'marathon_s12_pivot_thumbs(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 13,
    title: '13. Finish Jam 07:00:00 Berkedip',
    start: 18.75,
    end: 19.75,
    phrase: 'Pas jam ketujuh,',
    cameraMove: 'Low Angle Jam Finish Berkedip + 3 Medali Emas',
    mathFormula: 'marathon_s13_clock_7h(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
    sfxId: 'sfx_sting_violin',
  },
  {
    id: 14,
    title: '14. Plang Kilometer 7',
    start: 19.75,
    end: 21.2,
    phrase: 'dia baru sampai kilometer 7.',
    cameraMove: 'Backward Track Lewati Plang KM 7',
    mathFormula: 'marathon_s14_km7_sign(u)',
    lightPreset: 'london_day',
    lightingLabel: 'P2 Siang Terik',
    lightMood: 'morning_day',
  },
  {
    id: 15,
    title: '15. Pivot · Gerbang Finish Dikempiskan',
    start: 21.2,
    end: 22.6,
    phrase: 'Akibatnya, garis finish dibongkar',
    cameraMove: 'Wide Crane Senja Gerbang Kempis 1.0→0.1',
    mathFormula: 'marathon_s15_deflate_arch(u)',
    lightPreset: 'vacation_golden',
    lightingLabel: 'P2 → P3 Sore Senja',
    lightMood: 'golden_hour',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 16,
    title: '16. Semua Pulang & 6 Lampu Jalan Nyala',
    start: 22.6,
    end: 23.85,
    phrase: 'dan semua orang pulang.',
    cameraMove: 'Wide Pan Bus Pergi + Stagger Lampu Natrium',
    mathFormula: 'marathon_s16_depart_night(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P3 → P4 Senja ke Malam',
    lightMood: 'cool_mystery',
  },
  {
    id: 17,
    title: '17. Jam 39:18 & Jalan Malam + Kucing (A/B)',
    start: 23.85,
    end: 25.25,
    phrase: 'Hampir 40 jam kemudian,',
    cameraMove: '17A Insert 39:18 -> 17B Jalan Malam + Kucing',
    mathFormula: 'marathon_s17_watch_cat(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P4 Malam Lampu Jalan',
    lightMood: 'cool_mystery',
  },
  {
    id: 18,
    title: '18. Finish Kosong Malam Hari',
    start: 25.25,
    end: 27.35,
    phrase: 'dia sampai di finish yang sudah kosong.',
    cameraMove: 'Wide Push-In Tribun Kosong + Sorot Lampu Kerja',
    mathFormula: 'marathon_s18_empty_finish(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P4 Malam Lampu Kerja',
    lightMood: 'cool_mystery',
  },
  {
    id: 19,
    title: '19. Keranjang Medali Kosong',
    start: 27.35,
    end: 28.35,
    phrase: 'Medali sudah habis,',
    cameraMove: 'Medium Close Meja Panitia Kocok Keranjang Kosong',
    mathFormula: 'marathon_s19_empty_basket(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P4 Malam Lampu Kerja',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 20,
    title: '20. Panitia Beri Bungkus Terakhir',
    start: 28.35,
    end: 29.75,
    phrase: 'jadi panitia cuma bisa ngasih',
    cameraMove: 'Side Two-Shot Buka Kardus Konsumsi',
    mathFormula: 'marathon_s20_hand_wrap(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P4 Malam Lampu Kerja',
    lightMood: 'cool_mystery',
  },
  {
    id: 21,
    title: '21. Insert Sebungkus Nasi Padang Hangat',
    start: 29.75,
    end: 30.8,
    phrase: 'sebungkus nasi padang',
    cameraMove: 'Close Insert Bungkus Cokelat + Uap Hangat',
    mathFormula: 'marathon_s21_hero_wrap(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P4 Malam Sorot Hangat',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 22,
    title: '22. Finale · Porsi ke-422 & Gunung Bungkus',
    start: 30.8,
    end: 32.55,
    phrase: 'yang jadi porsi ke 422',
    cameraMove: 'Dolly Back + Crane Up Gunung 421 Bungkus (Hold 0.3s)',
    mathFormula: 'marathon_s22_finale_422(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'P4 Malam Sorot Hangat',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_boom_hit',
  },
];

export function buildMarathon421Project(): ShortProject {
  const now = new Date().toISOString();
  const overrides = createEmptyOverrides();
  overrides.stickmanStyle = {
    ...getStickmanStylePresetConfig('plan_b_jacket'),
    steppedAnimation: true,
    steppedFps: 12,
  };

  return {
    id: MARATHON_421_PROJECT_ID,
    title: 'Pelari Maraton Berhenti 421 Kali',
    topic:
      'Pelari maraton berhenti tiap 100 meter demi makan 421 porsi nasi padang hingga garis finish dibongkar, lalu diberi porsi ke-422 pengganti medali.',
    folder: 'Cerita Maraton',
    language: 'Indonesian',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 1,
    noOnScreenText: true,
    stageTheme: 'marathon_421',
    palette: {
      wall: '#5B5F66',
      floor: '#474B52',
      accent: '#FFC21A',
      skyTop: '#4A90E2',
      skyHorizon: '#CFE6FF',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: getCharacterPreset('dr_fleming'),
    voiceName: 'Puck',
    voiceStyle: 'cerita komedi maraton 3D B2 Jacket',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_warm_story',
    bgmVolume: 0.16,
    sfxVolume: 0.65,
    durationSec: MARATHON_421_DURATION,
    audioSource: { kind: 'url', url: MARATHON_421_AUDIO_URL },
    scenes: MARATHON_421_SCENES,
    wordTimings: buildWordTimingsFromScenes(MARATHON_421_SCENES),
    directorOverrides: overrides,
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
