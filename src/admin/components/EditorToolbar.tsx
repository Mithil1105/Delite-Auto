import { Undo2, Redo2 } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Shared toolbar row for the CMS editors — Undo/Redo + a Saved/Unsaved indicator, with `children`
 * for the editor-specific Save Draft/Publish buttons (Promotions publishes per-row, others publish
 * the whole page via `cms_publish_page()`, so that part stays editor-owned rather than forced into
 * one shape here).
 */
export function EditorToolbar({
  dirty,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  children,
}: {
  dirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 max-lg:gap-2 max-sm:[&>.btn-outline]:!px-4 max-sm:[&>.btn-dark]:!px-4">
      <span className={`text-[11.5px] text-steel-500 ${children ? "max-sm:w-full" : ""}`}>{dirty ? "Unsaved changes" : "Saved"}</span>
      <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" className="grid place-items-center w-7 h-7 max-lg:h-10 max-lg:w-10 rounded-full border border-line text-steel-600 hover:border-ink disabled:opacity-30">
        <Undo2 className="w-3.5 h-3.5" />
      </button>
      <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl/Cmd+Shift+Z)" aria-label="Redo" className="grid place-items-center w-7 h-7 max-lg:h-10 max-lg:w-10 rounded-full border border-line text-steel-600 hover:border-ink disabled:opacity-30">
        <Redo2 className="w-3.5 h-3.5" />
      </button>
      {children}
    </div>
  );
}
