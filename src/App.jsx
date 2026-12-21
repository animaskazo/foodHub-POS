import ReviewView from './pages/ReviewView';
import { BrowserRouter, Routes, Route, Navigate, RouterProvider, createBrowserRouter, useLocation } from 'react-router-dom';
import React, { useMemo } from 'react';
import Layout from './components/Layout';
import CatalogManager from './pages/CatalogManager';
import IngredientsManager from './pages/IngredientsManager';
import CreateProductView from './pages/CreateProductView';
import CategoriesList from './pages/CategoriesList';
import CreateCategoryView from './pages/CreateCategoryView';
import InventoryManager from './pages/InventoryManager';
import PosView from './pages/PosView';
import KitchenView from './pages/KitchenView';
import LoginView from './pages/LoginView';
import SignupView from './pages/SignupView';
import SuperAdminView from './pages/SuperAdminView';
import DashboardView from './pages/DashboardView';
import SubscriptionView from './pages/SubscriptionView';
import SubscriptionPlansAdmin from './pages/SubscriptionPlansAdmin';
import DeliverySettingsView from './pages/DeliverySettingsView';
import ShiftsSettingsView from './pages/ShiftsSettingsView';
import TablesSettingsView from './pages/TablesSettingsView';
import GeneralSettings from './pages/settings/GeneralSettings';
import HoursSettings from './pages/settings/HoursSettings';
import TeamSettings from './pages/settings/TeamSettings';
import PrintersSettings from './pages/settings/PrintersSettings';
import PaymentsSettings from './pages/settings/PaymentsSettings';
import CouponsSettings from './pages/settings/CouponsSettings';
import EmailsSettings from './pages/settings/EmailsSettings';
import ReviewsSettings from './pages/settings/ReviewsSettings';
import SettingsOverview from './pages/settings/SettingsOverview';
import { legacySettingsTarget } from './components/settings/settingsNav';
import OrderView from './pages/OrderView';
import CustomersView from './pages/CustomersView';
import MarketingView from './pages/MarketingView';
import MarketingCampaignView from './pages/MarketingCampaignView';
import UnsubscribeView from './pages/UnsubscribeView';
import ExpensesView from './pages/ExpensesView';
import ConversationsView from './pages/ConversationsView';
import ReportsView from './pages/ReportsView';
import SubscriptionConfirmation from './components/public/SubscriptionConfirmation';
import { AuthProvider, useAuth } from './components/AuthContext';
import UpdatePasswordView from './pages/UpdatePasswordView';
import ForgotPasswordView from './pages/ForgotPasswordView';
import ProtectedRoute from './components/ProtectedRoute';
import SupportCenter from './components/support/SupportCenter';
import SeoNoIndex from './components/SeoNoIndex';
import { Toaster } from './components/ui/Toaster';
import { getTenantSlug } from './utils/tenant';

// Páginas de Configuración: /settings/<sección>. Todas requieren rol de administración.
const SETTINGS_PAGES = {
  general: GeneralSettings,
  hours: HoursSettings,
  team: TeamSettings,
  payments: PaymentsSettings,
  coupons: CouponsSettings,
  shifts: ShiftsSettingsView,
  delivery: DeliverySettingsView,
  tables: TablesSettingsView,
  printers: PrintersSettings,
  emails: EmailsSettings,
  reviews: ReviewsSettings,
};

// Redirige URLs anteriores (/settings?tab=…, /delivery, /tables, /shifts-settings).
function LegacySettingsRedirect() {
  const location = useLocation();
  return <Navigate to={legacySettingsTarget(location.pathname, location.search) || '/settings'} replace />;
}

// /settings muestra la vista inicial; /settings?tab=… (URL antigua) redirige a su sección.
function SettingsIndex() {
  const location = useLocation();
  return legacySettingsTarget(location.pathname, location.search)
    ? <LegacySettingsRedirect />
    : <ProtectedRoute requireAdmin={true}><SettingsOverview /></ProtectedRoute>;
}

