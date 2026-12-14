// What the live run's buttons do. The preview's drawings give none, so their buttons do nothing.
import { createContext, useContext, useState } from "react";
import type { OpenEmailResult } from "../../shared/job.ts";
import type { Status } from "../preview/model.ts";

export interface RunActions {
  /** The person's answer on the site card, about the host it showed. */
  readonly answerSite: (domain: string, confirmed: boolean) => void;
  readonly tryAgain: () => void;
  /** The person sends the run to the provider their Codex names (ARCHITECTURE §3.3). */
  readonly sendToProvider: () => void;
  /** Tailor and fill on the fit card, with the CV the person kept. */
  readonly chooseCv: (cv: string) => void;
  /** Skip on the fit card. */
  readonly skip: () => void;
  /**
   * The person's answer on question card `number`, saved for later applications when asked. It
   * fails when the answer was not kept.
   */
  readonly answerQuestion: (number: number, text: string, save: boolean) => Promise<void>;
  /** The person's Yes or No on held question card `number` (Question 79). */
  readonly answerChoice: (number: number, choice: "yes" | "no", save: boolean) => Promise<void>;
  /** The person's Mark as applied or "Move to". */
  readonly move: (status: Status) => void;
  /**
   * Review the form on the ready card: the form's tab comes on show and takes the keys. Gives
   * false when the first tab holds no form of this application, as after the app started again.
   */
  readonly reviewForm: () => Promise<boolean>;
  /** Send it on the line of the form `form` the guard held (ARCHITECTURE §4.4). */
  readonly sendHeldForm: (form: string) => void;
  /** Reveals the saved tailored CV file in the system file manager. */
  readonly showCvFile?: () => Promise<void>;
  /** Opens the saved email draft in the person's own mail app. */
  readonly openEmailDraft?: () => Promise<OpenEmailResult>;
  /** Picture `id` of a message, as an address the feed draws, or null when its file is gone. */
  readonly picture?: (id: number) => Promise<string | null>;
  /** The picture of the form run `run` handed over at its handoff `handoff`, or null when none is kept. */
  readonly formPicture?: (run: number, handoff: number) => Promise<string | null>;
}

export const RunActionsContext = createContext<RunActions | undefined>(undefined);

export const useRunActions = () => useContext(RunActionsContext);

/** The CV picked on the fit card that waits, which the header's Tailor and fill sends too. */
export interface FitPick {
  readonly picked: string | undefined;
  readonly pick: (cv: string) => void;
}

export const FitPickContext = createContext<FitPick | undefined>(undefined);

/**
 * The CV picked on the fit card, the proposed one at first. The live Workspace shares it with the
 * header, so both Tailor and fill buttons send the same CV; a drawing keeps its own.
 */
export function useFitPick(proposed: string): readonly [string, (cv: string) => void] {
  const shared = useContext(FitPickContext);
  const [own, setOwn] = useState(proposed);
  return shared === undefined ? [own, setOwn] : [shared.picked ?? proposed, shared.pick];
}
