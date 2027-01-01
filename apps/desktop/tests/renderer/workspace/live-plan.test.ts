// The feed's lines for what the agent scheduled for later (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { newsOf } from "../../../src/renderer/workspace/feed-news.ts";
import { applicationOf } from "../../../src/renderer/workspace/live-job.ts";
import { planWords } from "../../../src/renderer/workspace/plan-words.ts";
import type { FeedEvent } from "../../../src/shared/job.ts";
import { at, NOW, run, view, WORDS } from "./fill-view.ts";

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { app: en } },
  ns: ["app"],
  defaultNS: "app",
  interpolation: { escapeValue: false },
});
const PLAN = { kind: "followUpPlan", days: 21, at: at(9) } as const;
const shown = (event: FeedEvent, status: "inProgress" | "applied") =>
  applicationOf(view([run([event])], { status }), WORDS, NOW).feed.filter(
    ({ kind }) => kind === "followUpPlan" || kind === "followTip",
  );

const TAKEN = { ...PLAN, usual: true } as const;

void test("a planned follow-up can change until the application is sent", () => {
  const line = { ...PLAN, at: new Date(at(9)) };
  assert.deepEqual(shown(PLAN, "inProgress"), [{ ...line, open: "7" }]);
  assert.deepEqual(shown(PLAN, "applied"), [line]);
  assert.deepEqual(shown(TAKEN, "inProgress"), [{ ...line, usual: true, open: "7" }]);
  assert.deepEqual(shown(TAKEN, "applied"), [{ ...line, usual: true }]);
});

/** What the line says with the reminder `usual` days after sending in Settings, 0 being off. */
const says = (event: FeedEvent, status: "inProgress" | "applied", usual: number) => {
  const [item] = shown(event, status);
  assert.ok(item?.kind === "followUpPlan");
  return planWords(i18n.t, item, "en", usual).replaceAll(/\s/gu, " ");
};

const promise = (days: number) =>
  `ApplyCalm will remind you to follow up ${days} days after you send this application`;

void test("the line promises only a reminder that comes", () => {
  assert.equal(says(PLAN, "inProgress", 7), `${promise(21)}.`);
  assert.equal(says(TAKEN, "inProgress", 14), `${promise(14)}, as usual.`);
  const off = "Reminders to follow up are off in Settings, so you get none for this application.";
  assert.deepEqual([says(PLAN, "inProgress", 0), says(TAKEN, "inProgress", 0)], [off, off]);
  // The reminder has its day by then, and the person may have moved or removed it.
  const planned = "The agent planned your reminder to follow up 21 days after sending.";
  const took = "You took your usual time to follow up in place of the agent's.";
  assert.deepEqual([says(PLAN, "applied", 7), says(TAKEN, "applied", 7)], [planned, took]);
});

void test("a screen reader hears the line again as its days change", () => {
  const first = newsOf(undefined, shown(PLAN, "inProgress"));
  const taken = shown(TAKEN, "inProgress");
  const { heard, news } = newsOf(first.heard, taken);
  assert.deepEqual(news?.entries, taken);
  assert.deepEqual(newsOf(heard, taken).news?.entries ?? [], []);
  const planned = shown(PLAN, "inProgress");
  const back = newsOf(heard, planned);
  assert.deepEqual(back.news?.entries, planned);
  assert.deepEqual(newsOf(back.heard, taken).news?.entries, taken);
});

void test("the word on following an employer names the application it is for", () => {
  assert.deepEqual(shown({ kind: "followTip", at: at(9) }, "inProgress"), [
    { kind: "followTip", at: new Date(at(9)), application: "7" },
  ]);
});
