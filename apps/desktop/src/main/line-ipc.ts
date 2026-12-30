// The IPC handlers of the line of applications that wait (T3_FEATURES §2). job-line.ts holds what
// they do. A phone moves the line, starts an entry and goes on through these too (phone-calls.ts).
import type { BrowserWindow } from "electron";
import { Schema } from "effect";
import { ApplicationIdSchema } from "../shared/job.ts";
import { LINE_CHANNELS, LineMoveSchema } from "../shared/waiting-line.ts";
import { handle } from "./ipc.ts";
import { type LineCalls, startTold } from "./line-calls.ts";

/** Serves `line`, as `reported` gives it, since the page awaits none of its presses. */
export function serveLine(window: BrowserWindow, line: LineCalls): void {
  handle(window, LINE_CHANNELS.get, Schema.Undefined, line.view);
  handle(window, LINE_CHANNELS.move, LineMoveSchema, ({ application, before }, asker) =>
    line.move(Number(application), before === null ? null : Number(before), asker),
  );
  handle(window, LINE_CHANNELS.leave, ApplicationIdSchema, (id) => line.remove(Number(id)));
  handle(window, LINE_CHANNELS.start, ApplicationIdSchema, async (id, asker) => {
    return startTold(await line.startNow(Number(id), asker), asker);
  });
  handle(window, LINE_CHANNELS.goOn, Schema.Undefined, (_, asker) => line.goOn(asker));
}
