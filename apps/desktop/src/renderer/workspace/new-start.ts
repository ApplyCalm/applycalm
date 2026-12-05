// Starts a job from a link sent on a new application, ignoring an answer that arrives after the
// person left the page or sent a newer link (Next 45).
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
  readonly now?: () => Date;
}

export interface LinkStarter {
  readonly send: (sent: string) => Promise<void>;
  /** Stops any answer still in flight from opening a Workspace or updating the page. */
  readonly leave: () => void;
}

/** Sends one link at a time, keeping only the latest answer while the page stays open. */
export function linkStarter(options: LinkStarterOptions): LinkStarter {
  let left = false;
  let latest = 0;
  const now = options.now ?? (() => new Date());
  return {
    send: async (sent) => {
      const mine = ++latest;
      const result = await options.start(sent);
      if (left || mine !== latest) return;
      if (result.kind === "started") options.open(result.application);
      if (result.kind === "restricted")
        options.refuse({ link: sent, site: result.site, at: now() });
    },
    leave: () => {
      left = true;
    },
  };
}
