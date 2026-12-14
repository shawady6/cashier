import { cardClass } from "../../components/ui";
import { formatBp, formatMoney, formatQty } from "../../lib/format";
import { type ProductProfitRow } from "../../services/api";
import { Empty, Table, profitClass, td, th } from "./shared";

export default function ProductsTab({ products, sort }: { products: ProductProfitRow[]; sort: string }) {
  return (
    <>
      {products.length > 0 && (
        <section className={`${cardClass} mb-4 p-4`}>
          <h3 className="mb-3 font-semibold">أعلى 10 أصناف ({sort === "revenue" ? "إيرادًا" : sort === "qty" ? "مبيعًا" : "ربحًا"})</h3>
          <div className="space-y-2">
            {products.slice(0, 10).map((p) => {
              const value = sort === "revenue" ? p.revenueMinor : sort === "qty" ? p.qtyBaseMilli : p.profitMinor;
              const max = Math.max(1, ...products.slice(0, 10).map((x) => (sort === "revenue" ? x.revenueMinor : sort === "qty" ? x.qtyBaseMilli : x.profitMinor)));
              return (
                <div key={`${p.productId}-${p.variantId ?? ""}`} className="flex items-center gap-2 text-sm">
                  <span className="w-40 shrink-0 truncate">{p.nameAr}</span>
                  <div className="h-4 flex-1 overflow-hidden rounded bg-slate-100 dark:bg-slate-700">
                    <div className={`h-full rounded ${profitClass(value) === "text-red-600" ? "bg-red-500" : "bg-teal-500"}`} style={{ width: `${Math.max(2, (Math.abs(value) / max) * 100)}%` }} />
                  </div>
                  <span className="w-28 shrink-0 text-end font-semibold">{sort === "qty" ? formatQty(value) : formatMoney(value)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr>
          <th className={th}>الصنف</th><th className={th}>الكمية</th><th className={th}>الإيراد</th><th className={th}>التكلفة</th><th className={th}>الربح</th><th className={th}>الهامش</th>
        </tr></thead>
        <tbody>
          {products.length === 0 && <Empty cols={6} />}
          {products.map((p) => (
            <tr key={`${p.productId}-${p.variantId ?? ""}`} className="border-t border-slate-100 dark:border-slate-700">
              <td className={td}>{p.nameAr}{p.variantName ? ` - ${p.variantName}` : ""}</td>
              <td className={td}>{formatQty(p.qtyBaseMilli)}</td>
              <td className={td}>{formatMoney(p.revenueMinor)}</td>
              <td className={td}>{formatMoney(p.costMinor)}</td>
              <td className={`${td} font-semibold ${profitClass(p.profitMinor)}`}>{formatMoney(p.profitMinor)}</td>
              <td className={td}>{formatBp(p.marginBp)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
