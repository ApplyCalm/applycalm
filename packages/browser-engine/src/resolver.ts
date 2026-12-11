import type { Resolve } from "./guard/public.ts";

interface Resolving {
  readonly resolveHost: (
    host: string,
    options: { readonly cacheUsage: "staleAllowed" },
  ) => Promise<{ readonly endpoints: readonly { readonly address: string }[] }>;
}

/**
 * A tab session's resolver, which the tab's loads and the guard share (ARCHITECTURE §4.4). An
 * entry past its time still answers, as it is the address a page loaded a moment ago came from.
 */
export const resolverOf =
  (session: Resolving): Resolve =>
  async (host) =>
    (await session.resolveHost(host, { cacheUsage: "staleAllowed" })).endpoints.map(
      (endpoint) => endpoint.address,
    );
