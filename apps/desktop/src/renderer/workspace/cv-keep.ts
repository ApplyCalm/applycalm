// The changes the person keeps on the tailored CV's card that waits, and their Approve CV, which the
// card and the header share. A drawing has none, so its switches keep their own state.
import { createContext, useContext, useMemo, useState } from "react";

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
  readonly application: string;
  readonly dropped: ReadonlySet<number>;
  readonly saving: boolean;
  readonly failed: boolean;
}

const fresh = (application: string): Keeping => ({
  application,
  dropped: new Set(),
  saving: false,
  failed: false,
});

/** What the card of application `id` keeps, of the changes at the places `offered`. */
export function useCvKeepOf(id: string, offered: readonly number[]): CvKeep {
  const [state, setState] = useState<Keeping>(() => fresh(id));
  const current = state.application === id ? state : fresh(id);
  return useMemo(() => {
    const ended = (failed: boolean) => setState((now) => ({ ...now, saving: false, failed }));
    const approve = async () => {
      setState({ ...current, saving: true, failed: false });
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
      keep: (index, kept) => {
        const dropped = new Set(current.dropped);
        if (kept) dropped.delete(index);
        else dropped.add(index);
        setState({ ...current, dropped });
      },
      approve: () => {
        void approve();
      },
      saving: current.saving,
      failed: current.failed,
    };
  }, [current, id, offered]);
}
