import { useEffect, useState } from "react";
import { api, type AppInfo, type DbHealth } from "../../services/api";

/** معلومات تقنية للدعم والصيانة. */
export default function AboutSection() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [health, setHealth] = useState<DbHealth | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.getAppInfo(), api.getDbHealth()])
      .then(([i, h]) => {
        setInfo(i);
        setHealth(h);
      })
      .catch((e) => setError(String(e)));
  }, []);

  /** تقني/إنجليزي (رقم إصدار، مسار، إلخ): يُعرض LTR صراحة حتى لا تُقلب حروفه ورموزه داخل الصفحة العربية. */
  const rows: [string, string, boolean][] = [
    ["إصدار البرنامج", info?.appVersion ?? "…", true],
    ["إصدار SQLite", health?.sqliteVersion ?? "…", true],
    ["وضع السجل (Journal)", health?.journalMode ?? "…", true],
    ["المفاتيح الأجنبية", health ? (health.foreignKeys ? "مفعّلة" : "غير مفعّلة") : "…", false],
    ["تحديثات قاعدة البيانات المطبّقة", String(health?.appliedMigrations ?? "…"), false],
    ["مجلد البيانات", info?.dataDir ?? "…", true],
  ];

  return (
    <>
      <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-900/40">
        <div className="text-xs text-slate-500 dark:text-slate-400">تطوير</div>
        <div className="font-semibold">م/ إبراهيم السعيد الشوادي</div>
      </div>
      {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">تعذّر قراءة حالة النظام: {error}</div>}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {rows.map(([k, v, ltr]) => (
          <div key={k}>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{k}</dt>
            {ltr ? (
              <dd className="break-all text-end font-medium" dir="ltr">{v}</dd>
            ) : (
              <dd className="break-all font-medium">{v}</dd>
            )}
          </div>
        ))}
      </dl>
    </>
  );
}
