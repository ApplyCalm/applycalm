// What the CV card needs to offer "Tailor with two models" (T3_FEATURES row 36). A drawing has none.
import { createContext, useMemo } from "react";
import type { TwoModelsSite } from "../../shared/forks.ts";
import type { Agent, JobView } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import type { TwoModelsAnswer, TwoModelsAsk } from "../../shared/two-models.ts";

export interface TwoModelsOffer {
  /** The form the press confirms for the copy too, or null where the agent fills none. */
  readonly site: TwoModelsSite | null;
  /** The agent the application runs, which the first picker starts with. */
  readonly agent: Agent;
  readonly settings: Settings;
  readonly start: (ask: Omit<TwoModelsAsk, "application" | "site">) => Promise<TwoModelsAnswer>;
}

export const TwoModelsContext = createContext<TwoModelsOffer | undefined>(undefined);

/** The offer of the open application, while its CV card waits. */
export const useTwoModels = (
  view: JobView | undefined,
  settings: Settings,
): TwoModelsOffer | undefined =>
  useMemo(() => {
    if (view?.twoModels === undefined) return undefined;
    const { agent, application, twoModels } = view;
    // With its account gone, the person picks another agent in the message box first.
    if (agent.removed) return undefined;
    const { site } = twoModels;
    const shown = site && { address: site.address, board: site.board };
    return {
      site,
      agent,
      settings,
      start: (ask) =>
        window.applycalm.tailorWithTwo({ application: application.id, site: shown, ...ask }),
    };
  }, [view, settings]);
