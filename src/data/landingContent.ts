/**
 * Everything on the 3D landing page ("/") and 3D explorer ("/product") that the admin can edit
 * (Admin → Website → Landing Page). One list drives the three places that need it: the defaults the
 * site shows when nothing is published, the editor form, and the merge of published content.
 * Stored in the CMS page "landing", section "content". See Documentations MD/landing-3d-home.md.
 */

export type LandingFieldKind = "text" | "textarea" | "link" | "boolean" | "products" | "list" | "blogCategory";

export interface LandingField {
  key: string;
  label: string;
  kind: LandingFieldKind;
  default: unknown;
  help?: string;
  /** products: how many may be picked */
  max?: number;
  /** list: the fields of one row */
  item?: Omit<LandingField, "default" | "item">[];
}

export interface LandingGroup {
  key: string;
  title: string;
  fields: LandingField[];
}

const text = (key: string, label: string, value: string, help?: string): LandingField => ({ key, label, kind: "text", default: value, help });
const area = (key: string, label: string, value: string): LandingField => ({ key, label, kind: "textarea", default: value });
const link = (key: string, label: string, value: string): LandingField => ({ key, label, kind: "link", default: value, help: "Starts with / or # or https://" });
const show = (label: string): LandingField => ({ key: "visible", label, kind: "boolean", default: true });
const blogCategory = (value: string): LandingField => ({
  key: "category",
  label: "Blog category shown here",
  kind: "blogCategory",
  default: value,
  help: "The three newest published articles of this category; new ones appear by themselves. Write them under Website → Blog. The section stays hidden while there is no article to show.",
});
const product = (key: string, label: string, id?: number): LandingField => ({ key, label, kind: "products", max: 1, default: id ? [id] : [] });

/** The explorer's 25 clickable parts: [part id, label, default Odoo product id]. Ids match landing/product/parts.js. */
const EXPLORER_PARTS: [string, string, number?][] = [
  ["seats", "Seats", 418], ["headrests", "Headrests", 112], ["armrests", "Armrests"], ["steering", "Steering wheel", 344],
  ["infotainment", "Infotainment screen", 288], ["cluster", "Instrument cluster"], ["gear", "Gear knob"], ["pedals", "Pedals"],
  ["rearview", "Rear-view mirror / camera", 277], ["sills", "Door sills"], ["mats", "Floor mats", 93], ["doorcards", "Door panels"],
  ["cabin", "Dash & cabin trim"], ["handles", "Door handles"], ["mirrors", "Side mirrors"], ["headlights", "Headlamps", 262],
  ["fog", "Fog lamps", 283], ["grille", "Front grille"], ["taillamps", "Tail lamps"], ["roofrails", "Roof rails", 422],
  ["spoiler", "Spoiler"], ["skid", "Skid plate"], ["alloys", "Alloy wheels"], ["tyres", "Tyres"], ["discs", "Brake discs"],
];

