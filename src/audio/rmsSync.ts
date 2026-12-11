import { WordTiming } from '../story/penicillinData';
import { StudioSceneBeat } from '../story/studioTypes';

export interface SpeechWindow {
  index: number;
  speechStart: number;
  speechEnd: number;
}

export function extractRmsPeaks(audioBuffer: AudioBuffer, binCount = 120): number[] {
  const count = Math.max(16, Math.min(480, Math.floor(binCount)));
  const channel = audioBuffer.getChannelData(0);
  if (channel.length === 0) {
    return new Array(count).fill(0.15);
  }
  const blockSize = Math.max(1, Math.floor(channel.length / count));
  const raw = new Float32Array(count);
  let maxVal = 0.0001;

  for (let b = 0; b < count; b++) {
    const start = b * blockSize;
    const end = b === count - 1 ? channel.length : Math.min(channel.length, start + blockSize);
    let peak = 0;
    let sumSq = 0;
    for (let s = start; s < end; s++) {
      const v = Math.abs(channel[s]);
      if (v > peak) peak = v;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    const blended = rms * 0.65 + peak * 0.35;
    raw[b] = blended;
    if (blended > maxVal) maxVal = blended;
  }

  const out: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    out[i] = Number(Math.max(0.06, Math.min(1, raw[i] / maxVal)).toFixed(3));
  }
  return out;
}

export function base64WavToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuf = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuf);
  } finally {
    await ctx.close().catch(() => {});
  }
}

function estimateWordWeight(word: string): number {
  const clean = word.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '');
  if (!clean) return 1.5;
  if (/^\d{4}$/.test(clean)) return 6.5;
  const vowels = (clean.match(/[aiueoAIUEO]/g) || []).length;
  return Math.max(1.5, vowels * 1.15 + clean.length * 0.2);
}

/**
 * Analyzes an AudioBuffer's RMS energy envelope in 20ms windows, detects natural
 * pause dips near proportional script checkpoints, aligns scene start/end times,
 * and distributes syllable-weighted WordTiming captions across the real audio duration.
 */
