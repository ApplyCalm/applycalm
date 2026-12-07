import assert from "node:assert/strict";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";
import {
  addEntry,
  type Entry,
  EntryNotFound,
  listEntries,
  loadProfile,
  type Profile,
  saveProfile,
  updateEntry,
} from "../src/profile.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const PROFILE: Profile = {
  fullName: "Rana Example",
  headline: "Support engineer who writes the help pages",
  notice: "One month",
  languages: ["Arabic", "English"],
  email: "rana@example.com",
  phone: null,
  location: "Alexandria",
  links: ["https://example.com/rana"],
  workAuthorization: ["Can work in Egypt without a visa"],
  preferences: { remote: "yes" },
};

const ROLE: Entry = {
  type: "role",
  org: "Orchard Lane",
  title: "Support Engineer",
  startDate: "2023-04",
  endDate: null,
  bullets: ["Answered 40 tickets a week about the billing page"],
  skills: ["SQL", "Zendesk"],
  useInCvs: true,
  roleId: null,
};

const STUDY: Entry = {
  type: "education",
  org: "Example University",
  title: "BSc Computer Science",
  startDate: "2017",
  endDate: "2021",
  bullets: [],
  skills: [],
  useInCvs: true,
  roleId: null,
};

const PRIZE: Entry = {
  type: "achievement",
  org: "Orchard Lane",
  title: "Support person of the year",
  startDate: null,
  endDate: null,
  bullets: [],
  skills: [],
  useInCvs: false,
  roleId: null,
};

// 2026-12-02 at 09:30 UTC, so a saved profile's time is known.
const NOW = Date.UTC(2026, 11, 2, 9, 30);
const atNow = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  TestClock.setTime(NOW).pipe(Effect.andThen(effect));

const count = (table: "candidate_profile" | "experience_items") =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* sql<{ n: number }>`SELECT count(*) AS n FROM ${sql(table)}`;
    return rows[0]?.n;
  });

const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());

void test("there is no profile before the person saves one", () =>
  inFolder(async (folder) => {
    assert.equal(await run(storageLayer(folder), loadProfile), undefined);
  }));

void test("a saved profile is there after the folder is closed and opened again", () =>
  inFolder(async (folder) => {
    await run(withClock(folder), atNow(saveProfile(PROFILE)));
    const loaded = await run(storageLayer(folder), loadProfile);
    assert.deepEqual(loaded, { ...PROFILE, updatedAt: "2026-12-02T09:30:00.000Z" });
  }));

void test("saving the profile again changes the one profile, and its time", () =>
  inFolder(async (folder) => {
    await run(withClock(folder), saveProfile(PROFILE));
    const moved = { ...PROFILE, location: "Cairo", phone: "+20 100 000 0000" };
    await run(withClock(folder), atNow(saveProfile(moved)));
    const [loaded, rows] = await run(
      storageLayer(folder),
      Effect.all([loadProfile, count("candidate_profile")]),
    );
    assert.deepEqual(loaded, { ...moved, updatedAt: "2026-12-02T09:30:00.000Z" });
    assert.equal(rows, 1);
  }));

void test("entries come back newest first, and an entry with no date last", () =>
  inFolder(async (folder) => {
    const ids = await run(
      storageLayer(folder),
      Effect.all([addEntry(PRIZE), addEntry(STUDY), addEntry(ROLE)]),
    );
    const entries = await run(storageLayer(folder), listEntries);
    assert.deepEqual(entries, [
      { id: ids[2], ...ROLE },
      { id: ids[1], ...STUDY },
      { id: ids[0], ...PRIZE },
    ]);
  }));

// An entry with one date keeps it as its end (ARCHITECTURE §6.2), so it starts there too. The study
// ran from 2017 to 2021, so it comes after a 2019 entry only when entries sort by their start.
void test("an entry dated by its end alone comes back where that date puts it", () =>
  inFolder(async (folder) => {
    const shop = { ...ROLE, org: "Harbor Books", title: "Bookseller", startDate: null };
    const ended = { ...shop, endDate: "2019" };
    const ids = await run(
      storageLayer(folder),
      Effect.all([addEntry(PRIZE), addEntry(STUDY), addEntry(ended), addEntry(ROLE)]),
    );
    const entries = await run(storageLayer(folder), listEntries);
    assert.deepEqual(
      entries.map((entry) => entry.id),
      [ids[3], ids[2], ids[1], ids[0]],
    );
  }));

