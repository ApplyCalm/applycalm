// What a CV built with the agent keeps, files and forgets where something comes in between: a job My
// profile has, a removed CV, a save under way, a failed write, a new start (ARCHITECTURE §7, step 1).
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { draftOf } from "@applycalm/core/cv-drafts";
import { listCvs } from "@applycalm/core/cvs";
import { addEntry, listEntries } from "@applycalm/core/profile";
import { removeCv } from "@applycalm/core/remove-cv";
import { ProviderNotConfirmed } from "@applycalm/harness-bridge/codex/lockdown";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import type { Workspace } from "../../src/main/workspace.ts";
import {
  type App,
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
  readsPart,
  reviewOf,
  ROLE,
  savesPage,
  SITE,
  stepOf,
  turnOver,
} from "./cv-build-setup.ts";
import { BYTES, FILE, LIMIT } from "./kept-import.ts";

const ANSWERS = "Your answers";
const HELD = { useInCvs: true, roleId: null, skills: [], bullets: [], type: "role" } as const;
const entriesIn = ({ workspace }: App) => workspace(listEntries);

void test("Start again after a restart leaves nothing of the page on the disk", LIMIT, async () => {
  const folder = newFolder();
  const first = await appIn(folder, { turns: [FROM_PAGE] });
  await readsPage(first);
  first.kept.stop();
  await ranOut(first);
  await first.closes();

  const second = await appIn(folder);
  assert.equal((await stepOf(second)).kind, "import");
  await second.build.end();
  await second.closes();
  const left = Effect.all([draftOf("import"), draftOf("build")]);
  assert.deepEqual(await second.workspace(left), [undefined, undefined]);
  assert.equal((await stepOf(await appIn(folder))).kind, "start");
});

void test("a line about one of two jobs at an employer goes under that job", LIMIT, async () => {
  const answer = "As a Shop assistant I ran the children's corner.";
  const line = "ran the children's corner";
  const app = await appIn(newFolder(), {
    turns: [
      FROM_PAGE,
      asksFor(DID),
      [
        propose(ANSWERS, {
          cv: { title: "", contact: NO_CONTACT },
          entries: [
            {
              ...ROLE,
              id: "shop",
              title: "Shop assistant",
              startDate: "2021",
              endDate: "2022",
              bullets: [line],
              files: [ANSWERS],
            },
          ],
        }),
      ],
    ],
  });
  const shop = { ...HELD, org: "Orchard Lane", title: "Shop assistant" };
  const id = await app.workspace(addEntry({ ...shop, startDate: "2021", endDate: "2022" }));
  await savesPage(app);
  await app.build.ask(app.agent());
  app.build.answer({ at: 0, answer: null });
  app.build.answer({ at: 1, answer });
  assert.equal(app.build.send(app.agent()), "sent");
  const { review } = await reviewOf(app);
  assert.deepEqual(
    review.groups.map(({ role, known, entries }) => [role, known, entries.map(({ text }) => text)]),
    [["Shop assistant", true, [line]]],
  );
  const keep = review.groups.flatMap(({ entries }) => entries.map((entry) => entry.id));
  await app.kept.save({ cvs: [], contact: {}, keep });
  const saved = (await entriesIn(app)).find(({ bullets }) => bullets.includes(line));
  assert.equal(saved?.roleId, id);
});

void test(
  "new lines of a job My profile has show under it, and the old ones do not",
  LIMIT,
  async () => {
    const text = [
      "Rana Example",
      "Support engineer at Orchard Lane, 2021",
      "Answered billing questions.",
      "Wrote the help pages.",
      "rana@example.com",
    ].join("\n");
    const bullets = ["Answered billing questions.", "Wrote the help pages."];
    const app = await appIn(newFolder(), {
      turns: [[propose(SITE, { entries: [{ ...ROLE, bullets }] })]],
      page: pageOf(text),
    });
    const job = { ...HELD, org: "Orchard Lane", title: "Support engineer", startDate: "2021" };
    const id = await app.workspace(
      addEntry({ ...job, endDate: null, bullets: ["Answered billing questions."] }),
    );
    await readsPage(app);
    const { review } = await reviewOf(app);
    const [group] = review.groups;
    assert.deepEqual(
      [group?.known, group?.entries.map((entry) => entry.text)],
      [true, ["Wrote the help pages."]],
    );
    const keep = group?.entries.map((entry) => entry.id) ?? [];
    await app.kept.save({ ...PAGE_SAVE, keep });
    const entries = await entriesIn(app);
    assert.equal(entries.length, 2, "the job is no second one");
    // The CV shows the job there was and its new line.
    const [cv] = await app.workspace(listCvs);
    assert.deepEqual(cv?.entryIds, [id, entries.find((one) => one.id !== id)?.id]);
  },
);

