import { useLayoutEffect, useRef } from "react";

/** Rows on one page of a dealer list. */
export const LIST_PAGE_SIZE = 10;

/**
 * Goes with <Pager>. `go` changes the page and brings the top of the list back into view; put `listTop` just above
 * the first pager. When a filter or a removal leaves fewer pages than the one showing, the last page opens instead.
 * `totalPages` is null until the answer for the page on screen is in. `replace` asks for no new step in the browser history.
 */
export function usePaging({ page, totalPages, setPage }: { page: number; totalPages: number | null; setPage: (page: number, replace?: boolean) => void }) {
  const top = useRef<HTMLDivElement>(null);
  const change = useRef(setPage);
  change.current = setPage;
  // Before paint, so the empty page past the end is never seen.
  useLayoutEffect(() => {
    if (totalPages !== null && page > totalPages) change.current(Math.max(1, totalPages), true);
  }, [page, totalPages]);
  const go = (next: number) => {
    setPage(next);
    // "nearest": moves only when the top is out of view. The margin keeps it clear of the fixed top bar.
    top.current?.scrollIntoView?.({ block: "nearest" });
  };
  return { go, listTop: <div ref={top} className="scroll-mt-20" aria-hidden /> };
}

/**
 * For a list the server sends in parts: ask for a whole block of rows (`page: block, pageSize: blockSize`) and show
 * one page of it, so the next page opens at once. The server is asked again only when `block` changes.
 * `blockSize` must be a multiple of `pageSize` and no more than the server's own limit.
 */
export function blockFor(page: number, pageSize = LIST_PAGE_SIZE, blockSize = 100) {
  const pagesInBlock = blockSize / pageSize;
  const start = ((page - 1) % pagesInBlock) * pageSize;
  return {
    block: Math.ceil(page / pagesInBlock),
    /** While another block loads, the old one may be shorter: then its last page stays on screen. */
    rowsOnPage: <T,>(rows: T[]): T[] => {
      const from = Math.min(start, Math.max(0, pagesFor(rows.length, pageSize) - 1) * pageSize);
      return rows.slice(from, from + pageSize);
    },
  };
}

/** For a list that arrives whole: the rows of one page. */
export const pageOf = <T,>(rows: T[], page: number): T[] => rows.slice((page - 1) * LIST_PAGE_SIZE, page * LIST_PAGE_SIZE);
export const pagesFor = (total: number, pageSize = LIST_PAGE_SIZE): number => Math.max(1, Math.ceil(total / pageSize));
