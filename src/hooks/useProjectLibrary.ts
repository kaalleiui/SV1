import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteProject,
  duplicateProject,
  initAndListProjects,
  parseImportedProjectBundle,
  resetPenicillinProject,
  saveProject,
  serializeProjectBundle,
} from '../story/projectStore';
import { buildPenicillinBuiltinProject } from '../story/assetCatalog';
import { ShortProject } from '../story/studioTypes';

export function useProjectLibrary(onHydratedInitial?: (project: ShortProject) => void) {
  const [projects, setProjects] = useState<ShortProject[]>(() => [
    buildPenicillinBuiltinProject(),
  ]);
  const [activeProjectId, setActiveProjectId] = useState<string>('penicillin-1928');
  const [importError, setImportError] = useState<string | null>(null);

  const onHydratedRef = useRef(onHydratedInitial);
  onHydratedRef.current = onHydratedInitial;

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId],
  );

  // Audio Object URL management keyed specifically on active audioSource reference
  const audioSource = activeProject?.audioSource;
  const resolvedAudioUrl = useMemo(() => {
    if (!audioSource) return '';
    if (audioSource.kind === 'url') {
      return audioSource.url;
    }
    return URL.createObjectURL(audioSource.blob);
  }, [audioSource]);

  useEffect(() => {
    return () => {
      if (resolvedAudioUrl.startsWith('blob:')) {
        URL.revokeObjectURL(resolvedAudioUrl);
      }
    };
  }, [resolvedAudioUrl]);

  useEffect(() => {
    let mounted = true;
    initAndListProjects()
      .then((list) => {
        if (!mounted || list.length === 0) return;
        setProjects(list);
        const initialProj =
          list.find((p) => p.id === 'boxing-time-freeze') ??
          list.find((p) => p.id === 'bank-robbery-queue') ??
          list.find((p) => p.id === 'penicillin-1928') ??
          list[0];
        setActiveProjectId(initialProj.id);
        onHydratedRef.current?.(initialProj);
      })
      .catch(() => {
        // Initial fallback project is already loaded in state
      });
    return () => {
      mounted = false;
    };
  }, []);

  const updateActiveProject = useCallback(
    (updater: (prev: ShortProject) => ShortProject) => {
      setProjects((prevList) =>
        prevList.map((p) => {
          if (p.id !== activeProject.id) return p;
          const next = updater(p);
          void saveProject(next);
          return next;
        }),
      );
    },
    [activeProject.id],
  );

  const handleAdjustSceneBoundary = useCallback(
    (boundaryIndex: number, newTimeSec: number) => {
      updateActiveProject((proj) => {
        if (boundaryIndex <= 0 || boundaryIndex >= proj.scenes.length) return proj;
        const prevScene = proj.scenes[boundaryIndex - 1];
        const currScene = proj.scenes[boundaryIndex];
        const minT = prevScene.start + 0.45;
        const maxT = currScene.end - 0.45;
        if (minT >= maxT) return proj;

        const clampedT = Number(Math.max(minT, Math.min(maxT, newTimeSec)).toFixed(3));
        const prevOldSpan = Math.max(0.1, prevScene.end - prevScene.start);
        const prevNewSpan = Math.max(0.1, clampedT - prevScene.start);
        const currOldSpan = Math.max(0.1, currScene.end - currScene.start);
        const currNewSpan = Math.max(0.1, currScene.end - clampedT);

        const nextScenes = proj.scenes.map((sc, idx) => {
          if (idx === boundaryIndex - 1) return { ...sc, end: clampedT };
          if (idx === boundaryIndex) return { ...sc, start: clampedT };
          return sc;
        });

        // Proportionally rescale WordTimings inside the two adjusted adjacent scenes
        const nextWordTimings = proj.wordTimings.map((wt) => {
          if (wt.sceneId === prevScene.id) {
            const relStart = (wt.start - prevScene.start) / prevOldSpan;
            const relEnd = (wt.end - prevScene.start) / prevOldSpan;
            return {
              ...wt,
              start: Number((prevScene.start + relStart * prevNewSpan).toFixed(3)),
              end: Number((prevScene.start + relEnd * prevNewSpan).toFixed(3)),
            };
          }
          if (wt.sceneId === currScene.id) {
            const relStart = (wt.start - currScene.start) / currOldSpan;
            const relEnd = (wt.end - currScene.start) / currOldSpan;
            return {
              ...wt,
              start: Number((clampedT + relStart * currNewSpan).toFixed(3)),
              end: Number((clampedT + relEnd * currNewSpan).toFixed(3)),
            };
          }
          return wt;
        });

        return {
          ...proj,
          scenes: nextScenes,
          wordTimings: nextWordTimings,
        };
      });
    },
    [updateActiveProject],
  );

  const handleCaptureThumbnail = useCallback((projectId: string, dataUrl: string) => {
    setProjects((prev) => {
      const target = prev.find((p) => p.id === projectId);
      if (!target || target.thumbnailDataUrl) return prev;
      const updated = { ...target, thumbnailDataUrl: dataUrl };
      void saveProject(updated);
      return prev.map((p) => (p.id === projectId ? updated : p));
    });
  }, []);

  const handleDuplicateProject = useCallback(async (id: string) => {
    const copy = await duplicateProject(id);
    if (copy) {
      setProjects((prev) => [prev[0], copy, ...prev.slice(1)]);
    }
  }, []);

  const handleDeleteProject = useCallback(
    async (id: string) => {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeProjectId === id) {
        setActiveProjectId('penicillin-1928');
      }
    },
    [activeProjectId],
  );

  const handleResetBuiltinProject = useCallback(async () => {
    const fresh = await resetPenicillinProject();
    setProjects((prev) => prev.map((p) => (p.id === fresh.id ? fresh : p)));
    return fresh;
  }, []);

  const handleExportProjectJson = useCallback(async (proj: ShortProject) => {
    const json = await serializeProjectBundle(proj);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'short'}.shorts.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleImportProjectFile = useCallback(
    async (file: File, onImported?: (proj: ShortProject) => void) => {
      setImportError(null);
      try {
        const text = await file.text();
        const imported = parseImportedProjectBundle(text);
        if (!imported) {
          setImportError('Unrecognized project JSON format.');
          return;
        }
        const saved = await saveProject(imported);
        setProjects((prev) => [prev[0], saved, ...prev.slice(1)]);
        onImported?.(saved);
      } catch {
        setImportError('Failed to import project file.');
      }
    },
    [],
  );

  const addCreatedProject = useCallback(async (newProj: ShortProject) => {
    const saved = await saveProject(newProj);
    setProjects((prev) => [prev[0], saved, ...prev.slice(1)]);
    return saved;
  }, []);

  return {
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
  };
}
