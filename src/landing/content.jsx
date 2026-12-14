// Published landing content (Admin → Website → Landing Page), with built-in defaults. The content this browser saw
// last is kept, so later visits draw the page at once; a newer publish replaces it as soon as it arrives. The very
// first visit waits for the content (or 3 s, then the defaults), so the scroll animations measure the final layout.
import { createContext, useContext, useEffect, useState } from 'react';
import { getPublishedPageSections } from '../services/cms/publishedCmsService';
import { mergeLandingContent } from '../data/landingContent';

const Content = createContext(mergeLandingContent());
export const useContent = (group) => useContext(Content)[group];

const KEY = 'delite:landing-content';
const readSaved = () => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const parse = (text) => {
  try {
    return mergeLandingContent(JSON.parse(text));
  } catch {
    return null;
  }
};

export function ContentProvider({ children }) {
  const [content, setContent] = useState(() => parse(readSaved()));

  useEffect(() => {
    let live = true;
    const showDefaults = () => live && setContent((old) => old ?? mergeLandingContent());
    const timer = setTimeout(showDefaults, 3000);
    getPublishedPageSections('landing').then((sections) => {
      const published = sections.find((s) => s.sectionKey === 'content')?.content;
      if (!published) return showDefaults(); // could not be read: whatever was saved stays on screen
      const text = JSON.stringify(published);
      if (!live || text === readSaved()) return showDefaults();
      try {
        window.localStorage.setItem(KEY, text);
      } catch {
        /* storage blocked: the next visit waits for the content again */
      }
      setContent(mergeLandingContent(published));
      // other text can change section heights: let the scroll maths measure the page again
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      return undefined;
    }, showDefaults);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  return content ? <Content.Provider value={content}>{children}</Content.Provider> : null;
}
