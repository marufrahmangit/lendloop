"use client";

import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export function Greeting() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <p className="text-neutral-400">Loading…</p>;
  if (me === null) return <p className="text-neutral-400">Setting up your account…</p>;
  return <p>Signed in as {me.name}</p>;
}
