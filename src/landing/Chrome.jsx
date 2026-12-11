import { useEffect, useRef, useState } from 'react';
import { BRAND, LOGO } from './config.js';
import { useShop } from './shopStore.js';
import { useContent } from './content.jsx';
import { Icon, Logo } from './components/Bits.jsx';
import { PagesMenu } from './components/PagesMenu.jsx';

// the menu holds the bar's links (it is the only navigation on narrow screens) plus the rest of the store
const MORE_PAGES = [
  { href: '/shop', label: 'All products' },
  { href: '/cars', label: 'Car models' },
  { href: '/blog', label: 'Blog' },
  { href: '/faq', label: 'FAQs' },
  { href: '/account', label: 'My account' },
  { href: '/dealer', label: 'Dealer portal' },
];
export const useStorePages = () => [...useContent('nav').links, ...MORE_PAGES];

export function NavLinks() {
  const { links } = useContent('nav');
  const here = window.location.pathname;
  return (
    <nav className="nav__links" aria-label="Primary">
      {links.map((l) => (
        <a key={l.href} href={l.href} aria-current={l.href === here ? 'page' : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}

export const SECTION_IDS = ['home', 'finder', 'categories', 'interior', 'gps', 'trending', 'cars', 'stats', 'reviews', 'services', 'brands', 'footer'];

// Sets data-theme="light|dark" on `ref` from the section under a probe line, so the nav and
// dots always have the right contrast. (Replaces the old blend-mode trick, which tinted
// colours oddly over the 3D scene.)  probe <= 1 means a fraction of the viewport height.
function useTheme(ref, probe, onTick) {
  useEffect(() => {
    const el = ref.current;
    const sections = [...document.querySelectorAll('.sec, .foot2')];
    let raf = 0;
    const run = () => {
      raf = 0;
      const y = probe <= 1 ? window.innerHeight * probe : probe;
      for (const s of sections) {
        const r = s.getBoundingClientRect();
        if (r.top <= y && r.bottom > y) {
          const t = s.classList.contains('sec--light') ? 'light' : 'dark';
          if (el.dataset.theme !== t) el.dataset.theme = t;
          break;
        }
      }
      onTick?.(el);
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    run();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, [ref, probe, onTick]);
}

export function Nav() {
  const { brand } = useContent('nav');
  const pages = useStorePages();
  const count = useShop((s) => s.count);
  const ref = useRef(null);
  const last = useRef(0);

  // Over the story the nav is transparent. Once the shop starts it becomes a solid bar that
  // slides away while scrolling down and returns on any scroll up.
  const onTick = useRef((el) => {
    const y = window.scrollY;
    const start = (document.getElementById('trending')?.offsetTop ?? Infinity) - 72;
    const solid = y > start;
    el.classList.toggle('is-solid', solid);
    const dy = y - last.current;
    if (Math.abs(dy) >= 8) {
      el.classList.toggle('is-hidden', dy > 0 && solid);
      last.current = y;
    }
  }).current;

  useTheme(ref, 36, onTick);

  return (
    <header className="nav nav--story" ref={ref} data-theme="dark">
      <div className="nav__bar">
        <a className="nav__logo" href="#home"><Logo label={brand} /></a>
        <NavLinks />
        <div className="nav__right">
          <a className="btn btn--outline cartbtn" href="/cart" aria-label={`Cart, ${count} items`}>
            <Icon name="cart" size={18} />
            <span>Cart</span>
            {count > 0 && <b className="cartbtn__n">{count}</b>}
          </a>
          <PagesMenu items={pages} />
        </div>
      </div>
    </header>
  );
}

// side dots: which section is in the middle of the viewport
export function SideDots() {
  const [active, setActive] = useState('home');
  const ref = useRef(null);
  useTheme(ref, 0.5);
  // sections switched off in the admin get no dot (these content groups share their ids with the sections)
  const toggles = { cars: useContent('cars'), stats: useContent('stats'), reviews: useContent('reviews'), services: useContent('services'), brands: useContent('brands') };
  const ids = SECTION_IDS.filter((id) => toggles[id]?.visible !== false);
  useEffect(() => {
    const els = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean);
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: '-45% 0px -45% 0px' }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <ul className="dots" ref={ref} data-theme="dark" aria-label="Sections">
      {ids.map((id) => (
        <li key={id}>
          <a href={`#${id}`} aria-label={id} className={id === active ? 'is-active' : ''} />
        </li>
      ))}
    </ul>
  );
}

export function Loader({ model }) {
  const done = model.status !== 'loading';
  const pct = Math.round((model.progress || 0) * 100);
  return (
    <div className={`loader ${done ? 'is-done' : ''}`} aria-hidden={done}>
      <img className="loader__brand" src={LOGO.white} width="720" height="290" alt={BRAND} />
      <span className="loader__bar">
        <i style={{ transform: `scaleX(${model.progress || 0.08})` }} />
      </span>
      <span className="loader__txt">{pct > 0 ? `Loading model ${pct}%` : 'Loading'}</span>
    </div>
  );
}

export function Toast() {
  const t = useShop((s) => s.toast);
  return (
    <div className="toast" role="status" aria-live="polite">
      {t && <div key={t.id} className="toast__in">{t.msg}</div>}
    </div>
  );
}

export function PlaceholderBadge({ reason }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="badge">
      <span>
        {reason === 'error'
          ? 'Model failed to load — showing placeholder car.'
          : 'Placeholder car — drop your model in server/models.'}
      </span>
      <button type="button" onClick={() => setOpen(false)} aria-label="Dismiss">×</button>
    </div>
  );
}
