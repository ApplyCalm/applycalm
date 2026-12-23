// Journey C end-to-end in the real Electron app: job-board prepared pack (C1) and email draft (C2),
// each checked by the designer review in `shown()` without launching external OS apps (rule 1).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, freshFolder, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, importCvs, importTurn } from "./fit-steps.ts";
import { untilEnded } from "./fill-steps.ts";
import {
  approvalOf,
  endings,
  firstTurnCalls,
  heard,
  send,
  shownId,
  stopNote,
  toldData,
  toldTasks,
  untilKind,
} from "./job-steps.ts";
import { pdf } from "./interrupted-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LINK = forms.pageUrl("employer");
const JOB = {
  company: "Cedar Loom",
  role: "Frontend Engineer",
  description: "Apply on the regional board or email careers@cedarloom.example.",
  language: "en",
};

function applicationFolder(userData: string): string {
  const root = join(userData, "workspace", "applications");
  const [dir] = readdirSync(root);
  if (dir === undefined) throw new Error("The workspace holds no application folder");
  return join(root, dir);
}

const routeTurns = (kind: "board_only" | "email", finalCall: object) => [
  importTurn("en"),
  {
    calls: [
      { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
      { name: "ac_browser_snapshot", arguments: {} },
      { name: "ac_job_record", arguments: JOB },
      { name: "ac_route_propose", arguments: { kind, evidence: "Shown on the posting." } },
    ],
  },
  FIT_TURN,
  { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] },
  { calls: [finalCall] },
];

async function toApproval(page: Page, say: Say): Promise<void> {
  await importCvs(page);
  await page.getByLabel(say("composer.label")).fill(LINK);
  await page.getByRole("button", { name: say("composer.send") }).click();
  await untilKind(page, "fit");
  await page
    .getByRole("button", { name: say("fit.tailor") })
    .first()
    .click();
  await untilKind(page, "tailor");
}

async function approveAfterFit(page: Page, say: Say): Promise<void> {
  await toApproval(page, say);
  await page
    .getByRole("button", { name: say("workspace.approveCv") })
    .first()
    .click();
}

void test("board_only route prepares a pack after Approve CV and passes the design review", async () => {
  const say = messagesOf("en");
  const packCall = {
    name: "ac_pack_prepare",
    arguments: {
      answers: [
        {
          question: "Why Cedar Loom?",
          answer: "Built accessible map interfaces at Lumen Atlas.",
        },
      ],
      note: "Upload resume.pdf on the job board and paste your answer.",
    },
  };
  const running = await appWith("pack-board", "en", routeTurns("board_only", packCall));
  try {
    await approveAfterFit(running.page, say);
    const card = running.page.locator('[data-part="pack-card"]');
    await shown(card);
    assert.equal(await card.getByText(say("pack.heading")).isVisible(), true);
    assert.equal(await card.getByText("Why Cedar Loom?").isVisible(), true);
    await card.getByRole("button", { name: say("pack.copy"), exact: true }).click();
    await shown(card.getByRole("button", { name: say("pack.copied"), exact: true }));
    assert.equal(
      readFileSync(join(running.userData, "copied"), "utf8"),
      "Built accessible map interfaces at Lumen Atlas.",
    );
    const packPath = join(applicationFolder(running.userData), "pack.json");
    assert.equal(existsSync(packPath), true);
    assert.match(readFileSync(packPath, "utf8"), /Why Cedar Loom/);
  } finally {
    await running.close();
  }
});

