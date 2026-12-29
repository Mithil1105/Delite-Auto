import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import clsx from "clsx";

/**
 * A centred pop-up (a bottom sheet on phones): portalled to <body>, focus moves in and returns on close, Esc and the
 * backdrop close it, Tab stays inside, and the page behind does not scroll. Content scrolls inside the dialog.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  size = "lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** "full" nearly fills the screen and shows no scrollbar: its content is laid out to fit (phones still swipe). */
  size?: "md" | "lg" | "full";
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // something on top of this dialog, such as the photo viewer, used the key
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab") {
        const focusables = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!focusables || focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={clsx(
          "flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-lift sm:rounded-2xl",
          size === "full" ? "h-[92dvh] sm:h-[95dvh] sm:max-h-[95dvh] sm:max-w-[1440px]" : "sm:max-h-[85vh]",
          size === "full" ? "" : size === "lg" ? "sm:max-w-3xl" : "sm:max-w-xl"
        )}
      >
        <div className={clsx("flex items-center justify-between gap-4 border-b border-line px-5", size === "full" ? "py-2.5" : "py-4")}>
          <h2 className="text-lg heading">{title}</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="tap grid h-9 w-9 shrink-0 place-items-center rounded-full transition hover:bg-steel-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className={clsx("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4", size === "full" && "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden")}>{children}</div>
      </div>
    </div>,
    document.body
  );
}
