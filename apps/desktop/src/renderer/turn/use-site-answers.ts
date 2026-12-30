// The person's answers on Your turn and what came of them. One about an address goes by the call of
// the site card, one for each application, and is read back, so the page says only what was kept.
import { useCallback, useRef, useState } from "react";
import type { JobView, SiteAnswer } from "../../shared/job.ts";
import type { WaitingJob } from "../frame/waiting-now.ts";
import type { AskedAt } from "./address-ticks.ts";
import { answerIn, type SiteOutcome } from "./asked-address.ts";
import type { FormCame } from "./use-shared-answers.ts";

/** What the application does after a yes: goes on, waits its turn, or has its form for the person. */
export type Follows = "goesOn" | "waits" | "form" | "nothing";

/** What came of one answer. "unread" was sent, and the application could not be read after it. */
type Came =
  | { readonly how: "yes"; readonly next: Follows }
  | { readonly how: Exclude<SiteOutcome, "yes"> | "failed" | "unread" };

/** One whose address has a yes now. */
export interface Confirmed {
  readonly row: WaitingJob;
  readonly next: Follows;
}

/** What came of the last press, by the applications. */
export interface Answered {
  readonly yes: readonly Confirmed[];
  readonly no: readonly WaitingJob[];
  readonly changed: readonly WaitingJob[];
  readonly already: readonly WaitingJob[];
  readonly failed: readonly WaitingJob[];
  readonly unread: readonly WaitingJob[];
  /** Those whose CV the person approved, and whose question or card they answered. */
  readonly approved: readonly WaitingJob[];
  readonly answered: readonly WaitingJob[];
  readonly leftBlank: readonly WaitingJob[];
  /** Those whose answer was not kept, as the agent or what it asked had gone. */
  readonly late: readonly WaitingJob[];
  /** What came of one answer for each form it went to. */
  readonly forms: readonly FormCame[];
}

const NOTHING: Answered = {
  yes: [],
  no: [],
  changed: [],
  already: [],
  failed: [],
  unread: [],
  approved: [],
  answered: [],
  leftBlank: [],
  late: [],
  forms: [],
};

/** What follows the yes `view` keeps. A yes to a site asked about again starts no turn by itself. */
function followsYes(view: JobView, { domain, asked }: SiteAnswer): Follows {
  if (view.waitsInLine) return "waits";
  if (view.goingOn || view.working) return "goesOn";
  const again = view.runs
    .flatMap(({ events }) => events)
    .some(
      (event) =>
        event.kind === "site" && event.at === asked && event.domain === domain && event.again,
    );
  return again ? "form" : "nothing";
}

/** What follows now, as the application can have come into the `line` since it was read. */
export const followsNow = <T extends string>(
  next: T,
  application: string,
  line: { readonly entries: readonly { readonly application: string }[] } | undefined,
): T | "waits" =>
  next === "goesOn" && line?.entries.some((entry) => entry.application === application)
    ? "waits"
    : next;

interface Calls {
  readonly answerSite: (answer: SiteAnswer) => Promise<void>;
  readonly getJob: (application: string) => Promise<JobView>;
}

/** Sends `answer` and reads what the application kept of it. The causes go to the developer console. */
export async function answered(calls: Calls, answer: SiteAnswer): Promise<Came> {
  try {
    // The main process checks it once more against the card that waits by then.
    await calls.answerSite(answer);
  } catch (error) {
    console.error(error);
    return { how: "failed" };
  }
  try {
    const view = await calls.getJob(answer.application);
    const { domain, asked: at, confirmed } = answer;
    const how = answerIn(view, { domain, at, confirmed });
    return how === "yes" ? { how, next: followsYes(view, answer) } : { how };
  } catch (error) {
    console.error(error);
    return { how: "unread" };
  }
}

interface Sent {
  readonly row: WaitingJob;
  readonly answer: SiteAnswer;
  /** The answer is one of a job board, a portal or a frame, where a no turns down no employer. */
  readonly card: boolean;
}

