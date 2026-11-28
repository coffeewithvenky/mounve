"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { Icon } from "@/components/Icon";
import { mainNav } from "@/lib/site";

const secondary = [
  { label: "Shipping & Returns", href: "/pages/shipping-returns" },
  { label: "Contact", href: "/contact" },
];

export function MobileNavigation() {
  const ref = useRef<HTMLDialogElement>(null);
  const pathname = usePathname();

  // Close after navigation.
  useEffect(() => {
    ref.current?.close();
  }, [pathname]);

  const close = () => ref.current?.close();

  return (
    <>
      <button
        type="button"
        className="icon-btn header__menu-btn"
        aria-label="Open menu"
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
      >
        <Icon name="menu" />
      </button>
      <dialog
        ref={ref}
        className="drawer drawer--left"
        aria-label="Menu"
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        <div className="drawer__panel">
          <div className="drawer__head">
            <span className="eyebrow" style={{ margin: 0 }}>
              Menu
            </span>
            <button type="button" className="icon-btn" onClick={close} aria-label="Close menu">
              <Icon name="close" />
            </button>
          </div>
          <nav className="drawer__body" aria-label="Mobile">
            <ul className="mobile-nav__list" role="list">
              {mainNav.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={close} aria-current={pathname === item.href ? "page" : undefined}>
                    {item.label}
                    <Icon name="arrow" size={18} />
                  </Link>
                </li>
              ))}
            </ul>
            <ul className="mobile-nav__secondary" role="list">
              {secondary.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={close}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </dialog>
    </>
  );
}
