// The browser profile the person gave each application (ARCHITECTURE §4.1).
import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Result } from "effect";
import { SqlClient } from "effect/sql";
import {
  applicationProfiles,
  applicationsAtWork,
  applicationsNamed,
  addedIn,
  forgetProfile,
  giveProfile,
  keepDefault,
} from "../src/application-profiles.ts";
import {
  addApplication,
  type ApplicationStatus,
  ApplicationNotFound,
  listApplications,
  type NewApplication,
} from "../src/applications.ts";
import { storageLayer } from "../src/storage.ts";
import { renameApplication } from "../src/threads.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const job = (at: number, status: ApplicationStatus = "in_progress"): NewApplication => ({
  company: "Orchard Lane",
  roleTitle: `Systems Designer ${at}`,
  location: "Remote",
  sourceUrl: `https://orchard-lane.example/jobs/${at}`,
  status,
});

const WORK = "3b0c1d7e-0000-4000-8000-000000000001";
const LOST = "3b0c1d7e-0000-4000-8000-000000000002";

void test("an application keeps the profile it was given, and has none before", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job(1));
        const other = yield* addApplication(job(2));
        const before = yield* applicationProfiles;
        yield* giveProfile(id, WORK);
        assert.deepEqual([...(yield* applicationProfiles)], [[id, WORK]]);
        yield* giveProfile(id, "1");
        return { id, other, before, after: yield* applicationProfiles };
      }),
    );
    assert.deepEqual([...seen.before], []);
    assert.deepEqual([...seen.after], [[seen.id, "1"]]);
  }));

void test("a new default leaves every application there is in the profile it was in", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const own = yield* addApplication(job(1));
        const plain = yield* addApplication(job(2));
        yield* giveProfile(own, WORK);
        yield* keepDefault("1", ["1", WORK]);
        const later = yield* addApplication(job(3));
        return { own, plain, later, profiles: yield* applicationProfiles };
      }),
    );
    assert.equal(seen.profiles.get(seen.own), WORK);
    assert.equal(seen.profiles.get(seen.plain), "1");
    assert.equal(seen.profiles.has(seen.later), false, "one added later is in the new default");
  }));

void test("one in a profile the settings lost stays in the default it had, as the default changes", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const lost = yield* addApplication(job(1));
        const own = yield* addApplication(job(2));
        yield* giveProfile(lost, LOST);
        yield* giveProfile(own, WORK);
        yield* keepDefault("1", ["1", WORK]);
        return { lost, own, profiles: yield* applicationProfiles };
      }),
    );
    assert.deepEqual(
      [seen.profiles.get(seen.lost), seen.profiles.get(seen.own)],
      ["1", WORK],
      "its pages open where they did before the change",
    );
  }));

void test("an application is added in its profile, or not at all", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addedIn(WORK, addApplication(job(1)));
        assert.deepEqual([...(yield* applicationProfiles)], [[id, WORK]]);
        const sql = yield* SqlClient.SqlClient;
        yield* sql`DROP TABLE application_profiles`;
        const failed = yield* Effect.flip(addedIn(WORK, addApplication(job(2))));
        return { id, failed, kept: yield* listApplications };
      }),
    );
    assert.match(inspect(seen.failed, { depth: 9 }), /no such table: application_profiles/);
    assert.deepEqual(
      seen.kept.map(({ id }) => id),
      [seen.id],
      "a second try adds no second one",
    );
  }));

void test("a removed profile leaves its applications in the default one", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const gone = yield* addApplication(job(1));
        const stays = yield* addApplication(job(2));
        yield* giveProfile(gone, WORK);
        yield* giveProfile(stays, "1");
        yield* forgetProfile(WORK);
        return { stays, profiles: yield* applicationProfiles };
      }),
    );
    assert.deepEqual([...seen.profiles], [[seen.stays, "1"]]);
  }));

void test("only the applications the agent works on are at work, by the person's own name", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const first = yield* addApplication(job(1));
        yield* addApplication(job(2, "applied"));
        const third = yield* addApplication(job(3, "needs_you"));
        yield* renameApplication(first, "The orchard one");
        return { first, third, atWork: yield* applicationsAtWork };
      }),
    );
    assert.deepEqual(
      new Map(seen.atWork.map(({ id, name, roleTitle }) => [id, name ?? roleTitle])),
      new Map([
        [seen.first, "The orchard one"],
        [seen.third, "Systems Designer 3"],
      ]),
    );
  }));

void test("the applications asked for are named also once they left work", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        yield* addApplication(job(1));
        const sent = yield* addApplication(job(2, "applied"));
        return { sent, named: yield* applicationsNamed([sent, 41]) };
      }),
    );
    assert.deepEqual(
      seen.named.map(({ id, roleTitle }) => [id, roleTitle]),
      [[seen.sent, "Systems Designer 2"]],
    );
  }));

void test("a profile for an application that is not there is refused", () =>
  inFolder(async (folder) => {
    const ended = await run(storageLayer(folder), Effect.result(giveProfile(41, WORK)));
    assert.ok(
      Result.isFailure(ended) && ended.failure instanceof ApplicationNotFound,
      String(ended),
    );
  }));
