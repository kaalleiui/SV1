import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Loader2, Mic, Sparkles, Wand2, X } from 'lucide-react';
import {
  BgmPresetId,
  CameraPresetId,
  CharacterAppearance,
  HeldPropId,
  ModularLightMood,
  PropAssetId,
  SfxPresetId,
  ShortProject,
  StagePalette,
  StageThemeId,
  StudioSceneBeat,
  VoiceName,
  mapLightMoodToPresetKey,
} from '../story/studioTypes';
import {
  ALL_PROP_IDS,
  BGM_OPTIONS,
  CAMERA_ASSETS,
  CHARACTER_PRESETS,
  PROP_ASSETS,
  SFX_OPTIONS,
  STAGE_ASSETS,
  STAGE_PALETTES,
  getCharacterPreset,
} from '../story/assetCatalog';
import { createEmptyOverrides, DEFAULT_APP_PREFERENCES } from '../story/directorStore';
import {
  alignScenesAndWordsToAudio,
  alignScenesWithSpeechWindows,
  base64WavToBlob,
  decodeAudioBlob,
  SpeechWindow,
} from '../audio/rmsSync';
import { ScientistExpression, ScientistPose } from '../three/toonCast';

export interface NewShortPrefill {
  stageTheme?: StageThemeId;
  characterPresetId?: string;
  propIds?: PropAssetId[];
  cameraPreset?: CameraPresetId;
  bgmTrackId?: BgmPresetId;
  sfxId?: SfxPresetId;
}

interface NewShortModalProps {
  open: boolean;
  prefill?: NewShortPrefill | null;
  onClose: () => void;
  onProjectCreated: (project: ShortProject) => void;
}

interface GeneratedSceneDraft {
  title: string;
  phrase: string;
  emphasisWords: string[];
  cameraPreset: CameraPresetId;
  cameraMove: string;
  mathFormula: string;
  lightMood: ModularLightMood;
  lightingLabel: string;
  expression: ScientistExpression;
  pose: ScientistPose;
  heldProp: HeldPropId;
  sfxId?: SfxPresetId;
  impactSfxId?: SfxPresetId;
  facingYaw: number;
  showHat: boolean;
  flashOnEnter: boolean;
  hasImpact: boolean;
}

interface GeneratedScriptDraft {
  title: string;
  topic: string;
  language: string;
  stageTheme: StageThemeId;
  characterPresetId: string;
  signTitle: string;
  signSubtitle: string;
  voiceStyle: string;
  bgmTrackId: BgmPresetId;
  propIds: PropAssetId[];
  palette: StagePalette;
  scenes: GeneratedSceneDraft[];
}

const VOICES: { id: VoiceName; label: string }[] = [
  { id: 'Puck', label: 'Puck · Energetic' },
  { id: 'Charon', label: 'Charon · Deep' },
  { id: 'Kore', label: 'Kore · Clear' },
  { id: 'Fenrir', label: 'Fenrir · Bold' },
  { id: 'Zephyr', label: 'Zephyr · Warm' },
];

const VALID_CAMERA_PRESETS = new Set<CameraPresetId>(
  CAMERA_ASSETS.map((asset) => asset.cameraPresetId!),
);

const FAST_ALT_CAMERA_ROTATION: CameraPresetId[] = [
  'jump_punch_in',
  'whip_pan_fast',
  'dutch_sweep',
  'tight_over_shoulder',
  'top_down_insert',
  'reaction_closeup',
  'dolly_zoom',
  'hero_low_angle',
];

const QUICK_IDEAS = [
  'Why the sky turns red during sunset (Rayleigh scattering)',
  'Kisah penemuan kopi di Ethiopia secara tidak sengaja',
  'Kenapa otot membesar saat latihan beban di gym? (Hypertrophy)',
  'How black holes bend light and slow down time',
];

