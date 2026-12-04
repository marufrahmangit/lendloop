import { Show, SignInButton } from "@clerk/nextjs";
import Link from "next/link";
import { PublicToolGrid } from "@/components/PublicToolGrid";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <section className="mb-10 text-center">
        <h1 className="text-4xl font-bold tracking-tight">LendLoop</h1>
        <p className="mt-2 text-lg text-neutral-600">
          Borrow what you need. Lend what you don&apos;t.
        </p>
        <div className="mt-6">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="rounded-md bg-neutral-900 px-5 py-2.5 text-white hover:bg-neutral-700">
                Sign in to lend or borrow
              </button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <Link
              href="/app"
              className="inline-block rounded-md bg-neutral-900 px-5 py-2.5 text-white hover:bg-neutral-700"
            >
              Go to app
            </Link>
          </Show>
        </div>
      </section>
      <PublicToolGrid />
    </main>
  );
}
