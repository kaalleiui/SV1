import { BgmPresetId, SfxPresetId, StudioSceneBeat } from '../story/studioTypes';

const NOISE_CACHE = new WeakMap<BaseAudioContext, AudioBuffer>();

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = NOISE_CACHE.get(ctx);
  if (cached) return cached;
  const length = Math.floor(ctx.sampleRate * 2.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic PRNG so offline MP4 export matches live preview
  let seed = 0x9e3779b9;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  NOISE_CACHE.set(ctx, buffer);
  return buffer;
}

function getBpmForTrack(bgmId: BgmPresetId): number {
  switch (bgmId) {
    case 'bgm_dark_tension':
      return 88;
    case 'bgm_creepy_stalker':
      return 74;
    case 'bgm_epic_drama':
      return 112;
    case 'bgm_gym_hype':
      return 128;
    case 'bgm_warm_story':
      return 96;
    case 'none':
    default:
      return 90;
  }
}

function playTone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startTime: number;
    attack?: number;
    duration: number;
    peakGain: number;
    filterType?: BiquadFilterType;
    filterFreqStart?: number;
    filterFreqEnd?: number;
    filterQ?: number;
  },
) {
  const {
    type,
    freqStart,
    freqEnd,
    startTime,
    attack = 0.015,
    duration,
    peakGain,
    filterType,
    filterFreqStart,
    filterFreqEnd,
    filterQ = 1.2,
  } = opts;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(18, freqStart), startTime);
  if (freqEnd !== undefined && freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(18, freqEnd),
      startTime + Math.max(0.02, duration * 0.9),
    );
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(attack, duration * 0.4));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  if (filterType && filterFreqStart) {
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = filterQ;
    filter.frequency.setValueAtTime(filterFreqStart, startTime);
    if (filterFreqEnd && filterFreqEnd !== filterFreqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(30, filterFreqEnd),
        startTime + duration,
      );
    }
    osc.connect(filter).connect(gain).connect(dest);
  } else {
    osc.connect(gain).connect(dest);
  }

  osc.start(startTime);
  osc.stop(startTime + duration + 0.03);
}

function playNoise(
  ctx: BaseAudioContext,
  dest: AudioNode,
  opts: {
    startTime: number;
    duration: number;
    attack?: number;
    peakGain: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd?: number;
    q?: number;
    offsetSec?: number;
  },
) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.Q.value = opts.q ?? 1.4;
  filter.frequency.setValueAtTime(opts.freqStart, opts.startTime);
  if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.freqEnd),
      opts.startTime + opts.duration,
    );
  }

  const gain = ctx.createGain();
  const attack = opts.attack ?? 0.01;
  gain.gain.setValueAtTime(0.0001, opts.startTime);
  gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + Math.min(attack, opts.duration * 0.45));
  gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  src.connect(filter).connect(gain).connect(dest);
  src.start(opts.startTime, opts.offsetSec ?? 0);
  src.stop(opts.startTime + opts.duration + 0.03);
}

