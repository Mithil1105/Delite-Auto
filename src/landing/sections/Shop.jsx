import { useEffect, useRef, useState } from 'react';
import { useProducts } from '../data/live.js';
import { useMerchandisingCms } from '../../hooks/useMerchandisingCms';
import { CAR_BRANDS, BIKE_BRANDS } from '../data/brands.js';
import { useContent } from '../content.jsx';
import { safeHref } from '../../data/landingContent';
import { useTrendingIds } from '../../hooks/useTrendingIds';
import { carModels } from '../../data/carModels';
import { Icon, Stars, ProductCard, CountUp } from '../components/Bits.jsx';
import { LOGO } from '../config.js';
import { SWIPE_QUERY } from '../interaction.js';

const Tag = ({ children }) => <span className="tag reveal">{children}</span>;

// Phones: "View all …" is a plain text link at the top right of its section, above the cards
// (the label row of the section header). Wider screens have it beside or under the cards (.btn--text).
export const MoreLink = ({ href, label }) => (
  <a className="vlink reveal" href={href}>{label} <Icon name="arrow" size={14} /></a>
);

/* 6 · TRENDING — the car has slid away, full-width product grid ------------- */
// Real store categories (Odoo ids). With nothing set in Merchandising, "Trending" is Odoo's trending category.
const TRENDING_CATEGORY = 18;
const TABS = [
  { label: 'Trending' },
  { label: 'Car', query: { vehicle: 'car' } },
  { label: 'Bike', query: { vehicle: 'bike' } },
  { label: 'Car Mats', query: { categoryId: 59 } },
  { label: 'Car Care', query: { categoryId: 17 } },
];