export const LANDING_GROUPS: LandingGroup[] = [
  {
    key: "nav",
    title: "Navigation bar",
    fields: [
      text("brand", "Brand name (read out for the logo)", "Delite"),
      {
        key: "links",
        label: "Links",
        kind: "list",
        item: [{ key: "label", label: "Label", kind: "text" }, { key: "href", label: "Link", kind: "link" }],
        default: [
          { label: "Home", href: "/" },
          { label: "Cars", href: "/shop?vehicle=car" },
          { label: "Bikes", href: "/shop?vehicle=bike" },
          { label: "Shop by Brands", href: "/brands" },
          { label: "Deals & Offers", href: "/deals" },
          { label: "3D Explorer", href: "/product" },
          { label: "Our Story", href: "/about" },
          { label: "Contact Us", href: "/contact" },
        ],
      },
    ],
  },
  {
    key: "hero",
    title: "1 · Hero",
    fields: [
      text("title", "Heading", "Luxury car accessories"),
      area("subtitle", "Text under the heading", "India’s smartest store for car & bike accessories. Guaranteed fitment for 800+ models, free expert fitting in 120+ cities."),
      text("primaryLabel", "Main button", "Shop trending"),
      link("primaryHref", "Main button link", "#trending"),
      text("secondaryLabel", "Second button", "Find my vehicle"),
      link("secondaryHref", "Second button link", "#finder"),
    ],
  },
  {
    key: "finder",
    title: "2 · Find your fit",
    fields: [
      text("tag", "Small label", "Find your fit"),
      text("title", "Heading", "Accessories made for your exact vehicle."),
      area("lead", "Text", "Pick your ride once and we’ll only show parts that are guaranteed to fit."),
    ],
  },
  {
    key: "carpets",
    title: "3 · Carpets",
    fields: [
      text("tag", "Small label", "Carpets"),
      text("title", "Heading", "Carpets are our speciality."),
      area("lead", "Text", "Custom-fit for your exact car. Soft underfoot, easy to clean, and picked with help from our carpet experts."),
      text("buttonLabel", "Button", "Shop carpets"),
      // "matsHref", not "buttonHref": the earlier saved link (a plain search for "mats") must not come back
      link("matsHref", "Button link", "/shop?collection=car-mats"),
    ],
  },
  {
    key: "interior",
    title: "4 · Interior pins",
    fields: [
      text("tag", "Small label", "Step inside"),
      text("title", "Heading", "Luxury, from the inside out."),
      area("lead", "Text", "Hover a point on the car to shop exactly what you see."),
      text("buttonLabel", "Button", "Shop all interior"),
      text("screenLabel", "Screen pin name", "Smart GPS Head Unit"),
      product("screenProduct", "Screen pin product", 288),
      text("seatLabel", "Seat pin name", "Seat Covers"),
      product("seatProduct", "Seat pin product", 418),
      text("wheelLabel", "Steering pin name", "Steering Handle"),
      product("wheelProduct", "Steering pin product", 344),
    ],
  },
  {
    key: "gps",
    title: "5 · Dashboard banner",
    fields: [
      product("product", "Smart screen shown here (its name and price appear, and the button opens its page)", 288),
      // "heading", not "title": the earlier saved slogan must not hide the product's name
      text("heading", "Heading (leave empty to show the product's name)", ""),
      area("lead", "Text", "Android multimedia players with a large touchscreen, made to fit your dashboard."),
      text("buttonLabel", "Product button", "View product"),
      text("secondaryLabel", "Second button", "See all players"),
      link("secondaryHref", "Second button link", "/shop?q=android"),
    ],
  },
  {
    key: "trending",
    title: "6 · Trending products",
    fields: [
      text("tag", "Small label", "Trending now"),
      // "heading", not "title": the earlier saved title "Trending accessories." must not come back
      text("heading", "Heading", "Trending products", "The products are chosen under Merchandising → Trending."),
      text("buttonLabel", "Button under the grid", "View all accessories"),
    ],
  },
  {
    key: "blogTrending",
    title: "6b · Blog below Trending products",
    fields: [
      show("Show this section"),
      blogCategory(""),
      text("tag", "Small label", "From the blog"),
      text("title", "Heading", "Fresh from the road."),
      text("buttonLabel", "Link to the blog", "View all articles"),
    ],
  },
  {
    key: "cars",
    title: "7 · Shop by your car",
    fields: [
      show("Show this section"),
      text("tag", "Small label", "Shop by car"),
      text("title", "Heading", "Shop by your car.", "The car models and their photos are fixed in the website code."),
      text("buttonLabel", "Button", "View all cars"),
    ],
  },
  {
    key: "stats",
    title: "8 · Numbers",
    fields: [
      show("Show this section"),
      text("tag", "Small label", "Trusted nationwide"),
      text("title", "Heading", "Numbers that speak for us."),
      {
        key: "cards",
        label: "Number cards",
        kind: "list",
        item: [
          { key: "value", label: "Number", kind: "text" },
          { key: "suffix", label: "After the number", kind: "text" },
          { key: "label", label: "Title", kind: "text" },
          { key: "note", label: "Small note", kind: "text" },
        ],
        default: [
          { value: "2.5", suffix: " Lakh+", label: "Orders delivered", note: "across 120+ cities in India" },
          { value: "4.8", suffix: " / 5", label: "Average customer rating", note: "from 38,000+ verified reviews" },
          { value: "1500", suffix: "+", label: "Certified installers", note: "free expert fitting near you" },
        ],
      },
    ],
  },
  {
    key: "reviews",
    title: "9 · Testimonials",
    fields: [
      show("Show this section"),
      text("tag", "Small label", "Testimonials"),
      text("title", "Heading", "Loved by 2.5 lakh+ drivers."),
      text("score", "Overall rating", "4.8"),
      text("scoreNote", "Rating note", "38,214 verified reviews"),
      {
        key: "items",
        label: "Reviews",
        kind: "list",
        help: "The starting reviews are sample text — replace them with real customer reviews.",
        item: [
          { key: "name", label: "Customer", kind: "text" },
          { key: "city", label: "City", kind: "text" },
          { key: "car", label: "Vehicle", kind: "text" },
          { key: "rating", label: "Stars (1-5)", kind: "text" },
          { key: "text", label: "Review", kind: "textarea" },
        ],
        default: [
          { name: "Rohan Mehta", city: "Pune", car: "Hyundai Creta", rating: "5", text: "Fit was perfect, no wrinkles anywhere. The installer finished in under two hours and the cabin feels like a car from a higher segment." },
          { name: "Ananya Iyer", city: "Bengaluru", car: "Toyota Innova Hybrid", rating: "5", text: "Ordered by selecting my exact model and everything lined up first time. Mats cover every corner, even the third row. Delivery in 2 days." },
          { name: "Gurpreet Singh", city: "Ludhiana", car: "Mahindra Thar", rating: "5", text: "Took it on a 2,400 km Ladakh run. Zero rattle, zero leak. Customer support actually picked up the phone when I had a mounting question." },
          { name: "Sneha Kulkarni", city: "Mumbai", car: "Tata Nexon", rating: "4", text: "Night footage is genuinely readable, number plates included. The app is simple. Only wish the cable was a bit longer for my windshield." },
        ],
      },
    ],
  },
  {
    key: "blogReviews",
    title: "9b · Blog below Testimonials",
    fields: [
      show("Show this section"),
      blogCategory("Car Care"),
      text("tag", "Small label", "Guides"),
      text("title", "Heading", "Tips to keep your ride new."),
      text("buttonLabel", "Link to the blog", "View all articles"),
    ],
  },
  {
    key: "services",
    title: "10 · Services",
    fields: [
      show("Show this section"),
      text("tag", "Small label", "Services"),
      text("title", "Heading", "Bought it? We’ll fit it. Free."),
      area("lead", "Text", "Book a slot and a certified installer fits your accessories the same week, with zero hidden charges."),
      text("buttonLabel", "Button", "Book a fitting slot"),
      link("buttonHref", "Button link", "/contact"),
      {
        key: "items",
        label: "Service points",
        kind: "list",
        item: [{ key: "title", label: "Title", kind: "text" }, { key: "note", label: "Note", kind: "text" }],
        default: [
          { title: "Free expert fitting", note: "At 1,500+ certified garages" },
          { title: "Doorstep installation", note: "Our technician comes to you" },
          { title: "1-year warranty", note: "On every accessory we sell" },
          { title: "7-day easy returns", note: "No questions asked" },
        ],
      },
    ],
  },
  {
    key: "brands",
    title: "11 · Brand strip",
    fields: [
      show("Show this section"),
      text("tag", "Small label", "Shop by brand"),
      text("title", "Heading", "Every Indian brand. One store."),
      area("lead", "Text", "Cars from Maruti Suzuki to Mahindra, bikes from Royal Enfield to TVS."),
    ],
  },
  {
    key: "footer",
    title: "12 · Footer",
    fields: [
      text("ctaTitle", "Help banner heading", "Not sure what fits your vehicle?"),
      text("ctaText", "Help banner text", "Talk to an accessories expert."),
      area("about", "About text", "Premium car & bike accessories with guaranteed fitment, free installation and a 1-year warranty."),
      text("phone", "Phone", "+91 85110 90909"),
      text("email", "Email", "jay@deliteauto.com"),
      text("address", "Address / cities", "Navrangpura, Ahmedabad"),
    ],
  },
  {
    key: "explorer",
    title: "3D explorer page (/product)",
    fields: [
      text("tag", "Small label", "3D explorer"),
      text("title", "Heading", "Toyota Innova Hybrid"),
      area("subtitle", "Instructions", "Hover a part to preview it, click to keep it open. Drag to rotate, scroll to zoom."),
      ...EXPLORER_PARTS.map(([id, label, productId]) => product(`part_${id}`, `${label} — product`, productId)),
    ],
  },
];

