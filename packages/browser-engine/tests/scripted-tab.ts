// The scripted tab debugger of the relay's tests, which the owner allowed for the relay's own tests only
// on 2026-12-02 (AGENTS.md, rule 19).
import { openRelay, type RelayChildren, type RelayTab } from "../src/relay.ts";

interface Sent {
  readonly method: string;
  readonly params: unknown;
  readonly sessionId: string | undefined;
}

/** A tab debugger that answers from `answers` and records what it was sent. */
export function scriptedTab(answers: Readonly<Record<string, () => Promise<unknown>>> = {}) {
  const sent: Sent[] = [];
  const messageListeners = new Set<(method: string, params: unknown, sessionId: string) => void>();
  const detachListeners = new Set<(reason: string) => void>();
  let attached = false;
  let detaches = 0;
  const tab: RelayTab = {
    attach: () => {
      attached = true;
    },
    detach: () => {
      attached = false;
      detaches += 1;
    },
    isAttached: () => attached,
    send: (method, params, sessionId) => {
      sent.push({ method, params, sessionId });
      if (answers[method] !== undefined) return answers[method]();
      if (method === "Target.getTargetInfo")
        return Promise.resolve({ targetInfo: { targetId: "TAB-1" } });
      return Promise.resolve({ answered: method });
    },
    onMessage: (listener) => {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onDetach: (listener) => {
      detachListeners.add(listener);
      return () => detachListeners.delete(listener);
    },
    url: () => "http://127.0.0.1:4173/greenhouse",
    title: () => "Job Application",
    userAgent: () => "Electron",
    version: { product: "Chrome/140.0.0.0", jsVersion: "14.0.1" },
  };
  return {
    tab,
    sent,
    detaches: () => detaches,
    listeners: () => messageListeners.size + detachListeners.size,
    event: (method: string, params: unknown, sessionId: string) => {
      for (const listener of messageListeners) listener(method, params, sessionId);
    },
    detachFromOutside: (reason: string) => {
      attached = false;
      for (const listener of detachListeners) listener(reason);
    },
  };
}

/** Opens a relay on `tab` and records what it gives Playwright. */
export async function relayOn(tab: RelayTab) {
  const relay = await openRelay(tab);
  const received: unknown[] = [];
  const closes: (string | undefined)[] = [];
  // Playwright sets these two on its transport, which has no addEventListener.
  Object.assign(relay, {
    onmessage: (message: object) => received.push(message),
    onclose: (reason?: string) => closes.push(reason),
  });
  return { relay, received, closes };
}

/** The child tabs of a scripted tab: those of `initial`, and what opens or closes later. */
export function scriptedChildren(initial: readonly RelayTab[] = []) {
  const openTabs = [...initial];
  const opened = new Set<(child: RelayTab) => void>();
  const closed = new Set<(child: RelayTab) => void>();
  const children: RelayChildren = {
    current: () => [...openTabs],
    onOpened: (listener) => {
      opened.add(listener);
      return () => opened.delete(listener);
    },
    onClosed: (listener) => {
      closed.add(listener);
      return () => closed.delete(listener);
    },
  };
  return {
    children,
    open: (child: RelayTab) => {
      openTabs.push(child);
      for (const listener of opened) listener(child);
    },
    close: (child: RelayTab) => {
      const idx = openTabs.indexOf(child);
      if (idx >= 0) openTabs.splice(idx, 1);
      for (const listener of closed) listener(child);
    },
  };
}
