"use client";

import { Icon } from "@/components/Icon";
import { useCart } from "@/components/cart/CartProvider";
import { useWishlist } from "./WishlistProvider";

export function WishlistButton({ handle, title }: { handle: string; title: string }) {
  const { has, toggle, ready } = useWishlist();
  const { announce } = useCart();
  const saved = ready && has(handle);
  return (
    <button
      type="button"
      className="wish-btn"
      aria-pressed={saved}
      aria-label={saved ? `Remove ${title} from wishlist` : `Save ${title} to wishlist`}
      onClick={() => announce(toggle(handle) ? `${title} saved to your wishlist.` : `${title} removed from your wishlist.`)}
    >
      <Icon name="heart" size={18} />
    </button>
  );
}
