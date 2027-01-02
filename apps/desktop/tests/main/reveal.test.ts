// When the app's window first shows. On Wayland, which today's Linux desktops use, Chromium never
// says that a window nobody has seen is ready, and the app ran there with no window at all.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { onceReady } from "../../src/main/reveal.ts";

const PAGE = "applycalm://app/index.html";
/** What Electron tells of a load that failed: why, and whether it was the page's own. */
const failed = (code: number, ofPage: boolean) =>
  ["did-fail-load", {}, code, "", PAGE, ofPage] as const;
const EVENTS = {
  ready: ["ready-to-show"],
  loaded: ["did-finish-load"],
  failed: failed(-6, true),
  cancelled: failed(-3, true),
  frameFailed: failed(-6, false),
} as const;

/** How often the window showed after each of `events` came, in a window that is there or `gone`. */
function showsAfter(
  platform: NodeJS.Platform,
  events: readonly (keyof typeof EVENTS)[],
  gone = false,
): number[] {
  const [window, webContents] = [new EventEmitter(), new EventEmitter()];
  let shown = 0;
  const isDestroyed = () => gone;
  onceReady(Object.assign(window, { webContents, isDestroyed }), () => (shown += 1), platform);
  return events.map((event) => {
    const [name, ...told] = EVENTS[event];
    (event === "ready" ? window : webContents).emit(name, ...told);
    return shown;
  });
}

void test("on Linux the window shows once its page has loaded, also when it is never called ready", () => {
  assert.deepEqual(showsAfter("linux", ["loaded", "loaded"]), [1, 1]);
});

void test("on Linux the window shows with a page that failed to load, so the app is never there without one", () => {
  assert.deepEqual(showsAfter("linux", ["failed", "ready"]), [1, 1]);
});

void test("a load that was cancelled shows no window, and the one after it does", () => {
  assert.deepEqual(showsAfter("linux", ["cancelled", "loaded"]), [0, 1]);
  assert.deepEqual(showsAfter("linux", ["cancelled", "failed"]), [0, 1]);
});

void test("a frame that failed to load shows no window", () => {
  assert.deepEqual(showsAfter("linux", ["frameFailed", "ready"]), [0, 1]);
});

void test("nothing is shown in a window that is gone", () => {
  assert.deepEqual(showsAfter("linux", ["loaded", "failed", "ready"], true), [0, 0, 0]);
});

void test("a window that says it is ready as it is shown shows once", () => {
  const [window, webContents] = [new EventEmitter(), new EventEmitter()];
  let shown = 0;
  const show = () => {
    shown += 1;
    webContents.emit("did-finish-load");
  };
  onceReady(Object.assign(window, { webContents, isDestroyed: () => false }), show, "linux");
  window.emit("ready-to-show");
  assert.equal(shown, 1);
});

void test("a Mac and Windows wait until the window is ready", () => {
  assert.deepEqual(showsAfter("darwin", ["loaded", "failed", "ready"]), [0, 0, 1]);
  assert.deepEqual(showsAfter("win32", ["loaded", "failed", "ready"]), [0, 0, 1]);
});
