// The files of recordings are written and deleted one after another, so Delete recording leaves no
// picture that was on its way to the disk or still waited for a look at its page (T3_FEATURES §7).
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { recordedPictures } from "@applycalm/core/recordings";
import {
  deleteRecording,
  keepPictures,
  onRecordingChanged,
  sweepOld,
} from "../../src/main/recording-files.ts";

const APPLICATION = 12;
const picturesFrom = (at: number, many: number) =>
  Array.from({ length: many }, (_, nth) => ({
    run: 3,
    at: at + nth,
    jpeg: new Uint8Array(2048).fill(7),
  }));

async function inFolder(body: (folder: string) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-recording-files-"));
  try {
    await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("Delete takes a picture that was still being written", () =>
  inFolder(async (folder) => {
    const writes = keepPictures(folder, APPLICATION, picturesFrom(Date.now() - 1000, 60));
    const files = join(folder, "attachments", String(APPLICATION));
    const written = () => (existsSync(files) ? readdirSync(files).length : 0);
    while (written() === 0) await setImmediate();
    assert.ok(written() < 60, "the write was over before the delete");
    await deleteRecording(folder, APPLICATION);
    await writes;
    assert.deepEqual(await recordedPictures(folder, APPLICATION), []);
  }));

void test("a picture made before Delete is not written after it, and a later one is", () =>
  inFolder(async (folder) => {
    const before = Date.now() - 1000;
    await deleteRecording(folder, APPLICATION);
    const after = Date.now() + 1000;
    const pictures = [...picturesFrom(before, 1), ...picturesFrom(after, 1)];
    await keepPictures(folder, APPLICATION, pictures);
    await keepPictures(folder, APPLICATION + 1, pictures);
    assert.deepEqual(await recordedPictures(folder, APPLICATION), [{ run: 3, at: after }]);
    assert.equal((await recordedPictures(folder, APPLICATION + 1)).length, 2);
  }));

void test("a write and the end of a picture's days tell of the application", () =>
  inFolder(async (folder) => {
    const reads: ReturnType<typeof recordedPictures>[] = [];
    onRecordingChanged((application) => void reads.push(recordedPictures(folder, application)));
    try {
      const at = Date.now() + 2000;
      await keepPictures(folder, APPLICATION, picturesFrom(at, 1));
      await deleteRecording(folder, APPLICATION + 2);
      await keepPictures(folder, APPLICATION + 2, picturesFrom(at - 60_000, 1));
      assert.deepEqual(await Promise.all(reads), [[{ run: 3, at }]]);
      const old = join(folder, "attachments", String(APPLICATION), "recording-3-1.jpg");
      writeFileSync(old, "old");
      await sweepOld(folder);
      await sweepOld(folder);
      assert.deepEqual(await Promise.all(reads), [[{ run: 3, at }], [{ run: 3, at }]]);
    } finally {
      onRecordingChanged(() => undefined);
    }
  }));
