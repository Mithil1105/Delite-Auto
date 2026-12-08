# Logo links back to the home page

> Documents the header logo/title behaviour in the admin panel and the dealer portal.

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Logo links back to the home page |
| File           | `Documentations MD/portal-logo-home-link.md` |
| Branch         | main |
| Owner          | Claude |
| Status         | Done (local only) |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

Clicking the portal's logo or name goes to its public landing page: `/` (the website) from the
admin panel, `/dealer` from the dealer portal.

## Why

The user asked for a way back to the landing page from the logo and display name, and then
confirmed the addresses: `/dealer` for dealers, `/` for admin.

## Implementation

- `src/admin/components/AdminSidebar.tsx`: the "Delite Admin" title (was plain text) links to `/`.
  Hidden when the sidebar is collapsed.
- `src/dealer/DealerShell.tsx`: header logo + name and the name in the mobile menu link to the
  portal root (was `/dashboard`).
- `src/dealer/pages/public.tsx`: on the welcome page a signed-in dealer sees "My dashboard"
  (header and hero) instead of "Dealer Login".

Neither link signs anyone out.

## Testing

`npx tsc -b` passes. Admin title and the signed-out welcome page checked in the preview. The
signed-in dealer view was not checked (preview has no dealer session).

## Risks / limitations

Local only until the website is published.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-08 | Claude | Created. |
| 2026-12-08 | Claude | Logos now open the public landing pages instead of Overview. |
