import { useEffect, useRef, useState } from 'react';
import '../navpages.css';

// Search in the top bar: an icon (left of Cart) that opens a search field under the bar. It does what the
// store header does (src/components/Header.tsx): the words go to the shop's results page, /shop?q=...,
// and an empty search opens the whole shop. The landing and the 3D explorer live outside the store's router,
// so this is a full page load. The shop page records the search itself once its results arrive.
export function NavSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const wrap = useRef(null);
  const field = useRef(null);
  const button = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    field.current?.focus();
    const bar = wrap.current?.closest('.nav');
    bar?.classList.add('has-search'); // the bar stays on screen while the field is open (Chrome.jsx hides it on scroll)
    const away = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false);
    };
    const key = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      bar?.classList.remove('has-search');
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const submit = (e) => {
    e.preventDefault();
    const term = q.trim();
    window.location.assign(term ? `/shop?q=${encodeURIComponent(term)}` : '/shop');
  };

  return (
    <div className="nav__search" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="nav__icon"
        aria-label="Search"
        aria-expanded={open}
        aria-controls="nav-search"
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>}
        </svg>
      </button>
      {open && (
        <div className="nav__searchrow" id="nav-search">
          <form role="search" action="/shop" method="get" onSubmit={submit}>
            <input
              ref={field}
              name="q"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search for products, brands & more…"
              aria-label="Search products"
            />
            <button type="submit">Search</button>
          </form>
        </div>
      )}
    </div>
  );
}
