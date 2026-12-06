import {
  shownEffort,
  shownSpeed,
  type Speed,
  STANDARD_SPEED,
} from "@applycalm/harness-bridge/codex/traits";
import type { CodexOverview } from "../../../shared/settings-info.ts";

export interface EffortRow {
  readonly efforts: readonly string[];
  readonly selected: string;
  readonly modelDefault: string | null;
}

export interface SpeedRow {
  /** Standard first, then the speeds the model offers. */
  readonly speeds: readonly Speed[];
  readonly selected: string;
}

export interface TraitRows {
  readonly effort: EffortRow | null;
  readonly speed: SpeedRow | null;
}

interface SavedTraits {
  readonly effort?: string | undefined;
  readonly serviceTier?: string | undefined;
}

/**
 * The Reasoning and Speed rows of the model Codex runs, each showing what a run uses, by the same
 * reading the run makes. A model that offers neither has neither row.
 */
export function traitRows(overview: CodexOverview, saved: SavedTraits): TraitRows {
  const model = overview.models.find((item) => item.id === overview.activeModel);
  if (model === undefined) return { effort: null, speed: null };
  const effort = shownEffort(model, saved.effort, overview.configuredEffort);
  return {
    effort:
      effort === null
        ? null
        : { efforts: model.efforts, selected: effort, modelDefault: model.defaultEffort },
    speed:
      model.speeds.length === 0
        ? null
        : {
            speeds: [{ id: STANDARD_SPEED, name: STANDARD_SPEED }, ...model.speeds],
            selected: shownSpeed(model, saved.serviceTier, overview.configuredServiceTier),
          },
  };
}
