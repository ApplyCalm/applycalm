import { PROVIDER_IDS, type ProviderId } from "../../../shared/providers.ts";

/**
 * The provider an address names after "settings", such as "claude" in "settings/claude", and the
 * parts after it. An address that names none shows Codex.
 */
export function providerInRoute(route: string): {
  readonly id: ProviderId;
  readonly rest: readonly string[];
} {
  const parts = route.split("/");
  const at = parts.indexOf("settings");
  const named = PROVIDER_IDS.find((candidate) => candidate === parts[at + 1]);
  if (named === undefined) return { id: "codex", rest: [] };
  return { id: named, rest: parts.slice(at + 2) };
}
