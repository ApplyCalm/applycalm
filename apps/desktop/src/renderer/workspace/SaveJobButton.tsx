import { BookmarkPlus } from "lucide-react";
import { use, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@applycalm/ui";
import type { TabState } from "../../shared/browser.ts";
import { searchOfNew } from "../applications/search-route.ts";
import { useKnownSearch } from "../applications/use-known-search.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { pickSavedOn } from "./picked-here.ts";
import { canSavePage } from "./save-page.ts";
import { StandInContext } from "./stand-in.ts";

/** Saves the current tab as a job, at most one save in flight, without overriding navigation. */
export function useSaveJob(onTrouble: () => void): {
  readonly saving: boolean;
  readonly save: () => void;
} {
  const [saving, setSaving] = useState(false);
  const address = use(PageAddressContext);
  const known = useKnownSearch();
  // On a new application it starts with the agent the page names, as Send does.
  const to = use(StandInContext);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const save = useCallback(() => {
    if (inFlight.current || to === "reading") return;
    inFlight.current = true;
    setSaving(true);
    const from = address.current();
    const search = known(searchOfNew(from));
    const dropPick = pickSavedOn(from, search);
    void (async () => {
      try {
        const result = await window.applycalm.saveTabJob(search, to);
        if (result.kind === "started") dropPick();
        if (!mounted.current || address.current() !== from) return;
        if (result.kind === "started") address.go(`#workspace/${result.application}`);
      } catch {
        // A pick the menu offers no more would fail each time.
        dropPick();
        onTrouble();
      } finally {
        inFlight.current = false;
        if (mounted.current) setSaving(false);
      }
    })();
  }, [address, known, to, onTrouble]);
  return { saving: saving || to === "reading", save };
}

/** Toolbar button that saves the open job page without interrupting a working turn. */
export function SaveJobButton({
  state,
  busy,
  onTrouble,
}: {
  readonly state: TabState | undefined;
  readonly busy: boolean;
  readonly onTrouble: () => void;
}) {
  const { t } = useTranslation();
  const { saving, save } = useSaveJob(onTrouble);
  return (
    <IconButton
      icon={BookmarkPlus}
      name={t("browser.saveJob")}
      disabled={!canSavePage(state, busy) || saving}
      onClick={save}
    />
  );
}
