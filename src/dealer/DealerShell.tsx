import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, ChevronDown, LogOut, Menu, ShoppingCart, X } from "lucide-react";
import { useDealerAuth } from "./DealerAuth";
import { SearchSuggest } from "../components/ui/SearchSuggest";
import { productPath } from "./lib/slug";
import { heldSearchIndex, loadSearchIndex } from "./lib/searchIndex";
import { searchProducts, smallPhoto } from "../lib/productSearch";
import { dealerApi, MILESTONE_LABELS, type Me, type MeEssential, type MeExtra } from "./lib/dealerApi";
import { NotificationBell } from "./NotificationBell";
import { brandingImageUrl } from "./lib/media";
import { DEALER_NAV } from "./lib/nav";
import { ApiError, dataChanged, isDealerPreview } from "./lib/transport";
import { useDealerOrderRealtime, useDealerPortalRealtime } from "./lib/realtime";
import { clearPrivateReads, readPrivate, writePrivate } from "../lib/sessionReadCache";
import { loadsFor, NEXT_LOADS } from "./lib/pageLoads";
import { ORDER_STATUS, btnOutline, btnPrimary, ErrorState, money, PageLoading, readAhead, Spinner, useWarm } from "./ui";
import { SplashLoader } from "../components/ui/Loader";
import { DealerToastProvider, useDealerToast, type OrderAlert } from "./components/DealerToastProvider";
import { CartButton } from "../components/cart/CartButton";
import { DealerCartProvider } from "./cart/DealerCartProvider";

/** Mounted once, always, inside the shell — pops a toast on any realtime order update regardless
 * of which page the dealer is currently on (spec: "a toast for new updates while the dealer is
 * active"). Pages that also need to refetch their own data subscribe separately (NotificationBell,
 * Orders.tsx) — multiple subscriptions to the same broadcast topic are fine and already the
 * existing pattern. */
export function OrderUpdateToast({ dealerId }: { dealerId: string }) {
  const { showToast } = useDealerToast();
  // The server can send a second, plain status signal right after an approval or rejection (Odoo
  // catching up). It must not replace the decision alert or cut its voice off.
  const decided = useRef(new Map<string, number>());
  const { reconnecting } = useDealerOrderRealtime(dealerId, () => {}, (p) => {
    const detail = p.orderNumber ?? undefined;
    const decide = (alert: OrderAlert) => {
      decided.current.set(p.orderId, Date.now());
      showToast(alert);
    };
    // `cause` is only set for an admin's own approve/reject decision.
    if (p.cause === "accepted") return decide({ kind: "accepted", title: "Order approved", detail });
    if (p.cause === "rejected") return decide({ kind: "rejected", title: "Order rejected", detail: [detail, p.reason ? `Reason: ${p.reason}` : null].filter(Boolean).join("\n") || undefined });
    if (p.cause === "payment_received") return showToast({ kind: "progress", title: "Payment received", detail });
    if (p.cause === "tracking_updated") {
      const stage = p.milestone ? MILESTONE_LABELS[p.milestone as keyof typeof MILESTONE_LABELS] : null;
      return showToast(stage ? { kind: "progress", title: stage, detail, spoken: stage.replace(/ \/ ready$/, "") } : { kind: "progress", title: "Tracking updated", detail });
    }
    if (Date.now() - (decided.current.get(p.orderId) ?? 0) < 60_000) return;
    // Confirmed directly in Odoo: the same news as an admin approving it here.
    if (p.status === "confirmed") return decide({ kind: "accepted", title: "Order approved", detail });
    if (p.status === "cancelled") return decide({ kind: "rejected", title: "Order cancelled", detail });
    const stage = ORDER_STATUS[p.status]?.label ?? p.status;
    showToast({ kind: "progress", title: stage, detail });
  });
  if (!reconnecting) return null;
  return <p role="status" className="fixed bottom-3 left-3 z-50 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-[12px] print:hidden">Live updates paused — reconnecting…</p>;
}

function searchHere(dealerId: string, q: string) {
  void loadSearchIndex(dealerId).catch(() => {});
  const list = heldSearchIndex(dealerId);
  if (!list) return null;
  const { items, total } = searchProducts(list, q, 6);
  return {
    total,
    items: items.map((p) => ({
      id: p.templateId,
      to: productPath(p),
      name: p.name,
      imageUrl: smallPhoto(p.imageUrl),
      detail: p.skus[0] ? `SKU ${p.skus[0]}` : p.category,
      price: p.fromPricePaise === null ? null : `${p.variantCount > 1 ? "From " : ""}${money(p.fromPricePaise)}`,
      priceNote: p.fromPricePaise === null ? null : p.taxBasis === "inclusive" ? "incl. tax" : "excl. tax",
    })),
  };
}

