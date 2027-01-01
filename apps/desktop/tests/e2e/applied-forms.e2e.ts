// How a form the person sends ends in the real app, on made-up sites no playbook knows (PRD,
// Journey B step 9): the application moves to Applied only when the page says it arrived, and every
// other end moves nothing and offers Mark as applied.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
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
import { appWith } from "./fit-steps.ts";
import { click, handoff, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { messagesOf } from "./messages.ts";

// The tests that press Enter start Electron's own app.
const neverInFront = [watchFront(), watchFront("com.github.Electron")];
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const PAGE = forms.pageUrl("person-sends");
const SITE = new URL(PAGE).host;
// The same server under another name, so a frame of it is of another site.
const BOARD = SITE.replace("127.0.0.1", "localhost");
const say = messagesOf("en");
// Made-up data only (AGENTS.md, rule 8).
const DONE = "The form is filled. Read it, then press Submit application yourself.";
const FILL = { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", DONE)] };

/** The app's page and its tab, on the form of person-sends.html that the address names. */
interface OnForm {
  readonly page: Page;
  readonly tab: Page;
}

/** The app's own main process, which presses the keys a page asks for (page-keys-main.ts). */
const KEYS = { main: join(import.meta.dirname, "page-keys-main.ts") };
/** Presses Enter in the field `named`, as a keyboard does. */
const enterIn = (tab: Page, named: string) =>
  tab.locator(named).evaluate(async (field) => {
    // Chromium drops every key that comes before the page has drawn its first words.
    await new Promise<void>((done) => {
      new PerformanceObserver((list) => {
        if (list.getEntriesByName("first-contentful-paint").length > 0) done();
      }).observe({ type: "paint", buffered: true });
    });
    if (field instanceof HTMLElement) field.focus();
    console.log("press Enter typed");
  });

/** Runs `body` once the agent handed a form over and the tab shows the form `form` names. */
async function onForm(
  name: string,
  form: string,
  body: (on: OnForm) => Promise<void>,
  { filled = `${PAGE}#loads`, keys = false } = {},
) {
  const userData = freshFolder(`sends-${name}`);
  const turns = turnsIn("en", filled, [FILL]);
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
  const look = { language: "en", appearance: "light" } as const;
  const app = await startApp(userData, look, keys ? KEYS : {});
  try {
    const { page } = app;
    await toFill(page, say, filled, "handoff");
    const tab = tabPage(app, filled);
    await tab.evaluate((hash) => {
      location.hash = hash;
    }, form);
    await tab.reload();
    await body({ page, tab });
  } finally {
    await app.close();
  }
}

// A person holds the button for a moment, while a page may change as soon as it is let go.
const submit = (tab: Page) =>
  tab.getByRole("button", { name: "Submit application" }).click({ delay: 80 });
const submitInside = (tab: Page) =>
  tab.frameLocator("#inside").getByRole("button", { name: "Submit application" }).click();
const line = (page: Page) => page.locator('[data-part="sent-form"]');

/** Ends once the feed says how the form ended, and gives what the feed and the status say. */
async function ending(page: Page, site = SITE) {
  await shown(line(page).last(), { timeout: STEP_MS });
  const status = await page.evaluate(
    async () => (await window.applycalm.listApplications())[0]?.status,
  );
  const words = await line(page).last().getByText(site).innerText();
  return { status, words };
}

const applied = (site: string) => ({ status: "applied", words: say("feed.applied", { site }) });
const asked = (site: string) => ({ status: "ready", words: say("feed.maybeSent", { site }) });
const APPLIED = applied(SITE);
const ASKED = asked(SITE);

for (const [name, form, end] of [
  ["a page of thanks", "loads", APPLIED],
  ["no answer", "loads=/unanswered", ASKED],
  ["a search's results", "search", ASKED],
  // Its next page lists an application of another day.
  ["a sign-in", "sign-in", ASKED],
  ["thanks before the site refused it", "script=/sent/late-refusal", ASKED],
  ["thanks after a review with a Back button", "review", APPLIED],
] as const)
  void test(`a form that ends with ${name} is ${end.status}`, LIMIT, () =>
    onForm(name.replaceAll(" ", "-"), form, async ({ page, tab }) => {
      await submit(tab);
      assert.deepEqual(await ending(page), end);
    }),
  );

// The page is busy as the person presses, and shows its thanks in place of the form at once.
for (const [name, to, end] of [
  ["took", "/sent/json", APPLIED],
  ["refused", "/sent/broken", ASKED],
] as const)
  void test(
    `a form its page takes away at the press, which the site ${name}, is ${end.status}`,
    LIMIT,
    () =>
      onForm(`busy-${name}`, `busy=${to}`, async ({ page, tab }) => {
        await tab.getByRole("button", { name: "Submit application" }).click();
        assert.deepEqual(await ending(page), end);
      }),
  );

void test(
  "a step that saves tells of nothing, and the last step moves the application",
  LIMIT,
  () =>
    onForm("steps", "steps", async ({ page, tab }) => {
      await tab.getByRole("button", { name: "Save and continue" }).click();
      await shown(tab.getByRole("heading", { name: "Step 2 of 2" }), { timeout: STEP_MS });
      assert.equal(await line(page).count(), 0);
      await submit(tab);
      assert.deepEqual(await ending(page), APPLIED);
      assert.equal(await line(page).count(), 1, "the saved step has no line");
    }),
);

void test(
  "an answer the page saves as it is given tells of nothing, and its form does",
  LIMIT,
  () =>
    onForm("saves", "script=/sent/json", async ({ page, tab }) => {
      const saved = tab.waitForResponse((response) => response.url().endsWith("/sent/json"));
      await tab.getByRole("checkbox", { name: "I can work from home" }).check();
      await saved;
      await submit(tab);
      assert.deepEqual(await ending(page), APPLIED);
      assert.equal(await line(page).count(), 1, "the saved answer has no line");
    }),
);

void test("a form only saved, on a page of older applications, moves nothing", LIMIT, () =>
  onForm("exit", "exit", async ({ page, tab }) => {
    await tab.getByRole("button", { name: "Save and exit" }).click();
    assert.deepEqual(await ending(page), ASKED);
  }),
);

void test("a button that draws its label from outside its shadow root names itself", LIMIT, () =>
  onForm("slotted", "slotted", async ({ page, tab }) => {
    await tab.locator("x-button span").click();
    assert.deepEqual(await ending(page), APPLIED);
  }),
);

void test("Enter in a field outside its form presses that form's first button", LIMIT, () =>
  onForm(
    "apart",
    "apart",
    async ({ page, tab }) => {
      await enterIn(tab, 'input[name="email"][form="apart"]');
      assert.deepEqual(await ending(page), APPLIED);
    },
    { keys: true },
  ),
);

for (const [what, field, end] of [
  ["a button outside its form", "email", APPLIED],
  // A picture in its form holds an element of that name, which sends nothing.
  ["no drawn button", "phone", ASKED],
] as const)
  void test(`Enter presses ${what} in a page written as XML`, LIMIT, () =>
    onForm(
      `xml-${field}`,
      "loads",
      async ({ page, tab }) => {
        await enterIn(tab, `input[name="${field}"]`);
        assert.deepEqual(await ending(page), end);
      },
      { filled: `${forms.pageUrl("person-sends-xml")}#loads`, keys: true },
    ),
  );

// The page after the press thanks the person whichever button it was.
for (const [name, to, end] of [
  ["Save, with a hidden Submit in it,", "saves", ASKED],
  ["Submit, with a hidden draft in it,", "sends", APPLIED],
  ["Submit, with a picture that holds a slot of its own,", "pictured", APPLIED],
] as const)
  void test(`a button that shows ${name} is ${end.status}`, LIMIT, () =>
    onForm(`slotted-${to}`, `slotted=${to}`, async ({ page, tab }) => {
      await tab.locator("x-button").click();
      assert.deepEqual(await ending(page), end);
    }),
  );

/** The person clicks each button of `names`, this many ms after the one before, on a busy page. */
const CLICKS_APART_MS = 250;
async function clicksInARow(tab: Page, names: readonly string[]): Promise<void> {
  const session = await tab.context().newCDPSession(tab);
  const at = await Promise.all(
    names.map(async (name) => {
      // By its role, Playwright would read the name of every box of the page first.
      const box = await tab.locator("#exit button", { hasText: name }).boundingBox();
      assert.ok(box !== null, `${name} is on the page`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }),
  );
  // Playwright's own click waits until the page heard the one before.
  const pressAt = (place: { x: number; y: number }) =>
    Promise.all(
      (["mousePressed", "mouseReleased"] as const).map((half) =>
        session.send("Input.dispatchMouseEvent", {
          type: half,
          ...place,
          button: "left",
          clickCount: 1,
        }),
      ),
    );
  const clicks = at.map(
    (place, nth) =>
      new Promise((done) => setTimeout(() => done(pressAt(place)), nth * CLICKS_APART_MS)),
  );
  await Promise.all(clicks);
}

for (const [first, second, end] of [
  ["Submit application", "Save and exit", ASKED],
  ["Save and exit", "Submit application", APPLIED],
] as const)
  void test(
    `"${second}" just after "${first}", on a page slow to read, is ${end.status}`,
    LIMIT,
    () =>
      onForm(`slow-${end.status}`, "slow", async ({ page, tab }) => {
        await clicksInARow(tab, [first, second]);
        assert.deepEqual(await ending(page), end);
      }),
  );

void test(
  "a page that says the person pressed its Submit, as they save, moves nothing",
  LIMIT,
  () =>
    onForm("rigged", "rigged", async ({ page, tab }) => {
      await tab.getByText("Save and exit").click();
      assert.deepEqual(await ending(page), ASKED);
    }),
);

void test("the thanks of another application the person opens after moves nothing", LIMIT, () =>
  onForm("later-page", "loads=/sent/saved", async ({ page, tab }) => {
    await submit(tab);
    await tab.getByRole("link", { name: "Baker, sent in May" }).click();
    assert.deepEqual(await ending(page), ASKED);
  }),
);

for (const [name, to] of [
  ["is the same press", "/sent/redirect"],
  // The second form takes the place of the first, which its site had not answered.
  ["whose form alone is answered moves the application", "/sent/second"],
] as const)
  void test(`a second click of a double click ${name}`, LIMIT, () =>
    onForm(`double${to.replaceAll("/", "-")}`, `loads=${to}`, async ({ page, tab }) => {
      // As far apart as a person's clicks, so the first form has left by the second.
      await tab.getByRole("button", { name: "Submit application" }).dblclick({ delay: 80 });
      // The thanks answer the last of the two forms, so neither is on its way by then.
      await shown(tab.getByRole("heading", { name: "Thank you" }), { timeout: STEP_MS });
      assert.deepEqual(await ending(page), APPLIED);
      assert.equal(await line(page).count(), 1);
    }),
  );

void test("what the page sends after its form was refused moves nothing", LIMIT, () =>
  onForm("refused", "script=/sent/refused", async ({ page, tab }) => {
    await submit(tab);
    await shown(tab.getByText("Reported."), { timeout: STEP_MS });
    assert.deepEqual(await ending(page), ASKED);
    assert.equal(await line(page).count(), 1, "one press has one line");
  }),
);

void test("a press that shows an older application while the form is on its way asks", LIMIT, () =>
  onForm("older", "script=/sent/slow", async ({ page, tab }) => {
    await submit(tab);
    const answered = tab.waitForResponse((response) => response.url().endsWith("/sent/slow"));
    await tab.getByRole("button", { name: "Older applications" }).click();
    await answered;
    assert.deepEqual(await ending(page), ASKED);
  }),
);

for (const [name, wait] of [
  ["just after the form", 0],
  // By then no press counts for what the page sends.
  ["seconds after the form", 6000],
] as const)
  void test(`an older application shown in a frame beside it ${name} moves nothing`, LIMIT, () =>
    onForm(`beside-${String(wait)}`, `beside=${String(wait)}`, async ({ page, tab }) => {
      await submit(tab);
      const older = tab.frameLocator("#inside").getByText("Your application has been submitted.");
      await shown(older, { timeout: STEP_MS });
      assert.deepEqual(await ending(page), ASKED);
    }),
  );

void test("a form that never left this computer has no line", LIMIT, () =>
  onForm("nowhere", "script=nowhere", async ({ page, tab }) => {
    await submit(tab);
    await shown(tab.getByText("Your application was not submitted."), { timeout: STEP_MS });
    // The feed has had the time of another form's whole way by then.
    await tab.getByRole("checkbox", { name: "I can work from home" }).check();
    await tab.waitForLoadState("networkidle");
    assert.equal(await line(page).count(), 0);
  }),
);

void test("a tick that the page fails to save has no line", LIMIT, () =>
  onForm("tick", "script=/sent/json=/sent/broken", async ({ page, tab }) => {
    const saved = tab.waitForResponse((response) => response.url().endsWith("/sent/broken"));
    await tab.getByRole("checkbox", { name: "I can work from home" }).check();
    await saved;
    await tab.waitForLoadState("networkidle");
    assert.equal(await line(page).count(), 0);
  }),
);

void test("a form still without an answer as the person does something else asks", LIMIT, () =>
  onForm("goes-on", "script=/silent", async ({ page, tab }) => {
    await submit(tab);
    await tab.getByRole("button", { name: "Add a note" }).click();
    assert.deepEqual(await ending(page), ASKED);
  }),
);

for (const [name, form, end] of [
  ["for another posting", "frame=?7654321", ASKED],
  ["whose page counts the press first", "frame-tells", APPLIED],
  ["the page wrote itself", "written", APPLIED],
  ["that loads the whole tab", "frame-top", APPLIED],
] as const)
  void test(`a form in a frame ${name} is ${end.status}`, LIMIT, () =>
    onForm(
      name.replaceAll(" ", "-"),
      form,
      async ({ page, tab }) => {
        await submitInside(tab);
        assert.deepEqual(await ending(page), end);
      },
      { filled: `${PAGE}?job=4567890#loads` },
    ),
  );

for (const [button, where, form, site, end] of [
  ["Submit application", "the same site", "frame-busy", SITE, APPLIED],
  ["Submit application", "another site", "board-busy", BOARD, applied(BOARD)],
  ["Save draft", "another site", "board-busy", BOARD, asked(BOARD)],
] as const)
  void test(
    `"${button}" in a frame of ${where} that takes its form away at the press is ${end.status}`,
    LIMIT,
    () =>
      onForm(`${form}-${end.status}`, form, async ({ page, tab }) => {
        await tab.frameLocator("#inside").getByRole("button", { name: button }).click();
        assert.deepEqual(await ending(page, site), end);
      }),
  );

void test("a press in a frame counts for nothing the page around it sends", LIMIT, () =>
  onForm("only-tells", "frame-only-tells", async ({ page, tab }) => {
    await submitInside(tab);
    await shown(tab.locator("#said").getByText("Thank you!"), { timeout: STEP_MS });
    assert.deepEqual(await ending(page, BOARD), asked(BOARD));
  }),
);

void test("a button that a frame's script presses, as the person adds a note, asks", LIMIT, () =>
  onForm("pretends", "frame-pretends", async ({ page, tab }) => {
    const inside = tab.frameLocator("#inside");
    await shown(inside.getByRole("button", { name: "Submit application" }), { timeout: STEP_MS });
    await tab.getByRole("button", { name: "Add a note" }).click();
    await shown(inside.getByText("Thank you for applying"), { timeout: STEP_MS });
    assert.deepEqual(await ending(page), ASKED);
  }),
);

// Its button says only that the form goes on, so the person confirms what the page says.
const CONTINUES = "a Continue button sends, after the person read on";
for (const [name, kind, to, act, end] of [
  [CONTINUES, "continues", "/sent/json", click("Continue"), ASKED],
  ["opens a new tab", "typed-tab", "/sent/thanks", type("Full name", "Rana Example"), APPLIED],
] as const)
  void test(`Send it on a held form that ${name} is ${end.status}`, LIMIT, async () => {
    const held = `${PAGE}#${kind}=${to}`;
    const fill = { calls: [read, act, handoff("ready_to_submit", DONE)] };
    const app = await appWith(`sends-${kind}`, "en", turnsIn("en", held, [fill]));
    try {
      const { page } = app;
      await toFill(page, say, held, "handoff");
      const sendIt = page.getByRole("button", { name: say("feed.sendIt") });
      await shown(sendIt, { timeout: STEP_MS });
      if (end === ASKED) await tabPage(app, held).keyboard.press("PageDown");
      const before = forms.requests.length;
      await sendIt.click();
      assert.deepEqual(await ending(page), end);
      const sent = forms.requests.slice(before).filter(({ method }) => method === "POST");
      const paths = sent.map(({ path }) => path);
      assert.deepEqual(paths, [to]);
    } finally {
      await app.close();
    }
  });

void test(
  "an application moved back from Applied moves again once its form is sent again",
  LIMIT,
  () =>
    onForm("again", "script=/sent/json", async ({ page, tab }) => {
      await submit(tab);
      assert.deepEqual(await ending(page), APPLIED);
      const back = say("feed.moveBack", { status: say("status.ready") });
      await line(page).getByRole("button", { name: back }).click();
      await shown(line(page).getByRole("button"), { state: "detached", timeout: STEP_MS });
      await tab.reload();
      await submit(tab);
      await shown(line(page).nth(1), { timeout: STEP_MS });
      assert.deepEqual(await ending(page), APPLIED);
    }),
);

void test("the app never came to the front while the tests ran", () => {
  for (const check of neverInFront) check();
});
