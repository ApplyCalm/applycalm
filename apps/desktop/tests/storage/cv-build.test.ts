// A CV built with the agent from the person's page or their answers, through the import's own run,
// review and Save, on real SQLite with a scripted AI (ARCHITECTURE §7, step 1). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import { type FakeCall, fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { type BuildDraft, BuildDraftSchema } from "../../src/main/cv-build-draft.ts";
import { cvBuild } from "../../src/main/cv-build.ts";
import { draftsOf } from "../../src/main/cv-drafts.ts";
import { GivenDraftSchema } from "../../src/main/cv-given-draft.ts";
import { importFlow } from "../../src/main/cv-import-flow.ts";
import { keptImport } from "../../src/main/cv-import-kept.ts";
import { runAgent, shownAgent } from "../../src/main/run-agent.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import type { ImportState } from "../../src/shared/import-state.ts";
import { BYTES, FILE, LIMIT } from "./kept-import.ts";

const SITE = "people.example.com";
const ADDRESS = `https://${SITE}/in/rana-example/`;
const TEXT = [
  "Rana Example",
  "Support engineer at Orchard Lane, 2021 to now",
  "rana@example.com",
].join("\n");

const contact = { fullName: null, email: null, phone: null, location: null, links: [] };
const propose = (file: string, given: { cv?: object; entries: readonly object[] }): FakeCall => ({
  name: "ac_profile_import_propose",
  arguments: {
    cvs: [
      {
        file,
        language: "en",
        name: "Support",
        title: "Support engineer",
        summary: "",
        contact: { ...contact, fullName: "Rana Example", email: "rana@example.com" },
        entryIds: [],
        ...given.cv,
      },
    ],
    entries: given.entries,
  },
});
const ROLE = {
  id: "orchard",
  type: "role",
  org: "Orchard Lane",
  title: "Support engineer",
  startDate: "2021",
  endDate: null,
  bullets: ["Saved the company."],
  skills: [],
  files: [SITE],
};
const FROM_PAGE = [propose(SITE, { entries: [ROLE] })];
const DID = { question: "What did you do at Orchard Lane?", why: "This job has no lines yet." };
const ASKS = [{ name: "ac_cv_ask", arguments: { questions: [DID] } }];
const ANSWER = "I wrote the help pages people read first";
const FROM_ANSWER = [
  propose("Your answers", {
    cv: { title: "", contact },
    entries: [
      {
        ...ROLE,
        id: "again",
        bullets: ["wrote the help pages people read first"],
        files: ["Your answers"],
      },
    ],
  }),
];

const failed = (error: unknown) => {
  throw error;
};
/** The page the person has open. */
const PAGE = {
  address: ADDRESS,
  title: "Rana Example",
  agentAtWork: false,
  asksSignIn: () => Promise.resolve(false),
  read: () => Promise.resolve({ address: ADDRESS, title: "Rana Example", text: TEXT, cut: false }),
};

/** The app's part of building a CV in `folder`, whose turns make each of `calls` in order. */
async function appIn(folder: string, calls: readonly (readonly FakeCall[])[], told: string[] = []) {
  const workspace = openWorkspace(join(folder, "workspace"));
  const settings = settingsKeeper(join(folder, "settings.json"), {
    language: "en",
    appearance: "system",
  });
  let turn = 0;
  const options = {
    harness: () =>
      fakeHarness(calls[turn++] ?? [], {}, (task) => {
        told.push(task);
        return Promise.resolve();
      }),
    runs: folder,
    agentOf: () => runAgent(folder, settings.current(), undefined),
    settings: settings.current,
    recipientRevision: settings.recipientRevision,
    workspace,
  };
  const drafts = {
    import: draftsOf({ workspace, part: "import", schema: GivenDraftSchema, failed }),
    build: draftsOf<BuildDraft>({ workspace, part: "build", schema: BuildDraftSchema, failed }),
  };
  const kept = keptImport({
    flow: importFlow({ ...options, folder: join(folder, "workspace") }),
    atWork: () => Promise.resolve(true),
    changed: () => undefined,
    draft: drafts.import.keep,
    built: (cvs) => build.saved(cvs),
  });
  const build = cvBuild({
    ...options,
    imports: kept,
    page: () => PAGE,
    words: { answers: "Your answers", questionOf: ({ about, question }) => question ?? about },
    changed: () => undefined,
    keep: drafts.build.keep,
    failed,
  });
  const before = { import: await drafts.import.load(), build: await drafts.build.load() };
  if (before.import) await kept.restore(before.import);
  if (before.build) build.restore(before.build);
  const agent = () => shownAgent(options.agentOf());
  return {
    kept,
    build,
    workspace,
    agent,
    closes: () => Promise.all([drafts.import.settled(), drafts.build.settled()]),
  };
}

