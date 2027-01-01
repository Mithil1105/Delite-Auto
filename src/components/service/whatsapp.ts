import type { Service } from "../../services/services/serviceService";
import { formatINR } from "../../lib/format";

/** Used until the number set in Admin → Services is read, or if it can't be. */
export const DEFAULT_WHATSAPP = "+918511090909";

/** "+918511090909" -> "+91 85110 90909"; other countries stay as they are. */
export const formatWhatsApp = (number: string): string => number.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");

/** Opens WhatsApp with a message about this service already written; the customer presses Send. English, so the team can always read it. */
export function serviceWhatsAppUrl(number: string, service: Pick<Service, "name" | "price" | "priceFrom">, option: string, link: string): string {
  const message = [
    "Hello Delite Auto, I want to enquire about this service:",
    "",
    `Service: ${service.name}`,
    ...(option ? [`Option: ${option}`] : []),
    ...(service.price === null ? [] : [`Price: ${service.priceFrom ? "From " : ""}${formatINR(service.price)}`]),
    `Link: ${link}`,
    "",
    "Please share the details.",
  ].join("\n");
  return `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}
