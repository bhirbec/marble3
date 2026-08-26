import * as THREE from 'three';

// Procedural demo meshes — example content, not engine code.

export function RomanescoBroccoli(_level: number, scale: number = 1, maxLevel: number = 3): THREE.Mesh {
  // Explicitly define the type for positions
  const positions: number[] = [];

  function addSphere(x: number, y: number, z: number, size: number, level: number): void {
    const sphereGeometry = new THREE.SphereGeometry(size, 8, 6);
    const vertices = sphereGeometry.attributes.position.array;

    // Translate vertices and add to positions array
    for (let i = 0; i < vertices.length; i += 3) {
      positions.push(vertices[i] + x, vertices[i + 1] + y, vertices[i + 2] + z);
    }

    if (level < maxLevel) {
      const newSize = size / 2;
      addSphere(x + size, y, z, newSize, level + 1);
      addSphere(x - size, y, z, newSize, level + 1);
      addSphere(x, y + size, z, newSize, level + 1);
      addSphere(x, y - size, z, newSize, level + 1);
      addSphere(x, y, z + size, newSize, level + 1);
      addSphere(x, y, z - size, newSize, level + 1);
    }
  }

  addSphere(0, 0, 0, scale, 0);

  // Create the merged geometry
  const mergedGeometry = new THREE.BufferGeometry();
  mergedGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));

  const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true });
  return new THREE.Mesh(mergedGeometry, material);
}

// Menger sponge (does not work)
export function MengerSponge(level: number, size: number): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(size, size, size);
  const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true });
  const sponge = new THREE.Mesh();

  if (level === 0) {
    return new THREE.Mesh(geometry, material);
  }

  const newSize = size / 3;
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 1) {
          const child = MengerSponge(level - 1, newSize);
          child.position.set(x * newSize, y * newSize, z * newSize);
          sponge.add(child);
        }
      }
    }
  }

  return sponge;
}
