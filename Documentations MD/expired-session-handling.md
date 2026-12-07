# Expired sign-in handling (admin dealers and dealer portal)

## Metadata

| Field          | Value                                        |
|----------------|----------------------------------------------|
| Feature name   | Expired sign-in handling                     |
| File           | `Documentations MD/expired-session-handling.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` |
| Owner          | Claude                                       |
| Status         | Done — included in the pushed feature branch |
| Created        | 2026-12-07                                   |
| Last updated   | 2026-12-07                                   |

## Summary

When Supabase Auth no longer knows the browser's session, dealer and admin-dealers requests now say
the sign-in expired and clear the dead session, instead of reporting a network failure.

## Why

The admin Dealers page showed "Couldn't reach the server" while the server was answering 401. Auth
logs showed `session_not_found`: the stored session had been ended on the server.

## Scope

Included: `callApi` (all `admin-dealers` and `dealer-portal` calls). Not included: other admin pages
that call Edge Functions directly, and the header "Odoo Error" badge.

## Implementation notes

- File: `src/dealer/lib/transport.ts` — on HTTP 401, ask Auth with `getUser()`. Only a 4xx answer
  signs out, with `scope: "local"`, so a network failure never signs anyone out. The error thrown is
  `UNAUTHENTICATED`.

## Interfaces / data

New `ApiError` code: `UNAUTHENTICATED`.

## Dependencies

N/A

## Testing / verification

`npx tsc -b` passes. In the preview browser, opening `/admin/dealers` with a session the server
rejected (401) now lands on `/admin/login?returnTo=%2Fadmin%2Fdealers`.

## Known issues / follow-ups

Direct `supabase.functions.invoke` callers elsewhere in the admin still show their own messages.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-07 | Claude | Initial version |
