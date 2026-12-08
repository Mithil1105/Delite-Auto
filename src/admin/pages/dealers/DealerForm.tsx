import { useEffect, useRef, useState, type FormEvent } from "react";
import { checkDealerForm, fieldForServerError } from "./dealerFormChecks";
import { accept, accepted, type Rule } from "./inputRules";
import type { Address } from "../../../dealer/lib/dealerApi";
import { ApiError } from "../../../dealer/lib/transport";
import { btnOutline, btnPrimary, inputClass, labelClass, Spinner } from "../../../dealer/ui";
import type { DealerRecord } from "./adminDealerApi";
import { adminInput } from "./dealerAdminUi";
import { portalAddress } from "../../../dealer/lib/portalHost";
import { useDefaultSupportContact } from "../../../dealer/lib/supportContact";

export interface DealerFormValues {
  displayName: string;
  legalName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  gstin: string;
  billingAddress: Address;
  shippingAddress: Address;
  purchaseMethod: "request_order" | "po_required";
  shippingPolicy: "as_agreed" | "free" | "flat";
  flatShippingRupees: string;
  paymentTerms: string;
  creditLimitRupees: string;
  portalSlug: string;
  supportName: string;
  supportEmail: string;
  supportPhone: string;
}

/** Lower-case, hyphenated suggestion for a dealer's own portal address. */
export function suggestSlug(name: string): string {
  return name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30).replace(/-+$/g, "");
}

/** Form values -> the API payload fields for commercial terms (rupees are converted to integer paise). */
export function termsPayload(v: DealerFormValues) {
  const rupees = (x: string) => Math.round(Number(x) * 100);
  return {
    purchaseMethod: v.purchaseMethod,
    shippingPolicy: v.shippingPolicy,
    flatShippingPaise: v.shippingPolicy === "flat" ? rupees(v.flatShippingRupees || "0") : 0,
    paymentTerms: v.paymentTerms.trim() || null,
    creditLimitPaise: v.creditLimitRupees.trim() ? rupees(v.creditLimitRupees) : null,
    portalSlug: v.portalSlug.trim().toLowerCase() || null,
    supportName: v.supportName.trim() || null,
    supportEmail: v.supportEmail.trim() || null,
    supportPhone: v.supportPhone.trim() || null,
  };
}

export function valuesFromDealer(d?: DealerRecord): DealerFormValues {
  return {
    displayName: d?.display_name ?? "",
    legalName: d?.legal_name ?? "",
    contactName: d?.contact_name ?? "",
    contactEmail: d?.contact_email ?? "",
    contactPhone: d?.contact_phone ?? "",
    gstin: d?.gstin ?? "",
    billingAddress: d?.billing_address ?? {},
    shippingAddress: d?.shipping_address ?? {},
    purchaseMethod: d?.purchase_method ?? "request_order",
    shippingPolicy: d?.shipping_policy ?? "as_agreed",
    flatShippingRupees: d && d.flat_shipping_paise ? String(d.flat_shipping_paise / 100) : "",
    paymentTerms: d?.payment_terms ?? "",
    creditLimitRupees: d?.credit_limit_paise ? String(d.credit_limit_paise / 100) : "",
    portalSlug: d?.portal_slug ?? "",
    supportName: d?.support_name ?? "",
    supportEmail: d?.support_email ?? "",
    supportPhone: d?.support_phone ?? "",
  };
}

/** The message currently shown for an input, if any. */
type Shown = (id: string) => string | undefined;

/** Red border and screen-reader wiring for an input that needs attention. */
const flag = (shown: Shown, id: string) => (shown(id) ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {});
const bad = (shown: Shown, id: string) => (shown(id) ? "!border-sale ring-2 ring-sale/30 !bg-sale/5" : "");

function FieldError({ shown, id }: { shown: Shown; id: string }) {
  const message = shown(id);
  return message ? <p id={`${id}-error`} role="alert" className="mt-1 text-[12.5px] font-medium text-sale">{message}</p> : null;
}

