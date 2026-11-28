"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { mainNav } from "@/lib/site";

export function NavLinks() {
  const pathname = usePathname();
  return (
    <ul role="list">
      {mainNav.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className="nav-link" aria-current={pathname === item.href ? "page" : undefined}>
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
