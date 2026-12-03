import { Lock, LogOut, Moon, Sun } from "lucide-react";
import { useEffect, useMemo } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { navItems, applyNavOrder } from "../app/navigation";
import ErrorBoundary from "../components/ErrorBoundary";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { usePrefsStore } from "../store/prefsStore";

export default function MainLayout() {
  const { pathname } = useLocation();
  const theme = useSettingsStore((s) => s.settings.theme ?? "light");
  const update = useSettingsStore((s) => s.update);
  const session = useAuthStore((s) => s.session);
  const lock = useAuthStore((s) => s.lock);
  const logout = useAuthStore((s) => s.logout);
  const prefsLoaded = usePrefsStore((s) => s.loaded);
  const loadPrefs = usePrefsStore((s) => s.load);
  const clearPrefs = usePrefsStore((s) => s.clear);
  // ملاحظة مهمة: لا تستدعِ دالة تُرجع مصفوفة/كائن جديد داخل الـ selector نفسه
  // (مثل `(s) => s.navOrder()`) — هذا يكسر عقد ثبات الـ snapshot في React
  // ويُسبب تحديثًا لا نهائيًا (شاشة سوداء). لذلك نقرأ النص الخام (مستقر) هنا
  // ونحوّله بـ useMemo في المكوّن فقط.
  const navOrderRaw = usePrefsStore((s) => s.prefs.nav_order);

  useEffect(() => {
    if (session?.userId) void loadPrefs();
    else clearPrefs();
  }, [session?.userId, loadPrefs, clearPrefs]);

  const navOrder = useMemo<string[] | null>(() => {
    if (!navOrderRaw) return null;
    try {
      const arr = JSON.parse(navOrderRaw);
      return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : null;
    } catch {
      return null;
    }
  }, [navOrderRaw]);

  const allowedUnordered = useMemo(
    () => navItems.filter((i) => !i.anyOf || i.anyOf.some((p) => session?.permissions.includes(p))),
    [session?.permissions],
  );
  const allowed = useMemo(
    () => applyNavOrder(allowedUnordered, prefsLoaded ? navOrder : null),
    [allowedUnordered, prefsLoaded, navOrder],
  );
  const current = navItems.find((i) => i.path === pathname);

  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-e border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        <div className="px-5 py-5">
          <span className="text-lg font-bold text-navy-900 dark:text-white">حِسبة</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {allowed.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${
                  isActive
                    ? "bg-teal-50 font-semibold text-teal-700 dark:bg-teal-900/40 dark:text-teal-200"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
                }`
              }
            >
              <item.icon size={18} aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3 dark:border-slate-700 dark:bg-slate-800">
          <h1 className="text-base font-semibold">{current?.label ?? "حِسبة"}</h1>
          <div className="flex items-center gap-2">
          {session && (
            <>
              <span className="text-sm text-slate-600 dark:text-slate-300" data-testid="current-user">
                {session.displayName} <span className="text-xs text-slate-400">({session.roleName})</span>
              </span>
              <button type="button" onClick={() => void lock()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700" aria-label="قفل التطبيق" title="قفل التطبيق">
                <Lock size={18} />
              </button>
              <button type="button" onClick={() => void logout()} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700" aria-label="تسجيل الخروج" title="تسجيل الخروج">
                <LogOut size={18} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void update("theme", theme === "dark" ? "light" : "dark")}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            aria-label={theme === "dark" ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن"}
          >
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6">
          <ErrorBoundary resetKey={pathname} fullScreen={false}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
