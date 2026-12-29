// What an application waits on the person for, as the notifications and the phones tell it. A next
// step between two turns starts by itself within a moment, so it counts only once it stood still.
import type { Attention, PagesHand } from "@applycalm/core/attention";
import { waitsOrNext } from "@applycalm/core/next-step";
import type { Workspace } from "./workspace.ts";

export interface WaitsOptions {
  readonly workspace: Workspace;
  /** Whether a turn of `application` is under way, also while it only starts or ends. */
  readonly busy: (application: number) => boolean;
  /** How the person came to the page of `application` they have since its last turn, if they do. */
  readonly page: (application: number) => PagesHand | undefined;
  /** Runs `then` a moment later. */
  readonly later: (then: () => void) => void;
  /** Has everyone who tells of `application` ask again. */
  readonly changed: (application: number) => void;
}

export interface WaitsNow {
  (application: number): Promise<Attention | undefined>;
  /** Whether a next step of `application` has yet to stand still, so the last answer left it out. */
  readonly settling: (application: number) => boolean;
}

export function waitsNow(options: WaitsOptions): WaitsNow {
  const { workspace, busy, page, later, changed } = options;
  // The next step each application stood at for a moment, by its key, and those watched for it.
  const stood = new Map<number, string>();
  const watched = new Map<number, { key: string }>();
  const watch = (application: number, key: string) => {
    const already = watched.get(application);
    if (already !== undefined) {
      already.key = key;
      return;
    }
    const moment = { key };
    watched.set(application, moment);
    later(() => {
      // One that rested meanwhile and came back has a moment of its own.
      if (watched.get(application) !== moment) return;
      watched.delete(application);
      if (moment.key === key && !busy(application)) stood.set(application, key);
      changed(application);
    });
  };
  const waitsOf = async (application: number) => {
    const waits: Attention | undefined = await workspace(
      waitsOrNext(application, page(application)),
    );
    if (waits === undefined || !(waits.kind === "next" || waits.page !== undefined)) {
      stood.delete(application);
      watched.delete(application);
      return waits;
    }
    if (stood.get(application) === waits.key && !busy(application)) return waits;
    watch(application, waits.key);
    return undefined;
  };
  return Object.assign(waitsOf, { settling: (application: number) => watched.has(application) });
}
