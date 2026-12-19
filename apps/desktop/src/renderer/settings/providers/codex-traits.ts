import {
  shownEffort,
  shownSpeed,
  type Speed,
  STANDARD_SPEED,
} from "@applycalm/harness-bridge/codex/traits";
import type { CodexOverview } from "../../../shared/settings-info.ts";

export interface EffortRow {
  readonly piDefault?: true;
  readonly efforts: readonly string[];
  /** The effort a run uses, or null when nothing names one and Codex uses its own. */
  readonly selected: string | null;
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
  return {
    effort:
      model.efforts.length === 0
        ? null
        : {
            efforts: model.efforts,
            selected: shownEffort(model, saved.effort, overview.configuredEffort),
            modelDefault: model.defaultEffort,
          },
    speed:
      model.speeds.length === 0
        ? null
        : {
            speeds: [{ id: STANDARD_SPEED, name: STANDARD_SPEED }, ...model.speeds],
            selected: shownSpeed(model, saved.serviceTier, overview.configuredServiceTier),
          },
  };
}
