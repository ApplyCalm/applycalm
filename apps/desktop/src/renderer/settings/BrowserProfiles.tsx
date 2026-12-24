// Settings' browser profiles, which keep two sign-ins of one site apart (ARCHITECTURE §4.1).
import { Plus, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog } from "@applycalm/ui";
import {
  type BrowserProfile,
  defaultProfile,
  MOST_PROFILES,
  profilesOf,
} from "../../shared/browser-profiles.ts";
import type { ProfileUse } from "../../shared/profile-calls.ts";
import { isolated } from "../format.ts";
import { useProfileName } from "../profile-name.ts";
import type { SettingsState } from "../use-settings.ts";
import { ProfileNameDialog } from "./ProfileNameDialog.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

const FIRST = "1";
/** The profile whose name a dialog asks for, or a new one. */
type Naming = BrowserProfile | "new" | undefined;

function Problem({ children }: { readonly children: ReactNode }) {
  return (
    <p role="alert" className="text-small text-danger">
      {children}
    </p>
  );
}

/** What Remove takes with the profile called `name`, which the person reads before they choose. */
function RemoveDialog({
  name,
  use,
  onClose,
  onRemove,
}: {
  readonly name: string;
  readonly use: ProfileUse;
  readonly onClose: () => void;
  readonly onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("settings.profiles.removeTitle", { name: isolated(name) })}
      confirm={t("settings.profiles.remove")}
      cancel={t("remove.cancel")}
      onConfirm={onRemove}
    >
      <p>{t("settings.profiles.removeWhat")}</p>
      {use.sites.length === 0 ? (
        <p>{t("settings.profiles.removeNone")}</p>
      ) : (
        <div className="flex flex-col gap-1">
          <p>{t("settings.profiles.removeSites")}</p>
          <ul className="flex flex-col gap-1 ps-4 font-medium">
            {use.sites.map((site) => (
              <li key={site} className="wrap-anywhere">
                <bdi dir="ltr">{site}</bdi>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-ink-muted">{t("remove.final")}</p>
    </ConfirmDialog>
  );
}

/** Asks what Remove would take with a profile, then removes it, or says what keeps it. */
function useRemove(profile: BrowserProfile, state: SettingsState) {
  const [asked, setAsked] = useState<ProfileUse>();
  const [kept, setKept] = useState<ProfileUse["atWork"] | "failed">();
  const read = async () => {
    const use = await window.applycalm.getProfileUse(profile.id);
    setKept(use.atWork.length === 0 ? undefined : use.atWork);
    return use;
  };
  const tried = (step: () => Promise<void>) => {
    step().catch((error: unknown) => {
      console.error(error);
      setKept("failed");
    });
  };
  return {
    asked,
    kept,
    ask: () =>
      tried(async () => {
        const use = await read();
        setAsked(use.atWork.length === 0 ? use : undefined);
      }),
    close: () => setAsked(undefined),
    remove: () => {
      setAsked(undefined);
      tried(async () => {
        let busy = false;
        const saved = await state.saveWith(async () => {
          const answer = await window.applycalm.removeBrowserProfile(profile.id);
          busy = answer === "busy";
          return answer === "busy" ? undefined : answer;
        });
        // An application came to work in it since the person was asked.
        if (busy) await read();
        else if (!saved) setKept("failed");
      });
    },
  };
}

function Kept({ kept }: { readonly kept: ProfileUse["atWork"] | "failed" }) {
  const { t } = useTranslation();
  if (kept === "failed") return <Problem>{t("settings.profiles.failed")}</Problem>;
  return (
    <div role="alert" className="flex flex-col gap-1 text-small">
      <p className="text-danger">{t("settings.profiles.inUse")}</p>
      <ul className="ps-4 font-medium">
        {kept.map(({ application, name }) => (
          <li key={application} className="wrap-anywhere">
            <bdi>{name ?? t("settings.profiles.unnamed")}</bdi>
          </li>
        ))}
      </ul>
      <p className="text-ink-muted">{t("settings.profiles.freeFirst")}</p>
    </div>
  );
}

interface RowProps {
  readonly profile: BrowserProfile;
  readonly state: SettingsState;
  readonly onRename: () => void;
}

function ProfileRow({ profile, state, onRename }: RowProps) {
  const { t } = useTranslation();
  const name = useProfileName()(profile);
  const title = <bdi className="wrap-anywhere">{name}</bdi>;
  const removal = useRemove(profile, state);
  const isDefault = defaultProfile(state.settings) === profile.id;
  const choose = () => void state.saveWith(() => window.applycalm.chooseBrowserProfile(profile.id));
  return (
    <SettingsRow
      heading="h3"
      part="browser-profile"
      title={title}
      description={isDefault ? t("settings.profiles.isDefault") : undefined}
      control={
        <>
          {isDefault ? null : (
            <Button size="small" onClick={choose}>
              {t("settings.profiles.makeDefault")}
            </Button>
          )}
          <Button size="small" onClick={onRename}>
            {t("settings.profiles.rename")}
          </Button>
          {profile.id === FIRST ? null : (
            <Button size="small" kind="remove" icon={Trash2} onClick={removal.ask}>
              {t("settings.profiles.remove")}
            </Button>
          )}
        </>
      }
    >
      {removal.kept === undefined ? null : <Kept kept={removal.kept} />}
      {removal.asked === undefined ? null : (
        <RemoveDialog
          name={name}
          use={removal.asked}
          onClose={removal.close}
          onRemove={removal.remove}
        />
      )}
    </SettingsRow>
  );
}

/** The browser's profiles, with what adds, names, picks and removes one. */
export function BrowserProfiles({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const [naming, setNaming] = useState<Naming>();
  const profiles = profilesOf(state.settings);
  const full = profiles.length > MOST_PROFILES;
  return (
    <SettingsSection
      title={t("settings.profiles.title")}
      description={t("settings.profiles.description")}
      part="browser-profiles"
    >
      {profiles.map((profile) => (
        <ProfileRow
          key={profile.id}
          profile={profile}
          state={state}
          onRename={() => setNaming(profile)}
        />
      ))}
      <SettingsRow
        heading="h3"
        title={t("settings.profiles.another")}
        description={full ? t("settings.profiles.full") : t("settings.profiles.addHelp")}
        control={
          <Button size="small" icon={Plus} disabled={full} onClick={() => setNaming("new")}>
            {t("settings.profiles.add")}
          </Button>
        }
      >
        {naming === undefined ? null : (
          <ProfileNameDialog
            profile={naming === "new" ? undefined : naming}
            state={state}
            onClose={() => setNaming(undefined)}
          />
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
