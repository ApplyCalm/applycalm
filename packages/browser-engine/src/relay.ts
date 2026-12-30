// Lets Playwright, in the main process, drive the application's primary tab and its child tabs
// through Electron's debugger with no socket (ARCHITECTURE §4.2 and §4.5). Playwright
// speaks to a whole browser, so the relay answers the browser's commands itself and routes each
// target's commands and events to its debugger, as T3 Code's CdpRelay.ts does.
import { Option, Schema } from "effect";
import type { WebContents } from "electron";
import type { ConnectOverCDPTransport } from "playwright-core";
import { answersBoxes } from "./boxes.ts";
import { relayHolds, relayLeaves, relayTakes, toPage } from "./look.ts";
import { sendsInput } from "./presses.ts";
import { paramsToTab } from "./scheme.ts";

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

/** Child tabs opened by the primary tab, announced to Playwright as Target attach/detach events. */
export interface RelayChildren {
  /** Child tabs currently open when the relay starts. */
  readonly current: () => readonly RelayTab[];
  /** Fires when a child tab opens. Returns the way to unsubscribe. */
  readonly onOpened: (listener: (child: RelayTab) => void) => () => void;
  /** Fires when a child tab closes. Returns the way to unsubscribe. */
  readonly onClosed: (listener: (child: RelayTab) => void) => () => void;
}

