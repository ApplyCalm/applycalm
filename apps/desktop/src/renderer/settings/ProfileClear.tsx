// Clear data of a browser profile in Settings: the question, what keeps its pages open, and the
// clear itself (ARCHITECTURE §4.1).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@applycalm/ui";
import type { ProfileKeeps, ProfileUse } from "../../shared/profile-calls.ts";
import { isolated } from "../format.ts";
import { KeptList, Problem, SavedSites } from "./ProfileParts.tsx";

type Kept = ProfileKeeps | "failed" | undefined;

/** Asks before the data of the profile `id` goes, then clears it, or says what keeps it. */
export function useClear(id: string, onCleared: () => void) {
  /** What the person was last asked about, which the dialog still shows while it closes. */
  const [use, setUse] = useState<ProfileUse>();
  const [open, setOpen] = useState(false);
  const [runs, setRuns] = useState(false);
  const [kept, setKept] = useState<Kept>();
  const tried = (step: () => Promise<Kept>) => {
    step().then(setKept, (error: unknown) => {
      console.error(error);
      setKept("failed");
    });
  };
  return {
    use,
    open,
    runs,
    kept,
    forget: () => setKept(undefined),
    close: () => setOpen(false),
    /** Asks, unless the person pressed something else in the row before the answer came. */
    ask: (latest: () => boolean) =>
      tried(async () => {
        const now = await window.applycalm.getProfileUse(id);
        if (!latest()) return undefined;
        if (now.keeps.length > 0) return now.keeps;
        setUse(now);
        setOpen(true);
        return undefined;
      }),
    clear: () => {
      setOpen(false);
      setRuns(true);
      tried(async () => {
        try {
          const keeps = await window.applycalm.clearBrowserProfile(id);
          if (keeps.length > 0) return keeps;
          onCleared();
          return undefined;
        } finally {
          setRuns(false);
        }
      });
    },
  };
}

interface ClearDialogProps {
  readonly name: string;
  readonly clearing: ReturnType<typeof useClear>;
}

export function ClearDialog({ name, clearing: { use, open, close, clear } }: ClearDialogProps) {
  const { t } = useTranslation();
  if (use === undefined) return null;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(opens) => {
        if (!opens) close();
      }}
      title={t("settings.profiles.clearTitle", { name: isolated(name) })}
      confirm={t("settings.profiles.clear")}
      cancel={t("remove.cancel")}
      onConfirm={clear}
    >
      <p>{t("settings.profiles.removeSaved")}</p>
      <p>{t("settings.profiles.clearPages")}</p>
      <p className="text-ink-muted">{t("remove.final")}</p>
      <SavedSites sites={use.sites} />
    </ConfirmDialog>
  );
}

export function ClearKept({ kept }: { readonly kept: ProfileKeeps | "failed" }) {
  const { t } = useTranslation();
  if (kept === "failed") return <Problem>{t("settings.profiles.clearFailed")}</Problem>;
  const says = {
    working: t("settings.profiles.clearWorking"),
    held: t("settings.profiles.clearHeld"),
    sending: t("settings.profiles.clearSending"),
  };
  return (
    <KeptList
      says={t("settings.profiles.clearKept")}
      kept={kept.map((one) => ({ ...one, why: says[one.why] }))}
    />
  );
}
