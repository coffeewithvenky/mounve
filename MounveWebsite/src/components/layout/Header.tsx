import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { CartButton } from "@/components/cart/CartButton";
import { NavLinks } from "./NavLinks";
import { MobileNavigation } from "./MobileNavigation";
import { HeaderShell } from "./HeaderShell";

/** Logo left, navigation centred, actions right. Transparent over the hero until scrolled. */
export function Header() {
  return (
    <HeaderShell>
      <div className="header__inner">
        <div className="header__start">
          <MobileNavigation />
          <Link href="/" className="header__logo" aria-label="Mounve home">
            <Logo priority />
          </Link>
        </div>
        <nav className="header__nav" aria-label="Main">
          <NavLinks />
        </nav>
        <div className="header__actions">
          <Link href="/search" className="icon-btn" aria-label="Search">
            <Icon name="search" />
          </Link>
          <Link href="/wishlist" className="icon-btn" aria-label="Wishlist">
            <Icon name="heart" />
          </Link>
          <CartButton />
        </div>
      </div>
    </HeaderShell>
  );
}
