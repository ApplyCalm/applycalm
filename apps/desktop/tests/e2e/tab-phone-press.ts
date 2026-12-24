// What tab-host.ts runs for phone-press.e2e.ts: the input of a phone that the engine refuses, or
// that counts as no press, so what the page then sends stays held (ARCHITECTURE §8 and §4.4).
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import {
  type Picture,
  type RemoteAnswer,
  type RemoteInput,
} from "@applycalm/browser-engine/remote-press";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { mayPost } from "@applycalm/browser-engine/presses";
import type { WebContents, WebFrameMain } from "electron";
import { catchBoxes, type DrawnBoxes } from "./page-boxes.ts";
import {
  DRAWN,
  FIRST,
  frameAs,
  HEADING,
  inPhoneTab,
  LISTENS,
  middleOf,
  type Opening,
  otherSitesFrame,
  phones,
  phonesOn,
  pictured,
  type PhoneTab,
  placeInPage,
  type Point,
  scrollsTo,
  SIZE,
  tellFocus,
} from "./tab-phone.ts";
import { endOf, FORM, PAGE_SENDS, tapsOn } from "./tab-phone-sends.ts";
import { inPage, type Run } from "./tab-press.ts";

const ENTER: RemoteInput = { kind: "key", key: "Enter" };

/** What `send` gives, what the page heard of it, and how a form the page then sends ends. */
async function thenSends(tab: PhoneTab, send: () => Promise<unknown>) {
  return endOf(tab, async () => {
    const answer = await send();
    const heard = await inPage(tab.page, "window.heard");
    await inPage(tab.page, PAGE_SENDS);
    return { answer, heard };
  });
}

/** What each input on the older picture `made` gets, and a tap on one made just now. */
async function answers(page: WebContents, made: Picture, at: { x: number; y: number }) {
  return {
    tap: await phonesOn(page, made, { kind: "tap", ...at }),
    enter: await phonesOn(page, made, ENTER),
    text: await phonesOn(page, made, { kind: "text", text: "a" }),
    fresh: await phones(page, { kind: "tap", ...at }),
    scroll: await phonesOn(page, made, { kind: "scroll", ...at, right: 0, down: 1 }),
  };
}

async function unready(open: (address: string) => Opening, address: string) {
  const form = open(`${address}?by=unready#${FORM}`);
  return {
    // Nobody holds the tab's debugger, so the page can be told nothing.
    untold: await inPhoneTab(form, async (tab) => {
      const { page } = tab;
      await inPage(page, LISTENS);
      const made = await pictured(page);
      const at = await middleOf(page, HEADING);
      page.debugger.detach();
      return thenSends(tab, () => answers(page, made, at));
    }),
    // A page draws nothing from the start of a view transition until its change is done.
    undrawn: await inPhoneTab(form, async (tab) => {
      const { page } = tab;
      await tellFocus(page);
      await inPage(page, LISTENS);
      const made = await pictured(page);
      const at = await middleOf(page, HEADING);
      await inPage(
        page,
        "new Promise((begun) => document.startViewTransition(() => new Promise(() => begun(true))))",
      );
      return thenSends(tab, () => phonesOn(page, made, { kind: "tap", ...at }));
    }),
    // This one runs its scripts for a drawing, and yet takes no input before its look is there.
    unpainted: await inPhoneTab(form, async (tab) => {
      const { page } = tab;
      await inPage(
        page,
        `document.write('<link rel="stylesheet" href="/never"><form method="post" action="/sent/redirect"><input name="email"></form>'); ${LISTENS}`,
      );
      return thenSends(tab, () => tapsOn(page, 'document.querySelector("input")'));
    }),
  };
}

/** A page that keeps `types` from everyone else, so nothing tells that it heard the person. */
const swallows = (opening: Opening, types: string, send: (page: WebContents) => Promise<unknown>) =>
  inPhoneTab(opening, async (tab) => {
    await inPage(
      tab.page,
      `${LISTENS.replace("null", "")}
      for (const type of "${types}".split(" "))
        addEventListener(type, (event) => {
          event.stopImmediatePropagation();
          // What a script makes tells nothing of the person.
          if (event.isTrusted) dispatchEvent(new event.constructor(type));
        }, true);
      document.querySelector("form:not([hidden]) input").focus(); null`,
    );
    return thenSends(tab, () => send(tab.page));
  });

