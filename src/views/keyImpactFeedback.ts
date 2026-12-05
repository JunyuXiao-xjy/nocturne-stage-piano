import * as THREE from 'three';
import type { EventBus, NoteEvent } from '../core/events';

const MAX_PARTICLES = 256;
const SHAKE_DURATION = 0.05;
const MAX_SHAKE = 0.0028;
const GOLD = new THREE.Color('#f3c979').multiplyScalar(2.4);
const WHITE = new THREE.Color('#fff3d6').multiplyScalar(2.6);
type Instrument = 'piano' | 'synth';
type Anchor = { mesh: THREE.Mesh; local: THREE.Vector3 };

export class KeyImpactFeedback {
  private readonly root = new THREE.Group();
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly alphas = new Float32Array(MAX_PARTICLES);
  private readonly velocities = new Float32Array(MAX_PARTICLES * 3);
  private readonly lives = new Float32Array(MAX_PARTICLES);
  private readonly anchors: Record<Instrument, Map<number, Anchor>> = { piano: new Map(), synth: new Map() };
  private readonly pending: NoteEvent[] = [];
  private readonly world = new THREE.Vector3();
  private readonly shakeOffset = new THREE.Vector3();
  private readonly baseQuaternion = new THREE.Quaternion();
  private readonly off: () => void;
  private instrument: Instrument = 'piano';
  private particleCursor = 0;
  private impactCount = 0;
  private shakeApplications = 0;
  private burstCount = 0;
  private shakeRemaining = 0;
  private shakeStrength = 0;
  private shakePhase = 0;
  private shakeSeed = Math.random() * 100;
  private shakeApplied = false;
  private reducedMotion = false;

