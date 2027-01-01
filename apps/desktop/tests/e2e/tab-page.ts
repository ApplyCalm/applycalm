// The page of a tab, as the DevTools connection sees it, for suites with no form to fill too.
import type { Page } from "playwright-core";
import type { RunningApp } from "./app.ts";

/** The tab's own page at `address`, once the DevTools connection sees it there. */
export function findTab(app: RunningApp, address: string): Page | undefined {
  const contexts = app.page.context().browser()?.contexts();
  return contexts?.flatMap((context) => context.pages()).find((page) => page.url() === address);
}

/** The tab's own page at `address`, as the DevTools connection sees it. */
export function tabPage(app: RunningApp, address: string): Page {
  const tab = findTab(app, address);
  if (tab === undefined) throw new Error(`No tab shows ${address}`);
  return tab;
}
