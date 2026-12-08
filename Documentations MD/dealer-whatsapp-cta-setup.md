# Dealer WhatsApp invitation buttons

## Current behaviour (2026-12-08): manual WhatsApp drafts

Nothing is sent automatically. The admin presses **Open WhatsApp draft**, the server action
`dealers.whatsappDraft` creates a one-use set-password link, WhatsApp opens with the message
addressed to the dealer, and the admin presses Send. No WhatsApp Business account or secrets are
needed. The automatic template sending described below is not used by this action; keep those notes
only if it is brought back.

- Server: `admin-dealers` deployed 2026-12-08 (it had still known only the old action name, so the
  screen showed "Unknown action"). Live source matched the local code after the deploy.
- **The link does not work yet for dealers.** It opens
  `https://www.deliteauto.com/dealer/reset-password?type=recovery&token_hash=…`. The handling of
  `token_hash` (`src/dealer/DealerAuth.tsx`) is only in the local code; the published website shows
  "This link is invalid or has expired." The website has to be published.
- Not tested from a signed-in admin session.

## Why this uses WhatsApp Business templates

The admin action sends an approved WhatsApp Business template with a URL call-to-action button. The dealer sees a short button label such as **Accept invitation** or **Reset password**; the Supabase URL is not placed in the message body. The browser never receives the recovery token or full action URL.

## Create and approve two Utility templates

Use these body texts with the variables in the shown order:

**Invitation**

```text
Hello {{1}}, greetings from Delite Auto! Your dealer portal access for {{2}} is ready. Tap the button below to set your password. This secure link is for you and can be used once. Please do not forward it.
```

Add one **Visit website** button labelled **Accept invitation**. Configure its URL with this base and a final dynamic URL suffix:

```text
https://www.deliteauto.com/dealer/reset-password?type=recovery&token_hash={{1}}
```

**Password reset**

```text
Hello {{1}}, greetings from Delite Auto. Use the button below to reset the password for your {{2}} dealer portal. If you did not request this, contact Delite Auto.
```

Add one **Visit website** button labelled **Reset password**, using the same URL pattern above. The CTA button variable is the final `{{1}}` suffix; the server passes Supabase's one-use hashed token there.

Submit both templates for approval. Save their exact approved template names and language code.

## Add Supabase Edge Function secrets

Set these secrets for the Supabase project used by `admin-dealers`:

- `WHATSAPP_ACCESS_TOKEN` — Meta system-user access token with permission to send WhatsApp messages.
- `WHATSAPP_PHONE_NUMBER_ID` — the WhatsApp Business phone-number ID (not the display number).
- `WHATSAPP_GRAPH_API_VERSION` — a currently supported version such as `v27.0`.
- `WHATSAPP_TEMPLATE_LANGUAGE` — exact approved template language code, for example `en` or `en_US`.
- `WHATSAPP_DEALER_INVITE_TEMPLATE` — approved invitation template name.
- `WHATSAPP_DEALER_RESET_TEMPLATE` — approved reset template name.

Keep these values in Supabase secrets. Do not put the Meta token in Vite variables, the browser, or source control.

## Flow and safety

1. Admin chooses the invited user's **WhatsApp invite** or active user's **WhatsApp reset** button and previews the message.
2. On **Send WhatsApp message**, the Edge Function checks dealer scope, user status, and phone number.
3. Supabase Auth creates a one-use recovery token. The Edge Function sends only its hash as the template button suffix through Meta's Graph API.
4. The dealer taps the titled button. The dealer app exchanges the hash using `verifyOtp`, removes it from the address bar, and opens the password form.
5. The app reports that Meta accepted the send request; without a WhatsApp status webhook, it cannot claim the message was delivered or read.

The action-link expiry is governed by Supabase Auth settings. The message intentionally does not claim a fixed expiry duration.

## Revision log

| Date | Author | Change |
|------|--------|--------|
| 2026-12-08 | Claude | Fixed a false "sent" message: the deployed admin-dealers only created a link (audit event auth.whatsapp_link_created) while the local screen reported success. The screen now needs sent: true; admin-dealers redeployed with the sending code. No WHATSAPP_* secrets are set, so sending returns "not configured" until the setup above is done. |
| 2026-12-08 | Claude | Deployed admin-dealers for `dealers.whatsappDraft`; recorded that the published website cannot open the link yet |
