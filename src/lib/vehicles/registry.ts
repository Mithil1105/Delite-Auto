/**
 * The vehicles the matcher can recognise in a product name. This is NOT the list shoppers see: the
 * dropdowns only show makes and models that at least one listed product matches (see match.ts).
 * See Documentations MD/vehicle-finder.md.
 *
 * Patterns run on the normalised name (lower case, every punctuation run turned into one space), so
 * "XUV-3XO", "Xuv 3XO" and "XUV 3XO" all read "xuv 3xo". Each pattern is wrapped in word boundaries.
 *
 * Model names that are also ordinary words ("City", "Shine", "Jazz", "Punch") must have the make
 * beside them: "Punch" is also a Dolphin seat-cover design and "Jazz" is a horn set.
 */

export type VehicleType = "Car" | "Bike";

export interface MakeDef {
  /** Matches a product that names only the make, e.g. "3D Car Mats for Mahindra". */
  name: RegExp;
  models: [string, RegExp][];
}

const word = (pattern: string) => new RegExp(`\\b(?:${pattern})\\b`);

const make = (name: string, models: Record<string, string>): MakeDef => ({
  name: word(name),
  models: Object.entries(models).map(([model, pattern]) => [model, word(pattern)]),
});

export const VEHICLES: Record<VehicleType, Record<string, MakeDef>> = {
  Car: {
    "Maruti Suzuki": make("maruti", {
      "800": "maruti 800",
      "A-Star": "(?:maruti|sx4|ritz) a star",
      Alto: "alto",
      Baleno: "baleno",
      Brezza: "brezza",
      Celerio: "celerio",
      Ciaz: "ciaz",
      Dzire: "dzire|swift desire",
      Eeco: "eeco",
      Ertiga: "ertiga",
      Fronx: "fronx",
      "Grand Vitara": "grand vitara",
      Ignis: "ignis",
      Invicto: "invicto",
      Jimny: "jimny",
      Omni: "maruti omni",
      Ritz: "ritz",
      "S-Presso": "s ?presso",
      Swift: "swift(?! desire)",
      SX4: "sx ?4",
      Victoris: "victoris",
      "Wagon R": "wagon ?r",
      XL6: "xl ?6",
    }),
    Hyundai: make("hyundai", {
      Alcazar: "alcazar",
      Aura: "hyundai(?: \\w+){0,4} aura|nios aura",
      Creta: "creta",
      Eon: "hyundai eon",
      Exter: "exter",
      "Grand i10 Nios": "i ?10|nios",
      i20: "i ?20",
      Santro: "santro",
      Tucson: "tucson",
      Venue: "venue",
      Verna: "verna",
      Xcent: "xcent",
    }),
    Tata: make("tata", {
      Altroz: "altroz",
      Curvv: "curvv?",
      Harrier: "harrier",
      Nano: "tata nano",
      Nexon: "nexon",
      Punch: "tata (?:ev )?punch",
      Safari: "tata safari",
      Sierra: "sierra",
      Tiago: "tiago",
      Tigor: "tigor",
      Winger: "tata winger",
    }),
    Mahindra: make("mahindra|mahendra", {
      "BE 6": "(?:mahindra|mahendra) be ?6e?",
      Bolero: "bolero",
      Marazzo: "marazzo",
      Scorpio: "scorpio(?! n)",
      "Scorpio-N": "scorpio ?n",
      Thar: "thar(?! roxx)",
      "Thar Roxx": "thar roxx",
      "XEV 9e": "xev ?9e",
      "XUV 3XO": "(?:xuv ?)?3xo",
      XUV300: "xuv ?300",
      XUV400: "xuv ?400",
      XUV500: "xuv ?500",
      XUV700: "xuv ?700",
      "XUV 7XO": "(?:xuv ?)?7xo",
    }),
    Toyota: make("toyota", {
      Camry: "camry",
      Fortuner: "fortuner|legender",
      Glanza: "glanza",
      Hilux: "hilux",
      Innova: "innova(?! (?:hycross|crysta|hybrid))",
      "Innova Crysta": "crysta",
      "Innova Hycross": "hycross|innova hybrid",
      Rumion: "rumion",
      Taisor: "taisor",
      "Urban Cruiser Ebella": "ebella",
      "Urban Cruiser Hyryder": "hyryder",
    }),
    Kia: make("kia", {
      Carens: "carens",
      Carnival: "kia carnival",
      Seltos: "seltos",
      Sonet: "sonet",
      Syros: "syros",
    }),
    Honda: make("honda", {
      Amaze: "amaze",
      "BR-V": "br ?v",
      City: "honda city",
      Civic: "civic",
      "CR-V": "cr ?v",
      Elevate: "honda elevate",
      Jazz: "honda jazz",
      "WR-V": "wr ?v",
    }),
    MG: make("(?<!\\d )mg", {
      Astor: "astor",
      "Comet EV": "mg comet",
      Gloster: "gloster",
      Hector: "hector",
      "Windsor EV": "mg windsor",
      "ZS EV": "zs ev",
    }),
    Skoda: make("skoda", {
      Fabia: "fabia",
      Kodiaq: "kodiaq",
      Kushaq: "kushaq",
      Kylaq: "kylaq",
      Laura: "(?:skoda|fabia) laura",
      Octavia: "octavia",
      Rapid: "skoda rapid",
      Slavia: "slavia",
      Superb: "skoda superb",
    }),
    Volkswagen: make("volkswagen|vw", {
      Jetta: "jetta",
      Polo: "polo",
      Taigun: "taigun",
      Tiguan: "tiguan",
      Vento: "vento",
      Virtus: "virtus",
    }),
    Renault: make("renault", {
      Duster: "(?:renault|jetta) duster",
      Kiger: "kiger",
      Kwid: "kwid",
      Triber: "triber",
    }),
    Nissan: make("nissan", {
      Kicks: "nissan kicks",
      Magnite: "magnite",
      Micra: "micra",
      Sunny: "nissan sunny",
      Terrano: "terrano",
    }),
    Ford: make("ford", {
      Aspire: "ford aspire",
      EcoSport: "eco ?sport",
      Endeavour: "endeavour",
      Figo: "figo",
    }),
    Jeep: make("jeep", { Compass: "jeep compass", Meridian: "jeep meridian" }),
    Citroen: make("citroen", { Aircross: "aircross", Basalt: "citroen basalt", C3: "citroen c3" }),
    Force: make("force motors", { Gurkha: "gurkha", Traveller: "force traveller", Urbania: "urbania" }),
    "Mercedes-Benz": make("mercedes|benz", {}),
    BMW: make("bmw", {}),
    Audi: make("audi", {}),
    Volvo: make("volvo", {}),
  },
  Bike: {
    "Royal Enfield": make("royal enfield", {
      "Bullet 350": "bullet 350|royal enfield bullet",
      "Classic 350": "classic 350",
      "Classic 650": "classic 650",
      "Continental GT": "continental gt",
      Himalayan: "himalayan",
      "Hunter 350": "hunter 350",
      Interceptor: "interceptor",
      "Meteor 350": "meteor 350|royal enfield meteor",
    }),
    "Hero MotoCorp": make("hero", {
      Destini: "destini",
      Glamour: "hero glamour",
      "HF Deluxe": "hf deluxe",
      Maestro: "hero maestro",
      Passion: "hero passion",
      Pleasure: "hero pleasure",
      Splendor: "splend[eo]r",
      Vida: "hero vida|vida v[12x]",
      Xpulse: "xpulse",
      Xtreme: "hero xtreme|xtreme 1\\d0r?",
    }),
    Bajaj: make("bajaj", {
      Avenger: "bajaj avenger",
      Chetak: "chetak",
      Dominar: "dominar",
      Platina: "platina",
      Pulsar: "pulsar",
    }),
    TVS: make("tvs", {
      Apache: "apache",
      iQube: "i ?qube",
      Jupiter: "jupiter",
      Ntorq: "ntorq",
      Raider: "tvs raider|raider 125",
      Ronin: "tvs ronin",
      XL100: "xl ?100",
    }),
    Honda: make("honda", {
      Activa: "activa",
      CB350: "cb ?350",
      Dio: "honda dio",
      Hornet: "honda hornet|hornet 2",
      Shine: "honda (?:cb )?shine",
      "SP 125": "sp ?125",
      Unicorn: "honda unicorn",
    }),
    Yamaha: make("yamaha", {
      Aerox: "aerox",
      Fascino: "fascino",
      FZ: "yamaha fz\\w*|fz s",
      "MT-15": "mt ?15",
      R15: "r15|yamaha r 15",
      RayZR: "ray ?zr",
    }),
    KTM: make("ktm", {
      Adventure: "ktm (?:\\d+ )?adventure",
      Duke: "duke",
      RC: "ktm rc",
    }),
    Suzuki: make("(?<!maruti )suzuki", {
      Access: "suzuki access|access (?:seat|llm|mat|mats|accessories|125|set)",
      Avenis: "avenis",
      Burgman: "burgman",
      Gixxer: "gixxer",
    }),
    Ather: make("ather", {
      "450 series": "ather 450\\w*|450x",
      Rizta: "rizta|ritza",
    }),
    Ola: make("ola", { S1: "ola s1\\w*" }),
  },
};
