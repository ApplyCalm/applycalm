// What the end-to-end tests of a job's run share: the job the fake harness records, its first
// turn's calls, the person's steps on the page, and the application's runs as the workspace keeps
// them.
import { existsSync, mkdirSync, readFileSync, renameSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { fakeRepliesFile, fakeTasksFile, shown, STEP_MS } from "./app.ts";
import type { Say } from "./messages.ts";
import { goTo } from "./sign-steps.ts";
import { until } from "./until.ts";

// Made-up data only (AGENTS.md, rule 8).
export const JOB = {
  company: "Orchard Lane",
  role: "Garden Planner Engineer",
  description: "We make planning software for community gardens.",
  language: "en",
};

/** The first turn: open and read the job, keep it, propose the form at `form`, and ask about it. */
export const firstTurnCalls = (form: string) => [
  { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
  { name: "ac_browser_snapshot", arguments: {} },
  { name: "ac_job_record", arguments: JOB },
  {
    name: "ac_route_propose",
    arguments: {
      kind: "employer_site",
      url: form,
      evidence: "Orchard Lane's careers page frames this form.",
    },
  },
  { name: "ac_site_confirm", arguments: { domain: new URL(form).hostname } },
];

/** Sends `text` from the composer of the new application. */
export async function send(page: Page, say: Say, text: string): Promise<void> {
  await page.getByRole("textbox", { name: say("composer.label") }).fill(text);
  await page.getByRole("button", { name: say("composer.send"), exact: true }).click();
}

/** Presses one letter as a keyboard of the language sends it, since Playwright knows only US keys. */
export async function pressLetter(page: Page, letter: string): Promise<void> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchKeyEvent", { type: "keyDown", key: letter, text: letter });
    await session.send("Input.dispatchKeyEvent", { type: "keyUp", key: letter });
  } finally {
    await session.detach();
  }
}

/** Waits for the site card that asks about the address of `form`. */
export async function siteCard(page: Page, say: Say, form: string) {
  const card = page.locator("article").filter({ hasText: say("site.question") });
  const { host, pathname } = new URL(form);
  await shown(card.getByText(`${host}${pathname}`), { timeout: STEP_MS });
  return card;
}

/** Stops the application at work, for which the open one waits in the line, so that one starts. */
export async function stopFirst(page: Page) {
  await shown(page.locator("[data-part=waits-in-line]"), { timeout: STEP_MS });
  await page.evaluate(async () => {
    const { running } = await window.applycalm.getLine();
    await Promise.all(running.map((id) => window.applycalm.stopJob(id)));
  });
}

/** The application the page shows, by its id. */
export const shownId = (page: Page) => /workspace\/(\d+)/.exec(page.url())?.[1] ?? "";

/** Wait for the list so reopening the workspace triggers a fresh posting check. */
export async function openAgain(page: Page, id: string): Promise<void> {
  await goTo(page, "#applications");
  await shown(page.locator("main li").first(), { timeout: STEP_MS });
  await goTo(page, `#workspace/${id}`);
  await shown(page.locator("[data-part=feed]"), { timeout: STEP_MS });
}

/** Approves the waiting CV of the page with the changes `kept`, as ApplyCalm's PDF. */
export async function approvalOf(page: Page, kept: number[]) {
  const application = shownId(page);
  const view = await page.evaluate((id) => window.applycalm.getJob(id), application);
  const revision = view.tailored?.revision;
  if (!revision) throw new Error("No CV waits for approval.");
  return { application, kept, revision, own: false };
}

/** The runs of the application the page shows, read from the workspace. */
export const runsShown = async (page: Page) => {
  const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
  return view.runs;
};

export const stopNote = (page: Page, say: Say) =>
  page.getByText(say("run.ended.byPerson"), { exact: true });

/** When the agent last asked about a site for the application the page shows, as its card has it. */
export async function askedAt(page: Page): Promise<string> {
  const events = (await runsShown(page)).flatMap((run) => run.events);
  const ask = events.findLast((event) => event.kind === "site");
  if (ask === undefined) throw new Error("No site is asked about.");
  return ask.at;
}

/** How each run of the application the page shows ended, or that it works. */
export const endings = async (page: Page) =>
  (await runsShown(page)).map((run) => {
    const last = run.events.at(-1);
    return last?.kind === "ended" ? `${run.state}: ${last.reason}` : run.state;
  });

/**
 * The kinds of the events of the application the page shows, the last ones last. The calls between
 * them are the detailed view's, which activity-view.e2e.ts reads.
 */
