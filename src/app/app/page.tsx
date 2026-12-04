import Link from "next/link";
import { Greeting } from "@/components/Greeting";
import { ToolBrowser } from "@/components/ToolBrowser";

const navClass = "rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-50";

export default function AppHome() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <Greeting />
      <nav className="mt-6 flex gap-3">
        <Link href="/app/listings" className={navClass}>
          My listings
        </Link>
        <Link href="/app/requests" className={navClass}>
          Requests
        </Link>
      </nav>
      <h2 className="mt-10 mb-4 text-lg font-medium">Tools</h2>
      <ToolBrowser />
    </main>
  );
}
