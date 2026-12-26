"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useCart } from "@/components/cart/CartProvider";

const EVERY_MS = 4000;
const TRIES = 45;

/** Asks again while a payment is being confirmed. Once it is, the bag has been emptied, so reads that too. */
export function OrderWatcher({ waiting }: { waiting: boolean }) {
  const router = useRouter();
  const { refresh } = useCart();
  useEffect(() => {
    if (!waiting) {
      void refresh();
      return;
    }
    let tries = 0;
    const timer = setInterval(() => {
      if (++tries >= TRIES) clearInterval(timer);
      if (!document.hidden) router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [waiting, router, refresh]);
  return null;
}
