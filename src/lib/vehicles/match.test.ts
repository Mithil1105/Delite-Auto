import { describe, expect, it } from "vitest";
import { buildVehicleIndex, detectVehicles, listMakes, listModels, popularVehicles, resolveVehicle } from "./match";

// Titles copied from the live catalogue.
const models = (name: string) => detectVehicles(name).map((v) => `${v.type} ${v.make} ${v.model}`.trim()).sort();

describe("detectVehicles", () => {
  it("reads the many spellings in real titles", () => {
    expect(models("KIA SELTOS - 2019 LLM ( ALP )")).toEqual(["Car Kia Seltos"]);
    expect(models("GFX Premium Car Trunk Mat for Mahindra XUV-3XO (2024 Onwards)")).toEqual(["Car Mahindra XUV 3XO"]);
    expect(models("MAHINDRA 3XO 2024 LLM ( ALP )")).toEqual(["Car Mahindra XUV 3XO"]);
    expect(models("SCORPIO N - 2022 LLM ( ALP )")).toEqual(["Car Mahindra Scorpio-N"]);
    expect(models("MAHINDRA THAR ROXX - 2024 LLM ( ALP )")).toEqual(["Car Mahindra Thar Roxx"]);
    expect(models("I - 10 GRAND NIOS & AURA LLM ( ALP )")).toEqual(["Car Hyundai Aura", "Car Hyundai Grand i10 Nios"]);
    expect(models("Dolphin Car Seat Cover Hyundai I 20 (2020-2022) ORG 04")).toEqual(["Car Hyundai i20"]);
    expect(models("THE All new Maruti Vitata Brezza DELITE-FIED WITH LOVE ...")).toEqual(["Car Maruti Suzuki Brezza"]);
    expect(models("Go Far Carrier For Toyota Hycross ( M TEK )")).toEqual(["Car Toyota Innova Hycross"]);
    expect(models("ATHER 450X / 350X ACCESSORIES ( SET OF 2 )")).toEqual(["Bike Ather 450 series"]);
    expect(models("ATHER RITZA LLM MATS")).toEqual(["Bike Ather Rizta"]);
    expect(models("Pathak Footrest Stand Compatible for Ola S1x ( PATHAK )")).toEqual(["Bike Ola S1"]);
    expect(models("ACCESS SEAT COVER")).toEqual(["Bike Suzuki Access"]);
  });

  it("is not fooled by words that only look like vehicles", () => {
    // "Punch" here is a seat-cover design, not a Tata Punch
    expect(models("Dolphin Car Seat Cover Toyota Innova Hycross 2022 Onwards Punch 1/1/51/1/51")).toEqual(["Car Toyota Innova Hycross"]);
    expect(models("JAZZ HORN SET ( UNO MINDA )")).toEqual([]);
    expect(models("WURTH RAPID WINDSCREEN WASH 32 ml")).toEqual([]);
    expect(models("Waxpol Vinyl & Leather High Shine Polish 100ml")).toEqual([]);
    expect(models("Car Duster ( 4N )")).toEqual([]);
    expect(models("nationalstores Creta bicycle flexible cable Bicycle Lock")).toEqual([]);
    expect(models("XL Series 12.3\" 4GB + 32GB Android Multimedia Player ( MOCO )")).toEqual([]);
  });

  it("puts one product under every model it names", () => {
    const found = models("UNO Minda HB-H8-35 H8 12V 35W Halogen Bulb Fog Lamps for Swift, Dzire, Ritz, sx4, A-star, Ertiga, CIAZ, Eco sport, Fabia, Laura, Polo, Jetta, Duster");
    expect(found).toContain("Car Maruti Suzuki Swift");
    expect(found).toContain("Car Ford EcoSport");
    expect(found).toContain("Car Renault Duster");
    expect(found).toHaveLength(13);
  });

  it("falls back to the make when no model is named", () => {
    expect(models("ALP 3D Car Mats for Mahindra | Heavy Duty All Weather Floor Mats ( ALP )")).toEqual(["Car Mahindra"]);
    expect(models("Mercedes Benz Side Step Installation")).toEqual(["Car Mercedes-Benz"]);
    expect(detectVehicles("Honda genuine cover", ["bike"])).toEqual([{ type: "Bike", make: "Honda", model: "" }]);
    expect(detectVehicles("Honda genuine cover")).toEqual([{ type: "Car", make: "Honda", model: "" }]);
  });
});

describe("index and fallback", () => {
  const index = buildVehicleIndex([
    { id: 3, name: "CRETA 2024 LLM MATS ( ALP )" },
    { id: 1, name: "HYUNDAI I-20 LLM ( ALP )" },
    { id: 2, name: "Dolphin Car Seat Cover Hyundai Creta 2024 Onwards" },
    { id: 4, name: "Hyundai car perfume" },
    { id: 5, name: "ACTIVA SET OF 3" },
    { id: 6, name: "Premium seat cover", models: ["Model: Brezza 2024 / LXI"] }, // as Odoo sends it
    { id: 7, name: "Floor mat", models: ["Model: Hyundai Ioniq 5 2025 / Base"] },
  ]);

  it("only lists makes and models that have products", () => {
    expect(listMakes(index, "Car")).toEqual(["Hyundai", "Maruti Suzuki"]);
    expect(listMakes(index, "Bike")).toEqual(["Honda"]);
    expect(listModels(index, "Car", "Hyundai")).toEqual(["Creta", "i20", "Ioniq 5"]);
  });

  it("returns the model, else the make, else nothing", () => {
    expect(resolveVehicle(index, { type: "Car", make: "Hyundai", model: "Creta" })).toEqual({ level: "model", ids: [2, 3] });
    expect(resolveVehicle(index, { type: "Car", make: "Hyundai", model: "Venue" })).toEqual({ level: "make", ids: [1, 2, 3, 4, 7] });
    expect(resolveVehicle(index, { type: "Car", make: "Hyundai" })).toEqual({ level: "make", ids: [1, 2, 3, 4, 7] });
    expect(resolveVehicle(index, { type: "Car", make: "Kia", model: "Seltos" })).toEqual({ level: "none", ids: [1, 2, 3, 4, 6, 7] });
  });

  it("lists everything for Car or Bike when no brand is picked", () => {
    const tagged = buildVehicleIndex([
      { id: 1, name: "Car charger", types: ["car"] },
      { id: 2, name: "CRETA 2024 LLM MATS", types: ["car"] },
      { id: 3, name: "ACTIVA SEAT COVER", types: ["car"] }, // a scooter wrongly tagged CAR in Odoo
      { id: 4, name: "Phone holder", types: ["car", "bike"] },
      { id: 5, name: "Creta bicycle lock", types: ["car"] },
      { id: 6, name: "Rust remover" },
      { id: 7, name: "2-Wheeler Battery", types: ["car"] },
      { id: 8, name: "Car & Bike Shampoo", types: ["car"] },
    ]);
    // vehicle-specific first, then the general products
    expect(resolveVehicle(tagged, { type: "Car" })).toEqual({ level: "type", ids: [2, 1, 4, 8] });
    expect(resolveVehicle(tagged, { type: "Bike" })).toEqual({ level: "type", ids: [3, 4, 7, 8] });
  });

  it("offers the best-stocked models as quick picks", () => {
    expect(popularVehicles(index, 1, 1)).toEqual([
      { type: "Car", make: "Hyundai", model: "Creta" },
      { type: "Bike", make: "Honda", model: "Activa" },
    ]);
  });
});