export const NewShortModal: React.FC<NewShortModalProps> = ({
  open,
  prefill,
  onClose,
  onProjectCreated,
}) => {
  const [step, setStep] = useState<'brief' | 'review'>('brief');
  const [topic, setTopic] = useState('');
  const [useCustomScript, setUseCustomScript] = useState(false);
  const [customScript, setCustomScript] = useState('');
  const [language, setLanguage] = useState<'Indonesian' | 'English' | 'Auto'>('Indonesian');
  const [targetDurationSec, setTargetDurationSec] = useState<number>(30);
  const [voiceName, setVoiceName] = useState<VoiceName>('Puck');
  const [preferredStage, setPreferredStage] = useState<'auto' | StageThemeId>('auto');
  const [preferredChar, setPreferredChar] = useState<string>('auto');
  const [preferredProps, setPreferredProps] = useState<PropAssetId[]>([]);
  const [preferredBgm, setPreferredBgm] = useState<'auto' | BgmPresetId>('auto');
  const [folder, setFolder] = useState<string>('');

  const [generatingScript, setGeneratingScript] = useState(false);
  const [synthesizingVoice, setSynthesizingVoice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState<GeneratedScriptDraft | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (prefill?.stageTheme && prefill.stageTheme !== 'penicillin_lab') {
      setPreferredStage(prefill.stageTheme);
    } else {
      setPreferredStage('auto');
    }
    if (prefill?.characterPresetId) {
      setPreferredChar(prefill.characterPresetId);
    } else {
      setPreferredChar('auto');
    }
    if (prefill?.propIds && prefill.propIds.length > 0) {
      setPreferredProps(prefill.propIds.slice(0, 3));
    } else {
      setPreferredProps([]);
    }
    if (prefill?.bgmTrackId) {
      setPreferredBgm(prefill.bgmTrackId);
    } else {
      setPreferredBgm('auto');
    }
  }, [open, prefill]);

  if (!open) return null;

  const toggleProp = (pid: PropAssetId) => {
    setPreferredProps((prev) => {
      if (prev.includes(pid)) return prev.filter((p) => p !== pid);
      if (prev.length >= 3) return [...prev.slice(1), pid];
      return [...prev, pid];
    });
  };

  const handleGenerateScript = async () => {
    setErrorMsg(null);
    if (!topic.trim() && (!useCustomScript || !customScript.trim())) {
      setErrorMsg('Enter a short topic or paste a narration script first.');
      return;
    }

    setGeneratingScript(true);
    try {
      const resp = await fetch('/api/studio/generate-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim() || 'Custom Animated Short',
          customScript: useCustomScript ? customScript.trim() : undefined,
          language,
          targetDurationSec,
          preferredStageTheme: preferredStage,
          preferredCharacterPreset: preferredChar,
          preferredProps,
          preferredBgmTrack: preferredBgm,
          preferredCameraPreset: prefill?.cameraPreset,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Failed to generate script.');
      }

      const validThemes = new Set<StageThemeId>([
        'science_lab',
        'cozy_desk',
        'city_street',
        'ocean_deck',
        'gym',
        'gym_studio',
        'minimal_stage',
      ]);
      const stageTheme: StageThemeId = validThemes.has(data.stageTheme)
        ? data.stageTheme
        : preferredStage !== 'auto'
          ? preferredStage
          : 'science_lab';

      const validBgmIds = new Set<BgmPresetId>(BGM_OPTIONS.map((b) => b.id));
      const bgmTrackId: BgmPresetId =
        preferredBgm !== 'auto'
          ? preferredBgm
          : validBgmIds.has(data.bgmTrackId)
            ? data.bgmTrackId
            : 'bgm_dark_tension';

      const validProps = Array.isArray(data.propIds)
        ? (data.propIds as PropAssetId[]).filter((p) => ALL_PROP_IDS.includes(p)).slice(0, 3)
        : [];

      const rawScenes: GeneratedSceneDraft[] = Array.isArray(data.scenes) ? data.scenes : [];
      let prevPreset: CameraPresetId | null = null;
      const normalizedScenes: GeneratedSceneDraft[] = rawScenes.map((sc, idx) => {
        const rawPreset = sc.cameraPreset as CameraPresetId;
        let cameraPreset: CameraPresetId = VALID_CAMERA_PRESETS.has(rawPreset)
          ? rawPreset
          : FAST_ALT_CAMERA_ROTATION[idx % FAST_ALT_CAMERA_ROTATION.length];
        if (idx === 0 && prefill?.cameraPreset && VALID_CAMERA_PRESETS.has(prefill.cameraPreset)) {
          cameraPreset = prefill.cameraPreset;
        }
        if (prevPreset && cameraPreset === prevPreset) {
          const altIdx = FAST_ALT_CAMERA_ROTATION.findIndex((p) => p !== prevPreset);
          const fallback =
            FAST_ALT_CAMERA_ROTATION[(idx + (altIdx >= 0 ? altIdx : 0)) % FAST_ALT_CAMERA_ROTATION.length];
          cameraPreset = fallback === prevPreset ? 'whip_pan_fast' : fallback;
        }
        prevPreset = cameraPreset;
        return {
          ...sc,
          cameraPreset,
        };
      });

      const safeDraft: GeneratedScriptDraft = {
        title: String(data.title || topic.trim() || 'Untitled Short'),
        topic: String(data.topic || topic.trim()),
        language: String(data.language || language),
        stageTheme,
        characterPresetId: getCharacterPreset(data.characterPresetId).id,
        signTitle: String(data.signTitle || data.title || 'SHORTS STUDIO').slice(0, 18),
        signSubtitle: String(data.signSubtitle || data.language || 'STORY').slice(0, 24),
        voiceStyle: String(
          data.voiceStyle || 'Expressive, clear, rhythmic animated storyteller',
        ),
        bgmTrackId,
        propIds: validProps.length > 0 ? validProps : ['laptop', 'coffee_mug'],
        palette: data.palette ?? STAGE_PALETTES[stageTheme],
        scenes: normalizedScenes,
      };
      if (safeDraft.scenes.length === 0) {
        throw new Error('No scenes were returned. Please try again.');
      }
      setDraft(safeDraft);
      setStep('review');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Script generation failed.');
    } finally {
      setGeneratingScript(false);
    }
  };

  const handleSynthesizeAndSave = async () => {
    if (!draft) return;
    setErrorMsg(null);
    setSynthesizingVoice(true);

    try {
      const fullNarration = draft.scenes.map((s) => s.phrase.trim()).join(' ');
      const resp = await fetch('/api/studio/generate-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: fullNarration,
          voiceName,
          style: draft.voiceStyle,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'Voiceover generation failed.');
      }

      const wavBlob = base64WavToBlob(data.audioBase64, data.mimeType || 'audio/wav');
      const audioBuffer = await decodeAudioBlob(wavBlob);

      const validSfx = new Set<SfxPresetId>(SFX_OPTIONS.map((s) => s.id));
      const rawBeats: Omit<StudioSceneBeat, 'start' | 'end'>[] = draft.scenes.map((sc, idx) => ({
        id: idx + 1,
        title: sc.title || `${idx + 1}. Scene`,
        phrase: sc.phrase,
        emphasisWords: sc.emphasisWords ?? [],
        cameraMove: sc.cameraMove || sc.cameraPreset,
        mathFormula: sc.mathFormula || `${sc.cameraPreset}(u)`,
        lightPreset: mapLightMoodToPresetKey(sc.lightMood),
        lightingLabel: sc.lightingLabel || sc.lightMood,
        flashOnEnter: Boolean(sc.flashOnEnter),
        cameraPreset: sc.cameraPreset,
        lightMood: sc.lightMood,
        expression: sc.expression,
        pose: sc.pose,
        heldProp: sc.heldProp,
        sfxId:
          idx === draft.scenes.length - 1 && prefill?.sfxId
            ? prefill.sfxId
            : sc.sfxId && validSfx.has(sc.sfxId)
              ? sc.sfxId
              : undefined,
        impactSfxId:
          sc.impactSfxId && validSfx.has(sc.impactSfxId)
            ? sc.impactSfxId
            : sc.hasImpact
              ? prefill?.sfxId ?? 'sfx_boom_hit'
              : undefined,
        facingYaw: typeof sc.facingYaw === 'number' ? sc.facingYaw : 0.22,
        showHat: Boolean(sc.showHat),
      }));

      let speechWindows: SpeechWindow[] | null = null;
      try {
        const alignResp = await fetch('/api/studio/align-audio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: data.audioBase64,
            mimeType: data.mimeType || 'audio/wav',
            durationSec: audioBuffer.duration,
            clauses: rawBeats.map((b, idx) => ({ index: idx + 1, phrase: b.phrase })),
          }),
        });
        if (alignResp.ok) {
          const alignJson = (await alignResp.json()) as { segments?: SpeechWindow[] };
          if (Array.isArray(alignJson.segments) && alignJson.segments.length > 0) {
            speechWindows = alignJson.segments;
          }
        }
      } catch {
        // Fallback to RMS alignment below if Gemini alignment endpoint is unavailable
      }

      const synced = speechWindows
        ? alignScenesWithSpeechWindows(audioBuffer, rawBeats, speechWindows)
        : alignScenesAndWordsToAudio(audioBuffer, rawBeats);
      // Set impact timestamps proportionally for beats flagged with impact
      synced.scenes.forEach((sc, idx) => {
        if (draft.scenes[idx]?.hasImpact) {
          sc.impactAt = Number((sc.start + (sc.end - sc.start) * 0.45).toFixed(3));
        }
      });

      const now = new Date().toISOString();
      const charPreset: CharacterAppearance = getCharacterPreset(draft.characterPresetId);
      const newProject: ShortProject = {
        id: `short-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: draft.title,
        topic: draft.topic,
        folder: folder.trim() || undefined,
        language: draft.language,
        createdAt: now,
        updatedAt: now,
        isBuiltIn: false,
        stageTheme: draft.stageTheme,
        palette: STAGE_PALETTES[draft.stageTheme] ?? draft.palette,
        signTitle: draft.signTitle,
        signSubtitle: draft.signSubtitle,
        propIds: draft.propIds,
        character: charPreset,
        voiceName,
        voiceStyle: draft.voiceStyle,
        bgmTrackId: draft.bgmTrackId,
        bgmVolume: 0.28,
        sfxVolume: 0.8,
        durationSec: synced.durationSec,
        audioSource: { kind: 'blob', blob: wavBlob },
        scenes: synced.scenes,
        wordTimings: synced.wordTimings,
        directorOverrides: createEmptyOverrides(),
        appPreferences: { ...DEFAULT_APP_PREFERENCES },
      };

      onProjectCreated(newProject);
      setStep('brief');
      setDraft(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Voiceover synthesis failed.');
    } finally {
      setSynthesizingVoice(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151e] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-bold text-white">
              {step === 'brief' ? 'New Animated Short · AI Brief' : 'Review & Edit Scene Plan'}
            </h2>
          </div>
          <button
            type="button"
            disabled={generatingScript || synthesizingVoice}
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {step === 'brief' && (
            <>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Story Idea or Topic
                </label>
                <textarea
                  rows={3}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Example: Explain how Alexander Fleming discovered penicillin, or tell a fun 30s science myth..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500/70 focus:outline-none"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {QUICK_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => setTopic(idea)}
                      className="rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer text-left"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCustomScript}
                    onChange={(e) => setUseCustomScript(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                  <span>Provide custom narration script (optional)</span>
                </label>
                {useCustomScript && (
                  <textarea
                    rows={3}
                    value={customScript}
                    onChange={(e) => setCustomScript(e.target.value)}
                    placeholder="Paste your exact narration text to segment across 3D scenes..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500/70 focus:outline-none"
                  />
                )}
              </div>

              {/* Language / Duration / Voice */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Language</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as 'Indonesian' | 'English' | 'Auto')}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="Indonesian">Indonesian</option>
                    <option value="English">English</option>
                    <option value="Auto">Auto Detect</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Target Length</span>
                  <select
                    value={targetDurationSec}
                    onChange={(e) => setTargetDurationSec(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value={20}>~20s · Quick Hook</option>
                    <option value={32}>~32s · Standard Short</option>
                    <option value={48}>~48s · Deep Explainer</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Narrator Voice</span>
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value as VoiceName)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    {VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Stage & Character Override */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">3D Stage Theme</span>
                  <select
                    value={preferredStage}
                    onChange={(e) => setPreferredStage(e.target.value as 'auto' | StageThemeId)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="auto">Auto-Pick Best Stage</option>
                    {STAGE_ASSETS.filter((s) => s.stageThemeId !== 'penicillin_lab').map((s) => (
                      <option key={s.id} value={s.stageThemeId}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">2.5D Cast Preset</span>
                  <select
                    value={preferredChar}
                    onChange={(e) => setPreferredChar(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="auto">Auto-Pick Character</option>
                    {CHARACTER_PRESETS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Dramatic BGM Preset</span>
                  <select
                    value={preferredBgm}
                    onChange={(e) => setPreferredBgm(e.target.value as 'auto' | BgmPresetId)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="auto">Auto-Pick Matching BGM</option>
                    {BGM_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label} · {b.mood}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-zinc-400">Gallery Folder (optional, e.g. cerita gym)</span>
                  <input
                    type="text"
                    value={folder}
                    onChange={(e) => setFolder(e.target.value)}
                    placeholder="cerita gym"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                </label>
              </div>

              {/* Optional Props Multi-Select */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">
                  Featured 3D Props (optional · up to 3)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PROP_ASSETS.map((pa) => {
                    const pid = pa.propId!;
                    const selected = preferredProps.includes(pid);
                    return (
                      <button
                        key={pa.id}
                        type="button"
                        onClick={() => toggleProp(pid)}
                        className={`flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          selected
                            ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" />}
                        <span>{pa.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 'review' && draft && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[11px] text-zinc-400">Short Title</span>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Stage Signboard</span>
                  <input
                    type="text"
                    value={draft.signTitle}
                    onChange={(e) => setDraft({ ...draft, signTitle: e.target.value })}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">3D Stage</span>
                  <select
                    value={draft.stageTheme}
                    onChange={(e) =>
                      setDraft({ ...draft, stageTheme: e.target.value as StageThemeId })
                    }
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {STAGE_ASSETS.filter((s) => s.stageThemeId !== 'penicillin_lab').map((s) => (
                      <option key={s.id} value={s.stageThemeId}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">2.5D Cast</span>
                  <select
                    value={draft.characterPresetId}
                    onChange={(e) => setDraft({ ...draft, characterPresetId: e.target.value })}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {CHARACTER_PRESETS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-zinc-400">BGM Track</span>
                  <select
                    value={draft.bgmTrackId}
                    onChange={(e) => setDraft({ ...draft, bgmTrackId: e.target.value as BgmPresetId })}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    {BGM_OPTIONS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Generated Scene Beats ({draft.scenes.length})</span>
                  <span>Edit spoken narration or camera moves before voice synthesis</span>
                </div>
                <div className="space-y-2.5">
                  {draft.scenes.map((sc, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-emerald-300 truncate">
                          {idx + 1}. {sc.title}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-zinc-400 shrink-0">
                          {sc.cameraPreset} · {sc.expression}
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        value={sc.phrase}
                        onChange={(e) => {
                          const next = [...draft.scenes];
                          next[idx] = { ...sc, phrase: e.target.value };
                          setDraft({ ...draft, scenes: next });
                        }}
                        className="w-full rounded-lg border border-zinc-800 bg-[#0d1018] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-emerald-500/70 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-zinc-800 px-5 py-3.5">
          {step === 'review' ? (
            <button
              type="button"
              disabled={synthesizingVoice}
              onClick={() => setStep('brief')}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Edit Brief</span>
            </button>
          ) : (
            <span className="text-[11px] text-zinc-500">
              Powered by Gemini Script &amp; Voiceover Synthesis
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={generatingScript || synthesizingVoice}
              onClick={onClose}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>

            {step === 'brief' ? (
              <button
                type="button"
                disabled={generatingScript}
                onClick={handleGenerateScript}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
              >
                {generatingScript ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Planning Scenes...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Generate Script &amp; Scenes</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={synthesizingVoice}
                onClick={handleSynthesizeAndSave}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
              >
                {synthesizingVoice ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Synthesizing Voiceover...</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    <span>Generate Voiceover &amp; Open Studio</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
