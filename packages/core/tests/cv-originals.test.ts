// A CV's own file: kept as the person gave it, sent until the CV changes, and gone with the CV.
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { CvNotFound, listCvs, updateCv } from "../src/cvs.ts";
import {
  keepOriginal,
  listOriginals,
  originalBytes,
  saveFilledProfile,
  sendOriginal,
  sweepOriginals,
  withOriginals,
} from "../src/cv-originals.ts";
import { deleteApplication } from "../src/delete.ts";
import { chooseCv, proposeCv } from "../src/fit.ts";
import { listEntries, saveProfile, updateEntry } from "../src/profile.ts";
import { removeCv } from "../src/remove-cv.ts";
import { atTime, failure, FIT, MINUTE, NOW, REASONS, recorded } from "./fit-job.ts";
import { inFolder } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";

// Made-up data only (AGENTS.md, rule 8).
const BYTES = new TextEncoder().encode("%PDF-1.7 a made-up CV");
const GIVEN = { name: "Rana Example: CV.pdf", kind: "pdf" as const, bytes: BYTES, hasText: true };
const PROFILE = {
  fullName: "Rana Example",
  headline: null,
  notice: null,
  languages: [],
  email: "rana@example.com",
  phone: null,
  location: "Leeds",
  links: [],
  workAuthorization: [],
  preferences: {},
};

/** Where the app wrote `original` in `folder`. */
const originalPath = (folder: string, { cv, file }: { cv: number; file: string }) =>
  join(folder, "cvs", String(cv), file);

const later = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  atTime(folder, NOW + MINUTE, effect);
const kept = async (folder: string, cv: number) =>
  (await later(folder, listOriginals(folder))).get(cv);
const goes = async (folder: string, cv: number) => (await kept(folder, cv))?.goes;

/** The workspace of `recorded`, with a file kept for the CV Maps. */
const withFile = async (folder: string) => {
  const made = await recorded(folder);
  await later(folder, saveProfile(PROFILE));
  await later(folder, withOriginals(folder, keepOriginal(folder, made.maps, GIVEN)));
  return made;
};

/** Saves the CV `id` as it is but for `change`. */
const change = (id: number, fields: { title?: string; name?: string; template?: string }) =>
  Effect.gen(function* () {
    const cv = (yield* listCvs).find((one) => one.id === id) ?? assert.fail();
    const { id: _id, lastUsedAt: _used, updatedAt: _at, ...rest } = cv;
    yield* updateCv(id, { ...rest, ...fields });
  });

void test("the file is kept byte for byte, for the person alone, and goes to employers", () =>
  inFolder(async (folder) => {
    const { maps, support } = await withFile(folder);
    const original = (await kept(folder, maps)) ?? assert.fail();
    assert.deepEqual(
      { ...original, digest: "" },
      {
        cv: maps,
        name: "Rana Example: CV.pdf",
        file: "Rana Example CV.pdf",
        kind: "pdf",
        size: BYTES.length,
        digest: "",
        hasText: true,
        goes: true,
      },
    );
    const path = originalPath(folder, original);
    assert.equal(path, join(folder, "cvs", String(maps), "Rana Example CV.pdf"));
    assert.deepEqual(new Uint8Array(readFileSync(path)), BYTES);
    assert.equal(statSync(path).mode & 0o777, keptMode(0o600));
    assert.deepEqual(await later(folder, originalBytes(folder, original)), BYTES);
    // A CV added before files were kept has none.
    assert.equal(await kept(folder, support), undefined);
  }));

void test("a CV the person changes no longer sends the file, and sends it again as it was", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    await later(folder, change(maps, { title: "Map engineer" }));
    assert.equal(await goes(folder, maps), false);
    await later(folder, change(maps, { title: "Frontend engineer" }));
    assert.equal(await goes(folder, maps), true);
    await later(folder, change(maps, { template: "modern" }));
    assert.equal(await goes(folder, maps), false);
    await later(folder, change(maps, { template: "clean-classic", name: "My maps CV" }));
    assert.equal(await goes(folder, maps), true);
  }));

void test("a fact of the profile the CV shows changes it", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    await later(folder, saveProfile({ ...PROFILE, headline: "Maps", notice: "One month" }));
    assert.equal(await goes(folder, maps), true);
    await later(folder, saveProfile({ ...PROFILE, links: ["https://rana.example.com"] }));
    assert.equal(await goes(folder, maps), false);
    await later(folder, saveProfile({ ...PROFILE, phone: "+44 20 7946 0000" }));
    assert.equal(await goes(folder, maps), false);
    await later(folder, saveProfile(PROFILE));
    const [entry] = await later(folder, listEntries);
    assert.ok(entry !== undefined);
    await later(folder, updateEntry(entry.id, { ...entry, bullets: ["Drew the maps"] }));
    assert.equal(await goes(folder, maps), false);
  }));

