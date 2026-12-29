import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { cleanMobileInput, emailProblem, mobileProblem } from "../lib/loginInput";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, Headset, LockKeyhole, Mail, Smartphone, Tags } from "lucide-react";
import { useCaptcha } from "../../components/auth/useCaptcha";
import { site } from "../../data/site";
import { passwordProblem } from "../../lib/passwordPolicy";
import { useDealerAuth } from "../DealerAuth";
import { brandingImageUrl } from "../lib/media";
import { usePortalBrand } from "../lib/portalBrand";
import { onDealerDomain } from "../lib/portalHost";
import { btnPrimary, inputClass, labelClass, Spinner } from "../ui";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { SplashLoader } from "../../components/ui/Loader";
import { showFieldProblem } from "../../lib/fieldProblem";

const DEFAULT_ACCENT = { "--dealer-accent": "#10148F" } as CSSProperties;
/** Generic Delite imagery that is already public on the storefront (spec §5.1) — never private data. */
const HERO_IMAGE = "/images/hero/delitefied-suv-golden-hour-cropped.webp";

/** Only same-app absolute paths are honoured as a post-login destination (no open redirects). */
export function safeReturnTo(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes(":") || raw.includes("\\")) return "/dashboard";
  return raw;
}

/** Client-side brake on repeated failures (the server — Supabase Auth — has its own rate limits; this
 * stops casual guessing from the page itself and is cleared on success). 5 misses → 30 s, doubling to 5 min. */
const THROTTLE_KEY = "dealer-login-throttle";
function readThrottle(): { fails: number; until: number } {
  try {
    return JSON.parse(sessionStorage.getItem(THROTTLE_KEY) ?? "") as { fails: number; until: number };
  } catch {
    return { fails: 0, until: 0 };
  }
}
function writeThrottle(v: { fails: number; until: number } | null): void {
  try {
    if (v) sessionStorage.setItem(THROTTLE_KEY, JSON.stringify(v));
    else sessionStorage.removeItem(THROTTLE_KEY);
  } catch {
    /* storage unavailable — the server limits still apply */
  }
}

function PublicFrame({ children }: { children: ReactNode }) {
  const b = usePortalBrand();
  const brand = b.status === "ready" ? b.brand : null;
  const logo = brandingImageUrl(brand?.logoPath);
  const { signedIn } = useDealerAuth();
  // A dealer address that does not exist (or is not live) shows the same safe 404 as any unknown page.
  if (b.status === "missing") return <NotFoundBody />;
  if (b.status === "loading") return <SplashLoader />;
  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col" style={brand ? ({ "--dealer-accent": brand.accentColor } as CSSProperties) : DEFAULT_ACCENT}>
      <header className="bg-white border-b border-line">
        <div className="container-page h-16 flex items-center justify-between gap-3">
          {brand ? (
            <Link to="/" className="flex items-center gap-3 min-w-0">
              {logo ? <img src={logo} alt="" className="h-9 w-auto max-w-[140px] object-contain" /> : <span className="h-9 w-9 shrink-0 grid place-items-center rounded-md text-white font-display text-lg" style={{ background: brand.accentColor }} aria-hidden>{brand.displayName.charAt(0)}</span>}
              <span className="font-display uppercase text-[16px] tracking-tightish truncate">{brand.displayName}</span>
            </Link>
          ) : (
            <Link to="/" className="font-display uppercase text-[17px] tracking-tightish max-sm:py-2">
              Delite Auto <span className="text-steel-500 normal-case text-[13px] ml-1">Exclusive Partners</span>
            </Link>
          )}
          <nav aria-label="Main" className="shrink-0 flex items-center gap-5 text-[13.5px]">
            <Link to={{ pathname: "/", hash: "#benefits" }} className="hidden sm:inline text-steel-700 hover:text-ink">Benefits</Link>
            <Link to={{ pathname: "/", hash: "#faq" }} className="hidden sm:inline text-steel-700 hover:text-ink">FAQ</Link>
            <Link to="/support-public" className="hidden sm:inline text-steel-700 hover:text-ink">Contact</Link>
            <Link to={signedIn ? "/dashboard" : "/login"} className={btnPrimary}>{signedIn ? "My dashboard" : "Dealer Login"}</Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line bg-white">
        <div className="container-page py-6 text-[12.5px] text-steel-500 flex flex-wrap gap-x-6 gap-y-2 justify-between">
          <span>{brand ? `${brand.displayName} partner portal, powered by Delite Auto. ` : ""}Invitation-only dealer access. Need an account? Contact your Delite representative.</span>
          <span className="flex flex-wrap gap-x-4">
            <a href={`mailto:${site.email}`} className="hover:text-ink max-sm:py-2">{site.email}</a>
            <a href="https://www.deliteauto.com/terms" target="_blank" rel="noreferrer" className="hover:text-ink max-sm:py-2">Terms</a>
            <a href="https://www.deliteauto.com/policies/privacy" target="_blank" rel="noreferrer" className="hover:text-ink max-sm:py-2">Privacy</a>
          </span>
        </div>
      </footer>
    </div>
  );
}

