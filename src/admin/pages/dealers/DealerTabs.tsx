import { formChanged } from "../../../lib/formChanged";
import { ColorWheel } from "../../components/ColorWheel";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Ban, CheckCircle2, Lock, LockOpen, Mail, MessageCircle, Printer } from "lucide-react";
import { buildBillHtml, canMakeBill } from "./orderBill";
import { ApiError } from "../../../dealer/lib/transport";
import { brandingImageUrl } from "../../../dealer/lib/media";
import { btnOutline, btnPrimary, EmptyState, ErrorState, formatDateTime, labelClass, inputClass, money, OrderStatusBadge, PageLoading, PaymentPill, Spinner, staleList, useApi } from "../../../dealer/ui";
import { useAdminPendingOrdersRealtime } from "../../../dealer/lib/realtime";
import { AdminMediaField } from "../../components/AdminMediaPicker";
import { useWebsiteHero, WebsiteCover } from "../../../dealer/WebsiteCover";
import { useConfirmDialog } from "../../hooks/useConfirmDialog";
import { OrderTimeline } from "../../../dealer/OrderTimeline";
import { OrderStages } from "../../../dealer/OrderStages";
import { OrderItemImages } from "../../../dealer/OrderItemImages";
import { useBinDelete } from "../../components/BinDelete";
import { useOrderDetail } from "../../../dealer/lib/useOrderDetail";
import { describeActivity, type ActivityLine } from "./activityText";
import { useProductImages } from "./GridProduct";
import { Picture } from "./ProductGallery";
import { adminDealers, MANUAL_TRACKING_MILESTONES, MILESTONE_LABELS, type AdminOrderRow, type AuditEntry, type DealerListRow, type DealerUserView, type OfferView, type ReconcileReport } from "./adminDealerApi";
import { useDealerDetail } from "./DealerDetail";
import { DealerForm, termsPayload, valuesFromDealer } from "./DealerForm";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { adminInput, btnWhatsApp, btnWhatsAppSmall, Modal, useAdminBase } from "./dealerAdminUi";
import { phoneButton, phoneCards, phoneFilters, phoneLines } from "../../components/phone";

// -------------------------------------------------------------------------------------------------
// Overview
// -------------------------------------------------------------------------------------------------

