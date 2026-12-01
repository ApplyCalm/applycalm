// The one place that registers IPC handlers. Each takes a schema for its input (rule 26).
import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import type { Schema } from "effect";
import { checkedHandler } from "./checked-handler.ts";

function isAppPage(window: BrowserWindow, event: IpcMainInvokeEvent): boolean {
  const page = window.webContents;
  return event.sender.id === page.id && event.senderFrame === page.mainFrame;
}

export function handle<T, R>(
  window: BrowserWindow,
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  run: (value: T) => R | Promise<R>,
): void {
  const handler = checkedHandler(input, run);
  ipcMain.handle(channel, (event, raw: unknown) => handler(isAppPage(window, event), raw));
}
