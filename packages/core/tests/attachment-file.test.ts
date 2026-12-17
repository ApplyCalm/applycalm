import assert from "node:assert/strict";
import {
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  renameSync,
  statSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { folderOf, keepPictures, shownPicture, toldAfterSite } from "../src/attachments.ts";
import { PICTURE_BYTES_MAX } from "../src/picture-kind.ts";
import { messagesOf } from "../src/messages.ts";
import { approved, atTime, inStore, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const image = { name: "Draft.png", bytes: Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10) };

for (const kind of ["symbolic link", "hard link", "oversized picture", "linked folder"]) {
  void test("the feed and the turn both refuse the " + kind, () =>
    inFolder(async (folder) => {
      const id = await approved(folder);
      await inStore(folder, keepPictures(folder, id, "Compare.", [image]));
      const dir = folderOf(folder, id);
      const path = join(dir, "1.png");
      const other = join(folder, "other");
      if (kind === "symbolic link") {
        renameSync(path, other);
        symlinkSync(other, path);
      } else if (kind === "hard link") linkSync(path, other);
      else if (kind === "oversized picture") truncateSync(path, PICTURE_BYTES_MAX + 1);
      else {
        renameSync(dir, other);
        symlinkSync(other, dir, "dir");
      }
      await assert.rejects(inStore(folder, shownPicture(folder, id, 1)), /link|length/u);
      await assert.rejects(inStore(folder, toldAfterSite(folder, id)), /link|length/u);
    }),
  );
}

for (const kind of ["file", "directory"]) {
  void test("saving a document preserves an existing " + kind + " link and its target", () =>
    inFolder(async (folder) => {
      const id = await approved(folder);
      const dir = folderOf(folder, id);
      mkdirSync(dir, { recursive: true });
      const other = join(folder, "other");
      if (kind === "file") symlinkSync(other, join(dir, "1.txt"));
      else {
        renameSync(dir, other);
        symlinkSync(other, dir, "dir");
      }
      const file = kind === "file" ? other : join(other, "1.txt");
      writeFileSync(file, "Earlier");
      const document = { name: "Proof.pdf", size: 120, text: "Example" };
      await assert.rejects(
        inStore(folder, keepPictures(folder, id, "Keep.", [document])),
        /EEXIST|link/u,
      );
      assert.equal(readFileSync(file, "utf8"), "Earlier");
      assert.equal(statSync(join(dir, "1.txt")).ino, statSync(file).ino);
      assert.deepEqual(await inStore(folder, messagesOf(id)), []);
    }),
  );
}

void test("a picture whose file cannot be written leaves no message and no file of the others", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const dir = join(folder, "attachments", String(application));
    mkdirSync(dir, { recursive: true });
    // The collision predates this message, so rollback must leave it alone.
    writeFileSync(join(dir, "2.png"), "Earlier", { mode: 0o400 });
    const sent = [
      { name: "first.png", bytes: image.bytes },
      { name: "second.png", bytes: image.bytes },
    ];
    await assert.rejects(
      inStore(folder, keepPictures(folder, application, "Compare.", sent)),
      /EEXIST/u,
    );
    assert.deepEqual(await inStore(folder, messagesOf(application)), []);
    assert.deepEqual(readdirSync(dir).toSorted(), ["2.png"]);
    assert.equal(readFileSync(join(dir, "2.png"), "utf8"), "Earlier");
    rmSync(join(dir, "2.png"));
    // The next message's pictures take the ids the lost ones had.
    await atTime(folder, NOW, keepPictures(folder, application, "Compare.", sent));
    assert.deepEqual(readdirSync(dir).toSorted(), ["1.png", "2.png"]);
  }));
