import { Receipt, Search, Settings2, Store, Users, Wrench, Printer, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import PageHeader from "../../components/PageHeader";
import SettingsGroup from "../../components/SettingsGroup";
import Tabs from "../../components/Tabs";
import AuditSection from "./AuditSection";
import SecuritySection from "./SecuritySection";
import UsersSection from "./UsersSection";
import { useAuthStore } from "../../store/authStore";
import { PrinterPanel, DrawerPanel, ScannerPanel, UpdatesPanel } from "./AdvancedSettings";
import AboutSection from "./AboutSection";
import BackupSection from "./BackupSection";
import PosSettings from "./PosSettings";
import NavOrderSection from "./NavOrderSection";
import FactoryResetSection from "./FactoryResetSection";
import { api, type BusinessProfile } from "../../services/api";
import { useSettingsStore } from "../../store/settingsStore";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900";

// دمجنا 10 أقسام (Accordion طويل) في تبويبات أفقية حسب الاستخدام الفعلي، بدل
// التصنيف القديم (عادي/متقدم) اللي كان بيحط حاجات بيستخدمها التاجر يوميًا (الطابعة،
// السكانر) تحت اسم "متقدم" المخيف. كل الحفظ الفوري (checkboxes/selects) زي ما هو،
// والحقول النصية بقت تتحفظ تلقائيًا عند الخروج من الحقل بدل زرار حفظ منفصل لكل قسم.
// بعد ملاحظة إن تبويب واحد كان بيجمع الكاشير + الطابعة + الدرج + السكانر مع بعض
// (أقسام كتير جوه تبويب واحد)، اتقسم لتبويبين: "الكاشير" لوحده و"الأجهزة" لوحدها،
// وكل تبويب بقى له أيقونة واضحة بدل الاعتماد على الاسم بس.
type TabId = "store" | "pos" | "hardware" | "users" | "maintenance" | "other";

/** فهرس بحث مبسّط: كلمات مفتاحية شائعة لكل إعداد تقود لتبويبه، للمساعدة في إيجاد إعداد معيّن بسرعة. */
const SEARCH_INDEX: { label: string; tab: TabId }[] = [
  { label: "اسم المتجر", tab: "store" },
  { label: "العنوان", tab: "store" },
  { label: "هاتف المتجر", tab: "store" },
  { label: "الرقم الضريبي", tab: "store" },
  { label: "نوع النشاط", tab: "store" },
  { label: "تقريب السعر", tab: "store" },
  { label: "المخزون السالب", tab: "store" },
  { label: "خصم الكمية", tab: "store" },
  { label: "وردية الخزينة", tab: "store" },
  { label: "إعدادات الكاشير", tab: "pos" },
  { label: "الإيصال", tab: "pos" },
  { label: "الطابعة", tab: "hardware" },
  { label: "دُرج الكاش", tab: "hardware" },
  { label: "الباركود سكانر", tab: "hardware" },
  { label: "المستخدمون", tab: "users" },
  { label: "الصلاحيات", tab: "users" },
  { label: "كلمة المرور", tab: "users" },
  { label: "النسخ الاحتياطي والاستعادة", tab: "maintenance" },
  { label: "التحديثات", tab: "maintenance" },
  { label: "سجل التدقيق", tab: "maintenance" },
  { label: "ترتيب القائمة الجانبية", tab: "other" },
  { label: "تصفير بيانات التجربة", tab: "other" },
  { label: "حول البرنامج", tab: "other" },
];

export default function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const updateMany = useSettingsStore((s) => s.updateMany);
  const can = useAuthStore((s) => s.can);
  const session = useAuthStore((s) => s.session);
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const [form, setForm] = useState({ store_name: "", store_address: "", store_phone: "", store_tax_number: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api
      .listBusinessProfiles()
      .then(setProfiles)
      .catch((e) => setMsg({ ok: false, text: String(e) }));
  }, []);

  useEffect(() => {
    setForm({
      store_name: settings.store_name ?? "",
      store_address: settings.store_address ?? "",
      store_phone: settings.store_phone ?? "",
      store_tax_number: settings.store_tax_number ?? "",
    });
  }, [settings.store_name, settings.store_address, settings.store_phone, settings.store_tax_number]);

  // حفظ كل إعداد لوحده كان بيعمل نداء Tauri منفصل لكل مفتاح، فلو واحد فيهم فشل (مثلًا
  // طول نص غير مسموح) كان ممكن يتحفظ البعض ويفضل الباقي قديم من غير ما تتضح الصورة.
  // دلوقتي كل مجموعة بتتحفظ دفعة واحدة (الكل أو ولا حاجة) عبر updateMany.
  async function save(entries: [string, string][], okText: string) {
    try {
      await updateMany(entries);
      setMsg({ ok: true, text: okText });
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  }

  // حقل نصي يتحفظ تلقائيًا لما المستخدم يخرج منه (onBlur)، بدل زرار حفظ منفصل.
  function saveStoreField(key: keyof typeof form, okText: string) {
    const value = form[key].trim();
    if (value === (settings[key] ?? "")) return;
    void save([[key, value]], okText);
  }

  const canSettings = can("settings");
  const canUsers = can("users");
  const canAudit = can("audit_view");
  const canBackup = can("backup");
  const canAdvanced = can("advanced");
  const canOwnerReset = session?.roleId === "role-owner";

  const tabs = useMemo(
    () =>
      [
        canSettings && { id: "store" as const, label: "المتجر والفوترة", icon: Store },
        canSettings && { id: "pos" as const, label: "الكاشير", icon: Receipt },
        canAdvanced && { id: "hardware" as const, label: "الأجهزة", icon: Printer },
        { id: "users" as const, label: "المستخدمون والأمان", icon: Users },
        (canBackup || canAdvanced || canAudit) && { id: "maintenance" as const, label: "الصيانة", icon: Wrench },
        { id: "other" as const, label: "النظام", icon: Settings2 },
      ].filter((t): t is { id: TabId; label: string; icon: LucideIcon } => !!t),
    [canSettings, canAdvanced, canBackup, canAudit],
  );

  const [tab, setTab] = useState<TabId>(() => {
    try {
      return (sessionStorage.getItem("settings.tab") as TabId | null) ?? tabs[0]?.id ?? "users";
    } catch {
      return tabs[0]?.id ?? "users";
    }
  });
  // لو التبويب المحفوظ بقى غير متاح (تغيّرت الصلاحيات)، نرجع لأول تبويب متاح.
  const active = tabs.some((t) => t.id === tab) ? tab : (tabs[0]?.id ?? "users");

  function changeTab(id: TabId) {
    setTab(id);
    try {
      sessionStorage.setItem("settings.tab", id);
    } catch {
      /* التخزين غير متاح */
    }
  }

  // بحث سريع عن اسم إعداد معيّن بدل تقليب التبويبات يدويًا للعثور عليه.
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return SEARCH_INDEX.filter((e) => e.label.includes(q) && tabs.some((t) => t.id === e.tab));
  }, [query, tabs]);

  function jumpTo(tabId: TabId) {
    changeTab(tabId);
    setQuery("");
  }

  return (
    <div className="max-w-3xl space-y-3">
      <PageHeader title="الإعدادات" />
      {msg && (
        <div
          role="status"
          className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-teal-50 text-teal-800" : "bg-red-50 text-red-700"}`}
        >
          {msg.text}
        </div>
      )}

      <div className="relative">
        <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputClass} ps-9`}
          placeholder="دوّر على إعداد (مثلاً: الطابعة، كلمة المرور، النسخ الاحتياطي)…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.length > 0 && (
          <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-md dark:border-slate-700 dark:bg-slate-800">
            {matches.map((m) => (
              <button
                key={m.label}
                type="button"
                className="block w-full px-3 py-2 text-start text-sm hover:bg-slate-50 dark:hover:bg-slate-700"
                onClick={() => jumpTo(m.tab)}
              >
                {m.label}
                <span className="ms-2 text-xs text-slate-400">
                  {tabs.find((t) => t.id === m.tab)?.label}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <Tabs tabs={tabs} value={active} onChange={changeTab} />

      {active === "store" && canSettings && (
        <div className="space-y-4">
          <SettingsGroup title="بيانات المتجر" icon={Store} tone="teal">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                اسم المتجر
                <input
                  className={`${inputClass} mt-1`}
                  value={form.store_name}
                  onChange={(e) => setForm({ ...form, store_name: e.target.value })}
                  onBlur={() => saveStoreField("store_name", "تم حفظ اسم المتجر")}
                />
              </label>
              <label className="block text-sm">
                العنوان
                <input
                  className={`${inputClass} mt-1`}
                  value={form.store_address}
                  onChange={(e) => setForm({ ...form, store_address: e.target.value })}
                  onBlur={() => saveStoreField("store_address", "تم حفظ العنوان")}
                />
              </label>
              <label className="block text-sm">
                الهاتف
                <input
                  className={`${inputClass} mt-1`}
                  dir="ltr"
                  value={form.store_phone}
                  onChange={(e) => setForm({ ...form, store_phone: e.target.value })}
                  onBlur={() => saveStoreField("store_phone", "تم حفظ الهاتف")}
                />
              </label>
              <label className="block text-sm">
                الرقم الضريبي (يظهر على الفاتورة المطبوعة إن وُجد)
                <input
                  className={`${inputClass} mt-1`}
                  dir="ltr"
                  value={form.store_tax_number}
                  onChange={(e) => setForm({ ...form, store_tax_number: e.target.value })}
                  onBlur={() => saveStoreField("store_tax_number", "تم حفظ الرقم الضريبي")}
                />
              </label>
            </div>
          </SettingsGroup>

          <SettingsGroup title="نوع النشاط وقواعد البيع" icon={Wrench} tone="amber">
            <label className="block text-sm">
              نوع النشاط
              <select
                className={`${inputClass} mt-1`}
                value={settings.business_profile_code ?? ""}
                onChange={(e) => void save([["business_profile_code", e.target.value]], "تم تغيير نوع النشاط")}
              >
                {profiles.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.nameAr}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span>تقريب السعر الافتراضي (للأسعار المحسوبة تلقائيًا من الهامش فقط، تقريب لأعلى دائمًا)</span>
              <select
                className={inputClass}
                value={settings.price_rounding_default ?? "none"}
                onChange={(e) => void save([["price_rounding_default", e.target.value]], "تم تحديث إعداد تقريب السعر")}
              >
                <option value="none">بدون تقريب</option>
                <option value="100">لأقرب جنيه</option>
                <option value="50">لأقرب 50 قرش</option>
                <option value="25">لأقرب 25 قرش</option>
              </select>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                يمكن تخصيص هذا الإعداد لمنتج معيّن من شاشة تعديل المنتج.
              </span>
            </label>
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.allow_negative_stock === "1"}
                  onChange={(e) => void save([["allow_negative_stock", e.target.checked ? "1" : "0"]], "تم تحديث إعداد المخزون السالب")}
                />
                السماح بالبيع عند نفاد المخزون (مخزون سالب)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.qty_discounts_enabled === "1"}
                  onChange={(e) => void save([["qty_discounts_enabled", e.target.checked ? "1" : "0"]], "تم تحديث إعداد خصم الكمية")}
                />
                تفعيل خصم الكمية (تدرّجات سعر حسب الكمية تُضبط من شاشة المنتج)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.require_cash_session === "1"}
                  onChange={(e) => void save([["require_cash_session", e.target.checked ? "1" : "0"]], "تم تحديث إعداد وردية الخزينة")}
                />
                إلزام فتح وردية خزينة قبل أي بيع أو حركة مالية
              </label>
            </div>
          </SettingsGroup>
        </div>
      )}

      {active === "pos" && canSettings && (
        <div className="space-y-4">
          <SettingsGroup title="الكاشير والإيصال" icon={Receipt} tone="sky">
            <PosSettings />
          </SettingsGroup>
        </div>
      )}

      {active === "hardware" && canAdvanced && (
        <div className="space-y-4">
          <PrinterPanel />
          <DrawerPanel />
          <ScannerPanel />
        </div>
      )}

      {active === "users" && (
        <div className="space-y-4">
          <SettingsGroup title="حسابي والأمان" icon={Users} tone="violet" collapsible defaultOpen={false}>
            <SecuritySection />
          </SettingsGroup>
          {canUsers && (
            <SettingsGroup title="المستخدمون والصلاحيات" icon={Users} tone="teal" collapsible defaultOpen={false}>
              <UsersSection />
            </SettingsGroup>
          )}
        </div>
      )}

      {active === "maintenance" && (
        <div className="space-y-4">
          {canBackup && (
            <SettingsGroup title="النسخ الاحتياطي والاستعادة" icon={Wrench} tone="emerald" collapsible defaultOpen={false}>
              <BackupSection />
            </SettingsGroup>
          )}
          {canAdvanced && <UpdatesPanel collapsible defaultOpen={false} />}
          {canAudit && (
            <SettingsGroup title="سجل التدقيق" icon={Search} tone="slate" collapsible defaultOpen={false}>
              <AuditSection />
            </SettingsGroup>
          )}
        </div>
      )}

      {active === "other" && (
        <div className="space-y-4">
          <SettingsGroup title="ترتيب القائمة الجانبية" icon={Settings2} tone="sky" collapsible defaultOpen={false}>
            <NavOrderSection />
          </SettingsGroup>
          {canOwnerReset && (
            <SettingsGroup title="تصفير بيانات التجربة" icon={Wrench} tone="rose" collapsible defaultOpen={false}>
              <FactoryResetSection />
            </SettingsGroup>
          )}
          <SettingsGroup title="حول البرنامج" icon={Settings2} tone="slate" collapsible defaultOpen={false}>
            <AboutSection />
          </SettingsGroup>
        </div>
      )}
    </div>
  );
}
