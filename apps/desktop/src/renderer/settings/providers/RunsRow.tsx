import { Bot } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import { PageLink } from "../../workspace/PageLink.tsx";
import { inMenu, type PickerAccess } from "./PickerRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

/** Whether the agent of a page can run, undefined while a check tells, and the row that says what is missing. */
export type RunsOf = (ready: boolean | undefined, missing: string) => ReactNode;

interface RunsRowProps extends PickerAccess {
  readonly provider: ProviderId;
  /** Whether the page is of a setup the person added, whose provider's own page has the menu row. */
  readonly added: boolean;
  /** Whether new applications start with the setup of this page. */
  readonly inUse: boolean;
  readonly ready: Parameters<RunsOf>[0];
  readonly missing: Parameters<RunsOf>[1];
}

/** Brings the row `part` of the page into view, and its first control under the keyboard. */
function show(event: MouseEvent<HTMLElement>, part: string) {
  const page = event.currentTarget.closest("[data-part=provider-detail]");
  const row = page?.querySelector<HTMLElement>(`[data-part=${part}]`);
  row?.scrollIntoView({ block: "center" });
  const control = row?.matches("button")
    ? row
    : row?.querySelector<HTMLElement>("button, a, input");
  control?.focus({ preventScroll: true });
}

const Lead = ({ words, part }: { readonly words: string; readonly part: string }) => (
  <Button size="small" onClick={(event) => show(event, part)}>
    {words}
  </Button>
);

/**
 * Whether new applications and CV imports start with this page's agent. The person picks one in
 * the message box, as in T3 Code. The row leads there once the agent is ready and in the menu, and
 * else to the row of the step that is missing, so nobody passes the notice or the key it needs.
 */
export function RunsRow(props: RunsRowProps) {
  const { provider, added, inUse, ready, missing, pickerState } = props;
  const { t } = useTranslation();
  const listed = pickerState === undefined || inMenu(pickerState.settings, provider);
  const step = (): { readonly words: string; readonly control?: ReactNode } => {
    if (inUse) return { words: t("settings.providers.runsThis") };
    if (ready === undefined) return { words: t("settings.providers.checking") };
    if (!ready)
      return {
        words: t("settings.providers.runsSetUp"),
        control: <Lead words={t("settings.providers.runsMissing")} part={missing} />,
      };
    const toMenu = t("settings.providers.runsToMenu");
    if (!listed)
      return {
        words: t("settings.providers.runsAdd"),
        control: added ? (
          <PageLink to={`settings/${provider}`} words={toMenu} />
        ) : (
          <Lead words={toMenu} part="keep-provider" />
        ),
      };
    return {
      words: t("settings.providers.runsPick"),
      control: <PageLink icon={Bot} to="workspace" words={t("settings.providers.runsOpen")} />,
    };
  };
  const { words, control } = step();
  return (
    <SettingsRow
      part="runs"
      title={t("settings.providers.runsRow")}
      description={words}
      control={control}
    />
  );
}
