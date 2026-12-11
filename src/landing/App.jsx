import './styles.css';
import './shop.css';
import { useEffect, useState } from 'react';
import Scene3D from './three/Scene3D.jsx';
import Sections from './Sections.jsx';
import { ContentProvider } from './content.jsx';
import { Nav, SideDots, Loader, Toast, PlaceholderBadge } from './Chrome.jsx';
import { useScrollProgress, useReveal } from './interaction.js';

export default function App() {
  return (
    <ContentProvider>
      <Landing />
    </ContentProvider>
  );
}

// mounted only once the content is known, so the scroll hooks measure the final page
function Landing() {
  const [model, setModel] = useState({ status: 'loading', progress: 0 });
  useScrollProgress();
  useReveal();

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
      <Scene3D onStatus={setModel} />
      <div className="veil" aria-hidden="true" />
      <main>
        <Sections />
      </main>
      <Toast />
      {model.status === 'placeholder' && <PlaceholderBadge reason={model.reason} />}
    </>
  );
}