void test("email route drafts an application email after Approve CV and passes the design review", async () => {
  const say = messagesOf("en");
  const emailCall = {
    name: "ac_email_draft",
    arguments: {
      to: "careers@cedarloom.example",
      subject: "Application: Frontend Engineer",
      body: "Hello Cedar Loom team,\n\nPlease find my tailored CV attached.",
    },
  };
  const running = await appWith("pack-email", "en", routeTurns("email", emailCall));
  try {
    await approveAfterFit(running.page, say);
    const card = running.page.locator('[data-part="email-draft-card"]');
    await shown(card);
    assert.equal(await card.getByText(say("emailDraft.heading")).isVisible(), true);
    assert.equal(await card.getByText("careers@cedarloom.example").isVisible(), true);
    const emailPath = join(applicationFolder(running.userData), "email.json");
    assert.equal(existsSync(emailPath), true);
    assert.match(readFileSync(emailPath, "utf8"), /careers@cedarloom\.example/);
  } finally {
    await running.close();
  }
});

void test("email route in Arabic renders EmailDraftCard and passes the RTL design review", async () => {
  const say = messagesOf("ar");
  const emailCall = {
    name: "ac_email_draft",
    arguments: {
      to: "careers@cedarloom.example",
      subject: "طلب توظيف: مهندس واجهات",
      body: "مرحبا بفريق العمل،\n\nتجدون سيرتي المخصّصة مرفقة.",
    },
  };
  const running = await appWith("pack-email-ar", "ar", [
    importTurn("ar"),
    ...routeTurns("email", emailCall).slice(1),
  ]);
  try {
    await approveAfterFit(running.page, say);
    const card = running.page.locator('[data-part="email-draft-card"]');
    await shown(card);
    assert.equal(await card.getByText(say("emailDraft.heading")).isVisible(), true);
    assert.equal(await card.getByText("careers@cedarloom.example").isVisible(), true);
  } finally {
    await running.close();
  }
});

const PARTS = ["Day", "Year", "Month", "Date", "Name", "Branch", "Answer", "Code"];
/** A made-up question of nine lines of parts in brackets, which takes about half a second to read. */
const slowQuestion = (mark: string): string =>
  Array.from({ length: 9 }, (_, line) =>
    Array.from(
      { length: 8 },
      (_none, at) => `${PARTS[(line * 8 + at) % 8] ?? ""}(${mark}x${line}y${at})`,
    ).join(":"),
  ).join("\n");

/** Saves the answers to 30 slow questions in the store of `userData`, before the app opens it. */
async function savedBefore(userData: string): Promise<void> {
  const saving = Effect.gen(function* () {
    const named = { company: "Harbor Grid", roleTitle: "Support Engineer", location: null };
    const earlier = yield* addApplication({ ...named, sourceUrl: null, status: "archived" });
    for (const mark of "abcdefghijklmnopqrstuvwxyz0123".split("")) {
      const run = yield* startRun(earlier, "codex");
      const number = yield* askQuestion(run, { question: slowQuestion(mark) });
      yield* endRun(run, "ended");
      yield* answerQuestion(earlier, { number, text: "Kept the books.", save: true });
    }
  });
  const folder = join(userData, "workspace");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  await Effect.runPromise(Effect.provide(saving, storageLayer(folder)));
}

void test("Stop while the pack turn reads the saved questions ends its run, and the agent is told nothing", async () => {
  const say = messagesOf("en");
  const userData = freshFolder("pack-stop");
  const packCall = {
    name: "ac_pack_prepare",
    arguments: { answers: [], note: "Upload resume.pdf." },
  };
  writeFileSync(
    fakeHarnessFile(userData),
    `${JSON.stringify({ turns: routeTurns("board_only", packCall) })}\n`,
  );
  await savedBefore(userData);
  const { page, close } = await startApp(userData, { language: "en", appearance: "light" });
  try {
    await approveAfterFit(page, say);
    // The reader takes seconds on the saved questions, and the turn shows Stop meanwhile.
    await page
      .getByRole("button", { name: say("composer.stop"), exact: true })
      .click({ timeout: STEP_MS });
    await shown(stopNote(page, say), { timeout: STEP_MS });
    assert.equal((await endings(page)).at(-1), "ended: byPerson");
    const root = join(userData, "workspace", "applications");
    assert.ok(readdirSync(root).every((dir) => !existsSync(join(root, dir, "pack.json"))));
    assert.equal(await page.locator('[data-part="pack-card"]').count(), 0);
    assert.ok(toldData(userData).every((data) => !data.includes('"savedAnswers"')));
  } finally {
    await close();
  }
});

