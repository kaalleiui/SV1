import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  LayoutGrid,
  Layers,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Subtitles,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DirectorPanel } from './components/DirectorPanel';
import { ExportMp4Modal } from './components/ExportMp4Modal';
import { ShortStage, TelemetrySnapshot } from './components/ShortStage';
import type {
  ClippingIssue,
  ColliderCoverageSummary,
  QaInspectOverlayPayload,
} from './three/clippingDebugger';
import type { EpisodeQaReport, QaCheckIssue } from './three/sceneQaAuditor';
import type { LookdevConfig, QaPacingProfileId } from './story/cinemaGrammar';
import { sanitizeLookdevConfig } from './story/cinemaGrammar';
import { GalleryView } from './components/GalleryView';
import { AssetsLibraryView } from './components/AssetsLibraryView';
import { StickmanLabView } from './components/StickmanLabView';
import { NewShortModal, NewShortPrefill } from './components/NewShortModal';
import { WaveformTimeline } from './components/WaveformTimeline';
import {
  CameraSceneOverride,
  CharacterAnimOverride,
  createEmptyOverrides,
  CustomBlockItem,
  CustomBlockKind,
  DEFAULT_APP_PREFERENCES,
  EditableObjectId,
  getCameraOverride,
  LightingSceneOverride,
  ObjectTransformOverride,
  parseSettingsBundleJson,
  removeAndShiftPropOverrides,
  sanitizeStickmanStyleConfig,
  sanitizeSubtitlePreferences,
  saveAppPreferences,
  saveDirectorOverrides,
  saveSettingsCheckpoint,
  StickmanStyleConfig,
  SubtitlePreferences,
} from './story/directorStore';
import { saveProject } from './story/projectStore';
import {
  AssetCatalogEntry,
  BgmPresetId,
  PropAssetId,
  SfxPresetId,
  ShortProject,
} from './story/studioTypes';
import { findBeatBinary } from './three/timingLookup';
import { useDirectorHistory } from './hooks/useDirectorHistory';
import { usePlaybackClock } from './hooks/usePlaybackClock';
import { useProjectLibrary } from './hooks/useProjectLibrary';

type StudioView = 'gallery' | 'assets' | 'stickman_lab' | 'editor';

function formatTime(sec: number, maxSec: number): string {
  const clamped = Math.max(0, Math.min(maxSec, sec));
  return `${clamped.toFixed(1)}s`;
}

