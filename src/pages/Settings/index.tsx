import { useEffect, useState } from "react";
import AccordionSection from "../../components/AccordionSection";
import PageHeader from "../../components/PageHeader";
import AuditSection from "./AuditSection";
import SecuritySection from "./SecuritySection";
import UsersSection from "./UsersSection";
import { useAuthStore } from "../../store/authStore";
import AdvancedSettings from "./AdvancedSettings";
import AboutSection from "./AboutSection";
import BackupSection from "./BackupSection";
import PosSettings from "./PosSettings";
import NavOrderSection from "./NavOrderSection";
import FactoryResetSection from "./FactoryResetSection";
import { api, type BusinessProfile } from "../../services/api";
import { useSettingsStore } from "../../store/settingsStore";

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900";

export default function SettingsPage() {
  const settings = useSettingsStore((s) => s.settings);
  const updateMany = useSettingsStore((s) => s.updateMany);
  const can = useAuthStore((s) => s.can);
  const session = useAuthStore((s) => s.session);
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const [form, setForm] = useState({ store_name: "", store_address: "", store_phone: "", store_tax_number: "" });
  const [openId, setOpenId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem("settings.open");
    } catch {
      return null;
    }
  });
  const toggle = (id: string) => {
    const next = openId === id ? null : id;
    setOpenId(next);
    try {
      if (next) sessionStorage.setItem("settings.open", next);
      else sessionStorage.removeItem("settings.open");
    } catch {
      /* التخزين غير متاح */
    }
  };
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

      <AccordionSection id="account" title="حسابي والأمان" open={openId === "account"} onToggle={toggle}>
        <SecuritySection />
      </AccordionSection>
      <AccordionSection id="nav-order" title="ترتيب القائمة الجانبية" open={openId === "nav-order"} onToggle={toggle}>
        <NavOrderSection />
      </AccordionSection>
      {can("users") && (
        <AccordionSection id="users" title="المستخدمون والصلاحيات" open={openId === "users"} onToggle={toggle}>
          <UsersSection />
        </AccordionSection>
      )}
      {can("audit_view") && (
        <AccordionSection id="audit" title="سجل التدقيق" open={openId === "audit"} onToggle={toggle}>
          <AuditSection />
        </AccordionSection>
      )}

      {can("settings") && (<>
      <AccordionSection id="store" title="بيانات المتجر" open={openId === "store"} onToggle={toggle}>
        <label className="block text-sm">
          اسم المتجر
          <input
            className={`${inputClass} mt-1`}
            value={form.store_name}
            onChange={(e) => setForm({ ...form, store_name: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          العنوان
          <input
            className={`${inputClass} mt-1`}
            value={form.store_address}
            onChange={(e) => setForm({ ...form, store_address: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          الهاتف
          <input
            className={`${inputClass} mt-1`}
            dir="ltr"
            value={form.store_phone}
            onChange={(e) => setForm({ ...form, store_phone: e.target.value })}
          />
        </label>
        <label className="block text-sm">
          الرقم الضريبي (يظهر على الفاتورة المطبوعة إن وُجد)
          <input
            className={`${inputClass} mt-1`}
            dir="ltr"
            value={form.store_tax_number}
            onChange={(e) => setForm({ ...form, store_tax_number: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          onClick={() =>
            void save(
              [
                ["store_name", form.store_name.trim()],
                ["store_address", form.store_address.trim()],
                ["store_phone", form.store_phone.trim()],
                ["store_tax_number", form.store_tax_number.trim()],
              ],
              "تم حفظ بيانات المتجر",
            )
          }
        >
          حفظ بيانات المتجر
        </button>
      </AccordionSection>

      <AccordionSection id="business" title="نوع النشاط" open={openId === "business"} onToggle={toggle}>
        <select
          className={inputClass}
          value={settings.business_profile_code ?? ""}
          onChange={(e) => void save([["business_profile_code", e.target.value]], "تم تغيير نوع النشاط")}
        >
          {profiles.map((p) => (
            <option key={p.code} value={p.code}>
              {p.nameAr}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.allow_negative_stock === "1"}
            onChange={(e) =>
              void save(
                [["allow_negative_stock", e.target.checked ? "1" : "0"]],
                "تم تحديث إعداد المخزون السالب",
              )
            }
          />
          السماح بالبيع عند نفاد المخزون (مخزون سالب)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.qty_discounts_enabled === "1"}
            onChange={(e) =>
              void save(
                [["qty_discounts_enabled", e.target.checked ? "1" : "0"]],
                "تم تحديث إعداد خصم الكمية",
              )
            }
          />
          تفعيل خصم الكمية (تدرّجات سعر حسب الكمية تُضبط من شاشة المنتج)
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>تقريب السعر الافتراضي (للأسعار المحسوبة تلقائيًا من الهامش فقط، تقريب لأعلى دائمًا)</span>
          <select
            className={inputClass}
            value={settings.price_rounding_default ?? "none"}
            onChange={(e) =>
              void save([["price_rounding_default", e.target.value]], "تم تحديث إعداد تقريب السعر")
            }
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
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.require_cash_session === "1"}
            onChange={(e) =>
              void save([["require_cash_session", e.target.checked ? "1" : "0"]], "تم تحديث إعداد وردية الخزينة")
            }
          />
          إلزام فتح وردية خزينة قبل أي بيع أو حركة مالية
        </label>
      </AccordionSection>

      <AccordionSection id="pos" title="الكاشير والإيصال" open={openId === "pos"} onToggle={toggle}>
        <PosSettings />
      </AccordionSection>
      </>)}
      {can("backup") && (
        <AccordionSection id="backup" title="النسخ الاحتياطي والاستعادة" open={openId === "backup"} onToggle={toggle}>
          <BackupSection />
        </AccordionSection>
      )}
      {can("advanced") && (
        <AccordionSection id="advanced" title="إعدادات متقدمة" open={openId === "advanced"} onToggle={toggle}>
          <AdvancedSettings />
        </AccordionSection>
      )}
      {session?.roleId === "role-owner" && (
        <AccordionSection id="factory-reset" title="تصفير بيانات التجربة" open={openId === "factory-reset"} onToggle={toggle}>
          <FactoryResetSection />
        </AccordionSection>
      )}
      <AccordionSection id="about" title="حول البرنامج" open={openId === "about"} onToggle={toggle}>
        <AboutSection />
      </AccordionSection>
    </div>
  );
}