const PACK_CALL = {
  name: "ac_pack_prepare",
  arguments: { answers: [], note: "Upload resume.pdf on the job board." },
};
const EMAIL_CALL = {
  name: "ac_email_draft",
  arguments: {
    to: "careers@cedarloom.example",
    subject: "Application: Frontend Engineer",
    body: "Hello Cedar Loom team,\n\nPlease find my tailored CV attached.",
  },
};
// Made-up data only (AGENTS.md, rule 8).
const NOTE = "Mention my portfolio at rana-haddad.example, please.";
const REPLY = "Your portfolio goes in the note when you apply.";
/** A turn that answers the note in words, and tries `call` again, which the app refuses. */
const replyTurn = (call: { readonly name: string; readonly arguments: object }) => ({
  calls: [call],
  says: REPLY,
});
const SECOND_PACK = { ...PACK_CALL, arguments: { answers: [], note: "Add rana-haddad.example." } };
const SECOND_EMAIL = {
  ...EMAIL_CALL,
  arguments: { ...EMAIL_CALL.arguments, subject: "Frontend Engineer, with a portfolio" },
};
const isRefused = Schema.is(
  Schema.Struct({
    isError: Schema.Literal(true),
    content: Schema.Array(Schema.Struct({ text: Schema.String })),
  }),
);
const isDone = Schema.is(Schema.Struct({ isError: Schema.Literal(false) }));
/**
 * What the app on `userData` answered each call of `tool`, the first first: "done" for a call
 * that did its work, a refusal's words, or the whole reply.
 */
const answers = (userData: string, tool: string) =>
  heard(userData, tool).map((reply) => {
    if (isDone(reply)) return "done";
    if (isRefused(reply)) return reply.content.map(({ text }) => text).join("");
    return JSON.stringify(reply);
  });
const said = (message: string) => JSON.stringify({ message });
const readNew = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      newMessages: Schema.Array(Schema.String),
      keptPack: Schema.optionalKey(Schema.Unknown),
      keptDraft: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);
/** What the last turn the app on `userData` started was told. */
const lastTold = (userData: string) => readNew(toldData(userData).at(-1) ?? "");

/**
 * That the last turn the app on `userData` started read `NOTE` as new, was told its `made` is kept,
 * and that the turns before it ended well, not as stopped.
 */
async function noteRead(page: Page, userData: string, made: string): Promise<void> {
  await shown(page.getByText(REPLY, { exact: true }), { timeout: STEP_MS });
  await untilEnded(page, "ended");
  assert.deepEqual(lastTold(userData).newMessages, [NOTE]);
  assert.match(
    toldTasks(userData).at(-1) ?? "",
    new RegExp(`The ${made} for this job is already kept`),
  );
  assert.deepEqual((await endings(page)).slice(-2), ["ended", "ended"]);
}

void test("a message after the pack is kept starts a turn that reads it, and a second pack it tries is refused", async () => {
  const say = messagesOf("en");
  const turns = [...routeTurns("board_only", PACK_CALL), replyTurn(SECOND_PACK)];
  const { page, userData, close } = await appWith("pack-message", "en", turns);
  try {
    await approveAfterFit(page, say);
    await shown(page.locator('[data-part="pack-card"]'), { timeout: STEP_MS });
    await untilEnded(page, "ended");
    await send(page, say, NOTE);
    await noteRead(page, userData, "pack");
    assert.deepEqual(lastTold(userData).keptPack, PACK_CALL.arguments);
    // The turn tried a second pack, and the app refused it in words and kept the first.
    assert.deepEqual(answers(userData, "ac_pack_prepare"), [
      "done",
      said("An application pack is already saved for this role."),
    ]);
    assert.equal(await page.locator('[data-part="pack-card"]').count(), 1);
    const pack = readFileSync(join(applicationFolder(userData), "pack.json"), "utf8");
    assert.ok(pack.includes(PACK_CALL.arguments.note), pack);
    assert.ok(!pack.includes(SECOND_PACK.arguments.note), pack);
  } finally {
    await close();
  }
});

