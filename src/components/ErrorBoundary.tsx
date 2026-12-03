import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** لما تتغيّر القيمة دي (مثلًا مسار الصفحة)، يُعاد ضبط حالة الخطأ تلقائيًا. */
  resetKey?: string;
  /** true: يملأ الشاشة كلها (للمستوى الأعلى). false: يظهر داخل منطقة المحتوى فقط. */
  fullScreen?: boolean;
}

interface State {
  error: Error | null;
  info: ErrorInfo | null;
}

/**
 * يمنع "الشاشة السوداء": أي خطأ غير متوقع أثناء رسم أي شاشة يُعرض برسالة عربية
 * واضحة مع خيار إعادة التحميل، بدل أن يختفي التطبيق كله بصمت.
 * ملحوظة: ErrorBoundary في React لا يمسك أخطاء داخل معالجات الأحداث (onClick...)
 * ولا الأخطاء غير المتزامنة (async) — بس يمسك أخطاء الرسم (render) نفسها، وهي
 * الحالة اللي بتسبب الشاشة السودا الكاملة.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ error, info });
    // eslint-disable-next-line no-console
    console.error("[ErrorBoundary]", error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null, info: null });
    }
  }

  private copyDetails = () => {
    const { error, info } = this.state;
    const text = `${error?.name ?? ""}: ${error?.message ?? ""}\n${error?.stack ?? ""}\n${info?.componentStack ?? ""}`;
    void navigator.clipboard?.writeText(text).catch(() => {});
  };

  private reload = () => {
    window.location.reload();
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const fullScreen = this.props.fullScreen ?? true;
    return (
      <div
        dir="rtl"
        className={
          fullScreen
            ? "flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center dark:bg-slate-950"
            : "flex w-full flex-col items-center justify-center gap-4 p-6 text-center"
        }
      >
        <div className="max-w-md space-y-3 rounded-xl border border-red-200 bg-white p-6 shadow-sm dark:border-red-900/50 dark:bg-slate-900">
          <h1 className="text-lg font-bold text-red-700 dark:text-red-400">حدث خطأ غير متوقع</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            البرنامج واجه مشكلة أثناء عرض هذه الشاشة. بياناتك وفواتيرك المحفوظة لم تتأثر — جرّب إعادة تحميل البرنامج.
          </p>
          <details className="rounded-lg bg-slate-100 p-2 text-start text-xs text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <summary className="cursor-pointer select-none">تفاصيل تقنية</summary>
            <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words" dir="ltr">
              {error.name}: {error.message}
            </pre>
          </details>
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={this.copyDetails}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              نسخ تفاصيل الخطأ
            </button>
            <button
              type="button"
              onClick={this.reload}
              className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              إعادة تحميل البرنامج
            </button>
          </div>
        </div>
      </div>
    );
  }
}
