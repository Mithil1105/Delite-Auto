import { Suspense } from "react";
import { lazyPage, prefetchIdle } from "./lib/progress";
import { PageLoader } from "./components/ui/Loader";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Layout } from "./components/Layout";
import { CartProvider } from "./context/CartContext";
import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./i18n/LanguageContext";
import { RouteTracker } from "./lib/analytics/RouteTracker";
import { RequireAuth } from "./components/RequireAuth";
import Home from "./pages/Home";
const Shop = lazyPage(() => import("./pages/Shop"));
const ProductDetail = lazyPage(() => import("./pages/ProductDetail"));
const Services = lazyPage(() => import("./pages/Services"));
const ServiceDetail = lazyPage(() => import("./pages/ServiceDetail"));
const About = lazyPage(() => import("./pages/About"));
const Brands = lazyPage(() => import("./pages/Brands"));
const CarModels = lazyPage(() => import("./pages/CarModels"));
const CarModelPage = lazyPage(() => import("./pages/CarModelPage"));
const Deals = lazyPage(() => import("./pages/Deals"));
const Contact = lazyPage(() => import("./pages/Contact"));
const Faq = lazyPage(() => import("./pages/Faq"));
const Blog = lazyPage(() => import("./pages/Blog"));
const BlogPost = lazyPage(() => import("./pages/BlogPost"));
const Cart = lazyPage(() => import("./pages/Cart"));
const CheckoutRedirect = lazyPage(() => import("./pages/CheckoutRedirect"));
// LEGACY/FALLBACK — no longer routed; see Documentations MD/odoo-native-checkout.md. Kept
// importable (not deleted) in case the Odoo-native handoff needs to be rolled back.
// import Checkout from "./pages/Checkout";
const OrderConfirmation = lazyPage(() => import("./pages/OrderConfirmation"));
const Login = lazyPage(() => import("./pages/Login"));
const Signup = lazyPage(() => import("./pages/Signup"));
const ForgotPassword = lazyPage(() => import("./pages/ForgotPassword"));
const ResetPassword = lazyPage(() => import("./pages/ResetPassword"));
const AdminLogin = lazyPage(() => import("./pages/AdminLogin"));
const Terms = lazyPage(() => import("./pages/Terms"));
const RefundPolicy = lazyPage(() => import("./pages/RefundPolicy"));
const ShippingPolicy = lazyPage(() => import("./pages/policies/ShippingPolicy"));
const ReturnsPolicy = lazyPage(() => import("./pages/policies/ReturnsPolicy"));
const PrivacyPolicy = lazyPage(() => import("./pages/policies/PrivacyPolicy"));
const AccountLayout = lazyPage(() => import("./pages/account/AccountLayout"));
const AccountOverview = lazyPage(() => import("./pages/account/AccountOverview"));
const AccountOrders = lazyPage(() => import("./pages/account/AccountOrders"));
const AccountOrderDetail = lazyPage(() => import("./pages/account/AccountOrderDetail"));
const AccountReturns = lazyPage(() => import("./pages/account/AccountReturns"));
const AccountAddresses = lazyPage(() => import("./pages/account/AccountAddresses"));
const AccountProfile = lazyPage(() => import("./pages/account/AccountProfile"));
const NotFound = lazyPage(() => import("./pages/NotFound"));

// Shop pages are fetched quietly once the first screen is up, so clicking through the site never waits
// for a download. Not for /admin or /dealer visitors, who never use them.
if (typeof window !== "undefined" && !/^\/(admin|dealer)(\/|$)/.test(window.location.pathname)) {
  prefetchIdle([
    () => import("./pages/Shop"), () => import("./pages/ProductDetail"), () => import("./pages/Cart"),
    () => import("./pages/Deals"), () => import("./pages/Brands"), () => import("./pages/CarModels"),
    () => import("./pages/Contact"), () => import("./pages/About"), () => import("./pages/Blog"), () => import("./pages/Faq"),
    () => import("./pages/Services"), () => import("./pages/ServiceDetail"),
  ]);
}

