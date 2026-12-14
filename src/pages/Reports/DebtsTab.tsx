import StatCard from "../../components/StatCard";
import { formatMoney } from "../../lib/format";
import { type DebtsSummary } from "../../services/api";
import { Empty, Table, td, th } from "./shared";

export default function DebtsTab({ debts }: { debts: DebtsSummary }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="مستحق لنا على العملاء" value={formatMoney(debts.receivablesMinor)} />
        <StatCard label="مستحق علينا للموردين" value={formatMoney(debts.payablesMinor)} />
      </div>
      {([["العملاء المدينون", debts.customers], ["الموردون الدائنون", debts.suppliers]] as const).map(([title, rows]) => (
        <Table key={title}>
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr><th className={th}>{title}</th><th className={th}>الهاتف</th><th className={th}>المبلغ</th></tr></thead>
          <tbody>
            {rows.length === 0 && <Empty cols={3} />}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 dark:border-slate-700"><td className={td}>{r.nameAr}</td><td className={`${td} text-end`} dir="ltr">{r.phone || "—"}</td><td className={`${td} font-semibold`}>{formatMoney(r.amountMinor)}</td></tr>
            ))}
          </tbody>
        </Table>
      ))}
    </div>
  );
}
