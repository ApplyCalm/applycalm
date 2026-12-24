import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import AppWindow from "lucide-react-native/icons/app-window";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../app.tsx";
import { endedOf, lineOf } from "../live/line.ts";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useJob, useLink, useLivePage } from "../use.ts";
import { AddressBar } from "./live/AddressBar.tsx";
import { holds } from "./application/waits.ts";
import { ControlBar } from "./live/ControlBar.tsx";
import { PagePicture } from "./live/PagePicture.tsx";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

function NoPage({ gone }: { readonly gone: boolean }) {
  const { t } = useTranslation();
  return (
    <Page>
      <Notice
        icon={AppWindow}
        tone="inkMuted"
        title={gone ? t("live.gone") : t("browser.noPage")}
        help={gone ? t("live.goneHelp") : t("live.noneHelp")}
      />
    </Page>
  );
}

/** One application's page, live from the computer, which the person can take and use. */
export function Live({ route }: NativeStackScreenProps<Screens, "live">) {
  const { t } = useTranslation();
  const colours = useColours();
  const view = useLink();
  const { application } = route.params;
  const { page, shown } = useLivePage(application);
  const { job } = useJob(application);
  const connection = view.state === "paired" ? view.connection : "away";
  const open = connection === "open";
  const closed = useHeld(!open, QUIET_MS);
  const asks = useHeld(shown.asking !== undefined, QUIET_MS);
  const empty = useHeld(shown.tabs?.length === 0, QUIET_MS);
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (shown.drawn === undefined && connection === "away")
    return (
      <Page>
        <Away />
      </Page>
    );
  if (empty) return <NoPage gone={shown.gone} />;
  const ready = open && shown.asking === undefined;
  const line = lineOf({
    ...shown,
    ready: open,
    asks,
    ended: endedOf(shown.bar),
    held: holds(job, shown.tab?.id),
    working: typeof job?.turn === "number",
  });
  return (
    <View style={{ flex: 1, backgroundColor: colours.surface }}>
      {closed ? <OldBanner away={connection === "away"} text={t("live.old")} /> : null}
      <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />
      <AddressBar {...{ page, shown }} drives={ready && shown.yours} />
      <PagePicture {...{ page, shown }} />
      <ControlBar {...{ page, shown, ready, line }} />
    </View>
  );
}
