// Every state an end-to-end test waits for is also looked at as a designer would (AGENTS rule 30),
// so a missing border or a block off its line fails the test as a broken button does.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { JSHandle, Locator, Page } from "playwright-core";
import {
  drawnFrom,
  LOOKED_AT,
  type PageTools,
  pageTools,
  seen,
  type Seen,
} from "./design-facts.ts";
import { designFaults } from "./design.ts";
import { fieldFaults } from "./page-facts.ts";

/** Playwright's own limit for a wait given none. */
const WAIT_MS = 30_000;

/** Where the app's own pages are served: its own scheme, and a dev server added at its start. */
const appAddresses = new Set(["applycalm://app/"]);

// A screen the review passed, known by a hash of what it read or its page state, is not judged again.
const passed = new Set<string>();
const passedStates = new Set<string>();

const pageToolCache = new WeakMap<Page, JSHandle<PageTools>>();
const trackedPages = new WeakSet<Page>();

/** Reviews the pages under `address` as the app's own, as the dev build's page served by Vite. */
export function reviewPagesAt(address: string): void {
  appAddresses.add(address);
}

/**
 * In the page: waits until its fonts are in and every running animation that ends has ended,
 * within `bound` ms, and gives the names of those that would run past it.
 */
async function atRest(bound: number): Promise<string[]> {
  const deadline = performance.now() + bound;
  const left = () => Math.max(0, deadline - performance.now());
  /** Whether `wait` settles before the deadline. */
  const inTime = async (wait: Promise<unknown>) => {
    let timer = 0;
    const late = new Promise<boolean>((resolve) => {
      timer = window.setTimeout(resolve, left(), false);
    });
    const settled = await Promise.race([wait.then(() => true), late]);
    window.clearTimeout(timer);
    return settled;
  };
  // Laying the page out starts the loads of the fonts its text needs, which `ready` then awaits.
  document.body.getBoundingClientRect();
  if (!(await inTime(document.fonts.ready))) return ["fonts"];
  // A paused animation never finishes, and the picture tests pause every one.
  const ending = document
    .getAnimations()
    .filter(
      (animation) =>
        animation.playState === "running" && animation.effect?.getTiming().iterations !== Infinity,
    )
    .map((animation) => {
      const name =
        animation instanceof CSSAnimation
          ? animation.animationName
          : animation instanceof CSSTransition
            ? animation.transitionProperty
            : animation.id || "an animation";
      const end = animation.effect?.getComputedTiming().endTime;
      const now = animation.currentTime;
      const rate = animation.playbackRate;
      // One run backwards ends at its start, and one at no speed never ends.
      let runs = 0;
      if (typeof end === "number" && typeof now === "number")
        runs = rate === 0 ? Infinity : rate > 0 ? (end - now) / rate : now / -rate;
      return { animation, name, runs };
    });
  const budget = left();
  const late = ending.filter((one) => one.runs > budget);
  if (late.length > 0) return late.map((one) => one.name);
  // A cancelled animation has stopped as well, which is all the wait is for.
  await inTime(Promise.allSettled(ending.map((one) => one.animation.finished)));
  return ending
    .filter((one) => !/^(finished|idle)$/.test(one.animation.playState))
    .map((one) => one.name);
}

/** The limit of a wait given `timeout`. Playwright reads 0 as no limit, which the review cannot keep. */
function limitOf(timeout: number | undefined): number {
  assert.notEqual(timeout, 0, "A wait that reviews the page needs a limit, and 0 is none");
  return timeout ?? WAIT_MS;
}

/** In the page: summarizes DOM, styles, controls and scroll so identical passed screens skip review. */
function readState(): string {
  let sheetSeed = 2166136261;
  let ruleCount = 0;
  const queries = new Set<string>();
  const walk = (rules: CSSRuleList): void => {
    for (const rule of rules) {
      ruleCount += 1;
      const text = rule.cssText;
      for (let i = 0; i < text.length; i += 1) {
        sheetSeed ^= text.charCodeAt(i);
        sheetSeed = Math.imul(sheetSeed, 16777619);
      }
      if (rule instanceof CSSMediaRule) queries.add(rule.conditionText);
      if (rule instanceof CSSGroupingRule || rule instanceof CSSStyleRule) walk(rule.cssRules);
    }
  };
  const sheets = [...document.styleSheets, ...document.adoptedStyleSheets];
  for (const sheet of sheets) walk(sheet.cssRules);
  // A sheet for another medium, as print, applies as little as one switched off.
  const enabled = sheets
    .map(({ disabled, media }) => (!disabled && matchMedia(media.mediaText).matches ? "1" : "0"))
    .join("");
  const sheetHash = `${enabled}:${String(ruleCount)}:${(sheetSeed >>> 0).toString(16)}`;
  const root = document.documentElement;
  const body = document.body;
  const controls = [...body.querySelectorAll("input, textarea, select")].map((el) =>
    el instanceof HTMLInputElement
      ? `i:${el.type}:${el.value}:${String(el.checked)}:${String(el.disabled)}`
      : el instanceof HTMLTextAreaElement
        ? `t:${el.value}:${String(el.disabled)}`
        : el instanceof HTMLSelectElement
          ? `s:${String(el.selectedIndex)}:${String(el.disabled)}`
          : "",
  );
  const scrolls = [...body.querySelectorAll("*")].flatMap((el, index) =>
    el.scrollTop || el.scrollLeft ? [`${index}:${el.scrollTop},${el.scrollLeft}`] : [],
  );
  const dark = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const viewport = `${innerWidth}x${innerHeight}@${devicePixelRatio}:${dark}`;
  const elemKey = (el: Element | null): string => {
    let key = "";
    for (let at = el; at && at !== body; at = at.parentElement)
      key += `${at.tagName}${at.parentElement ? [...at.parentElement.children].indexOf(at) : 0}/`;
    return key;
  };
  return [
    `${location.pathname}${location.hash}`,
    viewport,
    ...[root, body].map(
      (el) =>
        `${el.dir}|${el.lang}|${el.className}|${el.getAttribute("style") ?? ""}|${JSON.stringify(el.dataset)}`,
    ),
    elemKey(document.activeElement),
    [...body.querySelectorAll(":hover")].map(elemKey).join(","),
    sheetHash,
    [...queries].map((query) => Number(matchMedia(query).matches)).join(""),
    controls.join(";"),
    scrolls.join(";"),
    body.innerHTML,
  ].join("\0");
}

