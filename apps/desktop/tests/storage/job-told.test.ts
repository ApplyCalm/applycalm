// What a job turn reads of the person's: the app's language is the one Settings holds as the turn
// starts, not one the person picked while the turn read their messages and pictures (§12.4). What
// they mentioned is as the store holds it once every wait of the turn is over, and goes only while
// the site is confirmed (docs/T3_FEATURES.md §3).
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Language } from "../../src/shared/settings.ts";
import { addApplication } from "@applycalm/core/applications";
import type { Mention } from "@applycalm/core/mentions";
import { keepMessage } from "@applycalm/core/messages";
import { addEntry, type Entry } from "@applycalm/core/profile";
import { removeEntry } from "@applycalm/core/remove";
import { fillingTurn } from "../../src/main/job-fill.ts";
import { messagesTo, toldAfterSiteTo } from "../../src/main/job-told.ts";
import { openWorkspace, type Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";
import { fillTools } from "./fill-tools.ts";
import { testFolder } from "./folder.ts";
import { changing, dataOf, nextOf, takeSitesBack, TURNS } from "./told-turns.ts";

// Made-up data only (AGENTS.md, rule 8).
void test("a turn reads the app's language as it starts, before the person's messages", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-told-"));
  try {
    const opened = openWorkspace(folder);
    const application = await opened(
      addApplication({
        company: "Orchard Lane",
        roleTitle: "Support Engineer",
        location: null,
        sourceUrl: "https://orchard-lane.example/careers/support-engineer",
        status: "in_progress",
      }),
    );
    let language: Language = "en";
    // The person picks Arabic in Settings while the turn reads what they wrote.
    const workspace: typeof opened = (effect) => {
      language = "ar";
      return opened(effect);
    };
    const next = { workspace, folder, appLanguage: () => language, changed: () => undefined };
    language = "en";
    assert.equal((await messagesTo(next, application)).appLanguage, "en");
    language = "en";
    assert.equal((await toldAfterSiteTo(next, application)).appLanguage, "en");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

const PROJECT: Entry = {
  type: "project",
  org: "Lumen Atlas",
  title: "Route planner",
  startDate: null,
  endDate: null,
  bullets: ["Planned the routes of 40 couriers"],
  skills: [],
  useInCvs: false,
  roleId: null,
};
const WORDS = "Say it as in these.";

/** An application whose site is confirmed, with a message that mentions two entries. */
async function mentioning() {
  const folder = testFolder("job-told");
  const workspace = openWorkspace(folder);
  const application = await approvedFill(workspace, folder, [ORCHARD]);
  const mentionOf = async (title: string): Promise<Mention> => {
    const id = await workspace(addEntry({ ...PROJECT, title }));
    return { kind: "entry", id, title, org: PROJECT.org };
  };
  const mentions = [await mentionOf("Route planner"), await mentionOf("Parcel counter")] as const;
  await workspace(keepMessage(application, { text: WORDS, mentions }));
  return { folder, workspace, application, first: mentions[0].id };
}

type Made = Awaited<ReturnType<typeof mentioning>>;
type Reads = (workspace: Workspace, made: Made) => Promise<object>;

/** What `reads` tells when `change` comes just before the last read of the store it makes. */
async function changedLate(reads: Reads, change: (made: Made) => Promise<void>) {
  const before = await mentioning();
  const { seen, watched } = changing(before.workspace, 0, () => Promise.resolve());
  await reads(watched, before);
  const made = await mentioning();
  return reads(changing(made.workspace, seen.reads, () => change(made)).watched, made);
}

const EVERY: Readonly<Record<string, Reads>> = {
  ...Object.fromEntries(
    Object.entries(TURNS).map(([name, turnOf]): [string, Reads] => [
      name,
      async (workspace, { folder, application }) =>
        dataOf(await turnOf(nextOf(folder, workspace), application)),
    ]),
  ),
  fit: async (workspace, { folder, application }) =>
    toldAfterSiteTo(nextOf(folder, workspace), application),
};

for (const [name, reads] of Object.entries(EVERY)) {
  void test(`the ${name} turn tells nothing of an entry removed just before its last read`, async () => {
    const told = await changedLate(reads, async ({ workspace, first }) => {
      await workspace(removeEntry(first));
    });
    const text = JSON.stringify(told);
    assert.match(text, /Parcel counter/);
    assert.doesNotMatch(text, /Route planner/);
    assert.match(text, /"gone":true/);
  });

  void test(`the ${name} turn tells no mention once the person took the site back during it`, async () => {
    const told = await changedLate(reads, async ({ workspace }) => takeSitesBack(workspace));
    assert.ok(JSON.stringify(told).includes(WORDS));
    assert.equal("mentioned" in told, false);
  });
}

void test("the fill turn tells no mention when the site is taken back while it looks for a field", async () => {
  const { folder, workspace, application } = await mentioning();
  const city = { question: "City", kind: "textbox" as const, nth: 1, of: 1, page: ORCHARD };
  await workspace(keepMessage(application, { text: "Berlin.", fields: [city] }));
  const scope = await fillingTurn(nextOf(folder, workspace), application, LINK);
  const server = await scope.tools?.(
    fillTools(async () => {
      await takeSitesBack(workspace);
      return [];
    }),
  );
  assert.ok(server);
  try {
    const told = await dataOf(scope);
    assert.equal("pointed" in told, true);
    assert.equal("mentioned" in told, false);
  } finally {
    await server.stop();
  }
});
