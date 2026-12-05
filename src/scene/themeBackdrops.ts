import * as THREE from 'three';
import type { SceneThemeState } from './themes';

export type CyberNeonColumn = { x: number; z: number; height: number; radius: number; color: string };

export const CYBER_NEON_COLUMNS: CyberNeonColumn[] = Array.from({ length: 6 }, (_, index) => {
  const i = index * 2;
  const width = 1.8 + (i * 7 % 5) * 0.7;
  const height = 4 + (i * 13 % 9);
  return {
    x: -18 + i * 3.6 + width * 0.35,
    z: -13.65 - (i % 3) * 0.5,
    height,
    radius: 0.16 + index * 0.018,
    color: i % 4 === 0 ? '#38dcff' : '#f04fd0',
  };
});

export type ThemeBackdrops = {
  update(state: SceneThemeState): void;
  tick(dt: number, motion: boolean): void;
  snapshot(): { sunset: number; cyberpunk: number; meshes: number; triangles: number; sunsetLayers: number; sunsetWindows: number; skybox: boolean; sunsetCloudProjection: 'analytic-gradient'; sunsetTime: number; neonShafts: number };
  dispose(): void;
};

export function createThemeBackdrops(scene: THREE.Scene): ThemeBackdrops {
  const sunset = new THREE.Group();
  sunset.name = 'theme-sunset-backdrop';
  const sunsetMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.BackSide, fog: false,
    uniforms: { opacity: { value: 0 }, time: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vDirection;
      void main() {
        vDirection = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vDirection;
      uniform float opacity;
      uniform float time;
      void main() {
        vec3 dir = normalize(vDirection);
        float h = dir.y;
        float breathing = sin(time * 0.018) * 0.5 + 0.5;
        vec3 lower = vec3(0.24, 0.105, 0.072);
        vec3 horizon = vec3(0.72, 0.32, 0.12);
        vec3 middle = vec3(0.20, 0.10, 0.13);
        vec3 zenith = vec3(0.012, 0.018, 0.055);
        vec3 color = mix(lower, horizon, smoothstep(-0.16, -0.015, h));
        color = mix(color, middle, smoothstep(-0.055, 0.17, h));
        color = mix(color, zenith, smoothstep(0.10, 0.54, h));
        float horizonGlow = exp(-abs(h + 0.015) * 8.5);
        color += vec3(0.075, 0.022, 0.004) * horizonGlow * (0.88 + breathing * 0.12);
        vec3 sunDir = normalize(vec3(-0.72, 0.115, -0.68));
        float sunDot = max(dot(dir, sunDir), 0.0);
        float disc = smoothstep(0.99965, 0.99992, sunDot);
        float glow = pow(sunDot, 34.0) * 0.52 + pow(sunDot, 190.0) * 0.88;
        color += vec3(1.65, 0.62, 0.16) * glow * (0.96 + breathing * 0.04);
        color = mix(color, vec3(2.25, 1.30, 0.52), disc * 0.96);
        gl_FragColor = vec4(color, opacity);
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(58, 48, 24), sunsetMaterial);
  sky.name = 'theme-sunset-skybox';
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  sunset.add(sky);

  scene.add(sunset);

  const cyberpunk = new THREE.Group();
  cyberpunk.name = 'theme-cyberpunk-backdrop';
  const buildingMaterials: THREE.MeshBasicMaterial[] = [];
  const neonMaterials: THREE.MeshBasicMaterial[] = [];
  const shaftMaterials = new Map<string, THREE.ShaderMaterial>();
  const buildingMaterial = new THREE.MeshBasicMaterial({ color: '#090d1b', transparent: true, opacity: 0, depthWrite: false });
  buildingMaterials.push(buildingMaterial);
  for (let i = 0; i < 11; i++) {
    const width = 1.8 + (i * 7 % 5) * 0.7;
    const height = 4 + (i * 13 % 9);
    const x = -18 + i * 3.6;
    const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, 1.2), buildingMaterial);
    building.position.set(x, height / 2, -14.3 - (i % 3) * 0.5);
    cyberpunk.add(building);
    if (i % 2 === 0) {
      const column = CYBER_NEON_COLUMNS[i / 2];
      const neon = new THREE.MeshBasicMaterial({ color: column.color, transparent: true, opacity: 0, depthWrite: false });
      neonMaterials.push(neon);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.055, height * 0.78, 0.06), neon);
      strip.position.set(column.x, height * 0.5, column.z);
      cyberpunk.add(strip);
      let shaftMaterial = shaftMaterials.get(column.color);
      if (!shaftMaterial) {
        shaftMaterial = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
          uniforms: { opacity: { value: 0 }, color: { value: new THREE.Color(column.color) } },
          vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
          fragmentShader: /* glsl */`
            varying vec2 vUv;
            uniform float opacity;
            uniform vec3 color;
            void main() {
              float horizontal = pow(max(0.0, 1.0 - abs(vUv.x - 0.5) * 2.0), 2.4);
              float vertical = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.58, 1.0, vUv.y));
              float core = pow(max(0.0, 1.0 - abs(vUv.x - 0.5) * 2.0), 12.0);
              float alpha = opacity * (horizontal * 0.32 + core * 0.68) * vertical;
              if (alpha < 0.001) discard;
              gl_FragColor = vec4(color * 1.35, alpha);
            }
          `,
        });
        shaftMaterials.set(column.color, shaftMaterial);
      }
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(column.radius * 5.5, column.height * 0.92), shaftMaterial);
      shaft.name = 'theme-cyberpunk-neon-shaft';
      shaft.position.set(column.x, column.height * 0.48, column.z + 0.045);
      shaft.renderOrder = 1.2;
      cyberpunk.add(shaft);
    }
  }
  const gridMaterial = new THREE.MeshBasicMaterial({ color: '#263858', transparent: true, opacity: 0, depthWrite: false, wireframe: true });
  neonMaterials.push(gridMaterial);
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(44, 18, 22, 9), gridMaterial);
  grid.position.set(0, 8, -15.1);
  cyberpunk.add(grid);
  scene.add(cyberpunk);

  let sunsetTime = 0;
  return {
    update(state) {
      sunset.visible = state.sunsetBackground > 0.002;
      cyberpunk.visible = state.cyberpunkBackground > 0.002;
      sunsetMaterial.uniforms.opacity.value = state.sunsetBackground;
      buildingMaterial.opacity = state.cyberpunkBackground;
      for (const material of neonMaterials) material.opacity = state.cyberpunkBackground * (material === gridMaterial ? 0.5 : 0.9);
      for (const material of shaftMaterials.values()) material.uniforms.opacity.value = state.cyberpunkBackground * 0.085;
    },
    tick(dt, motion) {
      if (!motion) return;
      sunsetTime += dt;
      sunsetMaterial.uniforms.time.value = sunsetTime;
    },
    snapshot() {
      let meshes = 0, triangles = 0;
      for (const group of [sunset, cyberpunk]) group.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        meshes++;
        triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
      });
      return { sunset: sunsetMaterial.uniforms.opacity.value, cyberpunk: buildingMaterial.opacity, meshes, triangles,
        sunsetLayers: 1, sunsetWindows: 0, skybox: sky.geometry instanceof THREE.SphereGeometry, sunsetCloudProjection: 'analytic-gradient', sunsetTime,
        neonShafts: cyberpunk.children.filter(object => object.name === 'theme-cyberpunk-neon-shaft').length };
    },
    dispose() {
      for (const group of [sunset, cyberpunk]) {
        scene.remove(group);
        group.traverse(object => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
      }
      sunsetMaterial.dispose();
      buildingMaterials.forEach(material => material.dispose());
      neonMaterials.forEach(material => material.dispose());
      shaftMaterials.forEach(material => material.dispose());
    },
  };
}