export function scheduleSfxAtTime(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sfxId: SfxPresetId,
  startTime: number,
  volume = 0.78,
) {
  if (!sfxId || sfxId === 'none' || volume <= 0.001) return;
  const v = Math.max(0.05, Math.min(1.5, volume));

  switch (sfxId) {
    case 'sfx_boom_hit': {
      // Deep cinema trailer impact boom + sub drop + dark rumble tail
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 118,
        freqEnd: 31,
        startTime,
        attack: 0.006,
        duration: 1.25,
        peakGain: 0.55 * v,
      });
      playTone(ctx, dest, {
        type: 'triangle',
        freqStart: 195,
        freqEnd: 48,
        startTime,
        attack: 0.004,
        duration: 0.16,
        peakGain: 0.34 * v,
      });
      playNoise(ctx, dest, {
        startTime,
        duration: 1.35,
        attack: 0.01,
        peakGain: 0.36 * v,
        filterType: 'lowpass',
        freqStart: 620,
        freqEnd: 75,
        q: 1.1,
      });
      break;
    }

    case 'sfx_riser_tension': {
      // Suspense synth & noise sweep building dread toward a reveal
      playNoise(ctx, dest, {
        startTime,
        duration: 1.85,
        attack: 0.65,
        peakGain: 0.24 * v,
        filterType: 'bandpass',
        freqStart: 220,
        freqEnd: 2900,
        q: 2.6,
        offsetSec: 0.2,
      });
      [110, 111.8, 164.8].forEach((baseF, idx) => {
        playTone(ctx, dest, {
          type: 'sawtooth',
          freqStart: baseF,
          freqEnd: baseF * 2.25,
          startTime,
          attack: 0.75,
          duration: 1.85,
          peakGain: (idx === 2 ? 0.07 : 0.095) * v,
          filterType: 'lowpass',
          filterFreqStart: 260,
          filterFreqEnd: 2400,
          filterQ: 2.2,
        });
      });
      break;
    }

    case 'sfx_heartbeat_thump': {
      // Heavy anxious double cardiac pulse (lub-dub ... lub-dub)
      const hits = [0, 0.24, 0.92, 1.16];
      hits.forEach((offset, idx) => {
        const isSecond = idx % 2 === 1;
        playTone(ctx, dest, {
          type: 'sine',
          freqStart: isSecond ? 68 : 82,
          freqEnd: 29,
          startTime: startTime + offset,
          attack: 0.008,
          duration: isSecond ? 0.22 : 0.18,
          peakGain: (isSecond ? 0.48 : 0.38) * v,
          filterType: 'lowpass',
          filterFreqStart: 150,
          filterQ: 1.8,
        });
      });
      break;
    }

    case 'sfx_sting_violin': {
      // Sharp horror dissonance sting cluster + metallic transient
      const freqs = [554.37, 587.33, 783.99, 830.61]; // C#5, D5, G5, G#5
      freqs.forEach((f, idx) => {
        playTone(ctx, dest, {
          type: 'sawtooth',
          freqStart: f * 0.985,
          freqEnd: f * (idx % 2 === 0 ? 1.03 : 0.97),
          startTime: startTime + idx * 0.012,
          attack: 0.01,
          duration: 1.15,
          peakGain: 0.085 * v,
          filterType: 'bandpass',
          filterFreqStart: 1400,
          filterFreqEnd: 780,
          filterQ: 1.8,
        });
      });
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 92,
        freqEnd: 36,
        startTime,
        attack: 0.005,
        duration: 0.55,
        peakGain: 0.35 * v,
      });
      playNoise(ctx, dest, {
        startTime,
        duration: 0.32,
        attack: 0.005,
        peakGain: 0.26 * v,
        filterType: 'highpass',
        freqStart: 1800,
        freqEnd: 900,
      });
      break;
    }

    case 'sfx_camera_shutter': {
      // Twin crisp mechanical phone/DSLR shutter clicks + tiny flash charge hum
      [0, 0.068].forEach((offset, idx) => {
        playNoise(ctx, dest, {
          startTime: startTime + offset,
          duration: 0.048,
          attack: 0.002,
          peakGain: (idx === 0 ? 0.42 : 0.34) * v,
          filterType: 'bandpass',
          freqStart: idx === 0 ? 2900 : 2300,
          freqEnd: 1200,
          q: 1.6,
          offsetSec: idx * 0.15,
        });
        playTone(ctx, dest, {
          type: 'square',
          freqStart: idx === 0 ? 1750 : 1420,
          freqEnd: 380,
          startTime: startTime + offset,
          attack: 0.002,
          duration: 0.04,
          peakGain: 0.15 * v,
        });
      });
      // Soft electronic flash charge whine
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 2200,
        freqEnd: 4100,
        startTime: startTime + 0.09,
        attack: 0.03,
        duration: 0.28,
        peakGain: 0.055 * v,
      });
      break;
    }

    case 'sfx_footsteps_tense': {
      // Five stealthy hallway footsteps outside the glass door
      const steps = [0, 0.42, 0.86, 1.31, 1.76];
      steps.forEach((off, idx) => {
        const stepTime = startTime + off;
        const amp = (0.72 + (idx % 2) * 0.18) * v;
        playTone(ctx, dest, {
          type: 'sine',
          freqStart: 105 - idx * 3,
          freqEnd: 46,
          startTime: stepTime,
          attack: 0.005,
          duration: 0.12,
          peakGain: 0.24 * amp,
        });
        playNoise(ctx, dest, {
          startTime: stepTime,
          duration: 0.085,
          attack: 0.004,
          peakGain: 0.19 * amp,
          filterType: 'bandpass',
          freqStart: 560 + (idx % 2) * 90,
          freqEnd: 260,
          q: 2.0,
          offsetSec: idx * 0.22,
        });
      });
      break;
    }

    case 'sfx_whoosh_dark': {
      // Dramatic low cinematic camera transition whoosh
      playNoise(ctx, dest, {
        startTime,
        duration: 0.46,
        attack: 0.14,
        peakGain: 0.28 * v,
        filterType: 'bandpass',
        freqStart: 170,
        freqEnd: 920,
        q: 1.8,
        offsetSec: 0.35,
      });
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 165,
        freqEnd: 52,
        startTime,
        attack: 0.04,
        duration: 0.38,
        peakGain: 0.22 * v,
      });
      break;
    }

    case 'sfx_gasp_chime': {
      // Glassy suspense / discovery chime
      [587.33, 880, 1174.66].forEach((freq, idx) => {
        playTone(ctx, dest, {
          type: 'sine',
          freqStart: freq,
          startTime: startTime + idx * 0.045,
          attack: 0.008,
          duration: 0.85,
          peakGain: 0.11 * v,
        });
      });
      break;
    }

    case 'sfx_electric_zap': {
      // High-voltage electric arc crackle + sharp thunder sub punch
      playTone(ctx, dest, {
        type: 'sawtooth',
        freqStart: 420,
        freqEnd: 115,
        startTime,
        attack: 0.004,
        duration: 0.36,
        peakGain: 0.22 * v,
        filterType: 'bandpass',
        filterFreqStart: 1950,
        filterFreqEnd: 460,
        filterQ: 3.2,
      });
      playTone(ctx, dest, {
        type: 'square',
        freqStart: 980,
        freqEnd: 190,
        startTime: startTime + 0.03,
        attack: 0.002,
        duration: 0.22,
        peakGain: 0.14 * v,
      });
      playNoise(ctx, dest, {
        startTime,
        duration: 0.42,
        attack: 0.003,
        peakGain: 0.36 * v,
        filterType: 'bandpass',
        freqStart: 3600,
        freqEnd: 1200,
        q: 1.4,
        offsetSec: 0.1,
      });
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 115,
        freqEnd: 34,
        startTime,
        attack: 0.004,
        duration: 0.45,
        peakGain: 0.32 * v,
      });
      break;
    }
  }
}

