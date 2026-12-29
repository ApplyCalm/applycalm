// What the email draft says once its subject and text were both too long for the address that opens
// the mail app. The answer of the main process is made up, so no mail app opens (rule 1).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts pack-copied
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot, FIT_TURN, importCvs, importTurn } from "./fit-steps.ts";
import { untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { ANSWERS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const shots = join(import.meta.dirname, "../../dist/e2e/pack-copied");
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Cedar Loom",
  role: "Frontend Engineer",
  description: "Email careers@cedarloom.example.",
  language: "en",
};
const DRAFTS = {
  en: {
    subject: "Application: Frontend Engineer",
    body: "Hello Cedar Loom team,\n\nMy CV is attached.",
  },
  ar: { subject: "طلب توظيف: مهندس واجهات", body: "مرحبا بفريق العمل،\n\nسيرتي المخصّصة مرفقة." },
};
const turnsIn = (language: "en" | "ar") => [
  importTurn(language),
  {
    calls: [
      { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
      { name: "ac_browser_snapshot", arguments: {} },
      { name: "ac_job_record", arguments: JOB },
      { name: "ac_route_propose", arguments: { kind: "email", evidence: "Shown on the posting." } },
    ],
  },
  FIT_TURN,
  { calls: [{ name: "ac_resume_propose_diff", arguments: { patches: [] } }] },
  {
    calls: [
      {
        name: "ac_email_draft",
        arguments: { to: "careers@cedarloom.example", ...DRAFTS[language] },
      },
    ],
  },
];

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`in ${language}, the draft says that its subject was copied too`, LIMIT, async () => {
    const say = messagesOf(language);
    const userData = freshFolder(`pack-copied-${language}`);
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: turnsIn(language) })}\n`);
    const main = join(import.meta.dirname, "limit-main.ts");
    const { page, close } = await startApp(userData, { language, appearance }, { main });
    try {
      await importCvs(page);
      await page.getByLabel(say("composer.label")).fill(forms.pageUrl("employer"));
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
      const card = page.locator('[data-part="email-draft-card"]');
      await shown(card, { timeout: STEP_MS });
      const answer = { bodyCopied: true, subjectCopied: true };
      const words = `${ANSWERS}${JSON.stringify({ channel: CHANNELS.openEmailDraft, answer })}`;
      await page.evaluate((told) => console.info(told), words);
      await card.getByRole("button", { name: say("emailDraft.openMail"), exact: true }).click();
      await shown(card.getByRole("status").getByText(say("emailDraft.allCopied"), { exact: true }));
      await attachmentShot(page, join(shots, `${language}-${appearance}.png`));
    } finally {
      await close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
