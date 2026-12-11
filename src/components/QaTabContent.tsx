import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  EyeOff,
  FileJson,
  Loader2,
  Play,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { QA_PACING_PROFILES, QaPacingProfileId } from '../story/cinemaGrammar';
import type {
  ColliderCoverageSummary,
  QaInspectOverlayPayload,
} from '../three/clippingDebugger';
import {
  buildQaReportHtml,
  buildQaReportJson,
  type EpisodeQaReport,
  type QaBeatResult,
  type QaCategory,
  type QaCheckIssue,
} from '../three/sceneQaAuditor';

export interface QaTabContentProps {
  projectId: string;
  colliderCoverage?: ColliderCoverageSummary | null;
  pacingProfileId: QaPacingProfileId;
  ignoredPairs: string[];
  freeOrbit?: boolean;
  onChangePacingProfile: (profileId: QaPacingProfileId) => void;
  onToggleIgnorePair: (pairId: string) => void;
  onSeekToTime: (timeSec: number) => void;
  onInspectIssue?: (
    issue: QaCheckIssue,
    opts?: { orbitAtFocus?: boolean },
  ) => void;
  onClearInspect?: () => void;
  onRunQaSweep?: (
    pacingProfileId: QaPacingProfileId,
    signal: AbortSignal,
    onProgress: (currentBeat: number, totalBeats: number, beatTitle: string) => void,
  ) => Promise<EpisodeQaReport>;
}

type QaCategoryFilter = 'all' | 'clipping' | 'occlusion' | 'framing' | 'exposure' | 'pacing';

interface FlattenedIssue {
  key: string;
  beatIndex: number;
  beatTitle: string;
  issue: QaCheckIssue;
}

const CATEGORY_TABS: Array<{ id: QaCategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'clipping', label: 'Clipping' },
  { id: 'occlusion', label: 'Occlusion' },
  { id: 'framing', label: 'Framing' },
  { id: 'exposure', label: 'Exposure' },
  { id: 'pacing', label: 'Pacing' },
];

function matchesCategoryFilter(cat: QaCategory, filter: QaCategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'occlusion') return cat === 'occlusion' || cat === 'clearance';
  return cat === filter;
}

function categoryLabel(cat: QaCategory): string {
  switch (cat) {
    case 'clipping':
      return 'Clip';
    case 'occlusion':
      return 'Sightline';
    case 'framing':
      return 'Framing';
    case 'exposure':
      return 'Exposure';
    case 'clearance':
      return 'Clearance';
    case 'pacing':
      return 'Pacing';
    case 'coverage':
      return 'Coverage';
    case 'webgl':
      return 'WebGL';
  }
}