const FAQ: { q: string; a: string }[] = [
  { q: "How do I get access?", a: "The portal is invitation-only. Your Delite representative sets up your account and sends you a single-use link by email or WhatsApp to choose your password. There is no public sign-up." },
  { q: "Why can't I see every Delite product?", a: "Your catalogue contains only the products Delite has opened up to your business, each at the price agreed with you. Anything not assigned to your account simply isn't visible." },
  { q: "Are the prices final?", a: "Yes. Your agreed price is applied automatically and re-checked every time you add to your cart and when you place an order. If a price changes while items are in your cart, you'll see the old and new price and confirm before ordering." },
  { q: "How do I pay?", a: "Placing an order sends Delite a purchase request at your agreed prices. Our team confirms it and arranges payment and delivery under the terms on your account — you are not charged online." },
  { q: "Can my team use the portal?", a: "Yes. Everyone on your account has the same access. To add or remove a person, contact Delite." },
  { q: "I forgot my password or my link expired.", a: "If you sign in with email, use “Forgot your password?” on the sign-in page. If you sign in with a mobile number, or your invitation link expired, ask your Delite contact to send you a new link." },
];

export function Landing() {
  const { signedIn } = useDealerAuth();
  const b = usePortalBrand();
  const brand = b.status === "ready" ? b.brand : null;
  const hero = brandingImageUrl(brand?.coverPath) ?? HERO_IMAGE;
  const cards = [
    { icon: LockKeyhole, title: "Private Catalogue", body: "See only the products Delite has opened up to your business — nothing else." },
    { icon: Tags, title: "Contract Pricing", body: "Your agreed prices, applied automatically on every order. No price lists to chase." },
    { icon: Headset, title: "Dedicated Support", body: "A named Delite team behind your account for orders, deliveries and queries." },
  ];
  return (
    <PublicFrame>
      <section className="relative text-white bg-charcoal-deep overflow-hidden">
        <img src={hero} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover opacity-45" />
        <div className="absolute inset-0 bg-gradient-to-r from-charcoal-deep via-charcoal-deep/85 to-transparent" aria-hidden />
        <div className="container-page relative py-14 sm:py-28 max-w-3xl">
          <p className="font-mono text-[11px] uppercase tracking-widish text-gold mb-4">{brand ? "Exclusive partner portal · powered by Delite Auto" : "Exclusive partner portal"}</p>
          <h1 className="font-display uppercase text-[34px] sm:text-[52px] leading-[1.05] tracking-tightish mb-5">{brand ? `Welcome, ${brand.displayName}` : "A better way to buy, built for our partners."}</h1>
          <p className="text-[16px] text-white/80 max-w-[52ch] mb-8">{brand ? (brand.welcomeText ?? brand.tagline ?? "Your private catalogue, your agreed prices, one seamless ordering experience.") : "Exclusive product access. Agreed pricing. One seamless ordering experience."}</p>
          <Link to={signedIn ? "/dashboard" : "/login"} className={`inline-flex items-center h-12 px-8 rounded-full font-semibold transition-colors ${brand ? "text-white hover:opacity-90" : "bg-gold text-ink hover:bg-gold-600"}`} style={brand ? { background: brand.accentColor } : undefined}>{signedIn ? "My dashboard" : "Dealer Login"}</Link>
        </div>
      </section>
      <section id="benefits" className="container-page py-14">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          {cards.map((c) => (
            <div key={c.title} className="card-surface rounded-lg p-6">
              <c.icon className="w-6 h-6 mb-3 text-brand-500" aria-hidden />
              <h2 className="font-semibold mb-1">{c.title}</h2>
              <p className="text-[13.5px] text-steel-500">{c.body}</p>
            </div>
          ))}
        </div>
        <p className="mt-10 text-center text-[13.5px] text-steel-500">Invitation-only dealer access — there is no public registration.</p>
      </section>
      <section id="faq" className="container-page pb-16 max-w-3xl" aria-labelledby="faq-title">
        <h2 id="faq-title" className="font-display uppercase text-[22px] mb-5">Frequently asked questions</h2>
        <div className="space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="card-surface rounded-lg group">
              <summary className="flex items-center justify-between gap-4 p-4 cursor-pointer list-none font-medium text-[14.5px] [&::-webkit-details-marker]:hidden">
                {f.q}
                <ChevronDown className="w-4 h-4 shrink-0 text-steel-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
              </summary>
              <p className="px-4 pb-4 text-[13.5px] text-steel-700">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </PublicFrame>
  );
}

