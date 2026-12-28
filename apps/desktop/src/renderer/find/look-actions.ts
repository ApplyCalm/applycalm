// What the buttons of a search's pane do, and what went wrong with the last one.
import { use, useCallback, useState } from "react";
import type { Look, LookStarted, SetFilter } from "../../shared/find-jobs.ts";
import { FindHereContext } from "./find-here.ts";
import type { Chip, Offer } from "./found-list.ts";

/** `busy` is the search whose list is still being read, and `noWords` that nothing is looked for. */
type Trouble = "save" | "open" | "noWords" | { readonly busy: string };

/** Why a press that goes on with a look did not, or nothing once it did. */
export function stoppedBy(result: LookStarted): Trouble | undefined {
  if (result.kind === "busy") return { busy: result.search };
  return result.kind === "refused" && result.why === "noWords" ? "noWords" : undefined;
}

export interface LookActions {
  readonly trouble: Trouble | undefined;
  readonly dismiss: () => void;
  readonly stop: () => void;
  readonly stopping: boolean;
  /** Goes on with the look: compares what is not compared yet, or reads the page on show. */
  readonly again: () => void;
  readonly confirm: () => void;
  readonly takeOff: (chip: Chip) => void;
  readonly offer: (offer: Offer) => void;
  /** Adds something to look for, which compares every job again. */
  readonly addWish: (text: string) => void;
  /** Answers the question about the jobs with `label`. */
  readonly answer: (label: string, keep: SetFilter["keep"]) => void;
  readonly openPage: () => void;
  /** Opens a job on the first site it is on, or at another `place`. */
  readonly openJob: (job: string, place?: string | null) => void;
  /** Says no to a job, or takes that back. */
  readonly sayNo: (job: string, no: boolean) => void;
  readonly lookAgain: () => void;
}

export function useLookActions({ id: search, againOf }: Look, unjudged: number): LookActions {
  const here = use(FindHereContext);
  const [trouble, setTrouble] = useState<Trouble>();
  const [stopping, setStopping] = useState(false);
  const run = useCallback((kind: Trouble, act: () => Promise<Trouble | undefined>) => {
    setTrouble(undefined);
    act().then(setTrouble, (error: unknown) => {
      window.reportError(error);
      setTrouble(kind);
    });
  }, []);
  const save = (change: Promise<void>) => run("save", () => change.then(() => undefined));
  const goOn = (start: Promise<LookStarted>) => run("save", async () => stoppedBy(await start));
  const open = (job: string | null, place: string | null = null) =>
    run("open", async () =>
      (await window.applycalm.openLookJob({ search, job, place })) ? undefined : "open",
    );
  const lookAgain = () => here?.lookAgain(search);
  const filter = (label: string, keep: SetFilter["keep"]) =>
    save(window.applycalm.setLookFilter({ search, label, keep }));
  const wish = (text: string, on: boolean) =>
    save(window.applycalm.setLookWish({ search, text, on }));
  return {
    trouble,
    dismiss: () => setTrouble(undefined),
    stopping,
    stop: () => {
      setStopping(true);
      save(window.applycalm.stopLook(search).finally(() => setStopping(false)));
    },
    again: () => {
      if (unjudged > 0) goOn(window.applycalm.judgeLook(search));
      else if (againOf !== null) lookAgain();
      else here?.press();
    },
    confirm: () => goOn(window.applycalm.confirmLook(search)),
    takeOff: (chip) => ("wish" in chip ? wish(chip.wish, false) : filter(chip.label, "show")),
    offer: (offer) => ("wish" in offer ? wish(offer.wish, true) : filter(offer.label, offer.keep)),
    addWish: (text) => goOn(window.applycalm.addLookWish({ search, text })),
    answer: filter,
    openPage: () => open(null),
    openJob: open,
    sayNo: (job, no) => save(window.applycalm.sayNo({ search, job, no })),
    lookAgain,
  };
}
