import { create } from "zustand";
import { api, type AuthStatus, type SessionInfo } from "../services/api";

interface AuthState {
  ready: boolean;
  status: AuthStatus | null;
  session: SessionInfo | null;
  loadError: string | null;
  /** يُحمَّل من Rust، والواجهة تعرض فقط. */
  refresh: () => Promise<void>;
  setSession: (s: SessionInfo | null) => void;
  logout: () => Promise<void>;
  lock: () => Promise<void>;
  can: (perm: string) => boolean;
  canAny: (perms: string[]) => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  ready: false,
  status: null,
  session: null,
  loadError: null,
  refresh: async () => {
    try {
      const [status, session] = await Promise.all([api.authStatus(), api.authSession()]);
      set({ status, session, ready: true, loadError: null });
    } catch (e) {
      set({ ready: true, loadError: String(e) });
    }
  },
  setSession: (session) => set({ session }),
  logout: async () => {
    try {
      await api.authLogout();
    } finally {
      set({ session: null });
    }
  },
  lock: async () => {
    await api.authLock();
    const s = get().session;
    if (s) set({ session: { ...s, locked: true } });
  },
  can: (perm) => !!get().session?.permissions.includes(perm),
  canAny: (perms) => perms.some((p) => get().can(p)),
}));

/** الاستخدام داخل المكونات (يعيد الرسم عند تغيّر الجلسة). */
export function useCan() {
  const session = useAuthStore((s) => s.session);
  return (perm: string) => !!session?.permissions.includes(perm);
}
