import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const BENCH_LAYOUT = {
  keyboardFrontZ: 0.802643,
  keyboardCenterX: 0.2672565,
  keyboardWidth: 3.145847,
  keyboardHeight: 1.843099,
  keyboardHeightMeters: 0.72,
  width: 2.02,
  depth: 0.66,
  seatHeight: 1.18,
  keyboardGap: 0.34,
} as const;

const SCENE_UNITS_PER_METER = BENCH_LAYOUT.keyboardHeight / BENCH_LAYOUT.keyboardHeightMeters;
const BENCH_CENTER_Z = BENCH_LAYOUT.keyboardFrontZ + BENCH_LAYOUT.keyboardGap + BENCH_LAYOUT.depth / 2;

type BenchMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
type BenchVariant = {
  group: THREE.Group;
  materials: BenchMaterial[];
  meshes: THREE.Mesh[];
};

export type BenchSnapshot = {
  visible: boolean;
  activeVariant: 'classical' | 'cyberpunk';
  cyberpunkBlend: number;
  center: [number, number, number];
  width: number;
  depth: number;
  height: number;
  seatHeight: number;
  keyboardGap: number;
  keyboardGapCm: number;
  heightCm: number;
  widthCm: number;
  narrowerThanKeyboard: boolean;
  legCount: number;
  classicalVisible: boolean;
  cyberpunkVisible: boolean;
  castShadow: boolean;
  receiveShadow: boolean;
  bounds: { min: number[]; max: number[] };
};

export type StageBench = {
  root: THREE.Group;
  meshes: THREE.Mesh[];
  setTheme(cyberpunkBlend: number): boolean;
  setVisible(visible: boolean): void;
  snapshot(): BenchSnapshot;
  dispose(): void;
};

function addMesh(variant: BenchVariant, name: string, geometry: THREE.BufferGeometry, material: BenchMaterial, position: [number, number, number]): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  variant.group.add(mesh);
  variant.meshes.push(mesh);
  return mesh;
}

function addRod(variant: BenchVariant, name: string, from: THREE.Vector3, to: THREE.Vector3, radius: number, material: BenchMaterial): THREE.Mesh {
  const direction = to.clone().sub(from);
  const mesh = addMesh(variant, name, new THREE.CylinderGeometry(radius * 0.86, radius, direction.length(), 12), material,
    from.clone().add(to).multiplyScalar(0.5).toArray() as [number, number, number]);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return mesh;
}

function classicalVariant(): BenchVariant {
  const variant: BenchVariant = { group: new THREE.Group(), materials: [], meshes: [] };
  variant.group.name = 'bench-classical';
  const wood = new THREE.MeshPhysicalMaterial({ color: '#050506', roughness: 0.3, metalness: 0.08,
    clearcoat: 0.48, clearcoatRoughness: 0.2, envMapIntensity: 0.8 });
  wood.name = 'bench-black-lacquer';
  const velvet = new THREE.MeshPhysicalMaterial({ color: '#020203', roughness: 0.78, metalness: 0,
    sheen: 0.35, sheenColor: new THREE.Color('#35343a'), sheenRoughness: 0.72, envMapIntensity: 0.35 });
  velvet.name = 'bench-black-cushion';
  const piping = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.72 });
  piping.name = 'bench-seam-piping';
  variant.materials.push(wood, velvet, piping);

  addMesh(variant, 'bench-classical-seat-frame', new RoundedBoxGeometry(2.55, 0.17, 0.84, 3, 0.035), wood, [0, 1.005, 0]);
  addMesh(variant, 'bench-classical-cushion', new RoundedBoxGeometry(2.66, 0.23, 0.96, 5, 0.075), velvet, [0, 1.165, 0]);
  addMesh(variant, 'bench-classical-apron-front', new RoundedBoxGeometry(2.25, 0.18, 0.075, 2, 0.02), wood, [0, 0.86, 0.36]);
  addMesh(variant, 'bench-classical-apron-rear', new RoundedBoxGeometry(2.25, 0.16, 0.075, 2, 0.02), wood, [0, 0.87, -0.36]);
  for (const side of [-1, 1]) {
    addMesh(variant, `bench-classical-apron-side-${side}`, new RoundedBoxGeometry(0.075, 0.16, 0.7, 2, 0.02), wood, [side * 1.14, 0.87, 0]);
    for (const depth of [-1, 1]) {
      const top = new THREE.Vector3(side * 1.1, 0.94, depth * 0.34);
      const bottom = new THREE.Vector3(side * 1.18, 0.045, depth * 0.40);
      addRod(variant, `bench-classical-leg-${side}-${depth}`, bottom, top, 0.075, wood);
      addMesh(variant, `bench-classical-leg-collar-${side}-${depth}`, new THREE.CylinderGeometry(0.086, 0.082, 0.055, 16), wood,
        [top.x, 0.88, top.z]);
      addMesh(variant, `bench-classical-foot-${side}-${depth}`, new THREE.CylinderGeometry(0.069, 0.074, 0.045, 16), wood,
        [bottom.x, 0.025, bottom.z]);
    }
  }
  const seam = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.23, 1.235, 0.43), new THREE.Vector3(1.23, 1.235, 0.43),
    new THREE.Vector3(1.30, 1.235, 0.35), new THREE.Vector3(1.30, 1.235, -0.35),
    new THREE.Vector3(1.23, 1.235, -0.43), new THREE.Vector3(-1.23, 1.235, -0.43),
    new THREE.Vector3(-1.30, 1.235, -0.35), new THREE.Vector3(-1.30, 1.235, 0.35),
  ], true, 'centripetal');
  addMesh(variant, 'bench-classical-seat-piping', new THREE.TubeGeometry(seam, 96, 0.008, 5, true), piping, [0, 0, 0]);
  return variant;
}

