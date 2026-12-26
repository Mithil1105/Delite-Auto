import { Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { DealerAuthProvider } from "./DealerAuth";
import { DealerShell } from "./DealerShell";
import { dealerBasename } from "./lib/media";
import { PortalBrandProvider } from "./lib/portalBrand";
import { DealerNotFound, ForgotPassword, Landing, Login, PublicContact, SetPassword } from "./pages/public";
import { lazyPage, prefetchIdle } from "../lib/progress";
import { SplashLoader } from "../components/ui/Loader";

const Dashboard = lazyPage(() => import("./pages/Dashboard"));
const Catalog = lazyPage(() => import("./pages/Catalog").then((m) => ({ default: m.Catalog })));
const ProductDetail = lazyPage(() => import("./pages/ProductDetail").then((m) => ({ default: m.ProductDetail })));
const Cart = lazyPage(() => import("./pages/Cart").then((m) => ({ default: m.Cart })));
const Checkout = lazyPage(() => import("./pages/Cart").then((m) => ({ default: m.Checkout })));
const Orders = lazyPage(() => import("./pages/Orders").then((m) => ({ default: m.Orders })));
const OrderDetail = lazyPage(() => import("./pages/Orders").then((m) => ({ default: m.OrderDetail })));
const Account = lazyPage(() => import("./pages/Account").then((m) => ({ default: m.Account })));
const MyProducts = lazyPage(() => import("./pages/MyProducts").then((m) => ({ default: m.MyProducts })));
const Support = lazyPage(() => import("./pages/Support").then((m) => ({ default: m.Support })));

// Every dealer screen downloads quietly once the first one is showing, so moving between them never pauses.
prefetchIdle([
  () => import("./pages/Catalog"), () => import("./pages/ProductDetail"), () => import("./pages/Cart"),
  () => import("./pages/Orders"), () => import("./pages/MyProducts"), () => import("./pages/Support"), () => import("./pages/Account"),
]);

/**
 * The dealer portal SPA — a separate entry (dealer.html) from the B2C storefront, so none of its code
 * ships in the storefront bundle. Unknown/forbidden paths fall through to a safe 404; every
 * authenticated route sits behind DealerShell, which redirects to /login with a validated returnTo.
 */
export default function DealerApp() {
  return (
    <BrowserRouter basename={dealerBasename() || "/"}>
      <PortalBrandProvider>
      <DealerAuthProvider>
        <Suspense fallback={<SplashLoader label="Opening your dealer portal…" />}>
          <Routes>
            <Route index element={<Landing />} />
            <Route path="login" element={<Login />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="invite/accept" element={<SetPassword mode="invite" />} />
            <Route path="reset-password" element={<SetPassword mode="reset" />} />
            <Route path="change-password" element={<SetPassword mode="change" />} />
            <Route path="support-public" element={<PublicContact />} />
            <Route element={<DealerShell />}>
              <Route path="dashboard" element={<Dashboard />} />
              <Route path="catalog" element={<Catalog />} />
              <Route path="catalog/:slug" element={<ProductDetail />} />
              <Route path="cart" element={<Cart />} />
              <Route path="checkout" element={<Checkout />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderDetail />} />
              <Route path="my-products" element={<MyProducts />} />
              <Route path="account" element={<Account />} />
              <Route path="support" element={<Support />} />
            </Route>
            <Route path="*" element={<DealerNotFound />} />
          </Routes>
        </Suspense>
      </DealerAuthProvider>
      </PortalBrandProvider>
    </BrowserRouter>
  );
}
