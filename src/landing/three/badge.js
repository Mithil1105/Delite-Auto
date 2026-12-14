import * as THREE from 'three';
import { BADGE } from '../config.js';
import { BADGE_SHAPE } from '../data/badgeShape.js';
import { store } from '../store.js';

// The Delite "D" badge on the steering wheel and on the front grille (both the landing car and the explorer).
//
// It is a real solid: the outline of the logo picture (data/badgeShape.js) is extruded with a small bevel, the
// picture is its face and the sides are chrome, so it catches the light and holds up from any angle.
//
// On the steering wheel the maker's logo that was modelled there is taken away first, and the oval hole the hub
// cover had behind it is closed with the same leather. The hub cover itself is modelled inside out, so it is
// turned the right way out too. All coordinates are in config.js -> BADGE.

const UP = new THREE.Vector3(0, 0, -1); // "up" in the model's mesh coordinates

/** Collapses the maker's logo triangles. They keep their places in the index, which the X-ray data relies on. */
export function removeMakerLogo(root) {
  const { materials, box } = BADGE.wheel.replaces;
  const [lo, hi] = box;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry.index || !materials.includes(o.material?.name)) return;
    const pos = o.geometry.attributes.position;
    const index = o.geometry.index;
    const inside = (i) =>
      pos.getX(i) > lo[0] && pos.getX(i) < hi[0] && pos.getY(i) > lo[1] && pos.getY(i) < hi[1] && pos.getZ(i) > lo[2] && pos.getZ(i) < hi[2];
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t);
      if (inside(a) && inside(index.getX(t + 1)) && inside(index.getX(t + 2))) {
        index.setX(t + 1, a);
        index.setX(t + 2, a);
        index.needsUpdate = true;
      }
    }
  });
}

// the mesh of `material` that has a vertex on the hole's edge, and that vertex for every edge point
function findEdge(host, material, edge) {
  const meshes = [];
  host.traverse((o) => o.isMesh && o.material?.name === material && meshes.push(o));
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    const nearest = edge.map(() => ({ i: -1, d: 1e-6 })); // within 1 mm
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      for (let k = 0; k < edge.length; k++) {
        const d = v.distanceToSquared(edge[k]);
        if (d < nearest[k].d) nearest[k] = { i, d };
      }
    }
    if (nearest.every((n) => n.i >= 0)) return { mesh, ids: nearest.map((n) => n.i) };
  }
  return null;
}

