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
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, freshFolder, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { appWith, FIT_TURN, importCvs, importTurn } from "./fit-steps.ts";
import { endings, toldData, untilKind } from "./job-steps.ts";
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

async function approveAfterFit(page: Page, say: Say): Promise<void> {
  await importCvs(page);
  await page.getByLabel(say("composer.label")).fill(LINK);
  await page.getByRole("button", { name: say("composer.send") }).click();
  await untilKind(page, "fit");
  await page
    .getByRole("button", { name: say("fit.tailor") })
    .first()
    .click();
  await untilKind(page, "tailor");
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
    await shown(page.getByText(say("run.ended.byPerson")), { timeout: STEP_MS });
    assert.equal((await endings(page)).at(-1), "ended: byPerson");
    const root = join(userData, "workspace", "applications");
    assert.ok(readdirSync(root).every((dir) => !existsSync(join(root, dir, "pack.json"))));
    assert.equal(await page.locator('[data-part="pack-card"]').count(), 0);
    assert.ok(toldData(userData).every((data) => !data.includes('"savedAnswers"')));
  } finally {
    await close();
  }
});

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
