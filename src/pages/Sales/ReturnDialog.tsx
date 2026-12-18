import { useMemo, useState } from "react";
import Alert from "../../components/Alert";
import Modal from "../../components/Modal";
import { btnGhost, btnPrimary, inputClass, selectOnFocus } from "../../components/ui";
import { formatMoney, formatQty } from "../../lib/format";
import { milliToQty, qtyToMilli } from "../../lib/qty";
import ApprovalDialog from "../../components/ApprovalDialog";
import { api, type OverrideInput, type SaleDetail } from "../../services/api";

const REASONS = ["عيب في المنتج", "طلب العميل", "مقاس/لون غير مناسب", "خطأ في الفاتورة", "أخرى"];
const DEFECT_REASON = REASONS[0];

/** المرتجع يُنشئ سجلات عكسية جديدة ولا يعدّل الفاتورة. المبلغ المسترد يحسبه Rust. */
export default function ReturnDialog({ sale, onDone, onClose }: { sale: SaleDetail; onDone: (cashRefund: number, credit: number, no: string) => void; onClose: () => void }) {
  const [qtys, setQtys] = useState<Record<string, string>>({});
  // undefined = لسه المستخدم ما لمسش الخانة دي، فبتتبع السبب تلقائيًا (تالف لو "عيب في المنتج").
  // لو المستخدم غيّرها يدويًا بتتثبت على اختياره حتى لو السبب اتغيّر بعدين.
  const [damaged, setDamaged] = useState<Record<string, boolean | undefined>>({});
  // طريقة الاسترداد تبدأ بطريقة الدفع الأصلية للفاتورة (أول دفعة مسجّلة)
  const [method, setMethod] = useState<"cash" | "card">(
    sale.payments.find((p) => p.method === "cash" || p.method === "card")?.method === "card" ? "card" : "cash",
  );
  const [reason, setReason] = useState(REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needApproval, setNeedApproval] = useState<string | null>(null);

  const returnableItems = sale.items.filter((i) => i.qtyMilli - i.returnedQtyMilli > 0);

  function returnAll() {
    const next: Record<string, string> = {};
    for (const i of returnableItems) next[i.id] = milliToQty(i.qtyMilli - i.returnedQtyMilli);
    setQtys(next);
  }

  // معاينة تقديرية فقط — المبلغ الفعلي المعتمد يحسبه Rust عند التأكيد.
  const expectedRefund = useMemo(() => {
    return sale.items.reduce((sum, i) => {
      const raw = qtys[i.id]?.trim();
      if (!raw) return sum;
      const milli = qtyToMilli(raw);
      if (!milli || i.qtyMilli <= 0) return sum;
      return sum + Math.round((i.totalMinor * milli) / i.qtyMilli);
    }, 0);
  }, [qtys, sale.items]);

  async function submit(approval?: OverrideInput) {
    const items = Object.entries(qtys)
      .filter(([, q]) => q.trim() !== "" && q.trim() !== "0")
      .map(([saleItemId, qty]) => ({ saleItemId, qty, restock: !(damaged[saleItemId] ?? reason === DEFECT_REASON) }));
    if (items.length === 0) return setError("حدّد كمية بند واحد على الأقل");
    setBusy(true);
    setError(null);
    try {
      const finalReason = reason === "أخرى" ? customReason.trim() : reason;
      const r = await api.createSalesReturn({ saleId: sale.id, items, reason: finalReason, refundMethod: method }, approval);
      onDone(r.cashRefund, r.credit, r.returnNo);
    } catch (e) {
      const m = String(e);
      if (!approval && m.includes("موافقة مدير")) setNeedApproval(m);
      else {
        setNeedApproval(null);
        setError(m);
      }
      setBusy(false);
    }
  }

  return (
    <>
    <Modal wide title={`مرتجع على الفاتورة ${sale.invoiceNo}`} onClose={onClose}>
      <div className="space-y-4">
        {error && <Alert kind="error">{error}</Alert>}
        {returnableItems.length > 1 && (
          <div className="flex justify-end">
            <button type="button" className={btnGhost} onClick={returnAll}>إرجاع الفاتورة كلها</button>
          </div>
        )}
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr>
            <th className="py-2 text-start">البند</th><th className="text-start">المباع</th><th className="text-start">سبق إرجاعه</th><th className="text-start">كمية المرتجع</th><th className="text-start">تالف (لا يرجع للمخزون)</th>
          </tr></thead>
          <tbody>
            {sale.items.map((i) => {
              const left = i.qtyMilli - i.returnedQtyMilli;
              const hasQty = (qtys[i.id] ?? "").trim() !== "" && (qtys[i.id] ?? "").trim() !== "0";
              return (
                <tr key={i.id} className="border-t border-slate-100 dark:border-slate-700">
                  <td className="py-2">{i.nameAr}{i.variantName ? ` - ${i.variantName}` : ""} <span className="text-slate-500">({i.unitName})</span></td>
                  <td>{formatQty(i.qtyMilli)}</td>
                  <td>{formatQty(i.returnedQtyMilli)}</td>
                  <td>
                    {left > 0 ? (
                      <div className="flex items-center gap-2">
                        <input dir="ltr" inputMode="decimal" className={`${inputClass} w-24`} value={qtys[i.id] ?? ""} placeholder="0"
                          onChange={(e) => setQtys({ ...qtys, [i.id]: e.target.value })} onFocus={selectOnFocus} />
                        <button type="button" className="text-teal-700 underline" onClick={() => setQtys({ ...qtys, [i.id]: milliToQty(left) })}>الكل</button>
                      </div>
                    ) : <span className="text-slate-400">تم إرجاعه بالكامل</span>}
                  </td>
                  <td>
                    {left > 0 && hasQty && (
                      <label className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={damaged[i.id] ?? reason === DEFECT_REASON}
                          onChange={(e) => setDamaged({ ...damaged, [i.id]: e.target.checked })}
                        />
                        تالف
                      </label>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">طريقة الاسترداد
            <select className={`${inputClass} mt-1`} value={method} onChange={(e) => setMethod(e.target.value as "cash" | "card")}>
              <option value="cash">نقدًا</option><option value="card">كارت</option>
            </select>
          </label>
          <label className="text-sm">السبب
            <select className={`${inputClass} mt-1`} value={reason} onChange={(e) => setReason(e.target.value)}>
              {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          {reason === "أخرى" && (
            <label className="text-sm md:col-span-2">تفاصيل السبب
              <input className={`${inputClass} mt-1`} value={customReason} onChange={(e) => setCustomReason(e.target.value)} />
            </label>
          )}
        </div>
        {expectedRefund > 0 && (
          <p className="text-end text-sm text-slate-600 dark:text-slate-300">
            المبلغ المتوقع: <strong className="text-base">{formatMoney(expectedRefund)}</strong>
            {sale.customerName && <span className="block text-xs text-slate-400">(قد يُخصم جزء منه من مديونية العميل بدل الكاش)</span>}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button className={btnGhost} onClick={onClose} disabled={busy}>إلغاء</button>
          <button className={btnPrimary} onClick={() => void submit()} disabled={busy}>تأكيد المرتجع</button>
        </div>
      </div>
    </Modal>
    {needApproval && <ApprovalDialog message={needApproval} onClose={() => setNeedApproval(null)} onApprove={(a) => submit(a)} />}
    </>
  );
}
