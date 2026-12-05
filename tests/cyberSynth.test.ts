// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import keymapJSON from '../public/models/keymap.json';
import { EventBus } from '../src/core/events';
import { createCyberSynth, SYNTH_LAYOUT, type CyberSynth } from '../src/scene/cyberSynth';
import { KeyAnimator, validateKeyMap } from '../src/views/keyAnimator';

let synth: CyberSynth | undefined;
let animator: KeyAnimator | undefined;
afterEach(() => {
  animator?.dispose();
  synth?.dispose();
  synth = undefined;
  animator = undefined;
});

function setup() {
  const bus = new EventBus();
  const map = validateKeyMap(keymapJSON);
  synth = createCyberSynth(map, bus);
  animator = new KeyAnimator(synth.root, synth.keyMap, bus);
  return { bus, map, instrument: synth, animation: animator };
}

describe('赛博合成器', () => {
  it('88 个独立命名 Mesh，52 白键 36 黑键，保留真实 MIDI 映射', () => {
    const { map, instrument } = setup();
    expect(instrument.keys).toHaveLength(88);
    expect(new Set(instrument.keys).size).toBe(88);
    expect(new Set(instrument.keys.map(key => key.name)).size).toBe(88);
    for (const spec of map.keys) {
      const key = instrument.root.getObjectByName(spec.node);
      expect(key).toBeInstanceOf(THREE.Mesh);
      expect(instrument.keyMidis.get(key!)).toBe(spec.midi);
      expect(instrument.keys.find(mesh => mesh.name === spec.node)?.geometry).not.toBe(
        instrument.keys.find(mesh => mesh.name !== spec.node)?.geometry);
    }
    expect(instrument.snapshot()).toMatchObject({ whiteKeys: 52, blackKeys: 36, independentKeys: 88,
      decorations: ['dj-turntable', 'dj-cdj'] });
  });

  it('每键几何以键盘后轴为局部原点，可向前压下而不位移', () => {
    const { instrument, animation, bus } = setup();
    instrument.root.updateMatrixWorld(true);
    const white = instrument.keys.find(key => key.name === 'key_C4')!;
    const black = instrument.keys.find(key => key.name === 'key_Cs4')!;
    expect(white.geometry.boundingBox).toBeNull();
    white.geometry.computeBoundingBox();
    black.geometry.computeBoundingBox();
    expect(white.geometry.boundingBox!.min.z).toBeCloseTo(0, 7);
    expect(white.position.toArray()).toEqual([expect.any(Number), SYNTH_LAYOUT.topY, SYNTH_LAYOUT.rearZ]);
    expect(black.position.y).toBeGreaterThan(white.position.y);
    bus.emit('noteOn', { midi: 60, source: 'keyboard', velocity: 0.8, time: 0 });
    bus.emit('noteOn', { midi: 61, source: 'keyboard', velocity: 0.8, time: 0 });
    animation.tick(0.5);
    expect(white.rotation.x).toBeGreaterThan(0.03);
    expect(black.rotation.x).toBeGreaterThan(0.03);
    expect(white.position.toArray()).toEqual([expect.any(Number), SYNTH_LAYOUT.topY, SYNTH_LAYOUT.rearZ]);
    expect(animation.snapshot().keys.find(key => key.midi === 60)?.angleDeg).toBeCloseTo(2, 5);
  });

  it('主题交叉淡化在端点隐藏，过渡中两者均可渲染', () => {
    const { instrument } = setup();
    expect(instrument.root.visible).toBe(false);
    instrument.setOpacity(0.5);
    expect(instrument.root.visible).toBe(true);
    const material = instrument.keys[0].material as THREE.MeshStandardMaterial;
    expect(material.transparent).toBe(true);
    expect(material.opacity).toBe(0.5);
    expect(material.depthWrite).toBe(false);
    instrument.setOpacity(1);
    expect(material.transparent).toBe(false);
    expect(material.opacity).toBe(1);
    expect(material.depthWrite).toBe(true);
    instrument.setOpacity(0);
    expect(instrument.root.visible).toBe(false);
  });

  it('独立延音控制响应事件并可被射线命中', () => {
    const { instrument, bus } = setup();
    instrument.setOpacity(1);
    instrument.root.updateMatrixWorld(true);
    const control = instrument.root.getObjectByName('synth-sustain-control') as THREE.Mesh;
    const position = control.getWorldPosition(new THREE.Vector3());
    const origin = position.clone().add(new THREE.Vector3(0, 1, 1));
    const raycaster = new THREE.Raycaster(origin, position.clone().sub(origin).normalize());
    expect(instrument.pedal.hitTest(raycaster)).toBe(true);
    bus.emit('sustain', true);
    instrument.update(0.2, false);
    expect(instrument.pedal.snapshot()).toMatchObject({ pressed: true, frontDropCm: expect.any(Number) });
    expect(instrument.pedal.snapshot().frontDropCm).toBeGreaterThan(1);
    bus.emit('sustain', false);
    instrument.update(0.2, true);
    expect(instrument.pedal.snapshot().frontDropCm).toBe(0);
  });
});
