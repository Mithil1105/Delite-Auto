# Save buttons stay grey until something changes

| Field          | Value      |
| -------------- | ---------- |
| Feature        | Save buttons are grey and off until a form really differs from what is saved |
| Branch         | jay/features/dealer-admin-latest-updates |
| Status         | Done; merged to main 2026-12-26 |
| Last updated   | 2026-12-26 |

## Summary

A Save button is grey and cannot be pressed while there is nothing to save. The first real change turns it on in its normal colour. Putting the old value back, or saving, turns it grey again.

## How it works

`src/lib/formChanged.ts` compares what is in the form with what is saved. An empty box, `null` and a missing value count as the same, and spaces at the ends are ignored, so opening a form never counts as a change.

| Where | Button |
|---|---|
| Admin, dealer details and new dealer | Save changes / Save draft & continue (`DealerForm.tsx`; autosave of a draft also counts as saved) |
| Admin, dealer users | Save changes in Edit user |
| Admin, dealer branding | Save & publish |
| Admin, dealer order | Save tracking |
| Admin, manager access | Save access |
| Admin, price import preview | Save row |
| Admin, promotions | Save |
| Admin, blog | Save draft (draft post), Update published post (live post) |
| Dealer portal, Account | Save changes, Save name |
| Dealer portal, choose password | Save password, off until both boxes are filled |
| Customer account | Profile Save, Save address |

The website and merchandising editors, support requests and catalogue prices already had this rule.

Not changed on purpose: **Publish** on the website and merchandising pages, because it puts an already saved draft live, and "Move back to draft" / "Publish" on a blog post, because they change its state even when no text changed.

## Look

- `btnPrimary` in `src/dealer/ui.tsx` is grey whenever it is disabled, everywhere it is used (for example Sign in before the boxes are filled).
- `.admin-shell .btn-dark:disabled` and `.btn-outline:disabled` in `src/index.css` give the other admin buttons the same grey.

## Testing

- `src/lib/formChanged.test.ts`: empty values, spaces, order, real changes.
- `src/admin/pages/dealers/DealerForm.test.tsx`: off at first, on after a change, off when put back, off after saving.
- Browser with sample data: grey, blue after a change, grey after saving. The other forms were not opened signed in.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-26 | Claude | First version. |
