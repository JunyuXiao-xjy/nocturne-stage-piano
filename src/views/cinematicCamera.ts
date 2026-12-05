import * as THREE from 'three';
import { gsap } from 'gsap';

export type CinematicVector = [number, number, number];
export type CinematicPose = { eye: CinematicVector; target: CinematicVector; fov: number };
export type CinematicPhase = 'idle' | 'hold' | 'blackout' | 'restoring';
export type CinematicEase = 'power2.inOut' | 'sine.inOut';

interface CinematicOrbit {
  center: [number, number];
  radius: number;
  startAngle: number;
  endAngle: number;
}

export interface CinematicShot extends CinematicPose {
  id: string;
  group: number;
  duration: number;
  moveDuration: number;
  endEye: CinematicVector;
  endTarget: CinematicVector;
  endFov?: number;
  focusDistance: number;
  endFocusDistance?: number;
  aperture: number;
  endAperture?: number;
  maxBlur: number;
  endMaxBlur?: number;
  roll: number;
  endRoll?: number;
  ease: CinematicEase;
  orbit?: CinematicOrbit;
  breath?: { amplitude: number; frequency: number };
  motionBlur?: number;
}

export const GROUP_A_CUTS = [0, 9] as const;
export const GROUP_B_CUTS = [12.6, 15.6, 21.6] as const;
export const GROUP_C_CUTS = [25.7, 35.7, 42.7] as const;
export const GROUP_D_CUTS = [46.8, 54.8] as const;
export const CINEMATIC_GROUP_CUTS = [GROUP_A_CUTS, GROUP_B_CUTS, GROUP_C_CUTS, GROUP_D_CUTS] as const;
export const CINEMATIC_GROUP_NAMES = ['开场与氛围', '细节与机械', '宏大与律动', '收尾与情绪'] as const;
export const CINEMATIC_BLACKOUT_MS = 100;
export const CINEMATIC_RESTORE_MS = 1200;
export const CINEMATIC_DURATION = 64.8;

const orbit: CinematicOrbit = {
  center: [0, 0],
  radius: 5,
  startAngle: -Math.PI / 4,
  endAngle: -Math.PI / 2,
};

