import StatCard from "../../components/StatCard";
import { formatMoney, formatQty } from "../../lib/format";
import { type PurchasesReport } from "../../services/api";
import { Empty, Table, td, th } from "./shared";

export default function PurchasesTab({ purchases }: { purchases: PurchasesReport }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="فواتير مستلمة" value={purchases.invoices.toLocaleString("en-US")} />
        <StatCard label="إجمالي المشتريات" value={formatMoney(purchases.totalMinor)} />
        <StatCard label="المرتجعات" value={formatMoney(purchases.returnedMinor)} />
        <StatCard label="المدفوع للموردين" value={formatMoney(purchases.paidMinor)} />
      </div>
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr>
          <th className={th}>المورد</th><th className={th}>الفواتير</th><th className={th}>الإجمالي</th><th className={th}>المرتجعات</th><th className={th}>المدفوع</th>
        </tr></thead>
        <tbody>
          {purchases.bySupplier.length === 0 && <Empty cols={5} />}
          {purchases.bySupplier.map((s) => (
            <tr key={s.supplierId} className="border-t border-slate-100 dark:border-slate-700">
              <td className={td}>{s.nameAr}</td><td className={td}>{s.invoices.toLocaleString("en-US")}</td>
              <td className={td}>{formatMoney(s.totalMinor)}</td><td className={td}>{formatMoney(s.returnedMinor)}</td><td className={td}>{formatMoney(s.paidMinor)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr>
          <th className={th}>الصنف المشترى</th><th className={th}>الكمية</th><th className={th}>القيمة</th>
        </tr></thead>
        <tbody>
          {purchases.byProduct.length === 0 && <Empty cols={3} />}
          {purchases.byProduct.map((p) => (
            <tr key={`${p.productId}-${p.variantId ?? ""}`} className="border-t border-slate-100 dark:border-slate-700">
              <td className={td}>{p.nameAr}{p.variantName ? ` - ${p.variantName}` : ""}</td><td className={td}>{formatQty(p.qtyBaseMilli)}</td><td className={td}>{formatMoney(p.valueMinor)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
