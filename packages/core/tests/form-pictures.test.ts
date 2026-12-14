// The ready card shows the form as a fill run handed it over (PRD, Journey B step 8). The picture
// may show what the person typed, so it is theirs alone, and no upload may send it.
import assert from "node:assert/strict";
import { readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { formPictureBytes, keepFormPicture, keptFormPictures } from "../src/form-pictures.ts";
import { PRIVATE_FILE_MODE } from "../src/private-file.ts";
import { inFolder } from "./folder.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const APPLICATION = 12;

void test("a form's picture is kept as the person's alone, beside the application's pictures", () =>
  inFolder(async (folder) => {
    const key = { application: APPLICATION, run: 3, event: 7 };
    assert.equal(await formPictureBytes(folder, key), null);
    await keepFormPicture(folder, key, PNG);
    const dir = join(folder, "attachments", String(APPLICATION));
    assert.deepEqual(readdirSync(dir), ["form-3-7.png"]);
    assert.equal(statSync(join(dir, "form-3-7.png")).mode & 0o777, PRIVATE_FILE_MODE);
    assert.deepEqual(await formPictureBytes(folder, key), PNG);
    assert.equal(await formPictureBytes(folder, { ...key, event: 8 }), null);
  }));

void test("the pictures kept of a form are named by their run and event, and no other file is one", () =>
  inFolder(async (folder) => {
    assert.deepEqual(await keptFormPictures(folder, APPLICATION), []);
    await keepFormPicture(folder, { application: APPLICATION, run: 3, event: 7 }, PNG);
    await keepFormPicture(folder, { application: APPLICATION, run: 5, event: 12 }, PNG);
    await keepFormPicture(folder, { application: APPLICATION + 1, run: 6, event: 2 }, PNG);
    // A picture the person attached to a message lies in the same folder.
    writeFileSync(join(folder, "attachments", String(APPLICATION), "1.png"), PNG);
    const kept = await keptFormPictures(folder, APPLICATION);
    assert.deepEqual(
      kept.toSorted((one, other) => one.run - other.run),
      [
        { run: 3, event: 7 },
        { run: 5, event: 12 },
      ],
    );
  }));
