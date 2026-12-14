import { useState } from "react";
import { api, type Customer } from "../services/api";
import Alert from "./Alert";
import Modal from "./Modal";
import { btnGhost, btnPrimary, inputClass, selectOnFocus } from "./ui";

/**
 * إضافة عميل جديد بسرعة (اسم + تليفون بس) من أي مكان محتاج يختار عميل، من
 * غير ما تضطر تروح لصفحة العملاء المنفصلة. باقي بيانات العميل (العنوان،
 * الحد الائتماني، الملاحظات) تُضاف لاحقًا من صفحة العملاء لو احتجت.
 */
export default function QuickAddCustomerDialog({ onDone, onClose }: { onDone: (c: Customer) => void; onClose: () => void }) {
  const [nameAr, setNameAr] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!nameAr.trim()) {
      setError("اسم العميل مطلوب");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = await api.saveCustomer({ nameAr, phone, address: "", notes: "", creditLimit: "", isActive: true });
      const list = await api.listCustomers();
      const created = list.find((c) => c.id === id);
      if (created) onDone(created);
      else onClose();
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }

  return (
    <Modal title="إضافة عميل جديد" onClose={busy ? () => {} : onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        <label className="block text-sm">
          الاسم
          <input autoFocus className={`${inputClass} mt-1`} value={nameAr} onChange={(e) => setNameAr(e.target.value)} onFocus={selectOnFocus} />
        </label>
        <label className="block text-sm">
          رقم التليفون (اختياري)
          <input dir="ltr" className={`${inputClass} mt-1 text-end`} value={phone} onChange={(e) => setPhone(e.target.value)} onFocus={selectOnFocus} />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose} disabled={busy}>إلغاء</button>
          <button type="submit" className={btnPrimary} disabled={busy}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
        </div>
      </form>
    </Modal>
  );
}
