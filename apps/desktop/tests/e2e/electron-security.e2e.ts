// Electron security invariants verified at run time across every window and embedded tab
// (ENGINEERING §5; CHECKS.md "Electron settings"): no Node globals anywhere, context isolation on,
// and no ApplyCalm preload bridge exposed to embedded site tabs, their frames or child popups.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Frame, Page } from "playwright-core";
import type { PageName } from "../forms/page-names.ts";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const SETTINGS = { language: "en", appearance: "light" } as const;
const say = messagesOf("en");

interface SurfaceCheck {
  readonly nodeGlobals: readonly string[];
  readonly hasBridge: boolean;
}

/** Reads whether any Node global or the ApplyCalm preload bridge is reachable from `page`. */
function inspectSurface(page: Page | Frame): Promise<SurfaceCheck> {
  return page.evaluate(() => {
    const names = ["require", "process", "module", "exports", "Buffer", "__dirname", "__filename"];
    const present = names.filter((name) => name in globalThis);
    return {
      nodeGlobals: present,
      hasBridge: "applycalm" in globalThis,
    };
  });
}

async function openTab(app: RunningApp, address: string, title: string): Promise<void> {
  const field = app.page.getByRole("textbox", { name: say("browser.address") });
  await field.fill(address);
  await field.press("Enter");
  await shown(app.page.getByRole("button", { name: title }), { timeout: STEP_MS });
}

function tabPage(app: RunningApp, page: PageName): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const found = pages?.find((candidate) => candidate.url() === forms.pageUrl(page));
  if (found === undefined) throw new Error(`No page of the app shows ${page}`);
  return found;
}

void test(
  "main window, embedded tab, its frames and child popup expose no Node globals and keep the bridge off site tabs",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("electron-security"), SETTINGS);
    try {
      const mainSurface = await inspectSurface(app.page);
      assert.deepEqual(mainSurface, { nodeGlobals: [], hasBridge: true });
      // contextBridge exposes a non-configurable, frozen bridge isolated from the preload realm.
      const isolated = await app.page.evaluate(() => {
        const descriptor = Object.getOwnPropertyDescriptor(globalThis, "applycalm");
        return {
          writable: descriptor?.writable ?? true,
          configurable: descriptor?.configurable ?? true,
          frozen: Object.isFrozen(window.applycalm),
        };
      });
      assert.deepEqual(isolated, { writable: false, configurable: false, frozen: true });

      await openTab(app, forms.pageUrl("popups"), "Orchard Lane links");
      const firstTab = tabPage(app, "popups");
      assert.deepEqual(await inspectSurface(firstTab), { nodeGlobals: [], hasBridge: false });

      // A frame runs the app's reader of the person's presses, in a world the page cannot see.
      const account = forms.pageUrl("account");
      for (const address of [account, account.replace("127.0.0.1", "localhost")]) {
        await firstTab.evaluate(async (src) => {
          const frame = document.createElement("iframe");
          frame.src = src;
          await new Promise((done) => {
            frame.addEventListener("load", done);
            document.body.append(frame);
          });
        }, address);
        const inside = firstTab.frames().find((frame) => frame.url() === address);
        assert.ok(inside !== undefined);
        assert.deepEqual(await inspectSurface(inside), { nodeGlobals: [], hasBridge: false });
      }

      const popupReady = firstTab.waitForEvent("popup", { timeout: STEP_MS });
      await firstTab.evaluate(() => window.open("/account") !== null);
      const popup = await popupReady;
      await popup.waitForLoadState("domcontentloaded", { timeout: STEP_MS });
      assert.equal(popup.url(), forms.pageUrl("account"));
      assert.deepEqual(await inspectSurface(popup), { nodeGlobals: [], hasBridge: false });
    } finally {
      await app.close();
    }
  },
);

/** In the page: hears of each change the bridge tells of, ends that, and gives what came back. */
const endsHearing = () =>
  Object.entries(window.applycalm)
    .filter(([name]) => name.startsWith("on"))
    .map(([name, hear]) => {
      const end: unknown = Reflect.apply(hear, undefined, [() => undefined]);
      return [
        name,
        typeof end === "function" ? typeof Reflect.apply(end, undefined, []) : "no end",
      ];
    });

void test("the page gets no part of ipcRenderer back once it hears no more", LIMIT, async () => {
  const app = await startApp(freshFolder("security-hearing"), SETTINGS);
  try {
    const given = await app.page.evaluate(endsHearing);
    assert.ok(given.length > 20, `${given.length} changes`);
    assert.deepEqual(
      given.filter(([, back]) => back !== "undefined"),
      [],
    );
  } finally {
    await app.close();
  }
});

after(() => {
  neverInFront();
});
