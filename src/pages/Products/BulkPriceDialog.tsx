import { useState } from "react";
import Alert from "../../components/Alert";
import Modal from "../../components/Modal";
import { btnGhost, btnPrimary, inputClass } from "../../components/ui";
import { api } from "../../services/api";

/**
 * تعديل جماعي لسعر البيع الأساسي لمنتجات مختارة. الحساب كله في Rust؛ الواجهة
 * بس بتجمع المدخلات وتعرض النتيجة.
 */
export default function BulkPriceDialog({ ids, onDone, onClose }: { ids: string[]; onDone: () => void; onClose: () => void }) {
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [increase, setIncrease] = useState(true);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const n = await api.bulkAdjustSalePrice({ ids, kind, increase, value });
      onDone();
      void n;
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={`تعديل جماعي لسعر البيع (${ids.length} منتج)`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert kind="error">{error}</Alert>}
        <p className="text-sm text-slate-500">
          التعديل يطال سعر البيع الأساسي للمنتج فقط (بدون المتغيرات أو وحدات البيع الإضافية ذات السعر الخاص). سعر الشراء لا يتغيّر هنا أبدًا — بيتحدّث تلقائيًا من فواتير الشراء.
        </p>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={increase} onChange={() => setIncrease(true)} /> زيادة</label>
          <label className="flex items-center gap-2"><input type="radio" checked={!increase} onChange={() => setIncrease(false)} /> نقص</label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">القيمة
            <input className={`${inputClass} mt-1`} dir="ltr" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          </label>
          <label className="text-sm">النوع
            <select className={`${inputClass} mt-1`} value={kind} onChange={(e) => setKind(e.target.value as "percent" | "amount")}>
              <option value="percent">نسبة %</option>
              <option value="amount">مبلغ ثابت ج.م</option>
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>إلغاء</button>
          <button type="submit" className={btnPrimary} disabled={busy || !value.trim()}>تطبيق</button>
        </div>
      </form>
    </Modal>
  );
}
