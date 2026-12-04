import { IncomingRequests } from "@/components/RequestsView";
import { PageTitle } from "@/components/ui";

export default function IncomingRequestsPage() {
  return (
    <>
      <PageTitle title="Incoming requests" subtitle="Neighbors asking to borrow your tools." />
      <IncomingRequests />
    </>
  );
}
