// Which colour marks each setup of a provider in the agent's picker.
import { type AccountColour, colourOf } from "../shared/account-look.ts";
import { providerOfKey, type ToolKey } from "../shared/providers.ts";
import type { Settings } from "../shared/settings.ts";
import { type AddedSetups, addedTo } from "./workspace/sources.ts";

export interface Coloured extends AddedSetups {
  /** The colour of the person's own Codex, which shows beside other accounts. */
  readonly ownColour?: AccountColour | undefined;
  /** The colours of the other providers' own setups. */
  readonly ownColours?: Settings["ownColours"] | undefined;
}

/** The colour of the setup of `key`, or undefined where none tells it from another. */
export function colourIn(
  { ownColour, ownColours, ...added }: Coloured,
  key: ToolKey,
): AccountColour | undefined {
  const provider = providerOfKey(key) ?? "codex";
  const others = addedTo(added, provider);
  if (key !== provider) return colourOf(others.find(({ id }) => id === key));
  if (others.length === 0) return undefined;
  if (provider === "codex") return ownColour;
  const colour = ownColours?.[provider];
  return colour === undefined ? undefined : colourOf({ colour });
}
