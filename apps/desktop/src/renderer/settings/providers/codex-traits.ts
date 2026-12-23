import {
  shownEffort,
  shownSpeed,
  type Speed,
  STANDARD_SPEED,
} from "@applycalm/harness-bridge/codex/traits";
import type { CodexOverview } from "../../../shared/settings-info.ts";

export interface EffortRow {
  /** Whether the empty choice stands for the tool's own level. */
  readonly ownLevel?: true;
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
 * The Reasoning row of a tool that keeps a level of its own, which comes first and sends none: null
 * when the model takes no level, and undefined when nothing was read of its levels.
 */
export function toolEffortRow(
  efforts: readonly string[] | undefined,
  level: string | null | undefined,
): EffortRow | null | undefined {
  // A saved level the model lost keeps its row, so the person can change it.
  if (!level && !efforts?.length) return efforts === undefined ? undefined : null;
  return {
    ownLevel: true,
    efforts: ["", ...(efforts ?? [])],
    selected: level ?? "",
    modelDefault: null,
  };
}

/** Whether a model with these levels can run at `level`, where none is the tool's own. */
export const offersLevel = (efforts: readonly string[] | undefined, level: string | undefined) =>
  !level || !!efforts?.includes(level);

/** Whether the tool named the levels of the model and `level` is not one. Unread levels say nothing. */
export const lostLevel = (efforts: readonly string[] | undefined, level: string | undefined) =>
  efforts !== undefined && !offersLevel(efforts, level);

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