type App = Awaited<ReturnType<typeof appIn>>;
const newFolder = () => mkdtempSync(join(tmpdir(), "applycalm-cv-build-"));
const stepOf = async ({ build }: App) => (await build.get()).step;

/** Waits until the import's run has ended, and gives its review. */
async function reviewOf({ kept }: App): Promise<Extract<ImportState["phase"], { kind: "review" }>> {
  while (kept.status() === "reading") await new Promise((next) => setImmediate(next));
  const { phase } = await kept.open(null);
  assert.equal(phase.kind, "review");
  if (phase.kind !== "review") throw new Error("No review");
  return phase;
}

/** Reads the person's page and has it sorted. */
async function readsPage(app: App) {
  assert.ok(app.build.start({ start: "page", from: 7 }));
  const to = { provider: "codex", model: null } as const;
  assert.equal((await app.build.read({ agreed: null })).kind, "ask");
  assert.equal((await app.build.read({ agreed: { address: ADDRESS, to } })).kind, "read");
  assert.ok(app.build.send(app.agent()));
}

const savePage = ({ kept }: App) =>
  kept.save({
    cvs: [{ file: SITE, name: "Support", title: "Support engineer" }],
    contact: { fullName: "Rana Example", email: "rana@example.com" },
    keep: [],
  });

void test(
  "a page becomes a CV with nothing the page does not say, and an answer adds to it",
  LIMIT,
  async () => {
    const told: string[] = [];
    const app = await appIn(newFolder(), [FROM_PAGE, ASKS, FROM_ANSWER], told);
    await readsPage(app);
    const { review } = await reviewOf(app);
    assert.deepEqual(review.unsaid, ["Saved the company."]);
    // Every new contact fact shows, and one a CV can do without may be left out.
    assert.deepEqual(review.contact, [
      { field: "fullName", choices: ["Rana Example"] },
      { field: "email", choices: ["rana@example.com", ""] },
    ]);
    assert.equal(await app.workspace(loadProfile), undefined, "nothing is saved before the yes");
    const saved = await savePage(app);
    assert.ok(saved.kind === "saved" && saved.build === true);

    assert.equal((await stepOf(app)).kind, "offer");
    await app.build.ask(app.agent());
    const asked = await stepOf(app);
    assert.ok(asked.kind === "question");
    assert.deepEqual(
      asked.asks.map(({ about }) => about),
      ["reach", "gap"],
    );
    app.build.answer({ at: 0, answer: null });
    app.build.answer({ at: 1, answer: ANSWER });
    assert.ok(app.build.send(app.agent()));
    const { review: added } = await reviewOf(app);
    assert.deepEqual([added.cvs, added.contact], [[], []]);
    const [entry] = added.groups.flatMap(({ entries }) => entries);
    assert.equal(entry?.text, "wrote the help pages people read first");
    await app.kept.save({ cvs: [], contact: {}, keep: [entry?.id ?? ""] });

    const { step, from, cv } = await app.build.get();
    assert.deepEqual([step.kind, from, cv?.name], ["done", null, "Support"]);
    const [cvs, entries] = await Promise.all([app.workspace(listCvs), app.workspace(listEntries)]);
    assert.equal(cvs.length, 1, "the answers make no second CV");
    assert.deepEqual(
      cvs[0]?.entryIds,
      entries.map(({ id }) => id),
    );
    assert.equal(entries[1]?.roleId, entries[0]?.id, "the line stands under the job it is about");

    // The turn that asks knows no name or contact detail, and no turn is told an address.
    assert.ok(told[1] && !/Rana|rana@example/u.test(told[1]));
    assert.ok(told.every((task) => !task.includes("https://")));
  },
);

