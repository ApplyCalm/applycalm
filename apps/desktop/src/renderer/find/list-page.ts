// The page a list was read from, and whether the way back to it leads anywhere.
import { type Look, lookWorks, onePage } from "../../shared/find-jobs.ts";
import { stoppedEarly } from "./list-end.ts";

type Left = Pick<Look, "page" | "stage" | "goesOn" | "searched">;
type Offers = Left & Pick<Look, "problem" | "unlinked">;

const hostOf = (address: string | undefined) => URL.parse(address ?? "")?.host;

/**
 * Whether the notice of a reading that stopped early leads back to the list's page first, as the
 * browser has another at `onShow`. A press there would read that one.
 */
export function leadsBack(look: Left, onShow: string | undefined): boolean {
  const why = stoppedEarly(look);
  const { page } = look;
  if (why === undefined || page === null || lookWorks(look)) return false;
  // The person shows the next jobs there themselves, which can change the address.
  if (why === "byHand" || why === "empty") return hostOf(onShow) !== hostOf(page);
  return onShow === undefined || !URL.canParse(onShow) || !onePage(page, onShow);
}

/** Whether `look` offers to open its page, while the browser has the page at `onShow`, if any. */
export function offersPage(look: Offers, onShow: string | undefined): boolean {
  const { page, problem, unlinked } = look;
  if (page === null || page === onShow || lookWorks(look)) return false;
  // The notice over the jobs has that button, or the one that goes on from the page.
  const why = stoppedEarly(look);
  if (why === "taken" || why === "away" || why === "signIn" || leadsBack(look, onShow))
    return false;
  // The page of jobs without links is where the person opens one by hand.
  return problem !== "noList" || unlinked > 0;
}
