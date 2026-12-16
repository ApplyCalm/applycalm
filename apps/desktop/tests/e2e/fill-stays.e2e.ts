// While it fills, the agent holds the person's profile, so the tab opens the job link, the form the
// person confirmed and pages on the sites they confirmed, and no other (ARCHITECTURE §4.4,
// Questions 60). A link to another host is refused, the tab stays where it was, and the fill goes
// on (Question 73).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Locator } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith, importCvs, toFitCard } from "./fit-steps.ts";
import { handoff, read, SUMMARY, tabPage, turnsIn, type } from "./fill-steps.ts";
import { closed, counted, fieldOf, openFind } from "./find-steps.ts";
import { heard, send, siteCard, untilKind } from "./job-steps.ts";
import { axeFindings } from "./measure.ts";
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
const READY = "First name is filled. Read the form and press Submit yourself.";
// A form whose footer links to the board's openings on localhost, a host the person does not
// confirm.
const FOOTER_FORM = forms.pageUrl("footer-link");
const BOTH_READY = "Both names are filled. Read the form and press Submit yourself.";
const OFF_SITE_REFUSAL =
  "While you fill, ApplyCalm opens only the job link and pages on the sites the person confirmed: the scheme, host and port of the last form they confirmed on each host they have not taken back, and its https site too when that form is plain http on its scheme's own port. That page is on a site the person has not confirmed, so the tab stays on the page it was on. Do not open that page again. Read the page the tab is on and go on filling as your task says. Open the form the person confirmed, with ac_browser_navigate's target confirmed-form, only when the tab does not show the form, since opening it loads it afresh and can lose what is in its fields. Only when the form itself goes on at that page: first fill what the page the tab shows still lets you; then ask every question still to ask about that page's fields in no frame, once ApplyCalm has put a value of yours in one of them, since a read does not show a frame's site; then end your turn if you asked any question this turn, or call ac_handoff with site_not_confirmed, naming the page you tried to open, and end your turn if you asked none. Otherwise end the fill as your task and every refusal before this one say.";

// The employer's careers page frames the board's form from localhost, a host the person does not
// confirm, so a field there is the person's (layer 6).
const EMPLOYER = forms.pageUrl("employer");
const FRAME_REFUSAL =
  "That field is in a frame of a site the person has not confirmed for the application, so ApplyCalm puts nothing in it. The page open in the tab, which holds that frame, is on a site they confirmed. Put nothing in any field of that frame. A read does not show a frame's site, so ask no question for a field in any frame. Go on filling the application form outside that frame as your task says. ApplyCalm checks each field's site as you fill it. Ask every question still to ask about that page's fields in no frame. End your turn when you asked any question this turn. When you asked none, call ac_handoff with site_not_confirmed, telling the person which form or fields to fill themselves, and that ApplyCalm refused the fields of that frame as on a site they have not confirmed. When a field you leave to them is in a different frame, tell them it may be on such a site too. Then end your turn.";

// The job link is the board's own form on localhost, a host the person does not confirm, so a
// field of that page is the person's (layer 6).
const BOARD_FORM = new URL(FORM);
BOARD_FORM.hostname = "localhost";
const PAGE_REFUSAL =
  "That field is on a page of a site the person has not confirmed for the application, or in a frame of such a page, so ApplyCalm puts nothing in it. Put nothing in any field of that page or its frames, and ask no question for any of them. Go on filling the application form outside that page as your task says. ApplyCalm checks each field's site as you fill it. Ask every question still to ask about another page's fields in no frame, once ApplyCalm has put a value of yours in one of that other page's fields in no frame after this refusal. A read does not show a frame's site, so ask none for a field in a frame. End your turn when you asked any question this turn. When you asked none, call ac_handoff with site_not_confirmed, telling the person which form or fields to fill themselves, and that ApplyCalm refuses, as on a site they have not confirmed, the field you tried, every field in no frame of the page holding it and, when that field was in a frame, every field of that frame. When a field you leave to them is in any other frame, tell them it may be on such a site too. Then end your turn.";

const scroll = {
  name: "ac_browser_act",
  arguments: { action: { kind: "scroll", direction: "down" } },
};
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
const Done = Schema.Struct({ isError: Schema.Literal(false) });
const openedAt = (reply: unknown) =>
  Schema.decodeUnknownSync(Opened)(reply).structuredContent.address;
