import { ClipboardList, Headset, LayoutDashboard, Package, Store, UserRound } from "lucide-react";

/** The dealer portal's sidebar, shared with the admin "Preview as dealer" screen. */
export const DEALER_NAV = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/catalog", label: "My Catalogue", icon: Package },
  { to: "/orders", label: "Orders", icon: ClipboardList },
  { to: "/my-products", label: "My Products", icon: Store },
  { to: "/support", label: "Support", icon: Headset },
  { to: "/account", label: "Account", icon: UserRound },
];
