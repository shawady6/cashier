import { Eye, Pencil, Plus, Truck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Alert from "../../components/Alert";
import Badge from "../../components/Badge";
import PageHeader from "../../components/PageHeader";
import IconBtn, { IconBtnRow } from "../../components/IconBtn";
import { btnGhost, btnPrimary, cardClass, inputClass, toneBadgeClass } from "../../components/ui";
import { formatMoney } from "../../lib/format";
import { api, type LowStockRow, type PurchaseRow } from "../../services/api";
import PurchaseEditor from "./PurchaseEditor";
import PurchaseView from "./PurchaseView";

export const statusLabel: Record<string, string> = { draft: "مسودة", received: "مستلمة", cancelled: "ملغاة" };

export default function PurchasesPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [rows, setRows] = useState<PurchaseRow[]>([]);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<string | null | undefined>(undefined); // undefined = مغلق، null = جديد
  const [viewing, setViewing] = useState<{ id: string; confirm: boolean } | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [onlyOutstanding, setOnlyOutstanding] = useState(false);
  // أصناف ناقصة جاية من رابط "إنشاء مسودة شراء" في المخزون/التقارير — تُستهلك مرة واحدة فقط.
  const [lowStockDraft] = useState<LowStockRow[] | undefined>((location.state as { lowStock?: LowStockRow[] } | null)?.lowStock);

  useEffect(() => {
    if (lowStockDraft && lowStockDraft.length > 0) {
      setEditing(null);
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(() => {
    api.listPurchases({ status: status || undefined, query: query || undefined }).then(setRows).catch((e) => setError(String(e)));
    api.listPurchases({ status: "draft" }).then((r) => setPending(r.length)).catch(() => setPending(0));
  }, [status, query]);
  useEffect(load, [load]);

  const outstandingOf = (p: PurchaseRow) =>
    p.status === "cancelled" ? 0 : Math.max(0, p.totalMinor - p.paidMinor - p.returnedMinor);
  const visibleRows = onlyOutstanding ? rows.filter((p) => outstandingOf(p) > 0) : rows;
  const totalOutstanding = rows.reduce((s, p) => s + outstandingOf(p), 0);

  return (
    <div className="max-w-6xl">
      <PageHeader title="المشتريات" />
      {error && <Alert kind="error">{error}</Alert>}
      {pending > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          <span>عندك {pending} {pending === 1 ? "فاتورة شراء مسودة" : "فواتير شراء مسودة"} لم تُضف للمخزن</span>
          <button className={btnGhost} onClick={() => setStatus("draft")}>عرض المسودات</button>
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <button className={btnPrimary} onClick={() => setEditing(null)}><Plus size={16} /> فاتورة شراء جديدة</button>
        <select className={`${inputClass} max-w-[10rem]`} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(statusLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input className={`${inputClass} max-w-xs`} placeholder="بحث برقم الفاتورة أو المورد" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button
          type="button"
          className={onlyOutstanding ? btnPrimary : btnGhost}
          onClick={() => setOnlyOutstanding((v) => !v)}
        >
          عليها متبقي{onlyOutstanding ? " (الكل)" : ""}
        </button>
      </div>
      {totalOutstanding > 0 && (
        <p className="mb-2 text-sm text-slate-600 dark:text-slate-300">
          إجمالي المتبقي لكل الموردين: <strong className="text-red-700 dark:text-red-400">{formatMoney(totalOutstanding)}</strong>
        </p>
      )}
      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr>
              <th className="p-3 text-start">الرقم</th><th className="p-3 text-start">المورد</th><th className="p-3 text-start">فاتورة المورد</th>
              <th className="p-3 text-start">الحالة</th><th className="p-3 text-start">الإجمالي</th><th className="p-3 text-start">المدفوع</th>
              <th className="p-3 text-start">المتبقي</th><th className="p-3 text-start">المرتجع</th><th />
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 && (
              <tr><td colSpan={9} className="p-10 text-center text-slate-400">
                <span className={`mx-auto mb-2 flex size-11 items-center justify-center rounded-full ${toneBadgeClass.slate}`}><Truck size={20} /></span>
                لا توجد فواتير شراء.
              </td></tr>
            )}
            {visibleRows.map((p) => {
              const outstanding = outstandingOf(p);
              return (
                <tr key={p.id} className="border-t border-slate-100 dark:border-slate-700">
                  <td className="p-3 text-end" dir="ltr">{p.purchaseNo}</td><td className="p-3">{p.supplierName}</td><td className="p-3">{p.supplierInvoiceNo}</td>
                  <td className="p-3">
                    {p.status === "draft" ? (
                      <Badge tone="amber">مسودة — لم تُضف للمخزن</Badge>
                    ) : p.status === "cancelled" ? (
                      <Badge tone="rose">{statusLabel[p.status] ?? p.status}</Badge>
                    ) : (
                      <Badge tone="emerald">{statusLabel[p.status] ?? p.status}</Badge>
                    )}
                  </td><td className="p-3">{formatMoney(p.totalMinor)}</td>
                  <td className="p-3">{formatMoney(p.paidMinor)}</td>
                  <td className="p-3">
                    {outstanding > 0 ? (
                      <span className="font-semibold text-red-700 dark:text-red-400">{formatMoney(outstanding)}</span>
                    ) : (
                      <Badge tone="emerald">مسدّدة</Badge>
                    )}
                  </td>
                  <td className="p-3">{formatMoney(p.returnedMinor)}</td>
                  <td className="p-3 text-end">
                    {p.status === "draft" ? (
                      <IconBtnRow>
                        <IconBtn label="تعديل" onClick={() => setEditing(p.id)}><Pencil size={16} /></IconBtn>
                        <button className={btnPrimary} onClick={() => setViewing({ id: p.id, confirm: true })}>استلام</button>
                      </IconBtnRow>
                    ) : (
                      <IconBtnRow>
                        <IconBtn label="عرض" onClick={() => setViewing({ id: p.id, confirm: false })}><Eye size={16} /></IconBtn>
                        {outstanding > 0 && (
                          <button className={btnPrimary} onClick={() => setViewing({ id: p.id, confirm: false })}>دفع</button>
                        )}
                      </IconBtnRow>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editing !== undefined && (
        <PurchaseEditor
          id={editing}
          initialLowStock={editing === null ? lowStockDraft : undefined}
          onClose={() => setEditing(undefined)}
          onSaved={(id, receiveNow) => { setEditing(undefined); load(); if (receiveNow) setViewing({ id, confirm: true }); }}
        />
      )}
      {viewing && <PurchaseView id={viewing.id} startConfirm={viewing.confirm} onClose={() => { setViewing(null); load(); }} />}
    </div>
  );
}
