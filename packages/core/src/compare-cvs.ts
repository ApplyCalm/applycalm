// Two versions of the tailored CV for one job, side by side: the one of a fork and the one of the
// application it came from (T3_FEATURES row 36). The person keeps one of them (keep-version.ts).
import { Effect } from "effect";
import { AT_WORK } from "./applications.ts";
import { familyOf, type Member } from "./fork-hold.ts";
import { type Tailored, tailoredOf } from "./fork-start.ts";
import { cvStep, sinceCard } from "./page-waits.ts";
import { closedBeforeApplying } from "./postings.ts";
import { runsOf, type StoredRun } from "./runs.ts";

/** What the CV that stands in `runs` says of the press that gave it to two models, if one did. */
export function pressOf(runs: readonly StoredRun[]) {
  const [card] = sinceCard(runs);
  return card?.kind === "cvChoice" ? card.two : undefined;
}

/** The other one of the press that gave the CV of `own` to two models, while each names the other. */
const pressedWith = (family: readonly Member[], own: Member) =>
  Effect.gen(function* () {
    const named = pressOf(yield* runsOf(own.id))?.with;
    const other = family.find(({ id }) => id === named);
    if (other === undefined) return undefined;
    return pressOf(yield* runsOf(other.id))?.with === own.id ? other : undefined;
  });

/**
 * The two applications to compare from `id`, the one the other came from first: the two of one
 * press, or else a fork and its first one. `pressed` says which it is.
 */
const pairOf = (family: readonly Member[], id: number) =>
  Effect.gen(function* () {
    const own = family.find((member) => member.id === id);
    if (own === undefined) return undefined;
    const by = yield* pressedWith(family, own);
    const other = by ?? family.findLast(({ cameFrom }) => cameFrom === id);
    const fork = own.cameFrom === null ? other : own;
    const first = family.find((member) => member.id === fork?.cameFrom);
    return first && fork ? { first, fork, pressed: by !== undefined } : undefined;
  });

/** The last changes in `runs` until `until`, but for the `seen` ones, with the run that holds them. */
const changesIn = (runs: readonly StoredRun[], until: string | undefined, seen: Set<string>) =>
  runs
    .flatMap((run) =>
      run.events.flatMap((event, place) => {
        const key = `${String(run.id)} ${String(place)}`;
        if (event.kind !== "tailor" || seen.has(key)) return [];
        return until === undefined || event.at <= until ? [{ run, event, key }] : [];
      }),
    )
    .at(-1);

/**
 * The agent that wrote the changes that stand in `application`, also when they came from another of
 * its `family`, or null once that can't be known.
 */
const writerOf = (family: readonly Member[], application: number) =>
  Effect.gen(function* () {
    // Two that took from each other on one clock tick would go round for ever.
    const seen = new Set<string>();
    let holder: number | null | undefined = application;
    let until: string | undefined;
    while (typeof holder === "number") {
      const id: number = holder;
      const found = changesIn(yield* runsOf(id), until, seen);
      if (found === undefined) return null;
      const { run, event, key } = found;
      seen.add(key);
      const copied = run.events[0]?.kind === "forked";
      if (event.brought === undefined && !copied)
        return run.events.findLast((each) => each.kind === "agentUsed") ?? null;
      until = event.at;
      holder = event.brought?.fork ?? family.find((member) => member.id === id)?.cameFrom;
    }
    return null;
  });

/** The person's approval of the CV that stands in `runs`, if they gave it. */
const approvalOf = (runs: readonly StoredRun[]) =>
  cvStep(runs) === "approved"
    ? sinceCard(runs).findLast((event) => event.kind === "tailorApproved")
    : undefined;

/** The tailored CV of `member`, "due" until its first turn on it ends, or undefined with none. */
const versionOf = (family: readonly Member[], member: Member) =>
  Effect.gen(function* () {
    if (member.sent !== null || !AT_WORK.includes(member.status)) return undefined;
    if (yield* closedBeforeApplying(member.id)) return undefined;
    const runs = yield* runsOf(member.id);
    const step = cvStep(runs);
    if (step === "tailoring") return "due" as const;
    const cv = step === "changes" || step === "approved" ? tailoredOf(runs) : undefined;
    if (cv === undefined) return undefined;
    return { member, cv, agent: yield* writerOf(family, member.id), approval: approvalOf(runs) };
  });

/**
 * One of the two versions, the agent that wrote it, or null when that can't be known, and the
 * person's approval of it, if they gave it.
 */
export type CvVersion = Exclude<Effect.Success<ReturnType<typeof versionOf>>, "due" | undefined>;

const same = (one: Tailored, two: Tailored) =>
  one.cv === two.cv && JSON.stringify(one.patches) === JSON.stringify(two.patches);

interface Beside {
  readonly pressed: boolean;
  readonly kept: number | undefined;
}

/**
 * Whether both say the same. Of a press nobody chose from yet, only two that wait can: an approved
 * one stands as it was printed, without what its person left out or changed in the profile since.
 */
function alikeAre(one: CvVersion | "due", two: CvVersion | "due", { pressed, kept }: Beside) {
  if (one === "due" || two === "due" || !same(one.cv, two.cv)) return false;
  const waiting = one.approval === undefined && two.approval === undefined;
  return waiting || !pressed || kept !== undefined;
}

const bothOf = (application: number) =>
  Effect.gen(function* () {
    const family = yield* familyOf(application);
    const pair = yield* pairOf(family, application);
    if (pair === undefined) return undefined;
    const [one, two] = [yield* versionOf(family, pair.first), yield* versionOf(family, pair.fork)];
    if (one === undefined || two === undefined) return undefined;
    const kept = pair.pressed ? pressOf(yield* runsOf(pair.first.id))?.kept : undefined;
    const alike = alikeAre(one, two, { pressed: pair.pressed, kept });
    return { ...pair, one, two, kept, alike };
  });

/**
 * The two versions to compare from `application`, a fork or one that has a fork, the first one's
 * first, each "due" while its agent has not made it. Undefined with fewer than two, or two alike.
 * `pressed` says that the two are those of one press.
 */
export const twoVersions = (application: number) =>
  Effect.map(bothOf(application), (both) =>
    both === undefined || both.alike
      ? undefined
      : {
          first: { id: both.first.id, made: both.one },
          fork: { id: both.fork.id, made: both.two },
          pressed: both.pressed,
        },
  );

/** What stands beside the CV of an application. */
export interface Comparison {
  /** The application that holds the other version. */
  readonly with: number;
  /** Whether that one is made, and says the same as this one. */
  readonly state: "due" | "made" | "alike";
  /** One press gave the CV to two models, so neither is just a copy the person made. */
  readonly pressed: boolean;
  /** The application whose version the person kept, once they kept one of a press. */
  readonly kept?: number;
}

/**
 * What stands beside the CV of `application` once that is made: the other version of the press, or
 * the one of a plain copy where that says something else.
 */
export const comparison = (application: number) =>
  Effect.gen(function* () {
    const both = yield* bothOf(application);
    if (both === undefined || (both.alike && !both.pressed)) return undefined;
    const { first, fork, one, two, pressed, kept, alike } = both;
    const [own, other, beside] = first.id === application ? [one, two, fork] : [two, one, first];
    if (own === "due") return undefined;
    const found: Comparison = {
      with: beside.id,
      state: other === "due" ? "due" : alike ? "alike" : "made",
      pressed,
      ...(kept === undefined ? {} : { kept }),
    };
    return found;
  });
