import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { ReactNode } from "react";

const styles = {
  ok: { box: "bg-teal-50 text-teal-800 dark:bg-teal-900/30 dark:text-teal-200", icon: "text-teal-600 dark:text-teal-300", Icon: CheckCircle2 },
  warn: { box: "bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200", icon: "text-amber-600 dark:text-amber-300", Icon: AlertTriangle },
  error: { box: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-200", icon: "text-red-600 dark:text-red-300", Icon: XCircle },
} as const;

export default function Alert({ kind, children }: { kind: "error" | "ok" | "warn"; children: ReactNode }) {
  const s = styles[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`flex items-start gap-2 rounded-xl p-3 text-sm ${s.box}`}>
      <s.Icon size={18} className={`mt-0.5 shrink-0 ${s.icon}`} aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
