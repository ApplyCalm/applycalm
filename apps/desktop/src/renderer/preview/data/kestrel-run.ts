// Made-up: Kestrel Maps' application at the states of the run a job link starts that no approved
// picture showed, drawn for the owner on 2026-12-02: the run at work before it read the job, Codex
// not signed in, the person's Stop, the site the person turned down, a link on a restricted site,
// and the question about another provider before the first run.
import type { Application, FeedItem, StepRow } from "../model.ts";
import { CODEX_VERSION, OTHER_PROVIDER } from "./import.ts";
import { kestrel } from "./kestrel.ts";
import { at } from "./time.ts";

/** A state of the run, and whether the agent has read the job yet. */
export interface RunState {
  readonly application: Application;
  /** The job is not read, so the page names it "New application" and no company. */
  readonly unread: boolean;
}

const LINK = "https://kestrelmaps.com/careers/frontend-maps";
const sent: FeedItem = { kind: "person", at: at(11, 9), text: LINK };
const opened: StepRow = {
  at: at(11, 9),
  step: "openedJob",
  detail: "kestrelmaps.com/careers/frontend-maps",
};
const JOB_TAB = {
  name: "Frontend Engineer, Maps · Kestrel Maps",
  host: "kestrelmaps.com",
  path: "/careers/frontend-maps",
};

const { site: _site, route: _route, location: _location, waiting: _waiting, ...known } = kestrel;
/** Before the agent reads the job: no site, route or place, and nothing waits on the person. */
const unread: Application = {
  ...known,
  status: "inProgress",
  changed: at(11, 9),
  agentDriving: false,
  tabs: [JOB_TAB],
};

const { page: _page, ...pageless } = unread;
/** Before the agent opens any page. */
const blank: Application = { ...pageless, tabs: [] };

const ANSWERED: FeedItem = {
  kind: "site",
  at: at(11, 14),
  address: "apply.workable.com/kestrel-maps/j/frontend-maps",
  answer: "no",
};
/** After Not this site: no site, and no route, which the person's no withdrew. */
const { site: _asked, waiting: _asking, route: _withdrawn, ...read } = kestrel;

/** A link on LinkedIn, which starts no run, so the page stays on the new application. */
export const KESTREL_REFUSED = {
  link: "https://www.linkedin.com/jobs/view/4012345678",
  site: "linkedin.com",
  at: at(11, 9),
};

const KESTREL_RUN: Readonly<Record<string, RunState>> = {
  reading: {
    unread: true,
    application: {
      ...unread,
      agentDriving: true,
      agentReads: true,
      feed: [sent, { kind: "run", at: at(11, 9), seconds: 6, steps: [opened], live: true }],
    },
  },
  failed: {
    unread: true,
    application: {
      ...blank,
      feed: [sent, { kind: "ended", at: at(11, 9), reason: "signedOut", version: CODEX_VERSION }],
    },
  },
  stopped: {
    unread: true,
    application: {
      ...unread,
      feed: [
        sent,
        { kind: "run", at: at(11, 9), seconds: 14, steps: [opened] },
        { kind: "ended", at: at(11, 9), reason: "byPerson", version: CODEX_VERSION },
      ],
    },
  },
  refused: {
    unread: false,
    application: {
      ...read,
      status: "inProgress",
      changed: at(11, 14),
      feed: [...kestrel.feed.slice(0, -1), ANSWERED],
    },
  },
  provider: {
    unread: true,
    application: {
      ...blank,
      feed: [sent, { kind: "provider", at: at(11, 9), provider: OTHER_PROVIDER }],
    },
  },
};

/** The state of Kestrel's run the preview's address names, or none for a name it does not draw. */
export const kestrelRun = (variant: string): RunState | undefined =>
  Object.hasOwn(KESTREL_RUN, variant) ? KESTREL_RUN[variant] : undefined;
