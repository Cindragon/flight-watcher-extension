import type { Quote, WatchState } from './types';

export const LOOKBACK_DAYS = 90;
export const MIN_SAMPLES = 14;
const PERCENTILE = 10;
const REALERT_MS = 7 * 24 * 60 * 60 * 1000;

/** Linear-interpolated percentile (same as Excel PERCENTILE.INC). `values` must not be empty. */
export function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lo = sorted[Math.floor(rank)]!;
  const hi = sorted[Math.ceil(rank)]!;
  return lo + (hi - lo) * (rank - Math.floor(rank));
}

export interface Verdict {
  /** The fare is unusually cheap. */
  deal: boolean;
  /** The deal is new enough to notify about. */
  alert: boolean;
  reason: string;
}

/** `history` holds earlier days' prices only. */
export function judge(quote: Quote, history: number[], lastAlert: WatchState['lastAlert'], now: number): Verdict {
  let deal: boolean;
  let reason: string;
  if (history.length >= MIN_SAMPLES) {
    deal = quote.price <= percentile(history, PERCENTILE);
    reason = deal ? '比近期大部分日子便宜' : '近期一般價格';
  } else {
    // Too little history of our own: rely on Google's verdict for the route.
    deal = quote.priceLevel === 'low';
    reason = deal ? 'Google 判定為低價' : `累積價格中（第 ${history.length + 1} 天，需要 ${MIN_SAMPLES} 天）`;
  }
  // Repeat an alert only when it is cheaper still, or a week has passed.
  const alert = deal && (!lastAlert || quote.price < lastAlert.price || now - lastAlert.at >= REALERT_MS);
  return { deal, alert, reason };
}
