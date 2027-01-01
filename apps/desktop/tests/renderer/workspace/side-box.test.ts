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
  closeDeleted,
  closeSide,
  deleteSide,
  endedId,
  openSide,
  seeSide,
  sideBox,
  sideMark,
  sideNews,
  sides,
  waitsFor,
} from "../../../src/renderer/workspace/side-box.ts";

const OWN = { account: null, model: null, effort: null, serviceTier: null };
const MODEL: AskedModel = {
  key: "claude:claude/opus",
  source: { id: "claude", name: "Claude Code", kind: "cli" },
  label: "Opus 4.6",
  agent: { cli: "claude", model: "claude/opus" },
};
const OTHER: AskedModel = { ...MODEL, label: "Sonnet 5.6" };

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

void test("a question that was not asked stays in the box, which says why", async () => {
  for (const [answer, unsent] of [
    ["busy", "sideBusy"],
    ["changed", "helperChanged"],
    ["deleting", "sideDeleting"],
  ] as const) {
    came = answer;
    write("3", "Is it remote?", MODEL);
    await askSide({ application: "3", agent: OWN, ask });
    assert.deepEqual(box("3"), { text: "Is it remote?", asks: MODEL, unsent });
  }
});

void test("a question that waited for another may go once that one ended", async () => {
  came = "busy";
  write("55", "Is it remote?");
  await askSide({ application: "55", agent: OWN, ask });
  seeSide("55", [question(1, "working")]);
  assert.equal(box("55").unsent, "sideBusy");
  seeSide("55", [question(1, "answered")]);
  assert.deepEqual(box("55"), { ...EMPTY, text: "Is it remote?" });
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
  assert.deepEqual(box("5"), EMPTY);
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

void test("a question joins a model picked before the side chat was closed, and waits for Send", async () => {
  const to = { application: "16", agent: OWN, ask };
  await openSide(to);
  write("16", "", MODEL);
  closeSide("16");
  assert.equal(sides.get("16").open, false);
  await openSide(to, { text: "Is it remote?", asks: undefined });
  assert.deepEqual(asked, []);
  assert.deepEqual(box("16"), { text: "Is it remote?", asks: MODEL, unsent: false });
  await askSide(to);
  assert.equal(asked.map(({ to: whom }) => whom).join(), "claude");
});

void test("a question that names its own model goes at once, over a model picked alone before", async () => {
  write("17", "", MODEL);
  const other = { agent: { ...MODEL.agent, model: "other-model" } };
  const to = { application: "17", agent: OWN, ask };
  await openSide(to, { text: "Is it remote?", asks: { ...MODEL, ...other } });
  assert.deepEqual(
    asked.map(({ agent }) => agent),
    [other.agent],
  );
  assert.deepEqual(box("17"), EMPTY);
});

void test("a question written while one is on its way keeps its words and its model", async () => {
  const kept = Promise.withResolvers<SideAsked>();
  const to = { application: "10", agent: OWN, ask: () => kept.promise };
  write("10", "Who runs the team?", MODEL);
  const first = askSide(to);
  // "/side" from the message box, on the same model.
  await openSide(to, { text: "Is it remote?", asks: MODEL });
  kept.resolve("asked");
  await first;
  assert.deepEqual(box("10"), { text: "Is it remote?", asks: MODEL, unsent: false });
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
  const read = [question(1, "answered"), question(2, "working")];
  assert.equal(sideMark(read, 1, true), undefined, "a read that failed since");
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

void test("an end is said once, also one the page never saw at work", () => {
  const [one, two] = [question(1, "answered"), question(2, "answered")];
  // What stands as the page first reads the side chat is no news.
  assert.equal(sideNews([one], undefined), undefined);
  assert.equal(sideNews([one, two], endedId([one])), two);
  assert.equal(sideNews([one, two], endedId([one, two])), undefined);
  assert.equal(sideNews([one, question(2, "working")], 1), undefined);
  assert.equal(sideNews([one, question(2, "stopped")], 1), undefined);
  assert.equal(sideNews([question(1, "failed")], endedId([]))?.id, 1);
});

void test("a delete takes the draft along, and leaves what the person writes after their yes", async () => {
  const cleared = Promise.withResolvers<void>();
  await openSide({ application: "9", agent: OWN, ask });
  write("9", "Is it remote?", MODEL);
  const deleting = deleteSide("9", () => cleared.promise);
  assert.deepEqual(box("9"), EMPTY);
  write("9", "Who runs the team?");
  came = "deleting";
  await askSide({ application: "9", agent: OWN, ask });
  assert.equal(box("9").unsent, "sideDeleting");
  cleared.resolve();
  await deleting;
  closeDeleted("9");
  assert.deepEqual(box("9"), { ...EMPTY, text: "Who runs the team?" });
  assert.equal(sides.get("9").open, true, "the person writes there");
});

void test("a deleted side chat closes when nothing was written since, and stays for a named model", async () => {
  for (const [application, asks] of [
    ["11", undefined],
    ["12", MODEL],
  ] as const) {
    await openSide({ application, agent: OWN, ask });
    await deleteSide(application, async () => undefined);
    write(application, " ", asks);
    closeDeleted(application);
    assert.equal(sides.get(application).open, asks !== undefined);
  }
});

void test("a delete that fails gives the draft back, before what the person wrote since", async () => {
  const failed = new Error("The disk is full.");
  for (const [application, since, later, text, asks] of [
    ["13", "", undefined, "Is it remote?", MODEL],
    ["14", "Who runs the team?", undefined, "Is it remote?\n\nWho runs the team?", MODEL],
    ["15", "", OTHER, "Is it remote?", OTHER],
  ] as const) {
    const cleared = Promise.withResolvers<void>();
    write(application, "Is it remote?", MODEL);
    const deleting = deleteSide(application, () => cleared.promise);
    write(application, since, later);
    came = "deleting";
    await askSide({ application, agent: OWN, ask });
    cleared.reject(failed);
    await assert.rejects(deleting, failed);
    // The next Send goes out again, so nothing says that the side chat is being deleted.
    assert.deepEqual(box(application), { text, asks, unsent: false });
    [asked, came] = [[], "asked"];
    await askSide({ application, agent: OWN, ask });
    assert.deepEqual(asked, [{ application, text, to: "claude", agent: asks.agent }]);
    assert.deepEqual(box(application), EMPTY);
  }
});

void test("the side chat says it waits for a yes to the site only where one is due", () => {
  const listed = { id: "1", company: null, role: null, location: null, sourceUrl: null };
  const rest = { changedAt: "2026-12-25T08:00:00.000Z", postingClosedAt: null };
  const at = (route: "site" | "board" | "email" | null, takesPictures: boolean) =>
    waitsFor({ takesPictures, application: { ...listed, ...rest, status: "inbox", route } });
  assert.equal(at(null, false), "route");
  assert.equal(at("site", false), "site");
  assert.equal(at("board", false), "site");
  assert.equal(at("email", false), "route");
  // A job by email or on a board alone has no site to confirm.
  for (const route of ["site", "board", "email"] as const) assert.equal(at(route, true), undefined);
});