function cyberpunkVariant(): BenchVariant {
  const variant: BenchVariant = { group: new THREE.Group(), materials: [], meshes: [] };
  variant.group.name = 'bench-cyberpunk';
  const metal = new THREE.MeshPhysicalMaterial({ color: '#252b39', roughness: 0.26, metalness: 0.88,
    clearcoat: 0.7, clearcoatRoughness: 0.16, envMapIntensity: 1.1 });
  metal.name = 'bench-graphite-metal';
  const seat = new THREE.MeshPhysicalMaterial({ color: '#171b29', roughness: 0.48, metalness: 0.32,
    clearcoat: 0.45, clearcoatRoughness: 0.25 });
  seat.name = 'bench-cyberpunk-seat';
  const rubber = new THREE.MeshStandardMaterial({ color: '#0a0c12', roughness: 0.9 });
  rubber.name = 'bench-rubber-feet';
  const cyan = new THREE.MeshStandardMaterial({ color: '#51ddff', emissive: '#20cfff', emissiveIntensity: 2.2, roughness: 0.3 });
  cyan.name = 'bench-neon-cyan';
  const magenta = new THREE.MeshStandardMaterial({ color: '#ff65d8', emissive: '#f337c0', emissiveIntensity: 2, roughness: 0.3 });
  magenta.name = 'bench-neon-magenta';
  variant.materials.push(metal, seat, rubber, cyan, magenta);

  addMesh(variant, 'bench-cyberpunk-frame', new RoundedBoxGeometry(2.55, 0.15, 0.84, 3, 0.035), metal, [0, 1.01, 0]);
  addMesh(variant, 'bench-cyberpunk-seat', new RoundedBoxGeometry(2.66, 0.20, 0.96, 5, 0.065), seat, [0, 1.18, 0]);
  addMesh(variant, 'bench-cyberpunk-front-rail', new RoundedBoxGeometry(2.28, 0.12, 0.075, 2, 0.018), metal, [0, 0.88, 0.36]);
  addMesh(variant, 'bench-cyberpunk-neon-front-cyan', new RoundedBoxGeometry(1.96, 0.026, 0.022, 2, 0.008), cyan, [0, 1.18, 0.485]);
  for (const side of [-1, 1]) {
    addMesh(variant, `bench-cyberpunk-side-rail-${side}`, new RoundedBoxGeometry(0.075, 0.12, 0.72, 2, 0.018), metal, [side * 1.14, 0.88, 0]);
    addMesh(variant, `bench-cyberpunk-neon-side-${side}`, new RoundedBoxGeometry(0.022, 0.026, 0.74, 2, 0.008), magenta, [side * 1.335, 1.18, 0]);
    for (const depth of [-1, 1]) {
      addMesh(variant, `bench-cyberpunk-leg-${side}-${depth}`, new THREE.CylinderGeometry(0.052, 0.064, 0.91, 12), metal,
        [side * 1.12, 0.49, depth * 0.35]);
      addMesh(variant, `bench-cyberpunk-foot-${side}-${depth}`, new THREE.CylinderGeometry(0.068, 0.072, 0.045, 16), rubber,
        [side * 1.12, 0.025, depth * 0.35]);
    }
  }
  addMesh(variant, 'bench-cyberpunk-neon-rear', new RoundedBoxGeometry(1.7, 0.018, 0.018, 2, 0.006), cyan, [0, 1.06, -0.43]);
  return variant;
}

