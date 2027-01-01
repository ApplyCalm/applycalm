// "Edit from here" puts a message back in the box as it was sent, once the app set it aside, as
// T3 Code's rewind does (chatViewSend.ts, `rewindToMessage`).
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { MENTIONS_MOST } from "@applycalm/core/mentions";
import { FIELDS_MOST } from "@applycalm/core/message-fields";
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import { boxes, whileRead } from "../../../src/renderer/workspace/box-draft.ts";
import { cameBack, editFrom } from "../../../src/renderer/workspace/edit-from.ts";

// Made-up data only (AGENTS.md, rule 8).
const APPLICATION = "7";
const OF = { message: 3, sentAt: "2026-12-03T11:19:05.000Z" };
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3];
const ADDRESS = `data:image/png;base64,${Buffer.from(PNG).toString("base64")}`;
const page = "https://jobs.example";
const FIELD = { question: "City", kind: "textbox" as const, nth: 1, of: 1, page };
const FIELDS = [FIELD];
const MAPS = { kind: "entry" as const, id: 2, title: "Map renderer", org: "Lumen Atlas" };
const MENTIONS = [MAPS];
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
  // The box takes the keys, as the line over it says why.
  assert.equal(cameBack.get(APPLICATION), before + 2);
  assert.deepEqual([box().held, box().sending], [false, false]);
});

void test("the app sets the message aside before its files are read, and one that fails is named", async () => {
  const aside = Promise.withResolvers<boolean>();
  const reads: string[] = [];
  const actions = {
    ...answers(() => aside.promise),
    picture: (id: number) => {
      reads.push("picture");
      return read.picture(id);
    },
    documentText: () => {
      reads.push("document");
      return Promise.reject(new Error("The disk is gone."));
    },
  };
  const editing = editFrom(APPLICATION, MESSAGE, actions);
  await setImmediate();
  assert.deepEqual(reads, []);
  aside.resolve(true);
  await editing;
  assert.deepEqual(new Set(reads), new Set(["picture", "document"]));
  assert.equal(box().text, MESSAGE.text);
  assert.deepEqual(box().refused, { reason: "readFailed", picture: "notes.txt" });
});

void test("the box is held from the press until the message is back, so nothing else changes it", async () => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const before = cameBack.get(APPLICATION);
  let times = 0;
  const actions = answers(() => {
    times += 1;
    return promise;
  });
  const going = editFrom(APPLICATION, MESSAGE, actions);
  assert.deepEqual([box().held, box().sending, cameBack.get(APPLICATION)], [true, true, before]);
  // A second press meanwhile does nothing.
  await editFrom(APPLICATION, MESSAGE, actions);
  assert.equal(times, 1);
  resolve(true);
  await going;
  assert.deepEqual([box().held, box().sending], [false, false]);
  assert.equal(cameBack.get(APPLICATION), before + 1);
});

void test("a message stays where it is while a file is still read into the box", async () => {
  const file = Promise.withResolvers<undefined>();
  const reading = whileRead(APPLICATION, () => file.promise);
  let times = 0;
  const actions = answers(() => {
    times += 1;
    return Promise.resolve(true);
  });
  await editFrom(APPLICATION, MESSAGE, actions);
  assert.deepEqual([times, box().text], [0, ""]);
  file.resolve(undefined);
  await reading;
  await editFrom(APPLICATION, MESSAGE, actions);
  assert.deepEqual([times, box().text], [1, MESSAGE.text]);
});

void test("what the box names stays first, and what finds no room is named over it", async () => {
  const own = {
    fields: Array.from({ length: FIELDS_MOST }, (_, nth) => ({ ...FIELD, nth: nth + 2 })),
    mentions: Array.from({ length: MENTIONS_MOST - 1 }, (_, id) => ({ ...MAPS, id: id + 5 })),
  };
  boxes.change(APPLICATION, (now) => ({ ...now, ...own }));
  const late = { ...MAPS, id: 3, title: "Garden planner" };
  await editFrom(
    APPLICATION,
    { ...MESSAGE, mentions: [MAPS, late] },
    answers(() => Promise.resolve(true)),
  );
  assert.deepEqual(box().fields, own.fields);
  assert.deepEqual(box().mentions, [...own.mentions, MAPS]);
  assert.deepEqual(box().unsent, { noRoom: { fields: FIELDS, mentions: [late] } });
});
