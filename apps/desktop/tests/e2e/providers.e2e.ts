// Settings' Providers: each state on made-up data, reviewed in English and Arabic at the usual and
// the smallest size, and the live list of an app that looks for tools only in its test folder.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { PROVIDERS } from "../../src/main/provider-catalog.ts";
import { installScriptFor } from "../../src/main/provider-check.ts";
import { PROVIDER_IDS, type ProviderId } from "../../src/shared/providers.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  providerRootOf,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();

const SIZES = [
  { width: 1280, height: 800 },
  { width: 960, height: 640 },
] as const;

// A picture of the reset and of its question, in each language, for the owner.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "providers");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

type Status = "ready" | "signedOut" | "found" | "missing" | "error" | "checking";

/** Each preview of Providers: the provider it selects, and the status its settings show. */
const SCREENS: readonly (readonly [string, ProviderId, Status])[] = [
  ["settings", "codex", "ready"],
  ["settings/claude", "claude", "found"],
  ["settings/antigravity", "antigravity", "missing"],
  ["settings/opencode", "opencode", "found"],
  ["settings/pi", "pi", "missing"],
  ["settings/codex/signed-out", "codex", "signedOut"],
  ["settings/codex/signing-in", "codex", "signedOut"],
  ["settings/codex/sign-in-page", "codex", "signedOut"],
  ["settings/codex/sign-in-not-opened", "codex", "signedOut"],
  ["settings/codex/changing-account", "codex", "ready"],
  ["settings/codex/nothing", "codex", "missing"],
  ["settings/claude/installing", "claude", "missing"],
  ["settings/kiro/install-failed", "kiro", "missing"],
  ["settings/codex/checking", "codex", "checking"],
  ["settings/codex/failed", "codex", "error"],
  ["settings/codex/custom", "codex", "ready"],
  ["first/settings", "codex", "missing"],
];

const detailOf = (page: Page) => page.locator("[data-part=provider-detail]");

async function previewsIn(language: "en" | "ar"): Promise<void> {
  const say = messagesOf(language);
  const checked = say("settings.providers.checkedAgo", { time: language === "en" ? "2m" : "2 د" });
  const app = await startApp(freshFolder(`providers-${language}`), {
    language,
    appearance: "light",
  });
  try {
    for (const [screen, id, status] of SCREENS) {
      for (const size of SIZES) {
        await setPageSize(app.page, size);
        await openScreen(app.page, screen);
        const detail = detailOf(app.page);
        await shown(detail.getByRole("heading", { name: say(`settings.providers.names.${id}`) }));
        await shown(detail.getByText(say(`settings.providers.status.${status}`)).first());
      }
    }
    // Maya's providers were checked at 11:18, and the preview's clock reads 11:20.
    await openScreen(app.page, "settings");
    await shown(app.page.getByText(checked, { exact: true }));
    // Only a Codex with saved settings offers the reset, and the reset asks first.
    const reset = app.page.getByRole("button", { name: say("settings.providers.resetCodex") });
    assert.equal(await reset.count(), 0);
    await openScreen(app.page, "settings/codex/custom");
    await shown(reset);
    // An undo arrow turns back toward the start, so it is mirrored in Arabic.
    const scale = await reset.locator("svg").evaluate((icon) => getComputedStyle(icon).scale);
    assert.equal(scale, language === "ar" ? "-1 1" : "none");
    await app.page.screenshot({ path: join(shots, `${language}-custom.png`) });
    await reset.click();
    const asks = app.page.getByRole("alertdialog", {
      name: say("settings.providers.resetCodexTitle"),
    });
    await shown(asks.getByText(say("settings.providers.resetCodexBody")));
    await app.page.screenshot({ path: join(shots, `${language}-reset.png`) });
    await asks.getByRole("button", { name: say("settings.providers.resetCodexCancel") }).click();
    await shown(asks, { state: "hidden" });
  } finally {
    await app.close();
  }
}

void test("every state of Providers passes the design review in English", LIMIT, () =>
  previewsIn("en"),
);

void test("every state of Providers passes the design review in Arabic", LIMIT, () =>
  previewsIn("ar"),
);

