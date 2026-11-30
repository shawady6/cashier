import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState } from "react";
import { navItems, applyNavOrder, type NavItem } from "../../app/navigation";
import { useAuthStore } from "../../store/authStore";
import { usePrefsStore } from "../../store/prefsStore";

/**
 * ترتيب عناصر القائمة الجانبية — خاص بالمستخدم الحالي فقط، ويُحفظ في الخادم (user_preferences).
 * نُقلت هذه الأداة من أعلى القائمة الجانبية إلى هنا حتى لا يُعبث بها عرضًا أثناء العمل.
 */
export default function NavOrderSection() {
  const session = useAuthStore((s) => s.session);
  const navOrderRaw = usePrefsStore((s) => s.prefs.nav_order);
  const setNavOrder = usePrefsStore((s) => s.setNavOrder);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
  const [localOrder, setLocalOrder] = useState<NavItem[] | null>(null);
  const allowed = localOrder ?? applyNavOrder(allowedUnordered, navOrder);

  async function move(index: number, dir: -1 | 1) {
    const next = [...allowed];
    const j = index + dir;
    if (j < 0 || j >= next.length) return;
    [next[index], next[j]] = [next[j], next[index]];
    setLocalOrder(next);
    setSaving(true);
    setErr(null);
    try {
      await setNavOrder(next.map((i) => i.path));
    } catch (e) {
      setErr(String(e));
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    setLocalOrder(allowedUnordered);
    setSaving(true);
    setErr(null);
    try {
      await setNavOrder([]);
    } catch (e) {
      setErr(String(e));
    } finally {
      setSaving(false);
      setLocalOrder(null);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        رتّب عناصر القائمة الجانبية حسب ما يناسب عملك. الترتيب خاص بحسابك فقط ولا يؤثر على باقي المستخدمين.
      </p>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
        {allowed.map((item, i) => (
          <div key={item.path} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
            <item.icon size={18} aria-hidden />
            <span className="flex-1">{item.label}</span>
            <button
              type="button"
              aria-label="تحريك لأعلى"
              disabled={i === 0 || saving}
              onClick={() => void move(i, -1)}
              className="rounded p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-700"
            >
              <ArrowUp size={16} />
            </button>
            <button
              type="button"
              aria-label="تحريك لأسفل"
              disabled={i === allowed.length - 1 || saving}
              onClick={() => void move(i, 1)}
              className="rounded p-1 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-700"
            >
              <ArrowDown size={16} />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => void reset()}
        disabled={saving}
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
      >
        إعادة الترتيب الافتراضي
      </button>
    </div>
  );
}