export const CINEMATIC_SHOTS: readonly CinematicShot[] = [
  { id: 'stage-high-establish', group: 1, duration: 9, moveDuration: 8.2, ease: 'sine.inOut',
    eye: [6.4, 5.8, 8.6], endEye: [5.7, 4.9, 7.3],
    target: [0, 1.35, -1], endTarget: [0, 1.45, -0.9], fov: 46, endFov: 44,
    focusDistance: 12.366, endFocusDistance: 10.676, aperture: 0.00002, endAperture: 0.00002, maxBlur: 0.001, endMaxBlur: 0.001, roll: 0 },
  { id: 'stage-side-pan', group: 1, duration: 3.5, moveDuration: 3, ease: 'sine.inOut',
    eye: [5.9, 2.75, 2.8], endEye: [4.6, 2.62, 2.45],
    target: [0, 1.65, -0.25], endTarget: [0.1, 1.72, -0.3], fov: 43, endFov: 42,
    focusDistance: 6.136, endFocusDistance: 5.774, aperture: 0.0016, endAperture: 0.0016, maxBlur: 0.006, endMaxBlur: 0.006, roll: 0 },
  { id: 'keys-macro-push', group: 2, duration: 3, moveDuration: 2.7, ease: 'power2.inOut',
    eye: [0.92, 2.18, 1.6], endEye: [0.72, 2.02, 1.05],
    target: [0.72, 1.78, 0.3], endTarget: [0.58, 1.79, 0.15], fov: 34, endFov: 32,
    focusDistance: 1.429, endFocusDistance: 0.832, aperture: 0.008, endAperture: 0.008, maxBlur: 0.012, endMaxBlur: 0.012, roll: 0 },
  { id: 'strings-mechanical-pan', group: 2, duration: 6, moveDuration: 5.4, ease: 'sine.inOut',
    eye: [1.9, 3.15, -0.65], endEye: [0.55, 2.8, -0.25],
    target: [0, 2.05, -1.45], endTarget: [-0.2, 2.14, -1.5], fov: 37, endFov: 36,
    focusDistance: 2.326, endFocusDistance: 1.607, aperture: 0.0025, endAperture: 0.0025, maxBlur: 0.006, endMaxBlur: 0.006, roll: 0 },
  { id: 'player-three-quarter-pull', group: 2, duration: 4, moveDuration: 3.6, ease: 'sine.inOut',
    eye: [3.7, 2.65, 3.15], endEye: [4.55, 2.9, 3.9],
    target: [0, 1.8, 0.1], endTarget: [0, 1.82, -0.05], fov: 42, endFov: 43,
    focusDistance: 5.153, endFocusDistance: 5.853, aperture: 0.002, endAperture: 0.002, maxBlur: 0.007, endMaxBlur: 0.007, roll: 0 },
  { id: 'stage-low-flight', group: 3, duration: 10, moveDuration: 9.2, ease: 'sine.inOut',
    eye: [0.15, 0.58, 10.8], endEye: [0.15, 1.05, 6.4],
    target: [0, 1.35, -0.9], endTarget: [0, 1.45, -0.9], fov: 44, endFov: 46,
    focusDistance: 11.727, endFocusDistance: 7.613, aperture: 0.00004, endAperture: 0.00004, maxBlur: 0.001, endMaxBlur: 0.001, roll: 0 },
  { id: 'stage-left-orbit', group: 3, duration: 7, moveDuration: 6.6, ease: 'sine.inOut', orbit,
    eye: [-3.5355339059327378, 2.7, 3.5355339059327378], endEye: [-5, 3, 0],
    target: [0, 1.72, 0], endTarget: [0, 1.72, 0], fov: 44, endFov: 45,
    focusDistance: 4.415, endFocusDistance: 4.21, aperture: 0.0016, endAperture: 0.0016, maxBlur: 0.005, endMaxBlur: 0.005, roll: 0 },
  { id: 'keys-rear-push', group: 3, duration: 4, moveDuration: 3.5, ease: 'power2.inOut',
    eye: [0.1, 3.55, -4.8], endEye: [0.1, 3.25, -4],
    target: [0.1, 1.72, 0.3], endTarget: [0.1, 1.72, 0.3], fov: 46, endFov: 44,
    focusDistance: 5.418, endFocusDistance: 4.564, aperture: 0.0055, endAperture: 0.0055, maxBlur: 0.01, endMaxBlur: 0.01, roll: 0 },
  { id: 'stage-right-drift', group: 4, duration: 8, moveDuration: 7.5, ease: 'sine.inOut',
    eye: [5.4, 3.1, 4.9], endEye: [4.6, 2.95, 4.15],
    target: [0, 1.55, -0.55], endTarget: [0, 1.6, -0.65], fov: 46, endFov: 45,
    focusDistance: 7.827, endFocusDistance: 6.723, aperture: 0.0014, endAperture: 0.0014, maxBlur: 0.005, endMaxBlur: 0.005, roll: 0,
    motionBlur: 2.2 },
  { id: 'stage-high-breath', group: 4, duration: 10, moveDuration: 10, ease: 'sine.inOut',
    eye: [0.18, 9.5, 5], endEye: [0.18, 9.5, 5],
    target: [0.1, 1.35, -0.8], endTarget: [0.1, 1.35, -0.8], fov: 48,
    focusDistance: 9.708, endFocusDistance: 9.708, aperture: 0.0006, endAperture: 0.0004, maxBlur: 0.0035, endMaxBlur: 0.003, roll: 0,
    breath: { amplitude: 0.015, frequency: 0.18 } },
];

type DirectedPose = {
  x: number; y: number; z: number;
  tx: number; ty: number; tz: number;
  fov: number; roll: number; orbitAngle: number;
  focusDistance: number; aperture: number; maxBlur: number; motionBlur: number;
};

