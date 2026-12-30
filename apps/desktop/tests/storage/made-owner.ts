// A tab the agent drives, with no page behind it.
import type { TabOwner } from "@applycalm/browser-engine/owner";

export function owned(): TabOwner {
  const taken = new AbortController();
  return {
    agentActs: (act) => act(),
    agentMay: () => undefined,
    toPerson: () => taken.abort(),
    isPersons: () => taken.signal.aborted,
    taken: taken.signal,
    stop: () => undefined,
  };
}
