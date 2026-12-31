// Serves the counts of use (use-counts.ts) with the clock, the workspace and the network of this
// app. A build that has no address of ApplyCalm's own server keeps and sends none.
import { useBetween } from "@applycalm/core/day-of-use";
import { app, type BrowserWindow } from "electron";
import { Schema } from "effect";
import { choicesOf } from "../shared/choices.ts";
import type { Settings } from "../shared/settings.ts";
import { USE_TODAY } from "../shared/use-counts.ts";
import { handle } from "./ipc.ts";
import { ownServer } from "./own-server.ts";
import { senderOfDays } from "./server-counts.ts";
import { UseCounts } from "./use-counts.ts";
import type { Workspace } from "./workspace.ts";

/** A computer that sleeps at midnight sends its day within the hour after it woke. */
const LOOK_AGAIN_MS = 60 * 60_000;

/** Serves them, and gives what follows the person's choice from `settings` on. */
export function serveUseCounts(
  window: BrowserWindow,
  { workspace, settings }: { readonly workspace: Workspace; readonly settings: () => Settings },
): (settings: Settings) => Promise<void> {
  const server = ownServer();
  if (server === undefined) {
    handle(window, USE_TODAY, Schema.Undefined, () => null);
    return () => Promise.resolve();
  }
  const counts = new UseCounts({
    data: app.getPath("userData"),
    use: (from, to) => workspace(useBetween(from, to)),
    send: senderOfDays(server),
    version: server.version,
    language: () => settings().language,
    system: process.platform,
    now: () => new Date(),
  });
  handle(window, USE_TODAY, Schema.Undefined, () => counts.today());
  setInterval(() => void counts.look(), LOOK_AGAIN_MS);
  let chosen: boolean | undefined;
  return async (now) => {
    const { countsUse } = choicesOf(now);
    if (countsUse === chosen) return;
    const asStarted = chosen === undefined && countsUse;
    chosen = countsUse;
    if (asStarted) counts.goesOn();
    else await counts.turned(countsUse);
    await counts.look();
  };
}
