import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import clsx from "clsx";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  /** Tried in order, so a small version can fall back to the original. Leave out for a plain text row. */
  logos?: string[];
  icon?: ReactNode;
  /** Stays in the list whatever is searched for, e.g. "Other brand". */
  always?: boolean;
}

const SEARCH_FROM = 10;
/** One row (44 px) and the space around the rows. */
const ROW = 44;
const AROUND = 16;

/** A logo on a white tile. Falls back to the first letter, so every row lines up. */
export function OptionLogo({ option, size = "h-8 w-8" }: { option: SelectOption; size?: string }) {
  const [failed, setFailed] = useState(0);
  const src = option.logos?.[failed];
  if (option.icon) return <span aria-hidden className={clsx(size, "grid shrink-0 place-items-center rounded-md bg-steel-100 text-steel-700")}>{option.icon}</span>;
  if (!option.logos) return null;
  return (
    <span aria-hidden className={clsx(size, "grid shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-white font-display text-[13px] text-steel-500")}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed((n) => n + 1)} className="h-full w-full object-contain p-0.5" /> : option.label.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * A designed dropdown: logos, a tick on the chosen row, and a search box once the list is long. The list is drawn on
 * top of the page, so a window or card never cuts it off, and it opens upwards when there is no room below.
 * Keyboard: arrows, Home, End, Enter, Esc, Tab.
 */
export function SelectMenu({ id, label, value, options, onChange, placeholder = "Choose…", className = "" }: { id: string; label: string; value: string; options: SelectOption[]; onChange: (value: string) => void; placeholder?: string; className?: string }) {
  const listId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<CSSProperties>({});

  const chosen = options.find((o) => o.value === value);
  const searchable = options.length >= SEARCH_FROM;
  const words = query.trim().toLowerCase();
  const shown = words ? options.filter((o) => o.always || o.label.toLowerCase().includes(words)) : options;
  const nothingFound = words !== "" && shown.every((o) => o.always);

  const show = () => {
    setQuery("");
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };
  const choose = (o: SelectOption | undefined) => {
    if (!o) return;
    onChange(o.value);
    // Clears a red "please choose" message, exactly as a normal dropdown would. See lib/fieldProblem.ts.
    button.current?.dispatchEvent(new Event("change"));
    close();
  };

  // A short list is shown whole; only a long one, with its search box, scrolls.
  const wanted = searchable ? 360 : options.length * ROW + AROUND;
  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      const r = button.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < (searchable ? 240 : wanted) && above > below;
      const width = Math.max(r.width, Math.min(240, window.innerWidth - 16));
      setPlace({
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        width,
        maxHeight: Math.min(wanted, up ? above : below),
        ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
        // Drawn outside the page's own box, so the dealer's colour has to be carried over.
        ["--dealer-accent" as string]: getComputedStyle(button.current!).getPropertyValue("--dealer-accent") || "#10148F",
      });
    };
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, wanted, searchable]);

  useEffect(() => {
    if (!open) return;
    focusTarget.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, listId]);

  const onKeyDown = (e: KeyboardEvent) => {
    const last = shown.length - 1;
    if (e.key === "ArrowDown") setActive((i) => Math.min(last, i + 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(0, i - 1));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter" || (e.key === " " && !searchable)) choose(shown[active]);
    else if (e.key === "Escape") {
      e.stopPropagation(); // closes the list, not the window it is in
      close();
    } else if (e.key === "Tab") {
      close(); // focus is back on the button, so Tab carries on from there
      return;
    } else return;
    e.preventDefault();
  };

  const activeId = shown.length > 0 ? `${listId}-${active}` : undefined;
  return (
    <div className={clsx("relative", className)}>
      <button
        ref={button}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${chosen?.label ?? placeholder}`}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            show();
          }
        }}
        className={clsx("flex h-10 w-full items-center gap-2.5 rounded-md border bg-white pl-2.5 pr-3 text-left text-[14px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dealer-accent)]/30", open ? "border-[var(--dealer-accent)] ring-2 ring-[var(--dealer-accent)]/20" : "border-line hover:border-steel-400")}
      >
        {chosen && <OptionLogo key={chosen.value} option={chosen} size="h-7 w-7" />}
        <span className={clsx("min-w-0 flex-1 truncate", !chosen && "pl-1 text-steel-500", chosen && !chosen.logos && !chosen.icon && "pl-1")}>{chosen?.label ?? placeholder}</span>
        <ChevronDown aria-hidden className={clsx("h-4 w-4 shrink-0 text-steel-500 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
      </button>

      {open &&
        createPortal(
          <div ref={panel} onKeyDown={onKeyDown} style={place} className="fixed z-[110] flex flex-col overflow-hidden rounded-xl border border-line bg-white text-ink shadow-lift">
            {searchable && (
              <div className="flex items-center gap-2 border-b border-line px-3">
                <Search className="h-4 w-4 shrink-0 text-steel-500" aria-hidden />
                <input
                  ref={(el) => { focusTarget.current = el; }}
                  value={query}
                  onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                  role="combobox"
                  aria-expanded
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  aria-label={`Search ${label.toLowerCase()}`}
                  placeholder="Search…"
                  className="h-11 w-full bg-transparent text-[14px] focus:outline-none"
                />
              </div>
            )}
            <div
              ref={(el) => { if (!searchable) focusTarget.current = el; }}
              id={listId}
              role="listbox"
              aria-label={label}
              tabIndex={-1}
              aria-activedescendant={activeId}
              className={clsx("min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 focus:outline-none", !searchable && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden")}
            >
              {nothingFound && <p className="px-2.5 py-2 text-[13px] text-steel-500">Nothing found for "{query.trim()}"</p>}
              {shown.map((o, i) => (
                <div
                  key={o.value}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={o.value === value}
                  onClick={() => choose(o)}
                  onPointerMove={() => setActive(i)}
                  className={clsx("flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 text-[14px]", i === active && "bg-steel-100", o.value === value && "font-semibold")}
                >
                  <OptionLogo option={o} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{o.label}</span>
                    {o.hint && <span className="block truncate text-[12px] font-normal text-steel-500">{o.hint}</span>}
                  </span>
                  {o.value === value && <Check className="h-4 w-4 shrink-0 text-[var(--dealer-accent)]" aria-hidden />}
                </div>
              ))}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