export function DealerOverview() {
  const { detail, reload } = useDealerDetail();
  const base = useAdminBase();
  const d = detail.dealer;
  const orderTotal = Object.values(detail.stats.orders).reduce((a, b) => a + b, 0);
  // Autosave keeps the optimistic-lock stamp locally so it never needs to reload (and remount) the form.
  const stamp = useRef(d.updated_at);
  return (
    <div className="space-y-8">
      <section aria-label="Summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ["Assigned products", detail.stats.assigned],
          ["Published prices", detail.stats.activePrices],
          ["Draft prices", detail.stats.draftPrices],
          ["Orders", orderTotal],
        ].map(([label, value]) => (
          <div key={label as string} className="bg-white border border-line rounded-lg p-4">
            <div className="text-[24px] font-semibold leading-none">{value}</div>
            <div className="text-[12px] text-steel-500 mt-1">{label}</div>
          </div>
        ))}
      </section>
      {d.status === "draft" && (
        <section className={`rounded-lg border p-4 text-[13.5px] ${detail.ready ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
          {detail.ready ? <>Ready to activate. <Link className={`underline font-semibold ${phoneButton}`} to={`${base}/dealers/${d.id}/access`}>Review &amp; send invite</Link></> : <><strong>Not ready to activate:</strong> {detail.readiness.map((i) => i.message).join(" · ")}. <Link className={`underline font-semibold ${phoneButton}`} to={`${base}/dealers/${d.id}/catalog`}>Open Catalogue &amp; Pricing</Link></>}
        </section>
      )}
      <OffersPanel dealerId={d.id} offers={detail.offers} onChanged={reload} />
      <section>
        <h3 className="font-semibold mb-4">Dealer details</h3>
        <DealerForm
          key={d.updated_at}
          initial={valuesFromDealer(d)}
          submitLabel="Save changes"
          autosave={d.status === "draft"}
          onSubmit={async (v, opts) => {
            const res = await adminDealers.update({ id: d.id, expectedUpdatedAt: stamp.current, ...v, contactName: v.contactName || null, contactPhone: v.contactPhone || null, gstin: v.gstin || null, ...termsPayload(v) });
            stamp.current = res.dealer.updated_at;
            if (!opts?.auto) reload();
          }}
        />
      </section>
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// Access (readiness + invite + users)
// -------------------------------------------------------------------------------------------------

export function DealerAccess() {
  const { detail, reload } = useDealerDetail();
  const base = useAdminBase();
  const d = detail.dealer;
  const [busy, setBusy] = useState<"email" | "whatsapp" | false>(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Set after "Activate & invite on WhatsApp": the owner's login, whose WhatsApp preview then opens.
  const [openInvite, setOpenInvite] = useState<string | null>(null);
  const [moreInvite, setMoreInvite] = useState(false);

  // The same preview window as a user's "WhatsApp invite" button; the login is created without any email.
  const inviteWhatsApp = async () => {
    setBusy("whatsapp");
    setMsg(null);
    try {
      const res = await adminDealers.invite(d.id, "whatsapp");
      setOpenInvite(res.userId ?? null);
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't prepare the WhatsApp invite" });
    } finally {
      setBusy(false);
    }
  };

  const invite = async () => {
    setBusy("email");
    setMsg(null);
    try {
      const res = await adminDealers.invite(d.id);
      setMsg({ ok: true, text: res.existingAccount ? `An account already exists for ${d.contact_email} — a password-setup link was sent instead of a new invite.` : `Invite sent to ${d.contact_email}. The link works once and expires.` });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't send the invite" });
    } finally {
      setBusy(false);
    }
  };

  const { confirm, dialog } = useConfirmDialog();
  const [unarchiving, setUnarchiving] = useState(false);
  const [unarchiveError, setUnarchiveError] = useState<string | null>(null);
  const archived = d.status === "archived";
  const unarchive = async () => {
    if (!(await confirm(`${d.display_name} will get portal access again. Everyone has to sign in again.`, { title: "Unarchive this dealer?", confirmLabel: "Unarchive", cancelLabel: "Cancel" }))) return;
    setUnarchiving(true);
    setUnarchiveError(null);
    try {
      await adminDealers.setStatus(d.id, "active");
      reload();
    } catch (err) {
      setUnarchiveError(err instanceof ApiError ? err.message : "Couldn't unarchive this dealer");
    } finally {
      setUnarchiving(false);
    }
  };

  const canInvite = d.status === "draft" || d.status === "invited";
  return (
    <div className="space-y-6 max-w-3xl">
      {archived && (
        <div className="flex flex-wrap items-center gap-3 border border-amber-300 bg-amber-50 rounded-lg p-4">
          <div className="text-[13.5px]">
            <p className="font-semibold">This dealer is archived</p>
            <p className="text-steel-700">Nothing on this page can be changed until you unarchive it.</p>
          </div>
          <button type="button" className={`${btnPrimary} ml-auto`} disabled={unarchiving} onClick={unarchive}>{unarchiving && <Spinner />} Unarchive</button>
          {unarchiveError && <p role="alert" className="w-full text-[13px] text-sale">{unarchiveError}</p>}
        </div>
      )}
      {dialog}
      {/* A disabled fieldset switches off every control inside it, for mouse and keyboard alike. */}
      <fieldset disabled={archived} data-testid="access-body" className={`space-y-8 min-w-0 ${archived ? "opacity-50 grayscale pointer-events-none select-none" : ""}`}>
      <section>
        <h3 className="font-semibold mb-3">Activation checklist</h3>
        <ul className="bg-white border border-line rounded-lg divide-y divide-line text-[13.5px]">
          {[
            { ok: !!d.contact_email, text: "Sign-in email set" },
            { ok: !detail.readiness.some((i) => i.code === "no_products"), text: "At least one product assigned" },
            { ok: !detail.readiness.some((i) => i.code === "missing_price"), text: "Every assigned product has a published price" },
          ].map((c) => (
            <li key={c.text} className="p-3 flex items-center gap-2">{c.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden /> : <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden />}{c.text}</li>
          ))}
        </ul>
        {detail.readiness.map((i) => <p key={i.code} className="text-[12.5px] text-amber-800 mt-2">{i.message}. <Link className={`underline ${phoneButton} max-lg:mt-1`} to={`${base}/dealers/${d.id}/catalog`}>Fix in Catalogue &amp; Pricing</Link></p>)}
      </section>

      <section>
        <h3 className="font-semibold mb-2">Invitation</h3>
        <p className="text-[13px] text-steel-500 mb-3">
          The dealer gets a one-time link to set their own password.{" "}
          {moreInvite && "It works once and expires, by email or WhatsApp. Passwords are never shown or sent in plain text. The WhatsApp message is only prepared: you press Send in WhatsApp yourself. "}
          <button type="button" className={`font-medium underline text-steel-700 hover:text-ink ${phoneButton}`} aria-expanded={moreInvite} onClick={() => setMoreInvite((v) => !v)}>{moreInvite ? "View less" : "View more"}</button>
        </p>
        {canInvite ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btnPrimary} disabled={!!busy || !detail.ready} onClick={invite}>{busy === "email" ? <Spinner /> : <Mail className="w-4 h-4" aria-hidden />} {d.status === "draft" ? "Activate & send invite" : "Resend invite"}</button>
            <button type="button" className={btnWhatsApp} disabled={!!busy || !detail.ready || !d.contact_phone} onClick={inviteWhatsApp} title={d.contact_phone ? undefined : "Add the dealer's mobile number on the Overview tab first"}>{busy === "whatsapp" ? <Spinner /> : <MessageCircle className="w-4 h-4" aria-hidden />} {d.status === "draft" ? "Activate & invite on WhatsApp" : "WhatsApp invite"}</button>
          </div>
        ) : (
          <p className="text-[13px] text-steel-700">{d.status === "active" ? "This dealer is active. To help them sign in, they can use “Forgot your password?” on the portal." : `Invites aren't available while the dealer is ${d.status}.`}</p>
        )}
        {!detail.ready && canInvite && <p className="text-[12.5px] text-steel-500 mt-2">Complete the checklist above first.</p>}
        {detail.ready && canInvite && !d.contact_phone && <p className="text-[12.5px] text-steel-500 mt-2">To use WhatsApp, add the dealer's mobile number on the Overview tab.</p>}
        {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-[13px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</p>}
      </section>

      <UsersPanel dealerId={d.id} users={detail.users} dealerActive={d.status === "active" || d.status === "invited"} dealerName={d.display_name} ownerContactName={d.contact_name} ownerPhone={d.contact_phone} onChanged={reload} openInvite={openInvite} onInviteOpened={() => setOpenInvite(null)} />
      </fieldset>
    </div>
  );
}

/** A short line, with the rest behind "View more" / "View less". */
function MoreText({ short, more, className }: { short: string; more: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <p className={className}>
      {short} {open && `${more} `}
      <button type="button" className={`font-medium underline text-steel-700 hover:text-ink ${phoneButton}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "View less" : "View more"}</button>
    </p>
  );
}

type NewUser = { name: string; email: string; phone: string };
type AddResult = { who: string; ok: boolean; text: string };

function UsersPanel({ dealerId, users, dealerActive, dealerName, ownerContactName, ownerPhone, onChanged, openInvite = null, onInviteOpened }: { dealerId: string; users: DealerUserView[]; dealerActive: boolean; dealerName: string; ownerContactName: string | null; ownerPhone: string | null; onChanged: () => void; openInvite?: string | null; onInviteOpened?: () => void }) {
  const [rows, setRows] = useState<NewUser[]>([{ name: "", email: "", phone: "" }]);
  const [results, setResults] = useState<AddResult[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [whatsAppDraft, setWhatsAppDraft] = useState<{ userId: string; phone: string; purpose: "invite" | "reset"; contactName: string; dealerName: string } | null>(null);
  const [whatsAppError, setWhatsAppError] = useState<string | null>(null);
  // Set when WhatsApp Business isn't connected: the message the admin sends from their own WhatsApp.
  const [manual, setManual] = useState<{ url: string; message: string; copied: boolean } | null>(null);
  const [editingUser, setEditingUser] = useState<DealerUserView | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const name = (u: DealerUserView) => u.name ?? u.email ?? u.phone ?? "This user";
  // The owner borrows the dealer's contact number only while no other login signs in with it.
  const last10 = (value: string | null) => (value ?? "").replace(/\D/g, "").slice(-10);
  const contactTaken = users.some((u) => u.phone && last10(u.phone) === last10(ownerPhone));
  const phoneOf = (u: DealerUserView) => u.phone ?? (u.role === "owner" && !contactTaken ? ownerPhone : null);
  const failure = (err: unknown) => (err instanceof ApiError ? err.message : "Something went wrong");
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: done });
      onChanged();
    } catch (err) {
      setMsg({ ok: false, text: failure(err) });
    } finally {
      setBusy(null);
    }
  };

  const sendReset = (u: DealerUserView) => run(u.id, () => adminDealers.sendReset(dealerId, u.id), `Password-reset link sent to ${u.email}.`);

  const prepareWhatsApp = (u: DealerUserView, purpose: "invite" | "reset") => {
    const phone = phoneOf(u);
    if (!phone) return;
    setMsg(null);
    setWhatsAppError(null);
    setManual(null);
    setWhatsAppDraft({ userId: u.id, phone, purpose, contactName: u.name || (last10(phone) === last10(ownerPhone) ? ownerContactName : null) || "there", dealerName });
  };

  // Opens the WhatsApp preview for a login the invite step just created (it appears once the list reloads).
  useEffect(() => {
    if (!openInvite) return;
    const u = users.find((x) => x.id === openInvite);
    if (!u) return;
    prepareWhatsApp(u, "invite");
    onInviteOpened?.();
  }, [openInvite, users]); // eslint-disable-line react-hooks/exhaustive-deps

  const sendWhatsAppNow = async () => {
    if (!whatsAppDraft) return;
    const target = users.find((u) => u.id === whatsAppDraft.userId && u.status === (whatsAppDraft.purpose === "invite" ? "invited" : "active"));
    if (!target) {
      setWhatsAppError("This user is no longer eligible. Refresh the dealer details and try again.");
      return;
    }
    // Open synchronously from the click so browser popup blockers allow the async link request to finish.
    const whatsappWindow = window.open("about:blank", "_blank");
    setBusy("whatsapp-send");
    setWhatsAppError(null);
    try {
      const result = await adminDealers.whatsappAccessLink(dealerId, target.id, whatsAppDraft.purpose);
      if (result?.sent !== true) {
        if (!result?.message) {
          whatsappWindow?.close();
          setWhatsAppError("The server did not prepare the WhatsApp draft. Nothing was sent.");
          return;
        }
        const url = `https://api.whatsapp.com/send?phone=${result.phone.replace(/\D/g, "")}&text=${encodeURIComponent(result.message)}`;
        if (whatsappWindow) {
          whatsappWindow.opener = null;
          whatsappWindow.location.replace(url);
          const label = whatsAppDraft.purpose === "invite" ? "Invitation" : "Password reset";
          const recipient = `+${result.phone.replace(/\D/g, "")}`;
          setWhatsAppDraft(null);
          setMsg({ ok: true, text: `WhatsApp opened with the ${label.toLowerCase()} draft for ${recipient}. Review the message and press Send in WhatsApp; it has not been sent yet.` });
        } else {
          setManual({ url, message: result.message, copied: false });
          setWhatsAppError("Your browser blocked the WhatsApp tab. Use Open WhatsApp below, or allow pop-ups for this site.");
        }
        return;
      }
      whatsappWindow?.close();
      setWhatsAppError("The server is still configured to send automatically. Restart or update the dealer Edge Function to use manual WhatsApp drafts.");
    } catch (err) {
      whatsappWindow?.close();
      setWhatsAppError(failure(err));
    } finally {
      setBusy(null);
    }
  };

  const beginEdit = (u: DealerUserView) => {
    setEditName(u.name ?? "");
    setEditEmail(u.email ?? "");
    setEditPhone(phoneOf(u) ?? "");
    setEditError(null);
    setEditingUser(u);
  };

  const saveUserEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingUser) return;
    setBusy(editingUser.id);
    setEditError(null);
    try {
      const renamed = !!editName.trim() && editName.trim() !== (editingUser.name ?? "");
      if (renamed) await adminDealers.setUserName(dealerId, editingUser.id, editName.trim());
      // A name on its own must not sign the person out, so the sign-in details are left alone.
      const sameLogin = editEmail.trim() === (editingUser.email ?? "") && editPhone.trim() === (phoneOf(editingUser) ?? "");
      if (renamed && sameLogin) {
        setEditingUser(null);
        setMsg({ ok: true, text: "Name saved." });
        onChanged();
        return;
      }
      const result = await adminDealers.editUser(dealerId, editingUser.id, { email: editEmail.trim(), phone: editPhone.trim() });
      setEditingUser(null);
      setMsg({
        ok: true,
        text: result.sessionsRevoked
          ? "User sign-in details updated and existing sessions ended. They can now sign in using the updated email or mobile number."
          : "User sign-in details updated. Ask them to sign out and back in; existing sessions could not be revoked automatically.",
      });
      onChanged();
    } catch (err) {
      setEditError(failure(err));
    } finally {
      setBusy(null);
    }
  };

  const filled = rows.filter((r) => r.name.trim() || r.email.trim() || r.phone.trim());
  const addAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("add");
    setMsg(null);
    setResults([]);
    const done: AddResult[] = [];
    const failed: NewUser[] = [];
    // One at a time, so a problem with one person never loses the others.
    for (const row of filled) {
      const who = [row.email.trim(), row.phone.trim()].filter(Boolean).join(" · ");
      try {
        if (row.name.trim().length < 2) {
          failed.push(row);
          done.push({ who: who || "New user", ok: false, text: "Enter their name." });
          setResults([...done]);
          continue;
        }
        await adminDealers.addUser(dealerId, { name: row.name.trim(), email: row.email.trim(), phone: row.phone.trim() });
        done.push({ who, ok: true, text: row.email.trim() ? "Invite email sent." : "Added. Now press “WhatsApp” under “Send password link” on their card." });
      } catch (err) {
        failed.push(row);
        done.push({ who, ok: false, text: failure(err) });
      }
      setResults([...done]);
    }
    setRows(failed.length > 0 ? failed : [{ name: "", email: "", phone: "" }]);
    setBusy(null);
    onChanged();
  };
  const setRow = (i: number, patch: Partial<NewUser>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <section aria-labelledby="users-title">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h3 id="users-title" className="font-semibold">Users</h3>
        {users.some((u) => u.status !== "disabled") && (
          <button type="button" className={btnOutline} disabled={busy === "revoke"} onClick={() => run("revoke", () => adminDealers.revokeSessions(dealerId), "Everyone at this dealer has been signed out.")}>{busy === "revoke" && <Spinner />} Sign everyone out</button>
        )}
      </div>
      {users.length === 0 ? (
        <MoreText className="text-[13px] text-steel-500" short="No sign-in user yet." more="One is created when you send the invite." />
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <article key={u.id} className="rounded-xl border border-line bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="min-w-0 break-words font-semibold text-[14px] text-ink">{u.name || (u.role === "owner" ? "Dealer owner" : "Dealer user")}</h4>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${u.status === "active" ? "bg-emerald-100 text-emerald-800" : u.status === "invited" ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-600"}`}>{u.status}</span>
              </div>
              {!u.name && u.status !== "disabled" && <button type="button" className={`mt-1 text-[12px] font-medium text-indigo-700 hover:text-indigo-900 hover:underline ${phoneButton}`} onClick={() => beginEdit(u)}>Add a name</button>}
              <dl className="mt-3 grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
                <div className="min-w-0"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-steel-500">Email</dt><dd className="mt-0.5 break-all text-[13px] text-ink">{u.email ?? "Not set"}</dd></div>
                <div className="min-w-0"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-steel-500">Mobile</dt><dd className="mt-0.5 break-words text-[13px] text-ink">{phoneOf(u) ?? "Not set"}</dd></div>
                <div className="min-w-0 sm:col-span-2"><dt className="text-[10.5px] font-semibold uppercase tracking-wide text-steel-500">Last sign-in</dt><dd className="mt-0.5 text-[13px] text-ink">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</dd></div>
              </dl>
              <div className="mt-4 space-y-3 border-t border-line pt-3">
                {u.status !== "disabled" && (phoneOf(u) || u.email) && (
                  // Both buttons send the same thing: a one-time link to set a password (an invitation for a new login, a reset for a signed-in one).
                  <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Send a password link">
                    <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-wide text-steel-500">Send password link</span>
                    {(u.status === "invited" || u.status === "active") && phoneOf(u) && <button type="button" className={btnWhatsAppSmall} disabled={busy === u.id} onClick={() => prepareWhatsApp(u, u.status === "invited" ? "invite" : "reset")} aria-label={`Prepare a WhatsApp ${u.status === "invited" ? "invitation" : "password reset"} for ${name(u)}`}>{busy === u.id ? <Spinner /> : <MessageCircle className="w-3.5 h-3.5" aria-hidden />} WhatsApp</button>}
                    {u.email && <button type="button" className="inline-flex min-h-9 max-lg:min-h-10 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[12px] font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-60" disabled={busy === u.id} onClick={() => sendReset(u)} aria-label={`Email a password link to ${name(u)}`}><Mail className="w-3.5 h-3.5" aria-hidden /> Email</button>}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {u.status !== "disabled" && <button type="button" className="inline-flex min-h-9 max-lg:min-h-10 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-[12px] font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-60" onClick={() => beginEdit(u)}>Edit details</button>}
                  {u.status === "disabled"
                    ? <button type="button" className="inline-flex min-h-9 max-lg:min-h-10 items-center justify-center rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] font-semibold text-emerald-800 transition hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60" disabled={busy === u.id} onClick={() => run(u.id, () => adminDealers.setUserStatus(dealerId, u.id, "active"), `${name(u)} can sign in again.`)}>Enable user</button>
                    : <button type="button" className="ml-auto inline-flex min-h-9 max-lg:min-h-10 items-center justify-center rounded-md px-3 py-2 text-[12px] font-semibold text-rose-700 transition hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-60" disabled={busy === u.id} onClick={() => run(u.id, () => adminDealers.setUserStatus(dealerId, u.id, "disabled"), `${name(u)} was disabled and signed out.`)}>Disable user</button>}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {dealerActive && (
        <form className="mt-4 space-y-3" onSubmit={addAll} noValidate>
          <div>
            <h4 className="font-semibold text-[14px]">Add users</h4>
            <MoreText className="text-[12.5px] text-steel-500" short="Enter an email, a mobile number, or both." more="With an email they get an invite link; with only a mobile number, use “WhatsApp invite” on their card. Everyone sets their own password." />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="flex flex-wrap items-end gap-3">
              <div className="grow max-w-[220px]"><label htmlFor={`add-name-${i}`} className={labelClass}>Name</label><input id={`add-name-${i}`} maxLength={120} placeholder="e.g. Ravi Shah" value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} className={inputClass} /></div>
              <div className="grow max-w-xs"><label htmlFor={`add-email-${i}`} className={labelClass}>Email</label><input id={`add-email-${i}`} type="email" value={r.email} onChange={(e) => setRow(i, { email: e.target.value })} className={inputClass} /></div>
              <div className="grow max-w-[220px]"><label htmlFor={`add-phone-${i}`} className={labelClass}>Mobile number</label><input id={`add-phone-${i}`} type="tel" inputMode="tel" placeholder="98765 43210" maxLength={24} value={r.phone} onChange={(e) => setRow(i, { phone: e.target.value })} className={inputClass} /></div>
              {rows.length > 1 && <button type="button" className={`underline text-[12.5px] pb-3 max-lg:pb-0 ${phoneButton}`} onClick={() => setRows((all) => all.filter((_, j) => j !== i))}>Remove</button>}
            </div>
          ))}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={btnOutline} disabled={users.length + rows.length >= 10} onClick={() => setRows((all) => [...all, { name: "", email: "", phone: "" }])}>Add another</button>
            <button type="submit" className={btnPrimary} disabled={busy === "add" || filled.length === 0}>{busy === "add" && <Spinner />} {filled.length > 1 ? `Add ${filled.length} users` : "Add user"}</button>
          </div>
        </form>
      )}
      {results.length > 0 && (
        <ul role="status" className="mt-3 space-y-2 text-[13px]">
          {results.map((r, i) => (
            <li key={i} className={r.ok ? "text-emerald-700" : "text-sale"}>
              <strong>{r.who}</strong>: {r.text}
            </li>
          ))}
        </ul>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-[13px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</p>}
      <MoreText className="text-[12px] text-steel-500 mt-2" short="Suspending or disabling blocks access at once." more="Suspending a dealer or disabling a user blocks their next request immediately and ends their sessions." />
      {editingUser && <Modal title={`Edit ${editingUser.role === "owner" ? "dealer owner" : "dealer user"}`} onClose={() => setEditingUser(null)}>
        <form className="space-y-4" onSubmit={saveUserEdit}>
          <p className="text-[13px] text-steel-600">Changes are saved to the dealer record and Supabase Auth together. The user's existing sessions will be signed out so the updated login details take effect.</p>
          <div><label htmlFor="edit-dealer-user-name" className={labelClass}>Name</label><input id="edit-dealer-user-name" autoComplete="off" maxLength={120} className={inputClass} value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="e.g. Ravi Shah" /></div>
          <div><label htmlFor="edit-dealer-user-email" className={labelClass}>Email address</label><input id="edit-dealer-user-email" type="email" autoComplete="email" className={inputClass} value={editEmail} onChange={(e) => setEditEmail(e.target.value)} placeholder="name@example.com" /></div>
          <div><label htmlFor="edit-dealer-user-mobile" className={labelClass}>Mobile number</label><input id="edit-dealer-user-mobile" type="tel" inputMode="tel" autoComplete="tel" maxLength={24} className={inputClass} value={editPhone} onChange={(e) => setEditPhone(e.target.value)} placeholder="+91 98765 43210" /></div>
          <p className="text-[12px] text-steel-500">At least one sign-in method is required. A mobile-only user can sign in with their mobile number and password; email changes are applied to their Supabase Auth account as well.</p>
          {editError && <p role="alert" className="text-[13px] text-sale">{editError}</p>}
          <div className="flex justify-end gap-2"><button type="button" className={btnOutline} onClick={() => setEditingUser(null)}>Cancel</button><button type="submit" className={btnPrimary} disabled={busy === editingUser.id || !formChanged([editName, editEmail, editPhone], [editingUser.name, editingUser.email, phoneOf(editingUser)])}>{busy === editingUser.id && <Spinner />} Save changes</button></div>
        </form>
      </Modal>}
      {whatsAppDraft && <Modal title={whatsAppDraft.purpose === "invite" ? "WhatsApp invitation preview" : "WhatsApp password reset preview"} wide onClose={() => setWhatsAppDraft(null)}>
        <div className="space-y-4 text-[13px] max-w-3xl mx-auto">
          <div className="rounded-lg border border-line bg-steel-50 px-4 py-3">
            <div className="text-[11px] uppercase tracking-wide text-steel-500">WhatsApp recipient</div>
            <div className="font-semibold text-ink mt-0.5">+{whatsAppDraft.phone.replace(/\D/g, "")}</div>
          </div>
          <div className="rounded-xl border border-line bg-[#eaf5e7] p-4 sm:p-5">
            <div className="max-w-xl rounded-xl rounded-tl-sm bg-white p-4 shadow-sm text-[13px] leading-6 text-ink">
              <p>Hello {whatsAppDraft.contactName},</p>
              <p className="mt-3">Greetings from Delite Auto! {whatsAppDraft.purpose === "invite"
                ? <>Your dealer portal access for <strong>{whatsAppDraft.dealerName}</strong> is ready. Use the one-time link to set your password.</>
                : <>Use the one-time link to reset your <strong>{whatsAppDraft.dealerName}</strong> dealer portal password.</>}</p>
              <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-[12px] text-sky-900">A secure one-time link will be added to the WhatsApp draft when you continue.</div>
              <p className="mt-3 text-[12px] text-steel-600">This is a secure, one-time link. Please do not forward it. If you did not request this, contact Delite Auto.</p>
              <p className="mt-3">Regards,<br /><strong>Delite Auto</strong></p>
            </div>
          </div>
          {manual ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[12px] leading-5 text-steel-700">
              <p className="font-semibold text-ink">Not sent yet</p>
              <p className="mt-1">Review the recipient and draft, then press Send in WhatsApp. The message has not been sent yet.</p>
              <p className="mt-2 whitespace-pre-wrap break-all rounded-md border border-line bg-white p-3 text-ink">{manual.message}</p>
            </div>
          ) : (
            <p className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-[12px] leading-5 text-steel-700">Click “Open WhatsApp draft” to open WhatsApp with the message addressed to this dealer. You must press Send in WhatsApp. The message includes the secure link as a URL because prefilled WhatsApp drafts cannot hide it behind a titled button.</p>
          )}
          {whatsAppError && <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-[13px] text-rose-800">{whatsAppError}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" className={btnOutline} onClick={() => setWhatsAppDraft(null)}>{manual ? "Close" : "Cancel"}</button>
            {manual ? (
              <>
                <button type="button" className={btnOutline} onClick={() => navigator.clipboard.writeText(manual.message).then(() => setManual({ ...manual, copied: true }))}>{manual.copied ? "Copied" : "Copy message"}</button>
                <a className={btnWhatsApp} href={manual.url} target="_blank" rel="noreferrer"><MessageCircle className="w-4 h-4" aria-hidden /> Open WhatsApp</a>
              </>
            ) : (
              <button type="button" className={btnWhatsApp} disabled={busy === "whatsapp-send"} onClick={sendWhatsAppNow}>{busy === "whatsapp-send" ? <Spinner /> : <MessageCircle className="w-4 h-4" aria-hidden />} {busy === "whatsapp-send" ? "Preparing…" : "Open WhatsApp draft"}</button>
            )}
          </div>
        </div>
      </Modal>}
    </section>
  );
}

function OffersPanel({ dealerId, offers, onChanged }: { dealerId: string; offers: OfferView[]; onChanged: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await adminDealers.saveOffer({ dealerId, title: title.trim(), body: body.trim() || undefined, startsAt: startsAt ? new Date(startsAt).toISOString() : undefined, endsAt: endsAt ? new Date(endsAt).toISOString() : undefined });
      setTitle(""); setBody(""); setStartsAt(""); setEndsAt("");
      onChanged();
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : "Could not save the announcement");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="offers-title">
      <h3 id="offers-title" className="font-semibold mb-1">Dealer announcements</h3>
      <p className="text-[12.5px] text-steel-500 mb-3">Short notices shown on this dealer's dashboard — a new range, a promotion, a lead-time warning.</p>
      {offers.length > 0 && (
        <ul className="bg-white border border-line rounded-lg divide-y divide-line mb-4 text-[13px]">
          {offers.map((o) => (
            <li key={o.id} className="p-3 flex items-start justify-between gap-3">
              <div><div className="font-medium">{o.title}</div>{o.body && <div className="text-steel-500">{o.body}</div>}<div className="text-[11.5px] text-steel-500 mt-0.5">{o.starts_at ? `From ${formatDateTime(o.starts_at)}` : "Live now"}{o.ends_at ? ` · until ${formatDateTime(o.ends_at)}` : ""}</div></div>
              <button type="button" className={`underline text-sale text-[12.5px] shrink-0 ${phoneButton}`} onClick={async () => { await adminDealers.deleteOffer(dealerId, o.id); onChanged(); }}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-3xl">
        <div className="sm:col-span-2"><label htmlFor="of-title" className={labelClass}>Title</label><input id="of-title" required maxLength={120} className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="sm:col-span-2"><label htmlFor="of-body" className={labelClass}>Details (optional)</label><input id="of-body" maxLength={500} className={inputClass} value={body} onChange={(e) => setBody(e.target.value)} /></div>
        <div><label htmlFor="of-from" className={labelClass}>Show from (optional)</label><input id="of-from" type="datetime-local" className={inputClass} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
        <div><label htmlFor="of-to" className={labelClass}>Show until (optional)</label><input id="of-to" type="datetime-local" className={inputClass} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
        <div className="sm:col-span-2 flex items-center gap-3"><button type="submit" className={btnOutline} disabled={busy || !title.trim()}>{busy && <Spinner />} Add announcement</button>{err && <span role="alert" className="text-[13px] text-sale">{err}</span>}</div>
      </form>
    </section>
  );
}

// -------------------------------------------------------------------------------------------------
// Branding
// -------------------------------------------------------------------------------------------------

type DeliteMark = "footer" | "header" | "none";
const DELITE_MARKS: { value: DeliteMark; title: string; hint: string }[] = [
  { value: "footer", title: "Bottom of side menu", hint: "Delite Auto logo sits at the bottom of the left menu." },
  { value: "header", title: "Top bar watermark", hint: "Delite Auto logo shows in the top bar, beside the notifications." },
  { value: "none", title: "No watermark", hint: "Only the dealer's own name and logo. Nothing from Delite Auto." },
];

/** A tiny drawing of the dealer portal showing where the Delite Auto logo would sit. */
function MarkPreview({ value, accent }: { value: DeliteMark; accent: string }) {
  const logo = <img src="/images/brand/delite-logo.png" alt="" className="h-3 w-auto" />;
  return (
    <span aria-hidden className="mb-2 block overflow-hidden rounded-md border border-line bg-white">
      <span className="flex h-5 items-center gap-1 border-b border-line px-1.5">
        <span className="h-2.5 w-2.5 rounded-sm bg-steel-200" />
        <span className="h-1.5 w-8 rounded bg-steel-200" />
        <span className="ml-auto flex items-center gap-1">
          {value === "header" && logo}
          <span className="h-2 w-2 rounded-full bg-steel-200" />
          <span className="h-2 w-2 rounded-full" style={{ background: accent }} />
        </span>
      </span>
      <span className="flex h-16">
        <span className="flex w-1/4 flex-col justify-between border-r border-line bg-steel-50 p-1">
          <span className="space-y-1"><span className="block h-1.5 rounded bg-steel-200" /><span className="block h-1.5 rounded bg-steel-200" /><span className="block h-1.5 rounded bg-steel-200" /></span>
          {value === "footer" && logo}
        </span>
        <span className="flex-1 space-y-1 p-1.5"><span className="block h-5 rounded bg-steel-100" /><span className="block h-1.5 w-2/3 rounded bg-steel-100" /></span>
      </span>
    </span>
  );
}

export function DealerBranding() {
  const { detail, reload } = useDealerDetail();
  const b = detail.branding;
  const d = detail.dealer;
  const [logo, setLogo] = useState<string | undefined>(b?.logo_path ?? undefined);
  const [cover, setCover] = useState<string | undefined>(b?.cover_path ?? undefined);
  const [accent, setAccent] = useState(b?.accent_color ?? "#10148F");
  const [tagline, setTagline] = useState(b?.tagline ?? "");
  const [welcome, setWelcome] = useState(b?.welcome_text ?? "");
  const [mark, setMark] = useState<DeliteMark>(b?.delite_mark ?? "footer");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await adminDealers.branding({ id: d.id, logoPath: logo ?? null, coverPath: cover ?? null, accentColor: accent, tagline: tagline || null, welcomeText: welcome || null, deliteMark: mark });
      setMsg({ ok: true, text: "Branding saved — live for the dealer on their next page load." });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };
  const applyToAll = async () => {
    if (!window.confirm("Set this Delite Auto logo placement for every dealer? Their current choice will be replaced.")) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await adminDealers.deliteMarkAll(mark);
      setMsg({ ok: true, text: `Applied to ${r.updated} dealer${r.updated === 1 ? "" : "s"}.` });
      reload();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't apply" });
    } finally {
      setBusy(false);
    }
  };
  const logoUrl = brandingImageUrl(logo);
  const coverUrl = brandingImageUrl(cover);
  const changed = formChanged([logo, cover, accent.toLowerCase(), tagline, welcome, mark], [b?.logo_path, b?.cover_path, (b?.accent_color ?? "#10148F").toLowerCase(), b?.tagline, b?.welcome_text, b?.delite_mark ?? "footer"]);
  const validHex = /^#[0-9A-Fa-f]{6}$/.test(accent);
  const safeAccent = validHex ? accent : "#10148F";
  const websiteHero = useWebsiteHero();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <div className="space-y-5 max-w-xl">
        <AdminMediaField label="Logo" value={logo} onChange={setLogo} />
        <AdminMediaField label="Cover image" value={cover} onChange={setCover} fallbackSrc={websiteHero.loading ? undefined : websiteHero.src ?? undefined} fallbackNote={websiteHero.loading ? "Loading website banner…" : "Default: website banner"} />
        <p className="text-[12px] text-steel-500 -mt-2">Logo: PNG/WebP with a transparent background, ~400×120. Cover: leave empty to show the banner from the main website, or choose a wide photo (at least 1600×500). JPG/PNG/WebP up to 8 MB.</p>
        <div>
          <span className={labelClass}>Accent colour</span>
          <ColorWheel value={accent} defaultValue="#10148F" onChange={setAccent} />
        </div>
        <div><label className={labelClass} htmlFor="br-tag">Tagline</label><input id="br-tag" className={inputClass} value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={140} /></div>
        <div><label className={labelClass} htmlFor="br-wel">Welcome message</label><textarea id="br-wel" className={`${inputClass} h-auto py-2`} rows={3} value={welcome} onChange={(e) => setWelcome(e.target.value)} maxLength={400} /></div>
        <fieldset>
          <legend className={labelClass}>Delite Auto logo in this dealer's portal</legend>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Delite Auto logo placement">
            {DELITE_MARKS.map((m) => (
              <label key={m.value} className={`cursor-pointer rounded-lg border p-3 text-[12.5px] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 ${mark === m.value ? "border-[var(--admin-accent,#c2410c)] bg-orange-50" : "border-line bg-white hover:bg-steel-50"}`}>
                <input type="radio" name="delite-mark" className="sr-only" checked={mark === m.value} onChange={() => setMark(m.value)} />
                <MarkPreview value={m.value} accent={safeAccent} />
                <span className="block font-semibold text-[13px]">{m.title}</span>
                <span className="mt-0.5 block text-steel-500">{m.hint}</span>
              </label>
            ))}
          </div>
          <button type="button" className={`mt-2 text-[12.5px] font-semibold underline disabled:opacity-60 ${phoneButton}`} disabled={busy} onClick={applyToAll}>Use this for all dealers</button>
        </fieldset>
        <div className="flex items-center gap-3">
          <button type="button" className={btnPrimary} disabled={busy || !validHex || !changed} onClick={save}>{busy && <Spinner />} Save &amp; publish</button>
          {msg && <span role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</span>}
        </div>
      </div>
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-semibold text-[14px]">Preview</h3>
          <div className="inline-flex border border-line rounded-md overflow-hidden text-[12.5px]" role="group" aria-label="Preview size">
            {(["desktop", "mobile"] as const).map((x) => <button key={x} type="button" aria-pressed={device === x} onClick={() => setDevice(x)} className={`px-3 py-1.5 max-lg:min-h-10 capitalize ${device === x ? "bg-ink text-white" : "bg-white"}`}>{x}</button>)}
          </div>
        </div>
        <div className={`mx-auto border border-line rounded-lg overflow-hidden bg-paper ${device === "mobile" ? "max-w-[320px]" : "w-full"}`}>
          <div className="bg-white border-b border-line h-12 px-3 flex items-center gap-2">
            {logoUrl ? <img src={logoUrl} alt="" className="h-7 w-auto object-contain" /> : <span className="w-7 h-7 rounded grid place-items-center text-white text-sm font-display" style={{ background: safeAccent }} aria-hidden>{d.display_name.charAt(0)}</span>}
            <span className="font-semibold text-[13px] truncate">{d.display_name}</span>
          </div>
          <div className="p-3">
            {coverUrl ? (
              <div className="rounded-lg text-white p-5 min-h-[130px] flex flex-col justify-end" style={{ background: `linear-gradient(90deg, rgba(10,14,20,.78), rgba(10,14,20,.25)), url(${coverUrl}) center/cover` }}>
                <div className="font-display uppercase text-[18px] leading-tight">Welcome back, {d.display_name}</div>
                {tagline && <div className="text-[12px] text-white/80 mt-1">{tagline}</div>}
                {welcome && <div className="text-[11.5px] text-white/70 mt-1">{welcome}</div>}
                <span className="mt-3 inline-block self-start text-[12px] font-semibold bg-white text-ink rounded-full px-4 py-1.5">Browse your catalogue</span>
              </div>
            ) : (
              <div className="rounded-lg border border-line bg-white overflow-hidden">
                <WebsiteCover src={websiteHero.src} custom={websiteHero.custom} />
                <div className="p-4">
                  <div className="font-display uppercase text-[18px] leading-tight">Welcome back, {d.display_name}</div>
                  {tagline && <div className="text-[12px] text-steel-700 mt-1">{tagline}</div>}
                  {welcome && <div className="text-[11.5px] text-steel-500 mt-1">{welcome}</div>}
                  <span className="mt-3 inline-block text-[12px] font-semibold text-white rounded-full px-4 py-1.5" style={{ background: safeAccent }}>Browse your catalogue</span>
                </div>
              </div>
            )}
            <div className="mt-3 flex gap-2"><span className="text-[12px] text-white rounded-md px-3 py-1.5 font-semibold" style={{ background: safeAccent }}>Add to cart</span><span className="text-[12px] border border-line rounded-md px-3 py-1.5 bg-white">Orders</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// Orders (per dealer and global)
// -------------------------------------------------------------------------------------------------

/** Orders asked for at once. */
const ORDERS_BLOCK = 100;

export function OrdersPanel({ dealerId, showDealer }: { dealerId?: string; showDealer: boolean }) {
  const [status, setStatus] = useState("");
  const [dealerFilter, setDealerFilter] = useState("");
  const [page, setPage] = useState(1);
  const [openRow, setOpenRow] = useState<AdminOrderRow | null>(null);
  const effectiveDealerId = dealerId ?? (dealerFilter || undefined);
  const { block, rowsOnPage } = blockFor(page, undefined, ORDERS_BLOCK);
  const { data, error, loading, reload, refresh } = useApi(() => adminDealers.orders({ dealerId: effectiveDealerId, status: status || undefined, page: block, pageSize: ORDERS_BLOCK }), [effectiveDealerId, status, block]);
  // Never loaded ahead (useWarm): reading this list also re-sends waiting orders to Odoo.
  // Only the "All dealer orders" view needs a dealer picker — a single dealer's own Orders tab
  // already has `dealerId` fixed and showDealer=false, so skip the extra list call there.
  const { data: dealerOpts } = useApi(
    () => (showDealer ? adminDealers.list({ pageSize: 100, sortBy: "name", sortDir: "asc" }) : Promise.resolve({ rows: [] as DealerListRow[], total: 0, page: 1, pageSize: 0 })),
    [showDealer]
  );
  useAdminPendingOrdersRealtime(true, refresh);
  // The only row of its page: show the page before it.
  const bin = useBinDelete("dealer_order", () => {
    if (shown.length === 1 && page > 1) setPage(page - 1);
    refresh();
  });
  const shown = data ? rowsOnPage(bin.keep(data.rows, (o) => o.id)) : [];
  const totalPages = data ? pagesFor(data.total) : 1;
  const { go, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-3 max-sm:w-full max-sm:gap-2 max-sm:[&_select]:w-full">
          <label className="sr-only" htmlFor="ord-status">Status</label>
          <select id="ord-status" className={adminInput} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="pending_sync">Received (Odoo sync pending)</option>
            <option value="quotation">Quotation in Odoo</option>
            <option value="confirmed">Confirmed</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          {showDealer && (
            <>
              <label className="sr-only" htmlFor="ord-dealer">Dealer</label>
              <select id="ord-dealer" className={adminInput} value={dealerFilter} onChange={(e) => { setDealerFilter(e.target.value); setPage(1); }}>
                <option value="">All dealers</option>
                {dealerOpts?.rows.map((d) => <option key={d.id} value={d.id}>{d.displayName} ({d.dealerCode})</option>)}
              </select>
            </>
          )}
        </div>
        {data && <span className="text-[13px] text-steel-500 whitespace-nowrap" role="status" aria-live="polite">{data.total} order{data.total === 1 ? "" : "s"}</span>}
      </div>
      {bin.notice}
      {loading && !data?.rows.length && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!loading && data && data.rows.length === 0 && <EmptyState title="No dealer orders">Orders placed from the dealer portal appear here.</EmptyState>}
      {!error && data && data.rows.length > 0 && (
        <div className={staleList(loading)} aria-busy={loading}>
          {listTop}
          <Pager className="mb-3" page={page} totalPages={totalPages} onPage={go} />
          <div className="bg-white border border-line rounded-lg overflow-x-auto">
            <table className={`w-full text-[13px] ${phoneCards}`}>
              <thead className="text-left text-[11.5px] uppercase tracking-wide text-steel-500 border-b border-line">
                <tr><th className="p-3 font-medium">Order</th>{showDealer && <th className="p-3 font-medium">Dealer</th>}<th className="p-3 font-medium">Placed</th><th className="p-3 font-medium">Status</th><th className="p-3 font-medium">Payment</th><th className="p-3 font-medium">Odoo</th><th className="p-3 font-medium text-right">Total</th>{bin.allowed && <th className="p-3 font-medium text-right">Action</th>}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {shown.map((o) => (
                  <tr key={o.id} className="hover:bg-steel-50/50 cursor-pointer" onClick={() => setOpenRow(o)}>
                    <td data-title className="p-3 font-semibold max-md:!justify-start">{o.orderNumber}{o.poReference && <div className="font-normal text-[11.5px] text-steel-500">PO {o.poReference}</div>}</td>
                    {showDealer && (
                      <td data-label="Dealer" className="p-3">
                        <div>
                          <Link to={`/admin/dealers/${o.dealerId}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{o.dealerName}</Link>
                          {o.dealerCode && <div className="font-normal text-[11.5px] text-steel-500">{o.dealerCode}</div>}
                        </div>
                      </td>
                    )}
                    <td data-label="Placed" className="p-3 text-steel-700">{formatDateTime(o.createdAt)}</td>
                    <td data-label="Status" className="p-3"><OrderStatusBadge status={o.status} rejected={!!o.rejectionReason} /></td>
                    <td data-label="Payment" className="p-3">{o.payment || o.paymentReceivedAt || o.paymentLocked ? <><PaymentPill order={o} showAmount />{o.payment && <div className="mt-0.5 text-[11.5px] text-steel-500">{o.payment.method === "razorpay" ? "Razorpay" : "Marked by Delite"}</div>}</> : "—"}</td>
                    <td data-label="Odoo" className="p-3">{o.odooOrderName ?? (o.syncPending ? <span className="text-amber-700 font-medium">Sync pending</span> : "—")}</td>
                    <td data-label="Total" className="p-3 text-right price font-semibold">{money(o.totalPaise)}</td>
                    {bin.allowed && <td className="p-3 text-right max-md:!justify-end">{bin.button(o.id, o.orderNumber)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager className="mt-4" page={page} totalPages={totalPages} onPage={go} />
        </div>
      )}
      {openRow && <OrderModal row={openRow} onClose={() => setOpenRow(null)} onChanged={reload} />}
    </div>
  );
}

