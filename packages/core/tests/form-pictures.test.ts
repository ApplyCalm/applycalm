// The ready card shows the form as a fill run handed it over (PRD, Journey B step 8). The picture
// may show what the person typed, so it is theirs alone, and no upload may send it.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { formPictureBytes, keepFormPicture, keptFormPictures } from "../src/form-pictures.ts";
import { PRIVATE_FILE_MODE } from "../src/private-file.ts";
import { inFolder } from "./folder.ts";
import { keptMode } from "./kept-mode.ts";

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(PNG_HEAD);
  return bytes;
};
const PNG = png(16);
const APPLICATION = 12;

void test("a form's picture is kept as the person's alone, beside the application's pictures", () =>
  inFolder(async (folder) => {
    const key = { application: APPLICATION, run: 3, handoff: 1 };
    assert.equal(await formPictureBytes(folder, key), null);
    await keepFormPicture(folder, key, PNG);
    const dir = join(folder, "attachments", String(APPLICATION));
    assert.deepEqual(readdirSync(dir), ["form-3-1.png"]);
    assert.equal(statSync(join(dir, "form-3-1.png")).mode & 0o777, keptMode(PRIVATE_FILE_MODE));
    assert.deepEqual(await formPictureBytes(folder, key), PNG);
    assert.equal(await formPictureBytes(folder, { ...key, handoff: 2 }), null);
  }));

void test("the pictures kept of a form are named by their run and handoff, and no other file is one", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await keptFormPictures(folder, APPLICATION), []);
    await keepFormPicture(folder, { application: APPLICATION, run: 3, handoff: 0 }, PNG);
    await keepFormPicture(folder, { application: APPLICATION, run: 5, handoff: 2 }, PNG);
    await keepFormPicture(folder, { application: APPLICATION + 1, run: 6, handoff: 0 }, PNG);
    // A picture the person attached to a message lies in the same folder.
    writeFileSync(join(folder, "attachments", String(APPLICATION), "1.png"), PNG);
    const kept = await keptFormPictures(folder, APPLICATION);
    assert.deepEqual(
      kept.toSorted((one, other) => one.run - other.run),
      [
        { run: 3, handoff: 0 },
        { run: 5, handoff: 2 },
      ],
    );
  }));

// Found by the council on #209: the card asks for a picture once it is listed, so one listed while
// its bytes are still on their way would stay broken on the card.
void test("a picture is listed only once all its bytes are written", () =>
  inFolder(async (folder) => {
    const whole = png(32 * 1024 * 1024);
    const key = { application: APPLICATION, run: 3, handoff: 0 };
    const dir = join(folder, "attachments", String(APPLICATION));
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "form-3-0.png");
    writeFileSync(`${file}.part`, PNG);
    assert.deepEqual(await keptFormPictures(folder, APPLICATION), []);
    assert.equal(await formPictureBytes(folder, key), null);
    const keeping = keepFormPicture(folder, key, whole).then(() => "kept" as const);
    // What the folder holds at each turn of the write, as a listing made then would find it.
    const seen: number[] = [];
    for (;;) {
      if (existsSync(file)) seen.push(statSync(file).size);
      if ((await Promise.race([keeping, setImmediate("turn" as const)])) === "kept") break;
    }
    assert.deepEqual(
      seen.filter((length) => length !== whole.length),
      [],
    );
    assert.deepEqual(readdirSync(dir), ["form-3-0.png"]);
    assert.deepEqual(await keptFormPictures(folder, APPLICATION), [{ run: 3, handoff: 0 }]);
    assert.deepEqual(await formPictureBytes(folder, key), whole);
  }));
