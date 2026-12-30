// The app's own update in each step, on made-up versions.
import type { AppUpdate } from "../../../shared/app-update.ts";
import type { UpdateActions } from "../../settings/AboutSettings.tsx";
import { NOW } from "./index.ts";

const version = "1.4.0";
const itself = { current: "1.3.2", installs: "app" } as const;

/** By the address after "settings/about/". */
const VIEWS: Readonly<Record<string, AppUpdate>> = {
  checking: { ...itself, step: { kind: "checking" } },
  unanswered: { ...itself, step: { kind: "unanswered" } },
  newest: { ...itself, step: { kind: "newest", at: NOW.toISOString() } },
  out: { ...itself, step: { kind: "out", version } },
  "by-hand": { ...itself, installs: "person", step: { kind: "out", version } },
  "download-failed": { ...itself, step: { kind: "out", version, failed: "download" } },
  "install-failed": { ...itself, step: { kind: "out", version, failed: "install" } },
  downloading: { ...itself, step: { kind: "downloading", version, percent: 42 } },
  ready: { ...itself, step: { kind: "ready", version } },
  installing: { ...itself, step: { kind: "installing", version } },
  nobody: { ...itself, installs: "nobody", step: { kind: "idle" } },
};

const IDLE: AppUpdate = { ...itself, step: { kind: "idle" } };

export const updateView = (state: string | undefined): AppUpdate =>
  (state === undefined ? undefined : VIEWS[state]) ?? IDLE;

/** About's buttons in the preview, which change nothing. */
export const MADE_UP_UPDATE: UpdateActions = {
  checkAppUpdate: () => Promise.resolve(),
  downloadAppUpdate: () => Promise.resolve(),
  restartToUpdate: () => Promise.resolve(),
  openAppRelease: () => Promise.resolve(true),
};