function scheduleBgmStep(
  ctx: BaseAudioContext,
  dest: AudioNode,
  bgmId: BgmPresetId,
  stepIndex: number,
  stepTime: number,
  stepSec: number,
  volume: number,
  tensionBoost: boolean,
) {
  if (bgmId === 'none' || volume <= 0.001) return;
  const v = Math.max(0.02, Math.min(1.0, volume));
  const stepInBar = stepIndex % 16; // 16 sixteenth notes per bar
  const barIndex = Math.floor(stepIndex / 16);

  if (bgmId === 'bgm_dark_tension') {
    // Dark Corridor Suspense: D Phrygian sub drone + clock tick + eerie pad + muted bass pulse
    // Bass roots across 4-bar phrase: D2 (73.42), D2, Eb2 (77.78), A1 (55.0)
    const roots = [73.42, 73.42, 77.78, 55.0];
    const root = roots[barIndex % roots.length];

    if (stepInBar === 0) {
      // Deep atmospheric drone spanning a bar
      playTone(ctx, dest, {
        type: 'sawtooth',
        freqStart: root * 0.5,
        startTime: stepTime,
        attack: 0.18,
        duration: stepSec * 15.8,
        peakGain: 0.24 * v,
        filterType: 'lowpass',
        filterFreqStart: tensionBoost ? 240 : 155,
        filterFreqEnd: tensionBoost ? 310 : 185,
        filterQ: 2.0,
      });
      // Cold minor-2nd ghost pad
      playTone(ctx, dest, {
        type: 'triangle',
        freqStart: root * 4, // D4
        startTime: stepTime,
        attack: 0.45,
        duration: stepSec * 15.5,
        peakGain: (tensionBoost ? 0.095 : 0.065) * v,
        filterType: 'lowpass',
        filterFreqStart: tensionBoost ? 950 : 620,
      });
      if (barIndex % 2 === 1 || tensionBoost) {
        playTone(ctx, dest, {
          type: 'sine',
          freqStart: root * 4.238, // Eb4 eerie dissonance
          startTime: stepTime + stepSec * 2,
          attack: 0.4,
          duration: stepSec * 13.5,
          peakGain: (tensionBoost ? 0.075 : 0.048) * v,
        });
      }
    }

    // Muted suspense bass pulse on 8th / dotted beats
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6 || stepInBar === 8 || stepInBar === 12) {
      const noteMul = stepInBar === 6 ? 1.189 : stepInBar === 12 ? 1.059 : 1; // F2 / Eb2
      playTone(ctx, dest, {
        type: 'triangle',
        freqStart: root * noteMul,
        startTime: stepTime,
        attack: 0.01,
        duration: stepSec * 2.1,
        peakGain: (stepInBar === 0 ? 0.24 : 0.16) * v,
        filterType: 'lowpass',
        filterFreqStart: tensionBoost ? 380 : 250,
      });
    }

    // Quiet ticking suspense clock on quarter beats (plus 8ths when high tension!)
    if (stepInBar % 4 === 0 || (tensionBoost && stepInBar % 2 === 0)) {
      playNoise(ctx, dest, {
        startTime: stepTime,
        duration: 0.025,
        attack: 0.001,
        peakGain: (stepInBar % 4 === 0 ? 0.11 : 0.06) * v,
        filterType: 'bandpass',
        freqStart: stepInBar === 0 ? 2500 : 1850,
        q: 4.5,
        offsetSec: (stepInBar % 4) * 0.1,
      });
    }

    // Deep muted heartbeat kick on bar downbeat during tension beats
    if (stepInBar === 0 || (tensionBoost && stepInBar === 10)) {
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 85,
        freqEnd: 34,
        startTime: stepTime,
        attack: 0.005,
        duration: 0.22,
        peakGain: (tensionBoost ? 0.34 : 0.22) * v,
      });
    }
    return;
  }

  if (bgmId === 'bgm_creepy_stalker') {
    // Slow Horror Drone + Heartbeat Pulse + Sparse High Bell
    const bassFreq = barIndex % 2 === 0 ? 69.3 : 65.41; // C#2 / C2
    if (stepInBar === 0) {
      playTone(ctx, dest, {
        type: 'sawtooth',
        freqStart: bassFreq * 0.5,
        startTime: stepTime,
        attack: 0.25,
        duration: stepSec * 15.8,
        peakGain: 0.25 * v,
        filterType: 'lowpass',
        filterFreqStart: tensionBoost ? 220 : 140,
      });
      // Bowed tritone shimmer
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 277.18, // C#4
        startTime: stepTime,
        attack: 0.5,
        duration: stepSec * 15.2,
        peakGain: 0.08 * v,
      });
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 392.0, // G4 tritone
        startTime: stepTime + stepSec * 1.5,
        attack: 0.5,
        duration: stepSec * 13.5,
        peakGain: (tensionBoost ? 0.075 : 0.045) * v,
      });
    }
    // Heartbeat double-thump every half bar
    if (stepInBar === 0 || stepInBar === 2 || stepInBar === 8 || stepInBar === 10) {
      const isSecond = stepInBar === 2 || stepInBar === 10;
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: isSecond ? 64 : 76,
        freqEnd: 28,
        startTime: stepTime,
        attack: 0.008,
        duration: 0.22,
        peakGain: (isSecond ? 0.34 : 0.26) * v,
      });
    }
    // Eerie sparse music-box/piano note
    if (stepInBar === 4 || (barIndex % 2 === 1 && stepInBar === 12)) {
      const pitch = stepInBar === 4 ? 554.37 : 587.33; // C#5 -> D5
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: pitch,
        startTime: stepTime,
        attack: 0.01,
        duration: stepSec * 6.5,
        peakGain: 0.085 * v,
      });
    }
    return;
  }

  if (bgmId === 'bgm_epic_drama') {
    // Cinematic Thriller Pulse (112 BPM, Em -> C -> Am -> B)
    const prog = [82.41, 65.41, 55.0, 61.74]; // E2, C2, A1, B1
    const root = prog[barIndex % prog.length];

    if (stepInBar % 2 === 0) {
      // Driving 8th-note dark synth pulse
      playTone(ctx, dest, {
        type: 'sawtooth',
        freqStart: root,
        startTime: stepTime,
        attack: 0.006,
        duration: stepSec * 1.75,
        peakGain: (stepInBar % 4 === 0 ? 0.22 : 0.15) * v,
        filterType: 'lowpass',
        filterFreqStart: tensionBoost ? 620 : 380,
        filterFreqEnd: 140,
        filterQ: 2.2,
      });
    }
    if (stepInBar === 0) {
      // Wide cinematic string pad
      [root * 2, root * 3, root * 4.75].forEach((f) => {
        playTone(ctx, dest, {
          type: 'triangle',
          freqStart: f,
          startTime: stepTime,
          attack: 0.22,
          duration: stepSec * 15.4,
          peakGain: 0.065 * v,
          filterType: 'lowpass',
          filterFreqStart: 1200,
        });
      });
    }
    if (stepInBar === 0 || stepInBar === 8) {
      // Deep cinema drum hit
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 98,
        freqEnd: 35,
        startTime: stepTime,
        attack: 0.005,
        duration: 0.28,
        peakGain: 0.35 * v,
      });
    }
    if (stepInBar === 4 || stepInBar === 12) {
      // Crisp cinematic snare brush
      playNoise(ctx, dest, {
        startTime: stepTime,
        duration: 0.14,
        attack: 0.004,
        peakGain: (tensionBoost ? 0.16 : 0.1) * v,
        filterType: 'bandpass',
        freqStart: 1400,
        freqEnd: 700,
        q: 1.5,
      });
    }
    return;
  }

  if (bgmId === 'bgm_gym_hype') {
    // Energetic Gym Phonk / Bass Drive (128 BPM, F minor)
    const bassNotes = [87.31, 87.31, 103.83, 77.78]; // F2, F2, G#2, Eb2
    const bass = bassNotes[barIndex % bassNotes.length];

    if (stepInBar % 4 === 0) {
      // Punchy 4-on-floor kick
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: 135,
        freqEnd: 42,
        startTime: stepTime,
        attack: 0.004,
        duration: 0.17,
        peakGain: 0.42 * v,
      });
    }
    if (stepInBar === 4 || stepInBar === 12) {
      // Snare snap
      playNoise(ctx, dest, {
        startTime: stepTime,
        duration: 0.11,
        attack: 0.002,
        peakGain: 0.19 * v,
        filterType: 'highpass',
        freqStart: 1300,
      });
    }
    if (stepInBar % 2 === 1) {
      // Offbeat hi-hat
      playNoise(ctx, dest, {
        startTime: stepTime,
        duration: 0.04,
        attack: 0.002,
        peakGain: 0.08 * v,
        filterType: 'highpass',
        freqStart: 4800,
      });
    }
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      // Sub 808 + phonk cowbell lead
      playTone(ctx, dest, {
        type: 'triangle',
        freqStart: bass,
        startTime: stepTime,
        attack: 0.01,
        duration: stepSec * 3.5,
        peakGain: 0.25 * v,
      });
      playTone(ctx, dest, {
        type: 'square',
        freqStart: bass * 4,
        startTime: stepTime,
        attack: 0.004,
        duration: stepSec * 1.4,
        peakGain: 0.075 * v,
        filterType: 'bandpass',
        filterFreqStart: 1450,
        filterQ: 2.8,
      });
    }
    return;
  }

  if (bgmId === 'bgm_warm_story') {
    // Gentle Discovery / Explainer Pluck Underscore (96 BPM, C major / A minor)
    const chords = [
      [261.63, 329.63, 392.0, 523.25], // C
      [220.0, 261.63, 329.63, 440.0], // Am
      [174.61, 220.0, 261.63, 349.23], // F
      [196.0, 246.94, 293.66, 392.0], // G
    ];
    const chord = chords[barIndex % chords.length];
    if (stepInBar === 0) {
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: chord[0] * 0.5,
        startTime: stepTime,
        attack: 0.15,
        duration: stepSec * 15,
        peakGain: 0.16 * v,
      });
    }
    if (stepInBar % 4 === 0 || stepInBar === 10) {
      const note = chord[(stepInBar / 2) % chord.length];
      playTone(ctx, dest, {
        type: 'sine',
        freqStart: note,
        startTime: stepTime,
        attack: 0.008,
        duration: stepSec * 3.2,
        peakGain: 0.12 * v,
      });
    }
  }
}