// number of grid columns at the current width (must match the breakpoints in shop.css)
function useColumns() {
  const get = () => (window.matchMedia('(max-width: 560px)').matches ? 1
    : window.matchMedia('(max-width: 900px)').matches ? 2
    : window.matchMedia('(max-width: 1100px)').matches ? 3 : 4);
  const [cols, setCols] = useState(get);
  useEffect(() => {
    const on = () => setCols(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return cols;
}

// true on phones and on tablets held upright: the shop rows become swipe rows (see SWIPE_QUERY)
export function useSwipe() {
  const [on, setOn] = useState(() => window.matchMedia(SWIPE_QUERY).matches);
  useEffect(() => {
    const q = window.matchMedia(SWIPE_QUERY);
    const change = () => setOn(q.matches);
    q.addEventListener('change', change); // also fires when the tablet is turned
    change();
    return () => q.removeEventListener('change', change);
  }, []);
  return on;
}

// Phones and upright tablets: items sit in one swipe row (no scrollbar) with a dot for each place the row can rest.
// `count` is the number of real items; anything else inside (loading placeholders) gets no dot.
// A dot is one stop: an item's left edge at the page margin. The last items may not be able to reach the
// margin (the row ends first), so those share the final stop and the dots never promise a place that is
// out of reach. With big cards that is one stop per item.
export function SwipeRow({ count, label, noun, className = '', children }) {
  const track = useRef(null);
  const found = useRef([]); // [{ left, tile }] as last measured
  const [stops, setStops] = useState(null);
  const [at, setAt] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return undefined;
    let raf = 0;
    let moved = 0;
    const nearest = () => {
      let best = 0;
      let gap = Infinity;
      found.current.forEach((s, i) => {
        const d = Math.abs(s.left - el.scrollLeft);
        if (d < gap) {
          gap = d;
          best = i;
        }
      });
      return best;
    };
    const measure = () => {
      moved = 0;
      const kids = [...el.children].slice(0, count);
      if (!kids.length) return;
      const base = kids[0].offsetLeft;
      const max = el.scrollWidth - el.clientWidth;
      const next = [];
      for (let i = 0; i < kids.length; i += 1) {
        const left = kids[i].offsetLeft - base;
        if (left >= max - 24) break; // too close to the end to be a place of its own
        next.push({ left, tile: i });
      }
      next.push({ left: max, tile: kids.length - 1 });
      found.current = next;
      setStops((old) => (old && old.length === next.length && old.every((o, i) => o.tile === next[i].tile) ? old : next));
      setAt(nearest());
    };
    const onScroll = () => {
      if (!moved) moved = requestAnimationFrame(() => {
        moved = 0;
        setAt(nearest());
      });
    };
    raf = requestAnimationFrame(measure);
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    watch.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(moved);
    };
  }, [count]);

  const go = (i) => {
    const el = track.current;
    const stop = found.current[i];
    if (!el || !stop) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: stop.left, behavior: calm ? 'auto' : 'smooth' });
  };

  const dots = stops ? stops.length : count;
  return (
    <>
      <div ref={track} className={`pswipe ${className}`} role="region" aria-label={label} tabIndex={0}>
        {children}
      </div>
      {dots > 1 && (
        <div className="pdots" style={{ '--n': dots }} role="group" aria-label={`Choose a ${noun}`}>
          {Array.from({ length: dots }, (_, i) => (
            <button
              key={i}
              type="button"
              className={i === at ? 'is-on' : ''}
              aria-label={`Show ${noun} ${(stops ? stops[i].tile : i) + 1} of ${count}`}
              aria-current={i === at ? 'true' : undefined}
              onClick={() => go(i)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function ProductSwipe({ list, loading }) {
  return (
    <SwipeRow count={list.length} label="Products" noun="product">
      {list.map((p) => <ProductCard key={p.id} p={p} />)}
      {loading && Array.from({ length: 3 }, (_, i) => <div key={i} className="pskel" aria-hidden="true" />)}
    </SwipeRow>
  );
}

export function Trending() {
  const c = useContent('trending');
  const [tab, setTab] = useState('Trending');
  const cols = useColumns();
  const swipe = useSwipe();
  const { bySectionKey, loading: cmsLoading } = useMerchandisingCms();
  const [cmsLate, setCmsLate] = useState(false); // never wait more than 3 s for the admin's choice
  useEffect(() => {
    const t = setTimeout(() => setCmsLate(true), 3000);
    return () => clearTimeout(t);
  }, []);
  // Admin → Merchandising → Trending: the hand-picked list, or Odoo's best sellers
  const picked = useTrendingIds(bySectionKey.get('trending')?.content, cmsLoading && !cmsLate);
  const trendingQuery = picked === null ? null : picked.length > 0 ? { ids: picked, pageSize: picked.length } : { categoryId: TRENDING_CATEGORY };
  const isTrending = tab === 'Trending';
  const general = useProducts(isTrending ? trendingQuery && { pageSize: 8, ...trendingQuery } : { pageSize: 8, ...TABS.find((t) => t.label === tab).query });
  // the server returns them in its own order: put them back in the admin's, or the sales ranking
  const items = isTrending && picked?.length && general.items
    ? [...general.items].sort((a, b) => picked.indexOf(a.odooId) - picked.indexOf(b.odooId))
    : general.items;
  const failed = general.failed;
  // two rows of cards; phones and upright tablets get one swipe row of up to eight (a dot for each)
  const list = (items || []).slice(0, swipe ? 8 : cols * 2);

  return (
    <section id="trending" data-section className="sec sec--light sec--shop sec--trending">
      <div className="wrap">
        <header className={`shead${swipe ? ' shead--more' : ''}`}>
          <div className="shead__main">
            <div className="shead__top">
              <Tag>{c.tag}</Tag>
              {swipe && <MoreLink href="/shop" label={c.buttonLabel} />}
            </div>
            <h2 className="h2 reveal">{c.heading}</h2>
          </div>
          <div className="tabs reveal" role="tablist" aria-label="Category filter">
            {TABS.map(({ label: t }) => (
              <button key={t} role="tab" type="button" aria-selected={tab === t} className={tab === t ? 'is-on' : ''} onClick={() => setTab(t)}>
                {t}
              </button>
            ))}
          </div>
        </header>
        {swipe ? (
          <ProductSwipe key={tab} list={list} loading={items === null} />
        ) : (
          <div className="pgrid">
            {list.map((p) => <ProductCard key={p.id} p={p} />)}
            {items === null && Array.from({ length: cols }, (_, i) => <div key={i} className="pskel" aria-hidden="true" />)}
          </div>
        )}
        {list.length === 0 && (
          <p className="lead" role="status">
            {items === null ? <span className="sr-only">Loading products…</span> : failed ? 'Products could not be loaded right now.' : 'No products here yet.'}
          </p>
        )}
        {!swipe && (
          <div className="shop__more reveal">
            <a className="btn btn--text" href="/shop">{c.buttonLabel} <Icon name="arrow" size={18} /></a>
          </div>
        )}
      </div>
    </section>
  );
}

/* SHOP BY YOUR CAR — one tile per model, each opening that model's accessories page (/cars/:slug) --- */
export function CarsByModel() {
  const c = useContent('cars');
  const swipe = useSwipe();
  if (!c.visible) return null;
  const tiles = carModels.map((m) => (
    <a key={m.slug} className="ctile" href={`/cars/${m.slug}`}>
      <img src={m.image} alt="" loading="lazy" decoding="async" />
      <small>{m.make}</small>
      <strong>{m.name}</strong>
    </a>
  ));
  return (
    <section id="cars" data-dot className="sec sec--light sec--shop sec--cars">
      <div className="wrap">
        <header className={`shead${swipe ? ' shead--more' : ''}`}>
          <div className="shead__main">
            <div className="shead__top">
              <Tag>{c.tag}</Tag>
              {swipe && <MoreLink href="/cars" label={c.buttonLabel} />}
            </div>
            <h2 className="h2 reveal">{c.title}</h2>
          </div>
          {!swipe && <a className="btn btn--text reveal" href="/cars">{c.buttonLabel} <Icon name="arrow" size={18} /></a>}
        </header>
        {swipe ? (
          <SwipeRow count={carModels.length} label="Car models" noun="car" className="pswipe--cars">{tiles}</SwipeRow>
        ) : (
          <div className="cargrid reveal">{tiles}</div>
        )}
      </div>
    </section>
  );
}

/* 7 · SUCCESS IN NUMBERS — exactly three cards ------------------------------ */
export function Stats() {
  const c = useContent('stats');
  if (!c.visible) return null;
  return (
    <section id="stats" data-dot className="sec sec--dark sec--shop sec--stats">
      <div className="wrap">
        <header className="shead shead--center">
          <Tag>{c.tag}</Tag>
          <h2 className="h2 reveal">{c.title}</h2>
        </header>
        <div className="stats">
          {c.cards.map((card, i) => (
            <div key={i} className="stat reveal" style={{ '--d': `${i * 0.1}s` }}>
              <strong><CountUp to={Number(card.value) || 0} decimals={card.value.includes('.') ? 1 : 0} suffix={card.suffix} /></strong>
              <span>{card.label}</span>
              <small>{card.note}</small>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* 8 · TESTIMONIALS — auto-sliding, pauses on hover / when off-screen -------- */
export function Reviews() {
  const c = useContent('reviews');
  const track = useRef(null);
  const root = useRef(null);
  const [inView, setInView] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 });
    root.current && io.observe(root.current);
    return () => io.disconnect();
  }, []);

  const slide = (dir) => {
    const el = track.current;
    if (!el) return;
    const card = el.firstElementChild;
    const step = card.offsetWidth + 20;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
    if (dir > 0 && atEnd) el.scrollTo({ left: 0, behavior: 'smooth' });
    else el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!inView || paused) return undefined;
    const t = setInterval(() => !document.hidden && slide(1), 4800);
    return () => clearInterval(t);
  }, [inView, paused]);

  if (!c.visible) return null;
  return (
    <section id="reviews" data-dot ref={root} className="sec sec--light sec--shop">
      <div className="wrap">
        <header className="shead">
          <div>
            <Tag>{c.tag}</Tag>
            <h2 className="h2 reveal">{c.title}</h2>
          </div>
          <div className="rating reveal">
            <strong>{c.score}</strong>
            <div><Stars value={Number(c.score) || 0} size={18} /><small>{c.scoreNote}</small></div>
            <div className="arrows">
              <button type="button" onClick={() => slide(-1)} aria-label="Previous review"><Icon name="left" size={20} /></button>
              <button type="button" onClick={() => slide(1)} aria-label="Next review"><Icon name="right" size={20} /></button>
            </div>
          </div>
        </header>
      </div>
      <div className="rtrack" ref={track} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)} onBlur={() => setPaused(false)} tabIndex={0} aria-label="Customer reviews">
        {c.items.map((r, i) => (
          <figure key={i} className="rcard">
            <Stars value={Number(r.rating) || 0} size={16} />
            <blockquote>&ldquo;{r.text}&rdquo;</blockquote>
            <figcaption>
              <span className="rcard__av" aria-hidden>{r.name.split(' ').map((w) => w[0]).join('')}</span>
              <span>
                <strong>{r.name}</strong>
                <small>{r.car} · {r.city}</small>
              </span>
              <span className="rcard__ver">Verified buyer</span>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/* 9 · SERVICES BANNER ------------------------------------------------------- */
export function Services() {
  const c = useContent('services');
  const icons = ['wrench', 'truck', 'shield', 'ret'];
  if (!c.visible) return null;
  return (
    <section id="services" data-dot className="sec sec--dark sec--shop sec--services">
      <div className="wrap">
        <div className="banner">
          <div className="banner__copy">
            <Tag>{c.tag}</Tag>
            <h2 className="h2 reveal">{c.title}</h2>
            <p className="lead reveal">{c.lead}</p>
            <a className="btn btn--solid reveal" href={safeHref(c.buttonHref)}>
              {c.buttonLabel} <Icon name="arrow" size={18} />
            </a>
          </div>
          <ul className="banner__list">
            {c.items.map((item, i) => (
              <li key={i} className="reveal" style={{ '--d': `${i * 0.08}s` }}>
                <span><Icon name={icons[i % icons.length]} size={26} /></span>
                <div><strong>{item.title}</strong><small>{item.note}</small></div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* 10 · SHOP BY BRAND — two seamless opposite marquees ----------------------- */
function Brand({ b }) {
  return (
    <a href="#trending" className="brand" aria-label={`Shop ${b.name} accessories`}>
      {b.logo || b.src ? <img className={b.src ? 'brand__own' : undefined} src={b.src || `/brands/${b.logo}.svg`} alt="" loading="lazy" width="28" height="28" /> : null}
      <span>{b.name}</span>
    </a>
  );
}

function Marquee({ items, reverse = false, speed = 46 }) {
  // the list is rendered twice and the track slides exactly half its width -> seamless loop
  const list = [...items, ...items];
  return (
    <div className={`marquee ${reverse ? 'marquee--rev' : ''}`} style={{ '--speed': `${speed}s` }}>
      <div className="marquee__track">
        {list.map((b, i) => <Brand b={b} key={b.name + i} />)}
      </div>
    </div>
  );
}

export function Brands() {
  const c = useContent('brands');
  if (!c.visible) return null;
  return (
    <section id="brands" data-dot className="sec sec--light sec--shop sec--brands">
      <div className="wrap">
        <header className="shead shead--center">
          <Tag>{c.tag}</Tag>
          <h2 className="h2 reveal">{c.title}</h2>
          <p className="lead reveal">{c.lead}</p>
        </header>
      </div>
      <Marquee items={CAR_BRANDS} />
      <Marquee items={BIKE_BRANDS} reverse speed={52} />
    </section>
  );
}

/* 11 · FOOTER --------------------------------------------------------------- */
export function Footer() {
  const c = useContent('footer');
  const services = useContent('services');
  const reviews = useContent('reviews');
  const tel = `tel:${c.phone.replace(/[^+\d]/g, '')}`;
  return (
    <footer id="footer" data-dot className="foot2">
      <div className="wrap">
        <div className="foot2__cta">
          <div>
            <h2>{c.ctaTitle}</h2>
            <p>{c.ctaText}</p>
          </div>
          <div className="foot2__ctaBtns">
            <a className="btn btn--solid" href={tel}><Icon name="phone" size={18} /> {c.phone}</a>
            <a className="btn btn--ghost" href="#finder">Find my vehicle</a>
          </div>
        </div>

        <div className="foot2__grid">
          <div className="foot2__about">
            <a className="foot2__logo" href="#home"><img src={LOGO.white} width="720" height="290" alt="Delite" loading="lazy" /></a>
            <p>{c.about}</p>
          </div>
          <nav aria-label="Shop"><h3>Shop</h3>
            <a href="#trending">Trending</a><a href="#categories">Carpets</a><a href="#brands">Brands</a><a href="#interior">Interior</a><a href="#gps">Smart GPS</a>
          </nav>
          <nav aria-label="Support"><h3>Support</h3>
            {services.visible && <a href="#services">Free fitting</a>}<a href="/account/orders">Track order</a><a href="/policies/returns">Returns &amp; refunds</a><a href="/policies/shipping">Shipping</a><a href="/contact">Contact us</a>
          </nav>
          <nav aria-label="Company"><h3>Company</h3>
            {reviews.visible && <a href="#reviews">Reviews</a>}<a href="/about">About us</a><a href="/blog">Blog</a><a href="/faq">FAQs</a>
          </nav>
          <div className="foot2__contact"><h3>Reach us</h3>
            <p><Icon name="mail" size={16} /> {c.email}</p>
            <p><Icon name="phone" size={16} /> {c.phone}</p>
            <p><Icon name="pin" size={16} /> {c.address}</p>
          </div>
        </div>

        <div className="foot2__bar">
          <span>© {new Date().getFullYear()} Delite. All rights reserved. Prices in INR, inclusive of GST.</span>
          <span className="pay">UPI · Cards · NetBanking · COD · EMI</span>
        </div>
      </div>
    </footer>
  );
}
