"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "../../convex/_generated/api";

const LINKS = [
  { href: "/app", label: "Browse" },
  { href: "/app/listings", label: "My listings" },
  { href: "/app/requests", label: "My requests" },
  { href: "/app/incoming", label: "Incoming requests" },
] as const;

export function AppNav() {
  const pathname = usePathname();
  const pending = useQuery(api.loans.incomingPendingCount);
  const isAdmin = useQuery(api.users.me)?.role === "admin"; // link visibility only; admin.* enforces
  const links = isAdmin ? [...LINKS, { href: "/app/admin", label: "Admin" }] : LINKS;

  return (
    <nav aria-label="App" className="-mx-4 mb-8 overflow-x-auto border-b border-neutral-200 dark:border-neutral-800 px-4">
      <ul className="flex gap-1">
        {links.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm whitespace-nowrap ${
                  active
                    ? "border-neutral-900 dark:border-neutral-100 font-medium text-neutral-900 dark:text-neutral-100"
                    : "border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100"
                }`}
              >
                {label}
                {href === "/app/incoming" && !!pending && (
                  <span
                    className="rounded-full bg-amber-50 dark:bg-amber-9500 px-1.5 text-xs leading-5 font-medium text-white"
                    aria-label={`${pending} pending`}
                  >
                    {pending > 99 ? "99+" : pending}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
