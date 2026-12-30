// The one place that registers IPC handlers. Each takes a schema for its input (rule 26). Those on
// the list of phone-calls.ts serve a phone too, through the same schema and function.
import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent, type WebContents } from "electron";
import { Option, Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import type { Asker } from "./asker.ts";
import { checkedHandler, isAppPage, type Sender } from "./checked-handler.ts";
import { phoneCalls } from "./phone-calls.ts";
import { pageStep } from "./trace-spans.ts";
import { appTraces } from "./traces.ts";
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

/** Serves a call that a phone alone makes, so the app's page has no channel for it. */
export function handlePhone<T, R>(
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  run: (value: T, asker: Asker) => R | Promise<R>,
): void {
  const handler = checkedHandler(input, run);
  const work = workOf(channel);
  const step = pageStep(channel);
  phoneCalls.serve(channel, (raw, phone) =>
    untilOver(
      work,
      appTraces.timed(step, "phone", () => handler(true, raw, phone)),
    ),
  );
}

export function handle<T, R>(
  window: BrowserWindow,
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  run: (value: T, asker: Asker) => R | Promise<R>,
): void {
  const handler = checkedHandler(input, run);
  const work = workOf(channel);
  const step = pageStep(channel);
  ipcMain.handle(channel, (event, raw: unknown) =>
    untilOver(
      work,
      appTraces.timed(step, "app", () => handler(isAppPage(senderOf(window, event)), raw)),
    ),
  );
  phoneCalls.serve(
    channel,
    (raw, phone) =>
      untilOver(
        work,
        appTraces.timed(step, "phone", () => handler(true, raw, phone)),
      ),
    channel === CHANNELS.handBack ? "afterAnswer" : "now",
  );
}

/**
 * Hears what the app's reader in the frames of a site's page tells on `channel`, with the page and
 * the frame that told, by its id and address as Electron gives them. It is told, and answers nothing. What does not parse tells nothing.
 */
export function hearPages<T>(
  channel: string,
  input: Schema.ConstraintDecoder<T>,
  told: (page: WebContents, from: { frame: number; address: string }, value: T) => void,
): void {
  const read = Schema.decodeUnknownOption(input);
  ipcMain.on(channel, ({ sender, senderFrame }, raw: unknown) => {
    const value = read(raw);
    // A frame that left as it told of a press has no name any more.
    if (senderFrame !== null && Option.isSome(value))
      told(sender, { frame: senderFrame.frameTreeNodeId, address: senderFrame.url }, value.value);
  });
}
