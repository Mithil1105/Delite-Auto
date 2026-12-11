// Tiny mutable store shared between the DOM (scroll) and the WebGL loop.
// Deliberately NOT React state: updating it never re-renders anything.
export const store = {
  section: 0, // fractional section index from scroll
  hidden: false, // true once the page has scrolled past the 3D story
  // phones: the free space a section leaves for its 3D subject. y = its centre's offset from the middle of
  // the screen (+ is up), height = its size; both as fractions of the screen (interaction.js, useClearSpace)
  clear: { finder: { y: -0.25, height: 0.4 }, gps: { y: 0, height: 0.3 } },
  hot: [], // DOM elements pinned to 3D points: { el, p: [x, y, z] } (moved by the camera rig)
  invalidate: () => {}, // replaced by the r3f canvas once mounted
};
