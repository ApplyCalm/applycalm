// A search for jobs beside the browser (screen 2 of the design the owner approved on 2026-12-27):
// the steps to a list, then the jobs read from it, which the person ticks and starts with one yes.
import { Button } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { use, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Look } from "../../shared/find-jobs.ts";
import type { Settings } from "../../shared/settings.ts";
import { AppFrame } from "../frame/AppFrame.tsx";
import { CoveredContext } from "../frame/covered.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import { AgentPane } from "../workspace/AgentPane.tsx";
import { LiveBrowserPane } from "../workspace/LiveBrowser.tsx";
import { PageLink } from "../workspace/PageLink.tsx";
import { FIND_ROUTE, lookInRoute, NEW_LOOK } from "./find-route.ts";
import { FollowedAsk } from "./FollowedAsk.tsx";
import { ListHeader } from "./LookHead.tsx";
import { LookPane } from "./LookPane.tsx";
import { NewSteps } from "./NewSteps.tsx";
import { useLook } from "./use-looks.ts";

function Unread({ gone, again }: { readonly gone: boolean; readonly again: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <ListHeader title={t("findJobs.title")} />
      <div role="alert" className="flex flex-col items-start gap-3 px-4 pt-4">
        <p className="text-body">{gone ? t("findJobs.look.gone") : t("findJobs.look.failed")}</p>
        {gone ? (
          <PageLink to={FIND_ROUTE} words={t("findJobs.look.back")} />
        ) : (
          <Button size="small" icon={RotateCcw} onClick={again}>
            {t("findJobs.tryAgain")}
          </Button>
        )}
      </div>
    </>
  );
}

interface SavedProps {
  readonly search: string;
  readonly state: SettingsState;
  readonly cover: (covered: boolean) => void;
}

function SavedLook({ search, state, cover }: SavedProps) {
  const { now, again } = useLook(search);
  const address = use(PageAddressContext);
  const shown = useRef(false);
  const look: Look | null | undefined = now && "value" in now ? now.value : undefined;
  useEffect(() => {
    // Its page has nothing left to say once the person deleted it. An old link to it does.
    if (look === null && shown.current) address.go(`#${FIND_ROUTE}`);
    if (look) shown.current = true;
  }, [look, address]);
  if (now === undefined) return null;
  if (!look) return <Unread gone={look === null} again={again} />;
  return (
    <FollowedAsk look={look} agent={state.settings} cover={cover}>
      <LookPane look={look} state={state} cover={cover} />
    </FollowedAsk>
  );
}

function NewLook() {
  const { t } = useTranslation();
  return (
    <>
      <ListHeader title={t("findJobs.title")} />
      <div className="px-4 pt-4">
        <NewSteps list={NEW_LOOK} />
      </div>
    </>
  );
}

interface BesideProps {
  readonly settings: Settings;
  /** The search beside it, or that it is a new one. */
  readonly search: string;
  /** Whether the list's own dialog is open. */
  readonly asks: boolean;
}

/** The browser, which hides under a menu or a dialog of the frame and under the list's own. */
function Beside({ settings, search, asks }: BesideProps) {
  const covered = use(CoveredContext);
  return (
    <CoveredContext value={covered || asks}>
      <LiveBrowserPane settings={settings} list={search} />
    </CoveredContext>
  );
}

interface ListScreenProps {
  readonly route: string;
  readonly state: SettingsState;
}

/** The search `route` names. An address that names none is one no list was read for yet. */
export function ListScreen({ route, state }: ListScreenProps) {
  const search = lookInRoute(route) ?? NEW_LOOK;
  // The browser's native view would paint over the list's own dialog.
  const [asks, setAsks] = useState(false);
  return (
    <AppFrame screen={route} current="find" state={state}>
      <AgentPane>
        {search === NEW_LOOK ? (
          <NewLook />
        ) : (
          <SavedLook key={search} search={search} state={state} cover={setAsks} />
        )}
      </AgentPane>
      <Beside settings={state.settings} search={search} asks={asks} />
    </AppFrame>
  );
}
