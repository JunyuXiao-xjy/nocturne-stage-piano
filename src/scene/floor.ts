import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import type { SceneQuality } from './quality';
import type { SceneThemeState } from './themes';

export type StageFloor = {
  floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
  pool: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  contact: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  reflection: Reflector;
  readonly reflectionOpacity: number;
  texture: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
  setQuality(quality: SceneQuality): void;
  setTheme(state: SceneThemeState): void;
  snapshot(): {
    woodFloorVisible: boolean;
    edgeFeathered: boolean;
    cyberpunkAsphalt: { visible: boolean; opacity: number; roughness: number; metalness: number; normalMapped: boolean; roughnessMapped: boolean; clearcoat: number; textureSize: number; alphaMapped: boolean };
    reflection: { visible: boolean; opacity: number; textureWidth: number; textureHeight: number; woodModulated: number; blur: [number, number]; realtime: true; fresnel: true };
    cloudGlow: { visible: boolean; opacity: number; color: string; shadowColor: string };
  };
  dispose(): void;
};

function createWoodMaps(): { color: THREE.DataTexture; normal: THREE.DataTexture; roughness: THREE.DataTexture; ao: THREE.DataTexture } {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  const boards = 8;
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / (size / boards));
    const localY = y % (size / boards);
    const seamY = localY < 2;
    const jointX = (row % 2) * 104 + 38;
    for (let x = 0; x < size; x++) {
      const wrapped = (x - jointX + size) % size;
      const seamX = wrapped < 2 || wrapped > size - 2;
      const grain = Math.sin(x * 0.105 + row * 2.4) * 4 + Math.sin(x * 0.037 + y * 0.21) * 3;
      const fine = Math.sin(x * 0.71 + Math.sin(y * 0.09) * 2.2) * 1.4;
      const noise = ((x * 17 + y * 31 + row * 11) % 9) - 4;
      const scratch = (x * 37 + y * 19 + row * 23) % 211 === 0 ? 11 : 0;
      const offset = (y * size + x) * 4;
      const seam = seamX || seamY;
      color[offset] = seam ? 38 : Math.max(0, Math.min(255, 82 + grain + fine + noise + scratch));
      color[offset + 1] = seam ? 24 : Math.max(0, Math.min(255, 49 + grain * 0.62 + fine + noise * 0.6 + scratch * 0.5));
      color[offset + 2] = seam ? 17 : Math.max(0, Math.min(255, 30 + grain * 0.34 + noise * 0.35));
      color[offset + 3] = 255;
      height[y * size + x] = grain * 0.35 + fine + scratch * 0.4 - (seam ? 5 : 0);
      const rough = seam ? 245 : 205 + noise * 2 - scratch;
      roughness[offset] = roughness[offset + 1] = roughness[offset + 2] = rough;
      roughness[offset + 3] = 255;
      const occlusion = seam ? 148 : 238 - Math.abs(fine) * 2;
      ao[offset] = ao[offset + 1] = ao[offset + 2] = occlusion;
      ao[offset + 3] = 255;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const left = height[y * size + (x + size - 1) % size];
      const right = height[y * size + (x + 1) % size];
      const down = height[((y + size - 1) % size) * size + x];
      const up = height[((y + 1) % size) * size + x];
      const normalVector = new THREE.Vector3((left - right) * 0.55, (down - up) * 0.55, 1).normalize();
      const offset = (y * size + x) * 4;
      normal[offset] = Math.round((normalVector.x * 0.5 + 0.5) * 255);
      normal[offset + 1] = Math.round((normalVector.y * 0.5 + 0.5) * 255);
      normal[offset + 2] = Math.round((normalVector.z * 0.5 + 0.5) * 255);
      normal[offset + 3] = 255;
    }
  }
  const make = (data: Uint8Array, srgb = false): THREE.DataTexture => {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 4);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  return { color: make(color, true), normal: make(normal), roughness: make(roughness), ao: make(ao) };
}

function hash2(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, fx), THREE.MathUtils.lerp(c, d, fx), fy);
}

function fbm(x: number, y: number): number {
  return valueNoise(x, y) * 0.57 + valueNoise(x * 2.03, y * 2.03) * 0.28 + valueNoise(x * 4.07, y * 4.07) * 0.15;
}

