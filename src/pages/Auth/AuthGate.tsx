import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Alert from "../../components/Alert";
import { btnGhost, btnPrimary, inputClass } from "../../components/ui";
import { api, type LoginName } from "../../services/api";
import { useAuthStore } from "../../store/authStore";
import ChangePasswordForm from "./ChangePasswordForm";

const POLL_MS = 5000;

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-slate-100 p-4 dark:bg-slate-900">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-800">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-teal-700 dark:bg-teal-900/40 dark:text-teal-200">
            <ShieldCheck size={24} aria-hidden />
          </div>
          <h1 className="text-xl font-bold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const { ready, status, session, loadError, refresh, setSession, lock } = useAuthStore();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Rust هو من يقفل بعد الخمول؛ نسأله دوريًا فقط ليظهر القفل.
  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => {
      api
        .authSession()
        .then((s) => setSession(s))
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [session?.userId, setSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // قفل فوري (بدون انتظار مهلة الخمول) لما شاشة الجهاز تختفي: قفل شاشة ويندوز،
  // تصغير النافذة، أو السكون. بدون ده ممكن الكاشير يسيب التطبيق مفتوح لحد ما
  // مهلة الخمول (دقائق) تخلص حتى لو ويندوز نفسه مقفول بالفعل.
  useEffect(() => {
    if (!session || session.locked) return;
    function onVisibility() {
      if (document.visibilityState === "hidden") {
        void lock();
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [session?.userId, session?.locked, lock]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return <div className="p-8 text-center text-slate-500">جارٍ التحميل...</div>;
  if (loadError)
    return (
      <Shell title="تعذر بدء النظام">
        <Alert kind="error">{loadError}</Alert>
        <button className={`${btnPrimary} mt-4 w-full justify-center`} onClick={() => void refresh()}>
          إعادة المحاولة
        </button>
      </Shell>
    );
  if (!status?.hasUsers) return <SetupOwner />;
  if (!session) return <Login />;
  return (
    <>
      {children}
      {session.locked && <LockScreen />}
      {!session.locked && session.mustChangePassword && <ForceChange />}
    </>
  );
}

function SetupOwner() {
  const { status, refresh } = useAuthStore();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError("الباسورد وتأكيده غير متطابقين");
    setBusy(true);
    setError(null);
    try {
      const r = await api.authSetupOwner(username, displayName, password);
      setKey(r.recoveryKey);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  if (key)
    return (
      <Shell title="مفتاح الاستعادة" subtitle="احفظه في مكان آمن بعيد عن الجهاز. يظهر مرة واحدة فقط.">
        <div className="space-y-4">
          <div dir="ltr" className="select-all rounded-xl bg-slate-100 p-4 text-center font-mono text-lg tracking-wider dark:bg-slate-900" data-testid="recovery-key">
            {key}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            لو نسيت باسورد المالك، ده الطريق الوحيد لاستعادة الحساب. لا يوجد باسورد افتراضي ولا طريقة لتخطي الدخول.
          </p>
          <div className="flex gap-2 print:hidden">
            <button type="button" className={`${btnGhost} flex-1 justify-center`} onClick={() => void navigator.clipboard?.writeText(key)}>
              نسخ المفتاح
            </button>
            <button type="button" className={`${btnGhost} flex-1 justify-center`} onClick={() => window.print()}>
              طباعة
            </button>
          </div>
          <label className="flex items-start gap-2 text-sm print:hidden">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1" />
            حفظت المفتاح في مكان آمن
          </label>
          <button className={`${btnPrimary} w-full justify-center print:hidden`} disabled={!saved} onClick={() => void refresh()}>
            متابعة
          </button>
        </div>
      </Shell>
    );

  return (
    <Shell title="إعداد حساب المالك" subtitle="أول مرة: أنشئ حساب المالك. هو صاحب كل الصلاحيات.">
      <form onSubmit={submit} className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        <label className="block text-sm">
          الاسم الظاهر
          <input className={`${inputClass} mt-1`} value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoFocus />
        </label>
        <label className="block text-sm">
          اسم المستخدم (إنجليزي)
          <input dir="ltr" className={`${inputClass} mt-1`} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </label>
        <label className="block text-sm">
          الباسورد (لا يقل عن {status?.minPassword ?? 8} أحرف)
          <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </label>
        <label className="block text-sm">
          تأكيد الباسورد
          <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
        </label>
        <button className={`${btnPrimary} w-full justify-center`} disabled={busy}>
          إنشاء الحساب
        </button>
      </form>
    </Shell>
  );
}

function Login() {
  const { status, setSession } = useAuthStore();
  const [names, setNames] = useState<LoginName[]>([]);
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [mode, setMode] = useState<"password" | "pin">("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recover, setRecover] = useState(false);
  const secretRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.authLoginNames().then(setNames).catch(() => undefined);
  }, []);

  const picked = names.find((n) => n.username === username);
  const pinAvailable = !!status?.pinEnabled && !!picked?.hasPin;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = mode === "pin" && pinAvailable ? await api.authLoginPin(username, secret) : await api.authLogin(username, secret);
      setSecret("");
      setSession(s);
    } catch (err) {
      setError(String(err));
      setSecret("");
    } finally {
      setBusy(false);
    }
  }

  if (recover) return <Recover onBack={() => setRecover(false)} />;

  return (
    <Shell title="تسجيل الدخول">
      <form onSubmit={submit} className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        {names.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="المستخدمون">
            {names.map((n) => (
              <button
                key={n.username}
                type="button"
                onClick={() => {
                  setUsername(n.username);
                  setMode(n.hasPin && status?.pinEnabled ? "pin" : "password");
                  setSecret("");
                  setTimeout(() => secretRef.current?.focus(), 0);
                }}
                className={`rounded-lg border px-3 py-1.5 text-sm ${username === n.username ? "border-teal-600 bg-teal-50 font-semibold text-teal-800 dark:bg-teal-900/40 dark:text-teal-200" : "border-slate-300 dark:border-slate-600"}`}
              >
                {n.displayName}
              </button>
            ))}
          </div>
        )}
        <label className="block text-sm">
          اسم المستخدم
          <input dir="ltr" className={`${inputClass} mt-1`} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
        </label>
        {pinAvailable && (
          <div className="flex gap-2 text-sm" role="tablist">
            <button type="button" role="tab" aria-selected={mode === "pin"} className={mode === "pin" ? "font-bold text-teal-700" : "text-slate-500"} onClick={() => setMode("pin")}>
              PIN
            </button>
            <span className="text-slate-300">|</span>
            <button type="button" role="tab" aria-selected={mode === "password"} className={mode === "password" ? "font-bold text-teal-700" : "text-slate-500"} onClick={() => setMode("password")}>
              الباسورد
            </button>
          </div>
        )}
        <label className="block text-sm">
          {mode === "pin" && pinAvailable ? "الـ PIN" : "الباسورد"}
          <input
            ref={secretRef}
            dir="ltr"
            type="password"
            inputMode={mode === "pin" && pinAvailable ? "numeric" : undefined}
            className={`${inputClass} mt-1 text-lg`}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="current-password"
            autoFocus={!!username}
          />
        </label>
        {mode === "pin" && pinAvailable && <p className="text-xs text-slate-500">الدخول بالـ PIN للبيع العادي فقط؛ باقي العمليات تحتاج الباسورد.</p>}
        <button className={`${btnPrimary} w-full justify-center`} disabled={busy || !username || !secret}>
          <Lock size={16} aria-hidden /> دخول
        </button>
        <button type="button" className="w-full text-center text-sm text-slate-500 underline" onClick={() => setRecover(true)}>
          نسيت باسورد المالك؟
        </button>
      </form>
    </Shell>
  );
}

function Recover({ onBack }: { onBack: () => void }) {
  const [username, setUsername] = useState("");
  const [key, setKey] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setNewKey(await api.authRecoverOwner(username, key, pw));
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  if (newKey)
    return (
      <Shell title="تمت الاستعادة" subtitle="تم تغيير الباسورد. هذا مفتاح الاستعادة الجديد، والقديم لم يعد صالحًا.">
        <div dir="ltr" className="select-all rounded-xl bg-slate-100 p-4 text-center font-mono text-lg tracking-wider dark:bg-slate-900">{newKey}</div>
        <div className="mt-3 flex gap-2 print:hidden">
          <button type="button" className={`${btnGhost} flex-1 justify-center`} onClick={() => void navigator.clipboard?.writeText(newKey)}>
            نسخ المفتاح
          </button>
          <button type="button" className={`${btnGhost} flex-1 justify-center`} onClick={() => window.print()}>
            طباعة
          </button>
        </div>
        <button className={`${btnPrimary} mt-2 w-full justify-center print:hidden`} onClick={onBack}>
          الرجوع لتسجيل الدخول
        </button>
      </Shell>
    );

  return (
    <Shell title="استعادة حساب المالك" subtitle="اكتب اسم المالك ومفتاح الاستعادة، ثم باسورد جديد.">
      <form onSubmit={submit} className="space-y-3">
        {error && <Alert kind="error">{error}</Alert>}
        <label className="block text-sm">
          اسم المستخدم
          <input dir="ltr" className={`${inputClass} mt-1`} value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className="block text-sm">
          مفتاح الاستعادة
          <input dir="ltr" className={`${inputClass} mt-1 font-mono`} value={key} onChange={(e) => setKey(e.target.value)} />
        </label>
        <label className="block text-sm">
          الباسورد الجديد
          <input dir="ltr" type="password" className={`${inputClass} mt-1`} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        </label>
        <button className={`${btnPrimary} w-full justify-center`} disabled={busy}>
          <KeyRound size={16} aria-hidden /> استعادة
        </button>
        <button type="button" className="w-full text-center text-sm text-slate-500 underline" onClick={onBack}>
          رجوع
        </button>
      </form>
    </Shell>
  );
}

function LockScreen() {
  const { session, setSession, logout } = useAuthStore();
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setSession(await api.authUnlock(secret));
      setSecret("");
    } catch (err) {
      setError(String(err));
      setSecret("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900" role="dialog" aria-modal="true" aria-label="التطبيق مقفول">
      <Shell title="التطبيق مقفول" subtitle={`مسجّل الدخول: ${session?.displayName ?? ""}. سلتك المفتوحة محفوظة.`}>
        <form onSubmit={submit} className="space-y-3">
          {error && <Alert kind="error">{error}</Alert>}
          <label className="block text-sm">
            الباسورد{session?.viaPin ? " أو الـ PIN" : ""}
            <input dir="ltr" type="password" className={`${inputClass} mt-1 text-lg`} value={secret} onChange={(e) => setSecret(e.target.value)} autoFocus autoComplete="current-password" />
          </label>
          <button className={`${btnPrimary} w-full justify-center`} disabled={busy || !secret}>
            فتح القفل
          </button>
          <button type="button" className={`${btnGhost} w-full justify-center`} onClick={() => void logout()}>
            تبديل المستخدم / تسجيل الخروج
          </button>
        </form>
      </Shell>
    </div>
  );
}

function ForceChange() {
  const { setSession, session } = useAuthStore();
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900" role="dialog" aria-modal="true" aria-label="تغيير الباسورد">
      <Shell title="غيّر الباسورد" subtitle="لازم تختار باسورد خاص بك قبل المتابعة.">
        <ChangePasswordForm
          onDone={async () => setSession(await api.authSession())}
          submitLabel="حفظ ومتابعة"
          username={session?.username}
        />
      </Shell>
    </div>
  );
}
