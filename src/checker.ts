import { judge, LOOKBACK_DAYS } from './deals';
import { localDay } from './settings';
import type { Quote, Settings, State, Watch, WatchState } from './types';

const HOUR_MS = 60 * 60 * 1000;
const RETRY_AFTER_MS = 2 * HOUR_MS;
const MAX_ATTEMPTS_PER_DAY = 3;
/** Chrome stops a worker whose event runs over 5 minutes; the rest waits for the next tick. */
const MAX_RUN_MS = 3 * 60 * 1000;

/**
 * "due": the daily check. "failed": also retry failed trips now. "all": every
 * daily trip, by hand. { only }: one trip by hand, the way to check a favourite.
 */
export type Mode = 'due' | 'failed' | 'all' | { only: string };

export interface Deps {
  readSettings(): Promise<Settings>;
  readState(): Promise<State>;
  writeState(state: State): Promise<void>;
  search(watch: Watch, apiKey: string): Promise<Quote | null>;
  /** Resolves once the notification was handed to the system. */
  notify(watch: Watch, quote: Quote, deal: boolean, reason: string): Promise<void>;
  now(): number;
}

/** Whether the daily check should look this trip up now. */
export function isDue(state: WatchState | undefined, now: number, checkHour: number): boolean {
  if (!state?.lastAttemptAt) return true; // a trip just added: show a price right away
  const today = localDay(now);
  if (state.doneDay === today || new Date(now).getHours() < checkHour) return false;
  const attempts = state.attemptDay === today ? (state.attempts ?? 0) : 0;
  if (attempts >= MAX_ATTEMPTS_PER_DAY) return false;
  const since = now - state.lastAttemptAt;
  return attempts === 0 || since < 0 || since >= RETRY_AFTER_MS;
}

/**
 * Looks up the trips that `mode` selects, saving after each one so that a
 * stopped worker loses nothing. Callers must not run two at a time.
 */
export async function runChecks(deps: Deps, mode: Mode = 'due'): Promise<void> {
  const settings = await deps.readSettings();
  if (!settings.serpApiKey || !settings.consent) return;
  const saved = await deps.readState();
  const state: State = {};
  for (const { id } of settings.watches) if (saved[id]) state[id] = saved[id];

  // Also forget the prices of trips that were removed or have departed.
  if (Object.keys(saved).length > Object.keys(state).length) await deps.writeState(state);

  const manual = mode === 'all' || typeof mode === 'object';
  const started = deps.now();
  for (const watch of settings.watches) {
    const now = deps.now();
    const today = localDay(now);
    const before = state[watch.id];
    if (now - started > MAX_RUN_MS) break;
    if (watch.outbound <= today) continue;
    const wanted =
      typeof mode === 'object'
        ? watch.id === mode.only
        : !watch.favourite && (mode === 'all' || (mode === 'failed' && before?.error) || isDue(before, now, settings.checkHour));
    if (!wanted) continue;

    // Save the attempt first: if the worker dies mid-search, it still counts.
    const entry: WatchState = {
      ...before,
      points: before?.points ?? [],
      lastAttemptAt: now,
      attemptDay: today,
      attempts: (before?.attemptDay === today ? (before.attempts ?? 0) : 0) + 1,
    };
    state[watch.id] = entry;
    await deps.writeState(state);

    try {
      const quote = await deps.search(watch, settings.serpApiKey);
      entry.error = undefined;
      entry.doneDay = today;
      entry.noFlights = quote === null;
      if (quote) await record(deps, settings, watch, entry, quote, now, manual);
    } catch (err) {
      entry.error = err instanceof Error ? err.message : String(err);
      console.warn(`${watch.id}: ${entry.error}`);
    }
    await deps.writeState(state);
  }
}

async function record(deps: Deps, settings: Settings, watch: Watch, entry: WatchState, quote: Quote, now: number, manual: boolean) {
  const today = localDay(now);
  const oldest = new Date(now);
  oldest.setDate(oldest.getDate() - LOOKBACK_DAYS);
  const earlier = entry.points.filter((p) => p.day >= localDay(oldest) && p.day < today);
  const verdict = judge(quote, earlier.map((p) => p.price), entry.lastAlert, now);

  // One point per day, so that manual checks don't skew the statistics.
  entry.points = [...earlier, { day: today, price: quote.price, summary: quote.summary }];
  entry.latest = { ...quote, at: now, deal: verdict.deal, reason: verdict.reason };

  if (!verdict.alert && (settings.notify === 'deals' || manual)) return;
  try {
    await deps.notify(watch, quote, verdict.alert, verdict.reason);
    if (verdict.alert) entry.lastAlert = { price: quote.price, at: now };
  } catch (err) {
    // The price is saved either way; an unsent alert is tried again next time.
    console.warn(`${watch.id}: notification failed`, err);
  }
}
