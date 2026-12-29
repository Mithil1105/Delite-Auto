import { useEffect, useState, type FormEvent, type ReactNode } from "react";

const btn = "inline-flex items-center justify-center h-10 sm:h-9 px-3 rounded-md border border-line bg-white text-[13px] font-medium text-ink hover:bg-steel-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-steel-400";

/**
 * Previous / Next and "go to page", for any paged list. Pages are numbered from 1.
 * Shown above and below a list, so the next page is never a long scroll away. Draws nothing for a single page.
 */
export function Pager({ page, totalPages, onPage, summary, className = "" }: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  /** Left side, for example "422 products · page 1 of 9". */
  summary?: ReactNode;
  className?: string;
}) {
  const current = Math.min(Math.max(1, page), Math.max(1, totalPages));
  const [draft, setDraft] = useState(String(current));
  useEffect(() => setDraft(String(current)), [current]);
  if (totalPages <= 1) return null;

  const go = (event?: FormEvent) => {
    event?.preventDefault();
    const n = Math.round(Number(draft));
    if (!draft.trim() || !Number.isFinite(n)) return setDraft(String(current));
    const target = Math.min(Math.max(1, n), totalPages);
    setDraft(String(target));
    if (target !== current) onPage(target);
  };

  return (
    <nav aria-label="Pagination" className={`flex flex-wrap items-center justify-between gap-2 text-[13px] ${className}`}>
      <span className="text-steel-500">{summary ?? `Page ${current} of ${totalPages}`}</span>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={current <= 1} onClick={() => onPage(current - 1)}>Previous</button>
        <form className="flex items-center gap-1.5" onSubmit={go}>
          <label className="text-steel-500" htmlFor={undefined}>Page</label>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Go to page"
            value={draft}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
            onBlur={go}
            className="w-14 h-10 sm:h-9 px-2 text-center rounded-md border border-line bg-white text-[13px] focus:outline-none focus:border-ink"
          />
          <span className="text-steel-500">of {totalPages}</span>
        </form>
        <button type="button" className={btn} disabled={current >= totalPages} onClick={() => onPage(current + 1)}>Next</button>
      </div>
    </nav>
  );
}
