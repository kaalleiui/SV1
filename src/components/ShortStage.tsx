import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { StageSimulation } from '../three/stageSimulation';
import {
  ClippingDebugOverlay,
  type ClippingIssue,
  type ColliderCoverageSummary,
  type QaInspectOverlayPayload,
  summarizeColliderCoverage,
} from '../three/clippingDebugger';
import { MotionDebugOverlay } from '../three/motionDebugOverlay';
import { EpisodeQaReport, runEpisodeQaSweep } from '../three/sceneQaAuditor';
import { findBeatBinary } from '../three/timingLookup';
import { CINEMATIC_MOVE_MAP, QaPacingProfileId } from '../story/cinemaGrammar';
import {
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
  EditableObjectId,
  getCameraOverride,
  ObjectTransformOverride,
  SubtitlePreferences,
} from '../story/directorStore';
import { getActiveSubtitleCue } from '../story/subtitleUtils';
import { ShortProject } from '../story/studioTypes';

export interface TelemetrySnapshot {
  sceneId: number;
  sceneTitle: string;
  mathFormula: string;
  eqReadout: string;
  lightingLabel: string;
}

interface ShortStageProps {
  project: ShortProject;
  currentTimeRef: React.MutableRefObject<number>;
  isPlaying: boolean;
  showSubtitles: boolean;
  subtitlePrefs?: SubtitlePreferences;
  bloomEnabled: boolean;
  bloomStrength: number;
  currentTimeUi: number;
  directorMode: boolean;
  directorOverrides: DirectorOverrides;
  selectedObjectId: EditableObjectId | null;
  gizmoMode: 'translate' | 'rotate' | 'scale';
  freeOrbit: boolean;
  showSafeGuides: boolean;
  showClippingDebug?: boolean;
  showMotionOverlay?: boolean;
  inspectedQaPayload?: QaInspectOverlayPayload | null;
  orbitFocusPoint?: [number, number, number] | null;
  animaticMode?: boolean;
  onSoftwareGlChange?: (isSoftwareGl: boolean) => void;
  onSelectObject?: (id: EditableObjectId | null) => void;
  onUpdateObjectOverride?: (
    sceneId: number,
    objId: EditableObjectId,
    next: ObjectTransformOverride,
  ) => void;
  onChangeGizmoMode?: (mode: 'translate' | 'rotate' | 'scale') => void;
  onTelemetry?: (snap: TelemetrySnapshot) => void;
  onClippingIssues?: (issues: ClippingIssue[]) => void;
  onColliderCoverageChange?: (coverage: ColliderCoverageSummary) => void;
  onEditableCatalog?: (entries: { id: string; label: string }[]) => void;
  onCaptureThumbnail?: (projectId: string, dataUrl: string) => void;
  captureCameraRef?: React.MutableRefObject<
    (() => { pos: [number, number, number]; target: [number, number, number] } | null) | null
  >;
  runQaSweepRef?: React.MutableRefObject<
    | ((
        pacingProfileId: QaPacingProfileId,
        signal: AbortSignal,
        onProgress: (currentBeat: number, totalBeats: number, beatTitle: string) => void,
      ) => Promise<EpisodeQaReport>)
    | null
  >;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export const ShortStage: React.FC<ShortStageProps> = ({
  project,
  currentTimeRef,
  isPlaying,
  showSubtitles,
  subtitlePrefs,
  bloomEnabled,
  bloomStrength,
  currentTimeUi,
  directorMode,
  directorOverrides,
  selectedObjectId,
  gizmoMode,
  freeOrbit,
  showSafeGuides,
  showClippingDebug = false,
  showMotionOverlay = false,
  inspectedQaPayload = null,
  orbitFocusPoint = null,
  animaticMode = false,
  onSoftwareGlChange,
  onSelectObject,
  onUpdateObjectOverride,
  onChangeGizmoMode,
  onTelemetry,
  onClippingIssues,
  onColliderCoverageChange,
  onEditableCatalog,
  onCaptureThumbnail,
  captureCameraRef,
  runQaSweepRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const simulationRef = useRef<StageSimulation | null>(null);
  const projectRef = useRef(project);
  const bloomEnabledRef = useRef(bloomEnabled);
  const bloomStrengthRef = useRef(bloomStrength);
  const isPlayingRef = useRef(isPlaying);
  const directorModeRef = useRef(directorMode);
  const overridesRef = useRef(directorOverrides);
  const selectedObjRef = useRef(selectedObjectId);
  const gizmoModeRef = useRef(gizmoMode);
  const freeOrbitRef = useRef(freeOrbit);
  const showClippingDebugRef = useRef(showClippingDebug);
  const showMotionOverlayRef = useRef(showMotionOverlay);
  const inspectedQaPayloadRef = useRef<QaInspectOverlayPayload | null>(inspectedQaPayload);
  const orbitFocusPointRef = useRef<[number, number, number] | null>(orbitFocusPoint);
  const animaticModeRef = useRef(animaticMode);
  const qaSweepingRef = useRef(false);

  const onTelemetryRef = useRef(onTelemetry);
  const onClippingIssuesRef = useRef(onClippingIssues);
  const onColliderCoverageChangeRef = useRef(onColliderCoverageChange);
  const onSelectObjectRef = useRef(onSelectObject);
  const onUpdateObjectOverrideRef = useRef(onUpdateObjectOverride);
  const onChangeGizmoModeRef = useRef(onChangeGizmoMode);
  const onEditableCatalogRef = useRef(onEditableCatalog);
  const onCaptureThumbnailRef = useRef(onCaptureThumbnail);
  const onSoftwareGlChangeRef = useRef(onSoftwareGlChange);
  const markDirtyRef = useRef<((frames?: number) => void) | null>(null);

  useEffect(() => {
    projectRef.current = project;
    markDirtyRef.current?.(2);
  }, [project]);
  useEffect(() => {
    bloomEnabledRef.current = bloomEnabled;
    markDirtyRef.current?.(2);
  }, [bloomEnabled]);
  useEffect(() => {
    bloomStrengthRef.current = bloomStrength;
    markDirtyRef.current?.(2);
  }, [bloomStrength]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
    markDirtyRef.current?.(2);
  }, [isPlaying]);
  useEffect(() => {
    directorModeRef.current = directorMode;
    markDirtyRef.current?.(2);
  }, [directorMode]);
  useEffect(() => {
    overridesRef.current = directorOverrides;
    markDirtyRef.current?.(2);
  }, [directorOverrides]);
  useEffect(() => {
    selectedObjRef.current = selectedObjectId;
    markDirtyRef.current?.(2);
  }, [selectedObjectId]);
  useEffect(() => {
    gizmoModeRef.current = gizmoMode;
    markDirtyRef.current?.(2);
  }, [gizmoMode]);
  useEffect(() => {
    freeOrbitRef.current = freeOrbit;
    markDirtyRef.current?.(2);
  }, [freeOrbit]);
  useEffect(() => {
    showClippingDebugRef.current = showClippingDebug;
    markDirtyRef.current?.(2);
  }, [showClippingDebug]);
  useEffect(() => {
    showMotionOverlayRef.current = showMotionOverlay;
    markDirtyRef.current?.(2);
  }, [showMotionOverlay]);
  useEffect(() => {
    inspectedQaPayloadRef.current = inspectedQaPayload;
    markDirtyRef.current?.(3);
  }, [inspectedQaPayload]);
  useEffect(() => {
    orbitFocusPointRef.current = orbitFocusPoint;
    markDirtyRef.current?.(3);
  }, [orbitFocusPoint]);
  useEffect(() => {
    animaticModeRef.current = animaticMode;
    markDirtyRef.current?.(3);
  }, [animaticMode]);
  useEffect(() => {
    markDirtyRef.current?.(2);
  }, [currentTimeUi]);
  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);
  useEffect(() => {
    onClippingIssuesRef.current = onClippingIssues;
  }, [onClippingIssues]);
  useEffect(() => {
    onColliderCoverageChangeRef.current = onColliderCoverageChange;
  }, [onColliderCoverageChange]);
  useEffect(() => {
    onSelectObjectRef.current = onSelectObject;
  }, [onSelectObject]);
  useEffect(() => {
    onUpdateObjectOverrideRef.current = onUpdateObjectOverride;
  }, [onUpdateObjectOverride]);
  useEffect(() => {
    onChangeGizmoModeRef.current = onChangeGizmoMode;
  }, [onChangeGizmoMode]);
  useEffect(() => {
    onEditableCatalogRef.current = onEditableCatalog;
  }, [onEditableCatalog]);
  useEffect(() => {
    onCaptureThumbnailRef.current = onCaptureThumbnail;
  }, [onCaptureThumbnail]);
  useEffect(() => {
    onSoftwareGlChangeRef.current = onSoftwareGlChange;
  }, [onSoftwareGlChange]);