/** Writes a made-up program, a shell script the test needs at run time only. */
function plant(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

const rowOf = (page: Page, say: Say, id: ProviderId) =>
  page
    .getByRole("list", { name: say("settings.providers.listLabel") })
    .locator(`a[href$="settings/${id}"]`);

async function eachNotFound(page: Page, say: Say): Promise<void> {
  for (const id of PROVIDER_IDS) {
    const row = rowOf(page, say, id);
    await shown(row.filter({ hasText: say("settings.providers.status.missing") }));
    await row.click();
    const detail = detailOf(page);
    await shown(detail.getByRole("heading", { name: say(`settings.providers.names.${id}`) }));
    await shown(detail.getByRole("button", { name: say("settings.providers.openGuide") }));
    const install = detail.getByRole("button", { name: say("settings.providers.install") });
    const script = installScriptFor(PROVIDERS[id], process.platform);
    assert.equal(await install.count(), script === null ? 0 : 1, id);
  }
}

void test(
  "live Providers finds no tool in an empty folder, sees a desktop app, and installs a tool",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("providers-live");
    const root = providerRootOf(folder);
    mkdirSync(join(root, "Applications", "Antigravity.app"), { recursive: true });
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
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      await app.page.goto("applycalm://app/index.html#settings");
      // Read before the minute after the check is out, which the walk through every row can take.
      await shown(app.page.getByText(say("settings.providers.checkedNow"), { exact: true }));
      await eachNotFound(app.page, say);
      await rowOf(app.page, say, "antigravity").click();
      await shown(detailOf(app.page).getByText(say("settings.providers.state.missingDesktop")));
      await rowOf(app.page, say, "claude").click();
      await detailOf(app.page)
        .getByRole("button", { name: say("settings.providers.install") })
        .click();
      const claude = say("settings.providers.names.claude");
      await shown(app.page.getByText(say("settings.providers.installed", { name: claude })));
      await shown(rowOf(app.page, say, "claude").filter({ hasText: "2.1.4" }));
    } finally {
      await app.close();
    }
  },
);

void test("live Providers counts the command line tool inside a desktop app", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("providers-desktop");
  const bundle = join(providerRootOf(folder), "Applications", "OpenCode.app");
  plant(join(bundle, "Contents", "Resources", "opencode-cli"), 'echo "opencode v2.4.5"');
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    await app.page.goto("applycalm://app/index.html#settings/opencode");
    const found = say("settings.providers.status.found");
    await shown(
      rowOf(app.page, say, "opencode").filter({ hasText: found }).filter({ hasText: "2.4.5" }),
    );
    const name = say("settings.providers.names.opencode");
    const where = say("settings.providers.foundIn.desktopApp", { name });
    await shown(detailOf(app.page).getByText(where));
  } finally {
    await app.close();
  }
});

void test(
  "live Providers says nothing runs at the saved Codex path, offers no Install, and resets",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("providers-saved-path");
    const app = await startApp(folder, {
      language: "en",
      appearance: "light",
      codexPath: "/nonexistent/made-up/codex",
      codexModel: "gpt-6.2-astra",
      codexEffort: "high",
      codexServiceTier: "fast",
    });
    const savedNow = () => readFileSync(join(folder, "settings.json"), "utf8");
    const keys = /codexPath|codexModel|codexEffort|codexServiceTier/g;
    try {
      await app.page.goto("applycalm://app/index.html#settings");
      const detail = detailOf(app.page);
      await shown(detail.getByText(say("settings.providers.state.pathMissing")));
      const resetPath = say("settings.providers.resetPath");
      await shown(detail.getByRole("button", { name: resetPath, exact: true }));
      const install = detail.getByRole("button", { name: say("settings.providers.install") });
      assert.equal(await install.count(), 0);
      // The reset takes every saved Codex setting away, so ApplyCalm looks for Codex itself.
      const reset = detail.getByRole("button", { name: say("settings.providers.resetCodex") });
      const asks = app.page.getByRole("alertdialog");
      // Cancel keeps all four.
      await reset.click();
      await asks.getByRole("button", { name: say("settings.providers.resetCodexCancel") }).click();
      await shown(asks, { state: "hidden" });
      assert.equal(savedNow().match(keys)?.length, 4);
      await reset.click();
      const confirm = say("settings.providers.resetCodexConfirm");
      await asks.getByRole("button", { name: confirm }).click();
      await shown(detail.getByText(say("settings.providers.state.missing")));
      await shown(reset, { state: "hidden" });
      assert.doesNotMatch(savedNow(), keys);
      // The button is gone, so the provider's heading takes the focus it had.
      await shownWhen(
        app.page,
        () => document.activeElement === document.querySelector("[data-part=provider-detail] h3"),
      );
    } finally {
      await app.close();
    }
  },
);

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

