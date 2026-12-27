// The helpers of an application as the feed and the record draw them, and where each stands in the
// feed: at the moment its agent asked it, as T3 Code's subagent row does (V2LifecycleRow.tsx).
import type { Helper } from "../../shared/helpers.ts";
import type { FeedEvent, JobRun, JobView } from "../../shared/job.ts";
import type { HelperRow } from "../preview/helper-row.ts";
import type { FeedItem, Listed } from "../preview/model.ts";
import { wordsOf } from "./live-agent.ts";

/** Whether a helper of `view` works, so the page's clock must run though no turn does. */
export const helperWorks = ({ helpers }: Pick<JobView, "helpers">): boolean =>
  helpers.some(({ state }) => state === "working");

/** For the application's row: that a helper works, or waits for the person's yes and since when. */
export function helperSigns(view: JobView): Pick<Listed, "waiting" | "askedAt" | "helped"> {
  const last = view.helpers.findLast(({ state }) => state === "asking");
  return {
    ...(helperWorks(view) ? { helped: true } : {}),
    ...(last === undefined ? {} : { waiting: "helper", askedAt: new Date(last.startedAt) }),
  };
}

/**
 * How long `helper` worked by `now`, or null where nothing tells: it never started, its end is not
 * known, or there is no clock.
 */
function secondsOf({ state, workedFrom, endedAt }: Helper, now: Date | null): number | null {
  if (state === "appClosed" || state === "unknown" || workedFrom === null) return null;
  const ended = endedAt === null ? now : new Date(endedAt);
  if (ended === null) return null;
  return Math.max(0, Math.round((ended.getTime() - new Date(workedFrom).getTime()) / 1000));
}

/** `helper` as a row draws it. Its words are plain text, so space around them says nothing. */
export function helperRow(helper: Helper, now: Date | null): HelperRow {
  const task = helper.task?.trim() ?? "";
  const result = helper.result?.trim() ?? "";
  return {
    id: helper.id,
    state: helper.state,
    seconds: secondsOf(helper, now),
    ...(helper.asker === "person" ? { forPerson: true } : {}),
    ...(helper.agent === null ? {} : { agent: wordsOf(helper.agent) }),
    ...(task === "" ? {} : { task }),
    ...(helper.sends === undefined ? {} : { sends: helper.sends }),
    ...(helper.why === null ? {} : { why: helper.why }),
    ...(result === "" ? {} : { result }),
  };
}

/** `helper` in the feed, at its start. */
export const helperNote = (helper: Helper, now: Date | null): FeedItem => ({
  kind: "helper",
  at: new Date(helper.startedAt),
  ...helperRow(helper, now),
});

/** When an entry `withHelpers` gives took its place. */
export const placedAt = (entry: FeedEvent | Helper): string =>
  "startedAt" in entry ? entry.startedAt : entry.at;

/** The events of `run`, with each helper it asked before the first event that came after its start. */
export function withHelpers({ helpers }: JobView, run: JobRun): (FeedEvent | Helper)[] {
  const asked = helpers.filter((helper) => helper.run === run.id);
  const placeOf = ({ startedAt }: Helper) => run.events.findIndex(({ at }) => at > startedAt);
  return [
    ...run.events.flatMap((event, index) => [
      ...asked.filter((helper) => placeOf(helper) === index),
      event,
    ]),
    ...asked.filter((helper) => placeOf(helper) === -1),
  ];
}
