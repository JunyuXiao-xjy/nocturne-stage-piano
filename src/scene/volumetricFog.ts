import * as THREE from 'three';

function hash3(x: number, y: number, z: number, period: number): number {
  const ix = ((x % period) + period) % period;
  const iy = ((y % period) + period) % period;
  const iz = ((z % period) + period) % period;
  const value = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return value - Math.floor(value);
}

function valueNoise(x: number, y: number, z: number, period: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const mix = THREE.MathUtils.lerp;
  return mix(
    mix(mix(hash3(ix, iy, iz, period), hash3(ix + 1, iy, iz, period), fx), mix(hash3(ix, iy + 1, iz, period), hash3(ix + 1, iy + 1, iz, period), fx), fy),
    mix(mix(hash3(ix, iy, iz + 1, period), hash3(ix + 1, iy, iz + 1, period), fx), mix(hash3(ix, iy + 1, iz + 1, period), hash3(ix + 1, iy + 1, iz + 1, period), fx), fy),
    fz,
  );
}

export function createVolumetricNoiseTexture(size = 32): THREE.Data3DTexture {
  const data = new Uint8Array(size * size * size);
  let offset = 0;
  for (let z = 0; z < size; z++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size, w = z / size;
        const noise = valueNoise(u * 4, v * 4, w * 4, 4) * 0.54
          + valueNoise(u * 8, v * 8, w * 8, 8) * 0.27
          + valueNoise(u * 16, v * 16, w * 16, 16) * 0.13
          + valueNoise(u * 32, v * 32, w * 32, 32) * 0.06;
        data[offset++] = Math.round(THREE.MathUtils.clamp(noise, 0, 1) * 255);
      }
    }
  }
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RedFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.wrapR = THREE.RepeatWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