export default function App() {
  const [view, setView] = useState<StudioView>('gallery');
  const [newShortOpen, setNewShortOpen] = useState<boolean>(false);
  const [newShortPrefill, setNewShortPrefill] = useState<NewShortPrefill | null>(null);

  // Editor Preferences & Inspector UI State
  const [showSubtitles, setShowSubtitles] = useState<boolean>(
    DEFAULT_APP_PREFERENCES.showSubtitles,
  );
  const [bloomEnabled, setBloomEnabled] = useState<boolean>(
    DEFAULT_APP_PREFERENCES.bloomEnabled,
  );
  const [bloomStrength, setBloomStrength] = useState<number>(
    DEFAULT_APP_PREFERENCES.bloomStrength,
  );
  const [showSafeGuides, setShowSafeGuides] = useState<boolean>(
    DEFAULT_APP_PREFERENCES.showSafeGuides,
  );
  const [subtitlePrefs, setSubtitlePrefs] = useState<SubtitlePreferences>(() =>
    sanitizeSubtitlePreferences(DEFAULT_APP_PREFERENCES.subtitleStyle),
  );
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);
  const [directorMode, setDirectorMode] = useState<boolean>(false);
  const [selectedObjectId, setSelectedObjectId] = useState<EditableObjectId | null>('scientist');
  const [editableCatalog, setEditableCatalog] = useState<{ id: string; label: string }[]>([]);
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [freeOrbit, setFreeOrbit] = useState<boolean>(false);
  const [showClippingDebug, setShowClippingDebug] = useState<boolean>(false);
  const [showMotionOverlay, setShowMotionOverlay] = useState<boolean>(false);
  const [clippingIssues, setClippingIssues] = useState<ClippingIssue[]>([]);
  const [colliderCoverage, setColliderCoverage] = useState<ColliderCoverageSummary | null>(null);
  const [inspectedQaPayload, setInspectedQaPayload] = useState<QaInspectOverlayPayload | null>(null);
  const [orbitFocusPoint, setOrbitFocusPoint] = useState<[number, number, number] | null>(null);
  const [animaticMode, setAnimaticMode] = useState<boolean>(false);
  const [isSoftwareGl, setIsSoftwareGl] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [justSavedHeader, setJustSavedHeader] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const captureCameraRef = useRef<
    (() => { pos: [number, number, number]; target: [number, number, number] } | null) | null
  >(null);
  const runQaSweepRef = useRef<
    | ((
        pacingProfileId: QaPacingProfileId,
        signal: AbortSignal,
        onProgress: (currentBeat: number, totalBeats: number, beatTitle: string) => void,
      ) => Promise<EpisodeQaReport>)
    | null
  >(null);

  const {
    directorOverrides,
    canUndo,
    canRedo,
    commitOverrides,
    replaceOverrides,
    undo,
    redo,
  } = useDirectorHistory(createEmptyOverrides(), view === 'editor');

  const applyProjectPreferencesToUi = useCallback(
    (proj: ShortProject) => {
      replaceOverrides(proj.directorOverrides);
      setShowSubtitles(proj.appPreferences.showSubtitles);
      setBloomEnabled(proj.appPreferences.bloomEnabled);
      setBloomStrength(proj.appPreferences.bloomStrength);
      setShowSafeGuides(proj.appPreferences.showSafeGuides);
      setSubtitlePrefs(sanitizeSubtitlePreferences(proj.appPreferences.subtitleStyle));
      setLastSavedAt(proj.updatedAt);
    },
    [replaceOverrides],
  );

  const library = useProjectLibrary(applyProjectPreferencesToUi);
  const {
    projects,
    setProjects,
    activeProjectId,
    setActiveProjectId,
    activeProject,
    resolvedAudioUrl,
    importError,
    updateActiveProject,
    handleAdjustSceneBoundary,
    handleCaptureThumbnail,
    handleDuplicateProject,
    handleDeleteProject,
    handleResetBuiltinProject,
    handleExportProjectJson,
    handleImportProjectFile,
    addCreatedProject,
  } = library;

  const playback = usePlaybackClock(activeProject, view === 'editor');
  const {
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
  } = playback;

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(() => ({
    sceneId: activeProject.scenes[0]?.id ?? 1,
    sceneTitle: activeProject.scenes[0]?.title ?? '',
    mathFormula: activeProject.scenes[0]?.mathFormula ?? '',
    eqReadout: 'P(0.35, 2.35, 5.40) · FOV 44.0° · Roll +0.0°',
    lightingLabel: activeProject.scenes[0]?.lightingLabel ?? '',
  }));

  // Debounced persist of active editor overrides & preferences to IndexedDB (metadata-only when blob unchanged)
  useEffect(() => {
    if (view !== 'editor' || !activeProject) return;
    const prefs = {
      showSubtitles,
      bloomEnabled,
      bloomStrength,
      showSafeGuides,
      subtitleStyle: subtitlePrefs,
    };
    if (activeProject.id === 'penicillin-1928') {
      saveDirectorOverrides(directorOverrides);
      saveAppPreferences(prefs);
    }

    const timer = window.setTimeout(() => {
      const updatedProj: ShortProject = {
        ...activeProject,
        directorOverrides,
        appPreferences: prefs,
      };
      void saveProject(updatedProj).then((saved) => {
        setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
      });
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    directorOverrides,
    showSubtitles,
    bloomEnabled,
    bloomStrength,
    showSafeGuides,
    subtitlePrefs,
    view,
  ]);

  const openProjectInEditor = useCallback(
    (proj: ShortProject, autoplay = true, mutedOverride?: boolean) => {
      setActiveProjectId(proj.id);
      applyProjectPreferencesToUi(proj);
      setDirectorMode(false);
      setShowBreakdown(false);
      setFreeOrbit(false);
      setShowClippingDebug(false);
      setClippingIssues([]);
      setAnimaticMode(false);
      setSelectedObjectId('scientist');
      setView('editor');
      resetClock(autoplay, mutedOverride);
    },
    [applyProjectPreferencesToUi, resetClock, setActiveProjectId],
  );

  const handleBackToGallery = useCallback(() => {
    setIsPlaying(false);
    void syncAudioToTime(currentTimeRef.current, false, true);
    setView('gallery');
  }, [currentTimeRef, setIsPlaying, syncAudioToTime]);

  const handleOpenStickmanLab = useCallback(() => {
    setIsPlaying(false);
    void syncAudioToTime(currentTimeRef.current, false, true);
    setView('stickman_lab');
  }, [currentTimeRef, setIsPlaying, syncAudioToTime]);

  const handleUpdateStickmanStyle = useCallback(
    (nextStyle: StickmanStyleConfig) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          stickmanStyle: sanitizeStickmanStyleConfig(nextStyle),
        }),
        'stickmanStyle',
      );
    },
    [commitOverrides],
  );

  const handleApplyStyleFromLab = useCallback(
    (nextStyle: StickmanStyleConfig) => {
      const cleanStyle = sanitizeStickmanStyleConfig(nextStyle);
      const nextOverrides = {
        ...activeProject.directorOverrides,
        ...directorOverrides,
        stickmanStyle: cleanStyle,
      };
      replaceOverrides(nextOverrides);
      const updatedProj: ShortProject = {
        ...activeProject,
        directorOverrides: nextOverrides,
      };
      void saveProject(updatedProj).then((saved) => {
        setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
      });
      setDirectorMode(true);
      setShowBreakdown(false);
      setView('editor');
    },
    [activeProject, directorOverrides, replaceOverrides, setProjects],
  );

  const handleStageTap = useCallback(() => {
    if (directorMode) return;
    if (isMuted) {
      setIsMuted(false);
      setIsPlaying(true);
      void syncAudioToTime(currentTimeRef.current, true, false);
    } else {
      handleTogglePlay();
    }
  }, [
    currentTimeRef,
    directorMode,
    handleTogglePlay,
    isMuted,
    setIsMuted,
    setIsPlaying,
    syncAudioToTime,
  ]);

  const handleToggleDirectorMode = useCallback(() => {
    setDirectorMode((prev) => {
      const next = !prev;
      if (next) {
        setShowBreakdown(false);
        pausePlayback();
      } else {
        setFreeOrbit(false);
        setShowClippingDebug(false);
        setClippingIssues([]);
        setAnimaticMode(false);
      }
      return next;
    });
  }, [pausePlayback]);

  const handleToggleBreakdown = useCallback(() => {
    setShowBreakdown((prev) => {
      const next = !prev;
      if (next) {
        setDirectorMode(false);
        setFreeOrbit(false);
        setShowClippingDebug(false);
        setClippingIssues([]);
      }
      return next;
    });
  }, []);

  const handleUpdateObjectOverride = useCallback(
    (sceneId: number, objId: EditableObjectId, next: ObjectTransformOverride) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          objects: {
            ...prev.objects,
            [sceneId]: {
              ...(prev.objects[sceneId] ?? {}),
              [objId]: next,
            },
          },
        }),
        `obj:${sceneId}:${objId}`,
      );
    },
    [commitOverrides],
  );

  const handleApplyObjectToAllScenes = useCallback(
    (objId: EditableObjectId, next: ObjectTransformOverride) => {
      commitOverrides((prev) => {
        const nextObjects = { ...prev.objects };
        for (const sc of activeProject.scenes) {
          nextObjects[sc.id] = {
            ...(nextObjects[sc.id] ?? {}),
            [objId]: next,
          };
        }
        return {
          ...prev,
          objects: nextObjects,
        };
      });
    },
    [activeProject.scenes, commitOverrides],
  );

  const handleUpdateCameraOverride = useCallback(
    (sceneId: number, next: CameraSceneOverride) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          cameras: {
            ...prev.cameras,
            [sceneId]: next,
          },
        }),
        `cam:${sceneId}`,
      );
    },
    [commitOverrides],
  );

  const handleUpdateLightingOverride = useCallback(
    (sceneId: number, next: LightingSceneOverride) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          lights: {
            ...prev.lights,
            [sceneId]: next,
          },
        }),
        `light:${sceneId}`,
      );
    },
    [commitOverrides],
  );

  const handleApplyLightingToAllScenes = useCallback(
    (next: LightingSceneOverride) => {
      commitOverrides((prev) => {
        const nextLights = { ...prev.lights };
        for (const sc of activeProject.scenes) {
          nextLights[sc.id] = next;
        }
        return {
          ...prev,
          lights: nextLights,
        };
      });
    },
    [activeProject.scenes, commitOverrides],
  );

  const handleCaptureCameraKeyframe = useCallback(
    (sceneId: number, slot: 'start' | 'end') => {
      const snap = captureCameraRef.current?.();
      if (!snap) return;
      commitOverrides((prev) => {
        const cur = getCameraOverride(prev, sceneId);
        const next: CameraSceneOverride = {
          ...cur,
          keyframeMode: 'absolute',
          ...(slot === 'start'
            ? { absStartPos: snap.pos, absStartTarget: snap.target }
            : { absEndPos: snap.pos, absEndTarget: snap.target }),
        };
        return {
          ...prev,
          cameras: {
            ...prev.cameras,
            [sceneId]: next,
          },
        };
      });
    },
    [commitOverrides],
  );

  const handleUpdateCharacterOverride = useCallback(
    (sceneId: number, objId: EditableObjectId, next: CharacterAnimOverride) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          characters: {
            ...(prev.characters ?? {}),
            [sceneId]: {
              ...(prev.characters?.[sceneId] ?? {}),
              [objId]: next,
            },
          },
        }),
        `char:${sceneId}:${objId}`,
      );
    },
    [commitOverrides],
  );

  const handleApplyCharacterToAllScenes = useCallback(
    (objId: EditableObjectId, next: CharacterAnimOverride) => {
      commitOverrides((prev) => {
        const nextCharacters = { ...(prev.characters ?? {}) };
        for (const sc of activeProject.scenes) {
          nextCharacters[sc.id] = {
            ...(nextCharacters[sc.id] ?? {}),
            [objId]: next,
          };
        }
        return {
          ...prev,
          characters: nextCharacters,
        };
      });
    },
    [activeProject.scenes, commitOverrides],
  );

  const handleAddCustomBlock = useCallback(
    (kind: CustomBlockKind, sceneId: number) => {
      const defaults: Record<
        CustomBlockKind,
        { name: string; size: [number, number, number]; color: string; accent: string }
      > = {
        building: { name: 'Building', size: [2.2, 4.6, 2.2], color: '#64748b', accent: '#fde047' },
        wall: { name: 'Wall', size: [3.2, 2.6, 0.35], color: '#cbd5e1', accent: '#475569' },
        pillar: { name: 'Pillar', size: [0.65, 3.0, 0.65], color: '#e2e8f0', accent: '#94a3b8' },
        platform: { name: 'Platform', size: [3.0, 0.45, 2.4], color: '#475569', accent: '#38bdf8' },
        box: { name: 'Crate', size: [1.1, 1.1, 1.1], color: '#d97706', accent: '#78350f' },
        sphere: { name: 'Orb', size: [1.2, 1.2, 1.2], color: '#38bdf8', accent: '#f472b6' },
        tree: { name: 'Tree', size: [1.5, 3.0, 1.5], color: '#22c55e', accent: '#78350f' },
        desk: { name: 'Desk', size: [1.4, 0.8, 0.8], color: '#b45309', accent: '#334155' },
        stickman: { name: 'Extra Stickman', size: [0.75, 1.62, 0.75], color: '#38bdf8', accent: '#334155' },
      };
      const cfg = defaults[kind];
      const newId = `custom_${Date.now().toString(36).slice(-4)}_${Math.floor(Math.random() * 90 + 10)}`;
      commitOverrides((prev) => {
        const list = prev.customBlocks ?? [];
        const offset = (list.length % 5) * 0.55 - 1.1;
        const item: CustomBlockItem = {
          id: newId,
          name: `${cfg.name} ${list.length + 1}`,
          kind,
          position: [Number(offset.toFixed(2)), 0, -1.6],
          rotY: 0,
          size: [...cfg.size],
          color: cfg.color,
          accentColor: cfg.accent,
          sceneScope: sceneId,
          stickmanAnim: kind === 'stickman' ? 'dance_ragdoll' : undefined,
        };
        return {
          ...prev,
          customBlocks: [...list, item],
        };
      });
      setSelectedObjectId(newId);
    },
    [commitOverrides],
  );

  const handleUpdateCustomBlock = useCallback(
    (id: string, next: CustomBlockItem) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          customBlocks: (prev.customBlocks ?? []).map((b) => (b.id === id ? next : b)),
        }),
        `block:${id}`,
      );
    },
    [commitOverrides],
  );

  const handleDeleteCustomBlock = useCallback(
    (id: string) => {
      commitOverrides((prev) => ({
        ...prev,
        customBlocks: (prev.customBlocks ?? []).filter((b) => b.id !== id),
      }));
      setSelectedObjectId((sel) => (sel === id ? null : sel));
    },
    [commitOverrides],
  );

  const handleDuplicateCustomBlock = useCallback(
    (id: string) => {
      const newId = `custom_${Date.now().toString(36).slice(-4)}_${Math.floor(Math.random() * 90 + 10)}`;
      commitOverrides((prev) => {
        const list = prev.customBlocks ?? [];
        const src = list.find((b) => b.id === id);
        if (!src) return prev;
        const copy: CustomBlockItem = {
          ...src,
          id: newId,
          name: `${src.name} Copy`,
          position: [
            Number((src.position[0] + 0.8).toFixed(2)),
            src.position[1],
            src.position[2],
          ],
          size: [...src.size],
        };
        return {
          ...prev,
          customBlocks: [...list, copy],
        };
      });
      setSelectedObjectId(newId);
    },
    [commitOverrides],
  );

  const handleResetScene = useCallback(
    (sceneId: number) => {
      commitOverrides((prev) => {
        const nextObjects = { ...prev.objects };
        const nextCameras = { ...prev.cameras };
        const nextLights = { ...prev.lights };
        const nextChars = { ...(prev.characters ?? {}) };
        delete nextObjects[sceneId];
        delete nextCameras[sceneId];
        delete nextLights[sceneId];
        delete nextChars[sceneId];
        return {
          ...prev,
          objects: nextObjects,
          cameras: nextCameras,
          lights: nextLights,
          characters: nextChars,
        };
      });
    },
    [commitOverrides],
  );

  const handleResetAll = useCallback(() => {
    commitOverrides(createEmptyOverrides());
  }, [commitOverrides]);

  const handleUpdateLookdev = useCallback(
    (next: LookdevConfig) => {
      commitOverrides(
        (prev) => ({
          ...prev,
          lookdev: sanitizeLookdevConfig(next),
        }),
        'lookdev',
      );
    },
    [commitOverrides],
  );

  const handleToggleQaIgnorePair = useCallback(
    (pairId: string) => {
      commitOverrides((prev) => {
        const cur = prev.qaIgnoredPairs ?? [];
        const next = cur.includes(pairId)
          ? cur.filter((id) => id !== pairId)
          : [...cur, pairId];
        return { ...prev, qaIgnoredPairs: next };
      });
    },
    [commitOverrides],
  );

  const handleChangeQaPacingProfile = useCallback(
    (profileId: QaPacingProfileId) => {
      commitOverrides((prev) => ({
        ...prev,
        qaPacingProfile: profileId,
      }));
    },
    [commitOverrides],
  );

  const handleRunQaSweep = useCallback(
    async (
      pacingProfileId: QaPacingProfileId,
      signal: AbortSignal,
      onProgress: (currentBeat: number, totalBeats: number, beatTitle: string) => void,
    ): Promise<EpisodeQaReport> => {
      pausePlayback();
      const runner = runQaSweepRef.current;
      if (!runner) {
        throw new Error('3D viewport stage is not ready yet.');
      }
      return runner(pacingProfileId, signal, onProgress);
    },
    [pausePlayback],
  );

  const handleInspectQaIssue = useCallback(
    (issue: QaCheckIssue, opts?: { orbitAtFocus?: boolean }) => {
      pausePlayback();
      setDirectorMode(true);
      setInspectedQaPayload(issue.inspectPayload ?? null);
      if (issue.editableId) {
        setSelectedObjectId(issue.editableId as EditableObjectId);
      }
      if (opts?.orbitAtFocus && issue.inspectPayload?.focusPoint) {
        setFreeOrbit(true);
        setOrbitFocusPoint([...issue.inspectPayload.focusPoint]);
      }
    },
    [pausePlayback],
  );

  const handleClearQaInspect = useCallback(() => {
    setInspectedQaPayload(null);
    setOrbitFocusPoint(null);
  }, []);

  const handleCreateBlueprintProject = useCallback(
    (project: ShortProject) => {
      void saveProject(project).then((saved) => {
        addCreatedProject(saved);
        openProjectInEditor(saved, false);
        setDirectorMode(true);
      });
    },
    [addCreatedProject, openProjectInEditor],
  );

  const handleChangeBgmTrack = useCallback(
    (bgmTrackId: BgmPresetId) => {
      updateActiveProject((p) => ({ ...p, bgmTrackId }));
    },
    [updateActiveProject],
  );

  const handleChangeBgmVolume = useCallback(
    (bgmVolume: number) => {
      updateActiveProject((p) => ({ ...p, bgmVolume }));
    },
    [updateActiveProject],
  );

  const handleChangeSfxVolume = useCallback(
    (sfxVolume: number) => {
      updateActiveProject((p) => ({ ...p, sfxVolume }));
    },
    [updateActiveProject],
  );

  const handleChangeSceneSfx = useCallback(
    (sceneId: number, sfxId: SfxPresetId) => {
      updateActiveProject((p) => ({
        ...p,
        scenes: p.scenes.map((sc) => (sc.id === sceneId ? { ...sc, sfxId } : sc)),
      }));
    },
    [updateActiveProject],
  );

  const handleChangeSceneImpactSfx = useCallback(
    (sceneId: number, impactSfxId: SfxPresetId) => {
      updateActiveProject((p) => ({
        ...p,
        scenes: p.scenes.map((sc) => (sc.id === sceneId ? { ...sc, impactSfxId } : sc)),
      }));
    },
    [updateActiveProject],
  );

  const handlePreviewSfx = useCallback(
    (sfxId: SfxPresetId) => {
      sfxRef.current?.triggerSfx(sfxId, activeProject.sfxVolume ?? 0.78);
    },
    [activeProject.sfxVolume, sfxRef],
  );

  const handleChangeRigVersion = useCallback(
    (rigVersion: 'v1' | 'v2') => {
      updateActiveProject((p) => ({ ...p, rigVersion }));
    },
    [updateActiveProject],
  );

  const handleAddPropAsset = useCallback(
    (propId: PropAssetId) => {
      const nextIdx = activeProject.propIds.length + 1;
      updateActiveProject((p) => ({
        ...p,
        propIds: [...p.propIds, propId],
      }));
      setSelectedObjectId(`prop_${nextIdx}`);
    },
    [activeProject.propIds.length, updateActiveProject],
  );

  const handleRemovePropAsset = useCallback(
    (objectId: EditableObjectId) => {
      if (!objectId.startsWith('prop_')) return;
      const idx = Number(objectId.slice(5));
      if (!Number.isInteger(idx) || idx < 1) return;

      const shiftedOverrides = removeAndShiftPropOverrides(directorOverrides, idx);
      commitOverrides(shiftedOverrides);

      updateActiveProject((p) => ({
        ...p,
        propIds: p.propIds.filter((_, i) => i !== idx - 1),
        directorOverrides: shiftedOverrides,
      }));
      setSelectedObjectId((prevSel) => {
        if (!prevSel) return null;
        if (prevSel === objectId) return null;
        if (prevSel.startsWith('prop_')) {
          const selIdx = Number(prevSel.slice(5));
          if (Number.isInteger(selIdx) && selIdx > idx) {
            return `prop_${selIdx - 1}`;
          }
        }
        return prevSel;
      });
    },
    [commitOverrides, directorOverrides, updateActiveProject],
  );

  const handleSaveSettings = useCallback(async () => {
    const prefs = {
      showSubtitles,
      bloomEnabled,
      bloomStrength,
      showSafeGuides,
      subtitleStyle: subtitlePrefs,
    };
    if (activeProject.id === 'penicillin-1928') {
      saveSettingsCheckpoint(directorOverrides, prefs);
    }
    const saved = await saveProject({
      ...activeProject,
      directorOverrides,
      appPreferences: prefs,
    });
    setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    setLastSavedAt(saved.updatedAt);
    setJustSavedHeader(true);
    window.setTimeout(() => setJustSavedHeader(false), 1800);
  }, [
    activeProject,
    bloomEnabled,
    bloomStrength,
    directorOverrides,
    setProjects,
    showSafeGuides,
    showSubtitles,
    subtitlePrefs,
  ]);

  const handleRestoreCheckpoint = useCallback(async () => {
    const savedProj = projects.find((p) => p.id === activeProject.id);
    if (!savedProj) return;
    applyProjectPreferencesToUi(savedProj);
  }, [activeProject.id, applyProjectPreferencesToUi, projects]);

  const handleExportSettingsFile = useCallback(() => {
    const bundle = {
      version: 1,
      savedAt: new Date().toISOString(),
      overrides: directorOverrides,
      preferences: {
        showSubtitles,
        bloomEnabled,
        bloomStrength,
        showSafeGuides,
        subtitleStyle: subtitlePrefs,
      },
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.id}-settings.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [
    activeProject.id,
    bloomEnabled,
    bloomStrength,
    directorOverrides,
    showSafeGuides,
    showSubtitles,
    subtitlePrefs,
  ]);

  const handleImportSettingsFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseSettingsBundleJson(text);
        if (!parsed) return;
        commitOverrides(parsed.overrides);
        setShowSubtitles(parsed.preferences.showSubtitles);
        setBloomEnabled(parsed.preferences.bloomEnabled);
        setBloomStrength(parsed.preferences.bloomStrength);
        setShowSafeGuides(parsed.preferences.showSafeGuides);
        setSubtitlePrefs(sanitizeSubtitlePreferences(parsed.preferences.subtitleStyle));
      } catch {
        // Ignore malformed preset file
      }
    },
    [commitOverrides],
  );

  const handleOpenExportMp4 = useCallback(() => {
    pausePlayback();
    setExportModalOpen(true);
  }, [pausePlayback]);

  const handleResetBuiltinAndSync = useCallback(async () => {
    const fresh = await handleResetBuiltinProject();
    if (activeProjectId === fresh.id) {
      applyProjectPreferencesToUi(fresh);
    }
  }, [activeProjectId, applyProjectPreferencesToUi, handleResetBuiltinProject]);

  const handleProjectCreated = useCallback(
    async (newProj: ShortProject) => {
      const saved = await addCreatedProject(newProj);
      setNewShortOpen(false);
      setNewShortPrefill(null);
      setIsMuted(false);
      openProjectInEditor(saved, true, false);
    },
    [addCreatedProject, openProjectInEditor, setIsMuted],
  );

  const handleUseAsset = useCallback((asset: AssetCatalogEntry) => {
    const prefill: NewShortPrefill = {};
    if (asset.stageThemeId) prefill.stageTheme = asset.stageThemeId;
    if (asset.propId) prefill.propIds = [asset.propId];
    if (asset.characterPreset) prefill.characterPresetId = asset.characterPreset.id;
    if (asset.cameraPresetId) prefill.cameraPreset = asset.cameraPresetId;
    if (asset.animationSet) {
      prefill.stageTheme = 'gym';
      prefill.characterPresetId = asset.animationSet.characterPresetId;
      prefill.propIds = ['treadmill', 'weight_bench', 'dumbbell_rack'];
    }
    if (asset.audioAsset) {
      if (asset.audioAsset.bgmId) prefill.bgmTrackId = asset.audioAsset.bgmId;
      if (asset.audioAsset.sfxId) {
        prefill.sfxId = asset.audioAsset.sfxId;
        prefill.bgmTrackId = 'bgm_dark_tension';
      }
    }
    setNewShortPrefill(prefill);
    setNewShortOpen(true);
  }, []);

  const currentScene = findBeatBinary(activeProject.scenes, currentTimeUi);

  const liveEditorProject = useMemo<ShortProject>(
    () => ({
      ...activeProject,
      directorOverrides,
      appPreferences: {
        showSubtitles,
        bloomEnabled,
        bloomStrength,
        showSafeGuides,
        subtitleStyle: subtitlePrefs,
      },
    }),
    [
      activeProject,
      directorOverrides,
      showSubtitles,
      bloomEnabled,
      bloomStrength,
      showSafeGuides,
      subtitlePrefs,
    ],
  );

  const sceneDurationSec = Math.max(0.05, currentScene.end - currentScene.start);
  const currentSceneU = Math.max(
    0,
    Math.min(1, (currentTimeUi - currentScene.start) / sceneDurationSec),
  );

  const directorPanelProps = {
    projectId: activeProject.id,
    colliderCoverage,
    sceneId: currentScene.id,
    sceneTitle: currentScene.title,
    sceneU: currentSceneU,
    sceneStartSec: currentScene.start,
    sceneDurationSec,
    sceneCount: activeProject.scenes.length,
    objectEntries: editableCatalog,
    overrides: directorOverrides,
    selectedObjectId,
    gizmoMode,
    freeOrbit,
    showSafeGuides,
    showClippingDebug,
    showMotionOverlay,
    clippingIssues,
    onSelectObject: setSelectedObjectId,
    onChangeGizmoMode: setGizmoMode,
    onToggleFreeOrbit: () => setFreeOrbit((v) => !v),
    onToggleSafeGuides: () => setShowSafeGuides((v) => !v),
    onToggleClippingDebug: () => setShowClippingDebug((v) => !v),
    onToggleMotionOverlay: () => setShowMotionOverlay((v) => !v),
    onUpdateObjectOverride: handleUpdateObjectOverride,
    onApplyObjectToAllScenes: handleApplyObjectToAllScenes,
    onUpdateCameraOverride: handleUpdateCameraOverride,
    onCaptureCameraKeyframe: handleCaptureCameraKeyframe,
    onUpdateCharacterOverride: handleUpdateCharacterOverride,
    onApplyCharacterToAllScenes: handleApplyCharacterToAllScenes,
    onAddCustomBlock: handleAddCustomBlock,
    onUpdateCustomBlock: handleUpdateCustomBlock,
    onDeleteCustomBlock: handleDeleteCustomBlock,
    onDuplicateCustomBlock: handleDuplicateCustomBlock,
    onUpdateLightingOverride: handleUpdateLightingOverride,
    onApplyLightingToAllScenes: handleApplyLightingToAllScenes,
    onSaveSettings: handleSaveSettings,
    onRestoreCheckpoint: handleRestoreCheckpoint,
    hasSavedCheckpoint: Boolean(lastSavedAt),
    lastSavedAt,
    onExportSettingsFile: handleExportSettingsFile,
    onImportSettingsFile: handleImportSettingsFile,
    bloomEnabled,
    bloomStrength,
    onToggleBloom: () => setBloomEnabled((v) => !v),
    onChangeBloomStrength: setBloomStrength,
    bgmTrackId: activeProject.bgmTrackId ?? 'none',
    bgmVolume: activeProject.bgmVolume ?? 0.28,
    sfxVolume: activeProject.sfxVolume ?? 0.78,
    sceneSfxId: currentScene.sfxId ?? 'none',
    sceneImpactSfxId: currentScene.impactSfxId ?? 'none',
    hasSceneImpact: currentScene.impactAt !== undefined,
    onChangeBgmTrack: handleChangeBgmTrack,
    onChangeBgmVolume: handleChangeBgmVolume,
    onChangeSfxVolume: handleChangeSfxVolume,
    onChangeSceneSfx: handleChangeSceneSfx,
    onChangeSceneImpactSfx: handleChangeSceneImpactSfx,
    onPreviewSfx: handlePreviewSfx,
    showSubtitles,
    onToggleSubtitles: () => setShowSubtitles((v) => !v),
    subtitlePrefs,
    onUpdateSubtitlePrefs: setSubtitlePrefs,
    rigVersion: activeProject.rigVersion ?? 'v2',
    onChangeRigVersion: handleChangeRigVersion,
    onAddPropAsset: handleAddPropAsset,
    onRemovePropAsset: handleRemovePropAsset,
    onUpdateStickmanStyle: handleUpdateStickmanStyle,
    onOpenStickmanLab: handleOpenStickmanLab,
    animaticMode,
    isSoftwareGl,
    onToggleAnimaticMode: () => setAnimaticMode((v) => !v),
    onUpdateLookdev: handleUpdateLookdev,
    onToggleQaIgnorePair: handleToggleQaIgnorePair,
    onChangeQaPacingProfile: handleChangeQaPacingProfile,
    onSeekToTime: handleSeek,
    onInspectQaIssue: handleInspectQaIssue,
    onClearQaInspect: handleClearQaInspect,
    onRunQaSweep: handleRunQaSweep,
    onCreateBlueprintProject: handleCreateBlueprintProject,
    onResetScene: handleResetScene,
    onResetAll: handleResetAll,
  };

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#0b0d12] text-zinc-100">
      <audio
        ref={audioRef}
        src={resolvedAudioUrl}
        preload="auto"
        onEnded={handleAudioEnded}
      />

      {/* Clean 3-Zone Top Header */}
      <header className="z-20 flex w-full shrink-0 items-center justify-between gap-4 border-b border-zinc-800/90 bg-[#0d1018] px-5 py-3">
        {/* Zone 1: Brand / Editor Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          {view === 'editor' ? (
            <>
              <button
                type="button"
                onClick={handleBackToGallery}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-600 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Gallery</span>
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold tracking-tight text-white truncate">
                  {activeProject.title}
                </h1>
                <p className="hidden sm:block font-mono-tabular text-[11px] text-zinc-400 truncate">
                  {activeProject.scenes.length} Scenes · {activeProject.durationSec.toFixed(1)}s · {activeProject.language}
                </p>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <h1 className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                Shorts Studio
              </h1>
              <span className="hidden sm:inline text-xs text-zinc-400 whitespace-nowrap">
                9:16 2.5D Cartoon Creator
              </span>
            </div>
          )}
        </div>

        {/* Zone 2: Navigation or Editor Tools */}
        {view !== 'editor' ? (
          <nav className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setView('gallery')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'gallery'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Gallery</span>
            </button>
            <button
              type="button"
              onClick={() => setView('assets')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'assets'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Assets Library</span>
            </button>
            <button
              type="button"
              onClick={handleOpenStickmanLab}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'stickman_lab'
                  ? 'bg-amber-400 text-zinc-950 font-semibold'
                  : 'text-amber-300 hover:bg-zinc-900 hover:text-amber-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Stickman Lab</span>
            </button>
          </nav>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto">
            <div className="flex items-center rounded-lg border border-zinc-800 bg-zinc-900">
              <button
                type="button"
                disabled={!canUndo}
                onClick={undo}
                title="Undo edit (Ctrl/Cmd+Z)"
                aria-label="Undo edit"
                className="flex items-center justify-center rounded-l-lg px-2 py-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-default"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <div className="h-4 w-px bg-zinc-800" />
              <button
                type="button"
                disabled={!canRedo}
                onClick={redo}
                title="Redo edit (Ctrl/Cmd+Shift+Z)"
                aria-label="Redo edit"
                className="flex items-center justify-center rounded-r-lg px-2 py-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-35 cursor-pointer disabled:cursor-default"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleSaveSettings}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {justSavedHeader ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{justSavedHeader ? 'Saved' : 'Save Settings'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleDirectorMode}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directorMode
                  ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Director Mode</span>
            </button>
            <button
              type="button"
              onClick={handleOpenStickmanLab}
              className="flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-400/20 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Stickman Lab</span>
            </button>
            <button
              type="button"
              onClick={handleToggleBreakdown}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showBreakdown
                  ? 'border-zinc-500 bg-zinc-800 text-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Breakdown</span>
            </button>
          </div>
        )}

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {view === 'editor' ? (
            <>
              {isMuted && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="hidden sm:flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Unmute</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenExportMp4}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Export MP4</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNewShortPrefill(null);
                setNewShortOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Short</span>
            </button>
          )}
        </div>
      </header>

      {importError && view === 'gallery' && (
        <div className="mx-auto mt-3 w-full max-w-6xl px-5">
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {importError}
          </div>
        </div>
      )}

      {view === 'gallery' && (
        <main className="min-h-0 flex-1 overflow-hidden">
          <GalleryView
            projects={projects}
            onOpenProject={(p) => openProjectInEditor(p, true)}
            onNewShort={() => {
              setNewShortPrefill(null);
              setNewShortOpen(true);
            }}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onResetBuiltinProject={handleResetBuiltinAndSync}
            onExportProjectJson={handleExportProjectJson}
            onImportProjectFile={(file) =>
              handleImportProjectFile(file, (saved) => openProjectInEditor(saved, false))
            }
          />
        </main>
      )}

      {view === 'assets' && (
        <main className="min-h-0 flex-1 overflow-hidden">
          <AssetsLibraryView onUseAsset={handleUseAsset} />
        </main>
      )}

      {view === 'stickman_lab' && (
        <main className="min-h-0 flex-1 overflow-hidden">
          <StickmanLabView
            activeStyle={sanitizeStickmanStyleConfig(
              directorOverrides.stickmanStyle ?? activeProject.directorOverrides?.stickmanStyle,
            )}
            activeProjectTitle={activeProject.title}
            onApplyStyleToEpisode={handleApplyStyleFromLab}
          />
        </main>
      )}

      {view === 'editor' && (
        <>
          <main className="relative flex min-h-0 w-full flex-1 items-center justify-center gap-6 px-4 pt-3 pb-24">
            <div
              onClick={handleStageTap}
              title={
                directorMode
                  ? 'Click objects to select & drag gizmo, or toggle Free 360° Orbit'
                  : isMuted
                    ? 'Tap to play with voiceover'
                    : 'Tap to play / pause'
              }
              className={`relative h-full max-h-[calc(100vh-172px)] aspect-[9/16] select-none ${
                directorMode ? 'cursor-crosshair' : 'cursor-pointer'
              }`}
            >
              <ShortStage
                project={liveEditorProject}
                currentTimeRef={currentTimeRef}
                isPlaying={isPlaying}
                showSubtitles={activeProject.noOnScreenText ? false : showSubtitles}
                subtitlePrefs={subtitlePrefs}
                bloomEnabled={bloomEnabled}
                bloomStrength={bloomStrength}
                currentTimeUi={currentTimeUi}
                directorMode={directorMode}
                directorOverrides={directorOverrides}
                selectedObjectId={selectedObjectId}
                gizmoMode={gizmoMode}
                freeOrbit={freeOrbit}
                showSafeGuides={showSafeGuides}
                showClippingDebug={showClippingDebug}
                showMotionOverlay={showMotionOverlay}
                inspectedQaPayload={inspectedQaPayload}
                orbitFocusPoint={orbitFocusPoint}
                animaticMode={animaticMode}
                onSoftwareGlChange={setIsSoftwareGl}
                onSelectObject={setSelectedObjectId}
                onUpdateObjectOverride={handleUpdateObjectOverride}
                onChangeGizmoMode={setGizmoMode}
                onTelemetry={setTelemetry}
                onClippingIssues={setClippingIssues}
                onColliderCoverageChange={setColliderCoverage}
                onEditableCatalog={setEditableCatalog}
                onCaptureThumbnail={handleCaptureThumbnail}
                captureCameraRef={captureCameraRef}
                runQaSweepRef={runQaSweepRef}
              />

              {!activeProject.noOnScreenText && (
                <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-medium text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  <span className="truncate">{currentScene.title}</span>
                  <span className="font-mono-tabular shrink-0">
                    {formatTime(currentTimeUi, activeProject.durationSec)}
                  </span>
                </div>
              )}
            </div>

            {showBreakdown && (
              <aside className="hidden md:flex h-full max-h-[calc(100vh-172px)] w-[380px] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151e]">
                <div className="border-b border-zinc-800 px-4 py-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-white">
                      Scene Breakdown &amp; Camera Math
                    </h2>
                    <span className="font-mono-tabular text-xs text-zinc-400">
                      {activeProject.scenes.length} Beats · {activeProject.durationSec.toFixed(1)}s
                    </span>
                  </div>
                  <p className="mt-1 font-mono-tabular text-[11px] text-emerald-400 truncate">
                    {telemetry.eqReadout}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-400 truncate">
                    {telemetry.lightingLabel}
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
                  {activeProject.scenes.map((sc) => {
                    const active = sc.id === currentScene.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => handleSeek(sc.start + 0.02)}
                        className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                          active ? 'bg-zinc-800/85' : 'hover:bg-zinc-900/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              active ? 'text-emerald-400' : 'text-zinc-200'
                            }`}
                          >
                            {sc.title}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-zinc-500 shrink-0">
                            {sc.start.toFixed(1)}s – {sc.end.toFixed(1)}s
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                          {sc.phrase}
                        </p>
                        <div className="mt-1.5 font-mono-tabular text-[10px] text-zinc-400">
                          {sc.cameraMove}
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-[10px] text-cyan-400/90 truncate">
                          {sc.mathFormula}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}

            {directorMode && (
              <div className="hidden md:flex h-full max-h-[calc(100vh-172px)]">
                <DirectorPanel {...directorPanelProps} />
              </div>
            )}
          </main>

          {directorMode && (
            <div className="md:hidden fixed inset-x-3 bottom-24 z-30 h-[52vh] shadow-2xl">
              <DirectorPanel {...directorPanelProps} />
            </div>
          )}

          {showBreakdown && (
            <div className="md:hidden fixed inset-x-3 bottom-24 z-30 max-h-[55vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#12151e] p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-display text-xs font-bold text-white">
                  Scene Breakdown
                </span>
                <button
                  type="button"
                  onClick={() => setShowBreakdown(false)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="space-y-2">
                {activeProject.scenes.map((sc) => {
                  const active = sc.id === currentScene.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        handleSeek(sc.start + 0.02);
                        setShowBreakdown(false);
                      }}
                      className={`w-full rounded-lg p-2.5 text-left ${
                        active ? 'bg-zinc-800' : 'bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex justify-between text-xs font-semibold text-white">
                        <span>{sc.title}</span>
                        <span className="font-mono-tabular text-zinc-400">
                          {sc.start.toFixed(1)}s
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-300">{sc.phrase}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bottom Control Dock */}
          <div className="fixed bottom-3 left-1/2 z-30 w-[min(780px,95vw)] -translate-x-1/2">
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className="flex items-center gap-1 rounded-t-lg border border-b-0 border-zinc-800 bg-[#141822] px-3 py-1 text-[11px] font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    <span>Show Controls</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    <span>Hide Controls</span>
                  </>
                )}
              </button>
            </div>

            {!dockCollapsed && (
              <div className="rounded-xl border border-zinc-800 bg-[#141822]/95 px-3.5 py-2.5 shadow-2xl">
                <div className="mb-2 flex items-center gap-2.5">
                  <span className="font-mono-tabular w-11 text-[11px] text-zinc-400 shrink-0">
                    {formatTime(currentTimeUi, activeProject.durationSec)}
                  </span>
                  <WaveformTimeline
                    projectId={activeProject.id}
                    audioSource={activeProject.audioSource}
                    resolvedAudioUrl={resolvedAudioUrl}
                    durationSec={activeProject.durationSec}
                    currentTime={currentTimeUi}
                    scenes={activeProject.scenes}
                    onSeek={handleSeek}
                    onAdjustBoundary={handleAdjustSceneBoundary}
                  />
                  <span className="font-mono-tabular w-11 text-right text-[11px] text-zinc-400 shrink-0">
                    {formatTime(activeProject.durationSec, activeProject.durationSec)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleRestart}
                      title="Restart from beginning"
                      className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restart</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !isMuted
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {isMuted ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5" />
                          <span>Muted</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5" />
                          <span>Voice On</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSubtitles((v) => !v)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showSubtitles
                          ? 'border-white/50 bg-white/15 text-white'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Subtitles className="h-3.5 w-3.5" />
                      <span>Subtitles: {showSubtitles ? 'ON' : 'OFF'}</span>
                    </button>

                    <div className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900/90 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setBloomEnabled((v) => !v)}
                        className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          bloomEnabled
                            ? 'bg-amber-400/15 text-amber-200'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Bloom: {bloomEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                      {bloomEnabled && (
                        <div className="flex items-center gap-1.5 pl-1 border-l border-zinc-700">
                          <input
                            type="range"
                            min={0}
                            max={1.5}
                            step={0.02}
                            value={bloomStrength}
                            onChange={(e) => setBloomStrength(parseFloat(e.target.value))}
                            aria-label="Bloom strength"
                            title={`Bloom strength: ${bloomStrength.toFixed(2)}`}
                            className="h-1.5 w-16 sm:w-20 cursor-pointer appearance-none rounded-full bg-zinc-800 accent-amber-400"
                          />
                          <span className="font-mono-tabular text-[11px] text-amber-200/90 w-8 text-right">
                            {bloomStrength.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          <ExportMp4Modal
            open={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
            project={liveEditorProject}
            showSubtitles={activeProject.noOnScreenText ? false : showSubtitles}
            bloomEnabled={bloomEnabled}
            bloomStrength={bloomStrength}
            directorOverrides={directorOverrides}
          />
        </>
      )}

      <NewShortModal
        open={newShortOpen}
        prefill={newShortPrefill}
        onClose={() => setNewShortOpen(false)}
        onProjectCreated={handleProjectCreated}
      />
    </div>
  );
}
