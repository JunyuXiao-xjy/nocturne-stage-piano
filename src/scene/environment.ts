import * as THREE from 'three';

export type StageEnvironment = { generator: THREE.PMREMGenerator; target: THREE.WebGLRenderTarget };

/** Local procedural reflection scene: velvet-red panels, warm source and dark floor. */
export function createStageEnvironment(renderer: THREE.WebGLRenderer): StageEnvironment {
  const generator = new THREE.PMREMGenerator(renderer);
  const probe = new THREE.Scene();
  probe.background = new THREE.Color('#10090a');
  const addPanel = (color: string, position: THREE.Vector3, size: [number, number], rotationY = 0) => {
    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
    mesh.position.copy(position); mesh.rotation.y = rotationY; probe.add(mesh);
  };
  addPanel('#65101a', new THREE.Vector3(-4.5, 2.8, -3.8), [5.5, 5.4], 0.12);
  addPanel('#8c1722', new THREE.Vector3(4.5, 2.8, -3.8), [5.5, 5.4], -0.12);
  addPanel('#421018', new THREE.Vector3(-5.7, 2.6, 0), [5.4, 5.1], Math.PI / 2.2);
  addPanel('#53111a', new THREE.Vector3(5.7, 2.6, 0), [5.4, 5.1], -Math.PI / 2.2);
  addPanel('#f0bf78', new THREE.Vector3(0, 7.5, 0.2), [3.2, 1.6], 0);
  const darkFloor = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.MeshBasicMaterial({ color: '#211514', side: THREE.DoubleSide }));
  darkFloor.rotation.x = -Math.PI / 2;
  darkFloor.position.y = -0.05;
  probe.add(darkFloor);
  const target = generator.fromScene(probe, 0.04);
  probe.traverse(object => {
    if (object instanceof THREE.Mesh) { object.geometry.dispose(); (object.material as THREE.Material).dispose(); }
  });
  return { generator, target };
}
