// What the end-to-end tests of the browser's More menu share: its words in both languages, the
// page that names the colour scheme it is told, and the open menu's looks.
import type { Locator } from "playwright-core";
import { type RunningApp, shown, shownWhen } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { searchOf } from "./picker-steps.ts";

/** The words of the menu in one language of the app. */
export interface Words {
  readonly address: string;
  readonly more: string;
  readonly appearance: string;
  readonly system: string;
  readonly light: string;
  readonly dark: string;
  /** Two letters that start Light and no other look. */
  readonly typed: string;
  readonly say: Say;
}

const wordsIn = (language: "en" | "ar", typed: string): Words => {
  const say = messagesOf(language);
  return {
    address: say("browser.address"),
    more: say("browser.more"),
    appearance: say("browser.appearance"),
    system: say("browser.lookSystem"),
    light: say("browser.lookLight"),
    dark: say("browser.lookDark"),
    typed,
    say,
  };
};
export const EN = wordsIn("en", "li");
export const AR = wordsIn("ar", "فا");

/** The tab whose page says in its title which colour scheme it is told. */
export const told = (app: RunningApp, scheme: "light" | "dark"): Locator =>
  app.page.getByRole("button", { name: `Told ${scheme}`, exact: true });

/** Opens the page that names the scheme it is told, and waits until it says `scheme`. */
export async function openTold(
  app: RunningApp,
  words: Words,
  address: string,
  scheme: "light" | "dark" = "light",
): Promise<void> {
  const field = app.page.getByRole("textbox", { name: words.address });
  await field.fill(address);
  await field.press("Enter");
  await shown(told(app, scheme));
}

export const still = (app: RunningApp): Locator =>
  app.page.locator("[data-part=browser] [data-part=still]");

/** The toolbar's More, which opens a list with a search box, as every dropdown has. */
export const moreOf = (app: RunningApp, words: Words): Locator =>
  app.page.getByRole("combobox", { name: words.more, exact: true });

/** The menu's looks, under Appearance. Find on page stands over them, in no named group. */
export const looksOf = (app: RunningApp, words: Words): Locator =>
  menuOf(app).getByRole("group", { name: words.appearance, exact: true }).getByRole("option");

export const menuOf = (app: RunningApp): Locator => app.page.locator("[data-part=picker]");

/** Opens More, whose search box takes the keys, and gives its looks in the menu's order. */
export async function openLooks(app: RunningApp, words: Words): Promise<Locator> {
  await moreOf(app, words).click();
  await searchOf(app.page, words.say);
  const looks = looksOf(app, words);
  await shown(looks.first());
  return looks;
}

/** Which of the menu's looks is marked as the tab's. */
export const marked = (looks: Locator): Promise<(string | null)[]> =>
  looks.evaluateAll((items) =>
    items
      .filter((item) => item.getAttribute("aria-selected") === "true")
      .map((item) => item.textContent),
  );

/**
 * Watches the app's page until the menu draws, by the page's changes, as Playwright's own waits
 * need animation frames that a test may hold. `over` then says whether the page's picture lay
 * under it, and fails when no menu draws within `limit` ms. It is held in an object, so the watch
 * starts without waiting for it.
 */
export const watchMenu = (limit: number): { readonly over: Promise<boolean> } => ({
  over: new Promise((resolve, reject) => {
    const over = (): void => resolve(document.querySelector("[data-part=still]") !== null);
    if (document.querySelector("[data-part=picker]") !== null) {
      over();
      return;
    }
    let late = 0;
    const watch = new MutationObserver(() => {
      if (document.querySelector("[data-part=picker]") === null) return;
      watch.disconnect();
      window.clearTimeout(late);
      over();
    });
    watch.observe(document.body, { childList: true, subtree: true });
    late = window.setTimeout(() => {
      watch.disconnect();
      reject(new Error(`No menu drew within ${limit} ms`));
    }, limit);
  }),
});

/**
 * Types `keys` on More, which has the focus, all in one task of the app's page, so no picture can
 * come between them. With `frames`, the frames a test held then run, in the same task.
 */
export const typeOnMore = ({
  keys,
  frames,
}: {
  readonly keys: readonly string[];
  readonly frames: boolean;
}): void => {
  const more = document.activeElement;
  if (more?.getAttribute("data-part") !== "more") throw new Error("More does not have the focus");
  for (const key of keys)
    more.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  if (frames) dispatchEvent(new CustomEvent("frames-go", { detail: "now" }));
};

/**
 * Waits in the app's page until the focus has left More for the page itself, as Chromium moves it
 * off a part that turned inert. It reads by a timer, as a test may hold the animation frames.
 */
export const focusLeft = (limit: number): Promise<void> =>
  new Promise((resolve, reject) => {
    const deadline = performance.now() + limit;
    const check = (): void => {
      if (document.activeElement === document.body) resolve();
      else if (performance.now() > deadline)
        reject(new Error(`The focus stayed off the page for ${limit} ms`));
      else window.setTimeout(check, 10);
    };
    check();
  });

/** Whether the open menu shows `count` looks, read in the app's page. */
const showsLooks = (values: Readonly<Record<string, string | number>>): boolean =>
  document.querySelectorAll("[data-part=picker] [role=option]").length === values["count"];

/** The words of the looks the open menu shows, once it shows `count` of them. */
export async function looksShown(app: RunningApp, count: number): Promise<string[]> {
  await shownWhen(app.page, showsLooks, { count });
  return menuOf(app).getByRole("option").allInnerTexts();
}
