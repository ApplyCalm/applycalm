import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useTranslation } from "react-i18next";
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
import { QUIET_MS, useHeld, useLink, useProfile } from "../use.ts";
import { LoadingRows } from "./LoadingRows.tsx";
import { Contact, Wishes } from "./profile/Facts.tsx";
import { NoProfile } from "./profile/NoProfile.tsx";
import { Certifications, Jobs, Others, Studies } from "./profile/Work.tsx";
import { isOutdated, OldBanner, OutdatedBanner } from "./Unreached.tsx";

interface DoneProps {
  readonly told: FormDone;
  /** Opens one CV, or the list of them. */
  readonly onCvs: (id: string | undefined) => void;
}

/** What a form did, and which CVs send ApplyCalm's PDF from then on, with the way to them. */
function Done({ told: { how, stopped }, onCvs }: DoneProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const [cv, ...others] = stopped;
  const text = how === "saved" ? t("cvs.told.saved") : t("profile.told.removed");
  const names = joined(
    stopped.map(({ name }) => name),
    language,
  );
  const one = others.length === 0 ? cv : undefined;
  return (
    <Banner
      icon={CircleCheck}
      tone="success"
      text={cv === undefined ? text : `${text} ${t("profile.told.stopped", { names })}`}
      onClose={myProfile.heard}
    >
      {cv === undefined ? null : (
        <Button
          label={
            one === undefined ? t("cvs.back") : t("profile.openCv", { name: isolated(one.name) })
          }
          onPress={() => onCvs(one?.id)}
        />
      )}
    </Banner>
  );
}

interface PinnedProps extends Pick<DoneProps, "onCvs"> {
  readonly now: ProfileShown;
}

/** What a form did, and why the profile on show may be old. */
function Pinned({ now: { profile, trouble, told }, onCvs }: PinnedProps) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const done = told === undefined ? null : <Done {...{ told, onCvs }} />;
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

/** The person's own profile, which every CV line and every answer is written from. */
export function Profile({ navigation }: NativeStackScreenProps<Screens, "profile">) {
  const { t } = useTranslation();
  const now = useProfile();
  const { profile, trouble, looking } = now;
  const onCvs = (id: string | undefined) => {
    myProfile.heard();
    if (id === undefined) navigation.popToTop();
    else navigation.navigate("cv", { id });
  };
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
    <Page pinnedScrolls pinned={<Pinned {...{ now, onCvs }} />}>
      <Outside>
        <Words tone="inkMuted">{nothing ? t("profile.fromCv") : t("profile.intro")}</Words>
      </Outside>
      {nothing ? (
        <Button
          label={looking ? t("profile.loading") : t("cvs.lookAgain")}
          disabled={looking}
          onPress={myProfile.again}
        />
      ) : null}
      <Contact {...{ contact, opens }} />
      <Wishes {...profile} opens={opens} />
      <Jobs {...{ jobs, opens }} />
      <Others {...{ others, opens }} />
      <Studies {...{ studies, opens }} />
      <Certifications {...{ certifications, opens }} />
    </Page>
  );
}