void test("filling what the profile lacked is no change to a CV, and changing a fact is", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    const filled = { ...PROFILE, phone: "+44 20 7946 0000", links: ["https://rana.example.com"] };
    await later(folder, saveFilledProfile(filled));
    assert.equal(await goes(folder, maps), true);
    await later(folder, saveFilledProfile({ ...filled, links: ["https://other.example.com"] }));
    assert.equal(await goes(folder, maps), false);
    await later(folder, saveFilledProfile(filled));
    await later(folder, saveFilledProfile({ ...filled, location: "York" }));
    assert.equal(await goes(folder, maps), false);
    // A file the person had stopped stays stopped.
    await later(folder, saveFilledProfile(filled));
    await later(folder, sendOriginal(maps, false));
    await later(
      folder,
      saveFilledProfile({ ...filled, links: [...filled.links, "x.example.com"] }),
    );
    assert.equal(await goes(folder, maps), false);
  }));

void test("the person chooses which file goes, also for a CV they changed", () =>
  inFolder(async (folder) => {
    const { maps, support } = await withFile(folder);
    await later(folder, sendOriginal(maps, false));
    assert.equal(await goes(folder, maps), false);
    await later(folder, change(maps, { title: "Map engineer" }));
    await later(folder, sendOriginal(maps, true));
    assert.equal(await goes(folder, maps), true);
    assert.deepEqual(
      await failure(folder, sendOriginal(support, true)),
      new CvNotFound({ id: support }),
    );
  }));

void test("a file that is gone, changed or replaced by a link is no longer the person's file", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    const original = (await kept(folder, maps)) ?? assert.fail();
    const path = originalPath(folder, original);
    writeFileSync(path, "%PDF-1.7 a changed CV");
    assert.equal(await kept(folder, maps), undefined);
    rmSync(path);
    assert.equal(await kept(folder, maps), undefined);
    const sibling = new TextEncoder().encode("%PDF-1.7 separate file");
    writeFileSync(join(folder, "elsewhere.pdf"), sibling);
    symlinkSync(join(folder, "elsewhere.pdf"), path);
    assert.equal(await kept(folder, maps), undefined);
    // Adding the file again keeps it anew, and leaves what the link led to as it was.
    await later(folder, withOriginals(folder, keepOriginal(folder, maps, GIVEN)));
    assert.deepEqual(await later(folder, originalBytes(folder, original)), BYTES);
    assert.deepEqual(new Uint8Array(readFileSync(join(folder, "elsewhere.pdf"))), sibling);
    assert.equal(await goes(folder, maps), true);
  }));

void test("a copy that wrote the letters of the name in another way still holds the file", () =>
  inFolder(async (folder) => {
    const { maps } = await recorded(folder);
    const given = { ...GIVEN, name: "René.pdf".normalize("NFC") };
    await later(folder, withOriginals(folder, keepOriginal(folder, maps, given)));
    const original = (await kept(folder, maps)) ?? assert.fail();
    const path = originalPath(folder, original);
    renameSync(path, join(folder, "moved.pdf"));
    renameSync(join(folder, "moved.pdf"), path.normalize("NFD"));
    assert.deepEqual(await later(folder, originalBytes(folder, original)), BYTES);
    assert.equal(await goes(folder, maps), true);
  }));

void test("a name with a hidden mark between a letter and its accent still finds its file", () =>
  inFolder(async (folder) => {
    const { maps } = await recorded(folder);
    const name = `Jose${String.fromCodePoint(0x200d, 0x301)}.pdf`;
    await later(folder, withOriginals(folder, keepOriginal(folder, maps, { ...GIVEN, name })));
    assert.equal(await goes(folder, maps), true);
  }));

void test("a file that cannot be opened leaves the files of the other CVs as they are", () =>
  inFolder(async (folder) => {
    const { maps, support } = await withFile(folder);
    await later(folder, withOriginals(folder, keepOriginal(folder, support, GIVEN)));
    const path = originalPath(folder, (await kept(folder, maps)) ?? assert.fail());
    chmodSync(path, 0o000);
    assert.equal(await goes(folder, support), true);
    chmodSync(path, 0o600);
    assert.equal(await goes(folder, maps), true);
  }));

void test("a CV folder that is a link to another place is neither read nor cleared", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    renameSync(join(folder, "cvs"), join(folder, "elsewhere"));
    symlinkSync(join(folder, "elsewhere"), join(folder, "cvs"));
    assert.equal(await kept(folder, maps), undefined);
    await assert.rejects(later(folder, withOriginals(folder, keepOriginal(folder, maps, GIVEN))));
    const there = join(folder, "elsewhere", String(maps), "Rana Example CV.pdf");
    assert.deepEqual(new Uint8Array(readFileSync(there)), BYTES);
  }));

