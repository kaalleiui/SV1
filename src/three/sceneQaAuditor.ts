import * as THREE from 'three';
import type { StageSimulation } from './stageSimulation';
import {
  ClippingDebugOverlay,
  type ClippingIssue,
  type ColliderCoverageSummary,
  type QaInspectOverlayPayload,
  summarizeColliderCoverage,
} from './clippingDebugger';
import { evaluateSubjectFraming } from './collisionMath';
import { DirectorOverrides, getLookdevConfig } from '../story/directorStore';
import {
  CINEMATIC_MOVE_MAP,
  LOOKDEV_GRADE_PRESETS,
  QA_PACING_PROFILES,
  QaPacingProfileId,
} from '../story/cinemaGrammar';
import type { ShortProject } from '../story/studioTypes';

export type QaSeverity = 'pass' | 'warn' | 'fail';

export type QaCategory =
  | 'clipping'
  | 'occlusion'
  | 'framing'
  | 'exposure'
  | 'clearance'
  | 'pacing'
  | 'coverage'
  | 'webgl';

export interface QaCheckIssue {
  id: string;
  category: QaCategory;
  severity: Exclude<QaSeverity, 'pass'>;
  title: string;
  detail: string;
  sampleTimeSec: number;
  /** Present on clipping issues so users can allowlist intentional contact pairs per episode. */
  clippingPairId?: string;
  /** Optional editable object ID so Click-to-Inspect auto-selects the offending object in Director Mode. */
  editableId?: string;
  /** Exact 3D inspection payload (overlap box, floor slab, occlusion ray + hit point, or framing box). */
  inspectPayload?: QaInspectOverlayPayload;
}

export interface QaBeatResult {
  beatId: number;
  beatIndex: number;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  worstSampleTimeSec: number;
  thumbnailUrl: string;
  status: QaSeverity;
  meanLuma: number;
  subjectLuma: number;
  minClearanceM: number | null;
  issues: QaCheckIssue[];
}

export interface EpisodeQaReport {
  projectId: string;
  projectTitle: string;
  pacingProfileId: QaPacingProfileId;
  generatedAtIso: string;
  totalBeats: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  coverage: ColliderCoverageSummary;
  categoryCounts: Record<QaCategory, number>;
  beats: QaBeatResult[];
}

export interface RunEpisodeQaOptions {
  simulation: StageSimulation;
  clippingOverlay: ClippingDebugOverlay;
  project: ShortProject;
  overrides: DirectorOverrides;
  pacingProfileId: QaPacingProfileId;
  bloomEnabled: boolean;
  bloomStrength: number;
  restoreTimeSec: number;
  restoreAnimaticMode: boolean;
  signal?: AbortSignal;
  onProgress?: (currentBeat: number, totalBeats: number, beatTitle: string) => void;
}

const SAMPLE_FRACTIONS = [0.08, 0.28, 0.5, 0.72, 0.92] as const;
const THUMB_W = 180;
const THUMB_H = 320;

const CLOSEUP_PRESETS = new Set([
  'reaction_closeup',
  'jump_punch_in',
  'tight_over_shoulder',
  'top_down_insert',
]);

// Covers both SceneBeat.lightMood values AND dark SceneBeat.lightPreset keys (fixes dark-arena false fails)
const DARK_LIGHT_MOODS = new Set([
  'cool_mystery',
  'cyber_glow',
  'spotlight_hero',
  'sunset_drama',
]);

const DARK_LIGHT_PRESETS = new Set([
  'sep3_cool',
  'thermal_split',
  'cool_mystery',
  'cyber_glow',
  'spotlight_hero',
  'sunset_drama',
]);

function severityRank(s: QaSeverity): number {
  return s === 'fail' ? 2 : s === 'warn' ? 1 : 0;
}

