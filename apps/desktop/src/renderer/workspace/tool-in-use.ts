// The agent in use when it is not Codex, and what its own tool says of its model's levels.
import type { ListedModel } from "@applycalm/harness-bridge/harness";
import type { Agent } from "../../shared/job.ts";
import type { ProviderId } from "../../shared/providers.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import type { CliPicker } from "./cli-picker.ts";

type Models = readonly ListedModel[] | undefined;

interface DirectLists {
  readonly pi: Models;
  readonly piStatus: CodexView | undefined;
  readonly openCode: Models;
  readonly openCodeStatus: CodexView | undefined;
}

interface ToolInUse {
  readonly provider: ProviderId;
  /** The part of a pick that names this tool. */
  readonly source: Partial<Agent>;
  /** The model in use, once the tool's list names it. */
  readonly model: ListedModel | undefined;
  readonly status: CodexView | undefined;
}

export function toolInUse(
  { cli, pi, openCode, model: id }: Agent,
  { viewOf }: Pick<CliPicker, "viewOf">,
  direct: DirectLists,
): ToolInUse | undefined {
  const inUse = (models: Models) => models?.find((listed) => listed.id === id);
  if (cli) {
    const view = viewOf(cli);
    const tool = { provider: cli, source: { cli } };
    return view === "loading"
      ? { ...tool, model: undefined, status: view }
      : { ...tool, model: inUse(view.models), status: undefined };
  }
  if (pi)
    return { provider: "pi", source: { pi }, model: inUse(direct.pi), status: direct.piStatus };
  if (!openCode) return undefined;
  const status = direct.openCodeStatus;
  // The list shown after a failed check is an old one, which no pick may use.
  const model = status === "failed" ? undefined : inUse(direct.openCode);
  return { provider: "opencode", source: { openCode }, model, status };
}
