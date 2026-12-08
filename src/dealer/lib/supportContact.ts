import type { FooterCmsContent } from "../../components/Footer";
import { site } from "../../data/site";
import { useSiteChromeCms } from "../../hooks/useSiteChromeCms";

/** The general Delite contact, as the website footer shows it (admin → Header & footer, else site.ts).
 * A dealer with no support contact of their own gets this one. */
export function useDefaultSupportContact() {
  const footer = (useSiteChromeCms().bySectionKey.get("footer")?.content ?? {}) as FooterCmsContent;
  return {
    name: site.legalName,
    email: footer.contactEmail || site.email,
    phone: footer.contactPhone || site.phone,
    phoneAlt: footer.contactPhoneAlt || site.phoneAlt,
    address: site.locations[0].address,
  };
}