function setOpacity(variant: BenchVariant, opacity: number): void {
  variant.group.visible = opacity > 0;
  const transitioning = opacity > 0 && opacity < 1;
  for (const material of variant.materials) {
    material.opacity = opacity;
    if (material.transparent !== transitioning || material.depthWrite === transitioning) {
      material.transparent = transitioning;
      material.depthWrite = !transitioning;
      material.needsUpdate = true;
    }
  }
  for (const mesh of variant.meshes) mesh.renderOrder = opacity < 1 ? 1 : 0;
}

export function createStageBench(scene: THREE.Scene): StageBench {
  const root = new THREE.Group();
  root.name = 'stage-piano-bench';
  root.position.set(BENCH_LAYOUT.keyboardCenterX, 0, BENCH_CENTER_Z);
  root.scale.set(BENCH_LAYOUT.width / 2.68, BENCH_LAYOUT.seatHeight / 1.28, BENCH_LAYOUT.depth / 0.98);
  const classical = classicalVariant();
  const cyberpunk = cyberpunkVariant();
  root.add(classical.group, cyberpunk.group);
  scene.add(root);
  let blend = -1;
  let visible = true;
  const meshes = [...classical.meshes, ...cyberpunk.meshes];
  const setTheme = (value: number): boolean => {
    const next = THREE.MathUtils.clamp(value, 0, 1);
    if (next === blend) return false;
    blend = next;
    setOpacity(classical, 1 - blend);
    setOpacity(cyberpunk, blend);
    return true;
  };
  setTheme(0);
  return {
    root,
    meshes,
    setTheme,
    setVisible(value) {
      visible = value;
      root.visible = value;
    },
    snapshot() {
      root.updateWorldMatrix(true, true);
      const bounds = new THREE.Box3();
      for (const variant of [classical, cyberpunk]) if (variant.group.visible) bounds.expandByObject(variant.group);
      return {
        visible,
        activeVariant: blend >= 0.5 ? 'cyberpunk' : 'classical',
        cyberpunkBlend: blend,
        center: root.position.toArray() as [number, number, number],
        width: BENCH_LAYOUT.width,
        depth: BENCH_LAYOUT.depth,
        height: BENCH_LAYOUT.seatHeight,
        seatHeight: BENCH_LAYOUT.seatHeight,
        keyboardGap: BENCH_LAYOUT.keyboardGap,
        keyboardGapCm: BENCH_LAYOUT.keyboardGap / SCENE_UNITS_PER_METER * 100,
        heightCm: BENCH_LAYOUT.seatHeight / SCENE_UNITS_PER_METER * 100,
        widthCm: BENCH_LAYOUT.width / SCENE_UNITS_PER_METER * 100,
        narrowerThanKeyboard: BENCH_LAYOUT.width < BENCH_LAYOUT.keyboardWidth,
        legCount: 4,
        classicalVisible: classical.group.visible,
        cyberpunkVisible: cyberpunk.group.visible,
        castShadow: meshes.every(mesh => mesh.castShadow),
        receiveShadow: meshes.every(mesh => mesh.receiveShadow),
        bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
      };
    },
    dispose() {
      root.removeFromParent();
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      for (const mesh of meshes) {
        geometries.add(mesh.geometry);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material);
      }
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
      root.clear();
    },
  };
}
