// Pointing at a field that is wrong, as a person does it over the browser's tab: with the mouse and
// with the keys, on a plain field, a drawn list, a field in another site's frame and the button that
// would send the form. The chips, the message, and what the next turn is told of each field. In
// English and Arabic, light and dark, on made-up forms. Pictures go to dist/e2e/point-field.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts point-field
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { Schema } from "effect";
import type { Locator, Page } from "playwright-core";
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
import {
  browserBar,
  handoff,
  read,
  tabPage,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { endings, heard, send, toldData } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("point-at");
const shots = join(import.meta.dirname, "../../dist/e2e/point-field");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const [CITY, COUNTRY, START, SEND] = [
  "City you live in",
  "Country",
  "When can you start?",
  "Submit application",
];
const NOTE = { en: "The city should say Berlin.", ar: "يجب أن تكون المدينة برلين." };

const Field = Schema.Struct({
  question: Schema.String,
  kind: Schema.String,
  ref: Schema.optionalKey(Schema.String),
  notFound: Schema.optionalKey(Schema.Boolean),
});
const Told = Schema.Struct({
  newMessages: Schema.Array(Schema.String),
  pointed: Schema.Array(Schema.Struct({ words: Schema.String, fields: Schema.Array(Field) })),
});
const readTold = Schema.decodeUnknownSync(Schema.fromJsonString(Told));

const pointButton = (page: Page) => page.locator("[data-part=point]");
const pointBar = (page: Page) => page.locator("[data-part=point-bar]");
const nameNow = (page: Page) => page.locator("[data-part=point-name]");
const draft = (page: Page) => page.locator("[data-part=pointed-fields]:not([data-part=feed] *)");
const inFeed = (page: Page) => page.locator("[data-part=feed] [data-part=pointed-fields]");
const chip = (list: Locator, name: string) => list.getByRole("listitem").filter({ hasText: name });
const submitted = () => forms.requests.filter((request) => request.submit);

/** The middle of `field` in the tab's own window, a field of another site's frame too. */
async function middle(field: Locator) {
  const box = await field.boundingBox();
  if (box === null) throw new Error("The form shows no such field");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Leaves an event of the mouse unanswered, since the app takes it and the page never answers. */
const sent = (event: Promise<void>) => void event.catch(() => undefined);

/** The person's mouse on the page. */
function mouseOn({ mouse }: Page) {
  return {
    move: ({ x, y }: { x: number; y: number }) => sent(mouse.move(x, y)),
    press: () => {
      sent(mouse.down());
      sent(mouse.up());
    },
  };
}

const inputsOf = (tab: Page) =>
  tab.evaluate(() => ({
    heard: Reflect.get(window, "heard").length,
    focus: document.activeElement?.id,
  }));

const boardOf = (tab: Page) => {
  const frame = tab.frames().find((found) => found.url().includes("point-at-inside"));
  if (frame === undefined) throw new Error("The form shows no frame of the other site");
  return frame;
};

/** Points at each of the form's fields with the mouse and presses it, until its chip shows. */
async function pickEach(page: Page, tab: Page, say: Say): Promise<void> {
  const mouse = mouseOn(tab);
  const added = say("point.added");
  const fields = [
    [CITY, say("point.kind.text"), tab.locator("#city"), added],
    [COUNTRY, say("point.kind.list"), tab.locator("#arrow"), added],
    [START, say("point.kind.text"), boardOf(tab).locator("#start"), added],
    // The press on the button that sends the form did not press it, and the row says so.
    [SEND, say("point.kind.button"), tab.locator("#send"), say("point.addedUnsent")],
  ] as const;
  for (const [name, kind, field, said] of fields) {
    mouse.move(await middle(field));
    await shown(nameNow(page).getByText(name, { exact: true }));
    await shown(nameNow(page).getByText(kind, { exact: true }));
    mouse.press();
    await shown(chip(draft(page), name));
    await shown(nameNow(page).getByText(said, { exact: true }));
  }
}

/** The ref the agent's own last read gives the field `line` names, such as `textbox "Country"`. */
function refRead(userData: string, line: string): string | undefined {
  const said = JSON.stringify(heard(userData, "ac_browser_snapshot").at(-1));
  const from = said.indexOf(JSON.stringify(line).slice(1, -1));
  return from === -1 ? undefined : /\[ref=(\w+)\]/u.exec(said.slice(from))?.[1];
}

/** What the turn that read the person's note was told, where the list had left the page. */
function checkTold(userData: string, note: string): void {
  const told = readTold(toldData(userData).at(-1));
  assert.deepEqual(told.newMessages, [note]);
  const [message] = told.pointed;
  assert.equal(told.pointed.length, 1);
  assert.equal(message?.words, note);
  const city = refRead(userData, `textbox "${CITY}"`);
  const start = refRead(userData, `textbox "${START}"`);
  assert.ok(city !== undefined && start !== undefined, "the agent's read names both fields");
  assert.deepEqual(message.fields, [
    { question: CITY, kind: "textbox", ref: city },
    { question: COUNTRY, kind: "combobox", notFound: true },
    { question: START, kind: "textbox", ref: start },
  ]);
  // What a field held is the page's to show, and the agent's to read there.
  assert.doesNotMatch(JSON.stringify(told.pointed), /Lisbon|Porto/u);
}

const FILL = {
  calls: [read, type(CITY, "Porto"), handoff("ready_to_submit", "I filled the form. Read it.")],
};
const AGAIN = { calls: [read, handoff("ready_to_submit", "I read your note. Read the form.")] };

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const) {
  const say = messagesOf(language);
  const at = `${language}-${appearance}`;
  void test(
    `the person points at wrong fields, and the next turn is told which (${language}, ${appearance})`,
    LIMIT,
    async () => {
      const turns = turnsIn(language, FORM, [FILL, AGAIN]);
      const app = await appWith(`point-field-${at}`, language, turns, appearance);
      const { page } = app;
      try {
        await toFill(page, say, FORM);
        await untilEnded(page, "ended");
        const tab = tabPage(app, FORM);
        await tab.locator("#send").scrollIntoViewIfNeeded();
        const before = await inputsOf(tab);
        await pointButton(page).click();
        await shown(pointBar(page).getByText(say("point.hint"), { exact: true }));
        assert.equal(await pointButton(page).getAttribute("aria-pressed"), "true");
        await pickEach(page, tab, say);
        await attachmentShot(page, join(shots, `${at}-pointing.png`));
        await attachmentShot(tab, join(shots, `${at}-page.png`));
        await chip(draft(page), SEND).getByRole("button").click();
        await shown(chip(draft(page), SEND), { state: "detached" });
        await send(page, say, NOTE[language]);
        // Sending ends the pointing, and the sent message keeps its chips.
        await shown(chip(inFeed(page), START), { timeout: STEP_MS });
        await shown(pointBar(page), { state: "detached" });
        assert.equal(await draft(page).count(), 0);
        assert.equal(await inFeed(page).getByRole("listitem").count(), 3);
        await attachmentShot(page, join(shots, `${at}-sent.png`));
        assert.deepEqual(await inputsOf(tab), before, "the page heard nothing of it");
        assert.equal(await tab.locator("#city").inputValue(), "Porto");
        // The page drops the list before the agent's turn, so that field is gone.
        await tab.evaluate(() =>
          document.querySelector("#country-control")?.parentElement?.remove(),
        );
        await page.getByRole("button", { name: say("browser.handBack") }).click();
        await shown(
          page
            .locator("article")
            .filter({ hasText: say("ready.filled") })
            .nth(1),
          {
            timeout: STEP_MS,
          },
        );
        checkTold(app.userData, NOTE[language]);
        assert.deepEqual(submitted(), []);
      } finally {
        await app.close();
      }
    },
  );
}

/** Asks the app's own main process for a person's press in the page (page-keys-main.ts). */
const press = (tab: Page, keys: string) =>
  tab.evaluate((asked) => {
    console.log(`press ${asked}`);
  }, keys);

void test(
  "the keys pick a field while the agent works, and the tab stays the agent's",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const fill = { calls: [read, type(CITY, "Porto")], waits: true };
    const main = join(import.meta.dirname, "page-keys-main.ts");
    const userData = freshFolder("point-field-keys");
    writeFileSync(
      fakeHarnessFile(userData),
      JSON.stringify({ turns: turnsIn("en", FORM, [fill]) }),
    );
    const app = await startApp(userData, { language: "en", appearance: "light" }, { main });
    const { page } = app;
    try {
      await toFill(page, say, FORM);
      const tab = tabPage(app, FORM);
      const over = (name: string) => shown(nameNow(page).getByText(name, { exact: true }));
      const before = await inputsOf(tab);
      const button = pointButton(page);
      await button.press("Enter");
      // The row takes the keys, so Enter there goes to the next field.
      const next = pointBar(page).getByRole("button", { name: say("point.next") });
      await shown(next);
      await next.press("Enter");
      await over(CITY);
      await next.press("Enter");
      await over(COUNTRY);
      await pointBar(page)
        .getByRole("button", { name: say("point.previous") })
        .press("Enter");
      await over(CITY);
      await pointBar(page)
        .getByRole("button", { name: say("point.add") })
        .press("Enter");
      await shown(chip(draft(page), CITY));
      // With the keys in the page, the same arrows and Enter work, and the page hears none.
      await press(tab, "Down");
      await over(COUNTRY);
      await press(tab, "Enter");
      await shown(chip(draft(page), COUNTRY));
      await press(tab, "Escape");
      await shown(pointBar(page), { state: "detached" });
      assert.equal(await button.getAttribute("aria-pressed"), "false");
      assert.deepEqual(await inputsOf(tab), before, "the page heard nothing of it");
      const status = browserBar(page).getByRole("status");
      assert.equal(await status.innerText(), say("browser.agentDriving"));
      assert.equal((await endings(page)).at(-1), "working");
      await page.getByRole("textbox", { name: say("composer.label") }).fill(NOTE.en);
      await page.getByRole("button", { name: say("composer.queue"), exact: true }).click();
      await shown(chip(inFeed(page), COUNTRY), { timeout: STEP_MS });
      await attachmentShot(page, join(shots, "en-light-queued.png"));
      // A message about fields waits for the turn that can look them up, as one with files does.
      assert.equal(await page.getByRole("button", { name: say("feed.steerQueued") }).count(), 0);
      assert.deepEqual(submitted(), []);
    } finally {
      await app.close();
    }
  },
);

