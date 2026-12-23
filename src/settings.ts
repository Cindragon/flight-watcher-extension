import type { Settings, Watch } from './types';

/** Trips looked up every day; each one uses about 30 searches a month. */
export const MAX_DAILY = 5;
/** All saved trips, favourites included. */
export const MAX_WATCHES = 20;
export const CURRENCY = 'TWD';
export const DEFAULTS: Settings = { serpApiKey: '', consent: false, checkHour: 8, notify: 'deals', watches: [] };

const AIRPORTS = /^[A-Z]{3}(,[A-Z]{3}){0,4}$/;

/** YYYY-MM-DD in the user's own time zone. */
export function localDay(at: Date | number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Rejects well-formed but impossible dates such as 2027-02-30. */
export function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

export function normalizeAirports(value: string): string {
  return value.toUpperCase().replace(/[\s、，,]+/g, ',').replace(/^,|,$/g, '');
}

export interface WatchInput {
  from: string;
  to: string;
  outbound: string;
  return: string;
  favourite?: boolean;
}

/**
 * Checks one trip from the form. Error messages are shown to the user.
 * `savedId` is the trip the row was loaded from: if it is unchanged it may have
 * departed since, and is then kept as a favourite because it needs no checks.
 */
export function parseWatch(input: WatchInput, today: string, savedId?: string): { watch: Watch } | { error: string } {
  const from = normalizeAirports(input.from);
  const to = normalizeAirports(input.to);
  if (!AIRPORTS.test(from)) return { error: '出發地請填 3 個英文字母的機場代碼，例如 TPE' };
  if (!AIRPORTS.test(to)) return { error: '目的地請填 3 個英文字母的機場代碼，例如 KIX 或 NRT,HND' };
  if (from.split(',').some((code) => to.split(',').includes(code))) return { error: '出發地和目的地不能相同' };
  if (!isDate(input.outbound)) return { error: '請選擇去程日期' };
  if (input.return && !isDate(input.return)) return { error: '回程日期不正確' };
  if (input.return && input.return < input.outbound) return { error: '回程日期不能早於去程' };
  const back = input.return || undefined;
  // Without `favourite`: moving a trip to the favourites keeps its history.
  const id = [from, to, input.outbound, back ?? 'oneway'].join('_');
  const departed = input.outbound <= today;
  if (departed && id !== savedId) return { error: '去程日期要在今天之後' };
  return {
    watch: {
      ...(input.favourite || departed ? { favourite: true as const } : {}),
      id,
      from,
      to,
      outbound: input.outbound,
      return: back,
    },
  };
}

function isWatch(raw: unknown): raw is Watch {
  const w = raw as Watch | null;
  return (
    typeof w?.id === 'string' &&
    AIRPORTS.test(String(w.from)) &&
    AIRPORTS.test(String(w.to)) &&
    isDate(String(w.outbound)) &&
    (w.return === undefined || isDate(String(w.return))) &&
    (w.favourite === undefined || w.favourite === true)
  );
}

/** Trips over the daily limit become favourites, so none is lost and the quota is safe. */
function limitDaily(watches: Watch[]): Watch[] {
  let daily = 0;
  return watches.map((w) => (w.favourite || ++daily <= MAX_DAILY ? w : { ...w, favourite: true }));
}

/** Reads saved settings; anything missing or damaged falls back to a default. */
export function readSettings(raw: unknown): Settings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  const hour = s.checkHour;
  return {
    serpApiKey: typeof s.serpApiKey === 'string' ? s.serpApiKey : DEFAULTS.serpApiKey,
    consent: s.consent === true,
    checkHour: Number.isInteger(hour) && hour! >= 0 && hour! <= 23 ? hour! : DEFAULTS.checkHour,
    notify: s.notify === 'every' ? 'every' : 'deals',
    watches: Array.isArray(s.watches) ? limitDaily(s.watches.filter(isWatch).slice(0, MAX_WATCHES)) : [],
  };
}
