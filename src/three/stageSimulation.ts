import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CameraEval, CameraFocusContext, evaluateCameraForProject } from './cameraMath';
import { LookdevComposerManager, TimeRewindRenderInput } from './lookdevPostProcessing';
import { buildPenicillinWorld, WorldHandles } from './worldBuilder';
import { buildModularWorld } from './modularWorldBuilder';
import { buildSchoolNilaiNolWorld } from './schoolNilaiNolWorld';
import { buildMarathon421World } from './marathon421World';
import { buildSuperpowerTime4380World } from './superpowerTime4380World';
import { buildBankRobberyQueueWorld } from './bankRobberyQueueWorld';
import { buildBoxingTimeFreezeWorld } from './boxingTimeFreezeWorld';
import { buildDentistClinicWorld } from './dentistClinicWorld';
import { CustomDirectorBlocksManager } from './customDirectorBlocks';
import { ReflectiveMirrorUniforms, updateOutlineViewportResolution } from './shaders';
import { findBeatBinary, findSpanBinary } from './timingLookup';
import { DirectorOverrides, EDITABLE_OBJECT_LABELS } from '../story/directorStore';
import { LookdevConfig } from '../story/cinemaGrammar';
import { ShortProject, StudioSceneBeat } from '../story/studioTypes';
import type { WordTiming } from '../story/penicillinData';

const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _upVec = new THREE.Vector3(0, 1, 0);
const _projVec = new THREE.Vector3();
const _rewindCenterUv = new THREE.Vector2(0.5, 0.5);

export interface StageSimulationOptions {
  renderer: THREE.WebGLRenderer;
  project: ShortProject;
  width: number;
  height: number;
  lowSpec?: boolean;
  enableBloomComposer?: boolean;
  /** Forces full DoF/Bloom/Grading chain even on software WebGL (used by offline MP4 export for parity). */
  forceFullPostFx?: boolean;
}

export interface StageStepOptions {
  project: ShortProject;
  t: number;
  dt: number;
  overrides?: DirectorOverrides;
  skipWorldUpdate?: boolean;
  skipCameraApply?: boolean;
  snapImmediate?: boolean;
}

export interface StageStepResult {
  baseScene: StudioSceneBeat;
  activeWord: WordTiming | null;
  camEval: CameraEval;
  isCut: boolean;
  punchSnapped: boolean;
  cameraSettling: boolean;
  catalogChanged: boolean;
}

export class StageSimulation {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly world: WorldHandles;
  public readonly isHeavyPostFxEnabled: boolean;
  private readonly customBlocks: CustomDirectorBlocksManager;
  private readonly envTexture: THREE.Texture;
  private readonly reflectiveMirrors: ReflectiveMirrorUniforms[] = [];
  private readonly lookdevComposer: LookdevComposerManager;

  private readonly dampedPos = new THREE.Vector3();
  private readonly dampedTarget = new THREE.Vector3();
  private dampedFov = 44;
  private dampedRoll = 0;
  private initializedCam = false;
  private lastSceneId = -1;
  private lastPunchSnapKey = '';
  private lastBeatU = 0.5;
  private lastFocusCtx: CameraFocusContext | undefined = undefined;

