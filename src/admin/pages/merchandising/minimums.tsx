import { AlertTriangle, Info } from "lucide-react";
import { getSectionDraft } from "../../services/cmsService";

/** Fewer than this leaves a homepage row half empty. */
export const MIN_ITEMS = 4;

/** Picking nothing is allowed: the website then fills the row by itself. */
export const tooFew = (count: number): boolean => count > 0 && count < MIN_ITEMS;

export function MinimumNotice({ count, noun }: { count: number; noun: "products" | "categories" }) {
  if (tooFew(count)) {
    const more = MIN_ITEMS - count;
    return (
      <div role="alert" className="mb-4 flex gap-2 border border-red-300 bg-red-50 text-red-700 p-3 text-[12.5px] font-semibold">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
        <span>Add {more} more. At least {MIN_ITEMS} {noun} are needed, or the homepage row looks broken. Publish is turned off until then.</span>
      </div>
    );
  }
  return (
    <p className="mb-4 flex gap-2 text-[12px] text-steel-500">
      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />
      <span>{count === 0 ? `Nothing picked: the website chooses ${noun} by itself. If you pick, choose at least ${MIN_ITEMS}.` : `Minimum ${MIN_ITEMS} ${noun}.`}</span>
    </p>
  );
}

const LISTS = [
  { key: "featured", label: "Featured" },
  { key: "trending", label: "Trending" },
  { key: "new-arrivals", label: "New arrivals" },
  { key: "categories", label: "Homepage categories" },
] as const;

/** Publish sends all four tabs together, so another tab's short draft has to block it too. */
export async function shortDraftLists(): Promise<string[]> {
  const short: string[] = [];
  for (const list of LISTS) {
    const section = await getSectionDraft("merchandising", list.key);
    const content = section?.content ?? {};
    const count =
      list.key === "categories"
        ? ((content.categorySelections as { visible?: boolean }[] | undefined) ?? []).filter((c) => c.visible !== false).length
        : ((content.productIds as number[] | undefined) ?? []).length;
    if (tooFew(count)) short.push(list.label);
  }
  return short;
}