export const QaTabContent: React.FC<QaTabContentProps> = ({
  projectId,
  colliderCoverage,
  pacingProfileId,
  ignoredPairs,
  freeOrbit = false,
  onChangePacingProfile,
  onToggleIgnorePair,
  onSeekToTime,
  onInspectIssue,
  onClearInspect,
  onRunQaSweep,
}) => {
  const [report, setReport] = useState<EpisodeQaReport | null>(null);
  const [running, setRunning] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressRatio, setProgressRatio] = useState(0);
  const [qaError, setQaError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<QaCategoryFilter>('all');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [activeIssueKey, setActiveIssueKey] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Clear stale QA reports & 3D inspection overlays whenever the active episode switches
  useEffect(() => {
    abortRef.current?.abort();
    setReport(null);
    setRunning(false);
    setQaError(null);
    setActiveIssueKey(null);
    setCategoryFilter('all');
    onClearInspect?.();
  }, [projectId, onClearInspect]);

  const effectiveCoverage = report?.coverage ?? colliderCoverage ?? null;

  const flattenedIssues = useMemo<FlattenedIssue[]>(() => {
    if (!report) return [];
    const list: FlattenedIssue[] = [];
    for (const beat of report.beats) {
      for (const issue of beat.issues) {
        if (!matchesCategoryFilter(issue.category, categoryFilter)) continue;
        list.push({
          key: `${beat.beatId}:${issue.id}`,
          beatIndex: beat.beatIndex,
          beatTitle: beat.title,
          issue,
        });
      }
    }
    return list;
  }, [report, categoryFilter]);

  const activeIssueIdx = useMemo(() => {
    if (!activeIssueKey) return -1;
    return flattenedIssues.findIndex((it) => it.key === activeIssueKey);
  }, [flattenedIssues, activeIssueKey]);

  const activeFlattened = activeIssueIdx >= 0 ? flattenedIssues[activeIssueIdx] : null;

  const categoryCounts = useMemo(() => {
    const counts: Record<QaCategoryFilter, number> = {
      all: 0,
      clipping: 0,
      occlusion: 0,
      framing: 0,
      exposure: 0,
      pacing: 0,
    };
    if (!report) return counts;
    for (const beat of report.beats) {
      for (const iss of beat.issues) {
        counts.all += 1;
        if (iss.category === 'clipping') counts.clipping += 1;
        else if (iss.category === 'occlusion' || iss.category === 'clearance') counts.occlusion += 1;
        else if (iss.category === 'framing') counts.framing += 1;
        else if (iss.category === 'exposure') counts.exposure += 1;
        else if (iss.category === 'pacing') counts.pacing += 1;
      }
    }
    return counts;
  }, [report]);

  const visibleBeats = useMemo(() => {
    if (!report) return [];
    return report.beats.filter((b) => {
      const matchingIssues = b.issues.filter((iss) =>
        matchesCategoryFilter(iss.category, categoryFilter),
      );
      if (categoryFilter !== 'all') return matchingIssues.length > 0;
      if (onlyIssues) return b.status !== 'pass';
      return true;
    });
  }, [report, categoryFilter, onlyIssues]);

  const handleSelectIssue = (item: FlattenedIssue, orbitAtFocus = false) => {
    setActiveIssueKey(item.key);
    onSeekToTime(item.issue.sampleTimeSec);
    onInspectIssue?.(item.issue, { orbitAtFocus });
  };

  const handleStepIssue = (delta: number) => {
    if (flattenedIssues.length === 0) return;
    const nextIdx =
      activeIssueIdx < 0
        ? 0
        : (activeIssueIdx + delta + flattenedIssues.length) % flattenedIssues.length;
    handleSelectIssue(flattenedIssues[nextIdx], false);
  };

  const handleClearInspect = () => {
    setActiveIssueKey(null);
    onClearInspect?.();
  };

  const handleRunSweep = async () => {
    if (!onRunQaSweep) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setRunning(true);
    setQaError(null);
    setActiveIssueKey(null);
    onClearInspect?.();
    setProgressRatio(0.02);
    setProgressText('Initializing 5-sample episode audit...');

    try {
      const nextReport = await onRunQaSweep(
        pacingProfileId,
        ctrl.signal,
        (curr, total, title) => {
          setProgressRatio(curr / Math.max(1, total));
          setProgressText(`Beat ${curr}/${total}: ${title}`);
        },
      );
      setReport(nextReport);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setQaError(err instanceof Error ? err.message : 'Episode QA sweep failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!report) return;
    const html = buildQaReportHtml(report);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qa-report.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const json = buildQaReportJson(report);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qa-diagnostics.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-3">
      {/* Audit Controls & Collider Coverage */}
      <div className="rounded-lg border border-zinc-800 bg-[#151924] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Episode QA Diagnostics</span>
          </div>
          {effectiveCoverage && (
            <span
              className={`font-mono-tabular text-[10.5px] font-medium ${
                effectiveCoverage.total > 0 ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {effectiveCoverage.total > 0
                ? `${effectiveCoverage.total} colliders`
                : '0 colliders'}
            </span>
          )}
        </div>

        {/* Pre-flight Coverage Breakdown Row */}
        {effectiveCoverage && (
          <div className="flex items-center justify-between border-t border-b border-zinc-800/80 py-1.5 font-mono-tabular text-[10px] text-zinc-400">
            <span>Chars: {effectiveCoverage.characters}</span>
            <span>Props: {effectiveCoverage.props + effectiveCoverage.equipment}</span>
            <span>Struct: {effectiveCoverage.architecture}</span>
            <span>Floors: {Math.max(1, effectiveCoverage.floorZones)}</span>
          </div>
        )}

        {/* Pacing Profile Selector */}
        <div className="space-y-1">
          <div className="text-[10.5px] font-medium text-zinc-400">Pacing Profile</div>
          <div className="grid grid-cols-3 gap-1">
            {QA_PACING_PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangePacingProfile(p.id)}
                className={`rounded border px-1.5 py-1 text-center transition-colors cursor-pointer ${
                  pacingProfileId === p.id
                    ? 'border-emerald-500/70 bg-emerald-500/12 text-emerald-100'
                    : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-white'
                }`}
              >
                <div className="text-[10.5px] font-semibold truncate">{p.label.split(' ')[0]}</div>
                <div className="font-mono-tabular text-[9.5px] text-zinc-400">
                  {p.minSec}–{p.maxSec}s
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Run / Cancel Action */}
        {running ? (
          <div className="space-y-1.5 border border-emerald-500/40 bg-emerald-950/20 rounded p-2">
            <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-200">
              <span className="flex items-center gap-1.5 truncate">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span className="truncate font-mono-tabular">{progressText}</span>
              </span>
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-200 hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <X className="h-3 w-3" />
                <span>Stop</span>
              </button>
            </div>
            <div className="h-1 w-full overflow-hidden rounded bg-zinc-800">
              <div
                className="h-full bg-emerald-400 transition-all"
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!onRunQaSweep}
            onClick={() => void handleRunSweep()}
            className="flex w-full items-center justify-center gap-1.5 rounded bg-emerald-500 py-2 text-[11.5px] font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{report ? 'Re-Run Full QA Audit' : 'Run Full QA Audit'}</span>
          </button>
        )}

        {qaError && (
          <div className="rounded border border-rose-500/50 bg-rose-950/35 px-2.5 py-1.5 text-[11px] text-rose-200">
            {qaError}
          </div>
        )}
      </div>

      {/* Active Click-to-Inspect 3D Control Bar */}
      {activeFlattened && (
        <div className="rounded-lg border border-cyan-500/50 bg-[#131d29] p-2.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-cyan-300">
                <Crosshair className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Inspecting 3D · Beat #{activeFlattened.beatIndex} @{' '}
                  <span className="font-mono-tabular">
                    {activeFlattened.issue.sampleTimeSec.toFixed(2)}s
                  </span>
                </span>
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-white truncate">
                {activeFlattened.issue.title}
              </div>
              <div className="text-[10px] text-zinc-300 leading-snug">
                {activeFlattened.issue.detail}
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearInspect}
              title="Clear 3D inspection overlay"
              className="rounded border border-zinc-700 bg-zinc-900 p-1 text-zinc-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="h-3 w-3" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-cyan-500/20">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleStepIssue(-1)}
                className="flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronLeft className="h-3 w-3" />
                <span>Prev</span>
              </button>
              <span className="font-mono-tabular text-[10px] text-zinc-400 px-1">
                {activeIssueIdx + 1}/{flattenedIssues.length}
              </span>
              <button
                type="button"
                onClick={() => handleStepIssue(1)}
                className="flex items-center gap-0.5 rounded border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[10px] text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              {activeFlattened.issue.inspectPayload && (
                <button
                  type="button"
                  onClick={() => handleSelectIssue(activeFlattened, true)}
                  title="Orbit camera around this 3D contact or occlusion point"
                  className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                    freeOrbit
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:text-white'
                  }`}
                >
                  <Compass className="h-3 w-3" />
                  <span>Orbit Here</span>
                </button>
              )}
              {activeFlattened.issue.clippingPairId && (
                <button
                  type="button"
                  onClick={() => onToggleIgnorePair(activeFlattened.issue.clippingPairId!)}
                  className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-300 hover:text-white cursor-pointer"
                >
                  <EyeOff className="h-3 w-3" />
                  <span>Ignore</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Results Summary, Category Filters & Beat Contact Sheet */}
      {report && (
        <div className="space-y-2.5">
          {/* Summary & Export Strip */}
          <div className="rounded-lg border border-zinc-800 bg-[#151924] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 font-mono-tabular text-[11px] font-semibold">
                <span className="flex items-center gap-1 text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {report.passCount}
                </span>
                <span className="flex items-center gap-1 text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {report.warnCount}
                </span>
                <span className="flex items-center gap-1 text-rose-400">
                  <XCircle className="h-3.5 w-3.5" />
                  {report.failCount}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  title="Download structured JSON diagnostic report"
                  className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 hover:text-white cursor-pointer"
                >
                  <FileJson className="h-3 w-3" />
                  <span>JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  title="Download HTML contact sheet report"
                  className="flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-medium text-zinc-200 hover:text-white cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  <span>HTML</span>
                </button>
              </div>
            </div>

            {/* Category Filter Grid */}
            <div className="grid grid-cols-3 gap-1 border-t border-zinc-800/80 pt-2">
              {CATEGORY_TABS.map((t) => {
                const cnt = categoryCounts[t.id];
                const isActive = categoryFilter === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCategoryFilter(t.id)}
                    className={`flex items-center justify-between rounded border px-1.5 py-1 text-[10px] font-medium cursor-pointer ${
                      isActive
                        ? 'border-zinc-500 bg-zinc-800 text-white'
                        : 'border-zinc-800/90 bg-zinc-950/60 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className="font-mono-tabular text-[9.5px] opacity-85">{cnt}</span>
                  </button>
                );
              })}
            </div>

            {categoryFilter === 'all' && (
              <label className="flex items-center justify-between text-[10.5px] text-zinc-400 pt-0.5 cursor-pointer select-none">
                <span>Show only beats with issues</span>
                <input
                  type="checkbox"
                  checked={onlyIssues}
                  onChange={(e) => setOnlyIssues(e.target.checked)}
                  className="accent-emerald-400 cursor-pointer"
                />
              </label>
            )}
          </div>

          {/* Diagnostic Beat Grid */}
          {visibleBeats.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-[#151924] p-4 text-center text-[11px] text-emerald-400">
              No findings in this category — all checked samples passed cleanly.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {visibleBeats.map((beat: QaBeatResult) => {
                const statusBorder =
                  beat.status === 'fail'
                    ? 'border-l-2 border-l-rose-500'
                    : beat.status === 'warn'
                      ? 'border-l-2 border-l-amber-500'
                      : 'border-l-2 border-l-emerald-500';
                const filteredBeatIssues = beat.issues.filter((iss) =>
                  matchesCategoryFilter(iss.category, categoryFilter),
                );

                return (
                  <div
                    key={beat.beatId}
                    className={`overflow-hidden rounded-lg border border-zinc-800 bg-[#121620] flex flex-col ${statusBorder}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const first = filteredBeatIssues[0];
                        if (first) {
                          handleSelectIssue(
                            {
                              key: `${beat.beatId}:${first.id}`,
                              beatIndex: beat.beatIndex,
                              beatTitle: beat.title,
                              issue: first,
                            },
                            false,
                          );
                        } else {
                          onSeekToTime(beat.worstSampleTimeSec);
                        }
                      }}
                      title={`Jump to Beat #${beat.beatIndex} @ ${beat.worstSampleTimeSec.toFixed(2)}s`}
                      className="relative aspect-[9/16] w-full bg-zinc-950 overflow-hidden text-left cursor-pointer group"
                    >
                      {beat.thumbnailUrl && (
                        <img
                          src={beat.thumbnailUrl}
                          alt={beat.title}
                          className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]"
                        />
                      )}
                      <div className="absolute top-1 left-1 rounded bg-zinc-950/90 px-1.5 py-0.5 font-mono-tabular text-[9.5px] font-semibold text-zinc-100">
                        #{beat.beatIndex} · {beat.startSec.toFixed(1)}s
                      </div>
                      <div
                        className={`absolute top-1 right-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                          beat.status === 'fail'
                            ? 'bg-rose-600 text-white'
                            : beat.status === 'warn'
                              ? 'bg-amber-600 text-white'
                              : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {beat.status}
                      </div>
                    </button>

                    <div className="p-2 space-y-1.5 flex-1 flex flex-col">
                      <div className="text-[10.5px] font-semibold text-zinc-100 truncate">
                        {beat.title}
                      </div>
                      <div className="font-mono-tabular text-[9.5px] text-zinc-400">
                        {beat.durationSec.toFixed(2)}s · L {beat.subjectLuma}/{beat.meanLuma}
                        {beat.minClearanceM !== null ? ` · ${beat.minClearanceM}m` : ''}
                      </div>

                      {filteredBeatIssues.length === 0 ? (
                        <div className="text-[10px] text-emerald-400">5/5 samples clean</div>
                      ) : (
                        <div className="space-y-1">
                          {filteredBeatIssues.map((iss) => {
                            const issueKey = `${beat.beatId}:${iss.id}`;
                            const isSelected = activeIssueKey === issueKey;
                            return (
                              <div
                                key={iss.id}
                                className={`rounded border px-1.5 py-1 space-y-1 transition-colors ${
                                  isSelected
                                    ? 'border-cyan-400/80 bg-cyan-950/35'
                                    : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectIssue(
                                      {
                                        key: issueKey,
                                        beatIndex: beat.beatIndex,
                                        beatTitle: beat.title,
                                        issue: iss,
                                      },
                                      false,
                                    )
                                  }
                                  className="w-full text-left cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono-tabular">
                                    <span
                                      className={`font-semibold uppercase ${
                                        iss.severity === 'fail'
                                          ? 'text-rose-400'
                                          : 'text-amber-400'
                                      }`}
                                    >
                                      {categoryLabel(iss.category)}
                                    </span>
                                    <span className="text-zinc-500">
                                      {iss.sampleTimeSec.toFixed(1)}s
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-semibold text-zinc-100 leading-tight">
                                    {iss.title}
                                  </div>
                                  <div className="text-[9.5px] text-zinc-400 leading-tight">
                                    {iss.detail}
                                  </div>
                                </button>
                                {iss.clippingPairId && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleIgnorePair(iss.clippingPairId!)}
                                    className="flex items-center gap-1 text-[9.5px] text-zinc-400 hover:text-zinc-100 cursor-pointer"
                                  >
                                    <EyeOff className="h-2.5 w-2.5" />
                                    <span>Ignore pair</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Episode Clipping Allowlist */}
      {ignoredPairs.length > 0 && (
        <div className="rounded-lg border border-zinc-800 bg-[#151924] p-2.5 space-y-1.5">
          <div className="text-[10.5px] font-semibold text-zinc-200">
            Ignored Clipping Pairs ({ignoredPairs.length})
          </div>
          <div className="space-y-1">
            {ignoredPairs.map((pairId) => (
              <div
                key={pairId}
                className="flex items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950/70 px-2 py-1 text-[10px]"
              >
                <span className="truncate font-mono-tabular text-zinc-300">{pairId}</span>
                <button
                  type="button"
                  onClick={() => onToggleIgnorePair(pairId)}
                  className="text-rose-300 hover:text-rose-200 shrink-0 cursor-pointer"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// Re-export type for convenience in DirectorPanel
export type { QaInspectOverlayPayload };