void test("a contact detail the person leaves out is not saved", LIMIT, async () => {
  const app = await appIn(newFolder(), [FROM_PAGE]);
  await readsPage(app);
  await reviewOf(app);
  await app.kept.save({
    cvs: [{ file: SITE, name: "Support", title: "" }],
    contact: { fullName: "Rana Example", email: "" },
    keep: [],
  });
  assert.equal((await app.workspace(loadProfile))?.email, null);
});

void test(
  "a closed app keeps the page, the review with its changes, and then the questions",
  LIMIT,
  async () => {
    const folder = newFolder();
    const first = await appIn(folder, [FROM_PAGE]);
    await readsPage(first);
    const { id } = await reviewOf(first);
    first.kept.keep({ review: id, field: "cv-0-name", value: "Help desk" });
    assert.equal(first.kept.loses(), undefined, "a quit loses nothing, so it asks nothing");
    await first.closes();

    const second = await appIn(folder, [ASKS]);
    assert.equal((await stepOf(second)).kind, "import");
    assert.equal((await reviewOf(second)).values["cv-0-name"], "Help desk");
    await savePage(second);
    await second.build.ask(second.agent());
    second.build.answer({ at: 0, answer: "rana@example.com, 020 7946 0000" });
    await second.closes();

    const third = await appIn(folder, []);
    const step = await stepOf(third);
    assert.ok(step.kind === "question" && step.at === 1);
    assert.equal(third.kept.status() ?? third.build.status(), "build");
  },
);

void test(
  "a run that finds nothing keeps the page, for another try or more pages",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), [[], FROM_PAGE]);
    await readsPage(app);
    while (app.kept.status() === "reading") await new Promise((next) => setImmediate(next));
    assert.equal((await app.kept.open(null)).phase.kind, "answered");
    await app.kept.find();
    assert.equal((await reviewOf(app)).review.cvs.length, 1);
    // Out of the import again, the pages are where the person had them read.
    app.kept.startOver("review");
    app.kept.startOver("files");
    const step = await stepOf(app);
    assert.ok(step.kind === "page" && step.parts.length === 1);
  },
);

void test("a review of the person's own files is never pushed aside", LIMIT, async () => {
  const app = await appIn(newFolder(), [
    [propose(FILE, { entries: [{ ...ROLE, files: [FILE] }] })],
  ]);
  app.build.start({ start: "page", from: null });
  await app.build.read({ agreed: { address: ADDRESS, to: { provider: "codex", model: null } } });
  await app.kept.change((files) => files.add([{ name: FILE, bytes: BYTES }]));
  await app.kept.find();
  assert.equal(app.build.send(app.agent()), false);
  assert.equal(app.build.start({ start: "nothing", from: null }), false);
  assert.equal((await reviewOf(app)).review.cvs[0]?.file, FILE);
  assert.equal(app.kept.loses(), "review", "a quit still asks before it loses a file's review");
});

void test(
  "the agent that finds no gap ends it, and so does a person who skips every question",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), [
      FROM_PAGE,
      [{ name: "ac_cv_ask", arguments: { questions: [] } }],
    ]);
    await readsPage(app);
    await reviewOf(app);
    await savePage(app);
    await app.build.ask(app.agent());
    const step = await stepOf(app);
    assert.ok(step.kind === "question" && step.asks.length === 1, "it has no phone number yet");
    app.build.answer({ at: 0, answer: null });
    assert.equal((await stepOf(app)).kind, "done");
  },
);
