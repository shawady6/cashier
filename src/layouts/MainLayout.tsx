import { ArrowDown, ArrowUp, Check, Lock, LogOut, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { navItems, type NavItem } from "../app/navigation";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { usePrefsStore } from "../store/prefsStore";

/** يطبّق ترتيبًا محفوظًا (مصفوفة مسارات) على قائمة عناصر؛ ما لم يُحفظ له ترتيب يبقى بترتيبه الأصلي في الآخر. */
function applyOrder(items: NavItem[], order: string[] | null): NavItem[] {
  if (!order || order.length === 0) return items;
  const remaining = new Map(items.map((i) => [i.path, i]));
  const ordered: NavItem[] = [];
  for (const p of order) {
    const it = remaining.get(p);
    if (it) {
      ordered.push(it);
      remaining.delete(p);
    }
  }
  for (const it of items) if (remaining.has(it.path)) ordered.push(it);
  return ordered;
}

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
  const navOrder = usePrefsStore((s) => s.navOrder());
  const setNavOrder = usePrefsStore((s) => s.setNavOrder);
  const [editingOrder, setEditingOrder] = useState(false);

  useEffect(() => {
    if (session?.userId) void loadPrefs();
    else clearPrefs();
  }, [session?.userId, loadPrefs, clearPrefs]);

  const allowedUnordered = navItems.filter((i) => !i.anyOf || i.anyOf.some((p) => session?.permissions.includes(p)));
  const allowed = applyOrder(allowedUnordered, prefsLoaded ? navOrder : null);
  const current = navItems.find((i) => i.path === pathname);

  function move(index: number, dir: -1 | 1) {
    const next = [...allowed];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    void setNavOrder(next.map((i) => i.path));
  }

  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-e border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        <div className="flex items-center justify-between px-5 py-5">
          <span className="text-lg font-bold text-navy-900 dark:text-white">نظام نقاط البيع</span>
          <button
            type="button"
            title={editingOrder ? "تم" : "ترتيب القائمة"}
            aria-label={editingOrder ? "تم ترتيب القائمة" : "ترتيب القائمة الجانبية"}
            onClick={() => setEditingOrder((v) => !v)}
            className={`rounded-lg p-1.5 text-xs ${editingOrder ? "bg-teal-600 text-white" : "text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"}`}
          >
            {editingOrder ? <Check size={16} /> : "ترتيب"}
          </button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {allowed.map((item, i) =>
            editingOrder ? (
              <div key={item.path} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 dark:text-slate-300">
                <item.icon size={18} aria-hidden />
                <span className="flex-1">{item.label}</span>
                <button type="button" aria-label="تحريك لأعلى" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-700">
                  <ArrowUp size={16} />
                </button>
                <button type="button" aria-label="تحريك لأسفل" disabled={i === allowed.length - 1} onClick={() => move(i, 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-700">
                  <ArrowDown size={16} />
                </button>
              </div>
            ) : (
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
            ),
          )}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3 dark:border-slate-700 dark:bg-slate-800">
          <h1 className="text-base font-semibold">{current?.label ?? "نظام نقاط البيع"}</h1>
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
          <Outlet />
        </main>
      </div>
    </div>
  );
}
