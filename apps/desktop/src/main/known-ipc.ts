// Gives the page what the last checks said of the providers, and each answer as it comes.
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { KNOWN_CHANNELS } from "../shared/known-providers.ts";
import { handle } from "./ipc.ts";
import type { KnownStore } from "./known-providers.ts";

export function serveKnownProviders(window: BrowserWindow, known: KnownStore): void {
  handle(window, KNOWN_CHANNELS.get, Schema.Undefined, known.now);
  const stop = known.hear((now) => {
    if (!window.isDestroyed()) window.webContents.send(KNOWN_CHANNELS.changed, now);
  });
  window.once("closed", stop);
}
