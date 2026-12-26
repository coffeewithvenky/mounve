"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Bag } from "@/lib/commerce/types";
import { addToCart, getCart, updateLine, type CartResult } from "@/lib/cart/actions";
import { track, type AnalyticsItem } from "@/lib/analytics";

type CartContextValue = {
  cart: Bag | null;
  /** True until the first server read of the cart completes. */
  loading: boolean;
  error: string | null;
  pendingLines: ReadonlySet<string>;
  isOpen: boolean;
  open(): void;
  close(): void;
  add(variantId: string, quantity: number, item: AnalyticsItem): Promise<CartResult>;
  update(lineId: string, quantity: number): Promise<void>;
  /** Reads the bag again, e.g. after an order has emptied it. */
  refresh(): Promise<void>;
  announce(message: string): void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<Bag | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingLines, setPending] = useState<ReadonlySet<string>>(new Set());
  const [isOpen, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const messageTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let cancelled = false;
    getCart()
      .then((c) => !cancelled && setCart(c))
      .catch(() => !cancelled && setError("We couldn't load your bag."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      setCart(await getCart());
      setError(null);
    } catch {
      setError("We couldn't load your bag.");
    }
  }, []);

  const announce = useCallback((text: string) => {
    setMessage(text);
    clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(() => setMessage(""), 4000);
  }, []);

  const add = useCallback<CartContextValue["add"]>(
    async (variantId, quantity, item) => {
      setError(null);
      const result = await addToCart(variantId, quantity);
      if (result.cart) setCart(result.cart);
      if (result.ok) {
        track({ name: "add_to_cart", item, quantity });
        announce(`${item.name} added to your bag.`);
        setOpen(true);
      }
      return result;
    },
    [announce],
  );

  const update = useCallback<CartContextValue["update"]>(
    async (lineId, quantity) => {
      setError(null);
      setPending((s) => new Set(s).add(lineId));
      try {
        const result = await updateLine(lineId, quantity);
        if (result.cart) setCart(result.cart);
        if (!result.ok) setError(result.error);
        else {
          track({ name: "update_cart", variantId: lineId, quantity });
          announce(quantity === 0 ? "Item removed from your bag." : "Bag updated.");
        }
      } catch {
        setError("We couldn't update your bag. Please try again.");
      } finally {
        setPending((s) => {
          const next = new Set(s);
          next.delete(lineId);
          return next;
        });
      }
    },
    [announce],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      loading,
      error,
      pendingLines,
      isOpen,
      open: () => setOpen(true),
      close: () => setOpen(false),
      add,
      update,
      refresh,
      announce,
    }),
    [cart, loading, error, pendingLines, isOpen, add, update, refresh, announce],
  );

  return (
    <CartContext.Provider value={value}>
      {children}
      <div className="visually-hidden" role="status" aria-live="polite">
        {message}
      </div>
    </CartContext.Provider>
  );
}
