// The exit test of the phone app (ROADMAP): five forms the agent filled on the computer are finished
// one after another with the phone app's own code. One asks for a code, and its site and another do
// not say that the form arrived. This covers the calls of the phone's buttons and its choice of the
// next application. It draws no screen, so the card with Mark as applied and the row of the next
// application are looked at in the simulator. The AI is scripted. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-five
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { JobDesk } from "../../../mobile/src/jobs/desk.ts";
import { asApplied, marksApplied } from "../../../mobile/src/screens/application/waits.ts";
import { needAfter } from "../../../mobile/src/screens/next-need.ts";
import { startFormServer } from "../forms/server.ts";
import { type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import {
  approveCv,
  choose,
  handoff,
  read,
  SUMMARY,
  TAILOR_TURN,
  tabPage,
  type,
  upload,
} from "./fill-steps.ts";
import { FIT_TURN, importTurn, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, shownId } from "./job-steps.ts";
import { type Say } from "./messages.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const posts = () => forms.requests.filter(({ method }) => method === "POST").length;
/** Five applications on the computer, then the phone. */
const LONG = { timeout: 240_000 };

const NAME = "Rana Example";
const EMAIL = "rana@example.com";
const CODE = "482916";
const PDF = "resume.pdf";
const DONE = "The form is filled. Read it, then press Submit yourself.";
const ready = handoff("ready_to_submit", DONE);
/** These sites save the form and show a next step, so nobody but the person knows that it went. */
const CODED = `${forms.pageUrl("phone-apply")}#/sent/saved`;
const UNCLEAR = `${forms.pageUrl("person-sends")}#loads=/sent/saved`;

/** Each form, and what the agent does on it before it leaves it to the person. */
const FILLS: readonly (readonly [string, readonly object[]])[] = [
  [
    forms.pageUrl("greenhouse"),
    [
      type("First name *", "Rana"),
      type("Last name *", "Example"),
      type("Email *", EMAIL),
      upload("Resume/CV *", PDF),
      choose("Are you legally authorised to work in the country where you would work? *", "Yes"),
      type("Why do you want to work at Orchard Lane? *", "I grew up beside an orchard."),
      ready,
    ],
  ],
  [CODED, [type("Full name", NAME), handoff("captcha_or_verification", "It asks for a code.")]],
  [
    forms.pageUrl("lever"),
    [
      upload("Resume/CV *", PDF),
      type("Full name *", NAME),
      type("Email *", EMAIL),
      choose("Notice period *", "Two weeks"),
      ready,
    ],
  ],
  [UNCLEAR, [type("Full name", NAME), ready]],
  [
    forms.pageUrl("ashby"),
    [
      type("Name *", NAME),
      type("Email *", EMAIL),
      upload("Resume *", PDF),
      choose("Authorized to work in the hiring region? *", "Yes"),
      ready,
    ],
  ],
];

/** The person takes one application on the computer up to its filled form, and leaves it. */
async function prepares(page: Page, say: Say, form: string): Promise<string> {
  await page.goto("applycalm://app/index.html#workspace/new");
  const fit = await toFitCard(page, say, { link: form, form });
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  await approveCv(page, say, "handoff");
  return shownId(page);
}

type Hand = Awaited<ReturnType<Awaited<ReturnType<typeof startPhone>>["opensPage"]>>;

/** Scrolls the page with a finger until all of `target` is on the screen. */
async function reaches(hand: Hand, target: Locator) {
  const page = target.page();
  const lies = () => page.evaluate(() => ({ from: scrollY, high: innerHeight }));
  await until("the button on the screen", async () => {
    const [box, { from, high }] = await Promise.all([target.boundingBox(), lies()]);
    if (box === null) return undefined;
    if (box.y + box.height <= high) return true;
    hand.drags(300);
    await until("the page to move", async () => ((await lies()).from > from ? true : undefined));
    return undefined;
  });
}

/** Goes through the steps of the form that asks for a code, up to its Submit. */
async function entersCode(hand: Hand, at: Page) {
  await hand.taps(at.locator("#next"), async () => hand.page.shown().box !== undefined);
  hand.page.answers(true);
  await hand.shown("the message gone", ({ box }) => box === undefined);
  const code = at.locator("#code");
  await shown(code, { timeout: STEP_MS });
  (await hand.opensKeyboard(code)).types(CODE);
  await until("the code", async () => (await code.inputValue()) === CODE || undefined);
  hand.closesKeyboard();
  await hand.taps(at.locator("#verify"), () => at.locator("#submit").isVisible());
}

/** The person reads the page of `application`, sends its form with one tap, and leaves it. */
async function sends(app: RunningApp, hand: Hand, form: string) {
  const before = posts();
  const at = tabPage(app, form);
  at.on("dialog", () => undefined);
  await hand.page.takeControl();
  assert.equal(hand.page.shown().yours, true);
  await hand.shown("the narrow page", ({ drawn }) => drawn?.picture.width === 390);
  if (form === CODED) await entersCode(hand, at);
  const submit = at.getByRole("button", { name: /^Submit application$/i });
  await reaches(hand, submit);
  assert.equal(posts(), before, "nothing went out before the person pressed Submit");
  await hand.taps(submit, async () => posts() > before);
  assert.equal(posts(), before + 1);
}

const statusOf = (page: Page, application: string) =>
  page.evaluate(
    async (id) => (await window.applycalm.listApplications()).find((one) => one.id === id)?.status,
    application,
  );

/** The phone app as its screens use it: the list, the applications and their pages. */
interface OnPhone extends Awaited<ReturnType<typeof startPhone>> {
  readonly app: RunningApp;
  readonly desk: JobDesk;
}

/** What waits for the person, as the phone's list has it. */
function waiting({ link }: OnPhone) {
  const view = link.view();
  return view.state === "paired" ? view.waiting : undefined;
}

/** The person opens `application`, sends its form and leaves it with nothing more to do there. It
 * gives what the screen has of it then. */
async function finishes(mine: OnPhone, application: string, form: string) {
  const { app, desk, opensPage } = mine;
  const job = desk.job(application);
  const close = job.listen(() => undefined);
  const waits = () => job.shown().job?.waits;
  await until("the application", () => waits() ?? undefined);
  assert.equal(waits(), form === CODED ? "form" : "ready");
  const hand = await opensPage(application);
  await sends(app, hand, form);
  if (form === UNCLEAR || form === CODED) {
    // Nothing moves it but the person, who saw what the site said. Until then no other comes.
    await until("the form that may have arrived", () => job.shown().job?.maybeSent);
    const { job: seen } = job.shown();
    assert.ok(seen !== undefined && marksApplied(seen, true));
    assert.equal(needAfter(waiting(mine), seen), undefined);
    assert.equal(await statusOf(app.page, application), form === CODED ? "needsYou" : "ready");
    await job.press(asApplied(application));
  } else await hand.shown("the page gone", ({ gone }) => gone);
  hand.page.watched(false);
  await until("nothing more to do", () => waits() === null || undefined);
  assert.equal(job.shown().told, undefined);
  assert.equal(await statusOf(app.page, application), "applied");
  close();
  return job.shown().job;
}

/** The person takes the first application of the list, and from each one the next that waits. */
async function finishesAll(mine: OnPhone, formOf: ReadonlyMap<string, string>) {
  const list = await until("the list", () => (mine.link.isOpen() ? waiting(mine) : undefined));
  assert.deepEqual(new Set(list.map(({ application }) => application)), new Set(formOf.keys()));
  assert.equal(posts(), 0);
  const finished = new Set<string>();
  let need = list[0];
  while (need !== undefined) {
    const { application } = need;
    const left = await finishes(mine, application, formOf.get(application) ?? "");
    finished.add(application);
    await until(
      "the list without it",
      () => waiting(mine)?.every((one) => one.application !== application) || undefined,
    );
    need = needAfter(waiting(mine), left);
  }
  assert.deepEqual(finished, new Set(formOf.keys()));
  assert.equal(posts(), FILLS.length);
}

void test(
  "the phone app's calls and its choice of the next application finish five prepared forms",
  LONG,
  async () => {
    const turns = FILLS.flatMap(([form, calls]) => [
      { calls: firstTurnCalls(form) },
      FIT_TURN,
      TAILOR_TURN,
      { calls: [read, ...calls] },
    ]);
    const made = await withPhone("phone-five", "en", [importTurn("en"), ...turns]);
    const { app, say, phone, invite } = made;
    phone.leave();
    const formOf = new Map<string, string>();
    try {
      for (const [form] of FILLS) formOf.set(await prepares(app.page, say, form), form);
      const mine = await startPhone(phone.own, invite);
      try {
        await finishesAll({ ...mine, app, desk: new JobDesk(mine.link) }, formOf);
      } finally {
        mine.link.back();
      }
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
