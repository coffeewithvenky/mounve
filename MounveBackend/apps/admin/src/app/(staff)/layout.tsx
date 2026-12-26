"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { LoadState, useToast } from "@/components/ui";
import { SIGNED_OUT, signOut } from "@/lib/api";
import { useAction, useLoad } from "@/lib/hooks";
import type { Data, Me } from "@/lib/types";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/orders", label: "Orders" },
  { href: "/products", label: "Products" },
  { href: "/sales", label: "Sales" },
  { href: "/settings", label: "Settings" },
];

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { busy, run } = useAction();
  const me = useLoad<Data<Me>>("/auth/me");

  useEffect(() => {
    const goToSignIn = () => {
      const here = window.location.pathname + window.location.search;
      router.replace(here === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(here)}`);
    };
    window.addEventListener(SIGNED_OUT, goToSignIn);
    return () => window.removeEventListener(SIGNED_OUT, goToSignIn);
  }, [router]);

  // Nothing is shown or requested until we know who is signed in.
  if (!me.body) {
    return (
      <main className="entry">
        <LoadState error={me.error} reload={me.reload} waiting />
      </main>
    );
  }

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="rail">
        <p className="wordmark">Mounve</p>
        <nav aria-label="Admin">
          {NAV.map(({ href, label }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}>
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="rail-foot">
          <p>{me.body.data.name}</p>
          <button
            type="button"
            className="btn btn-quiet"
            disabled={busy}
            onClick={async () => {
              if (await run(signOut)) router.replace("/sign-in");
              else toast("Couldn't sign out. Check your connection and try again.");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main id="main">{children}</main>
    </div>
  );
}
