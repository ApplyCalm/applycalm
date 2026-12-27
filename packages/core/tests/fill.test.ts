// Filling the form (PRD, Journey B steps 6 and 8): after Approve CV the fill turn is due on the
// employer's site the person confirmed, its runs keep what ApplyCalm saw the agent fill, and a
// handoff gives the tab to the person. Claude chose these while the owner was away (Questions 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  fillAgain,
  handBack,
  handedOver,
  handOff,
  keepAttached,
  keepFilled,
  noteClosedPages,
  noteFormGone,
} from "../src/fill.ts";
import { dueByAnswers, dueTurn } from "../src/fit.ts";
import { listApplications } from "../src/applications.ts";
import { loadProfile, saveProfile } from "../src/profile.ts";
import { keepMessage, startsOnMessage, takeMessages, toldMessages } from "../src/messages.ts";
import { answerQuestion, askQuestion } from "../src/questions.ts";
import { endRun, RunEnded, runsOf, startRun } from "../src/runs.ts";
import { noteMaybeSent } from "../src/sent-forms.ts";
import { moveApplication } from "../src/tracking.ts";
import {
  approved,
  atTime,
  BOARD,
  failure,
  inStore,
  iso,
  lastEvents,
  MINUTE,
  NOW,
  status,
} from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const VISA = "Do you need a visa to work in the UK?";
const VISA_AR = "هل تحتاج إلى تأشيرة للعمل في المملكة المتحدة؟";

void test("after Approve CV on the site the person confirmed the fill turn is due, and on a job board the pack turn", () =>
  inFolder(async (folder) => {
    const onSite = await approved(folder);
    assert.equal(await inStore(folder, dueTurn(onSite)), "fill");
    const onBoard = await approved(folder, BOARD);
    assert.equal(await inStore(folder, dueTurn(onBoard)), "pack");
  }));

void test("a fill turn keeps each field the agent filled, from the profile only when it matches a fact", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const fields = [
      { field: "Email", value: " RANA@example.com " },
      { field: "First name", value: "Rana" },
      { field: "Current company", value: "Lumen Atlas" },
      { field: "Why Kestrel Maps?", value: "I like maps that couriers can read at a glance." },
    ];
    for (const filled of fields) await atTime(folder, NOW + MINUTE, keepFilled(fill, filled));
    await atTime(folder, NOW + MINUTE, keepAttached(fill, { field: "Resume", file: "resume.pdf" }));
    const at = iso(NOW + MINUTE);
    assert.deepEqual(await lastEvents(folder, application, 5), [
      { kind: "filled", field: "Email", from: "profile", at },
      { kind: "filled", field: "First name", from: "profile", at },
      { kind: "filled", field: "Current company", from: "profile", at },
      { kind: "filled", field: "Why Kestrel Maps?", from: "other", at },
      { kind: "attached", field: "Resume", file: "resume.pdf", at },
    ]);
  }));

// Found by the gap review of 2026-12-13 (finding 15): a value alone named any saved answer that
// held it, so a Yes for one question counted as the saved Yes of another.
void test("a field takes a saved answer's credit only when its name or a group around it asks that answer's question", () =>
  inFolder(async (folder) => {
    const first = await approved(folder);
    const asked = await atTime(folder, NOW, startRun(first, "codex"));
    await atTime(folder, NOW, askQuestion(asked, { question: VISA }));
    await atTime(folder, NOW, answerQuestion(first, { number: 1, text: "Yes", save: true }));
    const second = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(second, "codex"));
    const fields = [
      { field: "Yes", groups: ["Are you over 18?"], value: "Yes" },
      { field: "Yes", groups: ["Your details", `${VISA} *`], value: "Yes" },
      { field: "Do you need a visa to work in the UK (required)", value: " yes " },
      // The second field of one name in one group, such as a second school.
      { field: "School", groups: ["Education"], nth: 1, value: "Yes" },
    ];
    for (const filled of fields) await atTime(folder, NOW + MINUTE, keepFilled(fill, filled));
    const at = iso(NOW + MINUTE);
    assert.deepEqual(await lastEvents(folder, second, 4), [
      { kind: "filled", field: "Yes", groups: ["Are you over 18?"], from: "other", at },
      { kind: "filled", field: "Yes", groups: ["Your details", `${VISA} *`], from: "saved", at },
      {
        kind: "filled",
        field: "Do you need a visa to work in the UK (required)",
        from: "saved",
        at,
      },
      { kind: "filled", field: "School", groups: ["Education"], nth: 1, from: "other", at },
    ]);
  }));

