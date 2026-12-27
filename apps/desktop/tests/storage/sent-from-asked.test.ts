// A form the person sends on the page they opened from the site card, before the agent filled one:
// it counts for that card's application (PRD, Journey B steps 3 and 9).
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { askFrame } from "@applycalm/core/frame-ask";
import {
  answerSite,
  askSite,
  listConfirmedSites,
  proposeRoute,
  revokeConfirmedSite,
  runsOf,
  startRun,
  waitingAsk,
} from "@applycalm/core/runs";
import { sentForms } from "../../src/main/sent-forms.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { withPhones } from "./phone-desk.ts";

// Made-up data only (AGENTS.md, rule 8).
const SITE = "jobs.orchard.example";
const FORM = `https://${SITE}/garden-planner/apply`;
/** Another posting on the same site, with no number in either address to tell them apart. */
const OTHER = `https://${SITE}/head-gardener/apply`;
const [LOOKED_AT, POPUP, SEARCHED, AGENTS] = [9701, 9702, 9703, 9704];
const EVIDENCE = "The posting links here.";

/** An application that waits on its person to say whose site `FORM` is on. */
async function onCard(
  workspace: Workspace,
  kind: "employer_site" | "board_form" = "employer_site",
) {
  const application = await workspace(
    addApplication({
      company: "Orchard Lane",
      roleTitle: "Garden planner",
      location: null,
      sourceUrl: `https://${SITE}/garden-planner`,
      status: "needs_you",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  await workspace(proposeRoute(run, { kind, url: FORM, evidence: EVIDENCE }));
  await workspace(askSite(run, SITE));
  return { application, run };
}

/** The person's answer to the card that waits. */
async function says(workspace: Workspace, application: number, confirmed: boolean) {
  const waiting = await workspace(waitingAsk(application));
  assert.ok(waiting !== undefined);
  const { domain, at } = waiting.ask;
  await workspace(answerSite(application, { domain, asked: at, confirmed }));
}

/** Opens the page of the card, as its button does. */
function opens(application: number) {
  tabOwners.bindSource(LOOKED_AT, application);
  tabOwners.markAsked(LOOKED_AT, { application, address: FORM });
}
afterEach(() => {
  for (const tab of [LOOKED_AT, POPUP, SEARCHED, AGENTS]) tabOwners.forget(tab);
});

/** The status and the lines of `application` once a form at `from` left the tab `tab`. */
async function sends(
  workspace: Workspace,
  application: number,
  { tab, from, outcome }: { tab: number; from: string; outcome: "applied" | "unclear" },
) {
  const underWay = new Set<Promise<unknown>>();
  const watch = sentForms({
    workspace,
    settings: () => ({ language: "en", appearance: "system" }),
    runs: () => ({
      tabUser: (tabId) => (tabId === undefined ? undefined : tabOwners.ownerOf(tabId)),
      leaveWork: async (_id, move) => {
        await move();
        return true;
      },
      moves: new Map(),
    }),
    underWay,
    changed: () => undefined,
    failed: (error) => {
      throw error;
    },
  });
  watch.begins(tab)?.({ outcome, site: SITE, from: [from], shownAt: [from], held: [] });
  await Promise.all(underWay);
  const events = (await workspace(runsOf(application))).flatMap((run) => run.events);
  const lines = events.flatMap(({ kind }) =>
    kind === "applied" || kind === "maybeSent" ? [kind] : [],
  );
  return { status: await workspace(statusOf(application)), lines };
}

for (const [what, sent, kept] of [
  [
    "a form that arrived moves the application to Applied",
    { tab: LOOKED_AT, from: FORM, outcome: "applied" },
    { status: "applied", lines: ["applied"] },
  ],
  [
    "a form in a window that page opened counts too",
    { tab: POPUP, from: FORM, outcome: "applied" },
    { status: "applied", lines: ["applied"] },
  ],
  [
    "one that ends unclear leaves the person to say it went",
    { tab: LOOKED_AT, from: FORM, outcome: "unclear" },
    { status: "needs_you", lines: ["maybeSent"] },
  ],
  [
    "one of some other site with no word of an application is not worth a line",
    { tab: LOOKED_AT, from: "https://news.example/subscribe", outcome: "unclear" },
    { status: "needs_you", lines: [] },
  ],
  [
    "one on a search result tells no application",
    { tab: SEARCHED, from: FORM, outcome: "applied" },
    { status: "needs_you", lines: [] },
  ],
] as const)
  void test(`on a page opened from the site card, ${what}`, () =>
    withPhones(async ({ workspace }) => {
      const { application } = await onCard(workspace);
      opens(application);
      tabOwners.inheritChild(LOOKED_AT, POPUP);
      tabOwners.bindSource(SEARCHED, application);
      assert.deepEqual(await sends(workspace, application, sent), kept);
    }));

const ARRIVED = { tab: LOOKED_AT, from: FORM, outcome: "applied" } as const;
const APPLIED = { status: "applied", lines: ["applied"] };

void test("a page the person said is not the employer's moves no application, whichever they confirmed since", () =>
  withPhones(async ({ workspace }) => {
    const { application, run } = await onCard(workspace);
    opens(application);
    await says(workspace, application, false);
    const asks = { status: "in_progress", lines: ["maybeSent"] };
    assert.deepEqual(await sends(workspace, application, ARRIVED), asks);
    const url = OTHER;
    await workspace(proposeRoute(run, { kind: "employer_site", url, evidence: EVIDENCE }));
    await workspace(askSite(run, SITE));
    await says(workspace, application, true);
    assert.equal((await sends(workspace, application, ARRIVED)).status, "in_progress");
  }));

void test("a form with no word of an application is not worth a line on a page they turned down", () =>
  withPhones(async ({ workspace }) => {
    const { application, run } = await onCard(workspace);
    opens(application);
    await says(workspace, application, false);
    const url = OTHER;
    await workspace(proposeRoute(run, { kind: "employer_site", url, evidence: EVIDENCE }));
    await workspace(askSite(run, SITE));
    await says(workspace, application, true);
    const sent = { ...ARRIVED, outcome: "unclear" } as const;
    assert.deepEqual((await sends(workspace, application, sent)).lines, []);
  }));

void test("a frame the person said they fill themselves takes their form", () =>
  withPhones(async ({ workspace }) => {
    const { application, run } = await onCard(workspace);
    await says(workspace, application, true);
    const frame = "https://forms.elm.example/apply";
    await workspace(askFrame(run, frame));
    tabOwners.bindSource(LOOKED_AT, application);
    tabOwners.markAsked(LOOKED_AT, { application, address: frame });
    await says(workspace, application, false);
    const sent = { ...ARRIVED, from: frame };
    assert.deepEqual(await sends(workspace, application, sent), APPLIED);
  }));

void test("a job board the person said they apply on themselves takes their form", () =>
  withPhones(async ({ workspace }) => {
    const { application } = await onCard(workspace, "board_form");
    opens(application);
    await says(workspace, application, false);
    assert.deepEqual(await sends(workspace, application, ARRIVED), APPLIED);
  }));

void test("a site confirmed on the card counts until the person takes it back in Settings", () =>
  withPhones(async ({ workspace }) => {
    const { application } = await onCard(workspace);
    opens(application);
    await says(workspace, application, true);
    const [site] = await workspace(listConfirmedSites);
    assert.ok(site !== undefined);
    await workspace(revokeConfirmedSite(site.id));
    const { status, lines } = await sends(workspace, application, ARRIVED);
    assert.deepEqual([status, lines], ["in_progress", ["maybeSent"]]);
  }));

void test("on the agent's own tab, the card's page counts for its application alone", () =>
  withPhones(async ({ workspace }) => {
    const { application } = await onCard(workspace);
    const other = await onCard(workspace);
    const sent = { ...ARRIVED, tab: AGENTS };
    tabOwners.bindPrimary(AGENTS, other.application);
    tabOwners.markAsked(AGENTS, { application, address: FORM });
    const asks = { status: "needs_you", lines: ["maybeSent"] };
    assert.deepEqual(await sends(workspace, other.application, sent), asks);
    tabOwners.bindPrimary(AGENTS, application);
    tabOwners.markAsked(AGENTS, { application, address: FORM });
    assert.deepEqual(await sends(workspace, application, sent), APPLIED);
  }));
