import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "../../components/Alert";
import Modal from "../../components/Modal";
import { inputClass } from "../../components/ui";
import { formatMoney } from "../../lib/format";
import ReturnDialog from "../Sales/ReturnDialog";
import { api, type SaleDetail, type SaleListItem } from "../../services/api";

/**
 * مرتجع سريع بدون مغادرة شاشة الكاشير: يفتح على آخر الفواتير مباشرة، وحقل البحث
 * يقبل رقم الفاتورة مكتوبًا أو ممسوحًا بالباركود (لو طُبع على الإيصال لاحقًا) بنفس آلية
 * أي حقل باركود آخر بالتطبيق — كتابة سريعة ثم Enter.
 */
export default function QuickReturnDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (cashRefund: number, credit: number, no: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<SaleListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SaleDetail | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const search = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const r = await api.listSales({ query: q.trim() || undefined, limit: 8 });
      setRows(r);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void search("");
    inputRef.current?.focus();
  }, [search]);

  useEffect(() => {
    const t = setTimeout(() => void search(query), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  async function open(id: string) {
    try {
      setSelected(await api.getSale(id));
    } catch (e) {
      setError(String(e));
    }
  }

  if (selected) {
    return (
      <ReturnDialog
        sale={selected}
        onClose={() => setSelected(null)}
        onDone={(cashRefund, credit, no) => onDone(cashRefund, credit, no)}
      />
    );
  }

  return (
    <Modal wide title="مرتجع سريع" onClose={onClose}>
      <div className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        <input
          ref={inputRef}
          dir="ltr"
          className={`${inputClass} text-end`}
          placeholder="رقم الفاتورة — اكتب أو امسح الباركود"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void search(query); }}
        />
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr>
              <th className="p-2 text-start">الفاتورة</th>
              <th className="p-2 text-start">الوقت</th>
              <th className="p-2 text-start">العميل</th>
              <th className="p-2 text-start">الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/40"
                onClick={() => void open(r.id)}
              >
                <td className="p-2 text-end" dir="ltr">{r.invoiceNo}</td>
                <td className="p-2 text-end" dir="ltr">{new Date(r.createdAt).toLocaleString("en-US", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</td>
                <td className="p-2">{r.customerName ?? "—"}</td>
                <td className="p-2">{formatMoney(r.totalMinor)}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={4} className="p-4 text-center text-slate-500">لا توجد نتائج</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