function App() {
  const tenantSlug = useMemo(() => getTenantSlug(), []);

  React.useEffect(() => {
    const handleGlobalFocus = (e) => {
      const target = e.target;
      if (!target || target.tagName !== 'INPUT') return;

      const isNumeric =
        target.type === 'number' ||
        target.inputMode === 'numeric' ||
        target.inputMode === 'decimal' ||
        target.getAttribute('type') === 'number';

      if (isNumeric) {
        setTimeout(() => {
          if (document.activeElement === target) {
            target.select?.();
          }
        }, 10);
      }
    };

    document.addEventListener('focusin', handleGlobalFocus);
    return () => document.removeEventListener('focusin', handleGlobalFocus);
  }, []);

  if (tenantSlug) {
    // Subdominio de tienda (ej. sushiwok.foodhub.work): solo el storefront.
    return (
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<OrderView />} />
            <Route path="/order/:slug" element={<OrderView />} />
        <Route path="/review/:token" element={<ReviewView />} />
            <Route path="/unsubscribe/:token" element={<UnsubscribeView />} />
            <Route path="*" element={<OrderView />} />
          </Routes>
          <Toaster position="bottom-right" richColors expand={false} offset="80px" />
        </BrowserRouter>
      </AuthProvider>
    );
  }

  return (
    <AuthProvider>
      <AdminRouter />
    </AuthProvider>
  );
}

// Router de datos (permite useBlocker para avisar al salir con cambios sin guardar).
// Se crea solo en el dominio de administración, una vez por carga.
let adminRouter;
function AdminRouter() {
  adminRouter ??= createBrowserRouter([{ path: '*', element: <AdminRoutes /> }]);
  return <RouterProvider router={adminRouter} />;
}

function AdminRoutes() {
  return (
    <>
        <SeoNoIndex />
        <Routes>
        <Route path="/" element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }>
          <Route index element={<ProtectedRoute requireAdmin={true}><DashboardView /></ProtectedRoute>} />
          <Route path="subscription" element={<ProtectedRoute><SubscriptionView /></ProtectedRoute>} />
          <Route path="subscription-plans" element={<ProtectedRoute requireSuperAdmin={true}><SubscriptionPlansAdmin /></ProtectedRoute>} />
          <Route path="superadmin" element={
            <ProtectedRoute requireSuperAdmin={true}>
              <SuperAdminView />
            </ProtectedRoute>
          } />
          <Route path="categories" element={<ProtectedRoute requireAdmin={true}><CategoriesList /></ProtectedRoute>} />
          <Route path="ingredients" element={<ProtectedRoute requireAdmin={true}><IngredientsManager /></ProtectedRoute>} />
          <Route path="inventory" element={<ProtectedRoute requireAdmin={true}><InventoryManager /></ProtectedRoute>} />
          <Route path="products" element={<ProtectedRoute requireAdmin={true}><CatalogManager /></ProtectedRoute>} />
          <Route path="settings">
            <Route index element={<SettingsIndex />} />
            {Object.entries(SETTINGS_PAGES).map(([key, Page]) => (
              <Route key={key} path={key} element={<ProtectedRoute requireAdmin={true}><Page /></ProtectedRoute>} />
            ))}
            <Route path="*" element={<Navigate to="/settings" replace />} />
          </Route>
          <Route path="delivery" element={<LegacySettingsRedirect />} />
          <Route path="shifts-settings" element={<LegacySettingsRedirect />} />
          <Route path="tables" element={<LegacySettingsRedirect />} />
          <Route path="customers" element={<ProtectedRoute requireAdmin={true}><CustomersView /></ProtectedRoute>} />
          <Route path="marketing" element={<ProtectedRoute requireAdmin={true}><MarketingView /></ProtectedRoute>} />
          <Route path="marketing/:id" element={<ProtectedRoute requireAdmin={true}><MarketingCampaignView /></ProtectedRoute>} />
          <Route path="expenses" element={<ProtectedRoute requireAdmin={true}><ExpensesView /></ProtectedRoute>} />
          <Route path="conversations" element={<ProtectedRoute requireAdmin={true}><ConversationsView /></ProtectedRoute>} />
          <Route path="reports" element={<ProtectedRoute requireAdmin={true}><ReportsView /></ProtectedRoute>} />
        </Route>
        
        {/* Full-screen Modals & Views (Outside Layout) */}
        <Route path="/login" element={<LoginView />} />
        <Route path="/signup" element={<SignupView />} />
        <Route path="/forgot-password" element={<ForgotPasswordView />} />
        <Route path="/update-password" element={<UpdatePasswordView />} />
        <Route path="/pos" element={<PosView />} />
        <Route path="/kitchen" element={<KitchenView />} />
        <Route path="/order/:slug" element={<OrderView />} />
        <Route path="/review/:token" element={<ReviewView />} />
        <Route path="/unsubscribe/:token" element={<UnsubscribeView />} />
        <Route path="/subscription-confirmation" element={<SubscriptionConfirmation />} />
        <Route path="/categories/:id" element={<CreateCategoryView />} />
        <Route path="/products/:id" element={<CreateProductView />} />
        </Routes>
        <SupportCenter />
        <Toaster position="bottom-right" richColors expand={false} offset="80px" />
    </>
  );
}

export default App;
