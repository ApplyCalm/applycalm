// A look for jobs on made-up pages, with real SQLite and the scripted harness, for its tests. Made-up
// data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { listedPage } from "@applycalm/browser-engine/listed-page";
import { lookOf } from "@applycalm/core/job-looks";
import { saveProfile } from "@applycalm/core/profile";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import type { ConfirmedProvider } from "../../src/main/cv-import-run.ts";
import { findFlow, type FindFlowOptions } from "../../src/main/find-flow.ts";
import type { Asked, ListNext } from "../../src/main/find-more.ts";
import type { Left, NotBehind, NotOpened } from "../../src/main/find-open.ts";
import type { Held, OpenPage, PageRead } from "../../src/main/find-page.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { tempFolder } from "../temp-folder.ts";

export const SITE = "jobs.example.com";
export const LIST = `https://${SITE}/search?q=maps`;
export const WISHES = ["Berlin or remote"];
const TREE = [
  "- main [ref=e1]:",
  "  - listitem [ref=e2]:",
  '    - link "Map Editor" [ref=e3]',
  "    - text: Kestrel Maps, Berlin",
  "  - listitem [ref=e4]:",
  '    - link "Map Tester" [ref=e5]',
  "    - text: Orchard Lane, Leeds",
].join("\n");
const LINKS = new Map([
  ["e3", `https://${SITE}/job/1`],
  ["e5", `https://${SITE}/job/2`],
]);
/** The page as a search that `had` some of its jobs reads it. */
export const readWith = (had: ReadonlySet<string>) => ({
  address: LIST,
  title: "Map jobs",
  page: listedPage({ address: LIST, tree: TREE }, LINKS, had),
});
export const READ: PageRead = readWith(new Set());

/** The address of the job of that number. */
const jobAt = (job: number) => `https://${SITE}/job/${String(job)}`;
/** A page at `address` with those jobs, by their numbers, as a search that `had` some reads it. */
export const pageOf = (
  jobs: readonly number[],
  {
    address = LIST,
    had = new Set(),
    after = [],
    at = jobAt,
    about,
  }: {
    address?: string;
    had?: ReadonlySet<string>;
    /** The lines that stand after the list. */
    after?: readonly string[];
    /** Where the job of a number is. */
    at?: (job: number) => string;
    /** What each row says of its job beside the title. */
    about?: string;
  } = {},
) => {
  const tree = [
    "- list [ref=e1]:",
    ...jobs.flatMap((job) => [
      `  - listitem [ref=e${String(job)}0]:`,
      `    - link "Editor ${String(job)}" [ref=e${String(job)}1]`,
      ...(about === undefined ? [] : [`    - text: ${about}`]),
    ]),
    ...after,
  ].join("\n");
  const links = new Map(jobs.map((job) => [`e${String(job)}1`, at(job)]));
  return { address, title: "Map jobs", page: listedPage({ address, tree }, links, had) };
};
/** The same page with more words than one turn is given, so a turn reads its first part alone. */
export const longPage: typeof pageOf = (jobs, more) =>
  pageOf(jobs, {
    ...more,
    after: Array.from(
      { length: 700 },
      (_none, at) => `- text: ${String(at)} ${"word ".repeat(20)}`,
    ),
  });