// The import reads a year alone as its January, so 2022 and 2022-01 start in the same month.
void test("a year alone sorts as its January, and the entry added first comes first", () =>
  inFolder(async (folder) => {
    const held = { ...ROLE, startDate: "2022" };
    const ended = { ...ROLE, title: "Support Lead", startDate: null, endDate: "2022-01" };
    const ids = await run(storageLayer(folder), Effect.all([addEntry(held), addEntry(ended)]));
    const entries = await run(storageLayer(folder), listEntries);
    assert.deepEqual(
      entries.map((entry) => entry.id),
      ids,
    );
  }));

void test("the table refuses an entry of a kind §6.2 does not name", () =>
  inFolder(async (folder) => {
    const hobby = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        INSERT INTO experience_items (type, org, title, verified_bullets_json, skills_json)
        VALUES (${"hobby"}, ${"Chess club"}, ${"Member"}, ${"[]"}, ${"[]"})
      `;
    });
    await assert.rejects(run(storageLayer(folder), hobby), (error) =>
      /CHECK constraint failed/.test(inspect(error, { depth: 4 })),
    );
    assert.equal(await run(storageLayer(folder), count("experience_items")), 0);
  }));

void test("a date that is not a year, or a year and a month, is refused", () =>
  inFolder(async (folder) => {
    for (const startDate of ["2023-4", "April 2023", "2023-13", "2023-04-01"]) {
      await assert.rejects(
        run(storageLayer(folder), addEntry({ ...ROLE, startDate })),
        /Expected a string matching/,
        startDate,
      );
    }
    assert.equal(await run(storageLayer(folder), count("experience_items")), 0);
  }));

void test("a profile whose saved lists were damaged fails to load, with no stand-in", () =>
  inFolder(async (folder) => {
    await run(withClock(folder), saveProfile(PROFILE));
    const damage = Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE candidate_profile SET links_json = ${"[unclosed"}`;
    });
    await run(storageLayer(folder), damage);
    await assert.rejects(
      run(storageLayer(folder), loadProfile),
      /Expected a valid JSON string\n  at \["links"\]/,
    );
  }));

void test("editing an entry changes it in place, with its id, and leaves the others", () =>
  inFolder(async (folder) => {
    const [role, prize] = await run(
      storageLayer(folder),
      Effect.all([addEntry(ROLE), addEntry(PRIZE)]),
    );
    const edited: Entry = {
      ...ROLE,
      title: "Senior Support Engineer",
      bullets: ["Wrote the help pages for the billing page"],
      useInCvs: false,
    };
    await run(storageLayer(folder), updateEntry(role, edited));
    assert.deepEqual(await run(storageLayer(folder), listEntries), [
      { id: role, ...edited },
      { id: prize, ...PRIZE },
    ]);
  }));

void test("editing an entry that is not there fails, and adds nothing", () =>
  inFolder(async (folder) => {
    const missing = await run(storageLayer(folder), Effect.flip(updateEntry(7, ROLE)));
    assert.deepEqual(missing, new EntryNotFound({ id: 7 }));
    assert.equal(await run(storageLayer(folder), count("experience_items")), 0);
  }));

void test("an entry keeps the job it was saved under, by the job's id", () =>
  inFolder(async (folder) => {
    const [first, second] = await run(
      storageLayer(folder),
      Effect.all([addEntry(ROLE), addEntry({ ...ROLE, title: "Senior Support Engineer" })]),
    );
    const help: Entry = { ...PRIZE, type: "project", title: "Help pages", roleId: second };
    const id = await run(storageLayer(folder), addEntry(help));
    const entries = await run(storageLayer(folder), listEntries);
    assert.deepEqual(
      entries.find((entry) => entry.id === id),
      { id, ...help },
    );
    assert.notEqual(first, second);
  }));

void test("an entry cannot point at a job that is not there", () =>
  inFolder(async (folder) => {
    await assert.rejects(run(storageLayer(folder), addEntry({ ...PRIZE, roleId: 99 })), (error) =>
      /FOREIGN KEY constraint failed/.test(inspect(error, { depth: 4 })),
    );
  }));

void test("the id an edit names is the row it changes, whatever id the entry carries", () =>
  inFolder(async (folder) => {
    const [role, prize] = await run(
      storageLayer(folder),
      Effect.all([addEntry(ROLE), addEntry(PRIZE)]),
    );
    const [, stored] = await run(storageLayer(folder), listEntries);
    const other = { ...PRIZE, id: prize, title: "Support person of the decade" };
    assert.equal(stored?.id, prize);
    await run(storageLayer(folder), updateEntry(role, other));
    const after = await run(storageLayer(folder), listEntries);
    assert.deepEqual(
      after.map((entry) => [entry.id, entry.title]),
      [
        [role, "Support person of the decade"],
        [prize, "Support person of the year"],
      ],
    );
  }));
