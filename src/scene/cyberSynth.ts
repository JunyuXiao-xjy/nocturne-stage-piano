import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EventBus } from '../core/events';
import type { KeyMap } from '../views/keyAnimator';
import type { SustainPedal } from './pedal';

export const SYNTH_LAYOUT = {
  centerX: 0.2672565,
  width: 3.145847,
  frontZ: 0.802643,
  rearZ: 0.408619,
  topY: 1.843099,
} as const;

export type CyberSynth = {
  root: THREE.Group;
  keys: THREE.Mesh[];
  keyMidis: Map<THREE.Object3D, number>;
  keyMap: KeyMap;
  pedal: SustainPedal;
  setOpacity(opacity: number): void;
  setVisible(visible: boolean): void;
  update(dt: number, reducedMotion: boolean): void;
  snapshot(): {
    whiteKeys: number;
    blackKeys: number;
    independentKeys: number;
    neonMaterials: number;
    decorations: string[];
    recordAngle: number;
    opacity: number;
  };
  dispose(): void;
};

type Resources = {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: Set<THREE.Texture>;
  meshes: THREE.Mesh[];
};

function resource(root: THREE.Group): Resources {
  const result: Resources = { geometries: new Set(), materials: new Set(), textures: new Set(), meshes: [] };
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    result.geometries.add(object.geometry);
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      result.materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) result.textures.add(value);
    }
    result.meshes.push(object);
  });
  return result;
}

