import { ChevronDown, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cardClass, toneBadgeClass, type Tone } from "./ui";

/**
 * قسم إعداد موحّد الشكل (بدل كل صفحة إعدادات كانت بتبني كارتها بنفسها بـ div عادي):
 * نفس كارت التطبيق (cardClass) + شارة أيقونة ملوّنة جنب العنوان، زي باقي عناوين
 * الأقسام في التطبيق (الداشبورد، شاشة الكاشير، ...). يسهّل لمحة العين السريعة
 * ("إيه القسم ده؟") بدل قراءة كل عنوان نصي لوحده.
 *
 * `collapsible`: يحوّل القسم لأكورديون (مقفول افتراضيًا لو defaultOpen=false) —
 * العنوان نفسه بيبقى زرار للفتح/القفل، مفيد للتبويبات اللي فيها أقسام كتير
 * نادر إنك تحتاجها كلها مرة واحدة (زي المستخدمون/الصيانة/النظام).
 */
export default function SettingsGroup({
  title,
  icon: Icon,
  tone = "slate",
  children,
  collapsible = false,
  defaultOpen = true,
}: {
  title: string;
  icon?: LucideIcon;
  tone?: Tone;
  children: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const isOpen = !collapsible || open;

  const header = (
    <>
      {Icon && (
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${toneBadgeClass[tone]}`}>
          <Icon size={16} />
        </span>
      )}
      <span className="flex-1 text-start">{title}</span>
      {collapsible && (
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      )}
    </>
  );

  return (
    <div className={`${cardClass} p-4`}>
      {collapsible ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-2 font-semibold"
        >
          {header}
        </button>
      ) : (
        <div className="flex items-center gap-2 font-semibold">{header}</div>
      )}
      {isOpen && <div className="space-y-3 pt-3">{children}</div>}
    </div>
  );
}
