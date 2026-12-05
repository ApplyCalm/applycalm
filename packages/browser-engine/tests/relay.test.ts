// The relay of ARCHITECTURE §4.5, against a scripted tab debugger. The owner allowed this
// stand-in for these tests only on 2026-12-02 (AGENTS.md, rule 19). The relay on a real tab is
// tested in apps/desktop/tests/e2e/snapshot.e2e.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { Schema } from "effect";
import { openRelay, type RelayChildren, type RelayTab } from "../src/relay.ts";

interface Sent {
  readonly method: string;
  readonly params: unknown;
  readonly sessionId: string | undefined;
}

/** A tab debugger that answers from `answers` and records what it was sent. */
function scriptedTab(answers: Readonly<Record<string, () => Promise<unknown>>> = {}) {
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
async function relayOn(tab: RelayTab) {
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

const PAGE = "applycalm-page";

void test("the relay names the tab's page before it answers the request to attach", async () => {
  const { relay, received } = await relayOn(scriptedTab().tab);
  relay.send({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true } });
  await nextTurn();
  await nextTurn();
  assert.deepEqual(received, [
    {
      method: "Target.attachedToTarget",
      params: {
        sessionId: PAGE,
        targetInfo: {
          targetId: "TAB-1",
          type: "page",
          title: "Job Application",
          url: "http://127.0.0.1:4173/greenhouse",
          attached: true,
          canAccessOpener: false,
          browserContextId: "applycalm-context",
        },
        waitingForDebugger: false,
      },
    },
    { id: 1, result: {} },
  ]);
});

void test("the relay answers for the browser, and refuses what a browser of one tab cannot do", async () => {
  const { relay, received } = await relayOn(scriptedTab().tab);
  relay.send({ id: 1, method: "Browser.getVersion" });
  relay.send({ id: 2, method: "Target.createTarget", params: { url: "about:blank" } });
  relay.send({ id: 3, method: "Browser.setDownloadBehavior", params: { behavior: "allow" } });
  await nextTurn();
  await nextTurn();
  assert.deepEqual(received, [
    {
      id: 1,
      result: {
        protocolVersion: "1.3",
        product: "Chrome/140.0.0.0",
        revision: "",
        userAgent: "Electron",
        jsVersion: "14.0.1",
      },
    },
    { id: 2, error: { code: -32000, message: "The relay does not support Target.createTarget" } },
    { id: 3, result: {} },
  ]);
});

void test("a command reaches the tab one turn after Playwright sends it", async () => {
  const scripted = scriptedTab();
  const { relay } = await relayOn(scripted.tab);
  const before = scripted.sent.length;
  relay.send({ id: 1, method: "Runtime.evaluate", params: { expression: "1" }, sessionId: PAGE });
  assert.equal(scripted.sent.length, before);
  await nextTurn();
  assert.deepEqual(scripted.sent.slice(before), [
    { method: "Runtime.evaluate", params: { expression: "1" }, sessionId: undefined },
  ]);
});

void test("a child frame's commands keep its session, and its pause stays for Playwright to end", async () => {
  const scripted = scriptedTab();
  const { relay, received } = await relayOn(scripted.tab);
  const before = scripted.sent.length;
  relay.send({ id: 1, method: "Runtime.runIfWaitingForDebugger", sessionId: PAGE });
  relay.send({ id: 2, method: "Runtime.runIfWaitingForDebugger", sessionId: "FRAME-7" });
  relay.send({
    id: 3,
    method: "Target.setAutoAttach",
    params: { autoAttach: true, waitForDebuggerOnStart: true, flatten: true },
    sessionId: PAGE,
  });
  await nextTurn();
  await nextTurn();
  assert.deepEqual(scripted.sent.slice(before), [
    { method: "Runtime.runIfWaitingForDebugger", params: {}, sessionId: "FRAME-7" },
    {
      method: "Target.setAutoAttach",
      params: { autoAttach: true, waitForDebuggerOnStart: true, flatten: true },
      sessionId: undefined,
    },
  ]);
  assert.deepEqual(received, [
    { id: 1, result: {}, sessionId: PAGE },
    { id: 2, result: { answered: "Runtime.runIfWaitingForDebugger" }, sessionId: "FRAME-7" },
    { id: 3, result: { answered: "Target.setAutoAttach" }, sessionId: PAGE },
  ]);
});

void test("the tab's events reach Playwright once the page is named, under the page's session", async () => {
  const scripted = scriptedTab();
  const { relay, received } = await relayOn(scripted.tab);
  scripted.event("Page.loadEventFired", { timestamp: 1 }, "");
  relay.send({ id: 1, method: "Target.setAutoAttach", params: {} });
  await nextTurn();
  await nextTurn();
  received.length = 0;
  scripted.event("Page.loadEventFired", { timestamp: 2 }, "");
  scripted.event("Runtime.consoleAPICalled", { type: "log" }, "FRAME-7");
  assert.deepEqual(received, [
    { method: "Page.loadEventFired", params: { timestamp: 2 }, sessionId: PAGE },
    { method: "Runtime.consoleAPICalled", params: { type: "log" }, sessionId: "FRAME-7" },
  ]);
});

void test("a failed command reaches Playwright as an error with the tab's message", async () => {
  const scripted = scriptedTab({
    "DOM.describeNode": () => Promise.reject(new Error("No node with given id found")),
  });
  const { relay, received } = await relayOn(scripted.tab);
  relay.send({ id: 4, method: "DOM.describeNode", params: { nodeId: 9 }, sessionId: PAGE });
  await nextTurn();
  await nextTurn();
  assert.deepEqual(received, [
    { id: 4, error: { code: -32000, message: "No node with given id found" }, sessionId: PAGE },
  ]);
});

void test("closing the relay detaches the debugger once, and it then sends and answers nothing", async () => {
  const scripted = scriptedTab();
  const { relay, received, closes } = await relayOn(scripted.tab);
  relay.send({ id: 1, method: "Runtime.evaluate", params: {}, sessionId: PAGE });
  relay.close();
  relay.close();
  const sent = scripted.sent.length;
  relay.send({ id: 2, method: "Runtime.evaluate", params: {}, sessionId: PAGE });
  await nextTurn();
  await nextTurn();
  scripted.event("Page.loadEventFired", {}, "");
  assert.equal(scripted.detaches(), 1);
  assert.equal(scripted.listeners(), 0);
  assert.equal(scripted.sent.length, sent);
  assert.deepEqual(received, []);
  assert.deepEqual(closes, ["closed by Playwright"]);
});

void test("when something else detaches the debugger, the relay closes with its reason", async () => {
  const scripted = scriptedTab();
  const { relay, closes } = await relayOn(scripted.tab);
  scripted.detachFromOutside("Target closed");
  relay.close();
  assert.equal(scripted.detaches(), 0);
  assert.equal(scripted.listeners(), 0);
  assert.deepEqual(closes, ["Target closed"]);
});

void test("a start that fails after the debugger attached detaches it and leaves no listener", async () => {
  const scripted = scriptedTab();
  const failing: RelayTab = {
    ...scripted.tab,
    send: () => Promise.reject(new Error("Target closed")),
  };
  await assert.rejects(openRelay(failing), /Target closed/);
  assert.equal(scripted.detaches(), 1);
  assert.equal(scripted.listeners(), 0);
});

void test("a message the relay cannot read closes it, and names what was wrong", async () => {
  const { relay, closes } = await relayOn(scriptedTab().tab);
  relay.send({ method: 7 });
  await nextTurn();
  assert.equal(closes.length, 1);
  assert.match(closes[0] ?? "", /^The relay could not read a message from Playwright/);
});

function scriptedChildren(initial: readonly RelayTab[] = []) {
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

const AttachedChild = Schema.Struct({
  method: Schema.Literal("Target.attachedToTarget"),
  params: Schema.Struct({ sessionId: Schema.String }),
});

void test("the relay announces open and new child tabs, routes their commands and events, and detaches cleanly", async () => {
  const primary = scriptedTab();
  const child = scriptedTab({
    "Target.getTargetInfo": () => Promise.resolve({ targetInfo: { targetId: "CHILD-1" } }),
  });
  const group = scriptedChildren();
  const relay = await openRelay(primary.tab, group.children);
  const received: Record<string, unknown>[] = [];
  Object.assign(relay, {
    onmessage: (message: Record<string, unknown>) => received.push(message),
    onclose: () => undefined,
  });

  relay.send({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true } });
  await nextTurn();
  await nextTurn();
  received.length = 0;

  group.open(child.tab);
  await nextTurn();
  await nextTurn();

  const attached = received.find((msg) => msg["method"] === "Target.attachedToTarget");
  assert.notEqual(attached, undefined, "expected child tab Target.attachedToTarget");
  const childSession = Schema.decodeUnknownSync(AttachedChild)(attached).params.sessionId;
  assert.notEqual(childSession, PAGE);

  const beforeChild = child.sent.length;
  relay.send({
    id: 2,
    method: "Runtime.evaluate",
    params: { expression: "2" },
    sessionId: childSession,
  });
  await nextTurn();
  await nextTurn();
  assert.deepEqual(child.sent.slice(beforeChild), [
    { method: "Runtime.evaluate", params: { expression: "2" }, sessionId: undefined },
  ]);

  received.length = 0;
  child.event("Page.loadEventFired", { timestamp: 9 }, "");
  assert.deepEqual(received, [
    { method: "Page.loadEventFired", params: { timestamp: 9 }, sessionId: childSession },
  ]);

  received.length = 0;
  group.close(child.tab);
  assert.equal(child.detaches(), 1);
  assert.equal(child.listeners(), 0);
  assert.deepEqual(received, [
    {
      method: "Target.detachedFromTarget",
      params: { sessionId: childSession, targetId: "CHILD-1" },
    },
  ]);

  relay.close();
  assert.equal(primary.detaches(), 1);
});

void test("the relay never attaches a child tab on a restricted site", async () => {
  const primary = scriptedTab();
  const restrictedChild = scriptedTab();
  const restrictedTab: RelayTab = {
    ...restrictedChild.tab,
    url: () => "https://www.linkedin.com/jobs/1",
  };
  const group = scriptedChildren([restrictedTab]);
  const relay = await openRelay(primary.tab, group.children);
  const received: Record<string, unknown>[] = [];
  Object.assign(relay, {
    onmessage: (message: Record<string, unknown>) => received.push(message),
    onclose: () => undefined,
  });

  relay.send({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true } });
  await nextTurn();
  await nextTurn();
  assert.equal(restrictedTab.isAttached(), false);
  assert.equal(received.filter((msg) => msg["method"] === "Target.attachedToTarget").length, 1);
  relay.close();
});