function waveformTexture(): THREE.DataTexture {
  const width = 256, height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let x = 0; x < width; x++) {
    const envelope = Math.sin(x / (width - 1) * Math.PI);
    const amplitude = (0.18 + 0.82 * Math.abs(Math.sin(x * 0.17) * Math.cos(x * 0.043))) * envelope;
    for (let y = 0; y < height; y++) {
      const line = Math.abs(y - height / 2) < amplitude * height * 0.44;
      const grid = x % 32 === 0 || y % 16 === 0;
      const i = (y * width + x) * 4;
      data[i] = line ? 83 : grid ? 12 : 4;
      data[i + 1] = line ? 235 : grid ? 35 : 17;
      data[i + 2] = line ? 255 : grid ? 48 : 25;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createCyberSynth(map: KeyMap, bus: EventBus): CyberSynth {
  const root = new THREE.Group();
  root.name = 'cyberpunk-synthesizer';
  const keyboard = new THREE.Group();
  keyboard.name = 'synth-keyboard';
  root.add(keyboard);

  const shell = new THREE.MeshPhysicalMaterial({ color: '#171c29', metalness: 0.9, roughness: 0.25,
    clearcoat: 0.8, clearcoatRoughness: 0.18 });
  const edge = new THREE.MeshStandardMaterial({ color: '#343d51', metalness: 0.95, roughness: 0.22 });
  const black = new THREE.MeshStandardMaterial({ color: '#090b14', metalness: 0.5, roughness: 0.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#05060a', roughness: 0.88 });
  const cyan = new THREE.MeshStandardMaterial({ color: '#49ddff', emissive: '#22cfff', emissiveIntensity: 2.4, roughness: 0.3 });
  const magenta = new THREE.MeshStandardMaterial({ color: '#ff58cf', emissive: '#fa2cbb', emissiveIntensity: 2.1, roughness: 0.3 });
  const screen = new THREE.MeshBasicMaterial({ map: waveformTexture(), toneMapped: false });

  const add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material,
    position: [number, number, number], parent: THREE.Object3D = root): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (name: string, size: [number, number, number], material: THREE.Material,
    position: [number, number, number], radius = 0.012, parent: THREE.Object3D = root): THREE.Mesh =>
    add(name, new RoundedBoxGeometry(...size, 2, radius), material, position, parent);

  box('synth-chassis', [3.5, 0.16, 0.82], shell, [SYNTH_LAYOUT.centerX, 1.72, 0.36], 0.035);
  box('synth-front-lip', [3.5, 0.1, 0.07], edge, [SYNTH_LAYOUT.centerX, 1.75, 0.785], 0.014);
  box('synth-panel-support', [3.34, 0.07, 0.29], edge, [SYNTH_LAYOUT.centerX, 1.82, 0.19], 0.01);
  box('synth-control-panel', [3.34, 0.035, 0.29], black, [SYNTH_LAYOUT.centerX, 1.855, 0.19], 0.01);
  box('synth-neon-cyan-rail', [3.38, 0.018, 0.018], cyan, [SYNTH_LAYOUT.centerX, 1.84, 0.385], 0.005);
  box('synth-neon-magenta-rail', [3.38, 0.018, 0.018], magenta, [SYNTH_LAYOUT.centerX, 1.755, 0.825], 0.005);
  for (const side of [-1, 1]) {
    box(`synth-cheek-${side}`, [0.16, 0.22, 0.84], edge,
      [SYNTH_LAYOUT.centerX + side * 1.72, 1.79, 0.36], 0.035);
    box(`synth-side-neon-${side}`, [0.018, 0.024, 0.62], side < 0 ? cyan : magenta,
      [SYNTH_LAYOUT.centerX + side * 1.805, 1.82, 0.36], 0.005);
    for (const z of [0.04, 0.7]) {
      box(`synth-leg-${side}-${z}`, [0.1, 1.67, 0.1], edge,
        [SYNTH_LAYOUT.centerX + side * 1.45, 0.865, z], 0.018);
      box(`synth-foot-${side}-${z}`, [0.2, 0.045, 0.18], rubber,
        [SYNTH_LAYOUT.centerX + side * 1.45, 0.025, z], 0.012);
    }
  }
  box('synth-display', [0.92, 0.012, 0.17], screen, [-0.38, 1.879, 0.18], 0.006);
  for (let i = 0; i < 8; i++) {
    const knob = add(`synth-knob-${i}`, new THREE.CylinderGeometry(0.027, 0.031, 0.038, 16), edge,
      [0.43 + (i % 4) * 0.16, 1.891, 0.135 + Math.floor(i / 4) * 0.1]);
    knob.rotation.x = 0;
    box(`synth-knob-indicator-${i}`, [0.006, 0.005, 0.018], i % 3 === 0 ? magenta : cyan,
      [0.43 + (i % 4) * 0.16, 1.912, 0.125 + Math.floor(i / 4) * 0.1], 0.002);
  }
  for (let i = 0; i < 12; i++) {
    box(`synth-pad-${i}`, [0.075, 0.018, 0.06], i % 4 === 0 ? magenta : i % 4 === 2 ? cyan : edge,
      [-1.25 + i * 0.095, 1.885, 0.185], 0.007);
  }

  const whiteMaterial = new THREE.MeshStandardMaterial({ color: '#c8e8ee', metalness: 0.36, roughness: 0.24,
    emissive: '#173d4b', emissiveIntensity: 0.42 });
  const blackKeyMaterial = new THREE.MeshStandardMaterial({ color: '#11101d', metalness: 0.62, roughness: 0.22,
    emissive: '#65164e', emissiveIntensity: 0.7 });
  const whiteWidth = SYNTH_LAYOUT.width / 52;
  const keyLength = SYNTH_LAYOUT.frontZ - SYNTH_LAYOUT.rearZ;
  const left = SYNTH_LAYOUT.centerX - SYNTH_LAYOUT.width / 2;
  const keys: THREE.Mesh[] = [];
  const keyMidis = new Map<THREE.Object3D, number>();
  let whiteIndex = 0;
  for (const spec of map.keys) {
    const isWhite = spec.type === 'white';
    const topY = isWhite ? SYNTH_LAYOUT.topY : SYNTH_LAYOUT.topY + 0.075;
    const length = isWhite ? keyLength : 0.25;
    const width = isWhite ? whiteWidth - 0.003 : whiteWidth * 0.58;
    const x = isWhite ? left + (whiteIndex + 0.5) * whiteWidth : left + whiteIndex * whiteWidth;
    const geometry = new THREE.BoxGeometry(width, isWhite ? 0.055 : 0.07, length);
    geometry.translate(0, isWhite ? -0.0275 : -0.035, length / 2);
    const mesh = add(spec.node, geometry, isWhite ? whiteMaterial : blackKeyMaterial,
      [x, topY, SYNTH_LAYOUT.rearZ], keyboard);
    mesh.castShadow = false;
    mesh.userData.midi = spec.midi;
    mesh.userData.whiteKey = isWhite;
    keys.push(mesh);
    keyMidis.set(mesh, spec.midi);
    if (isWhite) whiteIndex++;
  }
  const keyMap: KeyMap = { ...map, keys: map.keys.map(spec => ({ ...spec, maxDeg: 2 })) };

  const sustain = box('synth-sustain-control', [0.22, 0.025, 0.11], magenta, [1.52, 1.895, 0.19], 0.012);
  let pedalPressed = false;
  let pedalAngle = 0;
  const off = bus.on('sustain', down => { pedalPressed = down; });
  const restPedalY = sustain.position.y;
  const pedal: SustainPedal = {
    update(dt, reducedMotion) {
      const target = pedalPressed ? 1 : 0;
      pedalAngle = reducedMotion ? target : target + (pedalAngle - target) * Math.exp(-18 * dt);
      sustain.position.y = restPedalY - pedalAngle * 0.012;
      sustain.rotation.x = pedalAngle * 0.08;
    },
    frontPosition(target) { return target.copy(sustain.position); },
    interactionPosition(target) { return target.copy(sustain.position).add(new THREE.Vector3(0, 0.02, 0)); },
    labelPosition(target) { return target.copy(sustain.position).add(new THREE.Vector3(0, 0.15, 0)); },
    hitTest(raycaster, intersections = []) {
      intersections.length = 0;
      raycaster.intersectObject(root, true, intersections);
      let nearest: THREE.Intersection | undefined;
      for (const hit of intersections) {
        let object: THREE.Object3D | null = hit.object;
        let visible = true;
        while (object) { if (!object.visible) { visible = false; break; } object = object.parent; }
        if (visible) { nearest = hit; break; }
      }
      intersections.length = 0;
      return nearest?.object === sustain;
    },
    snapshot() {
      return { ready: true as const, pressed: pedalPressed, angleDeg: pedalAngle * 6.5,
        pivot: sustain.position.toArray() as [number, number, number], damperLinked: false as const,
        glowIntensity: pedalAngle * 0.48, frontY: sustain.position.y, frontDropCm: pedalAngle * 1.2,
        pivotY: sustain.position.y, yDrop: pedalAngle * 0.012 };
    },
    dispose() { off(); },
  };

  const turntable = new THREE.Group();
  turntable.name = 'dj-turntable';
  turntable.position.set(-1.72, 1.98, -0.55);
  root.add(turntable);
  box('turntable-deck', [1.04, 0.1, 0.72], shell, [0, 0, 0], 0.025, turntable);
  box('turntable-platter', [0.55, 0.025, 0.55], edge, [-0.12, 0.064, 0], 0.012, turntable);
  const record = add('turntable-record', new THREE.CylinderGeometry(0.25, 0.25, 0.012, 48), black,
    [-0.12, 0.085, 0], turntable);
  add('turntable-label', new THREE.CylinderGeometry(0.075, 0.075, 0.014, 24), magenta, [-0.12, 0.094, 0], turntable);
  box('turntable-tonearm', [0.035, 0.025, 0.42], edge, [0.36, 0.09, -0.03], 0.008, turntable).rotation.y = -0.28;
  box('turntable-neon', [0.82, 0.012, 0.012], cyan, [0, 0.02, 0.365], 0.004, turntable);

  const cdj = new THREE.Group();
  cdj.name = 'dj-cdj';
  cdj.position.set(1.72, 1.98, -0.55);
  root.add(cdj);
  box('cdj-body', [0.86, 0.12, 0.72], shell, [0, 0, 0], 0.025, cdj);
  box('cdj-display', [0.57, 0.012, 0.26], screen, [-0.04, 0.069, -0.1], 0.008, cdj);
  add('cdj-jog-wheel', new THREE.CylinderGeometry(0.17, 0.17, 0.025, 40), edge, [0.06, 0.079, 0.21], cdj);
  add('cdj-jog-ring', new THREE.TorusGeometry(0.145, 0.008, 6, 40), cyan, [0.06, 0.095, 0.21], cdj).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) box(`cdj-button-${i}`, [0.07, 0.016, 0.045], i === 0 ? magenta : cyan,
    [-0.32 + i * 0.1, 0.073, 0.22], 0.005, cdj);
  for (const x of [-1.72, 1.72]) {
    box(`dj-stand-${x}`, [1.18, 0.08, 0.84], edge, [x, 1.9, -0.55], 0.02);
    for (const side of [-1, 1]) box(`dj-stand-leg-${x}-${side}`, [0.07, 1.86, 0.07], edge,
      [x + side * 0.48, 0.95, -0.55], 0.012);
  }

  root.traverse(object => { object.userData.cyberInstrument = true; });
  const resources = resource(root);
  let opacity = 0;
  let elapsed = 0;
  const setOpacity = (value: number): void => {
    opacity = THREE.MathUtils.clamp(value, 0, 1);
    root.visible = opacity > 0;
    const transitioning = opacity > 0 && opacity < 1;
    root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        material.opacity = opacity;
        if (material.transparent !== transitioning || material.depthWrite === transitioning) {
          material.transparent = transitioning;
          material.depthWrite = !transitioning;
          material.needsUpdate = true;
        }
      }
    });
    for (const mesh of resources.meshes) mesh.renderOrder = opacity < 1 ? 1 : 0;
  };
  setOpacity(0);
  return {
    root, keys, keyMidis, keyMap, pedal, setOpacity,
    setVisible(visible) { root.visible = visible && opacity > 0; },
    update(dt, reducedMotion) {
      elapsed += dt;
      if (!reducedMotion) record.rotation.y += dt * 1.8;
      pedal.update(dt, reducedMotion);
      cyan.emissiveIntensity = 2.2 + (reducedMotion ? 0 : Math.sin(elapsed * 1.8) * 0.25);
      magenta.emissiveIntensity = 2 + (reducedMotion ? 0 : Math.sin(elapsed * 1.8 + 1.2) * 0.22);
    },
    snapshot() {
      return { whiteKeys: keys.filter(mesh => mesh.userData.whiteKey).length, blackKeys: keys.length - 52,
        independentKeys: new Set(keys).size, neonMaterials: 2,
        decorations: ['dj-turntable', 'dj-cdj'], recordAngle: record.rotation.y, opacity };
    },
    dispose() {
      pedal.dispose();
      root.removeFromParent();
      root.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        if (!Array.isArray(object.material)) object.material.dispose();
        else for (const material of object.material) material.dispose();
      });
      for (const geometry of resources.geometries) geometry.dispose();
      for (const texture of resources.textures) texture.dispose();
    },
  };
}
