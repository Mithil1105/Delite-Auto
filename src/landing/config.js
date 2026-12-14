// Central tuning file for the 3D scroll choreography.
export const BRAND = 'Delite';
// White for dark backgrounds, blue for light ones. Both are cropped to the same box so they cross-fade in place.
export const LOGO = { white: '/images/brand/delite-logo-white.png', blue: '/images/brand/delite-logo-blue.png' };
export const CAR_LENGTH = 4.6; // every model is normalised to this length (world units)

const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

// How your model is oriented when exported. If the car faces the wrong way on the
// hero section, open the site with ?flip=1 (or ?yaw=90 / ?yaw=-90). If it lies on
// its side, try ?up=z. Once you know the right values, hard-code them here.
export const MODEL = {
  up: q.get('up') || 'y', // 'y' | 'z'
  flip: q.get('flip') === '1', // rotate 180° about the vertical axis
  yawDeg: Number(q.get('yaw') || 0), // extra rotation about the vertical axis
  forceFrontSide: q.get('double') !== '1', // required for the interior fly-through

  // Clean-up of stray objects that were exported together with the car. Names are the
  // glTF node names with dots removed ("Cube.007" -> "Cube007", "model_2.001" -> "model_2001").
  hide: /^(cube|plane|floor|ground|stand|plate|backdrop)/i, // never show these
  // If the file holds the car twice (e.g. split parts + a joined copy) list the one to
  // keep. Ignored automatically when nothing matches, so a clean single-car export works.
  keepOnly: ['model_2001'],
};

// Fix individual materials by their Blender material name, e.g.
//   'Material.009': { color: '#c9ccd1', metalness: 0.9, roughness: 0.25 }
//   'Material.001': { glass: true }
// (In dev, type  [...window.__mats]  in the browser console to list the names.)
export const MATERIAL_OVERRIDES = {};

// Outer paint whose faces are partly flipped in the exported model (e.g. the tailgate skin).
// Back-face culling would make those patches vanish and show the panel behind; drawing
// both sides fixes it without affecting the rest of the car or the interior view.
export const DOUBLE_SIDED_MATERIALS = ['Material.013', 'Material.003'];

// The dashboard display. Corners are in the exported mesh's own coordinates (read from the
// 2-triangle panel of Material.004), listed as the driver sees them: top-left, top-right,
// bottom-right, bottom-left. `faces` is the direction the picture must face (rear of the car),
// `lift` raises it 1.2 mm off the panel, `brightness` is how strongly the screen emits.
export const SCREEN = {
  host: 'model_2001',
  corners: [
    [0.1084, 0.7462, -1.2889],
    [-0.1212, 0.7461, -1.2879],
    [-0.1212, 0.7289, -1.159],
    [0.1103, 0.7289, -1.159],
  ],
  // the glossy glass sheet over the display is removed inside this box (raw mesh coordinates)
  glassMaterial: 'Material',
  glassBox: [[-0.15, 0.715, -1.31], [0.14, 0.77, -1.13]],
  faces: [0, -1, 0],
  lift: 0.0012,
  brightness: 0.95,
};

// Number plates, front and rear, carrying the Delite logo (see three/plates.js).
// All numbers are in the exported mesh's own coordinates (metres; +Y = towards the front of the car,
// -Z = up), the same space as SCREEN above. `at` is a point on the surface the plate is mounted on,
// `normal` is the direction the plate faces. The front plate sits exactly on the flat panel of the bumper
// (0.517 x 0.091 m, read from the mesh). The tailgate only has a plate-shaped recess, no plate, so the
// rear one is mounted in that recess, same size and finish as the front.
export const PLATE = {
  logo: LOGO.white, // drawn centred on the dark plate
  hosts: ['model_2001', 'ghost_body'], // glTF node that carries the body: landing model / separate-parts model
  width: 0.514,
  height: 0.088,
  depth: 0.006, // how far the plate stands off the car
  up: [0, 0, -1],
  front: { at: [-0.0055, 2.373, -0.5315], normal: [0, 1, 0] },
  // the recess floor is a flat panel leaning back ~12.7 degrees, so the rear plate leans with it
  rear: { at: [-0.0055, -2.331, -0.935], normal: [0, -0.976, -0.2197] },
};

// The Delite "D" badge on the steering wheel and the front grille (three/badge.js). Mesh coordinates, like PLATE.
// `at` is where the back of the badge sits and `normal` the way it faces; sizes are in metres.
export const BADGE = {
  image: '/images/brand/delite-badge.webp',
  wheel: {
    hosts: ['model_2001', 'steering'], // landing model / separate-parts model
    // the maker's logo modelled on the hub (chrome rings and black inlays): these materials' triangles in the box
    replaces: { materials: ['Material.002', 'Material.009'], box: [[-0.3835, 0.4825, -1.1325], [-0.318, 0.506, -1.0928]] },
    // the hub cover is cut out behind it: its edge, closed with the same leather, raised by `dome` in the middle
    patch: {
      material: 'Material.005',
      dome: 0.0027,
      edge: [
        [-0.3209, 0.4906, -1.1057], [-0.3252, 0.4886, -1.1011], [-0.3355, 0.4865, -1.096], [-0.3479, 0.4857, -1.0934],
        [-0.3567, 0.4859, -1.0936], [-0.3679, 0.4872, -1.0962], [-0.3737, 0.4886, -1.099], [-0.3799, 0.4913, -1.1046],
        [-0.3828, 0.4952, -1.112], [-0.3819, 0.4982, -1.117], [-0.3759, 0.5029, -1.1239], [-0.362, 0.5068, -1.1293],
        [-0.344, 0.507, -1.1301], [-0.3308, 0.5045, -1.1272], [-0.3226, 0.5005, -1.1223], [-0.3194, 0.4965, -1.1164],
        [-0.3191, 0.4927, -1.1099],
      ],
    },
    at: [-0.3502, 0.4917, -1.113],
    normal: [-0.019, -0.866, -0.5],
    height: 0.044, // the same visual size as the logo it replaces
    thickness: 0.004,
    bevel: 0.0008,
  },
  // inside the grille's oval
  front: {
    hosts: ['model_2001', 'front_grille'],
    at: [-0.0078, 2.3714, -0.872],
    normal: [-0.003, 0.998, -0.058],
    height: 0.1,
    thickness: 0.007,
    bevel: 0.0015,
  },
};