  // Lightweight sign-text canvas update without rebuilding the entire WebGL stage
  useEffect(() => {
    simulationRef.current?.updateSignText(
      project.signTitle || project.title.toUpperCase(),
      project.signSubtitle || project.language.toUpperCase(),
    );
    markDirtyRef.current?.(2);
  }, [project.signTitle, project.signSubtitle, project.title, project.language]);

  const worldRebuildKey = `${project.id}|${project.stageTheme}|${project.rigVersion ?? 'v2'}|${project.character.id}|${project.propIds.join(',')}`;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const activeProject = projectRef.current;
    const isSoftwareGl = detectSoftwareGl();
    onSoftwareGlChangeRef.current?.(isSoftwareGl);
    const width = Math.max(270, container.clientWidth);
    const height = Math.max(480, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const simulation = new StageSimulation({
      renderer,
      project: activeProject,
      width,
      height,
      lowSpec: isSoftwareGl,
      enableBloomComposer: !isSoftwareGl,
    });
    simulationRef.current = simulation;
    const { scene, camera, world } = simulation;

    const initialScene = findBeatBinary(activeProject.scenes, currentTimeRef.current);
    onEditableCatalogRef.current?.(simulation.getEditableCatalog(initialScene.id));

    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.08;
    orbitControls.enabled = false;
    orbitControls.target.set(0, 1.25, -0.2);

    if (captureCameraRef) {
      captureCameraRef.current = () => {
        const tgt = freeOrbitRef.current
          ? orbitControls.target
          : lastCamTargetVec;
        return {
          pos: [
            Number(camera.position.x.toFixed(3)),
            Number(camera.position.y.toFixed(3)),
            Number(camera.position.z.toFixed(3)),
          ],
          target: [
            Number(tgt.x.toFixed(3)),
            Number(tgt.y.toFixed(3)),
            Number(tgt.z.toFixed(3)),
          ],
        };
      };
    }

    const lastCamTargetVec = new THREE.Vector3(0, 1.25, -0.2);

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.85);
    const gizmoHelper = transformControls.getHelper();
    gizmoHelper.visible = false;
    scene.add(gizmoHelper);

