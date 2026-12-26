import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import clsx from "clsx";

export interface Suggestion {
  id: string | number;
  to: string;
  name: string;
  imageUrl: string | null;
  /** SKU or category, shown small under the name. */
  detail?: string | null;
  price?: string | null;
  priceNote?: string | null;
}

export interface SuggestResult {
  items: Suggestion[];
  total: number;
}

interface Labels {
  input: string;
  loading: string;
  none: (query: string) => string;
  failed: string;
  seeAll: (total: number) => string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Enter, or "See all": opens the full results page. */
  onSubmit: () => void;
  /** Answers from a list already in the browser, or null while there is none; then `load` is used. */
  instant?: (query: string) => SuggestResult | null;
  load: (query: string) => Promise<SuggestResult>;
  /** The box was opened: a good moment to get that list ready. */
  onOpen?: () => void;
  onPick?: (item: Suggestion, query: string) => void;
  labels: Labels;
  placeholder: string;
  className?: string;
  inputClassName: string;
  panelClassName?: string;
  autoFocus?: boolean;
}

const WAIT_MS = 250;

/** Search box that lists matching products under it while you type. Used by the website and the dealer portal. */
export function SearchSuggest({ value, onChange, onSubmit, instant, load, onOpen, onPick, labels, placeholder, className, inputClassName, panelClassName = "left-0 right-0", autoFocus }: Props) {
  const id = useId();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loaded, setLoaded] = useState<(SuggestResult & { query: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const query = value.trim();
  const instantRef = useRef(instant);
  instantRef.current = instant;
  // `loaded` is a dependency because its arrival means the browser's list may be ready now.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => (open && query ? instantRef.current?.(query) ?? null : null), [open, query, loaded]);
  const found = now ? { ...now, query } : loaded;
  const answered = !!now;

  useEffect(() => {
    setFailed(false);
    if (!open || !query || answered) return;
    // A slower answer to an older word must never replace the newer one.
    let stale = false;
    const timer = setTimeout(() => {
      loadRef.current(query).then(
        (res) => { if (!stale) { setLoaded({ ...res, query }); setActive(-1); } },
        () => { if (!stale) setFailed(true); }
      );
    }, WAIT_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, open, answered]);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const show = open && !!query;
  const loading = found?.query !== query && !failed;
  const items = failed && !now ? [] : found?.items ?? [];

  const pick = (item: Suggestion) => {
    onPick?.(item, query);
    close();
  };
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const chosen = show && !loading ? items[active] : undefined;
    if (chosen) {
      pick(chosen);
      navigate(chosen.to);
      return;
    }
    close();
    onSubmit();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && show) {
      e.preventDefault();
      close();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && show && items.length) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      // -1 is the text box itself.
      setActive((a) => ((a + 1 + step + items.length + 1) % (items.length + 1)) - 1);
    }
  };

  return (
    <form role="search" onSubmit={submit} className={clsx("relative", className)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) close(); }}>
      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-steel-500 pointer-events-none" aria-hidden />
      <input
        type="search"
        role="combobox"
        aria-label={labels.input}
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setActive(-1); setOpen(true); }}
        onFocus={() => { onOpen?.(); setOpen(true); }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={inputClassName}
      />
      {show && (
        <div className={clsx("absolute top-full z-50 mt-2 overflow-hidden rounded-xl border border-line bg-white text-ink shadow-lift", panelClassName)}>
          {items.length > 0 && (
            <ul id={`${id}-list`} role="listbox" aria-label={labels.input} className={clsx("max-h-[70vh] overflow-y-auto p-1.5 transition-opacity", loading && "opacity-50")}>
              {items.map((item, i) => (
                <li key={item.id} id={`${id}-${i}`} role="option" aria-selected={i === active}>
                  <Link
                    to={item.to}
                    tabIndex={-1}
                    onClick={() => pick(item)}
                    onMouseEnter={() => setActive(i)}
                    className={clsx("flex items-center gap-3 rounded-lg px-2 py-1.5", i === active && "bg-steel-50")}
                  >
                    <Picture url={item.imageUrl} name={item.name} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[13.5px] font-medium leading-snug">{item.name}</span>
                      {item.detail && <span className="block truncate text-[12px] text-steel-500">{item.detail}</span>}
                    </span>
                    {item.price && (
                      <span className="shrink-0 text-right">
                        <span className="price block text-[13.5px] font-semibold">{item.price}</span>
                        {item.priceNote && <span className="block text-[11px] text-steel-500">{item.priceNote}</span>}
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {items.length === 0 && (
            <p role="status" className="px-4 py-4 text-[13.5px] text-steel-500">{failed ? labels.failed : loading ? labels.loading : labels.none(query)}</p>
          )}
          {!loading && !failed && found && found.total > items.length && (
            <button type="button" onClick={() => { close(); onSubmit(); }} className="w-full border-t border-line px-4 py-2.5 text-center text-[13px] font-semibold hover:bg-steel-50">
              {labels.seeAll(found.total)}
            </button>
          )}
        </div>
      )}
    </form>
  );
}

function Picture({ url, name }: { url: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed) return <img src={url} alt="" onError={() => setFailed(true)} className="h-11 w-11 shrink-0 rounded-md border border-line bg-white object-contain" />;
  return <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-line bg-steel-50 font-display text-steel-500">{name.trim().charAt(0).toUpperCase()}</span>;
}
