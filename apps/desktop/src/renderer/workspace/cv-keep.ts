// The changes the person keeps on the tailored CV's card that waits, and the card's Approve CV. A
// drawing has none, so its switches keep their own state. They are kept per application in the
// page (kept.ts), so the person finds them as they left them.
import { createContext, useContext, useMemo } from "react";
import { keptStore, useKept } from "./kept.ts";

export interface CvKeep {
  /** Whether the person keeps the change at `index`, as they do until they drop it. */
  readonly kept: (index: number) => boolean;
  readonly keep: (index: number, kept: boolean) => void;
  /** Saves the CV with the changes kept. */
  readonly approve: () => void;
  /** Approval still waits for the save or the refreshed card. */
  readonly saving: boolean;
  readonly reload: (() => void) | undefined;
  /** The last Approve CV saved no PDF. */
  readonly failure: "changed" | "save" | null;
}

export const CvKeepContext = createContext<CvKeep | undefined>(undefined);

export const useCvKeep = () => useContext(CvKeepContext);

interface Review {
  readonly offered: readonly number[];
  readonly revision: string | undefined;
}

interface Keeping {
  readonly dropped: ReadonlySet<number>;
  readonly saving: boolean;
  readonly failure: "save" | Review | null;
}

const FRESH: Keeping = { dropped: new Set(), saving: false, failure: null };

const keeps = keptStore(
  FRESH,
  (keeping) => keeping.dropped.size === 0 && !keeping.saving && !keeping.failure,
);

/** What the card of application `id` keeps from the current review. */
export function useCvKeepOf(id: string, review: Review, reload: (() => void) | undefined): CvKeep {
  const [current, change] = useKept(keeps, id);
  return useMemo<CvKeep>(() => {
    const { offered, revision } = review;
    const ended = (failure: Keeping["failure"]) =>
      change((now) => ({ ...now, saving: false, failure }));
    const approve = async () => {
      change((now) => ({ ...now, saving: true, failure: null }));
      const kept = offered.filter((index) => !current.dropped.has(index));
      if (!revision) return ended(review);
      try {
        const saved = await window.applycalm.approveCv({ application: id, kept, revision });
        ended(saved ? null : review);
      } catch {
        ended("save");
      }
    };
    return {
      kept: (index) => !current.dropped.has(index),
      keep: (index, kept) =>
        change((now) => {
          const dropped = new Set(now.dropped);
          if (kept) dropped.delete(index);
          else dropped.add(index);
          return { ...now, dropped };
        }),
      approve: () => {
        void approve();
      },
      // Only the rejected card must wait. A fresh read may show the same wording after an undo.
      saving: current.saving || current.failure === review,
      reload: current.failure === review ? reload : undefined,
      failure: current.failure && current.failure !== "save" ? "changed" : current.failure,
    };
  }, [current, change, id, review, reload]);
}
