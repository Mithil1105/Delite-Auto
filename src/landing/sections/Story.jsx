import { useEffect, useMemo, useRef, useState } from 'react';
import { useVehicleIndex } from '../../lib/vehicles/useVehicleIndex';
import { listMakes, listModels, popularVehicles, resolveVehicle } from '../../lib/vehicles/match';
import { inr, productUrl, useProduct } from '../data/live.js';
import { shop } from '../shopStore.js';
import { store } from '../store.js';
import { HOTSPOTS } from '../config.js';
import { Icon } from '../components/Bits.jsx';
import { useContent } from '../content.jsx';
import { useClearSpace } from '../interaction.js';
import { safeHref } from '../../data/landingContent';
import PinCard from '../components/PinCard.jsx';

const Tag = ({ children }) => <span className="tag reveal">{children}</span>;

/* 1 · HERO — side view ------------------------------------------------------ */
export function Hero() {
  const c = useContent('hero');
  return (
    <section id="home" data-section className="sec sec--dark sec--hero">
      <div className="sec__inner hero">
        <h1 className="hero__title reveal">{c.title}</h1>
        <p className="hero__sub reveal" style={{ '--d': '.12s' }}>{c.subtitle}</p>
        <div className="hero__actions reveal" style={{ '--d': '.24s' }}>
          <a className="btn btn--solid" href={safeHref(c.primaryHref)}>{c.primaryLabel} <Icon name="arrow" size={18} /></a>
          <a className="btn btn--ghost" href={safeHref(c.secondaryHref)}>{c.secondaryLabel}</a>
        </div>
      </div>
    </section>
  );
}

