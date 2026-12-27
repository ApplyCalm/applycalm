// The person's answers about the addresses on Your turn. Each goes by the call of the site card, one
// for each application, and is read back, so the page says only what the application kept.
import { useCallback, useRef, useState } from "react";
import type { WaitingJob } from "../frame/waiting-now.ts";
import type { AskedAt } from "./address-ticks.ts";
import { answerIn, type SiteOutcome } from "./asked-address.ts";

/** What came of the last press, by the applications' ids. */
export interface Answered {
  readonly yes: readonly WaitingJob[];
  readonly no: readonly WaitingJob[];
  readonly changed: readonly WaitingJob[];
  readonly already: readonly WaitingJob[];
  readonly failed: readonly WaitingJob[];
}

type Came = SiteOutcome | "failed";

async function answered(row: WaitingJob, confirmed: boolean): Promise<Came> {
  const { id: application, asked } = row;
  if (asked === undefined) return "failed";
  const { domain, at } = asked;
  try {
    // The main process checks it once more against the card that waits by then.
    await window.applycalm.answerSite({ application, domain, asked: at, confirmed });
    return answerIn(await window.applycalm.getJob(application), { domain, at, confirmed });
  } catch (error) {
    // The page says that it failed and keeps the row. The cause goes to the developer console.
    console.error(error);
    return "failed";
  }
}

export interface SiteAnswers {
  /** The answer that is on its way, or undefined. */
  readonly sending: boolean;
  readonly said: Answered | undefined;
  /** The addresses the application kept an answer to. */
  readonly kept: AskedAt;
  readonly answer: (rows: readonly WaitingJob[], confirmed: boolean) => void;
  readonly dismiss: () => void;
}

export function useSiteAnswers(): SiteAnswers {
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<Answered>();
  const [kept, setKept] = useState<AskedAt>(new Map());
  const send = useCallback(async (rows: readonly WaitingJob[], confirmed: boolean) => {
    if (busy.current || rows.length === 0) return;
    busy.current = true;
    setSending(true);
    setSaid(undefined);
    const came: { readonly row: WaitingJob; readonly how: Came }[] = [];
    // One after another, so the applications join the line in the order of the list.
    for (const row of rows) came.push({ row, how: await answered(row, confirmed) });
    const ended = (how: Came) => came.filter((one) => one.how === how).map(({ row }) => row);
    const [yes, no] = [ended("yes"), ended("no")];
    setKept((now) => new Map([...now, ...[...yes, ...no].map(entryOf)]));
    setSaid({
      yes,
      no,
      changed: ended("changed"),
      already: ended("already"),
      failed: [...ended("none"), ...ended("failed")],
    });
    setSending(false);
    busy.current = false;
  }, []);
  return {
    sending,
    said,
    kept,
    answer: (rows, confirmed) => void send(rows, confirmed),
    dismiss: () => setSaid(undefined),
  };
}

const entryOf = ({ id, asked }: WaitingJob): readonly [string, string] => [id, asked?.at ?? ""];
