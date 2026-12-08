// A rupee box that shows Indian commas while you type. The value it reports has no commas.
import { useLayoutEffect, useRef, type InputHTMLAttributes } from "react";

/** "1800000.5" -> "18,00,000.5". Anything that is not a plain number is left as typed. */
export function groupRupees(raw: string): string {
  const m = /^(\d*)(\.\d*)?$/.exec(raw);
  return m ? m[1].replace(/\B(?=(\d{2})*\d{3}$)/g, ",") + (m[2] ?? "") : raw;
}

const plain = (text: string) => text.replace(/[₹,\s]/g, "");

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onChange: (raw: string) => void };

export function PriceInput({ value, onChange, ...props }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<{ chars: number; skipComma: boolean } | null>(null);

  // Adding or removing a comma would otherwise throw the cursor to the end of the box.
  useLayoutEffect(() => {
    const pending = caret.current;
    const el = ref.current;
    if (!pending || !el) return;
    caret.current = null;
    let pos = 0;
    for (let seen = 0; pos < el.value.length && seen < pending.chars; pos++) if (el.value[pos] !== ",") seen++;
    if (pending.skipComma && el.value[pos] === ",") pos++;
    el.setSelectionRange(pos, pos);
  });

  return (
    <input
      {...props}
      ref={ref}
      inputMode="decimal"
      value={groupRupees(value)}
      onChange={(e) => {
        const typed = e.target.value;
        const next = plain(typed);
        caret.current = {
          chars: plain(typed.slice(0, e.target.selectionStart ?? typed.length)).length,
          // Delete pressed in front of a comma: step over it, or the key would seem stuck.
          skipComma: next === value && (e.nativeEvent as InputEvent).inputType === "deleteContentForward",
        };
        onChange(next);
      }}
    />
  );
}
