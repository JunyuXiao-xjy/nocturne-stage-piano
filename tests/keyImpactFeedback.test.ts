// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { EventBus } from '../src/core/events';
import { KeyImpactFeedback } from '../src/views/keyImpactFeedback';
import { createSustainPedal } from '../src/scene/pedal';

beforeEach(() => vi.stubGlobal('window', { devicePixelRatio: 1 }));
afterEach(() => vi.unstubAllGlobals());

function harness() {
  const bus = new EventBus();
  const scene = new THREE.Scene();
  const key = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.4), new THREE.MeshStandardMaterial());
  key.position.set(0.5, 1, 0.2);
  scene.add(key);
  const feedback = new KeyImpactFeedback(scene, bus);
  feedback.bind('piano', [key], new Map([[key, 60]]));
  const attack = (velocity = 0.8, audioTime = 1) => bus.emit('noteAttack', {
    midi: 60, velocity, source: 'keyboard', time: 1, audioTime,
  });
  return { bus, scene, key, feedback, attack };
}

describe('key impact feedback', () => {
  it('spawns 3–5 particles and a bounded shake only at the scheduled attack', () => {
    const { scene, feedback, attack } = harness();
    attack(0.9, 1.1);
    feedback.update(0, 1, false);
    expect(feedback.snapshot()).toMatchObject({ impacts: 0, particlesAlive: 0, active: false });
    feedback.update(0, 1.1, false);
    expect(feedback.snapshot()).toMatchObject({ impacts: 1, active: true, durationMs: 50, particlesAlive: 4 });
    expect(feedback.snapshot().amplitude).toBeLessThanOrEqual(0.0028);
    expect(scene.getObjectByName('key-impact-particles')).toBeDefined();
    feedback.dispose();
    expect(scene.getObjectByName('key-impact-particles')).toBeUndefined();
  });

  it('restores the camera exactly and expires shake and particles within one second', () => {
    const { feedback, attack } = harness();
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(1, 2, 3);
    camera.quaternion.setFromEuler(new THREE.Euler(0.1, 0.2, 0.3));
    const position = camera.position.clone();
    const quaternion = camera.quaternion.clone();
    attack();
    feedback.update(0, 1, false);
    feedback.applyCamera(camera);
    expect(feedback.snapshot().shakeApplications).toBe(1);
    expect(camera.position.distanceTo(position)).toBeGreaterThan(0);
    feedback.restoreCamera(camera);
    expect(camera.position.distanceTo(position)).toBeCloseTo(0, 12);
    expect(camera.quaternion.angleTo(quaternion)).toBeLessThan(1e-7);
    feedback.update(0.051, 1.051, false);
    expect(feedback.snapshot().active).toBe(false);
    expect(feedback.snapshot().particlesAlive).toBeGreaterThan(0);
    feedback.update(1, 2.051, false);
    expect(feedback.snapshot().particlesAlive).toBe(0);
    feedback.dispose();
  });

  it('disables both effects for reduced motion and unsubscribes on disposal', () => {
    const { bus, feedback, attack } = harness();
    attack();
    feedback.update(0, 1, false);
    expect(feedback.snapshot().particlesAlive).toBeGreaterThan(0);
    feedback.update(0, 1.01, true);
    expect(feedback.snapshot()).toMatchObject({ impacts: 1, particlesAlive: 0, active: false, reducedMotion: true });
    attack(0.8, 1.02);
    feedback.update(0, 1.02, true);
    expect(feedback.snapshot().impacts).toBe(1);
    feedback.dispose();
    attack();
    feedback.update(0, 1, false);
    expect(feedback.snapshot().impacts).toBe(1);
    bus.emit('panic', undefined);
  });
});

describe('sustain pedal physical travel', () => {
  it('combines front rotation with actual local Y-axis depression', () => {
    const bus = new EventBus();
    const root = new THREE.Group();
    const geometry = new THREE.BoxGeometry(0.16, 0.08, 0.6);
    geometry.translate(0.47, 0.21, 0.05);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
    mesh.name = 'piano_metal';
    root.add(mesh);
    const pedal = createSustainPedal(root, bus)!;
    expect(pedal.snapshot()).toMatchObject({ pressed: false, yDrop: 0, damperLinked: false });
    bus.emit('sustain', true);
    pedal.update(1, false);
    expect(pedal.snapshot().yDrop).toBeCloseTo(0.012, 6);
    expect(pedal.snapshot().angleDeg).toBeCloseTo(6.5, 3);
    expect(pedal.snapshot().pivotY).toBeCloseTo(0.205 - 0.012, 6);
    bus.emit('sustain', false);
    pedal.update(1, false);
    expect(pedal.snapshot().yDrop).toBe(0);
    pedal.dispose();
    geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
});
