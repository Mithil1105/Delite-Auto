# Dealer order alerts with sound

## Metadata

| Field          | Value                                                          |
|----------------|----------------------------------------------------------------|
| Feature name   | Pop-up, chime and spoken alert for dealer order updates        |
| File           | `Documentations MD/dealer-order-sounds.md`                     |
| Branch         | `jay/features/dealer-order-alerts-voice` (first built on `jay/features/dealer-portal-and-security-order-tracking`) |
| Owner          | Jay                                                            |
| Status         | Server and database live 2026-12-08; website not published, not committed |
| Created        | 2026-12-08                                                     |
| Last updated   | 2026-12-22                                                     |

## Summary

When Delite accepts, rejects or updates tracking on an order, the dealer's open portal shows a pop-up,
plays a short chime and speaks a few words ("Order confirmed"). Each dealer user can mute the sound in
Account settings; the pop-up still appears.

## 2026-12-22 change: short alerts, steadier voice

- The pop-up shows only the headline and the order number: "Order approved", "Order rejected" (with
  the reason), or the stage reached ("Packed / ready", "Shipped", "Delivered"). The words "Progress
  updated to", "Sound enabled · You can mute..." and "for DLR-…" are gone. "Click anywhere to hear
  this alert." still shows when the browser is blocking sound.
- The voice says the same headline, and for a stage only the stage ("Delivered").
- A second plain status signal from Odoo used to arrive right after an approval or rejection. It
  replaced the pop-up and cut the voice off; for a rejection it showed "Progress updated to
  Cancelled". Such signals for the same order are now ignored for 60 seconds.
- Voice: picks a real English voice (Indian English first), resumes a paused speech queue, and the
  chime is louder (0.12 → 0.2).
- Files: `DealerToastProvider.tsx` (`showToast({ kind, title, detail, spoken })`), `DealerShell.tsx`
  (`OrderUpdateToast`), `orderAnnouncement.ts`, `Account.tsx` (test sound says "Order approved"),
  `orderSounds.test.tsx`.
- Not checked: hearing it on a real dealer session; the browser used here cannot speak.

## Why

The feature was part-built in the working folder (two failing tests, database column missing, server
not deployed). The user asked to finish it and make it work.

## Scope

Included: finishing and deploying the above, a "Play test sound" button, Escape to close the pop-up.

Not included: sounds in the admin portal; alerts while the dealer portal is closed (no push
notifications or email change); a volume control.

## Implementation notes

- `src/dealer/lib/orderAnnouncement.ts` — chime with Web Audio (different notes for confirmed,
  rejected, progress), then browser speech. No audio files.
- `src/dealer/components/DealerToastProvider.tsx` — the pop-up (12 s), plays the sound unless muted.
  If the browser is still holding sound back, it says "Click anywhere to hear this alert" and plays
  it on that click.
- `src/dealer/DealerShell.tsx` — turns a realtime `order_updated` signal into the message. A
  confirmation made directly in Odoo counts as "Order confirmed".
- `src/dealer/pages/Account.tsx` — "Mute order sounds" tick and "Play test sound".
- `supabase/functions/_shared/dealer/engine.ts` — `account.updateOrderSounds`; `me` returns the
  preference; order signals carry the order number (and the rejection reason).
- `supabase/migrations/20261208130000_dealer_order_sound_preference.sql` —
  `dealer_users.order_sounds_enabled boolean not null default true`.

**How it was deployed.** The migration was run on its own (not `db push`, which would also apply the
held admin-MFA migration) and marked applied. `dealer-portal` and `admin-dealers` were deployed as
their live source plus only the sound changes, because other unfinished server edits were in the
folder at the time.

## Interfaces / data

- `account.updateOrderSounds { enabled: boolean }` → `{ orderSoundsEnabled }`
- `me` / `me.essential`: `user.orderSoundsEnabled`
- Realtime `order_updated` on the private `dealer-orders:{dealerId}` channel:
  `{ orderId, orderNumber, status, cause?, milestone?, reason? }`

## Dependencies

None new.

## Testing / verification

- `npx vitest run` — all pass except the 3 older failures in `src/lib/odooCheckoutHandoff.test.ts`.
  Includes `src/dealer/orderSounds.test.tsx` (sound, mute, Escape) and an engine test for the saved
  preference.
- Browser: the pop-up played three notes on a running audio context and speech started. With the
  page never clicked, nothing played until the first click, then it did.
- `orderSounds.test.tsx` also feeds the portal each signal the server can send (accepted, rejected,
  tracking, confirmed in Odoo) and checks the words shown and spoken.
- Database: column present (`boolean`, default `true`, not null). Both functions match what was sent
  and answer 401 to a signed-out request.
- Not checked: a real admin accepting an order while a real dealer session is open.

## Known issues / follow-ups

- Browsers block sound until the person has clicked or typed on the page once after loading it; the
  alert is then played late, on that click.
- The portal must be open in a tab. Each open tab plays its own alert.
- Spoken voice depends on the voices installed on the device.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | A blocked alert is played on the first click; test covers every signal |
| 2026-12-22 | Claude | Shorter pop-up text, approve/reject voice kept when a second status signal follows, steadier voice. |
