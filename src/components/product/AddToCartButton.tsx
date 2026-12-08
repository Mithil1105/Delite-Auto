import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import clsx from "clsx";
import { useLang } from "../../i18n/LanguageContext";

/**
 * The product card's "Add to Cart" button, with its 1.5s "Added to Cart" confirmation. Shared by the
 * website and the dealer portal. Both confirm on the click: the dealer cart saves to the server
 * afterwards and takes the line back (saying why) if the server refuses.
 */
export function AddToCartButton({ onAdd, className }: { onAdd: () => void; className?: string }) {
  const { t } = useLang();
  // Transient, visual-only feedback — the cart itself stays the source of truth.
  const [justAdded, setJustAdded] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return (
    <button
      type="button"
      onClick={() => {
        // Called straight from the click so the fly-to-cart animation can tell which card it came from.
        onAdd();
        window.clearTimeout(timerRef.current);
        setJustAdded(true);
        timerRef.current = window.setTimeout(() => setJustAdded(false), 1500);
      }}
      className={clsx("mt-1 !py-2.5 transition-colors duration-200 motion-reduce:transition-none", className, justAdded ? "btn-pill-solid-brand" : "btn-pill-outline")}
    >
      <span aria-live="polite" className="inline-flex items-center gap-1.5">
        {justAdded ? (
          <>
            <Check className="w-4 h-4" /> {t("home.addedToCart")}
          </>
        ) : (
          t("home.addToCart")
        )}
      </span>
    </button>
  );
}
