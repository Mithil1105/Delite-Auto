# Proposal: move the database from Tokyo to Mumbai

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Move the Supabase database to Mumbai (ap-south-1) |
| File           | `Documentations MD/database-move-to-mumbai.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking-sounds-cart-pricing-support` |
| Owner          | Jay |
| Status         | Proposal only; nothing has been changed; needs seniors' approval |
| Created        | 2026-12-09 |
| Last updated   | 2026-12-12 |

## The problem in one paragraph

The website, admin panel and dealer portal feel slow the first time a screen is opened. Caching and
page prefetching are already in place, so what remains is distance. Our database is in **Tokyo**, while
our users, the server functions and Odoo are in **India**. A single screen makes several database
requests, and each one travels thousands of kilometres each way, roughly 100-200 ms per request (an
estimate from the distance, not yet a measured figure). Odoo also paces calls at about 200 ms each, which
a move does not change.

## Proposal

Create a new Supabase project in **Mumbai (ap-south-1)**, copy everything across, test it privately,
then switch the website and dealer portal over in a short maintenance window. Supabase cannot change the
region of an existing project, so this is a copy and a switch, not a setting.

## Expected benefit

- Screens that wait on several database requests (admin orders, dealer catalogue, dealer order list,
  sign-in checks) get faster on a first visit, because each request becomes a few milliseconds instead of
  about 150.
- Benefits every user at once, with no change to how screens look or work.
- Honest limit: Odoo-backed data (live prices, stock) stays as slow as Odoo is.

## Steps

1. Create the new project in Mumbai (same Supabase account and plan).
2. Copy tables and data, sign-in accounts (admins, dealers, customers), uploaded files, security
   rules, all edge functions, and the secrets (Odoo, WhatsApp, email, Razorpay).
3. Test the new project privately with a copy of the website pointed at it: sign-in, orders, the dealer
   portal, payments in test mode, file uploads.
4. Maintenance window: freeze changes, copy the last changes, switch the website and dealer portal to the
   new project's address and keys, update the Razorpay webhook address, redeploy, check.
5. Keep the Tokyo project untouched for about a week as a safety net, then retire it.

## Risks and how we handle them

| Risk | Handling |
|---|---|
| Downtime during the switch (expect about 15-30 minutes) | Do it at night; show the maintenance page; rehearse once first |
| Orders or payments lost in the window | Freeze changes first; copy the final changes after the freeze; check order counts match before opening |
| Project address and keys change | List every place that uses them (website settings, dealer portal, webhooks, server secrets) and update all in one pass |
| Dealers or customers may have to sign in again | Tell them beforehand; passwords are copied with the accounts |
| Something is wrong after the switch | Tokyo stays intact, so we can switch back |

## What we need from the seniors

1. Approval for the plan.
2. A night-time maintenance window of about one hour (the switch itself is shorter).
3. Access to create the Mumbai project, with billing on the same account.
4. Someone who can update the Razorpay webhook address.

## Revision log

| Date       | Author | Change |
|------------|--------|--------|
| 2026-12-09 | Claude | Wrote the proposal. Nothing has been changed. |
| 2026-12-12 | Claude | Added the missing row in index.md. |
