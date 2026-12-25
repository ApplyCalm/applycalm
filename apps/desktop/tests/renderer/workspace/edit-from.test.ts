// "Edit from here" puts a message back in the box as it was sent, once the app set it aside, as
// T3 Code's rewind does (chatViewSend.ts, `rewindToMessage`).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import { cameBack, editFrom } from "../../../src/renderer/workspace/edit-from.ts";

// Made-up data only (AGENTS.md, rule 8).
const APPLICATION = "7";
const OF = { message: 3, sentAt: "2026-12-03T11:19:05.000Z" };
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
const ADDRESS = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
const field = { question: "City", kind: "textbox", nth: 1, of: 1, page: "https://jobs.example" };
const FIELDS = [{ ...field, kind: "textbox" as const }];
const MENTIONS = [{ kind: "entry" as const, id: 2, title: "Map renderer", org: "Lumen Atlas" }];
const MESSAGE = {
  kind: "person",
  at: new Date(OF.sentAt),
  text: "I can start in May.",
  pictures: [{ id: 1, name: "badge.png" }],
  documents: [{ id: 2, name: "notes.txt", size: 5 }],
  fields: FIELDS,
  mentions: MENTIONS,
  editFrom: OF,
} satisfies FeedItem;

const read = {
  picture: (id: number) => Promise.resolve(id === 1 ? ADDRESS : null),
  documentText: (id: number) => Promise.resolve(id === 2 ? "Notes" : null),
};
const answers = (to: () => Promise<boolean>) => ({ ...read, rewind: { off: undefined, to } });
const box = () => boxes.get(APPLICATION);

beforeEach(() => {
  boxes.change(APPLICATION, (now) => ({
    ...now,
    text: "",
    pictures: [],
    fields: [],
    mentions: [],
    refused: undefined,
    unsent: false,
  }));
});

void test("the message comes back with its files, fields and mentions, after what the person wrote", async () => {
  boxes.change(APPLICATION, (now) => ({ ...now, text: "Half a thought", unsent: "notRewound" }));
  const [asked, before]: [unknown[], number] = [[], cameBack.get(APPLICATION)];
  const to = (of: unknown) => {
    asked.push(of);
    return Promise.resolve(true);
  };
  await editFrom(APPLICATION, MESSAGE, { ...read, rewind: { off: undefined, to } });
  assert.deepEqual(asked, [OF]);
  assert.equal(box().text, "Half a thought\n\nI can start in May.");
  assert.deepEqual(
    box().pictures.map(({ key, ...file }) => [key !== "", file]),
    [
      [true, { name: "badge.png", kind: "png", bytes: new Uint8Array(PNG), address: ADDRESS }],
      [true, { name: "notes.txt", kind: "txt", text: "Notes", size: 5 }],
    ],
  );
  assert.deepEqual([box().fields, box().mentions], [FIELDS, MENTIONS]);
  assert.deepEqual([box().refused, box().unsent], [undefined, false]);
  assert.equal(cameBack.get(APPLICATION), before + 1);
});

void test("a file that is gone, or that this build can't read, is named over the box", async () => {
  const message = {
    ...MESSAGE,
    pictures: [{ id: 8, name: "gone.png" }],
    otherFiles: [{ id: 9, name: "talk.key" }],
  };
  await editFrom(
    APPLICATION,
    message,
    answers(() => Promise.resolve(true)),
  );
  assert.deepEqual(
    box().pictures.map(({ name }) => name),
    ["notes.txt"],
  );
  assert.deepEqual(box().refused, { reason: "readFailed", picture: "gone.png, talk.key" });
});

void test("when the app does not go back, the box keeps what it holds and says so", async () => {
  boxes.change(APPLICATION, (now) => ({ ...now, text: "Half a thought" }));
  const before = cameBack.get(APPLICATION);
  await editFrom(
    APPLICATION,
    MESSAGE,
    answers(() => Promise.resolve(false)),
  );
  assert.deepEqual([box().text, box().unsent], ["Half a thought", "notRewound"]);
  boxes.change(APPLICATION, (now) => ({ ...now, unsent: false }));
  const failed = answers(() => Promise.reject(new Error("The app is closing.")));
  await assert.rejects(editFrom(APPLICATION, MESSAGE, failed), /closing/u);
  assert.deepEqual([box().text, box().unsent], ["Half a thought", "notRewound"]);
  assert.deepEqual(box().pictures, []);
  assert.equal(cameBack.get(APPLICATION), before);
});

void test("a file that fails to be read leaves the message where it is", async () => {
  let asked = false;
  const actions = {
    ...answers(() => {
      asked = true;
      return Promise.resolve(true);
    }),
    documentText: () => Promise.reject(new Error("The disk is gone.")),
  };
  await assert.rejects(editFrom(APPLICATION, MESSAGE, actions), /disk/u);
  assert.equal(asked, false);
  assert.equal(box().unsent, "notRewound");
});
