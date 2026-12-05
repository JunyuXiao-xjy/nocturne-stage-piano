import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { type EventBus } from '../core/events';
import { MAX_MIDI, MIN_MIDI } from '../core/keyboardMap';
import { StageCurtain } from '../scene/curtain';
import { createStageEnvironment } from '../scene/environment';
import { createStageFloor } from '../scene/floor';
import { createStageLights } from '../scene/lights';
import { adaptiveQuality, chooseQuality, detectDeviceProfile, qualityForDevice, type QualityMode, type SceneQuality } from '../scene/quality';
import { loadHdriReflection } from '../scene/hdri';
import { createStagePost, type PostEffect, type StagePost } from '../scene/post';
import { createStageAtmosphere, type StageAtmosphere } from '../scene/atmosphere';
import { createBeamDust, type BeamDust } from '../scene/beamDust';
import { createStageMeadow, type StageMeadow } from '../scene/meadow';
import { KeyAnimator, validateKeyMap } from './keyAnimator';
import { FALLING_NOTES_LAYER, FallingNotes } from './fallingNotes';
import { KeyImpactFeedback } from './keyImpactFeedback';
import { CinematicCameraController } from './cinematicCamera';
import { DEFAULT_CAMERA_FOCUS, type CameraFocusSettings } from './cameraFocus';
import { DEFAULT_LIGHTING, type StageLightingSettings } from '../scene/lighting';
import { SceneThemeTransition } from '../scene/themeTransition';
import { createThemeBackdrops, type ThemeBackdrops } from '../scene/themeBackdrops';
import { createSustainPedal, type SustainPedal } from '../scene/pedal';
import { createStageBench, type StageBench } from '../scene/bench';
import { createCyberSynth, type CyberSynth } from '../scene/cyberSynth';
import { handheldBreath } from './cameraBreathing';
import type { SceneThemeId, SceneThemeState } from '../scene/themes';

type Preset = 'orbit' | 'menu' | 'play' | 'top';
type SceneState = 'loading' | 'ready' | 'error';
const PRESETS: Record<Exclude<Preset, 'orbit'>, { eye: [number, number, number]; target: [number, number, number]; up: [number, number, number] }> = {
  menu: { eye: [6.4, 7.6, 8.9], target: [-0.25, 1.8, -0.9], up: [0, 1, 0] },
  play: { eye: [0.27, 3.3, 4.4], target: [0.27, 1.25, 0.28], up: [0, 1, 0] },
  top: { eye: [0.27, 6, 0.605631], target: [0.27, 1.85, 0.605631], up: [0, 0, -1] },
};
const BLACK_NOTES = new Set([1, 3, 6, 8, 10]);
const MENU_FOV = 30;
const PLAY_FOV = 40;
const ORBIT_RADIUS = Math.hypot(PRESETS.menu.eye[0] - PRESETS.menu.target[0], PRESETS.menu.eye[2] - PRESETS.menu.target[2]);
const ORBIT_START = Math.atan2(PRESETS.menu.eye[0] - PRESETS.menu.target[0], PRESETS.menu.eye[2] - PRESETS.menu.target[2]);
const CAMERA_STORAGE_KEY = 'piano.camera.play.v1';
const MAX_CAMERA_TARGET_RADIUS = 1.25;
const PIANO_FOCUS = new THREE.Vector3(0.2, 2.05, -1.1);

type VectorTuple = [number, number, number];
type StoredCameraPose = { version: 1; eye: VectorTuple; target: VectorTuple; fov: number };
type DirectedDof = ReturnType<CinematicCameraController['snapshot']>['dof'];

function vectorTuple(value: unknown): VectorTuple | undefined {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isFinite)) return undefined;
  return value as VectorTuple;
}

function readStoredCameraPose(): StoredCameraPose | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    const value = JSON.parse(localStorage.getItem(CAMERA_STORAGE_KEY) ?? 'null') as Partial<StoredCameraPose> | null;
    if (!value || value.version !== 1) return undefined;
    const eye = vectorTuple(value.eye), target = vectorTuple(value.target);
    if (!eye || !target || !Number.isFinite(value.fov) || value.fov! < 35 || value.fov! > 45) return undefined;
    const defaultTarget = new THREE.Vector3().fromArray(PRESETS.play.target);
    const safeTarget = new THREE.Vector3().fromArray(target);
    if (safeTarget.distanceTo(defaultTarget) > MAX_CAMERA_TARGET_RADIUS) safeTarget.sub(defaultTarget).setLength(MAX_CAMERA_TARGET_RADIUS).add(defaultTarget);
    const offset = new THREE.Vector3().fromArray(eye).sub(safeTarget);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.radius = THREE.MathUtils.clamp(spherical.radius, 2.1, 6.2);
    spherical.phi = THREE.MathUtils.clamp(spherical.phi, THREE.MathUtils.degToRad(32), THREE.MathUtils.degToRad(84));
    spherical.theta = THREE.MathUtils.clamp(spherical.theta, THREE.MathUtils.degToRad(-70), THREE.MathUtils.degToRad(70));
    return { version: 1, eye: new THREE.Vector3().setFromSpherical(spherical).add(safeTarget).toArray() as VectorTuple,
      target: safeTarget.toArray() as VectorTuple, fov: value.fov! };
  } catch { return undefined; }
}

function solidifyModelMaterials(root: THREE.Object3D): void {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const prepare = (material: THREE.Material): THREE.Material => {
      if (!(material instanceof THREE.MeshStandardMaterial) || material.name === 'piano_logo_mt') return material;
      material.side = THREE.DoubleSide;
      material.transparent = false;
      material.opacity = 1;
      material.alphaTest = 0;
      material.depthWrite = true;
      return material;
    };
    if (Array.isArray(object.material)) {
      for (const material of object.material) prepare(material);
    } else {
      object.material = prepare(object.material);
    }
  });
}


/** Independent event-driven presentation. No sound or practice logic lives here. */
export class Scene3D {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(MENU_FOV, 1.6, 0.01, 100);
  private readonly cinematic = new CinematicCameraController(this.camera);
  private readonly pose = new THREE.PerspectiveCamera(MENU_FOV, 1.6, 0.01, 100);
  private readonly orthographicPose = new THREE.OrthographicCamera(-4.2, 4.2, 2.625, -2.625, 0.01, 100);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly environment: THREE.WebGLRenderTarget;
  private post?: StagePost;
  private hdriTarget?: THREE.WebGLRenderTarget;
  private hdriLoading?: Promise<void>;
  private readonly stageFloor: ReturnType<typeof createStageFloor>;
  private readonly meadow: StageMeadow;
  private readonly floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly curtain: StageCurtain;
  private readonly lightRig: ReturnType<typeof createStageLights>;
  private readonly atmosphere: StageAtmosphere;
  private readonly beamDust: BeamDust;
  private readonly spotlight: THREE.SpotLight;
  private readonly beam: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;
  private readonly off: (() => void)[] = [];
  private readonly resize: ResizeObserver;
  private readonly targetEye = new THREE.Vector3();
  private readonly targetPoint = new THREE.Vector3();
  private readonly frameTimes = new Float64Array(180);
  private readonly benchmarkFrames: number[] = [];
  private readonly orthographicCamera = new THREE.OrthographicCamera(-4.2, 4.2, 2.625, -2.625, 0.01, 100);
  private activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.camera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly labelPoint = new THREE.Vector3();
  private readonly hits: THREE.Intersection[] = [];
  private readonly keyMeshes: THREE.Mesh[] = [];
  private readonly pianoKeys: THREE.Mesh[] = [];
  private readonly keyMidis = new Map<THREE.Object3D, number>();
  private readonly pointers = new Map<number, number>();
  private readonly sustainPointers = new Set<number>();
  private cameraGesture?: { id: number; x: number; y: number };
  private model?: THREE.Group;
  private pianoAnimator?: KeyAnimator;
  private synthAnimator?: KeyAnimator;
  private synth?: CyberSynth;
  private fallingNotes?: FallingNotes;
  private keyImpacts?: KeyImpactFeedback;
  private activeInstrument: 'piano' | 'synth' = 'piano';
  private instrumentBlend = -1;
  private pianoOpacityMaterials: { material: THREE.Material; transparent: boolean; opacity: number; depthWrite: boolean }[] = [];
  private animator?: KeyAnimator;
  private pianoPedal?: SustainPedal;
  private pedal?: SustainPedal;
  private followFraming = false;
  private status: SceneState = 'loading';
  private error?: string;
  private preset: Preset = 'menu';
  private readonly deviceProfile = detectDeviceProfile();
  private quality: SceneQuality = this.deviceProfile.initialQuality;
  private qualityMode: QualityMode = 'auto';
  private qualityDecisionMade = false;
  private benchmarkElapsedMs = 0;
  private benchmarkTotalMs = 0;
  private benchmarkCount = 0;
  private adaptiveElapsedMs = 0;
  private adaptiveTotalMs = 0;
  private adaptiveCount = 0;
  private showChair = false;
  private enabled = false;
  private transitioning = false;
  private controlsAllowed = true;
  private freeCamera = false;
  private controlsInteracting = false;
  private customCamera = readStoredCameraPose();
  private visible = true;
  private disposed = false;
  private request = 0;
  private lastTime = 0;
  private frames = 0;
  private timingCursor = 0;
  private orbitTime = 0;
  private handheldTime = 0;
  private handheldStrength = 0;
  private readonly handheldOffset = new THREE.Vector3();
  private readonly handheldBaseQuaternion = new THREE.Quaternion();
  private handheldApplied = false;
  private motion = true;
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private lightLevel = 0;
  private lightTarget = 1;
  private comboEnergy = 0;
  private comboEnergyTarget = 0;
  private cameraTween?: { id: number; duration: number; elapsed: number; eye: THREE.Vector3; rotation: THREE.Quaternion; fov: number; targetFov: number };
  private loading?: Promise<void>;
  private abort?: AbortController;
  private dofAmount = 0;
  private directedDof?: DirectedDof;
  private cameraFocus: CameraFocusSettings = { ...DEFAULT_CAMERA_FOCUS };
  private lightingSettings: StageLightingSettings = { ...DEFAULT_LIGHTING };
  private readonly themeTransition = new SceneThemeTransition();
  private readonly backdrops: ThemeBackdrops;
  private readonly bench: StageBench;
  private lensShift = 0;
  private lensShiftY = 0;
  private cinematicAmount = 0;
  private cinematicStateKey = '';
  private homePresenting = false;
  private homePresentationInitialized = false;
  private homeCurtainSettled = false;
  private firstFrameReady = false;
  private readonly sourceMaterials = new Set<THREE.Material>();

