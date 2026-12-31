// How a session of the Agent Client Protocol gets ApplyCalm's tool server.
import type { AcpCommand } from "../acp/client.ts";
import type { HarnessTurn } from "../harness.ts";

/** The name of ApplyCalm's agent and tool server in a locked run. */
export const AGENT = "applycalm";

/** What a session starts with: the turn's tool server by `name`, and the agent's own words. */
export const sessionOf = (
  turn: HarnessTurn | undefined,
  meta?: Record<string, unknown>,
  name = AGENT,
): NonNullable<AcpCommand["session"]> => ({
  mcpServers: turn
    ? [
        {
          type: "http" as const,
          name,
          url: turn.server.url,
          headers: [{ name: "Authorization", value: turn.server.authorization }],
        },
      ]
    : [],
  ...(meta ? { _meta: meta } : {}),
});
