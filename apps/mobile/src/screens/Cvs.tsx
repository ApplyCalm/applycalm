import CircleAlert from "lucide-react-native/icons/circle-alert";
import FileText from "lucide-react-native/icons/file-text";
import UserRound from "lucide-react-native/icons/user-round";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { coverOf } from "../jobs/cv-covers.ts";
import type { CvsShown, ListedCv } from "../jobs/cv-list.ts";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { AFTER_SQUARE, LinkRow, Square } from "../parts/LinkRow.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import { cvList, link } from "../phone.ts";
import type { Screens } from "../screens.ts";
import { QUIET_MS, useCovers, useCvs, useHeld, useLink } from "../use.ts";
import { useAfterInitial } from "./ApplicationRow.tsx";
import { TooOld } from "./cv/NoCv.tsx";
import { addWords } from "./cvs/add-words.ts";
import { CvRow } from "./cvs/CvRow.tsx";
import { makesNew } from "./cvs/makes-new.ts";
import { NewCvButton } from "./cvs/NewCvButton.tsx";
import { NewCvRow } from "./cvs/NewCvRow.tsx";
import { LoadingRows } from "./LoadingRows.tsx";
import { whyOld } from "./pinned.ts";
import { Away, isOutdated, OldList, OutdatedNotice } from "./Unreached.tsx";

/** The way to the facts every CV is written from. */
function ToProfile() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  return (
    <Card inset={AFTER_SQUARE}>
      <LinkRow
        strong
        mark={<Square icon={UserRound} colour="green" />}
        label={t("profile.title")}
        note={t("profile.about")}
        onPress={() => navigation.navigate("profile")}
      />
    </Card>
  );
}

function List({ rows }: { readonly rows: readonly ListedCv[] }) {
  const { t } = useTranslation();
  const inset = useAfterInitial();
  const sent = useMemo(() => rows.map((cv) => ({ id: cv.id, own: cv.sendsOwn === true })), [rows]);
  const covers = useCovers(sent);
  return (
    <>
      <Card inset={inset}>
        {rows.map((cv) => (
          <CvRow key={cv.id} cv={cv} jpeg={coverOf(covers, cv.id, cv.sendsOwn === true)} />
        ))}
      </Card>
      <Outside>
        <Words size="meta" tone="inkMuted">
          {addWords(t, { takes: link.carries("addCvOwnFile"), makes: makesNew() })}
        </Words>
      </Outside>
    </>
  );
}

/** Without a connection nobody can look again, and the line over the page offers to connect. */
function NoneYet({ connection, isOpen }: Omit<InsideProps, "list">) {
  const { t } = useTranslation();
  const help = makesNew() ? t("newCv.noneHelp") : t("cvs.noneHelp");
  return (
    <Notice icon={FileText} tone="link" title={t("cvs.none")} help={help}>
      {isOpen ? null : <NewCvButton />}
      {connection === "open" ? <Button label={t("cvs.lookAgain")} onPress={cvList.again} /> : null}
    </Notice>
  );
}

/** Why the computer gave no list, though the phone reaches it. */
function NoList({ trouble }: { readonly trouble: NonNullable<CvsShown["trouble"]> }) {
  const { t } = useTranslation();
  if (trouble === "updateComputer") return <TooOld />;
  return (
    <Notice icon={CircleAlert} tone="danger" title={t("cvs.failed")} help={t("cvs.failedHelp")}>
      <Button kind="main" label={t("action.again")} onPress={cvList.again} />
    </Notice>
  );
}

interface InsideProps {
  readonly connection: Connection;
  /** An import is under way, and the row over the list leads to it. */
  readonly isOpen: boolean;
  readonly list: CvsShown;
}

/** Over the CVs the phone has from before. */
function MayBeOld({ connection, list }: Omit<InsideProps, "isOpen">) {
  const { t } = useTranslation();
  const why = whyOld(useHeld(connection !== "open", QUIET_MS), list);
  if (why === undefined) return null;
  if (why === "away") return <OldList away={connection === "away"} />;
  return (
    <Banner icon={CircleAlert} tone="attention" text={t("applications.notGiven")}>
      <Button label={t("action.again")} onPress={cvList.again} />
    </Banner>
  );
}

function Inside({ connection, isOpen, list: { rows, trouble } }: InsideProps) {
  const { t } = useTranslation();
  if (rows !== undefined)
    return rows.length === 0 ? <NoneYet {...{ connection, isOpen }} /> : <List rows={rows} />;
  if (connection === "away") return <Away />;
  if (trouble !== undefined) return <NoList trouble={trouble} />;
  return <LoadingRows label={t("cvs.loading")} />;
}

/** The person's own CVs, to look through and open. */
export function Cvs() {
  const { t } = useTranslation();
  const view = useLink();
  const list = useCvs();
  const connection = view.state === "paired" ? view.connection : "away";
  // With no CV yet the page has the button itself, until an import is under way.
  const isOpen = view.state === "paired" && view.cvImport !== undefined;
  if (isOutdated(connection))
    return (
      <Page large={t("cvs.title")}>
        <OutdatedNotice app={connection} />
      </Page>
    );
  return (
    <Page large={t("cvs.title")} pinned={<MayBeOld {...{ connection, list }} />}>
      <ToProfile />
      {makesNew() && (list.rows?.length !== 0 || isOpen) ? <NewCvRow /> : null}
      <Inside {...{ connection, isOpen, list }} />
    </Page>
  );
}
