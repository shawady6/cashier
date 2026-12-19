import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";

export default function Modal({
  title,
  onClose,
  children,
  wide,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** لو موجود، بيتثبّت أسفل النافذة دايمًا (مثلاً أزرار الحفظ/الإلغاء) بينما المحتوى يتمرّر لوحده. */
  footer?: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`my-6 flex w-full flex-col ${wide ? "max-w-4xl" : "max-w-lg"} ${footer ? "max-h-[88vh]" : ""} rounded-2xl bg-white shadow-xl dark:bg-slate-800`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-slate-700">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="إغلاق" className="rounded-lg p-1.5 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700">
            <X size={18} />
          </button>
        </div>
        <div className={footer ? "flex-1 overflow-y-auto p-5" : "p-5"}>{children}</div>
        {footer && <div className="border-t border-slate-200 p-4 dark:border-slate-700">{footer}</div>}
      </div>
    </div>
  );
}
