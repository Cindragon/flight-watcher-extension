import { expect, it, vi } from 'vitest';
import { withRetry } from '../src/retry';
import { checkKey, googleFlightsUrl, parseFlights, searchFlights } from '../src/searchapi';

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

it('sends the key in a header only', async () => {
  const f = scripted([200, good]);
  await search(f);
  const [url, init] = f.mock.calls[0]!;
  expect(url).toMatch(/^https:\/\/api\.test\/search\?/);
  expect(url).not.toContain('secret');
  expect(Object.fromEntries(new URL(url).searchParams)).toMatchObject({
    departure_id: 'TPE', arrival_id: 'NRT,HND', flight_type: 'round_trip', return_date: '2027-03-24', currency: 'TWD',
  });
  expect(init?.headers).toEqual({ Authorization: 'Bearer secret' });
  expect(init?.signal).toBeInstanceOf(AbortSignal);
});

it.each<[string, Step]>([
  ['a false "unknown airport" error', [400, { error: "Google Flights doesn't recognize `TPE` in departure_id." }]],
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
  const f = scripted([200, { account: { remaining_searches: 0 } }]);
  expect(await checkKey('secret', asFetch(f))).toEqual({ remaining: 0 });
  expect(f.mock.calls[0]![0]).toBe('https://api.test/me');
  expect(await checkKey('secret', asFetch(scripted([200, { account: {} }])))).toEqual({ remaining: undefined });
  await expect(checkKey('secret', asFetch(scripted([200, {}])))).rejects.toThrow('帳戶資料');
});

it('links to the same trip on Google Flights', () => {
  const q = (w: typeof watch | Omit<typeof watch, 'return'>) => new URL(googleFlightsUrl(w)).searchParams.get('q');
  expect(q(watch)).toBe('Flights from TPE to NRT on 2027-03-19 through 2027-03-24');
  expect(q({ ...watch, return: undefined } as never)).toBe('Flights from TPE to NRT on 2027-03-19 one way');
});
