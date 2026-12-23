import { TransientError } from './retry';
import { CURRENCY } from './settings';
import type { PriceLevel, Quote, Watch } from './types';

/** Google Flights results through SearchApi.io (https://www.searchapi.io/docs/google-flights-api). */

// Replaced at build time; the e2e build points it at a local fake server.
declare const __API_BASE__: string;

// Real searches take up to ~30s. Chrome stops the service worker when a fetch
// takes over 30s to answer, so give up just before that.
const TIMEOUT_MS = 28_000;
const LEVELS: readonly unknown[] = ['low', 'typical', 'high'];

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter(isObject) : []);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A Google Flights page for the same trip. */
export function googleFlightsUrl(watch: Watch): string {
  const when = watch.return ? `on ${watch.outbound} through ${watch.return}` : `on ${watch.outbound} one way`;
  const q = `Flights from ${watch.from.split(',')[0]} to ${watch.to.split(',')[0]} ${when}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q, curr: CURRENCY, hl: 'zh-TW' })}`;
}

function describe(flight: Json): string {
  const airlines = [...new Set(list(flight.flights).map((leg) => leg.airline).filter((a) => typeof a === 'string'))];
  const stops = Array.isArray(flight.layovers) ? flight.layovers.length : 0;
  return `${airlines.join(' / ') || '未知航空公司'}，${stops === 0 ? '直飛' : `轉機 ${stops} 次`}`;
}

/** Returns null when the search found no priced flights. */
export function parseFlights(body: Json): Quote | null {
  let best: { price: number; flight: Json } | undefined;
  for (const flight of [...list(body.best_flights), ...list(body.other_flights)]) {
    const { price } = flight;
    if (isCount(price) && price > 0 && (!best || price < best.price)) best = { price, flight };
  }
  if (!best) return null;
  const level = isObject(body.price_insights) ? body.price_insights.price_level : undefined;
  return {
    price: best.price,
    priceLevel: LEVELS.includes(level) ? (level as PriceLevel) : undefined,
    summary: describe(best.flight),
  };
}

async function get(path: string, apiKey: string, fetchImpl: typeof fetch): Promise<Json> {
  let res: Response;
  let text: string;
  try {
    // The key goes in a header, so it never appears in a URL.
    res = await fetchImpl(`${__API_BASE__}${path}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
      credentials: 'omit',
    });
    text = await res.text();
  } catch (err) {
    throw new TransientError(
      err instanceof Error && err.name === 'TimeoutError' ? 'SearchApi 太久沒有回應' : '連不上 SearchApi，請檢查網路',
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const error = isObject(body) ? body.error : undefined;
  if (res.ok && !error) {
    if (!isObject(body)) throw new TransientError('SearchApi 的回應格式不正確');
    return body;
  }
  if (res.status === 401 || res.status === 403) throw new Error('API key 無效，請到設定頁檢查');
  // Not retried: it can mean that the quota is used up.
  if (res.status === 429) throw new Error('查詢太頻繁，或是額度已用完');
  if (res.status === 408 || res.status >= 500) throw new TransientError(`SearchApi 暫時故障（${res.status}）`);
  // Now and then it rejects airport codes that work on the next try.
  if (res.status === 400 && /doesn't recognize/i.test(String(error))) {
    throw new TransientError('SearchApi 認不得這組機場代碼。如果每天都這樣，請檢查代碼');
  }
  throw new Error(`SearchApi 錯誤（${res.status}）：${String(error ?? '沒有說明').slice(0, 200)}`);
}

export async function searchFlights(watch: Watch, apiKey: string, fetchImpl: typeof fetch = fetch): Promise<Quote | null> {
  const params = new URLSearchParams({
    engine: 'google_flights',
    departure_id: watch.from,
    arrival_id: watch.to,
    outbound_date: watch.outbound,
    flight_type: watch.return ? 'round_trip' : 'one_way',
    currency: CURRENCY,
    hl: 'zh-TW',
    gl: 'tw',
  });
  if (watch.return) params.set('return_date', watch.return);
  return parseFlights(await get(`/search?${params}`, apiKey, fetchImpl));
}

/** Checks the key without running a flight search. `remaining` is undefined if not reported. */
export async function checkKey(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<{ remaining?: number }> {
  const { account } = await get('/me', apiKey, fetchImpl);
  if (!isObject(account)) throw new Error('SearchApi 沒有回傳帳戶資料');
  return { remaining: isCount(account.remaining_searches) ? account.remaining_searches : undefined };
}
