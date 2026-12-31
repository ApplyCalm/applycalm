// Sends a turn's task to an agent of the Agent Client Protocol, and the person's words into the turn.
import * as acp from "@agentclientprotocol/sdk";
import type { HarnessTurn, SearchTurn } from "../harness.ts";
import type { AcpCommand } from "./client.ts";
import { acpSteers, type Asks } from "./steer.ts";
import type { acpUsage } from "./usage.ts";

export const bounded = { stopWaitingOnCancel: true };

function content(turn: HarnessTurn | SearchTurn): acp.ContentBlock[] {
  const prompt: acp.ContentBlock[] = [{ type: "text", text: "ApplyCalm task:\n" + turn.task }];
  for (const picture of "pictures" in turn ? (turn.pictures ?? []) : [])
    prompt.push({
      type: "image",
      mimeType: `image/${picture.kind}`,
      data: Buffer.from(picture.bytes).toString("base64"),
    });
  return prompt;
}

export interface Session {
  readonly agent: acp.ClientContext;
  readonly opened: acp.NewSessionResponse;
  readonly version: string | undefined;
}

/** Sends the turn's task, and the person's words while the agent works on it. */
export function prompting(
  command: AcpCommand,
  turn: HarnessTurn | SearchTurn,
  at: Session,
  usage: ReturnType<typeof acpUsage>,
) {
  let steers: ReturnType<typeof acpSteers> | undefined;
  let working = false;
  return {
    hear(update: acp.SessionUpdate) {
      steers?.hear(update);
      // The agent can take prompts in any order, so no words go before it is at work on the task.
      if (!working) steers?.open();
      working = true;
    },
    async run(cancellationSignal: AbortSignal) {
      const { sessionId } = at.opened;
      const limits = { ...bounded, cancellationSignal };
      const ask = async (prompt: acp.ContentBlock[]) => {
        const answer = await at.agent.request(
          acp.methods.agent.session.prompt,
          { sessionId, prompt },
          limits,
        );
        usage.answered(answer);
        return answer;
      };
      // OpenCode ends its turn at a no, which has no words. It goes on once it hears them.
      const afterNo = async ({ stopReason }: acp.PromptResponse): Promise<acp.StopReason> => {
        const why = command.permits?.refused();
        if (stopReason !== "cancelled" || why === undefined) return stopReason;
        return afterNo(await ask([{ type: "text", text: why }]));
      };
      const asks: Asks = {
        prompt: (text) => ask([{ type: "text", text }]),
        request: (method, params) => at.agent.request(method, { sessionId, ...params }, limits),
      };
      const by = command.steers?.(at.version);
      if (by && "takesWords" in turn) steers = acpSteers(by, asks, turn.takesWords);
      try {
        const stopReason = await afterNo(await ask(content(turn)));
        if (stopReason !== "end_turn" || !steers) return stopReason;
        return await steers.settled();
      } finally {
        steers?.end();
      }
    },
  };
}