function analyzeCanvasExposure(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): { meanLuma: number; subjectLuma: number; blownRatio: number } {
  const img = ctx.getImageData(0, 0, w, h).data;
  const x0 = Math.floor(w * 0.25);
  const x1 = Math.floor(w * 0.75);
  const y0 = Math.floor(h * 0.2);
  const y1 = Math.floor(h * 0.72);

  let totalLuma = 0;
  let totalCount = 0;
  let subjectLumaSum = 0;
  let subjectCount = 0;
  let blownCount = 0;

  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const idx = (y * w + x) * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      totalLuma += luma;
      totalCount += 1;
      if (luma > 246) blownCount += 1;

      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        subjectLumaSum += luma;
        subjectCount += 1;
      }
    }
  }

  return {
    meanLuma: totalCount > 0 ? totalLuma / totalCount : 128,
    subjectLuma: subjectCount > 0 ? subjectLumaSum / subjectCount : 128,
    blownRatio: totalCount > 0 ? blownCount / totalCount : 0,
  };
}

export async function runEpisodeQaSweep(opts: RunEpisodeQaOptions): Promise<EpisodeQaReport> {
  const {
    simulation,
    clippingOverlay,
    project,
    overrides,
    pacingProfileId,
    bloomEnabled,
    bloomStrength,
    restoreTimeSec,
    restoreAnimaticMode,
    signal,
    onProgress,
  } = opts;

  const lookdev = getLookdevConfig(overrides);
  const gradeMeta = LOOKDEV_GRADE_PRESETS.find((p) => p.id === lookdev.gradePreset);
  const isDarkGrade =
    Boolean(gradeMeta?.isDarkGrade) ||
    lookdev.exposure < 0.9 ||
    project.stageTheme === 'boxing_time_freeze';
  const pacingProfile =
    QA_PACING_PROFILES.find((p) => p.id === pacingProfileId) ?? QA_PACING_PROFILES[0];
  const ignoredPairs = new Set<string>(overrides.qaIgnoredPairs ?? []);

  const coverage = summarizeColliderCoverage(
    simulation.world.colliders,
    simulation.world.floorZones,
  );

  // Snapshot full stage & camera state so we ALWAYS restore cleanly in finally
  const prevOverrideMaterial = simulation.scene.overrideMaterial;
  const prevCamPos = simulation.camera.position.clone();
  const prevCamQuat = simulation.camera.quaternion.clone();
  const prevCamFov = simulation.camera.fov;
  const prevClipVisible = clippingOverlay.group.visible;

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = THUMB_W;
  sampleCanvas.height = THUMB_H;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sampleCtx) {
    throw new Error('Could not initialize 2D canvas for QA luminance & contact sheet sampling.');
  }

  const gl = simulation.renderer.getContext();
  try {
    let guard = 0;
    while (gl.getError() !== gl.NO_ERROR && guard < 8) {
      guard += 1;
    }
  } catch {
    // Ignore context error check issues
  }

  const lastBeatId = project.scenes[project.scenes.length - 1]?.id ?? -1;
  const beatsOut: QaBeatResult[] = [];
  const exemptSet = new Set<string>();

  try {
    for (let bi = 0; bi < project.scenes.length; bi++) {
      if (signal?.aborted) {
        throw new DOMException('QA sweep cancelled', 'AbortError');
      }

      const scene = project.scenes[bi];
      const durationSec = Math.max(0.05, scene.end - scene.start);
      onProgress?.(bi + 1, project.scenes.length, scene.title);

      // Fixed dark-mood check: inspects BOTH scene.lightMood AND scene.lightPreset
      const isBeatDarkLight =
        isDarkGrade ||
        Boolean(scene.lightMood && DARK_LIGHT_MOODS.has(scene.lightMood)) ||
        Boolean(scene.lightPreset && DARK_LIGHT_PRESETS.has(scene.lightPreset));

      const camOv = overrides.cameras[scene.id];
      const activeMoveSpec =
        camOv?.cinematicMove && camOv.cinematicMove.moveId !== 'auto'
          ? CINEMATIC_MOVE_MAP[camOv.cinematicMove.moveId]
          : undefined;
      const isCloseupBeat =
        Boolean(activeMoveSpec?.isCloseupOrInsert) ||
        Boolean(scene.cameraPreset && CLOSEUP_PRESETS.has(scene.cameraPreset)) ||
        Boolean(camOv && camOv.punchInScale > 1.25);

      const beatIssuesMap = new Map<string, QaCheckIssue>();

      // 0. Collider coverage warning on Beat 1 if an episode has zero colliders registered
      if (bi === 0 && coverage.total === 0) {
        beatIssuesMap.set('coverage:none', {
          id: `coverage:none:${scene.id}`,
          category: 'coverage',
          severity: 'warn',
          title: 'No colliders registered',
          detail: 'Clipping & camera occlusion checks skipped for this world',
          sampleTimeSec: scene.start,
        });
      }

      // 1. Pacing check (per beat, against chosen profile)
      if (durationSec < pacingProfile.minSec) {
        const sev: 'warn' | 'fail' = durationSec < 0.35 ? 'fail' : 'warn';
        beatIssuesMap.set('pacing:short', {
          id: `pacing:short:${scene.id}`,
          category: 'pacing',
          severity: sev,
          title: 'Beat too short',
          detail: `${durationSec.toFixed(2)}s (< ${pacingProfile.minSec.toFixed(1)}s ${pacingProfile.label})`,
          sampleTimeSec: scene.start,
        });
      } else if (durationSec > pacingProfile.maxSec) {
        const sev: 'warn' | 'fail' = durationSec > pacingProfile.maxSec * 1.65 ? 'fail' : 'warn';
        beatIssuesMap.set('pacing:long', {
          id: `pacing:long:${scene.id}`,
          category: 'pacing',
          severity: sev,
          title: 'Beat holds long',
          detail: `${durationSec.toFixed(2)}s (> ${pacingProfile.maxSec.toFixed(1)}s ${pacingProfile.label})`,
          sampleTimeSec: scene.start + durationSec * 0.5,
        });
      }

      let worstScore = -1;
      let worstThumbUrl = '';
      let worstSampleTimeSec = scene.start + durationSec * 0.5;
      let repMeanLuma = 128;
      let repSubjectLuma = 128;
      let minClearanceM: number | null = null;
      let midThumbUrl = '';
      let occludedSampleCount = 0;

      // 2. 5-point deterministic sweep across the beat
      for (let si = 0; si < SAMPLE_FRACTIONS.length; si++) {
        if (signal?.aborted) {
          throw new DOMException('QA sweep cancelled', 'AbortError');
        }

        const u = SAMPLE_FRACTIONS[si];
        const sampleT = Math.min(scene.end - 0.005, scene.start + durationSec * u);

        const stepRes = simulation.step({
          project,
          t: sampleT,
          dt: 1 / 30,
          overrides,
          snapImmediate: true,
        });

        // Render clean final-look frame (without overlay boxes)
        clippingOverlay.group.visible = false;
        simulation.render(
          bloomEnabled,
          bloomStrength,
          stepRes.camEval.scene.id === lastBeatId,
          lookdev,
          false,
        );

        // Draw frame to offscreen 180x320 canvas for exposure & thumbnail capture
        sampleCtx.clearRect(0, 0, THUMB_W, THUMB_H);
        sampleCtx.drawImage(simulation.renderer.domElement, 0, 0, THUMB_W, THUMB_H);
        const exp = analyzeCanvasExposure(sampleCtx, THUMB_W, THUMB_H);

        // A. Narrow-phase OBB + Capsule Clipping & Multi-Zone Floor Audit
        const rawClips: ClippingIssue[] = simulation.world.colliders
          ? clippingOverlay.update(
              true,
              simulation.world.colliders,
              simulation.world.floorY ?? 0,
              simulation.world.floorZones,
            )
          : [];
        clippingOverlay.group.visible = false;

        let sampleScore = 0;

        for (const clip of rawClips) {
          if (ignoredPairs.has(clip.id)) continue;
          const isFloor = clip.kind === 'floor';
          const isSevere = isFloor ? clip.depthCm >= 4.0 : clip.depthCm >= 6.0;
          const sev: 'warn' | 'fail' = isSevere ? 'fail' : 'warn';
          sampleScore += isSevere ? 40 + clip.depthCm : 16 + clip.depthCm;

          const existing = beatIssuesMap.get(`clip:${clip.id}`);
          if (!existing || severityRank(sev) > severityRank(existing.severity)) {
            beatIssuesMap.set(`clip:${clip.id}`, {
              id: `clip:${scene.id}:${clip.id}`,
              category: 'clipping',
              severity: sev,
              title: isFloor ? `Floor Sink: ${clip.label.replace(' -> Floor', '')}` : clip.label,
              detail: `${clip.detail} @ ${(u * 100).toFixed(0)}%`,
              sampleTimeSec: sampleT,
              clippingPairId: clip.id,
              editableId: clip.editableId,
              inspectPayload: clip.contactPoint
                ? {
                    kind: isFloor ? 'floor' : 'overlap',
                    focusPoint: clip.contactPoint,
                    boxMin: clip.boxMin,
                    boxMax: clip.boxMax,
                  }
                : undefined,
            });
          }
        }

        // B. Camera Line-of-Sight Occlusion Audit (analytical ray vs solid OBBs & capsules)
        const focusCtx = simulation.getLastFocusContext();
        const isPropInsert = Boolean(focusCtx?.isPropInsert);
        const sightTarget = isPropInsert
          ? focusCtx?.propPos ?? stepRes.camEval.target
          : focusCtx?.headPos ?? focusCtx?.chestPos ?? stepRes.camEval.target;

        if (sightTarget && simulation.world.colliders && simulation.world.colliders.length > 0) {
          exemptSet.clear();
          if (focusCtx?.subjectColliderId) exemptSet.add(focusCtx.subjectColliderId);

          const occ = clippingOverlay.evaluateCameraOcclusion(
            simulation.camera.position,
            sightTarget,
            simulation.world.colliders,
            exemptSet,
          );
          if (occ.occluded) {
            occludedSampleCount += 1;
            const sev: 'warn' | 'fail' =
              occ.cameraInsideSolid || occludedSampleCount >= 2 ? 'fail' : 'warn';
            sampleScore += sev === 'fail' ? 42 : 18;
            const existing = beatIssuesMap.get('cam:occlusion');
            if (!existing || severityRank(sev) > severityRank(existing.severity)) {
              beatIssuesMap.set('cam:occlusion', {
                id: `cam:occlusion:${scene.id}`,
                category: 'occlusion',
                severity: sev,
                title: occ.cameraInsideSolid
                  ? `Camera inside ${occ.blockingLabel ?? 'solid'}`
                  : `Camera blocked by ${occ.blockingLabel ?? 'object'}`,
                detail: `${Math.round(occ.hitFraction * 100)}% along sightline @ ${(u * 100).toFixed(0)}%`,
                sampleTimeSec: sampleT,
                editableId: occ.blockingEditableId,
                inspectPayload: {
                  kind: 'occlusion',
                  focusPoint: occ.hitPoint ?? occ.rayStart,
                  rayStart: occ.rayStart,
                  rayHit: occ.hitPoint,
                  rayEnd: occ.rayEnd,
                },
              });
            }
          }
        }

        // C. 9:16 NDC Subject Framing Audit (exempt on close-up prop insert shots)
        if (!isPropInsert && focusCtx?.headPos) {
          const framing = evaluateSubjectFraming(
            simulation.camera,
            focusCtx.headPos,
            focusCtx.chestPos,
            focusCtx.headRadius ?? 0.22,
            focusCtx.subjectLabel ?? 'Subject',
            focusCtx.subjectEditableId,
          );
          if (framing.status !== 'ok') {
            const sev: 'warn' | 'fail' = framing.status === 'fail' ? 'fail' : 'warn';
            sampleScore += sev === 'fail' ? 38 : 14;
            const existing = beatIssuesMap.get('cam:framing');
            if (!existing || severityRank(sev) > severityRank(existing.severity)) {
              const hr = focusCtx.headRadius ?? 0.22;
              const hp = focusCtx.headPos;
              beatIssuesMap.set('cam:framing', {
                id: `cam:framing:${scene.id}`,
                category: 'framing',
                severity: sev,
                title: sev === 'fail' ? 'Subject out of frame' : 'Tight edge framing',
                detail: `${framing.reason} @ ${(u * 100).toFixed(0)}%`,
                sampleTimeSec: sampleT,
                editableId: framing.editableId,
                inspectPayload: {
                  kind: 'framing',
                  focusPoint: [hp.x, hp.y, hp.z],
                  boxMin: [hp.x - hr, hp.y - hr * 1.4, hp.z - hr],
                  boxMax: [hp.x + hr, hp.y + hr, hp.z + hr],
                },
              });
            }
          }
        }

        // D. Exposure Audit (context-aware: full frame + center 50% subject crop, fixed dark-mood detection)
        const darkFailFloor = isBeatDarkLight ? 12 : 26;
        const darkWarnFloor = isBeatDarkLight ? 22 : 44;
        if (exp.subjectLuma < darkFailFloor && exp.meanLuma < darkFailFloor + 12) {
          sampleScore += 32;
          beatIssuesMap.set('exp:under', {
            id: `exp:under:${scene.id}`,
            category: 'exposure',
            severity: 'fail',
            title: 'Subject crushed dark',
            detail: `Subject luma ${exp.subjectLuma.toFixed(0)}/255 (frame ${exp.meanLuma.toFixed(0)})`,
            sampleTimeSec: sampleT,
          });
        } else if (exp.subjectLuma < darkWarnFloor && exp.meanLuma < darkWarnFloor + 14) {
          sampleScore += 14;
          if (!beatIssuesMap.has('exp:under')) {
            beatIssuesMap.set('exp:under', {
              id: `exp:under:${scene.id}`,
              category: 'exposure',
              severity: 'warn',
              title: 'Low subject exposure',
              detail: `Subject luma ${exp.subjectLuma.toFixed(0)}/255`,
              sampleTimeSec: sampleT,
            });
          }
        }

        if (exp.meanLuma > 236 || exp.blownRatio > 0.36) {
          sampleScore += 28;
          beatIssuesMap.set('exp:over', {
            id: `exp:over:${scene.id}`,
            category: 'exposure',
            severity: exp.blownRatio > 0.52 ? 'fail' : 'warn',
            title: 'Highlights blown out',
            detail: `${Math.round(exp.blownRatio * 100)}% clipped bright pixels`,
            sampleTimeSec: sampleT,
          });
        }

        // E. Shot-type-aware Camera Clearance Audit
        const anchor = isPropInsert
          ? focusCtx?.propPos ?? stepRes.camEval.target
          : focusCtx?.headPos ?? focusCtx?.chestPos ?? stepRes.camEval.target;
        if (anchor) {
          const dist = simulation.camera.position.distanceTo(anchor);
          if (minClearanceM === null || dist < minClearanceM) {
            minClearanceM = dist;
          }
          const failDist = isPropInsert ? 0.24 : isCloseupBeat ? 0.34 : 0.48;
          const warnDist = isPropInsert ? 0.36 : isCloseupBeat ? 0.50 : 0.72;
          if (dist < failDist) {
            sampleScore += 36;
            beatIssuesMap.set('cam:clearance', {
              id: `cam:clearance:${scene.id}`,
              category: 'clearance',
              severity: 'fail',
              title: isPropInsert ? 'Camera inside prop' : 'Camera inside subject',
              detail: `Clearance ${dist.toFixed(2)}m (< ${failDist.toFixed(2)}m)`,
              sampleTimeSec: sampleT,
              editableId: focusCtx?.subjectEditableId,
              inspectPayload: {
                kind: 'framing',
                focusPoint: [anchor.x, anchor.y, anchor.z],
              },
            });
          } else if (dist < warnDist && !beatIssuesMap.has('cam:clearance')) {
            sampleScore += 12;
            beatIssuesMap.set('cam:clearance', {
              id: `cam:clearance:${scene.id}`,
              category: 'clearance',
              severity: 'warn',
              title: 'Tight camera clearance',
              detail: `Clearance ${dist.toFixed(2)}m (${isPropInsert ? 'insert' : isCloseupBeat ? 'close-up' : 'standard'})`,
              sampleTimeSec: sampleT,
              editableId: focusCtx?.subjectEditableId,
              inspectPayload: {
                kind: 'framing',
                focusPoint: [anchor.x, anchor.y, anchor.z],
              },
            });
          }
        }

        if (si === 2) {
          midThumbUrl = sampleCanvas.toDataURL('image/jpeg', 0.78);
          repMeanLuma = exp.meanLuma;
          repSubjectLuma = exp.subjectLuma;
        }
        if (sampleScore > worstScore) {
          worstScore = sampleScore;
          worstSampleTimeSec = sampleT;
          worstThumbUrl = sampleCanvas.toDataURL('image/jpeg', 0.78);
          if (sampleScore > 0) {
            repMeanLuma = exp.meanLuma;
            repSubjectLuma = exp.subjectLuma;
          }
        }
      }

      // 3. WebGL runtime error check per beat
      try {
        const errCode = gl.getError();
        if (errCode !== gl.NO_ERROR) {
          beatIssuesMap.set('webgl:err', {
            id: `webgl:err:${scene.id}`,
            category: 'webgl',
            severity: 'fail',
            title: 'WebGL runtime error',
            detail: `GL error code 0x${errCode.toString(16).toUpperCase()}`,
            sampleTimeSec: scene.start,
          });
        }
      } catch {
        // ignore
      }

      const issues = Array.from(beatIssuesMap.values()).sort(
        (a, b) => severityRank(b.severity) - severityRank(a.severity),
      );

      let status: QaSeverity = 'pass';
      if (issues.some((i) => i.severity === 'fail')) status = 'fail';
      else if (issues.some((i) => i.severity === 'warn')) status = 'warn';

      beatsOut.push({
        beatId: scene.id,
        beatIndex: bi + 1,
        title: scene.title,
        startSec: scene.start,
        endSec: scene.end,
        durationSec,
        worstSampleTimeSec,
        thumbnailUrl: worstScore > 0 ? worstThumbUrl : midThumbUrl || worstThumbUrl,
        status,
        meanLuma: Math.round(repMeanLuma),
        subjectLuma: Math.round(repSubjectLuma),
        minClearanceM: minClearanceM !== null ? Math.round(minClearanceM * 100) / 100 : null,
        issues,
      });

      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    simulation.scene.overrideMaterial = prevOverrideMaterial;
    simulation.camera.position.copy(prevCamPos);
    simulation.camera.quaternion.copy(prevCamQuat);
    simulation.camera.fov = prevCamFov;
    simulation.camera.updateProjectionMatrix();
    clippingOverlay.group.visible = prevClipVisible;

    const restoredStep = simulation.step({
      project,
      t: restoreTimeSec,
      dt: 1 / 60,
      overrides,
      snapImmediate: true,
    });
    if (prevClipVisible) {
      clippingOverlay.update(
        true,
        simulation.world.colliders,
        simulation.world.floorY ?? 0,
        simulation.world.floorZones,
      );
    }
    simulation.render(
      bloomEnabled,
      bloomStrength,
      restoredStep.camEval.scene.id === lastBeatId,
      lookdev,
      restoreAnimaticMode,
    );
  }

  let passCount = 0;
  let warnCount = 0;
  let failCount = 0;
  const categoryCounts: Record<QaCategory, number> = {
    clipping: 0,
    occlusion: 0,
    framing: 0,
    exposure: 0,
    clearance: 0,
    pacing: 0,
    coverage: 0,
    webgl: 0,
  };

  for (const b of beatsOut) {
    if (b.status === 'fail') failCount += 1;
    else if (b.status === 'warn') warnCount += 1;
    else passCount += 1;
    for (const iss of b.issues) {
      categoryCounts[iss.category] = (categoryCounts[iss.category] ?? 0) + 1;
    }
  }

  return {
    projectId: project.id,
    projectTitle: project.title,
    pacingProfileId,
    generatedAtIso: new Date().toISOString(),
    totalBeats: beatsOut.length,
    passCount,
    warnCount,
    failCount,
    coverage,
    categoryCounts,
    beats: beatsOut,
  };
}

