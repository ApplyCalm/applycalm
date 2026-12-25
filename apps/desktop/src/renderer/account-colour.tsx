// The colour a person gives an account or a setup, as the agent's pickers and Settings draw it. It only
// adds to the account's name, which stands beside it or is its button's.
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import type { AccountColour } from "../shared/account-look.ts";

/** Each colour's fill. The classes are written out, so Tailwind finds them. */
export const FILLS: Readonly<Record<AccountColour, string>> = {
  blue: "bg-account-blue",
  teal: "bg-account-teal",
  green: "bg-account-green",
  amber: "bg-account-amber",
  red: "bg-account-red",
  pink: "bg-account-pink",
  purple: "bg-account-purple",
};

export const colourWords = (t: TFunction): Readonly<Record<AccountColour, string>> => ({
  blue: t("settings.providers.colours.blue"),
  teal: t("settings.providers.colours.teal"),
  green: t("settings.providers.colours.green"),
  amber: t("settings.providers.colours.amber"),
  red: t("settings.providers.colours.red"),
  pink: t("settings.providers.colours.pink"),
  purple: t("settings.providers.colours.purple"),
});

interface ColourDotProps {
  readonly colour: AccountColour | undefined;
  readonly className?: string;
}

/** The account's colour as a dot beside its name, or nothing for an account with none. */
export function ColourDot({ colour, className = "" }: ColourDotProps) {
  if (colour === undefined) return null;
  return (
    <span
      aria-hidden="true"
      data-colour={colour}
      className={`inline-block size-2 shrink-0 rounded-full align-middle ${FILLS[colour]} ${className}`}
    />
  );
}

interface ColouredMarkProps {
  readonly colour: AccountColour | undefined;
  /** The provider's mark, whose corner the dot covers, so it takes no more room. */
  readonly children: ReactNode;
}

export function ColouredMark({ colour, children }: ColouredMarkProps) {
  if (colour === undefined) return children;
  return (
    <span className="relative inline-flex shrink-0">
      {children}
      <ColourDot colour={colour} className="absolute -end-0.5 -bottom-0.5" />
    </span>
  );
}
