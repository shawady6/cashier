import type { FocusEvent } from "react";

export const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900";

/**
 * تحديد كل محتوى الحقل عند التركيز عليه، لاستخدامها على حقول المبالغ والكميات.
 * بمنع الكتابة من الإضافة لقيمة موجودة بالغلط (مثل تعديل "10" فيبقى "1050")
 * وهو سبب شائع لأخطاء المبالغ، لازم الكتابة تستبدل القيمة القديمة بالكامل.
 */
export function selectOnFocus(e: FocusEvent<HTMLInputElement>) {
  e.target.select();
}
export const btnPrimary =
  "inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-[box-shadow,background-color] hover:bg-teal-700 hover:shadow disabled:opacity-50 disabled:shadow-none";
export const btnGhost =
  "inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm transition-colors hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700";
export const cardClass = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800";
/** بطاقة تفاعلية (رابط/زرار) تبان واضح إنها قابلة للضغط من غير أي حركة مبالغ فيها — ظل بس بيتوضّح عند المرور. */
export const cardInteractiveClass = `${cardClass} transition-shadow hover:shadow-md`;

/** ألوان دلالية خفيفة لشارات الأيقونات في بطاقات الملخص — نفس اللوح في كل الشاشات بدل ما كل صفحة تخترع ألوانها. */
export type Tone = "teal" | "sky" | "emerald" | "amber" | "violet" | "rose" | "slate";
export const toneBadgeClass: Record<Tone, string> = {
  teal: "bg-teal-50 text-teal-600 dark:bg-teal-900/30 dark:text-teal-300",
  sky: "bg-sky-50 text-sky-600 dark:bg-sky-900/30 dark:text-sky-300",
  emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300",
  violet: "bg-violet-50 text-violet-600 dark:bg-violet-900/30 dark:text-violet-300",
  rose: "bg-rose-50 text-rose-600 dark:bg-rose-900/30 dark:text-rose-300",
  slate: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
};
