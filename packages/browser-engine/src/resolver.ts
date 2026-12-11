import type { Resolve } from "./guard/public.ts";

interface Resolving {
  readonly resolveHost: (
    host: string,
  ) => Promise<{ readonly endpoints: readonly { readonly address: string }[] }>;
}

/**
 * A tab session's resolver, which follows the session's rules as the tab's loads do, though it
 * keeps its answers apart from theirs (ARCHITECTURE §4.4). Only an answer still in date is used.
 */
export const resolverOf =
  (session: Resolving): Resolve =>
  async (host) =>
    (await session.resolveHost(host)).endpoints.map((endpoint) => endpoint.address);
