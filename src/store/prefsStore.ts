import { create } from "zustand";
import { api } from "../services/api";

/** تفضيلات واجهة خاصة بالمستخدم الحالي فقط (مثل ترتيب القائمة الجانبية). تُقرأ وتُكتب في Rust عبر get_my_prefs/set_my_pref. */
interface PrefsState {
  prefs: Record<string, string>;
  loaded: boolean;
  load: () => Promise<void>;
  clear: () => void;
  navOrder: () => string[] | null;
  setNavOrder: (order: string[]) => Promise<void>;
}

export const usePrefsStore = create<PrefsState>((set, get) => ({
  prefs: {},
  loaded: false,
  load: async () => {
    try {
      const prefs = await api.getMyPrefs();
      set({ prefs, loaded: true });
    } catch {
      set({ prefs: {}, loaded: true });
    }
  },
  clear: () => set({ prefs: {}, loaded: false }),
  navOrder: () => {
    const raw = get().prefs.nav_order;
    if (!raw) return null;
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : null;
    } catch {
      return null;
    }
  },
  setNavOrder: async (order) => {
    const value = JSON.stringify(order);
    await api.setMyPref("nav_order", value);
    set({ prefs: { ...get().prefs, nav_order: value } });
  },
}));
