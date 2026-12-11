import { getCharacterPreset } from './assetCatalog';
import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { ShortProject, StudioSceneBeat } from './studioTypes';

export const SCHOOL_NILAI_NOL_AUDIO_URL = '/assets/aistudio/1203_2oihi_83cd6571.MP3';
const SCHOOL_TOTAL_DURATION = 31.63;

// Exact speech onset/offset windows measured directly from 1203_2oihi_83cd6571.MP3 (31.634s)
const SCHOOL_SPEECH_WINDOWS: Record<number, [number, number]> = {
  1: [0.05, 1.0],
  2: [1.06, 3.02],
  3: [3.2, 5.14],
  4: [5.21, 6.29],
  5: [6.35, 8.26],
  6: [8.36, 10.29],
  7: [10.35, 11.87],
  8: [11.95, 14.01],
  9: [14.12, 16.18],
  10: [16.26, 18.66],
  11: [18.74, 20.57],
  12: [20.66, 22.04],
  13: [22.12, 23.02],
  14: [23.11, 24.91],
  15: [24.99, 26.95],
  16: [27.06, 28.69],
  17: [28.76, 29.48],
  18: [29.57, 30.38],
  19: [30.45, 31.42],
};

function estimateIndonesianSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 1;
  if (clean === '32') return 5; // "ti-ga pu-luh du-a"
  if (clean === '2') return 2; // "du-a"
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
      const pauseBoost = /[.,!?—-]$/.test(tok) ? 0.55 : 0;
      return base + pauseBoost;
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    const [speakStart, speakEnd] = SCHOOL_SPEECH_WINDOWS[sc.id] ?? [sc.start, sc.end];
    const span = Math.max(0.1, speakEnd - speakStart);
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

