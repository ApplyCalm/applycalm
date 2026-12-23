// Who gets an application's details through an agent, as the person agrees to it (ARCHITECTURE §3.7).
import type { AgentUsed } from "@applycalm/core/run-events";

/** The part of an agent that says who gets what it is told. A pick leaves out what it does not set. */
export type Told = Partial<Pick<AgentUsed, "pi" | "openCode" | "cli" | "account" | "model">>;

/**
 * The provider with the account it runs on, or through Pi and OpenCode the maker of the model. The
 * person agrees to each once for an application.
 */
export function recipientUsed({ pi, openCode, cli, account, model }: Told): string {
  const maker = model?.split("/")[0] ?? "";
  if (pi) return `pi:${maker}`;
  if (openCode) return `opencode:${maker}`;
  return cli ?? `codex:${account ?? "own"}`;
}
