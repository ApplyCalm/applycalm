// What a page is asked to hold for the app, as an element, until the app lets go of all of it.
import type { JSHandle } from "playwright-core";

export interface Holding {
  /** Holds what `coming` gives. What comes once it was let go is let go too. */
  readonly keep: <A extends JSHandle>(coming: Promise<A>) => Promise<A>;
  readonly letGo: () => Promise<void>;
}

// A page that left took what it held with it, so one that cannot be let go is gone.
const drop = (coming: Promise<JSHandle>) =>
  Promise.allSettled([coming.then((handle) => handle.dispose())]);

/** Holds what a page gives until it is let go, or until `over` aborts. */
export function holding(over: AbortSignal): Holding {
  const held: Promise<JSHandle>[] = [];
  let done = false;
  const letGo = async () => {
    done = true;
    await Promise.all(held.splice(0).map(drop));
  };
  const keep = <A extends JSHandle>(coming: Promise<A>) => {
    if (done || over.aborted) void drop(coming);
    else held.push(coming);
    return coming;
  };
  over.addEventListener("abort", () => void letGo(), { once: true });
  return { keep, letGo };
}
