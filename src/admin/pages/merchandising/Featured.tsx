import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext";
import { getSectionDraft, publishPage, saveSectionDraft, type CmsSectionRow } from "../../services/cmsService";
import { useActivityLog } from "../../hooks/useActivityLog";
import { useAdminToast } from "../../components/AdminToastProvider";
import { AdminProductPicker } from "../../components/AdminProductPicker";
import { PageLoader } from "../../../components/ui/Loader";
import { MinimumNotice, MIN_ITEMS, shortDraftLists, tooFew } from "./minimums";

/**
 * Featured Products merchandising. Maps to the "Popular" tab of the existing homepage
 * "Perfect Vehicle" rail (nearest real existing section — see the approved Phase 2 plan's scope
 * decisions). Stores only Odoo product ids; resolved live on the storefront via
 * `useMerchandisedProducts()`. Same section-key on the `merchandising` cms_page, same
 * cms_publish_page() RPC as every other CMS editor.
 */
export default function Featured() {
  const { user } = useAuth();
  const { logActivity } = useActivityLog();
  const { showToast } = useAdminToast();

  const [section, setSection] = useState<CmsSectionRow | null>(null);
  const [productIds, setProductIds] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    getSectionDraft("merchandising", "featured").then((s) => {
      setSection(s);
      if (s) setProductIds(((s.content.productIds as number[] | undefined) ?? []));
    });
  }, []);

  const update = (ids: number[]) => {
    setProductIds(ids);
    setDirty(true);
  };

  const onSaveDraft = async () => {
    if (!section || !user) return false;
    setSaving(true);
    const { error } = await saveSectionDraft(section.sectionId, { content: { productIds } }, user.id);
    setSaving(false);
    if (error) {
      showToast("Couldn't save draft", "error");
      return false;
    }
    setDirty(false);
    showToast("Draft saved");
    logActivity("cms.draft_saved", "cms_section", section.sectionId, { sectionKey: "featured", count: productIds.length });
    return true;
  };

  const onPublish = async () => {
    if (tooFew(productIds.length)) {
      showToast(`Add at least ${MIN_ITEMS} before publishing`, "error");
      return;
    }
    // Publishing copies the saved draft, so unsaved changes are saved first or they would be left out.
    if (dirty && !(await onSaveDraft())) return;
    setPublishing(true);
    const short = await shortDraftLists();
    if (short.length > 0) {
      setPublishing(false);
      showToast(`Not published: ${short.join(", ")} has fewer than ${MIN_ITEMS}`, "error");
      return;
    }
    const { error } = await publishPage("merchandising");
    setPublishing(false);
    if (error) {
      showToast("Publish failed", "error");
      return;
    }
    showToast("Published");
    logActivity("cms.page_published", "cms_page", "merchandising", { via: "featured-editor" });
  };

  if (!section) return <PageLoader />;

  return (
    <div className="p-4 sm:p-6 lg:p-10 max-w-4xl">
      <div className="flex items-center justify-between mb-2 max-lg:flex-wrap max-lg:gap-3">
        <h2 className="font-display uppercase text-[13.5px]">Featured Products</h2>
        <div className="flex items-center gap-3 max-lg:flex-wrap">
          <span className="text-[11.5px] text-steel-500">{dirty ? "Unsaved changes" : "Saved"}</span>
          <button type="button" onClick={onSaveDraft} disabled={saving || !dirty} className="btn-outline disabled:opacity-50">
            {saving ? "Saving…" : "Save Draft"}
          </button>
          <button type="button" onClick={onPublish} disabled={publishing || saving || tooFew(productIds.length)} className="btn-dark disabled:opacity-50">
            {publishing ? "Publishing…" : "Publish"}
          </button>
        </div>
      </div>
      <p className="text-[12.5px] text-steel-500 mb-6">
        Renders in the "Popular" tab of the homepage's Perfect Vehicle rail. Only real Odoo products can be selected; product data (name, price,
        image, stock) always comes live from Odoo, never copied here.
      </p>

      <MinimumNotice count={productIds.length} noun="products" />
      <AdminProductPicker selectedIds={productIds} onChange={update} maxItems={12} />
    </div>
  );
}
