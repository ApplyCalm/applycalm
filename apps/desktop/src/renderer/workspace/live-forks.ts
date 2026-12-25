// A fork in the live Workspace (docs/T3_FEATURES.md §2): where its feed begins, what its CV card
// offers, and whether it waits for the person to say that it may go on beside the others.
import type { Family } from "../../shared/forks.ts";
import type { FeedEvent, JobRun, JobView } from "../../shared/job.ts";
import { atWork } from "../applications/live-record.ts";
import type { ForkCv, ForkedItem, Relative } from "./fork-item.ts";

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

/** What the CV card of `view` offers beside its approval, or nothing for one with no relatives. */
export function forkCvOf({ family }: JobView, untitled: string): { readonly fork?: ForkCv } {
  if (family === undefined) return {};
  const { bringBack, chooseAnother, brought } = family;
  const to = relativeIn(family, bringBack?.to, untitled);
  const from = relativeIn(family, brought?.from, untitled);
  const fork: ForkCv = {
    ...(to === undefined
      ? {}
      : { bringBack: { to, ...(bringBack?.refused ? { refused: bringBack.refused } : {}) } }),
    ...(chooseAnother ? { chooseAnother } : {}),
    ...(brought === undefined ? {} : { brought: from === undefined ? {} : { from } }),
  };
  return Object.keys(fork).length === 0 ? {} : { fork };
}

/** Whether another of the family was sent and the person has not said to go on. */
export const otherSent = ({ family }: JobView): boolean => (family?.notice?.sent.length ?? 0) > 0;
