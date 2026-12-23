import { useCmsRevision } from "../services/cms/publishSignal";
import { useEffect, useState } from "react";
import { getPublishedPageSections, type PublishedSection } from "../services/cms/publishedCmsService";

/** One query for the whole homepage's published section order/visibility/content — see
 * Documentations MD/delite-admin.md, "Published content performance". Returns null while loading
 * so Home.tsx can render its existing hardcoded order/content unchanged until this resolves,
 * avoiding a visible reflow (spec: avoid homepage flash/layout shift). */
export function useHomepageCms() {
  const [sections, setSections] = useState<PublishedSection[] | null>(null);

  const revision = useCmsRevision();
  useEffect(() => {
    let cancelled = false;
    getPublishedPageSections("homepage").then((s) => {
      // A re-read that comes back empty (a network failure) keeps what is already on screen.
      if (!cancelled && (revision === 0 || s.length > 0)) setSections(s);
    }).catch(() => {
      // Resolve to the built-in homepage defaults on network failure instead of leaving
      // consumers in a permanent loading state.
      if (!cancelled && revision === 0) setSections([]);
    });
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const bySectionKey = new Map((sections ?? []).map((s) => [s.sectionKey, s]));
  return { sections, bySectionKey, loading: sections === null };
}
