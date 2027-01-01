import assert from "node:assert/strict";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Page } from "playwright-core";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";
import { installScriptFor } from "../../src/main/provider-check.ts";
import { PROVIDER_IDS, type ProviderId } from "../../src/shared/providers.ts";
import { shown } from "./app.ts";
import type { Say } from "./messages.ts";

/** Writes a made-up program, a shell script the test needs at run time only. */
export function plant(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

/** An install script that never ends by itself, so only a Cancel ends it. */
export const ENDLESS = "while :; do sleep 0.05; done";

export const rowOf = (page: Page, say: Say, id: ProviderId) =>
  page
    .getByRole("list", { name: say("settings.providers.listLabel") })
    .locator(`a[href$="settings/${id}"]`);

export const detailOf = (page: Page) => page.locator("[data-part=provider-detail]");

/** The page's own heading, and not a row's that names the provider too. */
export const headingOf = (page: Page, say: Say, id: ProviderId) =>
  detailOf(page).getByRole("heading", {
    name: say(`settings.providers.names.${id}`),
    exact: true,
  });

/** Selects provider `id` in the list, and waits until its rows show. */
export async function select(page: Page, say: Say, id: ProviderId): Promise<void> {
  await rowOf(page, say, id).click();
  await shown(headingOf(page, say, id));
}

export async function eachNotFound(page: Page, say: Say): Promise<void> {
  for (const id of PROVIDER_IDS) {
    const row = rowOf(page, say, id);
    await shown(row.filter({ hasText: say("settings.providers.status.missing") }));
    await row.click();
    const detail = detailOf(page);
    await shown(headingOf(page, say, id));
    await shown(detail.getByRole("button", { name: say("settings.providers.openGuide") }));
    const install = detail.getByRole("button", { name: say("settings.providers.install") });
    const script = installScriptFor(PROVIDERS[id], process.platform);
    assert.equal(await install.count(), script === null ? 0 : 1, id);
  }
}

export function claudeInstaller(root: string) {
  // A made-up curl that prints an install script, so the vendor's script reaches no network.
  plant(
    join(root, "bin", "curl"),
    [
      "cat <<'SCRIPT'",
      'mkdir -p "$HOME/.local/bin"',
      'printf \'#!/bin/sh\\necho "2.1.4 (Claude Code)"\\n\' > "$HOME/.local/bin/claude"',
      'chmod 755 "$HOME/.local/bin/claude"',
      "SCRIPT",
    ].join("\n"),
  );
}