function createAsphaltMaps(): { color: THREE.DataTexture; normal: THREE.DataTexture; roughness: THREE.DataTexture; ao: THREE.DataTexture } {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const roughness = new Uint8Array(size * size * 4);
  const ao = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const broad = fbm(x * 0.035, y * 0.035);
      const fine = hash2(x, y);
      const aggregate = fine > 0.86 ? (fine - 0.86) * 4.2 : 0;
      const warp = fbm(x * 0.018 + 11, y * 0.018 + 7);
      const crackWave = Math.abs(Math.sin(x * 0.043 + warp * 6.2 + Math.sin(y * 0.021) * 1.8));
      const crack = 1 - THREE.MathUtils.smoothstep(crackWave, 0.012, 0.052);
      const pit = hash2(x * 2.7 + 3, y * 2.7 + 9) > 0.982 ? 1 : 0;
      const puddle = 1 - THREE.MathUtils.smoothstep(fbm(x * 0.014 + 31, y * 0.014 + 17), 0.44, 0.66);
      const offset = (y * size + x) * 4;
      const value = 27 + broad * 24 + fine * 9 + aggregate * 9 - crack * 12 - pit * 8 - puddle * 9;
      color[offset] = Math.max(0, Math.min(255, value + 8));
      color[offset + 1] = Math.max(0, Math.min(255, value + 3));
      color[offset + 2] = Math.max(0, Math.min(255, value - 2));
      color[offset + 3] = 255;
      height[y * size + x] = broad * 4.5 + fine * 1.8 + aggregate * 2.4 - crack * 3.8 - pit * 2.2;
      const rough = Math.max(55, Math.min(250, 238 + broad * 12 + fine * 6 - puddle * 174 - crack * 28 - pit * 12));
      roughness[offset] = roughness[offset + 1] = roughness[offset + 2] = rough;
      roughness[offset + 3] = 255;
      const occlusion = Math.max(0, Math.min(255, 228 - crack * 42 - pit * 28 + aggregate * 8));
      ao[offset] = ao[offset + 1] = ao[offset + 2] = occlusion;
      ao[offset + 3] = 255;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const left = height[y * size + (x + size - 1) % size];
      const right = height[y * size + (x + 1) % size];
      const down = height[((y + size - 1) % size) * size + x];
      const up = height[((y + 1) % size) * size + x];
      const normalVector = new THREE.Vector3((left - right) * 1.25, (down - up) * 1.25, 1).normalize();
      const offset = (y * size + x) * 4;
      normal[offset] = Math.round((normalVector.x * 0.5 + 0.5) * 255);
      normal[offset + 1] = Math.round((normalVector.y * 0.5 + 0.5) * 255);
      normal[offset + 2] = Math.round((normalVector.z * 0.5 + 0.5) * 255);
      normal[offset + 3] = 255;
    }
  }
  const make = (data: Uint8Array, srgb = false): THREE.DataTexture => {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(14, 14);
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  };
  return { color: make(color, true), normal: make(normal), roughness: make(roughness), ao: make(ao) };
}

