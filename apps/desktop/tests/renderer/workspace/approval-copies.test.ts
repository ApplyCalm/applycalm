// What the page says of a copy the agent suggests, and of a CV it suggests for the original
// (ARCHITECTURE §3.6): the card, the line it leaves, and one line alone for a copy that was made.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import ar from "../../../locales/ar/app.json" with { type: "json" };
import en from "../../../locales/en/app.json" with { type: "json" };
import type { Family } from "../../../src/shared/forks.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { leavesOut, roomAt } from "../../../src/renderer/workspace/approval-shown.ts";
import { approvalTitle, approvalWords } from "../../../src/renderer/workspace/approval-words.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

const wordsOf = createInstance();
await wordsOf.init({
  resources: { en: { app: en }, ar: { app: ar } },
  defaultNS: "app",
  interpolation: { escapeValue: false },
});

// Made-up data only (AGENTS.md, rule 8).
const COPY = { id: 9, company: "Harbor Grid", role: "Designer (2)" };
const ORIGINAL = { id: 3, company: "Harbor Grid", role: "Designer" };
const over = (asks: "copy" | "cvBack") =>
  ({ kind: "approval", at: new Date(0), number: 1, asks }) as const;
const ANSWERS = ["refused", "unanswered", "overtaken"] as const;

type Item = Parameters<typeof approvalWords>[1];

/** What the lines of `items` say, without the marks that keep a name's direction. */
const said = (language: "en" | "ar", items: readonly Item[]) =>
  items.map((item) =>
    approvalWords(wordsOf.getFixedT(language), item, language).replaceAll(/\p{Cf}/gu, ""),
  );

void test("a copy the agent suggested is named once it is made, and every other end says so", () => {
  const made = over("copy");
  const items = [
    { ...made, answer: "allowed", added: COPY } as const,
    { ...made, answer: "allowed" } as const,
    ...ANSWERS.map((answer) => ({ ...made, answer })),
  ];
  assert.deepEqual(said("en", items), [
    "The agent suggested a copy to try another CV: Designer (2) at Harbor Grid. You made it",
    "The agent suggested a copy to try another CV. You made it",
    "The agent suggested a copy to try another CV. You did not make it",
    "The agent suggested a copy to try another CV. Not answered, so no copy was made",
    "The agent suggested a copy to try another CV. You said yes, but ApplyCalm could not make it. To try again, press “Try another CV” in this application’s menu.",
  ]);
  assert.deepEqual(said("ar", items.slice(1, 3)), [
    "اقترح الوكيل نسخة لتجربة سيرة أخرى. أنشأتها",
    "اقترح الوكيل نسخة لتجربة سيرة أخرى. لم تنشئها",
  ]);
});

void test("a CV suggested for the original names that one, and says what came of it", () => {
  const items = (["allowed", ...ANSWERS] as const).map((answer) => ({
    ...over("cvBack"),
    answer,
    to: ORIGINAL,
  }));
  const asked =
    "The agent suggested using this CV in the original application: Designer at Harbor Grid.";
  assert.deepEqual(said("en", items), [
    `${asked} Its changes went there for you to review`,
    `${asked} You did not use it there`,
    `${asked} Not answered, so it was not used there`,
    `${asked} You said yes, but the original could not take it then. If a CV waits for you there, review that one first. To try again, press “Use this CV in the original” here.`,
  ]);
  assert.deepEqual(said("ar", [{ ...over("cvBack"), answer: "allowed" }]), [
    "اقترح الوكيل استخدام هذه السيرة في الطلب الأصلي. انتقلت تغييراتها إلى هناك لتراجعها",
  ]);
});

void test("each card has a heading of its own, and shows whole at once", () => {
  const copy = { kind: "copy" } as const;
  const cvBack = { kind: "cvBack", to: 3, company: null, role: null } as const;
  const headings = (language: "en" | "ar") =>
    [copy, cvBack].map((ask) => approvalTitle(wordsOf.getFixedT(language), ask, language));
  assert.deepEqual(headings("en"), [
    "The agent suggests a copy to try another CV",
    "The agent suggests using this CV in the original application",
  ]);
  assert.deepEqual(headings("ar"), [
    "يقترح الوكيل نسخة لتجربة سيرة أخرى",
    "يقترح الوكيل استخدام هذه السيرة في الطلب الأصلي",
  ]);
  for (const ask of [copy, cvBack]) assert.equal(leavesOut(ask, roomAt(0)), false);
});

void test("a copy made on the card has the card's line alone, and one the person made its own", () => {
  const events: readonly FeedEvent[] = [
    { kind: "approval", number: 1, asks: "copy", at: at(12) },
    {
      kind: "approvalAnswer",
      number: 1,
      answer: "allowed",
      added: COPY.id,
      named: COPY,
      at: at(13),
    },
  ];
  const member = { company: "Harbor Grid", cv: "Support", sent: null, status: "needsYou" } as const;
  const job = view([run([...events])], { fillDue: false });
  const own = job.application.id;
  const first = { ...member, id: own, name: "Designer", cameFrom: null, addedAt: at(0) };
  const copy = (id: string, second: number) => ({
    ...member,
    id,
    name: `Designer (${id})`,
    cameFrom: own,
    addedAt: at(second),
  });
  const members = [first, copy(String(COPY.id), 13), copy("11", 20)];
  const family: Family = { members, fork: false };
  const { feed } = applicationOf({ ...job, family }, WORDS, NOW);
  const lines = feed.flatMap((item) => {
    if (item.kind === "copyMade") return [item.to.name];
    return item.kind === "approval" ? [`on the card: ${item.added?.role ?? ""}`] : [];
  });
  assert.deepEqual(lines, ["on the card: Designer (2)", "Designer (11)"]);
});
