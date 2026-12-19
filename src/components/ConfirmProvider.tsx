import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import Modal from "./Modal";
import { btnGhost, btnPrimary } from "./ui";

interface ConfirmOptions {
  /** عنوان النافذة، افتراضيًا "تأكيد" */
  title?: string;
  /** نص زر التأكيد، افتراضيًا "تأكيد" */
  confirmLabel?: string;
  /** true يخلي زر التأكيد بلون تحذيري (أحمر) للعمليات الحساسة/التي لا رجوع فيها */
  danger?: boolean;
}

type ConfirmFn = (message: string, options?: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * بديل window.confirm بنافذة متّسقة مع تصميم البرنامج (عربي RTL، تدعم الوضع الداكن).
 * الاستخدام: `const confirm = useConfirm(); if (await confirm("..."))`
 */
export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmContext);
  if (!fn) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return fn;
}

export default function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ message: string; options?: ConfirmOptions } | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((message, options) => {
    return new Promise((resolve) => {
      resolver.current = resolve;
      setState({ message, options });
    });
  }, []);

  function settle(v: boolean) {
    resolver.current?.(v);
    resolver.current = null;
    setState(null);
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {state && (
        <Modal title={state.options?.title ?? "تأكيد"} onClose={() => settle(false)}>
          <p className="text-sm text-slate-700 dark:text-slate-200">{state.message}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={btnGhost} onClick={() => settle(false)}>إلغاء</button>
            <button
              type="button"
              className={state.options?.danger ? "rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-[box-shadow,background-color] hover:bg-red-700 hover:shadow" : btnPrimary}
              onClick={() => settle(true)}
              autoFocus
            >
              {state.options?.confirmLabel ?? "تأكيد"}
            </button>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}
