import * as THREE from 'three';
import {
  AudioSample,
  AudioSampleSource,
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
import { get2dContext } from '../three/canvasFactory';
import {
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
} from '../story/directorStore';
import { getActiveSubtitleCue } from '../story/subtitleUtils';
import { ShortProject } from '../story/studioTypes';
import { drawCompositeOverlays } from './mp4Compositor';

export interface Mp4WorkerStartMessage {
  type: 'start';
  project: ShortProject;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  directorOverrides: DirectorOverrides;
  audioChannels?: ArrayBuffer[];
  audioSampleRate?: number;
  audioLength?: number;
}

export type Mp4WorkerOutboundMessage =
  | {
      type: 'progress';
      phase: 'rendering' | 'finalizing';
      ratio: number;
      label: string;
    }
  | {
      type: 'done';
      buffer: ArrayBuffer;
      codecLabel: string;
    }
  | {
      type: 'error';
      message: string;
    };

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<Mp4WorkerStartMessage | { type: 'cancel' }>) => void) | null;
  postMessage: (message: Mp4WorkerOutboundMessage, transfer?: Transferable[]) => void;
};

let cancelled = false;

workerScope.onmessage = async (event: MessageEvent<Mp4WorkerStartMessage | { type: 'cancel' }>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    cancelled = true;
    return;
  }
  if (msg.type !== 'start') return;
  cancelled = false;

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
    audioChannels,
    audioSampleRate,
    audioLength,
  } = msg;

  let renderer: THREE.WebGLRenderer | null = null;
  let simulation: StageSimulation | null = null;
  let output: Output | null = null;

  try {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('OffscreenCanvas is unavailable in Web Worker.');
    }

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
        'WebCodecs video encoding is not supported in this browser Worker.',
      );
    }

    const hasAudio = Boolean(audioChannels && audioChannels.length > 0 && audioSampleRate && audioLength);
    const numChannels = audioChannels?.length ?? 0;
    const audioCodec =
      hasAudio && audioSampleRate
        ? await getFirstEncodableAudioCodec(['aac', 'opus'], {
            numberOfChannels: numChannels,
            sampleRate: audioSampleRate,
            quality: QUALITY_HIGH,
          })
        : null;

    const webglCanvas = new OffscreenCanvas(width, height);
    renderer = new THREE.WebGLRenderer({
      canvas: webglCanvas,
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

    simulation = new StageSimulation({
      renderer,
      project,
      width,
      height,
      lowSpec: false,
      enableBloomComposer: true,
      forceFullPostFx: true,
    });

    const compCanvas = new OffscreenCanvas(width, height);
    const compCtx = get2dContext(compCanvas);

    const target = new BufferTarget();
    output = new Output({
      format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
      target,
    });

    const videoSource = new CanvasSource(compCanvas, {
      codec: videoCodec,
      quality: videoQuality,
      keyFrameInterval: 1,
    });
    output.addVideoTrack(videoSource, { frameRate: fps });

    let audioSource: AudioSampleSource | null = null;
    if (hasAudio && audioCodec && audioChannels && audioSampleRate && audioLength) {
      audioSource = new AudioSampleSource({
        codec: audioCodec,
        quality: QUALITY_HIGH,
      });
      output.addAudioTrack(audioSource);
    }

    await output.start();

    const audioTask =
      audioSource && audioChannels && audioSampleRate && audioLength
        ? (async () => {
            const floatChannels = audioChannels.map((buf) => new Float32Array(buf));
            const chunkSize = Math.max(4096, Math.floor(audioSampleRate));
            for (let offset = 0; offset < audioLength; offset += chunkSize) {
              if (cancelled) return;
              const framesInChunk = Math.min(chunkSize, audioLength - offset);
              const planar = new Float32Array(framesInChunk * numChannels);
              for (let ch = 0; ch < numChannels; ch++) {
                planar.set(
                  floatChannels[ch].subarray(offset, offset + framesInChunk),
                  ch * framesInChunk,
                );
              }
              const sample = new AudioSample({
                data: planar,
                format: 'f32-planar',
                numberOfChannels: numChannels,
                sampleRate: audioSampleRate,
                timestamp: offset / audioSampleRate,
              });
              try {
                await audioSource!.add(sample);
              } finally {
                sample.close();
              }
            }
            audioSource?.close();
          })()
        : Promise.resolve();

    const lastBeatId = project.scenes[project.scenes.length - 1]?.id ?? -1;
    const subStyle = project.appPreferences.subtitleStyle ?? DEFAULT_SUBTITLE_PREFERENCES;

    const videoTask = (async () => {
      for (let i = 0; i < totalFrames; i++) {
        if (cancelled) {
          throw new Error('Export cancelled');
        }

        const t = Math.min(totalDuration, i * dt);
        const frameDur = i === totalFrames - 1 ? Math.max(dt, totalDuration - t + dt) : dt;

        const stepRes = simulation!.step({
          project,
          t,
          dt,
          overrides: directorOverrides,
        });

        simulation!.render(
          bloomEnabled,
          bloomStrength,
          stepRes.camEval.scene.id === lastBeatId,
          directorOverrides.lookdev,
          false,
        );

        compCtx.clearRect(0, 0, width, height);
        compCtx.drawImage(webglCanvas, 0, 0, width, height);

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

        if (i % 6 === 0 || i === totalFrames - 1) {
          const ratio = 0.08 + ((i + 1) / totalFrames) * 0.86;
          workerScope.postMessage({
            type: 'progress',
            phase: 'rendering',
            ratio,
            label: `Rendering frame ${i + 1} / ${totalFrames} (${stepRes.baseScene.title})`,
          } satisfies Mp4WorkerOutboundMessage);
        }
      }
      videoSource.close();
    })();

    await Promise.all([audioTask, videoTask]);

    if (cancelled) {
      throw new Error('Export cancelled');
    }

    workerScope.postMessage({
      type: 'progress',
      phase: 'finalizing',
      ratio: 0.96,
      label: 'Finalizing fast-start MP4 container...',
    } satisfies Mp4WorkerOutboundMessage);

    await output.finalize();

    const buffer = target.buffer;
    if (!buffer) {
      throw new Error('MP4 muxer did not produce output bytes.');
    }

    const codecLabel = audioCodec
      ? `${videoCodec.toUpperCase()} + ${audioCodec.toUpperCase()}`
      : videoCodec.toUpperCase();

    workerScope.postMessage(
      {
        type: 'done',
        buffer,
        codecLabel,
      } satisfies Mp4WorkerOutboundMessage,
      [buffer],
    );
  } catch (err) {
    if (output && (output.state === 'started' || output.state === 'pending')) {
      await output.cancel().catch(() => {});
    }
    const message = err instanceof Error ? err.message : 'Worker MP4 export failed.';
    workerScope.postMessage({
      type: 'error',
      message,
    } satisfies Mp4WorkerOutboundMessage);
  } finally {
    simulation?.dispose();
    renderer?.dispose();
  }
};