void test(
  "an end the page does not write is asked about, and is never taken for now",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), {
      turns: [[propose(SITE, { entries: [{ ...ROLE, endDate: "2023" }] })]],
    });
    await readsPage(app);
    const { review } = await reviewOf(app);
    assert.equal(review.groups[0]?.entries[0]?.askedEnd, "2023");
    assert.equal((await app.kept.save(PAGE_SAVE)).kind, "refused", "no answer, no save");
    await app.kept.save({ ...PAGE_SAVE, ends: [{ id: "orchard", end: "ended" }] });
    assert.equal((await entriesIn(app))[0]?.endDate, "2023");
  },
);

void test("the person names another year for an end the agent only thought", LIMIT, async () => {
  const app = await appIn(newFolder(), {
    turns: [[propose(SITE, { entries: [{ ...ROLE, endDate: "2024" }] })]],
  });
  await readsPage(app);
  await reviewOf(app);
  const saves = (id: string, end: string) =>
    app.kept.save({
      ...PAGE_SAVE,
      ends: [
        { id: "orchard", end: "ended" },
        { id, end },
      ],
    });
  assert.equal((await saves("nobody", "2023")).kind, "refused", "no such end was asked for");
  const says = (end: string) => app.kept.save({ ...PAGE_SAVE, ends: [{ id: "orchard", end }] });
  assert.equal((await says("2020")).kind, "refused", "it began in 2021");
  assert.equal((await says("2023")).kind, "saved");
  assert.equal((await entriesIn(app))[0]?.endDate, "2023");
});

void test(
  "an end the agent put before the start is refused, and another is taken",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), {
      turns: [[propose(SITE, { entries: [{ ...ROLE, endDate: "2020" }] })]],
    });
    await readsPage(app);
    await reviewOf(app);
    const says = (end: string) => app.kept.save({ ...PAGE_SAVE, ends: [{ id: "orchard", end }] });
    assert.equal((await says("ended")).kind, "refused", "it began in 2021");
    assert.deepEqual(await entriesIn(app), []);
    assert.equal((await says("2023")).kind, "saved");
    assert.equal((await entriesIn(app))[0]?.endDate, "2023");
  },
);

void test("a new job shows with a tick, and one that is off is not saved", LIMIT, async () => {
  const plain = { ...ROLE, bullets: [] };
  const helped = {
    ...plain,
    id: "help",
    type: "project",
    title: "Support engineer",
    bullets: ["Support engineer"],
  };
  const app = await appIn(newFolder(), { turns: [[propose(SITE, { entries: [plain] })]] });
  await readsPage(app);
  const { review } = await reviewOf(app);
  assert.deepEqual(
    review.groups[0]?.entries.map(({ id }) => id),
    ["orchard"],
  );
  await app.kept.save({ ...PAGE_SAVE, keep: [] });
  assert.deepEqual(await entriesIn(app), []);

  // A kept entry stands under its job, whose own lines stay out.
  const other = await appIn(newFolder(), {
    turns: [[propose(SITE, { entries: [plain, helped] })]],
  });
  await readsPage(other);
  await reviewOf(other);
  await other.kept.save({ ...PAGE_SAVE, keep: ["help"] });
  assert.deepEqual(
    (await entriesIn(other)).map(({ type }) => type),
    ["role", "project"],
  );
});

void test("a job kept out of CVs is told to no agent", LIMIT, async () => {
  const app = await appIn(newFolder(), { turns: [[]] });
  const secret = {
    ...HELD,
    org: "Kestrel Bank",
    title: "Clerk",
    startDate: "2015",
    endDate: "2016",
  };
  await app.workspace(addEntry({ ...secret, useInCvs: false }));
  app.build.start({ start: "nothing", from: null });
  for (const at of [0, 1, 2, 3]) app.build.answer({ at, answer: at === 1 ? "I sold books" : null });
  assert.equal(app.build.send(app.agent()), "sent");
  await ranOut(app);
  assert.ok(app.told[0]?.includes("I sold books") && !app.told[0].includes("Kestrel"));
});

/** A workspace whose work waits, or fails, once the test says so. */
function held() {
  const gate: { until?: Promise<void>; fails?: boolean } = {};
  const through =
    (workspace: Workspace): Workspace =>
    async (work) => {
      await gate.until;
      if (gate.fails) throw new Error("The disk is full");
      return workspace(work);
    };
  return { gate, through };
}

for (const fails of [false, true])
  void test(
    `Start again during a save that ${fails ? "fails" : "succeeds"} waits for it, and leaves nothing half done`,
    LIMIT,
    async () => {
      const { gate, through } = held();
      const app = await appIn(newFolder(), { turns: [FROM_PAGE], through });
      await readsPage(app);
      await reviewOf(app);
      await app.closes();
      const release = Promise.withResolvers<void>();
      gate.until = release.promise;
      const saving = app.kept.save(PAGE_SAVE).then(
        () => true,
        () => false,
      );
      let over = false;
      const ending = app.build.end().finally(() => (over = true));
      await turnOver();
      assert.equal(over, false, "it waits for the save");
      gate.fails = fails;
      release.resolve();
      assert.equal(await saving, !fails);
      await ending;
      gate.fails = false;
      assert.equal((await stepOf(app)).kind, "start", "no save brings the build back");
      assert.equal(app.kept.status(), null);
      assert.equal((await app.workspace(listCvs)).length, fails ? 0 : 1);
    },
  );

