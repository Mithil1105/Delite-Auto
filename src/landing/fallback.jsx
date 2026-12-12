import { Component } from 'react';
import { fallBackToClassicHome } from '../lib/threeDFallback';

// What counts as "the 3D page cannot run", and the pieces that notice it. Whatever they notice ends the same way:
// fallBackToClassicHome() opens the classic home page (/store). See src/lib/threeDFallback.ts.

/** A model status that means the model did not come up (no model, failed, or no parts file). */
export const modelFailed = (s) => s.status === 'placeholder' || s.status === 'error' || s.status === 'empty';

/** No byte of the model for this long while it downloads = failed. (Decoding after the download has no limit.) */
export const STALL_MS = 30000;
/** A lost WebGL context normally comes straight back; if it has not after this long, 3D is gone. */
export const CONTEXT_RESTORE_MS = 4000;

/** Catches errors thrown while the canvas is created or drawn, e.g. a browser without WebGL. */
export class ThreeBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    fallBackToClassicHome(`3D crashed: ${error?.message || error}`);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Keeps a WebGL canvas alive: lets the browser restore a lost context (preventDefault) and redraws when it does.
 * If the context stays lost for CONTEXT_RESTORE_MS while the page is on screen, 3D is given up. The clock does not
 * run while the tab is hidden (browsers drop and restore contexts of background tabs on their own).
 */
export function watchContext(canvas, redraw) {
  let lost = false;
  let timer = 0;
  const arm = () => {
    clearTimeout(timer);
    if (lost && document.visibilityState === 'visible') {
      timer = setTimeout(() => fallBackToClassicHome('the WebGL context was lost'), CONTEXT_RESTORE_MS);
    }
  };
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    arm();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    clearTimeout(timer);
    redraw();
  });
  document.addEventListener('visibilitychange', arm);
}

/**
 * Calls onStall() when bump() has not been called for `ms` (the download made no progress). Call done() when the
 * download has finished or the load was cancelled.
 */
export function stallWatch(onStall, ms = STALL_MS) {
  let last = Date.now();
  let live = true;
  const id = setInterval(() => {
    if (live && Date.now() - last > ms) {
      live = false;
      clearInterval(id);
      onStall();
    }
  }, 1000);
  return {
    bump() {
      last = Date.now();
    },
    done() {
      live = false;
      clearInterval(id);
    },
  };
}
