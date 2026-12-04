import Link from "next/link";
import { Greeting } from "@/components/Greeting";

export default function AppHome() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <Greeting />
      <nav className="mt-6 flex gap-3">
        <Link
          href="/app/listings"
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50"
        >
          My listings
        </Link>
      </nav>
    </main>
  );
}
