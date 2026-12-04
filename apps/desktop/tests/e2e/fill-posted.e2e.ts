// A choice whose page then sends its form to a new window, in the real app (ARCHITECTURE §4.5):
// the choice stays, the form never reaches the form server, and the agent hears that sending it
// is the person's. Claude chose this while the owner was away (Questions 32).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import { appWith } from "./fit-steps.ts";
import {
  browserBar,
  choose,
  click,
  handoff,
  press,
  read,
  tabPage,
  together,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { endings, heard, kindsShown, runsShown } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// The job link is the form's own page, so the tab is on it once the first turn ends.
const FORM = forms.pageUrl("choice-posts");
const LEFT = "I chose March as your start date. The page wants to send the form: send it yourself.";

const Refused = Schema.Struct({
  isError: Schema.Literal(true),
  content: Schema.Tuple([
    Schema.Struct({ text: Schema.fromJsonString(Schema.Struct({ message: Schema.String })) }),
  ]),
});

void test(
  "a choice whose page sends its form to a new window stays, the form is not sent, and the agent hears that it is the person's",
  LIMIT,
  async () => {
    const turn = {
      calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)],
    };
    const app = await appWith("fill-posted", "en", turnsIn("en", FORM, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), FORM, "handoff");
      const [chose, ...more] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(more, []);
      const { message } = Schema.decodeUnknownSync(Refused)(chose).content[0].text;
      // The words fit any act and either window, as Gemini asked on #111.
      assert.match(message, /^The act is done, and the page then tried to send the form/);
      assert.equal(await tabPage(app, FORM).locator("#start").inputValue(), "March");
      // The choice is in the field, so the feed keeps it, as the ready card counts it (Gemini, #111).
      assert.ok((await kindsShown(app.page)).includes("filled"));
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      await app.close();
    }
  },
);

// Found by the council on #111: the same choice, on a page that sends its form in its own window.
// The owner chose on 2026-12-03 that a form leaves only on the person's own press, and on
// 2026-12-04 that the guard holds such a form, whose line offers Send it (§4.4).
const HERE = forms.pageUrl("choice-posts-here");
const AGAIN = "Nothing more to fill. Press Send on the form when you are ready.";
const sent = () => forms.requests.filter((request) => request.submit);

/** The forms the runs of the application the page shows note as held, the last last. */
const heldForms = async (page: Page) =>
  (await runsShown(page)).flatMap((run) =>
    run.events.flatMap((event) => (event.kind === "held" ? [event.form] : [])),
  );

/** Reads the application the page shows until the last form it notes as held is not `other`. */
async function untilHeld(page: Page, other?: string): Promise<string> {
  const deadline = Date.now() + STEP_MS;
  const look = async (): Promise<string> => {
    const last = (await heldForms(page)).at(-1);
    if (last !== undefined && last !== other) return last;
    if (Date.now() > deadline) throw new Error("The runs noted no other held form in time");
    return look();
  };
  return look();
}

void test(
  "a page that sends its form in the same window, on a choice or later from its own script, sends nothing until the person's own press",
  LIMIT,
  async () => {
    const turns = [
      { calls: [read, choose("Start date", "March"), handoff("button_needs_human", LEFT)] },
      { calls: [read, handoff("button_needs_human", AGAIN)] },
    ];
    const app = await appWith("fill-posted-here", "en", turnsIn("en", HERE, turns));
    const say = messagesOf("en");
    try {
      await toFill(app.page, say, HERE, "handoff");
      const first = await untilHeld(app.page);
      assert.deepEqual(sent(), []);
      // Chromium holds every read of a tab while it holds a form, so Hand back drops it (§4.4).
      await browserBar(app.page)
        .getByRole("button", { name: say("browser.handBack") })
        .click();
      await shown(app.page.getByText(AGAIN), { timeout: STEP_MS });
      const tab = tabPage(app, HERE);
      assert.equal(await tab.locator("#start").inputValue(), "March");
      const send = await tab.getByRole("button", { name: "Send" }).boundingBox();
      if (send === null) throw new Error("The form shows no Send button");
      // The page's own script sends the form later, as on a timer, with no press of the person's.
      await tab.evaluate(() => document.querySelector("form")?.requestSubmit());
      await untilHeld(app.page, first);
      assert.deepEqual(sent(), []);
      // The person's own click, as Chromium routes a click under the pointer.
      await tab.mouse.click(send.x + 8, send.y + 8);
      await shown(tab.getByText("Application received"), { timeout: STEP_MS });
      assert.equal(sent().length, 1);
    } finally {
      await app.close();
    }
  },
);

