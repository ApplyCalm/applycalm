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
export type SitesView =
  | {
      readonly sites: readonly ConfirmedSite[];
      /** The sites whose lists of jobs the person let the AI read. */
      readonly lists: readonly string[];
    }
  | { readonly failed: "load" };

interface SitesProps {
  /** Undefined until the first read answers. */
  readonly view: SitesView | undefined;
  readonly onRevoke: (id: string) => void;
  readonly onForget: (site: string) => void;
  readonly revokeFailed: boolean;
  /** Reads the sites once more, after a read that failed. */
  readonly onReadAgain: () => Promise<void>;
}

interface SiteRowProps {
  readonly domain: string;
  readonly about: ReactNode;
  readonly onRemove: () => void;
}

function SiteRow({ domain, about, onRemove }: SiteRowProps) {
  const { t } = useTranslation();
  const name = <bdi dir="ltr">{domain}</bdi>;
  return (
    <SettingsRow
      heading="h3"
      title={name}
      description={about}
      control={
        <Button size="small" onClick={onRemove}>
          {t("settings.sites.revoke")}
        </Button>
      }
    />
  );
}

/** What the person confirmed the site for. */
function aboutSite({ company, roleTitle }: ConfirmedSite): ReactNode {
  const about = [company, roleTitle].filter(Boolean).join(" — ");
  return about === "" ? undefined : <ContentText>{about}</ContentText>;
}

function SiteRows({
  view,
  onRevoke,
  onForget,
  onReadAgain,
}: Omit<SitesProps, "revokeFailed" | "view"> & { readonly view: SitesView }) {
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
  if (view.sites.length + view.lists.length === 0)
    return <p className="px-4 py-3 text-body text-ink-muted">{t("settings.sites.none")}</p>;
  return (
    <>
      {view.sites.map((site) => (
        <SiteRow
          key={site.id}
          domain={site.domain}
          about={aboutSite(site)}
          onRemove={() => onRevoke(site.id)}
        />
      ))}
      {view.lists.map((site) => (
        <SiteRow
          key={site}
          domain={site}
          about={t("settings.sites.lists")}
          onRemove={() => onForget(site)}
        />
      ))}
    </>
  );
}

/** The sites the person confirmed, each with its Remove. */
export function Sites({ view, revokeFailed, ...calls }: SitesProps) {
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
      part="confirmed-sites"
    >
      <SiteRows view={view} {...calls} />
    </SettingsSection>
  );
}

async function readSites(): Promise<SitesView> {
  try {
    const [sites, lists] = await Promise.all([
      window.applycalm.listConfirmedSites(),
      window.applycalm.listSites(),
    ]);
    return { sites, lists };
  } catch {
    return { failed: "load" };
  }
}

/** The person's confirmed sites, read from the app, and read again after each Remove. */
export function LiveSites() {
  const [view, setView] = useState<SitesView | undefined>(undefined);
  const [revokeFailed, setRevokeFailed] = useState(false);
  const read = view !== undefined;
  // The card of a site links to this part of the page.
  useEffect(() => {
    if (!read || !location.hash.endsWith("/browser/sites")) return;
    document.querySelector("[data-part=confirmed-sites]")?.scrollIntoView({ block: "start" });
  }, [read]);
  const reads = useRef(latestReads(setView));
  useEffect(() => {
    const reader = latestReads(setView);
    reads.current = reader;
    void reader.read(readSites);
    return () => reader.stop();
  }, []);
  const remove = useCallback((removed: Promise<void>) => {
    setRevokeFailed(false);
    void (async () => {
      try {
        await removed;
        await reads.current.read(readSites);
      } catch {
        setRevokeFailed(true);
      }
    })();
  }, []);
  const again = useCallback(() => reads.current.read(readSites), []);
  return (
    <Sites
      view={view}
      onRevoke={(id) => remove(window.applycalm.revokeConfirmedSite(id))}
      onForget={(site) => remove(window.applycalm.forgetSite(site))}
      revokeFailed={revokeFailed}
      onReadAgain={again}
    />
  );
}

interface BrowserSettingsProps {
  readonly state: SettingsState;
  /** What an organisation set and the confirmed sites: the app's own, or the preview's made-up ones. */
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
 * usual one, what an organisation set, and the confirmed sites.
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
