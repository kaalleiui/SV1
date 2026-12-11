import { findBeatBinary, findSpanBinary } from '../three/timingLookup';

export type LightPresetKey =
  | 'london_day'
  | 'vacation_golden'
  | 'sep3_cool'
  | 'macro_dish'
  | 'eureka_spark'
  | 'basement_cool'
  | 'thermal_split'
  | 'hero_penicillin';

export interface SceneBeat {
  id: number;
  visualStage?: number;
  title: string;
  start: number;
  end: number;
  phrase: string;
  cameraMove: string;
  mathFormula: string;
  lightPreset: LightPresetKey;
  lightingLabel: string;
  flashOnEnter?: boolean;
  impactAt?: number;
}

export interface WordTiming {
  word: string;
  start: number;
  end: number;
  sceneId: number;
  emphasis?: boolean;
}

export const TOTAL_DURATION = 35.683;
export const AUDIO_URL = '/assets/aistudio/1201_e831fe21.MP3';

export const SCENES: SceneBeat[] = [
  {
    id: 1,
    visualStage: 1,
    title: '01. Hook: Tahun 1928',
    start: 0.0,
    end: 1.84,
    phrase: 'Di tahun 1928,',
    cameraMove: 'Dutch Window Wide Sweep',
    mathFormula: 'θ(u)=0.28-0.32·S(u), r=3.75-0.45·S(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Morning Daylight · Lab Establish',
  },
  {
    id: 2,
    visualStage: 1,
    title: '02. Riset Bakteri Bisul',
    start: 1.84,
    end: 4.03,
    phrase: 'ada ilmuwan yang lagi neliti bakteri penyebab bisul',
    cameraMove: 'Jump-Cut Punch-In on Microscope',
    mathFormula: 'u<0.45: fov=44° -> u≥0.45: snap fov=36°, r=2.05',
    lightPreset: 'london_day',
    lightingLabel: 'Morning Daylight · Microscope Key',
  },
  {
    id: 3,
    visualStage: 1,
    title: '03. Lab Kota London',
    start: 4.03,
    end: 5.23,
    phrase: 'dan infeksi tenggorokan di London.',
    cameraMove: 'Low Window & Skyline Pull-Up',
    mathFormula: 'y=1.28+0.35·E(u), target=BigBen, fov=41°',
    lightPreset: 'london_day',
    lightingLabel: 'London Window Skyline Silhouette',
  },
  {
    id: 4,
    visualStage: 2,
    title: '04. Rencana Liburan',
    start: 5.23,
    end: 6.63,
    phrase: 'Sebelum liburan beberapa minggu,',
    cameraMove: 'Fast Whip-Pan Across Workbench',
    mathFormula: 'whip=1-(1-u)^4, x=-0.95+2.05·whip, fov=46+4·sin',
    lightPreset: 'vacation_golden',
    lightingLabel: 'Golden Hour · Packing Haste',
  },
  {
    id: 5,
    visualStage: 2,
    title: '05. Tumpukan Cawan Kaca',
    start: 6.63,
    end: 8.7,
    phrase: 'dia numpukin cawan kaca berisi bakteri itu di pojok meja,',
    cameraMove: 'Dish Tower Spiral Climb',
    mathFormula: 'x=R(u)·cos(1.6u), y=1.35+0.55·u, fov=43°',
    lightPreset: 'vacation_golden',
    lightingLabel: 'Golden Hour · Corner Dish Stack',
  },
  {
    id: 6,
    visualStage: 3,
    title: '06. Lupa Dibersihkan',
    start: 8.7,
    end: 9.8,
    phrase: 'dan lupa buat dibersihin.',
    cameraMove: 'Comedic Whip-Pan to Lab Door',
    mathFormula: 'whip=E(u), yaw=-0.2->-1.45, fov=44+5·sin(πu)',
    lightPreset: 'vacation_golden',
    lightingLabel: 'Sunbeam Dust Motes · Door Rush',
  },
  {
    id: 7,
    visualStage: 4,
    title: '07. Balik 3 September',
    start: 9.8,
    end: 11.79,
    phrase: 'Pas dia balik tanggal 3 September,',
    cameraMove: 'Flash Cut -> Sep 3 Calendar Punch',
    mathFormula: 'flash, d(u)=3.45-0.65·E(u), fov=47-4·E(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Overcast September Return · Cool Fill',
    flashOnEnter: true,
  },
  {
    id: 8,
    visualStage: 4,
    title: '08. Jamur Biru Hijau',
    start: 11.79,
    end: 14.13,
    phrase: 'ada satu cawan yang tumbuh jamur biru hijau.',
    cameraMove: 'Shocked Scientist + Mold Dolly-Zoom',
    mathFormula: 'd(u)=2.95-0.75·E(u), fov=45-6·E(u), shake',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Cool Contrast · Mold Discovery Rim',
    impactAt: 12.6,
  },
  {
    id: 9,
    visualStage: 5,
    title: '09. Kejanggalan Pertama',
    start: 14.13,
    end: 15.13,
    phrase: 'Tapi anehnya,',
    cameraMove: 'Top-Down Macro Insert',
    mathFormula: 'pitch=66°, y=2.55-0.35·E(u), fov=39°',
    lightPreset: 'macro_dish',
    lightingLabel: 'Macro Bio-Glow · Overhead Insert',
  },
  {
    id: 10,
    visualStage: 5,
    title: '10. Lingkaran Bening Misterius',
    start: 15.13,
    end: 17.94,
    phrase: 'di sekeliling jamur itu ada lingkaran bening yang bersih dari bakteri.',
    cameraMove: 'Polar Orbital Halo Glide',
    mathFormula: 'x=1.4·sin(ωu), y=2.22-0.32·u, z=1.9·cos(ωu)',
    lightPreset: 'macro_dish',
    lightingLabel: 'Macro Bio-Glow · Cyan Inhibition Ring',
  },
  {
    id: 11,
    visualStage: 6,
    title: '11. Penasaran & Berpikir',
    start: 17.94,
    end: 19.8,
    phrase: 'Dia mikir kalau hal itu aneh.',
    cameraMove: 'Thinking Scratch Tight Close-Up',
    mathFormula: 'pos(-0.58,1.62,2.28), fov=40°, roll=-2.1°',
    lightPreset: 'eureka_spark',
    lightingLabel: 'Contemplation Contrast · Question FX',
  },
  {
    id: 12,
    visualStage: 6,
    title: '12. Momen Eureka!',
    start: 19.8,
    end: 20.49,
    phrase: 'Karena ternyata,',
    cameraMove: 'Snap Eureka Jump-Cut',
    mathFormula: 'hardSnap, pos(-0.32,1.68,1.98), fov=35°, roll=+3.2°',
    lightPreset: 'eureka_spark',
    lightingLabel: 'Eureka Spark · Rim Burst',
    impactAt: 19.86,
  },
  {
    id: 13,
    visualStage: 6,
    title: '13. Zat Pembunuh Bakteri',
    start: 20.49,
    end: 22.13,
    phrase: 'jamur itu ngeluarin zat yang bisa bunuh bakteri!',
    cameraMove: 'Radial Shockwave Dish Push',
    mathFormula: 'd(u)=2.35-0.48·E(u), fov=43-4·E(u)',
    lightPreset: 'eureka_spark',
    lightingLabel: 'Eureka Surge · Bio-Shockwave Bloom',
  },
  {
    id: 14,
    visualStage: 7,
    title: '14. Terbang Dari Lantai Bawah',
    start: 22.13,
    end: 24.8,
    phrase: 'Dia menduga jamur itu terbang dari lab jamur yang ada tepat di lantai bawah,',
    cameraMove: '2-Floor Vertical Spore Crane',
    mathFormula: 'y=-2.85+4.40·S(u), CatmullRom Spore Helix',
    lightPreset: 'basement_cool',
    lightingLabel: '2-Floor Cross-Section · Basement -> Lab',
    flashOnEnter: true,
  },
  {
    id: 15,
    visualStage: 8,
    title: '15. Jamur: Suhu Sejuk',
    start: 24.8,
    end: 26.33,
    phrase: 'terus tumbuh bagus di suhu sejuk,',
    cameraMove: '18°C Ice-Blue Left Zone Cut',
    mathFormula: 'x=-1.35+0.25·S(u), fov=41°, roll=+2.2°',
    lightPreset: 'thermal_split',
    lightingLabel: 'Thermal Cold Zone · 18°C Ice Blue',
  },
  {
    id: 16,
    visualStage: 8,
    title: '16. Bakteri: Suhu Hangat',
    start: 26.33,
    end: 27.58,
    phrase: 'sedangkan bakteri butuh suhu hangat.',
    cameraMove: 'Fast Whip-Pan to 37°C Amber Zone',
    mathFormula: 'whip=1-(1-u)^4, x=-1.10->+1.38, fov=43+4.5·sin',
    lightPreset: 'thermal_split',
    lightingLabel: 'Thermal Warm Zone · 37°C Amber',
  },
  {
    id: 17,
    visualStage: 9,
    title: '17. Pertarungan Dimulai',
    start: 27.58,
    end: 28.6,
    phrase: 'Akibatnya,',
    cameraMove: '68° Top-Down Arena Setup',
    mathFormula: 'pitch=68°, y=2.55-0.25·E(u), fov=42°',
    lightPreset: 'macro_dish',
    lightingLabel: 'Bio-Barrier Arena · Setup',
  },
  {
    id: 18,
    visualStage: 9,
    title: '18. Jamur Tumbuh Duluan',
    start: 28.6,
    end: 30.85,
    phrase: 'jamur tumbuh duluan dan ngeluarin zatnya,',
    cameraMove: 'Mold Shield Jump-Cut Punch-In',
    mathFormula: 'u<0.45: fov=42° -> u≥0.45: snap fov=36°, shake',
    lightPreset: 'macro_dish',
    lightingLabel: 'Bio-Barrier Shader · Mold Shield',
    impactAt: 29.8,
  },
  {
    id: 19,
    visualStage: 9,
    title: '19. Bakteri Tumbuh Terpisah',
    start: 30.85,
    end: 33.4,
    phrase: 'baru bakteri tumbuh di bagian cawan yang lain.',
    cameraMove: 'Low-Rim Perimeter Orbit',
    mathFormula: 'θ=-0.4+0.85·S(u), y=1.92, fov=42°',
    lightPreset: 'macro_dish',
    lightingLabel: 'Bio-Barrier Shader · Perimeter Defense',
  },
  {
    id: 20,
    visualStage: 10,
    title: '20. Lahirnya Obat Penisilin',
    start: 33.4,
    end: TOTAL_DURATION,
    phrase: 'Dan hal itu yang akhirnya menghasilkan obat penisilin.',
    cameraMove: 'Heroic Low-Angle + Golden Rx Reveal',
    mathFormula: 'y=1.36+0.28·S(u), fov=45-4·S(u), roll=+2.4°',
    lightPreset: 'hero_penicillin',
    lightingLabel: 'Triumphant Golden Bloom · Penicillin Reveal',
    flashOnEnter: true,
    impactAt: 34.4,
  },
];