// Found by the council on #214: a mark that sets the direction of an Arabic label kept it from
// its saved question, and a question of marks alone asked what a field with no name asks.
void test("a label's direction marks count for nothing, and a question of marks alone asks nothing", () =>
  inFolder(async (folder) => {
    const first = await approved(folder);
    const asked = await atTime(folder, NOW, startRun(first, "codex"));
    await atTime(folder, NOW, askQuestion(asked, { question: VISA_AR }));
    await atTime(folder, NOW, askQuestion(asked, { question: "?" }));
    await atTime(folder, NOW, answerQuestion(first, { number: 1, text: "نعم", save: true }));
    await atTime(folder, NOW, answerQuestion(first, { number: 2, text: "Yes", save: true }));
    const second = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(second, "codex"));
    const fields = [
      { field: `${VISA_AR}\u200F`, value: "نعم" },
      { field: "", value: "Yes" },
    ];
    for (const filled of fields) await atTime(folder, NOW + MINUTE, keepFilled(fill, filled));
    const at = iso(NOW + MINUTE);
    assert.deepEqual(await lastEvents(folder, second, 2), [
      { kind: "filled", field: `${VISA_AR}\u200F`, from: "saved", at },
      { kind: "filled", field: "", from: "other", at },
    ]);
  }));

void test("a value and a label in wide letters, with the mark of a required field in its language, keep their source", () =>
  inFolder(async (folder) => {
    const first = await approved(folder);
    const asked = await atTime(folder, NOW, startRun(first, "codex"));
    const saved = [
      ["希望年収", "600万円"],
      ["Gehaltsvorstellung", "60.000 EUR"],
      ["입사 가능일", "2031-03-01"],
      ["เงินเดือนที่ต้องการ", "40000"],
      ["ガス H₂ の経験", "2年"],
    ] as const;
    for (const [question] of saved) await atTime(folder, NOW, askQuestion(asked, { question }));
    for (const [at, [, text]] of saved.entries())
      await atTime(folder, NOW, answerQuestion(first, { number: at + 1, text, save: true }));
    const second = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(second, "codex"));
    const fields = [
      { field: "希望年収（必須）：", value: "６００万円" },
      { field: "Gehaltsvorstellung (Pflichtfeld)", value: "60.000 EUR" },
      { field: "[필수] 입사 가능일", value: "2031-03-01" },
      { field: "希望年収（手取り）", value: "600万円" },
      { field: "เงินเดือนที่ต้องการ (จำเป็น)", value: "40000" },
      { field: "ｶﾞｽ H₂ の経験（必須）", value: "２年" },
      { field: "ガス H2 の経験", value: "2年" },
      { field: "メール", value: "ｒａｎａ＠ｅｘａｍｐｌｅ．ｃｏｍ" },
    ];
    for (const filled of fields) await atTime(folder, NOW + MINUTE, keepFilled(fill, filled));
    const kept = await lastEvents(folder, second, fields.length);
    assert.deepEqual(
      kept?.map((event) => (event.kind === "filled" ? event.from : event.kind)),
      ["saved", "saved", "saved", "other", "saved", "saved", "other", "profile"],
    );
  }));

void test("a label and a value with an accent written as a mark of its own keep their source", () =>
  inFolder(async (folder) => {
    const first = await approved(folder);
    const asked = await atTime(folder, NOW, startRun(first, "codex"));
    await atTime(folder, NOW, askQuestion(asked, { question: "Votre r\u00E9gion ?" }));
    await atTime(
      folder,
      NOW,
      answerQuestion(first, { number: 1, text: "Qu\u00E9bec", save: true }),
    );
    const second = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(second, "codex"));
    const filled = { field: "Votre re\u0301gion *", value: "Que\u0301bec" };
    await atTime(folder, NOW + MINUTE, keepFilled(fill, filled));
    const [kept] = (await lastEvents(folder, second, 1)) ?? [];
    assert.equal(kept?.kind === "filled" ? kept.from : kept?.kind, "saved");
  }));

void test("a field that holds a wanted role takes it from the profile, and a Yes does not", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const profile = await inStore(folder, loadProfile);
    assert.ok(profile !== undefined);
    const preferences = { targetRoles: "Editor\nHelp writer", remote: "yes" };
    await atTime(folder, NOW, saveProfile({ ...profile, preferences }));
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    for (const filled of [
      { field: "Role you want", value: "Help writer" },
      { field: "Do you need a visa?", value: "Yes" },
    ])
      await atTime(folder, NOW, keepFilled(fill, filled));
    const from = (await lastEvents(folder, application, 2))?.map((event) =>
      event.kind === "filled" ? event.from : event.kind,
    );
    assert.deepEqual(from, ["profile", "other"]);
  }));

