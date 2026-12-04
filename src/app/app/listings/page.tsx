import Link from "next/link";
import { ListingsManager } from "@/components/ListingsManager";

export default function ListingsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <Link href="/app" className="text-sm text-neutral-500 hover:text-neutral-900">
        ← Back
      </Link>
      <h1 className="mt-2 mb-6 text-2xl font-semibold tracking-tight">My listings</h1>
      <ListingsManager />
    </main>
  );
}