function createFloorFadeMap(): THREE.DataTexture {
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = Math.max(Math.abs(x / (size - 1) - 0.5), Math.abs(y / (size - 1) - 0.5));
      const alpha = Math.round((1 - THREE.MathUtils.smoothstep(edge, 0.3, 0.5)) * 255);
      const offset = (y * size + x) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = alpha;
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const ReflectionShader = {
  name: 'SoftStageReflection',
  uniforms: {
    color: { value: new THREE.Color('#3a2720') },
    tDiffuse: { value: null },
    textureMatrix: { value: new THREE.Matrix4() },
    opacity: { value: 0.1 },
    blur: { value: new THREE.Vector2(1 / 420, 1 / 240) },
    woodMap: { value: null },
    woodNormalMap: { value: null },
    woodRoughnessMap: { value: null },
    woodMix: { value: 1 },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vSurface;
    varying vec3 vWorldPosition;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vSurface = position.xy;
      vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D woodMap;
    uniform sampler2D woodNormalMap;
    uniform sampler2D woodRoughnessMap;
    uniform float opacity;
    uniform float woodMix;
    uniform vec2 blur;
    varying vec4 vUv;
    varying vec2 vSurface;
    varying vec3 vWorldPosition;
    void main() {
      vec2 woodUv = (vSurface / 42.0 + 0.5) * 4.0;
      vec3 wood = texture2D(woodMap, woodUv).rgb;
      vec3 woodNormal = texture2D(woodNormalMap, woodUv).xyz * 2.0 - 1.0;
      float roughness = texture2D(woodRoughnessMap, woodUv).r;
      vec2 projected = vUv.xy / vUv.w;
      projected += woodNormal.xy * mix(0.00035, 0.0022, woodMix);
      vec2 blurRadius = blur * mix(1.0, 1.8 + roughness * 2.4, woodMix);
      vec3 reflected = texture2D(tDiffuse, projected).rgb * 0.2;
      reflected += texture2D(tDiffuse, projected + blurRadius * vec2(1.0, 0.0)).rgb * 0.11;
      reflected += texture2D(tDiffuse, projected - blurRadius * vec2(1.0, 0.0)).rgb * 0.11;
      reflected += texture2D(tDiffuse, projected + blurRadius * vec2(0.0, 1.0)).rgb * 0.11;
      reflected += texture2D(tDiffuse, projected - blurRadius * vec2(0.0, 1.0)).rgb * 0.11;
      reflected += texture2D(tDiffuse, projected + blurRadius).rgb * 0.06;
      reflected += texture2D(tDiffuse, projected - blurRadius).rgb * 0.06;
      reflected += texture2D(tDiffuse, projected + blurRadius * vec2(1.0, -1.0)).rgb * 0.06;
      reflected += texture2D(tDiffuse, projected + blurRadius * vec2(-1.0, 1.0)).rgb * 0.06;
      vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
      float fresnel = pow(1.0 - clamp(dot(viewDirection, vec3(0.0, 1.0, 0.0)), 0.0, 1.0), 2.4);
      vec3 woodTint = wood * 2.35 + vec3(0.16, 0.1, 0.065);
      reflected *= mix(color * 1.8, woodTint, woodMix);
      float fade = 1.0 - smoothstep(5.0, 13.0, length(vSurface));
      float alpha = opacity * fade * mix(0.82, 0.58 + fresnel * 0.62, woodMix);
      gl_FragColor = vec4(reflected, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export function createStageFloor(scene: THREE.Scene): StageFloor {
  const maps = createWoodMaps();
  for (const texture of [maps.normal, maps.roughness, maps.ao]) texture.channel = 0;
  const material = new THREE.MeshPhysicalMaterial({
    map: maps.color, normalMap: maps.normal, normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: maps.roughness, aoMap: maps.ao, aoMapIntensity: 0.72,
    roughness: 0.68, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.48,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), material);
  floor.name = 'stage-wood-floor';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.018;
  floor.receiveShadow = true;
  scene.add(floor);

  const asphaltMaps = createAsphaltMaps();
  const floorFadeMap = createFloorFadeMap();
  for (const texture of [asphaltMaps.normal, asphaltMaps.roughness, asphaltMaps.ao, floorFadeMap]) texture.channel = 0;
  let asphaltOpaque = false;

  const asphaltMaterial = new THREE.MeshPhysicalMaterial({
    map: asphaltMaps.color, normalMap: asphaltMaps.normal, normalScale: new THREE.Vector2(0.62, 0.62),
    roughnessMap: asphaltMaps.roughness, aoMap: asphaltMaps.ao, aoMapIntensity: 0.78, alphaMap: floorFadeMap,
    color: '#28303c', roughness: 0.24, metalness: 0.12,
    clearcoat: 0.95, clearcoatRoughness: 0.1, transparent: true, opacity: 0, depthWrite: false,
  });
  const asphaltSurface = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), asphaltMaterial);
  asphaltSurface.name = 'theme-cyberpunk-asphalt';
  asphaltSurface.rotation.x = -Math.PI / 2;
  asphaltSurface.position.y = -0.014;
  asphaltSurface.visible = false;
  asphaltSurface.receiveShadow = true;
  asphaltSurface.renderOrder = 0.6;
  scene.add(asphaltSurface);

  const poolMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { opacity: { value: 0 }, tint: { value: new THREE.Color('#e6b566') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float opacity; uniform vec3 tint; void main(){ vec2 p=(vUv-0.5)*2.0; float r=length(p); float falloff=1.0-smoothstep(0.08,1.0,r); float core=pow(max(0.0,1.0-r),1.7); gl_FragColor=vec4(tint,opacity*(falloff*0.32+core*0.25)); }',
  });
  const pool = new THREE.Mesh(new THREE.CircleGeometry(3.9, 96), poolMaterial);
  pool.name = 'spotlight-floor-pool';
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0.2, -0.004, -0.72);
  pool.renderOrder = 1;
  scene.add(pool);

  const cloudGlowMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: {
      opacity: { value: 0 }, warmColor: { value: new THREE.Color('#ffb24d') },
      shadowColor: { value: new THREE.Color('#334b78') },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform float opacity;
      uniform vec3 warmColor;
      uniform vec3 shadowColor;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
      }
      float fbm(vec2 p) { return noise(p) * 0.58 + noise(p * 2.03 + 7.1) * 0.28 + noise(p * 4.07 + 13.7) * 0.14; }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float cloud = fbm(vUv * 5.2 + vec2(2.7, 8.1));
        float backlight = exp(-length(p - vec2(-0.38, -0.34)) * 3.1);
        float edge = 1.0 - smoothstep(0.28, 1.0, length(p * vec2(0.82, 1.08)));
        float alpha = opacity * edge * smoothstep(0.38, 0.74, cloud) * (0.12 + backlight * 0.34);
        if (alpha < 0.002) discard;
        vec3 color = mix(shadowColor, warmColor, clamp(backlight * 0.8 + cloud * 0.35, 0.0, 1.0));
        gl_FragColor = vec4(color * (0.75 + backlight * 0.85), alpha);
      }
    `,
  });
  const cloudGlow = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), cloudGlowMaterial);
  cloudGlow.name = 'theme-sunset-cloud-floor-glow';
  cloudGlow.rotation.x = -Math.PI / 2;
  cloudGlow.position.set(-0.8, 0.006, -2.2);
  cloudGlow.visible = false;
  cloudGlow.renderOrder = 1.5;
  scene.add(cloudGlow);

  const contactMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { opacity: { value: 0.62 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float opacity; void main(){ vec2 p=(vUv-0.5)*2.0; float body=1.0-smoothstep(0.15,1.0,length(p*vec2(0.82,1.3))); float core=1.0-smoothstep(0.0,0.72,length(p*vec2(0.7,1.6))); gl_FragColor=vec4(0.005,0.002,0.002,opacity*(body*0.52+core*0.48)); }',
  });
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.7), contactMaterial);
  contact.name = 'piano-contact-shadow';
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.002, -0.45);
  contact.renderOrder = 2;
  scene.add(contact);

  const reflection = new Reflector(new THREE.PlaneGeometry(30, 30), {
    color: 0x4b342b, textureWidth: 640, textureHeight: 400, clipBias: 0.003, multisample: 0, shader: ReflectionShader,
  });
  reflection.name = 'stage-floor-reflection';
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.y = -0.001;
  const reflectionMaterial = reflection.material as THREE.ShaderMaterial;
  reflectionMaterial.transparent = true;
  reflectionMaterial.depthWrite = false;
  reflectionMaterial.uniforms.woodMap.value = maps.color;
  reflectionMaterial.uniforms.woodNormalMap.value = maps.normal;
  reflectionMaterial.uniforms.woodRoughnessMap.value = maps.roughness;
  reflection.renderOrder = 3;
  scene.add(reflection);

  let reflectionOpacity = 0.22;
  let themeReflection = 0.22;
  let activeQuality: SceneQuality = 'high';
  let sunsetGround = false;
  const api: StageFloor = {
    floor, pool, contact, reflection,
    get reflectionOpacity() { return reflectionOpacity; },
    texture: maps.color, normalMap: maps.normal, roughnessMap: maps.roughness, aoMap: maps.ao,
    setTheme(state) {
      material.color.set(state.floorTint);
      material.roughness = state.floorRoughness;
      material.metalness = state.floorMetalness;
      material.clearcoat = state.floorClearcoat;
      sunsetGround = state.sunsetFloor > 0.002;
      asphaltSurface.visible = state.asphalt > 0.002;
      floor.visible = state.sunsetFloor <= 0.999 && state.asphalt <= 0.999;
      pool.visible = !sunsetGround;
      asphaltSurface.material.opacity = state.asphalt;
      const nextAsphaltOpaque = state.asphalt > 0.999;
      if (nextAsphaltOpaque !== asphaltOpaque) {
        asphaltOpaque = nextAsphaltOpaque;
        asphaltMaterial.depthWrite = asphaltOpaque;
        asphaltMaterial.needsUpdate = true;
      }
      asphaltMaterial.color.set(state.floorTint);
      asphaltMaterial.roughness = state.floorRoughness;
      asphaltMaterial.metalness = state.floorMetalness;
      asphaltMaterial.clearcoat = state.floorClearcoat;
      asphaltMaterial.clearcoatRoughness = state.floorClearcoat * 0.118;
      themeReflection = state.reflection;
      reflectionOpacity = activeQuality === 'low' || sunsetGround ? 0 : themeReflection * (activeQuality === 'medium' ? 0.75 : 1);
      reflection.visible = activeQuality !== 'low' && !sunsetGround;
      reflectionMaterial.uniforms.opacity.value = reflectionOpacity;
      reflectionMaterial.uniforms.woodMix.value = THREE.MathUtils.clamp(1 - Math.max(state.sunsetFloor, state.asphalt), 0, 1);
      cloudGlow.visible = false;
      contact.position.y = sunsetGround ? 0.006 : 0.002;
      contactMaterial.uniforms.opacity.value = sunsetGround ? 0.42 : 0.62;
      cloudGlowMaterial.uniforms.opacity.value = state.cloudReflection;
      cloudGlowMaterial.uniforms.warmColor.value.set(state.volumetricColor);
      cloudGlowMaterial.uniforms.shadowColor.value.set(state.cloudShadowColor);
    },
    setQuality(quality) {
      activeQuality = quality;
      reflection.visible = quality !== 'low' && !sunsetGround;
      reflection.getRenderTarget().setSize(quality === 'high' ? 768 : 512, quality === 'high' ? 512 : 320);
      reflectionOpacity = quality === 'low' || sunsetGround ? 0 : themeReflection * (quality === 'medium' ? 0.75 : 1);
      reflectionMaterial.uniforms.opacity.value = reflectionOpacity;
      reflectionMaterial.uniforms.blur.value.set(
        quality === 'high' ? 1 / 420 : 1 / 360,
        quality === 'high' ? 1 / 240 : 1 / 200,
      );
      material.roughness = quality === 'high' ? 0.68 : quality === 'medium' ? 0.72 : 0.76;
      material.clearcoat = quality === 'high' ? 0.12 : quality === 'medium' ? 0.08 : 0;
      maps.color.anisotropy = quality === 'high' ? 8 : quality === 'medium' ? 4 : 1;
      asphaltMaps.color.anisotropy = quality === 'high' ? 8 : quality === 'medium' ? 4 : 1;
      asphaltMaterial.normalScale.setScalar(quality === 'high' ? 0.62 : quality === 'medium' ? 0.46 : 0.28);
      maps.color.needsUpdate = maps.normal.needsUpdate = maps.roughness.needsUpdate = maps.ao.needsUpdate = true;
      asphaltMaps.color.needsUpdate = asphaltMaps.normal.needsUpdate = asphaltMaps.roughness.needsUpdate = asphaltMaps.ao.needsUpdate = true;
    },
    snapshot() {
      const reflectionTarget = reflection.getRenderTarget();
      return { woodFloorVisible: floor.visible, edgeFeathered: Boolean(asphaltMaterial.alphaMap), reflection: {
        visible: reflection.visible, opacity: reflectionOpacity, textureWidth: reflectionTarget.width, textureHeight: reflectionTarget.height,
        woodModulated: reflectionMaterial.uniforms.woodMix.value,
        blur: reflectionMaterial.uniforms.blur.value.toArray() as [number, number], realtime: true, fresnel: true,
      }, cyberpunkAsphalt: {
        visible: asphaltSurface.visible, opacity: asphaltMaterial.opacity, roughness: asphaltMaterial.roughness,
        metalness: asphaltMaterial.metalness, normalMapped: Boolean(asphaltMaterial.normalMap),
        roughnessMapped: Boolean(asphaltMaterial.roughnessMap), clearcoat: asphaltMaterial.clearcoat,
        textureSize: asphaltMaps.color.image.width, alphaMapped: Boolean(asphaltMaterial.alphaMap),
      }, cloudGlow: { visible: cloudGlow.visible, opacity: cloudGlowMaterial.uniforms.opacity.value,
        color: `#${cloudGlowMaterial.uniforms.warmColor.value.getHexString()}`,
        shadowColor: `#${cloudGlowMaterial.uniforms.shadowColor.value.getHexString()}` } };
    },
    dispose() {
      for (const texture of [asphaltMaps.color, asphaltMaps.normal, asphaltMaps.roughness, asphaltMaps.ao]) texture.dispose();
      asphaltSurface.geometry.dispose(); asphaltMaterial.dispose(); floorFadeMap.dispose();
      reflection.dispose();
      for (const texture of [maps.color, maps.normal, maps.roughness, maps.ao]) texture.dispose();
      floor.geometry.dispose(); material.dispose();
      pool.geometry.dispose(); poolMaterial.dispose();
      cloudGlow.geometry.dispose(); cloudGlowMaterial.dispose();
      contact.geometry.dispose(); contactMaterial.dispose();
    },
  };
  return api;
}
