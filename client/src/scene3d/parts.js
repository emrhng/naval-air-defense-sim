import * as T from 'three';

export const paint = color => new T.MeshStandardMaterial({ color, roughness: .65, metalness: .18 });
export const light = color => new T.MeshBasicMaterial({ color });

export function place(parent, object, x = 0, y = 0, z = 0) {
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

export function mesh(parent, geometry, material, ...position) {
  return place(parent, new T.Mesh(geometry, material), ...position);
}

export function box(parent, material, x, y, z, w, h, d) {
  return mesh(parent, new T.BoxGeometry(w, h, d), material, x, y, z);
}

export function drum(parent, material, x, y, z, radius, height, base = radius) {
  return mesh(parent, new T.CylinderGeometry(radius, base, height, 16), material, x, y, z);
}

// Simetrik yatay kesitler, her istasyon için [z, yarı genişlik].
export function hull(parent, material, sections, bottom, top, taper = 1) {
  const vertices = [];
  const quad = (a, b, c, d) => vertices.push(...a, ...b, ...c, ...a, ...c, ...d);
  const rings = sections.map(([z, w]) => [
    [-w*taper,bottom,z], [w*taper,bottom,z], [w,top,z], [-w,top,z],
  ]);
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i-1], b = rings[i];
    for (let j = 0; j < 4; j++) {
      const k = (j+1)%4;
      quad(a[j],a[k],b[k],b[j]);
    }
  }
  quad(...rings[0].slice().reverse());
  quad(...rings.at(-1));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return mesh(parent, geometry, material);
}

export function release(root) {
  const resources = new Set();
  root.traverse(object => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
  });
  for (const resource of resources) resource.dispose();
  root.removeFromParent();
}
