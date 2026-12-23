// The IPC handlers of the line of applications that wait (T3_FEATURES §2). job-line.ts holds what
// they do, so another way in, as a phone's, calls the same.
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { ApplicationIdSchema } from "../shared/job.ts";
import { LINE_CHANNELS, LineMoveSchema } from "../shared/waiting-line.ts";
import { handle } from "./ipc.ts";
import type { LineCalls } from "./job-line.ts";

/** Serves `line`, as `reported` gives it, since the page awaits none of its presses. */
export function serveLine(window: BrowserWindow, line: LineCalls): void {
  handle(window, LINE_CHANNELS.get, Schema.Undefined, line.view);
  handle(window, LINE_CHANNELS.move, LineMoveSchema, ({ application, before }) =>
    line.move(Number(application), before === null ? null : Number(before)),
  );
  handle(window, LINE_CHANNELS.leave, ApplicationIdSchema, (id) => line.remove(Number(id)));
  handle(window, LINE_CHANNELS.start, ApplicationIdSchema, (id) => line.startNow(Number(id)));
  handle(window, LINE_CHANNELS.goOn, Schema.Undefined, line.goOn);
}
