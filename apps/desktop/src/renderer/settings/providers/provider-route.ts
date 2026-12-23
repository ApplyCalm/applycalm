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

/** The agent that failed, in the address of the list of the others, as "settings/others/codex". */
export function failedInRoute(route: string): ProviderId | undefined {
  const parts = route.split("/");
  const at = parts.indexOf("settings");
  if (at < 0 || parts[at + 1] !== "others") return undefined;
  return PROVIDER_IDS.find((id) => id === parts[at + 2]);
}
