import * as THREE from 'three';
import type { EventBus } from '../core/events';

const PEDAL_REGION = {
  min: new THREE.Vector3(0.38, 0.16, -0.26),
  max: new THREE.Vector3(0.56, 0.26, 0.36),
};
const PRESS_ANGLE = THREE.MathUtils.degToRad(6.5);
const PRESS_DROP = 0.012;

export type SustainPedal = {
  update(dt: number, reducedMotion: boolean): void;
  frontPosition(target: THREE.Vector3): THREE.Vector3;
  interactionPosition(target: THREE.Vector3, depth?: number, height?: number): THREE.Vector3;
  labelPosition(target: THREE.Vector3): THREE.Vector3;
  hitTest(raycaster: THREE.Raycaster, intersections?: THREE.Intersection[]): boolean;
  snapshot(): {
    ready: true;
    pressed: boolean;
    angleDeg: number;
    pivot: [number, number, number];
    damperLinked: false;
    glowIntensity: number;
    frontY: number;
    frontDropCm: number;
    pivotY: number;
    yDrop: number;
  };
  dispose(): void;
};

function inRegion(position: THREE.BufferAttribute, index: number): boolean {
  const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
  return x >= PEDAL_REGION.min.x && x <= PEDAL_REGION.max.x
    && y >= PEDAL_REGION.min.y && y <= PEDAL_REGION.max.y
    && z >= PEDAL_REGION.min.z && z <= PEDAL_REGION.max.z;
}

export function createSustainPedal(root: THREE.Object3D, bus: EventBus): SustainPedal | undefined {
  const source = root.getObjectByName('piano_metal');
  if (!(source instanceof THREE.Mesh) || Array.isArray(source.material)) return undefined;
  const geometry = source.geometry;
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!position || !index) return undefined;

  const selected: number[] = [];
  const remaining: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (inRegion(position, a) && inRegion(position, b) && inRegion(position, c)) selected.push(a, b, c);
    else remaining.push(a, b, c);
  }
  if (!selected.length) return undefined;

  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  const unique = new Set<number>();
  for (const vertex of selected) unique.add(vertex);
  for (const vertex of unique) bounds.expandByPoint(point.fromBufferAttribute(position, vertex));
  const pivot = new THREE.Vector3(
    (bounds.min.x + bounds.max.x) / 2,
    0.205,
    bounds.min.z,
  );
  const pedalGeometry = geometry.clone();
  pedalGeometry.setIndex(selected);
  pedalGeometry.translate(-pivot.x, -pivot.y, -pivot.z);
  pedalGeometry.computeBoundingBox();
  pedalGeometry.computeBoundingSphere();
  geometry.setIndex(remaining);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const pedalMaterial = source.material instanceof THREE.MeshStandardMaterial
    ? source.material.clone()
    : new THREE.MeshStandardMaterial({ color: 0xb88a42, metalness: 0.8, roughness: 0.28 });
  pedalMaterial.name = 'sustain_pedal_glow';
  pedalMaterial.emissive.set(0xe6b566);
  pedalMaterial.emissiveIntensity = 0;
  const pedal = new THREE.Mesh(pedalGeometry, pedalMaterial);
  pedal.name = 'sustain_pedal_visual';
  pedal.position.copy(pivot);
  pedal.castShadow = true;
  pedal.receiveShadow = true;
  const parent = source.parent;
  if (!parent) return undefined;
  parent.add(pedal);
  pedal.updateWorldMatrix(true, false);

  let pressed = false;
  let angle = 0;
  let depression = 0;
  const off = bus.on('sustain', down => { pressed = down; });
  const frontLocal = new THREE.Vector3(0, 0, bounds.max.z - pivot.z);
  const frontWorld = new THREE.Vector3();
  const frontPosition = (target: THREE.Vector3): THREE.Vector3 => target.copy(frontLocal).applyMatrix4(pedal.matrixWorld);
  const centerLocal = bounds.getCenter(new THREE.Vector3()).sub(pivot);
  const interactionPosition = (target: THREE.Vector3, depth = 0.5, height = 0.5): THREE.Vector3 => {
    target.set(
      centerLocal.x,
      THREE.MathUtils.lerp(bounds.min.y, bounds.max.y, height) - pivot.y,
      THREE.MathUtils.lerp(bounds.min.z, bounds.max.z, depth) - pivot.z,
    );
    return target.applyMatrix4(pedal.matrixWorld);
  };
  const restFrontY = frontPosition(frontWorld).y;
  const labelLocal = new THREE.Vector3(pivot.x, pivot.y + 0.15, bounds.max.z + 0.015);

  return {
    update(dt, reducedMotion) {
      const target = pressed ? PRESS_ANGLE : 0;
      angle = reducedMotion ? target : target + (angle - target) * Math.exp(-18 * dt);
      if (Math.abs(angle - target) < 0.00001) angle = target;
      depression = angle / PRESS_ANGLE;
      pedal.rotation.x = angle;
      pedal.position.y = pivot.y - depression * PRESS_DROP;
      pedalMaterial.emissiveIntensity = angle / PRESS_ANGLE * 0.48;
      pedal.updateWorldMatrix(true, false);
    },
    frontPosition,
    interactionPosition,
    labelPosition(target) {
      return target.copy(labelLocal).applyMatrix4(parent.matrixWorld);
    },
    hitTest(raycaster, intersections = []) {
      intersections.length = 0;
      raycaster.intersectObject(root, true, intersections);
      let nearest: THREE.Intersection | undefined;
      for (const hit of intersections) {
        if (!hit.object.visible) continue;
        let ancestor: THREE.Object3D | null = hit.object;
        let hidden = false;
        while (ancestor) {
          if (!ancestor.visible) { hidden = true; break; }
          ancestor = ancestor.parent;
        }
        if (hidden || !(hit.object instanceof THREE.Mesh)) continue;
        nearest = hit;
        break;
      }
      intersections.length = 0;
      return nearest?.object === pedal;
    },
    snapshot() {
      const frontY = frontPosition(frontWorld).y;
      return {
        ready: true as const,
        pressed,
        angleDeg: THREE.MathUtils.radToDeg(angle),
        pivot: pivot.toArray() as [number, number, number],
        damperLinked: false as const,
        glowIntensity: pedalMaterial.emissiveIntensity,
        frontY,
        frontDropCm: Math.max(0, (restFrontY - frontY) * 100),
        pivotY: pedal.position.y,
        yDrop: depression * PRESS_DROP,
      };
    },
    dispose() {
      off();
      pedal.removeFromParent();
      pedalGeometry.dispose();
      pedalMaterial.dispose();
    },
  };
}
