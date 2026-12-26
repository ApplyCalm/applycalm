// Traces for developers in Settings, Advanced (DESIGN.md, Settings): what is saved stays apart from
// what is typed and from what a Test found, and an address that can't be used takes the keyboard
// back to the field. The collectors are the test's own, on this computer.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts trace-settings
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { startCollector } from "../collector.ts";
import { freshFolder, LIMIT, openSettings, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { holds, NO_STEPS, type Parts, parts, savedAddress } from "./trace-steps.ts";

const neverInFront = watchFront();

/** Waits until the keyboard is in the field, which names `fault`, in view, as what is wrong. */
const backInField = (page: Page, fault: string) =>
  shownWhen(
    page,
    ({ expected }) => {
      const field = document.activeElement;
      const about = field?.getAttribute("aria-describedby")?.split(" ") ?? [];
      return (
        field instanceof HTMLInputElement &&
        field.getAttribute("aria-invalid") === "true" &&
        about.some((id) => {
          const error = document.getElementById(id);
          if (error === null || error.textContent !== expected) return false;
          const { x, width, bottom } = error.getBoundingClientRect();
          return error.contains(document.elementFromPoint(x + width / 2, bottom - 1));
        })
      );
    },
    { expected: fault },
  );

/** Each way to use an address with the keyboard leads back to it, and the error is read aloud. */
async function refused(page: Page, say: Say, { section, field, button }: Parts): Promise<void> {
  const fault = say("settings.traces.fault");
  const alert = section.getByRole("alert").getByText(fault, { exact: true });
  for (const [typed, press] of [
    ["localhost:4318", () => field.press("Enter")],
    ["localhost:4319", () => button("test").press("Enter")],
    ["localhost:4320", () => button("save").press("Enter")],
    ["localhost:4321", () => button("save").click()],
  ] as const) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
    await field.fill(typed);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
    await shownWhen(page, () => document.querySelector("[data-part=traces] [role=alert]") === null);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
    await press();
    // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
    await shown(alert);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
    await backInField(page, fault);
    // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
    assert.equal(await field.inputValue(), typed);
  }
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, an address that can't be used takes the keyboard back to the field`,
    LIMIT,
    async (t) => {
      const say = messagesOf(language);
      const collector = await startCollector();
      t.after(collector.close);
      const userData = freshFolder(`trace-keys-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        const traces = parts(page, say);
        const { field, button, says, connected, onTest } = traces;
        await openSettings(page, "advanced");
        await refused(page, say, traces);
        assert.equal(savedAddress(userData), "");
        assert.deepEqual(collector.received, []);
        await button("discard").press("Enter");
        await onTest();
        await field.fill(collector.address);
        await button("save").press("Enter");
        await says("on");
        await connected();
        await onTest();
        // With the address gone, Save and Discard go off. The keyboard stays on a button that works.
        await field.fill("");
        await button("save").press("Enter");
        await says("off");
        await onTest();
        assert.equal(await button("test").isEnabled(), true);
        assert.equal(savedAddress(userData), "");
      } finally {
        await app.close();
      }
    },
  );

/** Before anything is saved: what is typed and tested turns nothing on. */
async function typedOnly({ section, field, button, says, connected }: Parts, address: string) {
  await says("off");
  assert.equal(await section.getByText(address, { exact: true }).count(), 0);
  await field.fill(address);
  await says("unsavedOff");
  await button("test").click();
  await connected();
  await says("off");
  await says("unsavedOff");
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, what is saved stays apart from what is typed and tested`,
    LIMIT,
    async (t) => {
      const say = messagesOf(language);
      const [first, second] = [await startCollector(), await startCollector()];
      t.after(first.close);
      t.after(second.close);
      const userData = freshFolder(`trace-saved-${language}`);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        const traces = parts(page, say);
        const { section, field, button, says, connected } = traces;
        const where = section.locator("bdi");
        await openSettings(page, "advanced");
        // The example in the empty field can't be read as an address that is there.
        const example = await field.getAttribute("placeholder");
        assert.equal(example, say("settings.traces.example"));
        assert.doesNotMatch(example ?? "", /^\P{Letter}*http/u);
        await typedOnly(traces, first.address);
        assert.equal(savedAddress(userData), "");
        await button("save").click();
        await says("on");
        await connected();
        assert.deepEqual(await where.allTextContents(), [first.address]);
        assert.equal(await section.getByText(say("settings.traces.unsavedOn")).count(), 0);
        // Another address, tested and not saved, gets the Test alone. The steps go on to the first.
        await field.fill(second.address);
        await says("unsavedOn");
        await button("test").click();
        await connected();
        assert.deepEqual(await where.allTextContents(), [first.address, first.address]);
        await page.evaluate(() => window.applycalm.getProfile());
        await first.until((all) => holds(all, "page.profile:get"), t.signal);
        assert.deepEqual(
          second.received.map(({ body }) => body),
          [NO_STEPS],
        );
        assert.equal(savedAddress(userData), first.address);
        await field.fill("");
        await says("unsavedOn");
        await button("discard").click();
        await says("on");
        assert.equal(await field.inputValue(), first.address);
        assert.deepEqual(await where.allTextContents(), [first.address]);
        // Whether traces are on stands over the field, where a person reads it first.
        const [state, box] = [await where.boundingBox(), await field.boundingBox()];
        assert.ok(state !== null && box !== null && state.y + state.height < box.y);
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", () => {
  neverInFront();
});
