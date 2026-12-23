import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isDue, runChecks, type Deps } from '../src/checker';
import type { Quote, Settings, State } from '../src/types';

const at = (text: string) => new Date(text).getTime(); // local time
const osaka = { id: 'osa', from: 'TPE', to: 'KIX', outbound: '2027-03-19' };
const tokyo = { id: 'tyo', from: 'TPE', to: 'NRT', outbound: '2027-03-19' };

let settings: Settings;
let state: State;
let now: number;
let deps: Deps & { search: ReturnType<typeof vi.fn>; notify: ReturnType<typeof vi.fn> };

beforeEach(() => {
  settings = { serpApiKey: 'k', consent: true, checkHour: 8, notify: 'deals', watches: [osaka] };
  state = {};
  now = at('2027-01-10T09:00:00');
  deps = {
    readSettings: async () => settings,
    readState: async () => structuredClone(state),
    writeState: async (s: State) => void (state = structuredClone(s)),
    search: vi.fn(async (): Promise<Quote | null> => ({ price: 9000, priceLevel: 'typical' })),
    notify: vi.fn(async () => {}),
    now: () => now,
  } as never;
});

describe('isDue', () => {
  const t = (time: string) => at(`2027-01-10T${time}:00`);
  const yesterday = { points: [], lastAttemptAt: at('2027-01-09T09:00:00'), attemptDay: '2027-01-09', attempts: 3, doneDay: '2027-01-09' };
  it('checks a new trip right away, then once a day from the chosen hour', () => {
    expect(isDue(undefined, t('03:00'), 8)).toBe(true);
    expect(isDue(yesterday, t('07:59'), 8)).toBe(false);
    expect(isDue(yesterday, t('08:00'), 8)).toBe(true);
    expect(isDue(yesterday, t('23:00'), 8)).toBe(true);
    expect(isDue({ ...yesterday, doneDay: '2027-01-10' }, t('12:00'), 8)).toBe(false);
  });
  it('tries a failed trip again after 2 hours, 3 times a day at most', () => {
    const failed = (attempts: number) => ({ points: [], lastAttemptAt: t('09:00'), attemptDay: '2027-01-10', attempts });
    expect(isDue(failed(1), t('10:59'), 8)).toBe(false);
    expect(isDue(failed(1), t('11:00'), 8)).toBe(true);
    expect(isDue(failed(3), t('20:00'), 8)).toBe(false);
  });
});

it('does nothing without a key', async () => {
  settings.serpApiKey = '';
  await runChecks(deps, 'all');
  expect(deps.search).not.toHaveBeenCalled();
});

it('looks up each trip once a day', async () => {
  await runChecks(deps);
  await runChecks(deps);
  expect(deps.search).toHaveBeenCalledTimes(1);
  expect(state.osa).toMatchObject({ points: [{ day: '2027-01-10', price: 9000 }], latest: { price: 9000, deal: false }, doneDay: '2027-01-10' });
  expect(deps.notify).not.toHaveBeenCalled();
});

it('keeps one price per day when checked by hand, the latest one', async () => {
  await runChecks(deps, 'all');
  deps.search.mockResolvedValue({ price: 8500 });
  await runChecks(deps, 'all');
  expect(state.osa!.points).toEqual([{ day: '2027-01-10', price: 8500 }]);
});

it('drops prices older than 90 days and deleted trips', async () => {
  state = { osa: { points: [{ day: '2026-10-11', price: 1 }, { day: '2026-10-12', price: 2 }] }, gone: { points: [] } };
  await runChecks(deps, 'all');
  expect(state.osa!.points.map((p) => p.day)).toEqual(['2026-10-12', '2027-01-10']);
  expect(state.gone).toBeUndefined();
});

it('notifies once about a deal', async () => {
  deps.search.mockResolvedValue({ price: 7000, priceLevel: 'low' });
  await runChecks(deps);
  await runChecks(deps, 'all');
  expect(deps.notify).toHaveBeenCalledTimes(1);
  expect(deps.notify.mock.calls[0]![2]).toBe(true);
  expect(state.osa!.lastAlert).toEqual({ price: 7000, at: now });
});

