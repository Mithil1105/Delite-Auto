import { Suspense, useEffect, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { AdminSidebar } from "../components/AdminSidebar";
import { AdminTopBar } from "../components/AdminTopBar";
import { AdminTabs } from "../components/AdminTabs";
import { AdminAppearanceProvider, useAdminAppearance } from "../appearance/AdminAppearance";
import { PageLoader } from "../../components/ui/Loader";
import { prefetchIdle } from "../../lib/progress";
import { phoneFields } from "../components/phone";

// Downloaded quietly once the first screen shows, so moving between them never waits. The charts stay out: they are heavy.
const COMMON_PAGES = [
  () => import("../pages/dealers/DealersList"), () => import("../pages/dealers/DealerDetail"), () => import("../pages/dealers/DealerTabs"),
  () => import("../pages/orders/Orders"), () => import("../pages/payments/Payments"), () => import("../pages/dealers/ProductRequests"),
  () => import("../pages/products/ProductBrowser"), () => import("../pages/dealers/DealerCatalog"), () => import("../pages/dealers/SupportRequests"),
  () => import("../pages/recycle-bin/RecycleBin"), () => import("../pages/website/Homepage"), () => import("../pages/reviews/Reviews"),
];
let prefetched = false;

/**
 * Shell for every /admin/* route: sidebar + topbar + <Outlet/>. Matches the storefront's own
 * design tokens (bg-paper/card-surface/.btn-* from index.css) — no new visual language invented,
 * per Documentations MD/delite-admin.md.
 */
function AdminLayoutContent() {
  const { adminRole } = useAuth();
  const { appearance } = useAdminAppearance();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!adminRole || prefetched) return;
    prefetched = true;
    prefetchIdle(COMMON_PAGES);
  }, [adminRole]);

  if (!adminRole) return <Outlet />; // RequireAdminRole already renders the denial state above this

  return (
    <div className={`admin-shell min-h-screen flex bg-paper ${phoneFields} ${appearance === "glass" ? "admin-glass" : "admin-legacy"}`}>
      <AdminSidebar role={adminRole} collapsed={collapsed} mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} onToggleCollapsed={() => setCollapsed((v) => !v)} />
      <div className="flex-1 min-w-0 flex flex-col">
        <AdminTopBar onOpenMobileMenu={() => setMobileOpen(true)} />
        <AdminTabs />
        <main className="flex-1 min-w-0">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function AdminLayout() { return <AdminAppearanceProvider><AdminLayoutContent /></AdminAppearanceProvider>; }
