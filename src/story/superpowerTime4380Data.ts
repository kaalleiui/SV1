import { getCharacterPreset } from './assetCatalog';
import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  getStickmanStylePresetConfig,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { ShortProject, StudioSceneBeat } from './studioTypes';

export const SUPERPOWER_TIME_4380_PROJECT_ID = 'superpower-time-4380';
export const SUPERPOWER_TIME_4380_DURATION = 36.2;

function estimateEnglishSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 1;
  if (clean === '4380') return 6;
  if (clean === '10' || clean === 'ten') return 1;
  if (clean === '12' || clean === 'twelve') return 1;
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
    const speakStart = sc.start + 0.04;
    const speakEnd = Math.max(speakStart + 0.12, sc.end - 0.05);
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
 * Timestamps (seconds) where MC Superpower Time snaps his fingers to trigger
 * the time-rewind shockwave ripple + selective monochrome world shift.
 */
export const REWIND_SNAP_TIMESTAMPS = [
  0.48,  // Scene 1: Hook 4,380 rewind shockwave
  7.08,  // Scene 4: Rewinding spilled mug 10 seconds
  9.35,  // Scene 5: Daily montage snap #1
  10.2,  // Scene 5: Daily montage snap #2
  11.61, // Scene 6: Rewinding burnt toast
  13.69, // Scene 7: Rewinding bad joke
  15.9,  // Scene 8: Rewinding fight with wife
  18.08, // Scene 9: Rewinding insincere apology
  32.25, // Scene 15: Desperate panic rewind of divorce papers
];

/**
 * Generates a crisp 24kHz mono 16-bit PCM WAV Blob containing rhythmic ticking
 * clock pulses plus cinematic low-end time-stop drops & reverse-shimmer swooshes
 * aligned with every rewind snap in the 16-scene breakdown.
 */
