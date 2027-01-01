// The tab's tools for one turn of a job's run (ARCHITECTURE §4.2): what they open and read joins
// the run's feed. A call still in flight when its turn ends, as at the person's Stop, acts and
// records nothing after the end.
import { join } from "node:path";
import { type ActResult, type ActScope, actTab } from "@applycalm/browser-engine/act";
import { forgetBoxes } from "@applycalm/browser-engine/boxes";
import type { Act } from "@applycalm/browser-engine/guard/act";
import {
  LOAD_LIMIT_MS,
  type NavigateResult,
  navigateWithin,
} from "@applycalm/browser-engine/navigate";
import { PersonsTab, type TabOwner } from "@applycalm/browser-engine/owner";
import { crashStops } from "@applycalm/browser-engine/page-owners";
import type { PageReader, SnapshotResult } from "@applycalm/browser-engine/snapshot";
import { applicationFolder } from "@applycalm/core/applications";
import { addRunEvent, confirmedSite } from "@applycalm/core/runs";
import { guardPlaybookOf, playbookFor } from "@applycalm/harness-bridge/playbooks";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import type { Fiber } from "effect";
import type { WebContents } from "electron";
import type { AnyScope, JobRunOptions, TurnScope } from "./job-run.ts";
import type { Runs } from "./job-tools.ts";
import type { RunAgent } from "./run-agent.ts";

/** A turn at work: its scope, its run in the workspace and the folder made for it. */
export interface TurnRun extends TurnScope {
  readonly run: number;
  readonly cwd: string;
  /** Aborted once the turn has ended. */
  readonly ended: AbortSignal;
  /** The agent the turn runs with, which its helpers run with too. */
  readonly agent: RunAgent;
}

/** What the feed shows of an address: its host and path, as the approved run shows it. */
const shown = (address: string) => {
  const url = new URL(address);
  return `${url.host}${url.pathname}`;
};

export const PERSONS_TAB = { refused: "persons_tab" } as const;

/** The person's tab refuses a move or an act, which the agent hears; any other failure rises. */
export function personsTab(cause: unknown): typeof PERSONS_TAB {
  if (cause instanceof PersonsTab) return PERSONS_TAB;
  throw cause;
}

/** What the tab's tools ask of the turn they work for. */
export interface TurnOfTab {
  /** The page of the tab the turn works on, to its end. */
  readonly page: WebContents;
  /** Who drives the tab, once the turn drives it. */
  readonly owner: () => TabOwner | undefined;
  /**
   * Ends the turn, which read or opened a page off the public web (Question 77), and gives whether
   * it is over: one whose tab is the person's goes on.
   */
  readonly offWeb: () => boolean;
  /** Ends the turn, whose page crashed, and gives whether it is over, as `offWeb` does. */
  readonly crashed: () => boolean;
  /**
   * Whether the tab of a job link's turn is the person's: its agent handed it over, or they pressed
   * Send it on its application's forms since the turn was asked, which stops it too (Next 335).
   */
  readonly theirs: () => boolean;
}

/** Whether the person pressed Send it on the forms of a job link's turn since it was asked. */
export const sentToLink = (scope: AnyScope | Pick<TurnRun, "tools" | "unsent">): boolean =>
  !("search" in scope) && scope.tools === undefined && scope.unsent?.() === false;

/**
 * Ends `fiber`, the job link's turn of `scope`, as the person's Stop ends it, once they pressed
 * Send it on its application's forms since it was asked, and gives whether they did (Next 335). A
 * call still on its way once its turn ended stops no newer turn.
 */
export function stoppedBySend(
  runs: Pick<Runs, "working" | "stoppedBy" | "ends">,
  scope: AnyScope,
  fiber: Fiber.Fiber<string, unknown> | undefined,
) {
  if (!sentToLink(scope)) return false;
  const atWork = fiber !== undefined && runs.working.get(scope.application) === fiber;
  if (atWork && !runs.stoppedBy.has(fiber)) {
    runs.stoppedBy.set(fiber, "sentForm");
    runs.ends.requestStop(fiber);
  }
  return true;
}

/** `reader`, whose acts run nothing once `theirs` says the tab is the person's (Next 335). */
function theirsChecked(reader: PageReader, theirs: () => boolean): PageReader {
  return {
    ...reader,
    inRead: async (use) =>
      reader.inRead(async (tab, seen, page, found) => {
        // An act waits for the tab behind the reads, and Send it may land while it waits.
        if (theirs()) throw new PersonsTab();
        return use(tab, seen, page, found);
      }),
  };
}

/** The tab's tools, whose acts can stop just before they change the page (step-asks.ts). */
export interface TabRun extends BrowserRun {
  readonly act: (action: Act, before?: ActScope["before"]) => Promise<ActResult>;
}

