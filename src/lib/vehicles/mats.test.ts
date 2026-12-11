import { describe, expect, it } from "vitest";
import { isCarMat } from "./mats";

const check = (name: string) => isCarMat({ id: 1, name });

describe("isCarMat", () => {
  it.each([
    "CRETA 2024 LLM MATS ( ALP )",
    "GFX Life Long Car Floor Mats For KIA Seltos (2019-2023) ( GALIO )",
    "GFX Premium Car Trunk Mat for Mahindra Thar Roxx (2024 Onwards) ( GALIO )",
    "Tata Altroz Seat Cover & Floor Mats",
    "ALL NEW TATA WINGER FLOOR MATTS DELITE-FIED WITH GUCCI GRASS",
    "CAR MATS FOR TATA SIERRA... DELITE-FIED WITH LOVE",
  ])("takes %s", (name) => expect(check(name)).toBe(true));

  it.each([
    "CHETAK LLM MATS ",
    "HONDA ACTIVA LLM MATS ",
    "SUZUKI ACCESS LLM MATS ",
    "ATHER RITZA LLM MATS ",
    "Scooter Mat ( ALP )",
    "Car Neck Rest Pillow ( 4N MATS )",
    "CAR DESK MATT",
    "Car Information system with Android Auto and Apple Car Play Pricol 2-64",
  ])("leaves out %s", (name) => expect(check(name)).toBe(false));
});
