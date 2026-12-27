// The calls that keep an agent the person picked.
import { ipcRenderer } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { type AgentPicks, parseNewAgent } from "../shared/new-agent.ts";
import { answeredTrue, done } from "./send.ts";

export const agentCalls: AgentPicks = {
  pickJobAgent: (pick) => answeredTrue(CHANNELS.pickJobAgent, pick),
  pickNewAgent: async (pick) =>
    parseNewAgent(await ipcRenderer.invoke(CHANNELS.pickNewAgent, pick)),
  pickSearchAgent: (pick) => answeredTrue(CHANNELS.pickSearchAgent, pick),
  dropSearchAgent: (search) => done(CHANNELS.dropSearchAgent, search),
};
