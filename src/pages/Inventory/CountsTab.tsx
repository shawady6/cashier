import { ClipboardList, Eye, EyeOff, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import Alert from "../../components/Alert";
import Badge from "../../components/Badge";
import EmptyRow from "../../components/EmptyRow";
import Modal from "../../components/Modal";
import IconBtn, { IconBtnRow } from "../../components/IconBtn";
import { btnGhost, btnPrimary, cardClass, inputClass, selectOnFocus } from "../../components/ui";
import { formatDateTime, formatQty, milliToInput } from "../../lib/format";
import { api, type CountDetail, type CountRow, type Warehouse } from "../../services/api";

const statusLabel: Record<string, string> = { open: "مفتوح", finalized: "معتمد", cancelled: "ملغي" };

export default function CountsTab() {
  const [rows, setRows] = useState<CountRow[]>([]);
  const [wh, setWh] = useState<Warehouse[]>([]);
  const [newWh, setNewWh] = useState<string | null>(null);
  const [detail, setDetail] = useState<CountDetail | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  // جرد أعمى بالافتراضي: مين بيدخل الأرقام ميشوفش رصيد النظام ولا الفرق وهو لسه بيعدّ،
  // عشان يكون العد مستقل فعلًا. المراجع يقدر يظهرهم عمدًا للمراجعة بعد الإدخال.
  const [reveal, setReveal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmFinalize, setConfirmFinalize] = useState(false);

  const load = useCallback(() => {
    api.listCounts().then(setRows).catch((e) => setError(String(e)));
    api.listWarehouses().then((w) => setWh(w.filter((x) => x.isActive))).catch(() => undefined);
  }, []);
  useEffect(load, [load]);

  async function openCount(id: string) {
    setError(null);
    try {
      const d = await api.getCount(id);
      setDetail(d);
      setReveal(d.header.status !== "open");
      setConfirmFinalize(false);
      setVals(Object.fromEntries(d.items.map((i) => [i.id, i.countedQtyMilli == null ? "" : milliToInput(i.countedQtyMilli)])));
    } catch (e) {
      setError(String(e));
    }
  }
  const lines = () => Object.entries(vals).map(([itemId, v]) => ({ itemId, countedQty: v.trim() === "" ? null : v }));

  /** ملخص قبل الاعتماد: كام صنف اتعدّ، كام لسه فاضي، وكام فيه فرق عن رصيد النظام —
   * عشان محدش يعتمد الجرد وهو فاكر إن كل الأصناف اتعدّت وهي لسه ماتلمستش. */
  function finalizeSummary() {
    const items = detail?.items ?? [];
    let counted = 0;
    let uncounted = 0;
    let withDiff = 0;
    for (const i of items) {
      const v = (vals[i.id] ?? "").trim();
      if (v === "") {
        uncounted++;
        continue;
      }
      counted++;
      const m = /^\d+(\.\d{1,3})?$/.test(v) ? Math.round(Number(v) * 1000) : null;
      if (m != null && m !== i.systemQtyMilli) withDiff++;
    }
    return { total: items.length, counted, uncounted, withDiff };
  }

  async function create() {
    if (!newWh) return;
    try {
      const id = await api.createCount({ warehouseId: newWh });
      setNewWh(null);
      load();
      await openCount(id);
    } catch (e) {
      setError(String(e));
    }
  }
  async function run(fn: () => Promise<unknown>, okMsg?: string, close = false) {
    setError(null);
    try {
      await fn();
      if (okMsg) setMsg(okMsg);
      if (close) setDetail(null);
      load();
    } catch (e) {
      setError(String(e));
    }
  }

  const editable = detail?.header.status === "open";

  return (
    <div className="space-y-3">
      {error && !detail && <Alert kind="error">{error}</Alert>}
      {msg && <Alert kind="ok">{msg}</Alert>}
      <button className={btnPrimary} onClick={() => { setMsg(null); setNewWh(wh[0]?.id ?? ""); }}><Plus size={16} /> جرد جديد</button>
      <div className={`${cardClass} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
            <tr><th className="p-3 text-start">الرقم</th><th className="p-3 text-start">المخزن</th><th className="p-3 text-start">الحالة</th><th className="p-3 text-start">الأصناف</th><th className="p-3 text-start">التاريخ</th><th /></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <EmptyRow icon={ClipboardList} label="لا توجد عمليات جرد." colSpan={6} />}
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-slate-100 dark:border-slate-700">
                <td className="p-3 text-end" dir="ltr">{c.countNo}</td><td className="p-3">{c.warehouseName}</td>
                <td className="p-3">
                  <Badge tone={c.status === "finalized" ? "emerald" : c.status === "cancelled" ? "rose" : "amber"}>{statusLabel[c.status] ?? c.status}</Badge>
                </td><td className="p-3">{c.itemCount}</td>
                <td className="p-3 text-end" dir="ltr">{formatDateTime(c.createdAt)}</td>
                <td className="p-3 text-end">
                  <IconBtnRow>
                    <IconBtn label={c.status === "open" ? "متابعة الجرد" : "عرض"} onClick={() => openCount(c.id)}>
                      {c.status === "open" ? <Pencil size={16} /> : <Eye size={16} />}
                    </IconBtn>
                  </IconBtnRow>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {newWh !== null && (
        <Modal title="جرد جديد" onClose={() => setNewWh(null)}>
          <div className="space-y-3">
            <label className="block text-sm">المخزن
              <select className={`${inputClass} mt-1`} value={newWh} onChange={(e) => setNewWh(e.target.value)}>
                {wh.map((w) => <option key={w.id} value={w.id}>{w.nameAr}</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-500">يُسجَّل رصيد النظام لحظة بدء الجرد، والفرق يُطبَّق على الرصيد الحالي عند الاعتماد.</p>
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setNewWh(null)}>إلغاء</button>
              <button className={btnPrimary} onClick={create}>بدء الجرد</button>
            </div>
          </div>
        </Modal>
      )}
      {detail && (
        <Modal title={`جرد ${detail.header.countNo} — ${detail.header.warehouseName}`} onClose={() => { setDetail(null); setConfirmFinalize(false); }} wide>
          <div className="space-y-3">
            {error && <Alert kind="error">{error}</Alert>}
            {editable && (
              <button type="button" className={`${btnGhost} text-xs`} onClick={() => setReveal((r) => !r)}>
                {reveal ? <EyeOff size={14} /> : <Eye size={14} />}
                {reveal ? "إخفاء رصيد النظام (عدّ أعمى)" : "إظهار رصيد النظام (للمراجعة)"}
              </button>
            )}
            <div className="max-h-[55vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
                  <tr>
                    <th className="p-2 text-start">الصنف</th>
                    {reveal && <th className="p-2 text-start">رصيد النظام</th>}
                    <th className="p-2 text-start">المعدود</th>
                    {reveal && <th className="p-2 text-start">الفرق</th>}
                  </tr>
                </thead>
                <tbody>
                  {detail.items.map((i) => {
                    const v = vals[i.id] ?? "";
                    const counted = /^\d+(\.\d{1,3})?$/.test(v.trim()) ? Math.round(Number(v) * 1000) : null;
                    return (
                      <tr key={i.id} className="border-t border-slate-100 dark:border-slate-700">
                        <td className="p-2">{i.nameAr}{i.variantName ? ` — ${i.variantName}` : ""}</td>
                        {reveal && <td className="p-2">{formatQty(i.systemQtyMilli)} {i.baseUnitName}</td>}
                        <td className="p-2 w-32">
                          <input className={inputClass} dir="ltr" inputMode="decimal" disabled={!editable} value={v} onChange={(e) => setVals((s) => ({ ...s, [i.id]: e.target.value }))} onFocus={selectOnFocus} />
                        </td>
                        {reveal && <td className="p-2 text-end" dir="ltr">{counted == null ? "" : formatQty(counted - i.systemQtyMilli)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {editable && confirmFinalize && (() => {
              const s = finalizeSummary();
              return (
                <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-900/20">
                  <p>
                    من إجمالي {s.total} صنف: اتعدّ {s.counted}، وفيه فرق عن رصيد النظام في {s.withDiff} صنف
                    {s.uncounted > 0 ? `، و${s.uncounted} صنف لسه ما اتعدّش.` : "."}
                  </p>
                  {s.uncounted > 0 && (
                    <Alert kind="error">
                      {s.uncounted} صنف لسه ما اتعدّش. رصيدهم في النظام هيفضل زي ما هو من غير أي تعديل —
                      لو ده مش مقصود، ارجع وأكمل عدّهم الأول.
                    </Alert>
                  )}
                  <div className="flex flex-wrap justify-end gap-2">
                    <button className={btnGhost} onClick={() => setConfirmFinalize(false)}>رجوع</button>
                    <button
                      className={btnPrimary}
                      onClick={() => {
                        setConfirmFinalize(false);
                        void run(async () => { await api.saveCountLines(detail.header.id, lines()); await api.finalizeCount(detail.header.id); }, "تم اعتماد الجرد وتطبيق الفروق", true);
                      }}
                    >
                      تأكيد الاعتماد
                    </button>
                  </div>
                </div>
              );
            })()}
            {editable && !confirmFinalize && (
              <div className="flex flex-wrap justify-end gap-2">
                <button className={btnGhost} onClick={() => run(() => api.cancelCount(detail.header.id), "تم إلغاء الجرد", true)}>إلغاء الجرد</button>
                <button className={btnGhost} onClick={() => run(() => api.saveCountLines(detail.header.id, lines()), "تم حفظ الأرقام")}>حفظ</button>
                <button className={btnPrimary} onClick={() => setConfirmFinalize(true)}>اعتماد الجرد</button>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
