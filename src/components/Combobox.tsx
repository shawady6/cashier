import { useEffect, useRef, useState } from "react";
import { inputClass } from "./ui";

export interface ComboboxOption {
  id: string;
  label: string;
}

interface Props {
  options: ComboboxOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  /** نص اختيار "بدون" (قيمة فاضية)، لو مش موجود مفيش خيار فاضي. */
  emptyLabel?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** إجراء إضافي بيظهر أسفل القائمة (زي "+ إضافة عميل جديد"). */
  extraAction?: { label: string; onClick: () => void };
  id?: string;
}

/**
 * قائمة منسدلة قابلة للبحث: بدل اختيار من قائمة طويلة بالتمرير، المستخدم يكتب
 * أول حرفين (أو أي جزء من الاسم) فتتفلتر الخيارات المطابقة مباشرة. تدعم لوحة
 * المفاتيح (أسهم/Enter/Escape) وتُغلق عند الضغط خارجها.
 */
export default function Combobox({ options, value, onChange, placeholder, emptyLabel, className, ariaLabel, disabled, extraAction, id }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => o.id === value);
  const allOptions: ComboboxOption[] = emptyLabel ? [{ id: "", label: emptyLabel }, ...options] : options;
  const filtered = query.trim() ? allOptions.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase())) : allOptions;

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [open]);

  useEffect(() => {
    setHighlight(0);
  }, [query, open]);

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else setHighlight((h) => Math.min(h + 1, filtered.length - 1 + (extraAction ? 1 : 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (extraAction && highlight === filtered.length) {
        extraAction.onClick();
        setOpen(false);
        setQuery("");
      } else if (filtered[highlight]) {
        pick(filtered[highlight].id);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
      inputRef.current?.blur();
    }
  }

  return (
    <div className="relative" ref={rootRef}>
      <input
        id={id}
        ref={inputRef}
        className={className ?? inputClass}
        aria-label={ariaLabel}
        disabled={disabled}
        value={open ? query : (selected?.label ?? emptyLabel ?? "")}
        placeholder={placeholder}
        onFocus={(e) => {
          setOpen(true);
          setQuery("");
          e.target.select();
        }}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
        autoComplete="off"
      />
      {open && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-600 dark:bg-slate-800">
          {filtered.length === 0 && !extraAction && (
            <li className="px-3 py-2 text-sm text-slate-500">لا توجد نتائج مطابقة</li>
          )}
          {filtered.map((o, i) => (
            <li key={o.id || "__empty__"}>
              <button
                type="button"
                className={`w-full px-3 py-2 text-start text-sm ${i === highlight ? "bg-slate-100 dark:bg-slate-700" : ""} hover:bg-slate-100 dark:hover:bg-slate-700`}
                onMouseEnter={() => setHighlight(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o.id)}
              >
                {o.label}
              </button>
            </li>
          ))}
          {extraAction && (
            <li>
              <button
                type="button"
                className={`w-full border-t border-slate-100 px-3 py-2 text-start text-sm font-medium text-teal-700 dark:border-slate-700 dark:text-teal-300 ${highlight === filtered.length ? "bg-slate-100 dark:bg-slate-700" : ""}`}
                onMouseEnter={() => setHighlight(filtered.length)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  extraAction.onClick();
                  setOpen(false);
                  setQuery("");
                }}
              >
                {extraAction.label}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