export type LandingContent = Record<string, Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Admin-typed links may only point to this site, an in-page anchor, https, phone or mail — never script URLs. */
export function safeHref(value: unknown, fallback = "#"): string {
  const href = typeof value === "string" ? value.trim() : "";
  return /^(\/(?!\/)|#|https:\/\/|tel:|mailto:)/i.test(href) ? href : fallback;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function pick(field: LandingField, saved: unknown): unknown {
  switch (field.kind) {
    case "boolean":
      return typeof saved === "boolean" ? saved : field.default;
    case "products":
      return Array.isArray(saved) ? saved.filter((n): n is number => Number.isSafeInteger(n) && n > 0).slice(0, field.max ?? 8) : field.default;
    case "list": {
      if (!Array.isArray(saved)) return field.default;
      return saved.filter(isRecord).map((row) =>
        Object.fromEntries((field.item ?? []).map((f) => [f.key, f.kind === "link" ? safeHref(row[f.key]) : String(row[f.key] ?? "")]))
      );
    }
    case "link":
      return safeHref(saved, field.default as string);
    default:
      return typeof saved === "string" ? saved : field.default;
  }
}

/**
 * The first version of the bar called the /about page "Our Store", but it is the "Our Story" page. That wording was
 * saved into the published content, so it is corrected on the way in (until the admin saves the bar again).
 */
const LEGACY_NAV_LABELS: Record<string, string> = { "our store": "Our Story" };

function fixLegacyNavLabels(content: LandingContent): LandingContent {
  const links = content.nav?.links;
  if (!Array.isArray(links)) return content;
  const fixed = links.map((l: { label: string; href: string }) =>
    l.href === "/about" && LEGACY_NAV_LABELS[l.label.trim().toLowerCase()] ? { ...l, label: LEGACY_NAV_LABELS[l.label.trim().toLowerCase()] } : l
  );
  return { ...content, nav: { ...content.nav, links: fixed } };
}

/** Defaults overlaid with whatever the admin saved; anything missing or malformed falls back to its default. */
export function mergeLandingContent(saved: unknown): LandingContent {
  const root = isRecord(saved) ? saved : {};
  return fixLegacyNavLabels(
    Object.fromEntries(
      LANDING_GROUPS.map((group) => {
        const values = isRecord(root[group.key]) ? (root[group.key] as Record<string, unknown>) : {};
        return [group.key, Object.fromEntries(group.fields.map((f) => [f.key, pick(f, values[f.key])]))];
      })
    )
  );
}
