// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/events';
import type { SongData } from '../src/core/songTypes';
import { FALLING_NOTES_LAYER, FallingNotes } from '../src/views/fallingNotes';

function harness(notes: SongData['notes'], now: number | (() => number)) {
  const bus = new EventBus();
  const scene = new THREE.Scene();
  const falling = new FallingNotes(scene, bus, typeof now === 'function' ? now : () => now);
  const keys = notes.map((_, index) => {
    const key = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.4));
    key.position.set(index * 0.12, 1, 0);
    scene.add(key);
    return key;
  });
  falling.bind(keys, new Map(keys.map((key, index) => [key, notes[index].midi])));
  const song: SongData = {
    id: 'falling', title: 'Falling', artist: 'Local', bpm: 120,
    timeSignature: [4, 4], duration: 20, difficulty: '简单', notes,
  };
  bus.emit('scoreTimeline', { song, notes, mode: 'follow', origin: 0, offset: 0, speed: 1, active: true, revision: 1 });
  return { bus, falling, scene };
}

describe('falling note instances', () => {
  it('keeps normal blocks, hold shafts and hold heads in separate instance ranges', () => {
    const { falling } = harness([
      { midi: 60, time: 1, duration: 0.2, velocity: 0.8 },
      { midi: 64, time: 1.5, duration: 1, velocity: 0.8 },
    ], 0);
    falling.tick(0);
    expect(falling.snapshot()).toMatchObject({ visibleNotes: 3, whiteNotes: 1, holdColumns: 1 });
    expect(falling.snapshot().objects).toEqual([
      'falling-notes', 'falling-hold-columns', 'falling-hold-heads', 'falling-note-impact-dust',
    ]);
    falling.dispose();
  });

  it('renders the full shaft for holds longer than the previous visual cap', () => {
    const { falling } = harness([{ midi: 60, time: 1, duration: 12, velocity: 0.8 }], 0);
    falling.tick(0);
    expect(falling.snapshot().holdColumns).toBe(1);
    expect(falling.snapshot().maxLength).toBeGreaterThan(8);
    falling.dispose();
  });

  it('keeps normal blocks unrotated and moves them straight down at the original speed', () => {
    let now = 0;
    const { falling, scene } = harness([{ midi: 60, time: 1.5, duration: 0.2, velocity: 0.8 }], () => now);
    const blocks = scene.getObjectByName('falling-notes') as THREE.InstancedMesh;
    const read = () => {
      const matrix = new THREE.Matrix4();
      blocks.getMatrixAt(0, matrix);
      const position = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      matrix.decompose(position, quaternion, scale);
      return { position, quaternion, scale };
    };
    falling.tick(0);
    const first = read();
    now = 0.5;
    falling.tick(0);
    const second = read();
    expect(second.position.x).toBeCloseTo(first.position.x, 6);
    expect(second.position.z).toBeCloseTo(first.position.z, 6);
    expect(second.position.y).toBeCloseTo(first.position.y - 0.43, 6);
    expect(second.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(0.000001);
    expect(second.scale.toArray()).toEqual(first.scale.toArray());
    falling.dispose();
  });

  it('builds hold shafts vertically and retracts them above the keys while holding', () => {
    let now = 0;
    const { bus, falling, scene } = harness([{ midi: 60, time: 1, duration: 2, velocity: 0.8 }], () => now);
    falling.tick(0);
    const holds = scene.getObjectByName('falling-hold-columns') as THREE.InstancedMesh;
    const heads = scene.getObjectByName('falling-hold-heads') as THREE.InstancedMesh;
    const read = (mesh: THREE.InstancedMesh) => {
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(0, matrix);
      const position = new THREE.Vector3();
      const quaternion = new THREE.Quaternion();
      const scale = new THREE.Vector3();
      matrix.decompose(position, quaternion, scale);
      return { position, quaternion, scale };
    };
    const shaft = read(holds);
    const head = read(heads);
    expect(shaft.scale.y).toBeCloseTo(1.72, 6);
    expect(shaft.scale.z).toBeLessThan(0.15);
    expect(shaft.position.x).toBeCloseTo(head.position.x, 6);
    expect(shaft.position.z).toBeCloseTo(head.position.z, 6);
    expect(shaft.position.y - shaft.scale.y / 2).toBeCloseTo(head.position.y, 6);
    expect(shaft.quaternion.angleTo(new THREE.Quaternion())).toBeLessThan(0.000001);
    bus.emit('rhythmJudge', { index: 0, midi: 60, result: 'Perfect', phase: 'head', errorMs: 0 });
    now = 2;
    falling.tick(0);
    const holdingShaft = read(holds);
    const holdingHead = read(heads);
    expect(holdingHead.position.y).toBeCloseTo(1.042, 6);
    expect(holdingShaft.scale.y).toBeCloseTo(0.86, 6);
    expect(holdingShaft.position.y - holdingShaft.scale.y / 2).toBeCloseTo(holdingHead.position.y, 6);
    falling.dispose();
  });

  it('puts every follow visual on the non-reflected camera layer', () => {
    const { falling, scene } = harness([{ midi: 60, time: 1, duration: 0.2, velocity: 0.8 }], 0);
    const root = scene.getObjectByName('falling-notes')!.parent!;
    const masks = new Set<number>();
    root.traverse(object => masks.add(object.layers.mask));
    expect([...masks]).toEqual([1 << FALLING_NOTES_LAYER]);
    expect(falling.snapshot()).toMatchObject({ layer: FALLING_NOTES_LAYER, reflectionExcluded: true });
    falling.dispose();
  });
});
