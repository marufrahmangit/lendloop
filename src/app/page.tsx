import { AuthCta } from "@/components/AuthCta";
import { PublicToolGrid } from "@/components/PublicToolGrid";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <section className="mb-10 text-center">
        <h1 className="text-4xl font-bold tracking-tight">LendLoop</h1>
        <p className="mt-2 text-lg text-neutral-600 dark:text-neutral-300">
          Borrow what you need. Lend what you don&apos;t.
        </p>
        <AuthCta />
      </section>
      <PublicToolGrid />
    </main>
  );
}
