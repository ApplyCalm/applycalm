// What each provider of the agent menu offers now, read for a helper that names it (ARCHITECTURE
// §3.7). Each read is its own, so none moves the lists the agent menu holds.
import type { BrowserWindow } from "electron";
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { inspectPi } from "@applycalm/harness-bridge/pi/harness";
import { Effect } from "effect";
import { parsePiModels } from "../shared/settings.ts";
import { codexDestination } from "./codex-destination.ts";
import { overviewOf } from "./codex-overview.ts";
import type { HelperSessions } from "./helper-session.ts";
import {
  codexRecipient,
  type HelperModel,
  type TargetSources,
  typedRecipient,
} from "./helper-targets.ts";
import { offeredModels } from "./offered-models.ts";
import { openCodeModels } from "./opencode.ts";
import type { ToolReading } from "./own-tools.ts";
import { piSetup } from "./pi-catalog.ts";
import { harnessOf } from "./run-agent.ts";
import { serveSettingsInfo, type SettingsInfoServices } from "./settings-ipc.ts";

type Services = SettingsInfoServices;
/** The services with the tools read through one setup. */
type Through = Omit<Services, "tools"> & { readonly tools: ToolReading };

async function codexModels(services: Services, account: string | null): Promise<HelperModel[]> {
  const { inspecting } = services.signIns;
  const found = await inspecting.inTurn(() => overviewOf(services, account));
  if (found.state !== "ready") throw new Error(`Codex is ${found.state}`);
  return found.models.map(({ id, efforts }) => ({ id, efforts, own: id === found.ownModel }));
}

async function piModels(services: Through): Promise<HelperModel[]> {
  const setup = piSetup(services);
  if (setup === undefined) throw new Error("Pi is missing");
  const check = inspectPi(setup, services.piKeys, services.runsDir);
  const models = parsePiModels(await Effect.runPromise(check, { signal: services.quitting }));
  return models.map(({ id, reasoningEfforts }) => ({ id, efforts: reasoningEfforts }));
}

/** The levels of a model whose provider need not name any. */
const levelsOf = ({ id, reasoningEfforts = [] }: LeveledModel): HelperModel => ({
  id,
  efforts: reasoningEfforts,
});
interface LeveledModel {
  readonly id: string;
  readonly reasoningEfforts?: readonly string[] | undefined;
}

type Catalogs = Pick<TargetSources, "cliFound" | "models"> &
  Pick<HelperSessions["providers"], "recipient">;

function helperCatalogs(services: Services): Catalogs {
  const { cliCatalog, quitting } = services;
  return {
    recipient: async (agent, stopped) => {
      const provider = harnessOf(agent);
      if (provider !== "codex")
        return typedRecipient(agent, services.tools.for(agent.account).startMark(provider));
      return codexRecipient(agent, await codexDestination(services, agent.account, stopped));
    },
    cliFound: () => cliCatalog.found(services, services.settings()),
    models: async (provider, account) => {
      if (provider === "codex") return codexModels(services, account);
      const through = { ...services, tools: services.tools.for(account) };
      if (provider === "pi") return piModels(through);
      if (isCliProvider(provider)) {
        const { state, models } = await cliCatalog.read(services, quitting, {
          provider,
          ...(account === null ? {} : { account }),
        });
        if (state !== "models") throw new Error(`${provider} is ${state}`);
        return models.map(levelsOf);
      }
      return (await openCodeModels(through, "direct", quitting)).map(levelsOf);
    },
  };
}

/** Serves what Settings says of each provider, which a helper's choice of one reads too. */
export function serveProviders(window: BrowserWindow, services: Services) {
  const catalogs = helperCatalogs(services);
  return {
    endVendors: serveSettingsInfo(window, services),
    targets: { settings: services.settings, ...catalogs },
    offered: offeredModels(services.known.now, catalogs.models),
  };
}