    const selectionBoxHelper = new THREE.BoxHelper(world.scientist.group, 0x34d399);
    selectionBoxHelper.visible = false;
    scene.add(selectionBoxHelper);

    const clippingOverlay = new ClippingDebugOverlay();
    scene.add(clippingOverlay.group);
    const motionOverlay = new MotionDebugOverlay();
    scene.add(motionOverlay.group);
    let lastClipSig = '';
    let lastAppliedOrbitFocus: [number, number, number] | null = null;

    // Emit immediate pre-flight collider coverage summary for the QA tab
    onColliderCoverageChangeRef.current?.(
      summarizeColliderCoverage(world.colliders, world.floorZones),
    );

    if (runQaSweepRef) {
      runQaSweepRef.current = async (pacingProfileId, signal, onProgress) => {
        qaSweepingRef.current = true;
        try {
          return await runEpisodeQaSweep({
            simulation,
            clippingOverlay,
            project: projectRef.current,
            overrides: overridesRef.current,
            pacingProfileId,
            bloomEnabled: bloomEnabledRef.current,
            bloomStrength: bloomStrengthRef.current,
            restoreTimeSec: currentTimeRef.current,
            restoreAnimaticMode: animaticModeRef.current,
            signal,
            onProgress,
          });
        } finally {
          qaSweepingRef.current = false;
          markDirty(3);
        }
      };
    }

    let isDraggingGizmo = false;
    let activeSceneIdForDrag = 1;
    let dirtyFramesLeft = 4;
    let boxHelperDirty = true;
    let contextLost = false;

    const markDirty = (frames = 2) => {
      dirtyFramesLeft = Math.max(dirtyFramesLeft, frames);
      boxHelperDirty = true;
    };
    markDirtyRef.current = markDirty;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      markDirty(4);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    orbitControls.addEventListener('change', () => {
      markDirty(2);
    });

    transformControls.addEventListener('dragging-changed', (ev) => {
      isDraggingGizmo = Boolean(ev.value);
      orbitControls.enabled = !isDraggingGizmo && directorModeRef.current && freeOrbitRef.current;
      markDirty(2);
    });

