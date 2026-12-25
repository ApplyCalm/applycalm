// The side chat as the page keeps it: whether it is open, what the person has seen of it and the box
// its questions are written in, which the message box's /side fills.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { MESSAGE_MAX } from "../../../src/shared/job.ts";
import type { SideAsk, SideAsked, SideQuestion } from "../../../src/shared/side-chat.ts";
import { boxes } from "../../../src/renderer/workspace/box-draft.ts";
import type { AskedModel } from "../../../src/renderer/workspace/model-mention.ts";
import {
  askSide,
  closeSide,
  forgetSide,
  openSide,
  seeSide,
  sideBox,
  sideMark,
  sides,
} from "../../../src/renderer/workspace/side-box.ts";

const OWN = { account: null, model: null, effort: null, serviceTier: null };
const MODEL: AskedModel = {
  key: "claude:claude/opus",
  source: { id: "claude", name: "Claude Code", kind: "cli" },
  label: "Opus 4.6",
  agent: { cli: "claude", model: "claude/opus" },
};

let asked: SideAsk[] = [];
let came: SideAsked = "asked";
const ask = async (question: SideAsk): Promise<SideAsked> => {
  asked.push(question);
  return came;
};
beforeEach(() => {
  asked = [];
  came = "asked";
});

const box = (application: string) => {
  const { text, asks, unsent } = boxes.get(sideBox(application));
  return { text, asks, unsent };
};
const EMPTY = { text: "", asks: undefined, unsent: false };
const write = (application: string, text: string, asks?: AskedModel) =>
  boxes.change(sideBox(application), (now) => ({ ...now, text, asks }));

void test("a question goes to the application's own agent, whom the page names, and leaves the box", async () => {
  write("1", "  Is it remote? ");
  await askSide({ application: "1", agent: OWN, ask });
  assert.deepEqual(asked, [{ application: "1", text: "Is it remote?", to: "codex:own" }]);
  assert.deepEqual(box("1"), EMPTY);
});

void test("a model named with @ gets one question alone", async () => {
  write("2", "Is it remote?", MODEL);
  await askSide({ application: "2", agent: OWN, ask });
  assert.deepEqual(asked, [
    { application: "2", text: "Is it remote?", agent: MODEL.agent, to: "claude" },
  ]);
  assert.deepEqual(box("2"), EMPTY);
});

void test("a question that was not asked stays in the box, which says why", async () => {
  for (const [answer, unsent] of [
    ["busy", "sideBusy"],
    ["changed", "helperChanged"],
  ] as const) {
    came = answer;
    write("3", "Is it remote?", MODEL);
    await askSide({ application: "3", agent: OWN, ask });
    assert.deepEqual(box("3"), { text: "Is it remote?", asks: MODEL, unsent });
  }
});

void test("a box with nothing the app would take asks nothing", async () => {
  for (const text of ["  ", "a".repeat(MESSAGE_MAX + 1)]) {
    write("4", text);
    await askSide({ application: "4", agent: OWN, ask });
    assert.equal(box("4").text, text);
  }
  assert.deepEqual(asked, []);
});

void test("/side opens the side chat, and with a question asks it at once", async () => {
  const to = { application: "5", agent: OWN, ask };
  await openSide(to, { text: "", asks: undefined });
  assert.equal(sides.get("5").open, true);
  assert.deepEqual(asked, []);
  await openSide(to, { text: "Is it remote?", asks: MODEL });
  assert.deepEqual(asked, [
    { application: "5", text: "Is it remote?", agent: MODEL.agent, to: "claude" },
  ]);
});

void test("a question joins a draft of the side chat and waits for the person's own Send", async () => {
  write("6", "Who runs the team?", MODEL);
  await openSide({ application: "6", agent: OWN, ask }, { text: "Is it remote?", asks: undefined });
  assert.deepEqual(asked, []);
  assert.deepEqual(box("6"), {
    text: "Who runs the team?\n\nIs it remote?",
    asks: MODEL,
    unsent: false,
  });
});

const question = (id: number, state: SideQuestion["state"]): SideQuestion => ({
  id,
  question: "Is it remote?",
  agent: { ...OWN, accountName: null },
  state,
  why: null,
  answer: state === "answered" ? "Yes." : null,
  askedAt: "2026-12-25T08:00:00.000Z",
  endedAt: state === "working" ? null : "2026-12-25T08:01:00.000Z",
});

void test("the button marks a question at work, then an answer the person has not seen", () => {
  assert.equal(sideMark([], 0), undefined);
  assert.equal(sideMark([question(1, "answered"), question(2, "working")], 1), "working");
  assert.equal(sideMark([question(1, "answered"), question(2, "answered")], 1), "new");
  assert.equal(sideMark([question(2, "answered")], 2), undefined);
  // Before the page has read what there was, nothing counts as new.
  assert.equal(sideMark([question(2, "answered")], undefined), undefined);
  // The person ended this one, so its end is no news.
  assert.equal(sideMark([question(3, "stopped")], 2), undefined);
});

void test("what ended before the page read it was seen, and later ends once the side chat is open", async () => {
  seeSide("7", [question(1, "answered")]);
  assert.equal(sides.get("7").seen, 1);
  const two = [question(1, "answered"), question(2, "answered")];
  seeSide("7", two);
  assert.equal(sideMark(two, sides.get("7").seen), "new");
  await openSide({ application: "7", agent: OWN, ask });
  seeSide("7", two);
  assert.equal(sideMark(two, sides.get("7").seen), undefined);
  closeSide("7");
  assert.equal(sides.get("7").open, false);
  seeSide("8", []);
  assert.equal(sides.get("8").seen, 0);
});

void test("a deleted side chat takes its draft along", () => {
  write("9", "Is it remote?", MODEL);
  forgetSide("9");
  assert.deepEqual(box("9"), EMPTY);
  assert.equal(sides.get("9").open, false);
});
