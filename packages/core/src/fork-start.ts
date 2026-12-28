// What a fork starts with in its feed: the answers the person gave and the CV as it stood, each to be
// decided anew. A yes to a site covers one application alone (ARCHITECTURE §5), so a fork asks again.
import { fillsForm } from "./applications.ts";
import { siteWords } from "./fork-hold.ts";
import { sinceCard } from "./page-waits.ts";
import type { KeptPatch, NewRunEvent, RunEvent } from "./run-events.ts";
import type { StoredRun } from "./runs.ts";

type Question = Extract<RunEvent, { kind: "question" }>;

/** The route an application goes by, as far as a fork's site card needs it. */
export interface Way {
  readonly route: string | null;
  readonly address: string | null;
  /** The hosts whose yes stands now for the one it is made of. */
  readonly confirmed: readonly string[];
}

/** The questions the person answered, numbered from 1, each with its answer, and the new numbers. */
function answered(events: readonly RunEvent[]) {
  const numbers = new Map<number, number>();
  const answers = new Map(
    events.flatMap((event) => (event.kind === "answer" ? [[event.number, event] as const] : [])),
  );
  const copies = events.flatMap((event): NewRunEvent[] => {
    const answer = event.kind === "question" ? answers.get(event.number) : undefined;
    if (event.kind !== "question" || answer === undefined) return [];
    const number = numbers.size + 1;
    numbers.set(event.number, number);
    // No tab of the fork was ever the person's.
    const { needsHandBack: _, ...asked }: Question = event;
    return [
      { ...asked, number },
      { ...answer, number },
    ];
  });
  return { copies, numbers };
}

/** A tailored CV: the CV it began from, and the changes that stand. */
export interface Tailored {
  readonly cv: number;
  readonly patches: readonly KeptPatch[];
}

/** The tailored CV of `runs`: with the changes the person kept once they approved, or with each. */
export function tailoredOf(runs: readonly StoredRun[]): Tailored | undefined {
  const events = sinceCard(runs);
  const tailor = events.findLast((event) => event.kind === "tailor");
  if (tailor?.kind !== "tailor") return undefined;
  const last = events.at(-1) === tailor ? undefined : events.slice(events.lastIndexOf(tailor));
  const approval = last?.find((event) => event.kind === "tailorApproved");
  const { cv, patches } = tailor;
  if (approval?.kind !== "tailorApproved") return { cv, patches };
  return { cv, patches: patches.filter((_, index) => approval.kept.includes(index)) };
}

/** The CV card and the changes as `runs` leave them, for the person to go through again. */
function cards(runs: readonly StoredRun[], at: string): NewRunEvent[] {
  const events = runs.flatMap((run) => run.events);
  const fit = events.findLast((event) => event.kind === "fit");
  if (fit?.kind !== "fit") return [];
  const [card] = sinceCard(runs);
  const tailored = tailoredOf(runs);
  const chosen = card?.kind === "cvChoice" ? card.cv : fit.cv;
  // With no changes yet the card waits, as a CV chosen for a fork would start a turn.
  const proposal: NewRunEvent = { kind: "fit", cv: chosen, reasons: fit.reasons, at };
  if (tailored === undefined) return [proposal];
  return [
    proposal,
    { kind: "cvChoice", cv: tailored.cv, at },
    { kind: "tailor", cv: tailored.cv, patches: tailored.patches, at },
  ];
}

/**
 * The site card of a form on `way`, or none for a way with no form the agent fills. A government
 * portal stays one, and one the person fills by hand stays with them (portal.ts), as a job board's
 * card in its place would offer to fill it. Once they said that it is none, it is like any site.
 */
export function siteCard(
  runs: readonly StoredRun[],
  { route, address, confirmed }: Way,
  at: string,
): NewRunEvent[] {
  const words = siteWords(runs.flatMap((run) => run.events));
  const last = words.findLast((event) => event.kind === "site");
  const answer = words.at(-1);
  if (
    last?.kind === "site" &&
    last.portal &&
    !(answer?.kind === "siteAnswer" && answer.confirmed)
  ) {
    const { needsHandBack: _, ...card } = last;
    return answer?.kind === "siteAnswer"
      ? [
          { ...card, at },
          { ...answer, at },
        ]
      : [{ ...card, at }];
  }
  if (!fillsForm(route) || address === null) return [];
  const board = route === "board_form" ? { board: true as const } : {};
  const domain = new URL(address).hostname;
  const facts = knownOf(words, domain, confirmed);
  return [{ kind: "site", address, domain, ...board, ...facts, at }];
}

/** What the last card about `domain` in `words` and its answer say of the site, for a new card. */
function knownOf(words: readonly RunEvent[], domain: string, confirmed: readonly string[]) {
  const place = words.findLastIndex((event) => event.kind === "site" && event.domain === domain);
  const before = words[place];
  if (before?.kind !== "site") return {};
  const answer = words[place + 1];
  const said = answer?.kind === "siteAnswer" ? answer.confirmed : undefined;
  const { linked, again, takenBack } = before;
  const gone = again || takenBack || (said === true && !confirmed.includes(domain));
  return {
    // A card the person said no to leads nowhere (asked-link.ts).
    ...(linked === undefined || said === false ? {} : { linked }),
    ...(gone ? { takenBack: true as const } : {}),
  };
}

/** Whether an agent found the job, also before the one with `events` was made a fork. */
const foundIn = (events: readonly RunEvent[]): boolean =>
  events.some(
    (event) =>
      (event.kind === "step" && event.step === "foundJob") ||
      (event.kind === "forked" && event.found === true),
  );

/** A fork's way, and whether an agent suggested the job. */
interface Origin extends Way {
  readonly suggested: boolean;
}

/** The feed a fork of the application with `runs` starts with at `at`, and its questions' numbers. */
export function forkFeed(runs: readonly StoredRun[], way: Origin, at: string) {
  const before = runs.flatMap((run) => run.events);
  const { copies, numbers } = answered(before);
  const found = way.suggested || foundIn(before) ? { found: true as const } : {};
  const events: NewRunEvent[] = [
    { kind: "forked", ...found, at },
    ...copies,
    ...siteCard(runs, way, at),
    ...cards(runs, at),
  ];
  return { events, numbers };
}
