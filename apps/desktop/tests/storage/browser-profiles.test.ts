// Which browser profile each application is in, and what becomes of its folder (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { profileFolder } from "@applycalm/browser-engine/browser-profiles";
import {
  addApplication,
  type ApplicationStatus,
  listApplications,
} from "@applycalm/core/applications";
import { renameApplication } from "@applycalm/core/threads";
import { Effect } from "effect";
import { SqlClient, SqlError } from "effect/sql";
import { browserProfiles } from "../../src/main/browser-profiles.ts";
import { forkSteps } from "../../src/main/fork-steps.ts";
import { settingsKeeper } from "../../src/main/settings-store.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { profilesOf } from "../../src/shared/browser-profiles.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

const all = testFolder("browser-profiles");
const WORK = "0f8fad5b-d9cb-469f-a165-70867728950e";
const LOST = "0f8fad5b-d9cb-469f-a165-70867728950f";

// Made-up data only (AGENTS.md, rule 8).
const job = (roleTitle: string, status: ApplicationStatus = "in_progress") => ({
  company: "Orchard Lane",
  roleTitle,
  location: null,
  sourceUrl: `https://orchard-lane.example/${encodeURIComponent(roleTitle)}`,
  status,
});

/** The profiles of an app started with `settings` on a data folder that has the folders of `on`. */
async function started(settings: Partial<Settings>, on: readonly string[] = []) {
  const data = mkdtempSync(join(all, "data-"));
  for (const id of on) {
    mkdirSync(profileFolder(data, id), { recursive: true });
    writeFileSync(join(profileFolder(data, id), "Cookies"), "made up");
  }
  const workspace = openWorkspace(join(data, "workspace"));
  const keeper = settingsKeeper(join(data, "settings.json"), {
    language: "en",
    appearance: "system",
    ...settings,
  });
  const failures: unknown[] = [];
  const profiles = await browserProfiles({
    data,
    workspace,
    settings: keeper,
    foundName: "Found",
    failed: (error) => failures.push(error),
  });
  const adds = (roleTitle: string, status?: ApplicationStatus) =>
    workspace(addApplication(job(roleTitle, status)));
  return { data, keeper, profiles, adds, failures, workspace };
}

const work = { browserProfiles: [{ id: WORK, name: "Work" }] };

void test("an application keeps the profile it was given, and a new one takes the default", async () => {
  const { profiles, adds } = await started(work);
  const [first, second] = [await adds("Designer"), await adds("Writer")];
  await profiles.give(first, WORK);
  assert.deepEqual(
    [profiles.of(first), profiles.of(second), profiles.of(undefined)],
    [WORK, "1", "1"],
  );
  await profiles.choose(WORK, false);
  assert.equal(
    profiles.of(second),
    "1",
    "no page of an application there moves to another profile",
  );
  assert.equal(profiles.of(undefined), WORK);
  assert.equal(profiles.of(await adds("Editor")), WORK);
  await assert.rejects(profiles.give(first, LOST));
});

void test("the profile given on New application goes to the one that begins next, and to no other", async () => {
  const { profiles } = await started(work);
  await profiles.give(undefined, WORK);
  assert.equal(profiles.of(undefined), WORK);
  const first = await profiles.adds(addApplication(job("Designer")));
  assert.deepEqual([profiles.of(first), profiles.of(undefined)], [WORK, "1"]);
  const second = await profiles.adds(addApplication(job("Writer")));
  assert.equal(profiles.of(second), "1");

  await profiles.give(undefined, WORK);
  await profiles.remove(WORK, () => Promise.resolve());
  assert.equal(profiles.of(undefined), WORK, "an application at work kept the profile");
  await profiles.give(first, "1");
  profiles.needs(WORK);
  await profiles.remove(WORK, () => Promise.resolve());
  assert.throws(() => profiles.needs(WORK), /no such browser profile/, "its data is not cleared");
  profiles.needs("1");
  const third = await profiles.adds(addApplication(job("Editor")));
  assert.equal(profiles.of(third), "1", "the profile given for it is gone");
});

void test("one saved from the page of another begins in its profile, and leaves the pick alone", async () => {
  const { profiles, adds } = await started(work);
  const [open, plain] = [await adds("Designer"), await adds("Writer")];
  await profiles.give(open, WORK);
  const saved = await profiles.adds(addApplication(job("Editor")), open);
  assert.equal(profiles.of(saved), WORK, "its page is signed in as the one it was saved from");
  await profiles.give(undefined, WORK);
  const other = await profiles.adds(addApplication(job("Painter")), plain);
  assert.deepEqual([profiles.of(other), profiles.of(undefined)], ["1", WORK]);
});

void test("one from a list begins in the list's profile, and leaves the pick to the list's page", async () => {
  const { profiles } = await started(work);
  await profiles.give(undefined, WORK);
  const starts = async (role: string) =>
    profiles.of(await profiles.adds(addApplication(job(role)), { profile: WORK }));
  assert.deepEqual([await starts("Editor"), await starts("Painter")], [WORK, WORK]);
  assert.equal(profiles.of(undefined), WORK);
  const plain = await profiles.adds(addApplication(job("Writer")), { profile: "1" });
  assert.deepEqual([profiles.of(plain), profiles.of(undefined)], ["1", WORK]);
  const gone = await profiles.adds(addApplication(job("Potter")), { profile: LOST });
  assert.equal(profiles.of(gone), "1", "a profile removed since gives way to the default");
});

