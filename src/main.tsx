import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { redirectIfUnavailable } from './lib/threeDFallback'

// "/" is the 3D scroll-story landing page (src/landing, ported from the delite-auto-2 repo). It is a
// separate page load with its own CSS, so the Tailwind store (src/App.tsx + index.css) is only loaded
// for every other URL. "/product" is the 3D parts explorer (same code base, own page load). See Documentations MD/landing-3d-home.md.
const path = window.location.pathname.replace(/\/+$/, '') || '/'
const Landing = lazy(() => import('./landing/App.jsx'))
const Explorer = lazy(() => import('./landing/product/ProductPage.jsx'))
const Store = lazy(() => import('./storeEntry'))

// If 3D failed a moment ago (model did not load, no WebGL, ...), "/" and "/product" go straight to the classic home
// page, /store, without loading any 3D code. `?retry3d` tries 3D again. See src/lib/threeDFallback.ts.
if (!redirectIfUnavailable()) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Suspense fallback={null}>{path === '/' ? <Landing /> : path === '/product' ? <Explorer /> : <Store />}</Suspense>
    </StrictMode>,
  )
}
