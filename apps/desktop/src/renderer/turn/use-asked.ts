// The open questions of the applications that wait with one, read again as one of them changes.
import { useEffect, useState } from "react";
import type { AskedQuestion } from "../../shared/asked-questions.ts";
import { latestReads } from "../latest.ts";

export interface Asked {
  /** The applications it was read for. */
  readonly read: ReadonlySet<string>;
  readonly questions: readonly AskedQuestion[];
}

/** The questions of `applications`, or undefined until the first read. */
export function useAsked(applications: readonly string[]): Asked | undefined {
  const [asked, setAsked] = useState<Asked>();
  const ids = applications.join(" ");
  useEffect(() => {
    const own = ids.split(" ").filter((id) => id !== "");
    const read = new Set(own);
    const reads = latestReads<Asked>(setAsked);
    const again = () =>
      void reads.read(() =>
        window.applycalm.getAskedQuestions(own).then(
          (questions) => ({ read, questions }),
          (error: unknown) => {
            window.reportError(error);
            // Each application still has its own card, which reads itself and says when it can't.
            return { read, questions: [] };
          },
        ),
      );
    again();
    const stop = window.applycalm.onJobChanged((changed) => {
      if (read.has(changed)) again();
    });
    return () => {
      reads.stop();
      stop();
    };
  }, [ids]);
  return asked;
}
