// The ways from Your turn to a page of a site: an address's own page beside the list, and a form in its
// Workspace. That page comes up where the list was.
import { type MouseEvent, use, useMemo, useRef } from "react";
import { CommandDismissed } from "../frame/covered.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import { turnRoute } from "./turn-route.ts";

export interface Opens {
  /** Opens the page of the row's address beside the list. False when it did not open. */
  readonly address: (row: WaitingJob) => Promise<boolean>;
  /** Goes to the Workspace that has the row's form. */
  readonly form: (row: WaitingJob) => void;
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
      address.go(`#${to}`);
    };
    return {
      address: async ({ id, asked }) => {
        if (asked === undefined) return false;
        goes(turnRoute("addresses", id));
        const { domain, at } = asked;
        // The main process opens it once the page is there.
        return window.applycalm.openAskedSite({ application: id, domain, asked: at });
      },
      form: ({ id }) => goes(`workspace/${id}`),
    };
  }, [address, cover]);
  const onClickCapture = ({ nativeEvent }: MouseEvent) => {
    press.current = nativeEvent;
  };
  return { opens, onClickCapture };
}
