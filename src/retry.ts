/** A failure that may well succeed if the same request is sent again. */
export class TransientError extends Error {
  override name = 'TransientError';
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<unknown>;
  random?: () => number;
}

/**
 * Retries `task` on TransientError only, with exponential backoff and jitter:
 * each wait is 50-100% of baseDelayMs * 2^n. Only for requests safe to repeat.
 * Waits stay far below the 30s after which Chrome stops an idle service worker.
 */
export async function withRetry<T>(task: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 3, baseDelayMs = 4_000, random = Math.random } = options;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (err) {
      if (!(err instanceof TransientError) || attempt >= attempts) throw err;
      await sleep(Math.round(baseDelayMs * 2 ** (attempt - 1) * (0.5 + random() / 2)));
    }
  }
}
