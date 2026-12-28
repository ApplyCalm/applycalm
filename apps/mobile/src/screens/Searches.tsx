import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import SearchCheck from "lucide-react-native/icons/search-check";
import { useTranslation } from "react-i18next";
import type { LooksShown } from "../finds/look-list.ts";
import type { Connection } from "../link/phone-link.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { lookList } from "../phone.ts";
import type { Screens } from "../screens.ts";
import { QUIET_MS, useHeld, useLink, useLooks } from "../use.ts";
import { LookRow } from "./finds/LookRow.tsx";
import { LoadingRows } from "./LoadingRows.tsx";
import { whyOld } from "./pinned.ts";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

/** The computer is from before the searches could be shown on a phone. */
export function SearchesTooOld() {
  const { t } = useTranslation();
  return (
    <Notice
      icon={MonitorUp}
      tone="attention"
      title={t("settings.updateComputer")}
      help={t("finds.tooOld")}
    />
  );
}

interface InsideProps {
  readonly connection: Connection;
  readonly list: LooksShown;
}

/** Over the searches the phone has from before. */
function MayBeOld({ connection, list }: InsideProps) {
  const { t } = useTranslation();
  const why = whyOld(useHeld(connection !== "open", QUIET_MS), list);
  if (why === undefined) return null;
  if (why === "away") return <OldBanner away={connection === "away"} text={t("needs.awayShort")} />;
  return (
    <Banner icon={CircleAlert} tone="attention" text={t("finds.notGiven")}>
      <Button label={t("action.again")} onPress={lookList.again} />
    </Banner>
  );
}

function Inside({
  connection,
  list: { rows, trouble },
  onOpen,
}: InsideProps & { readonly onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  if (rows === undefined) {
    if (connection === "away") return <Away />;
    if (trouble === "updateComputer") return <SearchesTooOld />;
    if (trouble === undefined) return <LoadingRows label={t("finds.loading")} />;
    return (
      <Notice
        icon={CircleAlert}
        tone="danger"
        title={t("finds.listFailed")}
        help={t("finds.failedHelp")}
      >
        <Button kind="main" label={t("action.again")} onPress={lookList.again} />
      </Notice>
    );
  }
  if (rows.length === 0)
    return (
      <Notice icon={SearchCheck} tone="link" title={t("finds.none")} help={t("finds.noneHelp")} />
    );
  return (
    <Card note={t("finds.addThere")}>
      {rows.map((look) => (
        <LookRow key={look.id} look={look} onOpen={() => onOpen(look.id)} />
      ))}
    </Card>
  );
}

/** The person's searches for jobs, to look through and open. */
export function Searches({ navigation }: NativeStackScreenProps<Screens, "searches">) {
  const view = useLink();
  const list = useLooks();
  const connection = view.state === "paired" ? view.connection : "away";
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  return (
    <Page pinned={<MayBeOld {...{ connection, list }} />}>
      <Inside
        {...{ connection, list }}
        onOpen={(id) => navigation.navigate("foundJobs", { search: id })}
      />
    </Page>
  );
}