void test(
  "a quit waits for the write of a change, warns when it failed, and no more once the next is good",
  LIMIT,
  async () => {
    const { gate, through } = held();
    const app = await appIn(newFolder(), { turns: [FROM_PAGE], through });
    await readsPage(app);
    const { id } = await reviewOf(app);
    await app.closes();
    assert.equal(app.kept.loses(), undefined);
    gate.fails = true;
    app.kept.keep({ review: id, field: "cv-0-name", value: "Help" });
    assert.equal(app.kept.loses(), "review", "the write can still fail");
    await app.closes();
    assert.equal(app.kept.loses(), "review");
    assert.equal(app.heard.length, 1, "the person hears of it too");
    gate.fails = false;
    app.kept.keep({ review: id, field: "cv-0-name", value: "Help desk" });
    await app.closes();
    assert.equal(app.kept.loses(), undefined);
  },
);

void test("a page read before Start again lands in no new CV", LIMIT, async () => {
  const late = Promise.withResolvers<void>();
  const page = pageOf();
  let reads = 0;
  const app = await appIn(newFolder(), {
    page: {
      ...page,
      read: async () => {
        reads += 1;
        if (reads === 2) await late.promise;
        return page.read();
      },
    },
  });
  await readsPart(app);
  const reading = app.build.read({ agreed: null });
  await app.build.end();
  app.build.start({ start: "page", from: null });
  late.resolve();
  assert.deepEqual(await reading, { kind: "refused", why: "unreadable" });
  assert.deepEqual(await stepOf(app), { kind: "page", parts: [] });
});

void test(
  "answers about a CV that was removed meanwhile say so, and the facts stay",
  LIMIT,
  async () => {
    const line = "wrote the help pages";
    const app = await appIn(newFolder(), {
      turns: [
        FROM_PAGE,
        asksFor(DID),
        [
          propose(ANSWERS, {
            cv: { title: "", contact: NO_CONTACT },
            entries: [{ ...ROLE, id: "more", bullets: [line], files: [ANSWERS] }],
          }),
        ],
      ],
    });
    await savesPage(app);
    await app.build.ask(app.agent());
    app.build.answer({ at: 0, answer: null });
    app.build.answer({ at: 1, answer: `I ${line}` });
    app.build.send(app.agent());
    const { review } = await reviewOf(app);
    const [cv] = await app.workspace(listCvs);
    await app.workspace(removeCv(cv?.id ?? 0));
    const keep = review.groups.flatMap(({ entries }) => entries.map(({ id }) => id));
    const saved = await app.kept.save({ cvs: [], contact: {}, keep });
    assert.ok(saved.kind === "saved" && saved.cvs.length === 0);
    const state = await app.build.get(null);
    assert.deepEqual([state.step.kind, state.cv], ["done", null]);
    assert.ok((await entriesIn(app)).some(({ bullets }) => bullets.includes(line)));
  },
);

void test("a question about the provider goes as the person picks another AI", LIMIT, async () => {
  const address = "https://llm.example.com/v1";
  let turn = 0;
  const app = await appIn(newFolder(), {
    harness: () =>
      turn++ === 0
        ? fakeHarness(FROM_PAGE)
        : fakeHarness([], { fails: new ProviderNotConfirmed({ name: null, address }) }),
  });
  await savesPage(app);
  await app.build.ask(app.agent());
  const asked = await stepOf(app);
  assert.ok(asked.kind === "offer" && asked.ended?.kind === "provider");
  await app.use((now) => ({ ...now, cliModel: "claude/opus" }));
  assert.deepEqual(await stepOf(app), { kind: "offer" });
});

void test(
  "files the person chose and did not have read stay, and the page says why",
  LIMIT,
  async () => {
    const app = await appIn(newFolder());
    await readsPart(app);
    await app.kept.change((files) => files.add([{ name: FILE, bytes: BYTES }]));
    assert.equal(app.build.send(app.agent()), "importOpen");
    assert.deepEqual(
      app.kept.list().map(({ name }) => name),
      [FILE],
    );
    assert.equal((await stepOf(app)).kind, "page");
  },
);

void test("the CV is for what the newest way there named", LIMIT, async () => {
  const app = await appIn(newFolder());
  await readsPart(app);
  assert.equal((await app.build.get(null)).from, null, "application 7 is not there");
  assert.deepEqual((await app.build.get({ find: 3 })).from, { find: 3 });
  assert.deepEqual(
    (await app.build.get(null)).from,
    { find: 3 },
    "a visit for itself changes nothing",
  );
});
