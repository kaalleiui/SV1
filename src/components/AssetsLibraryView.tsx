import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Box, Camera, Layers, Music, Pause, Play, Search, Sparkles, Square, User, Volume2 } from 'lucide-react';
import {
  ALL_ASSETS,
  ANIMATION_ASSETS,
  AUDIO_ASSETS,
  CAMERA_ASSETS,
  CHARACTER_ASSETS,
  PROP_ASSETS,
  STAGE_ASSETS,
} from '../story/assetCatalog';
import { AssetCatalogEntry, AssetCategory } from '../story/studioTypes';
import { ScientistExpression, ScientistPose } from '../three/toonCast';
import { SfxEngine } from '../audio/sfxStingers';
import { AssetPreviewCanvas } from './AssetPreviewCanvas';

interface AssetsLibraryViewProps {
  onUseAsset: (asset: AssetCatalogEntry) => void;
}

const CATEGORY_TABS: { id: 'all' | AssetCategory; label: string }[] = [
  { id: 'all', label: 'All Assets' },
  { id: 'stages', label: `Stages (${STAGE_ASSETS.length})` },
  { id: 'props', label: `3D Props (${PROP_ASSETS.length})` },
  { id: 'characters', label: `2.5D Cast (${CHARACTER_ASSETS.length})` },
  { id: 'animations', label: `Animation Sets (${ANIMATION_ASSETS.length})` },
  { id: 'cameras', label: `Camera Moves (${CAMERA_ASSETS.length})` },
  { id: 'audio', label: `BGM & SFX (${AUDIO_ASSETS.length})` },
];

const POSE_OPTIONS: { id: ScientistPose; label: string }[] = [
  { id: 'inspect', label: 'Inspect' },
  { id: 'present', label: 'Present' },
  { id: 'point_up', label: 'Eureka' },
  { id: 'drop_jaw', label: 'Shocked' },
  { id: 'lift', label: 'Gym Lift' },
  { id: 'bench_press', label: 'Bench Press' },
  { id: 'deadlift', label: 'Deadlift' },
  { id: 'punch', label: 'Gym Punch' },
  { id: 'stretch', label: 'Stretch' },
  { id: 'cardio_run', label: 'Cardio Run' },
  { id: 'yoga_bend', label: 'Yoga Bend' },
  { id: 'walk', label: 'Walk In' },
  { id: 'phone_check', label: 'Phone Check' },
  { id: 'look_around', label: 'Look Around' },
  { id: 'sneak_photo', label: 'Sneak Photo' },
  { id: 'flee_run', label: 'Flee Run' },
  { id: 'shoulder_roll', label: 'Shoulder Roll' },
  { id: 'leg_stretch', label: 'Leg Stretch' },
  { id: 'log_roll', label: 'Log Roll' },
  { id: 'pack_mat', label: 'Pack Mat' },
  { id: 'head_shake', label: 'Head Shake' },
  { id: 'lat_pulldown', label: 'Lat Pulldown' },
  { id: 'elliptical_stride', label: 'Elliptical Stride' },
  { id: 'pec_fly', label: 'Pec Fly Machine' },
  { id: 'phone_zombie_walk', label: 'Phone Zombie Walk' },
  { id: 'collar_shock', label: 'Collar Shock' },
  { id: 'lightning_strike', label: 'Lightning Strike' },
  { id: 'smug_stroll', label: 'Smug Stroll' },
  { id: 'reveal_laugh', label: 'Reveal Laugh' },
  { id: 'sit_sofa', label: 'Sit Sofa (Watch TV)' },
  { id: 'look_sky', label: 'Look Up at Sky' },
  { id: 'chat_talk', label: 'Chat (Speaking)' },
  { id: 'chat_listen', label: 'Chat (Listening)' },
  { id: 'face_stare', label: 'Face-to-Face Stare' },
  { id: 'overhead_press', label: 'Overhead Press' },
  { id: 'squat_heavy', label: 'Heavy Squat' },
  { id: 'spot_barbell', label: 'Trainer Spot' },
  { id: 'pushup', label: 'Floor Push-Up' },
  { id: 'chug_soda', label: 'Chug 2L Soda' },
  { id: 'panic_head', label: 'Panic Clutch Head' },
  { id: 'stomach_ache', label: 'Stomach Ache' },
  { id: 'sit_bench_pant', label: 'Sit Bench Panting' },
  { id: 'write_clipboard', label: 'Write Clipboard' },
  { id: 'blown_back', label: 'Blown Back' },
  { id: 'arms_crossed', label: 'Arms Crossed' },
  { id: 'thumbs_up', label: 'Thumbs Up' },
  { id: 'wave_casual', label: 'Casual Wave' },
  { id: 'lazy_lounge', label: 'Lazy Lounge' },
  { id: 'shield_eyes', label: 'Shield Eyes' },
  { id: 'flex_bicep', label: 'Flex Bicep' },
  { id: 'chug_soda_wild', label: 'Chug Soda (Ragdoll)' },
  { id: 'pat_shoulder', label: 'Pat Shoulder' },
  { id: 'vomit_bucket', label: 'Vomit Bucket' },
];

