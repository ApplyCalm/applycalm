// The browser profile of the pane's pages (DESIGN.md, the browser pane): its name in the toolbar and
// the choice of another in the More menu, both only once the person has more than one.
import { CircleUserRound, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, type PickerGroup, Icon, IconButton } from "@applycalm/ui";
import { type BrowserProfile, profilesOf } from "../../shared/browser-profiles.ts";
import type { ProfileGiven } from "../../shared/profile-calls.ts";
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
  readonly trouble: Trouble | undefined;
  readonly pick: (id: string) => void;
  readonly answer: (yes: boolean) => void;
  readonly dismiss: () => void;
}

/** The profile `application` is in, or, with none, the next new one's. `page` says one is open. */
export function usePaneProfile(
  application: string | undefined,
  settings: Settings,
  page: boolean,
): PaneProfile {
  const [id, setId] = useState<string>();
  const [asked, setAsked] = useState<string>();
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
  const give = async (profile: string) => {
    setTrouble(undefined);
    try {
      const given = await window.applycalm.giveProfile({
        application: application ?? null,
        profile,
      });
      if (given !== "given") setTrouble(given);
      await read();
    } catch (error) {
      console.error(error);
      setTrouble("failed");
    }
  };
  const find = (wanted: string | undefined) => choices.find((one) => one.id === wanted);
  return {
    choices,
    current: find(id),
    asked: find(asked),
    trouble,
    pick: (picked) => {
      if (picked === id) return;
      if (page) setAsked(picked);
      else void give(picked);
    },
    answer: (yes) => {
      setAsked(undefined);
      if (yes && asked !== undefined) void give(asked);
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

/** The profile's name, before the address its sign-ins are for. */
export function ProfileMark({ current }: Pick<PaneProfile, "current">) {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  if (current === undefined) return null;
  const said = t("browser.profileIs", { name: isolated(nameOf(current)) });
  return (
    <p
      data-part="browser-profile"
      title={said}
      className="ms-1 flex max-w-28 min-w-0 shrink-0 items-center gap-1 text-small text-ink-muted"
    >
      <Icon icon={CircleUserRound} />
      <span className="sr-only">{said}</span>
      <bdi aria-hidden className="truncate @max-[34rem]/toolbar:hidden">
        {nameOf(current)}
      </bdi>
    </p>
  );
}

/** What stands under the toolbar of a change of profile: its question, or why it was not made. */
export function ProfileRow({ asked, trouble, answer, dismiss }: PaneProfile) {
  const { t } = useTranslation();
  const nameOf = useProfileName();
  if (asked !== undefined) {
    const name = isolated(nameOf(asked));
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) answer(false);
        }}
        title={t("browser.profileTitle", { name })}
        confirm={t("browser.profileYes")}
        confirmKind="main"
        cancel={t("commands.cancel")}
        onConfirm={() => answer(true)}
      >
        <p>{t("browser.profileReloads")}</p>
      </ConfirmDialog>
    );
  }
  if (trouble === undefined) return null;
  const why = {
    working: t("browser.profileWorking"),
    held: t("browser.profileHeld"),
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
