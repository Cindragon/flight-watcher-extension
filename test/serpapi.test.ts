import { afterEach, expect, it, vi } from 'vitest';
import { withRetry } from '../src/retry';
import { checkKey, googleFlightsUrl, parseFlights, searchFlights } from '../src/serpapi';

const watch = { id: 'w', from: 'TPE', to: 'NRT,HND', outbound: '2027-03-19', return: '2027-03-24' };
const good = { best_flights: [{ price: 100 }] };
type Step = Error | [number, unknown];

/** Answers each call with the next step; the last one repeats. */
function scripted(...steps: Step[]) {
  let i = 0;
  return vi.fn(async (_url: string, _init?: RequestInit) => {
    const step = steps[Math.min(i++, steps.length - 1)]!;
    if (step instanceof Error) throw step;
    return new Response(typeof step[1] === 'string' ? step[1] : JSON.stringify(step[1]), { status: step[0] });
  });
}
const asFetch = (f: ReturnType<typeof scripted>) => f as unknown as typeof fetch;
const search = (f: ReturnType<typeof scripted>, delays: number[] = []) =>
  withRetry(() => searchFlights(watch, 'secret', asFetch(f)), { random: () => 1, sleep: async (ms) => delays.push(ms) });

afterEach(() => vi.unstubAllGlobals());

it('picks the cheapest priced flight', () => {
  expect(
    parseFlights({
      best_flights: [{ price: 12000, flights: [{ airline: 'EVA Air' }] }, { price: 0 }, { price: null }, null],
      other_flights: [{ price: 9800, flights: [{ airline: 'Peach' }, { airline: 'Peach' }], layovers: [{}] }],
      price_insights: { price_level: 'low' },
    }),
  ).toEqual({ price: 9800, priceLevel: 'low', summary: 'Peach，轉機 1 次' });
});

it.each([{}, { best_flights: [] }, { best_flights: 'x', other_flights: null }, { best_flights: [{}] }])('finds no flights in %j', (body) => {
  expect(parseFlights(body)).toBeNull();
});

it('ignores an unknown price level', () => {
  expect(parseFlights({ ...good, price_insights: { price_level: 'odd' } })?.priceLevel).toBeUndefined();
});

it('asks for the trip as saved', async () => {
  const f = scripted([200, good]);
  await search(f);
  const [url, init] = f.mock.calls[0]!;
  expect(url).toMatch(/^https:\/\/api\.test\/search\.json\?/);
  expect(Object.fromEntries(new URL(url).searchParams)).toMatchObject({
    engine: 'google_flights', departure_id: 'TPE', arrival_id: 'NRT,HND', type: '1', return_date: '2027-03-24', currency: 'TWD', api_key: 'secret',
  });
  expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', signal: expect.any(AbortSignal) });
  await searchFlights({ ...watch, return: undefined } as never, 'secret', asFetch(f));
  const oneWay = new URL(f.mock.calls[1]![0]).searchParams;
  expect(oneWay.get('type')).toBe('2');
  expect(oneWay.has('return_date')).toBe(false);
});

it.each<[string, Step]>([
  ['a network error', new TypeError('failed: https://api.test/search.json?api_key=secret')],
  ['a server error', [500, 'oops']],
  ['a bad key', [401, { error: 'Invalid API key.' }]],
])('never shows the key after %s', async (_name, failure) => {
  const err = await search(scripted(failure)).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Error);
  expect(String(err) + (err as Error).stack + String((err as Error).cause)).not.toContain('secret');
});

it('explains a missing permission instead of blaming the network, and does not retry', async () => {
  const contains = vi.fn(async () => false);
  vi.stubGlobal('chrome', { permissions: { contains } });
  const blocked = scripted(new TypeError('Failed to fetch'));
  await expect(search(blocked)).rejects.toThrow('重新整理');
  expect(blocked).toHaveBeenCalledTimes(1);
  expect(contains).toHaveBeenCalledWith({ origins: ['https://api.test/*'] });

  contains.mockResolvedValue(true);
  const offline = scripted(new TypeError('Failed to fetch'));
  await expect(search(offline)).rejects.toThrow('請檢查網路');
  expect(offline).toHaveBeenCalledTimes(3);

  contains.mockRejectedValue(new Error('unavailable'));
  await expect(checkKey('secret', asFetch(scripted(new TypeError('Failed to fetch'))))).rejects.toThrow('請檢查網路');
});

it('treats "no results" as no flights', async () => {
  const f = scripted([200, { error: "Google Flights hasn't returned any results for this query." }]);
  expect(await search(f)).toBeNull();
  expect(f).toHaveBeenCalledTimes(1);
});

it.each<[string, Step]>([
  ['a search SerpApi could not finish', [200, { error: "We couldn't get valid results for this search. Please try again later." }]],
  ['a server error', [502, 'bad gateway']],
  ['a dropped connection', new TypeError('Failed to fetch')],
  ['a timeout', new DOMException('late', 'TimeoutError')],
  ['an unreadable success', [200, '<html>']],
])('recovers from %s', async (_name, failure) => {
  const f = scripted(failure, [200, good]);
  expect((await search(f))?.price).toBe(100);
  expect(f).toHaveBeenCalledTimes(2);
});

it('gives up after 3 tries, waiting longer each time', async () => {
  const f = scripted([503, '']);
  const delays: number[] = [];
  await expect(search(f, delays)).rejects.toThrow('暫時故障');
  expect(f).toHaveBeenCalledTimes(3);
  expect(delays).toEqual([4000, 8000]);
});

it.each<[number, unknown, RegExp]>([
  [401, { error: 'Invalid API key.' }, /key 無效/],
  [429, { error: 'limit' }, /額度/],
  [400, { error: 'Invalid outbound_date' }, /Invalid outbound_date/],
  [200, { error: 'odd' }, /odd/],
])('does not retry %i', async (status, body, message) => {
  const f = scripted([status, body]);
  await expect(search(f)).rejects.toThrow(message);
  expect(f).toHaveBeenCalledTimes(1);
});

it('checks a key and reports what is left', async () => {
  const f = scripted([200, { total_searches_left: 0, plan_searches_left: 5 }]);
  expect(await checkKey('secret', asFetch(f))).toEqual({ remaining: 0 });
  expect(f.mock.calls[0]![0]).toBe('https://api.test/account.json?api_key=secret');
  expect(await checkKey('secret', asFetch(scripted([200, { plan_searches_left: 5 }])))).toEqual({ remaining: 5 });
  expect(await checkKey('secret', asFetch(scripted([200, {}])))).toEqual({ remaining: undefined });
  await expect(checkKey('secret', asFetch(scripted([401, { error: 'Invalid API key.' }])))).rejects.toThrow('key 無效');
});

it('links to the same trip on Google Flights', () => {
  const q = (w: typeof watch | Omit<typeof watch, 'return'>) => new URL(googleFlightsUrl(w)).searchParams.get('q');
  expect(q(watch)).toBe('Flights from TPE to NRT on 2027-03-19 through 2027-03-24');
  expect(q({ ...watch, return: undefined } as never)).toBe('Flights from TPE to NRT on 2027-03-19 one way');
});