/**
 * Compact structured JSON diagnostic export (omits base64 thumbnail blobs for clean diffing/sharing).
 */
export function buildQaReportJson(report: EpisodeQaReport): string {
  const clean = {
    projectId: report.projectId,
    projectTitle: report.projectTitle,
    pacingProfileId: report.pacingProfileId,
    generatedAtIso: report.generatedAtIso,
    summary: {
      totalBeats: report.totalBeats,
      passCount: report.passCount,
      warnCount: report.warnCount,
      failCount: report.failCount,
      coverage: report.coverage,
      categoryCounts: report.categoryCounts,
    },
    beats: report.beats.map((b) => ({
      beatId: b.beatId,
      beatIndex: b.beatIndex,
      title: b.title,
      startSec: b.startSec,
      endSec: b.endSec,
      durationSec: b.durationSec,
      status: b.status,
      meanLuma: b.meanLuma,
      subjectLuma: b.subjectLuma,
      minClearanceM: b.minClearanceM,
      issues: b.issues,
    })),
  };
  return JSON.stringify(clean, null, 2);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildQaReportHtml(report: EpisodeQaReport): string {
  const cards = report.beats
    .map((b) => {
      const badgeColor =
        b.status === 'fail' ? '#dc2626' : b.status === 'warn' ? '#d97706' : '#16a34a';
      const issueItems =
        b.issues.length === 0
          ? '<li style="color:#6ee7b7">All 5 samples clean</li>'
          : b.issues
              .map(
                (iss) =>
                  `<li style="color:${iss.severity === 'fail' ? '#fca5a5' : '#fde68a'}"><strong>[${iss.category.toUpperCase()} / ${iss.severity.toUpperCase()}]</strong> ${escapeHtml(iss.title)} — ${escapeHtml(iss.detail)}</li>`,
              )
              .join('');
      return `
        <article style="background:#141a24;border:1px solid #263142;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;">
          <div style="position:relative;aspect-ratio:9/16;background:#0a0e14;">
            <img src="${b.thumbnailUrl}" alt="${escapeHtml(b.title)}" style="width:100%;height:100%;object-fit:cover;display:block;" />
            <span style="position:absolute;top:8px;left:8px;background:rgba(10,14,20,0.86);color:#f8fafc;padding:2px 7px;border-radius:4px;font-size:11px;font-weight:700;">#${b.beatIndex} · ${b.startSec.toFixed(1)}s</span>
            <span style="position:absolute;top:8px;right:8px;background:${badgeColor};color:#f8fafc;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:800;text-transform:uppercase;">${b.status}</span>
          </div>
          <div style="padding:10px 12px;font-size:12px;">
            <div style="font-weight:700;color:#f1f5f9;margin-bottom:4px;">${escapeHtml(b.title)}</div>
            <div style="color:#94a3b8;font-size:11px;margin-bottom:6px;font-variant-numeric:tabular-nums;">${b.durationSec.toFixed(2)}s · Luma ${b.subjectLuma}/${b.meanLuma}${b.minClearanceM !== null ? ` · MinDist ${b.minClearanceM}m` : ''}</div>
            <ul style="margin:0;padding-left:16px;font-size:11px;line-height:1.45;">${issueItems}</ul>
          </div>
        </article>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>QA Diagnostic Report — ${escapeHtml(report.projectTitle)}</title>
</head>
<body style="margin:0;padding:24px;background:#0b0f17;color:#e2e8f0;font-family:system-ui,-apple-system,sans-serif;">
  <header style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:12px;border-bottom:1px solid #263142;padding-bottom:14px;margin-bottom:20px;">
    <div>
      <h1 style="margin:0;font-size:20px;">Episode QA Diagnostic Report: ${escapeHtml(report.projectTitle)}</h1>
      <p style="margin:4px 0 0;color:#94a3b8;font-size:12px;">5-sample audit · Colliders: ${report.coverage.total} (${report.coverage.characters} chars, ${report.coverage.props + report.coverage.equipment} props/gear, ${report.coverage.architecture} structures) · Pacing: ${escapeHtml(report.pacingProfileId)} · ${escapeHtml(report.generatedAtIso)}</p>
    </div>
    <div style="display:flex;gap:14px;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums;">
      <span style="color:#16a34a;">PASS: ${report.passCount}</span>
      <span style="color:#d97706;">WARN: ${report.warnCount}</span>
      <span style="color:#dc2626;">FAIL: ${report.failCount}</span>
    </div>
  </header>
  <main style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px;">
    ${cards}
  </main>
</body>
</html>`;
}
