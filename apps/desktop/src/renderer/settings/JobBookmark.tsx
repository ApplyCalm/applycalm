import { Button, FOCUS, Icon } from "@applycalm/ui";
import { GripVertical } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { JOB_BOOKMARK } from "../../shared/job-link.ts";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/**
 * The bookmark as a link, which a browser's bookmarks bar takes with its name and its address. A
 * press here copies it, and the page's content security policy runs no such address.
 */
function BookmarkLink({ onPress }: { readonly onPress: () => void }) {
  const { t } = useTranslation();
  // React replaces an address with a script in it, and this one is meant for another program.
  const link = useCallback((part: HTMLAnchorElement | null) => {
    part?.setAttribute("href", JOB_BOOKMARK);
  }, []);
  return (
    <a
      ref={link}
      draggable
      onClick={(event) => {
        event.preventDefault();
        onPress();
      }}
      className={`inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong bg-raised px-2 text-small text-ink hover:bg-lit ${FOCUS}`}
    >
      <Icon icon={GripVertical} />
      {t("settings.jobBookmark.name")}
    </a>
  );
}

function HowToUse() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <p>{t("settings.jobBookmark.add")}</p>
      <p>{t("settings.jobBookmark.use")}</p>
    </div>
  );
}

/** The bookmark that opens a job's page here from the person's usual browser (ARCHITECTURE §9). */
export function JobBookmark() {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<boolean | undefined>(undefined);
  const copy = async () => {
    try {
      setCopied(await window.applycalm.copyJobBookmark());
    } catch {
      setCopied(false);
    }
  };
  return (
    <SettingsSection title={t("settings.jobBookmark.title")} part="job-bookmark">
      <SettingsRow
        heading="h3"
        title={t("settings.jobBookmark.label")}
        description={<HowToUse />}
        control={
          <>
            <BookmarkLink onPress={() => void copy()} />
            <Button size="small" onClick={() => void copy()}>
              {t("settings.jobBookmark.copy")}
            </Button>
          </>
        }
      >
        {copied === undefined ? null : (
          <p
            role={copied ? "status" : "alert"}
            className={`text-small ${copied ? "text-ink-muted" : "text-danger"}`}
          >
            {copied ? t("settings.jobBookmark.copied") : t("settings.jobBookmark.copyFailed")}
          </p>
        )}
      </SettingsRow>
    </SettingsSection>
  );
}
