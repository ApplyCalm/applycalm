// The press that compares the new jobs of followed employers, and why one did not begin.
import { use, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import { shownAgentOf, type StartsWith } from "../../shared/shown-agent.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { FindHereContext } from "./find-here.ts";
import { lookHash } from "./find-route.ts";
import { canLookAgain } from "./page-list.ts";
import { wishesOf } from "./wishes.ts";

export type CompareTrouble =
  | { readonly kind: "failed" | "agentChanged" | "nothingNew" }
  | { readonly kind: "busy"; readonly search: string };

/** The list of followed employers' jobs, where the question is asked beside it. */
type Beside = Pick<Look, "id" | "pages"> | undefined;

/** Compares the new jobs of `employers`, and calls `done` once that began. */
export function useCompare(look: Beside, agent: StartsWith, done: () => void) {
  const { t } = useTranslation();
  const language = useLanguage();
  const locale = useLocale();
  const address = use(PageAddressContext);
  const here = use(FindHereContext);
  const [starting, setStarting] = useState(false);
  const [trouble, setTrouble] = useState<CompareTrouble>();
  const begins = async (employers: readonly string[]): Promise<CompareTrouble | undefined> => {
    const followed = { employers, to: shownAgentOf(agent), name: t("findFollowed.listName") };
    if (look !== undefined && canLookAgain(look) && here !== undefined) {
      // Its pages open beside it, so what keeps one from being read is said there.
      done();
      here.lookAgain(look.id, followed);
      return undefined;
    }
    const { preferences } = await window.applycalm.getProfile();
    const wishes = wishesOf(preferences, { t, language, locale });
    const press = { page: null, agreed: null, more: false, again: false, skip: [] };
    const answer = await window.applycalm.lookHere({ ...press, search: null, wishes, followed });
    if (answer.kind === "busy") return answer;
    if (answer.kind !== "looking")
      return {
        kind:
          answer.kind === "refused" &&
          (answer.why === "agentChanged" || answer.why === "nothingNew")
            ? answer.why
            : "failed",
      };
    done();
    address.go(lookHash(answer.search));
    return undefined;
  };
  const press = async (employers: readonly string[]) => {
    setStarting(true);
    setTrouble(undefined);
    try {
      setTrouble(await begins(employers));
    } catch (error) {
      window.reportError(error);
      setTrouble({ kind: "failed" });
    } finally {
      setStarting(false);
    }
  };
  return { starting, trouble, press };
}