type ActArgs = Parameters<typeof actTab>;

/** Takes `action` on the tab `reader` reads, refused once `theirs` says the tab is the person's. */
async function actUnlessTheirs(
  reader: PageReader,
  scope: ActArgs[1],
  action: ActArgs[2],
  theirs: () => boolean,
) {
  const acted = await actTab(theirsChecked(reader, theirs), scope, action).catch(personsTab);
  // An act on a page its turn never read skips the check in the tab's turn, and Send it can land
  // as an act ends, so either still ends the turn as the person's.
  return theirs() ? PERSONS_TAB : acted;
}

const playbookMatcher = (playbooks: JobRunOptions["playbooks"]) => (url: string) => {
  const matched = playbookFor(playbooks, url);
  return matched === undefined ? undefined : guardPlaybookOf(matched);
};

function actHandler(
  options: JobRunOptions,
  reader: PageReader,
  scope: TurnRun,
  turn: TurnOfTab,
): TabRun["act"] {
  const matchPlaybook = playbookMatcher(options.playbooks);
  return async (action, before) => {
    if (turn.theirs()) return PERSONS_TAB;
    const dir = await options.workspace(applicationFolder(scope.application));
    const { sites } = await options.workspace(confirmedSite(scope.application));
    const scopeOfAct = {
      folder: dir === null ? scope.cwd : join(options.folder, dir),
      confirmedSites: sites,
      ended: scope.ended,
      mayDrive: () => {
        turn.owner()?.agentMay();
        if (turn.theirs()) throw new PersonsTab();
      },
      taken: turn.owner()?.taken,
      playbookFor: matchPlaybook,
      before,
    };
    if (scope.ended.aborted) throw new Error("The turn has ended.");
    return actUnlessTheirs(reader, scopeOfAct, action, turn.theirs);
  };
}

/** The tab's tools for the turn `scope`, through `reader`, the application's own. */
export function browserRun(
  options: JobRunOptions,
  reader: PageReader,
  scope: TurnRun,
  turn: TurnOfTab,
): TabRun {
  const { workspace, changed } = options;
  const { application, link, run, ended } = scope;
  // What the agent began stops as the turn ends or the person takes the tab the turn drives.
  const stops = () => {
    const taken = turn.owner()?.taken;
    return taken === undefined ? ended : AbortSignal.any([ended, taken]);
  };
  const atWork = () => {
    if (ended.aborted) throw new Error("The turn has ended.");
  };
  // The tools end the turn themselves, so no wording the agent reads can keep it going. A turn
  // whose tab is the person's goes on, so its agent hears that, not that its turn ended.
  const keptOnWeb = <Result extends SnapshotResult | NavigateResult>(result: Result) =>
    "refused" in result && result.refused === "not_public" && !turn.offWeb() ? PERSONS_TAB : result;
  // What a page said to an earlier turn, maybe of another application, is not this one's to hear.
  forgetBoxes(turn.page);
  return {
    // A button the guard refuses leaves a first turn its tab, which only its own handoff gives away.
    handsOver: false,
    snapshot: async () => {
      atWork();
      if (turn.theirs()) return PERSONS_TAB;
      // A page without its process answers no read. The person's Reload brings this turn's own back.
      if (turn.page.isCrashed()) {
        const over = !crashStops(turn.page, application) || turn.crashed();
        return over ? { refused: "no_page" } : PERSONS_TAB;
      }
      const read = await reader.snapshot(stops());
      changed(application);
      // A held form holds every read of its tab, so a read Send it let end shows what it opened.
      return turn.theirs() ? PERSONS_TAB : keptOnWeb(read);
    },
    navigate: async (target) => {
      atWork();
      if (turn.theirs()) return PERSONS_TAB;
      const filling = scope.fillSite === undefined ? undefined : await scope.fillSite();
      // Asked in the reader's turn, just before the load: a move that waited while its turn ended
      // or its tab went to the person opens nothing.
      const mayMove = () => {
        atWork();
        turn.owner()?.agentMay();
        if (turn.theirs()) throw new PersonsTab();
      };
      const move = navigateWithin(LOAD_LIMIT_MS, {
        mayMove,
        stops: stops(),
        ...(filling === undefined ? {} : { filling }),
      });
      const result = await move(turn.page, reader, link, target).catch(personsTab);
      if (result === PERSONS_TAB) return result;
      atWork();
      if (target.kind === "job-link" && "opened" in result) {
        const detail = shown(result.opened.address);
        await workspace(addRunEvent(run, { kind: "step", step: "openedJob", detail }));
      }
      changed(application);
      return turn.theirs() ? PERSONS_TAB : keptOnWeb(result);
    },
    act: actHandler(options, reader, scope, turn),
  };
}
