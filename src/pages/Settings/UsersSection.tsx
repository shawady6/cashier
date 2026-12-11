import { useCallback, useEffect, useState } from "react";
import Alert from "../../components/Alert";
import Modal from "../../components/Modal";
import { KeyRound, Pencil, Shield, ShieldOff, Eraser, Eye, EyeOff, Wand2 } from "lucide-react";
import { btnGhost, btnPrimary, inputClass, selectOnFocus } from "../../components/ui";
import IconBtn, { IconBtnRow } from "../../components/IconBtn";
import { formatDateTime } from "../../lib/format";
import { api, type PermissionInfo, type RoleRecord, type UserRecord } from "../../services/api";
import { useSettingsStore } from "../../store/settingsStore";
import { useAuthStore } from "../../store/authStore";
import { useConfirm } from "../../components/ConfirmProvider";

type Msg = { ok: boolean; text: string } | null;

// مولّد باسورد عشوائي قوي (أحرف كبيرة/صغيرة/أرقام/رمز) بطول كافٍ دايمًا مهما كان الحد الأدنى المطلوب.
function generatePassword(minLen: number): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const len = Math.max(minLen, 10);
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function PasswordField({ value, onChange, minPassword }: { value: string; onChange: (v: string) => void; minPassword: number }) {
  const [show, setShow] = useState(false);
  return (
    <div className="mt-1 flex gap-1">
      <input
        dir="ltr"
        type={show ? "text" : "password"}
        className={`${inputClass} flex-1`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="new-password"
      />
      <IconBtn label={show ? "إخفاء الباسورد" : "إظهار الباسورد"} onClick={() => setShow((s) => !s)}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </IconBtn>
      <IconBtn label="توليد باسورد قوي" onClick={() => { onChange(generatePassword(minPassword)); setShow(true); }}>
        <Wand2 size={16} />
      </IconBtn>
    </div>
  );
}

const SEC_SETTINGS: { key: string; label: string; type: "num" | "bool"; min?: number; max?: number; hint?: string }[] = [
  { key: "sec_idle_minutes", label: "القفل التلقائي بعد (دقائق، 0 = إيقاف)", type: "num", min: 0, max: 240 },
  { key: "sec_max_attempts", label: "عدد المحاولات الفاشلة قبل التأخير", type: "num", min: 3, max: 10, hint: "التأخير: 30 ثانية ثم دقيقتين ثم 15 دقيقة، بدون قفل دائم" },
  { key: "sec_min_password", label: "أقل طول للباسورد", type: "num", min: 6, max: 32 },
  { key: "sec_pin_enabled", label: "السماح بالدخول السريع بـ PIN", type: "bool" },
  { key: "sec_manager_override", label: "السماح بموافقة المدير على العمليات الحساسة", type: "bool" },
];

export default function UsersSection() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [perms, setPerms] = useState<PermissionInfo[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [editUser, setEditUser] = useState<Partial<UserRecord> & { password?: string; mustChange?: boolean } | null>(null);
  const [resetFor, setResetFor] = useState<UserRecord | null>(null);
  const [editRole, setEditRole] = useState<{ id: string | null; name: string; pct: string; permissions: string[]; isSystem: boolean } | null>(null);
  const settings = useSettingsStore((s) => s.settings);
  const update = useSettingsStore((s) => s.update);
  const me = useAuthStore((s) => s.session);
  const confirm = useConfirm();

  const load = useCallback(async () => {
    try {
      const [u, r, p] = await Promise.all([api.listUsers(), api.listRoles(), api.listPermissions()]);
      setUsers(u);
      setRoles(r);
      setPerms(p);
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function run(fn: () => Promise<unknown>, okText: string) {
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      await load();
      return true;
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
      return false;
    }
  }

  async function saveSetting(key: string, value: string) {
    try {
      await update(key, value);
      setMsg({ ok: true, text: "تم حفظ إعداد الأمان" });
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    }
  }

  return (
    <div className="space-y-8">
      {msg && <Alert kind={msg.ok ? "ok" : "error"}>{msg.text}</Alert>}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="font-semibold">المستخدمون</h4>
          <button type="button" className={btnPrimary} onClick={() => setEditUser({ roleId: "role-cashier", mustChange: true })}>
            + مستخدم جديد
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 dark:bg-slate-900/40">
              <tr>
                <th className="py-2 text-start">الاسم</th>
                <th className="text-start">المستخدم</th>
                <th className="text-start">الدور</th>
                <th className="text-start">آخر دخول</th>
                <th className="text-start">الحالة</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-t border-slate-100 dark:border-slate-700">
                  <td className="py-2">{u.displayName}{u.id === me?.userId ? " (أنت)" : ""}</td>
                  <td dir="ltr" className="text-end">{u.username}</td>
                  <td>{u.roleName}</td>
                  <td className="text-xs text-slate-500">{formatDateTime(u.lastLoginAt)}</td>
                  <td>{u.isActive ? <span className="text-teal-700">نشط</span> : <span className="text-slate-400">معطّل</span>}{u.hasPin ? " · PIN" : ""}</td>
                  <td className="py-2 text-end">
                    <IconBtnRow>
                      <IconBtn label="تعديل البيانات" onClick={() => setEditUser({ ...u })}><Pencil size={16} /></IconBtn>
                      <IconBtn label="إعادة تعيين الباسورد" onClick={() => setResetFor(u)}><KeyRound size={16} /></IconBtn>
                      {u.hasPin && (
                        <IconBtn label="حذف الـ PIN" onClick={() => void run(() => api.clearUserPin(u.id), "تم حذف الـ PIN")}><Eraser size={16} /></IconBtn>
                      )}
                      {u.id !== me?.userId && (
                        <IconBtn
                          label={u.isActive ? "تعطيل الحساب" : "تفعيل الحساب"}
                          danger={u.isActive}
                          onClick={() =>
                            void (u.isActive
                              ? confirm(`تعطيل حساب "${u.displayName}"؟ لن يقدر يسجّل دخول بعد كده.`, { danger: true, confirmLabel: "تعطيل الحساب" }).then(
                                  (ok) => ok && run(() => api.setUserActive(u.id, false), "تم التعطيل"),
                                )
                              : run(() => api.setUserActive(u.id, true), "تم التفعيل"))
                          }
                        >
                          {u.isActive ? <ShieldOff size={16} /> : <Shield size={16} />}
                        </IconBtn>
                      )}
                    </IconBtnRow>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">المستخدم الذي له حركات لا يُحذف؛ يُعطَّل فقط وتبقى فواتيره في السجل.</p>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="font-semibold">الأدوار والصلاحيات</h4>
          <button type="button" className={btnGhost} onClick={() => setEditRole({ id: null, name: "", pct: "0", permissions: ["sell"], isSystem: false })}>
            + دور جديد
          </button>
        </div>
        <ul className="space-y-2">
          {roles.map((r) => (
            <li key={r.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
              <span>
                <b>{r.name}</b> <span className="text-slate-500">· {r.userCount} مستخدم · أقصى خصم {r.maxDiscountBp / 100}% · {r.permissions.length} صلاحية</span>
              </span>
              <span className="space-x-2 space-x-reverse">
                {r.id !== "role-owner" ? (
                  <button className="text-teal-700 hover:underline" onClick={() => setEditRole({ id: r.id, name: r.name, pct: String(r.maxDiscountBp / 100), permissions: r.permissions, isSystem: r.isSystem })}>
                    تعديل
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">ثابت</span>
                )}
                {!r.isSystem && r.userCount === 0 && (
                  <button
                    className="text-red-600 hover:underline"
                    onClick={() =>
                      void confirm(`حذف الدور "${r.name}"؟ ده إجراء لا يمكن التراجع عنه.`, { danger: true, confirmLabel: "حذف الدور" }).then(
                        (ok) => ok && run(() => api.deleteRole(r.id), "تم حذف الدور"),
                      )
                    }
                  >
                    حذف
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h4 className="font-semibold">سياسة الأمان</h4>
        <div className="grid gap-3 md:grid-cols-2">
          {SEC_SETTINGS.map((s) =>
            s.type === "bool" ? (
              <label key={s.key} className="flex items-center gap-2 text-sm md:col-span-2">
                <input type="checkbox" checked={settings[s.key] === "1"} onChange={(e) => void saveSetting(s.key, e.target.checked ? "1" : "0")} />
                {s.label}
              </label>
            ) : (
              <label key={s.key} className="text-sm">
                {s.label}
                <input
                  dir="ltr"
                  type="number"
                  min={s.min}
                  max={s.max}
                  className={`${inputClass} mt-1`}
                  defaultValue={settings[s.key]}
                  key={`${s.key}-${settings[s.key]}`}
                  onBlur={(e) => e.target.value !== settings[s.key] && void saveSetting(s.key, e.target.value)}
                />
                {s.hint && <span className="text-xs text-slate-500">{s.hint}</span>}
              </label>
            ),
          )}
        </div>
      </div>

      {editUser && (
        <UserModal
          user={editUser}
          roles={roles}
          minPassword={Number(settings.sec_min_password ?? 8)}
          onClose={() => setEditUser(null)}
          onSave={async (v) => {
            const ok = await run(
              () => api.saveUser({ id: v.id ?? null, username: v.username ?? "", displayName: v.displayName ?? "", roleId: v.roleId ?? "role-cashier", password: v.password ?? "", mustChangePassword: !!v.mustChange }),
              "تم حفظ المستخدم",
            );
            if (ok) setEditUser(null);
          }}
        />
      )}
      {resetFor && (
        <ResetModal
          user={resetFor}
          minPassword={Number(settings.sec_min_password ?? 8)}
          onClose={() => setResetFor(null)}
          onSave={async (pw, must) => {
            const ok = await run(() => api.resetUserPassword(resetFor.id, pw, must), "تم تغيير الباسورد");
            if (ok) setResetFor(null);
          }}
        />
      )}
      {editRole && (
        <Modal title={editRole.id ? `تعديل الدور: ${editRole.name}` : "دور جديد"} onClose={() => setEditRole(null)}>
          <div className="space-y-3">
            <label className="block text-sm">
              اسم الدور
              <input className={`${inputClass} mt-1`} value={editRole.name} onChange={(e) => setEditRole({ ...editRole, name: e.target.value })} />
            </label>
            <label className="block text-sm">
              أقصى خصم مسموح (%)
              <input dir="ltr" inputMode="decimal" className={`${inputClass} mt-1`} value={editRole.pct} onChange={(e) => setEditRole({ ...editRole, pct: e.target.value })} onFocus={selectOnFocus} />
              <span className="text-xs text-slate-500">فوق هذا الحد يحتاج الكاشير موافقة مدير.</span>
            </label>
            <fieldset className="max-h-80 space-y-3 overflow-y-auto">
              <legend className="mb-1 text-sm font-semibold">الصلاحيات</legend>
              {Object.entries(
                perms.reduce<Record<string, PermissionInfo[]>>((acc, p) => {
                  (acc[p.group] ??= []).push(p);
                  return acc;
                }, {}),
              ).map(([group, items]) => (
                <div key={group}>
                  <p className="mb-1 text-xs font-semibold text-slate-500">{group}</p>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {items.map((p) => (
                      <label key={p.key} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={editRole.permissions.includes(p.key)}
                          onChange={(e) =>
                            setEditRole({
                              ...editRole,
                              permissions: e.target.checked ? [...editRole.permissions, p.key] : editRole.permissions.filter((x) => x !== p.key),
                            })
                          }
                        />
                        {p.label}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </fieldset>
            <div className="flex gap-2">
              <button
                className={btnPrimary}
                onClick={async () => {
                  const bp = Math.round(Number(editRole.pct) * 100);
                  if (!Number.isFinite(bp)) return setMsg({ ok: false, text: "نسبة الخصم غير صالحة" });
                  const ok = await run(() => api.saveRole({ id: editRole.id, name: editRole.name, maxDiscountBp: bp, permissions: editRole.permissions }), "تم حفظ الدور");
                  if (ok) setEditRole(null);
                }}
              >
                حفظ
              </button>
              <button className={btnGhost} onClick={() => setEditRole(null)}>إلغاء</button>
            </div>
            <p className="text-xs text-slate-500">التعديل يسري فورًا على كل من يحمل هذا الدور.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function UserModal({
  user,
  roles,
  minPassword,
  onClose,
  onSave,
}: {
  user: Partial<UserRecord> & { password?: string; mustChange?: boolean };
  roles: RoleRecord[];
  minPassword: number;
  onClose: () => void;
  onSave: (v: Partial<UserRecord> & { password?: string; mustChange?: boolean }) => void | Promise<void>;
}) {
  const [v, setV] = useState(user);
  const isNew = !user.id;
  return (
    <Modal title={isNew ? "مستخدم جديد" : "تعديل مستخدم"} onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-sm">
          الاسم الظاهر
          <input className={`${inputClass} mt-1`} value={v.displayName ?? ""} onChange={(e) => setV({ ...v, displayName: e.target.value })} />
        </label>
        <label className="block text-sm">
          اسم المستخدم
          <input dir="ltr" className={`${inputClass} mt-1`} value={v.username ?? ""} onChange={(e) => setV({ ...v, username: e.target.value })} />
        </label>
        <label className="block text-sm">
          الدور
          <select className={`${inputClass} mt-1`} value={v.roleId} onChange={(e) => setV({ ...v, roleId: e.target.value })}>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        {isNew && (
          <>
            <label className="block text-sm">
              باسورد مبدئي (لا يقل عن {minPassword} أحرف)
              <PasswordField value={v.password ?? ""} onChange={(pw) => setV({ ...v, password: pw })} minPassword={minPassword} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!!v.mustChange} onChange={(e) => setV({ ...v, mustChange: e.target.checked })} />
              يغيّر الباسورد عند أول دخول
            </label>
          </>
        )}
        <div className="flex gap-2">
          <button className={btnPrimary} onClick={() => void onSave(v)}>حفظ</button>
          <button className={btnGhost} onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </Modal>
  );
}

function ResetModal({
  user,
  minPassword,
  onClose,
  onSave,
}: {
  user: UserRecord;
  minPassword: number;
  onClose: () => void;
  onSave: (pw: string, must: boolean) => void | Promise<void>;
}) {
  const [pw, setPw] = useState("");
  const [must, setMust] = useState(true);
  return (
    <Modal title={`إعادة تعيين باسورد ${user.displayName}`} onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-sm">
          الباسورد الجديد (لا يقل عن {minPassword} أحرف)
          <PasswordField value={pw} onChange={setPw} minPassword={minPassword} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={must} onChange={(e) => setMust(e.target.checked)} />
          يغيّره المستخدم عند أول دخول
        </label>
        <div className="flex gap-2">
          <button className={btnPrimary} disabled={!pw} onClick={() => void onSave(pw, must)}>حفظ</button>
          <button className={btnGhost} onClick={onClose}>إلغاء</button>
        </div>
      </div>
    </Modal>
  );
}
