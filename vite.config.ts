import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vitest/config'

// https://vite.dev/config/
// `test` covers vitest (unit tests for pure logic, e.g. src/lib/recommendations/engine.ts and
// server/odoo/normalizeProduct.ts) — Playwright (tests/) is configured separately in
// playwright.config.ts and is unaffected by this.
//
// `supabase/functions/_shared/**/*.test.ts` — Deno Edge Functions themselves have no automated
// test coverage in this repo (Deno-specific `Deno.serve`/`npm:` imports don't resolve under
// Vitest's Node runtime), but a handful of genuinely dependency-free helpers living under
// `_shared/` (e.g. `_shared/auth/jwt.ts`'s AAL decoding) can be unit-tested directly — see
// Documentations MD/delite-production-operations.md, "Deno Edge Function test harness".
// Dealer portal (B2B) — two ways it shares this repo with the storefront (see dealer-portal.md):
//  - BUILD (normal): two pages, index.html (storefront) and dealer.html (dealer portal), so the main
//    website serves the portal at www.deliteauto.com/dealer (rewrite in vercel.json). They are
//    separate entry points: the storefront page loads no dealer screens.
//  - DEV / `vite preview`: /dealer/* is rewritten to dealer.html the same way.
//  - `npm run build:dealer` (APP_TARGET=dealer) produces a dealer-ONLY bundle for the second Vercel
//    project; it emits index.html plus dealer.html so the same vercel.json rewrites work there.
const dealerTarget = process.env.APP_TARGET === 'dealer'

function dealerDevRoutes(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    const path = (req.url ?? '').split('?')[0]
    if (/^\/dealer(\/|$)/.test(path) && !/\.[a-z0-9]+$/i.test(path)) req.url = '/dealer.html'
    next()
  }
  return {
    name: 'dealer-dev-routes',
    configureServer(server) {
      server.middlewares.use(rewrite)
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite)
    },
  }
}

function dealerEntryAsIndex(): Plugin {
  return {
    name: 'dealer-entry-as-index',
    apply: 'build',
    // `post` so Vite's own HTML plugin has already emitted dealer.html into the bundle.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const html = bundle['dealer.html']
        if (dealerTarget && html?.type === 'asset') this.emitFile({ type: 'asset', fileName: 'index.html', source: html.source })
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), dealerDevRoutes(), dealerEntryAsIndex()],
  build: {
    rollupOptions: {
      input: dealerTarget ? 'dealer.html' : ['index.html', 'dealer.html'],
      // Libraries change far less often than app code: separate files stay cached across releases.
      output: {
        manualChunks(id: string) {
          if (/node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react'
          if (/node_modules[\\/]@supabase[\\/]/.test(id)) return 'supabase'
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts', 'supabase/functions/_shared/**/*.test.ts'],
  },
})