// The owner chose on 2026-12-04 that a button the guard refuses gives the person the tab at once,
// so ApplyCalm never waits on the agent to hand it over (§4.4).
void test(
  "a button the guard refuses gives the person the tab at once, and the agent's next act is refused",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        read,
        click("Send"),
        choose("Start date", "January"),
        handoff("button_needs_human", LEFT),
      ],
    };
    const app = await appWith("fill-refused-button", "en", turnsIn("en", HERE, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), HERE, "handoff");
      const [clicked, chose, ...more] = heard(app.userData, "ac_browser_act");
      assert.deepEqual(more, []);
      assert.match(JSON.stringify(clicked), /This is for the person/);
      assert.match(JSON.stringify(chose), /The tab is the person's now/);
      assert.equal(await tabPage(app, HERE).locator("#start").inputValue(), "");
    } finally {
      await app.close();
    }
  },
);

// The owner chose on 2026-12-04, after Claude's review of #115, that the agent reads the tab no
// more once it is the person's, so it reads nothing the person types there (§4.3).
void test(
  "once a refused button or the agent's handoff gives the person the tab, a read of it is refused",
  LIMIT,
  async () => {
    const turn = { calls: [read, click("Send"), read, handoff("button_needs_human", LEFT), read] };
    const app = await appWith("fill-refused-read", "en", turnsIn("en", HERE, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), HERE, "handoff");
      await untilEnded(app.page, "ended");
      // The fill turn's three reads, after the first turn's own.
      const [first, ...after] = heard(app.userData, "ac_browser_snapshot").slice(-3);
      assert.doesNotMatch(JSON.stringify(first), /the person's now/);
      assert.equal(after.length, 2);
      for (const reply of after) assert.match(JSON.stringify(reply), /The tab is the person's now/);
    } finally {
      await app.close();
    }
  },
);

// The owner chose on 2026-12-04 that only a button hands the tab over: a list the page draws
// itself is refused, and the agent fills the fields after it (§4.4).
const DRAWN = forms.pageUrl("drawn-list");
const LIST_LEFT = "I filled your city. Choose your country in the list, then send the form.";

void test(
  "a list the page draws itself is refused, the tab stays the agent's, and it fills the field after it",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        read,
        choose("Country", "Spain"),
        type("City", "Valencia"),
        handoff("button_needs_human", LIST_LEFT),
      ],
    };
    const app = await appWith("fill-drawn-list", "en", turnsIn("en", DRAWN, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), DRAWN, "handoff");
      const [chose, ...more] = heard(app.userData, "ac_browser_act");
      assert.equal(more.length, 1);
      assert.match(JSON.stringify(chose), /a list the page draws itself/);
      assert.doesNotMatch(JSON.stringify(chose), /the person's now/);
      assert.equal(await tabPage(app, DRAWN).locator("#city").inputValue(), "Valencia");
    } finally {
      await app.close();
    }
  },
);

