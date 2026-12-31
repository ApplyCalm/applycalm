import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { makeRelay, type Relay } from "../relay.ts";

const lookup = "Target.getTargetInfo";
const target = { targetInfo: { targetId: "tab-1" } };
const command = { id: 1, method: "Page.getLayoutMetrics", sessionId: "applycalm-page" };

class TabDebugger extends EventEmitter {
  attached = false;
  detaches = 0;
  readonly sent: string[] = [];
  answer = (method: string): Promise<unknown> => Promise.resolve(method === lookup ? target : {});

  attach(version: string) {
    assert.equal(version, "1.3");
    this.attached = true;
  }

  detach() {
    this.detaches++;
    this.disconnect("detached");
  }

  disconnect(reason: string) {
    this.attached = false;
    this.emit("detach", {}, reason);
  }

  isAttached() {
    return this.attached;
  }

  sendCommand(method: string) {
    this.sent.push(method);
    return this.answer(method);
  }

  open() {
    return makeRelay({
      debugger: this,
      getTitle: () => "Example",
      getURL: () => "about:blank",
      getUserAgent: () => "Example browser",
    });
  }
}

async function connected() {
  const tab = new TabDebugger();
  const relay = await tab.open();
  const reasons: (string | undefined)[] = [];
  const received: object[] = [];
  // Playwright sets callbacks directly on its transport.
  Object.assign(relay, {
    onclose: (reason) => reasons.push(reason),
    onmessage: (message) => received.push(message),
  } satisfies Pick<Relay, "onclose" | "onmessage">);
  return { tab, relay, reasons, received };
}

await test("a failed lookup releases the debugger and keeps the original error", async () => {
  const tab = new TabDebugger();
  const failure = new Error("lookup failed");
  tab.answer = () => Promise.reject(failure);
  await assert.rejects(tab.open(), (cause) => cause === failure);
  assert.deepEqual(tab.sent, [lookup]);
  assert.equal(tab.attached, false);
  assert.equal(tab.detaches, 1);
  assert.deepEqual(tab.eventNames(), []);
});

await test("setup reports both errors when lookup and detach fail", async () => {
  const tab = new TabDebugger();
  const lookupError = new Error("lookup failed");
  const detachError = new Error("detach failed");
  tab.answer = () => Promise.reject(lookupError);
  tab.once("detach", () => {
    throw detachError;
  });
  await assert.rejects(tab.open(), (cause) => {
    assert.ok(cause instanceof AggregateError);
    assert.deepEqual(cause.errors, [lookupError, detachError]);
    assert.equal(cause.cause, detachError);
    return true;
  });
  assert.deepEqual(tab.eventNames(), []);
});

await test("a missing target ID fails setup before the relay can announce the page", async () => {
  const tab = new TabDebugger();
  tab.answer = () => Promise.resolve({ targetInfo: {} });
  await assert.rejects(tab.open(), /target ID/);
  assert.equal(tab.detaches, 1);
  assert.deepEqual(tab.eventNames(), []);
});

await test("a disconnect ends setup even when the lookup has no answer", async () => {
  const tab = new TabDebugger();
  const pending = Promise.withResolvers<unknown>();
  tab.answer = () => pending.promise;
  const opening = tab.open();
  tab.disconnect("target closed");
  const outcome = await Promise.race([opening.catch((cause: unknown) => cause), nextTurn()]);
  pending.resolve(target);
  assert.ok(outcome instanceof Error);
  assert.match(outcome.message, /target closed/);
  assert.equal(tab.detaches, 0);
  assert.deepEqual(tab.eventNames(), []);
});

await test("an external detach removes the listeners and leaves a later attachment alone", async () => {
  const { tab, relay, reasons } = await connected();
  tab.disconnect("tab closed");
  assert.deepEqual(tab.eventNames(), []);
  tab.attach("1.3");
  relay.close();
  assert.equal(tab.attached, true);
  assert.equal(tab.detaches, 0);
  assert.deepEqual(reasons, ["tab closed"]);
});

await test("Playwright hears an earlier disconnect on its first request", async () => {
  const tab = new TabDebugger();
  const relay = await tab.open();
  tab.disconnect("lost during connect");
  const reasons: (string | undefined)[] = [];
  Object.assign(relay, {
    onclose: (reason) => {
      reasons.push(reason);
      relay.close();
    },
  } satisfies Pick<Relay, "onclose">);
  relay.send({ id: 1, method: "Browser.getVersion" });
  relay.send({ id: 2, method: "Target.getTargets" });
  assert.deepEqual(reasons, []);
  await nextTurn();
  assert.deepEqual(reasons, ["lost during connect"]);
  assert.deepEqual(relay.stats.browserCommands, {});
});

await test("closing twice drops queued commands and reports one close", async () => {
  const { tab, relay, reasons } = await connected();
  relay.send(command);
  relay.close();
  relay.close();
  relay.send(command);
  await nextTurn();
  assert.deepEqual(tab.sent, [lookup]);
  assert.equal(tab.detaches, 1);
  assert.deepEqual(tab.eventNames(), []);
  assert.deepEqual(reasons, ["closed by Playwright"]);
});

await test("a reply that arrives after a disconnect no longer reaches Playwright", async () => {
  const { tab, relay, received } = await connected();
  const pending = Promise.withResolvers<unknown>();
  tab.answer = () => pending.promise;
  relay.send(command);
  await nextTurn();
  assert.deepEqual(tab.sent, [lookup, command.method]);
  tab.disconnect("tab closed");
  pending.resolve({ width: 800 });
  await nextTurn();
  assert.deepEqual(received, []);
});
