// A run's end in the live Workspace's feed, worded for the agent that ran the run and not one
// picked since, for a Send it that stopped a job link's turn, and for the work still left
// (Next 338).
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { type FeedEvent, type JobView, knownEnd } from "../../shared/job.ts";
import type { FeedItem } from "../preview/model.ts";
import type { RunEnd } from "../preview/run-end.ts";
import { limitEndOf } from "./limit-end.ts";

/** The ends of a run the app closed on, whose button goes on with it and tries nothing again. */
export const CONTINUES: readonly RunEnd[] = ["cutOff", "notStarted"];

/** The run an end closes: whether it ran Pi, with the view's latest event. */
export interface EndingRun {
  /** The run's id. */
  readonly run: number;
  readonly view: JobView;
  readonly ranPi: boolean;
  /** The provider with its own command line tool that ran it, if one did. */
  readonly ranCli: CliProvider | undefined;
  /** The account the person added that ran it, or null for the provider's own. */
  readonly ranAccount: string | null;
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
  const known = knownEnd(event.reason) ? event.reason : "laterBuild";
  // These name the provider, so a run that kept none has no words for them.
  const reason = !run.ranCli && known.startsWith("cli") ? "laterBuild" : known;
  if (reason === "postingClosed") return [];
  if (reason === "excludedCv" && event !== run.last) return [];
  // The app closed on it, whichever agent ran. Once a later run came, no press is left to ask for.
  if (reason === "stopped" && "cutOff" in event)
    return [{ kind: "ended", at, reason: event === run.last ? "cutOff" : "wentOn" }];
  const ran = run.ranCli === undefined ? {} : { cli: run.ranCli };
  if (run.ranCli && reason === "stopped")
    return [{ kind: "ended", at, reason: "cliStopped", ...ran }];
  // The words for a search with no results name Codex.
  if (run.ranCli && reason === "noResults") return [{ kind: "ended", at, reason: "noPage" }];
  if (run.ranPi && reason === "stopped") return [{ kind: "ended", at, reason: "piStopped" }];
  if (run.ranPi && reason === "picturesUnsupported")
    return [{ kind: "ended", at, reason: "piPictures" }];
  if (reason === "byPerson" && "sentForm" in event)
    return [{ kind: "ended", at, reason: "sentForm" }];
  if (reason === "byPerson" && "forced" in event) return [{ kind: "ended", at, reason: "forced" }];
  if (reason === "excludedCv" && !run.workOn)
    return [{ kind: "ended", at, reason: "excludedCvLeftWork" }];
  // OpenCode stops its search again for as long as its TinyFish connection stays.
  if (reason === "tinyfishKey" && run.view.agent.openCode === true)
    return [{ kind: "ended", at, reason, retryOff: true }];
  const account = run.ranAccount === null ? {} : { account: run.ranAccount };
  const latest = event === run.last && run.workOn;
  const resetsAt = "resetsAt" in event ? event.resetsAt : undefined;
  // With the time in the app's own words, the tool's words for it say nothing more.
  const toldAll = reason === "usageLimit" && resetsAt !== undefined;
  const said = event.said === undefined || toldAll ? {} : { said: event.said };
  const limit =
    reason === "usageLimit" ? { limit: limitEndOf(run.view, run.run, { resetsAt, latest }) } : {};
  return [{ kind: "ended", at, reason, ...said, ...ran, ...account, ...limit }];
}

/** The feed's last word when the next step never started before the app closed: Continue does. */
export function withLeftOver({ leftOver, working }: JobView, feed: FeedItem[]): FeedItem[] {
  const last = feed.at(-1);
  if (!leftOver || working || last === undefined) return feed;
  return [...feed, { kind: "ended", at: last.at, reason: "notStarted" }];
}
