import * as THREE from 'three';

// Sphere
export function Sphere(radius: number, widthSegments: number, heightSegments: number): THREE.Mesh {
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

// Klein bottle
export function KleinBottle(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();

  // Klein Bottle parameters
  const segments = 12;
  const tube = 1.5;
  const vertices = [];

  for (let i = 0; i <= segments; i++) {
    const v = (i / segments) * Math.PI * 2; // v goes from 0 to 2PI

    for (let j = 0; j <= segments; j++) {
      const u = (j / segments) * Math.PI * 2; // u goes from 0 to 2PI

      // Klein Bottle equation in 3D
      const x = -2 / 15 * Math.cos(u) * (3 * Math.cos(v) - 30 * Math.sin(u) + 90 * Math.pow(Math.cos(u), 4) * Math.sin(u) * Math.sin(u)) * Math.sin(v) +
                Math.sin(u) * Math.sin(v);
      const y = -1 / 15 * Math.sin(u) * (3 * Math.cos(v) - 3 * Math.pow(Math.cos(u), 2) * Math.cos(v) - 48 * Math.pow(Math.cos(u), 4) * Math.cos(v) +
                48 * Math.pow(Math.cos(u), 6) * Math.cos(v) - 60 * Math.sin(u) + 5 * Math.cos(u) * Math.sin(u) - 5 * Math.pow(Math.cos(u), 3) * Math.sin(u) -
                80 * Math.pow(Math.cos(u), 5) * Math.sin(u) + 80 * Math.pow(Math.cos(u), 7) * Math.sin(u)) +
                15 * Math.cos(u) * Math.cos(v) * Math.sin(u);
      const z = 2 / 15 * (3 + 5 * Math.cos(u) * Math.sin(u)) * Math.sin(v);

      vertices.push(tube * x, tube * y, tube * z);
    }
  }

  // Indices
  const indices = [];
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + (j + 1);
      const b = i * (segments + 1) + j;
      const c = (i + 1) * (segments + 1) + j;
      const d = (i + 1) * (segments + 1) + (j + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  geometry.setIndex(indices);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();

  const material = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });
  return new THREE.Mesh(geometry, material);
}


export function RomanescoBroccoli(level: number, scale: number = 1, maxLevel: number = 3): THREE.Mesh {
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

// Mandelbrot set
export function Mandelbrot(width: number, height: number): THREE.Mesh {
  const texture = generateMandelbrotTexture(width, height);
  const geometry = new THREE.PlaneGeometry(width, height);
  const material = new THREE.MeshBasicMaterial({ map: texture });
  return new THREE.Mesh(geometry, material);
}

function generateMandelbrotTexture(width: number, height: number): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Unable to get canvas context');
  }

  const imgData = ctx.createImageData(width, height);
  const maxIter = 100;
  const zoom = 150;

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let a = (x - width / 2) / zoom;
      let b = (y - height / 2) / zoom;
      const ca = a;
      const cb = b;
      let n = 0;

      while (n < maxIter) {
        const aa = a * a - b * b;
        const bb = 2 * a * b;
        a = aa + ca;
        b = bb + cb;

        if (Math.abs(a + b) > 16) {
          break;
        }
        n++;
      }

      const pix = (x + y * width) * 4;
      const norm = map(n, 0, maxIter, 0, 1);
      const bright = map(Math.sqrt(norm), 0, 1, 0, 255);
      if (n === maxIter) {
        imgData.data[pix + 0] = 0;
        imgData.data[pix + 1] = 0;
        imgData.data[pix + 2] = 0;
      } else {
        imgData.data[pix + 0] = bright;
        imgData.data[pix + 1] = bright;
        imgData.data[pix + 2] = 255;
      }
      imgData.data[pix + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const texture = new THREE.Texture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function map(value: number, start1: number, stop1: number, start2: number, stop2: number): number {
  return start2 + (stop2 - start2) * ((value - start1) / (stop1 - start1));
}

// Dragon curve
export function DragonCurve(iterations: number, scale: number = 1): THREE.Line {
  let dragonCurvePoints = [new THREE.Vector2(0, 0), new THREE.Vector2(scale, 0)];

  for (let i = 0; i < iterations; i++) {
    const len = dragonCurvePoints.length;
    const lastPoint = dragonCurvePoints[len - 1];

    for (let j = len - 2; j >= 0; j--) {
      const point = dragonCurvePoints[j];
      const dx = lastPoint.x - point.x;
      const dy = lastPoint.y - point.y;

      let newPoint = new THREE.Vector2();
      if (j % 2 === 0) {
        newPoint.x = lastPoint.x - dy;
        newPoint.y = lastPoint.y + dx;
      } else {
        newPoint.x = lastPoint.x + dy;
        newPoint.y = lastPoint.y - dx;
      }

      dragonCurvePoints.push(newPoint);
    }
  }

  // This is a basic approximation and will include some inner segments
  const geometry = new THREE.BufferGeometry().setFromPoints(dragonCurvePoints);
  const material = new THREE.LineBasicMaterial({ color: 0x0000ff });
  return new THREE.Line(geometry, material);
}