/** Pictures the page has moved on from, and what the engine says to an input on each. */
async function oldPictures(opening: Opening) {
  return inPhoneTab(opening, async ({ page, controls }) => {
    const seen: Record<string, unknown> = {};
    // A page that was told nothing of the focus does not hear of its new size either.
    await tellFocus(page);
    const at = await middleOf(page, HEADING);
    const tries = async (name: string, change: () => Promise<unknown>) => {
      const made = await pictured(page);
      await change();
      await inPage(page, DRAWN);
      await inPage(page, LISTENS);
      seen[name] = await answers(page, made, at);
    };
    await tries("sized", async () => {
      controls.place({ x: 0, y: 0, width: SIZE.width - 40, height: SIZE.height });
      await inPage(
        page,
        `new Promise((done) => { const look = () => innerWidth === ${SIZE.width - 40} ? done(true) : setTimeout(look, 10); look(); })`,
      );
    });
    await tries("scrolled", () => inPage(page, "scrollTo(0, 40); null"));
    await tries("moved in the page", () =>
      inPage(page, 'history.pushState(null, "", "?step=2"); null'),
    );
    await tries("another page", () =>
      page.loadURL(`${opening.address.split("#")[0]}?next#${FORM}`),
    );
    // Chromium shows a page of its own for this one.
    await tries("a page that failed", () =>
      Promise.allSettled([page.loadURL("http://127.0.0.1:1/")]),
    );
    return seen;
  });
}

/** The frame from another site goes on to another page, while the page around it stays. */
const frameMoved = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const made = await pictured(page);
    const frame = otherSitesFrame(page);
    const at = await placeInPage(page, await middleOf(frame, "document.querySelector('h1')"));
    const moved = once(page, "did-frame-navigate");
    await frame.executeJavaScript('setTimeout(() => (location.href = "/lever")); null');
    await moved;
    return answers(page, made, at);
  });

const otherTab = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const at = await middleOf(page, HEADING);
    tabOwners.bindPrimary(page.id, 1);
    const made = await pictured(page);
    tabOwners.bindPrimary(page.id, 2);
    const bound = await answers(page, made, at);
    const other = await answers(page, { ...(await pictured(page)), tab: -1 }, at);
    tabOwners.forget(page.id);
    return { bound, other };
  });

/** A tap finds its place in a page the person zoomed, and one after the phone's scroll. */
const placed = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const field = 'document.querySelector("#first_name")';
    await tellFocus(page);
    page.setZoomFactor(1.25);
    await inPage(page, DRAWN);
    await inPage(page, `${field}.scrollIntoView({ block: "center" }); null`);
    const zoomed = await tapsOn(page, field);
    const active = await inPage(page, "document.activeElement.id");
    page.setZoomFactor(1);
    await inPage(page, "scrollTo(0, 0); null");
    const made = await pictured(page);
    const down = { x: 100, y: 100, right: 0, down: 120 };
    const scrolled = await phonesOn(page, made, { kind: "scroll", ...down });
    // A finger that goes on scrolls on the picture it began on.
    const again = await phonesOn(page, made, { kind: "scroll", ...down });
    const stale = await phonesOn(page, made, { kind: "tap", x: 100, y: 100 });
    const enter = await phonesOn(page, made, ENTER);
    const moved = await inPage(page, "scrollY > 0");
    return { zoomed, active, scrolled, again, stale, enter, moved };
  });

/** The page asks before it sends, and the person says OK at the window. */
const asks = (opening: Opening, boxes: DrawnBoxes) =>
  inPhoneTab(opening, async (tab) => {
    const { page } = tab;
    await inPage(
      page,
      'document.querySelector("form:not([hidden])").onsubmit = () => confirm("Send it?"); null',
    );
    return endOf(tab, async () => {
      const submit = 'document.querySelector("form:not([hidden]) button")';
      const at = await middleOf(page, submit);
      const made = await pictured(page);
      const tapped = phonesOn(page, made, { kind: "tap", ...at });
      const box = await boxes.next();
      // The tap counts by the time its page asks, so an OK counts however late it comes.
      const counted = mayPost(page, Date.now());
      const answer = await tapped;
      // A page that waits for an answer to its box takes nothing else.
      const during = await phones(page, { kind: "tap", ...at });
      box.answer(true);
      return { counted, answer, during };
    });
  });

