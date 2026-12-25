// IPC handlers for Settings' Outside agents and the card of a job one suggests (rule 26;
// docs/ARCHITECTURE.md §3.7).
import { app, type BrowserWindow } from "electron";
import { Schema } from "effect";
import { AnswerOutsideSchema, OUTSIDE_CHANNELS } from "../shared/outside-agents.ts";
import { handle } from "./ipc.ts";
import { OutsideAgents, type OutsideOptions } from "./outside-agents.ts";
import type { Telling } from "./telling.ts";

interface ServedOptions extends Pick<OutsideOptions, "workspace" | "settings" | "failed"> {
  readonly tell: Pick<Telling, "changed" | "outsideJob">;
}

/** Listens for agents outside the app when the person had that on. */
export function serveOutside(
  window: BrowserWindow,
  { tell, ...options }: ServedOptions,
): Pick<OutsideAgents, "quit"> {
  const agents = new OutsideAgents({
    ...options,
    data: app.getPath("userData"),
    added: tell.changed,
    waits: tell.outsideJob,
    changed: () => {
      if (!window.isDestroyed()) window.webContents.send(OUTSIDE_CHANNELS.changed);
    },
  });
  handle(window, OUTSIDE_CHANNELS.get, Schema.Undefined, async () => agents.view());
  handle(window, OUTSIDE_CHANNELS.turn, Schema.Boolean, (on) => agents.turn(on));
  handle(window, OUTSIDE_CHANNELS.otherPort, Schema.Undefined, () => agents.otherPort());
  handle(window, OUTSIDE_CHANNELS.revoke, Schema.Undefined, () => agents.revoke());
  handle(window, OUTSIDE_CHANNELS.job, Schema.Undefined, async () => agents.job ?? null);
  handle(window, OUTSIDE_CHANNELS.answer, AnswerOutsideSchema, (given) => agents.answer(given));
  void agents.start().catch(options.failed);
  return { quit: () => agents.quit() };
}
