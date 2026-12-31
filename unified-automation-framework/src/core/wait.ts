import { setTimeout as delay } from 'node:timers/promises';

export interface PollOptions {
  readonly timeoutMs: number;
  readonly intervalMs?: number;
  readonly description: string;
}

// Calls "probe" again and again until it returns something, or the time is up.
// For things Playwright can't wait for itself (service start-up, a DB row appearing).
// Inside a page, use Playwright's own assertions instead.
export async function pollUntil<T>(probe: () => Promise<T | undefined>, options: PollOptions): Promise<T> {
  const { timeoutMs, intervalMs = 500, description } = options;
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (true) {
    // 1. Try. An error is remembered, not thrown, because the next try may work.
    try {
      const result = await probe();
      if (result !== undefined) return result;
    } catch (error) {
      lastError = error;
    }

    // 2. Stop if there is no time left for another try.
    if (Date.now() + intervalMs > deadline) {
      const reason = lastError instanceof Error ? ` Last error: ${lastError.message}` : '';
      throw new Error(`Timed out after ${timeoutMs} ms waiting for ${description}.${reason}`, { cause: lastError });
    }

    // 3. Wait a moment, then try again.
    await delay(intervalMs);
  }
}
