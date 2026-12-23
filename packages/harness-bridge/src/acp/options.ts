// What a session of the Agent Client Protocol lets its client choose.
import type * as acp from "@agentclientprotocol/sdk";

export function choices(options: acp.SessionConfigSelectOptions) {
  return options.flatMap((item) => ("value" in item ? [item] : item.options));
}

export type Options = acp.NewSessionResponse["configOptions"];

/** The option `id` of the session, when it is a list to choose from. */
export function listOf(options: Options, id: string | undefined) {
  const found = options?.find((option) => option.id === id);
  return found?.type === "select" ? found : undefined;
}

// OpenCode adds its own way to choose no level to each list. An empty choice already does that.
export const levelsOf = (options: Options, id: string | undefined) =>
  choices(listOf(options, id)?.options ?? []).flatMap(({ value }) =>
    value === "default" ? [] : [value],
  );
