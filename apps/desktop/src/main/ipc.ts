// The one place that registers IPC handlers. Each takes a schema for its input (rule 26).
import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import type { Schema } from "effect";
import { checkedHandler, isAppPage, type Sender } from "./checked-handler.ts";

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
  run: (value: T) => R | Promise<R>,
): void {
  const handler = checkedHandler(input, run);
  ipcMain.handle(channel, (event, raw: unknown) =>
    handler(isAppPage(senderOf(window, event)), raw),
  );
}