/** How many dots of the PNG at `src` have the colour of the outline, which the form has nowhere. */
const outlined = (page: Page, src: string) =>
  page.evaluate(async (from) => {
    const image = new Image();
    image.src = from;
    await image.decode();
    const [width, height] = [image.naturalWidth, image.naturalHeight];
    const context = new OffscreenCanvas(width, height).getContext("2d");
    if (context === null) throw new Error("The page cannot draw the picture");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    let dots = 0;
    for (let at = 0; at < data.length; at += 4) {
      const [red = 0, green = 0, blue = 0] = data.subarray(at, at + 3);
      if (red > 150 && green < 110 && blue < 70) dots += 1;
    }
    return dots;
  }, src);

void test(
  "the picture kept of the form holds no outline, though the person still points at it",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const cue = join(freshFolder("point-field-cue"), "hand-over");
    const over = { ...handoff("ready_to_submit", "I filled the form. Read it."), when: cue };
    const fill = { calls: [read, type(CITY, "Porto"), over] };
    const app = await appWith("point-field-kept", "en", turnsIn("en", FORM, [fill]));
    const { page } = app;
    try {
      await toFill(page, say, FORM);
      const tab = tabPage(app, FORM);
      await pointButton(page).click();
      await shown(pointBar(page).getByText(say("point.hint"), { exact: true }));
      mouseOn(tab).move(await middle(tab.locator("#city")));
      await shown(nameNow(page).getByText(CITY, { exact: true }));
      const kept = join(shots, "en-light-outlined.png");
      await attachmentShot(tab, kept);
      const before = readFileSync(kept).toString("base64");
      assert.ok((await outlined(page, `data:image/png;base64,${before}`)) > 100, "it is outlined");
      writeFileSync(cue, "");
      const picture = page.locator("article").getByRole("img", { name: say("ready.picture") });
      await shown(picture, { timeout: STEP_MS });
      const src = await picture.getAttribute("src");
      assert.ok(src !== null);
      assert.equal(await outlined(page, src), 0);
      // The person points on, and what they are at is still named.
      await shown(nameNow(page).getByText(CITY, { exact: true }));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