/** Until the list has arrived, or when it can't be loaded, the server searches. */
async function suggestProducts(dealerId: string, q: string) {
  await loadSearchIndex(dealerId).catch(() => {});
  const here = searchHere(dealerId, q);
  if (here) return here;
  const res = await dealerApi.catalog({ q, page: 1, pageSize: 6 });
  return {
    total: res.total,
    items: res.items.map((p) => {
      const basis = p.variants.find((v) => v.pricePaise !== null)?.taxBasis ?? null;
      return {
        id: p.templateId,
        to: productPath(p),
        name: p.name,
        imageUrl: p.imageUrl,
        detail: p.sku ? `SKU ${p.sku}` : p.categories[0] ?? null,
        price: p.fromPricePaise === null ? null : `${p.variants.length > 1 ? "From " : ""}${money(p.fromPricePaise)}`,
        priceNote: p.fromPricePaise === null ? null : basis === "inclusive" ? "incl. tax" : "excl. tax",
      };
    }),
  };
}

const SEARCH_LABELS = {
  input: "Search products or SKU",
  loading: "Searching",
  none: (q: string) => `No products found for "${q}"`,
  failed: "Search isn't working right now. Please try again.",
  seeAll: (n: number) => `See all ${n} products`,
};

interface MeContextValue {
  me: Me;
  /** True while the background `me.extra` fetch (stats/credit/offers/recentOrders/featured) is still in flight. */
  extraLoading: boolean;
  cartLines: number;
  setCartLines: (n: number) => void;
  reloadMe: () => void;
}

const MeContext = createContext<MeContextValue | null>(null);
export function useMe(): MeContextValue {
  const ctx = useContext(MeContext);
  if (!ctx) throw new Error("useMe must be used inside the dealer shell");
  return ctx;
}

function BlockingState({ title, body, signOutLabel = "Sign out" }: { title: string; body: string; signOutLabel?: string }) {
  const { signOut } = useDealerAuth();
  const preview = isDealerPreview(); // an admin's preview has no sign-in to end
  return (
    <div className="min-h-screen grid place-items-center bg-paper px-6" style={{ "--dealer-accent": "#10148F" } as CSSProperties}>
      <div role="alert" className="max-w-md text-center card-surface rounded-lg p-8">
        <h1 className="text-xl font-semibold mb-2">{title}</h1>
        <p className="text-[14px] text-steel-500 mb-5">{body}</p>
        {!preview && <button type="button" onClick={() => signOut()} className={btnPrimary}>{signOutLabel}</button>}
      </div>
    </div>
  );
}

/** The admin's "Preview as dealer" has no cart: its product cards just open the product. */
function CartScope({ preview, lines, onLines, children }: { preview: boolean; lines: number; onLines: (n: number) => void; children: ReactNode }) {
  return preview ? <>{children}</> : <DealerCartProvider initialLines={lines} onLineCount={onLines}>{children}</DealerCartProvider>;
}

/** The account as last shown in this tab. Kept through the clearing that follows a write; gone at sign-out. */
const HELD_ME = "portal-me";
interface HeldMe {
  userId: string;
  me: Me;
  cartLines: number;
}

function mergeMe(prev: Me | null, essential: MeEssential, numbers?: Partial<MeExtra>, featured?: Partial<MeExtra>): Me {
  return {
    dealer: essential.dealer,
    user: essential.user,
    branding: essential.branding,
    terms: essential.terms,
    support: essential.support,
    credit: (numbers ? numbers.credit : prev?.credit) ?? null,
    offers: (numbers ?? prev)?.offers ?? [],
    stats: { ...((numbers ?? prev)?.stats ?? { assignedProducts: 0, orderableProducts: 0, totalOrders: 0, openOrders: 0 }), cartLines: essential.cartLines },
    recentOrders: (numbers ?? prev)?.recentOrders ?? [],
    featured: (featured ?? prev)?.featured ?? [],
  };
}

