// A new CV from a file on this phone, from the choice of the file to the Save (ARCHITECTURE §8). The
// computer has the import, so the screen shows how far that is, also after the app was closed.
import { useNavigation, useNavigationState } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import FileQuestion from "lucide-react-native/icons/file-question-mark";
import Monitor from "lucide-react-native/icons/monitor";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { cvDesk } from "../phone.ts";
import type { Screens } from "../screens.ts";
import { type NewCvNow, useFileOnItsWay, useLink, useNewCv } from "../use.ts";
import { makesNew } from "./cvs/makes-new.ts";
import { LoadingRows } from "./LoadingRows.tsx";
import { ChooseFile } from "./new-cv/ChooseFile.tsx";
import { FileThere } from "./new-cv/FileThere.tsx";
import { NewCvPinned } from "./new-cv/NewCvPinned.tsx";
import { Reading } from "./new-cv/Reading.tsx";
import { Review } from "./new-cv/Review.tsx";
import { usePickNew } from "./new-cv/use-pick-new.ts";
import { toTab } from "./to-list.ts";
import { Away, isOutdated, OutdatedNotice } from "./Unreached.tsx";

/** The computer has files of its own in its one import, or builds a CV with the agent. */
function OtherOpen({ open }: Pick<NewCvNow, "open">) {
  const { t } = useTranslation();
  return (
    <Notice icon={Monitor} tone="attention" title={t("newCv.other")} help={t("newCv.otherHelp")}>
      <Button label={t("cvs.lookAgain")} onPress={open.again} />
    </Notice>
  );
}

/** How the import the person had here ended, when that was not by their own Save on this phone. */
function Ended({ now }: { readonly now: NewCvNow }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const toCvs = toTab(
    useNavigationState((state) => state),
    "cvsTab",
  );
  const { end, open, old } = now;
  const { picking, pick } = usePickNew(open);
  const way = useFileOnItsWay();
  if (end === undefined) return null;
  const { cv, changed } = end;
  const saved = end.how === "saved";
  const gone = changed ? t("newCv.goneChangedHelp") : t("newCv.goneHelp");
  const there = changed ? t("newCv.savedThereChangedHelp") : t("newCv.savedThereHelp");
  const back = () => {
    open.begin();
    if (toCvs === undefined) navigation.goBack();
    else navigation.dispatch(toCvs);
  };
  return (
    <Notice
      icon={saved ? CircleCheck : FileQuestion}
      tone={saved ? "success" : "inkMuted"}
      title={saved ? t("newCv.savedThere") : t("newCv.gone")}
      help={saved ? there : gone}
    >
      {cv === null ? (
        <Button
          kind="main"
          label={t("cvs.file.choose")}
          disabled={old || picking || way !== undefined}
          onPress={() => void pick()}
        />
      ) : (
        <Button
          kind="main"
          label={t("newCv.openSaved")}
          onPress={() => {
            open.begin();
            navigation.replace("cv", { id: cv });
          }}
        />
      )}
      <Button label={t("cvs.back")} onPress={back} />
    </Notice>
  );
}

/** What stands in the place of the import until the computer said how it is. */
function NotYet({ now: { trouble, open } }: { readonly now: NewCvNow }) {
  const { t } = useTranslation();
  const view = useLink();
  if (view.state === "paired" && view.connection === "away") return <Away />;
  if (trouble === undefined) return <LoadingRows label={t("newCv.loading")} />;
  return (
    <Notice
      icon={CircleAlert}
      tone="danger"
      title={t("newCv.notLoaded")}
      help={t("cvs.failedHelp")}
    >
      <Button kind="main" label={t("action.again")} onPress={open.again} />
    </Notice>
  );
}

function TooOld() {
  const { t } = useTranslation();
  return (
    <Notice
      icon={MonitorUp}
      tone="attention"
      title={t("settings.updateComputer")}
      help={t("newCv.tooOld")}
    />
  );
}

function Inside({ now }: { readonly now: NewCvNow }) {
  const { now: at, end, sending } = now;
  if (end !== undefined) return <Ended now={now} />;
  // A file on its way is this phone's own, whatever the computer has until it is there.
  if (sending === "file") return <ChooseFile now={now} />;
  if (at === undefined) return <NotYet now={now} />;
  if (at.kind === "none") return <ChooseFile now={now} />;
  if (at.kind === "other") return <OtherOpen open={now.open} />;
  if (at.kind === "file") return <FileThere now={now} at={at} />;
  // The review is a page of its own, with Save at its edge.
  return at.kind === "reading" ? <Reading now={now} at={at} /> : null;
}

/** A new CV from a file on this phone. */
export function NewCv({ navigation }: NativeStackScreenProps<Screens, "newCv">) {
  const now = useNewCv();
  const view = useLink();
  const { end, open } = now;
  const saved = end?.how === "saved" && end.here ? end.cv : null;
  useEffect(() => {
    if (saved === null) return;
    open.begin();
    cvDesk.cv(saved).made();
    navigation.replace("cv", { id: saved });
  }, [saved, open, navigation]);
  if (view.state === "paired" && isOutdated(view.connection))
    return (
      <Page>
        <OutdatedNotice app={view.connection} />
      </Page>
    );
  if (view.state === "paired" && view.connection === "open" && !makesNew())
    return (
      <Page>
        <TooOld />
      </Page>
    );
  if (now.draft !== undefined && end === undefined && now.sending !== "file")
    return <Review key={now.draft.base.import} now={now} draft={now.draft} />;
  return (
    <Page pinned={<NewCvPinned now={now} />}>
      <Inside now={now} />
    </Page>
  );
}
