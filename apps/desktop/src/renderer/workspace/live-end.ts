// A run's end in the live Workspace's feed, worded for the agent that ran the run and not one
// picked since, and for the person's Send it where it ended a job link's turn (Next 338).
import { type FeedEvent, type JobView, knownEnd } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

/** The run an end closes: whether it ran Pi and when it started, with the view's latest event. */
export interface EndingRun {
  readonly view: JobView;
  readonly ranPi: boolean;
  readonly started: string;
  readonly last: FeedEvent | undefined;
}

/**
 * Whether the person's Send it let a held form go between `from` and `to`, which ends a job
 * link's turn as their Stop does (Next 335). Send it notes it on the run that held the form.
 */
const sentBetween = (view: JobView, from: string, to: string) =>
  view.runs.some((run) =>
    run.events.some((event) => event.kind === "heldLetGo" && event.at >= from && event.at <= to),
  );

/**
 * What the end `event` of a run adds to the feed. A turn the posting watch stopped says nothing
 * of its own: the feed ends with the closing.
 */
export function endOf(event: Extract<FeedEvent, { kind: "ended" }>, run: EndingRun): FeedItem[] {
  const at = new Date(event.at);
  const reason = knownEnd(event.reason) ? event.reason : "laterBuild";
  if (reason === "postingClosed") return [];
  if (reason === "excludedCv" && event !== run.last) return [];
  if (run.ranPi && reason === "stopped") return [{ kind: "ended", at, reason: "piStopped" }];
  if (run.ranPi && reason === "picturesUnsupported")
    return [{ kind: "ended", at, reason: "piPictures" }];
  if (reason === "byPerson" && sentBetween(run.view, run.started, event.at))
    return [{ kind: "ended", at, reason: "sentForm" }];
  const said = event.said === undefined ? {} : { said: event.said };
  return [{ kind: "ended", at, reason, ...said }];
}
