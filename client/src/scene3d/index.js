// 3D Deniz, Gemi ve Uçaksavar Sahnesi (Başlangıç İskeleti)
// Sorumlu: Yusuf Kaan (docs/roles/yusuf-kaan.md)
// Sözleşme: docs/PROTOCOL.md Bölüm 5

import * as THREE from 'three';

export function createScene3D(containerElement) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x061320);

  const camera = new THREE.PerspectiveCamera(
    55,
    Math.max(1, containerElement.clientWidth) / Math.max(1, containerElement.clientHeight),
    0.5,
    3000
  );
  camera.position.set(28, 22, 42);
  camera.lookAt(0, 6, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(containerElement.clientWidth || 640, containerElement.clientHeight || 480);
  containerElement.innerHTML = '';
  containerElement.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0x88bbee, 0.7));
  const sun = new THREE.DirectionalLight(0xffffff, 1.2);
  sun.position.set(80, 120, 60);
  scene.add(sun);

  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(2000, 2000, 24, 24),
    new THREE.MeshStandardMaterial({ color: 0x0a3454, wireframe: true })
  );
  sea.rotation.x = -Math.PI / 2;
  scene.add(sea);

  const shipGroup = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(10, 4, 34),
    new THREE.MeshStandardMaterial({ color: 0x4b5d6b })
  );
  hull.position.y = 2;
  shipGroup.add(hull);
  scene.add(shipGroup);

  let rafId = 0;
  function animate() {
    rafId = requestAnimationFrame(animate);
    renderer.render(scene, camera);
  }
  animate();

  return {
    update(state) {
      if (!state?.ship) return;
      shipGroup.rotation.x = (state.ship.pitchDeg * Math.PI) / 180;
      shipGroup.rotation.z = -(state.ship.rollDeg * Math.PI) / 180;
    },
    setCamera(mode) {
      if (mode === 'deck') camera.position.set(0, 11, 14);
      else if (mode === 'turret') camera.position.set(0, 9, -2);
      else camera.position.set(28, 22, 42);
      camera.lookAt(0, 6, -4);
    },
    resize() {
      const w = containerElement.clientWidth || 640;
      const h = containerElement.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    },
    dispose() {
      cancelAnimationFrame(rafId);
      renderer.dispose();
    },
  };
}
