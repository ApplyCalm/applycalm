import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { useTranslation } from "react-i18next";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Outside } from "../parts/Outside.tsx";
import { Page } from "../parts/Page.tsx";
import { Words } from "../parts/Words.tsx";
import { myProfile } from "../phone.ts";
import type { FormOf } from "../profile/forms.ts";
import type { ProfileShown } from "../profile/my-profile.ts";
import type { Screens } from "../screens.ts";
import { QUIET_MS, useHeld, useLink, useProfile } from "../use.ts";
import { Contact, Wishes } from "./profile/Facts.tsx";
import { NoProfile } from "./profile/NoProfile.tsx";
import { Certifications, Jobs, Others, Studies } from "./profile/Work.tsx";
import { isOutdated, OldBanner, OutdatedBanner } from "./Unreached.tsx";

/** What a form did, and why the profile on show may be old. */
function Pinned({ now: { profile, trouble, told } }: { readonly now: ProfileShown }) {
  const { t } = useTranslation();
  const view = useLink();
  const connection = view.state === "paired" ? view.connection : "away";
  const closed = useHeld(connection !== "open", QUIET_MS);
  const done =
    told === undefined ? null : (
      <Banner
        icon={CircleCheck}
        tone="success"
        text={told === "saved" ? t("cvs.told.saved") : t("profile.told.removed")}
        onClose={myProfile.heard}
      />
    );
  if (profile === undefined) return done;
  if (isOutdated(connection)) return <OutdatedBanner app={connection} />;
  return (
    <>
      {closed ? <OldBanner away={connection === "away"} text={t("cvs.old")} /> : null}
      {trouble !== undefined && !closed ? (
        <Banner icon={CircleAlert} tone="attention" text={t("profile.notGiven")}>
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
  const { profile, trouble } = now;
  const opens = (of: FormOf) => navigation.navigate("profileForm", { of });
  if (profile === undefined)
    return (
      <Page>
        <NoProfile trouble={trouble} onAgain={myProfile.again} />
      </Page>
    );
  const { contact, jobs, others, studies, certifications } = profile;
  const nothing =
    contact === undefined &&
    [jobs, others, studies, certifications].every((all) => all.length === 0);
  return (
    <Page pinned={<Pinned now={now} />}>
      <Outside>
        <Words tone="inkMuted">{nothing ? t("profile.fromCv") : t("profile.intro")}</Words>
      </Outside>
      <Contact {...{ contact, opens }} />
      <Wishes {...profile} opens={opens} />
      <Jobs {...{ jobs, opens }} />
      <Others {...{ others, opens }} />
      <Studies {...{ studies, opens }} />
      <Certifications {...{ certifications, opens }} />
    </Page>
  );
}
