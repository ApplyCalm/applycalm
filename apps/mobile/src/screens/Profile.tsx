import { useNavigation, useNavigationState } from "@react-navigation/native";
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated, joined } from "../isolated.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import { myProfile } from "../phone.ts";
import type { FormOf } from "../profile/forms.ts";
import type { ProfileShown } from "../profile/my-profile.ts";
import type { FormDone } from "../profile/open-form.ts";
import type { Screens } from "../screens.ts";
import { useLanguage } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useLink, useProfile } from "../use.ts";
import { makesNew } from "./cvs/makes-new.ts";
import { NewCvButton } from "./cvs/NewCvButton.tsx";
import { LoadingRows } from "./LoadingRows.tsx";
import { Contact, Wishes } from "./profile/Facts.tsx";
import { NoProfile } from "./profile/NoProfile.tsx";
import { Certifications, Jobs, Others, Studies } from "./profile/Work.tsx";
import { toTab } from "./to-list.ts";
import { isOutdated, OldBanner, OutdatedBanner } from "./Unreached.tsx";

interface DoneProps {
  readonly told: FormDone;
  readonly onCv: (id: string) => void;
}

/** How many CVs the line has buttons for. It names them all. */
const MOST_CVS = 3;

function CheckFiles({ text }: { readonly text: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const stack = useNavigationState((state) => state);
  const action = toTab(stack, "cvsTab");
  const check = t("profile.told.checkFiles", { section: t("cvs.sent") });
  return (
    <Banner icon={CircleAlert} tone="attention" text={`${text} ${check}`} onClose={myProfile.heard}>
      {action === undefined ? null : (
        <Button label={t("profile.openCvs")} onPress={() => navigation.dispatch(action)} />
      )}
    </Banner>
  );
}

/** What a form did, and which CVs send ApplyCalm's PDF from then on, with the way to them. */
function Done({ told: { how, stopped }, onCv }: DoneProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const text = how === "saved" ? t("cvs.told.saved") : t("profile.told.removed");
  if (stopped === undefined) return <CheckFiles text={text} />;
  const names = joined(
    stopped.map(({ name }) => name),
    language,
  );
  return (
    <Banner
      icon={CircleCheck}
      tone="success"
      text={stopped.length === 0 ? text : `${text} ${t("profile.told.stopped", { names })}`}
      onClose={myProfile.heard}
    >
      {stopped.slice(0, MOST_CVS).map(({ id, name }) => (
        <Button
          key={id}
          label={t("profile.openCv", { name: isolated(name) })}
          onPress={() => onCv(id)}
        />
      ))}
    </Banner>
  );
}

interface PinnedProps extends Pick<DoneProps, "onCv"> {
  readonly now: ProfileShown;
}

/** What a form did, and why the profile on show may be old. */
function Pinned({ now: { profile, trouble, told }, onCv }: PinnedProps) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const done = told === undefined ? null : <Done {...{ told, onCv }} />;
  if (profile === undefined) return done;
  if (isOutdated(connection)) return <OutdatedBanner app={connection} />;
  const tooOld = trouble === "updateComputer";
  return (
    <>
      {closed ? <OldBanner away={connection === "away"} text={t("cvs.old")} /> : null}
      {trouble !== undefined && !closed ? (
        <Banner
          icon={tooOld ? MonitorUp : CircleAlert}
          tone="attention"
          text={tooOld ? t("profile.tooOld") : t("profile.notGiven")}
        >
          <Button label={t("action.again")} onPress={myProfile.again} />
        </Banner>
      ) : null}
      {done}
    </>
  );
}

/** How the page is filled in from a CV, while it has nothing. */
function Empty({ looking }: Pick<ProfileShown, "looking">) {
  const { t } = useTranslation();
  return (
    <>
      <Outside>
        <Words tone="inkMuted">{makesNew() ? t("newCv.forProfile") : t("profile.fromCv")}</Words>
      </Outside>
      <View style={{ gap: SPACE.m }}>
        <NewCvButton />
        <Button
          label={looking ? t("profile.loading") : t("cvs.lookAgain")}
          disabled={looking}
          onPress={myProfile.again}
        />
      </View>
    </>
  );
}

/** The person's own profile, which every CV line and every answer is written from. */
export function Profile({ navigation }: NativeStackScreenProps<Screens, "profile">) {
  const { t } = useTranslation();
  const now = useProfile();
  const { profile, trouble, looking } = now;
  // It opens over what is there, as a form of a CV with unsaved words can stand under this page.
  const onCv = (id: string) => navigation.navigate("cv", { id });
  useEffect(() => myProfile.heard, []);
  const opens = (of: FormOf) => navigation.navigate("profileForm", { of });
  if (profile === undefined)
    return (
      <Page>
        <NoProfile
          trouble={trouble}
          onAgain={myProfile.again}
          loading={<LoadingRows label={t("profile.loading")} />}
        />
      </Page>
    );
  const { contact, jobs, others, studies, certifications } = profile;
  const nothing =
    contact === undefined &&
    [jobs, others, studies, certifications].every((all) => all.length === 0);
  return (
    <Page pinnedScrolls pinned={<Pinned {...{ now, onCv }} />}>
      {nothing ? (
        <Empty looking={looking} />
      ) : (
        <Outside>
          <Words tone="inkMuted">{t("profile.intro")}</Words>
        </Outside>
      )}
      <Contact {...{ contact, opens }} />
      <Wishes {...profile} opens={opens} />
      <Jobs {...{ jobs, opens }} />
      <Others {...{ others, opens }} />
      <Studies {...{ studies, opens }} />
      <Certifications {...{ certifications, opens }} />
    </Page>
  );
}
