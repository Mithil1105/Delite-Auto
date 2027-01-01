import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, TriangleAlert } from "lucide-react";
import clsx from "clsx";
import { ServiceCard } from "../components/service/ServiceCard";
import { PageLoader } from "../components/ui/Loader";
import { usePageMeta } from "../hooks/usePageMeta";
import { useServices } from "../hooks/useServices";
import { useLang } from "../i18n/LanguageContext";

export default function Services() {
  const { t } = useLang();
  const { services, failed, retry } = useServices();
  const [chosen, setChosen] = useState<string | null>(null);
  usePageMeta({ title: `${t("services.title")} — Delite Auto Accessories`, description: t("services.intro") });

  const categories = [...new Set((services ?? []).flatMap((s) => (s.category ? [s.category] : [])))].sort();
  const category = chosen && categories.includes(chosen) ? chosen : null;
  const shown = (services ?? []).filter((s) => !category || s.category === category);

  return (
    <div className="bg-white">
      <div className="container-page py-6">
        <nav className="mb-4 flex items-center gap-1.5 text-[12.5px] text-steel-500">
          <Link to="/" className="hover:text-ink">{t("services.home")}</Link>
          <ChevronRight className="h-3 w-3" aria-hidden />
          <span className="text-ink">{t("services.title")}</span>
        </nav>
        <h1 className="heading text-2xl sm:text-[32px]">{t("services.title")}</h1>
        <p className="mb-6 mt-2 max-w-[70ch] text-[14px] text-steel-500">{t("services.intro")}</p>

        {failed ? (
          <div className="flex flex-col items-center py-20 text-center">
            <TriangleAlert className="mb-4 h-10 w-10 text-steel-300" aria-hidden />
            <p className="mb-5 text-[14px] text-steel-500">{t("services.failed")}</p>
            <button type="button" onClick={retry} className="btn-dark">{t("shop.retry")}</button>
          </div>
        ) : services === null ? (
          <PageLoader />
        ) : services.length === 0 ? (
          <div className="flex flex-col items-center py-20 text-center">
            <p className="mb-5 text-[14px] text-steel-500">{t("services.none")}</p>
            <Link to="/shop" className="btn-dark">{t("cart.continueShopping")}</Link>
          </div>
        ) : (
          <>
            {categories.length > 1 && (
              <div role="group" aria-label={t("services.title")} className="mb-6 flex flex-wrap gap-2">
                {[null, ...categories].map((c) => (
                  <button
                    key={c ?? ""}
                    type="button"
                    aria-pressed={category === c}
                    onClick={() => setChosen(c)}
                    className={clsx("h-10 rounded-full border px-4 text-[13px] font-semibold transition-colors", category === c ? "border-ink bg-ink text-white" : "border-line hover:border-ink")}
                  >
                    {c ?? t("services.all")}
                  </button>
                ))}
              </div>
            )}
            <ul className="mb-16 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
              {shown.map((s) => <li key={s.id} className="min-w-0"><ServiceCard service={s} /></li>)}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
