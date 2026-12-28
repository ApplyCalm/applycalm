// The open questions of the applications that wait with one, read again as one of them changes.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { latestReads } from "../latest.ts";

export interface Asked {
  /** The applications it was read for. */
  readonly read: ReadonlySet<string>;
  readonly questions: readonly AskedQuestion[];
  /** The last read failed, so the questions are those of the one before it. */
  readonly failed: boolean;
}

/** What one read gave, or no questions where it failed. */
interface OneRead {
  readonly read: ReadonlySet<string>;
  readonly questions: readonly AskedQuestion[] | undefined;
}

/** What is known after `next`. One that failed takes no question away, nor what was written to it. */
export const askedAfter = (before: Asked | undefined, { read, questions }: OneRead): Asked => ({
  read,
  questions: questions ?? before?.questions ?? [],
  failed: questions === undefined,
});

/** The questions of `applications`, undefined until the first read, and what reads them again. */
export function useAsked(applications: readonly string[]): {
  readonly asked: Asked | undefined;
  readonly again: () => Promise<void>;
} {
  const [asked, setAsked] = useState<Asked>();
  const latest = useRef<() => Promise<void>>(undefined);
  const ids = applications.join(" ");
  useEffect(() => {
    const own = ids.split(" ").filter((id) => id !== "");
    const read = new Set(own);
    const reads = latestReads<OneRead>((next) => setAsked((before) => askedAfter(before, next)));
    const again = () =>
      reads.read(() =>
        window.applycalm.getAskedQuestions(own).then(
          (questions) => ({ read, questions }),
          (error: unknown) => {
            window.reportError(error);
            return { read, questions: undefined };
          },
        ),
      );
    latest.current = again;
    void again();
    const stop = window.applycalm.onJobChanged((changed) => {
      if (read.has(changed)) void again();
    });
    return () => {
      reads.stop();
      stop();
    };
  }, [ids]);
  return { asked, again: useCallback(async () => latest.current?.(), []) };
}