export const VolumetricFogShader = {
  name: 'StageVolumetricFogShader',
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    noiseTexture: { value: null },
    cameraWorld: { value: new THREE.Matrix4() },
    inverseProjection: { value: new THREE.Matrix4() },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 100 },
    boxMin: { value: new THREE.Vector3(-18, 0, -16) },
    boxMax: { value: new THREE.Vector3(18, 3.4, 10) },
    lightOrigin: { value: new THREE.Vector3(-8.5, 3.8, -10) },
    lightColor: { value: new THREE.Color('#ffb54d') },
    shadowColor: { value: new THREE.Color('#4b2c24') },
    lightLevel: { value: 1 },
    strength: { value: 1 },
    density: { value: 0.72 },
    absorption: { value: 0.16 },
    groundFog: { value: 0 },
    cloudSea: { value: 0 },
    time: { value: 0 },
    steps: { value: 24 },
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
    uniform sampler3D noiseTexture;
    uniform mat4 cameraWorld;
    uniform mat4 inverseProjection;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec3 boxMin;
    uniform vec3 boxMax;
    uniform vec3 lightOrigin;
    uniform vec3 lightColor;
    uniform vec3 shadowColor;
    uniform float lightLevel;
    uniform float strength;
    uniform float density;
    uniform float absorption;
    uniform float groundFog;
    uniform float cloudSea;
    uniform float time;
    uniform int steps;
    varying vec2 vUv;

    float densityAt(vec3 p) {
      vec3 q = p - boxMin;
      vec3 boxDistance = min(q, boxMax - p);
      float bounds = smoothstep(0.0, 1.8, boxDistance.x)
        * smoothstep(0.0, 1.8, boxDistance.z)
        * smoothstep(0.0, 0.45, boxDistance.y);
      vec3 drift = vec3(time * 0.024, -time * 0.008, time * 0.015);
      float warp = texture(noiseTexture, p * 0.025 + drift * 0.7).r - 0.5;
      float broad = texture(noiseTexture, p * 0.043 + drift + vec3(warp * 0.8, warp * 0.45, -warp * 0.6)).r;
      float detail = texture(noiseTexture, p * 0.112 - drift * 1.8 + vec3(0.37)).r;
      float bodyNoise = broad * 0.76 + detail * 0.24;
      float billow = smoothstep(0.36, 0.64, bodyNoise);
      float lowerDeck = 1.0 - smoothstep(0.38, 1.18, p.y);
      float middleWisps = smoothstep(0.42, 1.15, p.y) * (1.0 - smoothstep(1.45, 3.35, p.y));
      float upperWisps = smoothstep(2.1, 3.8, p.y) * (1.0 - smoothstep(4.25, 5.8, p.y));
      float denseCloud = cloudSea * 0.28 * lowerDeck * (0.42 + broad * 0.82);
      float wispyCloud = cloudSea * (middleWisps * (0.12 + detail * 0.2) + upperWisps * detail * 0.035);
      float ground = groundFog * 0.22 * (1.0 - smoothstep(0.1, 0.52, p.y)) * (0.18 + billow * 0.82);
      float clearing = mix(1.0, 0.58, smoothstep(1.8, 4.8, length(p.xz - vec2(0.0, 0.25))));
      float radialDistance = length(p.xz);
      float meadowHaze = smoothstep(24.0, 34.0, radialDistance) * (1.0 - smoothstep(36.0, 40.0, radialDistance)) * step(0.01, cloudSea);
      return bounds * (denseCloud + wispyCloud * clearing + ground + meadowHaze * 0.42) * density;
    }

    vec2 intersectBox(vec3 origin, vec3 ray) {
      vec3 inverseRay = 1.0 / ray;
      vec3 nearPlane = (boxMin - origin) * inverseRay;
      vec3 farPlane = (boxMax - origin) * inverseRay;
      vec3 smaller = min(nearPlane, farPlane);
      vec3 larger = max(nearPlane, farPlane);
      return vec2(max(max(smaller.x, smaller.y), smaller.z), min(min(larger.x, larger.y), larger.z));
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (steps < 1 || groundFog + cloudSea < 0.002) {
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
      vec2 hit = intersectBox(origin, ray);
      float viewZ = cameraNear * cameraFar / ((cameraFar - cameraNear) * depth - cameraFar);
      float start = max(hit.x, 0.0);
      float finish = min(hit.y, max(cameraNear, -viewZ));
      if (finish <= start) {
        gl_FragColor = base;
        return;
      }
      float stepLength = (finish - start) / float(steps);
      float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      float transmittance = 1.0;
      vec3 scatteredLight = vec3(0.0);
      for (int i = 0; i < 24; i++) {
        if (i >= steps || transmittance < 0.035) break;
        float distanceAlongRay = start + (float(i) + jitter) * stepLength;
        vec3 p = origin + ray * distanceAlongRay;
        float localDensity = densityAt(p);
        if (localDensity < 0.002) continue;
        vec3 lightRay = normalize(lightOrigin - p);
        float lightDensity = densityAt(p + lightRay * 0.85);
        float lightTransmittance = exp(-lightDensity * 2.2);
        float forwardScatter = pow(max(dot(ray, -lightRay), 0.0), 5.0);
        float phase = mix(0.55, 2.6, forwardScatter);
        float sampleAlpha = 1.0 - exp(-localDensity * stepLength);
        vec3 light = (shadowColor * 0.18 + lightColor * lightTransmittance * phase * lightLevel * strength) * 0.5;
        if (cloudSea > 0.002) {
          vec3 cloudAmbient = mix(shadowColor, lightColor, 0.58 + forwardScatter * 0.3);
          light = mix(light, cloudAmbient * (0.78 + lightLevel * 0.22), smoothstep(0.12, 0.85, localDensity));
        }
        scatteredLight += transmittance * sampleAlpha * light;
        transmittance *= 1.0 - sampleAlpha;
      }
      float fogAmount = clamp(1.0 - transmittance, 0.0, 1.0);
      vec3 color = base.rgb * transmittance + scatteredLight;
      gl_FragColor = vec4(color, mix(base.a, 1.0, fogAmount));
    }
  `,
};
