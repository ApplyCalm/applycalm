// Which site asks of a feed are about a form on Ashby, whose card says that Ashby saves each
// answer before Submit, as the owner chose on 2026-12-22. The playbooks know Ashby's addresses.
import { type Playbook, playbookFor } from "@applycalm/harness-bridge/playbooks";
import type { FeedEvent } from "../shared/job.ts";

/** Whether `address` is on Ashby, with or without the final dot of a fully written host. */
export function onAshby(playbooks: readonly Playbook[], address: string): boolean {
  const url = URL.parse(address);
  if (url === null) return false;
  url.hostname = url.hostname.replace(/\.$/, "");
  return playbookFor(playbooks, url.href)?.id === "ashby";
}

/** `events`, with each site ask marked whose address is on Ashby by one of `playbooks`. */
export const withAshbyMarked = (
  playbooks: readonly Playbook[],
  events: readonly FeedEvent[],
): FeedEvent[] =>
  events.map((event) =>
    event.kind === "site" && onAshby(playbooks, event.address) ? { ...event, ashby: true } : event,
  );
