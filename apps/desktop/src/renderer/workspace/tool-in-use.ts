// The agent in use when it is not Codex, and what its own tool says of its model's levels.
import type { ListedModel } from "@applycalm/harness-bridge/harness";
import type { Agent } from "../../shared/job.ts";
import { type ProviderId, providerOf } from "../../shared/providers.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import type { CliPicker } from "./cli-picker.ts";
import type { DirectPicker } from "./direct-picker.ts";
import { sourceOf } from "./pending-picks.ts";
import { onSetup } from "./sources.ts";

interface ToolInUse {
  readonly provider: ProviderId;
  /** The part of a pick that names this tool. */
  readonly source: Partial<Agent>;
  /** The model in use, once the tool's list names it. */
  readonly model: ListedModel | undefined;
  readonly status: CodexView | undefined;
}

export function toolInUse(
  agent: Agent,
  { viewOf }: Pick<CliPicker, "viewOf">,
  direct: Pick<DirectPicker, "piOf" | "openCodeOf">,
): ToolInUse | undefined {
  const { cli, pi, openCode } = agent;
  const inUse = (models: readonly ListedModel[] | undefined) =>
    models?.find((listed) => listed.id === agent.model);
  const source = sourceOf(agent);
  const provider = providerOf(agent);
  const setup = onSetup(source);
  if (cli) {
    const view = viewOf(source);
    const tool = { provider, source: { cli, ...setup } };
    return view === "loading"
      ? { ...tool, model: undefined, status: view }
      : { ...tool, model: inUse(view.models), status: undefined };
  }
  if (pi) {
    const { models, status } = direct.piOf(source);
    return { provider, source: { pi, ...setup }, model: inUse(models), status };
  }
  if (!openCode) return undefined;
  const { models, status } = direct.openCodeOf(source);
  // The list shown after a failed check is an old one, which no pick may use.
  const model = status === "failed" ? undefined : inUse(models);
  return { provider, source: { openCode, ...setup }, model, status };
}