/** An item of the open menu, by the name it shows, apart from any quiet words after it. */
const itemOf = (page: Page, name: string) =>
  page.getByRole("menuitemradio").filter({ has: page.getByText(name, { exact: true }) });

async function traitMenusIn(language: "en" | "ar"): Promise<void> {
  const say = messagesOf(language);
  const app = await startApp(freshFolder(`providers-traits-${language}`), {
    language,
    appearance: "light",
  });
  try {
    await openScreen(app.page, "settings");
    const detail = detailOf(app.page);
    const reasoning = detail.getByRole("group", { name: say("settings.providers.reasoningRow") });
    const effort = reasoning.locator("[data-part=codex-effort-picker]");
    await shown(effort.filter({ hasText: say("settings.providers.effort.low") }));
    await effort.click();
    for (const level of EFFORTS) {
      await shown(itemOf(app.page, say(`settings.providers.effort.${level}`)));
    }
    // Codex's ultra hands work to its own agents, which a locked run switches off.
    assert.equal(await app.page.getByRole("menuitemradio").count(), EFFORTS.length);
    const low = itemOf(app.page, say("settings.providers.effort.low"));
    await shown(low.getByText(say("settings.providers.effortDefault"), { exact: true }));
    await app.page.keyboard.press("Escape");
    const speedRow = detail.getByRole("group", { name: say("settings.providers.speedRow") });
    const speed = speedRow.locator("[data-part=codex-speed-picker]");
    await shown(speed.filter({ hasText: say("settings.providers.speed.standard") }));
    await speed.click();
    await shown(itemOf(app.page, say("settings.providers.speed.fast")));
    assert.equal(await app.page.getByRole("menuitemradio").count(), 2);
    await app.page.keyboard.press("Escape");
  } finally {
    await app.close();
  }
}

void test("Codex's Reasoning and Speed offer the model's own levels, in English", LIMIT, () =>
  traitMenusIn("en"),
);

void test("Codex's Reasoning and Speed offer the model's own levels, in Arabic", LIMIT, () =>
  traitMenusIn("ar"),
);

