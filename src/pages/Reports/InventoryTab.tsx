import { useNavigate } from "react-router-dom";
import StatCard from "../../components/StatCard";
import { btnGhost } from "../../components/ui";
import { formatMoney, formatQty } from "../../lib/format";
import { type InventorySummary, type LowStockRow } from "../../services/api";
import { Empty, Table, td, th } from "./shared";

export default function InventoryTab({ inv, low }: { inv: InventorySummary; low: LowStockRow[] | null }) {
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="قيمة المخزون (بالتكلفة)" value={formatMoney(inv.totalValueMinor)} />
        <StatCard label="أصناف بها رصيد" value={inv.itemsInStock.toLocaleString("en-US")} />
        <StatCard label="أصناف تحت حد الطلب" value={inv.lowStockCount.toLocaleString("en-US")} />
      </div>
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr><th className={th}>المخزن</th><th className={th}>القيمة</th></tr></thead>
        <tbody>
          {inv.warehouses.length === 0 && <Empty cols={2} />}
          {inv.warehouses.map((w) => (
            <tr key={w.nameAr} className="border-t border-slate-100 dark:border-slate-700"><td className={td}>{w.nameAr}</td><td className={td}>{formatMoney(w.valueMinor)}</td></tr>
          ))}
        </tbody>
      </Table>

      <div className="flex items-center justify-between">
        <h3 className="font-semibold">الأصناف تحت حد إعادة الطلب{low ? ` (${low.length.toLocaleString("en-US")})` : ""}</h3>
        {low && low.length > 0 && (
          <button className={btnGhost} onClick={() => navigate("/purchases", { state: { lowStock: low } })}>إنشاء مسودة شراء لهذه الأصناف</button>
        )}
      </div>
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr><th className={th}>الصنف</th><th className={th}>الرصيد الحالي</th><th className={th}>حد إعادة الطلب</th></tr></thead>
        <tbody>
          {(low ?? []).length === 0 && <Empty cols={3} />}
          {(low ?? []).map((r) => (
            <tr key={r.productId} className="border-t border-slate-100 dark:border-slate-700">
              <td className={td}>{r.nameAr}</td>
              <td className={`${td} text-red-600 font-semibold`}>{formatQty(r.stockQtyMilli)} {r.baseUnitName}</td>
              <td className={td}>{formatQty(r.minStockQtyMilli)} {r.baseUnitName}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
