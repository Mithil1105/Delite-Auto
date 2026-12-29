import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { btnDanger, btnOutline, Spinner } from "../../dealer/ui";
import { deleteToBin, type BinKind } from "../services/recycleBin";

/**
 * Delete for one list. It goes straight to the recycle bin, where it can be restored, so it is not asked twice.
 * `reload` runs after it, with the number of rows that were on the page left to the caller.
 */
export function useBinDelete(kind: BinKind, reload: () => void) {
  const { adminRole } = useAuth();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = async (id: string, name: string) => {
    setDeleting(id);
    setDone(null);
    setProblem(null);
    try {
      await deleteToBin(kind, id);
      setDone(name);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't delete this. Please try again");
    } finally {
      setDeleting(null);
      reload();
    }
  };

  const allowed = adminRole === "owner" || adminRole === "admin";
  return {
    allowed,
    button: (id: string, name: string) =>
      allowed && (
        <button type="button" className={`${btnDanger} !h-9 !px-3`} disabled={deleting !== null} aria-label={`Delete ${name}`} onClick={(e) => { e.stopPropagation(); void remove(id, name); }}>
          {deleting === id ? <Spinner /> : <Trash2 className="h-4 w-4" aria-hidden />} Delete
        </button>
      ),
    notice: (done || problem) && (
      <div role={problem ? "alert" : "status"} className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-sale/30 bg-sale/5 px-4 py-3 text-[13px] text-sale">
        <span className="min-w-0 flex-1 basis-[220px]">{problem ?? `${done} deleted. It is in the Recycle bin.`}</span>
        {done && <Link to={`/admin/recycle-bin?section=${kind}`} className={btnOutline}>Open Recycle bin</Link>}
      </div>
    ),
  };
}
