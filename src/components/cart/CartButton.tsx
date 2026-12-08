import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { ShoppingCart } from "lucide-react";
import clsx from "clsx";
import { CART_DRAWER_BREAKPOINT, useCartView } from "../../context/cartView";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { MobileCartAddedIndicator } from "./MobileCartAddedIndicator";

/**
 * The header's cart icon, shared by the website and the dealer portal: the target the product image
 * flies to, opens the drawer at tablet/desktop widths (a plain link to /cart on phones), bounces and
 * shows "Added" on phones. Hosts supply only the look of the button and its badge.
 */
export function CartButton({
  label,
  className,
  badgeClassName,
  badgeStyle,
  onClick,
}: {
  label: string | ((count: number) => string);
  className: string;
  badgeClassName: string;
  badgeStyle?: CSSProperties;
  onClick?: () => void;
}) {
  const { cartCount, openCartDrawer, recentCartActivity } = useCartView();
  const isDrawerBreakpoint = useMediaQuery(CART_DRAWER_BREAKPOINT);
  return (
    <Link
      to="/cart"
      onClick={(e) => {
        onClick?.();
        if (isDrawerBreakpoint) {
          e.preventDefault();
          openCartDrawer();
        }
      }}
      aria-label={typeof label === "function" ? label(cartCount) : label}
      data-cart-target
      className={className}
    >
      <ShoppingCart
        key={!isDrawerBreakpoint ? recentCartActivity?.id : undefined}
        className={clsx("w-5 h-5", !isDrawerBreakpoint && "animate-cartBounce motion-reduce:animate-none")}
      />
      {cartCount > 0 && (
        <span className={badgeClassName} style={badgeStyle}>
          {cartCount}
        </span>
      )}
      <MobileCartAddedIndicator />
    </Link>
  );
}
