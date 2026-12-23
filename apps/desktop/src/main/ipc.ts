// The one place that registers IPC handlers. Each takes a schema for its input (rule 26). Those on
// the list of phone-calls.ts serve a phone too, through the same schema and function.
import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import type { Schema } from "effect";
import type { Asker } from "./asker.ts";
import { checkedHandler, isAppPage, type Sender } from "./checked-handler.ts";
import { phoneCalls } from "./phone-calls.ts";
import { untilOver, workOf } from "./under-way.ts";

function senderOf(window: BrowserWindow, event: IpcMainInvokeEvent): Sender {
  const frame = event.senderFrame;
  const page = window.isDestroyed() ? undefined : window.webContents;
  return {
    appPageId: page?.id,
    senderId: event.sender.id,
    fromMainFrame: frame !== null && frame === page?.mainFrame,
    frameAddress: frame?.url,
  };
}

export function handle<T, R>(
  window: BrowserWindow,
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  run: (value: T, asker: Asker) => R | Promise<R>,
): void {
  const handler = checkedHandler(input, run);
  const work = workOf(channel);
  ipcMain.handle(channel, (event, raw: unknown) =>
    untilOver(work, handler(isAppPage(senderOf(window, event)), raw)),
  );
  phoneCalls.serve(channel, (raw, phone) => untilOver(work, handler(true, raw, phone)));
}
