import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";
import { inspect } from "node:util";
import { Effect, Layer } from "effect";
import { SqlClient, Statement } from "effect/sql";
import { TestClock } from "effect/testing";
import {
  addApplication,
  applicationFolder,
  ApplicationNotFound,
  applicationOf,
  type JobRecord,
  keepFoundLink,
  listApplications,
  type NewApplication,
  recordJob,
  sourceUrlOf,
} from "../src/applications.ts";
import { storageLayer } from "../src/storage.ts";
import { inFolder, plain, run } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";
import { wordsInTurkish } from "./turkish.ts";

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: NewApplication = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  location: "Remote",
  status: "in_progress",
};

// 2026-12-02 at 09:30 UTC, then an hour later, so each saved time is known.
const NOW = Date.UTC(2026, 11, 2, 9, 30);
const HOUR = 3_600_000;
const atTime = <A, E, R>(at: number, effect: Effect.Effect<A, E, R>) =>
  TestClock.setTime(at).pipe(Effect.andThen(effect));
const withClock = (folder: string) => Layer.merge(storageLayer(folder), TestClock.layer());

void test("an application keeps the job as given, and last changed when it was made", () =>
  inFolder(async (folder) => {
    const id = await run(withClock(folder), atTime(NOW, addApplication(KESTREL)));
    const at = new Date(NOW).toISOString();
    assert.deepEqual(await run(storageLayer(folder), listApplications), [
      {
        id,
        ...KESTREL,
        route: null,
        language: null,
        postingState: "unchecked",
        postingClosedAt: null,
        createdAt: at,
        updatedAt: at,
      },
    ]);
  }));

void test("a job not read yet keeps no company, role or place", () =>
  inFolder(async (folder) => {
    const unread = { ...KESTREL, company: null, roleTitle: null, location: null };
    await run(storageLayer(folder), addApplication(unread));
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.deepEqual([saved?.company, saved?.roleTitle, saved?.location], [null, null, null]);
  }));

void test("the list shows the application changed last first", () =>
  inFolder(async (folder) => {
    const saffron = { ...KESTREL, company: "Saffron Pay", roleTitle: "Product Engineer" };
    const older = await run(withClock(folder), atTime(NOW, addApplication(KESTREL)));
    const newer = await run(withClock(folder), atTime(NOW + HOUR, addApplication(saffron)));
    const rows = await run(storageLayer(folder), listApplications);
    assert.deepEqual(
      rows.map((row) => row.company),
      ["Saffron Pay", "Kestrel Maps"],
    );
    await run(withClock(folder), atTime(NOW + 2 * HOUR, recordJob(folder, older, JOB)));
    assert.deepEqual(
      (await run(storageLayer(folder), listApplications)).map(({ id }) => id),
      [older, newer],
    );
  }));

const insert = (status: string, route: string | null, postingState: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = new Date(NOW).toISOString();
    yield* sql`INSERT INTO applications ${sql.insert({
      status,
      route,
      posting_state: postingState,
      created_at: at,
      updated_at: at,
    })}`;
  });

void test("the table refuses a status, a route or a posting state outside §6.2's lists", () =>
  inFolder(async (folder) => {
    const fails = (effect: Effect.Effect<void, unknown, SqlClient.SqlClient>) =>
      assert.rejects(run(storageLayer(folder), effect), (error) =>
        /CHECK constraint failed/.test(inspect(error, { depth: 4 })),
      );
    await fails(insert("sent", null, "unchecked"));
    await fails(insert("inbox", "linkedin", "unchecked"));
    await fails(insert("inbox", null, "gone"));
    await run(storageLayer(folder), insert("inbox", "employer_site", "open"));
  }));

// The job as the agent read it (ac_job_record). Its fit comes later, with the CV proposal.
const JOB: JobRecord = {
  company: "Kestrel Maps",
  role: "Frontend Engineer, Maps",
  description: "# Frontend Engineer, Maps\n\nYou will build the map views of our planning app.",
  language: "en",
};
const UNREAD = { ...KESTREL, company: null, roleTitle: null, location: null };

/** What the table keeps of the job beyond the list's columns. */
const keptJob = (folder: string) =>
  run(
    storageLayer(folder),
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return plain(
        yield* sql`SELECT fit_summary_json AS fit, workspace_dir AS dir FROM applications ORDER BY id`,
      );
    }),
  );

void test("a recorded job keeps its company and role, no fit, and its description in job.md", () =>
  inFolder(async (folder) => {
    const id = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
    const dir = await run(withClock(folder), atTime(NOW + HOUR, recordJob(folder, id, JOB)));
    assert.equal(dir, join("applications", "2026-12-02-kestrel-maps-frontend-engineer-maps"));
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.deepEqual([saved?.company, saved?.roleTitle], [JOB.company, JOB.role]);
    assert.equal(saved?.updatedAt, new Date(NOW + HOUR).toISOString());
    assert.deepEqual(await keptJob(folder), [{ fit: null, dir }]);
    // The job leads the file as data, so the file holds no words of the interface.
    const head = JSON.stringify({ company: JOB.company, role: JOB.role });
    const jobPath = join(folder, dir, "job.md");
    assert.equal(readFileSync(jobPath, "utf8"), `---\n${head}\n---\n\n${JOB.description}\n`);
    assert.equal(statSync(jobPath).mode & 0o777, keptMode(0o600));
  }));