export function isHighTensionScene(scene: StudioSceneBeat | undefined): boolean {
  if (!scene) return false;
  return Boolean(
    scene.flashOnEnter ||
      scene.impactAt !== undefined ||
      scene.secondaryActor ||
      scene.cameraTarget === 'secondary' ||
      scene.lightMood === 'cool_mystery' ||
      scene.lightMood === 'sunset_drama',
  );
}

export function scheduleOfflineAudioTrack(
  offline: OfflineAudioContext,
  scenes: StudioSceneBeat[],
  bgmTrackId: BgmPresetId,
  bgmVolume: number,
  sfxVolume: number,
  isPenicillinFallback: boolean,
  durationSec: number,
  dest: AudioNode,
) {
  // 1. Continuous dramatic/story BGM loop across durationSec
  if (bgmTrackId && bgmTrackId !== 'none' && bgmVolume > 0.005) {
    const bpm = getBpmForTrack(bgmTrackId);
    const stepSec = 60 / bpm / 4; // 16th-note step
    const totalSteps = Math.ceil(durationSec / stepSec);
    for (let s = 0; s < totalSteps; s++) {
      const t = s * stepSec;
      const activeScene =
        scenes.find((sc) => t >= sc.start && t < sc.end) ?? scenes[scenes.length - 1];
      scheduleBgmStep(
        offline,
        dest,
        bgmTrackId,
        s,
        t,
        stepSec,
        bgmVolume,
        isHighTensionScene(activeScene),
      );
    }
  }

  // 2. Scene beat enter SFX + mid-beat impact SFX
  const lastId = scenes[scenes.length - 1]?.id ?? -1;
  for (const scene of scenes) {
    const start = scene.start;
    if (start >= durationSec) continue;

    let beatSfx: SfxPresetId | undefined = scene.sfxId;
    if (!beatSfx) {
      const stageId = scene.visualStage ?? scene.id;
      if (isPenicillinFallback) {
        if (stageId === 3 || stageId === 7 || scene.id === 16) beatSfx = 'sfx_whoosh_dark';
        else if (scene.id === 7 || scene.id === 12 || scene.id === lastId) {
          beatSfx = 'sfx_gasp_chime';
        }
      } else if (scene.flashOnEnter) {
        beatSfx = 'sfx_boom_hit';
      } else if (scene.cameraPreset === 'crane_rise' || scene.cameraPreset === 'whip_pan_fast') {
        beatSfx = 'sfx_whoosh_dark';
      }
    }

    if (beatSfx && beatSfx !== 'none') {
      scheduleSfxAtTime(offline, dest, beatSfx, start, sfxVolume);
    }

    if (scene.impactAt !== undefined && scene.impactAt > scene.start && scene.impactAt < durationSec) {
      const impSfx: SfxPresetId = scene.impactSfxId ?? 'sfx_boom_hit';
      if (impSfx !== 'none') {
        scheduleSfxAtTime(offline, dest, impSfx, scene.impactAt, sfxVolume);
      }
    }
  }
}

