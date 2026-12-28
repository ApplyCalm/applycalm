// A CV built with the agent from the person's page or their answers, through the import's own run,
// review and Save, on real SQLite with a scripted AI (ARCHITECTURE §7, step 1). Made-up data only
// (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { listEntries, loadProfile } from "@applycalm/core/profile";
import {
  ADDRESS,
  appIn,
  asksFor,
  DID,
  FROM_PAGE,
  newFolder,
  NO_CONTACT,
  PAGE_SAVE,
  pageOf,
  propose,
  ranOut,
  readsPage,
  reviewOf,
  ROLE,
  savesPage,
  SITE,
  stepOf,
} from "./cv-build-setup.ts";
import { BYTES, FILE, LIMIT } from "./kept-import.ts";

const ASKS = asksFor(DID);
const ANSWER = "I wrote the help pages people read first";
const FROM_ANSWER = [
  propose("Your answers", {
    cv: { title: "", contact: NO_CONTACT },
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

void test(
  "a page becomes a CV with nothing the page does not say, and an answer adds to it",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), { turns: [FROM_PAGE, ASKS, FROM_ANSWER] });
    await readsPage(app);
    const { review } = await reviewOf(app);
    assert.deepEqual(review.unsaid, ["Saved the company."]);
    // Every new contact fact shows, and one a CV can do without may be left out.
    assert.deepEqual(review.contact, [
      { field: "fullName", choices: ["Rana Example"] },
      { field: "email", choices: ["rana@example.com", ""] },
    ]);
    assert.equal(await app.workspace(loadProfile), undefined, "nothing is saved before the yes");
    const saved = await app.kept.save(PAGE_SAVE);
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
    assert.equal(app.build.send(app.agent()), "sent");
    const { review: added } = await reviewOf(app);
    assert.deepEqual([added.cvs, added.contact], [[], []]);
    assert.deepEqual(added.unsaid, [], "the job's own dates are no omission");
    const [entry] = added.groups.flatMap(({ entries }) => entries);
    assert.equal(entry?.text, "wrote the help pages people read first");
    await app.kept.save({ cvs: [], contact: {}, keep: [entry?.id ?? ""] });

    const { step, from, cv } = await app.build.get(null);
    assert.deepEqual([step.kind, from, cv?.name], ["done", null, "Support"]);
    const [cvs, entries] = await Promise.all([app.workspace(listCvs), app.workspace(listEntries)]);
    assert.equal(cvs.length, 1, "the answers make no second CV");
    assert.deepEqual(
      cvs[0]?.entryIds,
      entries.map(({ id }) => id),
    );
    assert.equal(entries[1]?.roleId, entries[0]?.id, "the line stands under the job it is about");

    // The turn that asks knows no name or contact detail, and no turn is told an address.
    const { told } = app;
    assert.ok(told[1] && !/Rana|rana@example/u.test(told[1]));
    assert.ok(told.every((task) => !task.includes("https://")));
  },
);

void test("a contact detail the person leaves out is not saved", LIMIT, async () => {
  const app = await appIn(newFolder(), { turns: [FROM_PAGE] });
  await readsPage(app);
  await reviewOf(app);
  await app.kept.save({
    cvs: [{ file: SITE, name: "Support", title: "" }],
    contact: { fullName: "Rana Example", email: "" },
    keep: ["orchard"],
  });
  assert.equal((await app.workspace(loadProfile))?.email, null);
});

void test(
  "a closed app keeps the page, the review with its changes, and then the questions",
  LIMIT,
  async () => {
    const folder = newFolder();
    const first = await appIn(folder, { turns: [FROM_PAGE] });
    await readsPage(first);
    const { id } = await reviewOf(first);
    first.kept.keep({ review: id, field: "cv-0-name", value: "Help desk" });
    await first.closes();
    assert.equal(first.kept.loses(), undefined, "a quit loses nothing, so it asks nothing");

    const second = await appIn(folder, { turns: [ASKS] });
    assert.equal((await stepOf(second)).kind, "import");
    assert.equal((await reviewOf(second)).values["cv-0-name"], "Help desk");
    await second.kept.save(PAGE_SAVE);
    await second.build.ask(second.agent());
    second.build.answer({ at: 0, answer: "rana@example.com, 020 7946 0000" });
    await second.closes();

    const third = await appIn(folder, { turns: [] });
    const step = await stepOf(third);
    assert.ok(step.kind === "question" && step.at === 1);
    assert.equal(third.kept.status() ?? third.build.status(), "build");
  },
);

void test(
  "a run that finds nothing keeps the page, for another try or more pages",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), { turns: [[], FROM_PAGE] });
    await readsPage(app);
    await ranOut(app);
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
  const app = await appIn(newFolder(), {
    turns: [[propose(FILE, { entries: [{ ...ROLE, files: [FILE] }] })]],
  });
  app.build.start({ start: "page", from: null });
  await app.build.read({ agreed: { address: ADDRESS, to: { provider: "codex", model: null } } });
  await app.kept.change((files) => files.add([{ name: FILE, bytes: BYTES }]));
  await app.kept.find();
  assert.equal(app.build.send(app.agent()), "importOpen");
  assert.equal(app.build.start({ start: "nothing", from: null }), false);
  assert.equal((await reviewOf(app)).review.cvs[0]?.file, FILE);
  assert.equal(app.kept.loses(), "review", "a quit still asks before it loses a file's review");
});

void test("an agent that finds no gap ends it and says so", LIMIT, async () => {
  const every =
    "Rana Example\nSupport engineer at Orchard Lane, 2021\nrana@example.com\n+44 20 7946 0000";
  const reach = { ...NO_CONTACT, fullName: "Rana Example", email: "rana@example.com" };
  const contact = { ...reach, phone: "+44 20 7946 0000" };
  const app = await appIn(newFolder(), {
    turns: [[propose(SITE, { cv: { contact }, entries: [ROLE] })], asksFor()],
    page: pageOf(every),
  });
  await readsPage(app);
  await reviewOf(app);
  await app.kept.save({ ...PAGE_SAVE, contact: { ...PAGE_SAVE.contact, phone: contact.phone } });
  await app.build.ask(app.agent());
  assert.deepEqual(await stepOf(app), { kind: "done", none: true, leftOut: 1 });
});

void test("a person who skips every question is done", LIMIT, async () => {
  const app = await appIn(newFolder(), { turns: [FROM_PAGE, asksFor()] });
  await savesPage(app);
  await app.build.ask(app.agent());
  const step = await stepOf(app);
  assert.ok(step.kind === "question" && step.asks.length === 1, "it has no phone number yet");
  app.build.answer({ at: 0, answer: null });
  assert.equal((await stepOf(app)).kind, "done");
});
