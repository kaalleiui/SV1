import { WordTiming } from './penicillinData';
import { SubtitleCaseMode, SubtitleDisplayMode } from './directorStore';
import { StudioSceneBeat } from './studioTypes';
import { findBeatBinary, findSpanBinary } from '../three/timingLookup';

export interface SubtitleToken {
  text: string;
  emphasis: boolean;
}

export interface ActiveSubtitleCue {
  key: string;
  start: number;
  end: number;
  tokens: SubtitleToken[];
  hasEmphasis: boolean;
}

interface BuiltChunk {
  start: number;
  end: number;
  words: WordTiming[];
}

const chunkCache = new WeakMap<
  WordTiming[],
  { phrase_2?: BuiltChunk[]; phrase_4?: BuiltChunk[] }
>();

function formatTokenText(word: string, caseMode: SubtitleCaseMode): string {
  return caseMode === 'uppercase' ? word.toUpperCase() : word;
}

function buildChunks(
  timings: WordTiming[],
  maxWords: number,
  maxChars: number,
): BuiltChunk[] {
  const chunks: BuiltChunk[] = [];
  let current: WordTiming[] = [];
  let charCount = 0;

  const flush = () => {
    if (current.length === 0) return;
    chunks.push({
      start: current[0].start,
      end: current[current.length - 1].end,
      words: current,
    });
    current = [];
    charCount = 0;
  };

  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    const prev = current[current.length - 1];
    const sceneChanged = prev && prev.sceneId !== w.sceneId;
    const tooLong =
      current.length >= maxWords ||
      (current.length > 0 && charCount + w.word.length + 1 > maxChars);

    if (sceneChanged || tooLong) {
      flush();
    }
    current.push(w);
    charCount += w.word.length + 1;
  }
  flush();
  return chunks;
}

function getCachedChunks(
  timings: WordTiming[],
  mode: 'phrase_2' | 'phrase_4',
): BuiltChunk[] {
  let entry = chunkCache.get(timings);
  if (!entry) {
    entry = {};
    chunkCache.set(timings, entry);
  }
  if (mode === 'phrase_2') {
    if (!entry.phrase_2) {
      entry.phrase_2 = buildChunks(timings, 3, 19);
    }
    return entry.phrase_2;
  }
  if (!entry.phrase_4) {
    entry.phrase_4 = buildChunks(timings, 5, 32);
  }
  return entry.phrase_4;
}

export function getActiveSubtitleCue(
  scenes: StudioSceneBeat[],
  wordTimings: WordTiming[],
  t: number,
  mode: SubtitleDisplayMode,
  caseMode: SubtitleCaseMode,
  includePausedFallback = false,
): ActiveSubtitleCue | null {
  if (mode === 'sentence') {
    const candidate = scenes.length > 0 ? findBeatBinary(scenes, t) : undefined;
    const activeScene =
      candidate && t >= candidate.start && t < candidate.end
        ? candidate
        : includePausedFallback
          ? scenes[0]
          : undefined;
    if (!activeScene || !activeScene.phrase.trim()) return null;

    const emphSet = (activeScene.emphasisWords ?? []).map((e) => e.toLowerCase());
    const words = activeScene.phrase.trim().split(/\s+/).filter(Boolean);
    const tokens = words.map((word) => ({
      text: formatTokenText(word, caseMode),
      emphasis: emphSet.some((e) => word.toLowerCase().includes(e)),
    }));
    return {
      key: `scene-${activeScene.id}-${mode}`,
      start: activeScene.start,
      end: activeScene.end,
      tokens,
      hasEmphasis: tokens.some((tk) => tk.emphasis),
    };
  }

  if (mode === 'phrase_2' || mode === 'phrase_4') {
    const chunks = getCachedChunks(wordTimings, mode);
    let found = findSpanBinary(chunks, t);
    if (!found && includePausedFallback && chunks.length > 0) {
      const candidate = scenes.length > 0 ? findBeatBinary(scenes, t) : undefined;
      const activeScene =
        candidate && t >= candidate.start && t < candidate.end ? candidate : scenes[0];
      found =
        chunks.find((c) => c.words[0]?.sceneId === activeScene?.id) ?? chunks[0];
    }
    if (!found) return null;
    const tokens = found.words.map((w) => ({
      text: formatTokenText(w.word, caseMode),
      emphasis: Boolean(w.emphasis),
    }));
    return {
      key: `${found.start}-${tokens.map((x) => x.text).join('_')}`,
      start: found.start,
      end: found.end,
      tokens,
      hasEmphasis: tokens.some((tk) => tk.emphasis),
    };
  }

  // Default: 'word'
  let word = findSpanBinary(wordTimings, t);
  if (!word && includePausedFallback && wordTimings.length > 0) {
    const candidate = scenes.length > 0 ? findBeatBinary(scenes, t) : undefined;
    const activeScene =
      candidate && t >= candidate.start && t < candidate.end ? candidate : scenes[0];
    word =
      wordTimings.find((w) => w.sceneId === activeScene?.id) ??
      wordTimings[0] ??
      null;
  }
  if (!word) return null;
  return {
    key: `${word.start}-${word.word}`,
    start: word.start,
    end: word.end,
    tokens: [
      {
        text: formatTokenText(word.word, caseMode),
        emphasis: Boolean(word.emphasis),
      },
    ],
    hasEmphasis: Boolean(word.emphasis),
  };
}