export class SfxEngine {
  private ctx: AudioContext | null = null;
  private masterComp: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private bgmBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private auditionTimer: number | null = null;

  private lastBeatFiredId = -1;
  private lastImpactFiredKey = '';

  // Live BGM scheduler state
  private activeBgmId: BgmPresetId = 'none';
  private nextStepIdx = 0;
  private nextStepAudioTime = 0;
  private lastSongTime = -1;

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      this.masterComp = comp;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      comp.connect(analyser).connect(ctx.destination);
      this.analyser = analyser;

      const bgmBus = ctx.createGain();
      bgmBus.gain.value = 1;
      bgmBus.connect(comp);
      this.bgmBus = bgmBus;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = 1;
      sfxBus.connect(comp);
      this.sfxBus = sfxBus;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public reset() {
    this.lastBeatFiredId = -1;
    this.lastImpactFiredKey = '';
    this.lastSongTime = -1;
  }

  public stopBgm() {
    if (this.auditionTimer !== null) {
      window.clearInterval(this.auditionTimer);
      this.auditionTimer = null;
    }
    if (this.ctx && this.bgmBus && this.masterComp) {
      // Recreate bgmBus cleanly to immediately kill any queued BGM oscillators
      this.bgmBus.disconnect();
      const freshBus = this.ctx.createGain();
      freshBus.gain.value = 1;
      freshBus.connect(this.masterComp);
      this.bgmBus = freshBus;
    }
    this.activeBgmId = 'none';
    this.lastSongTime = -1;
  }

