import Link from "next/link";
import { RequestsView } from "@/components/RequestsView";

export default function RequestsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <Link href="/app" className="text-sm text-neutral-500 hover:text-neutral-900">
        ← Back
      </Link>
      <h1 className="mt-2 mb-6 text-2xl font-semibold tracking-tight">Requests</h1>
      <RequestsView />
    </main>
  );
}