/** Renders the resulting tracking fields after an `order.tracking_updated` audit entry, admin-only —
 * so the admin timeline shows what was actually changed on each entry instead of three identical-looking
 * "tracking updated" rows. The dealer's own timeline never shows this (it's filtered out of the audit
 * trail it's given in the first place, same as every other admin-only event). */
function trackingChangeSummary(newValue: unknown): string | null {
  if (!newValue || typeof newValue !== "object") return null;
  const v = newValue as { carrier?: string | null; ref?: string | null; milestone?: string | null; eta?: string | null; note?: string | null };
  const parts: string[] = [];
  if (v.carrier) parts.push(`Carrier: ${v.carrier}`);
  if (v.ref) parts.push(`Ref: ${v.ref}`);
  if (v.milestone) parts.push(`Milestone: ${MILESTONE_LABELS[v.milestone as keyof typeof MILESTONE_LABELS] ?? v.milestone}`);
  if (v.eta) parts.push(`ETA: ${v.eta}`);
  if (v.note) parts.push(`Note: ${v.note}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

const ONLINE_PAYMENT_STATUS = { created: "Started, not paid", paid: "Paid", failed: "Failed", paid_duplicate: "Paid twice: refund needed" } as const;

function OrderModal({ row, onClose, onChanged }: { row: AdminOrderRow; onClose: () => void; onChanged: () => void }) {
  const id = row.id;
  const { data, error, loading, reload } = useOrderDetail(id, () => adminDealers.order(id, false), () => adminDealers.order(id));
  // Keeps this open modal live too — another admin tab/session accepting, rejecting or updating
  // tracking on this same order shows up here immediately, not just in the underlying list.
  useAdminPendingOrdersRealtime(true, reload);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [showReject, setShowReject] = useState(false);
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackMsg, setTrackMsg] = useState<string | null>(null);
  /** What is in the tracking boxes now; null until one is touched. */
  const [trackDraft, setTrackDraft] = useState<Record<string, unknown> | null>(null);
  const { confirm, dialog } = useConfirmDialog();
  const saveTracking = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTrackBusy(true);
    setTrackMsg(null);
    const fd = new FormData(e.currentTarget);
    try {
      await adminDealers.updateTracking(id, {
        carrier: String(fd.get("carrier") ?? ""),
        trackingRef: String(fd.get("trackingRef") ?? ""),
        trackingUrl: String(fd.get("trackingUrl") ?? ""),
        milestone: String(fd.get("milestone") ?? ""),
        eta: String(fd.get("eta") ?? ""),
        note: String(fd.get("note") ?? ""),
      });
      setTrackMsg("Tracking updated — the dealer sees this immediately.");
      reload();
    } catch (err) {
      setTrackMsg(err instanceof ApiError ? err.message : "Couldn't update tracking");
    } finally {
      setTrackBusy(false);
    }
  };
  const retry = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await adminDealers.retrySync(id);
      setMsg(res.synced ? "Synced to Odoo as a draft quotation." : "Odoo still isn't accepting the order — see the error below.");
      reload();
      onChanged();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  };
  const accept = async () => {
    const o = data?.order;
    if (!o || !(await confirm(`Confirm order ${o.orderNumber} in Odoo? The dealer will be notified and the order moves to "Confirmed".`, { title: "Accept this order?", confirmLabel: "Accept order", cancelLabel: "Cancel" }))) return;
    setBusy(true);
    setMsg(null);
    try {
      await adminDealers.acceptOrder(id);
      setMsg("Order accepted and confirmed in Odoo.");
      reload();
      onChanged();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't accept this order");
    } finally {
      setBusy(false);
    }
  };
  const reject = async (reason: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await adminDealers.rejectOrder(id, reason);
      setMsg("Order rejected and cancelled in Odoo.");
      setShowReject(false);
      reload();
      onChanged();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't reject this order");
    } finally {
      setBusy(false);
    }
  };
  const setPayment = async (received: boolean) => {
    const o = data?.order;
    if (!o) return;
    const sure = received
      ? await confirm(`Has Delite received ${money(o.totalPaise)} for ${o.orderNumber}? This opens the next stages, and the dealer is told.`, { title: "Payment received?", confirmLabel: "Yes, received", cancelLabel: "Cancel" })
      : await confirm(`${o.orderNumber} will be locked again until the payment is received.`, { title: "Undo payment?", confirmLabel: "Undo payment", cancelLabel: "Cancel" });
    if (!sure) return;
    setBusy(true);
    setMsg(null);
    setTrackMsg(null);
    try {
      await adminDealers.setPayment(id, received);
      setMsg(received ? "Payment received. You can set the milestone now." : "Payment undone. The order is locked again.");
      reload();
      onChanged();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't save the payment");
    } finally {
      setBusy(false);
    }
  };
  const [billBusy, setBillBusy] = useState(false);
  const makeBill = async () => {
    if (!data) return;
    // Opened straight from the click so the browser doesn't block it; filled in once the dealer's details arrive.
    const win = window.open("", "_blank");
    if (!win) {
      setMsg("Your browser blocked the bill window — allow pop-ups for this site and try again.");
      return;
    }
    win.document.write("<p style=\"font:14px system-ui;padding:24px\">Preparing the bill…</p>");
    setBillBusy(true);
    try {
      const { dealer } = await adminDealers.get(data.order.dealerId);
      const html = buildBillHtml({ order: data.order, items: data.items, dealer });
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (err) {
      win.close();
      setMsg(err instanceof ApiError ? err.message : "Couldn't prepare the bill");
    } finally {
      setBillBusy(false);
    }
  };
  const o: AdminOrderRow | undefined = data?.order;
  const eligible = !!o && o.status === "quotation" && !o.syncPending;
  return (
    <Modal title={`Order ${(o ?? row).orderNumber}`} onClose={onClose} wide>
      {/* What the list already knows shows at once, while the lines load. */}
      {loading && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <OrderStatusBadge status={row.status} rejected={!!row.rejectionReason} />
            <span className="text-steel-500">{row.dealerName ? `${row.dealerName} · ` : ""}{formatDateTime(row.createdAt)}</span>
            <span className="ml-auto price font-semibold">{money(row.totalPaise)}</span>
          </div>
          <PageLoading />
        </>
      )}
      {error && <ErrorState error={error} onRetry={reload} />}
      {o && data && (
        <div className="space-y-4 text-[13px]">
          <div className="flex flex-wrap items-center gap-3"><OrderStatusBadge status={o.status} rejected={!!o.rejectionReason} /><PaymentPill order={o} showAmount /><span className="text-steel-500">{o.dealerName} · {formatDateTime(o.createdAt)}</span>{o.odooOrderName && <span>Odoo: <strong>{o.odooOrderName}</strong></span>}</div>
          {o.syncPending && (
            <div role="alert" className="border border-amber-300 bg-amber-50 rounded-lg p-3">
              <p className="font-semibold">Not yet in Odoo{o.retryCount ? ` (${o.retryCount} failed attempt${o.retryCount === 1 ? "" : "s"})` : ""}</p>
              {o.lastSyncError && <p className="text-amber-900 mt-1 break-words">{o.lastSyncError}</p>}
              <button type="button" className={`${btnPrimary} mt-3`} disabled={busy} onClick={retry}>{busy && <Spinner />} Retry Odoo sync</button>
            </div>
          )}
          {eligible && (
            <div className="flex flex-wrap items-center gap-3 border border-line rounded-lg p-3 bg-steel-50/50">
              <span className="text-steel-700">Awaiting your decision —</span>
              <button type="button" className={btnPrimary} disabled={busy} onClick={accept}>{busy && <Spinner />} <CheckCircle2 className="w-4 h-4" aria-hidden /> Accept order</button>
              <button type="button" className={`${btnOutline} text-sale`} disabled={busy} onClick={() => setShowReject(true)}><Ban className="w-4 h-4" aria-hidden /> Reject order</button>
            </div>
          )}
          {o.status === "cancelled" && o.rejectionReason && (
            <div role="status" className="border border-line rounded-lg p-3 text-steel-700">
              <p className="font-semibold">Rejected</p>
              <p className="mt-1 break-words">{o.rejectionReason}</p>
            </div>
          )}
          {canMakeBill(o.status) && (
            <div className="flex flex-wrap items-center gap-3 border border-line rounded-lg p-3">
              <span className="font-semibold">Bill</span>
              <span className="text-steel-500">Made here only — dealers can't see or print a bill.</span>
              <button type="button" className={`${btnOutline} ml-auto`} disabled={billBusy} onClick={makeBill}>{billBusy ? <Spinner /> : <Printer className="w-4 h-4" aria-hidden />} Make bill (print / PDF)</button>
            </div>
          )}
          {!!data.onlinePayments?.length && (
            <div className="border border-line rounded-lg p-3 space-y-2">
              <p className="font-semibold">Online payments (Razorpay)</p>
              {data.onlinePayments.some((p) => p.status === "paid_duplicate") && (
                <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-red-900">Money arrived twice for this order: it was already paid when the payment below came in. Refund the extra payment in the Razorpay dashboard.</p>
              )}
              <ul className="divide-y divide-line">
                {data.onlinePayments.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
                    <span className="price font-semibold">{money(p.amountPaise)}</span>
                    <span className={p.status === "paid" ? "font-semibold text-emerald-800" : p.status === "failed" || p.status === "paid_duplicate" ? "font-semibold text-red-800" : "text-steel-500"}>{ONLINE_PAYMENT_STATUS[p.status]}</span>
                    <span className="text-steel-500">{formatDateTime(p.paidAt ?? p.createdAt)}{p.method ? ` · ${p.method}` : ""}</span>
                    {p.failureReason && <span className="text-steel-500">· {p.failureReason}</span>}
                    {p.razorpayPaymentId && <span className="break-all text-[12px] text-steel-500">{p.razorpayPaymentId}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {msg && <p role="status" className="text-steel-700">{msg}</p>}
          <table className={`w-full ${phoneLines}`}>
            <thead className="text-left text-[11.5px] uppercase tracking-wide text-steel-500 border-b border-line"><tr><th className="py-2 font-medium">Product</th><th className="py-2 font-medium text-right">Qty</th><th className="py-2 font-medium text-right">Unit (snapshot)</th><th className="py-2 font-medium text-right">Total</th></tr></thead>
            <tbody className="divide-y divide-line">{data.items.map((i) => <tr key={i.variantId}><td className="py-2"><OrderItemImages name={i.name} imageUrl={i.imageUrl} media={i.media}>{i.name}<span className="block text-[11.5px] text-steel-500">{i.sku ? `SKU ${i.sku} · ` : ""}{i.taxBasis} of tax</span></OrderItemImages></td><td data-label="Qty" className="py-2 text-right">{i.quantity}</td><td data-label="Unit" className="py-2 text-right price">{money(i.unitPricePaise)}</td><td data-label="Total" className="py-2 text-right price">{money(i.totalPaise)}</td></tr>)}</tbody>
          </table>
          <div className="flex justify-between border-t border-line pt-3 font-semibold"><span>Total (incl. {money(o.taxPaise)} tax)</span><span className="price">{money(o.totalPaise)}</span></div>
          <p className="text-steel-500">Ship to: {[o.shippingAddress.name, o.shippingAddress.phone, o.shippingAddress.line1, o.shippingAddress.line2, o.shippingAddress.city, o.shippingAddress.state, o.shippingAddress.pincode].filter(Boolean).join(", ")}</p>
          {o.notes && <p className="text-steel-500">Notes: {o.notes}</p>}
          {(o.status === "confirmed" || o.status === "completed") && (
            <div className="border border-line rounded-lg p-3 space-y-3">
              <p className="font-semibold">Tracking — {MILESTONE_LABELS[data.milestone]}</p>
              {data.deliveries.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11.5px] uppercase tracking-wide text-steel-500">From Odoo ({data.deliveries.length} shipment{data.deliveries.length === 1 ? "" : "s"})</p>
                  {data.deliveries.map((dv, i) => (
                    <p key={i} className="text-steel-700">
                      {dv.state.replace(/_/g, " ")}{dv.doneAt ? ` · ${formatDateTime(dv.doneAt)}` : ""}
                      {dv.trackingRef && <> · {dv.trackingUrl ? <a href={dv.trackingUrl} target="_blank" rel="noreferrer" className="underline">{dv.trackingRef}</a> : dv.trackingRef}</>}
                    </p>
                  ))}
                </div>
              )}
              {o.paymentLocked && (
                <>
                  <OrderStages milestone={data.milestone} locked color="#0f172a" />
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
                    <Lock className="h-4 w-4 shrink-0 text-amber-800" aria-hidden />
                    <p className="min-w-[180px] flex-1 text-amber-900"><strong className="block">Payment is not done yet</strong>Milestones open after the payment is received.</p>
                    <button type="button" className={btnPrimary} disabled={busy} onClick={() => setPayment(true)}>{busy ? <Spinner /> : <LockOpen className="h-4 w-4" aria-hidden />} Mark payment as received</button>
                  </div>
                </>
              )}
              {o.paymentReceivedAt && (
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-emerald-900">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="inline-flex items-center gap-2 font-semibold"><LockOpen className="h-4 w-4" aria-hidden /> Paid · {money(o.payment?.amountPaise ?? o.totalPaise)}</span>
                    <span>{o.payment?.method === "razorpay" ? "Online with Razorpay" : "Marked as received by Delite"} · {formatDateTime(o.paymentReceivedAt)}</span>
                    {/* A payment the dealer made online is refunded in Razorpay, never undone here. */}
                    {o.payment?.method !== "razorpay" && !o.tracking?.milestone && <button type="button" className={`${btnOutline} ml-auto`} disabled={busy} onClick={() => setPayment(false)}>Undo payment</button>}
                  </div>
                  {o.payment?.reference && <p className="mt-1 break-all text-[12px]">Razorpay payment ID <strong>{o.payment.reference}</strong></p>}
                </div>
              )}
              {!o.paymentLocked && <form onSubmit={saveTracking} onChange={(e) => setTrackDraft(Object.fromEntries(new FormData(e.currentTarget)))} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className={labelClass}>Carrier<input name="carrier" defaultValue={o.tracking?.carrier ?? ""} className={inputClass} /></label>
                <label className={labelClass}>Tracking reference<input name="trackingRef" defaultValue={o.tracking?.ref ?? ""} className={inputClass} /></label>
                <label className={labelClass}>Tracking URL<input name="trackingUrl" type="url" placeholder="https://" defaultValue={o.tracking?.url ?? ""} className={inputClass} /></label>
                <label className={labelClass}>
                  Milestone
                  <select name="milestone" defaultValue={o.tracking?.milestone ?? ""} className={inputClass}>
                    <option value="">— not set —</option>
                    {MANUAL_TRACKING_MILESTONES.map((m) => <option key={m} value={m}>{MILESTONE_LABELS[m]}</option>)}
                  </select>
                </label>
                <label className={labelClass}>Estimated delivery<input name="eta" type="date" defaultValue={o.tracking?.eta ?? ""} className={inputClass} /></label>
                <label className={`${labelClass} sm:col-span-2`}>Note<input name="note" defaultValue={o.tracking?.note ?? ""} className={inputClass} /></label>
                <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                  <button type="submit" className={btnPrimary} disabled={trackBusy || !trackDraft || !formChanged(trackDraft, { carrier: o.tracking?.carrier, trackingRef: o.tracking?.ref, trackingUrl: o.tracking?.url, milestone: o.tracking?.milestone, eta: o.tracking?.eta, note: o.tracking?.note })}>{trackBusy && <Spinner />} Save tracking</button>
                  {trackMsg && <span className="text-steel-700">{trackMsg}</span>}
                </div>
              </form>}
            </div>
          )}
          {data.timeline.length > 0 && (
            <div>
              <p className="font-semibold mb-2">Timeline</p>
              <OrderTimeline items={data.timeline} dotClass="bg-steel-400">
                {(t) => {
                  const detail = t.event === "order.tracking_updated" ? trackingChangeSummary(t.newValue) : null;
                  return (
                    <>
                      <span className="text-steel-700 capitalize">{t.event.replace(/^order\./, "").replace(/_/g, " ")}</span>
                      <span className="text-steel-500"> · {formatDateTime(t.at)} · {t.byName ?? t.by}</span>
                      {detail && <div className="text-steel-500 text-[12px] mt-0.5">{detail}</div>}
                    </>
                  );
                }}
              </OrderTimeline>
            </div>
          )}
        </div>
      )}
      {dialog}
      {showReject && <RejectOrderModal busy={busy} onCancel={() => setShowReject(false)} onConfirm={reject} />}
    </Modal>
  );
}

function RejectOrderModal({ busy, onCancel, onConfirm }: { busy: boolean; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const reasons = ["Out of stock", "Item discontinued or unavailable", "Requested quantity cannot be fulfilled", "Price or quotation mismatch", "Payment or credit issue", "Delivery details need correction", "Order information incomplete", "Other"];
  const [selected, setSelected] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const trimmedNote = note.trim();
  const reason = selected === "Other" ? trimmedNote : [selected, trimmedNote].filter(Boolean).join(" — ");
  return (
    <Modal title="Reject this order" onClose={onCancel}>
      <form
        className="space-y-3 text-[13px]"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) onConfirm(reason);
        }}
      >
        <p className="text-steel-700">Choose a reason. The dealer will see it on the order and hear that the order was rejected.</p>
        <fieldset>
          <legend className={`${labelClass} mb-2`}>Reason shown to the dealer</legend>
          <div className="flex flex-wrap gap-2">
            {reasons.map((value) => <button key={value} type="button" aria-pressed={selected === value} onClick={() => setSelected(value)} className={`rounded-full border px-3 py-2 text-left transition-colors ${selected === value ? "border-rose-600 bg-rose-50 text-rose-800 ring-1 ring-rose-500" : "border-line bg-white text-steel-700 hover:border-rose-300"}`}>{value}</button>)}
          </div>
        </fieldset>
        {noteOpen ? (
          <div><label htmlFor="reject-note" className={labelClass}>Note to dealer (optional)</label><textarea id="reject-note" maxLength={350} rows={3} className={`${inputClass} h-auto py-2`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a short explanation" autoFocus /></div>
        ) : (
          <button type="button" className={`text-[13px] font-semibold text-[var(--dealer-accent)] underline underline-offset-2 ${phoneButton}`} onClick={() => setNoteOpen(true)}>＋ Add a note</button>
        )}
        {selected === "Other" && !trimmedNote && <p className="text-[12px] text-sale">Add a note to explain the reason before rejecting.</p>}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button type="button" className={btnOutline} onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="submit" className={`${btnPrimary} !bg-sale`} disabled={busy || !selected || !reason}>{busy && <Spinner />} Reject order</button>
        </div>
      </form>
    </Modal>
  );
}

export function DealerOrdersTab() {
  const { detail } = useDealerDetail();
  return <OrdersPanel dealerId={detail.dealer.id} showDealer={false} />;
}

function ReconcilePanel() {
  const [report, setReport] = useState<ReconcileReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setReport(await adminDealers.reconcile());
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Reconciliation failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="rec-title" className="mb-6 bg-white border border-line rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 id="rec-title" className="font-semibold text-[14px]">Odoo reconciliation</h3><p className="text-[12.5px] text-steel-500">Compares recent dealer orders with their Odoo quotations and flags missing, cancelled or mismatched ones.</p></div>
        <button type="button" className={btnOutline} disabled={busy} onClick={run}>{busy && <Spinner />} Run check</button>
      </div>
      {err && <p role="alert" className="mt-3 text-[13px] text-sale">{err}</p>}
      {report && (
        <div className="mt-3 text-[13px]" role="status">
          {!report.odooReachable ? <p className="text-amber-800">Odoo could not be reached, so nothing was compared. Try again shortly.</p>
            : report.issues.length === 0 ? <p className="text-emerald-700">All {report.checked} recent order{report.checked === 1 ? "" : "s"} match Odoo.</p>
            : <><p className="mb-2">{report.issues.length} of {report.checked} order{report.checked === 1 ? "" : "s"} need attention:</p>
              <ul className="divide-y divide-line border border-line rounded">{report.issues.map((i) => <li key={i.orderId + i.kind} className="p-2"><strong>{i.orderNumber}</strong> · {i.dealerName} — {i.detail}</li>)}</ul></>}
        </div>
      )}
    </section>
  );
}

export function AllDealerOrders() {
  return (
    <div className="p-4 sm:p-6 lg:p-10 max-w-7xl">
      <h2 className="font-display uppercase text-[15px] mb-1">Dealer orders</h2>
      <p className="text-[12.5px] text-steel-500 mb-5">Every order placed through the dealer portal. Prices are the contract-price snapshot taken at order time.</p>
      <ReconcilePanel />
      <OrdersPanel showDealer />
    </div>
  );
}

// -------------------------------------------------------------------------------------------------
// Activity
// -------------------------------------------------------------------------------------------------

const ACTOR_KIND: Record<string, string> = { admin: "Delite team", dealer: "Dealer", system: "Automatic" };

/** Long detail lists (a price publish can touch dozens of products) stay short until asked for. */
function ActivityDetails({ lines, images }: { lines: ActivityLine[]; images: Map<number, string> }) {
  const [open, setOpen] = useState(false);
  const hidden = lines.length > 1 ? lines.length - 1 : 0;
  if (lines.length === 0) return null;
  return (
    <>
      <ul className="mt-1 space-y-1.5 text-steel-500 break-words">
        {(open || !hidden ? lines : lines.slice(0, 1)).map((line, i) => {
          if (typeof line === "string") return <li key={i}>{line}</li>;
          const src = (line.templateId && images.get(line.templateId)) || null;
          return (
            <li key={i} className="flex items-center gap-2.5">
              <Picture key={src} src={src} className="w-11 h-11 shrink-0 rounded border border-line" />
              <div className="min-w-0">
                <div className="text-ink leading-snug">{line.name}</div>
                {line.note && <div>{line.note}</div>}
              </div>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button type="button" className={`mt-1 font-semibold text-steel-700 underline-offset-2 hover:underline ${phoneButton}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "View less" : `View more (${hidden})`}
        </button>
      )}
    </>
  );
}