import { AdminToastProvider } from "./admin/components/AdminToastProvider";
import { RequireAdminRole, RoleRoute } from "./admin/components/RequireAdminRole";
// Every admin page (and AdminLayout itself) is lazy-loaded — performance pass, 2026-10-13 (see
// Documentations MD/storefront-performance-2026-10.md). Previously all ~27 of these were imported
// eagerly at the top of this file, so every storefront visitor's initial bundle included the
// entire admin panel (editors, product browser, payments ledger, analytics shell wiring, etc.)
// even though well over 99% of visits never touch /admin. Matches the pattern already established
// for the Analytics* pages below, just applied consistently to the rest of /admin.
const AdminLayout = lazyPage(() => import("./admin/layouts/AdminLayout").then((m) => ({ default: m.AdminLayout })));
const Overview = lazyPage(() => import("./admin/pages/Overview"));
const Homepage = lazyPage(() => import("./admin/pages/website/Homepage"));
const HomeSectionEditor = lazyPage(() => import("./admin/pages/website/HomeSectionEditor"));
const HeroEditor = lazyPage(() => import("./admin/pages/website/Hero"));
const AnnouncementEditor = lazyPage(() => import("./admin/pages/website/Announcement"));
const TrustStripEditor = lazyPage(() => import("./admin/pages/website/TrustStrip"));
const BlogList = lazyPage(() => import("./admin/pages/website/BlogList"));
const BlogEditor = lazyPage(() => import("./admin/pages/website/BlogEditor"));
const PromotionsEditor = lazyPage(() => import("./admin/pages/website/Promotions"));
const DealsAdmin = lazyPage(() => import("./admin/pages/website/Deals"));
const NavigationEditor = lazyPage(() => import("./admin/pages/website/Navigation"));
const FooterEditor = lazyPage(() => import("./admin/pages/website/Footer"));
const SeoEditor = lazyPage(() => import("./admin/pages/website/Seo"));
const MediaLibrary = lazyPage(() => import("./admin/pages/media/MediaLibrary"));
const ProductBrowser = lazyPage(() => import("./admin/pages/products/ProductBrowser"));
const ServicesList = lazyPage(() => import("./admin/pages/services/ServicesList"));
const ServiceEditor = lazyPage(() => import("./admin/pages/services/ServiceEditor"));
const ServiceEnquiries = lazyPage(() => import("./admin/pages/services/ServiceEnquiries"));
const AdminOrders = lazyPage(() => import("./admin/pages/orders/Orders"));
const OrderDetail = lazyPage(() => import("./admin/pages/orders/OrderDetail"));
const Payments = lazyPage(() => import("./admin/pages/payments/Payments"));
const Integrations = lazyPage(() => import("./admin/pages/system/Integrations"));
const EmailDelivery = lazyPage(() => import("./admin/pages/system/EmailDelivery"));
const AdminReviews = lazyPage(() => import("./admin/pages/reviews/Reviews"));
const ActivityLog = lazyPage(() => import("./admin/pages/settings/ActivityLog"));
const AppearanceSettings = lazyPage(() => import("./admin/pages/settings/Appearance"));
const AdminUsers = lazyPage(() => import("./admin/pages/settings/AdminUsers"));
const Security = lazyPage(() => import("./admin/pages/settings/Security"));
const AdminContact = lazyPage(() => import("./admin/pages/contact/Contact"));
const FeaturedProducts = lazyPage(() => import("./admin/pages/merchandising/Featured"));
const TrendingProducts = lazyPage(() => import("./admin/pages/merchandising/Trending"));
const NewArrivalsProducts = lazyPage(() => import("./admin/pages/merchandising/NewArrivals"));
const HomepageCategories = lazyPage(() => import("./admin/pages/merchandising/Categories"));
// Dealer (B2B) admin — see Documentations MD/dealer-portal.md.
const DealersList = lazyPage(() => import("./admin/pages/dealers/DealersList"));
const DealerDetail = lazyPage(() => import("./admin/pages/dealers/DealerDetail"));
const DealerNew = lazyPage(() => import("./admin/pages/dealers/DealerDetail").then((m) => ({ default: m.DealerNew })));
const DealerCatalog = lazyPage(() => import("./admin/pages/dealers/DealerCatalog"));
const DealerOverview = lazyPage(() => import("./admin/pages/dealers/DealerTabs").then((m) => ({ default: m.DealerOverview })));
const DealerBranding = lazyPage(() => import("./admin/pages/dealers/DealerTabs").then((m) => ({ default: m.DealerBranding })));
const DealerAccess = lazyPage(() => import("./admin/pages/dealers/DealerTabs").then((m) => ({ default: m.DealerAccess })));
const DealerOrdersTab = lazyPage(() => import("./admin/pages/dealers/DealerTabs").then((m) => ({ default: m.DealerOrdersTab })));
const DealerActivity = lazyPage(() => import("./admin/pages/dealers/DealerTabs").then((m) => ({ default: m.DealerActivity })));
const AllDealerOrders = lazyPage(() => import("./admin/pages/dealers/DealerTabs").then((m) => ({ default: m.AllDealerOrders })));
const RecycleBin = lazyPage(() => import("./admin/pages/recycle-bin/RecycleBin"));
const DealerProductRequests = lazyPage(() => import("./admin/pages/dealers/ProductRequests").then((m) => ({ default: m.ProductRequests })));
const DealerProducts = lazyPage(() => import("./admin/pages/dealers/ProductRequests").then((m) => ({ default: m.DealerProducts })));
const DealerSupportRequests = lazyPage(() => import("./admin/pages/dealers/SupportRequests").then((m) => ({ default: m.SupportRequests })));
// Analytics pages (and their charting library) load only when an admin opens them, so none of it
// ships in the storefront bundle.
const AnalyticsShell = lazyPage(() => import("./admin/analytics/AnalyticsShell").then((m) => ({ default: m.AnalyticsShell })));
const AnalyticsOverview = lazyPage(() => import("./admin/analytics/pages/Overview"));
const AnalyticsTraffic = lazyPage(() => import("./admin/analytics/pages/Traffic"));
const AnalyticsPages = lazyPage(() => import("./admin/analytics/pages/Pages"));
const AnalyticsProducts = lazyPage(() => import("./admin/analytics/pages/Products"));
const AnalyticsCarts = lazyPage(() => import("./admin/analytics/pages/Carts"));
const AnalyticsConversion = lazyPage(() => import("./admin/analytics/pages/Conversion"));
const AnalyticsSearch = lazyPage(() => import("./admin/analytics/pages/Search"));
const AnalyticsRecommendations = lazyPage(() => import("./admin/analytics/pages/Recommendations"));
const AnalyticsGeography = lazyPage(() => import("./admin/analytics/pages/Geography"));
const AnalyticsAcquisition = lazyPage(() => import("./admin/analytics/pages/Acquisition"));

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <CartProvider>
          <AdminToastProvider>
            <BrowserRouter>
              <RouteTracker />
              <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="admin/login" element={<AdminLogin />} />
                <Route
                  path="admin"
                  element={
                    <RequireAdminRole>
                      <AdminLayout />
                    </RequireAdminRole>
                  }
                >
                  <Route index element={<RoleRoute path="/admin"><Overview /></RoleRoute>} />

                  <Route path="website/homepage" element={<RoleRoute path="/admin/website/homepage"><Homepage /></RoleRoute>} />
                  <Route path="website/homepage/:sectionKey" element={<RoleRoute path="/admin/website/homepage"><HomeSectionEditor /></RoleRoute>} />
                  <Route path="website/hero" element={<RoleRoute path="/admin/website/hero"><HeroEditor /></RoleRoute>} />
                  <Route path="website/announcement" element={<RoleRoute path="/admin/website/announcement"><AnnouncementEditor /></RoleRoute>} />
                  <Route path="website/trust-strip" element={<RoleRoute path="/admin/website/trust-strip"><TrustStripEditor /></RoleRoute>} />
                  <Route path="website/blog" element={<RoleRoute path="/admin/website/blog"><BlogList /></RoleRoute>} />
                  <Route path="website/blog/:id" element={<RoleRoute path="/admin/website/blog"><BlogEditor /></RoleRoute>} />
                  <Route path="website/promotions" element={<RoleRoute path="/admin/website/promotions"><PromotionsEditor /></RoleRoute>} />
                  <Route path="website/deals" element={<RoleRoute path="/admin/website/deals"><DealsAdmin /></RoleRoute>} />
                  <Route path="website/navigation" element={<RoleRoute path="/admin/website/navigation"><NavigationEditor /></RoleRoute>} />
                  <Route path="website/footer" element={<RoleRoute path="/admin/website/footer"><FooterEditor /></RoleRoute>} />
                  <Route path="website/seo" element={<RoleRoute path="/admin/website/seo"><SeoEditor /></RoleRoute>} />

                  <Route path="media" element={<RoleRoute path="/admin/media"><MediaLibrary /></RoleRoute>} />

                  <Route path="merchandising/featured" element={<RoleRoute path="/admin/merchandising/featured"><FeaturedProducts /></RoleRoute>} />
                  <Route path="merchandising/trending" element={<RoleRoute path="/admin/merchandising/trending"><TrendingProducts /></RoleRoute>} />
                  <Route path="merchandising/new-arrivals" element={<RoleRoute path="/admin/merchandising/new-arrivals"><NewArrivalsProducts /></RoleRoute>} />
                  <Route path="merchandising/categories" element={<RoleRoute path="/admin/merchandising/categories"><HomepageCategories /></RoleRoute>} />
                  <Route path="merchandising/recommendations" element={<Navigate to="/admin/merchandising/featured" replace />} />

                  <Route path="products" element={<RoleRoute path="/admin/products"><ProductBrowser /></RoleRoute>} />
                  <Route path="services" element={<RoleRoute path="/admin/services"><ServicesList /></RoleRoute>} />
                  <Route path="services/:id" element={<RoleRoute path="/admin/services"><ServiceEditor /></RoleRoute>} />
                  <Route path="service-enquiries" element={<RoleRoute path="/admin/service-enquiries"><ServiceEnquiries /></RoleRoute>} />
                  <Route path="orders" element={<RoleRoute path="/admin/orders"><AdminOrders /></RoleRoute>} />
                  <Route path="orders/:id" element={<RoleRoute path="/admin/orders"><OrderDetail /></RoleRoute>} />
                  <Route path="payments" element={<RoleRoute path="/admin/payments"><Payments /></RoleRoute>} />
                  <Route path="customers" element={<Navigate to="/admin/orders" replace />} />
                  {/* Old locations kept as redirects so existing bookmarks keep working. */}
                  <Route path="carts" element={<Navigate to="/admin/analytics/carts" replace />} />
                  <Route path="visitors" element={<Navigate to="/admin/analytics/traffic" replace />} />

                  <Route path="analytics/store" element={<Navigate to="/admin/analytics" replace />} />
                  <Route path="analytics" element={<AnalyticsShell />}>
                    <Route index element={<RoleRoute path="/admin/analytics"><AnalyticsOverview /></RoleRoute>} />
                    <Route path="traffic" element={<RoleRoute path="/admin/analytics/traffic"><AnalyticsTraffic /></RoleRoute>} />
                    <Route path="pages" element={<RoleRoute path="/admin/analytics/pages"><AnalyticsPages /></RoleRoute>} />
                    <Route path="products" element={<RoleRoute path="/admin/analytics/products"><AnalyticsProducts /></RoleRoute>} />
                    <Route path="carts" element={<RoleRoute path="/admin/analytics/carts"><AnalyticsCarts /></RoleRoute>} />
                    <Route path="conversion" element={<RoleRoute path="/admin/analytics/conversion"><AnalyticsConversion /></RoleRoute>} />
                    <Route path="search" element={<RoleRoute path="/admin/analytics/search"><AnalyticsSearch /></RoleRoute>} />
                    <Route path="recommendations" element={<RoleRoute path="/admin/analytics/recommendations"><AnalyticsRecommendations /></RoleRoute>} />
                    <Route path="geography" element={<RoleRoute path="/admin/analytics/geography"><AnalyticsGeography /></RoleRoute>} />
                    <Route path="acquisition" element={<RoleRoute path="/admin/analytics/acquisition"><AnalyticsAcquisition /></RoleRoute>} />
                  </Route>

                  <Route path="dealers" element={<RoleRoute path="/admin/dealers"><DealersList /></RoleRoute>} />
                  <Route path="dealers/new" element={<RoleRoute path="/admin/dealers"><DealerNew /></RoleRoute>} />
                  <Route path="dealers/:id" element={<RoleRoute path="/admin/dealers"><DealerDetail /></RoleRoute>}>
                    <Route index element={<Navigate to="overview" replace />} />
                    <Route path="overview" element={<DealerOverview />} />
                    <Route path="catalog" element={<DealerCatalog />} />
                    <Route path="branding" element={<DealerBranding />} />
                    <Route path="access" element={<DealerAccess />} />
                    <Route path="orders" element={<DealerOrdersTab />} />
                    <Route path="products" element={<RoleRoute path="/admin/dealer-products"><DealerProducts /></RoleRoute>} />
                    <Route path="activity" element={<DealerActivity />} />
                  </Route>
                  <Route path="dealer-orders" element={<RoleRoute path="/admin/dealer-orders"><AllDealerOrders /></RoleRoute>} />
                  <Route path="dealer-products" element={<RoleRoute path="/admin/dealer-products"><DealerProductRequests /></RoleRoute>} />
                  <Route path="recycle-bin" element={<RoleRoute path="/admin/recycle-bin"><RecycleBin /></RoleRoute>} />
                  <Route path="dealer-support" element={<RoleRoute path="/admin/dealer-support"><DealerSupportRequests /></RoleRoute>} />

                  <Route path="reviews" element={<RoleRoute path="/admin/reviews"><AdminReviews /></RoleRoute>} />
                  <Route path="contact" element={<RoleRoute path="/admin/contact"><AdminContact /></RoleRoute>} />

                  <Route path="system/integrations" element={<RoleRoute path="/admin/system/integrations"><Integrations /></RoleRoute>} />
                  {/* Folded into the new Payments page (filter by Odoo sync state) — old bookmarks redirect. */}
                  <Route path="system/odoo-sync" element={<Navigate to="/admin/payments" replace />} />
                  <Route path="system/email" element={<RoleRoute path="/admin/system/email"><EmailDelivery /></RoleRoute>} />
                  <Route path="odoo/status" element={<Navigate to="/admin/system/integrations" replace />} />
                  <Route path="settings" element={<RoleRoute path="/admin/settings"><AppearanceSettings /></RoleRoute>} />
                  <Route path="settings/users" element={<RoleRoute path="/admin/settings/users"><AdminUsers /></RoleRoute>} />
                  <Route path="settings/security" element={<RoleRoute path="/admin/settings/security"><Security /></RoleRoute>} />
                  <Route path="settings/activity" element={<RoleRoute path="/admin/settings/activity"><ActivityLog /></RoleRoute>} />
                </Route>

                <Route element={<Layout />}>
                  <Route index element={<Home />} />
                  <Route path="shop" element={<Shop />} />
                  <Route path="product/:slug" element={<ProductDetail />} />
                  <Route path="services" element={<Services />} />
                  <Route path="service/:slug" element={<ServiceDetail />} />
                  <Route path="about" element={<About />} />
                  <Route path="brands" element={<Brands />} />
                  <Route path="deals" element={<Deals />} />
                  <Route path="cars" element={<CarModels />} />
                  <Route path="cars/:slug" element={<CarModelPage />} />
                  <Route path="faq" element={<Faq />} />
                  <Route path="blog" element={<Blog />} />
                  <Route path="blog/:slug" element={<BlogPost />} />
                  <Route path="contact" element={<Contact />} />
                  <Route path="cart" element={<Cart />} />
                  {/* Guest checkout (spec #10-11): no RequireAuth — Checkout.tsx itself branches on
                      whether a session exists. OrderConfirmation reads router state first (works for
                      a guest, who has no session to RLS-fetch the order back with). */}
                  <Route path="checkout" element={<CheckoutRedirect />} />
                  <Route path="order/:id" element={<OrderConfirmation />} />
                  <Route path="login" element={<Login />} />
                  <Route path="signup" element={<Signup />} />
                  <Route path="forgot-password" element={<ForgotPassword />} />
                  <Route path="reset-password" element={<ResetPassword />} />
                  <Route path="account" element={<RequireAuth><AccountLayout /></RequireAuth>}>
                    <Route index element={<AccountOverview />} />
                    <Route path="orders" element={<AccountOrders />} />
                    <Route path="orders/:id" element={<AccountOrderDetail />} />
                    <Route path="returns" element={<AccountReturns />} />
                    <Route path="addresses" element={<AccountAddresses />} />
                    <Route path="profile" element={<AccountProfile />} />
                  </Route>
                  <Route path="terms" element={<Terms />} />
                  <Route path="refund-policy" element={<RefundPolicy />} />
                  <Route path="policies/shipping" element={<ShippingPolicy />} />
                  <Route path="policies/returns" element={<ReturnsPolicy />} />
                  <Route path="policies/privacy" element={<PrivacyPolicy />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
              </Suspense>
            </BrowserRouter>
          </AdminToastProvider>
        </CartProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
