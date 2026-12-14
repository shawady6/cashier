import { Download } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Alert from "../../components/Alert";
import PageHeader from "../../components/PageHeader";
import Tabs from "../../components/Tabs";
import { btnGhost, inputClass } from "../../components/ui";
import {
  api,
  type CsvKind,
  type DateRange,
  type DebtsSummary,
  type InventorySummary,
  type LowStockRow,
  type ProductProfitRow,
  type ProfitLoss,
  type SavedFile,
  type PurchasesReport,
  type SalesReport,
} from "../../services/api";
import DebtsTab from "./DebtsTab";
import InventoryTab from "./InventoryTab";
import PnlTab from "./PnlTab";
import ProductsTab from "./ProductsTab";
import PurchasesTab from "./PurchasesTab";
import SalesTab from "./SalesTab";

type Tab = "sales" | "products" | "purchases" | "pnl" | "debts" | "inventory";
const tabs = [
  { id: "sales", label: "المبيعات" },
  { id: "products", label: "ربح الأصناف" },
  { id: "purchases", label: "المشتريات" },
  { id: "pnl", label: "الأرباح والخسائر" },
  { id: "debts", label: "الديون" },
  { id: "inventory", label: "المخزون" },
] as const;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

type Preset = "today" | "yesterday" | "week" | "month" | "lastMonth" | "all" | "custom";
const presetLabels: [Preset, string][] = [
  ["today", "اليوم"], ["yesterday", "أمس"], ["week", "آخر 7 أيام"], ["month", "هذا الشهر"],
  ["lastMonth", "الشهر الماضي"], ["all", "الكل"], ["custom", "مخصص"],
];

function presetRange(p: Preset): DateRange {
  const now = new Date();
  switch (p) {
    case "today": return { dateFrom: ymd(now), dateTo: ymd(now) };
    case "yesterday": return { dateFrom: ymd(addDays(now, -1)), dateTo: ymd(addDays(now, -1)) };
    case "week": return { dateFrom: ymd(addDays(now, -6)), dateTo: ymd(now) };
    case "month": return { dateFrom: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), dateTo: ymd(now) };
    case "lastMonth": return { dateFrom: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), dateTo: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
    default: return { dateFrom: null, dateTo: null };
  }
}