export function buildSchoolNilaiNolProject(): ShortProject {
  // All 19 scenes locked directly to measured clause & silence boundaries in 1203_2oihi_83cd6571.MP3 (31.634s)
  const scenes: StudioSceneBeat[] = [
    {
      id: 1,
      title: '01. Hook · Satu Kelas Juara',
      start: 0.0,
      end: 1.03,
      phrase: 'Satu kelas juara',
      cameraMove: 'Wide B8 Dolly-In 1.0->1.08x',
      mathFormula: 'school_s01_wide(u)',
      lightPreset: 'london_day',
      lightingLabel: 'L1 Pagi Cerah Kelas',
      lightMood: 'morning_day',
      sfxId: 'sfx_whoosh_dark',
    },
    {
      id: 2,
      title: '02. Hook · Nilai Nol Semua (Insert + Whip Pan)',
      start: 1.03,
      end: 3.12,
      phrase: 'tiba-tiba dapat nilai nol semua,',
      cameraMove: 'MC Insert 0.8m -> Whip Pan Sari',
      mathFormula: 'school_s02_zero_whip(u)',
      lightPreset: 'london_day',
      lightingLabel: 'L1 Pagi Cerah Kelas',
      lightMood: 'morning_day',
      sfxId: 'sfx_gasp_chime',
    },
    {
      id: 3,
      title: '03. Hook · Pak Raka Masuk Kelas',
      start: 3.12,
      end: 5.17,
      phrase: 'tepat di hari guru baru mulai mengajar.',
      cameraMove: 'MW 4m Dolly-In 1.0->1.25x',
      mathFormula: 'school_s03_raka_entry(u)',
      lightPreset: 'london_day',
      lightingLabel: 'L1 + Rim Koridor Pintu',
      lightMood: 'morning_day',
      sfxId: 'sfx_footsteps_tense',
    },
    {
      id: 4,
      title: '04. Konteks · Eksterior Sekolah Pagi',
      start: 5.17,
      end: 6.32,
      phrase: 'Jadi, di sekolah ini,',
      cameraMove: 'Low Angle Tilt-Up + Dolly 3%',
      mathFormula: 'school_s04_exterior(u)',
      lightPreset: 'vacation_golden',
      lightingLabel: 'Eksterior Pagi Cerah',
      lightMood: 'morning_day',
    },
    {
      id: 5,
      title: '05. Konteks · 32 Murid Peringkat Satu (Udara)',
      start: 6.32,
      end: 8.31,
      phrase: '32 murid selalu peringkat satu.',
      cameraMove: 'Aerial Overhead Crane 8m->7m (FOV 55°)',
      mathFormula: 'school_s05_overhead(u)',
      lightPreset: 'london_day',
      lightingLabel: 'L1 Pagi Cerah Kelas',
      lightMood: 'morning_day',
      sfxId: 'sfx_gasp_chime',
    },
    {
      id: 6,
      title: '06. Pivot · Menguping di Celah Pintu',
      start: 8.31,
      end: 10.32,
      phrase: 'Lalu mereka dengar kepala sekolah bilang,',
      cameraMove: 'Low MC 1.55m Pan 8° ke Celah Pintu',
      mathFormula: 'school_s06_eavesdrop(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L2 Redup + Celah Koridor',
      lightMood: 'cool_mystery',
      sfxId: 'sfx_riser_tension',
    },
    {
      id: 7,
      title: '07. Konteks · Koridor Kontrak Guru Baru',
      start: 10.32,
      end: 11.91,
      phrase: 'kontrak guru baru cuma lanjut',
      cameraMove: 'Two-Shot M 3m Low Angle Dolly 1.15x',
      mathFormula: 'school_s07_corridor(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L2 Koridor Neon Dingin',
      lightMood: 'cool_mystery',
    },
    {
      id: 8,
      title: '08. Konteks · Raka Cemas & Dika di Balik Kaca',
      start: 11.91,
      end: 14.06,
      phrase: 'kalau kelas ini masih butuh bimbingan.',
      cameraMove: 'MC Raka -> Cut C 1.0m Kaca Pintu',
      mathFormula: 'school_s08_glass_peek(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L2 Koridor Neon Dingin',
      lightMood: 'cool_mystery',
      impactAt: 13.0,
      impactSfxId: 'sfx_sting_violin',
    },
    {
      id: 9,
      title: '09. Pivot · Huddle Konspirasi & Pura-Pura Bodoh',
      start: 14.06,
      end: 16.22,
      phrase: 'Karena itu, mereka pura-pura bodoh.',
      cameraMove: 'Dutch 4° Huddle -> Whip Pan Wide Kelas',
      mathFormula: 'school_s09_huddle_whip(u)',
      lightPreset: 'london_day',
      lightingLabel: 'Transisi L2 -> L1 Komedi Hangat',
      lightMood: 'morning_day',
      sfxId: 'sfx_whoosh_dark',
    },
    {
      id: 10,
      title: '10. Eskalasi · Dika Jawab 2 + 2 = 5',
      start: 16.22,
      end: 18.7,
      phrase: 'Ada yang jawab 2 tambah 2 sama dengan lima,',
      cameraMove: 'M Dolly-In Papan -> Cut MC Raka Bengong',
      mathFormula: 'school_s10_math_five(u)',
      lightPreset: 'london_day',
      lightingLabel: 'L1 Pagi Cerah Kelas',
      lightMood: 'morning_day',
      impactAt: 17.6,
      impactSfxId: 'sfx_boom_hit',
    },
    {
      id: 11,
      title: '11. Eskalasi · Sari Tunjuk Bandung di Peta',
      start: 18.7,
      end: 20.61,
      phrase: 'ada yang bilang ibu kota Indonesia itu Bandung.',
      cameraMove: 'M Peta Dolly-In -> Pan 25° Raka Facepalm',
      mathFormula: 'school_s11_map_bandung(u)',
      lightPreset: 'london_day',
      lightingLabel: 'L1 Pagi Cerah Kelas',
      lightMood: 'morning_day',
    },
    {
      id: 12,
      title: '12. Pivot · Ruang Guru Malam Memeriksa Ujian',
      start: 20.61,
      end: 22.08,
      phrase: 'Tapi saat memeriksa ujian,',
      cameraMove: 'High Angle 55° MW Dolly-In 1.15x',
      mathFormula: 'school_s12_night_grade(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L3 Malam + Lampu Meja Kuning',
      lightMood: 'cool_mystery',
      sfxId: 'sfx_heartbeat_thump',
    },
    {
      id: 13,
      title: '13. Twist · Pak Raka Sadar Mendadak',
      start: 22.08,
      end: 23.06,
      phrase: 'Pak Raka sadar,',
      cameraMove: 'Close 1.05m->0.94m Eye-Level Punch-In',
      mathFormula: 'school_s13_realize(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L3 Malam Ruang Guru',
      lightMood: 'cool_mystery',
      sfxId: 'sfx_gasp_chime',
    },
    {
      id: 14,
      title: '14. Twist · Kipas 10 Lembar Nilai Nol',
      start: 23.06,
      end: 24.95,
      phrase: 'nilai nol sebanyak itu tidak masuk akal.',
      cameraMove: 'Zoom Out + Crane Up High Angle MW',
      mathFormula: 'school_s14_fan_zeros(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L3 Malam Ruang Guru',
      lightMood: 'cool_mystery',
    },
    {
      id: 15,
      title: '15. Payoff · Baris Rapi Salah Semua & Rak Piala',
      start: 24.95,
      end: 27.01,
      phrase: 'Cuma orang yang tahu semua jawaban',
      cameraMove: 'Insert 0.8m Kertas -> Pan 25° Rak Piala',
      mathFormula: 'school_s15_neat_trophy(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L3 Malam + Kilau Piala Emas',
      lightMood: 'cool_mystery',
    },
    {
      id: 16,
      title: '16. Payoff · Senyum Paham Pak Raka',
      start: 27.01,
      end: 28.72,
      phrase: 'yang bisa salah sesempurna ini.',
      cameraMove: 'Slow Dolly-In MC 1.5m (Lampu +20%)',
      mathFormula: 'school_s16_smirk(u)',
      lightPreset: 'vacation_golden',
      lightingLabel: 'L3 Lampu Meja +20% Aha Glow',
      lightMood: 'golden_hour',
      sfxId: 'sfx_gasp_chime',
    },
    {
      id: 17,
      title: '17. Payoff · Diam & Mematikan Lampu',
      start: 28.72,
      end: 29.53,
      phrase: 'Dia diam saja,',
      cameraMove: 'Over-Shoulder M Statis -> Lampu Padam',
      mathFormula: 'school_s17_lamp_off(u)',
      lightPreset: 'sep3_cool',
      lightingLabel: 'L3 Padam ke Siluet Biru',
      lightMood: 'cool_mystery',
    },
    {
      id: 18,
      title: '18. Pivot · Besok Paginya Cahaya Emas',
      start: 29.53,
      end: 30.42,
      phrase: 'dan besok paginya',
      cameraMove: 'Wide Lorong B8 Dolly-In 1.08x',
      mathFormula: 'school_s18_golden_morning(u)',
      lightPreset: 'vacation_golden',
      lightingLabel: 'L4 Emas Pagi 15° Bayangan Panjang',
      lightMood: 'golden_hour',
      sfxId: 'sfx_whoosh_dark',
    },
    {
      id: 19,
      title: '19. Payoff · Mulai Mengajar Dari Huruf A',
      start: 30.42,
      end: 31.63,
      phrase: 'mulai mengajar dari huruf A.',
      cameraMove: 'M Front-Left Dolly-In -> Hold 0.3s Hard Cut',
      mathFormula: 'school_s19_letter_a(u)',
      lightPreset: 'vacation_golden',
      lightingLabel: 'L4 Emas Pagi Dramatis',
      lightMood: 'golden_hour',
      sfxId: 'sfx_boom_hit',
    },
  ];

  const now = new Date().toISOString();

  return {
    id: 'school-nilai-nol',
    title: 'Satu Kelas Juara Mendadak Dapat Nilai Nol',
    topic:
      'Satu kelas juara 32 murid sengaja mendapat nilai 0 dan pura-pura bodoh supaya kontrak guru baru Pak Raka diperpanjang — hingga Pak Raka sadar dan mulai mengajar dari huruf A.',
    folder: 'Cerita Sekolah',
    language: 'Indonesian',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 2,
    noOnScreenText: true,
    stageTheme: 'school_nilai_nol',
    palette: {
      wall: '#f5efe0',
      floor: '#e6dec9',
      accent: '#FFC970',
      skyTop: '#4f8fd6',
      skyHorizon: '#ffdbb8',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: getCharacterPreset('dr_fleming'),
    voiceName: 'Puck',
    voiceStyle: 'cerita komedi hangat ritme cepat 3 kata/detik',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_warm_story',
    bgmVolume: 0.2,
    sfxVolume: 0.68,
    durationSec: SCHOOL_TOTAL_DURATION,
    audioSource: { kind: 'url', url: SCHOOL_NILAI_NOL_AUDIO_URL },
    scenes,
    wordTimings: buildWordTimingsFromScenes(scenes),
    directorOverrides: createEmptyOverrides(),
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
