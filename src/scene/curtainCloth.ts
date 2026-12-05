import * as THREE from 'three';
import type { SceneQuality } from './quality';

type Pull = { elapsed: number; from: number; to: number; duration: number; open: boolean };
type Ring = { x: number; y: number; z: number; vx: number; vy: number; vz: number; phase: number };
type Particle = { x: number; y: number; z: number; px: number; py: number; pz: number; pinned: boolean };

const COLS = 40;
const ROWS = 24;
const RING_STEP = 3;
const RINGS = Math.floor((COLS - 1) / RING_STEP) + 1;
const WIDTH = 5.5;
const HEIGHT = 7.5;
const TOP_Y = 7.9;
const BOTTOM_Y = TOP_Y - HEIGHT;
const Z = 2.3;
const OPEN_DISTANCE = 13.8;
const GATHERED_WIDTH = 1.8;
const MIN_RING_SPACING = GATHERED_WIDTH / (RINGS - 1);
const CLOTH_THICKNESS = 0.045;
const CLOSED_GAP = 0.06;
const CLOSED_WIDTH = WIDTH - CLOSED_GAP / 2;
const CLOSED_RING_SPACING = CLOSED_WIDTH / (RINGS - 1);
const LAYER_OFFSET = 0.04;
const OPEN_RECESSION = 0.22;
const FRINGE_COUNT = Math.ceil((COLS - 1) / 2);

function smootherStep(t: number): number { return t * t * t * (t * (t * 6 - 15) + 10); }

function curtainDepth(side: -1 | 1, progress: number): number {
  return Z + side * LAYER_OFFSET - OPEN_RECESSION * smootherStep(progress);
}

function pullAt(time: number, duration: number): number {
  if (duration <= 0) return 1;
  const t = THREE.MathUtils.clamp(time / duration, 0, 1);
  const keys: ReadonlyArray<readonly [number, number]> = [
    [0, 0], [0.08, 0.16], [0.25, 0.29], [0.42, 0.42],
    [0.58, 0.59], [0.78, 0.82], [0.9, 0.95], [1, 1],
  ];
  for (let i = 1; i < keys.length; i++) {
    const [nextT, nextValue] = keys[i];
    if (t > nextT) continue;
    const [previousT, previousValue] = keys[i - 1];
    const local = smootherStep((t - previousT) / (nextT - previousT));
    return THREE.MathUtils.lerp(previousValue, nextValue, local);
  }
  return 1;
}

function velvetTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = Math.sin(x * 2.71 + y * 0.19) * 8 + Math.sin(y * 3.13 - x * 0.13) * 6
        + Math.sin((x + y) * 1.37) * 2;
      const noise = ((x * 73 + y * 151 + x * y * 13) % 29) - 14;
      const value = Math.round(128 + weave + noise);
      const offset = (y * size + x) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(14, 18);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** A theatre curtain: rail-mounted headers pull the fabric into heavy vertical pleats. */
