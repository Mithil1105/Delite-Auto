import { useEffect, useMemo, useRef, useState } from 'react';
import { VEHICLES, YEARS, POPULAR } from '../data/vehicles.js';
import { inr, productUrl, useProduct } from '../data/live.js';
import { shop } from '../shopStore.js';
import { store } from '../store.js';
import { HOTSPOTS } from '../config.js';
import { Icon } from '../components/Bits.jsx';
import { useContent } from '../content.jsx';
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
  const [year, setYear] = useState(saved?.year || '');

  const brands = Object.keys(VEHICLES[type]);
  const models = brand ? VEHICLES[type][brand] || [] : [];
  const ready = brand && model;

  useEffect(() => {
    if (brand && !VEHICLES[type][brand]) setBrand('');
  }, [type, brand]);

  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    shop.setVehicle({ type, brand, model, year });
    window.location.href = `/shop?q=${encodeURIComponent(model)}`;
  };

  return (
    <section id="finder" data-section className="sec sec--dark">
      <div className="sec__inner" data-side="left">
        <div className="copy copy--f">
          <Tag>{c.tag}</Tag>
          <h2 className="h2 reveal">{c.title}</h2>
          <p className="lead reveal">{c.lead}</p>

          <form className="finder reveal" onSubmit={submit}>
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
                <select value={brand} onChange={(e) => { setBrand(e.target.value); setModel(''); }}>
                  <option value="">Select brand</option>
                  {brands.map((b) => <option key={b}>{b}</option>)}
                </select>
              </label>
              <label>
                <span>Model</span>
                <select value={model} onChange={(e) => setModel(e.target.value)} disabled={!brand}>
                  <option value="">{brand ? 'Select model' : 'Model'}</option>
                  {models.map((m) => <option key={m}>{m}</option>)}
                </select>
              </label>
              <label>
                <span>Year</span>
                <select value={year} onChange={(e) => setYear(e.target.value)} disabled={!model}>
                  <option value="">Any year</option>
                  {YEARS.map((y) => <option key={y}>{y}</option>)}
                </select>
              </label>
            </div>
            <button type="submit" className="btn btn--solid btn--block" disabled={!ready}>
              {ready ? `Show ${model} accessories` : 'Select your vehicle'} <Icon name="arrow" size={18} />
            </button>
          </form>

          <div className="chips reveal">
            <span>Popular:</span>
            {POPULAR.map((v) => (
              <button key={v.model} type="button" onClick={() => { setType(v.type); setBrand(v.brand); setModel(v.model); }}>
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
            <a className="btn btn--solid" href={safeHref(c.buttonHref)}>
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
export function GpsBanner() {
  const c = useContent('gps');
  const prod = useProduct(c.product[0]);
  return (
    <section id="gps" data-section className="sec sec--dark sec--gps">
      <div className="sec__inner" data-side="left">
        <div className="copy">
          <h2 className="h2 h2--xl reveal">{c.title}</h2>
          <p className="lead reveal">{c.lead}</p>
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
    </section>
  );
}
