import { useEffect, useRef, useState } from 'react';
import { store } from './store.js';
import { HIDE_AFTER_VH } from './config.js';

// Which screens get the stacked "phone" page layout, and which get swipe rows. The same two conditions are
// written out in styles.css (search "portrait"): change them together.
//   COMPACT: phones (also held sideways: short screens) and tablets held upright (iPad mini up to iPad Pro 12.9").
//            Everything else is laid out like a desktop, text beside the car: desktops, tablets held sideways,
//            unfolded phones (Pixel Fold 841x701, Galaxy Fold, Surface Duo spanned) and any landscape window at
//            least 760px wide and 560px tall.
//   SWIPE:   the shop rows (Trending, Shop by your car) become one swipe row with dots. Phones in landscape
//            keep the grid, they are too short for a row of tall cards.
export const COMPACT_QUERY = '(max-width: 759px), (max-width: 900px) and (max-height: 559px), (max-width: 1100px) and (orientation: portrait)';
export const SWIPE_QUERY = '(max-width: 560px), (max-width: 1100px) and (orientation: portrait)';

// Scroll -> fractional section index (0 .. N-1) + which section is active.
export function useScrollProgress() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    let tops = [];
    let hideFrom = Infinity; // scroll position from which the 3D scene is switched off

    const update = () => {
      const y = window.scrollY;
      let s = 0;
      for (let i = 0; i < tops.length - 1; i++) {
        if (y >= tops[i]) s = i + Math.min(1, (y - tops[i]) / (tops[i + 1] - tops[i]));
      }
      store.section = s;
      // once the shopping part of the page is reached the 3D scene is switched off
      const hide = y >= hideFrom;
      if (hide !== store.hidden) {
        store.hidden = hide;
        // also off at DOM level (styles.css): even a frame the canvas still holds can not be seen from here on
        document.documentElement.classList.toggle('scene-off', hide);
        store.invalidate();
      }
      setActive(Math.round(s));
      store.invalidate();
    };

    const measure = () => {
      const secs = [...document.querySelectorAll('[data-section]')];
      tops = secs.map((el) => el.getBoundingClientRect().top + window.scrollY);
      // The shop starts with Trending, an opaque section stacked above the 3D scene: once its top reaches the top
      // of the screen it covers everything the scene could show, so the scene is off from there. (A fixed delay
      // after that left the dark "Numbers" section on screen with the car still drawn behind it on phones and
      // tablets, where Trending and Shop by your car are short.) Without Trending: the old delay.
      const last = secs.length - 1;
      hideFrom = last < 0 ? Infinity : secs[last].id === 'trending' ? tops[last] : tops[last] + window.innerHeight * HIDE_AFTER_VH;
      update();
    };

    measure();
    // preview helper: /?section=4 opens the page already scrolled to that section
    const jump = Number(new URLSearchParams(location.search).get('section'));
    if (jump > 0 && tops[jump] !== undefined) window.scrollTo({ top: tops[jump], behavior: 'instant' });
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', measure);
    window.addEventListener('load', measure);
    document.fonts?.ready.then(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);

    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', measure);
      window.removeEventListener('load', measure);
      ro.disconnect();
      document.documentElement.classList.remove('scene-off');
      store.hidden = false;
    };
  }, []);

  return active;
}

// Phones: the story pages (home, finder, carpets, interior, GPS) are one screen each. If scrolling comes to
// rest a little way off the top of one (SETTLE_REACH px), ease it onto the top so its heading sits right under
// the top bar. It only acts once scrolling has really ended ('scrollend', or a quiet timer where a browser
// lacks it), never while a finger or wheel is still moving, and only for a small distance, so it can never hold
// a page back (CSS scroll-snap did: a mouse wheel could not leave a snapped page).
const SETTLE_REACH = 64;
export function usePageSettle() {
  useEffect(() => {
    const phone = window.matchMedia(COMPACT_QUERY);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer = 0;
    let touching = false;
    let lastInput = 0;

    const settle = () => {
      clearTimeout(timer);
      if (!phone.matches || touching) return;
      if (performance.now() - lastInput < 150) {
        timer = setTimeout(settle, 150); // still being scrolled by hand: look again shortly
        return;
      }
      if (window.visualViewport && window.visualViewport.scale > 1.01) return; // pinch-zoomed in: leave it
      const y = window.scrollY;
      let best = null;
      for (const el of document.querySelectorAll('[data-section]:not(#trending)')) {
        const top = Math.round(el.getBoundingClientRect().top + y);
        const d = Math.abs(top - y);
        if (d > 1 && d <= SETTLE_REACH && (best === null || d < Math.abs(best - y))) best = top;
      }
      if (best !== null) window.scrollTo({ top: best, behavior: calm.matches ? 'auto' : 'smooth' });
    };
    const input = () => {
      lastInput = performance.now();
    };
    const down = () => {
      touching = true;
      input();
    };
    const up = () => {
      touching = false;
      input();
      if (!ends) later();
    };
    const ends = 'onscrollend' in window;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(settle, 200);
    };

    const opts = { passive: true };
    window.addEventListener(ends ? 'scrollend' : 'scroll', ends ? settle : later, opts);
    window.addEventListener('wheel', input, opts);
    window.addEventListener('touchstart', down, opts);
    window.addEventListener('touchmove', input, opts);
    window.addEventListener('touchend', up, opts);
    window.addEventListener('touchcancel', up, opts);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(ends ? 'scrollend' : 'scroll', ends ? settle : later);
      window.removeEventListener('wheel', input);
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', input);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
    };
  }, []);
}

// Fade/slide elements in once as they enter the viewport.
export function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.15 }
    );
    // Also watch text that is created later (a section rebuilt by a live update, say): unwatched, it
    // would keep its starting opacity of 0 and never be seen. Observing an element twice is harmless.
    const watch = () => document.querySelectorAll('.reveal:not(.is-in)').forEach((el) => io.observe(el));
    watch();
    const added = new MutationObserver(watch);
    added.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      added.disconnect();
    };
  }, []);
}

// Phones: some sections show their 3D subject between a top and a bottom block of content. This measures
// that space (as fractions of the screen) for the camera (store.clear[name]) and for the CSS
// (--<name>-top / --<name>-bottom). Returns the refs for the two blocks.
export function useClearSpace(name) {
  const head = useRef(null);
  const foot = useRef(null);
  useEffect(() => {
    const phone = window.matchMedia(COMPACT_QUERY);
    const place = () => {
      if (!phone.matches) return;
      const section = head.current.closest('section').getBoundingClientRect();
      const top = (head.current.getBoundingClientRect().bottom - section.top) / window.innerHeight;
      const bottom = (foot.current.getBoundingClientRect().top - section.top) / window.innerHeight;
      store.clear[name] = { y: 0.5 - (top + bottom) / 2, height: Math.max(0.15, bottom - top) };
      const css = document.documentElement.style;
      css.setProperty(`--${name}-top`, `${(top * 100).toFixed(1)}%`);
      css.setProperty(`--${name}-bottom`, `${(bottom * 100).toFixed(1)}%`);
      store.invalidate();
    };
    const sizes = new ResizeObserver(place);
    sizes.observe(head.current);
    sizes.observe(foot.current);
    window.addEventListener('resize', place);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [name]);
  return [head, foot];
}