  public triggerSfx(sfxId: SfxPresetId, volume = 0.8) {
    if (!sfxId || sfxId === 'none') return;
    const ctx = this.ensureGraph();
    if (!ctx || !this.sfxBus) return;
    scheduleSfxAtTime(ctx, this.sfxBus, sfxId, ctx.currentTime + 0.005, volume);
  }

  public syncPlayback(params: {
    isPlaying: boolean;
    isMuted: boolean;
    currentTime: number;
    scene: StudioSceneBeat;
    bgmTrackId: BgmPresetId;
    bgmVolume: number;
    sfxVolume: number;
    isPenicillin: boolean;
    lastSceneId: number;
  }) {
    const {
      isPlaying,
      isMuted,
      currentTime,
      scene,
      bgmTrackId,
      bgmVolume,
      sfxVolume,
      isPenicillin,
      lastSceneId,
    } = params;

    if (!isPlaying || isMuted) {
      if (this.activeBgmId !== 'none') {
        this.stopBgm();
      }
      return;
    }

    const ctx = this.ensureGraph();
    if (!ctx || !this.bgmBus || !this.sfxBus) return;

    // 1. Live SFX trigger on scene beat enter
    if (scene.id !== this.lastBeatFiredId) {
      this.lastBeatFiredId = scene.id;
      let beatSfx: SfxPresetId | undefined = scene.sfxId;
      if (!beatSfx) {
        const stageId = scene.visualStage ?? scene.id;
        if (isPenicillin) {
          if (stageId === 3 || stageId === 7 || scene.id === 16) beatSfx = 'sfx_whoosh_dark';
          else if (scene.id === 7 || scene.id === 12 || scene.id === lastSceneId) {
            beatSfx = 'sfx_gasp_chime';
          }
        } else if (scene.flashOnEnter) {
          beatSfx = 'sfx_boom_hit';
        } else if (scene.cameraPreset === 'crane_rise' || scene.cameraPreset === 'whip_pan_fast') {
          beatSfx = 'sfx_whoosh_dark';
        }
      }
      if (beatSfx && beatSfx !== 'none') {
        scheduleSfxAtTime(ctx, this.sfxBus, beatSfx, ctx.currentTime + 0.005, sfxVolume);
      }
    }

    // 2. Live SFX trigger on beat impact timestamp
    if (scene.impactAt !== undefined && currentTime >= scene.impactAt && currentTime < scene.impactAt + 0.35) {
      const impactKey = `${scene.id}:${scene.impactAt}`;
      if (this.lastImpactFiredKey !== impactKey) {
        this.lastImpactFiredKey = impactKey;
        const impSfx: SfxPresetId = scene.impactSfxId ?? 'sfx_boom_hit';
        if (impSfx !== 'none') {
          scheduleSfxAtTime(ctx, this.sfxBus, impSfx, ctx.currentTime + 0.005, sfxVolume);
        }
      }
    }

    // 3. Lookahead BGM scheduler aligned to song time
    if (!bgmTrackId || bgmTrackId === 'none' || bgmVolume <= 0.005) {
      if (this.activeBgmId !== 'none') {
        this.stopBgm();
      }
      return;
    }

    const bpm = getBpmForTrack(bgmTrackId);
    const stepSec = 60 / bpm / 4;
    const jumped =
      this.lastSongTime < 0 || Math.abs(currentTime - this.lastSongTime) > 0.45 || bgmTrackId !== this.activeBgmId;

    if (jumped) {
      this.stopBgm();
      this.activeBgmId = bgmTrackId;
      this.nextStepIdx = Math.floor(currentTime / stepSec);
      this.nextStepAudioTime = ctx.currentTime + 0.02;
    }
    this.lastSongTime = currentTime;

    const tension = isHighTensionScene(scene);
    const horizon = ctx.currentTime + 0.28;
    while (this.nextStepAudioTime < horizon) {
      scheduleBgmStep(
        ctx,
        this.bgmBus,
        bgmTrackId,
        this.nextStepIdx,
        this.nextStepAudioTime,
        stepSec,
        bgmVolume,
        tension,
      );
      this.nextStepIdx += 1;
      this.nextStepAudioTime += stepSec;
    }
  }