void test("a run that ended keeps no fill and no handoff", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, endRun(fill, "ended", { kind: "ended", reason: "byPerson" }));
    const late = [
      keepFilled(fill, { field: "Email", value: "rana@example.com" }),
      keepAttached(fill, { field: "Resume", file: "resume.pdf" }),
      handOff(fill, { reason: "ready_to_submit", message: "The form is filled." }),
    ];
    for (const effect of late) assert.ok((await failure(folder, effect)) instanceof RunEnded);
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { kind: "ended", reason: "byPerson", at: iso(NOW) },
    ]);
  }));

void test("a handoff ready to submit makes the application ready, and no turn is due after it", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = {
      reason: "ready_to_submit" as const,
      message: "Read the form, then press Submit.",
    };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { kind: "handoff", ...ready, at: iso(NOW + MINUTE) },
    ]);
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

const READY = { reason: "ready_to_submit" as const, message: "Read it, then submit." };

/** An application whose form was handed over as ready, by a run that ended. */
const handedReady = async (folder: string) => {
  const application = await approved(folder);
  const fill = await atTime(folder, NOW, startRun(application, "codex"));
  await atTime(folder, NOW + MINUTE, handOff(fill, READY));
  return { application, fill };
};

void test("a filled form whose page is gone is filled again on the person's word, and then waits as ready", () =>
  inFolder(async (folder) => {
    const { application, fill } = await handedReady(folder);
    const again = fillAgain(application);
    // The turn that fills it still ends, so there is nothing to fill again yet.
    assert.equal(await atTime(folder, NOW + MINUTE, again), false);
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, again), true);
    const noted = [{ kind: "formGone", at: iso(NOW + 2 * MINUTE) }];
    assert.deepEqual(await lastEvents(folder, application, 1), noted);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    // A second press finds the fill due already.
    assert.equal(await atTime(folder, NOW + 3 * MINUTE, again), true);
    assert.deepEqual(await lastEvents(folder, application, 1), noted);
    const next = await atTime(folder, NOW + 4 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 5 * MINUTE, handOff(next, READY));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
  }));

void test("a form that may have been sent, or whose application left work, is not filled again", () =>
  inFolder(async (folder) => {
    const { application, fill } = await handedReady(folder);
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    await atTime(folder, NOW + 2 * MINUTE, moveApplication(application, "archived"));
    assert.equal(await atTime(folder, NOW + 2 * MINUTE, fillAgain(application)), false);
    await atTime(folder, NOW + 3 * MINUTE, moveApplication(application, "ready"));
    await atTime(folder, NOW + 4 * MINUTE, noteMaybeSent(application, "apply.kestrel.example"));
    assert.equal(await atTime(folder, NOW + 5 * MINUTE, fillAgain(application)), false);
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a form that waited as ready when the app closed waits on the person, once, and moves no row", () =>
  inFolder(async (folder) => {
    const { application, fill } = await handedReady(folder);
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    const changed = async () =>
      (await inStore(folder, listApplications)).map(({ status: is, updatedAt }) => [is, updatedAt]);
    const [[, before] = []] = await changed();
    for (const minute of [2, 3]) await atTime(folder, NOW + minute * MINUTE, noteClosedPages);
    assert.deepEqual(await changed(), [["needs_you", before]]);
    const noted = [{ kind: "pageClosed", at: iso(NOW + 2 * MINUTE) }];
    assert.deepEqual((await lastEvents(folder, application, 2))?.slice(1), noted);
    assert.equal(await inStore(folder, dueTurn(application)), "none", "nothing starts by itself");
    assert.equal(await atTime(folder, NOW + 4 * MINUTE, fillAgain(application)), true);
    const next = await atTime(folder, NOW + 5 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 6 * MINUTE, handOff(next, READY));
    assert.deepEqual(
      (await changed()).map(([is]) => is),
      ["ready"],
    );
  }));

void test("a fill that takes a tab without the form notes it as gone once, and one with nothing filled notes nothing", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const kinds = async () =>
      (await inStore(folder, runsOf(application)))
        .flatMap((run) => run.events)
        .flatMap(({ kind }) => (kind === "formGone" ? [kind] : []));
    const first = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, noteFormGone(application));
    await atTime(folder, NOW, handOff(first, { reason: "login_required", message: "Sign in." }));
    await atTime(folder, NOW, endRun(first, "ended"));
    const second = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, noteFormGone(application));
    assert.deepEqual(await kinds(), [], "nothing was filled in yet");
    await atTime(folder, NOW, handOff(second, READY));
    await atTime(folder, NOW, endRun(second, "ended"));
    await atTime(folder, NOW, keepMessage(application, "Is my phone number in?"));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    await atTime(folder, NOW, startRun(application, "codex"));
    for (const _ of [1, 2]) await atTime(folder, NOW, noteFormGone(application));
    assert.deepEqual(await kinds(), ["formGone"]);
  }));