    transformControls.addEventListener('objectChange', () => {
      markDirty(2);
      const selId = selectedObjRef.current;
      if (!selId) return;
      const obj = world.editableObjects[selId];
      const base = world.baseTransforms[selId];
      if (!obj || !base) return;

      const prevOv = overridesRef.current.objects[activeSceneIdForDrag]?.[selId];
      const baseScale = Math.max(0.01, base.scale);
      const sxRaw = THREE.MathUtils.clamp(obj.scale.x / baseScale, 0.2, 6.0);
      const syRaw = THREE.MathUtils.clamp(obj.scale.y / baseScale, 0.2, 6.0);
      const szRaw = THREE.MathUtils.clamp(obj.scale.z / baseScale, 0.2, 6.0);
      const isUniform = Math.abs(sxRaw - syRaw) < 0.015 && Math.abs(sxRaw - szRaw) < 0.015;
      const nextOv: ObjectTransformOverride = {
        posDelta: [
          Number((obj.position.x - base.pos.x).toFixed(3)),
          Number((obj.position.y - base.pos.y).toFixed(3)),
          Number((obj.position.z - base.pos.z).toFixed(3)),
        ],
        rotXDelta: Number((obj.rotation.x - (base.rotX ?? 0)).toFixed(3)),
        rotYDelta: Number((obj.rotation.y - base.rotY).toFixed(3)),
        rotZDelta: Number((obj.rotation.z - (base.rotZ ?? 0)).toFixed(3)),
        scaleMul: isUniform
          ? Number(THREE.MathUtils.clamp(sxRaw, 0.25, 4.0).toFixed(3))
          : (prevOv?.scaleMul ?? 1),
        scaleXYZ: isUniform
          ? [1, 1, 1]
          : [
              Number((sxRaw / Math.max(0.05, prevOv?.scaleMul ?? 1)).toFixed(3)),
              Number((syRaw / Math.max(0.05, prevOv?.scaleMul ?? 1)).toFixed(3)),
              Number((szRaw / Math.max(0.05, prevOv?.scaleMul ?? 1)).toFixed(3)),
            ],
      };

      const prevSceneMap = overridesRef.current.objects[activeSceneIdForDrag] ?? {};
      overridesRef.current = {
        ...overridesRef.current,
        objects: {
          ...overridesRef.current.objects,
          [activeSceneIdForDrag]: {
            ...prevSceneMap,
            [selId]: nextOv,
          },
        },
      };
      onUpdateObjectOverrideRef.current?.(activeSceneIdForDrag, selId, nextOv);
    });

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const findEditableRoot = (obj: THREE.Object3D | null): EditableObjectId | null => {
      const entries = Object.entries(world.editableObjects);
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        for (const [id, rootObj] of entries) {
          if (cur === rootObj) return id;
        }
        cur = cur.parent;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!directorModeRef.current || isDraggingGizmo) return;
      const distMoved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (distMoved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const targets = Object.values(world.editableObjects).filter((o) => o.visible);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const picked = findEditableRoot(hits[0].object);
        onSelectObjectRef.current?.(picked);
      } else {
        onSelectObjectRef.current?.(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!directorModeRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'g' || e.key === 'G') {
        onChangeGizmoModeRef.current?.('translate');
      } else if (e.key === 'r' || e.key === 'R') {
        onChangeGizmoModeRef.current?.('rotate');
      } else if (e.key === 's' || e.key === 'S') {
        onChangeGizmoModeRef.current?.('scale');
      } else if (e.key === 'Escape') {
        onSelectObjectRef.current?.(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);

    let lastTelemetryTime = -1;
    let prevFreeOrbit = false;
    let lastAttachedId: EditableObjectId | null = null;
    let frameCounter = 0;
    let capturedThumb = Boolean(activeProject.thumbnailDataUrl);

    let lastW = width;
    let lastH = height;
    let resizeRafId = 0;

    const applyResize = () => {
      resizeRafId = 0;
      if (disposed || !container) return;
      const w = Math.max(270, container.clientWidth);
      const h = Math.max(480, container.clientHeight);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      simulation.setSize(w, h);
      markDirty(2);
    };

    const handleResize = () => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(applyResize);
    };

    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let frameId = 0;
    let prevNow = performance.now();
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const renderTick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000));
      prevNow = now;

      if (contextLost || qaSweepingRef.current) {
        frameId = requestAnimationFrame(renderTick);
        return;
      }

      const playing = isPlayingRef.current;
      const sceneChars = overridesRef.current.characters?.[activeSceneIdForDrag];
      let hasActiveRagdoll = false;
      if (directorModeRef.current && sceneChars) {
        for (const k in sceneChars) {
          const ov = sceneChars[k];
          if (
            ov &&
            (ov.ragdollEnabled ||
              ov.posePreset === 'dance_ragdoll' ||
              ov.posePreset === 'ragdoll_flop')
          ) {
            hasActiveRagdoll = true;
            break;
          }
        }
      }
      const needsRender =
        playing || isDraggingGizmo || dirtyFramesLeft > 0 || !capturedThumb || hasActiveRagdoll;

      if (!needsRender) {
        if (isSoftwareGl) {
          frameId = window.setTimeout(renderTick, 90);
        } else {
          frameId = requestAnimationFrame(renderTick);
        }
        return;
      }

      if (dirtyFramesLeft > 0) {
        dirtyFramesLeft -= 1;
      }
      frameCounter += 1;

      const proj = projectRef.current;
      const t = Math.max(0, Math.min(proj.durationSec, currentTimeRef.current));
      const usingOrbit = directorModeRef.current && freeOrbitRef.current;
      orbitControls.enabled = usingOrbit && !isDraggingGizmo;

      const stepRes = simulation.step({
        project: proj,
        t,
        dt,
        overrides: overridesRef.current,
        skipWorldUpdate: isDraggingGizmo,
        skipCameraApply: usingOrbit,
        snapImmediate: directorModeRef.current,
      });
      activeSceneIdForDrag = stepRes.baseScene.id;
      lastCamTargetVec.copy(stepRes.camEval.target);

      if (stepRes.catalogChanged) {
        onEditableCatalogRef.current?.(simulation.getEditableCatalog(stepRes.baseScene.id));
      }

      if (usingOrbit) {
        const focusPt = orbitFocusPointRef.current;
        if (focusPt && focusPt !== lastAppliedOrbitFocus) {
          orbitControls.target.set(focusPt[0], focusPt[1], focusPt[2]);
          orbitControls.update();
          lastAppliedOrbitFocus = focusPt;
        } else if (!prevFreeOrbit) {
          orbitControls.target.copy(stepRes.camEval.target);
          orbitControls.update();
        }
        if (orbitControls.update()) {
          dirtyFramesLeft = Math.max(dirtyFramesLeft, 1);
        }
      } else if (stepRes.cameraSettling) {
        dirtyFramesLeft = Math.max(dirtyFramesLeft, 1);
      }
      prevFreeOrbit = usingOrbit;

      const wantSel = directorModeRef.current ? selectedObjRef.current : null;
      const targetMesh = wantSel ? world.editableObjects[wantSel] : null;
      if (wantSel && targetMesh && targetMesh.visible) {
        if (lastAttachedId !== wantSel) {
          transformControls.attach(targetMesh);
          lastAttachedId = wantSel;
          boxHelperDirty = true;
        }
        transformControls.setMode(gizmoModeRef.current);
        gizmoHelper.visible = true;
        if (playing || isDraggingGizmo || boxHelperDirty) {
          selectionBoxHelper.setFromObject(targetMesh);
          boxHelperDirty = false;
        }
        selectionBoxHelper.visible = true;
      } else {
        if (lastAttachedId !== null) {
          transformControls.detach();
          lastAttachedId = null;
        }
        gizmoHelper.visible = false;
        selectionBoxHelper.visible = false;
      }

      const activeInspectPayload = directorModeRef.current ? inspectedQaPayloadRef.current : null;
      clippingOverlay.setInspectedPayload(activeInspectPayload);
      const wantClipDebug = Boolean(directorModeRef.current && showClippingDebugRef.current);
      const clipIssues = clippingOverlay.update(
        wantClipDebug,
        world.colliders,
        world.floorY ?? 0,
        world.floorZones,
      );
      const clipSig = wantClipDebug
        ? `on:${clipIssues.map((it) => `${it.id}:${Math.round(it.depthCm)}`).join('|')}`
        : 'off';
      if (clipSig !== lastClipSig) {
        lastClipSig = clipSig;
        onClippingIssuesRef.current?.(clipIssues);
      }

      const wantMotionDebug = Boolean(directorModeRef.current && showMotionOverlayRef.current);
      const motionSnapshots =
        wantMotionDebug && world.getMotionDebugSnapshots
          ? world.getMotionDebugSnapshots()
          : undefined;
      motionOverlay.update(wantMotionDebug, motionSnapshots, world.floorY ?? 0);

      const lastSceneId = proj.scenes[proj.scenes.length - 1]?.id ?? -1;
      simulation.render(
        bloomEnabledRef.current,
        bloomStrengthRef.current,
        stepRes.camEval.scene.id === lastSceneId,
        overridesRef.current.lookdev,
        animaticModeRef.current,
      );

      // Capture poster thumbnail on frame 4 if missing (immediately after draw while backbuffer is valid)
      if (!capturedThumb && frameCounter >= 4 && onCaptureThumbnailRef.current) {
        capturedThumb = true;
        try {
          const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.72);
          if (dataUrl.startsWith('data:image')) {
            onCaptureThumbnailRef.current(proj.id, dataUrl);
          }
        } catch {
          // Ignore canvas readback restrictions
        }
      }

      const isCutTelemetry = stepRes.isCut || stepRes.punchSnapped;
      if (onTelemetryRef.current && (isCutTelemetry || Math.abs(now - lastTelemetryTime) > 250)) {
        lastTelemetryTime = now;
        onTelemetryRef.current({
          sceneId: stepRes.camEval.scene.id,
          sceneTitle: stepRes.camEval.scene.title,
          mathFormula: stepRes.camEval.scene.mathFormula,
          eqReadout: stepRes.camEval.eqReadout,
          lightingLabel: stepRes.camEval.scene.lightingLabel,
        });
      }

      if (isSoftwareGl) {
        afterDraw(renderTick);
      } else {
        frameId = requestAnimationFrame(renderTick);
      }
    };

    renderTick();

    return () => {
      disposed = true;
      markDirtyRef.current = null;
      simulationRef.current = null;
      if (captureCameraRef) captureCameraRef.current = null;
      if (runQaSweepRef) runQaSweepRef.current = null;
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(resizeRafId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      transformControls.dispose();
      orbitControls.dispose();
      selectionBoxHelper.dispose();
      clippingOverlay.dispose();
      motionOverlay.dispose();
      simulation.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [currentTimeRef, worldRebuildKey]);

  const subStyle: SubtitlePreferences =
    subtitlePrefs ?? project.appPreferences.subtitleStyle ?? DEFAULT_SUBTITLE_PREFERENCES;
  const activeCue =
    showSubtitles && !project.noOnScreenText
      ? getActiveSubtitleCue(
          project.scenes,
          project.wordTimings,
          currentTimeUi,
          subStyle.displayMode,
          subStyle.caseMode,
          directorMode,
        )
      : null;
  const activeScene = findBeatBinary(project.scenes, currentTimeUi);
  const sinceSceneStart = currentTimeUi - activeScene.start;
  const flashOpacity =
    activeScene.flashOnEnter && sinceSceneStart >= 0 && sinceSceneStart < 0.2
      ? Math.max(0, 1 - sinceSceneStart / 0.2) * 0.85
      : 0;

  const basePx =
    subStyle.displayMode === 'sentence'
      ? 23
      : subStyle.displayMode === 'phrase_4'
        ? 26
        : subStyle.displayMode === 'phrase_2'
          ? 29
          : 32;
  const emphMul = activeCue?.hasEmphasis && subStyle.displayMode === 'word' ? 1.12 : 1;
  const computedFontPx = Math.round(basePx * subStyle.fontScale * emphMul);
  const computedStrokePx = Number((subStyle.outlineWidth * subStyle.fontScale).toFixed(1));

  const activeCamOv = getCameraOverride(directorOverrides, activeScene.id);
  const activeCinemaMoveId = activeCamOv.cinematicMove?.moveId ?? 'auto';
  const activeCinemaMoveLabel =
    activeCinemaMoveId !== 'auto'
      ? CINEMATIC_MOVE_MAP[activeCinemaMoveId]?.name ?? activeCinemaMoveId
      : activeScene.cameraMove;
  const beatDur = Math.max(0.05, activeScene.end - activeScene.start);
  const beatPct = Math.max(0, Math.min(100, ((currentTimeUi - activeScene.start) / beatDur) * 100));

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl bg-slate-950 shadow-2xl ring-1 ring-white/15">
      <div ref={mountRef} className="h-full w-full" />

      {animaticMode && (
        <div className="pointer-events-none absolute inset-x-3 top-10 rounded-lg border border-amber-400/50 bg-[#0b0f17]/90 px-3 py-2 text-zinc-100">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-amber-300">
            <span>ANIMATIC CLAY · BEAT #{activeScene.id}</span>
            <span className="font-mono-tabular">
              {Math.max(0, currentTimeUi - activeScene.start).toFixed(2)}s / {beatDur.toFixed(2)}s
            </span>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded bg-zinc-800">
            <div className="h-full bg-amber-400" style={{ width: `${beatPct.toFixed(1)}%` }} />
          </div>
          <div className="mt-1.5 text-[11px] font-semibold text-white truncate">
            {activeScene.title} · {activeCinemaMoveLabel}
          </div>
          {activeScene.phrase && (
            <div className="mt-0.5 text-[10.5px] text-zinc-300 line-clamp-2">
              {activeScene.phrase}
            </div>
          )}
        </div>
      )}

      {directorMode && showSafeGuides && (
        <div className="pointer-events-none absolute inset-0">
          {/* Top 8% Status / Search Margin */}
          <div className="absolute inset-x-0 top-0 h-[8%] bg-rose-500/12 border-b border-dashed border-rose-400/50 flex items-center justify-center">
            <span className="text-[9px] font-semibold tracking-wide text-rose-200/80 uppercase">
              Top Status Margin (8%)
            </span>
          </div>
          {/* Bottom 22% Shorts Caption & Title UI Rail */}
          <div className="absolute inset-x-0 bottom-0 h-[22%] bg-rose-500/12 border-t border-dashed border-rose-400/50 flex items-end justify-center pb-1.5">
            <span className="text-[9px] font-semibold tracking-wide text-rose-200/80 uppercase">
              Shorts UI / Caption Zone (22%)
            </span>
          </div>
          {/* Right 14% Like / Comment / Share Rail */}
          <div className="absolute top-[8%] bottom-[22%] right-0 w-[14%] bg-rose-500/12 border-l border-dashed border-rose-400/50 flex items-center justify-center">
            <span className="text-[8px] font-semibold text-rose-200/80 -rotate-90 whitespace-nowrap uppercase">
              Action Rail (14%)
            </span>
          </div>
          {/* Inner Green Safe-Action Frame */}
          <div className="absolute top-[8%] bottom-[22%] left-[4%] right-[14%] border border-dashed border-emerald-400/75 rounded-lg" />
          {/* Rule of Thirds Grid */}
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
          {/* Dynamic Subtitle Position Band */}
          <div
            className="absolute left-[6%] right-[14%] h-[11%] border border-dashed border-amber-400/60 bg-amber-400/5 flex items-center justify-center"
            style={{ bottom: `${Math.max(3, subStyle.bottomPct - 4)}%` }}
          >
            <span className="text-[10px] font-medium text-amber-200/80">
              Subtitle Safe Band
            </span>
          </div>
        </div>
      )}

      {flashOpacity > 0.01 && (
        <div
          className="pointer-events-none absolute inset-0 bg-white"
          style={{ opacity: flashOpacity }}
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/45 to-transparent" />

      {showSubtitles && activeCue && (
        <div
          className="pointer-events-none absolute inset-x-4 flex justify-center text-center"
          style={{ bottom: `${subStyle.bottomPct}%` }}
        >
          <span
            key={activeCue.key}
            className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-xl px-2.5 py-1 select-none ${
              subStyle.popAnimation ? 'animate-subtitle-pop' : ''
            }`}
            style={{
              backgroundColor:
                subStyle.backdropOpacity > 0.01
                  ? `rgba(9, 9, 11, ${subStyle.backdropOpacity})`
                  : 'transparent',
            }}
          >
            {activeCue.tokens.map((tk, idx) => (
              <span
                key={`${idx}-${tk.text}`}
                className="short-subtitle-word"
                style={{
                  fontSize: `${computedFontPx}px`,
                  color: tk.emphasis ? subStyle.emphasisColor : subStyle.textColor,
                  WebkitTextStrokeWidth: `${computedStrokePx}px`,
                  WebkitTextStrokeColor: subStyle.outlineColor,
                  textShadow:
                    computedStrokePx > 0
                      ? `0 3px 0 ${subStyle.outlineColor}, 0 6px 14px rgba(0,0,0,0.72)`
                      : '0 4px 12px rgba(0,0,0,0.75)',
                }}
              >
                {tk.text}
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
};