export function alignScenesAndWordsToAudio(
  audioBuffer: AudioBuffer,
  rawScenes: Omit<StudioSceneBeat, 'start' | 'end'>[],
): {
  durationSec: number;
  scenes: StudioSceneBeat[];
  wordTimings: WordTiming[];
} {
  const durationSec = Math.max(1, audioBuffer.duration);
  const channel = audioBuffer.getChannelData(0);
  const sr = audioBuffer.sampleRate;

  // Build 20ms RMS envelope
  const hopSec = 0.02;
  const hopSamples = Math.max(64, Math.floor(sr * hopSec));
  const frameCount = Math.floor(channel.length / hopSamples);
  const rms = new Float32Array(frameCount);
  let maxRms = 0.0001;

  for (let i = 0; i < frameCount; i++) {
    const start = i * hopSamples;
    const end = Math.min(channel.length, start + hopSamples);
    let sumSq = 0;
    for (let s = start; s < end; s++) {
      const v = channel[s];
      sumSq += v * v;
    }
    const val = Math.sqrt(sumSq / Math.max(1, end - start));
    rms[i] = val;
    if (val > maxRms) maxRms = val;
  }

  // Trim leading/trailing silence slightly for speech start/end
  const silenceThreshold = maxRms * 0.06;
  let speechStart = 0;
  let speechEnd = durationSec;
  for (let i = 0; i < frameCount; i++) {
    if (rms[i] > silenceThreshold) {
      speechStart = Math.max(0, i * hopSec - 0.04);
      break;
    }
  }
  for (let i = frameCount - 1; i >= 0; i--) {
    if (rms[i] > silenceThreshold) {
      speechEnd = Math.min(durationSec, (i + 1) * hopSec + 0.06);
      break;
    }
  }
  if (speechEnd - speechStart < 1.0) {
    speechStart = 0;
    speechEnd = durationSec;
  }

  // Compute cumulative speech weights per scene
  const sceneWeights = rawScenes.map((sc) => {
    const words = sc.phrase.trim().split(/\s+/).filter(Boolean);
    return Math.max(2, words.reduce((acc, w) => acc + estimateWordWeight(w), 0));
  });
  const totalWeight = sceneWeights.reduce((a, b) => a + b, 0);

  // Snap internal scene boundaries to lowest-energy pause dip within ±0.9s window
  const activeSpan = speechEnd - speechStart;
  const boundaries: number[] = [0];
  let accumWeight = 0;

  for (let i = 0; i < rawScenes.length - 1; i++) {
    accumWeight += sceneWeights[i];
    const targetT = speechStart + (accumWeight / totalWeight) * activeSpan;
    const prevBoundary = boundaries[boundaries.length - 1];
    const minT = Math.max(prevBoundary + 0.85, targetT - 0.9);
    const maxT = Math.min(speechEnd - 0.85, targetT + 0.9);

    if (minT >= maxT) {
      boundaries.push(targetT);
      continue;
    }

    const fStart = Math.max(0, Math.floor(minT / hopSec));
    const fEnd = Math.min(frameCount - 1, Math.ceil(maxT / hopSec));
    let bestFrame = Math.round(targetT / hopSec);
    let bestScore = Infinity;

    for (let f = fStart; f <= fEnd; f++) {
      // Average RMS over a tiny 60ms neighborhood + slight preference toward targetT
      const r0 = rms[Math.max(0, f - 1)];
      const r1 = rms[f];
      const r2 = rms[Math.min(frameCount - 1, f + 1)];
      const energy = (r0 + r1 + r2) / 3 / maxRms;
      const distPenalty = Math.abs(f * hopSec - targetT) * 0.08;
      const score = energy + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestFrame = f;
      }
    }
    boundaries.push(Number((bestFrame * hopSec).toFixed(3)));
  }
  boundaries.push(Number(durationSec.toFixed(3)));

  const scenes: StudioSceneBeat[] = rawScenes.map((sc, idx) => {
    const start = boundaries[idx];
    const end = boundaries[idx + 1];
    return {
      ...sc,
      id: idx + 1,
      start,
      end,
    };
  });

  // Distribute syllable-weighted WordTiming tokens inside each scene's speech window
  const wordTimings: WordTiming[] = [];
  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const sc = scenes[sIdx];
    const words = sc.phrase.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    const wStart = sIdx === 0 ? Math.max(sc.start, speechStart) : sc.start + 0.04;
    const wEnd =
      sIdx === scenes.length - 1 ? Math.min(sc.end, speechEnd) : Math.max(wStart + 0.25, sc.end - 0.04);
    const span = Math.max(0.25, wEnd - wStart);

    const weights = words.map(estimateWordWeight);
    const wSum = weights.reduce((a, b) => a + b, 0);
    const emphasisLower = new Set(
      (sc.emphasisWords ?? []).map((ew) => ew.toLowerCase().replace(/[^a-z0-9]/gi, '')),
    );

    let cursor = wStart;
    words.forEach((word, idx) => {
      const dur = (weights[idx] / wSum) * span;
      const cleanWord = word.toLowerCase().replace(/[^a-z0-9]/gi, '');
      wordTimings.push({
        word,
        start: Number(cursor.toFixed(3)),
        end: Number((cursor + dur).toFixed(3)),
        sceneId: sc.id,
        emphasis: emphasisLower.has(cleanWord),
      });
      cursor += dur;
    });
  }

  return {
    durationSec: Number(durationSec.toFixed(3)),
    scenes,
    wordTimings,
  };
}

/**
 * Aligns scene boundaries and WordTiming tokens using true spoken [speechStart, speechEnd]
 * timestamps returned by Gemini audio understanding, snapping scene cuts to low-energy
 * pause dips between clauses while keeping captions strictly anchored inside spoken bounds.
 */
