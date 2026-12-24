// A whole application in the real app on forms of other countries (PRD, Journey B): the agent reads
// a posting in its language, fills the form, asks for what the profile lacks and stops, the person
// sends it, and the site's own thanks, in its language, move the application to Applied. The agent
// is scripted, and every site is this computer.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { startedSites, startFormServer } from "../forms/server.ts";
import { SENDS, type WorldPage } from "../forms/world.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot, FIT_TURN, importTurn } from "./fit-steps.ts";
import { handoff, read, TAILOR_TURN, tabPage, toFill, untilEnded, upload } from "./fill-steps.ts";
import { firstTurnCalls, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import type { Steps } from "./tab-acts-file.ts";
import { WORLD_FORMS } from "./world-answers.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const { port } = new URL(forms.pageUrl("greenhouse"));

const shots = join(dirname(fileURLToPath(import.meta.url)), "../../dist/e2e/world-journey");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
interface Journey {
  readonly name: WorldPage;
  readonly app: "en" | "ar";
  readonly host: string;
  readonly job: { readonly company: string; readonly role: string; readonly description: string };
  /** The field the agent asks the person about, and the answer it drafts. */
  readonly asks: readonly [field: string, question: string, draft: string];
}

const JOURNEYS: readonly Journey[] = [
  {
    name: "de",
    app: "en",
    host: "obstgasse.example",
    job: {
      company: "Obstgasse GmbH",
      role: "Gärtner (m/w/d)",
      description: "Wir pflegen Gärten in Bremen. Gehalt: 42.000 bis 48.000 EUR brutto im Jahr.",
    },
    asks: [
      "Warum möchten Sie bei uns arbeiten? *",
      "Warum möchten Sie bei uns arbeiten?",
      "Ich arbeite gern draußen.",
    ],
  },
  {
    name: "ja",
    app: "ar",
    host: "果樹園通り.example",
    job: {
      company: "果樹園通り株式会社",
      role: "庭師（正社員）",
      description: "勤務地：札幌市。年収420万円〜480万円。",
    },
    asks: [
      "志望動機をお書きください。【必須】",
      "志望動機をお書きください。",
      "庭の仕事が好きです。",
    ],
  },
  {
    name: "he",
    app: "en",
    host: "שביל-הפרדס.example",
    job: { company: "שביל הפרדס", role: "גנן", description: "עבודה בחיפה, משרה מלאה." },
    asks: ["תאריך תחילת עבודה אפשרי", "תאריך תחילת עבודה אפשרי", "01/03/2031"],
  },
  {
    name: "hi",
    app: "ar",
    host: "bagicha.example",
    job: { company: "बगीचा गली", role: "माली", description: "जयपुर में पूर्णकालिक काम।" },
    asks: [
      "आप हमारे साथ काम क्यों करना चाहते हैं?",
      "आप हमारे साथ काम क्यों करना चाहते हैं?",
      "मुझे बगीचों में काम करना अच्छा लगता है।",
    ],
  },
];

// The German form takes no application without a CV.
const UPLOAD = upload("Lebenslauf hochladen (PDF) *", "resume.pdf");
const keptIn = (name: WorldPage) => ({
  ...WORLD_FORMS[name].kept,
  ...(name === "de" ? { lebenslauf: "resume.pdf" } : {}),
});
const languageOf = (name: WorldPage) => (name === "pt-br" ? "pt-BR" : name);

/** The call that takes `step`, with what `more` puts in place of its own. */
const act = ({ role, name, ...action }: Steps[number], more: object = {}) => ({
  name: "ac_browser_act",
  arguments: { action: { ...action, ref: { refOf: { role, name } }, ...more } },
});

/** The turns of the scripted agent, from the CV import to the form that waits for the person. */
function turnsOf({ name, job, asks }: Journey, form: string) {
  const [field, question, draft] = asks;
  const language = languageOf(name);
  const { steps } = WORLD_FORMS[name];
  const first = firstTurnCalls(form).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...job, language } } : call,
  );
  const attach = name === "de" ? [UPLOAD] : [];
  const acted = steps.filter((step) => step.name !== field).flatMap((step) => [read, act(step)]);
  const ask = {
    name: "ac_ask_user",
    arguments: { question, draft, draftLanguage: language },
  };
  const answers = steps
    .filter((step) => step.name === field)
    .map((step) => act(step, { text: { answerOf: question } }));
  return [
    importTurn("en"),
    { calls: first },
    FIT_TURN,
    TAILOR_TURN,
    { calls: [read, { name: "ac_profile_get", arguments: {} }, ...attach, ...acted, ask] },
    { calls: [read, ...answers, handoff("ready_to_submit", "The form is filled.")] },
  ];
}

const sent = () => forms.requests.filter(({ submit }) => submit).length;

for (const journey of JOURNEYS)
  void test(
    `an application in ${journey.name} goes from its posting to Applied, and only the person sends it`,
    LIMIT,
    async () => {
      const { name, app: language, asks } = journey;
      const { hostname } = new URL(`http://${journey.host}`);
      const form = `http://${hostname}:${port}/world/${name}`;
      startedSites.push(new URL(form).origin);
      const userData = freshFolder(`world-journey-${name}`);
      writeFileSync(
        fakeHarnessFile(userData),
        `${JSON.stringify({ turns: turnsOf(journey, form) })}\n`,
      );
      const look = { language, appearance: name === "ja" ? "dark" : "light" } as const;
      const running = await startApp(userData, look, { siteHere: hostname });
      const app = { ...running, userData };
      const say = messagesOf(language);
      const before = sent();
      try {
        const { page } = app;
        await toFill(page, say, form, "question");
        await untilEnded(page, "ended");
        await setPageSize(page, { width: 1280, height: 800 });
        const card = page.locator("article").filter({ hasText: asks[1] });
        const answer = card.getByRole("textbox", { name: say("question.answer") });
        assert.equal(await answer.inputValue(), asks[2]);
        await answer.scrollIntoViewIfNeeded();
        await attachmentShot(page, join(shots, `${name}-question.png`));
        await card.getByRole("button", { name: say("question.send") }).click();
        await untilKind(page, "handoff");
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        const tab = tabPage(app, form);
        assert.deepEqual(await tab.evaluate("window.kept()"), keptIn(name));
        await attachmentShot(page, join(shots, `${name}-ready.png`));
        assert.equal(sent(), before, "nothing was sent before the person pressed the button");
        for (const button of SENDS[name])
          await tab.getByRole("button", { name: button }).click({ delay: 80 });
        const line = page.locator('[data-part="sent-form"]').last();
        const applied = say("feed.applied", { site: new URL(form).host });
        await shown(line.getByText(applied), { timeout: STEP_MS });
        const [application] = await page.evaluate(() => window.applycalm.listApplications());
        assert.equal(application?.status, "applied");
        await attachmentShot(page, join(shots, `${name}-applied.png`));
      } finally {
        await app.close();
      }
    },
  );

void test("no test brought the app to the front", neverInFront);
