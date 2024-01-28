import * as THREE from 'three';
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import Stats from 'three/examples/jsm/libs/stats.module.js';

import { World } from './world';

export const createEngine = (world: World) : HTMLElement => {  
  // Set the renderer and background color
  const renderer = new THREE.WebGLRenderer({ antialias: true});
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);  
  renderer.setClearColor(0x252525); // RGB(37, 37, 37) in hexadecimal
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Set the camera
  const halfTerrainSize = Math.floor(world.terrain.width / 2.0);
  const orbitCamera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 4000);
  orbitCamera.position.set(0, 15, halfTerrainSize)

  // Create the orbit controls
  const orbit = new OrbitControls(orbitCamera, renderer.domElement);
  orbit.target.set(halfTerrainSize, 0, halfTerrainSize);
  orbit.update();
  
  // TODO: does the player need to be associated with the world?
  const player = world.player;
    
  // Add stats
  const stats = new Stats();

  // Render the scene  
  let previousTime = performance.now();
  renderer.setAnimationLoop(() => {
    let currentTime = performance.now();  
    let delta = (currentTime - previousTime) / 1000;
    
    world.update(delta);
    stats.update();

    const cam = player.controls.isLocked ? player.camera : orbitCamera;
    renderer.render(world.scene, cam);

    previousTime = currentTime;
  });

  // Handle window resize events
  window.addEventListener('resize', function() {
    orbitCamera.aspect = window.innerWidth / window.innerHeight;
    orbitCamera.updateProjectionMatrix();
    player.camera.aspect = window.innerWidth / window.innerHeight;
    player.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // Wrap the game in a div
  const div = document.createElement('div');
  div.style.position = 'absolute';
  div.style.width = '100%';
  div.style.height = '100%';
  div.style.top = '0';
  div.style.left = '0';
  // div.style.zIndex = '0';

  div.appendChild(renderer.domElement);
  // div.appendChild(stats.dom);

  return div;
};
