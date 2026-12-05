import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { SceneQuality } from './quality';
import type { SceneThemeState } from './themes';
import { createVolumetricNoiseTexture, VolumetricFogShader } from './volumetricFog';

export type PostEffect = 'ao' | 'bloom' | 'grade' | 'smaa' | 'dof';

const GradeShader = {
  name: 'StageGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    warmth: { value: 0.12 },
    saturation: { value: 0.9 },
    contrast: { value: 1.12 },
    vignette: { value: 0.2 },
    grain: { value: 0.008 },
    resolution: { value: new THREE.Vector2(1440, 900) },
    time: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float warmth;
    uniform float saturation;
    uniform float contrast;
    uniform float vignette;
    uniform float grain;
    uniform vec2 resolution;
    uniform float time;
    varying vec2 vUv;

    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));

      // Warm the highlights and leave a slight red cast in the shadows.
      vec3 warm = color.rgb * vec3(1.055, 1.0, 0.91);
      color.rgb = mix(color.rgb, warm, smoothstep(0.35, 1.0, luma) * warmth);
      color.rgb *= mix(vec3(1.0), vec3(1.035, 0.985, 0.97), (1.0 - luma) * 0.35);

      // Slight desaturation and filmic contrast.
      float grey = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      color.rgb = mix(vec3(grey), color.rgb, saturation);
      color.rgb = (color.rgb - 0.5) * contrast + 0.5;

      // Soft edge falloff.
      vec2 p = vUv - 0.5;
      float edge = 1.0 - dot(p, p) * vignette * 1.55;
      color.rgb *= clamp(edge, 0.0, 1.0);

      // Very light, static-ish film grain.
      float n = fract(sin(dot(vUv * resolution + time, vec2(12.9898, 78.233))) * 43758.5453);
      color.rgb += (n - 0.5) * grain;

      gl_FragColor = color;
    }
  `,
};

const VolumetricSpotShader = {
  name: 'StageVolumetricSpotShader',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    cameraWorld: { value: new THREE.Matrix4() },
    inverseProjection: { value: new THREE.Matrix4() },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 100 },
    lightOrigin: { value: new THREE.Vector3(0.2, 10, -0.72) },
    lightTarget: { value: new THREE.Vector3(0.2, 1.2, -0.72) },
    lightColor: { value: new THREE.Color('#ffd39a') },
    lightLevel: { value: 0 },
    strength: { value: 1 },
    density: { value: 0.5 },
    absorption: { value: 0.09 },
    coneAngle: { value: Math.PI / 6 },
    opening: { value: 0 },
    time: { value: 0 },
    steps: { value: 14 },
    sideOrigin: { value: new THREE.Vector3(-3, 3.5, 3) },
    sideTarget: { value: new THREE.Vector3(0, 1.2, -0.3) },
    sideColor: { value: new THREE.Color('#ffc49a') },
    sideLevel: { value: 0 },
    sideConeAngle: { value: 0.65 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 cameraWorld;
    uniform mat4 inverseProjection;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec3 lightOrigin;
    uniform vec3 lightTarget;
    uniform vec3 lightColor;
    uniform float lightLevel;
    uniform float strength;
    uniform float density;
    uniform float absorption;
    uniform float coneAngle;
    uniform float opening;
    uniform float time;
    uniform int steps;
    uniform vec3 sideOrigin;
    uniform vec3 sideTarget;
    uniform vec3 sideColor;
    uniform float sideLevel;
    uniform float sideConeAngle;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if ((lightLevel < 0.002 && sideLevel < 0.002) || steps < 1) {
        gl_FragColor = base;
        return;
      }
      float depth = texture2D(tDepth, vUv).x;
      if (depth >= 0.99) {
        gl_FragColor = base;
        return;
      }
      vec2 ndc = vUv * 2.0 - 1.0;
      vec4 viewPoint = inverseProjection * vec4(ndc, 1.0, 1.0);
      vec3 viewRay = normalize(viewPoint.xyz / viewPoint.w);
      vec3 ray = normalize((cameraWorld * vec4(viewRay, 0.0)).xyz);
      vec3 origin = (cameraWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float viewZ = cameraNear * cameraFar / ((cameraFar - cameraNear) * depth - cameraFar);
      float maxDistance = min(28.0, max(cameraNear, -viewZ));
      float stepLength = maxDistance / float(steps);
      vec3 axis = normalize(lightTarget - lightOrigin);
      vec3 sideAxis = normalize(sideTarget - sideOrigin);
      float transmittance = 1.0;
      float scattering = 0.0;
      float sideScattering = 0.0;
      for (int i = 0; i < 14; i++) {
        if (i >= steps || transmittance < 0.04) break;
        float distanceAlongRay = (float(i) + 0.5) * stepLength;
        vec3 p = origin + ray * distanceAlongRay;
        vec3 relative = p - lightOrigin;
        float along = dot(relative, axis);
        if (along < 0.0 || along > 27.0) continue;
        float radius = tan(coneAngle) * along;
        float radial = length(relative - axis * along);
        float cone = 1.0 - smoothstep(radius * 0.48, radius, radial);
        float reach = 1.0 - smoothstep(9.0, 27.0, along);
        float drift = 0.5 + 0.5 * sin(p.x * 1.7 + p.y * 2.3 + p.z * 1.1 + time * 0.11);
        float layers = 0.5 + 0.5 * sin(p.y * 3.1 - p.x * 0.6 - time * 0.07);
        float heightFade = 1.0 - smoothstep(3.4, 5.0, p.y);
        float localDensity = cone * reach * (0.2 + 0.38 * drift * layers) * mix(0.72, 0.9, opening) * density * heightFade;
        scattering += transmittance * localDensity * stepLength;
        transmittance *= exp(-localDensity * distanceAlongRay * absorption);
        if (sideLevel > 0.002) {
          vec3 sideRelative = p - sideOrigin;
          float sideAlong = dot(sideRelative, sideAxis);
          if (sideAlong > 0.0 && sideAlong < 22.0) {
            vec3 sideRadialVector = sideRelative - sideAxis * sideAlong;
            float sideRadial = length(sideRadialVector);
            float sideRadius = tan(sideConeAngle) * sideAlong;
            float sideCone = 1.0 - smoothstep(sideRadius * 0.35, sideRadius, sideRadial);
            float sideReach = 1.0 - smoothstep(12.0, 22.0, sideAlong);
            float shaftAngle = atan(sideRadialVector.z, sideRadialVector.x);
            float shafts = pow(0.5 + 0.5 * sin(shaftAngle * 8.0 + p.y * 0.32 + time * 0.045), 5.0);
            float sideHeightFade = 1.0 - smoothstep(0.9, 2.3, p.y);
            float sideDensity = sideCone * sideReach * (0.18 + 0.42 * drift * layers)
              * mix(0.42, 1.0, shafts) * density * sideHeightFade;
            sideScattering += transmittance * sideDensity * stepLength;
          }
        }
      }
      vec3 volume = lightColor * scattering * lightLevel * strength * 0.055;
      vec3 sideVolume = sideColor * sideScattering * sideLevel * strength * 0.25;
      gl_FragColor = vec4(base.rgb + volume + sideVolume, base.a);
    }
  `,
};

