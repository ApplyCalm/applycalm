// Which AI tools can search the web for ApplyCalm (ARCHITECTURE §3.3).
import { linkOnly, type StartsWith } from "../../shared/shown-agent.ts";
import { cliOf } from "../../shared/settings.ts";

/** Whether the AI of `agent` can search the web for pages with jobs. */
export const searchesWeb = ({ piModel, cliModel }: StartsWith): boolean =>
  !linkOnly({ ...(piModel === undefined ? {} : { pi: true as const }), cli: cliOf(cliModel) });
