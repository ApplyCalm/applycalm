// Starts a job from a link sent on a new application, one at a time, ignoring an answer that
// arrives after the person left the page (Next 45).
import type { StartJobResult } from "../../shared/job.ts";
import type { StartJob } from "../../shared/shown-agent.ts";
import { searchOfNew } from "../applications/search-route.ts";
import type { NotStarted } from "./use-composer-send.ts";

export interface LinkStarterOptions {
  readonly start: (sent: string, to: StartJob["to"]) => Promise<StartJobResult>;
  /** Told of each job that started, also once the person left the page. */
  readonly started?: () => void;
  readonly open: (application: string) => void;
  /** Checks whether the location is still on the new-application screen before applying a reply. */
  readonly stillHere?: () => boolean;
}

export interface LinkStarter {
  /**
   * Sends to the AI the page shows now. It answers when Settings names another, so none began, and
   * when some of several links did not start.
   */
  readonly send: (sent: string, to: StartJob["to"]) => Promise<NotStarted | undefined>;
  /** Stops any answer still in flight from opening a Workspace or updating the page. */
  readonly leave: () => void;
}

/** Whether a hash route still points to the new-application screen. */
export function isNewWorkspaceHash(hash: string): boolean {
  const route = hash.startsWith("#") ? hash.slice(1) : hash;
  return (
    route === "" ||
    route === "workspace" ||
    route === "workspace/new" ||
    searchOfNew(route) !== null
  );
}

/** Whether it still points to a new application in `search`, or in none when null. */
export const isNewIn = (hash: string, search: string | null): boolean =>
  isNewWorkspaceHash(hash) && searchOfNew(hash) === search;

/** Sends one link at a time while the page stays open, ignoring duplicate or post-leave replies. */
export function linkStarter(options: LinkStarterOptions): LinkStarter {
  let left = false;
  let inFlight = false;
  return {
    send: async (sent, to) => {
      if (left || inFlight) return undefined;
      inFlight = true;
      try {
        const result = await options.start(sent, to);
        if (result.kind === "agentChanged") return { reason: "agentChanged" };
        // The person stays with what is left of their links, whose agent stands too.
        if (result.kind === "someStarted")
          return { reason: "someStarted", count: result.count, rest: result.rest.join("\n") };
        if (result.kind === "started") options.started?.();
        if (left || options.stillHere?.() === false) return undefined;
        if (result.kind === "started") options.open(result.application);
        return undefined;
      } finally {
        inFlight = false;
      }
    },
    leave: () => {
      left = true;
    },
  };
}
