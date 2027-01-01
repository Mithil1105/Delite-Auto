import { useEffect, useState } from "react";
import { useCmsRevision } from "../services/cms/publishSignal";
import { DEFAULT_WHATSAPP } from "../components/service/whatsapp";
import { getService, getServiceWhatsApp, listServices, type Service } from "../services/services/serviceService";

/** The services on the website: null while loading. */
export function useServices(): { services: Service[] | null; failed: boolean; retry: () => void } {
  const [services, setServices] = useState<Service[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const revision = useCmsRevision();
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    listServices().then((list) => !cancelled && setServices(list)).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [revision, again]);
  return { services, failed: failed && !services, retry: () => setAgain((n) => n + 1) };
}

/** The number "Enquire on WhatsApp" opens; an open page follows a change made in admin. */
export function useServiceWhatsApp(): string {
  const [number, setNumber] = useState(DEFAULT_WHATSAPP);
  const revision = useCmsRevision();
  useEffect(() => {
    let cancelled = false;
    getServiceWhatsApp().then((n) => !cancelled && setNumber(n)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [revision]);
  return number;
}

/** One service by its address. `undefined` while loading, null when there is none. */
export function useService(slug: string): { service: Service | null | undefined; services: Service[]; failed: boolean; retry: () => void } {
  const list = useServices();
  const listed = list.services?.find((s) => s.slug === slug);
  const [other, setOther] = useState<{ slug: string; service: Service | null } | null>(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);
  const missing = list.services !== null && !listed;
  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    setFailed(false);
    getService({ slug }).then((service) => !cancelled && setOther({ slug, service })).catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [slug, missing, again]);
  return {
    service: listed ?? (missing && other?.slug === slug ? other.service : undefined),
    services: list.services ?? [],
    failed: list.failed || (missing && failed),
    retry: () => (list.failed ? list.retry() : setAgain((n) => n + 1)),
  };
}
