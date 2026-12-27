// A pick in an agent menu that new applications and CV imports follow, so Settings change with it.
import type { ApplyCalmBridge } from "../../shared/bridge.ts";
import type { Agent } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import type { SettingsState } from "../use-settings.ts";

type Saves = Pick<SettingsState, "saveWith">;
type Calls = Pick<ApplyCalmBridge, "getSettings" | "pickNewAgent">;

const errorOf = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/**
 * Runs `pick` after every save before it, on the settings those left, then shows the settings it
 * left. A pick that fails fails here, where its menu says so, and not as a save of Settings.
 */
export async function keptPick<T>(
  { saveWith }: Saves,
  pick: (latest: Settings) => Promise<T>,
  calls: Pick<Calls, "getSettings"> = window.applycalm,
): Promise<T> {
  const ends: ({ readonly answer: T } | { readonly error: Error })[] = [];
  await saveWith(async (latest) => {
    try {
      ends.push({ answer: await pick(latest) });
      return (await calls.getSettings()).settings;
    } catch (error) {
      ends.unshift({ error: errorOf(error) });
      return undefined;
    }
  });
  const [end] = ends;
  if (end === undefined || "error" in end) throw end?.error ?? new Error("The pick was not kept.");
  return end.answer;
}

/** The agent as main takes it, without what only a page knows of it. */
export const whole = ({
  account,
  model,
  effort,
  serviceTier,
  pi,
  openCode,
  cli,
}: Agent): Agent => ({
  account,
  model,
  effort,
  serviceTier,
  ...(pi ? { pi } : {}),
  ...(openCode ? { openCode } : {}),
  ...(cli ? { cli } : {}),
});

/**
 * Keeps a pick made where no application is open, on top of the agent `shown` tells once the picks
 * before it are kept, and answers the agent after it.
 */
export const pickNewAgent = (
  state: Saves,
  shown: (latest: Settings) => Agent,
  change: Partial<Agent>,
  calls: Calls = window.applycalm,
): Promise<Agent | null> =>
  keptPick(
    state,
    (latest) => calls.pickNewAgent({ shown: whole(shown(latest)), ...change }),
    calls,
  );
