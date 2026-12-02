// What the live run's buttons do. The preview's drawings give none, so their buttons do nothing.
import { createContext, useContext } from "react";

export interface RunActions {
  /** The person's answer on the site card, about the host it showed. */
  readonly answerSite: (domain: string, confirmed: boolean) => void;
  readonly tryAgain: () => void;
  /** The person sends the run to the provider their Codex names (ARCHITECTURE §3.3). */
  readonly sendToProvider: () => void;
}

export const RunActionsContext = createContext<RunActions | undefined>(undefined);

export const useRunActions = () => useContext(RunActionsContext);
