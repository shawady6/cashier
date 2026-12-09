import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import MainLayout from "../layouts/MainLayout";
import CategoriesPage from "../pages/Categories";
import CustomersPage from "../pages/Customers";
import Dashboard from "../pages/Dashboard";
import TreasuryPage from "../pages/Treasury";
import InventoryPage from "../pages/Inventory";
import PosPage from "../pages/POS";
import ProductsPage from "../pages/Products";
import PurchasesPage from "../pages/Purchases";
import ReportsPage from "../pages/Reports";
import SalesPage from "../pages/Sales";
import SettingsPage from "../pages/Settings";
import SuppliersPage from "../pages/Suppliers";
import { useSettingsStore } from "../store/settingsStore";
import AuthGate from "../pages/Auth/AuthGate";
import { useAuthStore } from "../store/authStore";
import { navItems } from "./navigation";

/** الرئيسية للتقارير؛ غير المخوّل يُحوَّل لأول صفحة مسموحة. */
function Home() {
  const session = useAuthStore((s) => s.session);
  if (session?.permissions.includes("reports")) return <Dashboard />;
  const first = navItems.find((i) => i.path !== "/" && (!i.anyOf || i.anyOf.some((p) => session?.permissions.includes(p))));
  return <Navigate to={first?.path ?? "/settings"} replace />;
}

export default function App() {
  const load = useSettingsStore((s) => s.load);
  const loadPublic = useSettingsStore((s) => s.loadPublic);
  const session = useAuthStore((s) => s.session);

  // قبل الدخول: مظهر عام بس (الوضع الداكن/الفاتح) لرسم شاشة الدخول. بعد الدخول:
  // كل الإعدادات (get_settings بقى يتطلب جلسة، راجع إصلاحات الأمان في المراجعة).
  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    if (session) void load();
  }, [session, load]);

  return (
    <AuthGate>
    <HashRouter>
      <Routes>
        <Route element={<MainLayout />}>
          <Route index element={<Home />} />
          <Route path="pos" element={<PosPage />} />
          <Route path="sales" element={<SalesPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="purchases" element={<PurchasesPage />} />
          <Route path="suppliers" element={<SuppliersPage />} />
          <Route path="customers" element={<CustomersPage />} />
          <Route path="expenses" element={<TreasuryPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
    </AuthGate>
  );
}
