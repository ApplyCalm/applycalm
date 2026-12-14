// The changes the person keeps on the tailored CV's card that waits, and their Approve CV, which the
// card and the header share. A drawing has none, so its switches keep their own state. They are
// kept per application in the page (kept.ts), so the person finds them as they left them.
import { createContext, useContext, useMemo } from "react";
import { keptStore, useKept } from "./kept.ts";

export interface CvKeep {
  /** Whether the person keeps the change at `index`, as they do until they drop it. */
  readonly kept: (index: number) => boolean;
  readonly keep: (index: number, kept: boolean) => void;
  /** Saves the CV with the changes kept. */
  readonly approve: () => void;
  /** Approve CV was pressed, and the PDF is being saved. */
  readonly saving: boolean;
  /** The last Approve CV saved no PDF. */
  readonly failed: boolean;
}

export const CvKeepContext = createContext<CvKeep | undefined>(undefined);

export const useCvKeep = () => useContext(CvKeepContext);

interface Keeping {
  readonly dropped: ReadonlySet<number>;
  readonly saving: boolean;
  readonly failed: boolean;
}

const FRESH: Keeping = { dropped: new Set(), saving: false, failed: false };

const keeps = keptStore(
  FRESH,
  (keeping) => keeping.dropped.size === 0 && !keeping.saving && !keeping.failed,
);

/** What the card of application `id` keeps, of the changes at the places `offered`. */
export function useCvKeepOf(id: string, offered: readonly number[]): CvKeep {
  const [current, change] = useKept(keeps, id);
  return useMemo(() => {
    const ended = (failed: boolean) => change((now) => ({ ...now, saving: false, failed }));
    const approve = async () => {
      change((now) => ({ ...now, saving: true, failed: false }));
      const kept = offered.filter((index) => !current.dropped.has(index));
      try {
        await window.applycalm.approveCv({ application: id, kept });
        ended(false);
      } catch {
        // The card says the PDF was not saved, and Approve CV tries again.
        ended(true);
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
      saving: current.saving,
      failed: current.failed,
    };
  }, [current, change, id, offered]);
}
