import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { cardClass, toneBadgeClass, type Tone } from "./ui";

export default function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "slate",
  trend,
}: {
  label: string;
  value: string;
  hint?: string;
  /** أيقونة اختيارية في دائرة ملوّنة أعلى يمين البطاقة — بتدي البطاقة هوية بصرية سريعة. */
  icon?: LucideIcon;
  /** لون شارة الأيقونة؛ بدون أيقونة محدّدة مفيش تأثير. */
  tone?: Tone;
  /** سهم صغير قبل الـ hint يوضّح هل الرقم ده تحسّن أو تراجع عن المقارنة (أمس مثلًا). */
  trend?: "up" | "down";
}) {
  return (
    <div className={`${cardClass} p-4`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
        {Icon && (
          <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${toneBadgeClass[tone]}`}>
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="mt-2 break-all text-xl font-bold" dir="auto">
        {value}
      </div>
      {hint && (
        <div className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          {trend === "up" && <ArrowUpRight size={14} className="text-emerald-500" />}
          {trend === "down" && <ArrowDownRight size={14} className="text-rose-500" />}
          <span>{hint}</span>
        </div>
      )}
    </div>
  );
}