void test("a message sent while the email turn works makes another turn read it once that one ends", async () => {
  const say = messagesOf("en");
  // The email turn ends only once the test makes this file, after the person's message.
  const cue = join(freshFolder("pack-cue"), "email-ends");
  const turns = [
    ...routeTurns("email", EMAIL_CALL).slice(0, -1),
    { calls: [EMAIL_CALL], endsWhen: cue },
    replyTurn(SECOND_EMAIL),
  ];
  const { page, userData, close } = await appWith("pack-email-working", "en", turns);
  try {
    await approveAfterFit(page, say);
    await untilKind(page, "emailDraft");
    await page.getByRole("textbox", { name: say("composer.label") }).fill(NOTE);
    await page.getByRole("button", { name: say("composer.queue") }).click();
    await shown(page.locator('[data-from="person"]').getByText(NOTE, { exact: true }), {
      timeout: STEP_MS,
    });
    writeFileSync(cue, "");
    await noteRead(page, userData, "email draft");
    assert.deepEqual(lastTold(userData).keptDraft, EMAIL_CALL.arguments);
    assert.deepEqual(answers(userData, "ac_email_draft"), [
      "done",
      said("An email draft is already saved for this role."),
    ]);
    const draft = readFileSync(join(applicationFolder(userData), "email.json"), "utf8");
    assert.ok(draft.includes(EMAIL_CALL.arguments.subject), draft);
    assert.ok(!draft.includes(SECOND_EMAIL.arguments.subject), draft);
  } finally {
    await close();
  }
});

const routes: readonly ("board_only" | "email")[] = ["board_only", "email"];
for (const route of routes) {
  void test(route + " offers Try again when a newer job took the tab before approval", async () => {
    const say = messagesOf("en");
    const work = { calls: firstTurnCalls(LINK).slice(0, 1), waits: true };
    const retry = { calls: [route === "email" ? EMAIL_CALL : PACK_CALL] };
    const turns = [...routeTurns(route, PACK_CALL).slice(0, 4), work, retry];
    const { page, userData, close } = await appWith("approval-" + route, "en", turns);
    try {
      await toApproval(page, say);
      await untilEnded(page, "ended");
      const result = await page.evaluate(
        async ({ application, file, link, review }) => {
          const api = window.applycalm;
          const pictures = [{ name: "Proof.pdf", bytes: new Uint8Array(file) }];
          const sending = api.sendJobPictures({ application, pictures, text: "Include proof." });
          const approval = api.approveCv(review);
          const other = await api.startJob(link, { provider: "codex", model: null });
          const [saved] = await Promise.all([sending, approval]);
          const view = await api.getJob(application);
          const working = other.kind === "started" && (await api.getJob(other.application)).working;
          const approved = view.runs.some((run) =>
            run.events.some((e) => e.kind === "tailorApproved"),
          );
          return { saved, working, approved };
        },
        {
          application: shownId(page),
          file: [...readFileSync(pdf)],
          link: LINK + "?second",
          review: await approvalOf(page, []),
        },
      );
      assert.deepEqual(result, { saved: { kept: true }, working: true, approved: true });
      const button = page.getByRole("button", { name: say("run.tryAgain") });
      await shown(button, { timeout: STEP_MS });
      await button.click();
      const card = route === "email" ? '[data-part="email-draft-card"]' : '[data-part="pack-card"]';
      await shown(page.locator(card), { timeout: STEP_MS });
      assert.ok(toldData(userData).at(-1)?.includes("Proof.pdf"));
    } finally {
      await close();
    }
  });
}

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