export function PublicContact() {
  return (
    <PublicFrame>
      <div className="container-page py-10 sm:py-16 max-w-xl">
        <h1 className="text-2xl font-semibold mb-3">Contact Delite</h1>
        <p className="text-[14px] text-steel-500 mb-6">Interested in becoming an exclusive partner, or need help with your account? Reach our dealer team.</p>
        <p className="text-[14px]"><a className="inline-block underline max-sm:py-2" href={`mailto:${site.email}`}>{site.email}</a></p>
        <p className="text-[14px]"><a className="inline-block underline max-sm:py-2" href={`tel:${site.phone.replace(/\s/g, "")}`}>{site.phone}</a></p>
      </div>
    </PublicFrame>
  );
}

export function Login() {
  const b = usePortalBrand();
  const brandName = b.status === "ready" ? b.brand.displayName : null;
  const { ready, signedIn, signIn } = useDealerAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get("returnTo"));
  const expired = params.get("expired") === "1";
  const [method, setMethod] = useState<"mobile" | "email">("mobile");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [trap, setTrap] = useState(""); // honeypot: invisible to people, tempting to bots
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [throttle, setThrottle] = useState(readThrottle);
  const locked = throttle.until > now;

  useEffect(() => {
    if (!locked) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [locked]);

  const captcha = useCaptcha();

  if (ready && signedIn) return <Navigate to={returnTo} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    setError(null);
    // The box must hold what its choice says: a mobile number, or an email. Nothing is sent otherwise.
    const problem = method === "mobile" ? mobileProblem(mobile) : emailProblem(email);
    setFieldError(problem);
    if (problem) return;
    setBusy(true);
    const login = method === "mobile" ? mobile : email;
    const res = trap ? { error: "Invalid email or password" } : await signIn(login, password, captcha.token);
    captcha.reset();
    setBusy(false);
    if (res.error) {
      const fails = throttle.fails + 1;
      const next = { fails, until: fails >= 5 ? Date.now() + Math.min(300_000, 30_000 * 2 ** (fails - 5)) : 0 };
      writeThrottle(next);
      setThrottle(next);
      setNow(Date.now());
      setError(res.error);
    } else {
      writeThrottle(null);
      navigate(returnTo, { replace: true });
    }
  };

  return (
    <PublicFrame>
      <div className="container-page py-8 sm:py-14 max-w-md">
        <h1 className="text-2xl font-semibold mb-1">{brandName ? `Sign in to ${brandName}` : "Dealer sign in"}</h1>
        <p className="text-[13.5px] text-steel-500 mb-6">Use the credentials from your Delite invitation. There is no public sign-up.</p>
        {expired && <p role="status" className="mb-4 text-[13px] rounded-md border border-amber-300 bg-amber-50 px-3 py-2">Your session has ended. Please sign in again.</p>}
        <form onSubmit={submit} className="card-surface rounded-lg p-4 sm:p-6 space-y-4" noValidate>
          <fieldset>
            <legend className="mb-2 text-[14px] font-semibold">Sign in with</legend>
            <div className="grid grid-cols-2 gap-2 sm:gap-3">
              {([["mobile", "Mobile number", Smartphone], ["email", "Email", Mail]] as const).map(([key, text, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={method === key}
                  onClick={() => {
                    setMethod(key);
                    setError(null);
                    setFieldError(null);
                  }}
                  className={`flex h-11 items-center justify-center gap-2 rounded-md border text-[14px] font-semibold transition-colors ${method === key ? "border-[var(--dealer-accent)] bg-[var(--dealer-accent)] text-white" : "border-line bg-white text-ink hover:border-[var(--dealer-accent)]"}`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {text}
                </button>
              ))}
            </div>
          </fieldset>
          {method === "mobile" ? (
            <div>
              <label htmlFor="mobile" className={labelClass}>Mobile number</label>
              <input id="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" required maxLength={20} value={mobile} aria-invalid={!!fieldError} aria-describedby={fieldError ? "login-field-error" : undefined} onChange={(e) => { setMobile(cleanMobileInput(e.target.value)); setFieldError(null); }} className={inputClass} />
            </div>
          ) : (
            <div>
              <label htmlFor="email" className={labelClass}>Email</label>
              <input id="email" type="email" autoComplete="username" autoCapitalize="none" placeholder="you@business.com" required value={email} aria-invalid={!!fieldError} aria-describedby={fieldError ? "login-field-error" : undefined} onChange={(e) => { setEmail(e.target.value); setFieldError(null); }} className={inputClass} />
            </div>
          )}
          {fieldError && <p id="login-field-error" role="alert" className="-mt-2 text-[13px] text-sale">{fieldError}</p>}
          <div>
            <label htmlFor="password" className={labelClass}>Password</label>
            <PasswordInput id="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </div>
          <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor="website">Leave this field empty</label>
            <input id="website" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </div>
          {error && !locked && <p role="alert" className="text-[13px] text-sale">{error}</p>}
          {locked && <p role="alert" className="text-[13px] text-sale">Too many attempts. Please wait {Math.ceil((throttle.until - now) / 1000)} seconds.</p>}
          {captcha.widget}
          <button type="submit" disabled={busy || locked || !(method === "mobile" ? mobile : email) || !password || !captcha.ready} className={`${btnPrimary} w-full !h-11`}>
            {busy && <Spinner />} Sign in
          </button>
          {method === "email" ? (
            <p className="text-center text-[13px]"><Link to="/forgot-password" className="inline-block underline text-steel-700 max-sm:py-2">Forgot your password?</Link></p>
          ) : (
            <p className="text-center text-[13px] text-steel-500">Forgot your password? Ask Delite to send you a reset link on WhatsApp.</p>
          )}
        </form>
      </div>
    </PublicFrame>
  );
}

export function ForgotPassword() {
  const { requestReset } = useDealerAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const captcha = useCaptcha();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await requestReset(email, captcha.token);
    captcha.reset();
    setBusy(false);
    setSent(true);
  };
  return (
    <PublicFrame>
      <div className="container-page py-8 sm:py-14 max-w-md">
        <h1 className="text-2xl font-semibold mb-6">Reset your password</h1>
        {sent ? (
          <p role="status" className="card-surface rounded-lg p-6 text-[14px]">If an account exists for that email, a reset link is on its way. The link works once and expires soon.</p>
        ) : (
          <form onSubmit={submit} className="card-surface rounded-lg p-4 sm:p-6 space-y-4">
            <div>
              <label htmlFor="fp-email" className={labelClass}>Email</label>
              <input id="fp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </div>
            {captcha.widget}
            <button type="submit" disabled={busy || !email || !captcha.ready} className={`${btnPrimary} w-full`}>{busy && <Spinner />} Send reset link</button>
          </form>
        )}
        <p className="mt-4 text-[13px]"><Link to="/login" className="inline-block underline max-sm:py-2">Back to sign in</Link></p>
      </div>
    </PublicFrame>
  );
}

