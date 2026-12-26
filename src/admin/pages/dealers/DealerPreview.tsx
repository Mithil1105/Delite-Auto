import { Suspense, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Navigate, Route, Routes } from "react-router-dom";
import { DealerPreviewAuth } from "../../../dealer/DealerAuth";
import { DealerShell } from "../../../dealer/DealerShell";
import { setDealerPreview } from "../../../dealer/lib/transport";
import { lazyPage } from "../../../lib/progress";
import { Modal } from "./dealerAdminUi";

const Dashboard = lazyPage(() => import("../../../dealer/pages/Dashboard"));
const Catalog = lazyPage(() => import("../../../dealer/pages/Catalog").then((m) => ({ default: m.Catalog })));
const ProductDetail = lazyPage(() => import("../../../dealer/pages/ProductDetail").then((m) => ({ default: m.ProductDetail })));
const Orders = lazyPage(() => import("../../../dealer/pages/Orders").then((m) => ({ default: m.Orders })));
const OrderDetail = lazyPage(() => import("../../../dealer/pages/Orders").then((m) => ({ default: m.OrderDetail })));
const Account = lazyPage(() => import("../../../dealer/pages/Account").then((m) => ({ default: m.Account })));
const MyProducts = lazyPage(() => import("../../../dealer/pages/MyProducts").then((m) => ({ default: m.MyProducts })));
const Support = lazyPage(() => import("../../../dealer/pages/Support").then((m) => ({ default: m.Support })));

let mounts = 0;

/** The dealer portal itself: same shell, same screens, with its own address bar (never the admin's). */
function PortalCopy({ email }: { email: string }) {
  return (
    <DealerPreviewAuth email={email}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Suspense fallback={null}>
          <Routes>
            <Route element={<DealerShell />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="catalog" element={<Catalog />} />
              <Route path="catalog/:slug" element={<ProductDetail />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="my-products" element={<MyProducts />} />
              <Route path="account" element={<Account />} />
              <Route path="support" element={<Support />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </MemoryRouter>
    </DealerPreviewAuth>
  );
}

/**
 * "Preview as dealer": the dealer's own portal, read-only. Overview, My Catalogue, Orders, Support and Account are
 * the real portal screens showing this dealer's data (including draft prices). Reads are answered by an
 * admin-only action; anything that would change something is refused. It lives in its own React tree so the
 * portal's routing cannot touch the admin's address.
 */
export function PreviewModal({ dealerId, email, onClose }: { dealerId: string; email: string; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const outer = host.current;
    if (!outer) return;
    // Its own element each time, so a repeated mount (development double-run) never shares one with the last.
    const el = outer.appendChild(document.createElement("div"));
    const root = createRoot(el);
    setDealerPreview(dealerId);
    const token = ++mounts;
    root.render(<PortalCopy email={email} />);
    return () => {
      queueMicrotask(() => {
        root.unmount();
        el.remove();
        // Only the latest mount may switch the preview off; an older one cleaning up must not.
        if (token === mounts) setDealerPreview(null);
      });
    };
  }, [dealerId, email]);

  return (
    <Modal title="Preview as dealer (read-only)" onClose={onClose} size="full">
      <p className="mb-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px]">Preview only — this is the dealer's portal as they see it, <strong>including your unpublished draft prices</strong>. Nothing can be ordered or changed from here.</p>
      <div ref={host} className="overflow-hidden rounded-lg border border-line bg-paper text-ink [&_.min-h-screen]:min-h-[70vh]" />
    </Modal>
  );
}