export const kindsShown = async (page: Page) =>
  (await runsShown(page))
    .flatMap((run) => run.events.map((event) => event.kind))
    .filter((kind) => kind !== "call");

/** Whether each form application `id` held, and that has ended, was sent. */
export async function endsOf(page: Page, id: string): Promise<boolean[]> {
  const view = await page.evaluate((application) => window.applycalm.getJob(application), id);
  return view.runs
    .flatMap((run) => run.events)
    .flatMap((event) => (event.kind === "heldEnded" ? [event.sent] : []));
}

/** Reads application `id` until a form it held ended, and gives whether each that ended was sent. */
export const heldEnds = (page: Page, id: string) =>
  until("end of a form the application held", async () => {
    const each = await endsOf(page, id);
    return each.length > 0 ? each : undefined;
  });

type StepKind = Awaited<ReturnType<typeof kindsShown>>[number];

/** Reads the application the page shows until its runs hold an event of `kind`. */
export async function untilKind(page: Page, kind: StepKind): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  const held = async (): Promise<void> => {
    if ((await kindsShown(page)).includes(kind)) return;
    if (Date.now() > deadline) throw new Error(`The runs held no ${kind} event in time`);
    await held();
  };
  await held();
}

/** Whether the page shows the text `later` after the text `earlier`, the first of each. */
export async function follows(page: Page, earlier: string, later: string): Promise<boolean> {
  const second = await page.getByText(later, { exact: true }).first().elementHandle();
  return page
    .getByText(earlier, { exact: true })
    .first()
    .evaluate(
      (first, other) =>
        other !== null &&
        (first.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      second,
    );
}

const readTask = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.String));

/**
 * The lines the app has finished writing to `file`. It appends each line with its end, so what
 * follows the last end is a line it is still writing.
 */
const writtenLines = (file: string): string[] =>
  readFileSync(file, "utf8").split("\n").slice(0, -1);

/** Each task the fake harness was given in the app on `userData`, the first first. */
export const toldTasks = (userData: string): string[] =>
  writtenLines(fakeTasksFile(userData)).map((line) => readTask(line));

/** Waits until the AI has `count` turns, the last of them at work. The first one makes the file. */
export const turnsBegun = ({ userData }: { readonly userData: string }, count: number) =>
  until(`turn ${count}`, () => {
    const begun = existsSync(fakeTasksFile(userData)) ? toldTasks(userData).length : 0;
    return begun >= count || undefined;
  });

/** The data of each task the fake harness was given in the app on `userData`, as JSON, the first first. */
export const toldData = (userData: string): string[] =>
  toldTasks(userData).map((task) => task.slice(task.lastIndexOf("\n") + 1));

const readMessages = Schema.decodeUnknownSync(
  Schema.fromJsonString(Schema.Struct({ messages: Schema.Array(Schema.String) })),
);

/** The person's messages each turn was told in the app on `userData`, the first turn first. */
export const messagesTold = (userData: string) =>
  toldData(userData).map((data) => readMessages(data).messages);

const readReply = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      tool: Schema.String,
      reply: Schema.Struct({ result: Schema.optionalKey(Schema.Unknown) }),
    }),
  ),
);

/**
 * What the tool server answered each of the fake harness's calls of `tool` in the app on
 * `userData`, the first first: the call's result, or undefined when the server refused the call.
 */
export const heard = (userData: string, tool: string): unknown[] =>
  writtenLines(fakeRepliesFile(userData))
    .map((line) => readReply(line))
    .filter((reply) => reply.tool === tool)
    .map((reply) => reply.reply.result);

/**
 * Puts a folder where the provider's confirmation goes, which stops the next turn before Codex
 * starts, and gives back how to undo it. The confirmed provider waits aside meanwhile.
 */
export function breakProvider(data: string): () => void {
  const provider = join(data, "codex-provider.json");
  const kept = existsSync(provider);
  if (kept) renameSync(provider, `${provider}.aside`);
  mkdirSync(provider);
  return () => {
    rmdirSync(provider);
    if (kept) renameSync(`${provider}.aside`, provider);
  };
}

/** The status the application the page shows has now. */
const statusNow = async (page: Page) => {
  const { application } = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
  return application.status;
};

/** Reads the application's status until it is `status`. */
export async function untilStatus(page: Page, status: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while ((await statusNow(page)) !== status)
    if (Date.now() > deadline) throw new Error(`The application did not become ${status} in time`);
}

/** The row of application `id` in the sidebar's list. Workspace leads there too while it is at work. */
export const jobRow = (page: Page, id: string) =>
  page.locator(`[data-part=sidebar] nav[aria-labelledby] a[href$='workspace/${id}']`);
