import { formChanged } from "../../../lib/formChanged";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Pager } from "../../../components/ui/Pager";
import { blockFor, pagesFor, usePaging } from "../../../components/ui/usePaging";
import { Link, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, MoreVertical, Plus, Search, ShieldAlert } from "lucide-react";
import { useAuth } from "../../../context/AuthContext";
import { ApiError } from "../../../dealer/lib/transport";
import { brandingImageUrl } from "../../../dealer/lib/media";
import { btnDanger, btnOutline, btnPrimary, EmptyState, ErrorState, formatDateTime, PageLoading, Spinner, staleList, useWarm, useApi } from "../../../dealer/ui";
import { useAdminPendingOrdersRealtime } from "../../../dealer/lib/realtime";
import { FloatingNotice } from "../../components/FloatingNotice";
import { adminDealers, type DealerListRow, type DealerStatus, type SortKey } from "./adminDealerApi";
import { adminInput, ADMIN_ACCENT_STYLE, DealerStatusBadge, Modal, useAdminBase } from "./dealerAdminUi";
import { phoneCards, tabletActions, phoneIcon } from "../../components/phone";

/** Rows asked for at once. */
const BLOCK_SIZE = 100;

type Confirm = { dealer: DealerListRow; to: DealerStatus } | { bulk: true } | null;

