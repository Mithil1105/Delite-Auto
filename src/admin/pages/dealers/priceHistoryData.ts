// Turns a product's stored price records into the rows and graph points of the Price history popup.
import type { TaxBasis } from "./adminDealerApi";

export interface HistoryRule {
  id: string;
  minQty: number;
  status: string;
  pricePaise: number;
  taxBasis: TaxBasis;
  startsAt: string | null;
  endsAt: string | null;
  note: string | null;
  createdAt: string;
}

export type HistoryState = "current" | "scheduled" | "draft" | "replaced" | "ended";

export interface HistoryRow {
  rule: HistoryRule;
  state: HistoryState;
  /** Difference from the price this one followed (or, for a draft, the one in use). Null for a first price. */
  changePaise: number | null;
  changePercent: number | null;
}

/** One point of the step line. `price` is null where no price was in force. */
export interface TrendPoint {
  t: number;
  price: number | null;
  taxBasis?: TaxBasis;
  /** True where a new price began, which gets a dot. */
  isStart?: boolean;
}

/** Evenly spaced round amounts around the prices, with room above and below so a flat line is not an edge. */
export function priceTicks(prices: number[]): number[] {
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const pad = Math.max((max - min) * 0.25, max * 0.05, 1);
  const rough = (max - min + 2 * pad) / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, unit * [1, 2, 2.5, 5, 10].find((m) => m * unit >= rough)!);
  const ticks: number[] = [];
  for (let v = Math.max(0, Math.floor((min - pad) / step) * step); ticks.length === 0 || ticks[ticks.length - 1] < max + pad; v += step) ticks.push(v);
  return ticks;
}

const from = (r: HistoryRule) => Date.parse(r.startsAt ?? r.createdAt);

export function historyRows(rules: HistoryRule[], now: number): HistoryRow[] {
  const published = rules.filter((r) => r.status !== "draft").sort((a, b) => from(a) - from(b));
  const inUse = (r: HistoryRule) => r.status === "active" && from(r) <= now && (!r.endsAt || Date.parse(r.endsAt) > now);

  const rows = rules.map((rule): HistoryRow => {
    const tier = published.filter((r) => r.minQty === rule.minQty);
    let state: HistoryState;
    let before: HistoryRule | undefined;
    if (rule.status === "draft") {
      state = "draft";
      before = tier.find(inUse);
    } else {
      const position = tier.indexOf(rule);
      before = tier[position - 1];
      if (rule.status === "active" && from(rule) > now) state = "scheduled";
      else if (inUse(rule)) state = "current";
      else state = position < tier.length - 1 ? "replaced" : "ended";
    }
    const changePaise = before ? rule.pricePaise - before.pricePaise : null;
    return { rule, state, changePaise, changePercent: before ? (changePaise! / before.pricePaise) * 100 : null };
  });

  // Drafts first (they are what is coming next), then newest to oldest.
  return rows.sort((a, b) => Number(b.state === "draft") - Number(a.state === "draft") || from(b.rule) - from(a.rule) || a.rule.minQty - b.rule.minQty);
}

/** The single-unit price over time, up to now. Volume prices and drafts are listed in the table only. */
export function trendPoints(rules: HistoryRule[], now: number): TrendPoint[] {
  const spans = rules
    .filter((r) => r.status !== "draft" && r.minQty <= 1 && from(r) <= now)
    .map((r) => ({ r, start: from(r), end: Math.min(r.endsAt ? Date.parse(r.endsAt) : now, now) }))
    .filter((s) => s.end >= s.start)
    .sort((a, b) => a.start - b.start);

  const points: TrendPoint[] = [];
  spans.forEach((s, i) => {
    const price = s.r.pricePaise / 100;
    points.push({ t: s.start, price, taxBasis: s.r.taxBasis, isStart: true }, { t: s.end, price, taxBasis: s.r.taxBasis });
    const next = spans[i + 1];
    // A pause of over a minute means the product had no price then, so the line breaks.
    if (next && next.start - s.end > 60_000) points.push({ t: s.end + 1, price: null });
  });
  return points;
}
