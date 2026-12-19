import {
  AlertTriangle,
  Banknote,
  Boxes,
  Coins,
  LineChart,
  Plus,
  Receipt,
  ShoppingCart,
  Sparkles,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../../components/PageHeader";
import StatCard from "../../components/StatCard";
import { cardClass, cardInteractiveClass, toneBadgeClass, type Tone } from "../../components/ui";
import { formatBp, formatMoney, formatQty } from "../../lib/format";
import { useAuthStore } from "../../store/authStore";
import {
  api,
  type DateRange,
  type DebtsSummary,
  type InventorySummary,
  type LowStockRow,
  type ProductProfitRow,
  type ProfitLoss,
  type SalesReport,
  type SessionSummary,
} from "../../services/api";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const day = (d: Date): DateRange => ({ dateFrom: ymd(d), dateTo: ymd(d) });

interface Data {
  today: SalesReport | null;
  yesterday: SalesReport | null;
  week: SalesReport | null;
  top: ProductProfitRow[];
  pnl: ProfitLoss | null;
  debts: DebtsSummary | null;
  inventory: InventorySummary | null;
  low: LowStockRow[];
  drafts: number;
  session: SessionSummary | null;
}

const empty: Data = { today: null, yesterday: null, week: null, top: [], pnl: null, debts: null, inventory: null, low: [], drafts: 0, session: null };

/** كل قسم يُحمَّل مستقلًا: فشل قسم لا يُسقط الصفحة. الأرقام جاهزة من Rust، والواجهة تعرضها فقط. */
export default function Dashboard() {
  const [d, setD] = useState<Data>(empty);
  // "now" ما يتجمدش على لحظة فتح الصفحة: لو الكاشير سايب اللوحة مفتوحة من يوم
  // لليوم اللي بعده، أو رجع للتاب بعد غيبة طويلة، لازم "اليوم" يتحدّث تلقائيًا
  // بدل ما يفضل مثبت على التاريخ القديم.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    const interval = window.setInterval(refresh, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const perms = useAuthStore((s) => s.session?.permissions ?? []);
  const has = (p: string) => perms.includes(p);
  // لوحة الكاشير مبسّطة: الأقسام اللي محتاجة صلاحية مش موجودة عنده متتحملش أصلًا
  // (بدل ما تفضل "…" للأبد)، وبتختفي من الواجهة بدل ما تتعرض فاضية.
  const canReports = has("reports");
  const canViewCost = has("view_cost");
  const canInventoryReport = has("inventory");
  const canPurchases = has("purchases");
  // جرد أعمى: مين ماعندوش "view_cost" ميشوفش النقدية المتوقعة قبل ما يقفل الوردية بنفسه.
  const canSeeExpected = canViewCost;

  useEffect(() => {
    const today = day(now);
    const put = <K extends keyof Data>(key: K) => (v: Data[K]) => setD((s) => ({ ...s, [key]: v }));
    const ignore = () => undefined;
    if (canReports) {
      api.reportSales(today).then(put("today")).catch(ignore);
      api.reportSales(day(addDays(now, -1))).then(put("yesterday")).catch(ignore);
      api.reportSales({ dateFrom: ymd(addDays(now, -6)), dateTo: ymd(now) }).then(put("week")).catch(ignore);
      api.reportDebts().then(put("debts")).catch(ignore);
    }
    if (canReports && canViewCost) {
      api.reportProductProfit(today, "qty", 5).then(put("top")).catch(ignore);
      api.reportProfitLoss(today).then(put("pnl")).catch(ignore);
      api.reportInventory().then(put("inventory")).catch(ignore);
    }
    if (canInventoryReport) api.lowStockReport().then(put("low")).catch(ignore);
    if (canPurchases) api.listPurchases({ status: "draft" }).then((r) => put("drafts")(r.length)).catch(ignore);
    api.currentCashSession().then(put("session")).catch(ignore);
  }, [now, canReports, canViewCost, canInventoryReport, canPurchases]);

  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(now, i - 6);
    const row = d.week?.byDay.find((r) => r.day === ymd(date));
    return { date, sales: row?.totalMinor ?? 0, profit: row?.profitMinor ?? 0 };
  });
  const maxBar = Math.max(1, ...week.map((w) => Math.max(w.sales, w.profit)));
  // اتجاه بسيط (أعلى/أقل من أمس) يتحط جنب الـ hint في بطاقات الملخص بدل أرقام مجرّدة.
  const trendOf = (t?: number, y?: number): "up" | "down" | undefined => (t === undefined || y === undefined || t === y ? undefined : t > y ? "up" : "down");

  const greeting = now.getHours() < 12 ? "صباح الخير" : now.getHours() < 17 ? "يومك سعيد" : "مساء الخير";
  const todayLabel = now.toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" });

  const quickActions: { to: string; label: string; icon: LucideIcon; tone: Tone }[] = [
    { to: "/pos", label: "فاتورة بيع جديدة", icon: ShoppingCart, tone: "teal" },
    { to: "/purchases", label: "فاتورة شراء", icon: Truck, tone: "sky" },
    { to: "/products", label: "إضافة منتج", icon: Plus, tone: "violet" },
    { to: "/expenses", label: "تسجيل مصروف", icon: Wallet, tone: "rose" },
  ];

  const staleSession = d.session && ymd(new Date(d.session.openedAt)) !== ymd(now);
  const alerts: { to: string; text: string; tone: "warn" | "info" }[] = [];
  if (canInventoryReport && d.low.length > 0) alerts.push({ to: "/inventory?tab=balances&low=1", text: `${d.low.length.toLocaleString("en-US")} صنف وصل لحد إعادة الطلب أو أقل`, tone: "warn" });
  if (canPurchases && d.drafts > 0) alerts.push({ to: "/purchases", text: `${d.drafts.toLocaleString("en-US")} فاتورة شراء مسودة لم تُستلم`, tone: "warn" });
  if (staleSession) alerts.push({ to: "/expenses", text: "وردية الخزينة مفتوحة من يوم سابق", tone: "warn" });
  if (canReports && d.debts && d.debts.receivablesMinor > 0) alerts.push({ to: "/customers", text: `مستحق على العملاء ${formatMoney(d.debts.receivablesMinor)}`, tone: "info" });
  if (canReports && d.debts && d.debts.payablesMinor > 0) alerts.push({ to: "/suppliers", text: `مستحق للموردين ${formatMoney(d.debts.payablesMinor)}`, tone: "info" });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHeader title="الرئيسية" description={`${greeting} 👋 — ${todayLabel}`} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {quickActions.map((a) => (
          <Link key={a.to} to={a.to} className={`${cardInteractiveClass} flex flex-col items-center gap-2 p-4 text-center`}>
            <span className={`flex size-11 items-center justify-center rounded-xl ${toneBadgeClass[a.tone]}`}>
              <a.icon size={20} />
            </span>
            <span className="text-sm font-semibold">{a.label}</span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canReports && (
          <StatCard
            label="مبيعات اليوم (بعد المرتجعات)"
            value={d.today ? formatMoney(d.today.netSalesMinor) : "…"}
            hint={d.yesterday ? `أمس: ${formatMoney(d.yesterday.netSalesMinor)}` : undefined}
            icon={Banknote}
            tone="teal"
            trend={trendOf(d.today?.netSalesMinor, d.yesterday?.netSalesMinor)}
          />
        )}
        {canReports && (
          <StatCard
            label="عدد الفواتير"
            value={d.today ? d.today.invoices.toLocaleString("en-US") : "…"}
            hint={d.yesterday ? `أمس: ${d.yesterday.invoices.toLocaleString("en-US")}` : undefined}
            icon={Receipt}
            tone="sky"
            trend={trendOf(d.today?.invoices, d.yesterday?.invoices)}
          />
        )}
        {canReports && canViewCost && (
          <StatCard
            label="ربح اليوم"
            value={d.today ? `${formatMoney(d.today.profitMinor)} (${formatBp(d.today.marginBp)})` : "…"}
            hint={d.yesterday ? `أمس: ${formatMoney(d.yesterday.profitMinor)}` : undefined}
            icon={LineChart}
            tone="emerald"
            trend={trendOf(d.today?.profitMinor, d.yesterday?.profitMinor)}
          />
        )}
        {canReports && canViewCost && <StatCard label="مصروفات اليوم" value={d.pnl ? formatMoney(d.pnl.expensesMinor) : "…"} icon={Wallet} tone="rose" />}
        {canSeeExpected ? (
          <StatCard label="النقدية المتوقعة في الدرج" value={d.session ? formatMoney(d.session.expectedCashMinor) : "لا توجد وردية مفتوحة"} icon={Coins} tone="violet" />
        ) : (
          <StatCard label="حالة الوردية" value={d.session ? "مفتوحة" : "لا توجد وردية مفتوحة"} icon={Coins} tone="violet" />
        )}
        {canReports && canViewCost && <StatCard label="قيمة المخزون" value={d.inventory ? formatMoney(d.inventory.totalValueMinor) : "…"} icon={Boxes} tone="amber" />}
      </div>

      {canReports && (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className={`${cardClass} p-4 lg:col-span-2`}>
            <h3 className="mb-3 flex items-center gap-2 font-semibold">
              <span className={`flex size-7 items-center justify-center rounded-lg ${toneBadgeClass.teal}`}><LineChart size={15} /></span>
              آخر 7 أيام
            </h3>
            <div className="flex h-44 items-end gap-3" role="img" aria-label="مبيعات وأرباح آخر 7 أيام">
              {week.map((w) => (
                <div key={ymd(w.date)} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-36 w-full items-end justify-center gap-1">
                    <div className="w-1/2 rounded-t bg-teal-500" style={{ height: `${(w.sales / maxBar) * 100}%` }} title={`المبيعات: ${formatMoney(w.sales)}`} />
                    <div className="w-1/2 rounded-t bg-amber-400" style={{ height: `${(Math.max(w.profit, 0) / maxBar) * 100}%` }} title={`الربح: ${formatMoney(w.profit)}`} />
                  </div>
                  <span className="text-xs text-slate-500">{w.date.toLocaleDateString("en-US", { weekday: "short" })}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-4 text-xs text-slate-500">
              <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-teal-500" /> المبيعات</span>
              <span className="flex items-center gap-1"><i className="inline-block h-2 w-2 rounded-sm bg-amber-400" /> الربح</span>
            </div>
          </section>

          {canViewCost && (
            <section className={`${cardClass} p-4`}>
              <h3 className="mb-3 flex items-center gap-2 font-semibold">
                <span className={`flex size-7 items-center justify-center rounded-lg ${toneBadgeClass.amber}`}><Sparkles size={15} /></span>
                الأكثر مبيعًا اليوم
              </h3>
              {d.top.length === 0 ? (
                <p className="text-sm text-slate-500">لا مبيعات بعد اليوم</p>
              ) : (
                <ol className="space-y-2 text-sm">
                  {d.top.map((p, i) => (
                    <li key={`${p.productId}-${p.variantId ?? ""}`} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${i === 0 ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" : "bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300"}`}>
                          {(i + 1).toLocaleString("en-US")}
                        </span>
                        {p.nameAr}{p.variantName ? ` - ${p.variantName}` : ""}
                      </span>
                      <span className="text-slate-500">{formatQty(p.qtyBaseMilli)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>
      )}

      {alerts.length > 0 && (
        <section className={`${cardClass} p-4`}>
          <h3 className="mb-3 flex items-center gap-2 font-semibold">
            <span className={`flex size-7 items-center justify-center rounded-lg ${toneBadgeClass.amber}`}><AlertTriangle size={15} /></span>
            تحتاج انتباهك
          </h3>
          <ul className="space-y-1.5 text-sm">
            {alerts.map((a) => (
              <li key={a.to + a.text}>
                <Link to={a.to} className="flex items-center gap-2 rounded-xl p-2 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <span className={`size-2 shrink-0 rounded-full ${a.tone === "warn" ? "bg-amber-500" : "bg-sky-400"}`} />
                  {a.text}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