/** The tab's own debugger, on Electron's protocol version 1.3. */
export function relayTabOf(page: WebContents): RelayTab {
  const debuggee = page.debugger;
  return {
    attach: () => relayTakes(page),
    detach: () => relayLeaves(page),
    isAttached: () => relayHolds(page),
    // The page hears the look the person chose for the tab, and a frame none of its own (§4.5).
    send: (method, params, sessionId) => {
      const sent =
        sessionId === undefined ? toPage(page, method, params) : paramsToTab(method, params);
      const send = () => debuggee.sendCommand(method, sent, sessionId);
      return method.startsWith("Input.")
        ? sendsInput(page, { method, params: sent }, send)
        : send();
    },
    onMessage: (listener) => {
      const heard = (_event: unknown, method: string, params: unknown, sessionId: string) => {
        // Playwright answers every box it hears of with Cancel, and this one has its answer (§4.3).
        if (method === "Page.javascriptDialogOpening" && answersBoxes(page)) return;
        // It answers every picture too, and the phone sets the pace of its own (§8).
        if (PICTURED.has(method)) return;
        listener(method, params, sessionId);
      };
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
const SubSessionEvent = Schema.Struct({ sessionId: Schema.String });
const decodeSubSession = Schema.decodeUnknownOption(SubSessionEvent);

/** What a tab tells of its stream of pictures, which Playwright never asked for. */
const PICTURED = new Set(["Page.screencastFrame", "Page.screencastVisibilityChanged"]);
const PAGE_SESSION = "applycalm-page";
const CONTEXT_ID = "applycalm-context";
// Browser commands Playwright sends that a browser of one context answers by doing nothing. The
// tab's session decides downloads and permissions itself (ARCHITECTURE §4.5).
const ACKNOWLEDGED: ReadonlySet<string> = new Set([
  "Target.setDiscoverTargets",
  "Browser.setDownloadBehavior",
  "Browser.grantPermissions",
  "Browser.resetPermissions",
]);

const sessionOf = (command: Command) =>
  command.sessionId === undefined ? {} : { sessionId: command.sessionId };
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

interface AttachedTarget {
  readonly sessionId: string;
  readonly targetId: string;
  readonly tab: RelayTab;
  readonly stops: (() => void)[];
}

const targetInfoOf = (entry: AttachedTarget) => ({
  targetId: entry.targetId,
  type: "page",
  title: entry.tab.title(),
  url: entry.tab.url(),
  attached: true,
  canAccessOpener: false,
  browserContextId: CONTEXT_ID,
});

const attachedEventOf = (entry: AttachedTarget) => ({
  method: "Target.attachedToTarget",
  params: {
    sessionId: entry.sessionId,
    targetInfo: targetInfoOf(entry),
    waitingForDebugger: false,
  },
});

interface RelayState {
  open: boolean;
  named: boolean;
  nextChild: number;
  readonly primary: RelayTab;
  readonly targets: Map<string, AttachedTarget>;
  readonly byTab: Map<RelayTab, AttachedTarget>;
  /** The child tabs being asked who they are, each with how many more tries it has. */
  readonly attaching: Map<RelayTab, number>;
  readonly cancelled: WeakSet<RelayTab>;
  readonly subSessions: Map<string, AttachedTarget>;
  readonly emit: (message: object) => void;
}

function browserAnswer(state: RelayState, method: string): unknown {
  switch (method) {
    case "Browser.getVersion":
      return {
        protocolVersion: "1.3",
        revision: "",
        userAgent: state.primary.userAgent(),
        ...state.primary.version,
      };
    case "Target.setAutoAttach":
      return {};
    case "Target.getTargetInfo":
      return { targetInfo: { targetId: "browser", type: "browser", title: "", url: "" } };
    case "Target.getTargets":
      return { targetInfos: [...state.targets.values()].map(targetInfoOf) };
    case "Target.getBrowserContexts":
      return { browserContextIds: [] };
    default:
      if (ACKNOWLEDGED.has(method)) return {};
      throw new Error(`The relay does not support ${method}`);
  }
}

/**
 * Sends `command` to `tab`. Playwright lets go of a service worker still paused, as its own
 * browser resumes it elsewhere, and Chromium then leaves it so for good: it is resumed first.
 */
async function sendTo(tab: RelayTab, command: Command, sessionId?: string): Promise<unknown> {
  const params = command.params ?? {};
  const leaves =
    command.method === "Target.detachFromTarget" ? decodeSubSession(params) : Option.none();
  if (Option.isNone(leaves)) return tab.send(command.method, params, sessionId);
  // One that is gone cannot be resumed, and the letting go tells Playwright how that went.
  await Promise.allSettled([
    tab.send("Runtime.runIfWaitingForDebugger", {}, leaves.value.sessionId),
  ]);
  await tab.send(command.method, params, sessionId);
  return {};
}

async function routeCommand(state: RelayState, command: Command): Promise<unknown> {
  if (command.sessionId === undefined) return browserAnswer(state, command.method);
  const direct = state.targets.get(command.sessionId);
  if (direct !== undefined) {
    // The page was never paused for the debugger; a child frame or worker was.
    if (command.method === "Runtime.runIfWaitingForDebugger") return {};
    return sendTo(direct.tab, command);
  }
  if (command.sessionId.startsWith("applycalm-child-"))
    throw new Error(`Unknown session ${command.sessionId}`);
  const owner = state.subSessions.get(command.sessionId) ?? state.targets.get(PAGE_SESSION);
  if (owner === undefined) throw new Error(`Unknown session ${command.sessionId}`);
  return sendTo(owner.tab, command, command.sessionId);
}

async function replyTo(state: RelayState, command: Command): Promise<object> {
  try {
    return {
      id: command.id,
      result: (await routeCommand(state, command)) ?? {},
      ...sessionOf(command),
    };
  } catch (cause) {
    const error = { code: -32000, message: messageOf(cause) };
    return { id: command.id, error, ...sessionOf(command) };
  }
}

function trackSubSession(
  state: RelayState,
  entry: AttachedTarget,
  method: string,
  params: unknown,
) {
  if (method !== "Target.attachedToTarget" && method !== "Target.detachedFromTarget") return;
  const parsed = decodeSubSession(params);
  if (Option.isNone(parsed)) return;
  if (method === "Target.attachedToTarget") state.subSessions.set(parsed.value.sessionId, entry);
  else state.subSessions.delete(parsed.value.sessionId);
}

function detachChild(state: RelayState, child: RelayTab): void {
  if (state.attaching.has(child)) {
    state.cancelled.add(child);
    return;
  }
  const entry = state.byTab.get(child);
  if (entry === undefined) return;
  state.byTab.delete(child);
  state.targets.delete(entry.sessionId);
  for (const [sub, owner] of state.subSessions) {
    if (owner === entry) state.subSessions.delete(sub);
  }
  for (const stop of entry.stops.splice(0)) stop();
  if (child.isAttached()) child.detach();
  if (state.open && state.named) {
    state.emit({
      method: "Target.detachedFromTarget",
      params: { sessionId: entry.sessionId, targetId: entry.targetId },
    });
  }
}

/** Attaches to `child` and tells Playwright of it, or gives nothing when that failed. */
async function announceChild(state: RelayState, child: RelayTab): Promise<true | undefined> {
  let attachedNow = false;
  const leave = () => {
    if (attachedNow && child.isAttached()) child.detach();
  };
  try {
    if (!child.isAttached()) {
      child.attach();
      attachedNow = true;
    }
    const { targetId } = readTarget(
      await child.send("Target.getTargetInfo", {}, undefined),
    ).targetInfo;
    if (!isWanted(state, child)) {
      leave();
      return undefined;
    }
    const sessionId = `applycalm-child-${++state.nextChild}`;
    const entry: AttachedTarget = { sessionId, targetId, tab: child, stops: [] };
    entry.stops.push(
      child.onDetach(() => detachChild(state, child)),
      child.onMessage((method, params, sub) => {
        trackSubSession(state, entry, method, params);
        if (state.named) state.emit({ method, params, sessionId: sub === "" ? sessionId : sub });
      }),
    );
    state.targets.set(sessionId, entry);
    state.byTab.set(child, entry);
    // At once, so a close from here on finds it told of.
    endTries(state, child);
    if (state.named) state.emit(attachedEventOf(entry));
    return true;
  } catch {
    leave();
    return undefined;
  }
}

/** Whether Playwright is still to hear of `child`, which closed or went from the relay otherwise. */
const isWanted = (state: RelayState, child: RelayTab): boolean =>
  state.open && !state.cancelled.has(child);

/** Ends the tries for `child`, once Playwright heard of it or is not to. */
function endTries(state: RelayState, child: RelayTab): void {
  state.attaching.delete(child);
  state.cancelled.delete(child);
}

/** How often a child tab that stays open is asked who it is, as Playwright hears of it once. */
const CHILD_TRIES = 3;

/** Asks `child` again while it is wanted and has tries left. */
async function tryAgain(state: RelayState, child: RelayTab): Promise<void> {
  for (;;) {
    const left = state.attaching.get(child) ?? 0;
    if (left === 0 || !isWanted(state, child)) return endTries(state, child);
    state.attaching.set(child, left - 1);
    // What took the tab's debugger, or its close, has one turn to end.
    await new Promise((turn) => setImmediate(turn));
    if (isWanted(state, child) && (await announceChild(state, child))) return;
  }
}

async function attachChild(state: RelayState, child: RelayTab): Promise<void> {
  if (!state.open || state.byTab.has(child)) return;
  const isUnderWay = state.attaching.has(child);
  state.attaching.set(child, CHILD_TRIES - 1);
  // Re-opening while a prior attach is pending un-cancels that attach.
  state.cancelled.delete(child);
  if (isUnderWay || (await announceChild(state, child))) return;
  // Not waited for, as a relay starts after one try of each tab and this one may never answer.
  void tryAgain(state, child);
}

async function attachAllChildren(
  state: RelayState,
  children: RelayChildren,
  stops: (() => void)[],
): Promise<void> {
  // Subscribe before awaiting existing children so newly opened/closed tabs are never missed
  // and closeWith always unsubscribes even if the primary tab detaches mid-attach.
  stops.push(
    children.onOpened((child) => void attachChild(state, child)),
    children.onClosed((child) => detachChild(state, child)),
  );
  for (const child of children.current()) {
    if (!state.open) return;
    // One that closed while the ones before it were asked is not told of.
    if (children.current().includes(child)) await attachChild(state, child);
  }
}

async function startPrimary(
  state: RelayState,
  tab: RelayTab,
  stops: (() => void)[],
  closeWith: (reason: string) => void,
): Promise<void> {
  const { targetId } = readTarget(await tab.send("Target.getTargetInfo", {}, undefined)).targetInfo;
  const entry: AttachedTarget = { sessionId: PAGE_SESSION, targetId, tab, stops: [] };
  state.targets.set(PAGE_SESSION, entry);
  stops.push(
    tab.onDetach(closeWith),
    tab.onMessage((method, params, sub) => {
      trackSubSession(state, entry, method, params);
      if (state.named) state.emit({ method, params, sessionId: sub === "" ? PAGE_SESSION : sub });
    }),
  );
}

function makeRelayState(tab: RelayTab, emit: (message: object) => void): RelayState {
  return {
    open: true,
    named: false,
    nextChild: 0,
    primary: tab,
    targets: new Map(),
    byTab: new Map(),
    attaching: new Map(),
    cancelled: new WeakSet(),
    subSessions: new Map(),
    emit,
  };
}

/**
 * Attaches to `tab` (and any child tabs reported by `children`) and gives
 * Playwright its transport. A start that fails after the debugger attached detaches it again.
 */
export async function openRelay(
  tab: RelayTab,
  children?: RelayChildren,
): Promise<ConnectOverCDPTransport> {
  tab.attach();
  const stops: (() => void)[] = [];
  const state = makeRelayState(tab, (message) => {
    if (state.open) relay.onmessage?.(message);
  });
  const closeWith = (reason: string): void => {
    if (!state.open) return;
    state.open = false;
    for (const stop of stops.splice(0)) stop();
    for (const child of Array.from(state.byTab.keys())) detachChild(state, child);
    for (const child of Array.from(state.attaching.keys())) {
      state.cancelled.add(child);
      if (child.isAttached()) child.detach();
    }
    state.attaching.clear();
    state.targets.clear();
    state.subSessions.clear();
    if (tab.isAttached()) tab.detach();
    relay.onclose?.(reason);
  };
  const forward = async (message: object): Promise<void> => {
    if (!state.open) return;
    let command: Command;
    try {
      command = readCommand(message);
    } catch (cause) {
      closeWith(`The relay could not read a message from Playwright: ${messageOf(cause)}`);
      return;
    }
    if (
      command.sessionId === undefined &&
      command.method === "Target.setAutoAttach" &&
      !state.named
    ) {
      state.named = true;
      for (const entry of state.targets.values()) state.emit(attachedEventOf(entry));
    }
    state.emit(await replyTo(state, command));
  };
  const relay: ConnectOverCDPTransport = {
    // Electron raises a new frame's attach event while Chromium still pauses that frame, and a
    // resume sent in the same turn is lost, so every command waits one turn (ARCHITECTURE §4.5).
    send: (message) => setImmediate(() => void forward(message)),
    close: () => closeWith("closed by Playwright"),
  };
  try {
    await startPrimary(state, tab, stops, closeWith);
  } catch (cause) {
    closeWith("the relay could not start");
    throw cause;
  }
  if (children !== undefined) await attachAllChildren(state, children, stops);
  return relay;
}
