import * as THREE from 'three';
import type { SceneQuality } from './quality';
import { ClothPanel } from './curtainCloth';

type CurtainPanel = { geometry: THREE.PlaneGeometry; base: Float32Array; amplitude: number; phase: number };

const ENVIRONMENT_BACK_Z = -14.5;
const ENVIRONMENT_SIDE_X = 12.8;
const ENVIRONMENT_HEIGHT = 14;

/** Layered velvet scenery with simulated front cloth and lightweight rear folds. */
export class StageCurtain {
  private readonly rearLeft: THREE.Group;
  private readonly rearRight: THREE.Group;
  private readonly clothLeft: ClothPanel;
  private readonly clothRight: ClothPanel;
  private readonly wingLeft: THREE.Group;
  private readonly wingRight: THREE.Group;
  private readonly panels: CurtainPanel[] = [];
  private readonly materials: THREE.MeshPhysicalMaterial[] = [];
  private readonly environment = new THREE.Group();
  private readonly environmentGeometries: THREE.BufferGeometry[] = [];
  private readonly valance: THREE.Mesh;
  private progress = 0;
  private from = 0;
  private target = 0;
  private elapsed = 0;
  private duration = 0;
  private dynamicFolds = true;
  private motion = true;
  private phase = 0;
  private disposed = false;

  constructor(private readonly scene: THREE.Scene) {
    this.rearLeft = new THREE.Group(); this.rearLeft.name = 'stage-curtain-rear-left';
    this.rearRight = new THREE.Group(); this.rearRight.name = 'stage-curtain-rear-right';
    this.rearLeft.position.set(-2.75, 4.15, 1.55);
    this.rearRight.position.set(2.75, 4.15, 1.55);
    scene.add(this.rearLeft, this.rearRight);
    const rearGeometry = this.panelGeometry(5.5, 7.5, 180, 1, 0.22, 0);
    const rearMaterial = this.material('#3a0709');
    const left = new THREE.Mesh(rearGeometry, rearMaterial);
    left.scale.x = -1;
    left.castShadow = true;
    const right = new THREE.Mesh(rearGeometry, rearMaterial);
    right.castShadow = true;
    this.rearLeft.add(left);
    this.rearRight.add(right);

    this.clothLeft = new ClothPanel(scene, -1);
    this.clothRight = new ClothPanel(scene, 1);

    this.wingLeft = new THREE.Group(); this.wingLeft.name = 'stage-curtain-wing-left';
    this.wingRight = new THREE.Group(); this.wingRight.name = 'stage-curtain-wing-right';
    // 侧翼始终位于环绕半径之外，开幕后再外移，避免侧向运镜穿过幕布。
    this.wingLeft.position.set(-12.4, 3.8, 1.5);
    this.wingRight.position.set(12.4, 3.8, 1.5);
    scene.add(this.wingLeft, this.wingRight);
    const wingGeometry = this.panelGeometry(6.5, 7.5, 160, 1, 0.18, 0.8);
    const wingMaterial = this.material('#4d0a10');
    const wingLeftMesh = new THREE.Mesh(wingGeometry, wingMaterial);
    wingLeftMesh.rotation.y = Math.PI / 2;
    wingLeftMesh.castShadow = true;
    const wingRightMesh = new THREE.Mesh(wingGeometry, wingMaterial);
    wingRightMesh.rotation.y = -Math.PI / 2;
    wingRightMesh.castShadow = true;
    this.wingLeft.add(wingLeftMesh);
    this.wingRight.add(wingRightMesh);

    const topGeometry = this.panelGeometry(11, 1.15, 180, 1, 0.11, 1.7);
    this.valance = new THREE.Mesh(topGeometry, this.material('#65101a'));
    this.valance.position.set(0, 7.95, 1.52);
    this.valance.castShadow = true;
    scene.add(this.valance);

    this.environment.name = 'stage-curtain-environment';
    this.environment.add(
      this.velvetWall('back', 36, ENVIRONMENT_HEIGHT, this.material('#371017', '#762132', 0.42), 0, ENVIRONMENT_HEIGHT / 2, ENVIRONMENT_BACK_Z, 0, 0.24),
      this.velvetWall('left', 30, ENVIRONMENT_HEIGHT, this.material('#111e2c', '#28465f', 0.32), -ENVIRONMENT_SIDE_X, ENVIRONMENT_HEIGHT / 2, 0.5, -Math.PI / 2, 0.2),
      this.velvetWall('right', 30, ENVIRONMENT_HEIGHT, this.material('#111e2c', '#28465f', 0.32), ENVIRONMENT_SIDE_X, ENVIRONMENT_HEIGHT / 2, 0.5, Math.PI / 2, 0.2),
      this.velvetWall('return-left', 12.81, ENVIRONMENT_HEIGHT, this.material('#1d0d18', '#46263f', 0.36), -7.5, ENVIRONMENT_HEIGHT / 2, -10.5, 0.6747, 0.2),
      this.velvetWall('return-right', 12.81, ENVIRONMENT_HEIGHT, this.material('#1d0d18', '#46263f', 0.36), 7.5, ENVIRONMENT_HEIGHT / 2, -10.5, -0.6747, 0.2),
    );
    scene.add(this.environment);
  }

