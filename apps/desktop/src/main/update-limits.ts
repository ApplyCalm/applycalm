// Time limits for the app's own update. The updater's requests have none in Electron, so a
// connection that goes quiet would leave the person at a turning circle for good.

/** What `work` gives, or a failure once `ms` passed without an end. */
export async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  const late = Promise.withResolvers<never>();
  const timer = setTimeout(() => late.reject(new Error(`No answer in ${ms} ms`)), ms);
  try {
    return await Promise.race([work, late.promise]);
  } finally {
    clearTimeout(timer);
  }
}

/** Calls `stop` once `ms` pass without a call of `moved`, until `end`. */
export function stallWatch(ms: number, stop: () => void) {
  const timer = setTimeout(stop, ms);
  return { moved: () => void timer.refresh(), end: () => clearTimeout(timer) };
}
