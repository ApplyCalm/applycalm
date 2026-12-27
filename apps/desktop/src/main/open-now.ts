// The application the window has open. The main process hears of it with the page's address, and the
// page can ask something about an application in the same breath as it goes there.

/** Far longer than the news takes. An application the person left meanwhile never comes. */
const COMES_MS = 2000;

export interface OpenNow {
  readonly now: () => number | undefined;
  readonly set: (application: number | undefined) => void;
  /** Gives whether `application` is open, as soon as it is or once it did not come. */
  readonly comes: (application: number) => Promise<boolean>;
}

export function openNow(limit = COMES_MS): OpenNow {
  let open: number | undefined;
  const waits = new Set<() => void>();
  return {
    now: () => open,
    set: (application) => {
      open = application;
      for (const look of waits) look();
    },
    comes: (application) => {
      if (open === application) return Promise.resolve(true);
      const { promise, resolve } = Promise.withResolvers<boolean>();
      const look = () => {
        if (open === application) resolve(true);
      };
      waits.add(look);
      const timer = setTimeout(resolve, limit, false);
      return promise.finally(() => {
        clearTimeout(timer);
        waits.delete(look);
      });
    },
  };
}
