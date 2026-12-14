// Where the 3D models come from: the public Supabase Storage bucket "models" of THIS project
// (created by supabase/migrations/20261209100000_models_bucket.sql, filled by `npm run models:upload`).
//   delite.glb        the whole car as one joined mesh  -> the landing page "/"
//   innova-parts.glb  the car split into 25 parts       -> the 3D explorer "/product"
// Override the base with VITE_MODELS_URL to serve them from another CDN.
//
// `bytes` is only the progress-bar fallback when the CDN hides the file size (compressed transfer).
const trim = (s) => (s || '').trim().replace(/\/+$/, '');
const SUPABASE_URL = trim(import.meta.env.VITE_SUPABASE_URL);
export const MODELS_BASE = trim(import.meta.env.VITE_MODELS_URL) || (SUPABASE_URL ? `${SUPABASE_URL}/storage/v1/object/public/models` : '');

const FILES = {
  landing: { name: 'delite.glb', bytes: 33669088 },
  parts: { name: 'innova-parts.glb', bytes: 28132724 },
};

/** The file name and address of a set, for what has to be known before (or without) loading it. */
export const modelFileName = (set) => FILES[set].name;
export const modelUrl = (set) => `${MODELS_BASE}/${encodeURIComponent(FILES[set].name)}`;

export async function getManifest(set = 'landing', { demo = false } = {}) {
  if (!MODELS_BASE) throw new Error('No model source: set VITE_SUPABASE_URL (the "models" storage bucket) or VITE_MODELS_URL.');
  // /product?demo previews the layout with the landing car when no parts model exists
  const f = demo ? FILES.landing : FILES[set] || FILES.landing;
  return {
    model: { type: 'glb', name: f.name, url: `${MODELS_BASE}/${encodeURIComponent(f.name)}`, bytes: f.bytes },
    textures: {},
    ...(demo && set === 'parts' ? { fallback: true } : {}),
  };
}
