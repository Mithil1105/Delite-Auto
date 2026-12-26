import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, BadgeCheck } from "lucide-react";
import { useLang } from "../../i18n/LanguageContext";

const KEY = "delite:your-product";

const remembered = (): string | null => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/**
 * True when a dealer opened this product from My Products in the dealer portal (`?yours=1`).
 * The mark is taken out of the address at once and kept for this tab only, so a copied or shared link
 * never shows it to a shopper. It is a friendly mark, not a permission: nothing private depends on it.
 */
export function useYourProduct(slug: string): boolean {
  const [params, setParams] = useSearchParams();
  const [yours, setYours] = useState(remembered);
  const opened = params.has("yours");
  useEffect(() => {
    if (!opened) return;
    setYours(slug);
    try {
      sessionStorage.setItem(KEY, slug);
    } catch {
      /* it still shows until the page is reloaded */
    }
    setParams((now) => {
      const next = new URLSearchParams(now);
      next.delete("yours");
      return next;
    }, { replace: true });
  }, [opened, slug, setParams]);
  return opened || yours === slug;
}

export function YourProductBanner() {
  const { t } = useLang();
  return (
    <div role="status" className="mb-7 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-900">
      <BadgeCheck className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden />
      <p className="min-w-[180px] flex-1 text-[13.5px]"><strong className="block text-[15px]">{t("product.yoursTitle")}</strong>{t("product.yoursText")}</p>
      <a href="/dealer/my-products" className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 bg-white px-3 py-2 text-[13px] font-semibold text-emerald-800 hover:bg-emerald-100"><ArrowLeft className="h-4 w-4" aria-hidden /> {t("product.yoursBack")}</a>
    </div>
  );
}
