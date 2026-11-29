import { useState, type FormEvent } from "react";
import Alert from "./Alert";
import Modal from "./Modal";
import { btnGhost, btnPrimary, inputClass } from "./ui";
import type { OverrideInput } from "../services/api";

/** موافقة مدير: يُدخل المعتمِد اسمه وباسورده، ويتحقق Rust من الصلاحية ويسجل الموافقة. */
export default function ApprovalDialog({
  message,
  onApprove,
  onClose,
}: {
  message: string;
  onApprove: (a: OverrideInput) => void | Promise<void>;
  onClose: () => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onApprove({ username, password });
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <Modal title="موافقة مدير" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert kind="error">{message}</Alert>
        <label className="block text-sm">
          اسم المدير
          <input dir="ltr" autoFocus className={`${inputClass} mt-1`} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
        </label>
        <label className="block text-sm">
          باسورد المدير
          <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
        </label>
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={busy || !username || !password}>
            موافقة
          </button>
          <button type="button" className={btnGhost} onClick={onClose}>
            إلغاء
          </button>
        </div>
      </form>
    </Modal>
  );
}
