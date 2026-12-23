// An employer's page that holds its application form in a frame of another site. The person confirms
// the page, and the agent's first field in the frame asks them about the frame's site on a card
// (ARCHITECTURE §4.5). A yes goes on with the fill in the frame, and a no leaves it to them.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { handoff, read, SUMMARY, tabPage, turnsIn, type, untilEnded } from "./fill-steps.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { endings, heard, send, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const EMPLOYER = forms.pageUrl("employer");
const BOARD = new URL("/greenhouse", EMPLOYER);
BOARD.hostname = "localhost";
const READY = "First name is filled. Read the form and press Submit yourself.";
const LEFT = "The form is in a part of the page from another site. Fill it yourself.";
const REFUSED =
  "That field is in a frame of a site the person has not confirmed for the application, so ApplyCalm puts nothing in it. The page open in the tab, which holds that frame, is on a site they confirmed. Put nothing in any field of that frame. A read does not show a frame's site, so ask no question for a field in any frame. Go on filling the application form outside that frame as your task says. ApplyCalm checks each field's site as you fill it. Ask every question still to ask about that page's fields in no frame. End your turn when you asked any question this turn. When you asked none, call ac_handoff with site_not_confirmed, telling the person which form or fields to fill themselves, and that ApplyCalm refused the fields of that frame as on a site they have not confirmed. When a field you leave to them is in a different frame, tell them it may be on such a site too. Then end your turn.";
const ASKED =
  "That field is in a frame of another site, such as the employer's application system, so ApplyCalm asks the person on a card whether it may fill there. It asks about one such site at a time. Put nothing more in that frame in this turn, and ask no question for its fields. Fill the rest of the form outside it, ask every question still to ask about those fields, then end your turn without ac_handoff. The person's answer starts your next turn, where you try the frame again.";

const name = type("First name *", "Rana");
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
const refusedWith = (reply: unknown) =>
  Schema.decodeUnknownSync(Refused)(reply).content[0].text.message;

const shots = join(import.meta.dirname, "../../dist/framed-form");
mkdirSync(shots, { recursive: true });
const picture = (page: Page, file: string) => page.screenshot({ path: join(shots, `${file}.png`) });

/** Goes to the fill turn whose first field is in the frame, and gives the card that asks. */
async function toFrameCard({ page }: RunningApp, say: Say) {
  await importCvs(page);
  await setPageSize(page, { width: 1280, height: 768 });
  const fit = await toFitCard(page, say, { link: EMPLOYER, form: EMPLOYER });
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  const feed = page.locator("[data-part=feed]");
  await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
  const card = page.locator("article").filter({ hasText: say("site.framedQuestion") });
  await shown(card.getByText(`${BOARD.host}${BOARD.pathname}`), { timeout: STEP_MS });
  return card;
}

const inFrame = (app: RunningApp) =>
  tabPage(app, EMPLOYER)
    .frameLocator('iframe[title="Application form"]')
    .locator("#first_name")
    .inputValue({ timeout: STEP_MS });

const statusOf = async (page: Page) =>
  (await page.evaluate(() => window.applycalm.listApplications()))[0]?.status;

const start = (language: "en" | "ar", next: object, last: readonly object[] = []) =>
  appWith(
    `fill-framed-${language}`,
    language,
    turnsIn(language, EMPLOYER, [{ calls: [read, name, ...last] }, next]),
  );

void test(
  "a yes to the site of a frame inside the form lets the agent fill it, in en",
  LIMIT,
  async () => {
    const app = await start("en", { calls: [read, name, handoff("ready_to_submit", READY)] });
    const say = messagesOf("en");
    try {
      const { page } = app;
      const card = await toFrameCard(app, say);
      assert.equal(await statusOf(page), "needsYou");
      assert.equal(await inFrame(app), "");
      await picture(page, "en-asks");
      await card.getByRole("button", { name: say("site.framedConfirm") }).click();
      await shown(page.getByText(READY), { timeout: STEP_MS });
      await shown(page.getByText(say("site.framedConfirmed")));
      await picture(page, "en-filled");
      const [asked, typed, ...more] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(more, []);
      assert.equal(refusedWith(asked), ASKED);
      Schema.decodeUnknownSync(Schema.Struct({ isError: Schema.Literal(false) }))(typed);
      assert.equal(await inFrame(app), "Rana");
      assert.equal(await statusOf(page), "ready");
      assert.deepEqual((await endings(page)).slice(-2), ["ended", "ended"]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a no to the site of a frame inside the form leaves that part to the person, in ar",
  LIMIT,
  async () => {
    const app = await start("ar", { calls: [read, name, handoff("site_not_confirmed", LEFT)] });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      const card = await toFrameCard(app, say);
      await picture(page, "ar-asks");
      await card.getByRole("button", { name: say("site.framedReject") }).click();
      await untilKind(page, "handoff");
      await shown(page.getByText(LEFT), { timeout: STEP_MS });
      await shown(page.getByText(say("site.framedRefused")));
      await picture(page, "ar-left");
      const replies = heard(app.userData, "ac_browser_act").map(refusedWith);
      assert.deepEqual(replies, [ASKED, REFUSED]);
      assert.equal(await inFrame(app), "");
      assert.equal(await statusOf(page), "needsYou");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a no after the rest is ready leaves the tab with the person, also with a message unread, in en",
  LIMIT,
  async () => {
    const ready = handoff("ready_to_submit", READY);
    const app = await start("en", { calls: [read, ready] }, [ready]);
    const say = messagesOf("en");
    try {
      const { page } = app;
      const card = await toFrameCard(app, say);
      await shown(page.getByText(READY), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      const before = await endings(page);
      await send(page, say, "I will read it tonight.");
      await card.getByRole("button", { name: say("site.framedReject") }).click();
      await shown(page.getByText(say("site.framedRefused")));
      await shown(page.getByRole("button", { name: say("browser.handBack") }).first());
      assert.deepEqual(await endings(page), before);
      assert.equal(await statusOf(page), "ready");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
