// The debugger's sessions of the frames of a tab's page that run in processes of their own, as those
// from other sites do. Followed from the tab's start, since Chromium tells of each one once.
import { Option, Schema } from "effect";
import type { WebContents } from "electron";

const followed = new WeakMap<WebContents, ReadonlyMap<string, string>>();

const readAttached = Schema.decodeUnknownOption(
  Schema.Struct({
    sessionId: Schema.String,
    targetInfo: Schema.Struct({ type: Schema.Literal("iframe"), targetId: Schema.String }),
  }),
);
const readDetached = Schema.decodeUnknownOption(Schema.Struct({ sessionId: Schema.String }));

/**
 * Follows the sessions of the page's frames, whoever holds the debugger that asked for them. Gives
 * the session of each, by the frame's id, as they are from then on.
 */
export function followSessions(page: WebContents): ReadonlyMap<string, string> {
  const { debugger: debuggee } = page;
  const sessions = new Map<string, string>();
  debuggee.on("detach", () => sessions.clear());
  debuggee.on("message", (_event, method, params) => {
    if (method === "Target.attachedToTarget") {
      const attached = Option.getOrUndefined(readAttached(params));
      // The id of a frame's target is the frame's own.
      if (attached !== undefined) sessions.set(attached.targetInfo.targetId, attached.sessionId);
    }
    if (method !== "Target.detachedFromTarget") return;
    const gone = Option.getOrUndefined(readDetached(params))?.sessionId;
    for (const [frame, session] of sessions) if (session === gone) sessions.delete(frame);
  });
  followed.set(page, sessions);
  return sessions;
}

/** The session of each frame of `page` in a process of its own. */
export function sessionsOf(page: WebContents): ReadonlyMap<string, string> {
  const sessions = followed.get(page);
  if (sessions === undefined) throw new Error("The page is no tab of the browser");
  return sessions;
}
