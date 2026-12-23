// A CV's own file: kept as the person gave it, sent until the CV changes, and gone with the CV.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { CvNotFound, listCvs, updateCv } from "../src/cvs.ts";
import {
  keepOriginal,
  listOriginals,
  originalBytes,
  originalPath,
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

void test("a fact of the profile the CV shows changes it, and one it does not show does not", () =>
  inFolder(async (folder) => {
    const { maps } = await withFile(folder);
    await later(folder, saveProfile({ ...PROFILE, links: ["https://rana.example.com"] }));
    assert.equal(await goes(folder, maps), true);
    await later(folder, saveProfile({ ...PROFILE, phone: "+44 20 7946 0000" }));
    assert.equal(await goes(folder, maps), false);
    await later(folder, saveProfile(PROFILE));
    const [entry] = await later(folder, listEntries);
    assert.ok(entry !== undefined);
    await later(folder, updateEntry(entry.id, { ...entry, bullets: ["Drew the maps"] }));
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
    writeFileSync(join(folder, "elsewhere.pdf"), BYTES);
    symlinkSync(join(folder, "elsewhere.pdf"), path);
    assert.equal(await kept(folder, maps), undefined);
    // Adding the file again keeps it anew, and leaves what the link led to as it was.
    await later(folder, withOriginals(folder, keepOriginal(folder, maps, GIVEN)));
    assert.deepEqual(await later(folder, originalBytes(folder, original)), BYTES);
    assert.equal(await goes(folder, maps), true);
  }));

void test("a step that fails keeps neither the row nor the file", () =>
  inFolder(async (folder) => {
    const { maps } = await recorded(folder);
    const failing = keepOriginal(folder, maps, GIVEN).pipe(Effect.andThen(Effect.fail("stopped")));
    assert.equal(await failure(folder, withOriginals(folder, failing)), "stopped");
    assert.equal(await kept(folder, maps), undefined);
    assert.equal(existsSync(join(folder, "cvs", String(maps))), false);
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
