import { create } from "zustand";
import { api } from "../services/api";

function applyTheme(theme: string) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

interface SettingsState {
  settings: Record<string, string>;
  loaded: boolean;
  error: string | null;
  load: () => Promise<void>;
  /** قبل تسجيل الدخول فقط: الوضع الداكن/الفاتح لرسم شاشة الدخول بالمظهر الصحيح. */
  loadPublic: () => Promise<void>;
  update: (key: string, value: string) => Promise<void>;
  /** حفظ عدة إعدادات دفعة واحدة (نداء واحد لـ Tauri، إما كلها تتحفظ أو ولا واحدة). */
  updateMany: (entries: [string, string][]) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: {},
  loaded: false,
  error: null,
  load: async () => {
    try {
      const settings = await api.getSettings();
      applyTheme(settings.theme ?? "light");
      set({ settings, loaded: true, error: null });
    } catch (e) {
      set({ error: String(e), loaded: true });
    }
  },
  loadPublic: async () => {
    try {
      const pub = await api.getPublicSettings();
      applyTheme(pub.theme ?? "light");
    } catch {
      // شاشة الدخول تفضل بالمظهر الافتراضي لو الاستدعاء فشل لأي سبب.
    }
  },
  update: async (key, value) => {
    await api.setSetting(key, value);
    if (key === "theme") applyTheme(value);
    set({ settings: { ...get().settings, [key]: value } });
  },
  updateMany: async (entries) => {
    await api.setSettings(entries);
    const theme = entries.find(([k]) => k === "theme")?.[1];
    if (theme) applyTheme(theme);
    set({ settings: { ...get().settings, ...Object.fromEntries(entries) } });
  },
}));