  private velvetWall(name: string, width: number, height: number, material: THREE.MeshPhysicalMaterial,
    x: number, y: number, z: number, rotationY: number, fold: number): THREE.Mesh {
    const geometry = new THREE.PlaneGeometry(width, height, Math.round(width * 8), 8);
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const px = positions.getX(i), py = positions.getY(i);
      const depth = Math.sin(px * 1.45) * fold + Math.sin(px * 2.9 + 0.7) * fold * 0.22
        + Math.sin(py * 0.65) * 0.018;
      positions.setZ(i, depth);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `stage-curtain-environment-${name}`;
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    this.environmentGeometries.push(geometry);
    return mesh;
  }

  private material(color: string, sheenColor = '#8c1722', emissiveIntensity = 0.18): THREE.MeshPhysicalMaterial {
    const material = new THREE.MeshPhysicalMaterial({
      color, emissive: color, emissiveIntensity, roughness: 0.88, metalness: 0, sheen: 0.8, sheenColor, sheenRoughness: 0.92,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.materials.push(material);
    return material;
  }

  private panelGeometry(width: number, height: number, segments: number, amplitude: number, fold: number, phase: number): THREE.PlaneGeometry {
    const geometry = new THREE.PlaneGeometry(width, height, segments, 1);
    const positions = geometry.attributes.position as THREE.BufferAttribute;
    const base = Float32Array.from(positions.array as ArrayLike<number>);
    const panel = { geometry, base, amplitude: fold, phase };
    this.panels.push(panel);
    this.applyFolds(panel, 0);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }

  private applyFolds(panel: CurtainPanel, time: number): void {
    const positions = panel.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < positions.count; i++) {
      const x = panel.base[i * 3];
      const y = panel.base[i * 3 + 1];
      const folds = Math.sin((x + 4.7) * 10.8 + panel.phase + time * 0.14) * panel.amplitude;
      const drape = Math.sin(y * 0.72 + panel.phase) * 0.025;
      positions.setXYZ(i, x, y, panel.base[i * 3 + 2] + folds + drape);
    }
    positions.needsUpdate = true;
    panel.geometry.computeVertexNormals();
  }

  setOpen(open: boolean, durationMs = 0): void {
    if (this.disposed) return;
    const target = open ? 1 : 0;
    if (this.target === target) return;
    this.from = this.progress;
    this.target = target;
    this.elapsed = 0;
    this.duration = Math.max(0, durationMs);
    this.clothLeft.setOpen(open, this.duration);
    this.clothRight.setOpen(open, this.duration);
    if (!this.duration) { this.progress = this.target; this.applyOpening(); }
  }

  setQuality(quality: SceneQuality): void {
    this.dynamicFolds = quality === 'high';
    this.clothLeft.setQuality(quality);
    this.clothRight.setQuality(quality);
  }
  setMotion(enabled: boolean): void { this.motion = enabled; }
  setThemeOpacity(opacity: number): void {
    this.environment.visible = opacity > 0.002;
    for (const object of [this.rearLeft, this.rearRight, this.wingLeft, this.wingRight, this.valance]) object.visible = opacity > 0.002;
    for (const material of this.materials) {
      material.transparent = opacity < 0.999;
      material.opacity = opacity;
      material.depthWrite = opacity >= 0.999;
    }
    this.clothLeft.setThemeOpacity(opacity);
    this.clothRight.setThemeOpacity(opacity);
  }

  tick(dt: number): void {
    if (this.disposed || !Number.isFinite(dt) || dt <= 0) return;
    this.phase += dt;
    if (this.progress !== this.target) {
      this.elapsed += dt * 1000;
      const t = this.duration === 0 ? 1 : Math.min(1, this.elapsed / this.duration);
      const ease = t * t * t * (t * (t * 6 - 15) + 10);
      this.progress = this.from + (this.target - this.from) * ease;
      this.applyOpening();
      if (t === 1) this.progress = this.target;
    }
    this.clothLeft.tick(dt);
    this.clothRight.tick(dt);
    if (this.dynamicFolds && this.motion) for (const panel of this.panels) this.applyFolds(panel, this.phase);
  }

  private applyOpening(): void {
    const distance = this.progress * 9.4;
    this.rearLeft.position.x = -2.75 - distance;
    this.rearRight.position.x = 2.75 + distance;
    // Front panels are the Verlet cloth; their leader rings handle the opening.
    // The side legs part outwards instead of sliding toward the bench/player camera.
    const wingDistance = this.progress * 1.4;
    this.wingLeft.position.x = -12.4 - wingDistance;
    this.wingRight.position.x = 12.4 + wingDistance;
    this.valance.position.y = 7.95;
  }

  snapshot() {
    const cloth = this.clothLeft.snapshot();
    const clothRight = this.clothRight.snapshot();
    return { progress: this.progress, target: this.target, dynamicFolds: this.dynamicFolds,
      seamGap: clothRight.tailX - cloth.tailX, cloth, clothRight,
      environment: { walls: this.environment.children.length, backZ: ENVIRONMENT_BACK_Z, sideX: ENVIRONMENT_SIDE_X } };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.scene.remove(this.rearLeft, this.rearRight, this.wingLeft, this.wingRight, this.valance, this.environment);
    this.clothLeft.dispose();
    this.clothRight.dispose();
    for (const panel of this.panels) panel.geometry.dispose();
    for (const geometry of this.environmentGeometries) geometry.dispose();
    this.materials.forEach(material => material.dispose());
    this.panels.length = 0;
    this.environmentGeometries.length = 0;
    this.materials.length = 0;
  }
}