  constructor(private readonly scene: THREE.Scene, bus: EventBus) {
    const geometry = new THREE.BufferGeometry();
    this.positions.fill(-100);
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      uniforms: { pixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: `attribute vec3 color; attribute float alpha; varying vec3 vColor; varying float vAlpha;
        uniform float pixelRatio;
        void main() {
          vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(0.022 * pixelRatio * 500.0 / max(0.1, -mv.z), 1.5, 5.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec3 vColor; varying float vAlpha;
        void main() {
          float radius = length(gl_PointCoord - vec2(0.5));
          float glow = 1.0 - smoothstep(0.08, 0.5, radius);
          if (glow * vAlpha < 0.01) discard;
          gl_FragColor = vec4(vColor * glow, glow * vAlpha);
        }`,
      transparent: true, depthTest: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.name = 'key-impact-particles';
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
    this.root.add(this.points);
    this.scene.add(this.root);
    this.off = bus.on('noteAttack', event => this.pending.push(event));
  }

  bind(instrument: Instrument, keys: THREE.Mesh[], keyMidis: Map<THREE.Object3D, number>): void {
    this.scene.updateMatrixWorld(true);
    for (const mesh of keys) {
      const midi = keyMidis.get(mesh);
      if (midi === undefined) continue;
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox;
      if (!bounds) continue;
      const local = bounds.getCenter(new THREE.Vector3());
      local.y = bounds.max.y + 0.003;
      this.anchors[instrument].set(midi, { mesh, local });
    }
  }

  setInstrument(instrument: Instrument): void { this.instrument = instrument; }

  setPixelRatio(ratio: number): void { this.points.material.uniforms.pixelRatio.value = ratio; }

  restoreCamera(camera: THREE.Camera): void {
    if (!this.shakeApplied) return;
    this.shakeOffset.multiplyScalar(-1);
    camera.position.add(this.shakeOffset);
    camera.quaternion.copy(this.baseQuaternion);
    this.shakeApplied = false;
  }

  update(dt: number, audioNow: number, reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
    if (reducedMotion) {
      this.pending.length = 0;
      this.shakeRemaining = 0;
      this.lives.fill(0);
      this.alphas.fill(0);
      for (let index = 0; index < MAX_PARTICLES; index++) this.positions[index * 3 + 1] = -100;
      this.points.geometry.getAttribute('position').needsUpdate = true;
      this.points.geometry.getAttribute('alpha').needsUpdate = true;
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const event = this.pending[i];
      const at = event.audioTime ?? audioNow;
      if (at > audioNow + 0.0005) continue;
      this.pending.splice(i, 1);
      this.impact(event);
    }
    this.tickParticles(dt);
    this.shakeRemaining = Math.max(0, this.shakeRemaining - dt);
  }

  applyCamera(camera: THREE.Camera): void {
    if (this.reducedMotion || this.shakeRemaining <= 0 || this.shakeStrength <= 0) return;
    const envelope = this.shakeRemaining / SHAKE_DURATION;
    const strength = this.shakeStrength * envelope * envelope;
    this.shakePhase += 1.7;
    this.shakeOffset.set(
      Math.sin(this.shakeSeed + this.shakePhase * 17) * strength,
      Math.sin(this.shakeSeed * 1.7 + this.shakePhase * 23) * strength * 0.72,
      Math.sin(this.shakeSeed * 0.6 + this.shakePhase * 13) * strength * 0.35,
    );
    this.baseQuaternion.copy(camera.quaternion);
    camera.position.add(this.shakeOffset);
    camera.rotateZ(Math.sin(this.shakePhase * 19) * strength * 1.4);
    this.shakeApplied = true;
    this.shakeApplications++;
  }

  snapshot() {
    const particleSample: number[][] = [];
    for (let index = 0; index < MAX_PARTICLES && particleSample.length < 3; index++) {
      if (this.lives[index] > 0) particleSample.push([
        this.positions[index * 3], this.positions[index * 3 + 1], this.positions[index * 3 + 2],
      ]);
    }
    return {
      durationMs: SHAKE_DURATION * 1000, active: this.shakeRemaining > 0,
      remainingMs: this.shakeRemaining * 1000, amplitude: this.shakeStrength,
      reducedMotion: this.reducedMotion, impacts: this.impactCount, shakeApplications: this.shakeApplications,
      particlesAlive: this.lives.reduce((count, life) => count + (life > 0 ? 1 : 0), 0),
      lastBurstCount: this.burstCount, maxParticles: MAX_PARTICLES, particleSample,
    };
  }

  dispose(): void {
    this.off();
    this.pending.length = 0;
    this.anchors.piano.clear();
    this.anchors.synth.clear();
    this.root.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }

  private impact(event: NoteEvent): void {
    const anchor = this.anchors[this.instrument].get(event.midi);
    if (!anchor) return;
    this.impactCount++;
    this.burstCount = 3 + this.impactCount % 3;
    const velocity = THREE.MathUtils.clamp(event.velocity, 0, 1);
    for (let i = 0; i < this.burstCount; i++) {
      const index = this.particleCursor++ % MAX_PARTICLES;
      const offset = index * 3;
      anchor.mesh.updateWorldMatrix(true, false);
      this.world.copy(anchor.local).applyMatrix4(anchor.mesh.matrixWorld);
      const angle = this.impactCount * 2.4 + i * Math.PI * 2 / this.burstCount;
      const speed = 0.035 + velocity * 0.055;
      this.positions[offset] = this.world.x;
      this.positions[offset + 1] = this.world.y;
      this.positions[offset + 2] = this.world.z;
      this.velocities[offset] = Math.cos(angle) * speed;
      this.velocities[offset + 1] = 0.08 + velocity * 0.13 + i * 0.008;
      this.velocities[offset + 2] = Math.sin(angle) * speed;
      this.lives[index] = 0.75 + velocity * 0.24;
      this.alphas[index] = 1;
      const color = i % 2 ? GOLD : WHITE;
      this.colors[offset] = color.r;
      this.colors[offset + 1] = color.g;
      this.colors[offset + 2] = color.b;
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('color').needsUpdate = true;
    this.points.geometry.getAttribute('alpha').needsUpdate = true;
    this.shakeRemaining = SHAKE_DURATION;
    this.shakeStrength = Math.min(MAX_SHAKE, 0.0007 + velocity * 0.0016);
    this.shakeSeed += 7.13;
  }

  private tickParticles(dt: number): void {
    let changed = false;
    for (let index = 0; index < MAX_PARTICLES; index++) {
      if (this.lives[index] <= 0) continue;
      changed = true;
      const offset = index * 3;
      this.lives[index] -= dt;
      this.velocities[offset + 1] -= 0.16 * dt;
      this.positions[offset] += this.velocities[offset] * dt;
      this.positions[offset + 1] += this.velocities[offset + 1] * dt;
      this.positions[offset + 2] += this.velocities[offset + 2] * dt;
      this.alphas[index] = Math.min(1, this.lives[index] / 0.22);
      if (this.lives[index] <= 0) this.positions[offset + 1] = -100;
    }
    if (changed) {
      this.points.geometry.getAttribute('position').needsUpdate = true;
      this.points.geometry.getAttribute('alpha').needsUpdate = true;
    }
  }
}