void test("a second record of the job replaces the first and keeps its folder", () =>
  inFolder(async (folder) => {
    const id = await run(storageLayer(folder), addApplication(UNREAD));
    const first = await run(storageLayer(folder), recordJob(folder, id, JOB));
    const again = { ...JOB, role: "Senior Frontend Engineer", description: "Lead the map views." };
    assert.equal(await run(storageLayer(folder), recordJob(folder, id, again)), first);
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.equal(saved?.roleTitle, "Senior Frontend Engineer");
    const kept = readFileSync(join(folder, first, "job.md"), "utf8");
    assert.equal(
      kept,
      `---\n{"company":"Kestrel Maps","role":"Senior Frontend Engineer"}\n---\n\nLead the map views.\n`,
    );
  }));

void test("two applications for one job on one day each get a folder of their own", () =>
  inFolder(async (folder) => {
    const first = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
    const second = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
    const one = await run(storageLayer(folder), recordJob(folder, first, JOB));
    const other = await run(storageLayer(folder), recordJob(folder, second, JOB));
    assert.equal(other, `${one}-${second}`);
  }));

void test("a job gets a folder of its own when another one's name ends in its number", () =>
  inFolder(async (folder) => {
    const dirs: string[] = [];
    for (const role of ["Analyst", "Analyst 3", "Analyst"]) {
      const id = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
      dirs.push(await run(storageLayer(folder), recordJob(folder, id, { ...JOB, role })));
    }
    const first = join("applications", "2026-12-02-kestrel-maps-analyst");
    assert.deepEqual(dirs, [first, `${first}-3`, `${first}-3-2`]);
  }));

void test("a folder that is gone keeps its name for the application that had it", () =>
  inFolder(async (folder) => {
    const first = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
    const second = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
    const one = await run(storageLayer(folder), recordJob(folder, first, JOB));
    rmSync(join(folder, one), { recursive: true });
    const other = await run(storageLayer(folder), recordJob(folder, second, JOB));
    assert.equal(other, `${one}-${second}`);
  }));

void test("a numbered folder that is gone keeps its name too", () =>
  inFolder(async (folder) => {
    const dirs: string[] = [];
    for (const role of ["Analyst", "Analyst 3", "Analyst"]) {
      const id = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
      dirs.push(await run(storageLayer(folder), recordJob(folder, id, { ...JOB, role })));
      if (role === "Analyst 3") rmSync(join(folder, dirs.at(-1) ?? "none"), { recursive: true });
    }
    assert.equal(dirs.at(-1), `${dirs[0] ?? ""}-3-2`);
  }));

/** `dir` as the other systems write it. */
const elsewhere = (dir: string) => dir.replaceAll(sep, sep === "/" ? "\\" : "/");

void test("a folder that is gone keeps its name with the separator of another system too", () =>
  inFolder(async (folder) => {
    const [first, second, third] = [
      await run(withClock(folder), atTime(NOW, addApplication(UNREAD))),
      await run(withClock(folder), atTime(NOW, addApplication(UNREAD))),
      await run(withClock(folder), atTime(NOW, addApplication(UNREAD))),
    ];
    const one = await run(storageLayer(folder), recordJob(folder, first, JOB));
    const numbered = `${one}-${third}`;
    const holds = (id: number, dir: string) =>
      run(
        storageLayer(folder),
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          yield* sql`UPDATE applications SET workspace_dir = ${dir} WHERE id = ${id}`;
        }),
      );
    await holds(first, elsewhere(one));
    await holds(second, elsewhere(numbered));
    rmSync(join(folder, one), { recursive: true });
    const other = await run(storageLayer(folder), recordJob(folder, third, JOB));
    assert.equal(other, `${numbered}-2`);
  }));

void test("a job in Arabic keeps its letters in the folder's name", () =>
  inFolder(async (folder) => {
    const id = await run(withClock(folder), atTime(NOW, addApplication(UNREAD)));
    const arabic = { ...JOB, company: "بستان البرتقال", role: "مهندس دعم / فني" };
    const dir = await run(storageLayer(folder), recordJob(folder, id, arabic));
    assert.equal(dir, join("applications", "2026-12-02-بستان-البرتقال-مهندس-دعم-فني"));
  }));

void test("a record for an application that is not there fails, and writes nothing", () =>
  inFolder(async (folder) => {
    await assert.rejects(run(storageLayer(folder), recordJob(folder, 7, JOB)), (error) =>
      /ApplicationNotFound/.test(inspect(error, { depth: 4 })),
    );
    assert.equal(existsSync(join(folder, "applications")), false);
    assert.deepEqual(await keptJob(folder), []);
  }));