/** Landing page of the single-use invite / reset link: Supabase establishes a session from the link,
 * so a session present = a valid link; none after loading = invalid, expired or already used. */
export function SetPassword({ mode }: { mode: "invite" | "reset" | "change" }) {
  const { ready, signedIn, setPassword, signOut } = useDealerAuth();
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return <PublicFrame><div className="container-page py-14" /></PublicFrame>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = passwordProblem(pw);
    if (problem) return void showFieldProblem("np", problem);
    if (pw !== confirm) return void showFieldProblem("np2", "The two passwords don't match.");
    setBusy(true);
    const res = await setPassword(pw);
    setBusy(false);
    if (res.error) return setError(res.error);
    if (res.signedOut) return navigate("/login", { replace: true });
    if (mode === "reset") {
      await signOut();
      navigate("/login", { replace: true });
    } else navigate("/dashboard", { replace: true });
  };

  return (
    <PublicFrame>
      <div className="container-page py-8 sm:py-14 max-w-md">
        <h1 className="text-2xl font-semibold mb-1">{mode === "invite" ? "Welcome — set your password" : mode === "change" ? "Choose your own password" : "Choose a new password"}</h1>
        {mode === "change" && signedIn && <p className="text-[13.5px] text-steel-500 mt-1">You signed in with a temporary password. Choose your own now to continue.</p>}
        {!signedIn ? (
          <div role="alert" className="card-surface rounded-lg p-6 mt-6 text-[14px]">
            <p className="font-semibold mb-1">This link is invalid or has expired.</p>
            <p className="text-steel-500">Links work once. Ask your Delite contact to resend your invitation, or use <Link to="/forgot-password" className="underline">password reset</Link>.</p>
          </div>
        ) : (
          <form onSubmit={submit} className="card-surface rounded-lg p-6 mt-6 space-y-4">
            <div>
              <label htmlFor="np" className={labelClass}>New password</label>
              <PasswordInput id="np" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} className={inputClass} aria-describedby="np-help" />
              <p id="np-help" className="text-[12px] text-steel-500 mt-1">At least 10 characters, with a letter and a number.</p>
            </div>
            <div>
              <label htmlFor="np2" className={labelClass}>Confirm password</label>
              <PasswordInput id="np2" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
            </div>
            {error && <p role="alert" className="text-[13px] text-sale">{error}</p>}
            <button type="submit" disabled={busy || !pw || !confirm} className={`${btnPrimary} w-full`}>{busy && <Spinner />} Save password</button>
          </form>
        )}
      </div>
    </PublicFrame>
  );
}

function NotFoundBody() {
  return (
    <div className="min-h-screen grid place-items-center bg-paper text-ink px-6 text-center" style={DEFAULT_ACCENT}>
      <div>
        <h1 className="text-3xl font-semibold mb-2">Page not found</h1>
        <p className="text-[14px] text-steel-500 mb-6">That page doesn't exist, or you don't have access to it.</p>
        {/* Not a router link: on an unknown dealer name "/" is this same page. */}
        <a href={onDealerDomain() ? "/" : "/dealer"} className={btnPrimary}>Go to the portal</a>
      </div>
    </div>
  );
}

export function DealerNotFound() {
  return (
    <PublicFrame>
      <div className="container-page py-20 text-center">
        <h1 className="text-3xl font-semibold mb-2">Page not found</h1>
        <p className="text-[14px] text-steel-500 mb-6">That page doesn't exist, or you don't have access to it.</p>
        <Link to="/" className={btnPrimary}>Go to the portal</Link>
      </div>
    </PublicFrame>
  );
}