function AddressFields({ legend, value, onChange, shown }: { legend: string; value: Address; onChange: (a: Address) => void; shown: Shown }) {
  const set = (k: keyof Address, rule: Rule = accept.free) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: accepted(e, rule) });
  const id = (k: string) => `${legend.replace(/\s/g, "-").toLowerCase()}-${k}`;
  return (
    <fieldset className="border border-line rounded-lg p-4">
      <legend className="px-2 text-[12px] font-medium uppercase tracking-wide text-steel-500">{legend}</legend>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2"><label className={labelClass} htmlFor={id("l1")}>Street address</label><input id={id("l1")} placeholder="e.g. 12, Mithakhali Cross Road" maxLength={200} className={inputClass} value={value.line1 ?? ""} onChange={set("line1")} /></div>
        <div><label className={labelClass} htmlFor={id("l2")}>Area / apartment</label><input id={id("l2")} placeholder="e.g. Navrangpura" maxLength={200} className={inputClass} value={value.line2 ?? ""} onChange={set("line2")} /></div>
        <div><label className={labelClass} htmlFor={id("c")}>City</label><input id={id("c")} placeholder="e.g. Ahmedabad" maxLength={100} className={inputClass} value={value.city ?? ""} onChange={set("city", accept.place)} /></div>
        <div><label className={labelClass} htmlFor={id("s")}>State</label><input id={id("s")} placeholder="e.g. Gujarat" maxLength={100} className={inputClass} value={value.state ?? ""} onChange={set("state", accept.place)} /></div>
        <div><label className={labelClass} htmlFor={id("p")}>PIN code</label><input id={id("p")} placeholder="e.g. 380009" {...flag(shown, id("p"))} className={`${inputClass} ${bad(shown, id("p"))}`} value={value.pincode ?? ""} onChange={set("pincode", accept.digits)} maxLength={6} inputMode="numeric" /><FieldError shown={shown} id={id("p")} /></div>
      </div>
    </fieldset>
  );
}

type SupportDefaults = ReturnType<typeof useDefaultSupportContact>;

/** A value equal to the general contact is saved as empty, so the dealer keeps following it. */
export function withoutDefaultSupport(v: DealerFormValues, d: SupportDefaults): DealerFormValues {
  const own = (value: string, general: string) => (value.trim() === general ? "" : value);
  return { ...v, supportName: own(v.supportName, d.name), supportEmail: own(v.supportEmail, d.email), supportPhone: own(v.supportPhone, d.phone) };
}

function SupportContactFields({ v, defaults, editing, onEdit, onUseDefault, text, submitLabel, shown }: {
  shown: Shown;
  v: DealerFormValues;
  defaults: SupportDefaults;
  editing: boolean;
  onEdit: () => void;
  onUseDefault: () => void;
  text: (k: keyof DealerFormValues, rule?: Rule) => (e: React.ChangeEvent<HTMLInputElement>) => void;
  submitLabel: string;
}) {
  const saved = withoutDefaultSupport(v, defaults);
  const custom = !!(saved.supportName || saved.supportEmail || saved.supportPhone);
  const generalPhones = [defaults.phone, defaults.phoneAlt].filter(Boolean).join(" / ");
  const field = (k: "supportName" | "supportEmail" | "supportPhone", id: string, label: string, general: string, example: string, rule: Rule, type = "text") => (
    <div>
      <label className={labelClass} htmlFor={id}>{label}</label>
      <input id={id} {...flag(shown, id)} type={editing ? type : "text"} readOnly={!editing} className={`${inputClass} ${editing ? "" : "bg-steel-50 text-steel-700"} ${bad(shown, id)}`} value={editing ? v[k] : saved[k] || general} placeholder={example} onChange={text(k, rule)} maxLength={k === "supportPhone" && editing ? 20 : k === "supportName" ? 120 : 200} />
      <FieldError shown={shown} id={id} />
    </div>
  );
  return (
    <fieldset className="border border-line rounded-lg p-4">
      <legend className="px-2 text-[12px] font-medium uppercase tracking-wide text-steel-500">Delite support contact</legend>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-[12.5px] text-steel-700">{custom || editing ? "Contact for this dealer only" : "Default Delite contact"}</span>
        <div className="flex gap-2">
          {(editing || custom) && <button type="button" className={btnOutline} onClick={onUseDefault}>Use default</button>}
          {!editing && <button type="button" className={btnOutline} onClick={onEdit}>Edit</button>}
        </div>
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        {field("supportName", "df-sname", "Name", defaults.name, "e.g. Asha Patel", accept.free)}
        {field("supportEmail", "df-semail", "Email", defaults.email, "e.g. support@company.com", accept.email, "email")}
        {field("supportPhone", "df-sphone", "Phone", generalPhones, "e.g. +91 98765 43210", accept.phone)}
      </div>
      <p className="text-[12px] text-steel-500 mt-1.5">{editing ? `One phone number only. An empty box uses the default. Press “${submitLabel}” to keep your changes.` : "Shown to this dealer on their Support page."}</p>
    </fieldset>
  );
}

