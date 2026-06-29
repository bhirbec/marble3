import * as THREE from 'three';

// Sphere
export function Sphere(_radius: number, _widthSegments: number, _heightSegments: number): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();

  // Hard-coded vertices for an icosahedron
  const t = (1 + Math.sqrt(5)) / 2;
  const vertices = [
    -1,  t,  0,
     1,  t,  0,
    -1, -t,  0,
     1, -t,  0,
     0, -1,  t,
     0,  1,  t,
     0, -1, -t,
     0,  1, -t,
     t,  0, -1,
     t,  0,  1,
    -t,  0, -1,
    -t,  0,  1
  ];

  // Hard-coded indices for the faces of the icosahedron
  const indices = [
    0, 11, 5,
    0, 5, 1,
    0, 1, 7,
    0, 7, 10,
    0, 10, 11,
    1, 5, 9,
    5, 11, 4,
    11, 10, 2,
    10, 7, 6,
    7, 1, 8,
    3, 9, 4,
    3, 4, 2,
    3, 2, 6,
    3, 6, 8,
    3, 8, 9,
    4, 9, 5,
    2, 4, 11,
    6, 2, 10,
    8, 6, 7,
    9, 8, 1
  ];

  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true });
  return new THREE.Mesh(geometry, material);
}

// Torus
export function Torus(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();

  // Define the torus parameters
  const radius = 5;
  const tubeRadius = 1.5;
  const radialSegments = 8;
  const tubularSegments = 24;

  // Vertices and indices arrays
  const vertices = [];
  const indices = [];

  for (let j = 0; j <= radialSegments; j++) {
    for (let i = 0; i <= tubularSegments; i++) {
      const u = (i / tubularSegments) * 2 * Math.PI;
      const v = (j / radialSegments) * 2 * Math.PI;

      const x = (radius + tubeRadius * Math.cos(v)) * Math.cos(u);
      const y = (radius + tubeRadius * Math.cos(v)) * Math.sin(u);
      const z = tubeRadius * Math.sin(v);

      vertices.push(x, y, z);
    }
  }

  for (let j = 1; j <= radialSegments; j++) {
    for (let i = 1; i <= tubularSegments; i++) {
      const a = (tubularSegments + 1) * j + i - 1;
      const b = (tubularSegments + 1) * (j - 1) + i - 1;
      const c = (tubularSegments + 1) * (j - 1) + i;
      const d = (tubularSegments + 1) * j + i;

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true });
  return new THREE.Mesh(geometry, material);
}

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
