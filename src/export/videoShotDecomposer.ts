import {
  CINEMATIC_MOVE_MAP,
  CinematicMoveId,
  ColorGradePresetId,
  DEFAULT_LOOKDEV_CONFIG,
  LOOKDEV_GRADE_PRESETS,
  QaPacingProfileId,
  VALID_CINEMATIC_MOVE_IDS,
  VALID_LIGHT_MOODS,
} from '../story/cinemaGrammar';
import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  DEFAULT_CAMERA_OVERRIDE,
  DirectorOverrides,
} from '../story/directorStore';
import {
  CameraPresetId,
  mapLightMoodToPresetKey,
  ModularLightMood,
  ShortProject,
  StudioSceneBeat,
} from '../story/studioTypes';

export const MAX_VIDEO_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_VIDEO_DURATION_SEC = 90;
export const MAX_ANALYZE_SHOTS = 48;
export const ANALYZE_BATCH_SIZE = 12;

const SAMPLE_FPS = 10;
const ANALYSIS_W = 32;
const ANALYSIS_H = 18;
const HIST_BINS = 16; // 16 per channel -> 48 bins total
const STRIP_PANEL_W = 160;
const STRIP_PANEL_H = 160;

export interface FrameSampleRecord {
  timeSec: number;
  hist: Float32Array; // 48 normalized bins
  lumaGrid: Float32Array; // 32x18 luma 0..1
}

export interface VideoFrameAnalysisProfile {
  fileName: string;
  fileSizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  fpsSampled: number;
  frames: FrameSampleRecord[];
  /** Combined histogram chi-square + luma L1 delta between frame[i-1] and frame[i] */
  deltas: Float32Array;
  /** True when delta[i] is likely a transient flash/strobe (frame i-1 closely matches i+2) */
  isFlashSpike: Uint8Array;
}

export interface DecomposedShot {
  shotIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  /** 3-panel horizontal contact strip (480x160 JPEG data URL: Start | Mid | End) */
  stripDataUrl: string;
  motionScore: number; // 0..1
  panX: number; // -1..+1
  panY: number; // -1..+1
  zoomDelta: number; // -1..+1
  // Populated by Gemini AI multimodal batch analysis
  shotSize?: string;
  cameraMoveId?: CinematicMoveId;
  lightMood?: ModularLightMood;
  subjectAction?: string;
  hookPurpose?: string;
  directorNote?: string;
}

export interface ReferenceBreakdownResult {
  videoTitle: string;
  durationSec: number;
  truncatedFromTotal?: number;
  overallStyleSummary?: string;
  pacingFeel?: QaPacingProfileId;
  recommendedGradePreset?: ColorGradePresetId;
  shots: DecomposedShot[];
}

function seekVideo(video: HTMLVideoElement, timeSec: number, timeoutMs = 4500): Promise<void> {
  return new Promise((resolve, reject) => {
    const clamped = Math.max(0, Math.min(Math.max(0, video.duration - 0.02), timeSec));
    if (Math.abs(video.currentTime - clamped) < 0.008 && video.readyState >= 2) {
      resolve();
      return;
    }

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(); // soft resolve so decode hiccup on 1 frame doesn't abort entire video
    }, timeoutMs);

    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
    };

    const onSeeked = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          'Browser could not decode this video frame. Please convert to standard H.264 MP4 or WebM.',
        ),
      );
    };

    video.addEventListener('seeked', onSeeked);
    video.addEventListener('error', onError);
    video.currentTime = clamped;
  });
}

function loadVideoElement(file: File): Promise<{ video: HTMLVideoElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      reject(
        new Error(
          `Video is ${(file.size / (1024 * 1024)).toFixed(1)} MB — exceeds the 100 MB limit.`,
        ),
      );
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onError);
    };

    const onReady = () => {
      cleanup();
      if (!Number.isFinite(video.duration) || video.duration <= 0.15) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Could not read valid video duration. Try H.264 MP4 or WebM.'));
        return;
      }
      if (video.duration > MAX_VIDEO_DURATION_SEC) {
        URL.revokeObjectURL(objectUrl);
        reject(
          new Error(
            `Video is ${video.duration.toFixed(1)}s long — please trim reference clips to 90 seconds or shorter.`,
          ),
        );
        return;
      }
      resolve({ video, objectUrl });
    };

    const onError = () => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          'Unsupported video codec. Please upload an H.264 MP4 or WebM reference clip.',
        ),
      );
    };

    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onError);
    video.src = objectUrl;
    video.load();
  });
}