/** An application whose CV is approved, in an app started with `work`, and the press that copies it. */
async function copied() {
  const app = await started(work);
  const { data, profiles, workspace } = app;
  const folder = join(data, "workspace");
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const now = Object.assign(() => true, { unsent: () => true });
  const { fork } = forkSteps(
    {
      workspace,
      copies: profiles.copies,
      changed: () => undefined,
      files: { folder },
      runs: { goingOn: () => false, working: () => false, stillCurrent: () => now },
    },
    () => assert.fail("nothing starts"),
  );
  return { ...app, folder, first, copy: async () => Number(await fork(String(first))) };
}

void test("a copy of an application opens in its profile at once, which then can't be removed", async () => {
  const { profiles, first, copy } = await copied();
  await profiles.give(first, WORK);
  assert.equal(profiles.of(await copy()), WORK);
  await profiles.give(first, "1");
  assert.equal(await profiles.remove(WORK, () => Promise.resolve()), "busy");
});

void test("the agent's tools write on a connection of their own while a copy is made", async () => {
  const { folder, first, copy } = await copied();
  const tools = openWorkspace(folder);
  await tools(listApplications);
  const seen = { over: false };
  const making = copy().finally(() => (seen.over = true));
  let written = 0;
  while (!seen.over) {
    written += 1;
    await tools(renameApplication(first, `Name ${String(written)}`));
    // The file a copy reads comes in between two writes.
    await new Promise((done) => setImmediate(done));
  }
  assert.ok(written > 0);
  assert.equal((await tools(listApplications)).length, 2);
  await making;
});

const byTrigger = (error: unknown) =>
  SqlError.isSqlError(error) && String(error.reason.cause).includes("made-up refusal");

void test("a copy whose profile can't be kept leaves no file, and the next one is made", async () => {
  const { profiles, workspace, folder, first, copy } = await copied();
  await profiles.give(first, WORK);
  const run = (made: string) =>
    workspace(Effect.flatMap(SqlClient.SqlClient, (sql) => sql.unsafe(made)));
  // Its feed is written before its files, so what comes after them is refused.
  await run(`CREATE TRIGGER refuse BEFORE INSERT ON application_profiles
    WHEN EXISTS (SELECT 1 FROM agent_runs WHERE application_id = NEW.application_id)
    BEGIN SELECT RAISE(ABORT, 'made-up refusal'); END`);
  await assert.rejects(copy(), byTrigger);
  assert.equal(readdirSync(join(folder, "applications")).length, 1);
  assert.equal((await workspace(listApplications)).length, 1);
  await run("DROP TRIGGER refuse");
  assert.equal(profiles.of(await copy()), WORK);
});

void test("a new application that could not be kept keeps the pick, and leaves no other", async () => {
  const { profiles, workspace } = await started(work);
  await profiles.give(undefined, WORK);
  const refused = new Error("The disk refused.");
  const failing = Effect.andThen(addApplication(job("Designer")), Effect.fail(refused));
  await assert.rejects(profiles.adds(failing), refused);
  assert.equal(profiles.of(undefined), WORK);
  const kept = await profiles.adds(addApplication(job("Designer")));
  assert.equal(profiles.of(kept), WORK);
  assert.equal((await workspace(listApplications)).length, 1);
});

void test("two that begin at once share no pick, and one that fails leaves a newer one alone", async () => {
  const { profiles } = await started({
    browserProfiles: [...work.browserProfiles, { id: LOST, name: "Third" }],
  });
  await profiles.give(undefined, WORK);
  const both = await Promise.all([
    profiles.adds(addApplication(job("Designer"))),
    profiles.adds(addApplication(job("Writer"))),
  ]);
  assert.deepEqual([...both, undefined].map(profiles.of), [WORK, "1", "1"]);

  await profiles.give(undefined, WORK);
  const refused = new Error("The disk refused.");
  const failing = profiles.adds(
    Effect.andThen(addApplication(job("Editor")), Effect.fail(refused)),
  );
  const newer = profiles.give(undefined, LOST);
  await assert.rejects(failing, refused);
  await newer;
  assert.equal(profiles.of(undefined), LOST);
});

void test("a change taken back leaves the application and the pick as they were", async () => {
  const { profiles, adds } = await started({
    browserProfiles: [...work.browserProfiles, { id: LOST, name: "Third" }],
  });
  const application = await adds("Designer");
  const back = await profiles.give(application, WORK);
  await back();
  assert.equal(profiles.of(application), "1");
  const backToNone = await profiles.give(undefined, WORK);
  await backToNone();
  await profiles.choose(LOST, false);
  assert.equal(profiles.of(undefined), LOST, "with no pick the new default counts");
});