/** What the page says of `came`, the answers of one press. */
export function saidOf(
  came: readonly (Pick<Sent, "row" | "card"> & { readonly came: Came })[],
): Answered {
  const own = came.filter(({ card }) => !card);
  const rowsOf = (from: typeof came, ...hows: Came["how"][]) =>
    from.filter((one) => hows.includes(one.came.how)).map(({ row }) => row);
  return {
    ...NOTHING,
    yes: own.flatMap((one) =>
      one.came.how === "yes" ? [{ row: one.row, next: one.came.next }] : [],
    ),
    no: rowsOf(own, "no"),
    changed: rowsOf(came, "changed"),
    already: rowsOf(came, "already"),
    failed: rowsOf(came, "none", "failed"),
    unread: rowsOf(came, "unread"),
    answered: rowsOf(
      came.filter(({ card }) => card),
      "yes",
      "no",
    ),
  };
}

export interface SiteAnswers {
  /** An answer is on its way. */
  readonly sending: boolean;
  readonly said: Answered | undefined;
  /** The addresses the application kept an answer to. */
  readonly kept: AskedAt;
  readonly answer: (rows: readonly WaitingJob[], confirmed: boolean) => void;
  /** The answer on the own card of `row`, about the site the card shows. */
  readonly onCard: (row: WaitingJob, answer: Omit<SiteAnswer, "application">) => void;
  /** Says that the person's approval or answer for `row` was kept, or came too late. */
  readonly note: (row: WaitingJob, what: "approved" | "answered" | "leftBlank" | "late") => void;
  /** Says what came of one answer for several forms. */
  readonly tell: (forms: readonly FormCame[]) => void;
  readonly dismiss: () => void;
}

const sentOf =
  (confirmed: boolean) =>
  (row: WaitingJob): readonly Sent[] => {
    const { id: application, asked } = row;
    if (asked === undefined) return [];
    const { domain, at } = asked;
    return [{ row, answer: { application, domain, asked: at, confirmed }, card: false }];
  };

/** Sends the answers, and tells `ended` which applications have one, so that their ticks go. */
export function useSiteAnswers(ended: (rows: readonly WaitingJob[]) => void): SiteAnswers {
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<Answered>();
  const [kept, setKept] = useState<AskedAt>(new Map());
  const send = useCallback(
    async (answers: readonly Sent[]) => {
      if (busy.current || answers.length === 0) return;
      busy.current = true;
      setSending(true);
      setSaid(undefined);
      const came: (Sent & { readonly came: Came })[] = [];
      // One after another, so the applications join the line in the order of the list.
      for (const one of answers)
        came.push({ ...one, came: await answered(window.applycalm, one.answer) });
      const over = came.filter(({ came: { how } }) => how === "yes" || how === "no");
      const gone = came.filter(({ came: { how } }) => how === "already" || how === "unread");
      ended([...over, ...gone].map(({ row }) => row));
      setKept(
        (now) =>
          new Map([...now, ...over.map(({ row, answer }) => [row.id, answer.asked] as const)]),
      );
      setSaid(saidOf(came));
      setSending(false);
      busy.current = false;
    },
    [ended],
  );
  const note: SiteAnswers["note"] = useCallback(
    (row, what) => setSaid({ ...NOTHING, [what]: [row] }),
    [],
  );
  const tell: SiteAnswers["tell"] = useCallback((forms) => setSaid({ ...NOTHING, forms }), []);
  const onCard: SiteAnswers["onCard"] = useCallback(
    (row, answer) =>
      void send([
        { row, answer: { application: row.id, ...answer }, card: row.asked?.kind !== "site" },
      ]),
    [send],
  );
  return {
    sending,
    said,
    kept,
    answer: (rows, confirmed) => void send(rows.flatMap(sentOf(confirmed))),
    onCard,
    note,
    tell,
    dismiss: () => setSaid(undefined),
  };
}
