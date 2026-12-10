// The fill turn after Approve CV (PRD, Journey B steps 6 and 8): the agent fills the form on the
// employer's site the person confirmed, in the tab it drives until the person takes it or the
// agent hands it over (ARCHITECTURE §4.3), and stops before Submit. The run keeps each field
// ApplyCalm saw the agent fill and each file it attached (Questions 14).
import { elementsOf } from "@applycalm/browser-engine/elements";
import type { Act } from "@applycalm/browser-engine/guard/act";
import { PersonsTab, type TabOwner } from "@applycalm/browser-engine/owner";
import { keepAttached, keepFilled } from "@applycalm/core/fill";
import { recordedJob } from "@applycalm/core/fit";
import { toldAfterSite } from "@applycalm/core/attachments";
import { givenAnswers } from "@applycalm/core/questions";
import { confirmedHosts, runsOf } from "@applycalm/core/runs";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import { fillTurn } from "@applycalm/harness-bridge/tools/job-task";
import { startFillTools } from "@applycalm/harness-bridge/tools/server";
import { Effect } from "effect";
import type { NextTurns } from "./job-next.ts";
import type { TurnScope } from "./job-run.ts";
import { oneAtATime } from "./one-at-a-time.ts";

/**
 * What the fill turn of `application` reads: the job, the form's address, the approved CV and the
 * person's answers on its question cards, and what the person wrote to the agent.
 */
const fillData = (folder: string, application: number) =>
  Effect.gen(function* () {
    const job = yield* recordedJob(folder, application);
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const approved = events.findLast((event) => event.kind === "tailorApproved");
    if (approved?.kind !== "tailorApproved")
      return yield* Effect.die(new Error(`Application ${application} has no CV to send.`));
    const answers = yield* givenAnswers(application);
    const told = yield* toldAfterSite(folder, application);
    return { job, form: yield* formOf(application), cv: approved.file, answers, ...told };
  });

/** The address of the form the site card of `application` showed the person. */
const formOf = (application: number) =>
  Effect.gen(function* () {
    const events = (yield* runsOf(application)).flatMap((run) => run.events);
    const site = events.findLast((event) => event.kind === "site");
    if (site?.kind !== "site")
      return yield* Effect.die(new Error(`Application ${application} has no form to fill.`));
    return site.address;
  });

/** The fill turn's site: the hosts the person confirmed, and the form their site card showed. */
const fillSite = (application: number) =>
  Effect.all({ hosts: confirmedHosts(application), form: formOf(application) });

/** What an act the agent made filled, as the run keeps it, if it filled anything. */
function keptOf(run: number, action: Act, field: string) {
  if (action.kind === "type") return keepFilled(run, { field, value: action.text });
  if (action.kind === "select") return keepFilled(run, { field, value: action.option });
  if (action.kind === "check" && action.checked) return keepFilled(run, { field, value: field });
  if (action.kind === "upload") return keepAttached(run, { field, file: action.path });
  return undefined;
}

const PERSONS_TAB = { refused: "persons_tab" } as const;

/** The person's tab refuses an act, which the agent hears; any other failure rises. */
function personsTab(cause: unknown): typeof PERSONS_TAB {
  if (cause instanceof PersonsTab) return PERSONS_TAB;
  throw cause;
}

/** The application a fill turn fills in, and its run. */
interface FillIds {
  readonly application: number;
  readonly run: number;
}

/**
 * The tab's tools of fill run `run`, as the agent drives the tab for `owner`. Reads, acts and
 * moves stop once the tab is the person's, as after the agent's handoff, so the agent reads nothing
 * the person types there (owner, after Claude's review of #115). Each act that filled a field is
 * kept, under the name the agent's latest read gave the field.
 */
function filling(next: NextTurns, ids: FillIds, base: BrowserRun, owner: TabOwner): BrowserRun {
  const { application, run } = ids;
  let tree = "";
  // An agent may call two tools at once. Each waits for the one before to end, so a step after a
  // refused button finds the tab the person's (council on #115).
  const steps = oneAtATime();
  return {
    handsOver: true,
    snapshot: () =>
      steps.inTurn(async () => {
        try {
          owner.agentMay();
        } catch (cause) {
          return personsTab(cause);
        }
        const read = await base.snapshot();
        if ("read" in read) tree = read.read.tree;
        return read;
      }),
    navigate: (target) =>
      steps.inTurn(async () => {
        try {
          owner.agentMay();
        } catch (cause) {
          return personsTab(cause);
        }
        // The move asks again as it loads, and the tab may be the person's by then.
        return base.navigate(target).catch(personsTab);
      }),
    act: (action) => steps.inTurn(() => actFor(action)),
  };

  async function actFor(action: Act) {
    const result = await owner.agentActs(() => base.act(action)).catch(personsTab);
    // A button the guard refused is the person's to press, so the tab is theirs at once, as the
    // owner chose on 2026-12-04, with no wait on the agent's handoff (ARCHITECTURE §4.4).
    if ("handoff" in result && result.handoff === "button_needs_human") {
      owner.toPerson();
      next.changed(application);
    }
    const field = "ref" in action ? (elementsOf(tree).get(action.ref)?.name ?? "") : "";
    // An act whose page then tried to send its form went in all the same, so it is kept.
    const went = "acted" in result || "pagePosted" in result;
    const kept = went ? keptOf(run, action, field) : undefined;
    if (kept !== undefined) {
      await next.workspace(kept);
      next.changed(application);
    }
    return result;
  }
}

/** The fill turn of `application`, whose job link is `link`. */
export async function fillingTurn(
  next: NextTurns,
  application: number,
  link: string,
): Promise<TurnScope> {
  const data = await next.workspace(fillData(next.folder, application));
  return {
    application,
    link,
    turn: fillTurn(data),
    fillSite: () => next.workspace(fillSite(application)),
    tools: async ({ run, browser, drive }) => {
      const owner = drive();
      const scope = { folder: next.folder, application, run };
      // The person drives from the handoff on, though the agent's turn may still be ending.
      const handedOver = () => {
        owner.toPerson();
        next.changed(application);
      };
      // A question's card shows at once, as the agent ends its turn.
      const asked = () => next.changed(application);
      const browsing = filling(next, scope, await browser(), owner);
      return startFillTools(scope, browsing, { handedOver, asked }, next.playbooks);
    },
  };
}
