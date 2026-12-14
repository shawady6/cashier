import StatCard from "../../components/StatCard";
import { cardClass } from "../../components/ui";
import { formatBp, formatDate, formatMoney } from "../../lib/format";
import { type SalesReport } from "../../services/api";
import { Empty, Table, profitClass, td, th } from "./shared";

export default function SalesTab({ sales }: { sales: SalesReport }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="عدد الفواتير" value={sales.invoices.toLocaleString("en-US")} />
        <StatCard label="إجمالي المبيعات" value={formatMoney(sales.totalMinor)} />
        <StatCard label="المرتجعات" value={formatMoney(sales.returnsMinor)} />
        <StatCard label="صافي المبيعات" value={formatMoney(sales.netSalesMinor)} />
        <StatCard label="الخصومات" value={formatMoney(sales.discountsMinor)} />
        <StatCard label="الضريبة" value={formatMoney(sales.taxMinor)} />
        <StatCard label="تكلفة المباع" value={formatMoney(sales.cogsMinor)} />
        <StatCard label="الربح" value={`${formatMoney(sales.profitMinor)} (${formatBp(sales.marginBp)})`} />
      </div>
      {sales.byDay.length > 1 && (
        <section className={`${cardClass} p-4`}>
          <h3 className="mb-3 font-semibold">المبيعات والربح باليوم</h3>
          <div className="flex h-44 items-end gap-2 overflow-x-auto" role="img" aria-label="رسم المبيعات والربح باليوم">
            {sales.byDay.map((d) => {
              const max = Math.max(1, ...sales.byDay.map((x) => Math.max(x.totalMinor, x.profitMinor)));
              return (
                <div key={d.day} className="flex min-w-[2.5rem] flex-1 flex-col items-center gap-1">
                  <div className="flex h-36 w-full items-end justify-center gap-1">
                    <div className="w-1/2 rounded-t bg-teal-500" style={{ height: `${(d.totalMinor / max) * 100}%` }} title={`المبيعات: ${formatMoney(d.totalMinor)}`} />
                    <div className="w-1/2 rounded-t bg-amber-400" style={{ height: `${(Math.max(d.profitMinor, 0) / max) * 100}%` }} title={`الربح: ${formatMoney(d.profitMinor)}`} />
                  </div>
                  <span className="text-xs text-slate-500">{new Date(`${d.day}T00:00:00`).toLocaleDateString("en-GB", { month: "numeric", day: "numeric" })}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-teal-500" /> المبيعات</span>
            <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-amber-400" /> الربح</span>
          </div>
        </section>
      )}
      <Table>
        <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr>
          <th className={th}>اليوم</th><th className={th}>الفواتير</th><th className={th}>الإجمالي</th><th className={th}>المرتجعات</th><th className={th}>التكلفة</th><th className={th}>الربح</th>
        </tr></thead>
        <tbody>
          {sales.byDay.length === 0 && <Empty cols={6} />}
          {[...sales.byDay].reverse().map((d) => (
            <tr key={d.day} className="border-t border-slate-100 dark:border-slate-700">
              <td className={td}>{formatDate(`${d.day}T00:00:00`)}</td>
              <td className={td}>{d.invoices.toLocaleString("en-US")}</td>
              <td className={td}>{formatMoney(d.totalMinor)}</td>
              <td className={td}>{d.returnsMinor > 0 ? formatMoney(d.returnsMinor) : "—"}</td>
              <td className={td}>{formatMoney(d.cogsMinor)}</td>
              <td className={`${td} font-semibold ${profitClass(d.profitMinor)}`}>{formatMoney(d.profitMinor)}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      {sales.byMethod.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {sales.byMethod.map((m) => (
            <StatCard
              key={m.method}
              label={m.method === "cash" ? "نقدي (مقبوض - مرتجع)" : "كارت (مقبوض - مرتجع)"}
              value={`${formatMoney(m.receivedMinor)} - ${formatMoney(m.refundedMinor)}`}
            />
          ))}
        </div>
      )}
      {sales.byCashier.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold">مبيعات كل موظف</h3>
          <Table>
            <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40"><tr>
              <th className={th}>الموظف</th><th className={th}>الفواتير</th><th className={th}>الإجمالي</th><th className={th}>الخصومات</th><th className={th}>المرتجعات</th><th className={th}>الصافي</th>
            </tr></thead>
            <tbody>
              {sales.byCashier.map((c) => (
                <tr key={c.userId ?? "none"} className="border-t border-slate-100 dark:border-slate-700">
                  <td className={td}>{c.name}</td>
                  <td className={td}>{c.invoices.toLocaleString("en-US")}</td>
                  <td className={td}>{formatMoney(c.totalMinor)}</td>
                  <td className={td}>{c.discountsMinor > 0 ? formatMoney(c.discountsMinor) : "—"}</td>
                  <td className={td}>{c.returnsMinor > 0 ? formatMoney(c.returnsMinor) : "—"}</td>
                  <td className={`${td} font-semibold`}>{formatMoney(c.netMinor)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-1 text-xs text-slate-500">لتفاصيل كل فاتورة لموظف معيّن أو تنبيهات الخصومات والمرتجعات بموافقة مدير، راجع سجل التدقيق في الإعدادات.</p>
        </div>
      )}
    </div>
  );
}
