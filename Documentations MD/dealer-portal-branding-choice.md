# Dealer portal: Appearance (with / without Delite Auto branding) and a smaller search bar

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Appearance choice in the dealer portal header |
| File           | `Documentations MD/dealer-portal-branding-choice.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Done (front end only); not seen signed in; not committed |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-09 |

## Summary

Changed 2026-12-09: dealers no longer have an Appearance button. An admin chooses where the Delite Auto logo
shows, on the dealer's **Branding** tab ("Delite Auto logo in this dealer's portal"):

- **Bottom of side menu** (default): logo at the bottom of the left menu.
- **Top bar watermark**: logo in the top bar beside the notification bell.
- **No watermark**: nothing from Delite Auto.

"Use this for all dealers" on the same tab applies the chosen option to every dealer the admin may manage
(asks for confirmation first). New dealers start with the bottom-of-menu logo.

## Scope

- Stored per dealer: `dealer_branding.delite_mark` (`footer` | `header` | `none`), migration
  `20261209140000_dealer_delite_mark.sql` (applied live). Sent to the portal as `branding.deliteMark` in `me.essential`.
- Admin actions: `dealers.branding` (`deliteMark`) and `dealers.deliteMarkAll`.
- Removed: `AppearanceDialog.tsx`, `lib/brandingPref.ts`, the header button and phone menu item. The old
  per-browser choice (`dealer.appearance.branding`) is ignored; every dealer starts on the default.

## Implementation notes

`src/dealer/DealerShell.tsx`, `src/admin/pages/dealers/DealerTabs.tsx` (`DealerBranding`),
`supabase/functions/_shared/dealer/engine.ts`.

## Testing / verification

`src/dealer/ShellBranding.test.tsx` (footer default, header, none, no Appearance control); engine e2e test for
default, validation, per-dealer and all-dealers. `admin-dealers` and `dealer-portal` deployed. Not yet seen in a browser.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Added the Appearance button and pop-up with previews, header and side-menu branding, smaller search bar; removed the footer bar. |
| 2026-12-09 | Claude | Appearance removed from the dealer portal; admin now sets the Delite Auto logo (bottom of menu / top bar / none) per dealer or for all, on the Branding tab. |
| 2026-12-09 | Claude | The "Show the public reference price to this dealer" option moved from the Branding tab to the top of Catalogue & Pricing; it saves as soon as it is ticked. Same setting, same default (off). |
