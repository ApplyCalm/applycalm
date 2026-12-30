// The screens that are open once the person comes to an application, whose own is open once at most.
// Two of one application would each hold what they typed there, and the older one could be sent last.
export interface Route {
  readonly name: string;
  readonly params?: object | undefined;
}

const NAME = "application";

const isOf = ({ params = {} }: Route, application: string) =>
  "application" in params && params.application === application;

/** `routes` with the screen of `application` on top, as it was where it is open already. The pages it
 * opened go, as Back from them would no longer lead to it, and so do all of the application `left`. */
export function routesTo<R extends Route>(
  routes: readonly R[],
  application: string,
  left?: string,
) {
  const open = routes.findLast((route) => route.name === NAME && isOf(route, application));
  const others = routes.filter(
    (route) => !isOf(route, application) && (left === undefined || !isOf(route, left)),
  );
  return [...others, open ?? { name: NAME, params: { application } }];
}
