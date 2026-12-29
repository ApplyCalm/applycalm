// What a CV built with the agent has again after a restart, and what comes late of one before it
// (ARCHITECTURE §7, step 1). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { listCvs } from "@applycalm/core/cvs";
import { addEntry, listEntries } from "@applycalm/core/profile";
import { removeCv } from "@applycalm/core/remove-cv";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { OwnPage } from "../../src/main/cv-own-page.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { PARTS_MAX } from "../../src/shared/cv-build.ts";
import {
  ADDRESS,
  type App,
  appIn,
  FROM_PAGE,
  newFolder,
  pageOf,
  ranOut,
  readsPage,
  readsPart,
  reviewOf,
  savesPage,
  stepOf,
  turnOver,
} from "./cv-build-setup.ts";
import { BYTES, LIMIT, working } from "./kept-import.ts";

/** Writes `skills` as the skills of every entry, whatever they are. */
const spoils = (skills: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE experience_items SET skills_json = ${skills}`;
  });

void test(
  "a review that can't be read as the app starts is there at the next start",
  LIMIT,
  async () => {
    const folder = newFolder();
    const first = await appIn(folder, { turns: [FROM_PAGE] });
    const entry = { type: "project", org: "", title: "Garden", bullets: [], skills: [] } as const;
    await first.workspace(
      addEntry({ ...entry, startDate: null, endDate: null, useInCvs: true, roleId: null }),
    );
    await readsPage(first);
    const { id } = await reviewOf(first);
    first.kept.keep({ review: id, field: "cv-0-name", value: "Help desk" });
    await first.closes();
    await first.workspace(spoils("no list"));
    await assert.rejects(appIn(folder));
    await first.workspace(spoils("[]"));
    assert.equal((await reviewOf(await appIn(folder))).values["cv-0-name"], "Help desk");
  },
);

void test("a page the agent has not read yet is there after each restart", LIMIT, async () => {
  const folder = newFolder();
  const first = await appIn(folder, { turns: [FROM_PAGE] });
  await readsPage(first);
  first.kept.stop();
  await ranOut(first);
  await first.closes();
  for (let start = 0; start < 2; start += 1) {
    const next = await appIn(folder);
    assert.equal((await stepOf(next)).kind, "import");
    await next.closes();
  }
});

/** Whether each part read was sent, as its page says. */
async function sentIn(app: App) {
  const step = await stepOf(app);
  return step.kind === "page" ? step.parts.map(({ sent }) => sent) : [];
}

void test("a page that was sent once is known as sent, after a restart too", LIMIT, async () => {
  const folder = newFolder();
  const app = await appIn(folder, { turns: [[]] });
  await readsPart(app);
  assert.deepEqual(await sentIn(app), [false]);
  app.build.send(app.agent());
  await ranOut(app);
  app.kept.startOver("files");
  assert.deepEqual(await sentIn(app), [true]);
  await app.build.read({ agreed: null });
  assert.deepEqual(await sentIn(app), [true], "read again, it is the same page");
  await app.closes();
  assert.deepEqual(await sentIn(await appIn(folder)), [true]);
});

void test("a page that went to no AI, as Settings name another, stays unsent", LIMIT, async () => {
  const folder = newFolder();
  const app = await appIn(folder, { turns: [[]] });
  await readsPart(app);
  const other = { provider: "claude", model: "claude/opus" } as const;
  assert.equal(app.build.send({ ...app.agent(), ...other }), "sent");
  await ranOut(app);
  const { phase } = await app.kept.open(null);
  assert.ok(phase.kind === "answered" && phase.result.kind === "agentChanged");
  assert.deepEqual(app.told, []);
  app.kept.startOver("files");
  assert.deepEqual(await sentIn(app), [false]);
  app.build.send(app.agent());
  await ranOut(app);
  app.build.send({ ...app.agent(), ...other });
  await ranOut(app);
  app.kept.startOver("files");
  assert.deepEqual(await sentIn(app), [true], "it went out once");
  await app.closes();
  assert.deepEqual(await sentIn(await appIn(folder)), [true]);
});

void test("a page is known as sent once the import's own page sends it", LIMIT, async () => {
  const folder = newFolder();
  const app = await appIn(folder, { turns: [[]] });
  await readsPart(app);
  const other = { provider: "claude", model: "claude/opus" } as const;
  app.build.send({ ...app.agent(), ...other });
  await ranOut(app);
  // The import's page now names the AI of Settings, and its button starts the run.
  await app.kept.find(app.agent());
  assert.equal(app.told.length, 1);
  app.kept.startOver("files");
  assert.deepEqual(await sentIn(app), [true]);
  await app.closes();
  assert.deepEqual(await sentIn(await appIn(folder)), [true]);
});

void test("a page whose run is stopped before it starts stays unsent", LIMIT, async () => {
  const { harness, atWork } = working();
  const app = await appIn(newFolder(), { harness });
  await readsPart(app);
  // The program that read their files is still at work, so the page's run waits for its end.
  await app.kept.change((files) => files.add([{ name: "cv.pdf", bytes: BYTES }]));
  void app.kept.find(app.agent());
  await atWork;
  app.kept.startOver("files");
  app.build.send(app.agent());
  app.kept.stop();
  await ranOut(app);
  app.kept.startOver("files");
  assert.deepEqual(await sentIn(app), [false]);
});

void test("a page whose run ends before the AI gets its task stays unsent", LIMIT, async () => {
  const folder = newFolder();
  const step: { atSort?: () => void } = {};
  const through =
    (workspace: Workspace): Workspace =>
    (effect) => {
      if (Object.is(effect, listEntries)) step.atSort?.();
      return workspace(effect);
    };
  const app = await appIn(folder, { turns: [[]], through });
  await readsPart(app);
  const goesOut = async () => {
    app.build.send(app.agent());
    await ranOut(app);
    app.kept.startOver("files");
    return [app.told.length, await sentIn(app)];
  };
  step.atSort = () => app.kept.stop();
  assert.deepEqual(await goesOut(), [0, [false]], "stopped while the run was set up");
  delete step.atSort;
  // The provider the person said yes to can't be read.
  const choice = join(folder, "codex-provider.json");
  await writeFile(choice, "damaged");
  assert.deepEqual(await goesOut(), [0, [false]]);
  await rm(choice);
  assert.deepEqual(await goesOut(), [1, [true]]);
});

void test("a CV with all the pages it takes says so before it asks or reads", LIMIT, async () => {
  let address = ADDRESS;
  let reads = 0;
  const page: OwnPage = {
    ...pageOf(),
    get address() {
      return address;
    },
    read: () => {
      reads += 1;
      return Promise.resolve({ address, title: "Rana Example", text: "Work", cut: false });
    },
  };
  const app = await appIn(newFolder(), { page });
  await readsPart(app);
  for (let at = 1; at < PARTS_MAX; at += 1) {
    address = `${ADDRESS}details/${at}/`;
    assert.equal((await app.build.read({ agreed: null })).kind, "read");
  }
  for (const other of [`${ADDRESS}details/more/`, "https://people.example.com/in/omar-example/"]) {
    address = other;
    assert.deepEqual(await app.build.read({ agreed: null }), { kind: "refused", why: "full" });
  }
  assert.equal(reads, PARTS_MAX);
  // One of its own pages takes its own place.
  address = ADDRESS;
  assert.deepEqual(await app.build.read({ agreed: null }), { kind: "read", again: true });
});

void test("a look at a removed CV that ends late leaves the next CV alone", LIMIT, async () => {
  const gate: { until?: Promise<void> } = {};
  const through =
    (workspace: Workspace): Workspace =>
    async (work) => {
      await gate.until;
      return workspace(work);
    };
  const app = await appIn(newFolder(), { turns: [FROM_PAGE], through });
  await savesPage(app);
  await app.closes();
  const release = Promise.withResolvers<void>();
  gate.until = release.promise;
  const asking = app.build.ask(app.agent());
  await turnOver();
  const [cv] = await app.workspace(listCvs);
  await app.workspace(removeCv(cv?.id ?? 0));
  await app.build.end();
  assert.ok(app.build.start({ start: "page", from: null }));
  release.resolve();
  await asking;
  assert.equal((await stepOf(app)).kind, "page");
});

void test(
  "a press that names another AI than Settings asks nothing and says so",
  LIMIT,
  async () => {
    const app = await appIn(newFolder(), { turns: [FROM_PAGE] });
    await savesPage(app);
    const other = { provider: "claude", model: "claude/opus" } as const;
    assert.equal(await app.build.ask({ ...app.agent(), ...other }), false);
    const step = await stepOf(app);
    assert.ok(step.kind === "offer" && step.ended?.kind === "agentChanged");
    assert.equal(app.told.length, 1);
  },
);
