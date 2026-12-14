/**
 * Which articles the two blog sections of the 3D landing page show (below Trending products, and below the
 * testimonials). The admin picks a category per section under Admin → Website → Landing Page.
 * See Documentations MD/landing-blog-sections.md.
 */
import type { BlogPost } from "./blog";

/** One full row of cards: newer articles replace the oldest automatically. */
export const ARTICLES_PER_SECTION = 3;

export interface BlogSectionChoice {
  visible: boolean;
  /** "" = every category */
  category: string;
}

const sameCategory = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * `posts` are the live articles, newest first. An article is never shown twice on the page: a section with a
 * chosen category takes its articles first, then a section set to "all categories" takes the newest of the rest.
 */
export function pickBlogSections(posts: BlogPost[], first: BlogSectionChoice, second: BlogSectionChoice): [BlogPost[], BlogPost[]] {
  const taken = new Set<string>();
  const take = (choice: BlogSectionChoice) => {
    if (!choice.visible) return [];
    const list = posts
      .filter((p) => !taken.has(p.id) && (!choice.category.trim() || sameCategory(p.category, choice.category)))
      .slice(0, ARTICLES_PER_SECTION);
    list.forEach((p) => taken.add(p.id));
    return list;
  };
  if (!first.category.trim() && second.category.trim()) {
    const lower = take(second);
    return [take(first), lower];
  }
  const upper = take(first);
  return [upper, take(second)];
}
