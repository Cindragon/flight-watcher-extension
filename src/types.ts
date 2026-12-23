export type PriceLevel = 'low' | 'typical' | 'high';

export interface Watch {
  /** Derived from the route and dates, so editing a trip starts a new history. */
  id: string;
  /** IATA airport code(s), comma-separated, e.g. "NRT,HND". */
  from: string;
  to: string;
  /** YYYY-MM-DD */
  outbound: string;
  /** YYYY-MM-DD; left out for a one-way trip. */
  return?: string;
  /** A favourite: kept in the list, but only looked up by hand. */
  favourite?: true;
}

export interface Settings {
  /** Named after the service, so a key saved for another one is never sent to it. */
  serpApiKey: string;
  /** The user agreed to send the key and trips to SerpApi. Nothing is sent without it. */
  consent: boolean;
  /** Local hour (0-23) from which the daily check may run. */
  checkHour: number;
  /** "deals": only unusually cheap fares. "every": every daily result. */
  notify: 'deals' | 'every';
  watches: Watch[];
}

export interface Quote {
  price: number;
  priceLevel?: PriceLevel;
  summary?: string;
}

export interface WatchState {
  /** One price per local day, oldest first. */
  points: { day: string; price: number; summary?: string }[];
  latest?: Quote & { at: number; deal: boolean; reason: string };
  /** The last check worked but found no flights. */
  noFlights?: boolean;
  /** Why the last check failed, in words for the user. */
  error?: string;
  lastAttemptAt?: number;
  /** Local day that `attempts` counts for. */
  attemptDay?: string;
  attempts?: number;
  /** Local day of the last check that worked. */
  doneDay?: string;
  lastAlert?: { price: number; at: number };
}

export type State = Record<string, WatchState>;
