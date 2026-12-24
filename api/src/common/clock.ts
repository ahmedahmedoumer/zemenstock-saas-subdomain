import { AsyncLocalStorage } from 'node:async_hooks';

const moments = new AsyncLocalStorage<Date>();

/** Older than this, a device's clock is more likely wrong than the change is late. */
const OLDEST_DAYS = 90;

/**
 * Runs work that records something made earlier, on a phone or a computer without internet. The records
 * then carry the time the person made them, so a sale from yesterday is in yesterday's reports.
 */
export function runAt<T>(madeAt: unknown, work: () => T): T {
  const moment = typeof madeAt === 'string' ? new Date(madeAt) : null;
  const time = moment?.getTime() ?? Number.NaN;
  if (!moment || Number.isNaN(time) || time > Date.now() || time < Date.now() - OLDEST_DAYS * 86_400_000) return work();
  return moments.run(moment, work);
}

/** The time to put on a new record. */
export function recordTime() {
  const moment = moments.getStore();
  return moment ? new Date(moment) : new Date();
}