const EXPRESSION_OPTIONS: { id: 'auto' | ScientistExpression; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'happy', label: 'Happy' },
  { id: 'focused', label: 'Focused' },
  { id: 'strained', label: 'Strained' },
  { id: 'hyped', label: 'Hyped' },
  { id: 'exhausted', label: 'Exhausted' },
  { id: 'shocked', label: 'Shocked' },
  { id: 'eureka', label: 'Eureka' },
];

export const AssetsLibraryView: React.FC<AssetsLibraryViewProps> = ({ onUseAsset }) => {
  const [category, setCategory] = useState<'all' | AssetCategory>('all');
  const [search, setSearch] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<AssetCatalogEntry>(ALL_ASSETS[0]);
  const [charPose, setCharPose] = useState<ScientistPose>('inspect');
  const [charExpr, setCharExpr] = useState<'auto' | ScientistExpression>('auto');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [isAudioPlaying, setIsAudioPlaying] = useState<boolean>(false);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const auditionRef = useRef<SfxEngine | null>(null);

  useEffect(() => {
    auditionRef.current = new SfxEngine();
    return () => {
      auditionRef.current?.dispose();
      auditionRef.current = null;
    };
  }, []);

  useEffect(() => {
    auditionRef.current?.stopBgm();
    setIsAudioPlaying(false);
  }, [selectedAsset.id]);

  const handleToggleAudition = () => {
    const engine = auditionRef.current;
    if (!engine || !selectedAsset.audioAsset) return;
    if (isAudioPlaying) {
      engine.stopBgm();
      setIsAudioPlaying(false);
      return;
    }
    setIsAudioPlaying(true);
    engine.auditionAudioAsset({
      kind: selectedAsset.audioAsset.kind,
      bgmId: selectedAsset.audioAsset.bgmId,
      sfxId: selectedAsset.audioAsset.sfxId,
      onEnded: () => setIsAudioPlaying(false),
    });
    setAnalyserNode(engine.getAnalyser());
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_ASSETS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const iconForCategory = (cat: AssetCategory, entry?: AssetCatalogEntry) => {
    switch (cat) {
      case 'stages':
        return <Layers className="h-4 w-4 text-emerald-400" />;
      case 'props':
        return <Box className="h-4 w-4 text-amber-400" />;
      case 'characters':
        return <User className="h-4 w-4 text-cyan-400" />;
      case 'animations':
        return <Activity className="h-4 w-4 text-orange-400" />;
      case 'cameras':
        return <Camera className="h-4 w-4 text-violet-400" />;
      case 'audio':
        return entry?.audioAsset?.kind === 'sfx' ? (
          <Volume2 className="h-4 w-4 text-amber-400" />
        ) : (
          <Music className="h-4 w-4 text-rose-400" />
        );
    }
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-6xl flex-col gap-5 overflow-hidden px-5 py-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-white">
            Assets Library
          </h2>
          <p className="text-xs text-zinc-400">
            Browse reusable 3D stages, props, 4-angle cast, camera moves, dramatic BGM &amp; tension SFX.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search stages, props, BGM, SFX..."
            className="w-full rounded-lg border border-zinc-800 bg-[#12151e] py-1.5 pr-3 pl-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/70 focus:outline-none"
          />
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 pb-3">
        {CATEGORY_TABS.map((t) => {
          const active = category === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setCategory(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Split Workspace: Grid Catalog + Live 3D Turntable Inspector */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-[1fr_390px]">
        {/* Scrollable Grid */}
        <div className="overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-zinc-800 bg-[#12151e] text-center">
              <p className="text-sm font-medium text-zinc-300">No assets match "{search}"</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                }}
                className="mt-2 text-xs text-emerald-400 hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filtered.map((item) => {
                const isSelected = selectedAsset.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedAsset(item)}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-emerald-500/70 bg-[#171c28]'
                        : 'border-zinc-800 bg-[#12151e] hover:border-zinc-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs font-semibold text-white truncate">
                          {iconForCategory(item.category, item)}
                          <span className="truncate">{item.name}</span>
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-zinc-400 truncate">
                        {item.subtitle}
                      </p>
                      <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-zinc-300">
                        {item.description}
                      </p>
                    </div>
                    <div className="mt-3 pt-2 border-t border-zinc-800/80 font-mono-tabular text-[10px] text-zinc-400 truncate">
                      {item.meta}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Live 3D Turntable Inspector */}
        <aside className="flex flex-col overflow-hidden rounded-xl border border-zinc-800 bg-[#12151e]">
          <div className="relative h-64 w-full border-b border-zinc-800 bg-[#0f131d]">
            <AssetPreviewCanvas
              asset={selectedAsset}
              characterPose={charPose}
              characterExpression={charExpr as ScientistExpression}
              autoSpin={autoSpin}
              audioAnalyser={analyserNode}
              isAudioPlaying={isAudioPlaying}
            />
            <button
              type="button"
              onClick={() => setAutoSpin((v) => !v)}
              title={autoSpin ? 'Pause turntable spin' : 'Resume turntable spin'}
              className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border border-zinc-700 bg-[#12151e] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
            >
              {autoSpin ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span>{autoSpin ? 'Spinning' : 'Orbit'}</span>
            </button>
          </div>

          <div className="flex flex-1 flex-col justify-between p-4">
            <div className="space-y-3">
              <div>
                <div className="flex items-center gap-2">
                  {iconForCategory(selectedAsset.category, selectedAsset)}
                  <h3 className="font-display text-base font-bold text-white">
                    {selectedAsset.name}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">{selectedAsset.subtitle}</p>
              </div>

              <p className="text-xs leading-relaxed text-zinc-300">
                {selectedAsset.description}
              </p>

              <div className="font-mono-tabular text-[11px] text-zinc-400">
                {selectedAsset.meta}
              </div>

              {selectedAsset.category === 'audio' && selectedAsset.audioAsset && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-zinc-300">
                      Mood: <span className="text-rose-300">{selectedAsset.audioAsset.mood}</span>
                    </span>
                    <span className="font-mono-tabular text-zinc-400">
                      {selectedAsset.audioAsset.bpm
                        ? `${selectedAsset.audioAsset.bpm} BPM · ${selectedAsset.audioAsset.durationPreviewSec}s loop`
                        : `${selectedAsset.audioAsset.durationPreviewSec.toFixed(1)}s stinger`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleAudition}
                    className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      isAudioPlaying
                        ? 'border-rose-400/70 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                        : 'border-zinc-700 bg-zinc-900 text-white hover:border-rose-400/60 hover:bg-zinc-800'
                    }`}
                  >
                    {isAudioPlaying ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" />
                        <span>Stop Preview</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>
                          {selectedAsset.audioAsset.kind === 'bgm'
                            ? 'Play BGM Preview'
                            : 'Play Sound Effect'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {selectedAsset.formula && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-2 font-mono-tabular text-[11px] text-cyan-300">
                  {selectedAsset.formula}
                </div>
              )}

              {selectedAsset.category === 'characters' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-zinc-400">
                      Test Turnaround Pose
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {POSE_OPTIONS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setCharPose(p.id)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                            charPose === p.id
                              ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-medium text-zinc-400">
                      Test Facial Expression
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {EXPRESSION_OPTIONS.map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => setCharExpr(ex.id)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                            charExpr === ex.id
                              ? 'border-orange-500/70 bg-orange-500/15 text-orange-200'
                              : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {ex.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onUseAsset(selectedAsset)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Use in New Short</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
