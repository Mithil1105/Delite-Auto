import { useEffect, useState } from "react";
import clsx from "clsx";
import { useAuth } from "../../../context/AuthContext";
import { getSectionDraft, publishPage, saveSectionDraft, type CmsSectionRow } from "../../services/cmsService";
import { useActivityLog } from "../../hooks/useActivityLog";
import { useAdminToast } from "../../components/AdminToastProvider";
import { AdminProductPicker } from "../../components/AdminProductPicker";
import { useMerchandisedProducts } from "../../../hooks/useMerchandisingCms";
import { fetchBestSellers, type BestSellers, type TrendingMode } from "../../../lib/trending/trending";

/**
 * Trending merchandising: the "Trending products" rail on the landing page and the Trending rail on
 * /store. The switch chooses between the hand-picked list below and Odoo's best sellers; like every
 * merchandising change it reaches the website on Publish. See Documentations MD/trending-products.md.
 */
export default function Trending() {
  const { user } = useAuth();
  const { logActivity } = useActivityLog();
  const { showToast } = useAdminToast();

  const [section, setSection] = useState<CmsSectionRow | null>(null);
  const [productIds, setProductIds] = useState<number[]>([]);
  const [mode, setMode] = useState<TrendingMode>("manual");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const auto = mode === "auto";

  useEffect(() => {
    getSectionDraft("merchandising", "trending").then((s) => {
      setSection(s);
      if (!s) return;
      setProductIds((s.content.productIds as number[] | undefined) ?? []);
      setMode(s.content.mode === "auto" ? "auto" : "manual");
    });
  }, []);

  const update = (ids: number[]) => {
    setProductIds(ids);
    setDirty(true);
  };

  const toggleMode = () => {
    setMode(auto ? "manual" : "auto");
    setDirty(true);
  };

  const saveDraft = async () => {
    if (!section || !user) return false;
    setSaving(true);
    const { error } = await saveSectionDraft(section.sectionId, { content: { productIds, mode } }, user.id);
    setSaving(false);
    if (error) {
      showToast("Couldn't save draft", "error");
      return false;
    }
    setDirty(false);
    logActivity("cms.draft_saved", "cms_section", section.sectionId, { sectionKey: "trending", mode, count: productIds.length });
    return true;
  };

  const onSaveDraft = async () => {
    if (await saveDraft()) showToast("Draft saved");
  };

  const onPublish = async () => {
    // publish what is on screen, not the last saved draft
    if (dirty && !(await saveDraft())) return;
    setPublishing(true);
    const { error } = await publishPage("merchandising");
    setPublishing(false);
    if (error) {
      showToast("Publish failed", "error");
      return;
    }
    showToast("Published");
    logActivity("cms.page_published", "cms_page", "merchandising", { via: "trending-editor" });
  };

  if (!section) return <div className="p-10 text-[13.5px] text-steel-500">Loading…</div>;

  return (
    <div className="p-6 lg:p-10 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <h2 className="font-display uppercase text-[13.5px]">Trending</h2>
        <div className="flex items-center gap-3">
          <span className="text-[11.5px] text-steel-500">{dirty ? "Unsaved changes" : "Saved"}</span>
          <button type="button" onClick={onSaveDraft} disabled={saving || !dirty} className="btn-outline disabled:opacity-50">
            {saving ? "Saving…" : "Save Draft"}
          </button>
          <button type="button" onClick={onPublish} disabled={publishing || saving} className="btn-dark disabled:opacity-50">
            {publishing ? "Publishing…" : "Publish"}
          </button>
        </div>
      </div>
      <p className="text-[12.5px] text-steel-500 mb-6">
        Shown under “Trending products” on the home page. Changes reach the website when you press Publish.
      </p>

      <div className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-line p-4">
        <div>
          <p id="trending-auto-label" className="text-[13.5px] font-medium">Automatic: show the best sellers from Odoo</p>
          <p className="mt-1 text-[12.5px] text-steel-500">
            {auto ? "On. The website follows Odoo sales by itself." : "Off. The website shows the products you pick below."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={auto}
          aria-labelledby="trending-auto-label"
          onClick={toggleMode}
          className={clsx("relative h-7 w-12 shrink-0 rounded-full transition-colors", auto ? "bg-ink" : "bg-steel-200")}
        >
          <span className={clsx("absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition-transform", auto && "translate-x-5")} />
        </button>
      </div>

      {auto && <BestSellerPreview />}

      {auto && (
        <p className="mb-3 text-[12.5px] text-steel-500">
          <strong className="font-medium text-ink">Backup list.</strong> Used only if best sellers cannot be loaded or nothing has sold.
        </p>
      )}
      <AdminProductPicker selectedIds={productIds} onChange={update} maxItems={16} />
    </div>
  );
}

/** What automatic mode would show right now. */
function BestSellerPreview() {
  const [result, setResult] = useState<BestSellers | null>(null);
  const [failed, setFailed] = useState(false);
  const { products } = useMerchandisedProducts(result?.ids);

  useEffect(() => {
    let live = true;
    fetchBestSellers().then(
      (value) => live && setResult(value),
      () => live && setFailed(true)
    );
    return () => {
      live = false;
    };
  }, []);

  const loading = !failed && (!result || (result.ids.length > 0 && !products?.length));

  return (
    <div className="mb-6 rounded-xl border border-line p-4" aria-live="polite">
      <h3 className="font-display uppercase text-[12px] text-steel-500 mb-2">
        Best sellers now{result && result.ids.length > 0 ? ` (units sold, last ${result.days} days)` : ""}
      </h3>
      {failed ? (
        <p className="text-[12.5px] text-red-700">
          Odoo best sellers could not be loaded, so the website is showing the backup list. This needs the
          “catalog-bestsellers” function deployed, and read access to Sales for the Odoo API user.
        </p>
      ) : loading ? (
        <p className="text-[12.5px] text-steel-500">Loading from Odoo…</p>
      ) : result?.ids.length === 0 ? (
        <p className="text-[12.5px] text-steel-500">No sales of website products found, so the website is showing the backup list.</p>
      ) : (
        <ol className="grid gap-1.5 text-[12.5px] sm:grid-cols-2">
          {products?.map((p, i) => (
            <li key={p.id} className="flex gap-2">
              <span className="w-5 shrink-0 text-right text-steel-500">{i + 1}.</span>
              <span className="line-clamp-1">{p.name}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