const ACTIVITY_CATEGORIES = [
  { value: "", label: "All types" },
  { value: "order", label: "Orders" },
  { value: "dealer", label: "Dealer profile" },
  { value: "branding", label: "Branding" },
  { value: "price", label: "Pricing" },
  { value: "access", label: "Catalogue access" },
  { value: "team", label: "Team" },
  { value: "invite", label: "Invites" },
  { value: "auth", label: "Authentication" },
  { value: "offer", label: "Offers" },
  { value: "security", label: "Security" },
];

const EVENTS_PAGE_SIZE = 50;
/** Events asked for at once. */
const EVENTS_BLOCK = 200;

export function DealerActivity() {
  const { detail } = useDealerDetail();
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(1), [category, debouncedSearch, from, to]);

  const { block, rowsOnPage } = blockFor(page, EVENTS_PAGE_SIZE, EVENTS_BLOCK);
  const { data, error, loading, reload } = useApi(
    () => adminDealers.audit(detail.dealer.id, { page: block, pageSize: EVENTS_BLOCK, category: category || undefined, search: debouncedSearch || undefined, from: from || undefined, to: to || undefined }),
    [detail.dealer.id, block, category, debouncedSearch, from, to]
  );
  const totalPages = data ? pagesFor(data.total, EVENTS_PAGE_SIZE) : 1;
  const events = rowsOnPage(data?.rows ?? []).map((r: AuditEntry) => ({ r, what: describeActivity(r, data?.lookups) }));
  const images = useProductImages(events.flatMap((e) => e.what.details.flatMap((d) => (typeof d !== "string" && d.templateId ? [d.templateId] : []))));
  const hasFilters = !!(category || search || from || to);
  const resetFilters = () => {
    setCategory("");
    setSearch("");
    setFrom("");
    setTo("");
  };
  return (
    <div>
      <div className={`flex flex-wrap items-end gap-3 mb-4 ${phoneFilters} max-sm:[&_input]:w-full max-sm:[&_select]:w-full`}>
        <div className="max-sm:col-span-2">
          <label htmlFor="act-category" className={labelClass}>Type</label>
          <select id="act-category" className={adminInput} value={category} onChange={(e) => setCategory(e.target.value)}>
            {ACTIVITY_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="act-from" className={labelClass}>From</label>
          <input id="act-from" type="date" className={adminInput} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="act-to" className={labelClass}>To</label>
          <input id="act-to" type="date" className={adminInput} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="flex-1 min-w-[180px] max-sm:order-first max-sm:col-span-2">
          <label htmlFor="act-search" className={labelClass}>Search</label>
          <input id="act-search" type="search" placeholder="e.g. accepted, price, login" className={adminInput} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {hasFilters && <button type="button" className={btnOutline} onClick={resetFilters}>Reset</button>}
      </div>
      {loading && !data?.rows.length && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!loading && data && data.rows.length === 0 && <EmptyState title={hasFilters ? "No events match these filters" : "No activity yet"} />}
      {!error && data && data.rows.length > 0 && (
        <div className={staleList(loading)} aria-busy={loading}>
          <Pager className="mb-3" page={page} totalPages={totalPages} onPage={setPage} summary={`${data.total} events · page ${page} of ${totalPages}`} />
          <div className="bg-white border border-line rounded-lg">
            <table className="w-full text-[12.5px] max-sm:block max-sm:[&_thead]:hidden max-sm:[&_tbody]:block max-sm:[&_tr]:block max-sm:[&_tr]:p-3 max-sm:[&_td]:block max-sm:[&_td]:!p-0 max-sm:[&_td]:max-w-none max-sm:[&_td+td]:mt-1.5">
              <thead className="text-left text-[11.5px] uppercase tracking-wide text-steel-500 border-b border-line"><tr><th className="p-3 font-medium">When</th><th className="p-3 font-medium">Who</th><th className="p-3 font-medium">What happened</th></tr></thead>
              <tbody className="divide-y divide-line align-top">
                {events.map(({ r, what }) => {
                  const kind = ACTOR_KIND[r.actorType] ?? r.actorType;
                  const account = r.actorId ? data.lookups?.accounts?.[r.actorId] : undefined;
                  return (
                    <tr key={r.id}>
                      <td className="p-3 sm:whitespace-nowrap">{formatDateTime(r.at)}</td>
                      <td className="p-3 sm:min-w-[150px] max-w-[220px] break-words">
                        <div className="font-semibold">{r.actorName ?? (r.actorType === "system" ? "System" : kind)}</div>
                        {r.actorName && <div className="text-[11.5px] text-steel-500">{kind}{account?.login && account.login !== r.actorName ? ` · ${account.login}` : ""}</div>}
                      </td>
                      <td className="p-3 w-full">
                        <div className="text-steel-700 font-medium">{what.title}</div>
                        <ActivityDetails lines={what.details} images={images} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager className="mt-4" page={page} totalPages={totalPages} onPage={setPage} summary={`${data.total} events · page ${page} of ${totalPages}`} />
        </div>
      )}
    </div>
  );
}
