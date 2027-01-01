// Settings' browser profiles, which keep two sign-ins of one site apart (ARCHITECTURE §4.1).
import { FIRST_PROFILE } from "@applycalm/browser-engine/profile-id";
import { Plus, Trash2 } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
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
import { ClearDialog, ClearKept, useClear } from "./ProfileClear.tsx";
import { ProfileNameDialog } from "./ProfileNameDialog.tsx";
import { KeptList, Problem, SavedSites } from "./ProfileParts.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

const OFF = "aria-disabled:text-line-strong aria-disabled:hover:bg-raised";
/** The profile whose name a dialog asks for, or a new one. */
type Naming = BrowserProfile | "new" | undefined;

/** What kept a profile: the applications at work in it, one that is done by now, or a failure. */
type Keeps = ProfileUse["atWork"] | "over" | "failed";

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
      <SavedSites sites={use.sites} />
    </ConfirmDialog>
  );
}

/** Asks what Remove would take with a profile, then removes it, or says what keeps it. */
function useRemove(profile: BrowserProfile, state: SettingsState, onRemoved: () => void) {
  const [use, setUse] = useState<ProfileUse>();
  const [open, setOpen] = useState(false);
  const [kept, setKept] = useState<Keeps>();
  const read = () => window.applycalm.getProfileUse(profile.id);
  const says = ({ atWork }: ProfileUse) => setKept(atWork.length === 0 ? undefined : atWork);
  const tried = (step: () => Promise<void>, latest?: () => boolean) => {
    step().catch((error: unknown) => {
      console.error(error);
      if (latest === undefined || latest()) setKept("failed");
    });
  };
  return {
    /** What Remove was last asked about, which its dialog still shows while it closes. */
    use,
    open,
    kept,
    ask: (latest: () => boolean) =>
      tried(async () => {
        const now = await read();
        if (!latest()) return;
        says(now);
        setUse(now);
        setOpen(now.atWork.length === 0);
      }, latest),
    close: () => setOpen(false),
    forget: () => setKept(undefined),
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
        if (busy) {
          const { atWork } = await read();
          setKept(atWork.length === 0 ? "over" : atWork);
        } else if (saved) onRemoved();
        else setKept("failed");
      });
    },
  };
}

function Kept({ kept }: { readonly kept: Keeps }) {
  const { t } = useTranslation();
  if (kept === "failed") return <Problem>{t("settings.profiles.failed")}</Problem>;
  if (kept === "over") return <Problem>{t("settings.profiles.wasInUse")}</Problem>;
  return (
    <KeptList
      says={t("settings.profiles.inUse")}
      kept={kept}
      after={t("settings.profiles.freeFirst")}
    />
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
  const id = defaultProfile(settings) === profile.id ? FIRST_PROFILE : defaultProfile(settings);
  return profilesOf(settings).find((one) => one.id === id) ?? { id: FIRST_PROFILE };
}

interface RowButtonsProps {
  readonly rename: RefObject<HTMLButtonElement | null>;
  /** Whether the profile's data is on its way out. */
  readonly clears: boolean;
  /** None for the default profile. */
  readonly onChoose: (() => void) | undefined;
  readonly onRename: () => void;
  readonly onClear: () => void;
  /** None for the first profile, which always stays. */
  readonly onRemove: (() => void) | undefined;
}

function RowButtons(props: RowButtonsProps) {
  const { rename, clears, onChoose, onRename, onClear, onRemove } = props;
  const { t } = useTranslation();
  return (
    <>
      {onChoose === undefined ? null : (
        <Button size="small" onClick={onChoose}>
          {t("settings.profiles.makeDefault")}
        </Button>
      )}
      <Button ref={rename} size="small" onClick={onRename}>
        {t("settings.profiles.rename")}
      </Button>
      {/* Not `disabled`, which would drop the focus the question gives back to it. */}
      <Button
        size="small"
        className={OFF}
        aria-disabled={clears}
        onClick={clears ? undefined : onClear}
      >
        {clears ? t("settings.profiles.clearing") : t("settings.profiles.clear")}
      </Button>
      {onRemove === undefined ? null : (
        <Button
          size="small"
          kind="remove"
          icon={Trash2}
          className={OFF}
          aria-disabled={clears}
          onClick={clears ? undefined : onRemove}
        >
          {t("settings.profiles.remove")}
        </Button>
      )}
    </>
  );
}

/**
 * Remove and Clear data of the row of `name`, and `anew`, which takes away what the row said last
 * and gives whether nothing else was pressed there since.
 */
function useAsks(
  { profile, state, onSaid }: Pick<RowProps, "profile" | "state" | "onSaid">,
  name: string,
) {
  const { t } = useTranslation();
  const removal = useRemove(profile, state, () =>
    onSaid(t("settings.profiles.removed", { name: isolated(name) })),
  );
  const clearing = useClear(profile.id, () =>
    onSaid(t("settings.profiles.cleared", { name: isolated(name) })),
  );
  const presses = useRef(0);
  const anew = () => {
    onSaid(undefined);
    removal.forget();
    clearing.forget();
    presses.current += 1;
    const mine = presses.current;
    return () => presses.current === mine;
  };
  return { removal, clearing, anew };
}

function ProfileRow({ profile, state, list, onRename, onSaid }: RowProps) {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  const rename = useRef<HTMLButtonElement>(null);
  const name = nameOf(profile);
  const title = <bdi className="wrap-anywhere">{name}</bdi>;
  const { removal, clearing, anew } = useAsks({ profile, state, onSaid }, name);
  const isDefault = defaultProfile(state.settings) === profile.id;
  const choose = async () => {
    anew();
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
        <RowButtons
          rename={rename}
          clears={clearing.runs}
          onChoose={isDefault ? undefined : () => void choose()}
          onRename={onRename}
          onClear={() => {
            clearing.ask(anew());
          }}
          onRemove={
            profile.id === FIRST_PROFILE
              ? undefined
              : () => {
                  removal.ask(anew());
                }
          }
        />
      }
    >
      {removal.kept === undefined ? null : <Kept kept={removal.kept} />}
      {clearing.kept === undefined ? null : <ClearKept kept={clearing.kept} />}
      <ClearDialog name={name} clearing={clearing} />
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
