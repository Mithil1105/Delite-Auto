import { Outlet, useLocation } from "react-router-dom";
import { Suspense, useEffect } from "react";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { Toast } from "./Toast";
import { WebsiteCartDrawer } from "./cart/WebsiteCartDrawer";
import { PageLoader } from "./ui/Loader";

export function Layout() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      {/* While a page loads the footer waits below the screen, so arriving content never pushes it down. */}
      <main className="flex-1 has-[[data-page-loading]]:min-h-screen">
        {/* Keyed by pathname only, so filter/query changes on the same page don't replay the fade. */}
        <div key={pathname} className="page-in">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <Footer />
      <Toast />
      <WebsiteCartDrawer />
    </div>
  );
}