// Gap review of 2026-12-13, finding 1: a message after a form ready to submit was never read.
void test("a message after a form ready to submit makes the fill due again, which reads it after Hand back", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
    const asked = "Did you put my phone number in?";
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, asked));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    // The tab is the person's until their Hand back, so the message starts nothing (ARCHITECTURE §4.3).
    assert.equal(await inStore(folder, startsOnMessage(application)), false);
    assert.deepEqual((await inStore(folder, toldMessages(application))).newMessages, [asked]);
    const next = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, takeMessages(application));
    // While that turn works, the old ready form waits on it, not on the person (council on #210).
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    await atTime(folder, NOW + 4 * MINUTE, handOff(next, ready));
    assert.equal(await inStore(folder, dueTurn(application)), "none");
  }));

void test("a message stays unread while the fill turn Hand back started is stopped, so Hand back stays", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, "Is my phone in?"));
    const next = await atTime(folder, NOW + 3 * MINUTE, startRun(application, "codex"));
    await atTime(folder, NOW + 3 * MINUTE, takeMessages(application));
    const stopped = { kind: "ended" as const, reason: "byPerson" as const };
    await atTime(folder, NOW + 4 * MINUTE, endRun(next, "ended", stopped));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    // The fill after it is told the message as new, as the stopped turn gave no answer.
    const told = await inStore(folder, toldMessages(application));
    assert.deepEqual(told.newMessages, ["Is my phone in?"]);
  }));

// Council on #210: only the person's Hand back gives the tab to a fill after a ready form.
void test("a message while a fill that asked hands over as ready makes no fill go on by itself", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const asked = { question: "Earliest start date?", draft: "Two weeks", saveable: true };
    const number = await atTime(folder, NOW, askQuestion(fill, asked));
    await atTime(
      folder,
      NOW + MINUTE,
      answerQuestion(application, { number, text: "May", save: false }),
    );
    await atTime(folder, NOW + 2 * MINUTE, keepMessage(application, "Use my work email."));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW + 3 * MINUTE, handOff(fill, ready));
    await atTime(folder, NOW + 3 * MINUTE, endRun(fill, "ended"));
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    assert.equal(await inStore(folder, dueByAnswers(application)), "none");
  }));

void test("a run counts as handed over only once its agent handed the tab to the person", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, keepFilled(fill, { field: "Email", value: "rana@example.com" }));
    assert.equal(await inStore(folder, handedOver(fill)), false);
    const next = { reason: "button_needs_human" as const, message: "Press Next." };
    await atTime(folder, NOW + MINUTE, handOff(fill, next));
    assert.equal(await inStore(folder, handedOver(fill)), true);
  }));

void test("a fill turn the person took control of keeps why it ended, and the fill turn is due again", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const took = { kind: "ended" as const, reason: "tookControl" as const };
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended", took));
    assert.deepEqual(await lastEvents(folder, application, 1), [
      { ...took, at: iso(NOW + MINUTE) },
    ]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("Hand back after a handoff that waits on the person puts the application back in progress", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const next = { reason: "button_needs_human" as const, message: "Press Next." };
    await atTime(folder, NOW + MINUTE, handOff(fill, next));
    assert.deepEqual(await status(folder), [{ status: "needs_you" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
    await atTime(folder, NOW + MINUTE, endRun(fill, "ended"));
    await inStore(folder, handBack(application));
    assert.deepEqual(await status(folder), [{ status: "in_progress" }]);
    assert.equal(await inStore(folder, dueTurn(application)), "fill");
  }));

void test("a handoff from a turn still at work after the person moved the application out of work leaves the move", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    await atTime(folder, NOW, moveApplication(application, "archived"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    assert.deepEqual(await status(folder), [{ status: "archived" }]);
  }));

void test("Hand back leaves a form ready to submit as ready", () =>
  inFolder(async (folder) => {
    const application = await approved(folder);
    const fill = await atTime(folder, NOW, startRun(application, "codex"));
    const ready = { reason: "ready_to_submit" as const, message: "Read it, then submit." };
    await atTime(folder, NOW + MINUTE, handOff(fill, ready));
    await inStore(folder, handBack(application));
    assert.deepEqual(await status(folder), [{ status: "ready" }]);
  }));
