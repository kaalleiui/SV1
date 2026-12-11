import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, Film, Loader2, X } from 'lucide-react';
import { countOverrideChanges, DirectorOverrides } from '../story/directorStore';
import { exportShortAsMp4, ExportMp4Result, ExportResolution } from '../export/mp4Exporter';

import { ShortProject } from '../story/studioTypes';

interface ExportMp4ModalProps {
  open: boolean;
  onClose: () => void;
  project: ShortProject;
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  directorOverrides: DirectorOverrides;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ExportMp4Modal: React.FC<ExportMp4ModalProps> = ({
  open,
  onClose,
  project,
  showSubtitles,
  bloomEnabled,
  bloomStrength,
  directorOverrides,
}) => {
  const [resolution, setResolution] = useState<ExportResolution>('1080p');
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ ratio: number; label: string }>({
    ratio: 0,
    label: '',
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ExportMp4Result | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (downloadUrl) {
        URL.revokeObjectURL(downloadUrl);
      }
    };
  }, [downloadUrl]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setExporting(false);
    }
  }, [open]);

  if (!open) return null;

  const customEditCount = countOverrideChanges(directorOverrides);

  const triggerDownload = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleStartExport = async () => {
    setErrorMsg(null);
    setResult(null);
    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setExporting(true);
    setProgress({ ratio: 0.02, label: 'Preparing 9:16 offscreen renderer...' });

    try {
      const res = await exportShortAsMp4({
        project,
        resolution,
        fps: 30,
        showSubtitles: project.noOnScreenText ? false : showSubtitles,
        bloomEnabled,
        bloomStrength,
        includeAudio,
        directorOverrides,
        signal: controller.signal,
        onProgress: ({ ratio, label }) => {
          setProgress({ ratio, label });
        },
      });

      const url = URL.createObjectURL(res.blob);
      setDownloadUrl(url);
      setResult(res);
      setProgress({ ratio: 1, label: 'Export complete!' });
      triggerDownload(url, res.filename);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setErrorMsg('Export cancelled.');
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'MP4 export failed in this browser. Try 720p or Chrome/Edge.',
        );
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (exporting) {
      abortRef.current?.abort();
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#12151e] p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Film className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-bold text-white">
              Export 9:16 Short as MP4
            </h2>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
            aria-label="Close export modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Resolution Selector */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-zinc-300">Resolution (9:16 · 30 FPS)</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => setResolution('1080p')}
                className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  resolution === '1080p'
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-white'
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold">1080 × 1920</div>
                <div className="text-[11px] text-zinc-400">Full HD Shorts / Reels</div>
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => setResolution('720p')}
                className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                  resolution === '720p'
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-white'
                    : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="text-xs font-semibold">720 × 1280</div>
                <div className="text-[11px] text-zinc-400">Fast Render · Compact</div>
              </button>
            </div>
          </div>

          {/* Audio Toggle */}
          <label className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-white">Include Voiceover, BGM &amp; SFX</div>
              <div className="text-[11px] text-zinc-400">
                Mixes {project.language} voiceover + dramatic BGM + scene SFX ({project.durationSec.toFixed(1)}s)
              </div>
            </div>
            <input
              type="checkbox"
              disabled={exporting}
              checked={includeAudio}
              onChange={(e) => setIncludeAudio(e.target.checked)}
              className="h-4 w-4 accent-emerald-500 cursor-pointer"
            />
          </label>

          {/* Active Settings Summary */}
          <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-3 py-2.5 text-[11px] text-zinc-300 space-y-1">
            <div className="flex justify-between">
              <span className="text-zinc-400">Subtitles Overlay</span>
              <span className="font-semibold text-white">
                {showSubtitles
                  ? `${
                      project.appPreferences.subtitleStyle?.displayMode === 'phrase_2'
                        ? '2–3 Words'
                        : project.appPreferences.subtitleStyle?.displayMode === 'phrase_4'
                          ? 'Short Chunk'
                          : project.appPreferences.subtitleStyle?.displayMode === 'sentence'
                            ? 'Full Line'
                            : 'Word-by-Word'
                    } (${project.appPreferences.subtitleStyle?.bottomPct ?? 18}%)`
                  : 'Hidden (OFF)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Bloom Post-Processing</span>
              <span className="font-semibold text-white">
                {bloomEnabled ? `Enabled (${bloomStrength.toFixed(2)})` : 'Disabled (OFF)'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-400">Director Mode Edits</span>
              <span className="font-semibold text-emerald-400">
                {customEditCount > 0 ? `${customEditCount} applied` : 'Default framing'}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          {exporting && (
            <div className="space-y-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-emerald-300 truncate pr-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  <span className="truncate">{progress.label}</span>
                </span>
                <span className="font-mono-tabular text-zinc-300 shrink-0">
                  {Math.round(progress.ratio * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-emerald-500 transition-[width] duration-150"
                  style={{ width: `${Math.max(3, Math.round(progress.ratio * 100))}%` }}
                />
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {/* Success Banner */}
          {result && downloadUrl && !exporting && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>MP4 rendered and downloaded!</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-300">
                <span>
                  {result.width}×{result.height} · {result.codecLabel}
                </span>
                <span className="font-mono-tabular">{formatBytes(result.blob.size)}</span>
              </div>
              <button
                type="button"
                onClick={() => triggerDownload(downloadUrl, result.filename)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download {result.filename}</span>
              </button>
            </div>
          )}

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              {exporting ? 'Cancel Export' : 'Close'}
            </button>
            {!exporting && (
              <button
                type="button"
                onClick={handleStartExport}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" />
                <span>{result ? 'Render Again' : 'Start MP4 Export'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
