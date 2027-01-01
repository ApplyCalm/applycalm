// What the buttons of a question's and a site's card do. In this computer's applications they are
// the run's own (run-actions.ts). An application of another computer gives them in their place.
import { createContext, useContext } from "react";
import type { PictureRefusal } from "../../shared/job-pictures.ts";
import { type RunActions, useRunActions } from "./run-actions.ts";

/** The other computer did not take the press. The page says so, and the card takes another one. */
type NotTaken = "notTaken";

export interface CardActions extends Pick<
  RunActions,
  "answerSite" | "openAskedSite" | "attach" | "openPreview"
> {
  readonly answerQuestion: (
    ...given: Parameters<RunActions["answerQuestion"]>
  ) => Promise<PictureRefusal | NotTaken | undefined>;
  readonly leaveBlank: (number: number) => Promise<NotTaken | void>;
  readonly answerChoice: (
    ...given: Parameters<RunActions["answerChoice"]>
  ) => Promise<NotTaken | void>;
}

export const CardActionsContext = createContext<CardActions | undefined>(undefined);

export function useCardActions(): CardActions | undefined {
  const run = useRunActions();
  return useContext(CardActionsContext) ?? run;
}