function extractFrameSignature(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  timeSec: number,
): FrameSampleRecord {
  ctx.drawImage(video, 0, 0, ANALYSIS_W, ANALYSIS_H);
  const data = ctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;
  const pixelCount = ANALYSIS_W * ANALYSIS_H;
  const hist = new Float32Array(HIST_BINS * 3);
  const lumaGrid = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    hist[r >> 4] += 1;
    hist[HIST_BINS + (g >> 4)] += 1;
    hist[HIST_BINS * 2 + (b >> 4)] += 1;
    lumaGrid[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  }

  const inv = 1 / pixelCount;
  for (let i = 0; i < hist.length; i++) {
    hist[i] *= inv;
  }

  return { timeSec, hist, lumaGrid };
}

function computeFrameDelta(a: FrameSampleRecord, b: FrameSampleRecord): number {
  let chi = 0;
  for (let i = 0; i < a.hist.length; i++) {
    const diff = a.hist[i] - b.hist[i];
    const sum = a.hist[i] + b.hist[i];
    if (sum > 1e-5) {
      chi += (diff * diff) / sum;
    }
  }
  const normChi = Math.min(1.5, chi / 3);

  let lumaDiff = 0;
  for (let i = 0; i < a.lumaGrid.length; i++) {
    lumaDiff += Math.abs(a.lumaGrid[i] - b.lumaGrid[i]);
  }
  const normLuma = lumaDiff / a.lumaGrid.length;

  return 0.62 * normChi + 0.38 * normLuma * 2.1;
}

/**
 * Step 1: Decodes video at 10 fps into an in-memory analysis profile so sensitivity & min-shot
 * sliders re-threshold cuts instantaneously without re-decoding the file.
 */
export async function profileReferenceVideo(
  file: File,
  signal?: AbortSignal,
  onProgress?: (ratio: number, label: string) => void,
): Promise<VideoFrameAnalysisProfile> {
  onProgress?.(0.04, 'Loading video metadata...');
  const { video, objectUrl } = await loadVideoElement(file);

  const canvas = document.createElement('canvas');
  canvas.width = ANALYSIS_W;
  canvas.height = ANALYSIS_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    URL.revokeObjectURL(objectUrl);
    throw new Error('Could not create 2D analysis canvas.');
  }

  const durationSec = video.duration;
  const stepSec = 1 / SAMPLE_FPS;
  const totalSamples = Math.min(900, Math.max(2, Math.floor(durationSec * SAMPLE_FPS)));
  const frames: FrameSampleRecord[] = [];

  try {
    for (let i = 0; i < totalSamples; i++) {
      if (signal?.aborted) {
        throw new DOMException('Video profiling cancelled', 'AbortError');
      }
      const t = Math.min(durationSec - 0.02, i * stepSec);
      await seekVideo(video, t);
      frames.push(extractFrameSignature(ctx, video, t));
      if (i % 5 === 0 || i === totalSamples - 1) {
        onProgress?.(
          0.08 + ((i + 1) / totalSamples) * 0.84,
          `Scanning frames (${i + 1}/${totalSamples} @ 10 fps)...`,
        );
      }
    }
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }

  const deltas = new Float32Array(frames.length);
  const isFlashSpike = new Uint8Array(frames.length);

  for (let i = 1; i < frames.length; i++) {
    deltas[i] = computeFrameDelta(frames[i - 1], frames[i]);
  }

  // Flash / strobe / single-frame glitch rejection:
  // If frame[i-1] closely resembles frame[i+2], delta[i] is a transient flash rather than a true cut.
  for (let i = 1; i < frames.length - 2; i++) {
    if (deltas[i] > 0.14) {
      const bridgeDelta = computeFrameDelta(frames[i - 1], frames[i + 2]);
      if (bridgeDelta < deltas[i] * 0.65) {
        isFlashSpike[i] = 1;
        if (i + 1 < frames.length) isFlashSpike[i + 1] = 1;
      }
    }
  }

  onProgress?.(1, 'Frame motion profile ready');

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    durationSec,
    width: video.videoWidth || 720,
    height: video.videoHeight || 1280,
    fpsSampled: SAMPLE_FPS,
    frames,
    deltas,
    isFlashSpike,
  };
}