void test("a recorded job replaces the company and role the person typed, as the owner chose", () =>
  inFolder(async (folder) => {
    const typed = { ...UNREAD, company: "Kestrel", roleTitle: "Frontend dev" };
    const id = await run(storageLayer(folder), addApplication(typed));
    await run(storageLayer(folder), recordJob(folder, id, JOB));
    const [saved] = await run(storageLayer(folder), listApplications);
    assert.deepEqual([saved?.company, saved?.roleTitle], [JOB.company, JOB.role]);
  }));

void test("an application has no folder until its job is recorded, then the record's folder", () =>
  inFolder(async (folder) => {
    const id = await run(storageLayer(folder), addApplication(KESTREL));
    assert.equal(await run(storageLayer(folder), applicationFolder(id)), null);
    const dir = await run(storageLayer(folder), recordJob(folder, id, JOB));
    assert.equal(await run(storageLayer(folder), applicationFolder(id)), dir);
    const missing = run(storageLayer(folder), Effect.flip(applicationFolder(id + 1)));
    assert.ok((await missing) instanceof ApplicationNotFound);
  }));

void test("one read gets a job link, including a link found after a search", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const named = await run(layer, addApplication({ ...KESTREL, sourceUrl: null }));
    const saved = await run(layer, addApplication({ ...KESTREL, status: "archived" }));
    assert.equal(await run(layer, sourceUrlOf(named)), null);
    const link = "https://maps.example/jobs/3";
    await run(layer, keepFoundLink(named, link));
    let reads = 0;
    const count: Statement.Transformer = (statement) => {
      reads += 1;
      return Effect.succeed(statement);
    };
    const read = Effect.provideService(sourceUrlOf(named), Statement.CurrentTransformer, count);
    assert.equal(await run(layer, read), link);
    assert.equal(reads, 1);
    assert.equal(await run(layer, sourceUrlOf(saved)), KESTREL.sourceUrl);
    const missing = await run(layer, Effect.flip(sourceUrlOf(saved + 1)));
    assert.ok(missing instanceof ApplicationNotFound);
    assert.equal(missing.id, saved + 1);
  }));

void test("a link a search found becomes the link of an application that had none, and replaces no link", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const found = "https://kestrelmaps.example/careers/frontend-maps";
    const named = await run(layer, addApplication({ ...KESTREL, sourceUrl: null }));
    const pasted = await run(layer, addApplication(KESTREL));
    await run(layer, keepFoundLink(named, found));
    await run(layer, keepFoundLink(pasted, found));
    const kept = await run(layer, listApplications);
    const links = new Map(kept.map((row) => [row.id, row.sourceUrl]));
    assert.deepEqual([links.get(named), links.get(pasted)], [found, KESTREL.sourceUrl]);
    const missing = run(layer, Effect.flip(keepFoundLink(pasted + 1, found)));
    assert.ok((await missing) instanceof ApplicationNotFound);
  }));

void test("a record whose job file cannot take its place keeps the row as it was", () =>
  inFolder(async (folder) => {
    const id = await run(storageLayer(folder), addApplication(UNREAD));
    const dir = await run(storageLayer(folder), recordJob(folder, id, JOB));
    // A folder with a file in it, which no file can take the place of.
    const file = join(folder, dir, "job.md");
    rmSync(file);
    mkdirSync(file);
    writeFileSync(join(file, "notes.md"), "The person's notes");
    const before = await run(storageLayer(folder), listApplications);
    const again = { ...JOB, company: "Willow Row", language: "de" };
    await assert.rejects(run(storageLayer(folder), recordJob(folder, id, again)), {
      syscall: "rename",
      dest: file,
    });
    assert.deepEqual(await run(storageLayer(folder), listApplications), before);
  }));

void test("a link names the application that started from it, the one changed last of two", () =>
  inFolder(async (folder) => {
    const link = KESTREL.sourceUrl ?? "";
    const { none, first, second, found, changed } = await run(
      withClock(folder),
      Effect.gen(function* () {
        const before = yield* applicationOf(link);
        const [one, two] = [
          yield* atTime(NOW, addApplication(KESTREL)),
          yield* atTime(NOW + HOUR, addApplication(KESTREL)),
        ];
        const other = { ...KESTREL, sourceUrl: `${link}?page=2` };
        yield* atTime(NOW + 2 * HOUR, addApplication(other));
        const latest = yield* applicationOf(link);
        yield* atTime(NOW + 3 * HOUR, recordJob(folder, one, JOB));
        const now = yield* applicationOf(link);
        return { none: before, first: one, second: two, found: latest, changed: now };
      }),
    );
    assert.equal(none, undefined);
    assert.notEqual(first, second);
    assert.equal(found, second);
    assert.equal(changed, first);
  }));

void test("a computer set to Turkish gives an application the folder any other gives it", () => {
  assert.match(wordsInTurkish().dir, /-indigo-api-مهندس$/);
});
