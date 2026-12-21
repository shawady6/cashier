import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cardClass, toneBadgeClass, type Tone } from "./ui";

/**
 * قسم إعداد موحّد الشكل (بدل كل صفحة إعدادات كانت بتبني كارتها بنفسها بـ div عادي):
 * نفس كارت التطبيق (cardClass) + شارة أيقونة ملوّنة جنب العنوان، زي باقي عناوين
 * الأقسام في التطبيق (الداشبورد، شاشة الكاشير، ...). يسهّل لمحة العين السريعة
 * ("إيه القسم ده؟") بدل قراءة كل عنوان نصي لوحده.
 */
export default function SettingsGroup({
  title,
  icon: Icon,
  tone = "slate",
  children,
}: {
  title: string;
  icon?: LucideIcon;
  tone?: Tone;
  children: ReactNode;
}) {
  return (
    <div className={`${cardClass} space-y-3 p-4`}>
      <div className="flex items-center gap-2 font-semibold">
        {Icon && (
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${toneBadgeClass[tone]}`}>
            <Icon size={16} />
          </span>
        )}
        <span>{title}</span>
      </div>
      {children}
    </div>
  );
}