/** An agent's answer with `count` jobs of a page of `pageOf`, from its link `first` on. */
export const gives = (count: number, first = 1) => ({
  name: "ac_jobs_listed",
  arguments: {
    jobs: Array.from({ length: count }, (_none, at) => job(at + first, "Editor", "unknown")),
    questions: [],
    total: null,
    unlinked: 0,
  },
});
const job = (link: number, title: string, holds: string, quote = "") => ({
  link,
  title,
  company: "",
  place: "",
  pay: "",
  wishes: [{ holds, quote }],
  facts: [],
});
export const LISTED = {
  name: "ac_jobs_listed",
  arguments: {
    jobs: [job(1, "Map Editor", "yes"), job(2, "Map Tester", "no", "Leeds")],
    questions: [],
    total: 310,
    unlinked: 0,
  },
};
export const judged = (count: number, first = 1) => ({
  name: "ac_jobs_judged",
  arguments: {
    jobs: Array.from({ length: count }, (_none, at) => ({
      job: at + first,
      verdict: "look",
      fits: null,
      gap: null,
      cv: null,
    })),
  },
});
const SETTINGS: Settings = { language: "en", appearance: "system" };
export const PROVIDER = { name: null, address: "https://llm.example.com/v1" };
export const CODEX = { provider: "codex", model: null } as const;
export const HERE = {
  search: null,
  page: null,
  wishes: WISHES,
  agreed: { site: SITE, to: CODEX },
  more: false,
  again: false,
  skip: [],
};

/** A page of a look again. One that `wentOn` sent itself to another address since it loaded. */
type Behind = Partial<OpenPage> & { readonly wentOn?: true };

export interface Given {
  /** What each turn runs on, the last one for every turn after. */
  readonly turns?: readonly ((
    confirmed: ConfirmedProvider | undefined,
    picked: Parameters<FindFlowOptions["harness"]>[2],
  ) => ReturnType<typeof fakeHarness>)[];
  readonly page?: Partial<OpenPage>;
  readonly read?: PageRead;
  readonly noPage?: boolean;
  readonly staysFails?: boolean;
  /** What the list shows after each press of the app's. With none it ends at its first page. */
  readonly shows?: (ask: Asked, times: number, seen: Seen) => ListNext | Promise<ListNext>;
  /** What stands after a list the look has enough of. */
  readonly after?: "more" | "end";
  /** The pages of a look again after its first one, by their address, or why one does not open. */
  readonly behind?: Readonly<Record<string, Behind | NotBehind>>;
  /** How the person used the tab of the first page of a look again while it opened. */
  readonly used?: Left;
  /** Runs as one of those opens. */
  readonly atBehind?: (seen: Seen) => void;
  /** Whether the page on show is the listed one opened last. */
  readonly follows?: boolean;
  /** The browser profile each page is open in, by its address. */
  readonly profiles?: Readonly<Record<string, string>>;
  /** Why a listed page does not open. */
  readonly opens?: NotOpened;
  /** Holds the opening of a listed page until this ends, or a Stop. */
  readonly opening?: Promise<unknown>;
  /** Runs as the browser begins to open a listed page. */
  readonly atOpen?: () => void;
  /** Runs once a listed page has opened, as its address may have led to another site. */
  readonly atSettled?: (seen: Seen) => void;
  /** Runs as a page is read, as the person may go elsewhere by then. */
  readonly atRead?: (seen: Seen) => void;
  /** Runs as the person is told of a look that ended. */
  readonly atTold?: () => void;
  /** Runs as the page hears of a change in the look. */
  readonly atChange?: (seen: Seen) => void;
  readonly offline?: boolean;
  /** Runs as the app asks whether there is internet, right before a web search. */
  readonly atOnline?: () => void;
  /** Runs as the settings are read, as while a yes to a provider is saved. */
  readonly atSettings?: () => void;
  /** The settings that name the agent, where they change on the way. */
  readonly agent?: () => Settings;
  readonly settings?: Settings;
  readonly profile?: boolean;
}

