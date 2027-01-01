import { type Tab, TABS } from "../tabs/tab-list.ts";
import type { Screens } from "../screens.ts";

/** These hold what the person has not saved. An application's own screens keep it for themselves. */
const HOLDS: readonly (keyof Screens)[] = ["prepareJobs", "cvEdit", "profileForm"];
const [NEEDS, ALL] = TABS;

interface Open {
  readonly key: string;
  readonly routes: readonly { readonly name: string }[];
}

/** Return to a tab only if closing the screens above it loses no drafts. */
export function toTab({ key, routes }: Open, screen: Tab) {
  if (routes.some(({ name }) => HOLDS.some((holds) => holds === name))) return undefined;
  return { type: "POP_TO", payload: { name: "tabs", params: { screen } }, target: key };
}

/** Show all applications when the phone knows that nothing waits. */
export function toList(stack: Open, waiting: readonly unknown[] | undefined) {
  return toTab(stack, waiting?.length === 0 ? ALL : NEEDS);
}
