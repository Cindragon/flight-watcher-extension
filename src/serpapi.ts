import { TransientError } from './retry';
import { CURRENCY } from './settings';
import type { PriceLevel, Quote, Watch } from './types';

/** Google Flights results through SerpApi (https://serpapi.com/google-flights-api). */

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

/**
 * Whether Chrome lets the extension reach SerpApi. False after an update that
 * was not reloaded (new pages, old permissions), or if the user turned it off.
 */
async function hasAccess(): Promise<boolean> {
  try {
    const { protocol, hostname } = new URL(__API_BASE__);
    return await chrome.permissions.contains({ origins: [`${protocol}//${hostname}/*`] });
  } catch {
    return true; // Unknown: let the caller report a connection problem.
  }
}

/**
 * SerpApi only accepts the key as a query parameter, so the URL is a secret:
 * it must never reach an error message, the log, or storage.
 */
async function get(path: string, params: URLSearchParams, apiKey: string, fetchImpl: typeof fetch): Promise<Json> {
  let res: Response;
  let text: string;
  try {
    params.set('api_key', apiKey);
    res = await fetchImpl(`${__API_BASE__}${path}?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    text = await res.text();
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') throw new TransientError('SerpApi 太久沒有回應');
    // A blocked request looks just like a network error, so ask Chrome.
    if (!(await hasAccess())) {
      throw new Error('Chrome 沒有允許連線到 SerpApi。請到 chrome://extensions 重新整理這個擴充套件，再重新打開這個頁面');
    }
    throw new TransientError('連不上 SerpApi，請檢查網路');
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const error = isObject(body) ? body.error : undefined;
  // "No results" arrives as an error message on a successful response.
  if (res.ok && isObject(body) && /hasn't returned any results/i.test(String(error))) return {};
  if (res.ok && !error) {
    if (!isObject(body)) throw new TransientError('SerpApi 的回應格式不正確');
    return body;
  }
  if (res.status === 401 || res.status === 403) throw new Error('API key 無效，請到設定頁檢查');
  // Not retried: it can mean that the quota is used up.
  if (res.status === 429) throw new Error('查詢太頻繁，或是額度已用完');
  if (res.status === 408 || res.status >= 500) throw new TransientError(`SerpApi 暫時故障（${res.status}）`);
  if (/try again later/i.test(String(error))) throw new TransientError('SerpApi 這次沒有拿到結果');
  throw new Error(`SerpApi 錯誤（${res.status}）：${String(error ?? '沒有說明').slice(0, 200)}`);
}

export async function searchFlights(watch: Watch, apiKey: string, fetchImpl: typeof fetch = fetch): Promise<Quote | null> {
  const params = new URLSearchParams({
    engine: 'google_flights',
    departure_id: watch.from,
    arrival_id: watch.to,
    outbound_date: watch.outbound,
    type: watch.return ? '1' : '2', // 1 = round trip, 2 = one way
    currency: CURRENCY,
    hl: 'zh-TW',
    gl: 'tw',
  });
  if (watch.return) params.set('return_date', watch.return);
  return parseFlights(await get('/search.json', params, apiKey, fetchImpl));
}

/** Checks the key without running a flight search. `remaining` is undefined if not reported. */
export async function checkKey(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<{ remaining?: number }> {
  const account = await get('/account.json', new URLSearchParams(), apiKey, fetchImpl);
  const left = account.total_searches_left ?? account.plan_searches_left;
  return { remaining: isCount(left) ? left : undefined };
}
