import * as THREE from 'three';
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  Quality,
} from 'mediabunny';
import { StageSimulation } from '../three/stageSimulation';
import {
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
} from '../story/directorStore';
import { getActiveSubtitleCue } from '../story/subtitleUtils';
import { ShortProject } from '../story/studioTypes';
import { scheduleOfflineAudioTrack } from '../audio/sfxStingers';
import { drawCompositeOverlays } from './mp4Compositor';
import type { Mp4WorkerOutboundMessage, Mp4WorkerStartMessage } from './mp4Worker';

export type ExportResolution = '720p' | '1080p';

export interface ExportMp4Options {
  project: ShortProject;
  resolution: ExportResolution;
  fps?: number;
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  includeAudio: boolean;
  directorOverrides: DirectorOverrides;
  signal?: AbortSignal;
  onProgress?: (progress: {
    phase: 'audio' | 'rendering' | 'finalizing';
    ratio: number;
    label: string;
  }) => void;
}

export interface ExportMp4Result {
  blob: Blob;
  filename: string;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
  codecLabel: string;
}

function slugifyFilename(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'studio-short';
}

async function renderMixedAudioBuffer(project: ShortProject): Promise<AudioBuffer> {
  const durationSec = project.durationSec;
  const sampleRate = 48000;
  const totalSamples = Math.ceil(durationSec * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -9;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.2;
  comp.connect(offline.destination);

  let arrayBuf: ArrayBuffer;
  if (project.audioSource.kind === 'blob') {
    arrayBuf = await project.audioSource.blob.arrayBuffer();
  } else {
    const response = await fetch(project.audioSource.url);
    if (!response.ok) {
      throw new Error(`Failed to load voiceover audio (${response.status})`);
    }
    arrayBuf = await response.arrayBuffer();
  }

  const decoded = await offline.decodeAudioData(arrayBuf);
  const voiceSrc = offline.createBufferSource();
  voiceSrc.buffer = decoded;
  voiceSrc.connect(comp);
  voiceSrc.start(0);

  scheduleOfflineAudioTrack(
    offline,
    project.scenes,
    project.bgmTrackId ?? 'none',
    project.bgmVolume ?? 0.28,
    project.sfxVolume ?? 0.78,
    project.stageTheme === 'penicillin_lab',
    durationSec,
    comp,
  );

  return offline.startRendering();
}

function exportViaWorker(options: {
  project: ShortProject;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  directorOverrides: DirectorOverrides;
  audioBuffer: AudioBuffer | null;
  signal?: AbortSignal;
  onProgress?: ExportMp4Options['onProgress'];
}): Promise<{ blob: Blob; codecLabel: string }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mp4Worker.ts', import.meta.url), {
      type: 'module',
    });

    const cleanup = () => {
      options.signal?.removeEventListener('abort', handleAbort);
      worker.terminate();
    };

    const handleAbort = () => {
      worker.postMessage({ type: 'cancel' });
      cleanup();
      reject(new DOMException('Export cancelled', 'AbortError'));
    };

    if (options.signal?.aborted) {
      cleanup();
      reject(new DOMException('Export cancelled', 'AbortError'));
      return;
    }
    options.signal?.addEventListener('abort', handleAbort, { once: true });

    worker.onmessage = (event: MessageEvent<Mp4WorkerOutboundMessage>) => {
      const msg = event.data;
      if (msg.type === 'progress') {
        options.onProgress?.({
          phase: msg.phase,
          ratio: msg.ratio,
          label: msg.label,
        });
      } else if (msg.type === 'done') {
        cleanup();
        resolve({
          blob: new Blob([msg.buffer], { type: 'video/mp4' }),
          codecLabel: msg.codecLabel,
        });
      } else if (msg.type === 'error') {
        cleanup();
        reject(new Error(msg.message));
      }
    };

    worker.onerror = (err) => {
      cleanup();
      reject(new Error(err.message || 'Worker initialization failed.'));
    };

    // Strip Blob reference before structured clone; pass PCM channel ArrayBuffers instead
    const workerSafeProject: ShortProject = {
      ...options.project,
      audioSource: { kind: 'url', url: '' },
    };

    const transferList: Transferable[] = [];
    let audioChannels: ArrayBuffer[] | undefined;
    let audioSampleRate: number | undefined;
    let audioLength: number | undefined;

    if (options.audioBuffer) {
      audioSampleRate = options.audioBuffer.sampleRate;
      audioLength = options.audioBuffer.length;
      audioChannels = [];
      for (let ch = 0; ch < options.audioBuffer.numberOfChannels; ch++) {
        const copy = new Float32Array(options.audioBuffer.getChannelData(ch));
        audioChannels.push(copy.buffer);
        transferList.push(copy.buffer);
      }
    }

    const payload: Mp4WorkerStartMessage = {
      type: 'start',
      project: workerSafeProject,
      width: options.width,
      height: options.height,
      fps: options.fps,
      bitrate: options.bitrate,
      showSubtitles: options.showSubtitles,
      bloomEnabled: options.bloomEnabled,
      bloomStrength: options.bloomStrength,
      directorOverrides: options.directorOverrides,
      audioChannels,
      audioSampleRate,
      audioLength,
    };

    worker.postMessage(payload, transferList);
  });
}