void test("a step that fails keeps neither the row nor the file", () =>
  inFolder(async (folder) => {
    const { maps } = await recorded(folder);
    const failing = keepOriginal(folder, maps, GIVEN).pipe(Effect.andThen(Effect.fail("stopped")));
    assert.equal(await failure(folder, withOriginals(folder, failing)), "stopped");
    assert.equal(await kept(folder, maps), undefined);
    assert.equal(existsSync(join(folder, "cvs", String(maps))), false);
  }));

const NEXT = { ...GIVEN, name: "Rana 2027.pdf", bytes: new TextEncoder().encode("%PDF-1.7 newer") };
const put = (dir: string, { name, bytes }: { name: string; bytes: Uint8Array }) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes);
};
const filesIn = (folder: string) =>
  readdirSync(join(folder, "cvs"), { recursive: true, encoding: "utf8" }).toSorted();

void test("another file takes the place of the first, and leaves nothing of it", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    await later(folder, withOriginals(folder, keepOriginal(folder, maps, NEXT)));
    const original = (await kept(folder, maps)) ?? assert.fail();
    assert.deepEqual(await later(folder, originalBytes(folder, original)), NEXT.bytes);
    assert.deepEqual(filesIn(folder), [String(maps), join(String(maps), "Rana 2027.pdf")]);
  }));

void test("a step that fails gives the CV the file it had back", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    const failing = keepOriginal(folder, maps, NEXT).pipe(Effect.andThen(Effect.fail("stopped")));
    assert.equal(await failure(folder, withOriginals(folder, failing)), "stopped");
    const original = (await kept(folder, maps)) ?? assert.fail();
    assert.deepEqual(await later(folder, originalBytes(folder, original)), BYTES);
    assert.deepEqual(filesIn(folder), [String(maps), join(String(maps), "Rana Example CV.pdf")]);
  }));

void test("a start after a lost power keeps the file the database names, and no other", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    const place = join(folder, "cvs", String(maps));
    const named = { name: "Rana Example CV.pdf", bytes: BYTES };
    const whole = [String(maps), join(String(maps), "Rana Example CV.pdf")];
    const settled = async (when: string) => {
      await later(folder, sweepOriginals(folder));
      assert.deepEqual(filesIn(folder), whole, when);
      assert.equal(await goes(folder, maps), true, when);
    };
    put(`${place}.new`, NEXT);
    await settled("while the new file was written");
    renameSync(place, `${place}.before`);
    put(`${place}.new`, NEXT);
    await settled("between the two moves");
    renameSync(place, `${place}.before`);
    // Another file of the same name, which only its bytes tell apart.
    const changed = BYTES.slice();
    changed[changed.length - 1] = 33;
    put(place, { ...named, bytes: changed });
    await settled("before the database kept the new file");
    put(`${place}.before`, NEXT);
    await settled("after the database kept it");
    put(join(folder, "cvs", "99.before"), NEXT);
    await settled("a CV removed since");
  }));

void test("the file goes with its CV, and stays while an application still names the CV", () =>
  inFolder(async (folder) => {
    const { application, runId, maps, support } = await withFile(folder);
    await later(folder, withOriginals(folder, keepOriginal(folder, support, GIVEN)));
    const there = (cv: number) => existsSync(join(folder, "cvs", String(cv)));
    await later(folder, proposeCv(runId, { cv: maps, reasons: REASONS, fit: FIT }));
    await later(folder, chooseCv(application, maps, "en"));
    for (const cv of [maps, support]) await later(folder, removeCv(cv));
    await later(folder, sweepOriginals(folder));
    assert.deepEqual([there(maps), there(support)], [true, false]);
    await later(folder, deleteApplication(folder, application, join(folder, "aside")));
    await later(folder, sweepOriginals(folder));
    assert.equal(there(maps), false);
  }));

void test("the sweep leaves what is not a CV's folder, and what a link leads to", () =>
  inFolder(async (folder) => {
    await withFile(folder);
    mkdirSync(join(folder, "cvs", "notes"));
    await later(folder, sweepOriginals(folder));
    assert.equal(existsSync(join(folder, "cvs", "notes")), true);
    rmSync(join(folder, "cvs"), { recursive: true });
    mkdirSync(join(folder, "other", "99"), { recursive: true });
    symlinkSync(join(folder, "other"), join(folder, "cvs"));
    await later(folder, sweepOriginals(folder));
    assert.equal(existsSync(join(folder, "other", "99")), true);
  }));

void test("a link in the place of a CV's folder goes alone, and keeps what it leads to", () =>
  inFolder(async (folder) => {
    await withFile(folder);
    const theirs = join(folder, "theirs");
    for (const place of ["99", "98.before", join("97", "deep")]) {
      put(theirs, NEXT);
      const link = join(folder, "cvs", place);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(theirs, link, "junction");
      await later(folder, sweepOriginals(folder));
      assert.equal(existsSync(link), false, place);
      assert.deepEqual(readdirSync(theirs), [NEXT.name], place);
    }
  }));