export class CinematicCameraController {
  private timeline?: gsap.core.Timeline;
  private restoreTimeline?: gsap.core.Timeline;
  private readonly directedPose: DirectedPose = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 40, roll: 0, orbitAngle: 0,
    focusDistance: 8, aperture: 0, maxBlur: 0.006, motionBlur: 0 };
  private restorePose?: CinematicPose;
  private elapsedMs = 0;
  private restoreElapsedMs = 0;
  private shotIndex = -1;
  phase: CinematicPhase = 'idle';
  active = false;
  paused = false;
  fov = 40;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  get running(): boolean { return this.active || this.phase === 'restoring'; }
  get shot(): number { return this.active ? this.shotIndex : -1; }
  get group(): number { return this.active ? CINEMATIC_SHOTS[this.shotIndex].group : 0; }
  get progress(): number {
    if (!this.active) return 0;
    const shot = CINEMATIC_SHOTS[this.shotIndex];
    const localTime = this.timelineSeconds() - this.shotStart(this.shotIndex);
    return THREE.MathUtils.clamp(localTime / shot.duration, 0, 1);
  }

  start(restorePose: CinematicPose, currentTarget: CinematicVector): void {
    if (this.active) return;
    this.killTimelines();
    this.restorePose = { eye: [...restorePose.eye], target: [...restorePose.target], fov: restorePose.fov };
    this.active = true;
    this.paused = false;
    this.elapsedMs = 0;
    this.shotIndex = 0;
    this.phase = 'hold';
    this.fov = this.camera.fov;
    Object.assign(this.directedPose, {
      x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z,
      tx: currentTarget[0], ty: currentTarget[1], tz: currentTarget[2],
      fov: this.fov, roll: 0, orbitAngle: 0,
    });
    this.timeline = gsap.timeline({ paused: true, repeat: -1 });
    for (let index = 0; index < CINEMATIC_SHOTS.length; index++) {
      const shot = CINEMATIC_SHOTS[index];
      const cut = this.shotStart(index);
      this.timeline.set(this.directedPose, {
        x: shot.eye[0], y: shot.eye[1], z: shot.eye[2],
        tx: shot.target[0], ty: shot.target[1], tz: shot.target[2],
        fov: shot.fov, roll: shot.roll, orbitAngle: shot.orbit?.startAngle ?? 0,
        focusDistance: shot.focusDistance, aperture: shot.aperture, maxBlur: shot.maxBlur,
        motionBlur: shot.motionBlur ?? 0,
        immediateRender: index === 0,
      }, cut);
      const endDof = {
        focusDistance: shot.endFocusDistance ?? shot.focusDistance,
        aperture: shot.endAperture ?? shot.aperture,
        maxBlur: shot.endMaxBlur ?? shot.maxBlur,
      };
      if (shot.orbit) {
        this.timeline.to(this.directedPose, {
          ...endDof,
          orbitAngle: shot.orbit.endAngle,
          y: shot.endEye[1],
          fov: shot.endFov ?? shot.fov,
          duration: shot.moveDuration,
          ease: shot.ease,
          immediateRender: false,
          onUpdate: () => this.applyOrbit(shot.orbit!),
        }, cut);
      } else if (!shot.breath) {
        this.timeline.to(this.directedPose, {
          ...endDof,
          x: shot.endEye[0], y: shot.endEye[1], z: shot.endEye[2],
          tx: shot.endTarget[0], ty: shot.endTarget[1], tz: shot.endTarget[2],
          fov: shot.endFov ?? shot.fov, roll: shot.endRoll ?? shot.roll,
          duration: shot.moveDuration, ease: shot.ease, immediateRender: false,
        }, cut);
      } else {
        this.timeline.to(this.directedPose, {
          ...endDof, duration: shot.moveDuration, ease: shot.ease, immediateRender: false,
        }, cut);
      }
    }
    this.timeline.set(this.directedPose, {}, CINEMATIC_DURATION);
    this.seek(0);
    console.info('[Cinematic Director] 10 shots / 4 groups / 1 PerspectiveCamera', CINEMATIC_SHOTS.map((shot, index) => ({
      shot: index + 1,
      group: shot.group,
      id: shot.id,
      duration: shot.duration,
      moveDuration: shot.moveDuration,
      ease: shot.ease,
      position: shot.eye,
      lookAt: shot.target,
      endPosition: shot.endEye,
      endLookAt: shot.endTarget,
      dof: { focusDistance: shot.focusDistance, aperture: shot.aperture, maxBlur: shot.maxBlur },
      motionBlur: shot.motionBlur ?? 0,
      endDof: { focusDistance: shot.endFocusDistance ?? shot.focusDistance, aperture: shot.endAperture ?? shot.aperture, maxBlur: shot.endMaxBlur ?? shot.maxBlur },
      orbitDegrees: shot.orbit ? THREE.MathUtils.radToDeg(shot.orbit.startAngle - shot.orbit.endAngle) : undefined,
      breath: shot.breath,
    })));
  }

  setPaused(paused: boolean): void {
    if (!this.active || this.paused === paused) return;
    this.paused = paused;
    this.timeline?.paused(paused);
  }

  stop(restore = true, immediate = false): void {
    if (!this.running) return;
    const destination = this.restorePose;
    this.active = false;
    this.paused = false;
    this.killTimelines();
    this.shotIndex = -1;
    if (!restore || !destination) { this.phase = 'idle'; return; }
    Object.assign(this.directedPose, {
      x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z,
      tx: this.targetPoint.x, ty: this.targetPoint.y, tz: this.targetPoint.z,
      fov: this.camera.fov, roll: 0,
    });
    this.camera.up.set(0, 1, 0);
    if (immediate) {
      this.phase = 'idle';
      this.applyPose(destination);
      return;
    }
    this.phase = 'restoring';
    this.restoreElapsedMs = 0;
    this.restoreTimeline = gsap.timeline({ paused: true }).to(this.directedPose, {
      x: destination.eye[0], y: destination.eye[1], z: destination.eye[2],
      tx: destination.target[0], ty: destination.target[1], tz: destination.target[2],
      fov: destination.fov, roll: 0, duration: CINEMATIC_RESTORE_MS / 1000, ease: 'power2.inOut',
      immediateRender: false,
    }).eventCallback('onComplete', () => {
      this.phase = 'idle';
      this.restoreTimeline = undefined;
      this.apply();
    });
    this.apply();
  }

  update(dt: number): void {
    if (!this.running || this.paused) return;
    if (this.active && this.timeline) {
      this.elapsedMs += dt * 1000;
      this.syncTimeline(this.timelineSeconds());
    } else if (this.restoreTimeline) {
      this.restoreElapsedMs += dt * 1000;
      this.restoreTimeline.time(this.restoreElapsedMs, false);
    }
    this.apply();
  }

  seek(seconds: number): void {
    if (!this.active || !this.timeline) return;
    this.elapsedMs = Math.max(0, seconds) * 1000;
    this.syncTimeline(this.timelineSeconds());
  }

  snapshot() {
    return {
      active: this.active, running: this.running, paused: this.paused, phase: this.phase,
      shot: this.shot, group: this.group, shotId: this.active ? CINEMATIC_SHOTS[this.shotIndex].id : null,
      elapsedMs: this.elapsedMs, timelineTime: this.timelineSeconds(), duration: CINEMATIC_DURATION,
      progress: this.progress, blackout: this.phase === 'blackout', cameraCount: 1,
      eye: this.camera.position.toArray(), target: this.targetPoint.toArray(), fov: this.fov, roll: this.directedPose.roll,
      dof: { focusDistance: this.directedPose.focusDistance, aperture: this.directedPose.aperture, maxBlur: this.directedPose.maxBlur },
      motionBlur: this.directedPose.motionBlur,
    };
  }

  dispose(): void { this.stop(false); this.killTimelines(); }

  private readonly targetPoint = new THREE.Vector3();

  private timelineSeconds(): number {
    return (this.elapsedMs % (CINEMATIC_DURATION * 1000)) / 1000;
  }

  private syncTimeline(seconds: number): void {
    this.timeline?.time(seconds, false);
    this.shotIndex = this.shotAtTime(seconds);
    const localTime = seconds - this.shotStart(this.shotIndex);
    const lastInGroup = CINEMATIC_GROUP_CUTS[CINEMATIC_SHOTS[this.shotIndex].group - 1].at(-1) === this.shotStart(this.shotIndex);
    this.phase = lastInGroup && localTime >= CINEMATIC_SHOTS[this.shotIndex].duration - CINEMATIC_BLACKOUT_MS / 1000 ? 'blackout' : 'hold';
    this.apply();
  }

  private shotStart(index: number): number {
    const shot = CINEMATIC_SHOTS[index];
    const cuts = CINEMATIC_GROUP_CUTS[shot.group - 1];
    return cuts[index - CINEMATIC_SHOTS.findIndex(item => item.group === shot.group)];
  }

  private shotAtTime(seconds: number): number {
    for (let index = CINEMATIC_SHOTS.length - 1; index >= 0; index--) {
      if (seconds >= this.shotStart(index)) return index;
    }
    return 0;
  }

  private applyOrbit(value: CinematicOrbit): void {
    this.directedPose.x = value.center[0] + Math.sin(this.directedPose.orbitAngle) * value.radius;
    this.directedPose.z = value.center[1] + Math.cos(this.directedPose.orbitAngle) * value.radius;
  }

  private apply(): void {
    const shot = this.active ? CINEMATIC_SHOTS[this.shotIndex] : undefined;
    const localTime = shot ? this.timelineSeconds() - this.shotStart(this.shotIndex) : 0;
    const breath = shot?.breath ? Math.sin(localTime * shot.breath.frequency * Math.PI * 2) * shot.breath.amplitude : 0;
    this.targetPoint.set(this.directedPose.tx, this.directedPose.ty, this.directedPose.tz);
    this.camera.position.set(this.directedPose.x, this.directedPose.y + breath, this.directedPose.z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.targetPoint);
    this.camera.rotateZ(THREE.MathUtils.degToRad(this.directedPose.roll));
    this.fov = this.directedPose.fov;
    if (this.camera.fov !== this.fov) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private applyPose(pose: CinematicPose): void {
    this.directedPose.x = pose.eye[0]; this.directedPose.y = pose.eye[1]; this.directedPose.z = pose.eye[2];
    this.directedPose.tx = pose.target[0]; this.directedPose.ty = pose.target[1]; this.directedPose.tz = pose.target[2];
    this.directedPose.fov = pose.fov; this.directedPose.roll = 0;
    this.apply();
  }

  private killTimelines(): void {
    this.timeline?.kill();
    this.restoreTimeline?.kill();
    this.timeline = undefined;
    this.restoreTimeline = undefined;
  }
}
