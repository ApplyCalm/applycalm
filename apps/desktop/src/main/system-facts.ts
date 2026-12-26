// The app's own versions and the system it runs on, for the diagnostics and a problem report.
import { app } from "electron";
import type { SystemFacts } from "./settings-info.ts";

export const systemFacts = (): SystemFacts => ({
  appVersion: app.getVersion(),
  electronVersion: process.versions.electron ?? "unknown",
  nodeVersion: process.versions.node,
  platform: process.platform,
  arch: process.arch,
});
