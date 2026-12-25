// Settings' browser profiles, which keep two sign-ins of one site apart (ARCHITECTURE §4.1).
import { Plus, Trash2 } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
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
function RemoveDialog({ name, next, list, removal }: RemoveDialogProps) {
  const { t } = useTranslation();
  const { use, open, close, remove } = removal;
  const confirmed = useRef(false);
  if (use === undefined) return null;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(opens) => {
        confirmed.current = false;
        if (!opens) close();
      }}
      finalFocus={() => (confirmed.current ? (list.current ?? true) : true)}
      title={t("settings.profiles.removeTitle", { name: isolated(name) })}
      confirm={t("settings.profiles.remove")}
      cancel={t("remove.cancel")}
      onConfirm={() => {
        confirmed.current = true;
        remove();
      }}
    >
      <p>{t("settings.profiles.removeSaved")}</p>
      <p>{t("settings.profiles.removeWhat", { name: isolated(next) })}</p>
      <p className="text-ink-muted">{t("remove.final")}</p>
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
    </ConfirmDialog>
  );
}

/** Asks what Remove would take with a profile, then removes it, or says what keeps it. */
function useRemove(profile: BrowserProfile, state: SettingsState, onRemoved: () => void) {
  const [use, setUse] = useState<ProfileUse>();
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<ProfileUse["atWork"] | "failed">();
  const read = async () => {
    const now = await window.applycalm.getProfileUse(profile.id);
    setKept(now.atWork.length === 0 ? undefined : now.atWork);
    return now;
  };
  const tried = (step: () => Promise<void>) => {
    step().catch((error: unknown) => {
      console.error(error);
      setKept("failed");
    });
  };
  return {
    /** What Remove was last asked about, which its dialog still shows while it closes. */
    use,
    open,
    kept,
    ask: () =>
      tried(async () => {
        const now = await read();
        setUse(now);
        setOpen(now.atWork.length === 0);
      }),
    close: () => setOpen(false),
    remove: () => {
      setOpen(false);
      tried(async () => {
        let busy = false;
        const saved = await state.saveWith(async () => {
          const answer = await window.applycalm.removeBrowserProfile(profile.id);
          busy = answer === "busy";
          return answer === "busy" ? undefined : answer;
        });
        // An application came to work in it since the person was asked.
        if (busy) await read();
        else if (saved) onRemoved();
        else setKept("failed");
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

interface RemoveDialogProps {
  readonly name: string;
  /** What the person calls the profile its finished applications move to. */
  readonly next: string;
  readonly list: RefObject<HTMLDivElement | null>;
  readonly removal: ReturnType<typeof useRemove>;
}

interface RowProps {
  readonly profile: BrowserProfile;
  readonly state: SettingsState;
  /** The section, where the focus goes once the row is gone. */
  readonly list: RefObject<HTMLDivElement | null>;
  readonly onRename: () => void;
  /** Says what the row did, or nothing again as it begins something else. */
  readonly onSaid: (said: string | undefined) => void;
}

/** The profile the finished applications of `profile` move to once it is removed. */
function afterRemoval({ settings }: SettingsState, profile: BrowserProfile): BrowserProfile {
  const id = defaultProfile(settings) === profile.id ? FIRST : defaultProfile(settings);
  return profilesOf(settings).find((one) => one.id === id) ?? { id: FIRST };
}

function ProfileRow({ profile, state, list, onRename, onSaid }: RowProps) {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  const rename = useRef<HTMLButtonElement>(null);
  const name = nameOf(profile);
  const title = <bdi className="wrap-anywhere">{name}</bdi>;
  const removal = useRemove(profile, state, () =>
    onSaid(t("settings.profiles.removed", { name: isolated(name) })),
  );
  const isDefault = defaultProfile(state.settings) === profile.id;
  const choose = async () => {
    onSaid(undefined);
    const chosen = await state.saveWith(() => window.applycalm.chooseBrowserProfile(profile.id));
    if (!chosen) return;
    // The button pressed is gone with the choice, so the next one of the row takes the focus.
    rename.current?.focus();
    onSaid(t("settings.profiles.nowDefault", { name: isolated(name) }));
  };
  return (
    <SettingsRow
      heading="h3"
      part="browser-profile"
      title={title}
      description={isDefault ? t("settings.profiles.isDefault") : undefined}
      control={
        <>
          {isDefault ? null : (
            <Button size="small" onClick={() => void choose()}>
              {t("settings.profiles.makeDefault")}
            </Button>
          )}
          <Button ref={rename} size="small" onClick={onRename}>
            {t("settings.profiles.rename")}
          </Button>
          {profile.id === FIRST ? null : (
            <Button
              size="small"
              kind="remove"
              icon={Trash2}
              onClick={() => {
                onSaid(undefined);
                removal.ask();
              }}
            >
              {t("settings.profiles.remove")}
            </Button>
          )}
        </>
      }
    >
      {removal.kept === undefined ? null : <Kept kept={removal.kept} />}
      <RemoveDialog
        name={name}
        next={nameOf(afterRemoval(state, profile))}
        list={list}
        removal={removal}
      />
    </SettingsRow>
  );
}

/** The browser's profiles, with what adds, names, picks and removes one. */
export function BrowserProfiles({ state }: { readonly state: SettingsState }) {
  const { t } = useTranslation();
  const [naming, setNaming] = useState<Naming>();
  const [said, setSaid] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const profiles = profilesOf(state.settings);
  const full = profiles.length > MOST_PROFILES;
  const name = (what: BrowserProfile | "new") => {
    setSaid(undefined);
    setNaming(what);
  };
  return (
    // The row of a removed profile takes its button away, so the focus comes in here after it.
    <div ref={list} tabIndex={-1} className="outline-none">
      <SettingsSection
        title={t("settings.profiles.title")}
        description={t("settings.profiles.description")}
        action={
          <Button size="small" icon={Plus} disabled={full} onClick={() => name("new")}>
            {t("settings.profiles.add")}
          </Button>
        }
        after={
          <>
            {full ? (
              <p className="px-4 text-small text-ink-muted">{t("settings.profiles.full")}</p>
            ) : null}
            {/* It stands here while empty too, so a screen reader hears what comes into it. */}
            <p role="status" className="px-4 text-small text-ink-muted empty:sr-only">
              {said}
            </p>
          </>
        }
        part="browser-profiles"
      >
        {profiles.map((profile) => (
          <ProfileRow
            key={profile.id}
            profile={profile}
            state={state}
            list={list}
            onRename={() => name(profile)}
            onSaid={setSaid}
          />
        ))}
      </SettingsSection>
      {naming === undefined ? null : (
        <ProfileNameDialog
          profile={naming === "new" ? undefined : naming}
          state={state}
          onClose={() => setNaming(undefined)}
        />
      )}
    </div>
  );
}
