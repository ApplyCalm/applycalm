// A run's end in the live Workspace's feed, worded for the agent that ran the run and not one
// picked since, for a Send it that stopped a job link's turn, and for the work still left
// (Next 338).
import { type FeedEvent, type JobView, knownEnd } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";

/** The run an end closes: whether it ran Pi, with the view's latest event. */
export interface EndingRun {
  readonly view: JobView;
  readonly ranPi: boolean;
  readonly last: FeedEvent | undefined;
  /** The application is at work and its posting open, so a fix or an answer still has a use. */
  readonly workOn: boolean;
}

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
  if (reason === "byPerson" && "sentForm" in event)
    return [{ kind: "ended", at, reason: "sentForm" }];
  if (reason === "excludedCv" && !run.workOn)
    return [{ kind: "ended", at, reason: "excludedCvLeftWork" }];
  // OpenCode stops its search again for as long as its TinyFish connection stays.
  if (reason === "tinyfishKey" && run.view.agent.openCode === true)
    return [{ kind: "ended", at, reason, retryOff: true }];
  const said = event.said === undefined ? {} : { said: event.said };
  return [{ kind: "ended", at, reason, ...said }];
}
