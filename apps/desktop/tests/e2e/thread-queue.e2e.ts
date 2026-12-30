// The agent of one application writes to the agent of another one, and the person sends it or not, in
// the real app (ARCHITECTURE §3.6). Both agents are scripted. Pictures in dist/e2e/thread-queue.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startedSites, startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { asking, cardOf, closeForms, keptAnswers, type Look, on, press } from "./approval-steps.ts";
import { attachmentShot, FIT_TURN, fitCard, importCvs, importTurn } from "./fit-steps.ts";
import { hears, listen } from "./helper-steps.ts";
import { firstTurnCalls, heard, JOB, send, shownId, siteCard, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});
const SHOTS = join(import.meta.dirname, "../../dist/e2e/thread-queue");
mkdirSync(SHOTS, { recursive: true });
const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 960, height: 640 };

// Made-up data only (AGENTS.md, rule 8). Each name is a website of its own, and all are this computer.
const HERE = { siteHere: "*.example" };
const formOn = (name: string) =>
  forms.pageUrl("greenhouse").replace("127.0.0.1", `jobs.${name}.example`);
startedSites.push(...["kestrel", "birch"].map((name) => new URL(formOn(name)).origin));

const WORDS = {
  en: {
    to: { company: "Kestrel Maps", role: "Product Designer" },
    from: { company: "Birch Bakery", role: "Brand Designer" },
    first:
      "The notice period is two months now, no longer one. Please use two months wherever this form asks for it, and leave the start date to the person.",
    second: "The portfolio moved to a new address, so ask the person for it.",
    third: "The salary range changed too.",
  },
  ar: {
    to: { company: "خرائط العوسق", role: "مصممة منتجات" },
    from: { company: "مخبز البتولا", role: "مصممة هوية" },
    first:
      "أصبحت مدة الإشعار شهرين بدل شهر واحد. استخدم شهرين حيث يسأل النموذج عنها، واترك تاريخ البدء لصاحبة الطلب.",
    second: "انتقل معرض الأعمال إلى عنوان جديد، فاسأل صاحبة الطلب عنه.",
    third: "تغيّر نطاق الراتب أيضًا.",
  },
} as const;
type Job = { readonly company: string; readonly role: string };

/** The first turn on the job at `site`, which is `job`. */
const firstTurn = (site: string, job: Job) =>
  firstTurnCalls(formOn(site)).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, ...job } } : call,
  );
const write = (message: string) => ({
  name: "ac_thread_queue",
  arguments: { threadId: 1, message },
});

/** Sends the job on `site` and confirms its site, so the next turn starts. */
async function toNextTurn(page: Page, say: Say, site: string) {
  await send(page, say, formOn(site));
  const card = await siteCard(page, say, formOn(site));
  await card.getByRole("button", { name: say("site.confirm") }).click();
}

async function toStart(page: Page, say: Say) {
  const list = page.getByRole("navigation", { name: say("frame.workingOn") });
  await list.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
}

const feedOf = (page: Page) => page.locator("[data-part=feed]");
const apart = (name: string) => `\u2068${name}\u2069`;
const nameOf = (say: Say, { company, role }: Job) =>
  say("feed.lookedName", { role: apart(role), company: apart(company) });

/** A picture at each size of the window. */
const shotsOf =
  (page: Page, { language, appearance }: Look) =>
  async (name: string) => {
    for (const [size, end] of [
      [NARROW, "-narrow"],
      [WIDE, ""],
    ] as const) {
      await setPageSize(page, size);
      await shownWhen(
        page,
        ({ width, height }) => innerWidth === width && innerHeight === height,
        size,
      );
      await attachmentShot(page, join(SHOTS, `${name}-${language}-${appearance}${end}.png`));
    }
  };

/** The bubble with `text`, with the line under it that says whose words they are. */
const writtenLine = (page: Page, text: string) =>
  feedOf(page)
    .locator("div:has(> [data-part=writer])")
    .filter({ hasText: text })
    .locator("[data-part=writer]");

interface Shown {
  readonly page: Page;
  readonly say: Say;
  readonly shot: (name: string) => Promise<void>;
}

