// The browser profile of the pane's pages (DESIGN.md, the browser pane): its name in the toolbar and
// the choice of another in the More menu, both only once the person has more than one.
import { CircleUserRound, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, type PickerGroup, Icon, IconButton } from "@applycalm/ui";
import { type BrowserProfile, profilesOf } from "../../shared/browser-profiles.ts";
import type { ProfileCloses, ProfileGiven } from "../../shared/profile-calls.ts";
import type { Settings } from "../../shared/settings.ts";
import { isolated } from "../format.ts";
import { latestReads } from "../latest.ts";
import { useProfileName } from "../profile-name.ts";
import { ROW } from "./PointBar.tsx";

type Trouble = Exclude<ProfileGiven, "given"> | "failed";

export interface PaneProfile {
  /** Every profile, or none while there is one alone and nothing to pick. */
  readonly choices: readonly BrowserProfile[];
  readonly current: BrowserProfile | undefined;
  /** The one the person picked while a page is open, until they say yes or no. */
  readonly asked: BrowserProfile | undefined;
  /** What the change they were asked about closes. */
  readonly closes: ProfileCloses | undefined;
  readonly trouble: Trouble | undefined;
  readonly pick: (id: string) => void;
  readonly answer: (yes: boolean) => void;
  readonly dismiss: () => void;
}

/** The profile `application` is in, or, with none, the next new one's. */
export function usePaneProfile(application: string | undefined, settings: Settings): PaneProfile {
  const [id, setId] = useState<string>();
  const [asked, setAsked] = useState<{ profile: string; closes: ProfileCloses }>();
  const [trouble, setTrouble] = useState<Trouble>();
  const [reads] = useState(() => latestReads(setId));
  const read = useCallback(
    () => reads.read(() => window.applycalm.getProfileOf(application ?? null)),
    [reads, application],
  );
  // A profile removed, or a new default, in Settings can change it.
  useEffect(() => {
    if (profilesOf(settings).length > 1) read().catch(() => setTrouble("failed"));
  }, [settings, read]);
  const all = profilesOf(settings);
  const choices = all.length > 1 ? all : [];
  const tried = (step: () => Promise<Trouble | undefined>) => {
    setTrouble(undefined);
    step().then(setTrouble, (error: unknown) => {
      console.error(error);
      setTrouble("failed");
    });
  };
  const give = async (profile: string) => {
    const change = { application: application ?? null, profile };
    const given = await window.applycalm.giveProfile(change);
    await read();
    return given === "given" ? undefined : given;
  };
  const find = (wanted: string | undefined) => choices.find((one) => one.id === wanted);
  return {
    choices,
    current: find(id),
    asked: find(asked?.profile),
    closes: asked?.closes,
    trouble,
    pick: (picked) => {
      if (picked === id) return;
      tried(async () => {
        // What refuses the change says so before the person is asked about it.
        const change = await window.applycalm.getProfileChange(application ?? null);
        if (typeof change === "string") return change;
        if (change.pages === 0) return give(picked);
        setAsked({ profile: picked, closes: change });
        return undefined;
      });
    },
    answer: (yes) => {
      setAsked(undefined);
      if (yes && asked !== undefined) tried(() => give(asked.profile));
    },
    dismiss: () => setTrouble(undefined),
  };
}

/** The More menu's group of profiles, or nothing while there is one alone. */
export function useProfileGroup({ choices, current, pick }: PaneProfile): PickerGroup[] {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  if (choices.length === 0) return [];
  return [
    {
      label: t("browser.profile"),
      choices: choices.map((one) => ({ value: one.id, label: nameOf(one) })),
      selected: current?.id ?? null,
      onPick: pick,
    },
  ];
}

interface ProfileMarkProps extends Pick<PaneProfile, "current"> {
  /** The agent works, so Take control stands in the toolbar too and the name needs a wider pane. */
  readonly crowded: boolean;
}

/**
 * The profile's name, before the address its sign-ins are for. It gives way before anything else of
 * the toolbar: it is cut first, and then wraps out of sight and leaves the icon.
 */
export function ProfileMark({ current, crowded }: ProfileMarkProps) {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  if (current === undefined) return null;
  const said = t("browser.profileIs", { name: isolated(nameOf(current)) });
  return (
    <p
      data-part="browser-profile"
      title={said}
      className="ms-1 flex h-7 max-w-28 min-w-4 shrink-999 flex-wrap content-start gap-1 overflow-hidden text-small text-ink-muted"
    >
      <span className="grid h-7 place-items-center">
        <Icon icon={CircleUserRound} />
      </span>
      <span className="sr-only">{said}</span>
      <bdi
        aria-hidden
        className={`max-w-max min-w-0 grow basis-10 truncate leading-7! ${crowded ? "@max-[42rem]/toolbar:hidden" : "@max-[34rem]/toolbar:hidden"}`}
      >
        {nameOf(current)}
      </bdi>
    </p>
  );
}

/** What a change of profile does to the page on show, and to the other tabs. */
function Closes({ opens, others }: ProfileCloses) {
  const { t } = useTranslation();
  return (
    <>
      {opens === "again" ? <p>{t("browser.profileReloads")}</p> : null}
      {opens === "before" || opens === "answer" ? <p>{t("browser.profileAnswer")}</p> : null}
      {opens === "before" ? <p>{t("browser.profileBefore")}</p> : null}
      {opens === "none" ? <p>{t("browser.profileTabs")}</p> : null}
      {others && opens !== "none" ? <p>{t("browser.profileOthers")}</p> : null}
    </>
  );
}

/** What stands under the toolbar of a change of profile: its question, or why it was not made. */
export function ProfileRow({ asked, closes, trouble, answer, dismiss }: PaneProfile) {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  if (asked !== undefined && closes !== undefined) {
    const name = isolated(nameOf(asked));
    const same = closes.opens === "again";
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) answer(false);
        }}
        title={same ? t("browser.profileTitle", { name }) : t("browser.profileInstead", { name })}
        confirm={t("browser.profileYes")}
        confirmKind="main"
        cancel={t("commands.cancel")}
        onConfirm={() => answer(true)}
      >
        <Closes {...closes} />
      </ConfirmDialog>
    );
  }
  if (trouble === undefined) return null;
  const why = {
    working: t("browser.profileWorking"),
    held: t("browser.profileHeld"),
    sending: t("browser.profileSending"),
    failed: t("browser.profileFailed"),
  };
  return (
    <div data-part="profile-trouble" className={ROW}>
      <p role="alert" className="min-w-0 flex-1">
        {why[trouble]}
      </p>
      <IconButton icon={X} name={t("browser.profileDismiss")} onClick={dismiss} />
    </div>
  );
}
