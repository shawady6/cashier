import {
  BarChart3,
  Building2,
  LayoutDashboard,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Tags,
  Truck,
  Users,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** رقم المرحلة التي يتم فيها تنفيذ الصفحة (0 = جاهزة الآن) */
  phase: number;
  /** يظهر لو المستخدم يملك أيًا من هذه الصلاحيات (بدونها: لأي مسجّل). الفرض الفعلي في Rust. */
  anyOf?: string[];
}

export const navItems: NavItem[] = [
  { path: "/", label: "الرئيسية", icon: LayoutDashboard, phase: 0, anyOf: ["reports"] },
  { path: "/pos", label: "الكاشير", icon: ShoppingCart, phase: 2, anyOf: ["sell"] },
  { path: "/products", label: "المنتجات", icon: Package, phase: 1 },
  { path: "/categories", label: "التصنيفات", icon: Tags, phase: 1 },
  { path: "/sales", label: "المبيعات", icon: Receipt, phase: 2, anyOf: ["sell"] },
  { path: "/inventory", label: "المخزون", icon: Warehouse, phase: 3, anyOf: ["inventory"] },
  { path: "/purchases", label: "المشتريات", icon: Truck, phase: 3, anyOf: ["purchases"] },
  { path: "/suppliers", label: "الموردون", icon: Building2, phase: 3, anyOf: ["purchases"] },
  { path: "/customers", label: "العملاء", icon: Users, phase: 4, anyOf: ["customers"] },
  { path: "/expenses", label: "المصروفات والخزينة", icon: Wallet, phase: 4, anyOf: ["shifts", "expenses", "cash_drawer"] },
  { path: "/reports", label: "التقارير", icon: BarChart3, phase: 5, anyOf: ["reports"] },
  { path: "/settings", label: "الإعدادات", icon: Settings, phase: 0 },
];