interface PhraseChunk {
  sceneId: number;
  start: number;
  end: number;
  text: string;
  emphasisWords?: string[];
}

// Calibrated directly against measured RMS pause/dip timestamps in 1201_e831fe21.MP3
const PHRASE_CHUNKS: PhraseChunk[] = [
  {
    sceneId: 1,
    start: 0.08,
    end: 1.82,
    text: 'Di tahun 1928,',
    emphasisWords: ['1928,'],
  },
  {
    sceneId: 2,
    start: 1.86,
    end: 4.02,
    text: 'ada ilmuwan yang lagi neliti bakteri penyebab bisul',
    emphasisWords: ['ilmuwan', 'bakteri', 'bisul'],
  },
  {
    sceneId: 3,
    start: 4.04,
    end: 5.22,
    text: 'dan infeksi tenggorokan di London.',
    emphasisWords: ['London.'],
  },
  {
    sceneId: 4,
    start: 5.24,
    end: 6.62,
    text: 'Sebelum liburan beberapa minggu,',
    emphasisWords: ['liburan'],
  },
  {
    sceneId: 5,
    start: 6.64,
    end: 8.68,
    text: 'dia numpukin cawan kaca berisi bakteri itu di pojok meja,',
    emphasisWords: ['numpukin', 'cawan', 'pojok'],
  },
  {
    sceneId: 6,
    start: 8.72,
    end: 9.75,
    text: 'dan lupa buat dibersihin.',
    emphasisWords: ['lupa', 'dibersihin.'],
  },
  {
    sceneId: 7,
    start: 9.8,
    end: 11.76,
    text: 'Pas dia balik tanggal 3 September,',
    emphasisWords: ['3', 'September,'],
  },
  {
    sceneId: 8,
    start: 11.82,
    end: 14.1,
    text: 'ada satu cawan yang tumbuh jamur biru hijau.',
    emphasisWords: ['jamur', 'biru', 'hijau.'],
  },
  {
    sceneId: 9,
    start: 14.14,
    end: 15.12,
    text: 'Tapi anehnya,',
    emphasisWords: ['anehnya,'],
  },
  {
    sceneId: 10,
    start: 15.15,
    end: 17.92,
    text: 'di sekeliling jamur itu ada lingkaran bening yang bersih dari bakteri.',
    emphasisWords: ['lingkaran', 'bening', 'bersih'],
  },
  {
    sceneId: 11,
    start: 17.96,
    end: 19.76,
    text: 'Dia mikir kalau hal itu aneh.',
    emphasisWords: ['aneh.'],
  },
  {
    sceneId: 12,
    start: 19.84,
    end: 20.48,
    text: 'Karena ternyata,',
    emphasisWords: ['ternyata,'],
  },
  {
    sceneId: 13,
    start: 20.5,
    end: 22.12,
    text: 'jamur itu ngeluarin zat yang bisa bunuh bakteri!',
    emphasisWords: ['zat', 'bunuh', 'bakteri!'],
  },
  {
    sceneId: 14,
    start: 22.15,
    end: 24.75,
    text: 'Dia menduga jamur itu terbang dari lab jamur yang ada tepat di lantai bawah,',
    emphasisWords: ['terbang', 'lantai', 'bawah,'],
  },
  {
    sceneId: 15,
    start: 24.85,
    end: 26.32,
    text: 'terus tumbuh bagus di suhu sejuk,',
    emphasisWords: ['suhu', 'sejuk,'],
  },
  {
    sceneId: 16,
    start: 26.35,
    end: 27.55,
    text: 'sedangkan bakteri butuh suhu hangat.',
    emphasisWords: ['suhu', 'hangat.'],
  },
  {
    sceneId: 17,
    start: 27.6,
    end: 28.58,
    text: 'Akibatnya,',
    emphasisWords: ['Akibatnya,'],
  },
  {
    sceneId: 18,
    start: 28.62,
    end: 30.82,
    text: 'jamur tumbuh duluan dan ngeluarin zatnya,',
    emphasisWords: ['duluan', 'zatnya,'],
  },
  {
    sceneId: 19,
    start: 30.88,
    end: 33.36,
    text: 'baru bakteri tumbuh di bagian cawan yang lain.',
    emphasisWords: ['bakteri', 'lain.'],
  },
  {
    sceneId: 20,
    start: 33.44,
    end: 35.65,
    text: 'Dan hal itu yang akhirnya menghasilkan obat penisilin.',
    emphasisWords: ['obat', 'penisilin.'],
  },
];

