// What the set-up's end-to-end tests share: a computer with made-up AI programs, the steps' parts
// and the way through them. No vendor is called: each program and install script is a stand-in.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { nameOfLanguage } from "../../src/renderer/language-names.ts";
import type { CliProvider } from "../../../../packages/harness-bridge/src/cli/provider.ts";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import {
  fakeHarnessFile,
  freshFolder,
  providerRootOf,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
} from "./app.ts";
import { importTurn } from "./fit-steps.ts";
import type { Say } from "./messages.ts";
import { plant } from "./provider-steps.ts";

/** A new data folder, whose scripted AI reads the CVs first and then answers a job link. */
export function newPerson(name: string, language: "en" | "ar"): string {
  const folder = freshFolder(name);
  const turns = [importTurn(language), { calls: [], says: "I opened the posting." }];
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns })}\n`);
  return folder;
}

/** A program on this computer, which nobody signed in to unless `signedIn`. */
export function hasTool(folder: string, tool: CliProvider, signedIn: boolean, command?: string) {
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  plantCli(bin, tool, command);
  if (!signedIn) writeFileSync(join(bin, `${tool}-signed-out`), "");
  return bin;
}

/** An install script on this computer that puts a signed-out Claude Code in the home folder. */
export function claudeOnOffer(folder: string): string {
  const vendor = join(folder, "vendor");
  mkdirSync(vendor, { recursive: true });
  const program = plantCli(vendor, "claude");
  writeFileSync(join(vendor, "claude-signed-out"), "");
  onOffer(folder, program, "claude");
  return vendor;
}

/** An install script on this computer that puts `program` in the home folder as `command`. */
export function onOffer(folder: string, program: string, command: string): void {
  if (process.platform === "win32") return onOfferOnWindows(folder, program, command);
  plant(
    join(providerRootOf(folder), "bin", "curl"),
    [
      "cat <<'SCRIPT'",
      'mkdir -p "$HOME/.local/bin"',
      `ln -s ${JSON.stringify(program)} "$HOME/.local/bin/${command}"`,
      "SCRIPT",
    ].join("\n"),
  );
}

/** The same in PowerShell, as the script a test build runs there in place of the vendor's. */
function onOfferOnWindows(folder: string, program: string, command: string): void {
  const bin = join(providerRootOf(folder), "bin");
  mkdirSync(bin, { recursive: true });
  // The path stands in a file of its own, as PowerShell would read its quotes and signs.
  writeFileSync(join(bin, "program.txt"), program);
  const script = [
    '$program = Get-Content -Raw -Encoding UTF8 -LiteralPath "$PSScriptRoot\\program.txt"',
    `$to = "$env:USERPROFILE\\.local\\bin\\${command}.exe"`,
    "New-Item -ItemType Directory -Force (Split-Path $to) | Out-Null",
    // Windows links no file from another drive.
    "try { New-Item -ItemType HardLink -Path $to -Target $program -ErrorAction Stop | Out-Null }",
    "catch { Copy-Item -LiteralPath $program $to }",
    'Copy-Item -LiteralPath "$program.words" "$to.words"',
  ];
  writeFileSync(join(bin, "install.ps1"), script.join("\n"));
}

/** Waits for the set-up's `step`, whose heading holds `title`. */
export async function onStep(page: Page, address: string, title: string): Promise<void> {
  const screen = page.locator(`[data-screen="${address}"]`);
  await shown(screen.getByRole("heading", { name: title, exact: true }), { timeout: STEP_MS });
}

/**
 * Starts the app on the new data folder, and picks `language` on its first page as the person does,
 * because that page opens in this computer's language.
 */
export async function startNewPerson(folder: string, language: "en" | "ar"): Promise<RunningApp> {
  const app = await startApp(folder);
  await setPageSize(app.page, { width: 1280, height: 800 });
  await app.page.getByRole("radio", { name: nameOfLanguage(language, language) }).click();
  return app;
}

/** From the first page to the AI programs, once ApplyCalm has looked for them. */
export async function toAiStep(page: Page, say: Say): Promise<void> {
  await setPageSize(page, { width: 1280, height: 800 });
  await onStep(page, "setup", say("setup.welcome.title"));
  await page.getByRole("button", { name: say("setup.welcome.next"), exact: true }).click();
  await onStep(page, "setup/ai", say("setup.ai.title"));
  await shown(page.locator("[data-part=ai-card]").first(), { timeout: STEP_MS });
}

export const aiCard = (page: Page, tool: string) =>
  page.locator(`[data-part=ai-card][data-tool=${tool}]`);

/** Opens the card named `title` and answers it. */
export async function openCard(page: Page, tool: string, title: string) {
  const card = aiCard(page, tool);
  await card.getByRole("button", { name: title }).first().click();
  await shown(card.and(page.locator("[data-open]")));
  return card;
}

/**
 * Whether the step's buttons are in view with the page as it is scrolled, and whether a link the
 * keyboard reaches at its end stands clear of them, in the smallest window.
 */
export async function actionsStayInView(page: Page, say: Say): Promise<void> {
  await setPageSize(page, { width: 960, height: 640 });
  const actions = page.locator("[data-part=setup-actions]");
  await shown(actions);
  const inView = await actions.evaluate((bar) => {
    const { x, y, width, height } = bar.getBoundingClientRect();
    const top = document.elementFromPoint(x + width / 2, y + height / 2);
    return top !== null && bar.contains(top);
  });
  assert.equal(inView, true, "the step's buttons are out of view");
  const more = page.getByRole("link", { name: say("setup.ai.more"), exact: true });
  await more.focus();
  const [link, bar] = [await more.boundingBox(), await actions.boundingBox()];
  assert.ok(link && bar && link.y + link.height <= bar.y, "the buttons cover the focused link");
}

export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
