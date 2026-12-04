import { currentUser } from "@clerk/nextjs/server";
import { Suspense } from "react";

async function Greeting() {
  const user = await currentUser();
  const name = user?.fullName ?? user?.primaryEmailAddress?.emailAddress ?? "friend";
  return <p>Signed in as {name}</p>;
}

export default function AppHome() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12">
      <Suspense fallback={<p className="text-neutral-400">Loading…</p>}>
        <Greeting />
      </Suspense>
    </main>
  );
}
