import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { Pipette, RotateCcw } from "lucide-react";
import { contrastRatio, normalizeHex } from "./AdminColorPicker";
import { hexToRgb, hsvToRgb, rgbToHex, rgbToHsv, type Hsv } from "./colorMath";
import { phoneButton } from "./phone";

type EyeDropperApi = new () => { open: () => Promise<{ sRGBHex: string }> };

const field = "w-full rounded-md border border-line bg-white px-2 h-9 font-mono text-[13px] focus:outline-none focus:border-ink";
const clamp = (n: number, max: number) => Math.min(max, Math.max(0, n));

/** Colour wheel (angle = hue, distance from centre = saturation) with brightness, hex, RGB and HSB controls.
 * Always reports a valid #RRGGBB. */
export function ColorWheel({ value, defaultValue, onChange }: { value: string; defaultValue: string; onChange: (hex: string) => void }) {
  const hex = normalizeHex(value) ?? defaultValue;
  // Kept alongside the hex so hue and saturation survive black and grey, where the hex loses them.
  const [kept, setKept] = useState<Hsv>(() => rgbToHsv(hexToRgb(hex)));
  const hsv = rgbToHex(hsvToRgb(kept)) === hex ? kept : rgbToHsv(hexToRgb(hex));
  const rgb = hexToRgb(hex);
  const [typing, setTyping] = useState<string | null>(null);
  const eyeDropper = (window as unknown as { EyeDropper?: EyeDropperApi }).EyeDropper;

  const setHsv = (next: Partial<Hsv>) => {
    const merged = { ...hsv, ...next };
    setKept(merged);
    onChange(rgbToHex(hsvToRgb(merged)));
  };

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - box.left - box.width / 2;
    const dy = e.clientY - box.top - box.height / 2;
    // A black wheel would look broken to click on, so picking a colour restores some brightness.
    setHsv({ h: (Math.atan2(dx, -dy) * (180 / Math.PI) + 360) % 360, s: clamp((Math.hypot(dx, dy) / (box.width / 2)) * 100, 100), v: hsv.v < 15 ? 80 : hsv.v });
  };

  const onKey = (e: KeyboardEvent) => {
    const step: Record<string, Partial<Hsv>> = {
      ArrowLeft: { h: (hsv.h + 357) % 360 },
      ArrowRight: { h: (hsv.h + 3) % 360 },
      ArrowUp: { s: clamp(hsv.s + 2, 100) },
      ArrowDown: { s: clamp(hsv.s - 2, 100) },
    };
    if (!step[e.key]) return;
    e.preventDefault();
    setHsv(step[e.key]);
  };

  const angle = (hsv.h * Math.PI) / 180;
  const onWhite = contrastRatio(hex, "#FFFFFF");
  const number = (label: string, current: number, max: number, set: (n: number) => void) => (
    <label key={label} className="block text-[11px] font-semibold text-steel-500">
      {label}
      <input type="number" min={0} max={max} value={Math.round(current)} onChange={(e) => set(clamp(Number(e.target.value) || 0, max))} className={`${field} mt-1`} />
    </label>
  );

  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="w-44 shrink-0">
        <div
          role="slider"
          tabIndex={0}
          aria-label="Colour wheel: left and right change the hue, up and down the saturation"
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(hsv.h)}
          aria-valuetext={hex}
          onKeyDown={onKey}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pick(e);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && pick(e)}
          className="relative h-44 w-44 cursor-crosshair touch-none rounded-full ring-1 ring-line focus:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          style={{ background: "radial-gradient(closest-side, #fff, transparent), conic-gradient(#f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
        >
          <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full bg-black" style={{ opacity: 1 - hsv.v / 100 }} />
          <span aria-hidden className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.6)]" style={{ left: `${50 + Math.sin(angle) * hsv.s * 0.5}%`, top: `${50 - Math.cos(angle) * hsv.s * 0.5}%`, background: hex }} />
        </div>
        <label className="mt-3 block text-[11px] font-semibold text-steel-500">
          Brightness {Math.round(hsv.v)}%
          <input type="range" min={0} max={100} value={Math.round(hsv.v)} onChange={(e) => setHsv({ v: Number(e.target.value) })} className="mt-1.5 h-3 max-lg:h-5 w-full cursor-pointer appearance-none rounded-full ring-1 ring-line" style={{ background: `linear-gradient(to right, #000, ${rgbToHex(hsvToRgb({ ...hsv, v: 100 }))})` }} />
        </label>
      </div>

      <div className="w-56 space-y-3">
        <div className="flex items-end gap-2">
          <span aria-hidden className="h-9 w-9 shrink-0 rounded-md ring-1 ring-line" style={{ background: hex }} />
          <label className="block flex-1 text-[11px] font-semibold text-steel-500">
            Hex
            <input value={typing ?? hex} maxLength={7} onFocus={() => setTyping(hex)} onBlur={() => setTyping(null)} onChange={(e) => {
              setTyping(e.target.value);
              // Only a full code applies while typing, so #1A2 isn't expanded before the rest arrives.
              const full = e.target.value.replace("#", "").length === 6 ? normalizeHex(e.target.value) : null;
              if (full) onChange(full);
            }} className={`${field} mt-1 uppercase`} />
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {number("R", rgb.r, 255, (r) => onChange(rgbToHex({ ...rgb, r })))}
          {number("G", rgb.g, 255, (g) => onChange(rgbToHex({ ...rgb, g })))}
          {number("B", rgb.b, 255, (b) => onChange(rgbToHex({ ...rgb, b })))}
          {number("Hue", hsv.h, 360, (h) => setHsv({ h }))}
          {number("Sat %", hsv.s, 100, (s) => setHsv({ s }))}
          {number("Bright %", hsv.v, 100, (v) => setHsv({ v }))}
        </div>
        <div className="flex flex-wrap gap-3 text-[12px] font-semibold text-steel-700">
          {eyeDropper && (
            <button type="button" className={`inline-flex items-center gap-1 hover:text-ink ${phoneButton}`} onClick={() => new eyeDropper().open().then((r) => onChange(normalizeHex(r.sRGBHex) ?? hex), () => {})}>
              <Pipette className="h-3.5 w-3.5" aria-hidden /> Pick from screen
            </button>
          )}
          <button type="button" className={`inline-flex items-center gap-1 hover:text-ink ${phoneButton}`} onClick={() => onChange(defaultValue)}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Default
          </button>
        </div>
        {/* Always two lines tall: one message wraps and the other doesn't, which made the page below jump while dragging. */}
        <p className={`h-9 text-[12px] leading-[18px] ${onWhite >= 4.5 ? "text-steel-500" : "text-amber-700"}`}>
          {onWhite >= 4.5 ? "White text is easy to read on this colour." : "White button text will be hard to read. Try a darker colour."}
        </p>
      </div>
    </div>
  );
}
