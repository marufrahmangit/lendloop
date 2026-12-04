import { MyRequests } from "@/components/RequestsView";
import { PageTitle } from "@/components/ui";

export default function MyRequestsPage() {
  return (
    <>
      <PageTitle title="My requests" subtitle="Tools you've asked to borrow." />
      <MyRequests />
    </>
  );
}