void test("the page open on New application stays in the default its removed profile left it to", async () => {
  const { profiles } = await started({
    browserProfiles: [...work.browserProfiles, { id: LOST, name: "Third" }],
  });
  await profiles.give(undefined, WORK);
  await profiles.remove(WORK, () => Promise.resolve());
  await profiles.choose(LOST, true);
  assert.equal(profiles.of(undefined), "1", "a page opened there since keeps its sign-ins");
});

void test("a new default moves neither the page open on New application nor its pick", async () => {
  const { profiles } = await started({
    browserProfiles: [...work.browserProfiles, { id: LOST, name: "Third" }],
  });
  await profiles.choose(WORK, true);
  assert.equal(profiles.of(undefined), "1", "the page there keeps its sign-ins");
  const first = await profiles.adds(addApplication(job("Designer")));
  assert.deepEqual([profiles.of(first), profiles.of(undefined)], ["1", WORK]);
  await profiles.give(undefined, "1");
  await profiles.choose(LOST, false);
  assert.equal(profiles.of(undefined), "1", "what the person picked there stands");
  await profiles.adds(addApplication(job("Writer")));
  assert.equal(profiles.of(undefined), LOST);
  await profiles.choose(WORK, false);
  assert.equal(profiles.of(undefined), WORK, "with no page and no pick the new default counts");
});

void test("a profile the settings lost follows no later default", async () => {
  const { keeper, profiles, adds } = await started({
    browserProfiles: [...work.browserProfiles, { id: LOST, name: "Third" }],
  });
  const application = await adds("Designer");
  await profiles.give(application, LOST);
  await keeper.edit(() => ({ language: "en", appearance: "system", ...work }));
  assert.equal(profiles.of(application), "1");
  await profiles.choose(WORK, false);
  assert.equal(profiles.of(application), "1", "its page stays where it was open");
});

void test("a profile an application at work uses stays, whether it was given or is the default", async () => {
  const { data, keeper, profiles, adds, failures } = await started(work, [WORK]);
  const given = await adds("Designer");
  await profiles.give(given, WORK);
  const erased: string[] = [];
  const erase = async () => void erased.push("sites");
  assert.equal(await profiles.remove(WORK, erase), "busy");
  await profiles.give(given, "1");
  const sent = await adds("Writer", "applied");
  await profiles.give(sent, WORK);
  await profiles.choose(WORK, false);
  const plain = await adds("Editor");
  assert.deepEqual(await profiles.atWork(WORK), [
    { application: String(plain), name: "Editor, Orchard Lane" },
  ]);
  assert.equal(await profiles.remove(WORK, erase), "busy");
  assert.deepEqual([erased, existsSync(profileFolder(data, WORK))], [[], true]);

  await profiles.give(plain, "1");
  const saved = await profiles.remove(WORK, erase);
  assert.ok(saved !== "busy");
  assert.deepEqual(saved, keeper.current());
  assert.deepEqual(
    profilesOf(saved).map(({ id }) => id),
    ["1"],
  );
  assert.deepEqual([profiles.of(sent), profiles.of(undefined)], ["1", "1"]);
  assert.deepEqual([erased, existsSync(profileFolder(data, WORK))], [["sites"], false]);
  assert.deepEqual(failures, []);
});

void test("a removal whose files stay is reported, and its folder still goes", async () => {
  const { data, profiles, failures } = await started(work, [WORK]);
  const refused = new Error("The disk refused.");
  const saved = await profiles.remove(WORK, () => Promise.reject(refused));
  assert.ok(saved !== "busy");
  assert.deepEqual(saved.goneBrowserProfiles, [WORK], "so the next start looks again");
  assert.deepEqual([failures, existsSync(profileFolder(data, WORK))], [[refused], false]);
});

void test("a folder Chromium has files of open is no failure, and the next start deletes it", async () => {
  const { data, profiles, failures, keeper } = await started(work, [WORK]);
  // SQLite holds its file as Chromium does there, where Node would let it go.
  const open = new DatabaseSync(join(profileFolder(data, WORK), "Sites"));
  open.exec("CREATE TABLE sites (name TEXT)");
  try {
    await profiles.remove(WORK, () => Promise.resolve());
    assert.deepEqual(failures, []);
    // Only Windows keeps a folder that has an open file.
    assert.equal(existsSync(profileFolder(data, WORK)), process.platform === "win32");
    assert.deepEqual(keeper.current().goneBrowserProfiles, [WORK], "so the next start looks again");
  } finally {
    open.close();
  }
});

void test("a start deletes what a removal left, and names a profile the settings lost", async () => {
  const { data, keeper } = await started({ goneBrowserProfiles: [WORK] }, ["1", WORK, LOST]);
  assert.equal(existsSync(profileFolder(data, WORK)), false);
  assert.equal(existsSync(join(profileFolder(data, "1"), "Cookies")), true);
  assert.equal(existsSync(join(profileFolder(data, LOST), "Cookies")), true);
  assert.deepEqual(keeper.current().goneBrowserProfiles, []);
  assert.deepEqual(profilesOf(keeper.current()), [
    { id: "1", name: undefined },
    { id: LOST, name: "Found" },
  ]);
});
