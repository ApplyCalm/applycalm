import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ContentText } from "@applycalm/ui";
import { ExternalLink } from "lucide-react";
import type { GuidesShown, PolicyShown } from "../../shared/managed-policy.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { latestReads } from "../latest.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

interface OrganizationProps {
  readonly policy: PolicyShown;
  /** Opens the organisation's page for help, and answers whether it opened. */
  readonly onHelp: () => Promise<boolean>;
}

function HelpButton({ onHelp }: Pick<OrganizationProps, "onHelp">) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setFailed(false);
    try {
      setFailed(!(await onHelp()));
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.policy.helpFailed")}
        </p>
      ) : null}
      <Button size="small" icon={ExternalLink} onClick={() => void open()}>
        {t("settings.policy.help")}
      </Button>
    </>
  );
}

/** How many sites stand before "Show all": the file may name a thousand. */
const SHOWN = 20;

const takeFocus = (item: HTMLLIElement | null): void => item?.focus();

function SiteNames({ sites }: Pick<PolicyShown, "sites">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body text-ink">
        {(all ? sites : sites.slice(0, SHOWN)).map((site, at) => (
          // The first site that was hidden takes the keyboard from the button that showed it.
          <li
            key={site}
            ref={at === SHOWN ? takeFocus : undefined}
            tabIndex={at === SHOWN ? -1 : undefined}
            className="min-w-0 wrap-anywhere"
          >
            <bdi dir="ltr">{site}</bdi>
          </li>
        ))}
      </ul>
      {all || sites.length <= SHOWN ? null : (
        <Button size="small" className="mt-2 w-fit" onClick={() => setAll(true)}>
          {t("settings.policy.showAll", { number: count(sites.length, locale) })}
        </Button>
      )}
    </>
  );
}

/** Which of ApplyCalm's guides to job systems the AI reads, by the organisation's review. */
function GuideNames({ guides }: { readonly guides: GuidesShown }) {
  const { t } = useTranslation();
  const groups = [
    { words: t("settings.policy.guidesUsed"), names: guides.used },
    { words: t("settings.policy.guidesChanged"), names: guides.changed },
    { words: t("settings.policy.guidesOff"), names: guides.off },
  ];
  return (
    <dl className="flex flex-col gap-4">
      {groups
        .filter(({ names }) => names.length > 0)
        .map(({ words, names }) => (
          <div key={words} className="flex flex-wrap gap-x-4 gap-y-1">
            <dt className="w-full text-small text-ink-muted">{words}</dt>
            {names.map((name) => (
              <dd key={name} className="text-body text-ink">
                <bdi>{name}</bdi>
              </dd>
            ))}
          </div>
        ))}
    </dl>
  );
}

/** The organisation that set up this ApplyCalm, and the limits it set for the agent. */
export function Organization({ policy, onHelp }: OrganizationProps) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("settings.policy.title")} part="managed-policy">
      <SettingsRow
        heading="h3"
        title={<ContentText>{policy.organization}</ContentText>}
        description={t("settings.policy.description")}
        control={policy.help ? <HelpButton onHelp={onHelp} /> : undefined}
      />
      {policy.sites.length === 0 ? null : (
        <SettingsRow
          heading="h3"
          title={t("settings.policy.sites")}
          description={t("settings.policy.sitesDescription")}
        >
          <SiteNames sites={policy.sites} />
        </SettingsRow>
      )}
      {policy.guides === null ? null : (
        <SettingsRow
          heading="h3"
          title={t("settings.policy.guides")}
          description={t("settings.policy.guidesDescription")}
        >
          <GuideNames guides={policy.guides} />
        </SettingsRow>
      )}
    </SettingsSection>
  );
}

async function readPolicy(): Promise<PolicyShown | null | "failed"> {
  try {
    return await window.applycalm.managedPolicy();
  } catch {
    return "failed";
  }
}

/** The organisation's part as this ApplyCalm has it: nothing for a person on their own. */
export function LiveOrganization() {
  const { t } = useTranslation();
  const [policy, setPolicy] = useState<PolicyShown | null | "failed">(null);
  // The file is read as the app starts, so one answer holds until it quits.
  const reads = useRef(latestReads(setPolicy));
  useEffect(() => {
    const reader = latestReads(setPolicy);
    reads.current = reader;
    void reader.read(readPolicy);
    return () => reader.stop();
  }, []);
  const again = useCallback(() => reads.current.read(readPolicy), []);
  const read = policy !== null;
  // The words that a site is kept off link to this part of the page.
  useEffect(() => {
    if (!read || !location.hash.endsWith("/browser/organization")) return;
    document.querySelector("[data-part=managed-policy]")?.scrollIntoView({ block: "start" });
  }, [read]);
  if (policy === null) return null;
  if (policy === "failed")
    return (
      <ReadFailed small words={t("settings.policy.loadFailed")} again={again} className="px-4" />
    );
  return <Organization policy={policy} onHelp={window.applycalm.openPolicyHelp} />;
}
