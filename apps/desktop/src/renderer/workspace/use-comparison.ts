// The two versions of a CV that two models made, as their dialog shows them (T3_FEATURES row 36), and
// what the person's choice does.
import { createContext, use, useEffect, useState } from "react";
import type { CvPair, KeepCvAnswer, KeepCvAsk } from "../../shared/two-models.ts";
import { deleteJob, useSaveJob } from "../frame/job-changes.tsx";
import { PageAddressContext } from "../frame/page-address.ts";

/** Opens the two versions side by side. A drawing has none to open. */
export const CompareContext = createContext<(() => void) | undefined>(undefined);

export type Pair = NonNullable<CvPair>;
export type KeepAsked = Pick<KeepCvAsk, "kept" | "off">;

/** What the dialog shows: the versions, or, once the person kept one, what to do with the fork. */
export type Compared =
  | { readonly step: "reading" | "failed" | "gone" }
  | {
      readonly step: "choose";
      readonly pair: Pair;
      readonly busy: boolean;
      /** Why the last press kept nothing. A copy's version that can't be kept says so itself. */
      readonly notice?: "changed" | "failed";
    }
  | { readonly step: "kept"; readonly pair: Pair; readonly kept: "first" | "fork" };

async function readPair(application: string, answer?: KeepCvAnswer): Promise<Compared> {
  try {
    const pair = await window.applycalm.compareCvs(application);
    if (pair === null) return { step: "gone" };
    const shown = { step: "choose", pair, busy: false } as const;
    if (answer === "changed") return { ...shown, notice: "changed" };
    // What stood in the way may have ended by now, and then the next press keeps it.
    return answer === "refused" && pair.refused === undefined
      ? { ...shown, notice: "failed" }
      : shown;
  } catch (error) {
    // The dialog says so. The cause goes to the developer console.
    console.error(error);
    return { step: "failed" };
  }
}

/** Reads the versions from `application`, either of the two, and keeps the one the person chooses. */
export function useComparison(
  application: string,
  close: (event: Event) => void,
  /** Hears the press that kept a version, once the next question stands in its place. */
  pressed: (event: Event) => void,
) {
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
  const keep = async (pair: Pair, { kept, off }: KeepAsked, event: Event) => {
    show({ step: "choose", pair, busy: true });
    try {
      const { first, fork } = pair;
      const answer = await window.applycalm.keepCvVersion({
        application,
        kept,
        revisions: { first: first.revision, fork: fork.revision },
        off,
      });
      if (answer === "kept") pressed(event);
      show(answer === "kept" ? { step: "kept", pair, kept } : await readPair(application, answer));
    } catch (error) {
      console.error(error);
      show({ step: "choose", pair, busy: false, notice: "failed" });
    }
  };
  /** Ends on the first application, which holds the version kept, and deletes the fork if asked. */
  const finish = (pair: Pair, name: string, deletes: boolean, event: Event) => {
    if (address.current() === `#workspace/${pair.fork.id}`)
      address.go(`#workspace/${pair.first.id}`);
    close(event);
    if (deletes)
      void save({ id: pair.fork.id, role: name }, "deleted", () => deleteJob(pair.fork, address));
  };
  const again = async () => show(await readPair(application));
  return { shown, keep, finish, again };
}