void test(
  "Codex's model, effort, speed and path cannot change while it signs in",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(freshFolder("providers-signing-in"), {
      language: "en",
      appearance: "light",
    });
    try {
      await openScreen(app.page, "settings/codex/signing-in");
      const detail = detailOf(app.page);
      await shown(detail.getByRole("button", { name: say("settings.providers.cancelSignIn") }));
      for (const part of ["codex-model-picker", "codex-effort-picker", "codex-speed-picker"]) {
        assert.equal(await detail.locator(`[data-part=${part}]`).isDisabled(), true, part);
      }
      const browse = detail.getByRole("button", { name: say("settings.providers.browsePath") });
      assert.equal(await browse.isDisabled(), true);
      const path = detail.getByRole("textbox", { name: say("settings.providers.pathLabel") });
      assert.equal(await path.isDisabled(), true);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a signed-in Codex offers Change account, and a sign-in offers its page again and its link once Codex gave it, and says when the page did not open",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const app = await startApp(freshFolder("providers-sign-in-link"), {
      language: "en",
      appearance: "light",
    });
    try {
      const status = detailOf(app.page).locator("[data-part=status]");
      const open = status.getByRole("button", { name: say("settings.providers.openSignIn") });
      const copy = status.getByRole("button", { name: say("settings.providers.copySignInLink") });
      const signIn = status.getByRole("button", { name: say("settings.providers.signIn") });
      const change = status.getByRole("button", { name: say("settings.providers.changeAccount") });
      await openScreen(app.page, "settings");
      await shown(change);
      assert.equal(await signIn.count(), 0);
      await openScreen(app.page, "settings/codex/signed-out");
      await shown(signIn);
      assert.deepEqual([await open.count(), await copy.count(), await change.count()], [0, 0, 0]);
      const hint = status.getByRole("status").getByText(say("settings.providers.signingInHint"));
      await openScreen(app.page, "settings/codex/signing-in");
      await shown(hint);
      await shown(status.getByRole("button", { name: say("settings.providers.cancelSignIn") }));
      assert.equal(await open.count(), 0);
      assert.equal(await copy.count(), 0);
      await openScreen(app.page, "settings/codex/sign-in-page");
      await shown(open);
      await shown(copy);
      await shown(hint);
      await openScreen(app.page, "settings/codex/sign-in-not-opened");
      const notOpened = say("settings.providers.signInPageNotOpened");
      await shown(status.getByRole("alert").getByText(notOpened));
      await shown(copy);
      await shown(status.getByRole("button", { name: say("settings.providers.cancelSignIn") }));
      await openScreen(app.page, "settings/codex/changing-account");
      await shown(open);
      assert.equal(await change.count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test(
  "an install that leaves a tool that does not answer still offers the guide",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("providers-broken-install");
    // A made-up curl whose script puts a claude in place that fails when asked its version.
    plant(
      join(providerRootOf(folder), "bin", "curl"),
      [
        "cat <<'SCRIPT'",
        'mkdir -p "$HOME/.local/bin"',
        'printf "#!/bin/sh\\nexit 1\\n" > "$HOME/.local/bin/claude"',
        'chmod 755 "$HOME/.local/bin/claude"',
        "SCRIPT",
      ].join("\n"),
    );
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      await app.page.goto("applycalm://app/index.html#settings/claude");
      const detail = detailOf(app.page);
      await detail.getByRole("button", { name: say("settings.providers.install") }).click();
      await shown(detail.getByText(say("settings.providers.installFailed")));
      await shown(
        rowOf(app.page, say, "claude").filter({ hasText: say("settings.providers.status.error") }),
      );
      await shown(detail.getByRole("button", { name: say("settings.providers.openGuide") }));
    } finally {
      await app.close();
    }
  },
);

/** Selects provider `id` in the list, and waits until its rows show. */
async function select(page: Page, say: Say, id: ProviderId): Promise<void> {
  await rowOf(page, say, id).click();
  await shown(detailOf(page).getByRole("heading", { name: say(`settings.providers.names.${id}`) }));
}

/** The selected provider's install offers its Cancel in place of Install, as T3 Code's does. */
async function stillInstalling(page: Page, say: Say): Promise<void> {
  const button = (key: string) =>
    detailOf(page).getByRole("button", { name: say(key), exact: true });
  await shown(button("settings.providers.cancelInstall"));
  assert.equal(await button("settings.providers.install").count(), 0);
}

void test("each Install the person starts stays on until its own script ends", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("providers-two-installs");
  const cues = join(folder, "cues");
  mkdirSync(cues, { recursive: true });
  // A made-up curl that ends once the test makes its vendor's cue, having installed nothing.
  plant(
    join(providerRootOf(folder), "bin", "curl"),
    [
      'case "$2" in *claude.ai*) cue=claude ;; *) cue=other ;; esac',
      `while [ ! -e ${JSON.stringify(cues)}/"$cue" ]; do sleep 0.05; done`,
    ].join("\n"),
  );
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    const install = say("settings.providers.install");
    await app.page.goto("applycalm://app/index.html#settings");
    await select(app.page, say, "claude");
    await detailOf(app.page).getByRole("button", { name: install }).click();
    await select(app.page, say, "opencode");
    await detailOf(app.page).getByRole("button", { name: install }).click();
    await select(app.page, say, "claude");
    await stillInstalling(app.page, say);
    writeFileSync(join(cues, "claude"), "");
    await shown(detailOf(app.page).getByText(say("settings.providers.installFailed")));
    await select(app.page, say, "opencode");
    await stillInstalling(app.page, say);
  } finally {
    writeFileSync(join(cues, "claude"), "");
    writeFileSync(join(cues, "other"), "");
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
