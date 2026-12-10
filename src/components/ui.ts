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
  "inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700";
export const cardClass = "rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800";
