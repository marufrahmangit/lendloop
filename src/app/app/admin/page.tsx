import { AdminPanel } from "@/components/AdminPanel";
import { PageTitle } from "@/components/ui";

export default function AdminPage() {
  return (
    <>
      <PageTitle title="Admin" subtitle="All loans and lender trust." />
      <AdminPanel />
    </>
  );
}
