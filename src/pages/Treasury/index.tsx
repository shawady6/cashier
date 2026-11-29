import { useState } from "react";
import PageHeader from "../../components/PageHeader";
import { useAuthStore } from "../../store/authStore";
import Tabs from "../../components/Tabs";
import ExpensesTab from "./ExpensesTab";
import SessionTab from "./SessionTab";

const tabs = [
  { id: "session", label: "وردية الخزينة" },
  { id: "expenses", label: "المصروفات" },
] as const;

export default function TreasuryPage() {
  const can = useAuthStore((s) => s.can);
  useAuthStore((s) => s.session);
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>(can("shifts") ? "session" : "expenses");
  const visible = tabs.filter((t) => (t.id === "session" ? can("shifts") : can("expenses")));
  return (
    <div className="max-w-5xl">
      <PageHeader title="المصروفات والخزينة" description="فتح وإغلاق الوردية بجرد النقدية، حركات الدرج اليدوية، وتسجيل المصروفات." />
      <Tabs tabs={visible} value={tab} onChange={setTab} />
      {tab === "session" ? <SessionTab /> : <ExpensesTab />}
    </div>
  );
}
