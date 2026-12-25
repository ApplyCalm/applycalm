// The two versions of a CV that two models made, as their dialog shows them (T3_FEATURES row 36), and
// what the person's choice does.
import { createContext, use, useEffect, useState } from "react";
import type { CvPair } from "../../shared/two-models.ts";
import { deleteJob, useSaveJob } from "../frame/job-changes.tsx";
import { PageAddressContext } from "../frame/page-address.ts";

/** Opens the two versions side by side. A drawing has none to open. */
export const CompareContext = createContext<(() => void) | undefined>(undefined);

type Pair = NonNullable<CvPair>;

/** What the dialog shows: the versions, or, once the person kept one, what to do with the fork. */
export type Compared =
  | { readonly step: "reading" | "failed" | "gone" }
  | {
      readonly step: "choose";
      readonly pair: Pair;
      readonly busy: boolean;
      readonly failed: boolean;
    }
  | { readonly step: "kept"; readonly pair: Pair; readonly kept: "first" | "fork" };

async function readPair(application: string): Promise<Compared> {
  try {
    const pair = await window.applycalm.compareCvs(application);
    return pair === null ? { step: "gone" } : { step: "choose", pair, busy: false, failed: false };
  } catch (error) {
    // The dialog says so. The cause goes to the developer console.
    console.error(error);
    return { step: "failed" };
  }
}

/** Reads the versions from `application`, either of the two, and keeps the one the person chooses. */
export function useComparison(application: string, close: (event: Event) => void) {
  const [shown, show] = useState<Compared>({ step: "reading" });
  const address = use(PageAddressContext);
  const save = useSaveJob();
  useEffect(() => {
    let open = true;
    const read = async () => {
      const pair = await readPair(application);
      if (open) show(pair);
    };
    void read();
    return () => {
      open = false;
    };
  }, [application]);
  const keep = async (pair: Pair, kept: "first" | "fork") => {
    if (kept === "first") {
      show({ step: "kept", pair, kept });
      return;
    }
    show({ step: "choose", pair, busy: true, failed: false });
    try {
      const to = await window.applycalm.bringCvBack(pair.fork.id);
      show(to === null ? await readPair(application) : { step: "kept", pair, kept });
    } catch (error) {
      console.error(error);
      show({ step: "choose", pair, busy: false, failed: true });
    }
  };
  /** Ends on the first application, which holds the version kept, and deletes the fork if asked. */
  const finish = (pair: Pair, name: string, deletes: boolean, event: Event) => {
    if (address.current() === `#workspace/${pair.fork.id}`)
      address.go(`#workspace/${pair.first.id}`);
    close(event);
    if (deletes) void save(name, deleteJob(pair.fork, address));
  };
  return { shown, keep, finish };
}
