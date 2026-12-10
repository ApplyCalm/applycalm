// While it fills, the agent holds the person's profile, so the tab opens the job link, the form the
// person confirmed and pages on the hosts they confirmed, and no other (ARCHITECTURE §4.4,
// Questions 60). A link to another host is refused and the tab stays where it was.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Locator } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { handoff, read, SUMMARY, tabPage, turnsIn } from "./fill-steps.ts";
import { heard, send, siteCard, untilKind } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// The job link is a careers page on the form's host. It frames the board's openings from another
// host of this machine, whose link leads to the same form there.
const LINKS = forms.pageUrl("links");
const FORM = forms.pageUrl("greenhouse");
const ON_SITE = "Job #12: Support Engineer";
const OFF_SITE = "Support Engineer, on the board";
// The same careers page on localhost, a board's host the person does not confirm, whose link
// leads to the form on that host and not to the one on the confirmed host.
const BOARD = new URL(LINKS);
BOARD.hostname = "localhost";
const LEFT =
  "The form goes on at a site you have not confirmed. Open it yourself if it is the employer's.";
const OFF_SITE_REFUSAL =
  "While you fill, ApplyCalm opens only the job link and pages on the hosts the person confirmed. That page is on a host the person has not confirmed, so the tab stays where it was. Call ac_handoff with site_not_confirmed, naming the page you tried to open, and end your turn.";

const toJob = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
const toForm = { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } };
/** Opens the link the latest read names `name`. */
const follow = (name: string) => ({
  name: "ac_browser_navigate",
  arguments: { target: { kind: "snapshot-link", ref: { refOf: { role: "link", name } } } },
});

const Opened = Schema.Struct({
  isError: Schema.Literal(false),
  structuredContent: Schema.Struct({ address: Schema.String }),
});
const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});
const openedAt = (reply: unknown) =>
  Schema.decodeUnknownSync(Opened)(reply).structuredContent.address;
const refusedWith = (reply: unknown) =>
  Schema.decodeUnknownSync(Refused)(reply).content[0].text.message;

void test(
  "while it fills, the agent opens a link on the site the person confirmed, and a link to another host is refused",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        toJob,
        read,
        follow(ON_SITE),
        toJob,
        read,
        follow(OFF_SITE),
        handoff("site_not_confirmed", LEFT),
      ],
    };
    const app = await appWith("fill-stays", "en", turnsIn("en", FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: LINKS, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("header")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await shown(page.getByText(LEFT));
      // The first turn's move and the fill turn's four: the job link, the form on the confirmed
      // host, the job link again, and the board's link, which ApplyCalm refused.
      const [, , onSite, , offSite, ...more] = heard(app.userData, "ac_browser_navigate");
      assert.deepEqual(more, []);
      assert.equal(openedAt(onSite), FORM);
      assert.equal(refusedWith(offSite), OFF_SITE_REFUSAL);
      // The tab stayed on the careers page.
      assert.equal(tabPage(app, LINKS).url(), LINKS);
    } finally {
      await app.close();
    }
  },
);

void test(
  "while it fills, the agent opens a job link on another host and the form the person confirmed, and no link of the job link's host",
  LIMIT,
  async () => {
    const turn = {
      calls: [toJob, read, follow(ON_SITE), toForm, handoff("site_not_confirmed", LEFT)],
    };
    const app = await appWith("fill-stays-form", "en", turnsIn("en", FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: BOARD.href, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("header")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      // The first turn's move and the fill turn's three: the job link on the board's host, its
      // link to the board's own form, which ApplyCalm refused, and the form the person confirmed.
      const [, toBoard, offSite, confirmed, ...more] = heard(app.userData, "ac_browser_navigate");
      assert.deepEqual(more, []);
      assert.equal(openedAt(toBoard), BOARD.href);
      assert.equal(refusedWith(offSite), OFF_SITE_REFUSAL);
      assert.equal(openedAt(confirmed), FORM);
      assert.equal(tabPage(app, FORM).url(), FORM);
    } finally {
      await app.close();
    }
  },
);

/** The rows of the window, top and bottom, that the part around `part` that scrolls shows. */
const viewAround = (part: Locator) =>
  part.evaluate((node) => {
    let around = node.parentElement;
    while (around !== null && around.scrollHeight <= around.clientHeight)
      around = around.parentElement;
    const { top, bottom } = (around ?? document.documentElement).getBoundingClientRect();
    return { top, bottom };
  });

/** The rows of the window, top and bottom, of `part`'s first line. */
const firstLineOf = (part: Locator) =>
  part.evaluate((node) => {
    const { top } = node.getBoundingClientRect();
    return { top, bottom: top + Number.parseFloat(getComputedStyle(node).lineHeight) };
  });

void test("the site card shows a long address's host with its buttons", LIMIT, async () => {
  const form = `${FORM}?state=${"7".repeat(1800)}`;
  const app = await appWith("fill-stays-long", "en", turnsIn("en", form, []));
  const say = messagesOf("en");
  try {
    const { page } = app;
    await importCvs(page);
    await setPageSize(page, { width: 1280, height: 800 });
    await send(page, say, LINKS);
    const card = await siteCard(page, say, form);
    const confirm = card.getByRole("button", { name: say("site.confirm") });
    await shown(confirm);
    const view = await viewAround(card);
    // The address starts with its host, so the host shows when the address's first line does.
    for (const part of [confirm, card.getByText(new URL(FORM).host)]) {
      const line = await firstLineOf(part);
      assert.ok(line.top >= view.top && line.bottom <= view.bottom, JSON.stringify({ line, view }));
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
