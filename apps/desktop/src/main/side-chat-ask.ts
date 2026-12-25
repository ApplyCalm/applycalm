// What the person asks in an application's side chat, once who receives it is still the one their
// page named (ARCHITECTURE §3.7).
import type { SideAsk, SideAsked } from "../shared/side-chat.ts";
import { recipientOf } from "./helper-targets.ts";
import { agentNamed, type PickServices } from "./job-agent.ts";
import type { JobServices } from "./job-ipc.ts";
import { storedJob } from "./stored-job.ts";

export type SideServices = PickServices & {
  readonly runs: Pick<JobServices["runs"], "sideChats">;
};

/** Asks on the model the person named with `@`, or else on the application's own agent. */
export async function askSide(
  services: SideServices,
  { application, text, agent: part, to }: SideAsk,
): Promise<SideAsked> {
  const id = Number(application);
  const { picked } = await services.workspace(storedJob(id));
  const agent = part ? await agentNamed(services, part, picked) : services.agentOf(picked);
  if (agent === undefined || agent.removed || recipientOf(agent) !== to) return "changed";
  return services.runs.sideChats.ask(id, text, agent);
}