  constructor(opts: StageSimulationOptions) {
    const {
      renderer,
      project,
      width,
      height,
      lowSpec = false,
      enableBloomComposer = true,
      forceFullPostFx = false,
    } = opts;
    this.renderer = renderer;
    this.isHeavyPostFxEnabled = forceFullPostFx || (!lowSpec && enableBloomComposer);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#adc9e3', 7.5, 25);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.24;
    pmremGenerator.dispose();

    const nearPlane =
      project.stageTheme === 'school_nilai_nol' ||
      project.stageTheme === 'marathon_421' ||
      project.stageTheme === 'superpower_time_4380' ||
      project.stageTheme === 'bank_robbery_queue' ||
      project.stageTheme === 'boxing_time_freeze' ||
      project.stageTheme === 'dentist_clinic_scared'
        ? 0.05
        : 0.1;
    this.camera = new THREE.PerspectiveCamera(44, width / height, nearPlane, 150);
    updateOutlineViewportResolution(width, height);

    this.world =
      project.stageTheme === 'penicillin_lab'
        ? buildPenicillinWorld(
            this.scene,
            lowSpec,
            project.rigVersion ?? 'v2',
            project.propIds,
          )
        : project.stageTheme === 'school_nilai_nol'
          ? buildSchoolNilaiNolWorld(this.scene, lowSpec, project)
          : project.stageTheme === 'marathon_421'
            ? buildMarathon421World(this.scene, lowSpec, project)
            : project.stageTheme === 'superpower_time_4380'
              ? buildSuperpowerTime4380World(this.scene, lowSpec, project)
              : project.stageTheme === 'bank_robbery_queue'
                ? buildBankRobberyQueueWorld(this.scene, lowSpec, project)
                : project.stageTheme === 'boxing_time_freeze'
                  ? buildBoxingTimeFreezeWorld(this.scene, lowSpec, project)
                  : project.stageTheme === 'dentist_clinic_scared'
                    ? buildDentistClinicWorld(this.scene, lowSpec, project)
                    : buildModularWorld(this.scene, lowSpec, project);

    this.customBlocks = new CustomDirectorBlocksManager(this.scene, this.world);

    this.world.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        if (obj.material.userData?.isReflectiveMirror && obj.material.userData?.mirrorUniforms) {
          this.reflectiveMirrors.push(
            obj.material.userData.mirrorUniforms as ReflectiveMirrorUniforms,
          );
        }
      }
    });

    this.lookdevComposer = new LookdevComposerManager({
      renderer,
      scene: this.scene,
      camera: this.camera,
      width,
      height,
      allowHeavyPasses: this.isHeavyPostFxEnabled,
    });

    if (!lowSpec) {
      renderer.compile(this.scene, this.camera);
    }
  }

  public setSize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    updateOutlineViewportResolution(width, height);
    this.lookdevComposer.setSize(width, height);
  }

  public getLastCamTarget(): THREE.Vector3 {
    return this.dampedTarget;
  }

  public getLastFocusContext(): CameraFocusContext | undefined {
    return this.lastFocusCtx;
  }

  public updateSignText(title: string, subtitle: string): void {
    this.world.updateSignText?.(title, subtitle);
  }

  public getEditableCatalog(sceneId?: number): { id: string; label: string }[] {
    let ids: string[];
    if (sceneId !== undefined && this.world.getSceneEditableIds) {
      const sceneIds = this.world.getSceneEditableIds(sceneId);
      const customIds = this.customBlocks.getVisibleBlockIds();
      const seen = new Set<string>();
      ids = [];
      for (const id of [...sceneIds, ...customIds]) {
        if (!seen.has(id) && this.world.editableObjects[id]) {
          seen.add(id);
          ids.push(id);
        }
      }
    } else {
      ids = Object.keys(this.world.editableObjects);
    }
    return ids.map((id) => ({
      id,
      label: this.world.editableLabels?.[id] ?? EDITABLE_OBJECT_LABELS[id] ?? id,
    }));
  }

  public step(opts: StageStepOptions): StageStepResult {
    const {
      project,
      t,
      dt,
      overrides,
      skipWorldUpdate = false,
      skipCameraApply = false,
      snapImmediate = false,
    } = opts;

    const baseScene = findBeatBinary(project.scenes, t);
    const uBeat = Math.max(
      0,
      Math.min(1, (t - baseScene.start) / Math.max(0.01, baseScene.end - baseScene.start)),
    );
    const activeWord = findSpanBinary(project.wordTimings, t);

    let catalogChanged = Boolean(
      this.world.getSceneEditableIds && baseScene.id !== this.lastSceneId,
    );
    if (!skipWorldUpdate) {
      this.world.updateAtTime(
        t,
        baseScene.id,
        uBeat,
        baseScene.lightPreset,
        this.camera.position,
        Boolean(activeWord),
        overrides,
        baseScene.visualStage,
      );
      const blocksChanged = this.customBlocks.sync(
        overrides?.customBlocks,
        baseScene.id,
        t,
        dt,
        overrides,
      );
      if (blocksChanged) {
        catalogChanged = true;
      }
    }

    const activeBoxes = this.world.getActiveBoxesForScene(baseScene.id, baseScene.visualStage);
    const focusCtx = this.world.getFocusContext?.(baseScene.id, baseScene.visualStage);
    this.lastBeatU = uBeat;
    this.lastFocusCtx = focusCtx;
    const camEval = evaluateCameraForProject(project, t, overrides, activeBoxes, focusCtx);

    const isCut = camEval.scene.id !== this.lastSceneId;
    const punchSnapped = Boolean(
      camEval.punchSnapKey && camEval.punchSnapKey !== this.lastPunchSnapKey,
    );

    let cameraSettling = false;

    if (skipCameraApply) {
      this.lastSceneId = camEval.scene.id;
      this.lastPunchSnapKey = camEval.punchSnapKey ?? '';
    } else {
      if (!this.initializedCam || isCut || camEval.hardSnap || punchSnapped || snapImmediate) {
        this.dampedPos.copy(camEval.pos);
        this.dampedTarget.copy(camEval.target);
        this.dampedFov = camEval.fov;
        this.dampedRoll = camEval.rollRad;
        this.initializedCam = true;
        this.lastSceneId = camEval.scene.id;
        this.lastPunchSnapKey = camEval.punchSnapKey ?? '';
      } else {
        const k = 1 - Math.exp(-14 * dt);
        this.dampedPos.lerp(camEval.pos, k);
        this.dampedTarget.lerp(camEval.target, k);
        this.dampedFov = THREE.MathUtils.lerp(this.dampedFov, camEval.fov, k);
        this.dampedRoll = THREE.MathUtils.lerp(this.dampedRoll, camEval.rollRad, k);
        cameraSettling =
          this.dampedPos.distanceToSquared(camEval.pos) > 1e-6 ||
          this.dampedTarget.distanceToSquared(camEval.target) > 1e-6 ||
          Math.abs(this.dampedFov - camEval.fov) > 0.02;
      }

      this.camera.position.copy(this.dampedPos);
      if (Math.abs(this.camera.fov - this.dampedFov) > 0.01) {
        this.camera.fov = this.dampedFov;
        this.camera.updateProjectionMatrix();
      }

      _lookMat.lookAt(this.dampedPos, this.dampedTarget, _upVec);
      _targetQuat.setFromRotationMatrix(_lookMat);
      _rollQuat.setFromAxisAngle(_zAxis, this.dampedRoll);
      _targetQuat.multiply(_rollQuat);
      this.camera.quaternion.copy(_targetQuat);
    }

    this.world.syncBillboardsToCamera?.(this.camera.position);

    const bdUniforms = this.world.backdropUniforms as {
      uTopColor: THREE.IUniform<THREE.Color>;
      uHorizonColor: THREE.IUniform<THREE.Color>;
      uTime?: THREE.IUniform<number>;
      uSunDir?: THREE.IUniform<THREE.Vector3>;
    };
    if (bdUniforms.uTime) {
      bdUniforms.uTime.value = t;
    }
    if (bdUniforms.uSunDir) {
      bdUniforms.uSunDir.value.copy(this.world.keyLight.position).normalize();
    }

    if (this.reflectiveMirrors.length > 0) {
      for (let i = 0; i < this.reflectiveMirrors.length; i++) {
        const mu = this.reflectiveMirrors[i];
        mu.uTime.value = t;
        mu.uSkyTop.value.copy(bdUniforms.uTopColor.value);
        mu.uSkyHorizon.value.copy(bdUniforms.uHorizonColor.value);
        mu.uFloorColor.value.set(project.palette.floor || '#5c6472');
        mu.uAccentColor.value.copy(this.world.rimLight.color);
        mu.uKeyLightDir.value.copy(this.world.keyLight.position).normalize();
        mu.uKeyLightColor.value.copy(this.world.keyLight.color);
      }
    }

    return {
      baseScene,
      activeWord,
      camEval,
      isCut,
      punchSnapped,
      cameraSettling,
      catalogChanged,
    };
  }

  public render(
    bloomEnabled: boolean,
    bloomStrength: number,
    isFinale: boolean,
    lookdev?: LookdevConfig,
    animaticMode = false,
  ): void {
    let timeRewindInput: TimeRewindRenderInput | null = null;
    const rawRewind = this.world.getTimeRewindState?.();
    if (rawRewind && rawRewind.active) {
      this.camera.updateMatrixWorld();
      _projVec.copy(rawRewind.rippleWorldOrigin).project(this.camera);
      _rewindCenterUv.set(
        THREE.MathUtils.clamp(_projVec.x * 0.5 + 0.5, 0.05, 0.95),
        THREE.MathUtils.clamp(_projVec.y * 0.5 + 0.5, 0.05, 0.95),
      );
      timeRewindInput = {
        active: true,
        desaturate: rawRewind.desaturate,
        rippleRadius: rawRewind.rippleRadius,
        rippleStrength: rawRewind.rippleStrength,
        rippleCenterUv: _rewindCenterUv,
        time: rawRewind.time,
        exemptObject: rawRewind.exemptObject,
      };
    }

    this.lookdevComposer.render({
      bloomEnabled,
      bloomStrength,
      isFinale,
      lookdev,
      animaticMode,
      beatU: this.lastBeatU,
      cameraTarget: this.dampedTarget,
      focusCtx: this.lastFocusCtx,
      timeRewind: timeRewindInput,
    });
  }

  public dispose(): void {
    this.customBlocks.dispose();
    this.world.dispose();
    this.envTexture.dispose();
    this.lookdevComposer.dispose();
  }
}