void test("a child closed while attaching is never announced, and commands to a detached child fail instead of hitting primary", async () => {
  const primary = scriptedTab();
  let resolveTarget: ((value: unknown) => void) | undefined;
  const slowChild = scriptedTab({
    "Target.getTargetInfo": () =>
      new Promise((resolve) => {
        resolveTarget = resolve;
      }),
  });
  const group = scriptedChildren();
  const relay = await openRelay(primary.tab, group.children);
  const received: Record<string, unknown>[] = [];
  Object.assign(relay, {
    onmessage: (message: Record<string, unknown>) => received.push(message),
    onclose: () => undefined,
  });
  relay.send({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true } });
  await nextTurn();
  await nextTurn();
  received.length = 0;

  group.open(slowChild.tab);
  group.close(slowChild.tab);
  resolveTarget?.({ targetInfo: { targetId: "SLOW-1" } });
  await nextTurn();
  await nextTurn();
  assert.equal(received.filter((msg) => msg["method"] === "Target.attachedToTarget").length, 0);
  assert.equal(slowChild.tab.isAttached(), false);

  const primarySentBefore = primary.sent.length;
  received.length = 0;
  relay.send({ id: 9, method: "Runtime.evaluate", params: {}, sessionId: "applycalm-child-99" });
  await nextTurn();
  await nextTurn();
  assert.equal(primary.sent.length, primarySentBefore);
  assert.notEqual(received[0]?.["error"], undefined);
  relay.close();
});

void test("a child opened while an existing child is still attaching is still announced", async () => {
  const primary = scriptedTab();
  let resolveFirst: ((value: unknown) => void) | undefined;
  const firstChild = scriptedTab({
    "Target.getTargetInfo": () =>
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
  });
  const secondChild = scriptedTab({
    "Target.getTargetInfo": () => Promise.resolve({ targetInfo: { targetId: "CHILD-2" } }),
  });
  const group = scriptedChildren([firstChild.tab]);
  const relayPromise = openRelay(primary.tab, group.children);
  await nextTurn();
  group.open(secondChild.tab);
  resolveFirst?.({ targetInfo: { targetId: "CHILD-1" } });
  const relay = await relayPromise;
  const received: Record<string, unknown>[] = [];
  Object.assign(relay, {
    onmessage: (message: Record<string, unknown>) => received.push(message),
    onclose: () => undefined,
  });
  relay.send({ id: 1, method: "Target.setAutoAttach", params: { autoAttach: true } });
  await nextTurn();
  await nextTurn();
  assert.equal(received.filter((msg) => msg["method"] === "Target.attachedToTarget").length, 3);
  relay.close();
});
