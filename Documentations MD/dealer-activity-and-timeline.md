# Readable dealer activity log and shorter order timeline

## Metadata

| Field          | Value                                   |
|----------------|------------------------------------------|
| Feature name   | Plain-language activity log with real names; collapsible order timeline |
| File           | `Documentations MD/dealer-activity-and-timeline.md` |
| Branch         | `jay/features/dealer-portal-and-security-order-tracking` (uncommitted) |
| Owner          | Jay |
| Status         | `admin-dealers` deployed (2026-12-08); website not published |
| Created        | 2026-12-08 |
| Last updated   | 2026-12-08 |

## Summary

The order timeline in both portals shows the latest 4 updates with "View more" / "View less". The
admin dealer Activity tab reads as sentences (no event codes or JSON) and names the person who
did each thing. The admin order timeline names the person too. Product entries (including the items
of a placed order) show the product picture, and a person's name can be added or changed from the
Who column. The dealer section tabs and the Catalogue & Pricing table no longer scroll sideways.

## Why

Owner request (2026-12-08): the timeline grew too long, the activity log was unreadable, and
"Admin" / "Dealer" in the Who column did not say which person.

## Scope

Included: dealer and admin order timelines, admin Activity tab.

Not included: the dealer timeline still shows no names (dealers do not see which Delite person
acted); the Activity search still matches the underlying event code, not the sentence.

## Implementation notes

- `src/dealer/OrderTimeline.tsx` — shared by both portals. Oldest to newest; the earlier entries
  are hidden. Timelines of 5 or fewer have no button.
- `src/admin/pages/dealers/activityText.ts` — one sentence and detail lines per event type;
  unknown events fall back to the event name in words.
- `DealerTabs.tsx` — Activity columns are When / Who / What happened; rows with more than 4
  detail lines collapse.
- Name shown: admin = profile full name, else account email. Dealer user = contact person name
  when it is the contact email, else their email or mobile number. No actor = "System".
- Product detail lines are `{ variantId, templateId, name, note }`; pictures use the same
  `useProductImages` hook as the catalogue table.
- Who column: dealer logins show their email or mobile and "Add name" / "Edit name" (saved with
  `dealers.setUserName`). An admin sees "Change my name" on their own entries only (updates their
  `profiles.full_name`). No dealer user had a saved name on 2026-12-08, so the contact-person
  field is what shows until one is added.
- Catalogue table: price + tax basis, from + until, MOQ + pack, and status + visible are stacked;
  below the `xl` breakpoint each row becomes a card.
- First sign-in is logged once: `resolveSession` uses `activateDealer` / `activateDealerUser`, which
  only change a row still "invited"; only the request that changed it writes the entry. A later
  user's first sign-in is `team.user_activated`, not another `dealer.activated`. Older duplicate
  entries stay (the audit log cannot be edited). Needs `dealer-portal` (deployed 2026-12-08).
- Tabs wrap instead of using `overflow-x-auto`, which caused a stray vertical scrollbar.
- `engine.ts` (`peopleNames`, `activityLookups`) — a failed name or Odoo lookup never fails the
  log; the id-based fallback is shown.

## Interfaces / data

- `audit.list` rows gain `actorName`; the response gains
  `lookups { people, products, templates, orders, orderItems, dealers, accounts }`.
- Admin `orders.get` timeline entries gain `byName`. Dealer `orders.get` does not.
- New repo method `accountNames(ids)`. No database change.

## Dependencies

Names need the deployed `admin-dealers` function (done 2026-12-08).

## Testing / verification

- `engine.activity.test.ts`, `activityText.test.ts`, `OrderTimeline.test.tsx`.
- Dealer and admin tests: 164 passed; `tsc -b` and `npm run build` pass.
- Catalogue table checked at 1573, 1280 (with sidebar) and 1100 px: no horizontal scroll.
- Screens viewed with sample data on a temporary page (since removed).
- Not verified: the tabs with live data while signed in.

## Known issues / follow-ups

- Entries show the person's current name, not the name at the time.

## Revision log

| Date       | Author | Change          |
|------------|--------|-----------------|
| 2026-12-08 | Claude | Initial version |
| 2026-12-08 | Claude | Product pictures in activity, name editing in Who, no scrollbars on tabs or catalogue table; `admin-dealers` redeployed |
| 2026-12-08 | Claude | Fixed the doubled "signed in for the first time" entry; `dealer-portal` redeployed |
| 2026-12-08 | Claude | Removed the "Change my name" button from the activity log (owner request); admins can no longer rename themselves there. "Add name" / "Edit name" for dealer logins stays. Supersedes any earlier mention above. Local only. |
