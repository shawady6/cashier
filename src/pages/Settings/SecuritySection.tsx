import { useState } from "react";
import Alert from "../../components/Alert";
import { btnGhost, btnPrimary, inputClass } from "../../components/ui";
import ChangePasswordForm from "../Auth/ChangePasswordForm";
import { api } from "../../services/api";
import { useAuthStore } from "../../store/authStore";

// أرقام عربية-هندية (٠-٩) إلى أرقام لاتينية، نفس التطبيع المستخدم في الـ Rust
// (ascii_digits) حتى لا تُمسح أرقام الـ PIN بصمت لو المستخدم كتبها بلوحة مفاتيح عربية.
function toAsciiDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

/** حسابي: تغيير الباسورد والـ PIN، ومفتاح الاستعادة للمالك. */
export default function SecuritySection() {
  const { session, status, logout, lock } = useAuthStore();
  const [pw, setPw] = useState("");
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [keyPw, setKeyPw] = useState("");
  const [keyMsg, setKeyMsg] = useState<string | null>(null);

  async function savePin(clear: boolean) {
    try {
      await api.authSetPin(pw, clear ? null : pin);
      setMsg({ ok: true, text: clear ? "تم حذف الـ PIN" : "تم حفظ الـ PIN" });
      setPin("");
      setPw("");
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  }

  async function rotate() {
    setKeyMsg(null);
    try {
      setNewKey(await api.authRotateRecovery(keyPw));
      setKeyPw("");
    } catch (e) {
      setKeyMsg(String(e));
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        مسجّل الدخول: <b>{session?.displayName}</b> ({session?.roleName})
      </p>
      <div className="flex gap-2">
        <button type="button" className={btnGhost} onClick={() => void lock()}>
          قفل التطبيق الآن
        </button>
        <button type="button" className={btnGhost} onClick={() => void logout()}>
          تسجيل الخروج
        </button>
      </div>

      <div>
        <h4 className="mb-2 font-semibold">تغيير الباسورد</h4>
        <ChangePasswordForm />
      </div>

      {status?.pinEnabled && (
        <div className="space-y-3">
          <h4 className="font-semibold">PIN للبيع السريع</h4>
          <p className="text-xs text-slate-500">من 4 إلى 6 أرقام. يسمح بالبيع العادي فقط؛ باقي العمليات تحتاج الباسورد.</p>
          {msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm">
              الباسورد الحالي
              <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
            </label>
            <label className="text-sm">
              الـ PIN الجديد
              <input
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                className={`${inputClass} mt-1`}
                value={pin}
                onChange={(e) => setPin(toAsciiDigits(e.target.value).replace(/[^0-9]/g, ""))}
                autoComplete="off"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} disabled={!pw || pin.length < 4} onClick={() => void savePin(false)}>
              حفظ الـ PIN
            </button>
            <button type="button" className={btnGhost} disabled={!pw} onClick={() => void savePin(true)}>
              حذف الـ PIN
            </button>
          </div>
        </div>
      )}

      {session?.roleId === "role-owner" && (
        <div className="space-y-3">
          <h4 className="font-semibold">مفتاح الاستعادة</h4>
          <p className="text-xs text-slate-500">إنشاء مفتاح جديد يبطل القديم. احفظه بعيدًا عن الجهاز.</p>
          {keyMsg && <Alert kind="error">{keyMsg}</Alert>}
          {newKey ? (
            <div dir="ltr" className="select-all rounded-xl bg-slate-100 p-4 text-center font-mono text-lg tracking-wider dark:bg-slate-900">
              {newKey}
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <label className="text-sm">
                باسوردك
                <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={keyPw} onChange={(e) => setKeyPw(e.target.value)} autoComplete="current-password" />
              </label>
              <button type="button" className={btnGhost} disabled={!keyPw} onClick={() => void rotate()}>
                إنشاء مفتاح جديد
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
