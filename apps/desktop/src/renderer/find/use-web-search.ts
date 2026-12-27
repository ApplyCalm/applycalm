// The press that has the AI search the web for pages with jobs, and what went wrong with it.
import { useEffect, useRef, useState } from "react";
import type { SearchWeb } from "../../shared/find-jobs.ts";
import { lookHash } from "./find-route.ts";

export type WebTrouble =
  | { readonly kind: "failed" }
  | { readonly kind: "noWords" }
  /** Another search is still at work. */
  | { readonly kind: "busy"; readonly search: string };

export interface WebSearch {
  /**
   * Starts the search, and shows its page while the person is still where they pressed. Answers
   * whether it started.
   */
  readonly ask: (ask: SearchWeb) => Promise<boolean>;
  readonly asking: boolean;
  readonly trouble: WebTrouble | undefined;
  readonly dismiss: () => void;
}

/** What stands in the way of the search of `ask`, or its page. */
async function started(ask: SearchWeb): Promise<{ readonly page: string } | WebTrouble> {
  try {
    const answer = await window.applycalm.searchWeb(ask);
    if (answer.kind === "looking") return { page: lookHash(answer.search) };
    if (answer.kind === "busy") return answer;
    return { kind: answer.kind === "refused" && answer.why === "noWords" ? "noWords" : "failed" };
  } catch (error) {
    window.reportError(error);
    return { kind: "failed" };
  }
}

export function useWebSearch(): WebSearch {
  const [asking, setAsking] = useState(false);
  const [trouble, setTrouble] = useState<WebTrouble>();
  // Counts the presses, and once more as the page goes, so a late answer changes nothing newer.
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );
  const ask = async (search: SearchWeb) => {
    const from = location.hash;
    latest.current += 1;
    const mine = latest.current;
    setAsking(true);
    setTrouble(undefined);
    const answer = await started(search);
    if (mine !== latest.current) return false;
    setAsking(false);
    if (!("page" in answer)) {
      setTrouble(answer);
      return false;
    }
    if (location.hash === from) location.hash = answer.page;
    return true;
  };
  return { ask, asking, trouble, dismiss: () => setTrouble(undefined) };
}
