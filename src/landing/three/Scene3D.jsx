import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { store } from '../store.js';
import { sampleKeys, clamp, D, KEYS, SCREEN } from '../config.js';
import CarModel from './CarModel.jsx';
import { setXray, xrayAmount } from './xray.js';
import Floor from './Floor.jsx';
import { watchContext } from '../fallback.jsx';
import { COMPACT_QUERY } from '../interaction.js';

const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Procedural studio environment: gives the paint real reflections with zero downloads.
function Studio() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const tex = pmrem.fromScene(room, 0.04).texture;
    scene.environment = tex;
    scene.environmentIntensity = 0.95;
    invalidate();
    return () => {
      scene.environment = null;
      tex.dispose();
      pmrem.dispose();
      room.dispose?.();
    };
  }, [gl, scene, invalidate]);
  return null;
}

const POS = new THREE.Vector3();
const TGT = new THREE.Vector3();
const PIN = new THREE.Vector3();
const FINDER = 1; // "Find your fit" among the [data-section] sections
const GPS = 4; // the Smart GPS banner
// how fully a section's own phone framing applies: completely near it, not at all 0.7 of a screen away
const near = (past) => clamp((0.7 - Math.abs(past)) / 0.45, 0, 1);
// size of the dashboard display, from its corners (top-left, top-right, bottom-right)
const [TL, TR, BR] = SCREEN.corners;
const DISPLAY = { width: Math.hypot(...TL.map((v, i) => v - TR[i])), height: Math.hypot(...TR.map((v, i) => v - BR[i])) };
// the display's middle sits a little below and left of the GPS key's target; phones aim at the middle
const AIM = { down: 0.027, left: 0.007 };
const sph = (out, az, el) =>
  out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

