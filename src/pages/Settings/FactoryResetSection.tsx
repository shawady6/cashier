import { useState } from "react";
import Alert from "../../components/Alert";
import Modal from "../../components/Modal";
import { btnGhost, btnPrimary, inputClass } from "../../components/ui";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/authStore";

const CONFIRM_PHRASE = "تصفير البيانات التجريبية";

/**
 * تصفير بيانات التجربة: إنهاء مرحلة التدريب وبدء رحلة المحل الحقيقية.
 * متاح لحساب المالك فقط. يأخذ نسخة أمان كاملة من بيانات التجربة أولًا (لا شيء يُفقد)،
 * ثم يبدأ من الصفر: فواتير ومخزون وعملاء وموردون فارغة، مع إبقاء بيانات المحل
 * والإعدادات وحسابات المستخدمين وصلاحياتهم كما هي.
 */
export default function FactoryResetSection() {
  const session = useAuthStore((s) => s.session);
  const [open, setOpen] = useState(false);
  const [ack, setAck] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (session?.roleId !== "role-owner") {
    return <p className="text-sm text-slate-500 dark:text-slate-400">هذا الإجراء متاح لحساب المالك فقط.</p>;
  }

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const safety = await api.factoryReset(text);
      setOpen(false);
      setRestarting(true);
      void safety;
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <Alert kind="error">
        هذا الإجراء مخصّص لإنهاء مرحلة التجربة قبل انطلاق المحل فعليًا. يمسح كل الفواتير والمخزون والعملاء
        والموردين والمشتريات ليبدأ المحل رحلته برقم فواتير جديد ومخزن واحد فارغ، لكنه يحتفظ ببيانات المحل
        والإعدادات وحسابات المستخدمين وصلاحياتهم كما هي. تُؤخذ نسخة أمان كاملة من بيانات التجربة الحالية
        قبل أي شيء، فلا يُفقد منها شيء نهائيًا — يمكن الرجوع إليها لاحقًا من قسم النسخ الاحتياطي عند الحاجة.
      </Alert>
      {restarting && <Alert kind="ok">تم التصفير وحُفظت نسخة أمان من بيانات التجربة. يُعاد تشغيل البرنامج الآن…</Alert>}
      <button type="button" className={btnGhost} disabled={restarting} onClick={() => setOpen(true)}>
        تصفير بيانات التجربة وبدء رحلة المحل
      </button>
      {open && (
        <Modal title="تأكيد تصفير بيانات التجربة" onClose={() => setOpen(false)}>
          <div className="space-y-4 text-sm">
            {error && <Alert kind="error">{error}</Alert>}
            <Alert kind="error">
              لا تراجع عن هذا إلا باستعادة نسخة الأمان يدويًا. تأكد أنك انتهيت من تجربة البرنامج فعلًا قبل المتابعة.
            </Alert>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>أعلم أن هذا يمسح كل فواتير ومخزون وعملاء وموردي بيانات التجربة، وأنني انتهيت من التجربة.</span>
            </label>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">
                اكتب العبارة التالية للتأكيد: <span dir="rtl" className="font-bold text-slate-700 dark:text-slate-200">{CONFIRM_PHRASE}</span>
              </label>
              <input className={inputClass} value={text} onChange={(e) => setText(e.target.value)} disabled={!ack} />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                className={btnPrimary}
                disabled={busy || !ack || text !== CONFIRM_PHRASE}
                onClick={() => void run()}
              >
                تصفير الآن وإعادة التشغيل
              </button>
              <button type="button" className={btnGhost} onClick={() => setOpen(false)}>
                إلغاء
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
