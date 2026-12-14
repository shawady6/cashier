import { cardClass } from "../../components/ui";

/** عناصر مشتركة بين كل تبويبات صفحة التقارير (جداول، خلايا، لون الربح/الخسارة). */
export const th = "px-3 py-2 text-start";
export const td = "px-3 py-2";

export const Table = ({ children }: { children: React.ReactNode }) => (
  <div className={`${cardClass} overflow-x-auto`}><table className="w-full text-sm">{children}</table></div>
);

export const Empty = ({ cols }: { cols: number }) => (
  <tr><td colSpan={cols} className="px-4 py-10 text-center text-slate-500">لا توجد بيانات في هذه الفترة</td></tr>
);

export const profitClass = (v: number) => (v < 0 ? "text-red-600" : "text-teal-700 dark:text-teal-300");
