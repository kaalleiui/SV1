import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

function createAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseWavDurationSec(wavBuf: Buffer): number | null {
  try {
    if (wavBuf.length < 44) return null;
    const riff = wavBuf.toString('ascii', 0, 4);
    const wave = wavBuf.toString('ascii', 8, 12);
    if (riff !== 'RIFF' || wave !== 'WAVE') return null;

    let offset = 12;
    let byteRate = 0;
    let dataSize = 0;
    while (offset + 8 <= wavBuf.length) {
      const chunkId = wavBuf.toString('ascii', offset, offset + 4);
      const chunkSize = wavBuf.readUInt32LE(offset + 4);
      if (chunkId === 'fmt ' && offset + 24 <= wavBuf.length) {
        byteRate = wavBuf.readUInt32LE(offset + 16);
      } else if (chunkId === 'data') {
        dataSize = chunkSize;
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    if (byteRate > 0 && dataSize > 0) {
      return Number((dataSize / byteRate).toFixed(3));
    }
    return null;
  } catch {
    return null;
  }
}

interface GenerateScriptBody {
  topic?: string;
  customScript?: string;
  language?: string;
  targetDurationSec?: number;
  preferredStageTheme?: string;
  preferredCharacterPreset?: string;
  preferredProps?: string[];
  preferredBgmTrack?: string;
  preferredCameraPreset?: string;
  tone?: string;
}

interface GenerateVoiceBody {
  text?: string;
  voiceName?: string;
  style?: string;
}

interface AlignAudioClause {
  index: number;
  phrase: string;
}

interface AlignAudioBody {
  audioBase64?: string;
  mimeType?: string;
  durationSec?: number;
  clauses?: AlignAudioClause[];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.post('/api/studio/generate-script', async (req, res) => {
    try {
      const body = (req.body ?? {}) as GenerateScriptBody;
      const topic = (body.topic ?? '').trim();
      const customScript = (body.customScript ?? '').trim();
      if (!topic && !customScript) {
        res.status(400).json({ error: 'Please provide a topic or a custom narration script.' });
        return;
      }

      const language = (body.language ?? 'Indonesian').trim();
      const targetDurationSec = Math.max(15, Math.min(60, Number(body.targetDurationSec ?? 32)));
      const sceneCount = Math.max(10, Math.min(26, Math.round(targetDurationSec / 1.85)));
      const tone = (body.tone ?? 'energetic educational storyteller').trim();

      const ai = createAiClient();

      const promptLines = [
        `Create a vertical 9:16 2.5D animated cartoon short plan with Fast Shorts pacing (1.4 to 2.2 seconds per cut).`,
        topic ? `Topic / Idea: ${topic}` : '',
        customScript
          ? `Use and split this EXACT narration script cleanly into ${sceneCount} short visual beats (1 short spoken clause per beat) without dropping or altering key sentences:\n${customScript}`
          : `Write a punchy, high-retention spoken narration script suitable for ~${targetDurationSec} seconds in ${language}. Keep each beat's phrase to 1 short clause (4-9 words max) so cuts stay fast (1.4-2.2s each).`,
        `Tone: ${tone}.`,
        `Target scene count: ${sceneCount} sequential scene beats.`,
        `Pacing rules: Scenes 1-2 MUST form a fast <3s opening hook (e.g. "whip_pan_fast" or "dutch_sweep" into "jump_punch_in"). NEVER repeat the exact same cameraPreset on two consecutive scenes. Prioritize "jump_punch_in" and "whip_pan_fast" on reveals, transitions, and tension spikes.`,
        body.preferredCameraPreset
          ? `Feature cameraPreset "${body.preferredCameraPreset}" prominently (including opening or climax beats).`
          : '',
        body.preferredStageTheme && body.preferredStageTheme !== 'auto'
          ? `Required stageTheme: "${body.preferredStageTheme}".`
          : `Choose the best matching stageTheme from: "science_lab", "cozy_desk", "city_street", "ocean_deck", "gym", "gym_studio", "minimal_stage".`,
        body.preferredCharacterPreset && body.preferredCharacterPreset !== 'auto'
          ? `Required characterPresetId: "${body.preferredCharacterPreset}".`
          : `Choose the best matching characterPresetId from: "scientist_classic", "tech_creator", "detective_noir", "captain_voyager", "chef_maestro", "cosmic_explorer", "street_reporter", "professor_owl", "gym_coach", "gym_girl_mc", "gym_log_guy", "gym_stalker", "gym_extra_emerald", "gym_extra_orange", "gym_extra_violet", "gym_extra_gold".`,
        Array.isArray(body.preferredProps) && body.preferredProps.length > 0
          ? `Include these preferred props in propIds (up to 3 total): ${body.preferredProps.join(', ')}.`
          : `Pick 2 or 3 matching 3D props for propIds from: "microscope", "petri_dish", "dish_stack", "penicillin_vial", "laptop", "coffee_mug", "chalkboard", "spyglass", "ship_wheel", "streetlamp", "holo_cube", "dumbbell_rack", "treadmill", "punching_bag", "gym_mat", "weight_bench", "kettlebell_weights", "elliptical", "lat_pulldown", "pec_deck", "barbell_stand", "large_wall_mirror", "glass_door", "phone_tripod", "yoga_mat_flat", "long_gym_mat", "rolled_gym_mat".`,
        body.preferredBgmTrack && body.preferredBgmTrack !== 'auto'
          ? `Required bgmTrackId: "${body.preferredBgmTrack}".`
          : `Choose the best matching bgmTrackId from: "bgm_dark_tension" (thriller/suspense/horror/creepy), "bgm_creepy_stalker" (stalker/horror/eerie dread), "bgm_epic_drama" (dramatic climax/twists), "bgm_gym_hype" (energetic workout), "bgm_warm_story" (educational/documentary), "none".`,
        `Each scene beat must pick:`,
        `- cameraPreset from: "dutch_sweep", "orbital_glide", "dolly_zoom", "crane_rise", "pendulum_arc", "reaction_closeup", "hero_low_angle", "jump_punch_in", "whip_pan_fast", "tight_over_shoulder", "top_down_insert"`,
        `- lightMood from: "morning_day", "golden_hour", "cool_mystery", "cyber_glow", "sunset_drama", "spotlight_hero"`,
        `- expression from: "focused", "happy", "shocked", "thinking", "eureka", "proud", "strained", "hyped", "exhausted"`,
        `- pose from: "inspect", "stack", "rush", "drop_jaw", "scratch", "point_up", "present", "lift", "bench_press", "deadlift", "punch", "stretch", "cardio_run", "yoga_bend", "phone_check", "sneak_photo", "look_around", "flee_run", "walk", "shoulder_roll", "leg_stretch", "log_roll", "pack_mat", "head_shake", "lat_pulldown", "elliptical_stride", "pec_fly"`,
        `- heldProp from: "none", "magnifier", "suitcase", "mug", "penicillin", "laptop", "spyglass", "microphone", "flashlight", "dumbbell", "barbell", "smartphone", "rolled_mat"`,
        `- sfxId (beat enter SFX) from: "none", "sfx_boom_hit", "sfx_riser_tension", "sfx_heartbeat_thump", "sfx_sting_violin", "sfx_camera_shutter", "sfx_footsteps_tense", "sfx_whoosh_dark", "sfx_gasp_chime"`,
        `- impactSfxId (mid-beat impact SFX if hasImpact is true, else "none") from the same SFX list.`,
        `Keep each scene's "phrase" natural to read aloud as continuous voiceover narration (no stage directions inside phrase!).`,
        `Set emphasisWords to 1-3 impactful words that literally appear in that scene's phrase.`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptLines,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are an award-winning vertical 9:16 3D cartoon director and scriptwriter. Output clean structured JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              topic: { type: Type.STRING },
              language: { type: Type.STRING },
              stageTheme: { type: Type.STRING },
              characterPresetId: { type: Type.STRING },
              signTitle: { type: Type.STRING },
              signSubtitle: { type: Type.STRING },
              voiceStyle: { type: Type.STRING },
              bgmTrackId: { type: Type.STRING },
              propIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              palette: {
                type: Type.OBJECT,
                properties: {
                  wall: { type: Type.STRING },
                  floor: { type: Type.STRING },
                  accent: { type: Type.STRING },
                  skyTop: { type: Type.STRING },
                  skyHorizon: { type: Type.STRING },
                },
                required: ['wall', 'floor', 'accent', 'skyTop', 'skyHorizon'],
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    phrase: { type: Type.STRING },
                    emphasisWords: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    cameraPreset: { type: Type.STRING },
                    cameraMove: { type: Type.STRING },
                    mathFormula: { type: Type.STRING },
                    lightMood: { type: Type.STRING },
                    lightingLabel: { type: Type.STRING },
                    expression: { type: Type.STRING },
                    pose: { type: Type.STRING },
                    heldProp: { type: Type.STRING },
                    sfxId: { type: Type.STRING },
                    impactSfxId: { type: Type.STRING },
                    facingYaw: { type: Type.NUMBER },
                    showHat: { type: Type.BOOLEAN },
                    flashOnEnter: { type: Type.BOOLEAN },
                    hasImpact: { type: Type.BOOLEAN },
                  },
                  required: [
                    'title',
                    'phrase',
                    'emphasisWords',
                    'cameraPreset',
                    'cameraMove',
                    'mathFormula',
                    'lightMood',
                    'lightingLabel',
                    'expression',
                    'pose',
                    'heldProp',
                    'sfxId',
                    'impactSfxId',
                    'facingYaw',
                    'showHat',
                    'flashOnEnter',
                    'hasImpact',
                  ],
                },
              },
            },
            required: [
              'title',
              'topic',
              'language',
              'stageTheme',
              'characterPresetId',
              'signTitle',
              'signSubtitle',
              'voiceStyle',
              'bgmTrackId',
              'propIds',
              'palette',
              'scenes',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Script generation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/studio/generate-voice', async (req, res) => {
    try {
      const body = (req.body ?? {}) as GenerateVoiceBody;
      const text = (body.text ?? '').trim();
      if (!text) {
        res.status(400).json({ error: 'Narration text is required for voiceover generation.' });
        return;
      }

      const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const voiceName = allowedVoices.has(body.voiceName ?? '') ? (body.voiceName as string) : 'Puck';
      const style = (body.style ?? 'Engaging, crisp, expressive short-form animated storyteller').trim();

      const ai = createAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'Voiceover synthesis returned no audio data.' });
        return;
      }

      const wavBuf = Buffer.from(base64Audio, 'base64');
      const durationSec = parseWavDurationSec(wavBuf);

      res.json({
        audioBase64: base64Audio,
        mimeType: inlineData?.mimeType || 'audio/wav',
        durationSec,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voiceover generation failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/studio/align-audio', async (req, res) => {
    try {
      const body = (req.body ?? {}) as AlignAudioBody;
      const audioBase64 = (body.audioBase64 ?? '').trim();
      const mimeType = (body.mimeType ?? 'audio/wav').trim();
      const clauses = Array.isArray(body.clauses) ? body.clauses : [];

      if (!audioBase64 || clauses.length === 0) {
        res.status(400).json({
          error: 'audioBase64 and at least one narration clause are required for alignment.',
        });
        return;
      }

      const durationHint =
        typeof body.durationSec === 'number' && Number.isFinite(body.durationSec)
          ? body.durationSec.toFixed(2)
          : 'unknown';

      const clauseListText = clauses
        .map((c) => `${c.index}. "${String(c.phrase ?? '').trim()}"`)
        .join('\n');

      const ai = createAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  data: audioBase64,
                  mimeType: mimeType || 'audio/wav',
                },
              },
              {
                text: [
                  `Listen closely to this spoken voiceover audio (total duration: ${durationHint}s).`,
                  `Identify the exact start and end timestamps (in decimal seconds from 0.00) when each numbered clause below is spoken.`,
                  `Return monotonically non-decreasing intervals matching the exact spoken speech bounds (excluding long silences between sentences):`,
                  clauseListText,
                ].join('\n'),
              },
            ],
          },
        ],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a precision audio-to-transcript forced aligner. Output exact spoken start/end timestamps in seconds as structured JSON.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    index: { type: Type.NUMBER },
                    speechStart: { type: Type.NUMBER },
                    speechEnd: { type: Type.NUMBER },
                  },
                  required: ['index', 'speechStart', 'speechEnd'],
                },
              },
            },
            required: ['segments'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini alignment returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        segments?: { index: number; speechStart: number; speechEnd: number }[];
      };
      if (!Array.isArray(parsed.segments) || parsed.segments.length === 0) {
        res.status(502).json({ error: 'Gemini alignment returned no segments.' });
        return;
      }

      res.json({ segments: parsed.segments });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Audio alignment failed.';
      res.status(500).json({ error: message });
    }
  });

  // In-memory sliding-window rate limiter for video shot analysis (6 req/min per IP)
  const analyzeRateBuckets = new Map<string, number[]>();
  const ANALYZE_RATE_WINDOW_MS = 60_000;
  const ANALYZE_RATE_MAX = 6;
  const ANALYZE_MAX_BODY_BYTES = 4 * 1024 * 1024;
  const ANALYZE_VALID_MOVES = [
    'slow_push_in',
    'crash_zoom',
    'pull_back_reveal',
    'dolly_zoom_vertigo',
    'crane_rise',
    'crane_drop',
    'pedestal_up',
    'pedestal_down',
    'orbit_180',
    'arc_hero',
    'whip_pan_left',
    'whip_pan_right',
    'tracking_parallel',
    'lead_follow',
    'dutch_tilt_roll',
    'low_angle_hero_rise',
    'high_angle_drop',
    'jib_diagonal_sweep',
    'top_down_insert',
    'over_the_shoulder_hold',
    'lock_off_tableau',
    'handheld_breath',
  ];
  const ANALYZE_VALID_MOODS = [
    'morning_day',
    'golden_hour',
    'cool_mystery',
    'cyber_glow',
    'sunset_drama',
    'spotlight_hero',
  ];
  const ANALYZE_VALID_GRADES = [
    'clean_toon',
    'warm_cinema',
    'cool_mystery',
    'sunset_gold',
    'noir_contrast',
  ];

  interface AnalyzeShotInput {
    shotIndex: number;
    startSec: number;
    endSec: number;
    motionScore: number;
    panX: number;
    panY: number;
    zoomDelta: number;
    stripBase64: string;
  }

  app.post('/api/studio/analyze-video-shots', async (req, res) => {
    try {
      const ip =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0].trim()
          : req.ip) || 'local';
      const now = Date.now();
      const recent = (analyzeRateBuckets.get(ip) ?? []).filter(
        (ts) => now - ts < ANALYZE_RATE_WINDOW_MS,
      );
      if (recent.length >= ANALYZE_RATE_MAX) {
        const retrySec = Math.max(
          1,
          Math.ceil((ANALYZE_RATE_WINDOW_MS - (now - recent[0])) / 1000),
        );
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({
          error: `Rate limit reached (max ${ANALYZE_RATE_MAX} analysis batches per minute). Please retry in ${retrySec}s.`,
        });
        return;
      }
      recent.push(now);
      analyzeRateBuckets.set(ip, recent);

      const contentLen = Number(req.headers['content-length'] ?? 0);
      if (Number.isFinite(contentLen) && contentLen > ANALYZE_MAX_BODY_BYTES) {
        res.status(413).json({
          error: 'Batch payload exceeds the 4 MB limit. Please reduce batch size or strip quality.',
        });
        return;
      }

      const body = (req.body ?? {}) as {
        videoTitle?: string;
        totalDurationSec?: number;
        shots?: AnalyzeShotInput[];
      };
      const shots = Array.isArray(body.shots) ? body.shots : [];
      if (shots.length === 0 || shots.length > 12) {
        res.status(400).json({
          error: 'Each analysis request must contain between 1 and 12 shots.',
        });
        return;
      }

      let totalBase64Bytes = 0;
      const sanitizedShots: AnalyzeShotInput[] = [];
      for (const s of shots) {
        const raw = typeof s?.stripBase64 === 'string' ? s.stripBase64.trim() : '';
        const cleanB64 = raw.replace(/^data:image\/jpeg;base64,/i, '');
        if (!cleanB64 || !cleanB64.startsWith('/9j/') || cleanB64.length > 440_000) {
          res.status(400).json({
            error: `Shot #${Number(s?.shotIndex ?? 0)} has an invalid or oversized JPEG strip.`,
          });
          return;
        }
        totalBase64Bytes += cleanB64.length;
        sanitizedShots.push({
          shotIndex: Number(s.shotIndex) || sanitizedShots.length + 1,
          startSec: Number(s.startSec) || 0,
          endSec: Number(s.endSec) || 0,
          motionScore: Number(s.motionScore) || 0,
          panX: Number(s.panX) || 0,
          panY: Number(s.panY) || 0,
          zoomDelta: Number(s.zoomDelta) || 0,
          stripBase64: cleanB64,
        });
      }

      if (totalBase64Bytes > ANALYZE_MAX_BODY_BYTES) {
        res.status(413).json({
          error: 'Combined JPEG strip payload exceeds the 4 MB batch cap.',
        });
        return;
      }

      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
        {
          text: [
            `Analyze ${sanitizedShots.length} sequential shots from a short-form reference video ("${String(body.videoTitle ?? 'Reference Video').slice(0, 80)}", total ${Number(body.totalDurationSec ?? 0).toFixed(1)}s).`,
            `Each shot is provided as a 3-panel horizontal contact strip (LEFT = start frame, CENTER = mid frame, RIGHT = end frame) paired with measured optical motion telemetry (motionScore 0..1, panX negative=left/positive=right, panY negative=up/positive=down, zoomDelta positive=push-in/negative=pull-back).`,
            `Use BOTH the visual 3-frame progression AND the motion telemetry to classify each shot accurately.`,
            `Valid cameraMoveId values (pick exact ID): ${ANALYZE_VALID_MOVES.join(', ')}`,
            `Valid lightMood values (pick exact ID): ${ANALYZE_VALID_MOODS.join(', ')}`,
            `Valid recommendedGradePreset values: ${ANALYZE_VALID_GRADES.join(', ')}`,
            `Valid pacingFeel values: fast_viral, standard, story_doc`,
          ].join('\n'),
        },
      ];

      for (const s of sanitizedShots) {
        const dur = Math.max(0.05, s.endSec - s.startSec);
        parts.push({
          text: `Shot #${s.shotIndex} (${s.startSec.toFixed(2)}s–${s.endSec.toFixed(2)}s, ${dur.toFixed(2)}s) | motionScore=${s.motionScore.toFixed(2)}, panX=${s.panX.toFixed(2)}, panY=${s.panY.toFixed(2)}, zoomDelta=${s.zoomDelta.toFixed(2)}`,
        });
        parts.push({
          inlineData: {
            data: s.stripBase64,
            mimeType: 'image/jpeg',
          },
        });
      }

      const ai = createAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a cinematography breakdown director analyzing 3-frame shot strips and motion telemetry for a 3D vertical animation studio. Output strict structured JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallStyleSummary: { type: Type.STRING },
              pacingFeel: { type: Type.STRING },
              recommendedGradePreset: { type: Type.STRING },
              shots: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    shotIndex: { type: Type.NUMBER },
                    shotSize: { type: Type.STRING },
                    cameraMoveId: { type: Type.STRING },
                    lightMood: { type: Type.STRING },
                    subjectAction: { type: Type.STRING },
                    hookPurpose: { type: Type.STRING },
                    directorNote: { type: Type.STRING },
                  },
                  required: [
                    'shotIndex',
                    'shotSize',
                    'cameraMoveId',
                    'lightMood',
                    'subjectAction',
                    'hookPurpose',
                    'directorNote',
                  ],
                },
              },
            },
            required: [
              'overallStyleSummary',
              'pacingFeel',
              'recommendedGradePreset',
              'shots',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini shot analysis returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Video shot analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Shorts Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Shorts Studio server:', err);
  process.exit(1);
});
