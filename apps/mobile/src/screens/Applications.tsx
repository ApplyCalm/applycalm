import BriefcaseBusiness from "lucide-react-native/icons/briefcase-business";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ListShown } from "../jobs/application-list.ts";
import type { LinkView } from "../link/phone-link.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { Search } from "../parts/Search.tsx";
import { applicationList } from "../phone.ts";
import { QUIET_MS, useApplications, useComputerNow, useHeld, useLink } from "../use.ts";
import { Chips } from "./applications/Chips.tsx";
import { Groups } from "./applications/Groups.tsx";
import { type Chosen, chosenRows, joined, type Row } from "./applications/rows.ts";
import { LoadingRows } from "./LoadingRows.tsx";
import { whyOld } from "./pinned.ts";
import { AddLink } from "./start/AddLink.tsx";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

/** How many more rows a press on Show more brings. */
const PART = 60;

interface NothingShownProps {
  readonly searched: boolean;
  /** Set when only the choice above the list hides what the person searches for. */
  readonly onSearchAll: (() => void) | undefined;
}

function NothingShown({ searched, onSearchAll }: NothingShownProps) {
  const { t } = useTranslation();
  const text = !searched
    ? t("applications.noneHere")
    : onSearchAll === undefined
      ? t("applications.noMatch")
      : t("applications.noMatchHere");
  return (
    <>
      <Outside>
        <Said tone="inkMuted">{text}</Said>
      </Outside>
      {searched && onSearchAll !== undefined ? (
        <Button label={t("applications.searchAll")} onPress={onSearchAll} />
      ) : null}
    </>
  );
}

interface ListProps {
  readonly rows: readonly Row[];
  readonly now: number | undefined;
}

/** The applications under what chooses among them. */
function List({ rows, now }: ListProps) {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<Chosen>("all");
  const [typed, setTyped] = useState("");
  const [most, setMost] = useState(PART);
  const shown = chosenRows(rows, chosen, typed);
  const elsewhere = shown.length === 0 && chosenRows(rows, "all", typed).length > 0;
  return (
    <>
      <Search
        label={t("applications.search")}
        value={typed}
        onChange={(text) => {
          setTyped(text);
          setMost(PART);
        }}
      />
      <Chips
        rows={rows}
        chosen={chosen}
        onChoose={(next) => {
          setChosen(next);
          setMost(PART);
        }}
      />
      {shown.length === 0 ? (
        <NothingShown
          searched={typed.trim() !== ""}
          onSearchAll={elsewhere ? () => setChosen("all") : undefined}
        />
      ) : (
        <Groups rows={shown.slice(0, most)} now={now} />
      )}
      {shown.length > most ? (
        <Button label={t("applications.showMore")} onPress={() => setMost(most + PART)} />
      ) : null}
    </>
  );
}

function NoneYet() {
  const { t } = useTranslation();
  return (
    <Notice
      icon={BriefcaseBusiness}
      tone="link"
      title={t("applications.none")}
      help={t("applications.noneHelp")}
    />
  );
}

/** Why the computer gave no list, though the phone reaches it. */
function NoList({ trouble }: { readonly trouble: "failed" | "updateComputer" }) {
  const { t } = useTranslation();
  if (trouble === "updateComputer")
    return (
      <Notice
        icon={MonitorUp}
        tone="attention"
        title={t("settings.updateComputer")}
        help={t("applications.tooOld")}
      />
    );
  return (
    <Notice
      icon={CircleAlert}
      tone="danger"
      title={t("applications.failed")}
      help={t("applications.failedHelp")}
    >
      <Button kind="main" label={t("action.again")} onPress={applicationList.again} />
    </Notice>
  );
}

interface MayBeOldProps {
  readonly why: ReturnType<typeof whyOld>;
  readonly away: boolean;
}

/** Over the applications the phone kept from before. */
function MayBeOld({ why, away }: MayBeOldProps) {
  const { t } = useTranslation();
  if (why === undefined) return null;
  if (why === "away") return <OldBanner away={away} text={t("needs.awayShort")} />;
  return (
    <Banner icon={CircleAlert} tone="attention" text={t("applications.notGiven")}>
      <Button label={t("action.again")} onPress={applicationList.again} />
    </Banner>
  );
}

interface InsideProps {
  readonly view: Extract<LinkView, { readonly state: "paired" }>;
  readonly list: ListShown;
  readonly now: number | undefined;
}

function Inside({ view, list, now }: InsideProps) {
  const { t } = useTranslation();
  const { rows, trouble } = list;
  if (rows === undefined) {
    if (view.connection === "away") return <Away />;
    if (trouble !== undefined) return <NoList trouble={trouble} />;
    return <LoadingRows label={t("applications.loading")} />;
  }
  if (rows.length === 0) return <NoneYet />;
  return <List rows={joined(rows, { ...view, waiting: view.waiting ?? [] })} now={now} />;
}

/** Every application on the computer, to look through and open. */
export function Applications() {
  const { t } = useTranslation();
  const title = t("applications.title");
  const view = useLink();
  const paired = view.state === "paired" ? view : undefined;
  const closed = useHeld(paired !== undefined && paired.connection !== "open", QUIET_MS);
  const now = useComputerNow(closed);
  const list = useApplications();
  if (paired === undefined) return <Page large={title}>{null}</Page>;
  const { connection } = paired;
  if (isOutdated(connection))
    return (
      <Page large={title}>
        <OutdatedNotice app={connection} />
      </Page>
    );
  return (
    <Page
      large={title}
      action={<AddLink />}
      pinned={<MayBeOld why={whyOld(closed, list)} away={connection === "away"} />}
    >
      <Inside view={paired} list={list} now={now} />
    </Page>
  );
}
