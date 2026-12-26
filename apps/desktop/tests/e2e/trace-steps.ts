// What the tests of traces press and read in Settings, Advanced, and look for in what was sent.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { parseSettings } from "../../src/shared/settings.ts";
import type { Received } from "../collector.ts";
import { shown, shownWhen, STEP_MS } from "./app.ts";
import type { Say } from "./messages.ts";

/** What a Test sends. */
export const NO_STEPS = `{"resourceSpans":[]}`;

export const parts = (page: Page, say: Say) => {
  const section = page.locator("[data-part=traces]");
  const button = (name: string) =>
    section.getByRole("button", { name: say(`settings.traces.${name}`), exact: true });
  return {
    section,
    button,
    field: section.getByRole("textbox", { name: say("settings.traces.address"), exact: true }),
    says: (key: string) => shown(section.getByText(say(`settings.traces.${key}`), { exact: true })),
    connected: () => shown(section.locator("[role=status] .bg-success"), { timeout: STEP_MS }),
    /** Whether the keyboard is on Test, where Save and Discard leave it. */
    onTest: () =>
      shownWhen(page, ({ expected }) => document.activeElement?.textContent === expected, {
        expected: say("settings.traces.test"),
      }),
  };
};
export type Parts = ReturnType<typeof parts>;

export const savedAddress = (userData: string) =>
  parseSettings(JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"))).traceAddress ??
  "";

export const holds = (received: readonly Received[], step: string) =>
  received.some(({ body }) => body.includes(`"${step}"`));