/** What a test sees of a flow. */
const nothingSeen = () => ({
  turns: 0,
  reads: 0,
  stays: 0,
  /** How many holds on the person's page nobody let go of. The list it follows keeps one. */
  watches: 0,
  /** How often the app asked for more of the list, and how many lists it follows now. */
  shown: 0,
  follows: 0,
  /** How many it began to follow. */
  followed: 0,
  changes: 0,
  /** How often the page heard that fewer jobs of followed employers wait. */
  joined: 0,
  opened: [] as string[],
  /** Which tab each of them took the place of, in a look again. */
  after: [] as (number | undefined)[],
  /** The browser profile each page opened in. */
  profiles: [] as (string | null)[],
  /** The tabs that closed again. */
  closed: [] as string[],
  failures: [] as unknown[],
  /** What the person heard of each look that ended. */
  told: [] as string[],
  /** Where the person went in the browser since. */
  address: undefined as string | undefined,
  /** The listed page opened last. */
  onShow: undefined as string | undefined,
  /** Another tab they went to. */
  tab: undefined as object | undefined,
  /** How the person used the tab of the first page. */
  used: undefined as Left | undefined,
  /** The pages held now. */
  held: 0,
  /** Has the person take the tab of the list followed now. */
  leaves: undefined as ((why: "taken" | "away") => void) | undefined,
  /** Presses Stop in the look at work. */
  stop: undefined as (() => Promise<void>) | undefined,
});
type Seen = ReturnType<typeof nothingSeen>;

/** The id of the page in the tab on show. */
const TAB = 7;

/** Opens a listed page as the browser does: held, until the person goes to another one. */
const opensIn =
  (seen: Seen, { opens, opening, atOpen, atSettled, used }: Given): FindFlowOptions["openPage"] =>
  async (address, profile, { stop } = {}) => {
    seen.address = undefined;
    seen.used = used;
    const closes = async () => void seen.closed.push(address);
    seen.opened.push(address);
    seen.profiles.push(profile);
    atOpen?.();
    const stopped = new Promise((resolve) =>
      stop?.addEventListener("abort", resolve, { once: true }),
    );
    await Promise.race([opening, ...(opening === undefined ? [] : [stopped])]);
    if (stop?.aborted) return "cancelled";
    if (opens !== undefined) return opens;
    seen.onShow = address;
    atSettled?.(seen);
    seen.held += 1;
    return {
      list: { tab: TAB, left: () => seen.used, closes },
      stands: () => seen.address === undefined,
      end: () => {
        seen.held -= 1;
      },
    };
  };

/** Opens a page of a look again in a tab of its own, as a page of the browser that is not on show. */
const opensBehind =
  (seen: Seen, given: Given): FindFlowOptions["openBehind"] =>
  async (address, profile, { stop, after }) => {
    seen.opened.push(address);
    seen.profiles.push(profile);
    seen.after.push(after);
    given.atBehind?.(seen);
    if (stop.aborted) return "cancelled";
    const page = given.behind?.[address] ?? {};
    if (typeof page === "string" || "left" in page) return page;
    seen.held += 1;
    const end = () => {
      seen.held -= 1;
    };
    return {
      page: { ...pageFor(seen, given), address, profile: profile ?? "work", ...page },
      hold: { stands: () => page.wentOn !== true, end },
      tab: seen.opened.length,
      left: () => undefined,
      closes: async () => {
        seen.closed.push(address);
      },
    };
  };

/** Runs `first` at each ask, and then answers. */
const after =
  <T>(first: (() => void) | undefined, answer: () => T) =>
  (): T => {
    first?.();
    return answer();
  };

/** The page the person has open, as the browser hands it to the flow. */
const pageFor = (seen: Seen, given: Given): OpenPage => ({
  address: LIST,
  title: "Frontend jobs",
  profile: "work",
  agentAtWork: false,
  tab: {},
  tabId: TAB,
  asksSignIn: () => Promise.resolve(false),
  watches: () => {
    seen.watches += 1;
    return {
      why: () => undefined,
      signal: new AbortController().signal,
      onLeft: () => undefined,
      expects: () => undefined,
      loaded: () => undefined,
      end: () => {
        seen.watches -= 1;
      },
    };
  },
  read: (had) => {
    seen.reads += 1;
    given.atRead?.(seen);
    const read = given.read ?? readWith(had);
    return Promise.resolve(seen.address ? { ...read, address: seen.address } : read);
  },
  stays: () => {
    seen.stays += 1;
    return given.staysFails
      ? Promise.reject(new Error("No page opened"))
      : Promise.resolve({ follow: followedIn(seen, given) });
  },
  ...given.page,
});

