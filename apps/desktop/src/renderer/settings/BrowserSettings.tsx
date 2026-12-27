import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ChoiceGroup, ContentText } from "@applycalm/ui";
import type { Look } from "../../shared/browser.ts";
import { choicesOf } from "../../shared/choices.ts";
import type { ConfirmedSite } from "../../shared/settings-info.ts";
import { latestReads } from "../latest.ts";
import type { SettingsState } from "../use-settings.ts";
import { BrowserProfiles } from "./BrowserProfiles.tsx";
import { ReadFailed } from "../ReadFailed.tsx";
import { SaveFailed } from "./GeneralSettings.tsx";
import { JobBookmark } from "./JobBookmark.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

/** The confirmed sites as read, or that they could not be read. */
export type SitesView = { readonly sites: readonly ConfirmedSite[] } | { readonly failed: "load" };

interface SitesProps {
  /** Undefined until the first read answers. */
  readonly view: SitesView | undefined;
  readonly onRevoke: (id: string) => void;
  readonly revokeFailed: boolean;
  /** Reads the sites once more, after a read that failed. */
  readonly onReadAgain: () => Promise<void>;
}

function SiteRow({
  site,
  onRevoke,
}: { readonly site: ConfirmedSite } & Pick<SitesProps, "onRevoke">) {
  const { t } = useTranslation();
  const about = [site.company, site.roleTitle].filter(Boolean).join(" — ");
  const domain = <bdi dir="ltr">{site.domain}</bdi>;
  return (
    <SettingsRow
      heading="h3"
      title={domain}
      description={about === "" ? undefined : <ContentText>{about}</ContentText>}
      control={
        <Button size="small" onClick={() => onRevoke(site.id)}>
          {t("settings.sites.revoke")}
        </Button>
      }
    />
  );
}

function SiteRows({
  view,
  onRevoke,
  onReadAgain,
}: Pick<SitesProps, "onRevoke" | "onReadAgain"> & { readonly view: SitesView }) {
  const { t } = useTranslation();
  if ("failed" in view)
    return (
      <ReadFailed
        small
        words={t("settings.sites.loadFailed")}
        again={onReadAgain}
        className="px-4 py-3"
      />
    );
  if (view.sites.length === 0)
    return <p className="px-4 py-3 text-body text-ink-muted">{t("settings.sites.none")}</p>;
  return view.sites.map((site) => <SiteRow key={site.id} site={site} onRevoke={onRevoke} />);
}

/** The sites the person confirmed, each with its Remove. */
export function Sites({ view, onRevoke, revokeFailed, onReadAgain }: SitesProps) {
  const { t } = useTranslation();
  if (view === undefined) return null;
  const failed = revokeFailed ? (
    <p role="alert" className="px-4 text-small text-danger">
      {t("settings.sites.revokeFailed")}
    </p>
  ) : null;
  return (
    <SettingsSection
      title={t("settings.sites.title")}
      description={t("settings.sites.description")}
      after={failed}
    >
      <SiteRows {...{ view, onRevoke, onReadAgain }} />
    </SettingsSection>
  );
}

async function readSites(): Promise<SitesView> {
  try {
    return { sites: await window.applycalm.listConfirmedSites() };
  } catch {
    return { failed: "load" };
  }
}

/** The person's confirmed sites, read from the app, and read again after each Remove. */
export function LiveSites() {
  const [view, setView] = useState<SitesView | undefined>(undefined);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const reads = useRef(latestReads(setView));
  useEffect(() => {
    const reader = latestReads(setView);
    reads.current = reader;
    void reader.read(readSites);
    return () => reader.stop();
  }, []);
  const revoke = useCallback((id: string) => {
    setRevokeFailed(false);
    void (async () => {
      try {
        await window.applycalm.revokeConfirmedSite(id);
        await reads.current.read(readSites);
      } catch {
        setRevokeFailed(true);
      }
    })();
  }, []);
  const again = useCallback(() => reads.current.read(readSites), []);
  return <Sites view={view} onRevoke={revoke} revokeFailed={revokeFailed} onReadAgain={again} />;
}

interface BrowserSettingsProps {
  readonly state: SettingsState;
  /** The confirmed sites: the person's own, or the preview's made-up ones. */
  readonly sites: ReactNode;
}

interface OnOffProps {
  readonly title: string;
  readonly description: string;
  readonly on: { readonly label: string; readonly chosen: boolean };
  readonly off: string;
  readonly onChange: (on: boolean) => void;
}

function OnOffRow({ title, description, on, off, onChange }: OnOffProps) {
  return (
    <SettingsRow
      heading="h3"
      title={title}
      description={description}
      control={
        <ChoiceGroup<"on" | "off">
          hideLabel
          label={title}
          value={on.chosen ? "on" : "off"}
          choices={[
            { value: "on", label: on.label },
            { value: "off", label: off },
          ]}
          onChange={(next) => onChange(next === "on")}
        />
      }
    />
  );
}

/**
 * Settings' Browser: the look of the pages in ApplyCalm's browser, its profiles, the bookmark for the person's
 * usual one, and the confirmed sites.
 */
export function BrowserSettings({ state, sites }: BrowserSettingsProps) {
  const { t } = useTranslation();
  const choices = choicesOf(state.settings);
  return (
    <>
      <SettingsSection title={t("settings.browser.section")} after={<SaveFailed state={state} />}>
        <SettingsRow
          heading="h3"
          title={t("settings.browserLook.label")}
          description={t("settings.browserLook.description")}
          control={
            <ChoiceGroup<Look>
              hideLabel
              label={t("settings.browserLook.label")}
              value={state.settings.browserLook ?? "system"}
              choices={[
                { value: "light", label: t("browser.lookLight") },
                { value: "dark", label: t("browser.lookDark") },
                { value: "system", label: t("browser.lookSystem") },
              ]}
              onChange={(browserLook) => state.choose({ browserLook })}
            />
          }
        />
        <OnOffRow
          title={t("settings.recordTab.label")}
          description={t("settings.recordTab.description")}
          on={{ label: t("settings.recordTab.on"), chosen: choices.recordTab }}
          off={t("settings.recordTab.off")}
          onChange={(recordTab) => state.choose({ recordTab })}
        />
        <OnOffRow
          title={t("settings.floatTab.label")}
          description={t("settings.floatTab.description")}
          on={{ label: t("settings.floatTab.on"), chosen: choices.floatTab }}
          off={t("settings.floatTab.off")}
          onChange={(floatTab) => state.choose({ floatTab })}
        />
      </SettingsSection>
      <BrowserProfiles state={state} />
      <JobBookmark />
      {sites}
    </>
  );
}
