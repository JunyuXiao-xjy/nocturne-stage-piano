import * as THREE from 'three';
import type { EventBus, RhythmJudge, ScoreTimeline } from '../core/events';
import { isHoldNote } from '../core/rhythmGame';
import type { SongNote } from '../core/songTypes';
import type { SceneQuality } from '../scene/quality';

const LEAD_TIME = 1.8;
const FALL_SPEED = 0.86;
const BLOCK_THICKNESS = 0.034;
const BASE_LENGTH = 0.15;
const MAX_VISIBLE = 192;
const MAX_PARTICLES = 768;
export const FALLING_NOTES_LAYER = 1;
const WHITE_GLOW = new THREE.Color('#d9f2ff').multiplyScalar(2.4);
const BLACK_GLOW = new THREE.Color('#d8a4ff').multiplyScalar(2.5);
const GOLD_GLOW = new THREE.Color('#f3c979').multiplyScalar(2.2);
const HOLD_GLOW = new THREE.Color('#79e7dc').multiplyScalar(2.6);

type Anchor = { x: number; y: number; z: number; width: number; length: number; black: boolean };
type Impact = { midi: number; noteTime: number; audioTime: number; errorMs: number };
type NoteVisualState = 0 | 1 | 2 | 3;

function lowerBound(notes: SongNote[], time: number): number {
  let low = 0, high = notes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (notes[middle].time < time) low = middle + 1;
    else high = middle;
  }
  return low;
}

function timelineSongTime(timeline: ScoreTimeline | undefined, audioNow: number): number {
  if (!timeline) return 0;
  return timeline.active ? timeline.offset + (audioNow - timeline.origin) * timeline.speed : timeline.offset;
}

export class FallingNotes {
  private readonly root = new THREE.Group();
  private readonly blocks: THREE.InstancedMesh;
  private readonly holds: THREE.InstancedMesh;
  private readonly holdHeads: THREE.InstancedMesh;
  private readonly particles: THREE.Points;
  private readonly particlePositions = new Float32Array(MAX_PARTICLES * 3);
  private readonly particleColors = new Float32Array(MAX_PARTICLES * 3);
  private readonly particleVelocity = new Float32Array(MAX_PARTICLES * 3);
  private readonly particleLife = new Float32Array(MAX_PARTICLES);
  private readonly anchors = new Map<number, Anchor>();
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly color = new THREE.Color();
  private readonly off: (() => void)[];
  private timeline?: ScoreTimeline;
  private maxHoldSeconds = 0;
  private visualStates: NoteVisualState[] = [];
  private particleCursor = 0;
  private quality: SceneQuality = 'high';
  private impactCount = 0;
  private readonly recentImpacts: Impact[] = [];

  constructor(private readonly scene: THREE.Scene, bus: EventBus, private readonly now: () => number) {
    const blockMaterial = new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
      depthTest: false, depthWrite: false, toneMapped: false,
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.blocks = new THREE.InstancedMesh(box, blockMaterial, MAX_VISIBLE);
    this.holds = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({
      color: '#ffffff', transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending,
      depthTest: false, depthWrite: false, toneMapped: false,
    }), MAX_VISIBLE);
    this.holdHeads = new THREE.InstancedMesh(box, blockMaterial.clone(), MAX_VISIBLE);
    this.blocks.name = 'falling-notes';
    this.holds.name = 'falling-hold-columns';
    this.holdHeads.name = 'falling-hold-heads';
    for (const mesh of [this.blocks, this.holds, this.holdHeads]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1000;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.root.add(mesh);
    }