function estimateWeight(word: string): number {
  const clean = word.replace(/[^a-zA-Z0-9]/g, '');
  if (clean === '1928') return 9; // "seribu sembilan ratus dua puluh delapan" / "sembilan belas dua delapan"
  if (clean === '3') return 2.5;
  const vowels = (clean.match(/[aiueoAIUEO]/g) || []).length;
  return Math.max(1.6, vowels * 1.15 + clean.length * 0.18);
}

function buildWordTimings(): WordTiming[] {
  const result: WordTiming[] = [];
  for (const chunk of PHRASE_CHUNKS) {
    const words = chunk.text.trim().split(/\s+/);
    const weights = words.map(estimateWeight);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const span = chunk.end - chunk.start;
    let cursor = chunk.start;
    words.forEach((word, idx) => {
      const dur = (weights[idx] / totalWeight) * span;
      result.push({
        word,
        start: cursor,
        end: cursor + dur,
        sceneId: chunk.sceneId,
        emphasis: chunk.emphasisWords?.includes(word) ?? false,
      });
      cursor += dur;
    });
  }
  return result;
}

export const WORD_TIMINGS: WordTiming[] = buildWordTimings();

export function getSceneAtTime(t: number): SceneBeat {
  return findBeatBinary(SCENES, t);
}

export function getWordAtTime(t: number): WordTiming | null {
  return findSpanBinary(WORD_TIMINGS, t);
}
