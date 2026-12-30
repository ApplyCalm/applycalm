import { type Route, routesTo } from "./routes-to.ts";

interface Open {
  readonly key: string;
  readonly routes: readonly Route[];
}

/** What the navigator does to come to `application`, from the screens of the one `left` if any. It is
 * CommonActions.reset, whose own type does not fit the strict settings here. */
export const toApplication = (application: string, left?: string) => (stack: Open) => {
  const routes = routesTo(stack.routes, application, left);
  const payload = { ...stack, routes, index: routes.length - 1 };
  // Without its name, the stack of the open tab would get it, which has no such screen.
  return { type: "RESET", payload, target: stack.key };
};