/** Fails unless the application `target` shows whose words the message is, with a link to `own`. */
async function inOther(
  { page, say, shot }: Shown,
  { to, from, first, second, third }: (typeof WORDS)["en" | "ar"],
  { own, target }: { readonly own: string; readonly target: string },
) {
  await feedOf(page)
    .getByRole("link", { name: nameOf(say, to), exact: true })
    .first()
    .click();
  await fitCard(page, say);
  assert.equal(shownId(page), target);
  const writer = writtenLine(page, first);
  await shown(writer.getByRole("link", { name: nameOf(say, from), exact: true }));
  await shown(writtenLine(page, second));
  await shown(feedOf(page).locator("[data-part=queued]").getByText(say("feed.unread")));
  assert.equal(await feedOf(page).getByText(third).count(), 0, "a no kept the message");
  await writer.evaluate((one) => one.scrollIntoView({ block: "center" }));
  await shot("bubble");
  await writer.getByRole("link").click();
  await fitCard(page, say);
  assert.equal(shownId(page), own);

  await page.goBack();
  await shown(writer);
  await page.evaluate((id) => window.applycalm.deleteApplication(id), own);
  await shown(writer.getByText(say("feed.byDeletedAgent"), { exact: true }));
  assert.equal(await writer.getByRole("link").count(), 0);
  await shot("deleted");
}

/** Fails unless a row of the list names `step` as what waits, whole in its title. */
const saysNext = (page: Page, step: string) =>
  shown(
    page
      .locator("[data-next]")
      .and(page.getByTitle(step, { exact: true }))
      .first(),
  );

/** Whether the turn of the application `id` ended with the CV it proposes. */
const fitIn = (page: Page, id: string) =>
  page.evaluate(async (of) => {
    const job = await window.applycalm.getJob(of);
    const proposed = job.runs.some(({ events }) => events.some(({ kind }) => kind === "fit"));
    return proposed && !job.working ? true : undefined;
  }, id);

/** What the two agents do in `language`. */
function turnsIn(language: Look["language"]) {
  const { to, from, first, second, third } = WORDS[language];
  return [
    importTurn(language),
    { application: 1, calls: firstTurn("kestrel", to) },
    // It ends with words alone, so a message is what starts the turn that is due.
    { application: 1, calls: [] },
    { application: 1, ...FIT_TURN },
    { application: 2, calls: firstTurn("birch", from) },
    { application: 2, calls: [write(first), write(second), write(third), ...FIT_TURN.calls] },
  ];
}

const LOOKS = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const satisfies readonly Look[];

for (const look of LOOKS)
  void test(
    `in ${look.language} and ${look.appearance}, a message for another application waits for a yes, starts its agent and says who wrote it`,
    LIMIT,
    async () => {
      const { to, first, second, third } = WORDS[look.language];
      const userData = freshFolder(`thread-queue-${look.language}`);
      writeFileSync(
        fakeHarnessFile(userData),
        `${JSON.stringify({ turns: turnsIn(look.language) })}\n`,
      );
      const app = await startApp(userData, { ...look, looksAtOthers: true }, HERE);
      const { page } = app;
      const say = messagesOf(look.language);
      const shot = shotsOf(page, look);
      try {
        await setPageSize(page, WIDE);
        await importCvs(page);
        await listen(page);
        await toNextTurn(page, say, "kestrel");
        await shown(page.getByText(say("run.ended.askedNothing"), { exact: true }), {
          timeout: STEP_MS,
        });
        const target = shownId(page);
        await toStart(page, say);
        await toNextTurn(page, say, "birch");

        const card = await asking(page, say("approval.sendsMessage"));
        await shown(card.getByText(first, { exact: true }));
        await shown(card.getByRole("link", { name: nameOf(say, to), exact: true }));
        await on(card, say("approval.sendMessage"));
        await hears(page, `${say("approval.sendsMessage")}. ${nameOf(say, to)}`);
        await shot("card");
        const own = shownId(page);
        assert.notEqual(own, target);
        assert.equal(toldData(userData).filter((data) => data.includes(first)).length, 0);
        await press(card, say("approval.sendMessage"));

        // The yes started the other agent, which reads whose words they are.
        const told = await until("the other agent to read the message", async () =>
          toldData(userData).find((data) => data.includes("sentOn")),
        );
        assert.ok(told.includes(first), told);

        const next = cardOf(page).filter({ hasText: second });
        await shown(next, { timeout: STEP_MS });
        await saysNext(page, say("waiting.message"));
        // The other agent stands still by now, so this one waits for its next turn.
        await until("the other agent to wait on the person", () => fitIn(page, target));
        await press(next, say("approval.sendMessage"));
        const last = cardOf(page).filter({ hasText: third });
        await shown(last, { timeout: STEP_MS });
        await press(last, say("approval.sendNothing"));
        await fitCard(page, say);
        assert.deepEqual(await keptAnswers(page), ["allowed", "allowed", "refused"]);
        assert.match(
          JSON.stringify(heard(userData, "ac_thread_queue")),
          /queued.*said no to this message/,
        );
        const line = feedOf(page).getByText(say("approval.sent"), { exact: true }).last();
        await shown(line);
        await shown(feedOf(page).getByText(say("approval.notSent"), { exact: true }));
        await line.evaluate((one) => one.scrollIntoView({ block: "center" }));
        await shot("after");

        await inOther({ page, say, shot }, WORDS[look.language], { own, target });
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
