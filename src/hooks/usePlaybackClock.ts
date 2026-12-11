import { useCallback, useEffect, useRef, useState } from 'react';
import { ShortProject } from '../story/studioTypes';
import { findBeatBinary, findSpanBinary } from '../three/timingLookup';
import { SfxEngine } from '../audio/sfxStingers';

export function usePlaybackClock(
  activeProject: ShortProject,
  activeInEditor: boolean,
) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sfxRef = useRef<SfxEngine | null>(null);
  const currentTimeRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [currentTimeUi, setCurrentTimeUi] = useState<number>(0);

  const lastUiTimeRef = useRef<number>(-1);
  const lastUiSceneIdRef = useRef<number>(-1);
  const lastUiWordStartRef = useRef<number>(-1);

  useEffect(() => {
    sfxRef.current = new SfxEngine();
    return () => {
      sfxRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!activeInEditor || !isPlaying || isMuted) {
      sfxRef.current?.stopBgm();
    }
  }, [activeInEditor, isPlaying, isMuted]);

  const syncAudioToTime = useCallback(
    async (timeSec: number, shouldPlay: boolean, muted: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.muted = muted;
      if (Math.abs(audio.currentTime - timeSec) > 0.08) {
        audio.currentTime = timeSec;
      }
      if (shouldPlay && !muted) {
        try {
          await audio.play();
        } catch {
          // Browser autoplay policy fallback
        }
      } else {
        audio.pause();
      }
    },
    [],
  );

  // Master 60fps clock loop while inside Studio Editor
  useEffect(() => {
    if (!activeInEditor) return;
    let rafId = 0;
    let lastNow = performance.now();

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      const audio = audioRef.current;
      const totalDuration = activeProject.durationSec;
      let nextTime = currentTimeRef.current;

      if (isPlaying) {
        if (audio && !isMuted && !audio.paused && !audio.ended) {
          nextTime = audio.currentTime;
        } else {
          nextTime += dt;
          if (nextTime >= totalDuration) {
            nextTime = 0;
            sfxRef.current?.reset();
            if (audio && !isMuted) {
              audio.currentTime = 0;
              void audio.play().catch(() => {});
            }
          }
        }
        currentTimeRef.current = nextTime;
        const activeScene = findBeatBinary(activeProject.scenes, nextTime);
        const activeWord = findSpanBinary(activeProject.wordTimings, nextTime);
        const lastSceneId =
          activeProject.scenes[activeProject.scenes.length - 1]?.id ?? -1;
        sfxRef.current?.syncPlayback({
          isPlaying,
          isMuted,
          currentTime: nextTime,
          scene: activeScene,
          bgmTrackId: activeProject.bgmTrackId ?? 'none',
          bgmVolume: activeProject.bgmVolume ?? 0.28,
          sfxVolume: activeProject.sfxVolume ?? 0.78,
          isPenicillin: activeProject.stageTheme === 'penicillin_lab',
          lastSceneId,
        });

        const wordStart = activeWord ? activeWord.start : -1;
        const sceneChanged = activeScene.id !== lastUiSceneIdRef.current;
        const wordChanged = wordStart !== lastUiWordStartRef.current;
        const coarseDue =
          Math.abs(nextTime - lastUiTimeRef.current) >= 0.1 ||
          nextTime < lastUiTimeRef.current;

        if (sceneChanged || wordChanged || coarseDue) {
          lastUiSceneIdRef.current = activeScene.id;
          lastUiWordStartRef.current = wordStart;
          lastUiTimeRef.current = nextTime;
          setCurrentTimeUi(nextTime);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    activeInEditor,
    isPlaying,
    isMuted,
    activeProject.durationSec,
    activeProject.scenes,
    activeProject.wordTimings,
    activeProject.bgmTrackId,
    activeProject.bgmVolume,
    activeProject.sfxVolume,
    activeProject.stageTheme,
  ]);

  const resetClock = useCallback(
    (autoplay: boolean, mutedOverride?: boolean) => {
      currentTimeRef.current = 0;
      setCurrentTimeUi(0);
      lastUiSceneIdRef.current = -1;
      lastUiWordStartRef.current = -1;
      lastUiTimeRef.current = -1;
      sfxRef.current?.reset();
      setIsPlaying(autoplay);
      const effectiveMuted = mutedOverride ?? isMuted;
      window.setTimeout(() => {
        void syncAudioToTime(0, autoplay, effectiveMuted);
      }, 60);
    },
    [isMuted, syncAudioToTime],
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      void syncAudioToTime(currentTimeRef.current, next, isMuted);
      return next;
    });
  }, [isMuted, syncAudioToTime]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      if (!nextMuted && !isPlaying) {
        setIsPlaying(true);
        void syncAudioToTime(currentTimeRef.current, true, false);
      } else {
        void syncAudioToTime(currentTimeRef.current, isPlaying, nextMuted);
      }
      return nextMuted;
    });
  }, [isPlaying, syncAudioToTime]);

  const handleRestart = useCallback(() => {
    currentTimeRef.current = 0;
    setCurrentTimeUi(0);
    sfxRef.current?.reset();
    setIsPlaying(true);
    void syncAudioToTime(0, true, isMuted);
  }, [isMuted, syncAudioToTime]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(
        0,
        Math.min(Math.max(0.05, activeProject.durationSec - 0.05), timeSec),
      );
      currentTimeRef.current = clamped;
      setCurrentTimeUi(clamped);
      sfxRef.current?.reset();
      void syncAudioToTime(clamped, isPlaying, isMuted);
    },
    [activeProject.durationSec, isPlaying, isMuted, syncAudioToTime],
  );

  const pausePlayback = useCallback(() => {
    setIsPlaying(false);
    void syncAudioToTime(currentTimeRef.current, false, isMuted);
  }, [isMuted, syncAudioToTime]);

  const handleAudioEnded = useCallback(() => {
    currentTimeRef.current = 0;
    setCurrentTimeUi(0);
    sfxRef.current?.reset();
    if (audioRef.current && !isMuted && isPlaying && activeInEditor) {
      audioRef.current.currentTime = 0;
      void audioRef.current.play().catch(() => {});
    }
  }, [activeInEditor, isMuted, isPlaying]);

  return {
    audioRef,
    sfxRef,
    currentTimeRef,
    isPlaying,
    isMuted,
    currentTimeUi,
    setIsPlaying,
    setIsMuted,
    syncAudioToTime,
    resetClock,
    handleTogglePlay,
    handleToggleMute,
    handleRestart,
    handleSeek,
    pausePlayback,
    handleAudioEnded,
  };
}
