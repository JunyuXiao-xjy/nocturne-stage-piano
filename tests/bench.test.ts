// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BENCH_LAYOUT, createStageBench } from '../src/scene/bench';
import { SCENE_THEMES } from '../src/scene/themes';

describe('程序化钢琴凳', () => {
  it('按键盘实测尺度放置 46cm 高、23cm 间距的窄琴凳', () => {
    const scene = new THREE.Scene();
    const bench = createStageBench(scene);
    const snapshot = bench.snapshot();
    expect(snapshot.center[0]).toBeCloseTo(BENCH_LAYOUT.keyboardCenterX, 6);
    expect(snapshot.heightCm).toBeCloseTo(46.1, 1);
    expect(snapshot.keyboardGapCm).toBeCloseTo(13.3, 1);
    expect(snapshot.widthCm).toBeGreaterThan(78);
    expect(snapshot.widthCm).toBeLessThan(80);
    expect(snapshot.depth / BENCH_LAYOUT.keyboardHeight * BENCH_LAYOUT.keyboardHeightMeters * 100).toBeCloseTo(25.8, 1);
    expect(snapshot.narrowerThanKeyboard).toBe(true);
    expect(snapshot.center[2] - snapshot.depth / 2 - BENCH_LAYOUT.keyboardFrontZ).toBeCloseTo(snapshot.keyboardGap, 6);
    expect(snapshot.bounds.min[1]).toBeGreaterThanOrEqual(0);
    expect(snapshot.bounds.max[1]).toBeCloseTo(BENCH_LAYOUT.seatHeight, 2);
    expect(scene.getObjectByName('stage-piano-bench')).toBe(bench.root);
    bench.dispose();
    expect(scene.getObjectByName('stage-piano-bench')).toBeUndefined();
  });

  it('古典黑色烤漆软垫与赛博金属霓虹均为四腿 PBR 网格并投射接收阴影', () => {
    const scene = new THREE.Scene();
    const bench = createStageBench(scene);
    expect(bench.meshes.length).toBeGreaterThan(20);
    expect(bench.snapshot()).toMatchObject({ legCount: 4, castShadow: true, receiveShadow: true,
      classicalVisible: true, cyberpunkVisible: false, activeVariant: 'classical' });
    for (const mesh of bench.meshes) {
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
      expect(mesh.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    }
    const wood = scene.getObjectByName('bench-classical-seat-frame') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    const velvet = scene.getObjectByName('bench-classical-cushion') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    const metal = scene.getObjectByName('bench-cyberpunk-frame') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    const neon = scene.getObjectByName('bench-cyberpunk-neon-front-cyan') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(wood.material.map).toBeNull();
    expect(wood.material.color.getHexString()).toBe('050506');
    expect(wood.material.clearcoat).toBeGreaterThan(0);
    expect(velvet.material.color.getHexString()).toBe('020203');
    expect(velvet.material.sheen).toBeGreaterThan(0);
    expect(metal.material.metalness).toBeGreaterThan(0.8);
    expect(neon.material.emissiveIntensity).toBeGreaterThan(1);
    expect(scene.children.filter(object => object instanceof THREE.Light)).toHaveLength(0);
    bench.dispose();
  });

  it('使用主题混合值交叉淡化并在端点恢复不透明深度写入', () => {
    const scene = new THREE.Scene();
    const bench = createStageBench(scene);
    expect(bench.setTheme(SCENE_THEMES.sunset.state.cyberpunkBackground)).toBe(false);
    expect(bench.setTheme(0.5)).toBe(true);
    expect(bench.snapshot()).toMatchObject({ cyberpunkBlend: 0.5, classicalVisible: true, cyberpunkVisible: true });
    for (const name of ['bench-classical-seat-frame', 'bench-cyberpunk-frame']) {
      const material = (scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
      expect(material.transparent).toBe(true);
      expect(material.depthWrite).toBe(false);
      expect(material.opacity).toBeCloseTo(0.5, 6);
    }
    bench.setTheme(SCENE_THEMES.cyberpunk.state.cyberpunkBackground);
    expect(bench.snapshot()).toMatchObject({ activeVariant: 'cyberpunk', cyberpunkBlend: 1,
      classicalVisible: false, cyberpunkVisible: true });
    const material = (scene.getObjectByName('bench-cyberpunk-frame') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
    expect(material).toMatchObject({ transparent: false, depthWrite: true, opacity: 1 });
    expect(bench.setTheme(1)).toBe(false);
    bench.setTheme(0);
    expect(bench.snapshot()).toMatchObject({ activeVariant: 'classical', classicalVisible: true, cyberpunkVisible: false });
    bench.dispose();
  });

  it('随 3D 视图隐藏并在重新显示时恢复当前主题', () => {
    const scene = new THREE.Scene();
    const bench = createStageBench(scene);
    bench.setTheme(1);
    bench.setVisible(false);
    expect(bench.root.visible).toBe(false);
    expect(bench.snapshot()).toMatchObject({ visible: false, activeVariant: 'cyberpunk' });
    bench.setVisible(true);
    expect(bench.snapshot()).toMatchObject({ visible: true, activeVariant: 'cyberpunk', cyberpunkVisible: true });
    bench.dispose();
  });
});