    const particleGeometry = new THREE.BufferGeometry();
    this.particlePositions.fill(-100);
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3).setUsage(THREE.DynamicDrawUsage));
    particleGeometry.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3).setUsage(THREE.DynamicDrawUsage));
    this.particles = new THREE.Points(particleGeometry, new THREE.PointsMaterial({
      size: 0.026, vertexColors: true, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false,
    }));
    this.particles.name = 'falling-note-impact-dust';
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 1001;
    this.root.add(this.particles);
    this.root.traverse(object => object.layers.set(FALLING_NOTES_LAYER));
    this.root.visible = false;
    this.scene.add(this.root);
    this.off = [
      bus.on('scoreTimeline', timeline => this.setTimeline(timeline)),
      bus.on('rhythmJudge', event => this.judge(event)),
    ];
  }

  get active(): boolean { return Boolean(this.timeline?.active && this.timeline.mode === 'follow'); }

  bind(keys: THREE.Mesh[], keyMidis: Map<THREE.Object3D, number>): void {
    this.scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    const size = new THREE.Vector3();
    for (const key of keys) {
      const midi = keyMidis.get(key);
      if (midi === undefined) continue;
      bounds.setFromObject(key);
      bounds.getSize(size);
      const black = [1, 3, 6, 8, 10].includes(midi % 12);
      this.anchors.set(midi, {
        x: (bounds.min.x + bounds.max.x) / 2,
        y: bounds.max.y + BLOCK_THICKNESS * 0.5,
        z: (bounds.min.z + bounds.max.z) / 2 + Math.min(size.z * 0.2, 0.12),
        width: Math.max(0.012, size.x * 0.82), length: size.z, black,
      });
    }
  }

  setQuality(quality: SceneQuality): void {
    this.quality = quality;
  }

  tick(dt: number): void {
    this.tickParticles(dt);
    const timeline = this.timeline;
    this.root.visible = this.active;
    if (!timeline || !this.active) { this.blocks.count = this.holds.count = this.holdHeads.count = 0; return; }
    const audioNow = this.now();
    const songTime = timelineSongTime(timeline, audioNow);
    let cursor = lowerBound(timeline.notes, songTime - Math.max(this.maxHoldSeconds / timeline.speed, 0.08));
    let visible = 0;
    let blocks = 0;
    let holds = 0;
    let whiteNotes = 0;
    let blackNotes = 0;
    let maxLength = 0;
    while (cursor < timeline.notes.length && timeline.notes[cursor].time <= songTime + LEAD_TIME) {
      const note = timeline.notes[cursor];
      const anchor = this.anchors.get(note.midi);
      const state = this.visualStates[cursor] ?? 0;
      const start = note.time - songTime;
      if (anchor && state !== 2 && state !== 3 && visible < MAX_VISIBLE) {
        if (isHoldNote(note)) {
          const end = start + note.duration / timeline.speed;
          if (end >= 0) {
            const sustainLength = Math.max(BASE_LENGTH, note.duration / timeline.speed * FALL_SPEED);
            const headY = anchor.y + Math.max(start, 0) * FALL_SPEED;
            const tailY = anchor.y + Math.max(end, 0) * FALL_SPEED;
            const visibleLength = Math.max(BASE_LENGTH, tailY - headY);
            this.position.set(anchor.x, headY + visibleLength / 2, anchor.z);
            this.scale.set(anchor.width * 0.62, visibleLength, BASE_LENGTH * 0.62);
            this.matrix.compose(this.position, this.quaternion, this.scale);
            this.holds.setMatrixAt(holds, this.matrix);
            this.holds.setColorAt(holds, HOLD_GLOW);
            this.position.set(anchor.x, headY, anchor.z);
            this.scale.set(anchor.width, BLOCK_THICKNESS, BASE_LENGTH);
            this.matrix.compose(this.position, this.quaternion, this.scale);
            this.holdHeads.setMatrixAt(holds, this.matrix);
            this.holdHeads.setColorAt(holds, HOLD_GLOW);
            maxLength = Math.max(maxLength, sustainLength);
            holds++;
            visible++;
          }
        } else if (state === 0 && start >= -0.001) {
          const remaining = start;
          this.position.set(anchor.x, anchor.y + remaining * FALL_SPEED, anchor.z);
          this.scale.set(anchor.width, BLOCK_THICKNESS, BASE_LENGTH);
          this.matrix.compose(this.position, this.quaternion, this.scale);
          this.blocks.setMatrixAt(blocks, this.matrix);
          this.color.copy(anchor.black ? (note.midi % 24 < 12 ? BLACK_GLOW : GOLD_GLOW) : WHITE_GLOW);
          this.blocks.setColorAt(blocks, this.color);
          if (anchor.black) blackNotes++; else whiteNotes++;
          blocks++;
          visible++;
        }
      }
      cursor++;
    }
    for (const [mesh, count] of [[this.blocks, blocks], [this.holds, holds], [this.holdHeads, holds]] as const) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.visibleMetrics = { whiteNotes, blackNotes, maxLength, holdColumns: holds };
  }

  private visibleMetrics = { whiteNotes: 0, blackNotes: 0, maxLength: 0, holdColumns: 0 };

  snapshot() {
    const timeline = this.timeline;
    const audioNow = this.now();
    const songTime = timelineSongTime(timeline, audioNow);
    return {
      active: this.active, quality: this.quality, leadTime: LEAD_TIME, fallSpeed: FALL_SPEED,
      audioTime: audioNow, songTime, visibleNotes: this.blocks.count + this.holds.count + this.holdHeads.count,
      impacts: this.impactCount, ...this.visibleMetrics,
      holdThreshold: 0.45, holding: this.visualStates.filter(state => state === 1).length,
      particlesAlive: this.particleLife.reduce((count, life) => count + (life > 0 ? 1 : 0), 0),
      recentImpacts: [...this.recentImpacts], renderOrder: this.blocks.renderOrder,
      layer: FALLING_NOTES_LAYER, reflectionExcluded: true,
      objects: this.root.children.map(object => object.name),
      particlePrimitive: 'points', particleSize: (this.particles.material as THREE.PointsMaterial).size,
      depthTest: (this.blocks.material as THREE.MeshBasicMaterial).depthTest, anchors: this.anchors.size,
    };
  }

  dispose(): void {
    this.off.forEach(off => off());
    this.scene.remove(this.root);
    for (const mesh of [this.blocks, this.holds, this.holdHeads]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.particles.geometry.dispose();
    (this.particles.material as THREE.Material).dispose();
  }

  private setTimeline(timeline: ScoreTimeline): void {
    const restarting = Boolean(this.timeline && timeline.offset < this.timeline.offset - 0.0001);
    const continuing = this.timeline?.song === timeline.song
      && this.timeline.mode === timeline.mode
      && !restarting;
    if (!continuing || this.visualStates.length !== timeline.notes.length) {
      this.maxHoldSeconds = timeline.notes.reduce((longest, note) => isHoldNote(note) ? Math.max(longest, note.duration) : longest, 0);
      this.visualStates = new Array(timeline.notes.length).fill(0);
      this.impactCount = 0;
      this.recentImpacts.length = 0;
      this.visibleMetrics = { whiteNotes: 0, blackNotes: 0, maxLength: 0, holdColumns: 0 };
      this.particleLife.fill(0);
      for (let index = 0; index < MAX_PARTICLES; index++) this.particlePositions[index * 3 + 1] = -100;
      this.particles.geometry.getAttribute('position').needsUpdate = true;
    }
    this.timeline = timeline;
    this.root.visible = this.active;
    if (!this.active) this.blocks.count = this.holds.count = this.holdHeads.count = 0;
  }

  private judge(event: RhythmJudge): void {
    this.visualStates[event.index] = event.result === 'Miss' ? 3 : event.phase === 'head' ? 1 : 2;
    if (event.result === 'Perfect' && this.timeline) {
      const note = this.timeline.notes[event.index];
      const anchor = this.anchors.get(note.midi);
      if (anchor) this.burst(anchor, note, this.timeline, this.now(), event.phase === 'hold');
    }
  }

  private burst(anchor: Anchor, note: SongNote, timeline: ScoreTimeline, audioNow: number, tail = false): void {
    this.impactCount++;
    const audioTime = timeline.origin + (note.time + (tail ? note.duration : 0) - timeline.offset) / timeline.speed;
    this.recentImpacts.push({ midi: note.midi, noteTime: note.time, audioTime, errorMs: (audioNow - audioTime) * 1000 });
    if (this.recentImpacts.length > 24) this.recentImpacts.shift();
    const count = this.quality === 'low' ? 8 : 20;
    for (let i = 0; i < count; i++) {
      const index = this.particleCursor++ % MAX_PARTICLES;
      const offset = index * 3;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.16 + Math.random() * 0.42;
      this.particlePositions[offset] = anchor.x;
      this.particlePositions[offset + 1] = anchor.y + 0.025;
      this.particlePositions[offset + 2] = anchor.z;
      this.particleVelocity[offset] = Math.cos(angle) * speed;
      this.particleVelocity[offset + 1] = 0.22 + Math.random() * 0.5;
      this.particleVelocity[offset + 2] = Math.sin(angle) * speed;
      this.particleLife[index] = 0.65 + Math.random() * 0.35;
      this.color.copy(anchor.black ? GOLD_GLOW : WHITE_GLOW);
      this.particleColors[offset] = this.color.r;
      this.particleColors[offset + 1] = this.color.g;
      this.particleColors[offset + 2] = this.color.b;
    }
    this.particles.geometry.getAttribute('position').needsUpdate = true;
    this.particles.geometry.getAttribute('color').needsUpdate = true;
  }

  private tickParticles(dt: number): void {
    let alive = false;
    for (let index = 0; index < MAX_PARTICLES; index++) {
      if (this.particleLife[index] <= 0) continue;
      alive = true;
      const offset = index * 3;
      this.particleLife[index] -= dt;
      this.particleVelocity[offset + 1] -= 0.72 * dt;
      this.particlePositions[offset] += this.particleVelocity[offset] * dt;
      this.particlePositions[offset + 1] += this.particleVelocity[offset + 1] * dt;
      this.particlePositions[offset + 2] += this.particleVelocity[offset + 2] * dt;
      if (this.particleLife[index] <= 0) this.particlePositions[offset + 1] = -100;
    }
    if (alive) this.particles.geometry.getAttribute('position').needsUpdate = true;
  }
}
