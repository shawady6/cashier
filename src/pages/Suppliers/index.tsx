import { FileText, Pencil, Plus, Printer, Truck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Alert from "../../components/Alert";
import Badge from "../../components/Badge";
import Modal from "../../components/Modal";
import PageHeader from "../../components/PageHeader";
import IconBtn, { IconBtnRow } from "../../components/IconBtn";
import { btnGhost, btnPrimary, cardClass, inputClass, toneBadgeClass } from "../../components/ui";
import { formatDateTime, formatMoney } from "../../lib/format";
import { api, type Supplier, type SupplierInput, type SupplierStatement } from "../../services/api";

const empty: SupplierInput = { nameAr: "", phone: "", address: "", notes: "", isActive: true };
const kindLabel = { purchase: "فاتورة شراء", payment: "سداد", return: "مرتجع" } as const;

export default function SuppliersPage() {
  const [rows, setRows] = useState<Supplier[]>([]);
  const [edit, setEdit] = useState<SupplierInput | null>(null);
  const [stmt, setStmt] = useState<SupplierStatement | null>(null);
  const [q, setQ] = useState("");
  const [debtorsOnly, setDebtorsOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.listSuppliers().then(setRows).catch((e) => setError(String(e)));
  }, []);
  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((s) => {
      if (debtorsOnly && s.balanceMinor <= 0) return false;
      if (!needle) return true;
      return s.nameAr.toLowerCase().includes(needle) || s.phone.toLowerCase().includes(needle);
    });
  }, [rows, q, debtorsOnly]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    try {
      await api.saveSupplier(edit);
      setEdit(null);
      setError(null);
      load();
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <div className="max-w-5xl">
      <PageHeader title="الموردون" description="بيانات الموردين والمبالغ المستحقة لهم (محسوبة من فواتير الشراء والمرتجعات والدفعات)." />
      {error && <Alert kind="error">{error}</Alert>}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button className={btnPrimary} onClick={() => { setError(null); setEdit(empty); }}>
          <Plus size={16} /> مورد جديد
        </button>
        <input className={`${inputClass} w-56`} placeholder="بحث بالاسم أو الهاتف..." value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={debtorsOnly} onChange={(e) => setDebtorsOnly(e.target.checked)} /> المستحق لهم فقط
        </label>
      </div>
      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr>
              <th className="p-3 text-start">الاسم</th>
              <th className="p-3 text-start">الهاتف</th>
              <th className="p-3 text-start">المستحق له</th>
              <th className="p-3 text-start">الحالة</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="p-10 text-center text-slate-400">
                <span className={`mx-auto mb-2 flex size-11 items-center justify-center rounded-full ${toneBadgeClass.slate}`}><Truck size={20} /></span>
                لا يوجد موردون مطابقون.
              </td></tr>
            )}
            {filtered.map((s) => (
              <tr key={s.id} className="border-t border-slate-100 dark:border-slate-700">
                <td className="p-3">{s.nameAr}</td>
                <td className="p-3 text-end" dir="ltr">{s.phone}</td>
                <td className={`p-3 font-semibold ${s.balanceMinor > 0 ? "text-red-600" : ""}`}>{formatMoney(s.balanceMinor)}</td>
                <td className="p-3">{s.isActive ? <Badge tone="teal">نشط</Badge> : <Badge tone="slate">موقوف</Badge>}</td>
                <td className="p-3 text-end">
                  <IconBtnRow>
                    <IconBtn label="كشف حساب" onClick={() => { setError(null); api.supplierStatement(s.id).then(setStmt).catch((e) => setError(String(e))); }}>
                      <FileText size={16} />
                    </IconBtn>
                    <IconBtn label="تعديل البيانات" onClick={() => { setError(null); setEdit({ id: s.id, nameAr: s.nameAr, phone: s.phone, address: s.address, notes: s.notes, isActive: s.isActive }); }}>
                      <Pencil size={16} />
                    </IconBtn>
                  </IconBtnRow>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && (
        <Modal title={edit.id ? "تعديل مورد" : "مورد جديد"} onClose={() => setEdit(null)}>
          <form onSubmit={save} className="space-y-3">
            {error && <Alert kind="error">{error}</Alert>}
            <label className="block text-sm">الاسم
              <input className={`${inputClass} mt-1`} value={edit.nameAr} onChange={(e) => setEdit({ ...edit, nameAr: e.target.value })} autoFocus />
            </label>
            <label className="block text-sm">الهاتف
              <input className={`${inputClass} mt-1`} dir="ltr" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
            </label>
            <label className="block text-sm">العنوان
              <input className={`${inputClass} mt-1`} value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} />
            </label>
            <label className="block text-sm">ملاحظات
              <textarea className={`${inputClass} mt-1`} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> نشط
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setEdit(null)}>إلغاء</button>
              <button className={btnPrimary}>حفظ</button>
            </div>
          </form>
        </Modal>
      )}

      {stmt && (
        <Modal
          title={`كشف حساب ${stmt.supplier.nameAr}`}
          onClose={() => setStmt(null)}
          wide
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setStmt(null)}>إغلاق</button>
              <button type="button" className={btnPrimary} onClick={() => window.print()}><Printer size={16} /> طباعة</button>
            </div>
          }
        >
          <div className="doc-print">
            <div className="mb-3 hidden print:block">
              <h3 className="text-lg font-bold">كشف حساب {stmt.supplier.nameAr}</h3>
              <p className="text-sm text-slate-500" dir="ltr">{formatDateTime(new Date().toISOString())}</p>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr><th className="p-2 text-start">التاريخ</th><th className="p-2 text-start">البيان</th><th className="p-2 text-start">مدين</th><th className="p-2 text-start">دائن</th><th className="p-2 text-start">الرصيد</th></tr></thead>
              <tbody>
                {stmt.rows.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-slate-400">لا توجد حركات.</td></tr>}
                {stmt.rows.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100 dark:border-slate-700">
                    <td className="p-2 text-end" dir="ltr">{formatDateTime(r.date)}</td>
                    <td className="p-2">{kindLabel[r.kind]} <span dir="ltr" className="text-slate-400">{r.refNo}</span></td>
                    <td className="p-2">{r.debitMinor ? formatMoney(r.debitMinor) : ""}</td>
                    <td className="p-2">{r.creditMinor ? formatMoney(r.creditMinor) : ""}</td>
                    <td className="p-2 font-semibold">{formatMoney(r.balanceMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
}