/** Every key of the phone's, and the numbers a page reads of the keys that its text presses. */
const keysIn = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const field = 'document.querySelector("#first_name")';
    await inPage(
      page,
      `${field}.focus(); window.codes = []; addEventListener("keydown", (event) => codes.push(event.keyCode)); null`,
    );
    const got = new Set<RemoteAnswer>();
    const sends = async (input: RemoteInput) => got.add(await phones(page, input));
    await sends({ kind: "text", text: "ab4" });
    for (const key of ["ArrowLeft", "Backspace", "ArrowRight"] as const)
      await sends({ kind: "key", key });
    // Longer than what goes in key by key.
    await sends({ kind: "text", text: `é${"-".repeat(50)}` });
    await sends({ kind: "key", key: "ArrowUp" });
    await sends({ kind: "text", text: "x" });
    await sends({ kind: "key", key: "ArrowDown" });
    await sends({ kind: "key", key: "Tab" });
    return {
      answers: [...got],
      value: await inPage(page, `${field}.value.replace(/-+/, "-")`),
      codes: await inPage(page, "codes"),
      next: await inPage(page, "document.activeElement.id"),
    };
  });

/** Taps the field `script` gives in `frame`, whose place in the page `inPageAt` gives, and types there. */
async function typesIn(page: WebContents, frame: WebFrameMain, field: string, at: Point) {
  const tap = await phones(page, { kind: "tap", ...at });
  // Text ends the press of the tap, so what counts after it is the key.
  await phones(page, { kind: "text", text: "Miraa" });
  const key = await phones(page, { kind: "key", key: "Backspace" });
  const counted = mayPost(page, Date.now());
  return { tap, key, counted, value: await frame.executeJavaScript(`${field}.value`) };
}

/** A frame of the page's own site, one within a frame of another site's, and one drawn smaller. */
const framesIn = async (open: (path: string) => Opening) => ({
  own: await inPhoneTab(open("/frame-sites"), async ({ page }) => {
    const field = "document.querySelector('[name=written]')";
    const frame = frameAs(page, ({ url }) => url === "about:srcdoc");
    return typesIn(page, frame, field, await placeInPage(page, await middleOf(frame, field)));
  }),
  nested: await inPhoneTab({ ...open("/employer-nested"), reader: "agent" }, async ({ page }) => {
    const outer = otherSitesFrame(page);
    const inner = frameAs(page, ({ parent }) => parent === outer);
    await scrollsTo(inner, FIRST);
    const at = await middleOf(inner, FIRST);
    const around = await placeInPage(outer, at);
    return typesIn(page, inner, FIRST, await placeInPage(page, around));
  }),
  smaller: await inPhoneTab(open("/employer"), async ({ page }) => {
    await inPage(page, 'document.querySelector("iframe").style.transform = "scale(0.5)"; null');
    const frame = otherSitesFrame(page);
    await scrollsTo(frame, FIRST);
    const { x, y } = await middleOf(frame, FIRST);
    return typesIn(page, frame, FIRST, await placeInPage(page, { x: x / 2, y: y / 2 }));
  }),
});

/** A tap on the middle of a frame from another site that the page mirrored, turned or skewed. */
const turned = (opening: Opening) =>
  inPhoneTab(opening, async ({ page }) => {
    const frame = otherSitesFrame(page);
    await frame.executeJavaScript(LISTENS);
    const seen: Record<string, unknown> = {};
    for (const how of [
      "none",
      "scaleX(-1)",
      "scaleY(-1)",
      "rotate(20deg)",
      "rotate(180deg)",
      "skewX(20deg)",
      "perspective(400px) rotateY(30deg)",
    ]) {
      await inPage(
        page,
        `{ const { style } = document.querySelector("iframe"); style.height = "200px"; style.transform = "${how}"; } null`,
      );
      const at = await middleOf(page, 'document.querySelector("iframe")');
      const answer = await phones(page, { kind: "tap", ...at });
      seen[how] = [answer, await frame.executeJavaScript("heard")];
      await frame.executeJavaScript("heard = 0");
    }
    return seen;
  });

export async function phonePressOfTab({ page: address, result }: Run): Promise<void> {
  const open = (path: string): Opening => ({
    address: new URL(path, address).href,
    place: "never-shown",
    reader: "nobody",
  });
  const form = open(`${address}#${FORM}`);
  const boxes = catchBoxes();
  const seen = {
    unready: await unready(open, address),
    swallowed: {
      tap: await swallows(form, "pointerdown mousedown", (page) => tapsOn(page, HEADING)),
      key: await swallows(form, "keydown", (page) => phones(page, ENTER)),
    },
    old: await oldPictures(open(`/greenhouse#${FORM}`)),
    frameMoved: await frameMoved(open("/employer")),
    otherTab: await otherTab(form),
    placed: await placed(open("/greenhouse")),
    asks: await asks(form, boxes),
    keys: await keysIn(open("/greenhouse")),
    frames: await framesIn(open),
    turned: await turned(open("/employer")),
  };
  writeFileSync(result, JSON.stringify(seen));
}
