// The agent tells of a problem with ApplyCalm's own tools, and the person reads the report the app
// wrote of it and sends it from their own browser (ARCHITECTURE §3.6). The agent is scripted, and
// the hidden run writes each link it would open to a file, so no test opens GitHub.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts agent-report
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { saveProfile } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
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
import { attachmentShot } from "./fit-steps.ts";
import { hears, listen } from "./helper-steps.ts";
import { firstTurnCalls, JOB, runsShown, send, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const FORM = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/agent-report");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });
const SIZES = { wide: { width: 1280, height: 860 }, small: { width: 960, height: 640 } } as const;

// Made-up data only (AGENTS.md, rule 8).
const PERSON = {
  fullName: "Mona Haddad",
  email: "mona@example.com",
  phone: "+20 100 555 0123",
  location: "Cairo",
  links: [],
  workAuthorization: [],
  preferences: {},
  headline: null,
  notice: null,
  languages: [],
};
const MET = { tool: "ac_browser_snapshot", problem: "wrong_answer" };
const OTHER = { tool: "other", problem: "cannot" };

const report = (args: object) => ({ name: "ac_problem_report", arguments: args });
/** The job's first turn, in which the agent tells of a problem, first in words of its own. */
const calls = () => {
  const usual = firstTurnCalls(FORM);
  const wordy = report({ ...MET, problem: `${JOB.company} would not take ${PERSON.email}` });
  return [
    ...usual.slice(0, -1),
    wordy,
    report(MET),
    report(MET),
    report(OTHER),
    ...usual.slice(-1),
  ];
};

const linksOf = (userData: string): readonly URL[] => {
  const file = join(userData, "opened-links");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((line) => line !== "").map((line) => new URL(line));
};

const linesOf = (page: Page) => page.locator("[data-part=tool-problem]");
const lineOf = (page: Page, say: Say, key = "feed.problemWrong") =>
  linesOf(page).filter({ hasText: say(key) });
const dialogOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("report.title"), exact: true });
const field = (page: Page, say: Say, key: string) =>
  dialogOf(page, say).getByRole("textbox", { name: say(key), exact: true });
const press = (page: Page, say: Say, key: string) =>
  dialogOf(page, say)
    .getByRole("button", { name: say(key), exact: true })
    .click();

async function readReport(page: Page, say: Say, key?: string): Promise<void> {
  await lineOf(page, say, key)
    .getByRole("button", { name: say("feed.problemRead"), exact: true })
    .click();
  await shown(dialogOf(page, say), { timeout: STEP_MS });
  await shown(field(page, say, "report.details").and(page.locator(":enabled")));
}

async function closed(page: Page, say: Say): Promise<void> {
  await press(page, say, "report.close");
  await shown(dialogOf(page, say), { state: "hidden" });
}

/** The report the person began themselves, from the command palette. */
async function openOwn(page: Page, say: Say): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByRole("dialog").getByRole("combobox");
  await shown(search);
  await search.fill("GitHub");
  await shown(page.getByRole("option", { name: say("settings.data.report"), exact: true }));
  await page.keyboard.press("Enter");
  await shown(dialogOf(page, say), { timeout: STEP_MS });
}

interface Shown {
  readonly page: Page;
  readonly say: Say;
  /** What the pictures' names start with. */
  readonly name: string;
  readonly userData: string;
}

/** One line for each problem, whatever the agent wrote and however often it told of it. */
async function oneLineEach({ page, say, name }: Shown): Promise<void> {
  const line = lineOf(page, say);
  await shown(line);
  await shown(line.getByText(MET.tool));
  await shown(lineOf(page, say, "feed.problemCannot"));
  assert.equal(await linesOf(page).count(), 2);
  await hears(page, say("feed.problemWrong"));
  await hears(page, say("feed.problemCalm"));
  const events = (await runsShown(page)).flatMap((run) => run.events);
  assert.deepEqual(
    events.flatMap((event) =>
      event.kind === "toolProblem" ? [{ tool: event.tool, problem: event.problem }] : [],
    ),
    [MET, OTHER],
  );
  for (const [size, box] of Object.entries(SIZES)) {
    await setPageSize(page, box);
    await line.scrollIntoViewIfNeeded();
    await shown(line);
    await attachmentShot(page, join(shots, `${name}-${size}-line.png`));
  }
}

/** A problem of no one tool speaks of ApplyCalm's tools, and has a report of its own. */
async function otherReport({ page, say, name }: Shown): Promise<void> {
  await readReport(page, say, "feed.problemCannot");
  const tool = say("report.agent.tools");
  const title = await field(page, say, "report.titleField").inputValue();
  assert.equal(title, say("report.agent.cannot", { tool }));
  await attachmentShot(page, join(shots, `${name}-other-dialog.png`));
  await closed(page, say);
}

/** The app's words in the dialog, which come back after Clear, beside the person's own report. */
async function besideOwn({ page, say, name, userData }: Shown): Promise<void> {
  await readReport(page, say);
  const title = field(page, say, "report.titleField");
  assert.equal(await title.inputValue(), say("report.agent.wrong", { tool: MET.tool }));
  const happened = await field(page, say, "report.happened").inputValue();
  assert.equal(happened, say("report.agent.happened", MET));
  for (const [size, box] of Object.entries(SIZES)) {
    await setPageSize(page, box);
    await shown(dialogOf(page, say));
    await attachmentShot(page, join(shots, `${name}-${size}-dialog.png`));
  }
  await press(page, say, "report.clear");
  assert.equal(await title.inputValue(), "");
  await closed(page, say);
  await openOwn(page, say);
  assert.equal(await title.inputValue(), "Mine");
  await closed(page, say);
  assert.deepEqual(linksOf(userData), []);
}

/** The person's press gives their browser the app's words, and none of the job or of them. */
async function sentByPerson({ page, say, userData }: Shown): Promise<void> {
  await readReport(page, say);
  await press(page, say, "report.open");
  const said = dialogOf(page, say).getByText(say("report.opened"), { exact: true });
  await shown(said, { timeout: STEP_MS });
  const [link, ...more] = linksOf(userData);
  assert.deepEqual(more, []);
  assert.equal(link?.searchParams.get("title"), say("report.agent.wrong", { tool: MET.tool }));
  const body = link?.searchParams.get("body") ?? "";
  const happened = say("report.agent.happened", MET);
  assert.ok(body.startsWith(`### ${say("report.happened")}\n\n${happened}\n\n### `), body);
  for (const word of [JOB.company, JOB.role, PERSON.fullName, PERSON.email, userData])
    assert.ok(!body.includes(word), word);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, the person reads the report of a problem the agent met, and only they send it`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`agent-report-${language}`);
      const workspace = join(userData, "workspace");
      mkdirSync(workspace);
      await Effect.runPromise(
        saveProfile(PERSON).pipe(Effect.provide(storageLayer(workspace)), Effect.scoped),
      );
      const turns = [{ calls: calls() }];
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
      const app = await startApp(userData, { language, appearance });
      const { page } = app;
      const now = { page, say, name: `${language}-${appearance}`, userData };
      try {
        await listen(page);
        await openOwn(page, say);
        await field(page, say, "report.titleField").fill("Mine");
        await closed(page, say);
        await send(page, say, forms.pageUrl("employer"));
        await siteCard(page, say, FORM);
        await oneLineEach(now);
        await otherReport(now);
        await besideOwn(now);
        await sentByPerson(now);
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
