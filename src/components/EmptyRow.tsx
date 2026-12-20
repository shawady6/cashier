import type { LucideIcon } from "lucide-react";
import { toneBadgeClass } from "./ui";

/** صف "لا توجد بيانات" موحّد لكل الجداول — أيقونة دائرية خفيفة + نص، بدل خلية فاضية تبان معطوبة. */
export default function EmptyRow({ icon: Icon, label, colSpan }: { icon: LucideIcon; label: string; colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="p-10 text-center text-slate-400">
        <span className={`mx-auto mb-2 flex size-11 items-center justify-center rounded-full ${toneBadgeClass.slate}`}>
          <Icon size={20} />
        </span>
        {label}
      </td>
    </tr>
  );
}
