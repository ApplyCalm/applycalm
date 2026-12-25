// What an application waits on the person for, as the notifications and the phones tell it. A next
// step between two turns starts by itself within a moment, so it counts only once it stood still.
import type { Attention } from "@applycalm/core/attention";
import { waitsOrNext } from "@applycalm/core/next-step";
import type { Workspace } from "./workspace.ts";

export interface WaitsOptions {
  readonly workspace: Workspace;
  /** Whether a turn of `application` is under way, also while it only starts or ends. */
  readonly busy: (application: number) => boolean;
  /** Runs `then` a moment later. */
  readonly later: (then: () => void) => void;
  /** Has everyone who tells of `application` ask again. */
  readonly changed: (application: number) => void;
}

export type WaitsNow = (application: number) => Promise<Attention | undefined>;

export function waitsNow({ workspace, busy, later, changed }: WaitsOptions): WaitsNow {
  // The next step each application stood at for a moment, by its key, and those watched for it.
  const stood = new Map<number, string>();
  const watched = new Map<number, string>();
  const watch = (application: number, key: string) => {
    const already = watched.has(application);
    watched.set(application, key);
    if (already) return;
    later(() => {
      const same = watched.get(application) === key;
      if (!watched.delete(application)) return;
      if (same && !busy(application)) stood.set(application, key);
      changed(application);
    });
  };
  return async (application) => {
    const waits = await workspace(waitsOrNext(application));
    if (waits?.kind !== "next") {
      stood.delete(application);
      watched.delete(application);
      return waits;
    }
    if (stood.get(application) === waits.key && !busy(application)) return waits;
    watch(application, waits.key);
    return undefined;
  };
}
