import { Bot } from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import { PageLink } from "../../workspace/PageLink.tsx";
import { ASKED, menuAsked } from "../../workspace/menu-ask.ts";
import { entrySource } from "../../workspace/sources.ts";
import { inMenu, menuChange, type PickerAccess } from "./PickerRow.tsx";
import { SettingsRow } from "./SettingsRow.tsx";

/** What is missing: the row of the page that has it, or a step of its own. */
export type Missing =
  | string
  | { readonly words: string; readonly lead: string; readonly onLead: () => void };

/** The row of a page for whether its agent can run, undefined while a check tells, and what is missing. */
export type RunsOf = (
  ready: boolean | undefined,
  missing: Missing,
  checking?: boolean,
) => ReactNode;

interface RunsRowProps extends PickerAccess {
  readonly provider: ProviderId;
  /** The setup the person added, whose page this is. */
  readonly account: string | undefined;
  /** Whether this page's setup is the usual agent. */
  readonly inUse: boolean;
  readonly ready: boolean | undefined;
  readonly missing: Missing;
  /** Whether a new check runs, which can still find the agent gone. */
  readonly checking?: boolean | undefined;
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

/** Leads to the step that is missing. */
function Lead({ missing }: { readonly missing: Missing }) {
  const { t } = useTranslation();
  const own = typeof missing === "string" ? undefined : missing;
  return (
    <Button
      size="small"
      onClick={(event) => (typeof missing === "string" ? show(event, missing) : missing.onLead())}
    >
      {own?.lead ?? t("settings.providers.runsMissing")}
    </Button>
  );
}

/** Puts the provider in the Agent menu, and gives the keyboard the link that comes in its place. */
function useAdding({ provider, pickerState }: Pick<RunsRowProps, "provider" | "pickerState">) {
  const listed = pickerState === undefined || inMenu(pickerState.settings, provider);
  const added = useRef(false);
  const link = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!listed || !added.current) return;
    added.current = false;
    link.current?.querySelector("a")?.focus({ preventScroll: true });
  }, [listed]);
  const add = () => {
    added.current = true;
    pickerState?.choose(menuChange(provider, true));
  };
  return { listed, add, link };
}

/**
 * Whether this page's agent is the usual one, which starts new applications and CV imports. The
 * person picks one in the message box, as in T3 Code. The row leads there once the agent is ready
 * and in the Agent menu, and else to the step that is missing, so nobody passes the notice or the
 * key it needs.
 */
export function RunsRow(props: RunsRowProps) {
  const { provider, account, inUse, ready, missing, checking = false } = props;
  const { t } = useTranslation();
  const { listed, add, link } = useAdding(props);
  const source = account ?? entrySource(provider);
  const step = (): { readonly words: string; readonly control?: ReactNode } => {
    if (inUse && ready !== false && listed) return { words: t("settings.providers.runsThis") };
    if (ready === undefined) return { words: t("settings.providers.checking") };
    if (!ready) {
      const own = typeof missing === "string" ? undefined : missing.words;
      const waits = inUse
        ? t("settings.providers.runsNotReady")
        : t("settings.providers.runsSetUp");
      return { words: own ?? waits, control: <Lead missing={missing} /> };
    }
    if (!listed)
      return {
        words: inUse ? t("settings.providers.runsThisOff") : t("settings.providers.runsAdd"),
        control: (
          <Button
            size="small"
            aria-disabled={checking}
            className="aria-disabled:bg-sunken aria-disabled:text-ink-muted"
            onClick={checking ? undefined : add}
          >
            {t("settings.providers.keep")}
          </Button>
        ),
      };
    return {
      words: t("settings.providers.runsPick"),
      control: (
        <span ref={link}>
          <PageLink
            icon={Bot}
            to="workspace"
            words={t("settings.providers.runsOpen")}
            onPress={(event) => {
              // The second click of a double click on Add to menu lands here.
              if (event.detail > 1) event.preventDefault();
              else menuAsked.change(ASKED, () => source);
            }}
          />
        </span>
      ),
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