  constructor(private host: HTMLElement, private bus: EventBus, private callbacks: {
    press: (id: string, midi: number) => void;
    release: (id: string) => void;
    sustain?: (id: string, down: boolean) => void;
    now?: () => number;
  }) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.72;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.domElement.setAttribute('aria-label', '3D 三角钢琴舞台；点击琴键弹奏，拖拽空白舞台调整视角');
    this.renderer.domElement.tabIndex = 0;
    this.host.append(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.camera.layers.enable(FALLING_NOTES_LAYER);
    this.controls.enabled = false;
    this.controls.enableDamping = false;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.panSpeed = 0.5;
    this.controls.minDistance = 2.1;
    this.controls.maxDistance = 6.2;
    this.controls.minPolarAngle = THREE.MathUtils.degToRad(32);
    this.controls.maxPolarAngle = THREE.MathUtils.degToRad(84);
    this.controls.minAzimuthAngle = THREE.MathUtils.degToRad(-70);
    this.controls.maxAzimuthAngle = THREE.MathUtils.degToRad(70);
    this.controls.cursor.fromArray(PRESETS.play.target);
    this.controls.maxTargetRadius = MAX_CAMERA_TARGET_RADIUS;
    this.controls.addEventListener('change', this.controlsChanged);
    this.controls.addEventListener('start', this.controlsInteractionStarted);
    this.controls.addEventListener('end', this.controlsInteractionEnded);
    this.scene.background = new THREE.Color('#040304');
    this.scene.fog = new THREE.FogExp2('#080506', 0.006);

    const environment = createStageEnvironment(this.renderer);
    this.pmrem = environment.generator;
    this.environment = environment.target;
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.16;
    this.stageFloor = createStageFloor(this.scene);
    this.floor = this.stageFloor.floor;
    this.curtain = new StageCurtain(this.scene);
    this.lightRig = createStageLights(this.scene, this.stageFloor);
    this.lightRig.setLighting(this.lightingSettings);
    this.atmosphere = createStageAtmosphere(this.scene);
    this.beamDust = createBeamDust(this.scene);
    this.meadow = createStageMeadow(this.scene);
    this.backdrops = createThemeBackdrops(this.scene);
    this.bench = createStageBench(this.scene);
    this.applyThemeState(this.themeTransition.update(0));
    this.spotlight = this.lightRig.spot;
    this.beam = this.lightRig.beam;
    this.applyQuality(this.quality, 'auto', 0);
    this.lightRig.setIntensity(1);
    this.lightRig.tick(0, true);
    this.lightLevel = this.spotlight.intensity / 190;
    this.activeCamera.position.fromArray(PRESETS.menu.eye);
    this.activeCamera.lookAt(...PRESETS.menu.target);
    this.camera.fov = MENU_FOV;
    this.camera.updateProjectionMatrix();
    this.updatePose();
    this.activeCamera.position.copy(this.targetEye);
    this.activeCamera.quaternion.copy(this.poseForActiveCamera().quaternion);
    this.resize = new ResizeObserver(() => this.resizeViewport());
    this.resize.observe(this.host);
    this.resizeViewport();
    // Scene3D unit tests use a minimal renderer mock; only build the composer when
    // the real WebGL renderer exposes the size/pixel-ratio API.
    if (typeof this.renderer.getSize === 'function') {
      this.post = createStagePost(this.renderer, this.scene, this.camera, Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight));
      this.post.setQuality(this.quality);
      this.post.setTheme(this.themeTransition.state);
      this.post.setCinematic(this.cinematicAmount);
      this.post.setLighting(this.lightLevel, 1, this.spotlight.angle, this.spotlight.target.position);
      this.post.setEffect('dof', this.quality === 'high');
    }
    this.off.push(
      bus.on('camera', preset => {
        this.cinematic.stop(false); this.emitCinematicState(); this.cancelCamera(); this.freeCamera = false; this.controls.enabled = false;
        this.preset = preset; this.useCameraForPreset(preset); this.updatePose();
        this.applyFov(this.fovForPreset(preset));
        this.lightRig.setFocus(preset === 'play' || preset === 'top', 1200);
        if (this.reducedMotion.matches) {
          this.activeCamera.position.copy(this.targetEye); this.activeCamera.quaternion.copy(this.poseForActiveCamera().quaternion);
          this.activateFreeCamera();
        }
      }),
      bus.on('cameraMove', move => {
        this.cinematic.stop(false);
        this.emitCinematicState();
        this.cancelCamera();
        if (this.disposed || this.status === 'error') { bus.emit('cameraCancelled', { id: move.id }); return; }
        this.freeCamera = false; this.controls.enabled = false;
        this.preset = move.preset; this.useCameraForPreset(move.preset); this.updatePose();
        this.lightRig.setFocus(move.preset === 'play' || move.preset === 'top', 1200);
        const duration = this.reducedMotion.matches ? 0 : Math.max(0, move.duration);
        const targetFov = this.fovForPreset(move.preset);
        if (duration === 0) {
          this.activeCamera.position.copy(this.targetEye); this.activeCamera.quaternion.copy(this.poseForActiveCamera().quaternion);
          this.applyFov(targetFov);
          this.activateFreeCamera();
          bus.emit('cameraSettled', { id: move.id });
        } else {
          this.cameraTween = { id: move.id, duration, elapsed: 0, eye: this.activeCamera.position.clone(), rotation: this.activeCamera.quaternion.clone(), fov: this.camera.fov, targetFov };
          this.start();
        }
      }),
      bus.on('cameraControls', allowed => { this.controlsAllowed = allowed; this.syncControls(); }),
      bus.on('cinematicCamera', ({ active, paused }) => {
        if (!active) {
          if (this.cinematic.active) this.cinematic.stop(true);
          this.syncControls();
          this.emitCinematicState();
          return;
        }
        if (this.reducedMotion.matches || this.disposed || this.status !== 'ready' || this.preset !== 'play'
          || this.cameraTween || !this.visible || this.transitioning || document.hidden) return;
        if (!this.cinematic.active) {
          const pose = this.customCamera ?? { eye: PRESETS.play.eye, target: PRESETS.play.target, fov: this.fovForPreset('play') };
          this.cinematic.start(pose, this.targetPoint.toArray() as VectorTuple);
        }
        this.cinematic.setPaused(paused);
        this.syncControls();
        this.emitCinematicState();
        this.start();
      }),
      bus.on('cinematicTakeover', () => {
        if (!this.cinematic.active) return;
        this.cinematic.stop(true);
        this.syncControls();
        this.emitCinematicState();
      }),
      bus.on('cameraFocus', settings => { this.cameraFocus = { ...settings }; }),
      bus.on('lightingSettings', settings => {
        this.lightingSettings = { ...settings };
        this.lightRig.setLighting(settings);
        this.themeTransition.retarget(this.themeTransition.id, this.reducedMotion.matches, settings.color);
      }),
      bus.on('sceneTheme', id => this.setSceneTheme(id)),
      bus.on('scoreTimeline', timeline => {
        this.followFraming = timeline.mode === 'follow';
        if (this.followFraming) { this.freeCamera = false; this.controls.enabled = false; }
        this.updatePose();
        this.syncControls();
        this.start();
      }),
      bus.on('cameraCancel', move => { if (this.cameraTween?.id === move.id) this.cancelCamera(); }),
      bus.on('curtain', move => {
        this.curtain.setOpen(move.open, this.reducedMotion.matches ? 0 : move.duration);
        if (this.qualityMode === 'auto') {
          this.qualityDecisionMade = false; this.benchmarkElapsedMs = 0; this.benchmarkTotalMs = 0; this.benchmarkCount = 0;
          this.adaptiveElapsedMs = 0; this.adaptiveTotalMs = 0; this.adaptiveCount = 0;
        }
      }),
      bus.on('spotlightFocus', move => this.lightRig.setFocus(move.focused, this.reducedMotion.matches ? 0 : move.duration)),
      bus.on('motion', enabled => { this.motion = enabled; this.curtain.setMotion(enabled && !this.reducedMotion.matches); }),
      bus.on('lighting', level => { this.lightTarget = Math.max(0, Math.min(1, level)); this.lightRig.setIntensity(this.lightTarget); }),
      bus.on('rhythmSnapshot', snapshot => {
        this.comboEnergyTarget = snapshot.active && Number.isFinite(snapshot.combo)
          ? THREE.MathUtils.clamp(snapshot.combo / 50, 0, 1) : 0;
        // A miss or inactive session returns to the persisted lighting immediately.
        if (this.comboEnergyTarget === 0 || this.reducedMotion.matches) this.comboEnergy = this.comboEnergyTarget;
        this.start();
      }),
      bus.on('sceneVisible', visible => this.setVisible(visible)),
      bus.on('presentationBusy', busy => { this.transitioning = busy; if (busy) this.releaseSustainPointers(); this.syncControls(); }),
      bus.on('homePresenting', presenting => {
        const initializeHome = presenting && !this.homePresentationInitialized;
        this.homePresenting = presenting;
        if (initializeHome) {
          this.homePresentationInitialized = true;
          this.cinematicAmount = 1;
          this.lightRig.setCinematic(1);
          this.post?.setCinematic(1);
          this.renderer.toneMappingExposure = 0.72 + this.themeTransition.state.exposure - 0.07;
        }
      }),
      bus.on('quality', quality => this.setQualityMode(quality)),
      bus.on('chair', show => {
        this.showChair = show;
        const chair = this.model?.getObjectByName('chair');
        if (chair) chair.visible = show && this.activeInstrument === 'piano';
        this.renderer.shadowMap.needsUpdate = true;
      }),
      bus.on('inputEnabled', enabled => { this.enabled = enabled; if (!enabled) this.releasePointers(); this.syncControls(); }),
      bus.on('state', state => { this.enabled = state.enabled; this.syncControls(); }),
      bus.on('view', view => this.setVisible(view === '3d')),
      bus.on('panic', () => this.releasePointers()),
    );
    this.renderer.domElement.addEventListener('pointerdown', this.pointerDown, true);
    this.host.addEventListener('pointermove', this.pointerMove);
    this.renderer.domElement.addEventListener('wheel', this.cameraWheel, { passive: false, capture: true });
    // Capture may be lost when a view is hidden. Track the real pointer lifetime at document scope.
    document.addEventListener('pointerup', this.pointerEnd);
    document.addEventListener('pointercancel', this.pointerEnd);
    this.host.addEventListener('lostpointercapture', this.pointerCaptureLost);
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLost);
    document.addEventListener('visibilitychange', this.visibilityChanged);
    this.start();
  }

  setSceneTheme(id: SceneThemeId, immediate = false): void {
    this.themeTransition.retarget(id, immediate || this.reducedMotion.matches, this.lightingSettings.color);
    this.applyThemeState(this.themeTransition.update(0));
    this.start();
  }

  private applyThemeState(state: SceneThemeState): void {
    this.lightRig.setTheme(state);
    this.stageFloor.setTheme(state);
    this.atmosphere.setTheme(state);
    this.beamDust.setTheme(state);
    this.meadow.setTheme(state);
    this.curtain.setThemeOpacity(state.curtain);
    this.backdrops.update(state);
    if (this.bench.setTheme(state.cyberpunkBackground)) this.renderer.shadowMap.needsUpdate = true;
    this.applyInstrumentTheme(state.cyberpunkBackground);
    this.post?.setTheme(state);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(state.fogColor);
      this.scene.fog.density = state.fogDensity;
    }
    if (this.scene.background instanceof THREE.Color) this.scene.background.set(state.fogColor);
  }

  private applyInstrumentTheme(blend: number): void {
    if (!this.synth || blend === this.instrumentBlend) return;
    const value = THREE.MathUtils.clamp(blend, 0, 1);
    this.instrumentBlend = value;
    const pianoOpacity = 1 - value;
    if (this.model) {
      this.model.visible = pianoOpacity > 0;
      const transitioning = pianoOpacity > 0 && pianoOpacity < 1;
      for (const base of this.pianoOpacityMaterials) {
        base.material.opacity = base.opacity * pianoOpacity;
        if (base.material.transparent !== (base.transparent || transitioning)
          || base.material.depthWrite === (transitioning && !base.transparent)) {
          base.material.transparent = base.transparent || transitioning;
          base.material.depthWrite = base.transparent ? base.depthWrite : !transitioning;
          base.material.needsUpdate = true;
        }
      }
      const chair = this.model.getObjectByName('chair');
      if (chair) chair.visible = this.showChair && value < 0.5;
    }
    this.synth.setOpacity(value);
    const next = value >= 0.5 ? 'synth' : 'piano';
    if (next !== this.activeInstrument) {
      this.releasePointers();
      this.activeInstrument = next;
      this.keyImpacts?.setInstrument(next);
      this.keyMeshes.length = 0;
      const keys = next === 'synth' ? this.synth.keys : this.synth ? this.pianoKeys : [];
      this.keyMeshes.push(...keys);
      this.animator = next === 'synth' ? this.synthAnimator : this.pianoAnimator;
      this.pedal = next === 'synth' ? this.synth.pedal : this.pianoPedal;
      this.scene.updateMatrixWorld(true);
      this.fallingNotes?.bind(this.keyMeshes, this.keyMidis);
      this.renderer.domElement.setAttribute('aria-label', next === 'synth'
        ? '3D 赛博合成器舞台；点击琴键弹奏，拖拽空白舞台调整视角'
        : '3D 三角钢琴舞台；点击琴键弹奏，拖拽空白舞台调整视角');
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  private capturePianoOpacity(): void {
    if (!this.model) return;
    const materials = new Set<THREE.Material>();
    this.model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    this.pianoOpacityMaterials = [...materials].map(material => ({ material, transparent: material.transparent,
      opacity: material.opacity, depthWrite: material.depthWrite }));
  }

  load(): Promise<void> {
    if (!this.loading) this.loading = this.loadResources();
    return this.loading;
  }
  private async loadResources(): Promise<void> {
    const base = import.meta.env.BASE_URL + 'models/';
    this.bus.emit('sceneStatus', { status: 'loading', progress: 0 });
    const abort = new AbortController();
    this.abort = abort;
    const timeout = setTimeout(() => {
      if (!this.disposed && this.status === 'loading') this.reportError('钢琴模型加载超时（60 秒），包含模型解析阶段');
      else abort.abort();
    }, 60000);
    let loadedModel: THREE.Group | undefined;
    try {
      const mapPromise = fetch(base + 'keymap.json', { signal: abort.signal }).then(async response => {
        if (!response.ok) throw new Error(`琴键映射 HTTP ${response.status}`);
        return validateKeyMap(await response.json());
      });
      const modelPromise = fetch(base + 'piano_keys.glb', { signal: abort.signal }).then(response => {
        if (!response.ok) throw new Error(`钢琴模型 HTTP ${response.status}`);
        return response;
      });
      const [mapResult, modelResult] = await Promise.allSettled([mapPromise, modelPromise]);
      if (mapResult.status === 'rejected') throw mapResult.reason;
      if (modelResult.status === 'rejected') throw modelResult.reason;
      const map = mapResult.value;
      const modelResponse = modelResult.value;
      const contentLength = Number(modelResponse.headers.get('content-length')) || 10466308;
      const reader = modelResponse.body?.getReader();
      if (!reader) throw new Error('浏览器无法读取模型数据流');
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        chunks.push(value); size += value.byteLength;
        this.bus.emit('sceneStatus', { status: 'loading', progress: Math.min(0.85, size / contentLength * 0.85) });
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      this.bus.emit('sceneStatus', { status: 'loading', progress: 0.9 });
      // GLTF parsing is not natively abortable. Settle our wait on abort and dispose any late result.
      loadedModel = await new Promise<THREE.Group>((resolve, reject) => {
        const signal = abort.signal;
        const cancelled = () => reject(new DOMException('模型加载已取消', 'AbortError'));
        signal.addEventListener('abort', cancelled, { once: true });
        if (signal.aborted) { signal.removeEventListener('abort', cancelled); cancelled(); return; }
        new GLTFLoader().parseAsync(bytes.buffer, base).then(gltf => {
          signal.removeEventListener('abort', cancelled);
          if (this.disposed || signal.aborted || this.status === 'error') { this.disposeModel(gltf.scene); cancelled(); }
          else resolve(gltf.scene);
        }, error => { signal.removeEventListener('abort', cancelled); reject(error); });
      });
      if (this.disposed || abort.signal.aborted || this.status === 'error') { this.disposeModel(loadedModel); return; }
      solidifyModelMaterials(loadedModel);
      this.pianoAnimator = new KeyAnimator(loadedModel, map, this.bus);
      this.animator = this.pianoAnimator;
      this.model = loadedModel;
      const lacquerMaterials = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
      this.model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = !object.name.startsWith('key_');
        object.receiveShadow = true;
        if (object.name.startsWith('key_')) return;
        const replace = (material: THREE.Material): THREE.Material => {
          const existing = lacquerMaterials.get(material);
          if (existing) return existing;
          const source = material as THREE.MeshStandardMaterial;
          const lacquer = source instanceof THREE.MeshPhysicalMaterial
            ? new THREE.MeshPhysicalMaterial().copy(source)
            : new THREE.MeshPhysicalMaterial({
              color: source.color, map: source.map, normalMap: source.normalMap, normalScale: source.normalScale,
              roughness: source.roughness, metalness: source.metalness, roughnessMap: source.roughnessMap, metalnessMap: source.metalnessMap,
              emissive: source.emissive, emissiveIntensity: source.emissiveIntensity, emissiveMap: source.emissiveMap,
              aoMap: source.aoMap, aoMapIntensity: source.aoMapIntensity, alphaMap: source.alphaMap,
              bumpMap: source.bumpMap, bumpScale: source.bumpScale, displacementMap: source.displacementMap, displacementScale: source.displacementScale,
              envMap: source.envMap, side: source.side, transparent: source.transparent, opacity: source.opacity,
              alphaTest: source.alphaTest, depthWrite: source.depthWrite, vertexColors: source.vertexColors,
            });
          lacquer.clearcoat = 1;
          lacquer.clearcoatRoughness = 0.08;
          lacquer.envMapIntensity = 0.95;
          lacquer.name = source.name;
          lacquerMaterials.set(material, lacquer);
          this.sourceMaterials.add(material);
          return lacquer;
        };
        object.material = Array.isArray(object.material) ? object.material.map(replace) : replace(object.material);
      });
      this.pianoPedal = createSustainPedal(this.model, this.bus);
      this.pedal = this.pianoPedal;
      const chair = this.model.getObjectByName('chair');
      if (chair) chair.visible = this.showChair;
      for (const spec of map.keys) {
        const key = this.model.getObjectByName(spec.node) as THREE.Mesh;
        this.pianoKeys.push(key);
        this.keyMeshes.push(key);
        this.keyMidis.set(key, spec.midi);
      }
      this.capturePianoOpacity();
      this.synth = createCyberSynth(map, this.bus);
      this.synthAnimator = new KeyAnimator(this.synth.root, this.synth.keyMap, this.bus);
      for (const [key, midi] of this.synth.keyMidis) this.keyMidis.set(key, midi);
      this.scene.add(this.model, this.synth.root);
      this.instrumentBlend = -1;
      this.applyInstrumentTheme(this.themeTransition.state.cyberpunkBackground);
      this.fallingNotes = new FallingNotes(this.scene, this.bus, this.callbacks.now ?? (() => performance.now() / 1000));
      this.fallingNotes.bind(this.keyMeshes, this.keyMidis);
      this.fallingNotes.setQuality(this.quality);
      this.keyImpacts = new KeyImpactFeedback(this.scene, this.bus);
      this.keyImpacts.bind('piano', this.pianoKeys, this.keyMidis);
      this.keyImpacts.bind('synth', [...this.synth.keyMidis.keys()].filter((key): key is THREE.Mesh => key instanceof THREE.Mesh), this.synth.keyMidis);
      if (this.hdriLoading) {
        const signal = abort.signal;
        await new Promise<void>((resolve, reject) => {
          const cancelled = () => {
            signal.removeEventListener('abort', cancelled);
            reject(new DOMException('场景加载已取消', 'AbortError'));
          };
          signal.addEventListener('abort', cancelled, { once: true });
          this.hdriLoading!.then(() => {
            signal.removeEventListener('abort', cancelled);
            resolve();
          }, () => {
            signal.removeEventListener('abort', cancelled);
            resolve();
          });
          if (signal.aborted) cancelled();
        });
      }
      const themeState = this.themeTransition.state;
      this.applyThemeState(themeState);
      this.lightRig.setIntensity(1);
      this.lightRig.tick(0, true);
      this.lightLevel = this.spotlight.intensity / 190;
      this.post?.setLighting(this.lightLevel, 1, this.spotlight.angle, this.spotlight.target.position);
      this.post?.setCinematic(this.cinematicAmount);
      this.renderer.toneMappingExposure = 0.72 + themeState.exposure - this.cinematicAmount * 0.07;
      this.scene.updateMatrixWorld(true);
      this.camera.updateMatrixWorld(true);
      if (typeof this.renderer.compileAsync === 'function') await this.renderer.compileAsync(this.scene, this.camera);
      else this.renderer.compile?.(this.scene, this.camera);
      this.post?.render(0);
      this.firstFrameReady = true;
      this.renderer.shadowMap.needsUpdate = true;
      this.bus.emit('sceneStatus', { status: 'loading', progress: 0.97 });
      this.status = 'ready';
      this.syncControls();
      if (this.qualityMode === 'auto') {
        this.qualityDecisionMade = false; this.benchmarkElapsedMs = 0; this.benchmarkTotalMs = 0; this.benchmarkCount = 0;
      }
      this.bus.emit('sceneStatus', { status: 'ready', progress: 1 });
    } catch (error) {
      if (loadedModel) this.disposeModel(loadedModel, this.sourceMaterials);
      this.pianoAnimator?.dispose();
      this.synthAnimator?.dispose();
      this.synth?.dispose();
      if (!this.disposed && this.status !== 'error') this.reportError(error instanceof Error ? error.message : String(error));
    } finally { clearTimeout(timeout); }
  }

  private reportError(message: string): void {
    this.status = 'error'; this.error = message; this.controls.enabled = false;
    this.cinematic.stop(false);
    this.emitCinematicState();
    this.abort?.abort();
    this.releasePointers();
    this.bus.emit('sceneStatus', { status: 'error', progress: 0, error: `${message}。可返回平面琴房继续弹奏。` });
    this.stop();
  }
  private async loadHdri(): Promise<void> {
    try {
      const target = await loadHdriReflection(this.pmrem, `${import.meta.env.BASE_URL}hdri/brown_photostudio_01_1k.hdr`);
      if (this.disposed) { target.dispose(); return; }
      this.hdriTarget?.dispose();
      this.hdriTarget = target;
      this.scene.environment = target.texture;
      this.scene.environmentIntensity = this.quality === 'high' ? 0.16 : this.quality === 'medium' ? 0.12 : 0.07;
    } catch {
      // The procedural environment remains the fallback; no network is required.
    }
  }
  private cancelCamera(): void {
    const move = this.cameraTween;
    this.cameraTween = undefined;
    if (move) this.bus.emit('cameraCancelled', { id: move.id });
  }
  private activateFreeCamera(): void {
    if (this.preset !== 'play') return;
    this.controls.target.copy(this.targetPoint);
    this.controls.update();
    this.freeCamera = true;
    this.syncControls();
  }
  private readonly controlsChanged = (): void => {
    if (this.freeCamera) this.targetPoint.copy(this.controls.target);
  };
  private readonly controlsInteractionStarted = (): void => {
    this.controlsInteracting = true;
    if (this.cinematic.active) this.bus.emit('cinematicTakeover', undefined);
  };
  private readonly controlsInteractionEnded = (): void => {
    this.controlsInteracting = false;
    this.persistCustomCamera();
  };
  private persistCustomCamera(): void {
    if (!this.freeCamera || this.preset !== 'play' || this.controlsInteracting) return;
    this.customCamera = { version: 1, eye: this.activeCamera.position.toArray() as VectorTuple,
      target: this.controls.target.toArray() as VectorTuple, fov: this.camera.fov };
    try { localStorage.setItem(CAMERA_STORAGE_KEY, JSON.stringify(this.customCamera)); } catch { /* 当前视角仍可在本次会话中保持 */ }
  }
  clearCustomCamera(): void {
    this.customCamera = undefined;
    try { localStorage.removeItem(CAMERA_STORAGE_KEY); } catch { /* 重置当前会话视角 */ }
  }
  private syncControls(): void {
    const active = this.controlsAllowed && this.enabled && this.visible && !document.hidden && !this.transitioning
      && !this.cameraTween && !this.cinematic.running && this.status === 'ready' && this.freeCamera && this.preset === 'play';
    if (this.controls.enabled !== active) this.controls.enabled = active;
  }
  setCameraAxis(axis: 'x' | 'y' | 'z', value: number): void {
    if (!Number.isFinite(value) || this.preset !== 'play') return;
    if (this.cinematic.active) {
      this.bus.emit('cinematicTakeover', undefined);
      this.cinematic.stop(true, true);
      this.targetPoint.fromArray(this.cinematic.snapshot().target);
      this.emitCinematicState();
      this.activateFreeCamera();
    }
    this.cancelCamera();
    if (!this.freeCamera) { this.freeCamera = true; this.controls.target.copy(this.targetPoint); }
    this.activeCamera.position[axis] = value;
    this.controls.update();
    this.targetPoint.copy(this.controls.target);
    this.activeCamera.updateMatrixWorld();
    this.persistCustomCamera();
    this.syncControls();
  }
  setCameraTargetAxis(axis: 'x' | 'y' | 'z', value: number): void {
    if (!Number.isFinite(value) || this.preset !== 'play') return;
    if (this.cinematic.active) {
      this.bus.emit('cinematicTakeover', undefined);
      this.cinematic.stop(true, true);
      this.targetPoint.fromArray(this.cinematic.snapshot().target);
      this.emitCinematicState();
      this.activateFreeCamera();
    }
    this.cancelCamera();
    if (!this.freeCamera) this.freeCamera = true;
    this.controls.target[axis] = value;
    this.controls.update();
    this.targetPoint.copy(this.controls.target);
    this.activeCamera.updateMatrixWorld();
    this.persistCustomCamera();
    this.syncControls();
  }
  private updatePose(): void {
    if (this.preset === 'orbit') {
      const opening = this.curtain.snapshot().progress;
      const angle = ORBIT_START + this.orbitTime * 0.03;
      const breath = this.motion && !this.reducedMotion.matches ? Math.sin(this.orbitTime * 0.38) * 0.018 : 0;
      this.targetEye.set(
        PRESETS.menu.target[0] + Math.sin(angle) * (ORBIT_RADIUS - opening * 0.25),
        PRESETS.menu.eye[1] - opening * 0.15 + breath,
        PRESETS.menu.target[2] + Math.cos(angle) * (ORBIT_RADIUS - opening * 0.25),
      );
      this.targetPoint.fromArray(PRESETS.menu.target);
      this.pose.up.set(0, 1, 0); this.orthographicPose.up.set(0, 1, 0);
    } else {
      const preset = PRESETS[this.preset];
      const custom = this.preset === 'play' ? this.customCamera : undefined;
      if (this.followFraming && this.preset === 'play') {
        this.targetEye.set(0.27, 2.72, 3.9);
        this.targetPoint.set(0.27, 2.12, 0.28);
      } else {
        this.targetEye.fromArray(custom?.eye ?? preset.eye);
        this.targetPoint.fromArray(custom?.target ?? preset.target);
      }
      this.pose.up.fromArray(preset.up); this.orthographicPose.up.fromArray(preset.up);
    }
    this.pose.position.copy(this.targetEye); this.pose.lookAt(this.targetPoint);
    this.orthographicPose.position.copy(this.targetEye); this.orthographicPose.lookAt(this.targetPoint);
  }
  private useCameraForPreset(preset: Preset): void {
    this.keyImpacts?.restoreCamera(this.activeCamera);
    // Menu, orbit and play all share the same perspective camera; only the focal
    // length changes, so the piano and the real stage share one coherent lens.
    const next = this.camera;
    if (next === this.activeCamera) return;
    next.position.copy(this.activeCamera.position);
    next.quaternion.copy(this.activeCamera.quaternion);
    next.up.copy(this.activeCamera.up);
    this.activeCamera = next;
  }
  private fovForPreset(preset: Preset): number {
    if (preset === 'menu' || preset === 'orbit') return MENU_FOV;
    return preset === 'play' ? this.customCamera?.fov ?? PLAY_FOV : PLAY_FOV;
  }
  private applyFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
  private homeLensOffset(): { x: number; y: number } {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return { x: 0, y: 0 };
    const aspect = width / height;
    return aspect >= 1.25 ? { x: 0.18, y: 0.055 } : aspect >= 0.9 ? { x: 0.1, y: 0.03 } : { x: 0.04, y: 0 };
  }
  private updateHomeComposition(dt: number, immediate = false): void {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return;
    const offset = this.homePresenting && (this.preset === 'menu' || this.preset === 'orbit')
      ? this.homeLensOffset()
      : { x: 0, y: 0 };
    const ease = immediate || this.reducedMotion.matches ? 1 : 1 - Math.exp(-6 * dt);
    const nextX = this.lensShift + (offset.x - this.lensShift) * ease;
    const nextY = this.lensShiftY + (offset.y - this.lensShiftY) * ease;
    if (Math.abs(nextX - this.lensShift) < 0.0001 && Math.abs(nextY - this.lensShiftY) < 0.0001 && !immediate) return;
    this.lensShift = Math.abs(nextX - offset.x) < 0.002 ? offset.x : nextX;
    this.lensShiftY = Math.abs(nextY - offset.y) < 0.002 ? offset.y : nextY;
    this.camera.clearViewOffset();
    if (this.lensShift > 0.0001 || this.lensShiftY > 0.0001) {
      this.camera.setViewOffset(width, height, -width * this.lensShift, -height * this.lensShiftY, width, height);
    }
    this.camera.updateProjectionMatrix();
  }
  private poseForActiveCamera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.activeCamera === this.camera ? this.pose : this.orthographicPose;
  }
  private readonly frame = (now: number): void => {
    this.request = 0;
    if (this.disposed || !this.visible || document.hidden || this.status === 'error') return;
    const elapsed = this.lastTime ? (now - this.lastTime) / 1000 : 1 / 60;
    const dt = Math.min(0.05, elapsed);
    this.lastTime = now;
    this.updateHomeComposition(dt);
    this.keyImpacts?.restoreCamera(this.activeCamera);
    if (this.handheldApplied) {
      this.activeCamera.position.sub(this.handheldOffset);
      this.activeCamera.quaternion.copy(this.handheldBaseQuaternion);
      this.handheldApplied = false;
    }
    const themeState = this.themeTransition.update(dt);
    this.applyThemeState(themeState);
    this.frameTimes[this.timingCursor++ % this.frameTimes.length] = elapsed * 1000;
    this.frames++;
    const curtain = this.curtain.snapshot();
    const curtainSettled = curtain.progress === curtain.target && curtain.cloth.u === curtain.target && curtain.clothRight.u === curtain.target;
    if (this.qualityMode === 'auto' && this.status === 'ready' && curtainSettled) {
      if (!this.qualityDecisionMade) {
        this.benchmarkElapsedMs += elapsed * 1000;
        this.benchmarkTotalMs += elapsed * 1000;
        this.benchmarkCount++;
        if (this.benchmarkElapsedMs >= 2000) {
          this.qualityDecisionMade = true;
          const averageFrameMs = this.benchmarkTotalMs / this.benchmarkCount;
          this.applyQuality(qualityForDevice(chooseQuality(averageFrameMs), this.deviceProfile), 'auto', averageFrameMs);
        }
      } else if (this.quality !== 'low' && !this.cinematic.running && !this.cameraTween) {
        this.adaptiveElapsedMs += elapsed * 1000;
        this.adaptiveTotalMs += elapsed * 1000;
        this.adaptiveCount++;
        if (this.adaptiveElapsedMs >= 4000) {
          const averageFrameMs = this.adaptiveTotalMs / this.adaptiveCount;
          const next = adaptiveQuality(this.quality, averageFrameMs);
          this.adaptiveElapsedMs = 0; this.adaptiveTotalMs = 0; this.adaptiveCount = 0;
          if (next !== this.quality) this.applyQuality(next, 'auto', averageFrameMs);
        }
      }
    }
    if (this.preset === 'orbit' && this.motion && !this.reducedMotion.matches) this.orbitTime += dt;
    if (this.motion && !this.reducedMotion.matches) this.handheldTime += dt;
    const canBreathe = this.motion && !this.reducedMotion.matches
      && (this.preset === 'menu' || this.preset === 'orbit')
      && curtainSettled && curtain.target === 1 && !this.cameraTween && !this.cinematic.running && !this.controlsInteracting;
    this.handheldStrength += ((canBreathe ? 1 : 0) - this.handheldStrength) * (1 - Math.exp(-3 * dt));
    if (this.preset === 'orbit') this.updatePose();
    if (this.followFraming && this.preset === 'play' && !this.cinematic.active) {
      this.freeCamera = false;
      this.updatePose();
    }
    const targetPose = this.poseForActiveCamera();
    const move = this.cameraTween;
    if (this.cinematic.running) {
      const wasRestoring = this.cinematic.phase === 'restoring';
      this.cinematic.update(dt);
      const directed = this.cinematic.snapshot();
      if (directed.active) this.directedDof = directed.dof;
      this.targetPoint.fromArray(directed.target);
      this.emitCinematicState();
      if (wasRestoring && this.cinematic.phase === 'idle') this.activateFreeCamera();
    } else if (move) {
      move.elapsed += dt * 1000;
      const t = move.duration === 0 ? 1 : Math.min(1, move.elapsed / move.duration);
      const ease = t * t * (3 - 2 * t);
      this.activeCamera.position.lerpVectors(move.eye, this.targetEye, ease);
      this.activeCamera.quaternion.slerpQuaternions(move.rotation, targetPose.quaternion, ease);
      this.applyFov(move.fov + (move.targetFov - move.fov) * ease);
      if (t === 1) {
        this.cameraTween = undefined;
        this.activateFreeCamera();
        this.bus.emit('cameraSettled', { id: move.id });
      }
    } else if (this.freeCamera) {
      this.controls.update();
    } else {
      const ease = 1 - Math.exp(-5 * dt);
      this.activeCamera.position.lerp(this.targetEye, ease);
      this.activeCamera.quaternion.slerp(targetPose.quaternion, ease);
      if (this.preset === 'play' && this.activeCamera.position.distanceToSquared(this.targetEye) < 0.000001
        && this.activeCamera.quaternion.angleTo(targetPose.quaternion) < 0.001) this.activateFreeCamera();
    }
    if (this.reducedMotion.matches && !this.freeCamera) { this.activeCamera.position.copy(this.targetEye); this.activeCamera.quaternion.copy(targetPose.quaternion); }
    if (this.handheldStrength > 0.0001 && (this.preset === 'menu' || this.preset === 'orbit')) {
      const breath = handheldBreath(this.handheldTime);
      this.handheldBaseQuaternion.copy(this.activeCamera.quaternion);
      this.handheldOffset.set(breath.x, breath.y, breath.z).applyQuaternion(targetPose.quaternion).multiplyScalar(this.handheldStrength);
      this.activeCamera.position.add(this.handheldOffset);
      this.activeCamera.rotateZ(breath.roll * this.handheldStrength);
      this.handheldApplied = true;
    }
    this.keyImpacts?.applyCamera(this.activeCamera);
    this.syncControls();
    const curtainProgress = this.curtain.snapshot().progress;
    this.curtain.tick(dt);
    const openingState = this.curtain.snapshot();
    const opening = openingState.progress;
    const curtainFullyOpen = opening === 1 && openingState.cloth.u === 1 && openingState.clothRight.u === 1;
    if (curtainProgress !== opening && this.quality !== 'low') this.renderer.shadowMap.needsUpdate = true;
    this.lightRig.setOpening(opening);
    if (this.comboEnergy !== this.comboEnergyTarget) {
      const ease = this.reducedMotion.matches ? 1 : 1 - Math.exp(-6 * dt);
      this.comboEnergy += (this.comboEnergyTarget - this.comboEnergy) * ease;
      if (Math.abs(this.comboEnergyTarget - this.comboEnergy) < 0.001) this.comboEnergy = this.comboEnergyTarget;
    }
    this.lightRig.setComboEnergy(this.comboEnergy);
    this.atmosphere.setComboEnergy(this.comboEnergy);
    this.beamDust.setComboEnergy(this.comboEnergy);
    this.lightRig.tick(dt, this.reducedMotion.matches);
    this.atmosphere.setLighting(this.lightTarget, opening);
    this.beamDust.setLighting(
      this.lightTarget, opening, this.spotlight, this.lightRig.side, this.lightRig.breath,
      themeState.sideIntensity, themeState.cyberpunkBackground,
    );
    this.atmosphere.tick(dt, this.motion && !this.reducedMotion.matches);
    this.beamDust.tick(dt, this.motion && !this.reducedMotion.matches);
    this.meadow.tick(dt, this.motion && !this.reducedMotion.matches);
    this.backdrops.tick(dt, this.motion && !this.reducedMotion.matches);
    this.lightLevel = this.spotlight.intensity / 190;
    this.post?.setLighting(this.lightLevel, opening, this.spotlight.angle, this.spotlight.target.position);
    const homeComposition = this.homePresenting && (this.preset === 'menu' || this.preset === 'orbit');
    const curtainWasSettled = this.homeCurtainSettled;
    this.homeCurtainSettled = curtainFullyOpen;
    const stableHome = homeComposition && curtainWasSettled && curtainFullyOpen && !this.cameraTween;
    const cinematicTarget = homeComposition ? 1 : 0;
    this.cinematicAmount += (cinematicTarget - this.cinematicAmount) * (1 - Math.exp(-3 * dt));
    this.lightRig.setCinematic(this.cinematicAmount);
    this.post?.setCinematic(this.cinematicAmount);
    this.renderer.toneMappingExposure = 0.72 + themeState.exposure - this.cinematicAmount * 0.07;
    const environmentBase = this.quality === 'high' ? 0.16 : this.quality === 'medium' ? 0.12 : 0.07;
    this.scene.environmentIntensity = environmentBase * (1 + this.cinematicAmount * 0.15);
    const dofTarget = this.reducedMotion.matches ? 0 : this.cameraTween || this.cinematic.active || stableHome ? 1 : 0;
    this.dofAmount += (dofTarget - this.dofAmount) * (1 - Math.exp(-5 * dt));
    const menuFocus = homeComposition;
    const focusPoint = menuFocus ? PIANO_FOCUS : this.targetPoint;
    const fallbackFocusDistance = this.activeCamera.position.distanceTo(focusPoint);
    const directed = this.cinematic.active ? this.cinematic.snapshot() : undefined;
    this.post?.setMotionBlur(directed?.motionBlur ?? 0);
    if (this.cameraFocus.mode === 'deep') {
      this.post?.setDof(fallbackFocusDistance, 0, 0.006, 0);
    } else if (this.cameraFocus.mode === 'cinematic') {
      this.post?.setDof(directed?.dof.focusDistance ?? fallbackFocusDistance, 1, 0.008, 0.0022);
    } else if (this.cameraFocus.mode === 'manual') {
      this.post?.setDof(this.cameraFocus.focusDistance, this.cameraFocus.blur, 0.012, 0.006);
    } else if (directed) {
      this.post?.setDof(directed.dof.focusDistance, 1, directed.dof.maxBlur, directed.dof.aperture);
    } else if (this.cinematic.phase === 'restoring' && this.directedDof) {
      this.post?.setDof(fallbackFocusDistance, this.dofAmount, this.directedDof.maxBlur, this.directedDof.aperture);
    } else {
      this.post?.setDof(
        fallbackFocusDistance,
        this.dofAmount,
        menuFocus ? 0.0024 : 0.006,
        menuFocus ? 0.0001 : undefined,
      );
    }
    try {
      this.fallingNotes?.tick(dt);
      this.keyImpacts?.update(dt, this.callbacks.now?.() ?? performance.now() / 1000, this.reducedMotion.matches);
      this.pianoAnimator?.tick(dt);
      this.synthAnimator?.tick(dt);
      this.synth?.update(dt, this.reducedMotion.matches);
      if (this.activeInstrument === 'piano') this.pianoPedal?.update(dt, this.reducedMotion.matches);
      if (this.post) this.post.render(dt);
      else this.renderer.render(this.scene, this.activeCamera);
      if (this.visible && !this.disposed && !document.hidden) this.request = requestAnimationFrame(this.frame);
    } catch (error) { this.reportError(error instanceof Error ? error.message : String(error)); }
  };
  private start(): void {
    if (!this.request && this.visible && !document.hidden && !this.disposed && this.status !== 'error') {
      this.lastTime = 0; this.request = requestAnimationFrame(this.frame);
    }
  }
  private stop(): void { if (this.request) cancelAnimationFrame(this.request); this.request = 0; this.lastTime = 0; }
  private readonly visibilityChanged = (): void => {
    if (document.hidden) this.stop(); else this.start();
    this.syncControls();
  };
  private readonly contextLost = (event: Event): void => { event.preventDefault(); this.reportError('3D 图形上下文丢失'); };
  private setVisible(visible: boolean): void {
    this.visible = visible;
    this.bench.setVisible(visible);
    this.synth?.setVisible(visible);
    this.renderer.shadowMap.needsUpdate = true;
    if (visible) { this.resizeViewport(); this.start(); }
    else { this.releaseSustainPointers(); this.cinematic.stop(false); this.emitCinematicState(); this.cancelCamera(); this.stop(); }
    this.syncControls();
  }
  private resizeViewport(): void {
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.post?.setSize(width, height);
    const aspect = width / height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.updateHomeComposition(0, true);
    const halfWidth = 8.4 / 2;
    const halfHeight = halfWidth / aspect;
    this.orthographicCamera.left = -halfWidth; this.orthographicCamera.right = halfWidth;
    this.orthographicCamera.top = halfHeight; this.orthographicCamera.bottom = -halfHeight;
    this.orthographicCamera.updateProjectionMatrix();
  }
  private setQualityMode(setting: 'auto' | SceneQuality): void {
    if (setting === 'auto') {
      this.qualityMode = 'auto'; this.qualityDecisionMade = false;
      this.benchmarkElapsedMs = 0; this.benchmarkTotalMs = 0; this.benchmarkCount = 0;
      this.adaptiveElapsedMs = 0; this.adaptiveTotalMs = 0; this.adaptiveCount = 0;
      this.bus.emit('qualityState', { mode: 'auto', quality: this.quality, averageFrameMs: 0, frames: 0 });
      return;
    }
    this.qualityMode = 'manual'; this.qualityDecisionMade = true;
    this.applyQuality(setting, 'manual');
  }
  private applyQuality(quality: SceneQuality, mode: QualityMode, averageFrameMs?: number): void {
    this.quality = quality; this.qualityMode = mode;
    if (quality === 'high' && !this.hdriTarget && !this.hdriLoading) {
      this.hdriLoading = this.loadHdri().finally(() => { this.hdriLoading = undefined; });
    }
    this.scene.environmentIntensity = quality === 'high' ? 0.16 : quality === 'medium' ? 0.12 : 0.07;
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.autoUpdate = quality === 'high';
    this.lightRig.setQuality(quality);
    this.curtain.setQuality(quality);
    this.stageFloor.setQuality(quality);
    this.atmosphere.setQuality(quality);
    this.beamDust.setQuality(quality);
    this.meadow.setQuality(quality);
    this.fallingNotes?.setQuality(quality);
    this.renderer.shadowMap.needsUpdate = true;
    const pixelCap = quality === 'high' ? 2 : quality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelCap));
    this.beamDust.setPixelRatio(this.renderer.getPixelRatio());
    this.keyImpacts?.setPixelRatio(this.renderer.getPixelRatio());
    this.post?.setPixelRatio(this.renderer.getPixelRatio());
    this.post?.setQuality(quality);
    this.post?.setEffect('dof', quality === 'high');
    const maxAnisotropy = this.renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
    this.stageFloor.texture.anisotropy = quality === 'high' ? Math.min(8, maxAnisotropy)
      : quality === 'medium' ? Math.min(4, maxAnisotropy) : 1;
    this.stageFloor.texture.needsUpdate = true;
    this.resizeViewport();
    this.bus.emit('qualityState', { mode, quality, ...(averageFrameMs === undefined ? {} : { averageFrameMs }), frames: this.benchmarkCount });
  }

  private setRayFromPointer(event: PointerEvent): void {
    this.activeCamera.updateMatrixWorld();
    this.scene.updateMatrixWorld();
    this.raycaster.near = this.activeCamera.near;
    this.raycaster.far = this.activeCamera.far;
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
  }
  private pick(event: PointerEvent): number | undefined {
    this.setRayFromPointer(event);
    this.hits.length = 0;
    this.raycaster.intersectObjects(this.keyMeshes, false, this.hits);
    const midi = this.hits.length ? this.keyMidis.get(this.hits[0].object) : undefined;
    return midi !== undefined && midi >= MIN_MIDI && midi <= MAX_MIDI ? midi : undefined;
  }
  private pickSustainPedal(event: PointerEvent): boolean {
    if (!this.pedal) return false;
    this.setRayFromPointer(event);
    return this.pedal.hitTest(this.raycaster, this.hits);
  }
  private readonly pointerDown = (event: PointerEvent): void => {
    if (event.target !== this.renderer.domElement) return;
    if (!this.enabled || !this.visible || this.transitioning || this.status !== 'ready' || this.pointers.has(event.pointerId) || this.sustainPointers.has(event.pointerId)) return;
    if (event.button !== 0 && !(event.button === 2 && this.cinematic.active)) return;
    const midi = this.pick(event);
    if (midi === undefined) {
      if (event.button === 0 && this.pickSustainPedal(event)) {
        event.preventDefault(); event.stopPropagation(); this.renderer.domElement.focus({ preventScroll: true });
        this.renderer.domElement.setPointerCapture(event.pointerId);
        this.sustainPointers.add(event.pointerId);
        this.callbacks.sustain?.(`scene:${event.pointerId}`, true);
        return;
      }
      if (this.cinematic.active && (event.button === 0 || event.button === 2)) {
        this.cameraGesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }
      return;
    }
    if (event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); this.renderer.domElement.focus({ preventScroll: true });
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, midi);
    this.callbacks.press(`scene:${event.pointerId}`, midi);
  };
  private readonly pointerMove = (event: PointerEvent): void => {
    if (this.sustainPointers.has(event.pointerId)) return;
    if (this.cameraGesture?.id === event.pointerId) {
      if (Math.hypot(event.clientX - this.cameraGesture.x, event.clientY - this.cameraGesture.y) >= 6) {
        this.cameraGesture = undefined;
        this.bus.emit('cinematicTakeover', undefined);
      }
      return;
    }
    if (!this.visible || this.transitioning) return;
    const midi = this.pointers.get(event.pointerId);
    if (midi !== undefined && this.pick(event) !== midi) this.releasePointer(event.pointerId);
  };
  private readonly pointerEnd = (event: PointerEvent): void => {
    if (this.cameraGesture?.id === event.pointerId) this.cameraGesture = undefined;
    this.releasePointer(event.pointerId);
  };
  private readonly cameraWheel = (event: WheelEvent): void => {
    if (!this.cinematic.active) return;
    event.preventDefault();
    this.bus.emit('cinematicTakeover', undefined);
  };
  private readonly pointerCaptureLost = (event: PointerEvent): void => {
    if (this.visible && !this.transitioning) this.releasePointer(event.pointerId);
  };
  private releasePointer(id: number): void {
    const noteHeld = this.pointers.delete(id);
    const sustainHeld = this.sustainPointers.delete(id);
    if (!noteHeld && !sustainHeld) return;
    if (this.renderer.domElement.hasPointerCapture(id)) this.renderer.domElement.releasePointerCapture(id);
    if (noteHeld) this.callbacks.release(`scene:${id}`);
    if (sustainHeld) this.callbacks.sustain?.(`scene:${id}`, false);
  }
  private releasePointers(): void { for (const id of new Set([...this.pointers.keys(), ...this.sustainPointers])) this.releasePointer(id); }
  private releaseSustainPointers(): void { for (const id of [...this.sustainPointers]) this.releasePointer(id); }

  diagnostics() {
    const shellNames = new Set(['chair', 'piano_body', 'piano_metal', 'piano_velvet', 'piano_wood']);
    const shells: { name: string; side: number; transparent: boolean; opacity: number; depthWrite: boolean; alphaTest: number }[] = [];
    let keyMeshes = 0;
    let opaqueDoubleSidedKeys = 0;
    this.model?.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      if (object.name.startsWith('key_')) {
        keyMeshes++;
        if (materials.every(material => material instanceof THREE.MeshStandardMaterial
          && material.side === THREE.DoubleSide && !material.transparent
          && material.opacity === 1 && material.depthWrite && material.alphaTest === 0)) opaqueDoubleSidedKeys++;
        return;
      }
      if (!shellNames.has(object.name)) return;
      for (const material of materials) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        shells.push({ name: object.name, side: material.side, transparent: material.transparent,
          opacity: material.opacity, depthWrite: material.depthWrite, alphaTest: material.alphaTest });
      }
    });
    return { cameraNear: this.camera.near, cameraFar: this.camera.far, shells, keyMeshes, opaqueDoubleSidedKeys };
  }

  auditOrbitClearance(samples = 360) {
    if (!this.model) return { ready: false, samples: 0, rays: 0, blockedRays: 0, blocked: [] as unknown[] };
    this.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(this.model);
    const points: THREE.Vector3[] = [];
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      points.push(new THREE.Vector3(x, y, z));
    }
    const occluders: THREE.Mesh[] = [];
    this.scene.traverseVisible(object => {
      if (!(object instanceof THREE.Mesh) || !object.name.startsWith('stage-curtain-')) return;
      object.geometry.computeBoundingSphere();
      occluders.push(object);
    });
    const steps = Math.max(1, Math.floor(samples));
    const target = new THREE.Vector3().fromArray(PRESETS.menu.target);
    const origin = new THREE.Vector3();
    const direction = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const blocked: { angle: number; point: number[]; object: string }[] = [];
    let blockedRays = 0;
    for (let i = 0; i < steps; i++) {
      const angle = ORBIT_START + i / steps * Math.PI * 2;
      origin.set(
        target.x + Math.sin(angle) * (ORBIT_RADIUS - 0.25),
        PRESETS.menu.eye[1] - 0.15,
        target.z + Math.cos(angle) * (ORBIT_RADIUS - 0.25),
      );
      for (const point of points) {
        direction.subVectors(point, origin);
        const distance = direction.length();
        raycaster.set(origin, direction.normalize());
        raycaster.near = 0;
        raycaster.far = distance - 0.001;
        const hit = raycaster.intersectObjects(occluders, false)[0];
        if (!hit) continue;
        blockedRays++;
        if (blocked.length < 20) blocked.push({ angle, point: point.toArray(), object: hit.object.name });
      }
    }
    return { ready: true, samples: steps, rays: steps * points.length, blockedRays, blocked };
  }

  snapshot() {
    const times = Array.from(this.frameTimes).filter(value => value > 0).sort((a, b) => a - b);
    const average = times.length ? times.reduce((sum, value) => sum + value, 0) / times.length : 0;
    let sceneShadowCasters = 0;
    this.scene.traverseVisible(object => { if (object instanceof THREE.Light && object.castShadow) sceneShadowCasters++; });
    return { status: this.status, error: this.error, firstFrameReady: this.firstFrameReady, preset: this.preset, quality: this.quality, qualityMode: this.qualityMode,
      qualityDecisionMade: this.qualityDecisionMade, benchmarkElapsedMs: this.benchmarkElapsedMs, benchmarkFrames: this.benchmarkCount,
      deviceProfile: this.deviceProfile, adaptiveWindowMs: this.adaptiveElapsedMs,
      visible: this.visible, running: Boolean(this.request), motion: this.motion && !this.reducedMotion.matches,
      pointers: this.pointers.size, sustainPointers: this.sustainPointers.size, lightLevel: this.lightLevel, lightTarget: this.lightTarget, light: this.lightRig.snapshot(),
      curtain: this.curtain.snapshot(), cameraType: this.activeCamera instanceof THREE.OrthographicCamera ? 'orthographic' : 'perspective',
      atmosphere: this.atmosphere.snapshot(), beamDust: this.beamDust.snapshot(), meadow: this.meadow.snapshot(), floorReflection: this.stageFloor.reflection.visible, floorReflectionOpacity: this.stageFloor.reflectionOpacity,
      floorSurface: this.stageFloor.snapshot(),
      fov: this.activeCamera instanceof THREE.PerspectiveCamera ? this.activeCamera.fov : null,
      cameraMoving: Boolean(this.cameraTween), frames: this.frames, fps: average ? 1000 / average : 0,
      frameP95Ms: times[Math.floor(times.length * 0.95)] ?? 0,
      shadowEnabled: this.renderer.shadowMap.enabled, shadowSize: this.spotlight.shadow.mapSize.x, sceneShadowCasters, pixelRatio: this.renderer.getPixelRatio(),
      drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
      cameraPosition: this.activeCamera.position.toArray(), cameraQuaternion: this.activeCamera.quaternion.toArray(),
      cameraTarget: this.targetPoint.toArray(), customCamera: Boolean(this.customCamera), lensShift: this.lensShift, lensShiftY: this.lensShiftY,
      handheld: { active: this.handheldStrength > 0.01, strength: this.handheldStrength, amplitudeMm: 6, rollDeg: 0.1 },
      cinematic: { ...this.cinematic.snapshot(), reducedMotion: this.reducedMotion.matches },
      cameraFocus: { ...this.cameraFocus },
      lighting: { ...this.lightingSettings },
      theme: { ...this.themeTransition.snapshot(), curtain: this.themeTransition.state.curtain,
        particles: this.atmosphere.snapshot(), floorTint: this.themeTransition.state.floorTint, reflection: this.stageFloor.reflectionOpacity },
      backdrops: this.backdrops.snapshot(),
      post: this.post?.snapshot(),
      environmentIntensity: this.scene.environmentIntensity,
      exposure: this.renderer.toneMappingExposure,
      fog: this.scene.fog instanceof THREE.FogExp2 ? { color: `#${this.scene.fog.color.getHexString()}`, density: this.scene.fog.density } : null,
      controls: { enabled: this.controls.enabled, allowed: this.controlsAllowed, free: this.freeCamera,
        minDistance: this.controls.minDistance, maxDistance: this.controls.maxDistance,
        minPolarAngle: this.controls.minPolarAngle, maxPolarAngle: this.controls.maxPolarAngle,
        minAzimuthAngle: this.controls.minAzimuthAngle, maxAzimuthAngle: this.controls.maxAzimuthAngle,
        maxTargetRadius: this.controls.maxTargetRadius },
      chairVisible: this.model?.getObjectByName('chair')?.visible ?? false, bench: this.bench.snapshot(), animation: this.animator?.snapshot(), fallingNotes: this.fallingNotes?.snapshot(), followFraming: this.followFraming, hdri: Boolean(this.hdriTarget),
      instrument: { active: this.activeInstrument, blend: this.instrumentBlend, keyCount: this.keyMeshes.length,
        pianoVisible: this.model?.visible ?? false, synthVisible: this.synth?.root.visible ?? false, synth: this.synth?.snapshot() },
      sustainPedal: this.pedal?.snapshot() ?? { ready: false }, keyImpacts: this.keyImpacts?.snapshot() };
  }
  cinematicClearance() {
    const model = this.model;
    if (!model) return { ready: false };
    this.scene.updateMatrixWorld(true);
    this.activeCamera.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    const samples = [-0.8, 0, 0.8].flatMap(x => [-0.6, 0, 0.6].map(y => ({ x, y })));
    const hits = samples.map(({ x, y }) => {
      raycaster.setFromCamera(new THREE.Vector2(x, y), this.activeCamera);
      raycaster.near = 0.005;
      raycaster.far = 10;
      const hit = raycaster.intersectObject(model, true)[0];
      return { x, y, object: hit?.object.name ?? null, distance: hit?.distance ?? null };
    });
    return { ready: true, cameraNear: this.activeCamera instanceof THREE.PerspectiveCamera ? this.activeCamera.near : null,
      eye: this.camera.position.toArray(), hits };
  }
  benchClearance() {
    if (!this.bench.root.visible) return { ready: false, eye: this.activeCamera.position.toArray(), screenHits: [], blockedKeys: [], sampledKeys: 0 };
    this.scene.updateMatrixWorld(true);
    this.activeCamera.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    const meshes = this.bench.meshes.filter(mesh => {
      let current: THREE.Object3D | null = mesh;
      while (current) { if (!current.visible) return false; current = current.parent; }
      return true;
    });
    const direction = new THREE.Vector3();
    const point = new THREE.Vector3();
    const screenHits = [-0.8, 0, 0.8].flatMap(x => [-0.6, 0, 0.6].map(y => {
      raycaster.setFromCamera(new THREE.Vector2(x, y), this.activeCamera);
      raycaster.near = 0.005;
      raycaster.far = 10;
      const hit = raycaster.intersectObjects(meshes, false)[0];
      return { x, y, object: hit?.object.name ?? null, distance: hit?.distance ?? null };
    }));
    const blockedKeys: { midi: number; object: string; distance: number }[] = [];
    let sampledKeys = 0;
    for (const mesh of this.keyMeshes) {
      point.copy(this.keyWorldPoint(this.keyMidis.get(mesh)!, false, point));
      mesh.localToWorld(point);
      const projected = point.clone().project(this.activeCamera);
      if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1) continue;
      sampledKeys++;
      direction.subVectors(point, this.activeCamera.position);
      const distance = direction.length();
      raycaster.set(this.activeCamera.position, direction.normalize());
      raycaster.near = 0.005;
      raycaster.far = distance - 0.001;
      const hit = raycaster.intersectObjects(meshes, false)[0];
      if (hit) blockedKeys.push({ midi: this.keyMidis.get(mesh)!, object: hit.object.name, distance: hit.distance });
    }
    return { ready: true, eye: this.activeCamera.position.toArray(), screenHits, blockedKeys, sampledKeys };
  }
  modelGeometry() {
    if (!this.model) return { ready: false, bounds: null, meshes: [] };
    this.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(this.model);
    const meshes: { name: string; min: number[]; max: number[] }[] = [];
    this.model.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const box = new THREE.Box3().setFromObject(object);
      if (box.isEmpty()) return;
      meshes.push({ name: object.name, min: box.min.toArray(), max: box.max.toArray() });
    });
    return { ready: true, bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() }, meshes };
  }
  modelComposition() {
    if (!this.model) return { ready: false, vertices: 0, left: 0, right: 0, top: 0, bottom: 0, centerX: 0, centerY: 0, width: 0, height: 0, lensShift: this.lensShift, lensShiftY: this.lensShiftY };
    this.scene.updateMatrixWorld(true);
    this.activeCamera.updateMatrixWorld();
    const point = new THREE.Vector3();
    let left = 1, right = -1, top = 1, bottom = -1, vertices = 0;
    this.model.traverse(object => {
      if (!(object instanceof THREE.Mesh) || !object.visible) return;
      let current: THREE.Object3D | null = object;
      while (current && current !== this.model) {
        if (current.name === 'chair' || !current.visible) return;
        current = current.parent;
      }
      const positions = object.geometry.getAttribute('position');
      if (!positions) return;
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld).project(this.activeCamera);
        if (point.z < -1 || point.z > 1) continue;
        const x = (point.x + 1) / 2, y = (1 - point.y) / 2;
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
        vertices++;
      }
    });
    return { ready: vertices > 0, vertices, left, right, top, bottom, centerX: (left + right) / 2,
      centerY: (top + bottom) / 2, width: right - left, height: bottom - top, lensShift: this.lensShift, lensShiftY: this.lensShiftY };
  }
  private keyWorldPoint(midi: number, label: boolean, target: THREE.Vector3): THREE.Vector3 {
    const black = BLACK_NOTES.has(midi % 12);
    if (this.activeInstrument === 'synth') {
      return target.set(0, black ? 0.032 : label ? 0.012 : 0.006, black ? 0.19 : label ? 0.3 : 0.33);
    }
    return target.set(0, label ? black ? 0.032 : 0.012 : 0.032, label ? black ? 0.258 : 0.37 : 0.31);
  }
  /** Read-only QA helper: project the actual current key geometry to screen. */
  keyScreen(midi: number) {
    const mesh = this.keyMeshes.find(key => this.keyMidis.get(key) === midi);
    if (!mesh) return null;
    mesh.updateWorldMatrix(true, false);
    const point = this.keyWorldPoint(midi, false, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).project(this.activeCamera);
    const bounds = this.renderer.domElement.getBoundingClientRect();
    return { x: bounds.left + (point.x + 1) / 2 * bounds.width, y: bounds.top + (1 - point.y) / 2 * bounds.height };
  }
  /** Read-only QA helper: project the actual current key geometry to screen. */
  keyLabelScreen(midi: number) {
    const mesh = this.keyMeshes.find(key => this.keyMidis.get(key) === midi);
    if (!mesh) return null;
    mesh.updateWorldMatrix(true, false);
    this.activeCamera.updateMatrixWorld();
    this.labelPoint.copy(this.keyWorldPoint(midi, true, this.labelPoint)).applyMatrix4(mesh.matrixWorld).project(this.activeCamera);
    const bounds = this.renderer.domElement.getBoundingClientRect();
    return {
      x: bounds.left + (this.labelPoint.x + 1) / 2 * bounds.width,
      y: bounds.top + (1 - this.labelPoint.y) / 2 * bounds.height,
      visible: this.preset !== 'orbit' && this.labelPoint.z > -1 && this.labelPoint.z < 1
        && Math.abs(this.labelPoint.x) < 1.04 && Math.abs(this.labelPoint.y) < 1.04,
    };
  }
  /** Read-only QA helper: project the articulated sustain pedal to screen. */
  sustainPedalScreen() {
    if (!this.pedal) return null;
    this.activeCamera.updateMatrixWorld();
    this.model?.updateWorldMatrix(true, true);
    const bounds = this.renderer.domElement.getBoundingClientRect();
    let world = this.pedal.interactionPosition(new THREE.Vector3());
    let hittable = false;
    let depth = 0.5;
    let height = 0.5;
    for (const candidateDepth of [0.96, 0.88, 0.78, 0.68, 0.58, 0.48, 0.38, 0.28]) {
      for (const candidateHeight of [0.78, 0.52, 0.26]) {
        const candidate = this.pedal.interactionPosition(new THREE.Vector3(), candidateDepth, candidateHeight);
        const direction = candidate.clone().sub(this.activeCamera.position);
        this.raycaster.set(this.activeCamera.position, direction.clone().normalize());
        this.raycaster.near = 0.01;
        this.raycaster.far = direction.length();
        if (this.pedal.hitTest(this.raycaster, this.hits)) {
          world = candidate;
          hittable = true;
          depth = candidateDepth;
          height = candidateHeight;
          break;
        }
      }
      if (hittable) break;
    }
    let occluder: string | undefined;
    if (!hittable) {
      const direction = world.clone().sub(this.activeCamera.position);
      this.raycaster.set(this.activeCamera.position, direction.normalize());
      this.raycaster.far = direction.length();
      this.hits.length = 0;
      this.raycaster.intersectObject(this.model!, true, this.hits);
      occluder = this.hits.find(hit => {
        let current: THREE.Object3D | null = hit.object;
        while (current) { if (!current.visible) return false; current = current.parent; }
        return hit.object instanceof THREE.Mesh;
      })?.object.name;
    }
    const point = world.project(this.activeCamera);
    return {
      x: bounds.left + (point.x + 1) / 2 * bounds.width,
      y: bounds.top + (1 - point.y) / 2 * bounds.height,
      hittable,
      occluder,
      depth,
      height,
    };
  }
  sustainPedalLabelScreen() {
    if (!this.pedal || !this.model) return null;
    this.activeCamera.updateMatrixWorld();
    this.model.updateWorldMatrix(true, true);
    const world = this.pedal.labelPosition(new THREE.Vector3());
    const direction = world.clone().sub(this.activeCamera.position);
    const distance = direction.length();
    this.raycaster.set(this.activeCamera.position, direction.normalize());
    this.raycaster.near = 0.01;
    this.raycaster.far = Math.max(0.01, distance - 0.015);
    this.hits.length = 0;
    this.raycaster.intersectObject(this.model, true, this.hits);
    const blocked = this.hits.some(hit => {
      let current: THREE.Object3D | null = hit.object;
      while (current) { if (!current.visible) return false; current = current.parent; }
      return true;
    });
    const point = world.project(this.activeCamera);
    const bounds = this.renderer.domElement.getBoundingClientRect();
    return {
      x: bounds.left + (point.x + 1) / 2 * bounds.width,
      y: bounds.top + (1 - point.y) / 2 * bounds.height,
      visible: this.visible && this.preset !== 'orbit' && !this.transitioning && !this.cinematic.active
        && point.z > -1 && point.z < 1 && Math.abs(point.x) < 0.94 && Math.abs(point.y) < 0.94 && !blocked,
    };
  }
  /** Toggle one post effect independently (used by QA and look-dev). */
  setPostEffect(effect: PostEffect, enabled: boolean): void {
    this.post?.setEffect(effect, enabled);
  }
  seekCinematic(seconds: number): void {
    this.cinematic.seek(seconds);
    this.emitCinematicState();
  }
  private emitCinematicState(): void {
    const state = this.cinematic.snapshot();
    const key = `${state.active}:${state.paused}:${state.phase}:${state.group}:${state.shot}:${state.blackout}`;
    if (key === this.cinematicStateKey) return;
    this.cinematicStateKey = key;
    this.bus.emit('cinematicState', { active: state.active, paused: state.paused, phase: state.phase,
      group: state.group, shot: state.shot, blackout: state.blackout });
  }
  private disposeModel(model: THREE.Object3D, sourceMaterials: Iterable<THREE.Material> = []): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>(sourceMaterials);
    const textures = new Set<THREE.Texture>();
    model.traverse(object => {
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
        }
      }
    });
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose()); textures.forEach(texture => texture.dispose());
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.abort?.abort(); this.cinematic.dispose(); this.emitCinematicState(); this.cancelCamera(); this.stop(); this.releasePointers();
    this.off.forEach(off => off()); this.resize.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.pointerDown, true);
    this.host.removeEventListener('pointermove', this.pointerMove);
    this.renderer.domElement.removeEventListener('wheel', this.cameraWheel, { capture: true });
    document.removeEventListener('pointerup', this.pointerEnd);
    document.removeEventListener('pointercancel', this.pointerEnd);
    this.host.removeEventListener('lostpointercapture', this.pointerCaptureLost);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    document.removeEventListener('visibilitychange', this.visibilityChanged);
    this.controls.removeEventListener('change', this.controlsChanged);
    this.controls.removeEventListener('start', this.controlsInteractionStarted);
    this.controls.removeEventListener('end', this.controlsInteractionEnded);
    this.controls.dispose();
    this.pianoAnimator?.dispose();
    this.synthAnimator?.dispose();
    this.keyImpacts?.restoreCamera(this.activeCamera);
    this.keyImpacts?.dispose();
    this.fallingNotes?.dispose();
    this.pianoPedal?.dispose();
    this.synth?.dispose();
    if (this.model) this.disposeModel(this.model, this.sourceMaterials);
    this.curtain.dispose(); this.lightRig.dispose(); this.atmosphere.dispose(); this.beamDust.dispose(); this.meadow.dispose(); this.backdrops.dispose(); this.bench.dispose();
    this.stageFloor.dispose();
    this.hdriTarget?.dispose();
    this.post?.dispose();
    this.environment.dispose(); this.pmrem.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
