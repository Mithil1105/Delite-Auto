// The body of the "Price history" popup: where the price stands, its trend, and every record in words.
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { btnOutline, formatDateTime, money, Spinner } from "../../../dealer/ui";
import { SERIES_COLORS } from "../../analytics/charts";
import { historyRows, priceTicks, trendPoints, type HistoryRow, type HistoryRule, type HistoryState, type TrendPoint } from "./priceHistoryData";
import { phoneCards } from "../../components/phone";

const STATE: Record<HistoryState, { label: string; cls: string }> = {
  current: { label: "In use now", cls: "bg-emerald-100 text-emerald-800" },
  scheduled: { label: "Starts later", cls: "bg-sky-100 text-sky-800" },
  draft: { label: "Not published", cls: "bg-amber-100 text-amber-800" },
  replaced: { label: "Replaced", cls: "bg-steel-100 text-steel-700" },
  ended: { label: "Ended", cls: "bg-steel-100 text-steel-700" },
};

const taxWords = (basis?: string) => (basis === "inclusive" ? "incl. tax" : "excl. tax");
const rupees = (v: number) => `₹${v.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

function period({ rule, state }: HistoryRow): string {
  const start = formatDateTime(rule.startsAt ?? rule.createdAt);
  const end = rule.endsAt ? formatDateTime(rule.endsAt) : null;
  if (state === "draft") return `Saved ${formatDateTime(rule.createdAt)}, waiting to be published`;
  if (state === "current") return end ? `Since ${start}, ends ${end}` : `Since ${start}`;
  if (state === "scheduled") return end ? `From ${start} to ${end}` : `From ${start}`;
  return end ? `${start} to ${end}` : `From ${start}`;
}

function Change({ row }: { row: HistoryRow }) {
  const { changePaise, changePercent } = row;
  if (changePaise === null) return <span className="text-steel-500">First price</span>;
  if (changePaise === 0) return <span className="text-steel-500">Same price</span>;
  const up = changePaise > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className={`w-4 h-4 shrink-0 ${up ? "text-sale" : "text-emerald-600"}`} aria-hidden />
      {money(Math.abs(changePaise))} {up ? "higher" : "lower"} <span className="text-steel-500">({Math.abs(changePercent!).toFixed(1)}%)</span>
    </span>
  );
}

function TrendTooltip({ active, payload }: { active?: boolean; payload?: { payload: TrendPoint }[] }) {
  const point = payload?.[0]?.payload;
  if (!active || !point || point.price === null) return null;
  return (
    <div className="bg-white border border-line rounded-md shadow-card px-3 py-2 text-[12px]">
      <div className="font-semibold">{money(Math.round(point.price * 100))} <span className="font-normal text-steel-500">{taxWords(point.taxBasis)}</span></div>
      <div className="text-steel-500">{formatDateTime(new Date(point.t).toISOString())}</div>
    </div>
  );
}

function Trend({ points }: { points: TrendPoint[] }) {
  const prices = points.flatMap((p) => (p.price === null ? [] : [p.price]));
  const first = points[0].t;
  const last = Math.max(points[points.length - 1].t, first + 60 * 60 * 1000);
  const span = last - first;
  const ticks = priceTicks(prices);
  const tick = (t: number) =>
    new Date(t).toLocaleString("en-IN", span < 2 * 86_400_000 ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } : span < 300 * 86_400_000 ? { day: "numeric", month: "short" } : { month: "short", year: "numeric" });

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={points} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="#e3e7e8" vertical={false} />
        <XAxis dataKey="t" type="number" domain={[first, last]} tickCount={5} tickFormatter={tick} tick={{ fontSize: 11, fill: "#56707c" }} tickLine={false} axisLine={{ stroke: "#e3e7e8" }} minTickGap={24} />
        <YAxis domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks} tickFormatter={rupees} tick={{ fontSize: 11, fill: "#56707c" }} tickLine={false} axisLine={false} width={76} />
        <Tooltip content={<TrendTooltip />} cursor={{ stroke: "#56707c", strokeWidth: 1 }} />
        <Line
          type="linear"
          dataKey="price"
          stroke={SERIES_COLORS[0]}
          strokeWidth={2}
          connectNulls={false}
          isAnimationActive={false}
          activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
          dot={({ cx, cy, payload, index }: { cx?: number; cy?: number; payload?: TrendPoint; index?: number }) =>
            payload?.isStart || index === points.length - 1 ? <circle key={index} cx={cx} cy={cy} r={4} fill={SERIES_COLORS[0]} stroke="#fff" strokeWidth={2} /> : <g key={index} />
          }
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PriceHistory({ rules, busyId, onRestore, now = Date.now() }: { rules: HistoryRule[]; busyId: string | null; onRestore: (ruleId: string) => void; now?: number }) {
  const rows = historyRows(rules, now);
  const points = trendPoints(rules, now);
  const current = rows.find((r) => r.state === "current" && r.rule.minQty <= 1);
  const prices = points.flatMap((p) => (p.price === null ? [] : [p.price]));
  const changes = rows.filter((r) => r.rule.minQty <= 1 && r.state !== "draft" && r.changePaise).length;
  const mixedTax = new Set(points.flatMap((p) => (p.price === null ? [] : [p.taxBasis]))).size > 1;

  const facts: [string, string, string][] = [
    ["Price now", current ? money(current.rule.pricePaise) : "No price", current ? taxWords(current.rule.taxBasis) : ""],
    ["Lowest so far", prices.length ? money(Math.round(Math.min(...prices) * 100)) : "—", ""],
    ["Highest so far", prices.length ? money(Math.round(Math.max(...prices) * 100)) : "—", ""],
    ["Times changed", String(changes), ""],
  ];

  return (
    <div>
      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        {facts.map(([label, value, hint]) => (
          <div key={label} className="border border-line rounded-lg px-3 py-2">
            <dt className="text-[11.5px] text-steel-500">{label}</dt>
            <dd className="text-[16px] font-semibold leading-tight">{value} {hint && <span className="text-[11px] font-normal text-steel-500">{hint}</span>}</dd>
          </div>
        ))}
      </dl>

      {points.length > 0 ? (
        <figure className="border border-line rounded-lg p-3 mb-4">
          <figcaption className="text-[13px] font-semibold mb-1">Price trend <span className="font-normal text-steel-500">— per unit, up to today</span></figcaption>
          <div aria-hidden><Trend points={points} /></div>
          {changes === 0 && <p className="text-[12px] text-steel-500">The price has not changed since it was first published.</p>}
          {mixedTax && <p className="text-[12px] text-steel-500">Some of these prices include tax and some don't; point at the line to see which.</p>}
        </figure>
      ) : (
        <p className="border border-line rounded-lg p-3 mb-4 text-[13px] text-steel-500">The graph appears once a price has been published.</p>
      )}

      <table className={`w-full text-[12.5px] ${phoneCards} max-md:[&_tbody_tr]:!px-0`}>
        <thead className="text-left text-[11px] uppercase tracking-wide text-steel-500 border-b border-line">
          <tr><th className="py-2 pr-3 font-medium">Price</th><th className="py-2 pr-3 font-medium">Change</th><th className="py-2 pr-3 font-medium">When it applied</th><th className="py-2 pr-3 font-medium">Status</th><th className="py-2" /></tr>
        </thead>
        <tbody className="divide-y divide-line align-top">
          {rows.map((row) => (
            <tr key={row.rule.id}>
              <td className="py-2.5 pr-3 max-md:!block max-md:!text-left">
                <div className="font-semibold">{money(row.rule.pricePaise)} <span className="font-normal text-steel-500">{taxWords(row.rule.taxBasis)}</span></div>
                <div className="text-[11.5px] text-steel-500">{row.rule.minQty > 1 ? `Volume price, ${row.rule.minQty} units or more` : "Standard price"}</div>
                {row.rule.note && <div className="text-[11.5px] text-steel-500">Note: {row.rule.note}</div>}
              </td>
              <td data-label="Change" className="py-2.5 pr-3"><Change row={row} /></td>
              <td data-label="When it applied" className="py-2.5 pr-3 text-steel-700">{period(row)}</td>
              <td data-label="Status" className="py-2.5 pr-3"><span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${STATE[row.state].cls}`}>{STATE[row.state].label}</span></td>
              <td className="py-2.5 text-right max-md:!justify-end max-md:empty:hidden">
                {(row.state === "replaced" || row.state === "ended") && (
                  <button type="button" className={btnOutline} disabled={busyId !== null} onClick={() => onRestore(row.rule.id)}>{busyId === row.rule.id && <Spinner />} Use again</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[12px] text-steel-500 mt-3">"Use again" publishes that old price as a new one from now. Nothing in this history is ever changed or deleted.</p>
    </div>
  );
}