/** The list on that page as it goes on, as the test says. */
const followedIn =
  (seen: Seen, given: Given): Held["follow"] =>
  () => {
    seen.follows += 1;
    seen.followed += 1;
    const next = async (ask: Asked): Promise<ListNext> => {
      seen.shown += 1;
      return given.shows?.(ask, seen.shown, seen) ?? { ends: "end" };
    };
    return {
      next,
      again: (ask) => next({ ...ask, most: 0 }),
      after: () => Promise.resolve(given.after ?? "end"),
      onLeft: (heard) => {
        seen.leaves = heard;
      },
      end: () => {
        seen.follows -= 1;
      },
    };
  };

export async function flowOn(given: Given = {}) {
  const folder = tempFolder("find-flow");
  const workspace = openWorkspace(join(folder, "workspace"));
  if (given.profile !== false) await workspace(addsProfile);
  const settings = settingsKeeper(join(folder, "settings.json"), given.settings ?? SETTINGS);
  const { turns = [] } = given;
  const seen = nothingSeen();
  const page = pageFor(seen, given);
  const flow = findFlow({
    harness: (confirmed, _ownSetup, picked) => {
      const turn = turns[Math.min(seen.turns, turns.length - 1)];
      seen.turns += 1;
      if (turn === undefined) throw new Error("No turn was to run");
      return turn(confirmed, picked);
    },
    runs: folder,
    agentOf: () => runAgent(folder, given.agent?.() ?? settings.current(), undefined),
    settings: after(given.atSettings, settings.current),
    recipientRevision: settings.recipientRevision,
    workspace,
    page: () => {
      if (given.noPage) return undefined;
      const address = seen.address ?? (given.follows ? seen.onShow : undefined) ?? page.address;
      const profile = given.profiles?.[address] ?? page.profile;
      const other = seen.tab && { tab: seen.tab, tabId: TAB + 1 };
      return { ...page, address, profile, ...other };
    },
    openPage: opensIn(seen, given),
    openBehind: opensBehind(seen, given),
    online: after(given.atOnline, () => given.offline !== true),
    changed: () => {
      seen.changes += 1;
      given.atChange?.(seen);
    },
    followedChanged: () => {
      seen.joined += 1;
    },
    told: ({ search, news, jobs, pages }) => {
      given.atTold?.();
      seen.told.push(`${search} ${news} ${news === "pages" ? pages : jobs}`);
    },
    failed: (error) => seen.failures.push(error),
  });
  // The first search of a new folder.
  seen.stop = () => flow.stop("1");
  const look = async (search: number) => {
    await flow.settled();
    return workspace(lookOf(search));
  };
  return { flow, workspace, seen, look, settings };
}

export const addsProfile = saveProfile({
  fullName: "Rana Example",
  headline: "Map editor",
  notice: null,
  languages: ["English"],
  email: "rana@example.com",
  phone: "+49 30 000000",
  location: "Berlin",
  links: [],
  workAuthorization: [],
  preferences: {},
});
export const ENTRY = {
  type: "role",
  org: "Orchard Lane",
  title: "Map editor",
  startDate: "2021",
  endDate: null,
  bullets: ["Drew maps."],
  skills: ["QGIS"],
  useInCvs: true,
  roleId: null,
} as const;

export const CV = {
  name: "Rana Example CV",
  language: "en",
  title: "Map editor",
  summary: "Draws maps for print.",
  entryIds: [1],
  template: "clear",
} as const;

export const started = (answer: { readonly kind: string; readonly search?: string }) => {
  assert.equal(answer.kind, "looking");
  return Number(answer.search);
};
