// Lets Playwright, running in Electron's main process, drive one embedded tab.
// Playwright speaks to a whole browser. Electron gives one debugger per tab.
// The relay answers the browser-level commands itself and passes the tab's
// commands to `webContents.debugger`. No port is opened: Playwright takes this
// object as its transport. T3 Code's CdpRelay.ts showed which commands matter.
import type { WebContents } from "electron";
import type { ConnectOverCDPTransport } from "playwright-core";

type Message = { id?: number; method?: string; params?: any; sessionId?: string };

const PAGE_SESSION = "applycalm-page";
const CONTEXT_ID = "applycalm-context";
const ACKNOWLEDGED = new Set([
  "Target.setDiscoverTargets",
  "Browser.setDownloadBehavior",
  "Browser.grantPermissions",
  "Browser.resetPermissions",
]);

export type RelayStats = {
  browserCommands: Record<string, number>;
  refused: string[];
  pageCommands: number;
  childCommands: number;
  events: number;
  childSessions: number;
};

export type Relay = ConnectOverCDPTransport & { stats: RelayStats };

const route = (m: Message) => (m.sessionId === undefined ? {} : { sessionId: m.sessionId });

type Tab = Pick<WebContents, "getTitle" | "getURL" | "getUserAgent"> & {
  readonly debugger: Pick<
    WebContents["debugger"],
    "attach" | "detach" | "isAttached" | "sendCommand" | "on" | "off"
  >;
};

export async function makeRelay(contents: Tab): Promise<Relay> {
  const debuggee = contents.debugger;
  let targetId: string;
  let closed: string | undefined;
  const stats: RelayStats = {
    browserCommands: {},
    refused: [],
    pageCommands: 0,
    childCommands: 0,
    events: 0,
    childSessions: 0,
  };
  let announced = false;

  const emit = (message: object) => {
    if (closed === undefined) relay.onmessage?.(message);
  };

  const pageInfo = () => ({
    targetId,
    type: "page",
    title: contents.getTitle(),
    url: contents.getURL(),
    attached: true,
    canAccessOpener: false,
    browserContextId: CONTEXT_ID,
  });

  const browserCommand = async (m: Message): Promise<unknown> => {
    const method = m.method ?? "";
    stats.browserCommands[method] = (stats.browserCommands[method] ?? 0) + 1;
    switch (method) {
      case "Browser.getVersion":
        return {
          protocolVersion: "1.3",
          product: `Chrome/${process.versions.chrome}`,
          revision: "",
          userAgent: contents.getUserAgent(),
          jsVersion: process.versions.v8,
        };
      case "Target.setAutoAttach":
        return {};
      case "Target.getTargetInfo":
        return {
          targetInfo: {
            targetId: "browser",
            type: "browser",
            title: "",
            url: "",
            attached: true,
            canAccessOpener: false,
          },
        };
      case "Target.getTargets":
        return { targetInfos: [pageInfo()] };
      case "Target.getBrowserContexts":
        return { browserContextIds: [] };
      default:
        if (ACKNOWLEDGED.has(method)) return {};
        stats.refused.push(method);
        throw new Error(`The relay does not support ${method}`);
    }
  };

  const pageCommand = (m: Message): Promise<unknown> => {
    const child = m.sessionId === PAGE_SESSION ? undefined : m.sessionId;
    if (child === undefined) stats.pageCommands += 1;
    else stats.childCommands += 1;
    // The tab was never paused for the debugger, so there is nothing to resume.
    if (child === undefined && m.method === "Runtime.runIfWaitingForDebugger") {
      return Promise.resolve({});
    }
    return debuggee.sendCommand(m.method ?? "", m.params ?? {}, child);
  };

  const onEvent = (_event: unknown, method: string, params: any, sessionId: string) => {
    if (!announced || closed !== undefined) return;
    stats.events += 1;
    if (method === "Target.attachedToTarget") stats.childSessions += 1;
    // Electron reports the tab's own events with an empty session id.
    emit({ method, params, sessionId: sessionId === "" ? PAGE_SESSION : sessionId });
  };
  const disconnected = Promise.withResolvers<void>();
  const onDetach = (_event: unknown, reason: string) => {
    disconnected.resolve();
    close("tab", reason || "The debugger detached");
  };

  let notified = false;
  function notifyClose() {
    if (closed === undefined || notified || relay.onclose === undefined) return;
    notified = true;
    relay.onclose(closed);
  }

  function close(source: "relay" | "tab", reason: string) {
    if (closed !== undefined) return notifyClose();
    closed = reason;
    debuggee.off("message", onEvent);
    debuggee.off("detach", onDetach);
    try {
      // An external detach can leave the debugger in another caller's hands.
      if (source === "relay" && debuggee.isAttached()) debuggee.detach();
    } finally {
      notifyClose();
    }
  }

  const forward = async (m: Message) => {
    // Playwright can install onclose after a disconnect. It records the pending
    // request only once send returns, so deliver the notice on this deferred turn.
    if (closed !== undefined) return notifyClose();
    const isBrowser = m.sessionId === undefined;
    try {
      const value = await (isBrowser ? browserCommand(m) : pageCommand(m));
      emit({ id: m.id, result: value ?? {}, ...route(m) });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      emit({ id: m.id, error: { code: -32000, message }, ...route(m) });
      return;
    }
    // Playwright learns about the tab from this event, as a browser would send it.
    if (closed === undefined && isBrowser && m.method === "Target.setAutoAttach" && !announced) {
      announced = true;
      emit({
        method: "Target.attachedToTarget",
        params: { sessionId: PAGE_SESSION, targetInfo: pageInfo(), waitingForDebugger: false },
      });
    }
  };

  const relay: Relay = {
    stats,
    // Electron raises a new frame's attach event while Chromium is still pausing
    // that frame. A resume sent in the same turn arrives too early and is lost, and
    // the frame never loads (pause-probe.ts). So every command waits one turn.
    send(message: object) {
      setImmediate(() => void forward(message));
    },
    close: () => close("relay", "closed by Playwright"),
  };

  debuggee.attach("1.3");
  try {
    debuggee.on("detach", onDetach);
    // A closed tab may never answer the lookup.
    const info = await Promise.race([
      debuggee.sendCommand("Target.getTargetInfo"),
      disconnected.promise,
    ]);
    if (closed !== undefined) throw new Error(closed);
    const id: unknown = info?.targetInfo?.targetId;
    if (typeof id !== "string" || id === "") throw new Error("The tab gave no target ID");
    targetId = id;
    debuggee.on("message", onEvent);
    return relay;
  } catch (cause) {
    try {
      close("relay", "relay setup failed");
    } catch (cleanup) {
      const errors = [cause, cleanup];
      throw new AggregateError(errors, errors.map(String).join("\n"), { cause: cleanup });
    }
    throw cause;
  }
}
