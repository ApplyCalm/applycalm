// IPC handlers for the other computer whose applications this one opens (rule 26;
// docs/ARCHITECTURE.md §8).
import { hostname } from "node:os";
import { app, type BrowserWindow, powerMonitor } from "electron";
import { Schema } from "effect";
import { AskComputerSchema, COMPUTER_CHANNELS, PairTextSchema } from "../shared/other-computer.ts";
import { computerName } from "./computer-name.ts";
import { handle } from "./ipc.ts";
import { LOOKS, OtherComputerLink } from "./other-computer.ts";

/** Says to `link` whether the person looks at `window`, for as long as the app runs. */
function followLooks(window: BrowserWindow, link: OtherComputerLink): () => void {
  const look = () =>
    link.looks(
      !window.isDestroyed() &&
        window.isFocused() &&
        powerMonitor.getSystemIdleState(LOOKS.idleS) === "active",
    );
  window.on("focus", look);
  window.on("blur", look);
  const timer = setInterval(look, LOOKS.everyMs);
  look();
  return () => clearInterval(timer);
}

/** Calls the other computer where this one is connected to one. */
export function serveOtherComputer(
  window: BrowserWindow,
  { failed }: { readonly failed: (error: unknown) => void },
): { readonly quit: () => Promise<void> } {
  const send = (channel: string, said?: unknown) => {
    if (!window.isDestroyed()) window.webContents.send(channel, said);
  };
  const link = new OtherComputerLink({
    data: app.getPath("userData"),
    name: computerName(hostname()).name ?? app.getName(),
    changed: () => send(COMPUTER_CHANNELS.changed),
    heard: (said) => {
      if (said.type === "jobChanged") send(COMPUTER_CHANNELS.jobChanged, said);
    },
  });
  handle(window, COMPUTER_CHANNELS.get, Schema.Undefined, async () => link.view());
  handle(window, COMPUTER_CHANNELS.pair, PairTextSchema, (text) => link.pair(text));
  handle(window, COMPUTER_CHANNELS.stopPairing, Schema.Undefined, async () => link.stopPairing());
  handle(window, COMPUTER_CHANNELS.callAgain, Schema.Undefined, () => link.callAgain());
  handle(window, COMPUTER_CHANNELS.forget, Schema.Undefined, () => link.forget());
  handle(window, COMPUTER_CHANNELS.ask, AskComputerSchema, ({ name, input }) =>
    link.ask(name, input),
  );
  handle(window, COMPUTER_CHANNELS.outdated, Schema.Undefined, async () => link.outdated());
  const wake = () => void link.callAgain().catch(failed);
  powerMonitor.on("suspend", link.sleeps);
  powerMonitor.on("resume", wake);
  // The person may have updated the other computer meanwhile, which ends no wait by itself.
  window.on("focus", wake);
  const stopLooking = followLooks(window, link);
  void link.start().catch(failed);
  return {
    quit: async () => {
      stopLooking();
      powerMonitor.off("suspend", link.sleeps);
      powerMonitor.off("resume", wake);
      window.off("focus", wake);
      link.quit();
    },
  };
}
