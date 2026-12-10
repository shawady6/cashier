import { useCallback, useEffect, useState } from "react";
import Alert from "../../components/Alert";
import { btnPrimary, inputClass } from "../../components/ui";
import { formatDateTime } from "../../lib/format";
import { api, type AuditRow, type UserRecord } from "../../services/api";

const EVENT_LABEL: Record<string, string> = {
  login: "دخول",
  login_failed: "دخول فاشل",
  logout: "خروج",
  unlock: "فتح القفل",
  unlock_failed: "فشل فتح القفل",
  owner_setup: "إنشاء المالك",
  owner_recovered: "استعادة المالك",
  recovery_failed: "استعادة فاشلة",
  recovery_rotated: "مفتاح استعادة جديد",
  password_changed: "تغيير باسورد",
  password_change_failed: "تغيير باسورد فاشل",
  password_reset: "إعادة تعيين باسورد",
  pin_set: "تعيين PIN",
  pin_cleared: "حذف PIN",
  user_created: "إنشاء مستخدم",
  user_updated: "تعديل مستخدم",
  user_activated: "تفعيل مستخدم",
  user_deactivated: "تعطيل مستخدم",
  role_saved: "حفظ دور",
  role_deleted: "حذف دور",
  setting_changed: "تغيير إعداد",
  discount: "خصم",
  discount_override: "خصم بموافقة مدير",
  return: "مرتجع",
  return_override: "مرتجع بموافقة مدير",
  override_failed: "موافقة مدير فاشلة",
  override_denied: "موافقة مدير مرفوضة",
  backup_created: "نسخة احتياطية",
  backup_deleted: "حذف نسخة",
  backup_restore_requested: "طلب استعادة نسخة",
  drawer_opened: "فتح الدرج يدويًا",
  update_install_requested: "تثبيت تحديث",
  cash_entry: "حركة درج يدوية",
  expense_voided: "إلغاء مصروف",
};

export default function AuditSection() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [userId, setUserId] = useState("");
  const [event, setEvent] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [failures, setFailures] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(
        await api.listAudit({
          userId: userId || undefined,
          event: event || undefined,
          // التاريخ بيتبعت زي ما هو (YYYY-MM-DD محلي) والباك إند بيقارنه بتوقيت الجهاز
          // المحلي، مش UTC — عشان فلتر "اليوم" ميفوّتش أو يضيف أحداث من يوم تاني.
          from: from || undefined,
          to: to || undefined,
          onlyFailures: failures,
          limit: 500,
        }),
      );
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }, [userId, event, from, to, failures]);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    api.listUsers().then(setUsers).catch(() => undefined);
  }, []);

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">السجل للقراءة فقط؛ لا يمكن تعديله أو حذفه من أي مكان.</p>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="grid gap-2 md:grid-cols-5">
        <select aria-label="المستخدم" className={inputClass} value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">كل المستخدمين</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.displayName}</option>
          ))}
        </select>
        <select aria-label="الحدث" className={inputClass} value={event} onChange={(e) => setEvent(e.target.value)}>
          <option value="">كل الأحداث</option>
          {Object.entries(EVENT_LABEL).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
        <input aria-label="من تاريخ" type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
        <input aria-label="إلى تاريخ" type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={failures} onChange={(e) => setFailures(e.target.checked)} /> الفاشلة فقط
        </label>
      </div>
      <button className={btnPrimary} onClick={() => void load()}>تحديث</button>
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-white text-slate-500 dark:bg-slate-800">
            <tr>
              <th className="py-2 text-start">الوقت</th>
              <th className="text-start">المستخدم</th>
              <th className="text-start">الحدث</th>
              <th className="text-start">التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-t border-slate-100 dark:border-slate-700 ${r.success ? "" : "text-red-700"}`}>
                <td className="whitespace-nowrap py-1.5 text-xs">{formatDateTime(r.createdAt)}</td>
                <td>{r.username || "—"}</td>
                <td>{EVENT_LABEL[r.event] ?? r.event}{r.approvedBy ? " ✓" : ""}</td>
                <td className="text-xs text-slate-600 dark:text-slate-300">{r.detail}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={4} className="py-6 text-center text-slate-400">لا توجد أحداث</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
