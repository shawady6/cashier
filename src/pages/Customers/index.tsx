import { FileText, Pencil, Plus, Printer, Users, Wallet } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import Alert from "../../components/Alert";
import Badge from "../../components/Badge";
import { useConfirm } from "../../components/ConfirmProvider";
import Modal from "../../components/Modal";
import PageHeader from "../../components/PageHeader";
import IconBtn, { IconBtnRow } from "../../components/IconBtn";
import { btnGhost, btnPrimary, cardClass, inputClass, selectOnFocus, toneBadgeClass } from "../../components/ui";
import { formatDateTime, formatMoney, minorToInput } from "../../lib/format";
import { api, LEDGER_PAYMENT_METHODS, ledgerMethodLabel, type Customer, type CustomerInput, type LedgerPaymentMethod, type Statement } from "../../services/api";

const empty: CustomerInput = { nameAr: "", phone: "", address: "", notes: "", creditLimit: "", isActive: true };
const kindLabel = { sale: "فاتورة آجل", payment: "سداد", return: "مرتجع" } as const;

export default function CustomersPage() {
  const confirm = useConfirm();
  const [rows, setRows] = useState<Customer[]>([]);
  const [edit, setEdit] = useState<CustomerInput | null>(null);
  const [pay, setPay] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<LedgerPaymentMethod>("cash");
  const [receipt, setReceipt] = useState<{ customer: Customer; amount: string; method: LedgerPaymentMethod; at: string } | null>(null);
  const [stmt, setStmt] = useState<Statement | null>(null);
  const [q, setQ] = useState("");
  const [debtorsOnly, setDebtorsOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => { api.listCustomers().then(setRows).catch((e) => setError(String(e))); }, []);
  useEffect(load, [load]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((c) => {
      if (debtorsOnly && c.balanceMinor <= 0) return false;
      if (!needle) return true;
      return c.nameAr.toLowerCase().includes(needle) || c.phone.toLowerCase().includes(needle);
    });
  }, [rows, q, debtorsOnly]);

  async function run(fn: () => Promise<unknown>, after?: () => void, ok?: string) {
    try {
      await fn();
      setError(null);
      if (ok) setMsg(ok);
      after?.();
      load();
    } catch (e) {
      setError(String(e));
    }
  }

  const totalDue = rows.reduce((s, c) => s + c.balanceMinor, 0);

  return (
    <div className="max-w-5xl">
      <PageHeader title="العملاء" description="حسابات العملاء والبيع الآجل. الرصيد يُحسب من الفواتير الآجلة والسداد والمرتجعات." />
      {error && !edit && !pay && <Alert kind="error">{error}</Alert>}
      {msg && <Alert kind="ok">{msg}</Alert>}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button className={btnPrimary} onClick={() => { setError(null); setEdit(empty); }}><Plus size={16} /> عميل جديد</button>
        <input className={`${inputClass} w-56`} placeholder="بحث بالاسم أو الهاتف..." value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={debtorsOnly} onChange={(e) => setDebtorsOnly(e.target.checked)} /> المدينون فقط
        </label>
        <span className="ms-auto text-sm text-slate-500">إجمالي المستحق على العملاء: <b>{formatMoney(totalDue)}</b></span>
      </div>
      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr><th className="p-3 text-start">الاسم</th><th className="p-3 text-start">الهاتف</th><th className="p-3 text-start">الحد الائتماني</th><th className="p-3 text-start">المستحق</th><th /></tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="p-10 text-center text-slate-400">
                <span className={`mx-auto mb-2 flex size-11 items-center justify-center rounded-full ${toneBadgeClass.slate}`}><Users size={20} /></span>
                لا يوجد عملاء مطابقون.
              </td></tr>
            )}
            {filtered.map((c) => (
              <tr key={c.id} className="border-t border-slate-100 dark:border-slate-700">
                <td className="p-3">
                  {c.nameAr}
                  {!c.isActive && <span className="ms-2 inline-block"><Badge tone="slate">موقوف</Badge></span>}
                </td>
                <td className="p-3 text-end" dir="ltr">{c.phone}</td>
                <td className="p-3">{c.creditLimitMinor > 0 ? formatMoney(c.creditLimitMinor) : "بلا حد"}</td>
                <td className={`p-3 font-semibold ${c.balanceMinor > 0 ? "text-red-600" : ""}`}>
                  {formatMoney(c.balanceMinor)}
                  {c.creditLimitMinor > 0 && c.balanceMinor >= c.creditLimitMinor * 0.8 && (
                    <span className="ms-2 inline-block">
                      <Badge tone={c.balanceMinor >= c.creditLimitMinor ? "rose" : "amber"}>
                        {c.balanceMinor >= c.creditLimitMinor ? "تجاوز الحد" : "قريب من الحد"}
                      </Badge>
                    </span>
                  )}
                </td>
                <td className="p-3 text-end whitespace-nowrap">
                  <IconBtnRow>
                    <IconBtn label="كشف حساب" onClick={() => api.customerStatement(c.id).then(setStmt).catch((e) => setError(String(e)))}><FileText size={16} /></IconBtn>
                    {c.balanceMinor > 0 && (
                      <IconBtn label="سداد" onClick={() => { setError(null); setMsg(null); setPayAmount(minorToInput(c.balanceMinor)); setPay(c); }}><Wallet size={16} /></IconBtn>
                    )}
                    <IconBtn label="تعديل البيانات" onClick={() => { setError(null); setEdit({ id: c.id, nameAr: c.nameAr, phone: c.phone, address: c.address, notes: c.notes, creditLimit: c.creditLimitMinor ? minorToInput(c.creditLimitMinor) : "", isActive: c.isActive }); }}><Pencil size={16} /></IconBtn>
                  </IconBtnRow>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit && (
        <Modal title={edit.id ? "تعديل عميل" : "عميل جديد"} onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(() => api.saveCustomer(edit), () => setEdit(null)); }}>
            {error && <Alert kind="error">{error}</Alert>}
            <label className="block text-sm">الاسم<input className={`${inputClass} mt-1`} value={edit.nameAr} onChange={(e) => setEdit({ ...edit, nameAr: e.target.value })} autoFocus /></label>
            <label className="block text-sm">الهاتف<input className={`${inputClass} mt-1`} dir="ltr" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></label>
            <label className="block text-sm">العنوان<input className={`${inputClass} mt-1`} value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></label>
            <label className="block text-sm">الحد الائتماني (ج.م، فارغ = بلا حد)<input className={`${inputClass} mt-1`} dir="ltr" inputMode="decimal" value={edit.creditLimit} onChange={(e) => setEdit({ ...edit, creditLimit: e.target.value })} onFocus={selectOnFocus} /></label>
            <label className="block text-sm">ملاحظات<textarea className={`${inputClass} mt-1`} value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.isActive} onChange={(e) => setEdit({ ...edit, isActive: e.target.checked })} /> نشط</label>
            <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={() => setEdit(null)}>إلغاء</button><button className={btnPrimary}>حفظ</button></div>
          </form>
        </Modal>
      )}

      {pay && (
        <Modal title={`سداد من ${pay.nameAr}`} onClose={() => setPay(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const c = pay;
              void confirm(`تسجيل سداد بقيمة ${payAmount} من ${c.nameAr}؟`, { confirmLabel: "تسجيل" }).then((ok) => {
                if (!ok) return;
                void run(
                  () => api.addCustomerPayment({ customerId: c.id, method: payMethod, amount: payAmount }),
                  () => { setPay(null); setReceipt({ customer: c, amount: payAmount, method: payMethod, at: new Date().toISOString() }); },
                  "تم تسجيل السداد",
                );
              });
            }}
          >
            {error && <Alert kind="error">{error}</Alert>}
            <p className="text-sm text-slate-500">المستحق: {formatMoney(pay.balanceMinor)}</p>
            <div className="flex gap-2">
              <input className={inputClass} dir="ltr" inputMode="decimal" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} onFocus={selectOnFocus} autoFocus />
              <select className={`${inputClass} w-32`} value={payMethod} onChange={(e) => setPayMethod(e.target.value as LedgerPaymentMethod)}>
                {LEDGER_PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={() => setPay(null)}>إلغاء</button><button className={btnPrimary} disabled={!payAmount.trim()}>تسجيل</button></div>
          </form>
        </Modal>
      )}

      {stmt && (
        <Modal
          title={`كشف حساب ${stmt.customer.nameAr}`}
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
              <h3 className="text-lg font-bold">كشف حساب {stmt.customer.nameAr}</h3>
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

      {receipt && (
        <Modal
          title="تم تسجيل السداد"
          onClose={() => setReceipt(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setReceipt(null)}>إغلاق</button>
              <button type="button" className={btnPrimary} onClick={() => window.print()}><Printer size={16} /> طباعة إيصال</button>
            </div>
          }
        >
          <div className="doc-print space-y-2 text-sm">
            <h3 className="text-lg font-bold">إيصال سداد</h3>
            <p><b>العميل:</b> {receipt.customer.nameAr}</p>
            <p><b>المبلغ:</b> <span dir="ltr">{receipt.amount}</span> ج.م</p>
            <p><b>طريقة الدفع:</b> {ledgerMethodLabel(receipt.method)}</p>
            <p dir="ltr"><b>التاريخ:</b> {formatDateTime(receipt.at)}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
