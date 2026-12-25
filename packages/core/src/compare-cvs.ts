// Two versions of the tailored CV for one job, side by side: the one of a fork and the one of the
// application it came from (T3_FEATURES row 36). The person keeps one of them.
import { Effect } from "effect";
import { AT_WORK } from "./applications.ts";
import { familyOf, type Member } from "./fork-hold.ts";
import { type Tailored, tailoredOf } from "./fork-start.ts";
import { cvStep } from "./page-waits.ts";
import { closedBeforeApplying } from "./postings.ts";
import { runsOf } from "./runs.ts";

/** A fork's application, with the one it came from first. */
function pairIn(family: readonly Member[], id: number) {
  const own = family.find((member) => member.id === id);
  const fork =
    own === undefined || own.cameFrom !== null
      ? own
      : family.findLast(({ cameFrom }) => cameFrom === id);
  const first = family.find((member) => member.id === fork?.cameFrom);
  return first && fork ? ([first, fork] as const) : undefined;
}

/** The tailored CV of `member`, "due" until its first turn on it ends, or undefined with none. */
const versionOf = (member: Member) =>
  Effect.gen(function* () {
    if (member.sent !== null || !AT_WORK.includes(member.status)) return undefined;
    if (yield* closedBeforeApplying(member.id)) return undefined;
    const runs = yield* runsOf(member.id);
    const step = cvStep(runs);
    if (step === "tailoring") return "due" as const;
    const cv = step === "changes" || step === "approved" ? tailoredOf(runs) : undefined;
    if (cv === undefined) return undefined;
    const by = runs.findLast((run) => run.events.some(({ kind }) => kind === "tailor"));
    const agent = by?.events.findLast((event) => event.kind === "agentUsed");
    return { member, cv, agent: agent?.kind === "agentUsed" ? agent : null };
  });

/** One of the two versions, and the model that made it, or null for a copy no model made. */
export type CvVersion = Exclude<Effect.Success<ReturnType<typeof versionOf>>, "due" | undefined>;

const same = (one: Tailored, two: Tailored) =>
  one.cv === two.cv && JSON.stringify(one.patches) === JSON.stringify(two.patches);

/**
 * The two versions to compare from `application`, a fork or one that has a fork, the first one's
 * first, each "due" while its agent has not made it. Undefined with fewer than two, or two alike.
 */
export const twoVersions = (application: number) =>
  Effect.gen(function* () {
    const pair = pairIn(yield* familyOf(application), application);
    if (pair === undefined) return undefined;
    const [first, fork] = pair;
    const [one, two] = [yield* versionOf(first), yield* versionOf(fork)];
    if (one === undefined || two === undefined) return undefined;
    if (one !== "due" && two !== "due" && same(one.cv, two.cv)) return undefined;
    return { first: { id: first.id, made: one }, fork: { id: fork.id, made: two } };
  });