async function exportOnMainThreadFallback(options: {
  project: ShortProject;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  directorOverrides: DirectorOverrides;
  audioBuffer: AudioBuffer | null;
  signal?: AbortSignal;
  onProgress?: ExportMp4Options['onProgress'];
}): Promise<{ blob: Blob; codecLabel: string }> {
  const {
    project,
    width,
    height,
    fps,
    bitrate,
    showSubtitles,
    bloomEnabled,
    bloomStrength,
    directorOverrides,
    audioBuffer,
    signal,
    onProgress,
  } = options;

  const totalDuration = project.durationSec;
  const dt = 1 / fps;
  const totalFrames = Math.ceil(totalDuration * fps);
  const videoQuality = new Quality({ bitrate });

  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], {
    width,
    height,
    quality: videoQuality,
  });

  if (!videoCodec) {
    throw new Error(
      'WebCodecs video encoding is not supported in this browser. Please use Chrome, Edge, or Safari.',
    );
  }

  const audioCodec = audioBuffer
    ? await getFirstEncodableAudioCodec(['aac', 'opus'], {
        numberOfChannels: 2,
        sampleRate: audioBuffer.sampleRate,
        quality: QUALITY_HIGH,
      })
    : null;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const simulation = new StageSimulation({
    renderer,
    project,
    width,
    height,
    lowSpec: false,
    enableBloomComposer: true,
    forceFullPostFx: true,
  });

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d');
  if (!compCtx) {
    simulation.dispose();
    renderer.dispose();
    throw new Error('Could not initialize 2D composite canvas for export.');
  }

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  const videoSource = new CanvasSource(compCanvas, {
    codec: videoCodec,
    quality: videoQuality,
    keyFrameInterval: 1,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  let audioSource: AudioBufferSource | null = null;
  if (audioBuffer && audioCodec) {
    audioSource = new AudioBufferSource({
      codec: audioCodec,
      quality: QUALITY_HIGH,
    });
    output.addAudioTrack(audioSource);
  }

  const lastBeatId = project.scenes[project.scenes.length - 1]?.id ?? -1;
  const subStyle = project.appPreferences.subtitleStyle ?? DEFAULT_SUBTITLE_PREFERENCES;

  try {
    await output.start();

    const audioTask =
      audioSource && audioBuffer
        ? audioSource.add(audioBuffer).then(() => {
            audioSource?.close();
          })
        : Promise.resolve();

    const videoTask = (async () => {
      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) {
          throw new DOMException('Export cancelled', 'AbortError');
        }

        const t = Math.min(totalDuration, i * dt);
        const frameDur = i === totalFrames - 1 ? Math.max(dt, totalDuration - t + dt) : dt;

        const stepRes = simulation.step({
          project,
          t,
          dt,
          overrides: directorOverrides,
        });

        simulation.render(
          bloomEnabled,
          bloomStrength,
          stepRes.camEval.scene.id === lastBeatId,
          directorOverrides.lookdev,
          false,
        );

        compCtx.clearRect(0, 0, width, height);
        compCtx.drawImage(renderer.domElement, 0, 0, width, height);

        const sinceSceneStart = t - stepRes.baseScene.start;
        const flashOpacity =
          stepRes.baseScene.flashOnEnter && sinceSceneStart >= 0 && sinceSceneStart < 0.2
            ? Math.max(0, 1 - sinceSceneStart / 0.2) * 0.85
            : 0;

        const activeCue = showSubtitles
          ? getActiveSubtitleCue(
              project.scenes,
              project.wordTimings,
              t,
              subStyle.displayMode,
              subStyle.caseMode,
              false,
            )
          : null;

        drawCompositeOverlays(
          compCtx,
          width,
          height,
          t,
          flashOpacity,
          activeCue,
          showSubtitles,
          subStyle,
        );

        await videoSource.add(t, frameDur);

        if (i % 4 === 0 || i === totalFrames - 1) {
          const ratio = 0.08 + ((i + 1) / totalFrames) * 0.86;
          onProgress?.({
            phase: 'rendering',
            ratio,
            label: `Rendering frame ${i + 1} / ${totalFrames} (${stepRes.baseScene.title})`,
          });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      videoSource.close();
    })();

    await Promise.all([audioTask, videoTask]);

    if (signal?.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    onProgress?.({
      phase: 'finalizing',
      ratio: 0.96,
      label: 'Finalizing fast-start MP4 container...',
    });

    await output.finalize();

    const buffer = target.buffer;
    if (!buffer) {
      throw new Error('MP4 muxer did not produce output bytes.');
    }

    const codecLabel = audioCodec
      ? `${videoCodec.toUpperCase()} + ${audioCodec.toUpperCase()}`
      : videoCodec.toUpperCase();

    return {
      blob: new Blob([buffer], { type: 'video/mp4' }),
      codecLabel,
    };
  } catch (err) {
    if (output.state === 'started' || output.state === 'pending') {
      await output.cancel().catch(() => {});
    }
    throw err;
  } finally {
    simulation.dispose();
    renderer.dispose();
  }
}

export async function exportShortAsMp4(options: ExportMp4Options): Promise<ExportMp4Result> {
  const {
    project,
    resolution,
    fps = 30,
    showSubtitles,
    bloomEnabled,
    bloomStrength,
    includeAudio,
    directorOverrides,
    signal,
    onProgress,
  } = options;

  const totalDuration = project.durationSec;
  const width = resolution === '1080p' ? 1080 : 720;
  const height = resolution === '1080p' ? 1920 : 1280;
  const bitrate = resolution === '1080p' ? 8_000_000 : 4_800_000;

  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }
  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  let audioBuffer: AudioBuffer | null = null;
  if (includeAudio) {
    onProgress?.({
      phase: 'audio',
      ratio: 0.04,
      label: 'Mixing voiceover, dramatic BGM & SFX...',
    });
    audioBuffer = await renderMixedAudioBuffer(project);
  }

  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  const commonParams = {
    project,
    width,
    height,
    fps,
    bitrate,
    showSubtitles,
    bloomEnabled,
    bloomStrength,
    directorOverrides,
    audioBuffer,
    signal,
    onProgress,
  };

  let outputData: { blob: Blob; codecLabel: string };
  const canUseWorker =
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

  if (canUseWorker) {
    try {
      outputData = await exportViaWorker(commonParams);
    } catch (workerErr) {
      if (workerErr instanceof DOMException && workerErr.name === 'AbortError') {
        throw workerErr;
      }
      if (signal?.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }
      // Clean fallback to shared StageSimulation on main thread if OffscreenCanvas WebGL2/WebCodecs is unsupported
      onProgress?.({
        phase: 'rendering',
        ratio: 0.07,
        label: 'Switching to compatible main-thread renderer...',
      });
      outputData = await exportOnMainThreadFallback(commonParams);
    }
  } else {
    outputData = await exportOnMainThreadFallback(commonParams);
  }

  return {
    blob: outputData.blob,
    filename: `${slugifyFilename(project.title)}-9x16-${resolution}.mp4`,
    mimeType: 'video/mp4',
    durationSec: totalDuration,
    width,
    height,
    codecLabel: outputData.codecLabel,
  };
}
