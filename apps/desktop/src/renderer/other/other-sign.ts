// What the sidebar says beside the other computer's name.
import { working } from "@applycalm/core/phone-link/lock-screen";
import type { NavigationSign } from "@applycalm/ui";
import type { TFunction } from "i18next";
import type { OtherComputer } from "../../shared/other-computer.ts";
import { count, type Locale } from "../format.ts";
import { nameIn } from "./other-words.ts";

/** How many applications there wait for the person, or that its agent works. Nobody knows while it
 * is away. */
export function otherSign(
  t: TFunction,
  view: OtherComputer | undefined,
  locale: Locale,
): NavigationSign | undefined {
  if (view?.state !== "paired" || (view.connection !== "open" && view.connection !== "calling"))
    return undefined;
  const computer = nameIn(t, view);
  const many = view.waiting?.length ?? 0;
  if (many > 0) {
    const applications = count(many, locale);
    const words = t("other.needYou", { count: many, applications, computer });
    return { kind: "count", count: applications, words };
  }
  return working({ waiting: [], ...view }).length === 0
    ? undefined
    : { kind: "works", words: t("other.works", { computer }) };
}
