import { Boxes } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Alert from "../../components/Alert";
import EmptyRow from "../../components/EmptyRow";
import { cardClass, inputClass } from "../../components/ui";
import { formatMoney, formatQty } from "../../lib/format";
import { api, type BalancesReport, type LowStockRow, type Warehouse } from "../../services/api";

export default function BalancesTab({ initialLowOnly = false }: { initialLowOnly?: boolean }) {
  const navigate = useNavigate();
  const [wh, setWh] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [query, setQuery] = useState("");
  const [report, setReport] = useState<BalancesReport | null>(null);
  const [low, setLow] = useState<LowStockRow[]>([]);
  const [lowOnly, setLowOnly] = useState(initialLowOnly);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listWarehouses().then(setWh).catch((e) => setError(String(e)));
    api.lowStockReport().then(setLow).catch(() => undefined);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      api
        .stockBalances({ warehouseId: warehouseId || undefined, query: query || undefined })
        .then(setReport)
        .catch((e) => setError(String(e)));
    }, 200);
    return () => clearTimeout(t);
  }, [warehouseId, query]);

  const lowIds = useMemo(() => new Set(low.map((l) => l.productId)), [low]);
  const rows = (report?.rows ?? []).filter((r) => !lowOnly || lowIds.has(r.productId));

  return (
    <div className="space-y-4">
      {error && <Alert kind="error">{error}</Alert>}
      {low.length > 0 && (
        <Alert kind="error">
          <span>{low.length.toLocaleString("en-US")} صنف وصل للحد الأدنى أو أقل.</span>
          <button type="button" className="ms-3 font-semibold underline" onClick={() => setLowOnly((v) => !v)}>
            {lowOnly ? "عرض كل الأرصدة" : "اعرض الناقص فقط"}
          </button>
          <button type="button" className="ms-3 font-semibold underline" onClick={() => navigate("/purchases", { state: { lowStock: low } })}>
            إنشاء مسودة شراء لهذه الأصناف
          </button>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <select className={`${inputClass} max-w-xs`} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
          <option value="">كل المخازن</option>
          {wh.map((w) => <option key={w.id} value={w.id}>{w.nameAr}</option>)}
        </select>
        <input className={`${inputClass} max-w-xs`} placeholder="بحث..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> الناقص فقط
        </label>
        <div className="ms-auto text-sm text-slate-500">قيمة المخزون: <b>{formatMoney(report?.totalValueMinor ?? 0)}</b></div>
      </div>
      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr>
              <th className="p-3 text-start">الصنف</th>
              <th className="p-3 text-start">المخزن</th>
              <th className="p-3 text-start">الكمية</th>
              <th className="p-3 text-start">متوسط التكلفة</th>
              <th className="p-3 text-start">القيمة</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <EmptyRow icon={Boxes} label={lowOnly ? "لا يوجد صنف ناقص." : "لا توجد أرصدة."} colSpan={5} />
            )}
            {rows.map((r) => (
              <tr key={`${r.warehouseId}-${r.productId}-${r.variantId ?? ""}`} className={`border-t border-slate-100 dark:border-slate-700 ${lowIds.has(r.productId) ? "bg-red-50 dark:bg-red-950/30" : ""}`}>
                <td className="p-3">{r.nameAr}{r.variantName ? ` — ${r.variantName}` : ""}</td>
                <td className="p-3">{r.warehouseName}</td>
                <td className="p-3">{formatQty(r.qtyMilli)} {r.baseUnitName}</td>
                <td className="p-3">{formatMoney(r.avgCostMinor)}</td>
                <td className="p-3">{formatMoney(r.valueMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
