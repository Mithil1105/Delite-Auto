# Services and service enquiries

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Services and service enquiries |
| File           | `Documentations MD/services-and-enquiries.md` |
| Branch         | jay/features/dealer-admin-latest-updates |
| Owner          | Jay |
| Status         | Done; merged to main |
| Created        | 2026-12-31 |
| Last updated   | 2027-01-01 |

## Summary

The owner adds services in Admin → Services. They show on the website like products, but the customer sends an
enquiry instead of buying. Enquiries arrive in Admin → Services → Enquiries.

## Why

Jay asked for services that look like products, entered by the owner and shown on the main website directly, with one
enquiry button instead of Add to Cart and Buy Now, and the requests going to the admin.

## Scope

Included: add, edit, hide, show and delete services; service list and service page; an enquiry form that works without
signing in; an enquiry list with a status, Call and WhatsApp buttons; a red count of new enquiries in the admin menu;
English, Hindi and Gujarati texts on the website.

Not included: services in the header search or on the homepage, reviews and wishlist for services, any link to Odoo.

## Implementation notes

- `supabase/migrations/20261231090000_services.sql`: both tables and their access rules.
- `supabase/functions/service-enquiry/index.ts`: the only writer of enquiries. 8 requests per 10 minutes per visitor and
  a hidden box that catches bots. The input rules are in `supabase/functions/_shared/service/enquiry.ts`.
- `src/services/services/serviceService.ts`, `src/hooks/useServices.ts`: reading and saving. The website list uses the
  `cms:` cache, so a save refreshes pages that are already open.
- `src/pages/Services.tsx`, `src/pages/ServiceDetail.tsx`, `src/components/service/`: the website pages and the form.
- `src/components/service/whatsapp.ts`: the green "Enquire on WhatsApp" button on the service page opens a chat with
  the number set in admin and a ready message: service name, chosen option, price if set, and the page link. The customer presses
  Send. These chats are not saved in Admin → Enquiries.
- `src/admin/pages/services/WhatsAppNumber.tsx`: the "WhatsApp number" button beside Add service. One number for all
  services, +91 85110 90909 unless changed. The website reads it on every page view; if it can't, it uses the default.
- `supabase/migrations/20261231120000_service_settings.sql`: the one-row table that keeps the number.
- `src/admin/pages/services/`: the list, the editor and the enquiries.
- `src/components/Header.tsx`: "Services" joins the menu by itself once one visible service exists, unless the admin's own
  menu already contains `/services` (shown or hidden). The search box now shrinks when the menu is long; with the extra
  item the cart icon would otherwise leave the screen at 1280 px.
- A returning visitor can see the menu without "Services" until the next page load, because the saved list shows first.
- A service's address is made from its name once and never changes, so shared links keep working.
- An enquiry keeps a copy of the service name, so it stays readable after the service is renamed.
- Delete sends the service and its enquiries to the Recycle bin; see [recycle-bin.md](recycle-bin.md).

## Interfaces / data

- `services`: everyone reads visible rows; owner and admin read and change all of them.
- `service_enquiries`: owner, admin and support read them and change only the status. Visitors cannot read or write.
- `service_settings`: everyone reads the WhatsApp number; only owner and admin change it.
- Pages: `/services`, `/service/:slug`, `/admin/services`, `/admin/services/:id`, `/admin/service-enquiries`.

## Dependencies

`CONTACT_NOTIFICATION_EMAIL` (Supabase secret) for an email on each enquiry. It did not appear in the secrets list on
2026-12-31, so no email is expected yet. The enquiry is saved either way.

## Testing / verification

- Automated: `src/admin/pages/services/services.test.tsx`, `supabase/functions/_shared/service/enquiry.test.ts`. Type
  checks and both builds pass. In the full test run only the 3 older `buildHandoffUrl` tests fail.
- Live database and function: a visitor was refused when reading enquiries and when writing to either table. A bad id, an
  unknown service and a missing choice were refused. One test enquiry was saved; it and its test service were removed.
- Browser with sample data: list, service page, enquiry form and the three admin pages at 1280 px; list, enquiry form and
  the three admin pages at 375 px. The page did not scroll sideways at any width tried from 320 to 1920 px.
- Not tested: adding a service or a photo while signed in as admin on the live database.

## Known issues / follow-ups

- Set `CONTACT_NOTIFICATION_EMAIL` to get enquiry emails.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-31 | Claude | First version |
| 2026-12-31 | Claude | "Enquire on WhatsApp" button on the service page, to +91 85110 90909 |
| 2026-12-31 | Claude | The WhatsApp number is set in Admin → Services |
| 2027-01-01 | Claude | Latest `main` brought in, checks run again, pushed and merged to `main` |
| 2027-01-01 | Claude | Delete goes to the Recycle bin, with the enquiries |
