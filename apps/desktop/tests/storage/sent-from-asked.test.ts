// A form the person sends on the page they opened from the site card, before the agent filled one:
// it counts for that card's application (PRD, Journey B steps 3 and 9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { addApplication, statusOf } from "@applycalm/core/applications";
import { askSite, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { sentForms } from "../../src/main/sent-forms.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { withPhones } from "./phone-desk.ts";

// Made-up data only (AGENTS.md, rule 8).
const SITE = "jobs.orchard.example";
const FORM = `https://${SITE}/garden-planner/apply`;
const [LOOKED_AT, POPUP, SEARCHED] = [9701, 9702, 9703];

/** An application that waits on its person to say whose site `FORM` is on. */
async function onCard(workspace: Workspace) {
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
  const evidence = "The posting links here.";
  await workspace(proposeRoute(run, { kind: "employer_site", url: FORM, evidence }));
  await workspace(askSite(run, SITE));
  return application;
}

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
      const application = await onCard(workspace);
      tabOwners.bindAsked(LOOKED_AT, { application, address: FORM });
      tabOwners.inheritChild(LOOKED_AT, POPUP);
      tabOwners.bindSource(SEARCHED, application);
      try {
        assert.deepEqual(await sends(workspace, application, sent), kept);
      } finally {
        for (const tab of [LOOKED_AT, POPUP, SEARCHED]) tabOwners.forget(tab);
      }
    }));
