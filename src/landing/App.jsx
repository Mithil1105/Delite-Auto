import './styles.css';
import './shop.css';
import { useEffect, useState } from 'react';
import Scene3D from './three/Scene3D.jsx';
import Sections from './Sections.jsx';
import { ContentProvider } from './content.jsx';
import { Nav, SideDots, Loader, Toast } from './Chrome.jsx';
import { useScrollProgress, useReveal, usePageSettle } from './interaction.js';
import { ThreeBoundary, modelFailed } from './fallback.jsx';
import { fallBackToClassicHome } from '../lib/threeDFallback';
import { isModelSaved, prefetchModelFile } from '../lib/modelCache';
import { modelFileName, modelUrl } from './modelSource.js';

export default function App() {
  return (
    <ContentProvider>
      <Landing />
    </ContentProvider>
  );
}

// mounted only once the content is known, so the scroll hooks measure the final page
function Landing() {
  // quiet: the model is already on this device, so no loading screen (Loader in Chrome.jsx)
  const [model, setModel] = useState(() => ({ status: 'loading', progress: 0, quiet: isModelSaved(modelFileName('landing')) }));
  useScrollProgress();
  useReveal();
  usePageSettle();

  // The car did not come up (download failed or stalled, no model): the classic home page takes over. The loader
  // stays up meanwhile, so the page never shows an empty or placeholder scene.
  useEffect(() => {
    if (modelFailed(model)) fallBackToClassicHome(model.error || model.reason || model.status);
  }, [model]);

  // Once the car is up, fetch the explorer's model too, so going there shows no loading screen either.
  useEffect(() => {
    if (model.status !== 'ready') return undefined;
    const later = setTimeout(() => prefetchModelFile(modelUrl('parts')), 3000);
    return () => clearTimeout(later);
  }, [model.status]);

  // A link from another page (/#finder) arrives before the sections exist, so the browser cannot jump itself.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
  }, []);

  return (
    <>
      <Loader model={model} />
      <Nav />
      <SideDots />
      <ThreeBoundary>
        <Scene3D onStatus={setModel} />
      </ThreeBoundary>
      <div className="veil" aria-hidden="true" />
      <main>
        <Sections />
      </main>
      <Toast />
    </>
  );
}
