// Lets Playwright, in the main process, drive one tab through Electron's debugger for that tab,
// with no socket (ARCHITECTURE §4.2 and §4.5). Playwright speaks to a whole browser, so the relay
// answers the browser's commands itself and passes the tab's to the debugger, as T3 Code's
// CdpRelay.ts does.
import { Schema } from "effect";
import type { WebContents } from "electron";
import type { ConnectOverCDPTransport } from "playwright-core";

/** What the relay needs of a tab: its debugger, and the facts a browser gives of its page. */
export interface RelayTab {
  readonly attach: () => void;
  readonly detach: () => void;
  readonly isAttached: () => boolean;
  /** Sends a command to the page, or to the child frame or worker of `sessionId`. */
  readonly send: (
    method: string,
    params: unknown,
    sessionId: string | undefined,
  ) => Promise<unknown>;
  /** Hears the tab's events, with an empty session for the page's own. Returns the way to stop. */
  readonly onMessage: (
    listener: (method: string, params: unknown, sessionId: string) => void,
  ) => () => void;
  readonly onDetach: (listener: (reason: string) => void) => () => void;
  readonly url: () => string;
  readonly title: () => string;
  readonly userAgent: () => string;
  readonly version: { readonly product: string; readonly jsVersion: string };
}

/** The tab's own debugger, on Electron's protocol version 1.3. */
export function relayTabOf(page: WebContents): RelayTab {
  const debuggee = page.debugger;
  return {
    attach: () => debuggee.attach("1.3"),
    detach: () => debuggee.detach(),
    isAttached: () => debuggee.isAttached(),
    send: (method, params, sessionId) => debuggee.sendCommand(method, params ?? {}, sessionId),
    onMessage: (listener) => {
      const heard = (_event: unknown, method: string, params: unknown, sessionId: string) =>
        listener(method, params, sessionId);
      debuggee.on("message", heard);
      return () => debuggee.off("message", heard);
    },
    onDetach: (listener) => {
      const heard = (_event: unknown, reason: string) => listener(reason);
      debuggee.on("detach", heard);
      return () => debuggee.off("detach", heard);
    },
    url: () => page.getURL(),
    title: () => page.getTitle(),
    userAgent: () => page.getUserAgent(),
    version: { product: `Chrome/${process.versions.chrome}`, jsVersion: process.versions.v8 },
  };
}

const Command = Schema.Struct({
  id: Schema.Number,
  method: Schema.String,
  params: Schema.optionalKey(Schema.Unknown),
  sessionId: Schema.optionalKey(Schema.String),
});
type Command = typeof Command.Type;
const readCommand = Schema.decodeUnknownSync(Command);
const readTarget = Schema.decodeUnknownSync(
  Schema.Struct({ targetInfo: Schema.Struct({ targetId: Schema.String }) }),
);

const PAGE_SESSION = "applycalm-page";
const CONTEXT_ID = "applycalm-context";
// Browser commands Playwright sends that a browser of one tab answers by doing nothing. The tab's
// session decides downloads and permissions itself (ARCHITECTURE §4.5).
const ACKNOWLEDGED: ReadonlySet<string> = new Set([
  "Target.setDiscoverTargets",
  "Browser.setDownloadBehavior",
  "Browser.grantPermissions",
  "Browser.resetPermissions",
]);

const sessionOf = (command: Command) =>
  command.sessionId === undefined ? {} : { sessionId: command.sessionId };
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** How the tab answers Playwright's commands, for a tab whose target is `targetId`. */
function answersOf(tab: RelayTab, targetId: string) {
  const pageInfo = () => ({
    targetId,
    type: "page",
    title: tab.title(),
    url: tab.url(),
    attached: true,
    canAccessOpener: false,
    browserContextId: CONTEXT_ID,
  });
  const browser = (method: string): unknown => {
    switch (method) {
      case "Browser.getVersion":
        return { protocolVersion: "1.3", revision: "", userAgent: tab.userAgent(), ...tab.version };
      case "Target.setAutoAttach":
        return {};
      case "Target.getTargetInfo":
        return { targetInfo: { targetId: "browser", type: "browser", title: "", url: "" } };
      case "Target.getTargets":
        return { targetInfos: [pageInfo()] };
      case "Target.getBrowserContexts":
        return { browserContextIds: [] };
      default:
        if (ACKNOWLEDGED.has(method)) return {};
        throw new Error(`The relay does not support ${method}`);
    }
  };
  const answer = async (command: Command): Promise<unknown> => {
    if (command.sessionId === undefined) return browser(command.method);
    const child = command.sessionId === PAGE_SESSION ? undefined : command.sessionId;
    // The page was never paused for the debugger. A child frame or worker was, and Playwright
    // ends that pause once it has set the child up.
    if (child === undefined && command.method === "Runtime.runIfWaitingForDebugger") return {};
    return tab.send(command.method, command.params ?? {}, child);
  };
  /** Playwright learns of the tab from this event, which comes before the attach's answer. */
  const named = () => ({
    method: "Target.attachedToTarget",
    params: { sessionId: PAGE_SESSION, targetInfo: pageInfo(), waitingForDebugger: false },
  });
  return { answer, named };
}

/** The reply to `command`: its result, or an error with the tab's own message. */
async function replyTo(answers: ReturnType<typeof answersOf>, command: Command): Promise<object> {
  try {
    return { id: command.id, result: (await answers.answer(command)) ?? {}, ...sessionOf(command) };
  } catch (cause) {
    const error = { code: -32000, message: messageOf(cause) };
    return { id: command.id, error, ...sessionOf(command) };
  }
}

/**
 * Attaches to `tab` and gives Playwright its transport. A start that fails after the debugger
 * attached detaches it again. The relay has one closed state, which Playwright's close, a
 * debugger detached from elsewhere, or a message it cannot read each lead to.
 */
export async function openRelay(tab: RelayTab): Promise<ConnectOverCDPTransport> {
  tab.attach();
  let open = true;
  let named = false;
  const stops: (() => void)[] = [];
  const closeWith = (reason: string): void => {
    if (!open) return;
    open = false;
    for (const stop of stops.splice(0)) stop();
    if (tab.isAttached()) tab.detach();
    relay.onclose?.(reason);
  };
  const emit = (message: object) => {
    if (open) relay.onmessage?.(message);
  };
  const forward = async (message: object): Promise<void> => {
    if (!open) return;
    let command: Command;
    try {
      command = readCommand(message);
    } catch (cause) {
      closeWith(`The relay could not read a message from Playwright: ${messageOf(cause)}`);
      return;
    }
    if (command.sessionId === undefined && command.method === "Target.setAutoAttach" && !named) {
      named = true;
      emit(answers.named());
    }
    emit(await replyTo(answers, command));
  };
  const relay: ConnectOverCDPTransport = {
    // Electron raises a new frame's attach event while Chromium still pauses that frame, and a
    // resume sent in the same turn is lost, so every command waits one turn (ARCHITECTURE §4.5).
    send: (message) => setImmediate(() => void forward(message)),
    close: () => closeWith("closed by Playwright"),
  };
  stops.push(
    tab.onDetach(closeWith),
    tab.onMessage((method, params, sessionId) => {
      if (named) emit({ method, params, sessionId: sessionId === "" ? PAGE_SESSION : sessionId });
    }),
  );
  let answers: ReturnType<typeof answersOf>;
  try {
    answers = answersOf(
      tab,
      readTarget(await tab.send("Target.getTargetInfo", {}, undefined)).targetInfo.targetId,
    );
  } catch (cause) {
    closeWith("the relay could not start");
    throw cause;
  }
  return relay;
}