export function DealerForm({ initial, submitLabel, onSubmit, autosave = false }: { initial: DealerFormValues; submitLabel: string; onSubmit: (v: DealerFormValues, opts?: { auto?: boolean }) => Promise<void>; autosave?: boolean }) {
  const [v, setV] = useState(initial);
  const [autoSaved, setAutoSaved] = useState(false);
  const first = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const support = useDefaultSupportContact();
  const [editingSupport, setEditingSupport] = useState(false);
  // Problems are shown once a save has been tried, and disappear as soon as each one is corrected.
  const [attempted, setAttempted] = useState(false);
  const [refused, setRefused] = useState<{ id: string; message: string; values: DealerFormValues } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const problems = checkDealerForm(withoutDefaultSupport(v, support));
  const shown = (id: string) => (refused?.id === id && refused.values === v ? refused.message : attempted ? problems[id] : undefined);
  const jumpTo = (id: string) => {
    if (id === "df-semail" || id === "df-sphone") setEditingSupport(true);
    const input = form.current?.querySelector<HTMLElement>(`#${id}`);
    input?.focus({ preventScroll: true });
    input?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  };
  const editSupport = () => {
    setEditingSupport(true);
    setSaved(false);
    setV((x) => ({ ...x, supportName: x.supportName || support.name, supportEmail: x.supportEmail || support.email, supportPhone: x.supportPhone || support.phone }));
  };
  const resetSupport = () => {
    setEditingSupport(false);
    setSaved(false);
    setV((x) => ({ ...x, supportName: "", supportEmail: "", supportPhone: "" }));
  };
  const field = <K extends keyof DealerFormValues>(k: K, val: DealerFormValues[K]) => {
    setSaved(false);
    setV((x) => ({ ...x, [k]: val }));
  };
  const [slugTouched, setSlugTouched] = useState(!!initial.portalSlug);
  const text = (k: keyof DealerFormValues, rule: Rule = accept.free) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = accepted(e, rule);
    setSaved(false);
    setAutoSaved(false);
    setV((x) => ({ ...x, [k]: value }));
  };

  // Draft dealers save themselves 1.5 s after the last edit (spec 5.4 "autosave drafts"), so a half-finished
  // setup is never lost. Only when the required fields are valid; a failure is shown like a manual save.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!autosave || !v.displayName.trim() || !v.legalName.trim() || !/^\S+@\S+\.\S+$/.test(v.contactEmail.trim())) return;
    const t = setTimeout(async () => {
      // Highlight without moving the page: the admin may still be typing.
      if (Object.keys(checkDealerForm(withoutDefaultSupport(v, support))).length > 0) {
        setAutoSaved(false);
        setAttempted(true);
        return;
      }
      try {
        await onSubmit(withoutDefaultSupport(v, support), { auto: true });
        setError(null);
        setAutoSaved(true);
      } catch (err) {
        setAutoSaved(false);
        setError(err instanceof ApiError ? err.message : "Couldn't autosave");
      }
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setRefused(null);
    setAttempted(true);
    const first = Object.keys(problems)[0];
    if (first) {
      setSaved(false);
      jumpTo(first);
      return;
    }
    setBusy(true);
    try {
      await onSubmit(withoutDefaultSupport(v, support));
      setAttempted(false);
      setSaved(true);
      setEditingSupport(false);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Couldn't save";
      const id = fieldForServerError(message);
      if (id) {
        setRefused({ id, message, values: v });
        jumpTo(id);
      } else setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-5 max-w-3xl">
      <div className="grid sm:grid-cols-2 gap-4">
        <div><label className={labelClass} htmlFor="df-display">Display name *</label><input id="df-display" placeholder="e.g. Apex Motors" {...flag(shown, "df-display")} required className={`${inputClass} ${bad(shown, "df-display")}`} value={v.displayName} onChange={text("displayName")} maxLength={120} /><FieldError shown={shown} id="df-display" /></div>
        <div><label className={labelClass} htmlFor="df-legal">Legal business name *</label><input id="df-legal" placeholder="e.g. Apex Motors Private Limited" {...flag(shown, "df-legal")} required className={`${inputClass} ${bad(shown, "df-legal")}`} value={v.legalName} onChange={text("legalName")} maxLength={200} /><FieldError shown={shown} id="df-legal" /></div>
        <div><label className={labelClass} htmlFor="df-contact">Contact person</label><input id="df-contact" placeholder="e.g. Ravi Shah" className={inputClass} value={v.contactName} onChange={text("contactName", accept.person)} maxLength={120} /></div>
        <div><label className={labelClass} htmlFor="df-email">Sign-in email *</label><input id="df-email" placeholder="e.g. accounts@apexmotors.in" maxLength={200} {...flag(shown, "df-email")} type="email" required className={`${inputClass} ${bad(shown, "df-email")}`} value={v.contactEmail} onChange={text("contactEmail", accept.email)} /><FieldError shown={shown} id="df-email" /></div>
        <div><label className={labelClass} htmlFor="df-phone">Phone</label><input id="df-phone" type="tel" inputMode="tel" maxLength={20} placeholder="e.g. +91 98765 43210" {...flag(shown, "df-phone")} className={`${inputClass} ${bad(shown, "df-phone")}`} value={v.contactPhone} onChange={text("contactPhone", accept.phone)} /><FieldError shown={shown} id="df-phone" /></div>
        <div><label className={labelClass} htmlFor="df-gstin">GSTIN (optional)</label><input id="df-gstin" placeholder="e.g. 24ABCDE1234F1Z5" {...flag(shown, "df-gstin")} className={`${inputClass} uppercase placeholder:normal-case ${bad(shown, "df-gstin")}`} value={v.gstin} onChange={text("gstin", accept.gstin)} maxLength={15} /><FieldError shown={shown} id="df-gstin" /></div>
      </div>
      <AddressFields shown={shown} legend="Billing address" value={v.billingAddress} onChange={(a) => { setSaved(false); setV((x) => ({ ...x, billingAddress: a })); }} />
      <AddressFields shown={shown} legend="Shipping address" value={v.shippingAddress} onChange={(a) => { setSaved(false); setV((x) => ({ ...x, shippingAddress: a })); }} />
      <fieldset className="border border-line rounded-lg p-4">
        <legend className="px-2 text-[12px] font-medium uppercase tracking-wide text-steel-500">Dealer portal address</legend>
        <label className={labelClass} htmlFor="df-slug">Own web address (optional)</label>
        <div className="flex items-stretch max-w-xl">
          <input id="df-slug" {...flag(shown, "df-slug")} className={`${inputClass} rounded-r-none lowercase ${bad(shown, "df-slug")}`} maxLength={30} value={v.portalSlug} placeholder={`e.g. ${suggestSlug(v.displayName) || "apex-motors"}`} onChange={(e) => { setSlugTouched(true); setSaved(false); setV((x) => ({ ...x, portalSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })); }} />
          <span className="inline-flex items-center px-3 border border-l-0 border-line rounded-r-lg bg-steel-50 text-[13px] text-steel-700 whitespace-nowrap">.{portalAddress("").replace(/^\./, "")}</span>
        </div>
        <FieldError shown={shown} id="df-slug" />
        <p className="text-[12px] text-steel-500 mt-1.5">{v.portalSlug ? <>This dealer signs in at <strong>https://{portalAddress(v.portalSlug)}</strong> — a landing page with their logo and colours. Invite and reset emails will link there.</> : <>Leave empty to use the shared dealer portal address. {!slugTouched && v.displayName && <button type="button" className="underline" onClick={() => { setSlugTouched(true); setV((x) => ({ ...x, portalSlug: suggestSlug(x.displayName) })); }}>Use “{suggestSlug(v.displayName)}”</button>}</>}</p>
      </fieldset>
      <fieldset className="border border-line rounded-lg p-4">
        <legend className="px-2 text-[12px] font-medium uppercase tracking-wide text-steel-500">Commercial terms</legend>
        <div className="grid sm:grid-cols-2 gap-3">
          <div><label className={labelClass} htmlFor="df-method">Ordering</label>
            <select id="df-method" className={adminInput} value={v.purchaseMethod} onChange={(e) => field("purchaseMethod", e.target.value as DealerFormValues["purchaseMethod"])}><option value="request_order">Purchase request (no PO needed)</option><option value="po_required">Purchase order number required</option></select></div>
          <div><label className={labelClass} htmlFor="df-ship">Shipping</label>
            <select id="df-ship" className={adminInput} value={v.shippingPolicy} onChange={(e) => field("shippingPolicy", e.target.value as DealerFormValues["shippingPolicy"])}><option value="as_agreed">As agreed after the order</option><option value="free">Free shipping</option><option value="flat">Flat fee per order</option></select></div>
          {v.shippingPolicy === "flat" && <div><label className={labelClass} htmlFor="df-flat">Flat shipping per order (₹)</label><input id="df-flat" inputMode="numeric" maxLength={6} placeholder="e.g. 500" {...flag(shown, "df-flat")} className={`${inputClass} ${bad(shown, "df-flat")}`} value={v.flatShippingRupees} onChange={text("flatShippingRupees", accept.digits)} /><FieldError shown={shown} id="df-flat" /></div>}
          <div><label className={labelClass} htmlFor="df-terms">Payment terms</label><input id="df-terms" className={inputClass} placeholder="e.g. Net 30" maxLength={120} value={v.paymentTerms} onChange={text("paymentTerms")} /></div>
          <div><label className={labelClass} htmlFor="df-credit">Credit limit (₹, optional)</label><input id="df-credit" inputMode="numeric" maxLength={10} placeholder="e.g. 100000" {...flag(shown, "df-credit")} className={`${inputClass} ${bad(shown, "df-credit")}`} value={v.creditLimitRupees} onChange={text("creditLimitRupees", accept.digits)} /><FieldError shown={shown} id="df-credit" /></div>
        </div>
      </fieldset>
      <SupportContactFields shown={shown} v={v} defaults={support} editing={editingSupport} onEdit={editSupport} onUseDefault={resetSupport} text={text} submitLabel={submitLabel} />
      <p className="text-[12px] text-steel-500">Currency is INR (fixed). Saving a draft does <strong>not</strong> give the dealer any access.</p>
      {error && <p role="alert" className="text-[13px] text-sale">{error}</p>}
      {attempted && Object.keys(problems).length > 0 && (
        <button type="button" className="block text-left text-[13px] font-medium text-sale underline" onClick={() => jumpTo(Object.keys(problems)[0])}>
          Not saved — {Object.keys(problems).length === 1 ? "1 field needs" : `${Object.keys(problems).length} fields need`} attention. Show me
        </button>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={busy} className={btnPrimary}>{busy && <Spinner />} {submitLabel}</button>
        {saved && <span role="status" className="text-[13px] text-emerald-700">Saved</span>}
        {!saved && autoSaved && <span role="status" className="text-[13px] text-steel-500">Draft saved automatically</span>}
      </div>
    </form>
  );
}
