# Blog sections on the 3D landing page

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Blog sections on the 3D landing page    |
| File           | `Documentations MD/landing-blog-sections.md` |
| Branch         | `preet/features/3d`                     |
| Owner          | Preet                                   |
| Status         | Done (verified locally; not deployed) |
| Created        | 2026-12-14                              |
| Last updated   | 2026-12-14                              |

## Summary

The landing page (`/`) has two blog sections: one below Trending products and one below the testimonials. The admin
chooses which blog category each one shows, and new articles appear and line up by themselves.

## Why

Requested so that blog articles are part of the home page, with the admin deciding which ones appear in each place.

## Scope

Included: the two sections, their admin settings (show/hide, category, label, heading, link text), layouts for desktop,
tablet and phone, and the rule that decides which article goes where.

Not included: writing articles (already under Admin → Website → Blog), hand-picking single articles, a category filter on
`/blog`, translations of the two sections (the landing page is English; article titles use the English text), and side
dots for the two sections. No database change.

## Implementation notes

- `src/landing/sections/Blog.jsx` — `useLandingBlog()` (one request for both sections) and `BlogSection`.
- `src/lib/landingBlog.ts` — `pickBlogSections()`:
  - each section shows up to **3** of the newest published articles (`ARTICLES_PER_SECTION`), one full row;
  - an article is never on the page twice: a section with a chosen category takes its articles first, then a section set
    to "All categories" takes the newest of the rest;
  - categories are compared ignoring case and outer spaces.
- A section with no article to show (or switched off) draws nothing.
- Layout (`src/landing/shop.css`, "blog"): three articles = three columns, two = two halves, one = a wide card with the
  picture on the left. Phones and upright tablets use the same swipe row and dots as Trending, with a plain "View all
  articles" link at the top right. Phones held sideways list the articles one under another.
- `src/landing/Chrome.jsx` — the top bar's light/dark check now looks the sections up on every pass, because these two
  appear only after the articles load.

## Interfaces / data

Landing content (CMS page `landing`, section `content`, JSON — no migration):

| Group | Fields | Defaults |
|---|---|---|
| `blogTrending` (admin "6b · Blog below Trending products") | `visible`, `category`, `tag`, `title`, `buttonLabel` | shown, all categories, "From the blog", "Fresh from the road.", "View all articles" |
| `blogReviews` (admin "9b · Blog below Testimonials") | same | shown, **Car Care**, "Guides", "Tips to keep your ride new.", "View all articles" |

New field kind `blogCategory` (`src/data/landingContent.ts`). In the editor it is a list of the categories in use plus
the usual ones, each with its number of published articles.

## Dependencies

`blog_posts` table and `listPublishedPosts` from the existing blog feature.

## Testing / verification

- `npx vitest run` — 410 passed, 1 skipped (includes `src/lib/landingBlog.test.ts`). `npm run build` passed.
- Headless browser against the live data on the dev server at 1440×900, 820×1180, 740×360, 390×844 and 320×568: both
  sections appear with the expected articles, no sideways scroll, no script errors.
- Not checked: the new admin fields in a signed-in browser session, real devices, the one-to-three column layouts with a
  third article in one section (only three articles exist today).

## Known issues / follow-ups

- With the three articles that exist today, the first section shows two and the second shows one (Car Care).
- The second section stays hidden if its category has no published article.
- Some existing articles have test-like titles ("Wurth") and banner-shaped covers that are cropped to 16:9.

## Revision log

| Date       | Author | Change                                  |
|------------|--------|------------------------------------------|
| 2026-12-14 | Claude | Initial version |
