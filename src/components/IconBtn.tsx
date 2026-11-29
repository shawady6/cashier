import type { ReactNode } from "react";

/**
 * زرار إجراء دائري صغير لصفوف الجداول (تعديل / حذف / تفعيل ... إلخ).
 * هذا هو النمط الموحّد لكل أزرار الإجراءات في الجداول بالتطبيق —
 * لا تُنشئ نمطًا بديلًا (روابط نصية، أيقونات عارية، قوائم منسدلة) في صفحة جديدة.
 */
export default function IconBtn({
  label,
  danger,
  onClick,
  disabled,
  children,
}: {
  label: string;
  danger?: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-full p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        danger
          ? "text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30"
          : "text-slate-400 hover:bg-teal-50 hover:text-teal-700 dark:hover:bg-teal-900/30 dark:hover:text-teal-300"
      }`}
    >
      {children}
    </button>
  );
}

/** حاوية صف الأزرار: وضع متجاور مع فجوة صغيرة، تُستخدم في عمود الإجراءات الأخير بكل جدول. */
export function IconBtnRow({ children }: { children: ReactNode }) {
  return <div className="inline-flex items-center justify-end gap-1">{children}</div>;
}
