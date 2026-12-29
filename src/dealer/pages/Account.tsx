import { loadAccount, loadTeam } from "../lib/pageLoads";
import { formChanged } from "../../lib/formChanged";
import { useEffect, useState, type FormEvent, useRef } from "react";
import { dealerApi, type Address, type TeamUser } from "../lib/dealerApi";
import { ApiError } from "../lib/transport";
import { useMe } from "../DealerShell";
import { announceOrder, stopOrderAnnouncement, unlockOrderAnnouncement } from "../lib/orderAnnouncement";
import { btnOutline, btnPrimary, ErrorState, formatDateTime, inputClass, labelClass, PageLoading, Spinner, useApi } from "../ui";

export function Account() {
  const { me, reloadMe } = useMe();
  const { data, error, loading, reload } = useApi(loadAccount, []);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [addr, setAddr] = useState<Address>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [soundBusy, setSoundBusy] = useState(false);
  const [soundMsg, setSoundMsg] = useState<{ ok: boolean; text: string } | null>(null);
  /** The tick shows the click at once; this holds it until the saved preference has been re-read. */
  const [mutedChoice, setMutedChoice] = useState<boolean | null>(null);
  const savedMuted = me.user.orderSoundsEnabled === false;
  useEffect(() => setMutedChoice(null), [savedMuted]);
  const muted = mutedChoice ?? savedMuted;

  // Fill the form only when the saved details differ, so a background refresh never wipes typing.
  const seeded = useRef("");
  const [stored, setStored] = useState<unknown>(null);
  useEffect(() => {
    if (!data) return;
    const saved = JSON.stringify([data.dealer.contactName, data.dealer.contactPhone, data.dealer.shippingAddress]);
    if (saved !== seeded.current) {
      seeded.current = saved;
      setContactName(data.dealer.contactName ?? "");
      setContactPhone(data.dealer.contactPhone ?? "");
      setAddr(data.dealer.shippingAddress);
      setStored([data.dealer.contactName, data.dealer.contactPhone, data.dealer.shippingAddress]);
    }
  }, [data]);

  if (loading && !data) return <PageLoading />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return null;
  const d = data.dealer;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await dealerApi.updateAccount({ contactName: contactName.trim() || null, contactPhone: contactPhone.trim() || null, shippingAddress: addr });
      setStored([contactName, contactPhone, addr]);
      setMsg({ ok: true, text: "Saved" });
      reloadMe();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };
  const setMuted = async (next: boolean) => {
    const enabled = !next;
    setMutedChoice(next);
    setSoundBusy(true);
    setSoundMsg(null);
    if (enabled) unlockOrderAnnouncement();
    else stopOrderAnnouncement();
    try {
      await dealerApi.updateOrderSounds(enabled);
      setSoundMsg({ ok: true, text: enabled ? "Order sounds are on." : "Order sounds are muted. Pop-up alerts will still appear." });
      reloadMe();
    } catch (err) {
      setMutedChoice(null);
      setSoundMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't update sound preference" });
    } finally {
      setSoundBusy(false);
    }
  };
  const set = (k: keyof Address) => (e: React.ChangeEvent<HTMLInputElement>) => setAddr((a) => ({ ...a, [k]: e.target.value }));

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-semibold">Account</h1>
      <MyName />
      <section className="card-surface rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-[14px]">
        <div><div className={labelClass}>Business</div>{d.legalName}</div>
        <div><div className={labelClass}>Dealer code</div><span className="font-mono">{d.code}</span></div>
        <div><div className={labelClass}>Sign-in email</div><span className="[overflow-wrap:anywhere]">{d.contactEmail}</span></div>
        <div><div className={labelClass}>Ordering</div>{d.purchaseMethod === "po_required" ? "Purchase order required" : "Purchase request"}</div>
        <div><div className={labelClass}>Payment terms</div>{d.paymentTerms ?? "As agreed with Delite"}</div>
        <p className="sm:col-span-2 text-[12.5px] text-steel-500">Legal name and terms are managed by Delite — contact your representative to change them.</p>
      </section>

      <form onSubmit={save} className="card-surface rounded-lg p-5 space-y-4">
        <h2 className="font-semibold">Contact &amp; delivery details</h2>
        <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label htmlFor="cn" className={labelClass}>Contact name</label><input id="cn" value={contactName} onChange={(e) => setContactName(e.target.value)} className={inputClass} maxLength={120} /></div>
          <div><label htmlFor="cp" className={labelClass}>Phone</label><input id="cp" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className={inputClass} /></div>
          <div className="sm:col-span-2"><label htmlFor="a1" className={labelClass}>Delivery street address</label><input id="a1" value={addr.line1 ?? ""} onChange={set("line1")} className={inputClass} /></div>
          <div><label htmlFor="a2" className={labelClass}>Area / apartment</label><input id="a2" value={addr.line2 ?? ""} onChange={set("line2")} className={inputClass} /></div>
          <div><label htmlFor="ac" className={labelClass}>City</label><input id="ac" value={addr.city ?? ""} onChange={set("city")} className={inputClass} /></div>
          <div><label htmlFor="as" className={labelClass}>State</label><input id="as" value={addr.state ?? ""} onChange={set("state")} className={inputClass} /></div>
          <div><label htmlFor="ap" className={labelClass}>PIN code</label><input id="ap" value={addr.pincode ?? ""} onChange={set("pincode")} className={inputClass} maxLength={6} inputMode="numeric" /></div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !formChanged([contactName, contactPhone, addr], stored)} className={btnPrimary}>{busy && <Spinner />} Save changes</button>
          {msg && <span role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</span>}
        </div>
      </form>

      <section className="card-surface rounded-lg p-5" aria-labelledby="order-notification-title">
        <h2 id="order-notification-title" className="font-semibold">Order notifications</h2>
        <label className="mt-3 flex cursor-pointer items-start gap-3 text-[13.5px]">
          <input type="checkbox" className="mt-1 max-sm:mt-0 max-sm:h-5 max-sm:w-5 max-sm:shrink-0" checked={muted} disabled={soundBusy} onChange={(event) => void setMuted(event.target.checked)} />
          <span><strong>Mute order sounds</strong><span className="mt-0.5 block text-[12.5px] text-steel-500">Mutes the alert chime and spoken updates for confirmations, rejections, and delivery progress. On-screen alerts still appear.</span></span>
        </label>
        <button type="button" disabled={muted} onClick={() => announceOrder("accepted", "Order approved")} className={`${btnOutline} mt-3`}>Play test sound</button>
        {soundMsg && <p role={soundMsg.ok ? "status" : "alert"} className={`mt-3 text-[12.5px] ${soundMsg.ok ? "text-emerald-700" : "text-sale"}`}>{soundMsg.text}</p>}
      </section>

      <TeamPanel />

      <section className="card-surface rounded-lg p-5">
        <h2 className="font-semibold mb-2">Sign-in security</h2>
        <p className="text-[13.5px] text-steel-500">To change your password, sign out and use <strong>Forgot your password?</strong> on the sign-in page — you'll get a single-use link by email. If you sign in with a mobile number, ask Delite to send you a reset link on WhatsApp. Passwords need at least 10 characters with a letter and a number.</p>
      </section>
    </div>
  );
}