export function alignScenesWithSpeechWindows(
  audioBuffer: AudioBuffer,
  rawScenes: Omit<StudioSceneBeat, 'start' | 'end'>[],
  windows: SpeechWindow[],
): {
  durationSec: number;
  scenes: StudioSceneBeat[];
  wordTimings: WordTiming[];
} {
  if (rawScenes.length === 0 || windows.length === 0) {
    return alignScenesAndWordsToAudio(audioBuffer, rawScenes);
  }

  const durationSec = Math.max(1, audioBuffer.duration);
  const channel = audioBuffer.getChannelData(0);
  const sr = audioBuffer.sampleRate;
  const hopSec = 0.02;
  const hopSamples = Math.max(64, Math.floor(sr * hopSec));
  const frameCount = Math.floor(channel.length / hopSamples);
  const rms = new Float32Array(frameCount);
  let maxRms = 0.0001;

  for (let i = 0; i < frameCount; i++) {
    const start = i * hopSamples;
    const end = Math.min(channel.length, start + hopSamples);
    let sumSq = 0;
    for (let s = start; s < end; s++) {
      const v = channel[s];
      sumSq += v * v;
    }
    const val = Math.sqrt(sumSq / Math.max(1, end - start));
    rms[i] = val;
    if (val > maxRms) maxRms = val;
  }

  const winByIdx = new Map<number, SpeechWindow>();
  windows.forEach((w, i) => {
    const key = Number.isFinite(w.index) ? w.index : i + 1;
    winByIdx.set(key, w);
  });

  // Normalize monotonic speech intervals for every scene
  const normalized: { speechStart: number; speechEnd: number }[] = [];
  let cursor = 0;
  for (let i = 0; i < rawScenes.length; i++) {
    const candidate = winByIdx.get(i + 1) ?? windows[i];
    const fallbackEnd = ((i + 1) / rawScenes.length) * durationSec;
    const rawStart =
      candidate && Number.isFinite(candidate.speechStart) ? candidate.speechStart : cursor;
    const rawEnd =
      candidate && Number.isFinite(candidate.speechEnd) ? candidate.speechEnd : fallbackEnd;

    const remainingScenes = rawScenes.length - i - 1;
    const maxAllowedEnd = Math.max(cursor + 0.3, durationSec - remainingScenes * 0.35);
    const sStart = Math.max(cursor, Math.min(rawStart, maxAllowedEnd - 0.25));
    const sEnd = Math.max(sStart + 0.25, Math.min(rawEnd, maxAllowedEnd));
    normalized.push({ speechStart: sStart, speechEnd: sEnd });
    cursor = sEnd;
  }

  // Compute scene cut boundaries in quietest dip between speechEnd[i] and speechStart[i+1]
  const boundaries: number[] = [0];
  for (let i = 0; i < rawScenes.length - 1; i++) {
    const prevEnd = normalized[i].speechEnd;
    const nextStart = normalized[i + 1].speechStart;
    const mid = (prevEnd + nextStart) * 0.5;
    if (nextStart - prevEnd <= 0.04 || frameCount === 0) {
      boundaries.push(Number(mid.toFixed(3)));
      continue;
    }

    const fStart = Math.max(0, Math.floor(prevEnd / hopSec));
    const fEnd = Math.min(frameCount - 1, Math.ceil(nextStart / hopSec));
    let bestFrame = Math.min(frameCount - 1, Math.max(0, Math.round(mid / hopSec)));
    let bestScore = Infinity;
    for (let f = fStart; f <= fEnd; f++) {
      const energy = rms[f] / maxRms;
      const centerBias = Math.abs(f * hopSec - mid) * 0.05;
      const score = energy + centerBias;
      if (score < bestScore) {
        bestScore = score;
        bestFrame = f;
      }
    }
    const minCut = boundaries[boundaries.length - 1] + 0.35;
    boundaries.push(Number(Math.max(minCut, bestFrame * hopSec).toFixed(3)));
  }
  boundaries.push(Number(durationSec.toFixed(3)));

  const scenes: StudioSceneBeat[] = rawScenes.map((sc, idx) => ({
    ...sc,
    id: idx + 1,
    start: boundaries[idx],
    end: boundaries[idx + 1],
  }));

  const wordTimings: WordTiming[] = [];
  for (let sIdx = 0; sIdx < scenes.length; sIdx++) {
    const sc = scenes[sIdx];
    const words = sc.phrase.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    const win = normalized[sIdx];
    const wStart = Math.max(sc.start, Math.min(sc.end - 0.15, win.speechStart));
    const wEnd = Math.min(sc.end, Math.max(wStart + 0.2, win.speechEnd));
    const span = Math.max(0.2, wEnd - wStart);

    const weights = words.map(estimateWordWeight);
    const wSum = weights.reduce((a, b) => a + b, 0);
    const emphasisLower = new Set(
      (sc.emphasisWords ?? []).map((ew) => ew.toLowerCase().replace(/[^a-z0-9]/gi, '')),
    );

    let wCursor = wStart;
    words.forEach((word, idx) => {
      const dur = (weights[idx] / wSum) * span;
      const cleanWord = word.toLowerCase().replace(/[^a-z0-9]/gi, '');
      wordTimings.push({
        word,
        start: Number(wCursor.toFixed(3)),
        end: Number((wCursor + dur).toFixed(3)),
        sceneId: sc.id,
        emphasis: emphasisLower.has(cleanWord),
      });
      wCursor += dur;
    });
  }

  return {
    durationSec: Number(durationSec.toFixed(3)),
    scenes,
    wordTimings,
  };
}

/**
 * Generates a clean 24kHz mono 16-bit PCM WAV Blob with subtle rhythmic gym beat pulses
 * so built-in preset shorts play and export to MP4 deterministically offline.
 */
export function createWorkoutBeatWavBlob(durationSec = 18): Blob {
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

  const beatInterval = 0.5; // 120 BPM
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t % beatInterval;
    const isDownbeat = Math.floor(t / beatInterval) % 4 === 0;
    let sample = 0;
    if (beatPos < 0.085) {
      const env = Math.exp(-beatPos * 42);
      const freq = isDownbeat ? 130 : 95;
      sample = Math.sin(2 * Math.PI * freq * beatPos) * env * (isDownbeat ? 0.22 : 0.12);
    }
    const int16 = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    view.setInt16(44 + i * 2, int16, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}