// Drives the camera from scroll + pointer. Everything is critically damped, and the
// canvas only renders while something is still moving (frameloop="demand").
function Rig() {
  const { camera, size, invalidate, scene } = useThree();
  const perf = useThree((st) => st.performance);
  const cabin = useRef();
  const m = useRef({ s: store.section, fy: store.clear.finder.y, gy: store.clear.gps.y });
  const k = useRef({});
  const compact = useRef(false); // the stacked phone layout is on (COMPACT_QUERY, same as the CSS)

  useEffect(() => {
    const q = window.matchMedia(COMPACT_QUERY);
    const on = () => {
      compact.current = q.matches;
      invalidate();
    };
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, [invalidate]);

  useEffect(() => {
    store.invalidate = invalidate;
    invalidate();
    return () => {
      store.invalidate = () => {};
    };
  }, [invalidate]);

  useEffect(() => {
    invalidate();
  }, [size, invalidate]);

  useFrame((_, rawDt) => {
    // Use the real frame time (only guard against a huge gap after the tab slept). The old
    // 50 ms clamp made slow frames run in slow motion, so the car fell behind the scroll.
    const dt = Math.min(rawDt, 0.25);
    const s = m.current;

    // Smoothing that catches up faster the further the car is behind the scroll position:
    // gentle when you scroll slowly, tight when you fling the page.
    // 3D scene fully off while the shopping sections are on screen: nothing is drawn
    if (scene.visible === store.hidden) {
      scene.visible = !store.hidden;
      invalidate();
    }

    const gap = Math.abs(store.section - s.s);
    s.s = damp(s.s, store.section, 7 + Math.min(gap, 1.5) * 8, dt);
    if (gap > 0.002) perf.regress(); // drop resolution while moving, restore when still
    setXray(xrayAmount(s.s)); // X-ray car for the top-view section, follows the same damped scroll value as the camera

    const kk = sampleKeys(s.s, k.current);
    const aspect = size.width / size.height;
    const dist0 = kk.dist;
    // 0 = outside the car, 1 = inside the cabin
    const inside = 1 - clamp((dist0 - 1.6) / (4 - 1.6), 0, 1);

    // keep the car fully in frame on narrow screens: back the camera off by 1.78 / aspect (the car then has the
    // same share of the width as on a 16:9 desktop), at most 2.4x (phones). On a phone that leaves the car
    // about 85% of the width. A tablet held upright is wider, so the same formula shrank the car to half the width
    // and left a toy-sized car in a big empty page: there the constant eases down to 1.18, which gives the car about
    // the share it has on a phone (about 80%). Squarer and landscape shapes go back to 1.78.
    const fitK = 1.78 - 0.6 * smooth(0.58, 0.68, aspect) + 0.6 * smooth(0.85, 1.05, aspect);
    const fitExt = clamp(fitK / aspect, 1, 2.4);
    const dist = dist0 * (1 + (fitExt - 1) * (1 - inside));

    // on-screen placement: side-by-side on desktop, car low + text on top on phones. Pages laid out like a desktop
    // (tablets held sideways, unfolded phones: 4:3 and squarer) put the car beside the text too, fully; the old
    // aspect ramp left them halfway, with the car drifting into the text column. Stacked pages keep the ramp
    // (upright: 0, phones held sideways: 1).
    const sideK = compact.current ? clamp((aspect - 1) / 0.6, 0, 1) : smooth(0.95, 1.15, aspect);
    const sx = kk.sx * sideK;
    // On phones "Find your fit" has the car between its heading and its form, and the GPS banner has the
    // dash display between its text and its buttons. Around those sections the subject moves with the
    // page, so stopping the scroll a little early or late does not put it over either block.
    const phone = 1 - sideK;
    s.fy = damp(s.fy, store.clear.finder.y, 9, Math.min(dt, 1 / 30));
    s.gy = damp(s.gy, store.clear.gps.y, 9, Math.min(dt, 1 / 30));
    const pastFinder = s.s - FINDER; // in screens: sections here are one screen tall
    const pastGps = s.s - GPS;
    const phoneY = lerp(-0.25, s.fy + pastFinder, near(pastFinder));
    const wide = near(pastGps) * phone; // the share of the phone GPS framing: placement, aim and zoom
    const sy = kk.sy * sideK + phoneY * (1 - inside) * phone + (s.gy + pastGps) * wide;

    TGT.set(kk.tx, kk.ty - AIM.down * wide, kk.tz - AIM.left * wide);

    // camera orbits the car; the interior pose is just the last keyframe
    sph(POS, kk.az * D, clamp(kk.el, -4, 88) * D).multiplyScalar(dist).add(TGT);
    camera.position.copy(POS);
    camera.lookAt(TGT);
    // a narrow screen cuts the display off: widen the view until all of it fits, across and in its space
    let fov = kk.fov;
    if (wide > 0) {
      const visible = Math.max(DISPLAY.width / (0.88 * aspect), DISPLAY.height / (0.92 * store.clear.gps.height));
      fov = lerp(kk.fov, Math.max(kk.fov, (2 * Math.atan(visible / (2 * KEYS[GPS].dist))) / D), wide);
    }
    // Squarer landscape screens (iPads, open foldables): the display grows with the screen height, so at 4:3 it would run
    // under the text on its left. Widen the view until the display takes at most 46% of the width (on 16:9 it is about
    // 40%, which is why this changes nothing there).
    const wideSide = near(pastGps) * sideK;
    if (wideSide > 0) {
      const needed = (2 * Math.atan((1.09 * DISPLAY.width) / (aspect * KEYS[GPS].dist))) / D;
      fov = lerp(fov, Math.max(fov, needed), wideSide);
    }
    camera.fov = fov;
    camera.setViewOffset(size.width, size.height, -sx * size.width, sy * size.height, size.width, size.height);
    camera.updateProjectionMatrix();

    if (cabin.current) cabin.current.intensity = inside * 2.5 * (1 - clamp(s.s - 3, 0, 1)); // no cabin light on the screen

    // Readability veil for text over the cabin. Driven by the SAME damped camera value, so it
    // cross-fades interior -> GPS exactly with the camera and can never leave a seam.
    const toGps = clamp(s.s - 3, 0, 1);
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--veil-int', (inside * (1 - toGps)).toFixed(3));
    rootStyle.setProperty('--veil-gps', (inside * toGps).toFixed(3));
    rootStyle.setProperty('--gps-past', pastGps.toFixed(3)); // phones: the veil's clear band follows the page

    // shop-the-interior pins: project each 3D anchor through the live camera
    if (store.hot.length) {
      camera.updateMatrixWorld(true); // matrixWorldInverse is otherwise one frame stale here
      const k = inside * (1 - toGps);
      for (const h of store.hot) {
        PIN.set(h.p[0], h.p[1], h.p[2]).project(camera);
        const on = PIN.z < 1 && Math.abs(PIN.x) < 1.2 && Math.abs(PIN.y) < 1.2;
        const a = on ? k : 0;
        const st = h.el.style;
        const px = (PIN.x * 0.5 + 0.5) * size.width;
        const py = (-PIN.y * 0.5 + 0.5) * size.height;
        st.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
        st.opacity = a.toFixed(3);
        st.visibility = a > 0.02 ? 'visible' : 'hidden'; // hidden pins are not tabbable either
        st.pointerEvents = a > 0.75 ? 'auto' : 'none';
      }
    }

    const settling = Math.abs(s.fy - store.clear.finder.y) > 0.0005 || Math.abs(s.gy - store.clear.gps.y) > 0.0005;
    if (Math.abs(s.s - store.section) > 0.0005 || settling) invalidate();
  });

  return <pointLight ref={cabin} position={[0.1, 1.45, 0]} intensity={0} distance={4.5} color="#ffd9a8" />;
}

function Scene3D({ onStatus }) {
  // the whole scene fades in once the car is there, instead of an empty floor showing first
  const [ready, setReady] = useState(false);
  const report = useCallback(
    (s) => {
      if (s.status === 'ready') setReady(true);
      onStatus(s);
    },
    [onStatus]
  );
  return (
    <Canvas
      className={`stage${ready ? '' : ' is-waiting'}`}
      frameloop="demand"
      dpr={[1, 1.75]}
      performance={{ min: 0.6, max: 1, debounce: 220 }}
      camera={{ fov: 28, near: 0.05, far: 80, position: [0, 1, 9] }}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
      }}
      onCreated={({ gl, invalidate }) => {
        gl.setClearColor(0x000000, 0);
        watchContext(gl.domElement, invalidate); // restores a lost context; gives up (classic home page) if it stays lost
      }}
    >
      <Studio />
      <directionalLight position={[4, 7, 5]} intensity={1.7} />
      <directionalLight position={[-5, 3, -4]} intensity={1.1} color="#a9c0ff" />
      <Rig />
      <Floor />
      <CarModel onStatus={report} />
    </Canvas>
  );
}

// memo: the page re-renders when the active section changes; the 3D scene must not.
export default memo(Scene3D);
