import { ArrowRightLeft, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "../../components/Alert";
import EmptyRow from "../../components/EmptyRow";
import ItemPicker from "../../components/ItemPicker";
import Modal from "../../components/Modal";
import { btnGhost, btnPrimary, cardClass, inputClass, selectOnFocus } from "../../components/ui";
import { formatDateTime, formatMoney, formatQty } from "../../lib/format";
import { api, type SellUnit, type TransferRow, type Warehouse } from "../../services/api";

interface Line {
  id: number;
  productId: string;
  variantId: string | null;
  name: string;
  units: SellUnit[];
  unitId: string;
  qty: string;
  baseUnitName: string;
  /** الرصيد المتاح بالوحدة الأساسية في مخزن "من" الحالي. null = جاري التحميل/غير معروف بعد. */
  fromQtyMilli: number | null;
}

export default function TransfersTab() {
  const [rows, setRows] = useState<TransferRow[]>([]);
  const [wh, setWh] = useState<Warehouse[]>([]);
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nextLineId = useRef(1);

  const load = useCallback(() => {
    api.listTransfers().then(setRows).catch((e) => setError(String(e)));
    api.listWarehouses().then((w) => setWh(w.filter((x) => x.isActive))).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  // لما تتغيّر "من مخزن" (أو تتفتح النافذة ببنود موجودة)، نحدّث رصيد كل بند
  // في المخزن الجديد بدل ما يفضل معلّق على رصيد المخزن القديم.
  useEffect(() => {
    if (!open || !from || lines.length === 0) return;
    let alive = true;
    Promise.all(
      lines.map((l) =>
        api
          .itemBalance(from, l.productId, l.variantId)
          .then((b) => ({ id: l.id, qtyMilli: b.qtyMilli as number | null }))
          .catch(() => ({ id: l.id, qtyMilli: null as number | null })),
      ),
    ).then((results) => {
      if (!alive) return;
      setLines((ls) => ls.map((x) => {
        const r = results.find((rr) => rr.id === x.id);
        return r ? { ...x, fromQtyMilli: r.qtyMilli } : x;
      }));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, open]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api.createTransfer({
        fromWarehouseId: from,
        toWarehouseId: to,
        note,
        items: lines.map((l) => ({ productId: l.productId, variantId: l.variantId, unitId: l.unitId || null, qty: l.qty })),
      });
      setOpen(false);
      setLines([]);
      setNote("");
      load();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {error && !open && <Alert kind="error">{error}</Alert>}
      <button className={btnPrimary} onClick={() => { setError(null); setFrom(wh[0]?.id ?? ""); setTo(wh[1]?.id ?? ""); setOpen(true); }}>
        <Plus size={16} /> تحويل جديد
      </button>
      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr>
              <th className="p-3 text-start">الرقم</th><th className="p-3 text-start">من</th><th className="p-3 text-start">إلى</th>
              <th className="p-3 text-start">الأصناف</th><th className="p-3 text-start">القيمة</th><th className="p-3 text-start">التاريخ</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <EmptyRow icon={ArrowRightLeft} label="لا توجد تحويلات." colSpan={6} />}
            {rows.map((t) => (
              <tr key={t.id} className="border-t border-slate-100 dark:border-slate-700">
                <td className="p-3 text-end" dir="ltr">{t.transferNo}</td><td className="p-3">{t.fromName}</td><td className="p-3">{t.toName}</td>
                <td className="p-3">{t.itemCount}</td><td className="p-3">{formatMoney(t.valueMinor)}</td>
                <td className="p-3 text-end" dir="ltr">{formatDateTime(t.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <Modal title="تحويل بين المخازن" onClose={() => setOpen(false)} wide>
          <div className="space-y-3">
            {error && <Alert kind="error">{error}</Alert>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">من مخزن
                <select className={`${inputClass} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)}>
                  {wh.map((w) => <option key={w.id} value={w.id}>{w.nameAr}</option>)}
                </select>
              </label>
              <label className="text-sm">إلى مخزن
                <select className={`${inputClass} mt-1`} value={to} onChange={(e) => setTo(e.target.value)}>
                  {wh.map((w) => <option key={w.id} value={w.id}>{w.nameAr}</option>)}
                </select>
              </label>
            </div>
            <ItemPicker
              search={api.searchStockItems}
              onPick={(s) => {
                const id = nextLineId.current++;
                setLines((ls) => [
                  ...ls,
                  {
                    id,
                    productId: s.productId,
                    variantId: s.variantId,
                    name: s.nameAr + (s.variantName ? ` — ${s.variantName}` : ""),
                    units: s.units,
                    unitId: s.defaultUnitId,
                    qty: "1",
                    baseUnitName: s.baseUnitName,
                    fromQtyMilli: null,
                  },
                ]);
                if (from) {
                  api
                    .itemBalance(from, s.productId, s.variantId)
                    .then((b) => setLines((ls) => ls.map((x) => (x.id === id ? { ...x, fromQtyMilli: b.qtyMilli } : x))))
                    .catch(() => undefined);
                }
              }}
            />
            <table className="w-full text-sm">
              <tbody>
                {lines.map((l, i) => {
                  const unit = l.units.find((u) => u.unitId === l.unitId);
                  const enteredQty = Number(l.qty.replace(",", "."));
                  const enteredBaseMilli = unit && Number.isFinite(enteredQty) ? (enteredQty * unit.factorMicro) / 1000 : NaN;
                  const overLimit = l.fromQtyMilli !== null && Number.isFinite(enteredBaseMilli) && enteredBaseMilli > l.fromQtyMilli;
                  return (
                  <tr key={l.id} className="border-t border-slate-100 dark:border-slate-700">
                    <td className="p-2">
                      {l.name}
                      <div className={`text-xs ${overLimit ? "font-semibold text-rose-600 dark:text-rose-400" : "text-slate-400"}`}>
                        {l.fromQtyMilli === null
                          ? "جارِ تحميل الرصيد…"
                          : `المتاح بالمخزن: ${formatQty(l.fromQtyMilli)} ${l.baseUnitName}${overLimit ? " — الكمية أكبر من المتاح" : ""}`}
                      </div>
                    </td>
                    <td className="p-2 w-32">
                      <input className={inputClass} dir="ltr" inputMode="decimal" value={l.qty} onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} onFocus={selectOnFocus} />
                    </td>
                    <td className="p-2 w-36">
                      {l.units.length > 1 ? (
                        <select
                          className={inputClass}
                          value={l.unitId}
                          onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, unitId: e.target.value } : x)))}
                        >
                          {l.units.map((u) => (
                            <option key={u.unitId} value={u.unitId}>{u.nameAr}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-500">{l.units[0]?.nameAr}</span>
                      )}
                    </td>
                    <td className="p-2"><button aria-label="حذف" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 size={16} /></button></td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
            <input className={inputClass} placeholder="ملاحظة (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setOpen(false)}>إلغاء</button>
              <button className={btnPrimary} disabled={busy || lines.length === 0} onClick={submit}>تنفيذ التحويل</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
