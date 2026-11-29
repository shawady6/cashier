import { useState, type FormEvent } from "react";
import Alert from "../../components/Alert";
import { btnPrimary, inputClass } from "../../components/ui";
import { api } from "../../services/api";

export default function ChangePasswordForm({
  onDone,
  submitLabel = "تغيير الباسورد",
}: {
  onDone?: () => void | Promise<void>;
  submitLabel?: string;
  username?: string;
}) {
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(false);
    if (newPw !== confirm) return setError("الباسورد الجديد وتأكيده غير متطابقين");
    setBusy(true);
    try {
      await api.authChangePassword(oldPw, newPw);
      setOldPw("");
      setNewPw("");
      setConfirm("");
      setOk(true);
      await onDone?.();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {error && <Alert kind="error">{error}</Alert>}
      {ok && <Alert kind="ok">تم تغيير الباسورد</Alert>}
      <label className="block text-sm">
        الباسورد الحالي
        <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" />
      </label>
      <label className="block text-sm">
        الباسورد الجديد
        <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
      </label>
      <label className="block text-sm">
        تأكيد الباسورد الجديد
        <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </label>
      <button className={btnPrimary} disabled={busy || !oldPw || !newPw}>
        {submitLabel}
      </button>
    </form>
  );
}