export function DealerShell() {
  const { ready, signedIn, userId, signOut, email, mustChangePassword } = useDealerAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [extraLoading, setExtraLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [cartLines, setCartLines] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState("");
  const [tick, setTick] = useState(0);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [menu, setMenu] = useState(false);
  const [urlParams] = useSearchParams();
  const onCatalog = location.pathname === "/catalog";
  const urlQuery = urlParams.get("q") ?? "";
  // On "My catalogue" the top bar is the search: it follows the address (back button, Clear filters) and
  // searches as you type, keeping the chosen company and category.
  useEffect(() => { if (onCatalog) setSearch((current) => (current.trim() === urlQuery ? current : urlQuery)); }, [onCatalog, urlQuery]);
  useEffect(() => {
    if (!onCatalog || search.trim() === urlQuery) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(urlParams);
      if (search.trim()) next.set("q", search.trim()); else next.delete("q");
      next.delete("page");
      navigate(`/catalog?${next.toString()}`, { replace: true });
    }, 400);
    return () => clearTimeout(timer);
  }, [search, onCatalog, urlQuery, urlParams, navigate]);

  // Three answers, asked together: `me.essential` opens the shell, the dashboard's numbers and the featured products
  // fill in when they come. A problem with the last two must never block or break the portal. What the last visit in
  // this tab showed is on screen meanwhile. Whether this person may see anything is decided by the server each time.
  const turn = useRef(0);
  const end = useRef(signOut);
  end.current = signOut;
  const loadMe = useCallback(
    (quiet: boolean) => {
      const mine = ++turn.current;
      const current = () => mine === turn.current;
      const got: { essential?: MeEssential; numbers?: Partial<MeExtra>; featured?: Partial<MeExtra> } = {};
      const show = () => {
        if (current() && got.essential) setMe((prev) => mergeMe(prev, got.essential!, got.numbers, got.featured));
      };
      dealerApi.meExtra("numbers").then((n) => { got.numbers = n; show(); }, () => {}).then(() => current() && setExtraLoading(false));
      dealerApi.meExtra("featured").then((f) => { got.featured = f; show(); }, () => {});
      dealerApi.meEssential().then(
        (essential) => {
          if (!current()) return;
          got.essential = essential;
          show();
          setCartLines(essential.cartLines);
        },
        (err) => {
          if (!current()) return;
          const failure = err instanceof ApiError ? err : new ApiError("NETWORK", "Couldn't load your account.");
          if (failure.code === "UNAUTHENTICATED") {
            clearPrivateReads(HELD_ME);
            setSessionEnded(true);
            void end.current();
          } else if (!quiet || failure.code === "DEALER_INACTIVE" || failure.code === "FORBIDDEN") {
            clearPrivateReads(HELD_ME);
            setError(failure);
          }
        }
      );
    },
    []
  );
  // Before paint, so a refresh never flashes the loading screen when the account is already known.
  useLayoutEffect(() => {
    if (!ready || !signedIn) return;
    setError(null);
    const held = userId ? readPrivate<HeldMe>(HELD_ME) : undefined;
    const known = tick === 0 && held?.userId === userId ? held : undefined;
    if (known) {
      setMe(known.me);
      setCartLines(known.cartLines);
      setExtraLoading(false);
    } else {
      setExtraLoading(true);
      if (tick === 0) for (const load of loadsFor(location.pathname, location.search)) void readAhead(load).catch(() => {});
    }
    loadMe(!!known);
    return () => {
      turn.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the address matters only on the first load
  }, [ready, signedIn, userId, tick, loadMe]);
  useEffect(() => {
    if (me && userId && !extraLoading) writePrivate(HELD_ME, { userId, me, cartLines } satisfies HeldMe);
  }, [me, userId, extraLoading, cartLines]);

  useEffect(() => setDrawer(false), [location.pathname]);
  const reloadMe = useCallback(() => setTick((t) => t + 1), []);

  // Delite changed something this dealer can see: refetch in place, with no loader and no reload.
  const refreshLive = useCallback(() => {
    dataChanged();
    loadMe(true);
  }, [loadMe]);
  useDealerPortalRealtime(me?.dealer.id ?? null, refreshLive);
  // Ready before anyone types, after the screen's own data.
  const dealerId = me?.dealer.id;
  useEffect(() => {
    if (!dealerId || extraLoading) return;
    void loadSearchIndex(dealerId).catch(() => {});
  }, [dealerId, extraLoading]);
  useWarm(!!dealerId && !extraLoading, NEXT_LOADS);

  if (!ready) return <SplashLoader label="Checking your sign-in…" />;
  if (!signedIn) return <Navigate to={`/login?${sessionEnded ? "expired=1&" : ""}returnTo=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (mustChangePassword) return <Navigate to="/change-password" replace />;
  if (error?.code === "FORBIDDEN") return <BlockingState title="No dealer access" body={error.message || "This account isn't linked to a dealer. If you were invited, use the link from your invitation email or contact Delite."} />;
  if (error?.code === "DEALER_INACTIVE") return <BlockingState title="Account unavailable" body={error.message} />;
  if (error) return <div className="min-h-screen grid place-items-center p-6"><div className="max-w-md w-full"><ErrorState error={error} onRetry={reloadMe} /></div></div>;
  if (!me) return <SplashLoader label="Loading your account…" />;

  const preview = isDealerPreview();
  const accent = me.branding?.accentColor ?? "#10148F";
  // Where the Delite Auto logo shows is chosen by the admin for each dealer: side-menu bottom, top bar, or nowhere.
  const deliteMark = me.branding?.deliteMark ?? "footer";
  const logo = brandingImageUrl(me.branding?.logoPath);
  const style = { "--dealer-accent": accent } as CSSProperties;
  // A person's name where we have one, otherwise the business; never a bare number or address.
  const myName = me.user.name || me.dealer.displayName;
  const initials = myName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");

  const submitSearch = () => {
    const next = new URLSearchParams(onCatalog ? urlParams : undefined);
    if (search.trim()) next.set("q", search.trim()); else next.delete("q");
    next.delete("page");
    navigate(`/catalog?${next.toString()}`);
  };

  const searchProps = {
    value: search,
    onChange: setSearch,
    onSubmit: submitSearch,
    instant: (q: string) => searchHere(me.dealer.id, q),
    load: (q: string) => suggestProducts(me.dealer.id, q),
    onOpen: () => void loadSearchIndex(me.dealer.id).catch(() => {}),
    labels: SEARCH_LABELS,
    placeholder: "Search products or SKU",
    inputClassName: "w-full h-10 pl-9 pr-3 border border-line rounded-md text-[14px] bg-paper focus:bg-white focus:outline-none focus:border-ink",
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <nav aria-label="Dealer navigation" className="py-4">
        {DEALER_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => `flex items-center gap-3 px-5 py-3 lg:py-2.5 text-[14px] border-l-[3px] transition-colors ${isActive ? "bg-white font-semibold border-[var(--dealer-accent)]" : "border-transparent text-steel-700 hover:bg-white/70"}`}
          >
            <item.icon className="w-4 h-4" aria-hidden /> {item.label}
          </NavLink>
        ))}
      </nav>
      {deliteMark === "footer" && (
        <div data-testid="delite-branding" className="mt-auto border-t border-line px-5 py-4 print:hidden">
          <img src="/images/brand/delite-logo.png" alt="Delite Auto" className="h-8 w-auto" />
          <div className="mt-1.5 text-[11.5px] text-steel-500">Exclusive partner portal</div>
        </div>
      )}
      {/* No room for it in a phone's top bar, so there it sits at the bottom of the menu. */}
      {deliteMark === "header" && <div className="mt-auto border-t border-line px-5 py-4 sm:hidden"><img src="/images/brand/delite-logo.png" alt="Delite Auto" className="h-8 w-auto" /></div>}
    </div>
  );

  return (
    <MeContext.Provider value={{ me, extraLoading, cartLines, setCartLines, reloadMe }}>
    <DealerToastProvider soundEnabled={me.user.orderSoundsEnabled !== false}>
      {!preview && <OrderUpdateToast dealerId={me.dealer.id} />}
      <div className="min-h-screen bg-paper text-ink flex flex-col print:bg-white" style={style}>
        <CartScope preview={preview} lines={cartLines} onLines={setCartLines}>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
        <header className="bg-white border-b border-line sticky top-0 z-40 print:hidden">
          <div className="h-16 px-4 lg:px-6 flex items-center gap-2 sm:gap-4">
            <button type="button" className="lg:hidden shrink-0 p-2.5 -ml-2.5" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu className="w-5 h-5" /></button>
            <Link to="/" title="Go to the home page" className="flex min-h-10 items-center gap-2 sm:gap-3 min-w-0 rounded-md hover:opacity-80 transition-opacity">
              {logo ? <img src={logo} alt="" className="h-9 w-auto max-w-[120px] object-contain" /> : <span className="h-9 w-9 shrink-0 grid place-items-center rounded-md text-white font-display text-lg" style={{ background: accent }} aria-hidden>{me.dealer.displayName.charAt(0)}</span>}
              <span className="font-semibold truncate">{me.dealer.displayName}</span>
            </Link>
            <SearchSuggest {...searchProps} className="hidden md:block w-52 lg:w-72 shrink-0 ml-4" panelClassName="left-0 w-[420px]" />
            <div className="ml-auto flex shrink-0 items-center sm:gap-1">
              {deliteMark === "header" && <img data-testid="delite-header-branding" src="/images/brand/delite-logo.png" alt="Delite Auto" className="mr-2 h-7 w-auto max-sm:hidden" />}
              {preview ? (
                <>
                  <span className="relative p-2.5" aria-hidden><Bell className="w-5 h-5" /></span>
                  <span className="relative p-2.5" aria-hidden><ShoppingCart className="w-5 h-5" /></span>
                </>
              ) : (
                <>
                  <NotificationBell dealerId={me.dealer.id} />
                  <CartButton
                    label={(count) => `Cart, ${count} item${count === 1 ? "" : "s"}`}
                    className="relative p-2.5 rounded-md hover:bg-steel-50"
                    badgeClassName="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full text-[11px] leading-[18px] text-center text-white font-semibold"
                    badgeStyle={{ background: accent }}
                  />
                </>
              )}
              <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setMenu(false); }} onKeyDown={(e) => e.key === "Escape" && setMenu(false)}>
                <button type="button" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} className="ml-1 py-1 pl-1 pr-1.5 sm:pr-2.5 rounded-full border border-line bg-white hover:bg-steel-50 flex items-center gap-1 sm:gap-2 text-[13px] font-medium">
                  <span className="w-8 h-8 rounded-full grid place-items-center text-white text-[12px] font-semibold" style={{ background: accent }} aria-hidden>{initials}</span>
                  <span className="hidden sm:inline max-w-[160px] truncate">{myName}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-steel-500 transition-transform ${menu ? "rotate-180" : ""}`} aria-hidden />
                </button>
                {menu && (
                  <div role="menu" aria-label="Account" className="absolute right-0 mt-1 w-56 bg-white border border-line rounded-lg shadow-lift py-1 text-[13.5px] z-50">
                    <div className="px-3 py-2 border-b border-line"><div className="font-medium truncate">{myName}</div>{myName !== me.dealer.displayName && <div className="text-[12px] text-steel-500 truncate">{me.dealer.displayName}</div>}<div className="text-[12px] text-steel-500 truncate">{email}</div></div>
                    <Link role="menuitem" to="/account" className="block px-3 py-3 sm:py-2 hover:bg-steel-50" onClick={() => setMenu(false)}>Account &amp; team</Link>
                    <Link role="menuitem" to="/support" className="block px-3 py-3 sm:py-2 hover:bg-steel-50" onClick={() => setMenu(false)}>Support</Link>
                    {!preview && <button role="menuitem" type="button" onClick={() => signOut()} className="w-full text-left px-3 py-3 sm:py-2 hover:bg-steel-50 flex items-center gap-2"><LogOut className="w-4 h-4" aria-hidden /> Sign out</button>}
                  </div>
                )}
              </div>
            </div>
          </div>
          <SearchSuggest {...searchProps} className="md:hidden mx-4 mb-3" />
        </header>

        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} aria-hidden />
            <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-paper shadow-lift">
              <div className="h-16 px-5 flex items-center justify-between border-b border-line bg-white">
                <Link to="/" onClick={() => setDrawer(false)} className="font-semibold truncate">{me.dealer.displayName}</Link>
                <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="-mr-2.5 shrink-0 p-2.5"><X className="w-5 h-5" /></button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{sidebar}</div>
            </div>
          </div>
        )}

        <div className="flex-1 flex">
          <aside className="hidden lg:block w-60 shrink-0 bg-steel-50/60 border-r border-line print:hidden"><div className={preview ? "h-full" : "sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto"}>{sidebar}</div></aside>
          <main id="main" className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">
            <Suspense fallback={<PageLoading />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        </CartScope>
      </div>
    </DealerToastProvider>
    </MeContext.Provider>
  );
}

export function useSearchQuery(): string {
  const [params] = useSearchParams();
  return params.get("q") ?? "";
}

export function BusyButton({ busy, children, ...rest }: { busy: boolean; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} disabled={busy || rest.disabled} className={rest.className ?? btnOutline}>
      {busy && <Spinner />} {children}
    </button>
  );
}
