import { describe, expect, it } from 'vitest';
import { dates, money, route } from '../src/format';
import { isDate, MAX_DAILY, parseWatch, readSettings } from '../src/settings';

const input = { from: 'tpe', to: ' nrt、hnd ', outbound: '2027-03-19', return: '2027-03-24' };
const parse = (change: Partial<typeof input>) => parseWatch({ ...input, ...change }, '2026-12-23');

describe('parseWatch', () => {
  it('tidies airport codes and derives an id from the trip', () => {
    expect(parse({})).toEqual({
      watch: { id: 'TPE_NRT,HND_2027-03-19_2027-03-24', from: 'TPE', to: 'NRT,HND', outbound: '2027-03-19', return: '2027-03-24' },
    });
    expect(parse({ return: '' })).toMatchObject({ watch: { id: 'TPE_NRT,HND_2027-03-19_oneway', return: undefined } });
  });

  it.each([
    [{ from: '' }, /出發地/],
    [{ to: '東京' }, /目的地/],
    [{ to: 'KIX&api_key=x' }, /目的地/],
    [{ to: 'TPE' }, /不能相同/],
    [{ outbound: '' }, /去程日期/],
    [{ outbound: '2027-02-30' }, /去程日期/],
    [{ outbound: '2026-12-23' }, /今天之後/],
    [{ return: '2027-03-18' }, /早於去程/],
  ])('rejects %j', (change, message) => {
    expect(parse(change)).toEqual({ error: expect.stringMatching(message) });
  });
});

it('knows real calendar dates', () => {
  expect(isDate('2028-02-29')).toBe(true);
  expect(isDate('2027-02-29')).toBe(false);
  expect(isDate('2027-13-01')).toBe(false);
});

describe('readSettings', () => {
  it.each([undefined, null, 'junk', {}, { watches: 'x', checkHour: 99, notify: 1, serpApiKey: 5, consent: 'yes' }])('falls back to defaults for %j', (raw) => {
    expect(readSettings(raw)).toEqual({ serpApiKey: '', consent: false, checkHour: 8, notify: 'deals', watches: [] });
  });

  it('drops damaged trips and keeps midnight as a valid hour', () => {
    const good = { id: 'a', from: 'TPE', to: 'KIX', outbound: '2027-03-19' };
    const s = readSettings({ serpApiKey: 'k', consent: true, checkHour: 0, notify: 'every', watches: [null, good, { ...good, to: 'x' }] });
    expect(s).toEqual({ serpApiKey: 'k', consent: true, checkHour: 0, notify: 'every', watches: [good] });
  });
});

it('keeps the same id for a favourite, so its history stays', () => {
  const daily = parseWatch(input, '2026-12-23') as { watch: { id: string } };
  const favourite = parseWatch({ ...input, favourite: true }, '2026-12-23') as { watch: { id: string; favourite?: boolean } };
  expect(favourite.watch).toMatchObject({ id: daily.watch.id, favourite: true });
  expect(daily.watch).not.toHaveProperty('favourite');
});

it('keeps a saved trip that has departed, as a favourite', () => {
  const id = 'TPE_NRT,HND_2027-03-19_2027-03-24';
  for (const today of ['2027-03-19', '2027-06-01']) {
    expect(parseWatch(input, today, id)).toMatchObject({ watch: { id, favourite: true } });
  }
  expect(parseWatch(input, '2027-03-18', id)).not.toHaveProperty('watch.favourite');
});

it('still refuses a past date on a new or changed trip', () => {
  const id = 'TPE_NRT,HND_2027-03-19_2027-03-24';
  expect(parseWatch(input, '2027-06-01')).toEqual({ error: expect.stringMatching(/今天之後/) });
  expect(parseWatch({ ...input, outbound: '2027-03-20' }, '2027-06-01', id)).toEqual({ error: expect.stringMatching(/今天之後/) });
  expect(parseWatch({ ...input, to: 'KIX' }, '2027-06-01', id)).toEqual({ error: expect.stringMatching(/今天之後/) });
});

it('turns trips over the daily limit into favourites', () => {
  const trips = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, from: 'TPE', to: 'KIX', outbound: '2027-03-19', ...(i === 0 ? { favourite: true } : {}) }));
  const { watches } = readSettings({ watches: trips });
  expect(watches).toHaveLength(20);
  expect(watches.filter((w) => !w.favourite).map((w) => w.id)).toEqual(['t1', 't2', 't3', 't4', 't5']);
  expect(MAX_DAILY).toBe(5);
});

it('ignores a key saved for another service', () => {
  expect(readSettings({ apiKey: 'searchapi-key' }).serpApiKey).toBe('');
});

it('formats trips for people', () => {
  const w = { id: 'a', from: 'TPE', to: 'NRT,HND', outbound: '2027-03-09', return: '2027-10-24' };
  expect(route(w)).toBe('TPE ⇄ NRT/HND');
  expect(dates(w)).toBe('2027/3/9 – 10/24');
  expect(dates({ ...w, return: undefined })).toBe('2027/3/9 單程');
  expect(money(8236.4)).toBe('TWD 8,236');
});
