import type { Playbook } from "@applycalm/harness-bridge/playbooks";
import { app, type BrowserWindow, nativeTheme } from "electron";
import { Schema } from "effect";
import type { i18n } from "i18next";
import { CHANNELS } from "../shared/bridge.ts";
import { choicesOf } from "../shared/choices.ts";
import { type Settings, SettingsChangeSchema } from "../shared/settings.ts";
import { CollectorAddress, TEST_COLLECTOR } from "../shared/traces.ts";
import type { ServedBrowser } from "./browser.ts";
import { keepingFollowers } from "./default-agent.ts";
import { handle } from "./ipc.ts";
import { followLanguage } from "./main-i18n.ts";
import type { ManagedPolicy } from "./managed-policy.ts";
import { servePolicy } from "./policy-ipc.ts";
import { mergeSettings, type settingsKeeper } from "./settings-store.ts";
import type { startSettings } from "./setup-due.ts";
import { showMenu } from "./show-menu.ts";
import type { Telling } from "./telling.ts";
import { testCollector } from "./trace-post.ts";
import { appTraces } from "./traces.ts";
import { serveUseCounts } from "./use-counts-ipc.ts";
import type { Workspace } from "./workspace.ts";

/** The traces go where `settings` says, or nowhere, from this moment on. */
const sendTraces = (settings: Settings) =>
  appTraces.sendTo(choicesOf(settings).traceAddress, {
    version: app.getVersion(),
    system: process.platform,
  });

/** Reads the settings and keeps a change, which the look, the menu and the tab follow at once. */
export function serveSettings(
  window: BrowserWindow,
  loaded: Awaited<ReturnType<typeof startSettings>>,
  settings: ReturnType<typeof settingsKeeper>,
  {
    text,
    browser,
    tell,
    workspace,
    policy,
    playbooks,
  }: {
    readonly text: i18n;
    readonly browser: ServedBrowser;
    readonly tell: Telling;
    readonly workspace: Workspace;
    /** What an organisation set for this computer, which no change here touches. */
    readonly policy: ManagedPolicy | undefined;
    /** Every playbook the app ships, which the policy may keep from the agent. */
    readonly playbooks: readonly Playbook[];
  },
): void {
  servePolicy(window, policy, playbooks);
  sendTraces(settings.current());
  const countUse = serveUseCounts(window, { workspace, settings: settings.current });
  void countUse(settings.current());
  handle(window, TEST_COLLECTOR, CollectorAddress, (address) => testCollector(address));
  handle(window, CHANNELS.getSettings, Schema.Undefined, () => ({
    ...loaded,
    settings: settings.current(),
  }));
  handle(window, CHANNELS.changeSettings, SettingsChangeSchema, async (change) => {
    const merge = (current: Settings) => mergeSettings(current, change);
    const saved = await settings.edit(keepingFollowers(workspace, merge));
    sendTraces(saved);
    void countUse(saved);
    nativeTheme.themeSource = saved.appearance;
    if (change.browserLook !== undefined) browser.lookAll(change.browserLook);
    await followLanguage(text, saved.language, {
      moved: () => showMenu(text),
      after: tell.settingsChanged,
    });
    return saved;
  });
}
