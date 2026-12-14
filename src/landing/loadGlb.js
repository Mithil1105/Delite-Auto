// Loads a .glb for the landing page and the explorer. The bytes come from the device after the first visit
// (src/lib/modelCache.ts).
import { LoaderUtils } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { forgetModelFile, loadModelFile } from '../lib/modelCache';

/** `onFile` is called once the bytes are here: what is left is decoding, which has no time limit. */
export async function loadGlb(url, { onFile, ...options } = {}) {
  const { buffer, fromDevice } = await loadModelFile(url, options);
  onFile?.();
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  try {
    return await loader.parseAsync(buffer, LoaderUtils.extractUrlBase(url));
  } catch (err) {
    if (!fromDevice) throw err;
    await forgetModelFile(url); // a bad copy on the device: fetch a fresh one, once
    return loadGlb(url, { ...options, onFile, fresh: true });
  } finally {
    draco.dispose();
  }
}
