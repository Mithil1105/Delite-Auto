// Published landing content (Admin → Website → Landing Page), with built-in defaults. The page renders once the
// content has arrived (or after 3 s with the defaults), so the scroll animations measure the final layout.
import { createContext, useContext, useEffect, useState } from 'react';
import { getPublishedPageSections } from '../services/cms/publishedCmsService';
import { mergeLandingContent } from '../data/landingContent';

const Content = createContext(mergeLandingContent());
export const useContent = (group) => useContext(Content)[group];

export function ContentProvider({ children }) {
  const [content, setContent] = useState(null);

  useEffect(() => {
    let done = false;
    const finish = (saved) => {
      if (done) return;
      done = true;
      setContent(mergeLandingContent(saved));
    };
    const timer = setTimeout(finish, 3000);
    getPublishedPageSections('landing').then(
      (sections) => finish(sections.find((s) => s.sectionKey === 'content')?.content),
      () => finish()
    );
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, []);

  return content ? <Content.Provider value={content}>{children}</Content.Provider> : null;
}
