// Real product photography sourced from the client's existing catalog (deliteauto.com),
// downloaded locally and background-removed (see scripts/remove-bg.mjs) so the demo
// doesn't depend on their live server and drops cleanly onto the category-tinted tiles.
// p03, p04, p38 and p48 are intentionally omitted — the source photos on the live site
// for those products are unusable (a dead-image placeholder, two technical line-diagrams
// instead of real photos, and an invoice photo), so those fall back to the icon-on-gradient
// treatment instead of a bad or misleading real photo.
export const productImages: Record<string, string> = {
  p01: "/images/products/442.webp", // Dolphin Seat Cover — Hyundai Creta
  p02: "/images/products/508.webp", // Dolphin Orbit Seat Cover — Mahindra XUV700
  p05: "/images/products/13.webp", // 4N 12mm Grass Mats — Set of 5, Black
  p06: "/images/products/12.webp", // 4N 12mm Grass Mats with Border — Grey/Black
  p07: "/images/products/351.webp", // ALP 3D Mats — Mahindra Heavy Duty
  p08: "/images/products/26.webp", // LLM Floor Mat — Bajaj Chetak EV
  p09: "/images/products/500.webp", // Waxpol Silicone Liquid Car Polish
  p10: "/images/products/499.webp", // Waxpol Carpet & Upholstery Cleaner Foam
  p11: "/images/products/492.webp", // Waxpol Ecosaver Wash Shampoo, 2.5L
  p12: "/images/products/496.webp", // Waxpol Rain Repellent Kit
  p13: "/images/products/112.webp", // Würth Engine Flush & Cleaner
  p14: "/images/products/396.webp", // Würth Brake Paste
  p15: "/images/products/491.webp", // JBL Legend 700 Touchscreen Multimedia Receiver
  p16: "/images/products/315.webp", // Moco 4GB/64GB — Hyundai Creta 2024
  p17: "/images/products/308.webp", // Pricol AHD Reverse Camera
  p18: "/images/products/354.webp", // Qubo 2-in-1 Jump Starter & Inflator
  p19: "/images/products/31.webp", // Sony car audio amplifier
  p19b: "/images/products/323.webp", // Nakamichi speaker set
  p20: "/images/products/116.webp", // Wheels Eye W1 GPS Tracker
  p21: "/images/products/303.webp", // NV Track Anti-Theft Immobilizer (Wheels Eye dashcam reused)
  p22: "/images/products/287.webp", // Godrej Aer Click Gel, 10gm
  p23: "/images/products/284.webp", // Godrej Aer Twist Gel, 45g
  p24: "/images/products/339.webp", // Vedashree Car Perfume
  p25: "/images/products/10.webp", // Front Fender Guard — Honda Activa (Set of 3)
  p26: "/images/products/411.webp", // Pathak Footrest Stand — Ola S1X
  p27: "/images/products/410.webp", // Pathak Gold Side Stand
  p28: "/images/products/415.webp", // Bike Holder Hook, Premium
  p29: "/images/products/505.webp", // Waterproof Body Cover — Royal Enfield Classic 650
  p31: "/images/products/394.webp", // Vito Indicator Buzzer
  p32: "/images/products/365.webp", // Würth Underbody Protection, Black
  p33: "/images/products/301.webp", // Würth P20 High Gloss Polish Plus
  p34: "/images/products/397.webp", // Würth Angled Circlip Pliers
  p35: "/images/products/383.webp", // Würth Electronic Refrigerant Leak Detector
  p36: "/images/products/119.webp", // Lumbar Support Cushion
  p37: "/images/products/237.webp", // Ergonomic Neck Pillow
  p39: "/images/products/117.webp", // Carigiri Car Neck Rest Pillow
  p40: "/images/products/506.webp", // Magnetic Hood Strips — All Cars
  p41: "/images/products/504.webp", // Sarte Sun Shade for Side Windows
  p42: "/images/products/455.webp", // PV Max Chrome Key Cover & Keychain
  p44: "/images/products/417.webp", // Amaron Sealed 2-Wheeler Battery
  p45: "/images/products/498.webp", // Waxpol 4T Gold Bike Engine Oil
  p46: "/images/products/388.webp", // Waxpol CCL170 Chain Lube
  p47: "/images/products/357.webp", // Stellar Air Jet Turbo Blower
};
