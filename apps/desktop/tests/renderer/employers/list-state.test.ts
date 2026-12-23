import assert from "node:assert/strict";
import { test } from "node:test";
import { createInstance } from "i18next";
import en from "../../../locales/en/app.json" with { type: "json" };
import { isolated } from "../../../src/renderer/format.ts";
import { listState } from "../../../src/renderer/employers/list-state.ts";

const READ = new Date(2026, 11, 22, 9, 15).toISOString();
const DUE = new Date(2026, 11, 25, 14).toISOString();
const NOW = Date.parse(DUE) - 1;

const words = async () => {
  const instance = createInstance();
  return instance.init({ lng: "en", resources: { en: { translation: en } } });
};

void test("a list says when and where it was last read", async () => {
  const t = await words();
  const state = listState(
    t,
    { system: "lever-eu", readAt: READ, dueAt: DUE, problem: null },
    "en-u-hc-h23",
    NOW,
  );
  assert.deepEqual(state, {
    read: `Last read ${isolated("Dec 22, 2026, 09:15")} on Lever`,
    problem: undefined,
  });
});

void test("a list that could not be read says why and until when the app waits", async () => {
  const t = await words();
  const told = (["gone", "refused", "noAnswer", "unreadable", "tooLong"] as const).map(
    (problem) =>
      listState(t, { system: "ashby", readAt: READ, dueAt: DUE, problem }, "en-u-hc-h23", NOW)
        .problem,
  );
  assert.equal(
    told[1],
    `Ashby refused to show ApplyCalm this job list. ApplyCalm waits until ${isolated("Dec 25, 2026, 14:00")} before it tries again.`,
  );
  assert.equal(new Set(told).size, told.length);
});

void test("a list never read yet says that the jobs added before its first read are not new", async () => {
  const t = await words();
  const told = { system: "ashby", readAt: null, dueAt: DUE, problem: "noAnswer" } as const;
  assert.equal(
    listState(t, told, "en-u-hc-h23", NOW).problem,
    `Ashby did not answer. Your computer may have been offline. ApplyCalm waits until ${isolated("Dec 25, 2026, 14:00")} before it tries again. Jobs added after its first reading are new.`,
  );
});

void test("a list not read yet says when it will be, unless that is now or a problem says it", async () => {
  const t = await words();
  const read = (problem: "gone" | null, now: number) =>
    listState(t, { system: "lever", readAt: null, dueAt: DUE, problem }, "en-u-hc-h23", now).read;
  assert.equal(
    read(null, NOW),
    `ApplyCalm reads this list on Lever after ${isolated("Dec 25, 2026, 14:00")}. Jobs added after that are new.`,
  );
  assert.equal(read(null, Date.parse(DUE)), "Not read yet");
  assert.equal(read("gone", NOW), "Not read yet");
});
