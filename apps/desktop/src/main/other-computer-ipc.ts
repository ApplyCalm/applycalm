// IPC handlers for the other computer whose applications this one opens (rule 26;
// docs/ARCHITECTURE.md §8).
import { hostname } from "node:os";
import { app, type BrowserWindow, powerMonitor } from "electron";
import { Schema } from "effect";
import {
  AskComputerSchema,
  COMPUTER_CHANNELS,
  isOfTabs,
  PairTextSchema,
  TellComputerSchema,
} from "../shared/other-computer.ts";
import { computerName } from "./computer-name.ts";
import { handle } from "./ipc.ts";
import { LOOKS, OtherComputerLink } from "./other-computer.ts";
import { ownServer } from "./own-server.ts";
import { hostOf } from "./test-run.ts";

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

type Send = (channel: string, said?: unknown) => void;

/** What the page asks and tells. */
function servePage(window: BrowserWindow, link: OtherComputerLink, send: Send): void {
  handle(window, COMPUTER_CHANNELS.get, Schema.Undefined, async () => {
    // A page that starts now missed what was said of the tabs before it.
    const tabs = link.tabs();
    if (tabs !== undefined) send(COMPUTER_CHANNELS.tabs, tabs);
    return link.view();
  });
  handle(window, COMPUTER_CHANNELS.pair, PairTextSchema, (text) => link.pair(text));
  handle(window, COMPUTER_CHANNELS.stopPairing, Schema.Undefined, async () => link.stopPairing());
  handle(window, COMPUTER_CHANNELS.callAgain, Schema.Undefined, () => link.callAgain());
  handle(window, COMPUTER_CHANNELS.forget, Schema.Undefined, () => link.forget());
  handle(window, COMPUTER_CHANNELS.ask, AskComputerSchema, ({ name, input }) =>
    link.ask(name, input),
  );
  handle(window, COMPUTER_CHANNELS.tell, TellComputerSchema, (message) => link.tell(message));
  handle(window, COMPUTER_CHANNELS.outdated, Schema.Undefined, async () => link.outdated());
  // A page that loads again or is gone says nothing any more, and must not keep the tab there.
  const leaves = () => link.tell({ type: "unwatch" });
  window.webContents.on("did-navigate", leaves);
  window.webContents.on("render-process-gone", leaves);
  window.on("closed", leaves);
}

/** Calls the other computer where this one is connected to one. */
export function serveOtherComputer(
  window: BrowserWindow,
  { failed }: { readonly failed: (error: unknown) => void },
): { readonly quit: () => Promise<void> } {
  const send: Send = (channel, said) => {
    if (!window.isDestroyed()) window.webContents.send(channel, said);
  };
  const host = hostOf(process.env, APPLYCALM_TEST_BUILD, hostname());
  const link = new OtherComputerLink({
    data: app.getPath("userData"),
    name: computerName(host).name ?? app.getName(),
    server: ownServer(),
    changed: () => send(COMPUTER_CHANNELS.changed),
    heard: (said) => {
      if (said.type === "jobChanged") send(COMPUTER_CHANNELS.jobChanged, said);
      else if (isOfTabs(said)) send(COMPUTER_CHANNELS.tabs, { opened: link.opened(), said });
    },
  });
  servePage(window, link, send);
  const wake = () => void link.callAgain().catch(failed);
  powerMonitor.on("suspend", link.sleeps);
  powerMonitor.on("resume", wake);
  window.on("focus", link.atWindow);
  const stopLooking = followLooks(window, link);
  void link.start().catch(failed);
  return {
    quit: async () => {
      stopLooking();
      powerMonitor.off("suspend", link.sleeps);
      powerMonitor.off("resume", wake);
      window.off("focus", link.atWindow);
      await link.quit();
    },
  };
}