// The hub cover faces into the wheel: the landing car draws front faces only, so it never showed it (you looked
// through to the black parts behind, and the new leather would float there alone). This turns that one piece, the
// one the hole's edge belongs to, the right way out. Nothing happens if a corrected model already faces out.
function turnHubOut(geo, seeds, out, centre, reach = 0.1) {
  const pos = geo.attributes.position;
  const normal = geo.attributes.normal;
  const index = geo.index;
  const v = new THREE.Vector3();
  if (seeds.reduce((sum, i) => sum + v.fromBufferAttribute(normal, i).dot(out), 0) >= 0) return;

  // connected pieces among the triangles near the wheel's centre; corners at the same spot count as one
  const spots = new Map();
  const parent = [];
  const spot = (i) => {
    const key = `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
    let id = spots.get(key);
    if (id === undefined) {
      id = parent.push(parent.length) - 1;
      spots.set(key, id);
    }
    return id;
  };
  const find = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const near = (i) => v.fromBufferAttribute(pos, i).distanceToSquared(centre) < reach * reach;
  const tris = [];
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (!corners.every(near)) continue;
    const [a, b, c] = corners.map(spot);
    parent[find(b)] = find(a);
    parent[find(c)] = find(a);
    tris.push({ t, corners, a });
  }
  const hub = new Set(seeds.map((i) => find(spot(i))));

  const turned = new Set();
  for (const { t, corners, a } of tris) {
    if (!hub.has(find(a))) continue;
    // the triangle keeps its place in the index (the X-ray data relies on that), only its winding changes
    index.setX(t + 1, corners[2]);
    index.setX(t + 2, corners[1]);
    corners.forEach((i) => turned.add(i));
  }
  for (const i of turned) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  index.needsUpdate = true;
  normal.needsUpdate = true;
}

// a slightly domed cover over the hole, in the hub's own leather: rings from the edge in to the middle
function patchHole(host, spot) {
  const { material, edge, dome } = spot.patch;
  const points = edge.map((p) => new THREE.Vector3(...p));
  const found = findEdge(host, material, points);
  if (!found) {
    console.warn('[badge] the hole behind the old logo was not found; is this a different model?');
    return;
  }
  const source = found.mesh.geometry.attributes;
  const out = new THREE.Vector3(...spot.normal).normalize();
  const centre = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length);
  const n = points.length;
  const RINGS = 5;
  turnHubOut(found.mesh.geometry, found.ids, out, centre); // before the edge normals are copied below

  const positions = [];
  for (let r = 0; r < RINGS; r++) {
    const t = r / RINGS;
    for (const p of points) {
      const q = p.clone().lerp(centre, t).addScaledVector(out, dome * Math.sin((t * Math.PI) / 2));
      positions.push(q.x, q.y, q.z);
    }
  }
  const top = centre.clone().addScaledVector(out, dome);
  positions.push(top.x, top.y, top.z);

  const index = [];
  for (let r = 0; r < RINGS; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i;
      const b = r * n + ((i + 1) % n);
      if (r === RINGS - 1) index.push(a, b, RINGS * n);
      else index.push(a, b, b + n, a, b + n, a + n);
    }
  }
  // the edge may run either way round: the cover must face the driver
  const at = (i) => new THREE.Vector3().fromArray(positions, index[i] * 3);
  const facing = new THREE.Vector3().subVectors(at(1), at(0)).cross(new THREE.Vector3().subVectors(at(2), at(0)));
  if (facing.dot(out) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // the edge takes the hub's own normals, so no seam shows where they meet
  const normal = geo.attributes.normal;
  found.ids.forEach((id, i) => normal.setXYZ(i, source.normal.getX(id), source.normal.getY(id), source.normal.getZ(id)));

  // the leather's colour is baked into the vertices: carry it inward from the edge
  if (source.color) {
    const size = source.color.itemSize;
    const edgeColours = found.ids.map((id) => Array.from({ length: size }, (_, c) => source.color.getComponent(id, c)));
    const mean = Array.from({ length: size }, (_, c) => edgeColours.reduce((s, col) => s + col[c], 0) / n);
    const colours = [];
    for (let r = 0; r < RINGS; r++) {
      for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) colours.push(THREE.MathUtils.lerp(edgeColours[i][c], mean[c], r / RINGS));
    }
    colours.push(...mean);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, size));
  }

  const mesh = new THREE.Mesh(geo, found.mesh.material); // the very same leather
  mesh.name = 'badge-backing';
  found.mesh.parent.add(mesh);
}

function badgeGeometry({ height, thickness, bevel }) {
  const width = height * BADGE_SHAPE.aspect;
  const points = (flat) => {
    const list = [];
    for (let i = 0; i < flat.length; i += 2) list.push(new THREE.Vector2((flat[i] - 0.5) * width, (flat[i + 1] - 0.5) * height));
    return list;
  };
  const shape = new THREE.Shape(points(BADGE_SHAPE.outline));
  shape.holes = BADGE_SHAPE.holes.map((hole) => new THREE.Path(points(hole)));
  // the picture lies flat over the face
  const uv = (v, i) => new THREE.Vector2(v[i * 3] / width + 0.5, v[i * 3 + 1] / height + 0.5);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel, // bevel inward: the outline stays exactly the logo's
    bevelSegments: 3,
    UVGenerator: {
      generateTopUV: (g, v, a, b, c) => [uv(v, a), uv(v, b), uv(v, c)],
      generateSideWallUV: (g, v, a, b, c, d) => [uv(v, a), uv(v, b), uv(v, c), uv(v, d)],
    },
  });
  geo.translate(0, 0, bevel); // the back of the badge at z = 0
  return geo;
}

function badgeMaterials() {
  const picture = new THREE.TextureLoader().load(
    BADGE.image,
    () => store.invalidate(),
    undefined,
    () => console.warn('[badge] could not load', BADGE.image)
  );
  picture.colorSpace = THREE.SRGBColorSpace;
  picture.anisotropy = 16;
  // [face, sides]. Part of the picture is emitted so the badge still reads in the dim cabin.
  const face = new THREE.MeshStandardMaterial({
    name: 'delite-badge-face',
    map: picture,
    emissive: 0xffffff,
    emissiveMap: picture,
    emissiveIntensity: 0.22,
    metalness: 0.5,
    roughness: 0.3,
  });
  const side = new THREE.MeshStandardMaterial({ name: 'delite-badge-side', color: 0xc9ccd2, metalness: 1, roughness: 0.22 });
  return [face, side];
}

function mount(host, spot, materials, name) {
  const n = new THREE.Vector3(...spot.normal).normalize();
  const right = new THREE.Vector3().crossVectors(UP, n).normalize(); // as seen by someone facing the badge
  const up = new THREE.Vector3().crossVectors(n, right);
  const mesh = new THREE.Mesh(badgeGeometry(spot), materials);
  mesh.name = name;
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
  mesh.position.set(...spot.at);
  host.add(mesh);
}

/** Call after removeMakerLogo(). Both badges share one picture and material. */
export function addBadges(root) {
  const materials = badgeMaterials();
  for (const [name, spot] of [['badge-wheel', BADGE.wheel], ['badge-front', BADGE.front]]) {
    const host = spot.hosts.map((h) => root.getObjectByName(h)).find(Boolean);
    if (!host) {
      console.warn(`[badge] no host node found for ${name}, tried:`, spot.hosts.join(', '));
      continue;
    }
    if (spot.patch) patchHole(host, spot);
    mount(host, spot, materials, name);
  }
}
