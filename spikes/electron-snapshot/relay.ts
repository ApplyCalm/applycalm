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

export async function makeRelay(contents: WebContents): Promise<Relay> {
  const debuggee = contents.debugger;
  debuggee.attach("1.3");
  const self = await debuggee.sendCommand("Target.getTargetInfo");
  const targetId: string = self.targetInfo.targetId;
  const stats: RelayStats = {
    browserCommands: {},
    refused: [],
    pageCommands: 0,
    childCommands: 0,
    events: 0,
    childSessions: 0,
  };
  let announced = false;

  const emit = (message: object) => relay.onmessage?.(message);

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
    // A cross-site frame paused on start never resumed through Electron's debugger,
    // so its load event never came. Child frames start without waiting instead.
    if (m.method === "Target.setAutoAttach") {
      const params = { ...m.params, waitForDebuggerOnStart: false };
      return debuggee.sendCommand(m.method, params, child);
    }
    return debuggee.sendCommand(m.method ?? "", m.params ?? {}, child);
  };

  const onEvent = (_event: unknown, method: string, params: any, sessionId: string) => {
    if (!announced) return;
    stats.events += 1;
    if (method === "Target.attachedToTarget") stats.childSessions += 1;
    // Electron reports the tab's own events with an empty session id.
    emit({ method, params, sessionId: sessionId === "" ? PAGE_SESSION : sessionId });
  };
  const onDetach = (_event: unknown, reason: string) => relay.onclose?.(reason);
  debuggee.on("message", onEvent);
  debuggee.on("detach", onDetach);

  const forward = async (m: Message) => {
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
    if (isBrowser && m.method === "Target.setAutoAttach" && !announced) {
      announced = true;
      emit({
        method: "Target.attachedToTarget",
        params: { sessionId: PAGE_SESSION, targetInfo: pageInfo(), waitingForDebugger: false },
      });
    }
  };

  const relay: Relay = {
    stats,
    send(message: object) {
      void forward(message);
    },
    close() {
      debuggee.off("message", onEvent);
      debuggee.off("detach", onDetach);
      if (debuggee.isAttached()) debuggee.detach();
      relay.onclose?.("closed by Playwright");
    },
  };
  return relay;
}