const refusedWith = (reply: unknown) =>
  Schema.decodeUnknownSync(Refused)(reply).content[0].text.message;

void test(
  "while it fills, the agent opens a link on the site the person confirmed, and a link to another host is refused while the fill goes on",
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
        read,
        toForm,
        read,
        type("First name *", "Rana"),
        handoff("ready_to_submit", READY),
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
        .locator("[data-part=feed]")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await shown(page.getByText(READY));
      // The first turn's move and the fill turn's five: the job link, the form on the confirmed
      // host, the job link again, the board's link, which ApplyCalm refused while the tab stayed
      // on the careers page, and the confirmed form, where the fill went on (Question 73).
      const [, , onSite, , offSite, back, ...more] = heard(app.userData, "ac_browser_navigate");
      assert.deepEqual(more, []);
      assert.equal(openedAt(onSite), FORM);
      assert.equal(refusedWith(offSite), OFF_SITE_REFUSAL);
      assert.equal(openedAt(back), FORM);
      // The read between the refusal and the confirmed form shows the careers page still in the tab.
      const reads = heard(app.userData, "ac_browser_snapshot").map(openedAt);
      assert.deepEqual(reads.slice(-2), [LINKS, FORM]);
      const [typed] = heard(app.userData, "ac_browser_act");
      Schema.decodeUnknownSync(Done)(typed);
      assert.equal(await tabPage(app, FORM).locator("#first_name").inputValue(), "Rana");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a link the form leads to on a site the person has not confirmed is refused, and the form keeps what the fill put in it",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        toForm,
        read,
        type("First name *", "Rana"),
        follow("Every opening, on the board"),
        read,
        type("Last name *", "Haddad"),
        handoff("ready_to_submit", BOTH_READY),
      ],
    };
    const app = await appWith("fill-stays-footer", "en", turnsIn("en", FOOTER_FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: FOOTER_FORM, form: FOOTER_FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("[data-part=feed]")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await shown(page.getByText(BOTH_READY));
      // The first turn's move and the fill turn's two: the form, and its footer's link, which
      // ApplyCalm refused before the tab left the form, so the read after it is of the form.
      const [, onForm, offSite, ...more] = heard(app.userData, "ac_browser_navigate");
      assert.deepEqual(more, []);
      assert.equal(openedAt(onForm), FOOTER_FORM);
      assert.equal(refusedWith(offSite), OFF_SITE_REFUSAL);
      assert.equal(heard(app.userData, "ac_browser_snapshot").map(openedAt).at(-1), FOOTER_FORM);
      const [first, last, ...extra] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(extra, []);
      for (const typed of [first, last]) Schema.decodeUnknownSync(Done)(typed);
      const form = tabPage(app, FOOTER_FORM);
      assert.deepEqual(
        [
          await form.locator("#first_name").inputValue(),
          await form.locator("#last_name").inputValue(),
        ],
        ["Rana", "Haddad"],
      );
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
        .locator("[data-part=feed]")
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

void test(
  "while it fills, a field in a frame from a site the person has not confirmed is left to the person",
  LIMIT,
  async () => {
    // The confirmed form takes the name first, so the frame's refusal is for its site alone, and a
    // scroll after it shows the tab is still the agent's.
    const turn = {
      calls: [
        toForm,
        read,
        type("First name *", "Rana"),
        toJob,
        read,
        type("First name *", "Rana"),
        scroll,
        handoff("site_not_confirmed", LEFT),
      ],
    };
    const app = await appWith("fill-stays-frame", "en", turnsIn("en", FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: EMPLOYER, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("[data-part=feed]")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await shown(page.getByText(LEFT));
      const [onForm, framed, scrolled, ...more] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(more, []);
      Schema.decodeUnknownSync(Done)(onForm);
      assert.equal(refusedWith(framed), FRAME_REFUSAL);
      Schema.decodeUnknownSync(Done)(scrolled);
      // The tab is back on the careers page, whose framed field holds nothing.
      const board = tabPage(app, EMPLOYER)
        .frames()
        .find((frame) => new URL(frame.url()).hostname === "localhost");
      assert.ok(board, "the careers page frames the board");
      const field = board.getByRole("textbox", { name: "First name *" });
      assert.equal(await field.inputValue({ timeout: STEP_MS }), "");
    } finally {
      await app.close();
    }
  },
);

void test(
  "while it fills, a field of the job link's page on a site the person has not confirmed is left to the person",
  LIMIT,
  async () => {
    // As in the frame's test, the confirmed form takes the name first and a scroll after the
    // refusal shows the tab is still the agent's. Here the refused field is in no frame.
    const turn = {
      calls: [
        toForm,
        read,
        type("First name *", "Rana"),
        toJob,
        read,
        type("First name *", "Rana"),
        scroll,
        handoff("site_not_confirmed", LEFT),
      ],
    };
    const app = await appWith("fill-stays-page", "en", turnsIn("en", FORM, [turn]));
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const fit = await toFitCard(page, say, { link: BOARD_FORM.href, form: FORM });
      await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      await page
        .locator("[data-part=feed]")
        .getByRole("button", { name: say("workspace.approveCv") })
        .click();
      await untilKind(page, "handoff");
      await shown(page.getByText(LEFT));
      const [onForm, onJob, scrolled, ...more] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(more, []);
      Schema.decodeUnknownSync(Done)(onForm);
      assert.equal(refusedWith(onJob), PAGE_REFUSAL);
      Schema.decodeUnknownSync(Done)(scrolled);
      const field = tabPage(app, BOARD_FORM.href).getByRole("textbox", { name: "First name *" });
      assert.equal(await field.inputValue({ timeout: STEP_MS }), "");
    } finally {
      await app.close();
    }
  },
);

/**
 * Whether `words`, where `part` first holds them, show in the window: inside every part around
 * them that clips what it holds, such as one that scrolls.
 */
const firstSeen = (part: Locator, words: string) =>
  part.evaluate((node, want) => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let text = walker.nextNode();
    while (text !== null && !(text.textContent ?? "").includes(want)) text = walker.nextNode();
    if (text === null) return false;
    const at = (text.textContent ?? "").indexOf(want);
    const range = new Range();
    range.setStart(text, at);
    range.setEnd(text, at + want.length);
    const { top, bottom } = range.getBoundingClientRect();
    for (let around = text.parentElement; around !== null; around = around.parentElement) {
      const box = around.getBoundingClientRect();
      const clips = getComputedStyle(around).overflowY !== "visible";
      if (clips && around !== document.documentElement && (top < box.top || bottom > box.bottom))
        return false;
    }
    return top >= 0 && bottom <= innerHeight;
  }, words);

// A made-up host long enough to wrap, whose last labels name the site.
const LONG_HOST = `${"orchard-lane-careers-official-employer-application-portal.".repeat(3)}marsh-relay.example`;

for (const language of ["en", "ar"] as const)
  void test(
    `the site card keeps a long address's whole host in view with its buttons, in ${language}`,
    LIMIT,
    async () => {
      const form = `https://${LONG_HOST}/apply?state=${"7".repeat(1500)}&location=marsh`;
      const app = await appWith(
        `fill-stays-long-${language}`,
        language,
        turnsIn(language, form, []),
      );
      const say = messagesOf(language);
      try {
        const { page } = app;
        await importCvs(page);
        // Under 1200 px the agent pane is at its narrowest, 360 px.
        await setPageSize(page, { width: 1100, height: 800 });
        await send(page, say, LINKS);
        const card = await siteCard(page, say, form);
        const confirm = card.getByRole("button", { name: say("site.confirm") });
        await shown(confirm);
        // Find goes to words at the address's end, inside the part of the card that scrolls.
        assert.equal(await firstSeen(card, "location=marsh"), false);
        await openFind(page, say);
        await fieldOf(page, say).fill("location=marsh");
        await counted(page, 1, 1);
        assert.ok(await firstSeen(card, "location=marsh"));
        await page.keyboard.press("Escape");
        await closed(page);
        // Having read the address to its end, the person still sees its host beside Confirm.
        await card.getByText(/state=7+/).evaluate((box) => {
          box.scrollTop = box.scrollHeight;
        });
        const { findings } = await axeFindings(page);
        assert.deepEqual(
          {
            confirm: await firstSeen(confirm, say("site.confirm")),
            host: await firstSeen(card, LONG_HOST),
            // The part that scrolls takes the keys, which axe asks of it.
            scrolls: findings.filter(({ id }) => id.startsWith("scrollable-region")),
          },
          { confirm: true, host: true, scrolls: [] },
        );
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