export class ClothPanel {
  private readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly backMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly ringsMesh: THREE.InstancedMesh;
  private readonly hemsMesh: THREE.InstancedMesh;
  private readonly fringeMesh: THREE.InstancedMesh;
  private readonly rail: THREE.Mesh;
  private readonly lowUniforms = {
    uLow: { value: 0 },
    uOpen: { value: 0 },
    uSide: { value: 0 },
    uDetail: { value: 1 },
  };
  private readonly base: Float32Array;
  private readonly positions: Float32Array;
  private readonly particles: Particle[] = [];
  private readonly rings: Ring[] = [];
  private readonly side: -1 | 1;
  private readonly timeOffset: number;
  private readonly speedScale: number;
  private readonly transform = new THREE.Object3D();
  private readonly segment = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private opened: Pull = { elapsed: 0, from: 0, to: 0, duration: 0, open: false };
  private simulate = true;
  private quality: SceneQuality = 'high';
  private u = 0;
  private lastProgress = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, side: -1 | 1) {
    this.side = side;
    this.timeOffset = side < 0 ? 0 : 0.11;
    this.speedScale = side < 0 ? 1 : 0.985;
    this.group.name = side < 0 ? 'stage-curtain-cloth-left' : 'stage-curtain-cloth-right';
    scene.add(this.group);

    const geometry = new THREE.PlaneGeometry(CLOSED_WIDTH, HEIGHT, COLS - 1, ROWS - 1);
    const src = geometry.attributes.position as THREE.BufferAttribute;
    const closedDepth = curtainDepth(side, 0);
    for (let i = 0; i < src.count; i++) {
      src.setXYZ(i, src.getX(i) + side * (CLOSED_WIDTH + CLOSED_GAP) / 2, TOP_Y + src.getY(i) - HEIGHT / 2, closedDepth);
    }
    this.positions = Float32Array.from(src.array as ArrayLike<number>);
    this.base = Float32Array.from(src.array as ArrayLike<number>);

    const fabric = velvetTexture();
    const material = new THREE.MeshPhysicalMaterial({
      color: '#520b12', emissive: '#260407', emissiveIntensity: 0.08, roughness: 0.94, metalness: 0,
      sheen: 1, sheenColor: '#9b202d', sheenRoughness: 0.78, bumpMap: fabric, bumpScale: 0.018,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.lowUniforms.uSide.value = side;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.lowUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uLow;\nuniform float uOpen;\nuniform float uSide;\nuniform float uDetail;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float microPhase = uv.x * 69.115038 + uv.y * 1.7 + uSide;
          objectNormal.x -= cos(microPhase) * 0.16 * uDetail;
          objectNormal = normalize(objectNormal);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (uLow > 0.5) {
            float edge = uSide < 0.0 ? uv.x : 1.0 - uv.x;
            float local = clamp(uOpen - (1.0 - edge) * 0.1 - (1.0 - uv.y) * 0.12, 0.0, 1.0);
            float width = mix(${CLOSED_WIDTH.toFixed(2)}, ${GATHERED_WIDTH.toFixed(2)}, local);
            transformed.x = uSide * (${WIDTH.toFixed(1)} + uOpen * ${(OPEN_DISTANCE - WIDTH).toFixed(1)} + ${(CLOSED_GAP / 2).toFixed(3)} + edge * width);
            float energy = sin(uOpen * 3.14159265);
            float travelling = sin(uOpen * 9.42477796 - uv.y * 3.4 + edge * 5.1 + uSide);
            transformed.x += sin(travelling + uv.y * 1.7) * energy * 0.09 * (0.3 + 0.7 * uv.y);
            transformed.y += energy * (sin(travelling - edge * 2.0) * 0.065 * (1.0 - uv.y)
              - sin(travelling + 1.4) * 0.028 * edge);
            transformed.z = uSide * ${LAYER_OFFSET.toFixed(2)} - ${OPEN_RECESSION.toFixed(2)} * uOpen;
            transformed.z += sin(edge * 21.9911 + transformed.y * 0.55)
              * (0.11 + (1.0 - local) * 0.1) * (0.42 + 0.58 * uv.y);
            transformed.z += energy * (sin(uv.y * 4.8 + edge * 8.0 - uOpen * 10.0 + uSide)
              * 0.24 * (1.0 - uv.y * 0.35) + cos(edge * 17.0 - uOpen * 7.0) * 0.1 * uv.y);
          }
          transformed.z += sin(microPhase) * 0.010 * uDetail * (0.72 + 0.28 * uv.y);
          transformed.x += sin(uv.y * 3.1 + uv.x * 18.0) * 0.003 * uDetail * (1.0 - uv.y);`);
    };
    material.customProgramCacheKey = () => 'heavy-theatre-curtain-v8-microfolds-weighted-hem';
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = this.group.name + '-mesh';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    const backGeometry = geometry.clone();
    const backMaterial = new THREE.MeshPhysicalMaterial({
      color: '#42090f', emissive: '#1d0305', emissiveIntensity: 0.08, roughness: 0.96,
      sheen: 0.8, sheenColor: '#7d1724', sheenRoughness: 0.86, side: THREE.BackSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    backMaterial.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.lowUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSide;\nuniform float uDetail;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float backMicroPhase = uv.x * 69.115038 + uv.y * 1.7 + uSide;
          objectNormal.x -= cos(backMicroPhase) * 0.16 * uDetail;
          objectNormal = normalize(objectNormal);`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          transformed.z += sin(backMicroPhase) * 0.010 * uDetail * (0.72 + 0.28 * uv.y);`);
    };
    this.backMesh = new THREE.Mesh(backGeometry, backMaterial);
    this.backMesh.name = this.group.name + '-back';
    this.backMesh.position.z = -CLOTH_THICKNESS;
    this.backMesh.receiveShadow = true;
    this.backMesh.frustumCulled = false;
    this.group.add(this.backMesh);

    const ringMaterial = new THREE.MeshStandardMaterial({ color: '#6d5134', roughness: 0.42, metalness: 0.72 });
    this.ringsMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(0.07, 0.012, 6, 14), ringMaterial, RINGS);
    this.ringsMesh.name = this.group.name + '-rings';
    this.ringsMesh.frustumCulled = false;
    this.group.add(this.ringsMesh);

    const hemMaterial = new THREE.MeshStandardMaterial({ color: '#3d070c', roughness: 0.98 });
    const hemCount = COLS - 1 + (ROWS - 1) * 2;
    this.hemsMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.026, 0.026, 1, 6), hemMaterial, hemCount);
    this.hemsMesh.name = this.group.name + '-hems';
    this.hemsMesh.frustumCulled = false;
    this.group.add(this.hemsMesh);

    const fringeMaterial = new THREE.MeshStandardMaterial({ color: '#4b090f', roughness: 0.98 });
    this.fringeMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.007, 0.015, 0.12, 5),
      fringeMaterial,
      FRINGE_COUNT,
    );
    this.fringeMesh.name = this.group.name + '-fringe';
    this.fringeMesh.frustumCulled = false;
    this.group.add(this.fringeMesh);

    this.rail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, WIDTH + OPEN_DISTANCE + 0.35, 10),
      new THREE.MeshStandardMaterial({ color: '#3c3026', roughness: 0.48, metalness: 0.65 }),
    );
    this.rail.name = this.group.name + '-rail';
    this.rail.rotation.z = Math.PI / 2;
    this.rail.position.set(side * OPEN_DISTANCE / 2, TOP_Y + 0.13, Z - 0.045);
    this.group.add(this.rail);

    this.buildParticles();
    this.buildRings();
    this.applyTop();
    this.updateHardware();
    this.flush();
  }

  private buildParticles(): void {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        const materialX = x / (COLS - 1);
        const vertical = y / (ROWS - 1);
        const px = this.positions[i * 3];
        const py = this.positions[i * 3 + 1];
        const closedDepth = curtainDepth(this.side, 0);
        const phase = this.side < 0 ? 0 : 0.65;
        const fold = Math.sin(materialX * Math.PI * 8 + phase) * 0.19
          + Math.sin(materialX * Math.PI * 3.2) * 0.045
          + Math.sin(materialX * Math.PI * 22 + phase * 1.3) * 0.018 * (1 - vertical * 0.35)
          + Math.sin(materialX * Math.PI * 46 + vertical * 1.8) * 0.006
          + Math.sin(materialX * Math.PI * 10 + phase) * 0.025 * Math.pow(1 - vertical, 5);
        this.positions[i * 3 + 2] = closedDepth + fold;
        this.particles.push({ x: px, y: py, z: closedDepth + fold, px, py, pz: closedDepth + fold, pinned: y === 0 });
      }
    }
  }

  private buildRings(): void {
    const spacing = CLOSED_RING_SPACING;
    const depth = curtainDepth(this.side, 0);
    for (let i = 0; i < RINGS; i++) {
      this.rings.push({ x: this.side * (WIDTH - i * spacing), y: TOP_Y, z: depth,
        vx: 0, vy: 0, vz: 0, phase: i * 0.58 + (this.side < 0 ? 0 : 1.7) });
    }
  }

  setOpen(open: boolean, duration: number): void {
    this.opened = { elapsed: 0, from: this.u, to: open ? 1 : 0, duration: Math.max(0, duration), open };
    if (!duration) { this.u = this.opened.to; this.settleRings(); this.applyTop(); this.updateHardware(); this.flush(); }
  }

  setQuality(quality: SceneQuality): void {
    this.quality = quality;
    this.simulate = quality !== 'low';
    this.lowUniforms.uLow.value = this.simulate ? 0 : 1;
    this.lowUniforms.uOpen.value = this.u;
    this.lowUniforms.uDetail.value = quality === 'high' ? 1 : quality === 'medium' ? 0.65 : 0;
    this.mesh.receiveShadow = quality !== 'low';
    this.backMesh.visible = quality !== 'low';
    this.hemsMesh.visible = quality !== 'low';
    this.fringeMesh.visible = quality !== 'low';
  }

  tick(dt: number): void {
    if (this.disposed) return;
    if (this.opened.elapsed < this.opened.duration) {
      this.opened.elapsed = Math.min(this.opened.duration, this.opened.elapsed + dt * 1000);
      const localMs = Math.max(0, (this.opened.elapsed - this.timeOffset * 1000) * this.speedScale);
      const raw = pullAt(localMs, this.opened.duration);
      const from = this.opened.from;
      const mix = this.opened.open ? raw : 1 - smootherStep(this.opened.elapsed / this.opened.duration);
      this.u = THREE.MathUtils.clamp(from + (this.opened.to - from) * mix, 0, 1);
    } else {
      this.u = this.opened.to;
    }
    this.lastProgress = this.u;
    this.updateRingMotion(dt);
    this.applyTop();
    if (!this.simulate) {
      this.lowUniforms.uOpen.value = this.u;
      this.updateHardware();
      return;
    }
    this.verlet(dt);
    this.flush();
    this.updateHardware();
  }

  private settleRings(): void {
    this.rings[0].x = this.side * THREE.MathUtils.lerp(WIDTH, OPEN_DISTANCE, this.u);
    this.rings[0].y = TOP_Y; this.rings[0].z = curtainDepth(this.side, this.u);
    for (let i = 0; i < RINGS; i++) {
      const ring = this.rings[i];
      if (i > 0) {
        const spacing = THREE.MathUtils.lerp(CLOSED_RING_SPACING, MIN_RING_SPACING, smootherStep(this.u));
        ring.x = this.rings[i - 1].x - this.side * spacing;
        ring.y = TOP_Y; ring.z = curtainDepth(this.side, this.u);
      }
      ring.vx = 0; ring.vy = 0; ring.vz = 0;
    }
  }

  private updateRingMotion(dt: number): void {
    if (this.u === this.opened.to) {
      this.settleRings();
      return;
    }
    const step = Math.min(0.033, Math.max(0.001, dt));
    const duration = this.opened.duration;
    const t = duration > 0 ? THREE.MathUtils.clamp(this.opened.elapsed / duration, 0, 1) : this.opened.to;
    const direction = this.opened.open ? 1 : -1;
    const energy = Math.sin(t * Math.PI) * direction;
    const spacing = THREE.MathUtils.lerp(CLOSED_RING_SPACING, MIN_RING_SPACING, smootherStep(this.u));
    const depth = curtainDepth(this.side, this.u);
    for (let i = 0; i < RINGS; i++) {
      const ring = this.rings[i];
      const targetX = i === 0
        ? this.side * THREE.MathUtils.lerp(WIDTH, OPEN_DISTANCE, this.u)
        : this.rings[i - 1].x - this.side * spacing;
      const stiffness = i === 0 ? 150 : 74 - i * 2.2;
      ring.vx += (targetX - ring.x) * stiffness * step;
      ring.vx *= Math.exp(-(i === 0 ? 13 : 8.5) * step);
      ring.x += ring.vx * step;
      if (i === 0) {
        if (this.u === this.opened.to) { ring.x = targetX; ring.vx = 0; }
        else ring.x = this.side < 0
          ? THREE.MathUtils.clamp(ring.x, -OPEN_DISTANCE - 0.22, -CLOSED_GAP / 2)
          : THREE.MathUtils.clamp(ring.x, CLOSED_GAP / 2, OPEN_DISTANCE + 0.22);
      } else {
        const near = this.rings[i - 1].x - this.side * spacing;
        const far = this.rings[i - 1].x - this.side * MIN_RING_SPACING;
        ring.x = THREE.MathUtils.clamp(ring.x, Math.min(near, far), Math.max(near, far));
      }
      const follow = 1 - i / (RINGS - 1);
      const targetY = TOP_Y + energy * Math.sin(t * Math.PI * 3 - ring.phase) * (0.025 + follow * 0.055);
      const targetZ = depth + energy * (this.side * follow * 0.075
        + Math.sin(t * Math.PI * 4 - ring.phase) * (0.028 + follow * 0.055));
      ring.vy += (targetY - ring.y) * 95 * step; ring.vy *= Math.exp(-10 * step); ring.y += ring.vy * step;
      ring.vz += (targetZ - ring.z) * 82 * step; ring.vz *= Math.exp(-9 * step); ring.z += ring.vz * step;
    }
  }

  private applyTop(): void {
    for (let x = 0; x < COLS; x++) {
      const coordinate = x / (COLS - 1) * (RINGS - 1);
      const ringIndex = Math.min(RINGS - 1, Math.floor(coordinate));
      const nextIndex = Math.min(RINGS - 1, ringIndex + 1);
      const local = coordinate - ringIndex;
      const px = THREE.MathUtils.lerp(this.rings[ringIndex].x, this.rings[nextIndex].x, local);
      const py = THREE.MathUtils.lerp(this.rings[ringIndex].y, this.rings[nextIndex].y, local);
      const pz = THREE.MathUtils.lerp(this.rings[ringIndex].z, this.rings[nextIndex].z, local);
      const i = x * 3;
      const p = this.particles[x];
      this.positions[i] = px;
      this.positions[i + 1] = py;
      this.positions[i + 2] = pz;
      p.x = px; p.y = py; p.z = pz; p.px = px; p.py = py; p.pz = pz; p.pinned = true;
    }
  }

  private verlet(dt: number): void {
    const step = Math.min(0.033, Math.max(0.001, dt));
    const frameScale = step * 60;
    const gravity = -9.8 * step * step;
    const damping = this.opened.elapsed < this.opened.duration ? 0.965 : 0.982;
    const duration = this.opened.duration;
    const t = duration > 0 ? THREE.MathUtils.clamp(this.opened.elapsed / duration, 0, 1) : this.opened.to;
    const tug = Math.sin(t * Math.PI) * (this.opened.open ? 1 : -1);
    for (let index = COLS; index < this.particles.length; index++) {
      const p = this.particles[index];
      const x = index % COLS, y = Math.floor(index / COLS);
      const vx = (p.x - p.px) * damping;
      const vy = (p.y - p.py) * damping;
      const vz = (p.z - p.pz) * damping;
      p.px = p.x; p.py = p.y; p.pz = p.z;
      const vertical = y / (ROWS - 1);
      const falloff = Math.pow(1 - vertical, 0.7);
      const wave = Math.sin(this.opened.elapsed * 0.008 - y * 0.58 + x * 0.24 + (this.side < 0 ? 0 : 1.9));
      p.x += vx + this.side * tug * wave * 0.0013 * falloff * frameScale;
      p.y += vy + gravity * (1 + falloff * 0.45) + tug * Math.cos(wave * 1.3) * 0.0007 * falloff * frameScale;
      p.z += vz + tug * wave * 0.0032 * falloff * frameScale;
      p.z = THREE.MathUtils.clamp(p.z, curtainDepth(this.side, this.u) - 0.72, curtainDepth(this.side, this.u) + 0.72);
      p.y = Math.max(0.075, p.y);
    }

    const topWidth = Math.abs(this.rings[RINGS - 1].x - this.rings[0].x);
    const compression = THREE.MathUtils.clamp(topWidth / CLOSED_WIDTH, 0.2, 1);
    const horizontal = Math.max(0.025, CLOSED_WIDTH / (COLS - 1) * compression);
    const vertical = HEIGHT / (ROWS - 1);
    const iterations = this.quality === 'high' ? 7 : 5;
    const elasticity = Math.abs(tug);
    const bendStiffness = THREE.MathUtils.lerp(0.42, 0.2, elasticity);
    const shearStiffness = THREE.MathUtils.lerp(0.72, 0.52, elasticity);
    for (let iteration = 0; iteration < iterations; iteration++) {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          const i = y * COLS + x;
          if (x < COLS - 1) this.constrain(i, i + 1, horizontal);
          if (y < ROWS - 1) this.constrain(i, i + COLS, vertical);
          if (x < COLS - 2) this.constrain(i, i + 2, horizontal * 2, bendStiffness);
          if (y < ROWS - 2) this.constrain(i, i + COLS * 2, vertical * 2, bendStiffness * 0.76);
          if (x < COLS - 1 && y < ROWS - 1) this.constrain(i, i + COLS + 1, Math.hypot(horizontal, vertical), shearStiffness);
          if (x > 0 && y < ROWS - 1) this.constrain(i, i + COLS - 1, Math.hypot(horizontal, vertical), shearStiffness);
        }
      }
    }
    this.separateLayers();
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const offset = i * 3;
      this.positions[offset] = p.x;
      this.positions[offset + 1] = p.y;
      this.positions[offset + 2] = p.z;
    }
  }

  private constrain(a: number, b: number, rest: number, stiffness = 1): void {
    const pa = this.particles[a], pb = this.particles[b];
    const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z;
    const distance = Math.hypot(dx, dy, dz) || 0.0001;
    const correction = (distance - rest) / distance * stiffness;
    const wa = pa.pinned ? 0 : 1, wb = pb.pinned ? 0 : 1;
    const total = wa + wb || 1;
    if (wa) {
      pa.x += dx * correction * wa / total; pa.y += dy * correction * wa / total; pa.z += dz * correction * wa / total;
    }
    if (wb) {
      pb.x -= dx * correction * wb / total; pb.y -= dy * correction * wb / total; pb.z -= dz * correction * wb / total;
    }
  }

  private separateLayers(): void {
    const cellSize = 0.085;
    const minimum = 0.058;
    const cells = new Map<string, number[]>();
    for (let i = COLS; i < this.particles.length; i++) {
      const p = this.particles[i];
      const cx = Math.floor(p.x / cellSize), cy = Math.floor(p.y / cellSize), cz = Math.floor(p.z / cellSize);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (let oz = -1; oz <= 1; oz++) {
        const neighbours = cells.get(`${cx + ox},${cy + oy},${cz + oz}`);
        if (!neighbours) continue;
        for (const j of neighbours) {
          const other = this.particles[j];
          const dx = p.x - other.x, dy = p.y - other.y, dz = p.z - other.z;
          const distanceSq = dx * dx + dy * dy + dz * dz;
          if (distanceSq >= minimum * minimum || distanceSq < 0.0000001) continue;
          const distance = Math.sqrt(distanceSq);
          const correction = (minimum - distance) / distance * 0.5;
          p.x += dx * correction; p.y += dy * correction; p.z += dz * correction;
          other.x -= dx * correction; other.y -= dy * correction; other.z -= dz * correction;
        }
      }
      const key = `${cx},${cy},${cz}`;
      const bucket = cells.get(key);
      if (bucket) bucket.push(i); else cells.set(key, [i]);
    }
  }

  private updateHardware(): void {
    for (let i = 0; i < RINGS; i++) {
      this.transform.position.set(this.rings[i].x, this.rings[i].y + 0.025, this.rings[i].z);
      this.transform.rotation.set(0, 0, 0);
      this.transform.scale.set(1, 1, 1);
      this.transform.updateMatrix();
      this.ringsMesh.setMatrixAt(i, this.transform.matrix);
    }
    this.ringsMesh.instanceMatrix.needsUpdate = true;

    let instance = 0;
    const setHem = (a: number, b: number): void => {
      const pa = this.particles[a], pb = this.particles[b];
      this.segment.set(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
      const length = this.segment.length();
      this.transform.position.set((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2 - CLOTH_THICKNESS / 2);
      this.transform.quaternion.setFromUnitVectors(this.up, this.segment.normalize());
      this.transform.scale.set(1, length, 1);
      this.transform.updateMatrix();
      this.hemsMesh.setMatrixAt(instance++, this.transform.matrix);
    };
    const bottom = (ROWS - 1) * COLS;
    for (let x = 0; x < COLS - 1; x++) setHem(bottom + x, bottom + x + 1);
    for (let y = 0; y < ROWS - 1; y++) {
      setHem(y * COLS, (y + 1) * COLS);
      setHem(y * COLS + COLS - 1, (y + 1) * COLS + COLS - 1);
    }
    this.hemsMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < FRINGE_COUNT; i++) {
      const p = this.particles[bottom + i * 2];
      const sway = THREE.MathUtils.clamp((p.x - p.px) * 4, -0.08, 0.08);
      this.transform.position.set(p.x, p.y - 0.058, p.z - CLOTH_THICKNESS * 0.5);
      this.transform.rotation.set(sway, 0, sway * 1.7);
      this.transform.scale.set(1, 0.86 + (i % 3) * 0.08, 1);
      this.transform.updateMatrix();
      this.fringeMesh.setMatrixAt(i, this.transform.matrix);
    }
    this.fringeMesh.instanceMatrix.needsUpdate = true;
  }

  private flush(): void {
    for (const geometry of [this.mesh.geometry, this.backMesh.geometry]) {
      const position = geometry.attributes.position as THREE.BufferAttribute;
      position.array.set(this.positions);
      position.needsUpdate = true;
      geometry.computeVertexNormals();
    }
  }

  setThemeOpacity(opacity: number): void {
    this.group.visible = opacity > 0.002;
    this.group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!(material instanceof THREE.MeshPhysicalMaterial)) continue;
        material.transparent = opacity < 0.999;
        material.opacity = opacity;
        material.depthWrite = opacity >= 0.999;
      }
    });
  }

  snapshot(): { progress: number; u: number; simulate: boolean; leaderX: number; leaderZ: number; tailX: number; ringSpeed: number; foldDepth: number; bottomSway: number; fringeCount: number; microDetail: number } {
    let ringSpeed = 0, minZ = Infinity, maxZ = -Infinity, bottomSway = 0;
    for (const ring of this.rings) ringSpeed = Math.max(ringSpeed, Math.hypot(ring.vx, ring.vy, ring.vz));
    const middle = Math.floor(ROWS / 2) * COLS;
    const bottom = (ROWS - 1) * COLS;
    for (let x = 0; x < COLS; x++) {
      const z = this.positions[(middle + x) * 3 + 2];
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); bottomSway += this.positions[(bottom + x) * 3 + 2];
    }
    return { progress: this.lastProgress, u: this.u, simulate: this.simulate, leaderX: this.rings[0].x,
      leaderZ: this.rings[0].z, tailX: this.rings[RINGS - 1].x, ringSpeed, foldDepth: maxZ - minZ, bottomSway: bottomSway / COLS,
      fringeCount: this.fringeMesh.count, microDetail: this.lowUniforms.uDetail.value };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    this.group.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material instanceof THREE.MeshPhysicalMaterial) material.bumpMap?.dispose();
        material.dispose();
      }
    });
  }
}
