import { useEffect, useMemo, useState } from "react";
import { Ban, Bike, Car, CircleHelp, Pencil } from "lucide-react";
import type { SelectOption } from "../../components/ui/SelectMenu";
import { VEHICLE_LABELS, type ProductOptions, type ProductVehicle } from "./productRequests";

/**
 * The logos in Odoo are up to several MB each. Once the website has shown one, a copy sits in Supabase storage,
 * which can send a tiny version. If there is no copy yet, the original is the fallback.
 */
export function logoSources(imageUrl: string): string[] {
  try {
    const u = new URL(imageUrl);
    const [model, id, field, version] = ["model", "id", "field", "v"].map((k) => u.searchParams.get(k));
    if (!model || !id || !field || !version) return [imageUrl];
    return [`${u.origin}/storage/v1/render/image/public/product-media/${model}/${id}/${field}/${version}?width=96&height=96&resize=contain`, imageUrl];
  } catch {
    return [imageUrl];
  }
}

/** Rows for the For, Brand and Product type dropdowns, with the logos Delite's own website shows. */
export function useProductSelectOptions(options: ProductOptions | null) {
  const [logos, setLogos] = useState<ReadonlyMap<number, string>>(new Map());
  useEffect(() => {
    let gone = false;
    // Logos are a nicety: without them each row shows its first letter.
    import("../../services/catalog/catalogService")
      .then((m) => m.catalogService.getCategories())
      .then((list) => !gone && setLogos(new Map(list.flatMap((c) => (c.odooId && c.imageUrl ? [[c.odooId, c.imageUrl] as const] : [])))))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);

  return useMemo(() => {
    const rows = (list: { id: number; name: string }[] = []): SelectOption[] => list.map((o) => ({ value: String(o.id), label: o.name, logos: logos.has(o.id) ? logoSources(logos.get(o.id)!) : [] }));
    const icons: Record<ProductVehicle, SelectOption["icon"]> = {
      car: <Car className="h-[18px] w-[18px]" />,
      bike: <Bike className="h-[18px] w-[18px]" />,
      both: <span className="flex"><Car className="h-3.5 w-3.5" /><Bike className="h-3.5 w-3.5" /></span>,
    };
    return {
      vehicles: (Object.keys(VEHICLE_LABELS) as ProductVehicle[]).map((v): SelectOption => ({ value: v, label: VEHICLE_LABELS[v], icon: icons[v] })),
      brands: [{ value: "", label: "No brand", icon: <Ban className="h-4 w-4" /> }, ...rows(options?.brands)] as SelectOption[],
      otherBrand: { value: "other", label: "Other brand", hint: "Not in the list? Type its name", icon: <Pencil className="h-4 w-4" />, always: true } as SelectOption,
      types: [{ value: "", label: "Not sure", icon: <CircleHelp className="h-4 w-4" /> }, ...rows(options?.types)] as SelectOption[],
    };
  }, [options, logos]);
}