export interface DetectedShotSpan {
  shotIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  motionScore: number;
  panX: number;
  panY: number;
  zoomDelta: number;
}

function estimateShotMotionTelemetry(
  frames: FrameSampleRecord[],
  startIdx: number,
  endIdx: number,
): { motionScore: number; panX: number; panY: number; zoomDelta: number } {
  const sIdx = Math.max(0, Math.min(frames.length - 1, startIdx));
  const eIdx = Math.max(sIdx, Math.min(frames.length - 1, endIdx));
  if (eIdx <= sIdx) {
    return { motionScore: 0, panX: 0, panY: 0, zoomDelta: 0 };
  }

  // Average frame-to-frame L1 luma motion across the shot
  let motionSum = 0;
  let motionSteps = 0;
  for (let k = sIdx + 1; k <= eIdx; k++) {
    const prev = frames[k - 1].lumaGrid;
    const curr = frames[k].lumaGrid;
    let diff = 0;
    for (let p = 0; p < curr.length; p++) {
      diff += Math.abs(curr[p] - prev[p]);
    }
    motionSum += diff / curr.length;
    motionSteps += 1;
  }
  const motionScore = Math.min(1, (motionSum / Math.max(1, motionSteps)) * 5.2);

  // Coarse block-matching between start and end frames for panX, panY, and center-vs-edge zoomDelta
  const a = frames[sIdx].lumaGrid;
  const b = frames[eIdx].lumaGrid;
  let bestDx = 0;
  let bestDy = 0;
  let bestSad = Infinity;

  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      let sad = 0;
      let count = 0;
      for (let y = 3; y < ANALYSIS_H - 3; y++) {
        for (let x = 4; x < ANALYSIS_W - 4; x++) {
          const av = a[y * ANALYSIS_W + x];
          const bv = b[(y + dy) * ANALYSIS_W + (x + dx)];
          sad += Math.abs(av - bv);
          count += 1;
        }
      }
      const meanSad = sad / Math.max(1, count);
      if (meanSad < bestSad) {
        bestSad = meanSad;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Approximate radial zoom delta by comparing center-to-outer contrast expansion from start -> end
  const sampleRingEnergy = (grid: Float32Array) => {
    let inner = 0;
    let outer = 0;
    let ic = 0;
    let oc = 0;
    for (let y = 1; y < ANALYSIS_H - 1; y++) {
      for (let x = 1; x < ANALYSIS_W - 1; x++) {
        const v = grid[y * ANALYSIS_W + x];
        const gx = Math.abs(grid[y * ANALYSIS_W + (x + 1)] - grid[y * ANALYSIS_W + (x - 1)]);
        const gy = Math.abs(grid[(y + 1) * ANALYSIS_W + x] - grid[(y - 1) * ANALYSIS_W + x]);
        const edge = gx + gy + Math.abs(v - 0.5) * 0.25;
        const inCenter =
          x >= ANALYSIS_W * 0.3 &&
          x <= ANALYSIS_W * 0.7 &&
          y >= ANALYSIS_H * 0.25 &&
          y <= ANALYSIS_H * 0.75;
        if (inCenter) {
          inner += edge;
          ic += 1;
        } else {
          outer += edge;
          oc += 1;
        }
      }
    }
    return inner / Math.max(1, ic) - outer / Math.max(1, oc);
  };

  const zoomDelta = Math.max(-1, Math.min(1, (sampleRingEnergy(b) - sampleRingEnergy(a)) * 3.5));

  return {
    motionScore: Number(motionScore.toFixed(3)),
    panX: Number((-bestDx / 4).toFixed(3)),
    panY: Number((-bestDy / 3).toFixed(3)),
    zoomDelta: Number(zoomDelta.toFixed(3)),
  };
}

/**
 * Step 2 (Instant in-memory): Re-thresholds detected cuts using adaptive mean + k*std
 * without re-decoding the video file.
 */
export function detectCutsFromProfile(
  profile: VideoFrameAnalysisProfile,
  sensitivitySigma = 1.65,
  minShotSec = 0.45,
): DetectedShotSpan[] {
  const { frames, deltas, isFlashSpike, durationSec } = profile;
  if (frames.length === 0) return [];

  // Compute robust mean & std on non-flash deltas
  const vals: number[] = [];
  for (let i = 1; i < deltas.length; i++) {
    if (!isFlashSpike[i]) vals.push(deltas[i]);
  }
  const mean = vals.reduce((acc, v) => acc + v, 0) / Math.max(1, vals.length);
  const variance =
    vals.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / Math.max(1, vals.length);
  const std = Math.sqrt(variance);

  // Higher slider sensitivity -> lower threshold
  const threshold = Math.max(0.14, mean + sensitivitySigma * std);

  const cutIndices: number[] = [0];
  let lastCutTime = 0;

  for (let i = 1; i < frames.length; i++) {
    if (isFlashSpike[i]) continue;
    const t = frames[i].timeSec;
    if (t - lastCutTime < minShotSec) continue;
    // Local peak check so multi-frame dissolves trigger only once
    const isPeak =
      deltas[i] >= threshold &&
      deltas[i] >= (deltas[i - 1] ?? 0) &&
      deltas[i] >= (deltas[i + 1] ?? 0) * 0.92;
    if (isPeak) {
      cutIndices.push(i);
      lastCutTime = t;
    }
  }

  const spans: DetectedShotSpan[] = [];
  for (let c = 0; c < cutIndices.length; c++) {
    const startIdx = cutIndices[c];
    const nextIdx = c + 1 < cutIndices.length ? cutIndices[c + 1] : frames.length;
    const startSec = frames[startIdx].timeSec;
    const endSec = c + 1 < cutIndices.length ? frames[nextIdx].timeSec : durationSec;
    const dur = Math.max(0.1, endSec - startSec);
    const telemetry = estimateShotMotionTelemetry(frames, startIdx, nextIdx - 1);
    spans.push({
      shotIndex: c + 1,
      startSec: Number(startSec.toFixed(2)),
      endSec: Number(endSec.toFixed(2)),
      durationSec: Number(dur.toFixed(2)),
      ...telemetry,
    });
  }

  return spans;
}

/**
 * Step 3: Extracts 3-frame horizontal motion strips (Start | Mid | End, 480x160 JPEG)
 * for each detected shot (capped at 48 shots).
 */
export async function extractShotMotionStrips(
  file: File,
  spans: DetectedShotSpan[],
  signal?: AbortSignal,
  onProgress?: (ratio: number, label: string) => void,
): Promise<{ shots: DecomposedShot[]; truncatedFromTotal?: number }> {
  const truncatedFromTotal = spans.length > MAX_ANALYZE_SHOTS ? spans.length : undefined;
  const activeSpans = spans.slice(0, MAX_ANALYZE_SHOTS);

  const { video, objectUrl } = await loadVideoElement(file);
  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = STRIP_PANEL_W * 3;
  stripCanvas.height = STRIP_PANEL_H;
  const ctx = stripCanvas.getContext('2d');
  if (!ctx) {
    URL.revokeObjectURL(objectUrl);
    throw new Error('Could not initialize 2D canvas for shot strip extraction.');
  }

  const vw = video.videoWidth || 720;
  const vh = video.videoHeight || 1280;
  const drawCroppedPanel = (panelIdx: number) => {
    const scale = Math.max(STRIP_PANEL_W / vw, STRIP_PANEL_H / vh);
    const sw = STRIP_PANEL_W / scale;
    const sh = STRIP_PANEL_H / scale;
    const sx = (vw - sw) * 0.5;
    const sy = (vh - sh) * 0.5;
    ctx.drawImage(
      video,
      sx,
      sy,
      sw,
      sh,
      panelIdx * STRIP_PANEL_W,
      0,
      STRIP_PANEL_W,
      STRIP_PANEL_H,
    );
  };

  const shots: DecomposedShot[] = [];
  try {
    for (let i = 0; i < activeSpans.length; i++) {
      if (signal?.aborted) {
        throw new DOMException('Strip extraction cancelled', 'AbortError');
      }
      const sp = activeSpans[i];
      const dur = Math.max(0.05, sp.endSec - sp.startSec);
      const tStart = sp.startSec + dur * 0.12;
      const tMid = sp.startSec + dur * 0.5;
      const tEnd = sp.startSec + dur * 0.88;

      ctx.fillStyle = '#090d14';
      ctx.fillRect(0, 0, stripCanvas.width, stripCanvas.height);

      await seekVideo(video, tStart);
      drawCroppedPanel(0);

      await seekVideo(video, tMid);
      drawCroppedPanel(1);

      await seekVideo(video, tEnd);
      drawCroppedPanel(2);

      // Subtle 1px panel dividers so Gemini reads Start | Mid | End progression crisply
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(STRIP_PANEL_W, 0, 1, STRIP_PANEL_H);
      ctx.fillRect(STRIP_PANEL_W * 2, 0, 1, STRIP_PANEL_H);

      const stripDataUrl = stripCanvas.toDataURL('image/jpeg', 0.72);
      shots.push({
        ...sp,
        stripDataUrl,
      });

      onProgress?.(
        (i + 1) / Math.max(1, activeSpans.length),
        `Building 3-frame motion strip ${i + 1}/${activeSpans.length}...`,
      );
    }
  } finally {
    video.src = '';
    URL.revokeObjectURL(objectUrl);
  }

  return { shots, truncatedFromTotal };
}

/**
 * Step 4: Batched server-side Gemini multimodal analysis (max 12 shots per batch, up to 48 shots).
 * Propagates real API/rate-limit errors directly to UI.
 */
export async function analyzeDecomposedShotsWithAi(
  shots: DecomposedShot[],
  videoTitle: string,
  totalDurationSec: number,
  signal?: AbortSignal,
  onProgress?: (ratio: number, label: string) => void,
): Promise<ReferenceBreakdownResult> {
  const cappedShots = shots.slice(0, MAX_ANALYZE_SHOTS);
  const totalBatches = Math.max(1, Math.ceil(cappedShots.length / ANALYZE_BATCH_SIZE));
  const merged = cappedShots.map((s) => ({ ...s }));

  let overallStyleSummary = '';
  let pacingFeel: QaPacingProfileId = 'standard';
  let recommendedGradePreset: ColorGradePresetId = 'clean_toon';

  for (let b = 0; b < totalBatches; b++) {
    if (signal?.aborted) {
      throw new DOMException('AI analysis cancelled', 'AbortError');
    }
    const batch = cappedShots.slice(b * ANALYZE_BATCH_SIZE, (b + 1) * ANALYZE_BATCH_SIZE);
    onProgress?.(
      b / totalBatches,
      `Analyzing shots ${batch[0].shotIndex}–${batch[batch.length - 1].shotIndex} with Gemini (batch ${b + 1}/${totalBatches})...`,
    );

    const res = await fetch('/api/studio/analyze-video-shots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        videoTitle,
        totalDurationSec,
        shots: batch.map((s) => ({
          shotIndex: s.shotIndex,
          startSec: s.startSec,
          endSec: s.endSec,
          motionScore: s.motionScore,
          panX: s.panX,
          panY: s.panY,
          zoomDelta: s.zoomDelta,
          stripBase64: s.stripDataUrl.replace(/^data:image\/jpeg;base64,/i, ''),
        })),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      overallStyleSummary?: string;
      pacingFeel?: string;
      recommendedGradePreset?: string;
      shots?: {
        shotIndex: number;
        shotSize?: string;
        cameraMoveId?: string;
        lightMood?: string;
        subjectAction?: string;
        hookPurpose?: string;
        directorNote?: string;
      }[];
    };

    if (!res.ok) {
      throw new Error(data.error || `AI analysis failed (HTTP ${res.status}).`);
    }

    if (b === 0) {
      overallStyleSummary = String(data.overallStyleSummary ?? '');
      if (
        data.pacingFeel === 'fast_viral' ||
        data.pacingFeel === 'standard' ||
        data.pacingFeel === 'story_doc'
      ) {
        pacingFeel = data.pacingFeel;
      }
      if (LOOKDEV_GRADE_PRESETS.some((g) => g.id === data.recommendedGradePreset)) {
        recommendedGradePreset = data.recommendedGradePreset as ColorGradePresetId;
      }
    }

    const aiShots = Array.isArray(data.shots) ? data.shots : [];
    for (const aiShot of aiShots) {
      const target = merged.find((m) => m.shotIndex === aiShot.shotIndex);
      if (!target) continue;
      const moveId: CinematicMoveId = VALID_CINEMATIC_MOVE_IDS.has(
        aiShot.cameraMoveId as CinematicMoveId,
      )
        ? (aiShot.cameraMoveId as CinematicMoveId)
        : 'slow_push_in';
      const mood: ModularLightMood = VALID_LIGHT_MOODS.includes(
        aiShot.lightMood as ModularLightMood,
      )
        ? (aiShot.lightMood as ModularLightMood)
        : 'morning_day';
      target.shotSize = String(aiShot.shotSize ?? 'Medium').slice(0, 32);
      target.cameraMoveId = moveId;
      target.lightMood = mood;
      target.subjectAction = String(aiShot.subjectAction ?? '').slice(0, 120);
      target.hookPurpose = String(aiShot.hookPurpose ?? '').slice(0, 60);
      target.directorNote = String(aiShot.directorNote ?? '').slice(0, 140);
    }

    onProgress?.((b + 1) / totalBatches, `Batch ${b + 1}/${totalBatches} complete`);
  }

  return {
    videoTitle,
    durationSec: totalDurationSec,
    overallStyleSummary,
    pacingFeel,
    recommendedGradePreset,
    shots: merged,
  };
}

function createSilentWavBlob(durationSec: number, sampleRate = 16000): Blob {
  const numSamples = Math.max(1600, Math.ceil(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  return new Blob([buffer], { type: 'audio/wav' });
}

function mapCinematicMoveToLegacyPreset(moveId: CinematicMoveId | undefined): CameraPresetId {
  switch (moveId) {
    case 'crash_zoom':
      return 'jump_punch_in';
    case 'whip_pan_left':
    case 'whip_pan_right':
      return 'whip_pan_fast';
    case 'dolly_zoom_vertigo':
      return 'dolly_zoom';
    case 'crane_rise':
    case 'crane_drop':
    case 'pedestal_up':
    case 'pedestal_down':
    case 'jib_diagonal_sweep':
      return 'crane_rise';
    case 'orbit_180':
    case 'arc_hero':
      return 'orbital_glide';
    case 'top_down_insert':
      return 'top_down_insert';
    case 'over_the_shoulder_hold':
      return 'tight_over_shoulder';
    case 'low_angle_hero_rise':
      return 'hero_low_angle';
    case 'dutch_tilt_roll':
      return 'dutch_sweep';
    default:
      return 'reaction_closeup';
  }
}

export type BlueprintTimingMode = 'keep_reference' | 'fit_duration';

export function createBlueprintProjectFromBreakdown(
  breakdown: ReferenceBreakdownResult,
  options: {
    title?: string;
    timingMode: BlueprintTimingMode;
    targetDurationSec?: number;
  },
): ShortProject {
  const nowIso = new Date().toISOString();
  const baseTitle = (options.title || breakdown.videoTitle.replace(/\.[^.]+$/, '')).trim() || 'Reference Blueprint';
  const rawTotal = Math.max(1, breakdown.durationSec);
  const scaleFactor =
    options.timingMode === 'fit_duration' && options.targetDurationSec
      ? Math.max(4, Math.min(90, options.targetDurationSec)) / rawTotal
      : 1;

  const totalDurationSec = Number((rawTotal * scaleFactor).toFixed(2));
  const overrides: DirectorOverrides = createEmptyOverrides();

  const gradePreset = breakdown.recommendedGradePreset ?? 'clean_toon';
  const gradeMeta = LOOKDEV_GRADE_PRESETS.find((g) => g.id === gradePreset) ?? LOOKDEV_GRADE_PRESETS[0];
  overrides.lookdev = {
    ...DEFAULT_LOOKDEV_CONFIG,
    gradePreset: gradeMeta.id,
    ...gradeMeta.values,
  };
  overrides.qaPacingProfile = breakdown.pacingFeel ?? 'standard';

  const scenes: StudioSceneBeat[] = [];
  let cursor = 0;

  for (let i = 0; i < breakdown.shots.length; i++) {
    const sh = breakdown.shots[i];
    const id = i + 1;
    const scaledDur = Math.max(0.35, sh.durationSec * scaleFactor);
    const start = Number(cursor.toFixed(2));
    const end =
      i === breakdown.shots.length - 1
        ? Number(Math.max(start + 0.35, totalDurationSec).toFixed(2))
        : Number((cursor + scaledDur).toFixed(2));
    cursor = end;

    const moveId: Exclude<CinematicMoveId, 'auto'> =
      sh.cameraMoveId && sh.cameraMoveId !== 'auto' ? sh.cameraMoveId : 'slow_push_in';
    const moveSpec = CINEMATIC_MOVE_MAP[moveId];
    const mood: ModularLightMood = sh.lightMood ?? 'morning_day';

    overrides.cameras[id] = {
      ...DEFAULT_CAMERA_OVERRIDE,
      cinematicMove: {
        moveId,
        intensity: 1.0,
        ease: moveSpec?.defaultEase ?? 'smooth',
        lockTarget: moveSpec?.defaultLockTarget ?? 'auto',
      },
    };

    const actionText = sh.subjectAction || sh.directorNote || `Shot ${id} action beat`;
    scenes.push({
      id,
      title: sh.hookPurpose ? `${String(id).padStart(2, '0')}. ${sh.hookPurpose}` : `Shot ${String(id).padStart(2, '0')}`,
      start,
      end,
      phrase: actionText,
      cameraMove: moveSpec?.name ?? 'Cinematic Move',
      mathFormula: moveSpec?.ruleSummary ?? 'Reference cut blueprint',
      lightingLabel: mood.replace(/_/g, ' '),
      lightPreset: mapLightMoodToPresetKey(mood),
      lightMood: mood,
      cameraPreset: mapCinematicMoveToLegacyPreset(moveId),
      expression: i === 0 ? 'shocked' : i % 3 === 0 ? 'eureka' : 'focused',
      pose: i % 4 === 0 ? 'present' : i % 4 === 1 ? 'inspect' : i % 4 === 2 ? 'point_up' : 'walk',
      heldProp: 'none',
      facingYaw: 0,
      showHat: false,
      flashOnEnter: moveId === 'crash_zoom' || moveId === 'whip_pan_left' || moveId === 'whip_pan_right',
    });
  }

  const finalDur = scenes.length > 0 ? scenes[scenes.length - 1].end : totalDurationSec;
  const silentAudio = createSilentWavBlob(finalDur);

  return {
    id: `blueprint-${Date.now().toString(36)}`,
    title: `${baseTitle} (Blueprint)`,
    topic: breakdown.overallStyleSummary || `Decomposed from ${breakdown.videoTitle}`,
    folder: 'Reference Blueprints',
    language: 'English',
    createdAt: nowIso,
    updatedAt: nowIso,
    isBuiltIn: false,
    stageTheme: 'minimal_stage',
    palette: {
      wall: '#d9e3f0',
      floor: '#5c6678',
      accent: '#38bdf8',
      skyTop: '#1e3a5f',
      skyHorizon: '#93c5fd',
    },
    signTitle: baseTitle.slice(0, 26),
    signSubtitle: 'REFERENCE BLUEPRINT',
    propIds: ['laptop', 'coffee_mug'],
    character: {
      id: 'blueprint_host',
      name: 'Blueprint Host',
      skinColor: '#f5d0b5',
      hairColor: '#1f2937',
      coatColor: '#3b82f6',
      coatShadeColor: '#1d4ed8',
      vestColor: '#1e293b',
      tieColor: '#f59e0b',
      headgear: 'none',
      hatColor: '#1e293b',
      hatBandColor: '#f59e0b',
      glasses: false,
      mustache: false,
      outfitStyle: 'casual_jacket',
      hairStyle: 'bald',
    },
    voiceName: 'Puck',
    rigVersion: 'v2',
    bgmTrackId: 'none',
    bgmVolume: 0.25,
    sfxVolume: 0.72,
    durationSec: finalDur,
    audioSource: { kind: 'blob', blob: silentAudio },
    scenes,
    wordTimings: [],
    directorOverrides: overrides,
    appPreferences: { ...DEFAULT_APP_PREFERENCES },
  };
}