export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>("sales");
  const [preset, setPreset] = useState<Preset>("today");
  const [range, setRange] = useState<DateRange>(presetRange("today"));
  const [sort, setSort] = useState("profit");
  const [error, setError] = useState<string | null>(null);
  const [sales, setSales] = useState<SalesReport | null>(null);
  const [products, setProducts] = useState<ProductProfitRow[]>([]);
  const [purchases, setPurchases] = useState<PurchasesReport | null>(null);
  const [pnl, setPnl] = useState<ProfitLoss | null>(null);
  const [debts, setDebts] = useState<DebtsSummary | null>(null);
  const [inv, setInv] = useState<InventorySummary | null>(null);
  const [low, setLow] = useState<LowStockRow[] | null>(null);

  const load = useCallback(() => {
    setError(null);
    const fail = (e: unknown) => setError(String(e));
    if (tab === "sales") api.reportSales(range).then(setSales).catch(fail);
    if (tab === "products") api.reportProductProfit(range, sort, 200).then(setProducts).catch(fail);
    if (tab === "purchases") api.reportPurchases(range).then(setPurchases).catch(fail);
    if (tab === "pnl") api.reportProfitLoss(range).then(setPnl).catch(fail);
    if (tab === "debts") api.reportDebts().then(setDebts).catch(fail);
    if (tab === "inventory") {
      api.reportInventory().then(setInv).catch(fail);
      api.lowStockReport().then(setLow).catch(fail);
    }
  }, [tab, range, sort]);
  useEffect(load, [load]);

  const usesRange = tab !== "debts" && tab !== "inventory";
  const exportKind: CsvKind | null =
    tab === "sales" ? "sales_daily" : tab === "products" ? "product_profit" : tab === "purchases" ? "purchases_suppliers"
    : tab === "pnl" ? "profit_loss" : tab === "debts" ? "debts" : tab === "inventory" ? "low_stock" : null;

  const [saved, setSaved] = useState<SavedFile | null>(null);

  async function openReports() {
    try {
      await api.openAppFolder("reports");
    } catch (e) {
      setError(String(e));
    }
  }

  async function exportNow(kind: CsvKind) {
    try {
      setError(null);
      setSaved(await api.saveReportCsv(kind, range));
    } catch (e) {
      setError(String(e));
    }
  }

  async function exportXlsxNow(kind: CsvKind) {
    try {
      setError(null);
      setSaved(await api.saveReportXlsx(kind, range));
    } catch (e) {
      setError(String(e));
    }
  }

  function pick(p: Preset) {
    setPreset(p);
    if (p !== "custom") setRange(presetRange(p));
  }

  // الفترة بتاعة preset (زي "اليوم" أو "آخر 7 أيام") ما تفضلش مثبتة على وقت فتح
  // الصفحة: لو الصفحة فضلت مفتوحة من يوم لليوم اللي بعده وبعدين رجع المستخدم
  // للتاب، لازم تتحدّث تلقائيًا بدل ما تفضل بتعرض بيانات يوم قديم باسم "اليوم".
  useEffect(() => {
    if (preset === "custom") return;
    const onVisible = () => { if (document.visibilityState === "visible") setRange(presetRange(preset)); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [preset]);

  return (
    <div>
      <PageHeader title="التقارير" />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {error && <Alert kind="error">{error}</Alert>}
      {saved && (
        <Alert kind="ok">
          <span>تم حفظ الملف في «المستندات\حِسبة\Reports» باسم </span>
          <span dir="ltr" className="font-semibold">{saved.fileName}</span>
          <button type="button" className="ms-3 font-semibold underline" onClick={() => void openReports()}>فتح المجلد</button>
        </Alert>
      )}

      <div className="mb-4 flex flex-wrap items-end gap-2">
        {usesRange && (
          <>
            {presetLabels.map(([id, label]) => (
              <button key={id} className={`${btnGhost} ${preset === id ? "!border-teal-600 !text-teal-700 dark:!text-teal-300" : ""}`} onClick={() => pick(id)}>{label}</button>
            ))}
            {preset === "custom" && (
              <>
                <label className="text-xs">من
                  <input type="date" className={`${inputClass} mt-1`} value={range.dateFrom ?? ""} onChange={(e) => setRange({ ...range, dateFrom: e.target.value || null })} />
                </label>
                <label className="text-xs">إلى
                  <input type="date" className={`${inputClass} mt-1`} value={range.dateTo ?? ""} onChange={(e) => setRange({ ...range, dateTo: e.target.value || null })} />
                </label>
              </>
            )}
          </>
        )}
        {tab === "products" && (
          <select aria-label="الترتيب" className={`${inputClass} !w-auto`} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="profit">الأعلى ربحًا</option>
            <option value="revenue">الأعلى إيرادًا</option>
            <option value="qty">الأكثر مبيعًا</option>
          </select>
        )}
        <span className="flex-1" />
        {exportKind && <button className={btnGhost} onClick={() => void exportNow(exportKind)}><Download size={16} /> تصدير CSV</button>}
        {exportKind && <button className={btnGhost} onClick={() => void exportXlsxNow(exportKind)}><Download size={16} /> تصدير Excel</button>}
        {tab === "purchases" && <button className={btnGhost} onClick={() => void exportNow("purchases_products")}><Download size={16} /> تصدير الأصناف</button>}
      </div>

      {tab === "sales" && sales && <SalesTab sales={sales} />}
      {tab === "products" && <ProductsTab products={products} sort={sort} />}
      {tab === "purchases" && purchases && <PurchasesTab purchases={purchases} />}
      {tab === "pnl" && pnl && <PnlTab pnl={pnl} />}
      {tab === "debts" && debts && <DebtsTab debts={debts} />}
      {tab === "inventory" && inv && <InventoryTab inv={inv} low={low} />}
    </div>
  );
}
