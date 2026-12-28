// The ways from Your turn to a page of a site: an address's own page beside the list, and a form in its
// Workspace. That page comes up where the list was.
import { type MouseEvent, use, useMemo, useRef } from "react";
import type { AskedSite } from "../../shared/asked-site.ts";
import { CommandDismissed } from "../frame/covered.ts";
import { type PageAddress, PageAddressContext } from "../frame/page-address.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import type { AddressJob } from "./AddressRow.tsx";
import { turnRoute } from "./turn-route.ts";

export interface Opens {
  /** Opens the page a card or a row asks about beside the list. False when it did not open. */
  readonly address: (asked: AskedSite) => Promise<boolean>;
  /** Goes to the Workspace that has the row's form. */
  readonly form: (row: WaitingJob) => void;
}

/** What `row` asks, as the call that opens its page takes it. */
export const askedOf = ({ id, asked }: AddressJob): AskedSite => ({
  application: id,
  domain: asked.domain,
  asked: asked.at,
});

/**
 * Whether the page `open` opens did open. Once the person left `to`, nobody waits for it at the row,
 * so a failure is said only in the developer console.
 */
export async function openedAt(
  address: PageAddress,
  to: string,
  open: () => Promise<boolean>,
): Promise<boolean> {
  const left = () => address.current() !== to;
  try {
    return (await open()) || left();
  } catch (error) {
    if (!left()) throw error;
    console.error(error);
    return true;
  }
}

/**
 * The two ways, and what hears each press of the list first. A page that a press of the pointer opens
 * stays covered for a moment, or the second click of a double click could press Submit there.
 */
export function useOpens() {
  const address = use(PageAddressContext);
  const cover = use(CommandDismissed);
  const press = useRef<Event>(undefined);
  const opens = useMemo<Opens>(() => {
    const goes = (to: string) => {
      cover?.(press.current);
      address.go(to);
    };
    return {
      address: (asked) => {
        const to = `#${turnRoute("addresses", asked.application)}`;
        goes(to);
        // The main process opens it once the page is there.
        return openedAt(address, to, () => window.applycalm.openAskedSite(asked));
      },
      form: ({ id }) => goes(`#workspace/${id}`),
    };
  }, [address, cover]);
  const onClickCapture = ({ nativeEvent }: MouseEvent) => {
    press.current = nativeEvent;
  };
  return { opens, onClickCapture };
}
