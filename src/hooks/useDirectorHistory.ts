import { useCallback, useEffect, useRef, useState } from 'react';
import { DirectorOverrides } from '../story/directorStore';

const MAX_HISTORY_ENTRIES = 40;
const COALESCE_WINDOW_MS = 450;

export function useDirectorHistory(
  initialOverrides: DirectorOverrides,
  keyboardShortcutsEnabled: boolean,
) {
  const [past, setPast] = useState<DirectorOverrides[]>([]);
  const [present, setPresent] = useState<DirectorOverrides>(initialOverrides);
  const [future, setFuture] = useState<DirectorOverrides[]>([]);

  const lastCommitRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const presentRef = useRef(present);
  presentRef.current = present;

  const commit = useCallback(
    (
      nextOrUpdater:
        | DirectorOverrides
        | ((prev: DirectorOverrides) => DirectorOverrides),
      coalesceKey?: string,
    ) => {
      const prevState = presentRef.current;
      const nextState =
        typeof nextOrUpdater === 'function' ? nextOrUpdater(prevState) : nextOrUpdater;
      if (nextState === prevState) return;

      const now = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        coalesceKey === lastCommitRef.current.key &&
        now - lastCommitRef.current.at < COALESCE_WINDOW_MS;

      lastCommitRef.current = { key: coalesceKey ?? '', at: now };

      if (!shouldCoalesce) {
        setPast((p) => [...p.slice(-(MAX_HISTORY_ENTRIES - 1)), prevState]);
      }
      setFuture([]);
      presentRef.current = nextState;
      setPresent(nextState);
    },
    [],
  );

  const replacePresent = useCallback((next: DirectorOverrides) => {
    lastCommitRef.current = { key: '', at: 0 };
    presentRef.current = next;
    setPast([]);
    setPresent(next);
    setFuture([]);
  }, []);

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      const remaining = prevPast.slice(0, -1);
      const current = presentRef.current;
      setFuture((prevFuture) => [current, ...prevFuture.slice(0, MAX_HISTORY_ENTRIES - 1)]);
      presentRef.current = previous;
      setPresent(previous);
      lastCommitRef.current = { key: '', at: 0 };
      return remaining;
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      const remaining = prevFuture.slice(1);
      const current = presentRef.current;
      setPast((prevPast) => [...prevPast.slice(-(MAX_HISTORY_ENTRIES - 1)), current]);
      presentRef.current = next;
      setPresent(next);
      lastCommitRef.current = { key: '', at: 0 };
      return remaining;
    });
  }, []);

  useEffect(() => {
    if (!keyboardShortcutsEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyboardShortcutsEnabled, redo, undo]);

  return {
    directorOverrides: present,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    commitOverrides: commit,
    replaceOverrides: replacePresent,
    undo,
    redo,
  };
}