// The owner chose on 2026-12-04, after CodeRabbit on #115, that a click on such a list is refused
// as choosing in it is.
void test(
  "a click on a list the page draws itself is refused, the tab stays the agent's, and it fills the field after it",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        read,
        click("Country", "combobox"),
        type("City", "Valencia"),
        handoff("button_needs_human", LIST_LEFT),
      ],
    };
    const app = await appWith("fill-drawn-click", "en", turnsIn("en", DRAWN, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), DRAWN, "handoff");
      const [clicked, ...more] = heard(app.userData, "ac_browser_act");
      assert.equal(more.length, 1);
      assert.match(JSON.stringify(clicked), /a list the page draws itself/);
      assert.equal(await tabPage(app, DRAWN).locator("#city").inputValue(), "Valencia");
    } finally {
      await app.close();
    }
  },
);

// The owner chose on 2026-12-04, after Claude's review of #115, that a key which can press no
// button is refused, and the tab stays the agent's (§4.4).
void test(
  "a key that presses no button is refused, the tab stays the agent's, and it fills the field after it",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        read,
        press("City", "Backspace"),
        type("City", "Valencia"),
        handoff("button_needs_human", LIST_LEFT),
      ],
    };
    const app = await appWith("fill-key", "en", turnsIn("en", DRAWN, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), DRAWN, "handoff");
      const [pressed, ...more] = heard(app.userData, "ac_browser_act");
      assert.equal(more.length, 1);
      assert.match(JSON.stringify(pressed), /presses only Tab/);
      assert.doesNotMatch(JSON.stringify(pressed), /the person's now/);
      assert.equal(await tabPage(app, DRAWN).locator("#city").inputValue(), "Valencia");
    } finally {
      await app.close();
    }
  },
);

/** Whether an act's answer is the refusal of a click on a button. */
const isClick = (reply: string) => /This is for the person/.test(reply);

// Found by the council on #115: an agent that calls two tools at once. The two go one after the
// other, in either order, and an act after the refused button finds the tab the person's.
void test(
  "an act sent with a refused button changes nothing once the button gave the person the tab",
  LIMIT,
  async () => {
    const turn = {
      calls: [
        read,
        together(click("Send"), type("City", "Valencia")),
        handoff("button_needs_human", LIST_LEFT),
      ],
    };
    const app = await appWith("fill-together", "en", turnsIn("en", DRAWN, [turn]));
    try {
      await toFill(app.page, messagesOf("en"), DRAWN, "handoff");
      const replies = heard(app.userData, "ac_browser_act").map((reply) => JSON.stringify(reply));
      assert.equal(replies.length, 2);
      // Each answer is logged as its act ends, so the click refused first can be logged last: the
      // answers tell which act went first, not their order.
      assert.equal(replies.filter(isClick).length, 1, "the click is refused");
      const typed = String(replies.find((reply) => !isClick(reply)));
      const city = await tabPage(app, DRAWN).locator("#city").inputValue();
      if (/The tab is the person's now/.test(typed)) assert.equal(city, "");
      else {
        assert.match(typed, /"isError":false/);
        assert.equal(city, "Valencia");
      }
    } finally {
      await app.close();
    }
  },
);

// Found by the council on #115: after a button the guard refused, the tab is the person's though
// the turn still works, so the bar offers no Take control and a tab the page opens shows at once.
void test(
  "after a button the guard refused, the bar shows the person driving, and a tab the page opens shows at once",
  LIMIT,
  async () => {
    const turn = { calls: [read, type("City", "Valencia"), click("Send")], waits: true };
    const app = await appWith("fill-refused-bar", "en", turnsIn("en", DRAWN, [turn]));
    const say = messagesOf("en");
    try {
      await toFill(app.page, say, DRAWN);
      const bar = browserBar(app.page);
      await shown(bar.getByText(say("browser.personDriving")), { timeout: STEP_MS });
      assert.equal((await endings(app.page)).at(-1), "working");
      assert.equal(await bar.getByRole("button", { name: say("browser.takeControl") }).count(), 0);
      await tabPage(app, DRAWN).evaluate(() => window.open("/account") !== null);
      const strip = app.page.getByRole("list", { name: say("browser.tabs") });
      await shown(
        strip.locator('button[aria-current="true"]', { hasText: "Orchard Lane account" }),
        { timeout: STEP_MS },
      );
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
