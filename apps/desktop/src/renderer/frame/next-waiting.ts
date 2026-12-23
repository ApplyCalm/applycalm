// T3 Code's "Send and go to next" (`composer.sendAndNextThread`): once the message is kept, the
// Workspace opens the next application that waits on the person. It sends the chat message alone.
import { createContext, type ReactNode, use, useEffect } from "react";
import { COMPOSER_FIELD } from "../workspace/composer-send.ts";
import { PageAddressContext } from "./page-address.ts";

interface Row {
  readonly id: string;
  readonly href: string;
  readonly snoozed: boolean;
  /** What the person has to do there, or null when nothing waits on them. */
  readonly step: ReactNode;
}

/** The first of `rows` below the open one that waits on the person, then from the top. */
export function nextWaiting(rows: readonly Row[], openId: string | undefined): string | undefined {
  const open = rows.findIndex(({ id }) => id === openId);
  const others = [...rows.slice(open + 1), ...rows.slice(0, Math.max(open, 0))];
  return others.find((row) => row.step !== null && !row.snoozed)?.href;
}

/** The address of the application to go on to. A page with no sidebar has none. */
export const NextWaitingContext = createContext<string | undefined>(undefined);

// The address this command opened, until the message box there has the keys.
let arriving: string | undefined;

/** Gives the box of the application the command opened the keys, as T3 Code's opened thread has. */
export function useFocusOnArrival(): void {
  const address = use(PageAddressContext);
  useEffect(() => {
    if (arriving === undefined || arriving !== address.current()) return;
    arriving = undefined;
    document.getElementById(COMPOSER_FIELD)?.focus({ preventScroll: true });
  }, [address]);
}

/**
 * Read as a message goes, so its answer cannot change where the person lands. What it gives goes
 * there, unless they opened something else since. With nothing waiting, they stay.
 */
export function useGoOn(): () => (() => void) | undefined {
  const href = use(NextWaitingContext);
  const address = use(PageAddressContext);
  return () => {
    if (href === undefined) return undefined;
    const from = address.current();
    return () => {
      if (address.current() !== from) return;
      arriving = href;
      address.go(href);
    };
  };
}