  public auditionAudioAsset(opts: {
    kind: 'bgm' | 'sfx';
    bgmId?: BgmPresetId;
    sfxId?: SfxPresetId;
    onEnded?: () => void;
  }) {
    this.stopBgm();
    const ctx = this.ensureGraph();
    if (!ctx || !this.bgmBus || !this.sfxBus) return;

    if (opts.kind === 'sfx' && opts.sfxId && opts.sfxId !== 'none') {
      scheduleSfxAtTime(ctx, this.sfxBus, opts.sfxId, ctx.currentTime + 0.01, 0.92);
      const timer = window.setTimeout(() => {
        this.auditionTimer = null;
        opts.onEnded?.();
      }, 1900);
      this.auditionTimer = timer;
      return;
    }

    if (opts.kind === 'bgm' && opts.bgmId && opts.bgmId !== 'none') {
      const bgmId = opts.bgmId;
      const bpm = getBpmForTrack(bgmId);
      const stepSec = 60 / bpm / 4;
      let stepIdx = 0;
      let nextTime = ctx.currentTime + 0.02;
      const startWall = performance.now();
      this.activeBgmId = bgmId;

      const pump = () => {
        if (!this.ctx || !this.bgmBus) return;
        if ((performance.now() - startWall) / 1000 > 12) {
          this.stopBgm();
          opts.onEnded?.();
          return;
        }
        const horizon = this.ctx.currentTime + 0.35;
        while (nextTime < horizon) {
          const tension = Math.floor(stepIdx / 16) % 2 === 1;
          scheduleBgmStep(this.ctx, this.bgmBus, bgmId, stepIdx, nextTime, stepSec, 0.55, tension);
          stepIdx += 1;
          nextTime += stepSec;
        }
      };

      pump();
      this.auditionTimer = window.setInterval(pump, 140);
    }
  }

  public dispose() {
    this.stopBgm();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.analyser = null;
      this.bgmBus = null;
      this.sfxBus = null;
    }
  }
}
