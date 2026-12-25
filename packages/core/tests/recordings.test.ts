// The recording of an application's tab shows what the agent typed, so its pictures are the
// person's alone, no upload may send them, and they go after a time (T3_FEATURES §7).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PRIVATE_FILE_MODE } from "../src/private-file.ts";
import {
  keepRecorded,
  recordedBytes,
  recordedPictures,
  RECORDING_LIMITS,
  removeRecording,
  sweepRecordings,
} from "../src/recordings.ts";
import { inFolder } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";

const APPLICATION = 12;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-24T12:00:00Z");
const jpeg = (size: number) => new Uint8Array(size).fill(7);
const picture = (at: number, size = 16, run = 3) => ({ run, at, jpeg: jpeg(size) });
const filesOf = (folder: string, application = APPLICATION) =>
  readdirSync(join(folder, "attachments", String(application))).toSorted();

void test("a recording is the person's alone, beside the application's pictures, the oldest first", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await recordedPictures(folder, APPLICATION), []);
    await keepRecorded(folder, APPLICATION, [picture(NOW), picture(NOW + 1000, 16, 4)]);
    await keepRecorded(folder, APPLICATION, [picture(NOW - 1000)]);
    await keepRecorded(folder, APPLICATION + 1, [picture(NOW)]);
    // The picture of a form handed over lies in the same folder.
    const dir = join(folder, "attachments", String(APPLICATION));
    writeFileSync(join(dir, "form-3-0.png"), "png");
    assert.deepEqual(await recordedPictures(folder, APPLICATION), [
      { run: 3, at: NOW - 1000 },
      { run: 3, at: NOW },
      { run: 4, at: NOW + 1000 },
    ]);
    const file = join(dir, `recording-3-${NOW}.jpg`);
    assert.equal(statSync(file).mode & 0o777, keptMode(PRIVATE_FILE_MODE));
    assert.deepEqual(await recordedBytes(folder, APPLICATION, { run: 3, at: NOW }), jpeg(16));
    assert.equal(await recordedBytes(folder, APPLICATION, { run: 9, at: NOW }), null);
  }));

void test("the oldest pictures go once a recording takes more than its bytes", () =>
  inFolder(async (folder) => {
    const limits = { ...RECORDING_LIMITS, bytes: 40 };
    const four = [0, 1, 2, 3].map((second) => picture(NOW + second * 1000, 15));
    await keepRecorded(folder, APPLICATION, four, limits);
    assert.deepEqual(
      (await recordedPictures(folder, APPLICATION)).map(({ at }) => at - NOW),
      [2000, 3000],
    );
  }));

void test("a picture goes after its days, also of an application that records no more", () =>
  inFolder(async (folder) => {
    const old = NOW - (RECORDING_LIMITS.days + 1) * DAY_MS;
    const dir = join(folder, "attachments", String(APPLICATION));
    mkdirSync(join(folder, "attachments", "kept-elsewhere"), { recursive: true });
    await keepRecorded(folder, APPLICATION, [picture(old)]);
    await keepRecorded(folder, APPLICATION + 1, [picture(old), picture(NOW - DAY_MS)]);
    // A write the app closed during, long ago and just now.
    writeFileSync(join(dir, `recording-3-${old}.jpg.part`), "half");
    writeFileSync(join(dir, `recording-3-${NOW}.jpg.part`), "half");
    writeFileSync(join(dir, "1.png"), "png");
    const lost = await sweepRecordings(folder, NOW);
    assert.deepEqual(
      lost.toSorted((one, other) => one - other),
      [APPLICATION, APPLICATION + 1],
    );
    assert.deepEqual(await sweepRecordings(folder, NOW), []);
    assert.deepEqual(filesOf(folder), ["1.png", `recording-3-${NOW}.jpg.part`]);
    assert.deepEqual(filesOf(folder, APPLICATION + 1), [`recording-3-${NOW - DAY_MS}.jpg`]);
  }));

void test("Delete takes the whole recording and no other file", () =>
  inFolder(async (folder) => {
    await removeRecording(folder, APPLICATION);
    await keepRecorded(folder, APPLICATION, [picture(NOW), picture(NOW + 1000)]);
    await keepRecorded(folder, APPLICATION + 1, [picture(NOW)]);
    const dir = join(folder, "attachments", String(APPLICATION));
    writeFileSync(join(dir, `recording-3-${NOW}.jpg.part`), "half");
    writeFileSync(join(dir, "1.png"), "png");
    await removeRecording(folder, APPLICATION);
    assert.deepEqual(filesOf(folder), ["1.png"]);
    assert.ok(
      existsSync(join(folder, "attachments", `${APPLICATION + 1}`, `recording-3-${NOW}.jpg`)),
    );
  }));
