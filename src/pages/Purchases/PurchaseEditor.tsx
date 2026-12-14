import { Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Alert from "../../components/Alert";
import Combobox from "../../components/Combobox";
import { useConfirm } from "../../components/ConfirmProvider";
import ItemPicker from "../../components/ItemPicker";
import Modal from "../../components/Modal";
import { btnGhost, btnPrimary, inputClass, selectOnFocus } from "../../components/ui";
import { buildChoices, lineForChoice, toNum, type UnitChoice, type UnitLineState } from "../../lib/bigUnit";
import { formatMoney, minorToInput, milliToInput } from "../../lib/format";
import UnitLineFields from "../../components/UnitLineFields";
import { api, type LowStockRow, type ProductDetail, type Sellable, type Supplier, type Unit, type Warehouse } from "../../services/api";

interface Line {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  choices: UnitChoice[];
  state: UnitLineState;
}

let lineCounter = 0;

/** مسودة فاتورة شراء. الحسابات (الإجماليات والخصم) في Rust عند الحفظ والعرض. */
export default function PurchaseEditor({
  id,
  initialLowStock,
  onClose,
  onSaved,
}: {
  id: string | null;
  /** أصناف ناقصة تُضاف تلقائيًا كأسطر ابتدائية (كمية مقترحة = حد إعادة الطلب − الرصيد الحالي) عند فتح مسودة جديدة. */
  initialLowStock?: LowStockRow[];
  onClose: () => void;
  onSaved: (id: string, receiveNow: boolean) => void;
}) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [note, setNote] = useState("");
  const [discKind, setDiscKind] = useState<"amount" | "percent">("amount");
  const [discValue, setDiscValue] = useState("");
  const [taxValue, setTaxValue] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const confirm = useConfirm();
  const [newestKey, setNewestKey] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [s, w, allUnits] = await Promise.all([api.listSuppliers(), api.listWarehouses(), api.listUnits()]);
        setUnits(allUnits);
        const as = s.filter((x) => x.isActive);
        const aw = w.filter((x) => x.isActive);
        setSuppliers(as);
        setWarehouses(aw);
        // المورد لا يُختار تلقائيًا أبدًا — لازم اختيار صريح لتفادي تسجيل الفاتورة على مورد غلط.
        setWarehouseId(aw.find((x) => x.isDefault)?.id ?? aw[0]?.id ?? "");
        if (id) {
          const d = await api.getPurchase(id);
          setSupplierId(d.supplierId);
          setWarehouseId(d.warehouseId);
          setInvoiceNo(d.header.supplierInvoiceNo);
          setInvoiceDate(d.header.invoiceDate ?? "");
          setNote(d.note);
          if (d.discountMinor > 0) setDiscValue(minorToInput(d.discountMinor));
          if (d.taxMinor > 0) setTaxValue(minorToInput(d.taxMinor));
          const cache = new Map<string, ProductDetail>();
          const built: Line[] = [];
          for (const i of d.items) {
            let det = cache.get(i.productId);
            if (!det) {
              det = await api.getProduct(i.productId);
              cache.set(i.productId, det);
            }
            let choices = buildChoices(det, allUnits, i.variantId, true);
            if (!choices.some((x) => x.unitId === i.unitId)) choices = buildChoices(det, allUnits, i.variantId, false);
            const c = choices.find((x) => x.unitId === i.unitId) ?? choices[0];
            const base = lineForChoice(c, milliToInput(i.qtyMilli));
            built.push({
              key: `l${lineCounter++}`, productId: i.productId, variantId: i.variantId,
              name: i.nameAr + (i.variantName ? ` — ${i.variantName}` : ""), choices,
              state: {
                ...base,
                factor: c.isBase ? "1" : String(i.unitFactorMicro / 1_000_000),
                cost: minorToInput(i.unitCostMinor),
                salePrice: i.newSalePriceMinor != null ? minorToInput(i.newSalePriceMinor) : base.salePrice,
              },
            });
          }
          setLines(built);
        }
      } catch (e) {
        setError(String(e));
      }
    })();
  }, [id]);

  useEffect(() => {
    if (id || !initialLowStock || initialLowStock.length === 0) return;
    (async () => {
      try {
        const allUnits = await api.listUnits();
        setUnits(allUnits);
        const built: Line[] = [];
        for (const row of initialLowStock) {
          const det = await api.getProduct(row.productId);
          const choices = buildChoices(det, allUnits, null, true);
          const base = choices.find((c) => c.isBase) ?? choices[0];
          if (!base) continue;
          const neededMilli = Math.max(row.minStockQtyMilli - row.stockQtyMilli, 0);
          const qty = milliToInput(neededMilli > 0 ? neededMilli : row.minStockQtyMilli || 1000);
          built.push({
            key: `l${lineCounter++}`, productId: row.productId, variantId: null,
            name: row.nameAr, choices, state: lineForChoice(base, qty),
          });
        }
        setLines(built);
        setDirty(true);
      } catch (e) {
        setError(String(e));
      }
    })();
    // تُستهلك مرة واحدة فقط عند فتح مسودة جديدة من رابط الأصناف الناقصة.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // إجمالي تقديري للعرض فقط — الحساب الحاكم والمعتمد يتم في Rust عند الحفظ.
  const estimatedTotalMinor = useMemo(() => {
    const subtotal = lines.reduce((s, l) => {
      const qty = toNum(l.state.qty);
      const cost = toNum(l.state.cost);
      return s + (Number.isFinite(qty) && Number.isFinite(cost) ? qty * cost : 0);
    }, 0);
    const dv = toNum(discValue);
    const discount = Number.isFinite(dv) && dv > 0 ? (discKind === "percent" ? (subtotal * dv) / 100 : dv) : 0;
    const tv = toNum(taxValue);
    const tax = Number.isFinite(tv) && tv > 0 ? tv : 0;
    return Math.round(Math.max(0, subtotal - discount + tax) * 100);
  }, [lines, discKind, discValue, taxValue]);

  async function save(receiveNow: boolean) {
    setBusy(true);
    setError(null);
    try {
      const savedId = await api.savePurchaseDraft({
        id: id ?? undefined,
        supplierId,
        warehouseId,
        supplierInvoiceNo: invoiceNo,
        invoiceDate: invoiceDate.trim() || null,
        note,
        discount: discValue.trim() ? { kind: discKind, value: discValue } : null,
        tax: taxValue.trim() || undefined,
        items: lines.map((l) => {
          const c = l.choices.find((x) => x.unitId === l.state.unitId) ?? l.choices[0];
          const price = l.state.salePrice.trim();
          const changed = price !== "" && price !== l.state.origSalePrice;
          return {
            productId: l.productId,
            variantId: l.variantId,
            unitId: c.isBase ? null : c.unitId,
            qty: l.state.qty,
            unitCost: l.state.cost,
            factor: c.isBase ? undefined : l.state.factor,
            salePrice: changed ? price : undefined,
          };
        }),
      });
      onSaved(savedId, receiveNow);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  async function close() {
    if (!dirty || (await confirm("في تعديلات لم تُحفظ. تخرج بدونها؟", { danger: true, confirmLabel: "خروج بدون حفظ" }))) onClose();
  }

  async function addLine(sel: Sellable) {
    try {
      const det = await api.getProduct(sel.productId);
      const choices = buildChoices(det, units, sel.variantId, true);
      const key = `l${lineCounter++}`;
      setLines((ls) => [...ls, {
        key, productId: sel.productId, variantId: sel.variantId,
        name: sel.nameAr + (sel.variantName ? ` — ${sel.variantName}` : ""), choices, state: lineForChoice(choices[0]),
      }]);
      setNewestKey(key);
    } catch (e) {
      setError(String(e));
    }
  }

  const footer = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {lines.length > 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          الإجمالي التقديري: <strong className="text-base">{formatMoney(estimatedTotalMinor)}</strong>
        </p>
      ) : <span />}
      <div className="flex gap-2">
        <button className={btnGhost} onClick={close}>إلغاء</button>
        <button className={btnGhost} disabled={busy || !supplierId || lines.length === 0} onClick={() => void save(false)}>حفظ كمسودة</button>
        <button className={btnPrimary} disabled={busy || !supplierId || lines.length === 0} onClick={() => void save(true)}>حفظ واستلام</button>
      </div>
    </div>
  );

  return (
    <Modal title={id ? "تعديل مسودة شراء" : "فاتورة شراء جديدة"} onClose={close} wide footer={footer}>
      <div className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm">المورد
            <div className="mt-1">
              <Combobox
                options={suppliers.map((s) => ({ id: s.id, label: s.nameAr }))}
                value={supplierId}
                onChange={(v) => { setSupplierId(v); setDirty(true); }}
                emptyLabel={suppliers.length === 0 ? "أضف موردًا أولًا" : "— اختر المورد —"}
              />
            </div>
          </label>
          <label className="text-sm">المخزن
            <select className={`${inputClass} mt-1`} value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setDirty(true); }}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.nameAr}</option>)}
            </select>
          </label>
          <label className="text-sm">رقم فاتورة المورد
            <input className={`${inputClass} mt-1`} value={invoiceNo} onChange={(e) => { setInvoiceNo(e.target.value); setDirty(true); }} />
          </label>
          <label className="text-sm">تاريخ فاتورة المورد
            <input type="date" dir="ltr" className={`${inputClass} mt-1`} value={invoiceDate} onChange={(e) => { setInvoiceDate(e.target.value); setDirty(true); }} />
          </label>
        </div>
        <ItemPicker onPick={(sel) => { setDirty(true); void addLine(sel); }} />
        <div className="space-y-3">
          {lines.length === 0 && <p className="p-4 text-center text-sm text-slate-400">لا توجد أصناف بعد.</p>}
          {lines.map((l) => (
            <div key={l.key} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                <span>{l.name}</span>
                <button aria-label="حذف" onClick={() => { setDirty(true); setLines((ls) => ls.filter((x) => x.key !== l.key)); }}><Trash2 size={16} /></button>
              </div>
              <UnitLineFields
                choices={l.choices}
                value={l.state}
                isVariant={l.variantId !== null}
                autoFocusQty={l.key === newestKey}
                onChange={(st) => { setDirty(true); setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, state: st } : x))); }}
              />
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="text-sm">خصم الفاتورة
            <div className="mt-1 flex gap-2">
              <input className={inputClass} dir="ltr" inputMode="decimal" value={discValue} onChange={(e) => { setDiscValue(e.target.value); setDirty(true); }} onFocus={selectOnFocus} />
              <select className={`${inputClass} w-24`} value={discKind} onChange={(e) => { setDiscKind(e.target.value as "amount" | "percent"); setDirty(true); }}>
                <option value="amount">ج.م</option><option value="percent">%</option>
              </select>
            </div>
          </label>
          <label className="text-sm" title="ضريبة إضافية غير قابلة للاسترداد تُضاف لتكلفة المخزون، مثل ضريبة على مشتريات من مورد غير مسجَّل">ضريبة إضافية على الفاتورة
            <input className={`${inputClass} mt-1`} dir="ltr" inputMode="decimal" value={taxValue} onChange={(e) => { setTaxValue(e.target.value); setDirty(true); }} onFocus={selectOnFocus} />
          </label>
          <label className="text-sm sm:col-span-2">ملاحظة
            <input className={`${inputClass} mt-1`} value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} />
          </label>
        </div>
      </div>
    </Modal>
  );
}
