import StatCard from "../../components/StatCard";
import { cardClass } from "../../components/ui";
import { formatBp, formatMoney } from "../../lib/format";
import { type ProfitLoss } from "../../services/api";
import { Empty, Table, profitClass, td, th } from "./shared";

export default function PnlTab({ pnl }: { pnl: ProfitLoss }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="صافي المبيعات (بدون ضريبة)" value={formatMoney(pnl.revenueMinor)} />
        <StatCard label="تكلفة المباع" value={formatMoney(pnl.cogsMinor)} />
        <StatCard label="مجمل الربح" value={`${formatMoney(pnl.grossProfitMinor)} (${formatBp(pnl.grossMarginBp)})`} />
        <StatCard label="المصروفات" value={formatMoney(pnl.expensesMinor)} />
      </div>
      <div className={`${cardClass} p-4`}>
        <div className="text-sm text-slate-500">صافي الربح</div>
        <div className={`text-2xl font-bold ${profitClass(pnl.netProfitMinor)}`}>{formatMoney(pnl.netProfitMinor)}</div>
      </div>
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr><th className={th}>تصنيف المصروف</th><th className={th}>المبلغ</th></tr></thead>
        <tbody>
          {pnl.expensesByCategory.length === 0 && <Empty cols={2} />}
          {pnl.expensesByCategory.map((e) => (
            <tr key={e.category} className="border-t border-slate-100 dark:border-slate-700"><td className={td}>{e.category}</td><td className={td}>{formatMoney(e.amountMinor)}</td></tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
