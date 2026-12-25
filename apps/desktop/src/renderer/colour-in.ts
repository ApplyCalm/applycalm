// Which colour marks each Codex in the agent's picker.
import { type AccountColour, colourOf } from "../shared/account-look.ts";
import { type CodexAccount } from "../shared/settings.ts";

export interface Coloured {
  readonly accounts: readonly CodexAccount[];
  /** The colour of the person's own Codex, which shows beside other accounts. */
  readonly ownColour?: AccountColour | undefined;
}

/** The colour of the Codex `source` names, or undefined where none tells it from another. */
export const colourIn = ({ accounts, ownColour }: Coloured, source: string) => {
  if (source === "codex") return accounts.length === 0 ? undefined : ownColour;
  return colourOf(accounts.find(({ id }) => id === source));
};