export function createTimeRewindPulseWavBlob(durationSec = SUPERPOWER_TIME_4380_DURATION): Blob {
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

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // Subtle crisp analog clock tick every 0.5s
    const tickPhase = t % 0.5;
    if (tickPhase < 0.018) {
      const isTock = Math.floor(t / 0.5) % 2 === 1;
      const env = Math.exp(-tickPhase * 220);
      sample += Math.sin(2 * Math.PI * (isTock ? 1480 : 1960) * tickPhase) * env * 0.065;
    }

    // Time-stop bass drop + reverse harmonic shimmer at each rewind snap
    for (let s = 0; s < REWIND_SNAP_TIMESTAMPS.length; s++) {
      const dt = t - REWIND_SNAP_TIMESTAMPS[s];
      if (dt >= 0 && dt < 0.72) {
        // Sub-bass downward pitch sweep ("za warudo" temporal drop)
        const bassEnv = Math.exp(-dt * 4.8) * Math.min(1, dt * 80);
        const freq = 145 * Math.pow(0.28, dt / 0.72);
        sample += Math.sin(2 * Math.PI * freq * dt) * bassEnv * 0.34;

        // Crisp finger-snap transient at dt = 0
        if (dt < 0.025) {
          const snapEnv = Math.exp(-dt * 180);
          sample += Math.sin(2 * Math.PI * 2600 * dt) * snapEnv * 0.22;
        }

        // Reverse crystalline shimmer rising after snap
        const revEnv = Math.sin((dt / 0.72) * Math.PI) * 0.085;
        const revFreq = 420 + (dt / 0.72) * 760;
        sample += Math.sin(2 * Math.PI * revFreq * dt) * revEnv;
      }
    }

    // Soft dramatic low thump on Divorce slam (Scene 13 @ 27.35s & Scene 16 @ 34.45s)
    for (const slamT of [27.35, 34.45]) {
      const dt = t - slamT;
      if (dt >= 0 && dt < 0.28) {
        const env = Math.exp(-dt * 16);
        sample += Math.sin(2 * Math.PI * (90 - dt * 110) * dt) * env * 0.32;
      }
    }

    const clamped = Math.max(-0.92, Math.min(0.92, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const SUPERPOWER_TIME_4380_SCENES: StudioSceneBeat[] = [
  {
    id: 1,
    title: '01. Hook · 4,380 Rewinds (B&W Ripple)',
    start: 0.0,
    end: 2.2,
    phrase: 'A man used his superpower 4,380 times in one year,',
    emphasisWords: ['superpower', '4,380'],
    cameraMove: 'Hero Low-Angle Push-In + Shockwave Ripple',
    mathFormula: 'time4380_s01_hook_ripple(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Living Room -> Monochrome Time-Stop',
    lightMood: 'morning_day',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 2,
    title: '02. One Person Was Watching (Doorway)',
    start: 2.2,
    end: 4.35,
    phrase: 'and every time, one person was watching.',
    emphasisWords: ['one', 'person', 'watching.'],
    cameraMove: 'Over-MC-Shoulder Creep to Doorway Shadow',
    mathFormula: 'time4380_s02_wife_watching(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Monochrome Hold -> Cold Suspense',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_sting_violin',
  },
  {
    id: 3,
    title: '03. One Morning · Awakening in Bed',
    start: 4.35,
    end: 6.25,
    phrase: 'So, one morning, he woke up',
    emphasisWords: ['morning,', 'woke'],
    cameraMove: 'Warm Morning Bedroom Dolly-In (07:00)',
    mathFormula: 'time4380_s03_morning_wake(u)',
    lightPreset: 'vacation_golden',
    lightingLabel: 'Golden Morning Sunlight',
    lightMood: 'golden_hour',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 4,
    title: '04. Rewind 10 Seconds · Falling Mug',
    start: 6.25,
    end: 8.55,
    phrase: 'able to rewind time by ten seconds,',
    emphasisWords: ['rewind', 'ten', 'seconds,'],
    cameraMove: 'Nightstand Mug Drop -> Snap Ripple Rewind',
    mathFormula: 'time4380_s04_mug_rewind(u)',
    lightPreset: 'vacation_golden',
    lightingLabel: 'Morning -> B&W Ripple Rewind',
    lightMood: 'golden_hour',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 5,
    title: '05. Twelve Times a Day · Clock Montage',
    start: 8.55,
    end: 10.85,
    phrase: 'and he used it twelve times a day.',
    emphasisWords: ['twelve', 'times'],
    cameraMove: 'Wall Clock & Calendar Orbital Sweep + Double Snap',
    mathFormula: 'time4380_s05_twelve_day(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Day-to-Night Montage + Dual Ripples',
    lightMood: 'morning_day',
    sfxId: 'sfx_camera_shutter',
  },
  {
    id: 6,
    title: '06. Burnt Toast · Kitchen Rewind',
    start: 10.85,
    end: 12.75,
    phrase: 'Burnt toast,',
    emphasisWords: ['Burnt', 'toast,'],
    cameraMove: 'Tight Kitchen Counter Push -> Ripple Un-Burn',
    mathFormula: 'time4380_s06_burnt_toast(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Morning Kitchen -> B&W Ripple',
    lightMood: 'morning_day',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 7,
    title: '07. Bad Jokes · Deadpan Coworkers',
    start: 12.75,
    end: 14.85,
    phrase: 'bad jokes,',
    emphasisWords: ['bad', 'jokes,'],
    cameraMove: 'Dining Table Side-Pan -> Awkward Silence Ripple',
    mathFormula: 'time4380_s07_bad_jokes(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Table -> B&W Freeze',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
  {
    id: 8,
    title: '08. Fights With His Wife · Vase Wobble',
    start: 14.85,
    end: 17.05,
    phrase: 'fights with his wife,',
    emphasisWords: ['fights', 'wife,'],
    cameraMove: 'Tense Two-Shot Dutch Tilt -> Snap Erase',
    mathFormula: 'time4380_s08_wife_fight(u)',
    lightPreset: 'thermal_split',
    lightingLabel: 'Heated Amber -> B&W Ripple',
    lightMood: 'sunset_drama',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 9,
    title: '09. Apologies He Never Meant (Bouquet)',
    start: 17.05,
    end: 19.35,
    phrase: 'even apologies he never meant,',
    emphasisWords: ['apologies', 'never'],
    cameraMove: 'Medium Profile -> Sly Smirk Bouquet Rewind',
    mathFormula: 'time4380_s09_fake_apology(u)',
    lightPreset: 'vacation_golden',
    lightingLabel: 'Warm Evening -> B&W Ripple',
    lightMood: 'golden_hour',
    sfxId: 'sfx_whoosh_dark',
  },
  {
    id: 10,
    title: '10. Thinking Nobody Noticed (Smug Walk)',
    start: 19.35,
    end: 21.55,
    phrase: 'he undid them all, thinking nobody noticed.',
    emphasisWords: ['undid', 'nobody', 'noticed.'],
    cameraMove: 'Low Hero Tracking Walk + Background Side-Eye',
    mathFormula: 'time4380_s10_smug_oblivious(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Day (Dramatic Irony)',
    lightMood: 'morning_day',
  },
  {
    id: 11,
    title: '11. Pivot · The Weird Side Effect',
    start: 21.55,
    end: 24.15,
    phrase: 'But the weird side effect was that everyone else',
    emphasisWords: ['weird', 'side', 'effect', 'everyone'],
    cameraMove: 'Cold Whip-Crane Reveal of Silent Onlookers',
    mathFormula: 'time4380_s11_cold_reveal(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Cold Slate-Blue Pivot',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_sting_violin',
  },
  {
    id: 12,
    title: '12. Kept Their Memories (Echo Orbit)',
    start: 24.15,
    end: 26.45,
    phrase: 'kept their memories of every single rewind.',
    emphasisWords: ['kept', 'memories', 'every'],
    cameraMove: 'Slow Tight Push-In on Wife + Orbiting Echoes',
    mathFormula: 'time4380_s12_memory_echoes(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Haunted Cool Spotlight',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_heartbeat_thump',
  },
  {
    id: 13,
    title: '13. Filed For Divorce · Papers Slam',
    start: 26.45,
    end: 28.65,
    phrase: 'So his wife filed for divorce and said,',
    emphasisWords: ['filed', 'divorce'],
    cameraMove: 'Table Insert Slam -> Tilt Up to MC Shock',
    mathFormula: 'time4380_s13_divorce_slam(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Dramatic Tungsten Table Spot',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 14,
    title: '14. "I Remember All 4,380 Times"',
    start: 28.65,
    end: 31.85,
    phrase: '"I remember all 4,380 times you pretended it never happened."',
    emphasisWords: ['remember', '4,380', 'never', 'happened."'],
    cameraMove: 'Intense Low-Angle Push on Wife Confrontation',
    mathFormula: 'time4380_s14_confrontation(u)',
    lightPreset: 'thermal_split',
    lightingLabel: 'High-Contrast Dramatic Split',
    lightMood: 'sunset_drama',
    sfxId: 'sfx_riser_tension',
  },
  {
    id: 15,
    title: '15. He Rewound That Too (Panic Ripple)',
    start: 31.85,
    end: 33.65,
    phrase: 'He rewound that too.',
    emphasisWords: ['rewound', 'too.'],
    cameraMove: 'Crash Push-In Panic Snap + Full B&W Ripple',
    mathFormula: 'time4380_s15_panic_rewind(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Massive B&W Time-Stop Ripple',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_boom_hit',
  },
  {
    id: 16,
    title: '16. Finale · She Remembered That As Well',
    start: 33.65,
    end: 36.2,
    phrase: 'She remembered that as well.',
    emphasisWords: ['remembered', 'well.'],
    cameraMove: 'B&W Snap-Back -> Deadpan Second Slam & Pull-Back',
    mathFormula: 'time4380_s16_finale_double_slam(u)',
    lightPreset: 'sep3_cool',
    lightingLabel: 'Cold Deadpan Finale Spotlight',
    lightMood: 'cool_mystery',
    sfxId: 'sfx_boom_hit',
  },
];

export function buildSuperpowerTime4380Project(): ShortProject {
  const now = new Date().toISOString();
  const overrides = createEmptyOverrides();
  overrides.stickmanStyle = {
    ...getStickmanStylePresetConfig('plan_b_jacket'),
    limbThickness: 0.54,
    curvedLimbs: true,
    steppedAnimation: true,
    steppedFps: 12,
  };

  return {
    id: SUPERPOWER_TIME_4380_PROJECT_ID,
    title: '4,380 Time Rewinds (MC Superpower Time)',
    topic:
      'A man uses his 10-second time rewind power 4,380 times in one year thinking nobody notices—until his wife files for divorce because everyone kept their memories of every single rewind.',
    folder: 'Superpower Time',
    language: 'English',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 2,
    noOnScreenText: true,
    stageTheme: 'superpower_time_4380',
    palette: {
      wall: '#f2eadf',
      floor: '#b7895c',
      accent: '#fae10c',
      skyTop: '#3e78c8',
      skyHorizon: '#ffd8a8',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: getCharacterPreset('mc_superpower_time'),
    voiceName: 'Charon',
    voiceStyle: 'deadpan dry storytelling with dramatic twist',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_dark_tension',
    bgmVolume: 0.14,
    sfxVolume: 0.68,
    durationSec: SUPERPOWER_TIME_4380_DURATION,
    audioSource: {
      kind: 'blob',
      blob: createTimeRewindPulseWavBlob(SUPERPOWER_TIME_4380_DURATION),
    },
    scenes: SUPERPOWER_TIME_4380_SCENES,
    wordTimings: buildWordTimingsFromScenes(SUPERPOWER_TIME_4380_SCENES),
    directorOverrides: overrides,
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
