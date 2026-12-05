import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EventBus } from '../src/core/events';
import { createSustainPedal } from '../src/scene/pedal';

function fixture() {
  const right = new THREE.BoxGeometry(0.096, 0.046, 0.56).translate(0.463, 0.208, 0.052);
  const left = new THREE.BoxGeometry(0.096, 0.046, 0.56).translate(0.072, 0.208, 0.052);
  const geometry = mergeGeometries([right, left])!;
  const material = new THREE.MeshStandardMaterial({ color: '#b88a42', metalness: 0.8 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'piano_metal';
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh, geometry, material };
}

describe('sustain pedal articulation', () => {
  it('separates the right pedal without changing the protected source asset', () => {
    const { root, mesh, geometry } = fixture();
    const bus = new EventBus();
    const originalIndices = geometry.getIndex()!.count;
    const pedal = createSustainPedal(root, bus)!;

    expect(pedal).toBeDefined();
    expect(root.getObjectByName('sustain_pedal_visual')).toBeInstanceOf(THREE.Mesh);
    expect(geometry.getIndex()!.count).toBeLessThan(originalIndices);
    expect(pedal.snapshot()).toMatchObject({ ready: true, pressed: false, angleDeg: 0, damperLinked: false });
    expect(pedal.snapshot().pivot[2]).toBeCloseTo(-0.228, 3);
    pedal.dispose();
  });

  it('clones the pedal material and adds a gold glow only while depressed', () => {
    const { root, mesh, material } = fixture();
    const bus = new EventBus();
    const pedal = createSustainPedal(root, bus)!;
    const visual = root.getObjectByName('sustain_pedal_visual') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(visual.material).not.toBe(material);
    expect(material.emissive.getHex()).toBe(0);
    expect(pedal.snapshot().glowIntensity).toBe(0);

    bus.emit('sustain', true);
    pedal.update(1 / 60, true);
    expect(visual.material.emissive.getHex()).toBe(0xe6b566);
    expect(pedal.snapshot().glowIntensity).toBeCloseTo(0.48, 4);
    expect(pedal.snapshot().frontDropCm).toBeGreaterThan(5);

    bus.emit('sustain', false);
    pedal.update(1 / 60, true);
    expect(pedal.snapshot().glowIntensity).toBe(0);
    pedal.dispose();
  });

  it('keeps a stable floating anchor above the front and raycasts only the visible pedal', () => {
    const { root } = fixture();
    const bus = new EventBus();
    const pedal = createSustainPedal(root, bus)!;
    const label = pedal.labelPosition(new THREE.Vector3());
    const front = pedal.frontPosition(new THREE.Vector3());
    const center = pedal.interactionPosition(new THREE.Vector3());
    expect(label.y - front.y).toBeGreaterThan(0.12);
    expect(center.x).toBeCloseTo(0.463, 5);
    expect(center.y).toBeCloseTo(0.208, 5);
    expect(center.z).toBeCloseTo(0.052, 5);

    root.updateMatrixWorld(true);
    const direct = new THREE.Raycaster(new THREE.Vector3(0.463, 1, 0.052), new THREE.Vector3(0, -1, 0));
    expect(pedal.hitTest(direct)).toBe(true);
    const occluder = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.2), new THREE.MeshStandardMaterial());
    occluder.position.set(0.463, 0.5, 0.052);
    root.add(occluder);
    root.updateMatrixWorld(true);
    expect(pedal.hitTest(direct)).toBe(false);
    pedal.dispose();
    occluder.geometry.dispose();
    (occluder.material as THREE.Material).dispose();
  });

  it('rotates the front of the pedal downward and returns smoothly', () => {
    const { root } = fixture();
    const bus = new EventBus();
    const pedal = createSustainPedal(root, bus)!;
    const rest = pedal.frontPosition(new THREE.Vector3());

    bus.emit('sustain', true);
    for (let i = 0; i < 60; i++) pedal.update(1 / 60, false);
    const pressed = pedal.frontPosition(new THREE.Vector3());
    expect(pressed.y).toBeLessThan(rest.y - 0.05);
    expect(pedal.snapshot().angleDeg).toBeCloseTo(6.5, 1);

    bus.emit('sustain', false);
    pedal.update(1 / 60, true);
    expect(pedal.snapshot().angleDeg).toBe(0);
    expect(pedal.frontPosition(new THREE.Vector3()).y).toBeCloseTo(rest.y, 5);
    pedal.dispose();
  });

  it('stops responding after disposal', () => {
    const { root } = fixture();
    const bus = new EventBus();
    const pedal = createSustainPedal(root, bus)!;
    pedal.dispose();
    bus.emit('sustain', true);
    pedal.update(1, false);
    expect(pedal.snapshot().pressed).toBe(false);
  });
});
