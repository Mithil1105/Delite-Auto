/**
 * Which listed products belong to which vehicle. Odoo has no fitment data to speak of, so this reads
 * product names (and the Odoo "Model" attribute where somebody has filled it in).
 * Pure functions only; fetching lives in client.ts. See Documentations MD/vehicle-finder.md.
 */
import { VEHICLES, type VehicleType } from "./registry";

export type { VehicleType };

/** One product as the `catalog-vehicles` function returns it. */
export interface VehicleProduct {
  id: number;
  name: string;
  /** Odoo's CAR / BIKE tags. Often missing or wrong, so only used to break a tie. */
  types?: ("car" | "bike")[];
  /** Values of the Odoo "Model" attribute, e.g. "Brezza 2024 / LXI". */
  models?: string[];
}

export interface VehicleRef {
  type: VehicleType;
  make: string;
  /** "" when the product names a make but no particular model. */
  model: string;
}

export interface MakeEntry {
  /** Every product for this make, model-specific ones included. */
  ids: number[];
  models: Record<string, number[]>;
}

export type VehicleIndex = Record<VehicleType, Record<string, MakeEntry>> & {
  /** Everything for cars / for bikes: products naming one, then the general ones Odoo tags as such. */
  all: Record<VehicleType, number[]>;
};

export interface VehicleSelection {
  type: VehicleType;
  /** Left out when the shopper picked only Car or Bike. */
  make?: string;
  model?: string;
}

export interface VehicleMatch {
  /**
   * "model": made for that model. "make": nothing for the model, so the whole make.
   * "type": only Car or Bike was picked. "none": nothing for the make, so everything for the type.
   */
  level: "model" | "make" | "type" | "none";
  ids: number[];
}

const TYPES: VehicleType[] = ["Car", "Bike"];

export const normalizeName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Not something this shop fits: a bicycle lock is sold under the name "Creta". */
const IGNORE = /\bbicycle\b/;
const SAYS_CAR = /\bcars?\b/;
const SAYS_BIKE = /\b(?:bikes?|scooters?|two wheelers?|2 wheelers?)\b/;

export function detectVehicles(name: string, types: ("car" | "bike")[] = []): VehicleRef[] {
  const text = normalizeName(name);
  if (IGNORE.test(text)) return [];

  const models: VehicleRef[] = [];
  const makes: VehicleRef[] = [];
  for (const type of TYPES) {
    for (const [make, def] of Object.entries(VEHICLES[type])) {
      for (const [model, pattern] of def.models) if (pattern.test(text)) models.push({ type, make, model });
      if (def.name.test(text)) makes.push({ type, make, model: "" });
    }
  }
  // A named model decides the make, even when the title gets the make wrong ("Tata Innova").
  if (models.length > 0) return models;

  // "Honda" alone could be a car or a scooter: follow Odoo's tag if it has exactly one, else car.
  return makes.filter((m) => {
    const twin = makes.some((other) => other.make === m.make && other.type !== m.type);
    if (!twin) return true;
    return m.type === (types.length === 1 && types[0] === "bike" ? "Bike" : "Car");
  });
}

/** An Odoo "Model" value. A model the registry has never heard of is taken from the value itself. */
function detectFromLabel(raw: string, types: ("car" | "bike")[] = []): VehicleRef[] {
  const label = raw.replace(/^[^:]*:/, ""); // Odoo sends "Model: Brezza 2024 / LXI"
  return detectVehicles(label, types).map((ref) => {
    if (ref.model) return ref;
    const model = label
      .split("/")[0]
      .replace(/\b(?:19|20)\d{2}\b/g, " ")
      .replace(new RegExp(VEHICLES[ref.type][ref.make].name.source, "gi"), " ")
      .replace(/\b(?:suzuki|motocorp)\b/gi, " ")
      .replace(/[()\s-]+/g, " ")
      .trim();
    return { ...ref, model };
  });
}

export function buildVehicleIndex(products: VehicleProduct[]): VehicleIndex {
  const index: VehicleIndex = { Car: {}, Bike: {}, all: { Car: [], Bike: [] } };
  const general: Record<VehicleType, number[]> = { Car: [], Bike: [] };
  const add = (ids: number[], id: number) => {
    if (!ids.includes(id)) ids.push(id);
  };
  for (const product of [...products].sort((a, b) => a.id - b.id)) {
    const refs = [
      ...detectVehicles(product.name, product.types),
      ...(product.models ?? []).flatMap((label) => detectFromLabel(label, product.types)),
    ];
    for (const { type, make, model } of refs) {
      const entry = (index[type][make] ??= { ids: [], models: {} });
      add(entry.ids, product.id);
      add(index.all[type], product.id);
      if (model) add((entry.models[model] ??= []), product.id);
    }
    // No vehicle named (a charger, a phone holder): go by "car" / "bike" in the title, and only when
    // it says neither by Odoo's tags, which are often wrong.
    const text = normalizeName(product.name);
    if (refs.length === 0 && !IGNORE.test(text)) {
      const car = SAYS_CAR.test(text);
      const bike = SAYS_BIKE.test(text);
      if (car || (!bike && product.types?.includes("car"))) add(general.Car, product.id);
      if (bike || (!car && product.types?.includes("bike"))) add(general.Bike, product.id);
    }
  }
  for (const type of TYPES) index.all[type].push(...general[type]);
  return index;
}

const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });

export const listMakes = (index: VehicleIndex, type: VehicleType) => Object.keys(index[type]).sort(byName);

export const listModels = (index: VehicleIndex, type: VehicleType, make: string) =>
  Object.keys(index[type][make]?.models ?? {}).sort(byName);

/** The model's own products; failing that the make's; failing that everything for Car or Bike. */
export function resolveVehicle(index: VehicleIndex, { type, make, model }: VehicleSelection): VehicleMatch {
  const everything = index.all[type] ?? [];
  if (!make) return { level: "type", ids: everything };
  const entry = index[type]?.[make];
  const exact = model ? entry?.models[model] : undefined;
  if (exact?.length) return { level: "model", ids: exact };
  if (entry?.ids.length) return { level: "make", ids: entry.ids };
  return { level: "none", ids: everything };
}

/** Quick picks: the car models with the most products, plus the busiest bike. */
export function popularVehicles(index: VehicleIndex, cars = 5, bikes = 1): (VehicleSelection & { model: string })[] {
  const top = (type: VehicleType, count: number) =>
    Object.entries(index[type])
      .flatMap(([make, entry]) => Object.entries(entry.models).map(([model, ids]) => ({ type, make, model, n: ids.length })))
      .sort((a, b) => b.n - a.n || byName(a.model, b.model))
      .slice(0, count)
      .map(({ n: _n, ...pick }) => pick);
  return [...top("Car", cars), ...top("Bike", bikes)];
}