function MyName() {
  const { me, reloadMe } = useMe();
  const [name, setName] = useState(me.user.name ?? "");
  const [stored, setStored] = useState(me.user.name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await dealerApi.setMyName(name.trim());
      setStored(name);
      setMsg({ ok: true, text: "Saved" });
      reloadMe();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "Couldn't save" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="card-surface rounded-lg p-5">
      <label htmlFor="my-name" className={labelClass}>Your name</label>
      <div className="flex flex-wrap items-center gap-3">
        <input id="my-name" autoComplete="name" required minLength={2} maxLength={120} placeholder="e.g. Ravi Shah" value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} max-w-sm`} />
        <button type="submit" disabled={busy || name.trim().length < 2 || !formChanged(name, stored)} className={btnPrimary}>{busy && <Spinner />} Save name</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-[13px] ${msg.ok ? "text-emerald-700" : "text-sale"}`}>{msg.text}</span>}
      </div>
      <p className="mt-1.5 text-[12.5px] text-steel-500">Shown at the top of the portal, and to your Delite contact.</p>
    </form>
  );
}

function TeamPanel() {
  const { data, error, loading, reload } = useApi(loadTeam, []);

  if (loading && !data) return <PageLoading />;
  if (error || !data) return error ? <ErrorState error={error} onRetry={reload} /> : null;
  const label = (u: TeamUser) => (u.status === "disabled" ? "Access removed" : u.status === "invited" ? "Invited" : "Active");

  return (
    <section className="card-surface rounded-lg p-5 space-y-4" aria-labelledby="team-title">
      <div>
        <h2 id="team-title" className="font-semibold">Your team</h2>
        <p className="text-[12.5px] text-steel-500">Everyone here has the same access. To add or remove a person, contact Delite.</p>
      </div>
      <ul className="divide-y divide-line border border-line rounded-md">
        {data.users.map((u) => (
          <li key={u.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-[13.5px]">
            <div className="min-w-0">
              <div className="font-medium truncate">{u.name ?? u.email ?? u.phone}{u.isYou && <span className="text-steel-500 font-normal"> (you)</span>}</div>
              <div className="text-[12px] text-steel-500 break-words">{u.name ? `${u.email ?? u.phone} · ` : ""}{label(u)}{u.lastLoginAt ? ` · last sign-in ${formatDateTime(u.lastLoginAt)}` : ""}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
