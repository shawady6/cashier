import { useState } from "react";
import Alert from "../../components/Alert";
import Modal from "../../components/Modal";
import { btnGhost, btnPrimary } from "../../components/ui";
import { api, type ImportReport } from "../../services/api";

const TEMPLATE_CSV =
  "sku,name_ar,name_en,category,brand,unit,purchase_price,sale_price,min_stock_qty,barcode\n" +
  ",منتج تجريبي,Sample Product,,,قطعة,10.00,15.00,5,\n";

function downloadTemplate() {
  const blob = new Blob(["﻿" + TEMPLATE_CSV], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "قالب_استيراد_منتجات.csv";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * استيراد منتجات من ملف CSV. الاستيراد إنشاء فقط — أي صف فيه SKU موجود
 * بالفعل يُتخطى بخطأ بدل الكتابة فوق منتج موجود (حماية من فقدان بيانات
 * زي المتغيرات أو الوحدات الإضافية اللي الملف البسيط ما بيمثلهاش).
 */
export default function ImportCsvDialog({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);

  async function pickAndImport() {
    setError(null);
    try {
      const path = await api.pickCsvFile();
      if (!path) return;
      setBusy(true);
      const r = await api.importProductsCsv(path);
      setReport(r);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="استيراد منتجات من CSV" onClose={onClose}>
      <div className="space-y-4">
        {error && <Alert kind="error">{error}</Alert>}
        <p className="text-sm text-slate-500">
          الاستيراد بينشئ منتجات جديدة فقط. أي صف فيه رمز صنف (SKU) موجود بالفعل في النظام بيتخطّى ولا يتم التعديل
          عليه، حماية من فقدان بيانات زي المتغيرات أو الوحدات الإضافية اللي الملف البسيط ما بيغطيهاش. الأعمدة
          المطلوبة: <span dir="ltr">name_ar, purchase_price, sale_price</span>. التصنيف/الماركة/الوحدة لازم تطابق
          اسم موجود بالفعل في النظام بالظبط، وإلا هتتسيب فاضية (أو الوحدة تاخد الافتراضي "قطعة").
        </p>
        <button type="button" className={btnGhost} onClick={downloadTemplate}>تحميل قالب CSV فاضي</button>

        {report && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
            <div>إجمالي الصفوف: {report.totalRows} — تم إنشاء: <span className="font-semibold text-teal-700">{report.created}</span> — أخطاء: <span className={report.errors.length > 0 ? "font-semibold text-red-600" : ""}>{report.errors.length}</span></div>
            {report.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-500"><tr><th className="text-start">صف</th><th className="text-start">السبب</th></tr></thead>
                  <tbody>
                    {report.errors.map((e, i) => (
                      <tr key={i} className="border-t border-slate-100 dark:border-slate-700">
                        <td className="py-1">{e.row}</td>
                        <td className="py-1">{e.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={() => { if (report) onDone(); else onClose(); }}>
            {report ? "تم" : "إلغاء"}
          </button>
          <button type="button" className={btnPrimary} disabled={busy} onClick={pickAndImport}>
            {busy ? "جارٍ الاستيراد…" : "اختيار ملف CSV واستيراد"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
