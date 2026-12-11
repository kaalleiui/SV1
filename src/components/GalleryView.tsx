import React, { useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Film,
  Folder,
  FolderOpen,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { ShortProject, StageThemeId } from '../story/studioTypes';
import { STAGE_ASSETS } from '../story/assetCatalog';

interface GalleryViewProps {
  projects: ShortProject[];
  onOpenProject: (project: ShortProject) => void;
  onNewShort: () => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onResetBuiltinProject: () => void;
  onExportProjectJson: (project: ShortProject) => void;
  onImportProjectFile: (file: File) => void;
}

export const GalleryView: React.FC<GalleryViewProps> = ({
  projects,
  onOpenProject,
  onNewShort,
  onDuplicateProject,
  onDeleteProject,
  onResetBuiltinProject,
  onExportProjectJson,
  onImportProjectFile,
}) => {
  const [search, setSearch] = useState('');
  const [themeFilter, setThemeFilter] = useState<'all' | StageThemeId>('all');
  const [folderFilter, setFolderFilter] = useState<'all' | string>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const folderEntries = useMemo(() => {
    const counts = new Map<string, number>();
    projects.forEach((p) => {
      const fname = p.folder?.trim();
      if (fname) {
        counts.set(fname, (counts.get(fname) ?? 0) + 1);
      }
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (folderFilter !== 'all' && (p.folder?.trim() ?? '') !== folderFilter) return false;
      if (themeFilter !== 'all' && p.stageTheme !== themeFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.language.toLowerCase().includes(q) ||
        (p.folder ?? '').toLowerCase().includes(q)
      );
    });
  }, [projects, search, themeFilter, folderFilter]);

  const stageLabel = (theme: StageThemeId) => {
    if (theme === 'school_nilai_nol') return 'Ruang Kelas (4 Set)';
    if (theme === 'marathon_421') return 'Maraton 421x (22 Adegan)';
    if (theme === 'superpower_time_4380') return 'Time Rewind 4,380x (16 Scenes)';
    if (theme === 'bank_robbery_queue') return 'Bank Lobby (16 Scenes · Plan B)';
    if (theme === 'boxing_time_freeze') return 'Boxing Ring · Time-Freeze (15 Scenes)';
    if (theme === 'dentist_clinic_scared') return 'Klinik Dokter Gigi (11 Beats)';
    return STAGE_ASSETS.find((s) => s.stageThemeId === theme)?.name ?? theme;
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-4 overflow-hidden px-5 py-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-white">
            Studio Gallery
          </h2>
          <p className="font-mono-tabular text-xs text-zinc-400">
            {projects.length} {projects.length === 1 ? 'Short' : 'Shorts'} Saved Locally · 9:16 Vertical Pipeline
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-52">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shorts or folders..."
              className="w-full rounded-lg border border-zinc-800 bg-[#12151e] py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/70 focus:outline-none"
            />
          </div>

          <select
            value={themeFilter}
            onChange={(e) => setThemeFilter(e.target.value as 'all' | StageThemeId)}
            aria-label="Filter by stage theme"
            className="rounded-lg border border-zinc-800 bg-[#12151e] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-emerald-500/70 focus:outline-none cursor-pointer"
          >
            <option value="all">All Stages</option>
            {STAGE_ASSETS.map((st) => (
              <option key={st.id} value={st.stageThemeId}>
                {st.name}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#12151e] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-600 hover:text-white cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>Import .json</span>
            <input
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportProjectFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {/* Folders Strip */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-3">
        <button
          type="button"
          onClick={() => setFolderFilter('all')}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            folderFilter === 'all'
              ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
              : 'border-zinc-800 bg-[#12151e] text-zinc-300 hover:border-zinc-700 hover:text-white'
          }`}
        >
          <span>All Shorts ({projects.length})</span>
        </button>

        {folderEntries.map((f) => {
          const active = folderFilter === f.name;
          return (
            <button
              key={f.name}
              type="button"
              onClick={() => setFolderFilter(f.name)}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'border-violet-400/70 bg-violet-500/20 text-violet-200'
                  : 'border-zinc-800 bg-[#12151e] text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              {active ? (
                <FolderOpen className="h-3.5 w-3.5 text-violet-300" />
              ) : (
                <Folder className="h-3.5 w-3.5 text-violet-400" />
              )}
              <span>{f.name}</span>
              <span className="font-mono-tabular text-[11px] text-zinc-400">({f.count})</span>
            </button>
          );
        })}
      </div>

      {/* Responsive 9:16 Shorts Grid */}
      <div className="flex-1 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 pb-6">
          {/* Create New Short Card */}
          <button
            type="button"
            onClick={onNewShort}
            className="group flex min-h-[340px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-700 bg-[#12151e]/60 p-6 text-center transition-colors hover:border-emerald-500/70 hover:bg-[#141a26] cursor-pointer"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 transition-transform group-hover:scale-105">
              <Plus className="h-6 w-6" />
            </div>
            <h3 className="mt-4 font-display text-sm font-bold text-white">
              Create New Short
            </h3>
            <p className="mt-1.5 max-w-[200px] text-xs leading-relaxed text-zinc-400">
              Generate an AI script, 3D scene breakdown, and voiceover audio in seconds.
            </p>
          </button>

          {filtered.map((proj) => {
            const isConfirming = confirmDeleteId === proj.id;
            return (
              <article
                key={proj.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151e] transition-colors hover:border-zinc-700"
              >
                {/* 9:16 Stage Poster Preview */}
                <button
                  type="button"
                  onClick={() => onOpenProject(proj)}
                  className="group relative aspect-[16/11] w-full overflow-hidden border-b border-zinc-800 bg-[#0d111a] text-left cursor-pointer"
                >
                  {proj.thumbnailDataUrl ? (
                    <img
                      src={proj.thumbnailDataUrl}
                      alt={proj.title}
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div
                      className="flex h-full w-full flex-col justify-between p-4"
                      style={{
                        background: `linear-gradient(160deg, ${proj.palette.skyTop} 0%, ${proj.palette.skyHorizon} 100%)`,
                      }}
                    >
                      <span className="font-mono-tabular text-[10px] font-semibold tracking-wide text-white/85 uppercase">
                        {stageLabel(proj.stageTheme)}
                      </span>
                      <div>
                        <div className="font-display text-base font-bold text-white drop-shadow">
                          {proj.signTitle || proj.title}
                        </div>
                        <div className="text-[11px] text-white/85 truncate">
                          {proj.character.name}
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <div className="pointer-events-none absolute right-3 bottom-2.5 left-3 flex items-center justify-between text-[11px] font-medium text-white">
                    <span className="truncate">{stageLabel(proj.stageTheme)}</span>
                    <span className="font-mono-tabular shrink-0">
                      {proj.durationSec.toFixed(1)}s
                    </span>
                  </div>
                </button>

                {/* Card Details & Actions */}
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    {proj.folder && (
                      <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-violet-300">
                        <Folder className="h-3 w-3 shrink-0" />
                        <span className="truncate">{proj.folder}</span>
                      </div>
                    )}
                    <h3 className="font-display text-sm font-bold text-white truncate">
                      {proj.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                      {proj.topic}
                    </p>
                    <div className="mt-2 font-mono-tabular text-[11px] text-zinc-400">
                      {proj.scenes.length} Scenes · {proj.language} · {proj.isBuiltIn ? 'Flagship' : proj.voiceName}
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-1.5 border-t border-zinc-800/80 pt-3">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 cursor-pointer"
                    >
                      <Film className="h-3.5 w-3.5" />
                      <span>Open Studio</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj.id)}
                      title="Duplicate short"
                      className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onExportProjectJson(proj)}
                      title="Download project .json backup"
                      className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>

                    {proj.isBuiltIn ? (
                      <button
                        type="button"
                        onClick={onResetBuiltinProject}
                        title="Reset built-in Penicillin 1928 to defaults"
                        className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    ) : isConfirming ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          onDeleteProject(proj.id);
                        }}
                        className="rounded-lg border border-rose-500/60 bg-rose-500/20 px-2 py-1 text-[11px] font-semibold text-rose-200 cursor-pointer"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(proj.id)}
                        title="Delete short"
                        className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
