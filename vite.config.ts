import { defineConfig } from 'vite';

export default defineConfig({
  // Pre-bundle lazy 3D dependencies so first entry never reloads and loses held notes/audio.
  optimizeDeps: { include: ['three', 'three/addons/loaders/GLTFLoader.js', 'three/addons/environments/RoomEnvironment.js'] },
});
