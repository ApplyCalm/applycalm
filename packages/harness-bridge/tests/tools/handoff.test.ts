// ac_handoff over MCP, as Codex calls it, on a real workspace folder (ARCHITECTURE §3.6 and §4.3):
// the fill turn's agent gives the tab to the person, and ApplyCalm answers at once. Claude chose
// these while the owner was away (PROGRESS, Questions 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import { endRun, runsOf } from "@applycalm/core/runs";
import {
  call,
  type FillRun,
  kinds,
  statuses,
  store,
  toolNames,
  withRun,
  wordsOf,
} from "./fill-run.ts";

const READY = {
  reason: "ready_to_submit",
  message: "Every field is filled and your CV is attached. Read the form, then press Submit.",
};

const withFill = (body: (run: FillRun) => Promise<void>) => withRun("handoff", body);

void test("the fill turn's workspace tools are the profile's, ac_handoff, the question tools and the playbook's, and nothing else", () =>
  withFill(async ({ server }) => {
    assert.deepEqual(await toolNames(server), [
      "ac_profile_get",
      "ac_experience_search",
      "ac_handoff",
      "ac_qa_lookup",
      "ac_ask_user",
      "ac_playbook_get",
    ]);
  }));

void test("ac_handoff gives the tab to the person, answers at once and makes the application ready", () =>
  withFill(async ({ server, folder, application, handed }) => {
    const result = await call(server, "ac_handoff", READY);
    assert.equal(result?.isError, false);
    // The app learns it at once, while the agent's turn may still be ending.
    assert.equal(handed(), 1);
    assert.deepEqual(result?.structuredContent, { handedOver: true });
    assert.deepEqual(await statuses(folder), ["ready", "in_progress"]);
    const [last] = (await store(folder, runsOf(application))).flatMap((run) => run.events);
    assert.deepEqual(last?.kind === "handoff" ? [last.reason, last.message] : [], [
      READY.reason,
      READY.message,
    ]);
  }));

void test("a handoff for another reason makes the application wait on the person", () =>
  withFill(async ({ server, folder }) => {
    const next = { reason: "button_needs_human", message: "Press Next to see the last questions." };
    assert.equal((await call(server, "ac_handoff", next))?.isError, false);
    assert.deepEqual(await statuses(folder), ["needs_you", "in_progress"]);
  }));

void test("a handoff with a reason outside the list, or no words for the person, is refused", () =>
  withFill(async ({ server, folder, application, handed }) => {
    for (const wrong of [
      { ...READY, reason: "submitted" },
      { ...READY, message: "" },
      { ...READY, message: "x".repeat(1001) },
      { reason: READY.reason },
    ]) {
      const result = await call(server, "ac_handoff", wrong);
      assert.ok(result === undefined || result.isError, JSON.stringify(wrong).slice(0, 80));
    }
    assert.deepEqual(await kinds(folder, application), []);
    assert.deepEqual(await statuses(folder), ["in_progress", "in_progress"]);
    assert.equal(handed(), 0);
  }));

void test("a handoff after the run ended keeps nothing", () =>
  withFill(async ({ server, folder, application, run, handed }) => {
    await store(folder, endRun(run, "ended", { kind: "ended", reason: "byPerson" }));
    const late = await call(server, "ac_handoff", READY);
    assert.ok(late === undefined || late.isError);
    assert.deepEqual(await kinds(folder, application), ["ended"]);
    assert.deepEqual(await statuses(folder), ["in_progress", "in_progress"]);
    assert.equal(handed(), 0);
  }));

void test("ac_handoff leaves a question the person can answer on a card to ac_ask_user", () =>
  withFill(async ({ server }) => {
    const words = await wordsOf(server, "ac_handoff");
    assert.match(words, /unknown_question: [^.]*a question card cannot take/);
    assert.match(words, /ac_ask_user/);
  }));

// The last card on a host, when plain http, names its https site only on the schemes' own ports
// (guard/site.ts).
void test("ac_handoff says which confirmed host on another scheme is no other site, by its ports", () =>
  withFill(async ({ server }) => {
    const words = await wordsOf(server, "ac_handoff");
    assert.match(
      words,
      /site_not_confirmed: [^.]*another scheme or port, except https on port 443 when the last form the person confirmed on that host is plain http on port 80\./,
    );
  }));
