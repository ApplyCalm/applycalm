// The words a mark of the turn rail shows and reads aloud: the ones its entry shows in the feed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import type { FeedItem } from "../../../src/renderer/preview/model.ts";
import { marksOf } from "../../../src/renderer/workspace/rail.ts";
import { bodyOf, titleOf } from "../../../src/renderer/workspace/rail-words.ts";

const at = new Date("2026-03-02T09:00:00Z");

async function english() {
  const instance = createInstance();
  await instance.init({
    resources: { en: { app: en } },
    lng: "en",
    ns: ["app"],
    defaultNS: "app",
    fallbackLng: false,
    interpolation: { escapeValue: false },
  });
  return instance.t;
}

/** The first line of the mark of each entry of `feed`. */
async function titlesOf(feed: readonly FeedItem[]): Promise<string[]> {
  const t = await english();
  return marksOf(feed).map((mark) => titleOf(mark, t, "en"));
}

void test("a site's mark asks while the card asks, and says the answer once it has one", async () => {
  const address = "https://careers.example/apply";
  assert.deepEqual(
    await titlesOf([
      { kind: "site", at, address },
      { kind: "site", at, address, answer: "yes" },
      { kind: "site", at, address, answer: "no" },
    ]),
    ["Is this the employer's site?", "Employer's site confirmed", "Not the employer's site"],
  );
});

void test("a job board's mark asks about filling the form there, and says the answer", async () => {
  const site = { kind: "site", at, address: "https://board.example/view/4", board: true } as const;
  assert.deepEqual(await titlesOf([site, { ...site, answer: "yes" }, { ...site, answer: "no" }]), [
    en.site.boardQuestion,
    en.site.boardConfirmed,
    en.site.boardRefused,
  ]);
});

void test("a site's mark asks no more once the posting closed, whatever site it was", async () => {
  const site = { kind: "site", at, address: "https://board.example/view/4", closed: true } as const;
  assert.deepEqual(
    await titlesOf([site, { ...site, board: true, portal: true }, { ...site, answer: "yes" }]),
    [en.site.closed, en.site.closed, en.site.confirmed],
  );
});

void test("a government portal's mark says the person fills it, or that the site is none", async () => {
  const address = "https://work.gov.qz/view/4";
  const site = { kind: "site", at, address, board: true, portal: true } as const;
  assert.deepEqual(await titlesOf([site, { ...site, answer: "yes" }, { ...site, answer: "no" }]), [
    en.site.portalQuestion,
    en.site.portalNone,
    en.site.boardRefused,
  ]);
});

void test("a held form's mark says what became of the form, as its line in the feed does", async () => {
  const held = { kind: "held", at, site: "careers.example", form: "f1" } as const;
  assert.deepEqual(
    await titlesOf([
      held,
      { ...held, sent: at },
      { ...held, notSent: at },
      { ...held, noAnswer: at },
      // The feed's line reads sent first, then not sent.
      { ...held, sent: at, notSent: at, noAnswer: at },
      { ...held, notSent: at, noAnswer: at },
    ]),
    [
      en.feed.held.replace("{{site}}", "careers.example"),
      "Sent on your press: the form careers.example tried to send",
      en.feed.heldNotSent.replace("{{site}}", "careers.example"),
      en.feed.heldNoAnswer.replace("{{site}}", "careers.example"),
      "Sent on your press: the form careers.example tried to send",
      en.feed.heldNotSent.replace("{{site}}", "careers.example"),
    ],
  );
});

void test("a message of the person with no words has a name all the same", async () => {
  assert.deepEqual(
    await titlesOf([
      { kind: "person", at, text: "Apply at Kestrel Maps" },
      { kind: "person", at, text: "  " },
    ]),
    ["Apply at Kestrel Maps", en.feed.yourMessage],
  );
});

void test("under its first line a card shows its own words, or else the agent's last words", () => {
  const [person, site] = marksOf([
    { kind: "person", at, text: "Apply at Kestrel Maps" },
    { kind: "agent", at, text: { en: "Looking", ar: "أبحث" } },
    { kind: "site", at, address: "https://careers.example" },
    { kind: "agent", at, text: { en: "Thanks", ar: "شكرا" } },
  ]);
  assert.ok(person !== undefined && site !== undefined);
  assert.equal(bodyOf(person, "en"), "Looking");
  assert.equal(bodyOf(person, "ar"), "أبحث");
  assert.equal(bodyOf(site, "en"), "https://careers.example");
});

void test("a mark's words stop at 1,500 characters, as T3 Code's, and split no character", async () => {
  const long = "a".repeat(2000);
  // The 1,500th and 1,501st code units are the two halves of one character.
  const split = `${"a".repeat(1499)}😀${"a".repeat(500)}`;
  const feed: FeedItem[] = [
    { kind: "person", at, text: long },
    { kind: "agent", at, text: { en: long, ar: long } },
    { kind: "person", at, text: split },
    { kind: "question", at, question: split, draft: "", saved: false },
  ];
  const marks = marksOf(feed);
  assert.deepEqual((await titlesOf(feed)).slice(0, 2), ["a".repeat(1500), "a".repeat(1499)]);
  assert.deepEqual(
    marks.map((mark) => bodyOf(mark, "en")),
    ["a".repeat(1500), undefined, "a".repeat(1499)],
  );
});

void test("a request's mark asks while its card waits, and then says what came of it", async () => {
  const asked = { kind: "approval", at, number: 1 } as const;
  const ask = { kind: "command", command: "pwd", access: [] } as const;
  assert.deepEqual(
    await titlesOf([
      { ...asked, asks: "command", waiting: { run: 1, number: 1, ask } },
      { ...asked, asks: "command", answer: "refused" },
      { ...asked, asks: "questions", answer: "allowed" },
      { ...asked, asks: "server", server: "notes\u202E", answer: "unanswered" },
      { ...asked, asks: "files" },
      { ...asked, asks: "files", answer: "overtaken" },
    ]),
    [
      "The agent wants to run a command",
      "The agent asked to run a command. You did not allow it",
      "The agent asked you a question. You answered",
      "\u2068notesU+202E\u2069 asked for your permission. Not answered, so it was not allowed",
      "The agent asked to change files",
      "The agent asked to change files. You allowed it, but the files had changed by then, so ApplyCalm refused it",
    ],
  );
});
