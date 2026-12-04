import { ListingsManager } from "@/components/ListingsManager";
import { PageTitle } from "@/components/ui";

export default function ListingsPage() {
  return (
    <>
      <PageTitle title="My listings" subtitle="Tools you’re lending to the neighborhood." />
      <ListingsManager />
    </>
  );
}
