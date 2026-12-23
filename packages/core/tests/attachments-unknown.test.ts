import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  keepPictures,
  shownDocument,
  shownMessages,
  shownPicture,
  toldAfterSite,
  toldPictures,
} from "../src/attachments.ts";
import { approved, atTime, inStore, iso, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

const ASKS = "The form asks this, in the picture.";

void test("a file from another version keeps its name while only known files reach the turn", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const bytes = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    const files = [
      { name: "sample.example", bytes },
      { name: "photo.png", bytes },
    ];
    await atTime(folder, NOW, keepPictures(folder, application, ASKS, files));
    writeFileSync(join(folder, "attachments", String(application), "1.example"), "Example file");
    await inStore(
      folder,
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`UPDATE attachments SET kind = 'example' WHERE id = 1`;
      }),
    );
    assert.deepEqual(await inStore(folder, shownMessages(application)), [
      {
        text: ASKS,
        sentAt: iso(NOW),
        pictures: [{ id: 2, name: "photo.png" }],
        otherFiles: [{ id: 1, name: "sample.example" }],
        queued: 1,
      },
    ]);
    assert.equal(await inStore(folder, shownPicture(folder, application, 1)), null);
    assert.equal(await inStore(folder, shownDocument(folder, application, 1)), null);
    const turn = await inStore(folder, toldAfterSite(folder, application));
    assert.equal(turn.documents, undefined);
    assert.deepEqual(
      turn.pictures.map(({ name }) => name),
      ["photo.png"],
    );
    const told = await inStore(folder, toldPictures(folder, application));
    assert.deepEqual(
      told.map(({ name }) => name),
      ["photo.png"],
    );
  }));
