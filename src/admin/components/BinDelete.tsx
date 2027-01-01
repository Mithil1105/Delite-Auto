import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { btnDanger, btnOutline } from "../../dealer/ui";
import { deleteToBin, type BinKind } from "../services/recycleBin";
import { FloatingNotice } from "./FloatingNotice";

/** Rows taken off the screen at once, while the server is still being told. A row whose action failed comes back. */
export function useHiddenRows() {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  return {
    hide: (id: string) => setHidden((now) => new Set(now).add(id)),
    show: (id: string) => setHidden((now) => new Set([...now].filter((other) => other !== id))),
    keep: <T,>(rows: T[], idOf: (row: T) => string | null) => (hidden.size === 0 ? rows : rows.filter((row) => !hidden.has(idOf(row) ?? ""))),
  };
}

/**
 * Delete for one list. It goes straight to the recycle bin, where it can be restored, so it is not asked twice.
 * The row leaves at once (show the list through `keep`); `reload` runs after it and must not fade or empty the list.
 */
export function useBinDelete(kind: BinKind, reload: () => void, where = "It is in the Recycle bin") {
  const { adminRole } = useAuth();
  const { hide, show, keep } = useHiddenRows();
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async (id: string, name: string) => {
    hide(id);
    setProblem(null);
    try {
      await deleteToBin(kind, id);
      setDone(name);
    } catch (err) {
      show(id);
      setDone(null);
      setProblem(err instanceof Error ? err.message : "Couldn't delete this. Please try again");
    } finally {
      reload();
    }
  };

  const allowed = adminRole === "owner" || adminRole === "admin";
  return {
    allowed,
    keep,
    button: (id: string, name: string, size = "!h-9 !px-3") =>
      allowed && (
        <button type="button" className={`${btnDanger} ${size}`} aria-label={`Delete ${name}`} onClick={(e) => { e.stopPropagation(); void remove(id, name); }}>
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </button>
      ),
    notice: (done || problem) && (
      <FloatingNotice tone="bad" error={!!problem} onClose={() => { setDone(null); setProblem(null); }}
        action={!problem && <Link to={`/admin/recycle-bin?section=${kind}`} className={btnOutline}>Open Recycle bin</Link>}>
        {problem ?? `${done} deleted. ${where}`}
      </FloatingNotice>
    ),
  };
}
