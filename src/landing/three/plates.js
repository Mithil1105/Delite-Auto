import * as THREE from 'three';
import { PLATE } from '../config.js';
import { store } from '../store.js';

// Puts the Delite logo on the car's number plates, front and rear.
//
// The plate is not a separate object in the exported model (it is part of the joined body mesh, with no
// UVs and no textures), so, exactly like the dashboard screen in screen.js, we mount one thin plate on the
// spot (coordinates in config.js -> PLATE). It is parented to the same glTF node as the body, so it follows
// every transform of the car: the landing scroll, the orbit on /product, the exit slide.
// Both plates share ONE texture, material and geometry, so the cost is a single 2048 px canvas.

const TEX_W = 2048;
const FACE = '#0b0b0d'; // plate colour: the same near-black as the car's own plate panel

function drawPlate(ctx, w, h, logo) {
  ctx.fillStyle = FACE;
  ctx.fillRect(0, 0, w, h);

  // thin inset border, like a real plate
  const inset = h * 0.07;
  const r = h * 0.1;
  ctx.strokeStyle = 'rgba(236,232,223,0.5)';
  ctx.lineWidth = h * 0.024;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, r);
  else ctx.rect(inset, inset, w - inset * 2, h - inset * 2); // older browsers: square corners
  ctx.stroke();

  // the logo, centred and as large as fits inside the border without distorting it
  if (!logo) return;
  const scale = Math.min((w - inset * 2 - h * 0.5) / logo.naturalWidth, (h * 0.76) / logo.naturalHeight);
  const lw = logo.naturalWidth * scale;
  const lh = logo.naturalHeight * scale;
  ctx.drawImage(logo, (w - lw) / 2, (h - lh) / 2, lw, lh);
}

// Resolves to null if the file cannot be loaded, which leaves a blank plate.
function loadLogo() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn('[plates] could not load', PLATE.logo);
      resolve(null);
    };
    img.src = PLATE.logo;
  });
}

async function buildTexture() {
  const logo = await loadLogo();
  const h = Math.round((TEX_W * PLATE.height) / PLATE.width);
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = h;
  drawPlate(c.getContext('2d'), TEX_W, h, logo);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// Mount one plate on `host`. Local frame of the plate: +Z = the way it faces, +Y = up, +X = to the right as
// seen by someone standing in front of it (so the text is never mirrored).
function mount(host, spot, geo, materials, name) {
  const n = new THREE.Vector3(...spot.normal).normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(...PLATE.up), n).normalize();
  const up = new THREE.Vector3().crossVectors(n, right); // true "up" of a plate that leans with its surface
  const mesh = new THREE.Mesh(geo, materials);
  mesh.name = name;
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
  // back of the plate 1 mm inside the surface it is mounted on, so there is never a gap
  mesh.position.set(...spot.at).addScaledVector(n, PLATE.depth / 2 - 0.001);
  host.add(mesh);
}

export function addPlates(root) {
  const host = PLATE.hosts.map((n) => root.getObjectByName(n)).find(Boolean);
  if (!host) {
    console.warn('[plates] no host node found, tried:', PLATE.hosts.join(', '));
    return;
  }
  // idempotent: replace plates from an earlier call
  host.children.filter((o) => o.name.startsWith('number-plate')).forEach((o) => host.remove(o));

  const side = new THREE.MeshStandardMaterial({ color: FACE, roughness: 0.5, metalness: 0 });
  const face = new THREE.MeshStandardMaterial({ color: FACE, roughness: 0.4, metalness: 0, envMapIntensity: 0.8 });
  // BoxGeometry face order: +x, -x, +y, -y, +z (the front of the plate, gets the logo), -z
  const materials = [side, side, side, side, face, side];
  const geo = new THREE.BoxGeometry(PLATE.width, PLATE.height, PLATE.depth);

  mount(host, PLATE.front, geo, materials, 'number-plate-front');
  mount(host, PLATE.rear, geo, materials, 'number-plate-rear');

  buildTexture().then((tex) => {
    face.map = tex;
    face.color.set(0xffffff);
    face.needsUpdate = true;
    store.invalidate();
  });
}