// The top-view section (index 2) shows the whole car as X-ray glass with only the carpet solid (three/xray.js).
// Nothing to switch: the X-ray fades in over rampIn and out over rampOut, in fractional section units, so the
// car is fully solid again before the camera flies into the cabin (section 3).
export const XRAY = { section: 2, rampIn: [1.3, 1.85], rampOut: [2.15, 2.6] };

// Shop-the-interior pins. `p` is a point on the car in the page's car space (front = +X, up = +Y,
// right = +Z). They are projected through the live camera every frame, so they stay glued to the
// part while the camera flies in. `side` is where the product label opens.
export const HOTSPOTS = [
  { id: 'screen', odooId: 288, label: 'Smart GPS Head Unit', p: [0.746, 1.22, 0.007], side: 'right' },
  { id: 'seat', odooId: 418, label: 'Seat Covers', p: [-0.095, 1.133, 0.329], side: 'left' },
  { id: 'wheel', odooId: 344, label: 'Steering Handle', p: [0.581, 1.099, 0.285], side: 'right' },
];

// Materials that are real leather (the seats). They get a procedural pebbled-leather
// shader in three/leather.js. tileMetres = size of one grain tile, bump = grain depth.
// (leave {} for the defaults; options: tileMetres, bump, creaseDark, roughVar, tint)
export const LEATHER_MATERIALS = { 'Material.005': {} };

// Materials whose procedural colour was baked into vertex colours (see
// tools/blender_fix_procedural.py). The exporter writes COLOR_0 on every part; only these
// should use it, otherwise e.g. the red tail-lights would be multiplied by themselves.
export const VERTEX_COLOR_MATERIALS = [
  'Material.003', 'Material.004', 'Material.005', 'Material.007', 'Material.009', 'Material.011',
];

const D = Math.PI / 180;

// Camera "orbits" the car (car stays at the origin, front = +X, right side = +Z).
//  az   : degrees around the car  (0 = right side, 90 = front, -90 = back)
//  el   : degrees above horizon   (90 = straight down)
//  dist : camera distance to target
//  t*   : look-at target
//  sx/sy: where the car sits on screen, as a fraction of viewport (+x right, +y up)
export const KEYS = [
  // 0 · hero — side view, low and centred
  { az: 0, el: 4, dist: 10, fov: 28, tx: 0, ty: 0.85, tz: 0, sx: 0, sy: -0.22 },
  // 1 · front view, car on the right
  { az: 90, el: 5, dist: 7.2, fov: 28, tx: 0, ty: 0.85, tz: 0, sx: 0.24, sy: -0.02 },
  // 2 · top view, car on the left
  { az: 0, el: 83, dist: 15.5, fov: 28, tx: 0, ty: 0.9, tz: 0, sx: -0.26, sy: 0 },
  // 3 · interior — the camera swings round the back and flies into the cabin, looking
  //     forward at the dashboard. Tune ty/tx/dist/el to match where the cabin is in YOUR model.
  { az: -90, el: 11, dist: 1.55, fov: 68, tx: 1.0, ty: 1.0, tz: 0, sx: 0, sy: 0 },
  // 4 · dash close-up for the Smart GPS banner: push in on the infotainment screen,
  //     which sits on the right half so the offer copy can sit on the left
  //     Aimed at the display centre (0.746, 1.22) along its own normal (7.6 deg up), so the
  //     picture is seen square-on and fills about a third of the width.
  { az: -90, el: 7.5, dist: 0.42, fov: 46, tx: 0.746, ty: 1.218, tz: 0.007, sx: 0.22, sy: 0 },
  // 5 · exit — pull back out and slide off to the right so the product grid gets the full width
  { az: 38, el: 9, dist: 13, fov: 28, tx: 0, ty: 0.85, tz: 0, sx: 0.85, sy: -0.1 },
];

// Past this many viewport-heights beyond the last story section the 3D scene is switched
// off completely (zero GPU work for the long shopping part of the page).
export const HIDE_AFTER_VH = 0.6;

const FIELDS = ['az', 'el', 'dist', 'fov', 'tx', 'ty', 'tz', 'sx', 'sy'];
const HOLD = 0.14; // fraction of each section (at both ends) where the car stays put

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// sine ease-in-out: gentler mid-speed than a cubic, so fast scrolling never feels rushed
const ease = (h) => 0.5 - 0.5 * Math.cos(Math.PI * h);

// s = fractional section index (0..KEYS.length-1). Writes into `out`.
export function sampleKeys(s, out = {}) {
  const max = KEYS.length - 1;
  s = clamp(s, 0, max);
  const i = Math.min(Math.floor(s), max - 1);
  const t = s - i;
  const u = ease(clamp((t - HOLD) / (1 - 2 * HOLD), 0, 1));
  const a = KEYS[i];
  const b = KEYS[i + 1];
  for (const f of FIELDS) out[f] = a[f] + (b[f] - a[f]) * u;
  return out;
}

export { D, clamp };
