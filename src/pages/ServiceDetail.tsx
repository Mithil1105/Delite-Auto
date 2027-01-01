import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronRight, MessageCircle, MessageSquareText, Share2, TriangleAlert } from "lucide-react";
import { EnquiryDialog } from "../components/service/EnquiryDialog";
import { serviceWhatsAppUrl } from "../components/service/whatsapp";
import { ServiceCard, ServicePrice } from "../components/service/ServiceCard";
import { ProductMedia } from "../components/product/ProductMedia";
import { ProductMediaGallery } from "../components/product/ProductMediaGallery";
import { TrustBadgesRow } from "../components/home/TrustBadgesRow";
import { PageLoader } from "../components/ui/Loader";
import { usePageMeta } from "../hooks/usePageMeta";
import { useService, useServiceWhatsApp } from "../hooks/useServices";
import { useLang } from "../i18n/LanguageContext";
import { showFieldProblem } from "../lib/fieldProblem";
import { mediaPublicUrl } from "../services/cms/publishedCmsService";
import type { Service } from "../services/services/serviceService";

/** A service, laid out like a product page, with an enquiry button in place of Add to Cart and Buy Now. */
export default function ServiceDetail() {
  const { slug = "" } = useParams();
  const { t } = useLang();
  const { service, services, failed, retry } = useService(slug);

  if (failed || service === null) {
    return (
      <div className="bg-white">
        <div className="container-page flex flex-col items-center py-24 text-center">
          {failed && <TriangleAlert className="mb-4 h-10 w-10 text-steel-300" aria-hidden />}
          <h1 className="mb-6 text-[17px] font-semibold">{t(failed ? "services.failed" : "services.notFound")}</h1>
          {failed ? <button type="button" onClick={retry} className="btn-dark">{t("shop.retry")}</button> : <Link to="/services" className="btn-dark">{t("services.seeAll")}</Link>}
        </div>
      </div>
    );
  }
  if (!service) return <div className="bg-white"><PageLoader /></div>;
  return <Detail key={service.id} service={service} others={services.filter((s) => s.id !== service.id)} />;
}

function Detail({ service, others }: { service: Service; others: Service[] }) {
  const { t } = useLang();
  const [option, setOption] = useState(service.options.length === 1 ? service.options[0] : "");
  const whatsApp = useServiceWhatsApp();
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const media = useMemo(
    () => service.images.map((path) => ({ id: path, type: "image" as const, src: mediaPublicUrl(path), alt: service.name })),
    [service.images, service.name],
  );
  usePageMeta({ title: `${service.name} — Delite Auto Accessories`, description: service.description.slice(0, 160) || service.name, image: media[0]?.src });

  const share = async () => {
    try {
      if (navigator.share) return void (await navigator.share({ title: service.name, url: window.location.href }));
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // The share window was closed, or copying is blocked: nothing to repair.
    }
  };
  const chosen = () => {
    if (service.options.length === 0 || option) return true;
    showFieldProblem("service-option", t("services.optionNeeded"));
    return false;
  };
  // Services of the same kind first.
  const more = [...others].sort((a, b) => Number(b.category === service.category) - Number(a.category === service.category)).slice(0, 4);

  return (
    <div className="bg-white">
      <div className="container-page py-6">
        <nav className="mb-4 flex flex-wrap items-center gap-1.5 text-[12.5px] text-steel-500">
          <Link to="/services" className="hover:text-ink">{t("services.title")}</Link>
          <ChevronRight className="h-3 w-3" aria-hidden />
          <span className="min-w-0 break-words text-ink">{service.name}</span>
        </nav>
        {!service.visible && <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] font-semibold text-amber-900">This service is hidden. Only you can see this page.</p>}

        <div className="mb-12 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="min-w-0 lg:sticky lg:top-[calc(var(--header-height,110px)+16px)] lg:self-start">
            <ProductMediaGallery
              media={media}
              productName={service.name}
              fallback={<ProductMedia alt={service.name} icon="Wrench" className="aspect-square w-full rounded-2xl border border-line" iconClassName="h-24 w-24" />}
            />
          </div>

          <div className="flex min-w-0 flex-col">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {service.category && <div className="mb-1.5 font-mono text-[11px] uppercase tracking-widish text-steel-500">{service.category}</div>}
                <h1 className="heading break-words text-2xl leading-tight sm:text-[28px]">{service.name}</h1>
              </div>
              <button type="button" onClick={share} aria-label={t("product.shareLabel")} className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line transition-colors hover:border-ink">
                <Share2 className="h-4 w-4 text-ink" aria-hidden />
                <span role="status" className={copied ? "absolute right-0 top-full mt-1.5 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] font-medium text-white" : "sr-only"}>{copied ? t("product.linkCopied") : ""}</span>
              </button>
            </div>
            <div className="mt-3"><ServicePrice service={service} className="text-xl" /></div>

            {service.options.length > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <label htmlFor="service-option" className="mb-2 block text-[13px] font-semibold">{service.optionsLabel || t("services.option")}</label>
                <select id="service-option" value={option} onChange={(e) => setOption(e.target.value)} className="h-11 w-full border border-line bg-white px-3 text-[13.5px] focus:border-brand-500 focus:outline-none sm:w-72">
                  {service.options.length > 1 && <option value="" disabled>{t("product.chooseOptionPlaceholder")}</option>}
                  {service.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
            )}

            <button type="button" disabled={!service.visible} onClick={() => chosen() && setAsking(true)} className="btn-pill-dark mt-6 w-full justify-center gap-2 !py-3.5 disabled:opacity-40">
              <MessageSquareText className="h-4 w-4" aria-hidden /> {t("services.enquire")}
            </button>
            {service.visible && (
              <a
                href={serviceWhatsAppUrl(whatsApp, service, option, `${window.location.origin}/service/${service.slug}`)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => !chosen() && e.preventDefault()}
                className="btn-pill mt-3 w-full justify-center gap-2 bg-emerald-700 !py-3.5 text-white hover:bg-emerald-800"
              >
                <MessageCircle className="h-4 w-4" aria-hidden /> {t("services.whatsapp")}
              </a>
            )}
            <p className="mt-2.5 text-center text-[13px] text-steel-500">{t("services.enquireHint")}</p>

            {(service.description || service.details.length > 0) && (
              <section className="mt-6 border-t border-line pt-5">
                <h2 className="mb-3 text-[20px] font-semibold text-brand-700">{t("services.about")}</h2>
                {service.description && <p className="whitespace-pre-line break-words text-[14.5px] leading-relaxed text-ink/75">{service.description}</p>}
                {service.details.length > 0 && (
                  <dl className="mt-4">
                    {service.details.map((d, i) => (
                      <div key={i} className="flex justify-between gap-4 border-b border-line/70 py-2 text-[13.5px]">
                        <dt className="min-w-0 break-words text-steel-500">{d.label}</dt>
                        <dd className="min-w-0 break-words text-right font-medium">{d.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </section>
            )}
          </div>
        </div>

        {more.length > 0 && (
          <section className="mb-16">
            <h2 className="heading mb-5 text-xl sm:text-2xl">{t("services.more")}</h2>
            <ul className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{more.map((s) => <li key={s.id} className="min-w-0"><ServiceCard service={s} /></li>)}</ul>
          </section>
        )}
        <div className="border-t border-line pt-10"><TrustBadgesRow /></div>
      </div>
      {asking && <EnquiryDialog service={service} option={option || undefined} onClose={() => setAsking(false)} />}
    </div>
  );
}
