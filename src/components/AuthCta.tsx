"use client";

import { SignInButton } from "@clerk/nextjs";
import { AuthLoading, Authenticated, Unauthenticated } from "convex/react";
import Link from "next/link";

const btn = "inline-block rounded-md bg-neutral-900 dark:bg-neutral-100 dark:text-neutral-900 px-5 py-2.5 text-white hover:bg-neutral-700 dark:hover:bg-neutral-300";

export function AuthCta() {
  return (
    <div className="mt-6 h-11">
      <AuthLoading>{null}</AuthLoading>
      <Unauthenticated>
        <SignInButton mode="modal">
          <button className={btn}>Sign in to lend or borrow</button>
        </SignInButton>
      </Unauthenticated>
      <Authenticated>
        <Link href="/app" className={btn}>
          Go to app
        </Link>
      </Authenticated>
    </div>
  );
}
