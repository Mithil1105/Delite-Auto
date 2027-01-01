import { Link } from "react-router-dom";
import { ProductMedia } from "../product/ProductMedia";
import { mediaPublicUrl } from "../../services/cms/publishedCmsService";
import type { Service } from "../../services/services/serviceService";
import { formatINR } from "../../lib/format";
import { useLang } from "../../i18n/LanguageContext";

export function ServicePrice({ service, className = "" }: { service: Service; className?: string }) {
  const { t } = useLang();
  if (service.price === null) return <span className={`font-semibold text-steel-700 ${className}`}>{t("services.priceOnEnquiry")}</span>;
  return (
    <span className={`price font-bold text-ink ${className}`}>
      {service.priceFrom && <span className="mr-1.5 font-sans text-[13px] font-medium text-steel-500">{t("services.from")}</span>}{" "}
      {formatINR(service.price)}
    </span>
  );
}

/** Same look as a product card; it opens the service instead of adding to the cart. */
export function ServiceCard({ service }: { service: Service }) {
  const { t } = useLang();
  const to = `/service/${service.slug}`;
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-lift motion-reduce:hover:translate-y-0">
      <Link to={to} tabIndex={-1} aria-hidden="true">
        <ProductMedia src={service.images[0] && mediaPublicUrl(service.images[0])} alt="" icon="Wrench" className="aspect-square w-full" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4 sm:p-5">
        {service.category && <div className="font-mono text-[11px] uppercase tracking-widish text-steel-500">{service.category}</div>}
        <Link to={to} className="line-clamp-2 break-words text-[15px] font-semibold leading-snug transition-colors hover:text-brand-700">{service.name}</Link>
        <div className="mt-auto pt-1"><ServicePrice service={service} className="text-[15px]" /></div>
        <Link to={to} aria-label={`${t("services.enquire")}: ${service.name}`} className="btn-pill-dark mt-1 w-full justify-center !py-2.5">{t("services.enquire")}</Link>
      </div>
    </div>
  );
}