const MotionBlurShader = {
  name: 'StageMotionBlurShader',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    cameraWorld: { value: new THREE.Matrix4() },
    inverseProjection: { value: new THREE.Matrix4() },
    previousViewProjection: { value: new THREE.Matrix4() },
    strength: { value: 0 },
    maxVelocity: { value: 0.004 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 cameraWorld;
    uniform mat4 inverseProjection;
    uniform mat4 previousViewProjection;
    uniform float strength;
    uniform float maxVelocity;
    varying vec2 vUv;

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (strength <= 0.001) {
        gl_FragColor = base;
        return;
      }
      float depth = texture2D(tDepth, vUv).x;
      vec2 ndc = vUv * 2.0 - 1.0;
      vec4 viewPoint = inverseProjection * vec4(ndc, depth * 2.0 - 1.0, 1.0);
      viewPoint /= viewPoint.w;
      vec4 worldPoint = cameraWorld * viewPoint;
      vec4 previousPoint = previousViewProjection * worldPoint;
      if (previousPoint.w <= 0.0) {
        gl_FragColor = base;
        return;
      }
      vec2 previousUv = previousPoint.xy / previousPoint.w * 0.5 + 0.5;
      vec2 velocity = (vUv - previousUv) * strength;
      float speed = length(velocity);
      if (speed < 0.00001) {
        gl_FragColor = base;
        return;
      }
      velocity *= min(1.0, maxVelocity / speed);
      vec4 color = base;
      float total = 1.0;
      #define ADD_MOTION_SAMPLE(index) { vec2 sampleUv = clamp(vUv - velocity * (float(index) / 5.0), 0.0, 1.0); float sampleDepth = texture2D(tDepth, sampleUv).x; float weight = 1.0 - smoothstep(0.001, 0.015, abs(sampleDepth - depth)); color += texture2D(tDiffuse, sampleUv) * weight; total += weight; }
      ADD_MOTION_SAMPLE(1)
      ADD_MOTION_SAMPLE(2)
      ADD_MOTION_SAMPLE(3)
      ADD_MOTION_SAMPLE(4)
      ADD_MOTION_SAMPLE(5)
      #undef ADD_MOTION_SAMPLE
      gl_FragColor = color / total;
    }
  `,
};

export type StagePost = {
  render(dt: number): void;
  setSize(width: number, height: number): void;
  setPixelRatio(pixelRatio: number): void;
  setQuality(quality: SceneQuality): void;
  setEffect(effect: PostEffect, enabled: boolean): void;
  setDof(focusDistance: number, amount: number, maxBlur?: number, aperture?: number): void;
  setMotionBlur(strength: number): void;
  setLighting(level: number, opening: number, coneAngle: number, target: THREE.Vector3): void;
  setTheme(state: SceneThemeState): void;
  setCinematic(amount: number): void;
  snapshot(): { ao: boolean; bloom: boolean; grade: boolean; smaa: boolean; dof: boolean; dofActive: boolean; godrays: boolean; godraysActive: boolean; quality: SceneQuality; cinematic: number; aoBlendIntensity: number; volumetricStrength: number; volumetricDensity: number; volumetricAbsorption: number; volumetricScattering: number; volumetricColor: string; bloomThreshold: number; bloomStrength: number; bloomRadius: number; contrast: number; saturation: number; warmth: number; focusDistance: number; aperture: number; maxBlur: number; motionBlur: number; motionBlurActive: boolean; volumeFog: { active: boolean; technique: 'raymarched-3d'; steps: number; density: number; groundFog: number; cloudSea: number; time: number; color: string; shadowColor: string } };
  dispose(): void;
};

export function createStagePost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): StagePost {
  const composer = new EffectComposer(renderer);
  let pixelRatio = renderer.getPixelRatio();
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);
  const syncDepthTextures = (nextWidth: number, nextHeight: number): void => {
    for (const target of [composer.renderTarget1, composer.renderTarget2]) {
      if (!target.depthTexture) target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
      target.depthTexture.image.width = Math.max(1, Math.floor(nextWidth * pixelRatio));
      target.depthTexture.image.height = Math.max(1, Math.floor(nextHeight * pixelRatio));
      target.depthTexture.needsUpdate = true;
    }
  };
  syncDepthTextures(width, height);
  let viewportWidth = width;
  let viewportHeight = height;

  const renderPass = new RenderPass(scene, camera);
  const noiseTexture = createVolumetricNoiseTexture();
  const volumetricFogPass = new ShaderPass(VolumetricFogShader);
  volumetricFogPass.uniforms.noiseTexture.value = noiseTexture;
  const volumetricPass = new ShaderPass(VolumetricSpotShader);
  const bokehPass = new BokehPass(scene, camera, { focus: 8, aperture: 0, maxblur: 0.006 });
  const bokehUniforms = bokehPass.uniforms as unknown as Record<'focus' | 'aperture' | 'maxblur', { value: number }>;
  const motionBlurPass = new ShaderPass(MotionBlurShader);
  const bindCurrentDepth = (pass: ShaderPass): void => {
    const renderPass = pass.render.bind(pass);
    pass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
      if (pass.uniforms.tDepth) pass.uniforms.tDepth.value = readBuffer.depthTexture;
      renderPass(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    };
  };
  bindCurrentDepth(volumetricFogPass);
  bindCurrentDepth(volumetricPass);
  bindCurrentDepth(motionBlurPass);
  motionBlurPass.enabled = false;
  const aoPass = new GTAOPass(scene, camera, width, height);
  aoPass.output = GTAOPass.OUTPUT.Default;
  aoPass.blendIntensity = 0.62;
  aoPass.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1.0, thickness: 1.0, scale: 1.0, samples: 16 });
  aoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 8 });

  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.018, 0.32, 1.35);
  const gradePass = new ShaderPass(GradeShader);
  gradePass.uniforms.resolution.value.set(width, height);
  const smaaPass = new SMAAPass();
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(volumetricFogPass);
  composer.addPass(volumetricPass);
  composer.addPass(bokehPass);
  composer.addPass(motionBlurPass);
  composer.addPass(aoPass);
  composer.addPass(bloomPass);
  composer.addPass(smaaPass);
  composer.addPass(outputPass);
  composer.addPass(gradePass);

  const effects: Record<PostEffect, boolean> = { ao: true, bloom: true, grade: true, smaa: true, dof: false };
  let quality: SceneQuality = 'high';
  let cinematic = 0;
  let motionBlur = 0;
  let themeBloom = 0.018;
  let themeGodRays = 1;
  let hasPreviousViewProjection = false;
  const previousViewProjection = new THREE.Matrix4();
  const currentViewProjection = new THREE.Matrix4();
  let elapsed = 0;

  const api: StagePost = {
    render(dt) {
      elapsed += dt;
      gradePass.uniforms.time.value = elapsed;
      volumetricFogPass.uniforms.time.value = elapsed;
      volumetricPass.uniforms.time.value = elapsed;
      camera.updateMatrixWorld();
      volumetricFogPass.uniforms.cameraWorld.value.copy(camera.matrixWorld);
      volumetricFogPass.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      volumetricFogPass.uniforms.cameraNear.value = camera.near;
      volumetricFogPass.uniforms.cameraFar.value = camera.far;
      volumetricFogPass.enabled = quality !== 'low'
        && volumetricFogPass.uniforms.groundFog.value + volumetricFogPass.uniforms.cloudSea.value > 0.002;
      volumetricPass.enabled = quality !== 'low';
      volumetricPass.uniforms.cameraWorld.value.copy(camera.matrixWorld);
      volumetricPass.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      volumetricPass.uniforms.cameraNear.value = camera.near;
      volumetricPass.uniforms.cameraFar.value = camera.far;
      currentViewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      motionBlurPass.uniforms.cameraWorld.value.copy(camera.matrixWorld);
      motionBlurPass.uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
      motionBlurPass.enabled = quality === 'high' && motionBlur > 0.001;
      if (motionBlurPass.enabled) {
        motionBlurPass.uniforms.previousViewProjection.value.copy(hasPreviousViewProjection ? previousViewProjection : currentViewProjection);
        motionBlurPass.uniforms.strength.value = motionBlur * THREE.MathUtils.clamp(dt * 60, 0.25, 2);
      }
      composer.render(dt);
      if (motionBlurPass.enabled) {
        previousViewProjection.copy(currentViewProjection);
        hasPreviousViewProjection = true;
      } else {
        hasPreviousViewProjection = false;
      }
    },
    setSize(nextWidth, nextHeight) {
      viewportWidth = nextWidth;
      viewportHeight = nextHeight;
      composer.setSize(nextWidth, nextHeight);
      syncDepthTextures(nextWidth, nextHeight);
      gradePass.uniforms.resolution.value.set(nextWidth, nextHeight);
    },
    setPixelRatio(nextPixelRatio) {
      pixelRatio = nextPixelRatio;
      composer.setPixelRatio(nextPixelRatio);
      syncDepthTextures(viewportWidth, viewportHeight);
    },
    setQuality(next) {
      quality = next;
      hasPreviousViewProjection = false;
      effects.ao = next !== 'low';
      effects.bloom = next !== 'low';
      effects.grade = true;
      effects.smaa = true;
      effects.dof = false;
      bokehPass.enabled = false;
      motionBlurPass.enabled = false;
      bokehUniforms.aperture.value = 0;
      volumetricFogPass.enabled = next !== 'low';
      volumetricFogPass.uniforms.steps.value = next === 'high' ? 24 : next === 'medium' ? 12 : 0;
      volumetricPass.enabled = next !== 'low';
      volumetricPass.uniforms.steps.value = next === 'high' ? 14 : next === 'medium' ? 7 : 0;
      gradePass.uniforms.grain.value = next === 'low' ? 0 : next === 'medium' ? 0.005 : 0.008;
      gradePass.uniforms.vignette.value = next === 'low' ? 0.16 : 0.2;
      bloomPass.strength = next === 'medium' ? 0.012 : 0.018;
      aoPass.blendIntensity = next === 'medium' ? 0.35 : 0.5;
      api.setCinematic(cinematic);
      api.setEffect('ao', effects.ao);
      api.setEffect('bloom', effects.bloom);
      api.setEffect('grade', effects.grade);
      api.setEffect('smaa', effects.smaa);
      api.setEffect('dof', effects.dof);
    },
    setDof(focusDistance, amount, maxBlur = 0.006, aperture = 0.0013) {
      if (quality !== 'high') return;
      const enabled = amount > 0.01 && effects.dof;
      bokehPass.enabled = enabled;
      bokehUniforms.focus.value = focusDistance;
      bokehUniforms.aperture.value = aperture * THREE.MathUtils.clamp(amount, 0, 1);
      bokehUniforms.maxblur.value = maxBlur;
    },
    setMotionBlur(strength) {
      motionBlur = THREE.MathUtils.clamp(strength, 0, 4);
      if (motionBlur <= 0.001) {
        motionBlurPass.enabled = false;
        hasPreviousViewProjection = false;
      }
    },
    setEffect(effect, enabled) {
      effects[effect] = enabled;
      if (effect === 'ao') aoPass.enabled = enabled && quality !== 'low';
      else if (effect === 'bloom') bloomPass.enabled = enabled && quality !== 'low';
      else if (effect === 'grade') gradePass.enabled = enabled;
      else if (effect === 'smaa') smaaPass.enabled = enabled;
      else { bokehPass.enabled = enabled && quality === 'high' && bokehUniforms.aperture.value > 0; if (!enabled) bokehUniforms.aperture.value = 0; }
    },
    setLighting(level, opening, coneAngle, target) {
      volumetricFogPass.uniforms.lightLevel.value = THREE.MathUtils.clamp(level, 0, 1);
      volumetricPass.uniforms.lightLevel.value = THREE.MathUtils.clamp(level, 0, 1);
      volumetricPass.uniforms.opening.value = THREE.MathUtils.clamp(opening, 0, 1);
      volumetricPass.uniforms.coneAngle.value = coneAngle;
      volumetricPass.uniforms.lightTarget.value.copy(target);
    },
    setTheme(state) {
      themeBloom = state.bloom;
      themeGodRays = state.godRays;
      bloomPass.threshold = 1.35 - THREE.MathUtils.clamp((state.godRays - 1) * 0.5, 0, 0.2);
      volumetricPass.uniforms.lightColor.value.set(state.volumetricColor);
      volumetricPass.uniforms.lightOrigin.value.fromArray(state.keyPosition);
      volumetricPass.uniforms.sideOrigin.value.fromArray(state.sidePosition);
      volumetricPass.uniforms.sideTarget.value.fromArray(state.sideTarget);
      volumetricPass.uniforms.sideColor.value.set(state.sideColor);
      volumetricPass.uniforms.sideLevel.value = state.sideIntensity;
      volumetricPass.uniforms.sideConeAngle.value = state.sideConeAngle;
      volumetricPass.uniforms.density.value = state.volumetricDensity;
      volumetricFogPass.uniforms.lightOrigin.value.fromArray(state.keyPosition);
      volumetricFogPass.uniforms.lightColor.value.set(state.volumetricColor);
      volumetricFogPass.uniforms.shadowColor.value.set(state.cloudShadowColor);
      volumetricFogPass.uniforms.density.value = state.volumetricDensity * 0.5;
      volumetricFogPass.uniforms.groundFog.value = state.groundFog;
      volumetricFogPass.uniforms.cloudSea.value = state.cloudSea;
      const fogExtent = THREE.MathUtils.smoothstep(state.sunsetFloor, 0, 1);
      volumetricFogPass.uniforms.boxMin.value.set(THREE.MathUtils.lerp(-18, -40, fogExtent), 0, THREE.MathUtils.lerp(-16, -38, fogExtent));
      volumetricFogPass.uniforms.boxMax.value.set(THREE.MathUtils.lerp(18, 40, fogExtent), THREE.MathUtils.lerp(3.4, 4.6, fogExtent), THREE.MathUtils.lerp(10, 38, fogExtent));
      volumetricFogPass.uniforms.strength.value = state.godRays;
      gradePass.uniforms.warmth.value = state.warmth;
      gradePass.uniforms.saturation.value = state.saturation;
      bloomPass.strength = (quality === 'medium' ? themeBloom * 0.7 : themeBloom) * (1 - (quality === 'low' ? 0 : 0.1 * cinematic));
    },
    setCinematic(amount) {
      cinematic = THREE.MathUtils.clamp(amount, 0, 1);
      const aoBoost = quality === 'high' ? 0.16 : quality === 'medium' ? 0.08 : 0;
      aoPass.blendIntensity = (quality === 'medium' ? 0.35 : 0.5) + aoBoost * cinematic;
      bloomPass.strength = (quality === 'medium' ? themeBloom * 0.7 : themeBloom) * (1 - (quality === 'low' ? 0 : 0.1 * cinematic));
      gradePass.uniforms.vignette.value = (quality === 'low' ? 0.16 : 0.2) + 0.025 * cinematic;
      volumetricPass.uniforms.strength.value = themeGodRays * (0.77 + 0.18 * cinematic);
    },
    snapshot() { return { ...effects, aoActive: aoPass.enabled, bloomActive: bloomPass.enabled, dofActive: bokehPass.enabled, godrays: quality !== 'low', godraysActive: volumetricPass.enabled, quality,
      cinematic, aoBlendIntensity: aoPass.blendIntensity, volumetricStrength: volumetricPass.uniforms.strength.value,
      volumetricDensity: volumetricPass.uniforms.density.value,
      volumetricAbsorption: volumetricPass.uniforms.absorption.value, volumetricScattering: 0.055,
      volumetricColor: `#${volumetricPass.uniforms.lightColor.value.getHexString()}`,
      sideGodrays: volumetricPass.uniforms.sideLevel.value > 0.002 && volumetricPass.enabled,
      sideVolumetricStrength: volumetricPass.uniforms.sideLevel.value,
      sideVolumetricColor: `#${volumetricPass.uniforms.sideColor.value.getHexString()}`,
      bloomThreshold: bloomPass.threshold, bloomStrength: bloomPass.strength, bloomRadius: bloomPass.radius,
      contrast: gradePass.uniforms.contrast.value, saturation: gradePass.uniforms.saturation.value, warmth: gradePass.uniforms.warmth.value,
      focusDistance: bokehUniforms.focus.value, aperture: bokehUniforms.aperture.value, maxBlur: bokehUniforms.maxblur.value,
      motionBlur, motionBlurActive: motionBlurPass.enabled,
      volumeFog: { active: volumetricFogPass.enabled, technique: 'raymarched-3d', steps: volumetricFogPass.uniforms.steps.value,
        density: volumetricFogPass.uniforms.density.value, groundFog: volumetricFogPass.uniforms.groundFog.value,
        cloudSea: volumetricFogPass.uniforms.cloudSea.value, time: volumetricFogPass.uniforms.time.value,
        color: `#${volumetricFogPass.uniforms.lightColor.value.getHexString()}`,
        shadowColor: `#${volumetricFogPass.uniforms.shadowColor.value.getHexString()}` } }; },
    dispose() {
      composer.dispose();
      volumetricFogPass.dispose();
      noiseTexture.dispose();
      volumetricPass.dispose();
      bokehPass.dispose();
      motionBlurPass.dispose();
      aoPass.dispose();
      bloomPass.dispose();
      gradePass.dispose();
      smaaPass.dispose();
      outputPass.dispose();
    },
  };
  return api;
}
