// A fork in the live Workspace (docs/T3_FEATURES.md §2): where its feed begins, what its CV card
// offers, and whether it waits for the person to say that it may go on beside the others.
import type { Family } from "../../shared/forks.ts";
import type { FeedEvent, JobRun, JobView } from "../../shared/job.ts";
import { atWork } from "../applications/live-record.ts";
import type {
  BringBack,
  ComparedCv,
  CopyMadeItem,
  ForkCv,
  ForkedItem,
  Relative,
} from "./fork-item.ts";

/** Whether `run` is the one a fork starts with, which no agent ran, so the feed draws no line of it. */
export const isForkStart = (run: JobRun | undefined): boolean => run?.events[0]?.kind === "forked";

/** The application `id` of the family, by its name, or `untitled` until its job is read. */
export function relativeIn(
  { members }: Family,
  id: string | null | undefined,
  untitled: string,
): Relative | undefined {
  const found = members.find((member) => member.id === id);
  if (found === undefined) return undefined;
  const screen = atWork(found.status) ? "workspace" : "applications";
  return { name: found.name ?? untitled, href: `#${screen}/${found.id}` };
}

/** The application `id` of `forks` came from, while that one is kept. */
export const originOf = (forks: Family, id: string, untitled: string): Relative | undefined =>
  relativeIn(forks, forks.members.find((member) => member.id === id)?.cameFrom, untitled);

/** The line a fork's feed begins with. */
export function forkedLine(event: FeedEvent, view: JobView, untitled: string): ForkedItem {
  const from = view.family && originOf(view.family, view.application.id, untitled);
  return { kind: "forked", at: new Date(event.at), ...(from === undefined ? {} : { from }) };
}

/** Whether the line of a suggestion the person said yes to names the copy `id` already. */
const namedByYes = (runs: readonly JobRun[], id: string): boolean =>
  runs.some(({ events }) =>
    events.some((event) => event.kind === "approvalAnswer" && String(event.added) === id),
  );

/** `feed` with a line for each fork of the application of `view`, at the time it was made. */
export function withCopies<Item extends { readonly at: Date }>(
  { family, application, runs }: JobView,
  feed: readonly Item[],
  untitled: string,
): (Item | CopyMadeItem)[] {
  const all: (Item | CopyMadeItem)[] = [...feed];
  for (const { id, cameFrom, addedAt } of family?.members ?? []) {
    const to = family && relativeIn(family, id, untitled);
    if (cameFrom !== application.id || to === undefined || namedByYes(runs, id)) continue;
    const at = new Date(addedAt);
    all.splice(all.findLastIndex((item) => item.at <= at) + 1, 0, { kind: "copyMade", at, to });
  }
  return all;
}

/** Where the CV can go back to, with why not now, if so. */
function bringBackIn(family: Family, untitled: string): BringBack | undefined {
  const { members, bringBack, notice } = family;
  const to = relativeIn(family, bringBack?.to, untitled);
  if (bringBack === undefined || to === undefined) return undefined;
  const { refused } = bringBack;
  if (refused === undefined) return { to };
  if (refused !== "sent") return { to, refused };
  const sure = members.find(({ id }) => id === bringBack.to)?.sent === "sent";
  const told = notice?.sent.some(({ id }) => id === bringBack.to) === true;
  return { to, refused: sure ? "sent" : "maybeSent", ...(told ? { told } : {}) };
}

/** The other version of the CV of application `id`, as its card names it and what came of the two. */
function comparedIn(family: Family, id: string, untitled: string): ComparedCv | undefined {
  const { compare, members } = family;
  const other = relativeIn(family, compare?.with, untitled);
  if (compare === undefined || other === undefined) return undefined;
  const { state, plain, kept } = compare;
  const own = members.find((member) => member.id === id);
  const copy =
    own?.cameFrom === compare.with ? own : members.find((member) => member.id === compare.with);
  return {
    state,
    other,
    ...(plain ? { plain } : {}),
    ...(kept === undefined ? {} : { kept: kept === id ? "here" : "other" }),
    ...(state !== "same" || copy === undefined
      ? {}
      : { copy: { id: copy.id, role: copy.name ?? untitled, company: copy.company ?? "" } }),
  };
}

/** What the CV card of `view` offers beside its approval, or nothing for one with no relatives. */
export function forkCvOf(
  { family, application }: JobView,
  untitled: string,
): { readonly fork?: ForkCv } {
  if (family === undefined) return {};
  const { chooseAnother, brought } = family;
  const bringBack = bringBackIn(family, untitled);
  const from = relativeIn(family, brought?.from, untitled);
  const compare = comparedIn(family, application.id, untitled);
  const fork: ForkCv = {
    ...(bringBack === undefined ? {} : { bringBack }),
    ...(chooseAnother ? { chooseAnother } : {}),
    ...(brought === undefined ? {} : { brought: from === undefined ? {} : { from } }),
    ...(compare === undefined ? {} : { compare }),
  };
  return Object.keys(fork).length === 0 ? {} : { fork };
}

/**
 * What a held form says while another of the family was sent and the person has not said to go on:
 * that it may have been, when none was for certain.
 */
export function otherSent({ family }: JobView): { otherSent?: true; maybeOther?: true } {
  const sent = family?.notice?.sent ?? [];
  if (sent.length === 0) return {};
  return sent.some(({ state }) => state === "sent")
    ? { otherSent: true }
    : { otherSent: true, maybeOther: true };
}
