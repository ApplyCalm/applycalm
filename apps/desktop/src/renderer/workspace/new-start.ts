// Starts a job from a link sent on a new application, one at a time, ignoring an answer that
// arrives after the person left the page (Next 45).
import type { StartJobResult } from "../../shared/job.ts";

/** A link on a restricted site starts no run: the feed says so and asks for the job. */
export interface Refused {
  readonly link: string;
  readonly site: string;
  readonly at: Date;
}

export interface LinkStarterOptions {
  readonly start: (sent: string) => Promise<StartJobResult>;
  readonly open: (application: string) => void;
  readonly refuse: (refused: Refused) => void;
  /** Checks whether the location is still on the new-application screen before applying a reply. */
  readonly stillHere?: () => boolean;
  readonly now?: () => Date;
}

export interface LinkStarter {
  readonly send: (sent: string) => Promise<void>;
  /** Stops any answer still in flight from opening a Workspace or updating the page. */
  readonly leave: () => void;
}

/** Whether a hash route still points to the new-application screen. */
export function isNewWorkspaceHash(hash: string): boolean {
  const route = hash.startsWith("#") ? hash.slice(1) : hash;
  return route === "" || route === "workspace" || route === "workspace/new";
}

/** Sends one link at a time while the page stays open, ignoring duplicate or post-leave replies. */
export function linkStarter(options: LinkStarterOptions): LinkStarter {
  let left = false;
  let inFlight = false;
  const now = options.now ?? (() => new Date());
  return {
    send: async (sent) => {
      if (left || inFlight) return;
      inFlight = true;
      try {
        const result = await options.start(sent);
        if (left || options.stillHere?.() === false) return;
        if (result.kind === "started") options.open(result.application);
        if (result.kind === "restricted")
          options.refuse({ link: sent, site: result.site, at: now() });
      } finally {
        inFlight = false;
      }
    },
    leave: () => {
      left = true;
    },
  };
}