/* 2 · FIND YOUR FIT — front view -------------------------------------------- */
// Brands and models come from the listed products (src/lib/vehicles), never from a fixed list.
export function Finder() {
  const c = useContent('finder');
  const saved = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('delite.vehicle'));
    } catch {
      return null;
    }
  }, []);
  const [type, setType] = useState(saved?.type || 'Car');
  const [brand, setBrand] = useState(saved?.brand || '');
  const [model, setModel] = useState(saved?.model || '');
  const { index, failed } = useVehicleIndex();

  // a remembered or half-changed choice that has no products counts as not chosen
  const brands = index ? listMakes(index, type) : [];
  const make = brands.includes(brand) ? brand : '';
  const models = make ? listModels(index, type, make) : [];
  const picked = models.includes(model) ? model : '';
  const count = index ? resolveVehicle(index, { type, make, model: picked }).ids.length : 0;
  const name = picked || make || type.toLowerCase();
  const noun = count === 1 ? 'accessory' : 'accessories';
  // Car or Bike alone is a complete choice, so the button always works.
  const label = make ? `Show ${count} ${name} ${noun}` : index ? `Show all ${count} ${name} ${noun}` : `Show all ${name} accessories`;
  const popular = useMemo(() => (index ? popularVehicles(index) : []), [index]);

  // phones: the car goes in the clear space between the heading and the form
  const [head, box] = useClearSpace('finder');

  const submit = (e) => {
    e.preventDefault();
    shop.setVehicle({ type, brand: make, model: picked });
    const query = new URLSearchParams({ vtype: type.toLowerCase() });
    if (make) query.set('make', make);
    if (picked) query.set('vmodel', picked);
    window.location.href = `/shop?${query}`;
  };

  return (
    <section id="finder" data-section className="sec sec--dark sec--finder">
      <div className="sec__inner" data-side="left">
        <div className="copy copy--f">
          <div ref={head}>
            <Tag>{c.tag}</Tag>
            <h2 className="h2 reveal">{c.title}</h2>
            <p className="lead reveal">{c.lead}</p>
          </div>

          <form ref={box} className="finder reveal" onSubmit={submit}>
            <div className="finder__tabs" role="tablist" aria-label="Vehicle type">
              {['Car', 'Bike'].map((t) => (
                <button key={t} type="button" role="tab" aria-selected={type === t} className={type === t ? 'is-on' : ''}
                  onClick={() => { setType(t); setBrand(''); setModel(''); }}>
                  {t}
                </button>
              ))}
            </div>
            <div className="finder__grid">
              <label>
                <span>Brand</span>
                <select value={make} onChange={(e) => { setBrand(e.target.value); setModel(''); }} disabled={!index}>
                  <option value="">{index ? 'Select brand' : failed ? 'Unavailable' : 'Loading brands…'}</option>
                  {brands.map((b) => <option key={b}>{b}</option>)}
                </select>
              </label>
              <label>
                <span>Model</span>
                <select value={picked} onChange={(e) => setModel(e.target.value)} disabled={models.length === 0}>
                  <option value="">{make ? 'All models' : 'Model'}</option>
                  {models.map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
            </div>
            <button type="submit" className="btn btn--solid btn--block">
              {label} <Icon name="arrow" size={18} />
            </button>
            {failed && !index && (
              <p role="status">The vehicle list could not be loaded. <a className="link" href="/shop">Browse the shop</a></p>
            )}
          </form>

          <div className="chips reveal">
            {popular.length > 0 && <span>Popular:</span>}
            {popular.map((v) => (
              <button key={v.type + v.make + v.model} type="button" onClick={() => { setType(v.type); setBrand(v.make); setModel(v.model); }}>
                {v.model}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* 3 · CARPETS — top view (only the car's body shows, as X-ray glass, and the carpet stays solid: three/xray.js) ---- */
export function Categories() {
  const c = useContent('carpets');
  return (
    <section id="categories" data-section className="sec sec--light">
      <div className="sec__inner" data-side="right">
        <div className="copy">
          <Tag>{c.tag}</Tag>
          <h2 className="h2 reveal">{c.title}</h2>
          <p className="lead reveal">{c.lead}</p>
          <div className="hero__actions reveal">
            <a className="btn btn--solid" href={safeHref(c.matsHref)}>
              {c.buttonLabel} <Icon name="arrow" size={18} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}

/* 4 · INTERIOR — shop the cabin through pins fixed to the real car ----------- */
function Pin({ h, active, open, scheduleClose, toggle }) {
  const ref = useRef(null);
  const lastType = useRef('mouse');
  const content = useContent('interior');
  const label = content[`${h.id}Label`];
  const prod = useProduct(content[`${h.id}Product`][0]);
  const mouse = (fn) => (e) => e.pointerType !== 'touch' && fn(e); // touch is handled by tap/click

  // register with the camera rig, which moves this element to the projected 3D point each frame
  useEffect(() => {
    const rec = { el: ref.current, p: h.p };
    store.hot.push(rec);
    return () => {
      store.hot = store.hot.filter((r) => r !== rec);
    };
  }, [h]);

  return (
    <div
      ref={ref}
      className={`hot hot--${h.side} ${active ? 'is-active' : ''}`}
      onPointerEnter={mouse(open)}
      onPointerLeave={mouse(scheduleClose)}
      onFocus={open}
      onBlur={scheduleClose}
    >
      <button
        type="button"
        className="hot__dot"
        aria-label={prod ? `${label}, ${inr(prod.price)}` : label}
        aria-expanded={active}
        onPointerDown={(e) => {
          lastType.current = e.pointerType;
        }}
        // a mouse already opened it by hovering, so a click must not close it; only a tap toggles
        onClick={() => (lastType.current === 'touch' ? toggle() : open())}
      >
        <i />
      </button>
      {/* transparent gutter next to the pin: the pointer never leaves the hover area on its way to the card */}
      <div className="hot__card" aria-hidden={!active}>
        <PinCard p={prod} title={label} />
      </div>
    </div>
  );
}

export function Interior() {
  const c = useContent('interior');
  const [active, setActive] = useState(null); // id of the open pin, or null. Nothing opens by itself.
  const closeTimer = useRef(0);

  const open = (id) => {
    clearTimeout(closeTimer.current);
    setActive(id);
  };
  const scheduleClose = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setActive(null), 160); // tiny grace period: no flicker between pin and card
  };

  // close when the section leaves the screen
  const root = useRef(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => !e.isIntersecting && setActive(null), { threshold: 0.3 });
    root.current && io.observe(root.current);
    return () => io.disconnect();
  }, []);

  // close on tap / click outside, and on Escape
  useEffect(() => {
    const away = (e) => {
      if (!e.target.closest?.('.hot')) setActive(null);
    };
    const esc = (e) => e.key === 'Escape' && setActive(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
      clearTimeout(closeTimer.current);
    };
  }, []);

  return (
    <section id="interior" ref={root} data-section className="sec sec--dark sec--interior">
      <div className="sec__inner interior">
        <div className="interior__head">
          <Tag>{c.tag}</Tag>
          <h2 className="h2 reveal">{c.title}</h2>
          <p className="lead reveal">{c.lead}</p>
        </div>

        <div className="interior__foot reveal">
          <a className="btn btn--ghost" href="#trending">
            {c.buttonLabel} <Icon name="arrow" size={18} />
          </a>
        </div>
      </div>

      {HOTSPOTS.map((h) => (
        <Pin
          key={h.id}
          h={h}
          active={active === h.id}
          open={() => open(h.id)}
          scheduleClose={scheduleClose}
          toggle={() => (active === h.id ? setActive(null) : open(h.id))}
        />
      ))}
    </section>
  );
}

/* 5 · SMART GPS BANNER — dash close-up ------------------------------------- */
// Odoo names read like: 11.5" OE … Player 8GB+128GB ( MOCO ). Only the spacing is tidied.
const tidyName = (name) => name.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();

// The featured smart screen (Admin → Website → Landing Page): its name, price and product page.
export function GpsBanner() {
  const c = useContent('gps');
  const prod = useProduct(c.product[0]);
  const own = c.heading.trim(); // a heading typed by the admin replaces the product's name
  const heading = own || (prod ? tidyName(prod.name) : 'Smart Car GPS. Your dashboard, upgraded.');
  // phones: the dash display goes in the clear space between the text and the price and buttons
  const [head, foot] = useClearSpace('gps');
  return (
    <section id="gps" data-section className="sec sec--dark sec--gps">
      <div className="sec__inner" data-side="left">
        <div className="copy">
          <div ref={head}>
            <h2 className={`h2 h2--xl reveal${own ? '' : ' h2--product'}`}>{heading}</h2>
            <p className="lead reveal">{c.lead}</p>
          </div>
          <div ref={foot} className="gps__foot">
            {prod && (
              <div className="gps__price">
                <strong>{inr(prod.price)}</strong>
              </div>
            )}
            <div className="hero__actions reveal">
              <a className="btn btn--solid" href={prod ? productUrl(prod) : '/shop?q=player'}>
                {c.buttonLabel} <Icon name="arrow" size={18} />
              </a>
              <a className="btn btn--ghost" href={safeHref(c.secondaryHref)}>{c.secondaryLabel}</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