it('keeps an alert that could not be shown for the next check', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  deps.search.mockResolvedValue({ price: 7000, priceLevel: 'low' });
  deps.notify.mockRejectedValueOnce(new Error('no'));
  await runChecks(deps);
  expect(state.osa!.latest?.price).toBe(7000);
  expect(state.osa!.lastAlert).toBeUndefined();
  await runChecks(deps, 'all');
  expect(state.osa!.lastAlert).toBeDefined();
});

it('can report every daily price, but not manual checks', async () => {
  settings.notify = 'every';
  await runChecks(deps);
  expect(deps.notify).toHaveBeenCalledTimes(1);
  expect(deps.notify.mock.calls[0]![2]).toBe(false);
  expect(state.osa!.lastAlert).toBeUndefined();
  await runChecks(deps, 'all');
  expect(deps.notify).toHaveBeenCalledTimes(1);
});

it('carries on after a failure, keeping the old price', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  settings.watches = [osaka, tokyo];
  await runChecks(deps);
  now = at('2027-01-11T09:00:00');
  deps.search.mockRejectedValueOnce(new Error('壞了'));
  await runChecks(deps);
  expect(state.osa).toMatchObject({ error: '壞了', latest: { price: 9000 }, doneDay: '2027-01-10', attempts: 1 });
  expect(state.tyo!.doneDay).toBe('2027-01-11');
  now = at('2027-01-11T11:00:00');
  await runChecks(deps);
  expect(state.osa).toMatchObject({ doneDay: '2027-01-11', attempts: 2 });
  expect(state.osa!.error).toBeUndefined();
});

it('counts an attempt even if the worker dies during the search', async () => {
  let during: State = {};
  deps.search.mockImplementation(async () => {
    during = structuredClone(state);
    return null;
  });
  await runChecks(deps);
  expect(during.osa).toMatchObject({ attempts: 1, attemptDay: '2027-01-10' });
  expect(state.osa).toMatchObject({ noFlights: true, doneDay: '2027-01-10' });
});

it('skips departed trips and stops starting searches after 3 minutes', async () => {
  settings.watches = [{ ...osaka, id: 'past', outbound: '2027-01-10' }, osaka, tokyo];
  deps.search.mockImplementation(async () => ((now += 200_000), null));
  await runChecks(deps, 'all');
  expect(Object.keys(state)).toEqual(['osa']);
});

it('retries failed trips at once after the settings are saved', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  settings.watches = [osaka, tokyo];
  deps.search.mockRejectedValueOnce(new Error('API key 無效'));
  await runChecks(deps);
  await runChecks(deps, 'due');
  expect(deps.search).toHaveBeenCalledTimes(2);
  await runChecks(deps, 'failed');
  expect(deps.search).toHaveBeenCalledTimes(3);
  expect(state.osa!.error).toBeUndefined();
});

it('sends nothing before the user agrees', async () => {
  settings.consent = false;
  await runChecks(deps, 'all');
  expect(deps.search).not.toHaveBeenCalled();
});

it('looks up a favourite only when asked for it by name', async () => {
  settings.watches = [osaka, { ...tokyo, favourite: true }];
  await runChecks(deps);
  await runChecks(deps, 'failed');
  await runChecks(deps, 'all');
  expect(state.tyo).toBeUndefined();
  deps.search.mockClear();
  deps.search.mockResolvedValue({ price: 7700, summary: '直飛' });
  await runChecks(deps, { only: 'tyo' });
  expect(deps.search).toHaveBeenCalledTimes(1);
  expect(state.tyo!.points).toEqual([{ day: '2027-01-10', price: 7700, summary: '直飛' }]);
  await runChecks(deps, { only: 'unknown' });
  expect(deps.search).toHaveBeenCalledTimes(1);
});

it('keeps the history of a trip that becomes a favourite', async () => {
  await runChecks(deps);
  settings.watches = [{ ...osaka, favourite: true }, tokyo];
  now = at('2027-01-11T09:00:00');
  await runChecks(deps);
  expect(state.osa!.points).toHaveLength(1);
  expect(state.tyo!.points).toHaveLength(1);
});

it('forgets removed trips even when nothing is due', async () => {
  settings.watches = [];
  state = { gone: { points: [{ day: '2027-01-09', price: 1 }] } };
  await runChecks(deps);
  expect(state).toEqual({});
  expect(deps.search).not.toHaveBeenCalled();
});
