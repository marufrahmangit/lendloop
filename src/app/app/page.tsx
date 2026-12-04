import { ToolBrowser } from "@/components/ToolBrowser";
import { PageTitle } from "@/components/ui";

export default function BrowsePage() {
  return (
    <>
      <PageTitle title="Browse tools" subtitle="Borrow what you need from neighbors." />
      <ToolBrowser />
    </>
  );
}