async function clearTools(page: Page): Promise<void> {
  const cached = pageToolCache.get(page);
  pageToolCache.delete(page);
  if (cached === undefined || page.isClosed()) return;
  try {
    await cached.dispose();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/closed|destroyed|detached/i.test(message)) throw error;
  }
}

/** Every part of the page as it is at rest, read with the tools made there once. */
async function readPage(page: Page): Promise<Seen[]> {
  if (!trackedPages.has(page)) {
    trackedPages.add(page);
    page.on("load", () => void clearTools(page));
    page.on("close", () => pageToolCache.delete(page));
  }
  let cached = pageToolCache.get(page);
  if (cached === undefined) {
    cached = await page.evaluateHandle(pageTools);
    pageToolCache.set(page, cached);
  }
  try {
    return await page.evaluate(seen, { properties: LOOKED_AT, tools: cached });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/context|disposed|destroyed|detached/i.test(message)) throw error;
    await clearTools(page);
    const fresh = await page.evaluateHandle(pageTools);
    pageToolCache.set(page, fresh);
    return await page.evaluate(seen, { properties: LOOKED_AT, tools: fresh });
  }
}

/**
 * Fails with each design flaw the app's own page shows now, within what is left of the wait's
 * `limit` that began at `start`. A site's page is not the app's to judge.
 */
async function review(page: Page, start: number, limit: number): Promise<void> {
  if (![...appAddresses].some((address) => page.url().startsWith(address))) return;
  const late = await page.evaluate(atRest, Math.max(0, limit - (Date.now() - start)));
  assert.deepEqual(late, [], `${page.url()}: ${late.join(", ")} runs past the wait's ${limit} ms`);
  const stateKey = createHash("sha256")
    .update(await page.evaluate(readState))
    .digest("hex");
  if (passedStates.has(stateKey)) return;
  const fields = await page.evaluate(fieldFaults);
  assert.deepEqual(fields, [], `${page.url()} shows design flaws:\n${fields.join("\n")}`);
  const drawn = drawnFrom(await readPage(page));
  const key = createHash("sha256").update(JSON.stringify(drawn)).digest("hex");
  if (passed.has(key)) {
    passedStates.add(stateKey);
    return;
  }
  const faults = designFaults(drawn);
  assert.deepEqual(faults, [], `${page.url()} shows design flaws:\n${faults.join("\n")}`);
  passed.add(key);
  passedStates.add(stateKey);
}

/** Waits for `locator` as Playwright's `waitFor` does, then reviews the page it is on. */
export async function shown(
  locator: Locator,
  options?: Parameters<Locator["waitFor"]>[0],
): Promise<void> {
  const limit = limitOf(options?.timeout);
  const start = Date.now();
  await locator.waitFor(options);
  await review(locator.page(), start, limit);
}

/** Waits for the page's address as Playwright's `waitForURL` does, then reviews the page. */
export async function shownAt(
  page: Page,
  address: Parameters<Page["waitForURL"]>[0],
  options?: Parameters<Page["waitForURL"]>[1],
): Promise<void> {
  const limit = limitOf(options?.timeout);
  const start = Date.now();
  await page.waitForURL(address, options);
  await review(page, start, limit);
}

type Values = Readonly<Record<string, string | number>>;

/** Waits until `test` of `values` holds in the page, as `waitForFunction` does, then reviews it.
 * Playwright takes a promise for a yes at once, so `test` gives none: `until` asks for one. */
export async function shownWhen(
  page: Page,
  test: (values: Values) => boolean | null | undefined,
  values: Values = {},
  options?: { readonly timeout?: number },
): Promise<void> {
  const limit = limitOf(options?.timeout);
  const start = Date.now();
  await page.waitForFunction(test, values, options);
  await review(page, start, limit);
}

/**
 * Waits until every face the page's text uses has loaded. Leaving the page earlier cancels a
 * load, and the cancelled request reads as a failed one. Laying the page out starts each load.
 */
async function fontsLoaded(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.body.getBoundingClientRect();
    return document.fonts.ready.then(() => undefined);
  });
}

/**
 * Whether the page draws `screen` with no part still drawing. A part such as a CV's sheet says so
 * while it draws, and the page is reviewed and shot once it is done.
 */
export const drawnWhole = ({ screen }: Readonly<Record<string, string | number>>) =>
  document.querySelector('[aria-busy="true"]') === null &&
  [...document.querySelectorAll("[data-screen]")].some(
    (one) =>
      one.getAttribute("data-screen") === screen &&
      one.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
  );

let screenOpens = 0;

/** Opens one preview page afresh and waits until it is drawn in its own fonts. */
export async function openScreen(page: Page, screen: string): Promise<void> {
  await fontsLoaded(page);
  screenOpens += 1;
  await page.goto(`applycalm://app/index.html?open=${screenOpens}#preview/${screen}`);
  await shownWhen(page, drawnWhole, { screen });
}
