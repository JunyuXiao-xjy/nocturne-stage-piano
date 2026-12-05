import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/** CC0 HDRI reflection probe. The procedural probe remains the fallback. */
export async function loadHdriReflection(
  pmrem: THREE.PMREMGenerator,
  url: string,
): Promise<THREE.WebGLRenderTarget> {
  const texture = await new HDRLoader().loadAsync(url);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  try {
    return pmrem.fromEquirectangular(texture);
  } finally {
    texture.dispose();
  }
}
