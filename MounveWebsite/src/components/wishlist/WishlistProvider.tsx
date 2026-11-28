"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * Wishlist stored on this device (localStorage) as product handles.
 * Fully functional without an account; can later sync to customer accounts.
 */
type WishlistContextValue = {
  handles: string[];
  ready: boolean;
  has(handle: string): boolean;
  toggle(handle: string): boolean;
};

const KEY = "mounve_wishlist";
const WishlistContext = createContext<WishlistContextValue | null>(null);

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error("useWishlist must be used inside <WishlistProvider>");
  return ctx;
}

function read(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((h): h is string => typeof h === "string").slice(0, 100) : [];
  } catch {
    return [];
  }
}

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const [handles, setHandles] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Hydrate from storage after mount (localStorage isn't available during SSR).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHandles(read());
    setReady(true);
    const onStorage = (e: StorageEvent) => e.key === KEY && setHandles(read());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = useCallback((handle: string) => {
    const current = read();
    const exists = current.includes(handle);
    const next = exists ? current.filter((h) => h !== handle) : [handle, ...current];
    localStorage.setItem(KEY, JSON.stringify(next));
    setHandles(next);
    return !exists;
  }, []);

  const value = useMemo<WishlistContextValue>(
    () => ({ handles, ready, has: (h) => handles.includes(h), toggle }),
    [handles, ready, toggle],
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}