export default function DealersList() {
  const base = useAdminBase();
  const navigate = useNavigate();
  const { adminRole } = useAuth();
  const isOwner = adminRole === "owner";
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [awaitingOrder, setAwaitingOrder] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("created");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [managersOpen, setManagersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean; good?: boolean } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    setPage(1);
    setNotice(null); // a notice from an earlier action must not look like it belongs to these results
  }, [debounced, status, awaitingOrder, sortBy, sortDir]);

  const { block, rowsOnPage } = blockFor(page, undefined, BLOCK_SIZE);
  const load = (wanted: string) => () => adminDealers.list({ search: debounced || undefined, status: wanted || undefined, awaitingOrder: awaitingOrder || undefined, page: block, pageSize: BLOCK_SIZE, sortBy, sortDir });
  const { data, error, loading, reload, refresh } = useApi(load(status), [debounced, status, awaitingOrder, block, sortBy, sortDir]);
  useAdminPendingOrdersRealtime(true, refresh);
  useWarm(!!data, ["active", "invited", "draft", "suspended", "archived"].map(load));
  const security = useApi(() => adminDealers.securitySummary(), []);

  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const sort = (key: SortKey) => {
    if (sortBy === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(key);
      setSortDir(key === "created" || key === "updated" ? "desc" : "asc");
    }
  };

  const run = async (fn: () => Promise<unknown>, done: string, good = false) => {
    setBusy(true);
    try {
      await fn();
      setNotice({ text: done, good });
      setSelected(new Set());
      setConfirm(null);
      refresh();
    } catch (err) {
      setNotice({ text: err instanceof ApiError ? err.message : "Something went wrong", error: true });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  const totalPages = data ? pagesFor(data.total) : 1;
  const { go, listTop } = usePaging({ page, totalPages: data && !loading && !error ? totalPages : null, setPage });
  const Th = ({ k, children, className = "" }: { k: SortKey; children: string; className?: string }) => (
    <th data-phone className={`p-3 font-medium ${className}`} aria-sort={sortBy === k ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => sort(k)} className="inline-flex items-center gap-1 max-lg:min-h-10 uppercase tracking-wide hover:text-ink">
        {children}
        {sortBy === k && (sortDir === "asc" ? <ArrowUp className="w-3 h-3" aria-hidden /> : <ArrowDown className="w-3 h-3" aria-hidden />)}
      </button>
    </th>
  );

  return (
    <div className="p-4 sm:p-6 lg:p-10 max-w-7xl" style={ADMIN_ACCENT_STYLE}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="font-display uppercase text-[15px]">Dealers</h2>
          <p className="text-[12.5px] text-steel-500">Invitation-only partners with private catalogues and contract pricing.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isOwner && <button type="button" className={btnOutline} onClick={() => setManagersOpen(true)}>Dealer manager access</button>}
          <Link to={`${base}/dealers/new`} className={btnPrimary}><Plus className="w-4 h-4" aria-hidden /> Add dealer</Link>
        </div>
      </div>

      {security.data?.alert && (
        <div role="alert" className="mb-4 flex gap-3 rounded-lg border border-sale/40 bg-sale/5 p-4 text-[13.5px]">
          <ShieldAlert className="w-5 h-5 text-sale shrink-0" aria-hidden />
          <div><strong>Unusual access activity.</strong> In the last {security.data.sinceHours} hours: {security.data.denied} refused sign-in{security.data.denied === 1 ? "" : "s"} to the dealer portal{security.data.crossTenant ? ` and ${security.data.crossTenant} attempt${security.data.crossTenant === 1 ? "" : "s"} to open another dealer's data` : ""}. Details are in each dealer's Activity tab.</div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative max-sm:w-full">
          <Search className="w-4 h-4 absolute left-2.5 top-2.5 max-lg:top-3 text-steel-500" aria-hidden />
          <label htmlFor="dl-search" className="sr-only">Search dealers</label>
          <input id="dl-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, code or email" className={`${adminInput} pl-8 w-64 max-sm:w-full`} />
        </div>
        <label className="sr-only" htmlFor="dl-status">Status</label>
        <select id="dl-status" value={status} onChange={(e) => setStatus(e.target.value)} className={adminInput}>
          <option value="">All statuses</option>
          {["draft", "invited", "active", "suspended", "archived"].map((s) => <option key={s} value={s} className="capitalize">{s}</option>)}
        </select>
        <label className="flex items-center gap-2 max-lg:min-h-10 text-[13px] text-steel-700">
          <input type="checkbox" checked={awaitingOrder} onChange={(e) => setAwaitingOrder(e.target.checked)} /> Awaiting decision only
        </label>
        {selected.size > 0 && <button type="button" className={btnDanger} onClick={() => setConfirm({ bulk: true })}>Suspend {selected.size} selected</button>}
      </div>
      {notice && <FloatingNotice tone={notice.good ? "good" : "bad"} error={notice.error} onClose={() => setNotice(null)}>{notice.text}</FloatingNotice>}

      {loading && !data?.rows.length && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {!loading && data && data.rows.length === 0 && <EmptyState title={debounced || status ? "No dealers match" : "No dealers yet"} action={!debounced && !status ? <Link to={`${base}/dealers/new`} className={btnPrimary}>Add your first dealer</Link> : undefined}>{debounced || status ? "Try a different search or filter." : "Create a dealer, assign products and prices, then send an invite."}</EmptyState>}
      {!error && data && data.rows.length > 0 && (
        <div className={staleList(loading)} aria-busy={loading}>
          {listTop}
          <Pager className="mb-3" page={page} totalPages={totalPages} onPage={go} summary={`${data.total} dealers · page ${page} of ${totalPages}`} />
          <div className="relative bg-white border border-line rounded-lg overflow-x-auto">
            <table className={`w-full text-[13px] ${phoneCards} ${tabletActions} md:max-lg:[&_th:last-child]:!bg-white`}>
              <thead className="text-left text-[11.5px] text-steel-500 border-b border-line">
                <tr>
                  <th className="p-3 w-8"><span className="sr-only">Select</span></th>
                  <Th k="name">Dealer</Th><th className="p-3 font-medium uppercase tracking-wide">Sign-in email</th><Th k="status">Status</Th>
                  <th className="p-3 font-medium uppercase tracking-wide text-right">Products</th><th className="p-3 font-medium uppercase tracking-wide">Order alerts</th><th className="p-3 font-medium uppercase tracking-wide">Last login</th>
                  <th className="p-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rowsOnPage(data.rows).map((d) => {
                  const logo = brandingImageUrl(d.logoPath);
                  return (
                    <tr key={d.id} className="max-md:relative hover:bg-steel-50/50 cursor-pointer" onClick={() => navigate(`${base}/dealers/${d.id}/overview`)}>
                      <td className="p-3 max-md:absolute max-md:right-12 max-md:top-[13px]" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={selected.has(d.id)} onChange={() => toggle(d.id)} aria-label={`Select ${d.displayName}`} /></td>
                      <td data-title className="p-3 max-md:pr-20">
                        <div className="flex items-center gap-3 max-md:pr-20">
                          {logo ? <img src={logo} alt="" className="w-8 h-8 object-contain rounded" /> : <span className="w-8 h-8 rounded grid place-items-center text-white font-display text-sm shrink-0" style={{ background: d.accentColor ?? "#10148F" }} aria-hidden>{d.displayName.charAt(0)}</span>}
                          <div><div className="font-semibold">{d.displayName}</div><div className="text-[11.5px] text-steel-500 font-mono">{d.dealerCode}</div></div>
                        </div>
                      </td>
                      <td data-label="Sign-in email" className="p-3 md:max-lg:break-all text-steel-700">{d.ownerEmail}</td>
                      <td data-label="Status" className="p-3"><DealerStatusBadge status={d.status} /></td>
                      <td data-label="Products" className="p-3 text-right tabular-nums">{d.assignedCount}</td>
                      <td data-label="Order alerts" className="p-3">
                        {d.pendingOrder ? (
                          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-sale">
                            <span className="w-1.5 h-1.5 rounded-full bg-sale" aria-hidden /> New order — {d.pendingOrder.orderNumber} — Awaiting confirmation
                          </span>
                        ) : (
                          <span className="text-[12.5px] text-steel-500">No new orders</span>
                        )}
                      </td>
                      <td data-label="Last login" className="p-3 text-steel-700">{d.lastLoginAt ? formatDateTime(d.lastLoginAt) : "Never"}</td>
                      <td className="p-3 text-right max-md:absolute max-md:right-1 max-md:top-1.5 max-md:!py-0" onClick={(e) => e.stopPropagation()}><RowMenu dealer={d} base={base} onAction={(to) => setConfirm({ dealer: d, to })} onReactivate={() => void run(() => adminDealers.setStatus(d.id, "active"), `${d.displayName} is active again.`, true)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager className="mt-4" page={page} totalPages={totalPages} onPage={go} summary={`${data.total} dealers · page ${page} of ${totalPages}`} />
        </div>
      )}

      {confirm && (
        <Modal title={"bulk" in confirm ? "Suspend dealers?" : confirm.to === "archived" ? `Archive ${confirm.dealer.displayName}?` : `Suspend ${confirm.dealer.displayName}?`} onClose={() => setConfirm(null)}>
          <p className="text-[13.5px] mb-4">
            {"bulk" in confirm
              ? `${selected.size} dealer${selected.size === 1 ? "" : "s"} will lose purchasing access immediately and be signed out. Their order history is kept. You can reactivate them later.`
              : confirm.to === "archived"
                ? "Archiving closes the account and signs everyone out. Order history stays visible to admins. You can unarchive it from the dealer's Access tab."
                : "They lose purchasing access immediately and are signed out. Orders and prices are kept, and you can reactivate them."}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnOutline} onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className={btnDanger} disabled={busy} onClick={() => run("bulk" in confirm ? () => adminDealers.bulkSuspend([...selected]) : () => adminDealers.setStatus(confirm.dealer.id, confirm.to), "bulk" in confirm ? "Selected dealers suspended." : `${confirm.dealer.displayName} is now ${confirm.to}.`)}>{busy && <Spinner />} {"bulk" in confirm || confirm.to === "suspended" ? "Suspend" : "Archive"}</button>
          </div>
        </Modal>
      )}
      {managersOpen && <ManagersModal dealers={data?.rows ?? []} onClose={() => setManagersOpen(false)} />}
    </div>
  );
}

function RowMenu({ dealer, base, onAction, onReactivate }: { dealer: DealerListRow; base: string; onAction: (to: DealerStatus) => void; onReactivate: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Drawn over the page, not inside the table: the table scrolls sideways, so a menu in it would make it scroll down too.
  // Opens upwards when there is no room below.
  useLayoutEffect(() => {
    if (!open || !button.current || !menu.current) return;
    const b = button.current.getBoundingClientRect();
    const height = menu.current.offsetHeight;
    const fitsBelow = b.bottom + 4 + height <= window.innerHeight - 8;
    menu.current.style.top = `${fitsBelow ? b.bottom + 4 : Math.max(8, b.top - 4 - height)}px`;
    menu.current.style.right = `${document.documentElement.clientWidth - b.right}px`;
    menu.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const outside = (e: MouseEvent) => !button.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && close();
    document.addEventListener("mousedown", outside);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", outside);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Tab") return setOpen(false);
    if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };
  const canSuspend = dealer.status === "invited" || dealer.status === "active";
  const item = "block w-full text-left px-3 py-2 max-lg:py-3 text-[13px] hover:bg-steel-50 focus:outline-none focus-visible:bg-steel-50";
  return (
    <>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Actions for ${dealer.displayName}`} onClick={() => setOpen((o) => !o)} className={`p-1.5 rounded hover:bg-steel-100 ${phoneIcon} ${open ? "bg-steel-100" : ""}`}><MoreVertical className="w-4 h-4" /></button>
      {open && createPortal(
        <div ref={menu} role="menu" aria-label={`Actions for ${dealer.displayName}`} onKeyDown={onKeyDown} className="fixed w-44 bg-white border border-line rounded-lg shadow-lift py-1 z-50 text-left text-ink">
          <Link role="menuitem" to={`${base}/dealers/${dealer.id}/overview`} className={item}>Open</Link>
          <Link role="menuitem" to={`${base}/dealers/${dealer.id}/catalog`} className={item}>Catalogue &amp; pricing</Link>
          <Link role="menuitem" to={`${base}/dealers/${dealer.id}/orders`} className={item}>Orders</Link>
          {canSuspend && <button role="menuitem" type="button" className={`${item} text-sale`} onClick={() => { setOpen(false); onAction("suspended"); }}>Suspend</button>}
          {dealer.status === "suspended" && <button role="menuitem" type="button" className={item} onClick={() => { setOpen(false); onReactivate(); }}>Reactivate</button>}
          {dealer.status !== "archived" && <button role="menuitem" type="button" className={`${item} text-sale`} onClick={() => { setOpen(false); onAction("archived"); }}>Archive</button>}
        </div>,
        document.body
      )}
    </>
  );
}

function ManagersModal({ dealers, onClose }: { dealers: DealerListRow[]; onClose: () => void }) {
  const { data, error, loading, reload } = useApi(() => adminDealers.managers(), []);
  const all = useApi(() => adminDealers.list({ pageSize: 100 }), []);
  const [edit, setEdit] = useState<{ userId: string; allDealers: boolean; ids: Set<string>; pricing: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const choices = all.data?.rows ?? dealers;
  const current = data?.managers.find((m) => m.userId === edit?.userId);
  const changed = !!edit && formChanged([edit.allDealers, edit.allDealers ? null : edit.ids, edit.pricing], [current?.dealerIds === null, current?.dealerIds === null ? null : new Set(current?.dealerIds ?? []), current?.canManagePricing]);

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    setMsg(null);
    try {
      await adminDealers.setGrant(edit.userId, edit.allDealers ? null : [...edit.ids], edit.pricing);
      setEdit(null);
      reload();
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "Couldn't save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Dealer manager access" onClose={onClose} wide>
      <p className="text-[13px] text-steel-500 mb-4">A <strong>Dealer manager</strong> can run day-to-day dealer administration for the dealers you choose here. They can only change prices if you tick the pricing box. Give someone the role under <em>Settings → Team &amp; security → Admin users</em> first.</p>
      {loading && <PageLoading />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.managers.length === 0 && <p className="text-[13px] text-steel-500">No admin account has the Dealer manager role yet.</p>}
      {data && data.managers.length > 0 && (
        <ul className="divide-y divide-line border border-line rounded-lg">
          {data.managers.map((m) => (
            <li key={m.userId} className="p-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
              <div>
                <div className="font-medium">{m.name ?? m.userId.slice(0, 8)}</div>
                <div className="text-steel-500">{!m.hasGrant ? "No access yet" : m.dealerIds === null ? "All dealers" : `${m.dealerIds.length} dealer${m.dealerIds.length === 1 ? "" : "s"}`}{m.hasGrant ? ` · ${m.canManagePricing ? "can change prices" : "view & manage only, no pricing"}` : ""}</div>
              </div>
              <button type="button" className={btnOutline} onClick={() => setEdit({ userId: m.userId, allDealers: m.dealerIds === null, ids: new Set(m.dealerIds ?? []), pricing: m.canManagePricing })}>Edit access</button>
            </li>
          ))}
        </ul>
      )}
      {edit && (
        <div className="mt-5 border border-line rounded-lg p-4 space-y-3 bg-steel-50/50">
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={edit.allDealers} onChange={(e) => setEdit({ ...edit, allDealers: e.target.checked })} /> Every dealer</label>
          {!edit.allDealers && (
            <fieldset className="max-h-44 overflow-y-auto border border-line rounded bg-white p-2 space-y-1">
              <legend className="sr-only">Dealers this manager may administer</legend>
              {choices.map((d) => (
                <label key={d.id} className="flex items-center gap-2 max-lg:min-h-10 text-[13px]"><input type="checkbox" checked={edit.ids.has(d.id)} onChange={(e) => { const ids = new Set(edit.ids); if (e.target.checked) ids.add(d.id); else ids.delete(d.id); setEdit({ ...edit, ids }); }} /> {d.displayName} <span className="text-steel-500 font-mono text-[11.5px]">{d.dealerCode}</span></label>
              ))}
            </fieldset>
          )}
          <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={edit.pricing} onChange={(e) => setEdit({ ...edit, pricing: e.target.checked })} /> <span>Allow changing dealer prices and product assignments<br /><span className="text-steel-500 text-[12px]">Off by default — pricing is a separate permission.</span></span></label>
          {msg && <p role="alert" className="text-[13px] text-sale">{msg}</p>}
          <div className="flex justify-end gap-2"><button type="button" className={btnOutline} onClick={() => setEdit(null)}>Cancel</button><button type="button" className={btnPrimary} disabled={busy || !changed || (!edit.allDealers && edit.ids.size === 0)} onClick={save}>{busy && <Spinner />} Save access</button></div>
        </div>
      )}
    </Modal>
  );
}
