import type { ReactNode } from "react";
import { toneBadgeClass, type Tone } from "./ui";

/** شارة حالة صغيرة (مدفوعة/جزئي/مسودة/...) بلون دلالي موحّد مع باقي التطبيق. */
export default function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${toneBadgeClass[tone]}`}>{children}</span>;
}
