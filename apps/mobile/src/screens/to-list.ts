import { type Tab, TABS } from "../tabs/tab-list.ts";
import type { Screens } from "../screens.ts";

/** These hold what the person has not saved. An application's own screens keep it for themselves. */
const HOLDS: readonly (keyof Screens)[] = ["prepareJobs", "cvEdit", "profileForm"];
const [NEEDS, ALL] = TABS;

interface Open {
  readonly key: string;
  readonly routes: readonly { readonly name: string }[];
}

/** What the navigator does to come to the list of what waits, or nothing where that would lose
 * something. The list would be empty where the phone knows that nothing waits, so all applications
 * show there. It is StackActions.popTo, written out as in to-application.ts. */
export function toList({ key, routes }: Open, waiting: readonly unknown[] | undefined) {
  if (routes.some(({ name }) => HOLDS.some((holds) => holds === name))) return undefined;
  const screen: Tab = waiting?.length === 0 ? ALL : NEEDS;
  return { type: "POP_TO", payload: { name: "tabs", params: { screen } }, target: key };
}
