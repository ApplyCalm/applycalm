// The tabs of the live browser, and what the X of each says and asks (DESIGN.md).
import { MOST_TABS } from "@applycalm/browser-engine/most-tabs";
import { ConfirmDialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { TabState } from "../../shared/browser.ts";
import type { Control } from "./browser-control.ts";
import { Tabs } from "./BrowserPane.tsx";
import { firstHasPage, type PageClosing, type Trouble } from "./page-closing.ts";
import { PaneNotice } from "./PaneNotice.tsx";

interface ClosingProps {
  readonly closing: PageClosing;
  /** What the toolbar offers there: Take control while the agent fills a form. */
  readonly control: Control | undefined;
}

const fullWords = (t: TFunction) => t("browser.tabsFull", { most: MOST_TABS });

/** Why a page stays or no tab opens, and what ends that. */
function whyOf(t: TFunction, why: Trouble, control: Control | undefined): string {
  const fills = control !== undefined && "turnId" in control;
  return {
    working: fills ? t("browser.closeFilling") : t("browser.closeWorking"),
    held: t("browser.closeHeld"),
    sending: t("browser.closeSending"),
    failed: t("browser.closeFailed"),
    full: fullWords(t),
    noTab: t("browser.newTabFailed"),
  }[why];
}

interface LiveTabsProps extends ClosingProps {
  readonly state: TabState | undefined;
  readonly onTrouble: () => void;
  readonly onAnswer: () => void;
}

const NO_TAB: TabState["tabs"] = [{ id: 0, title: "", address: "", visit: 0 }];

/**
 * The tabs: the agent's first, then those its pages opened (ARCHITECTURE §4.5). Once the person
 * closed the first one's page, that tab shows only while it is the one on show.
 */
export function LiveTabs({ state, onTrouble, onAnswer, closing, control }: LiveTabsProps) {
  const { t } = useTranslation();
  const skipped = state?.emptied === true && state.shown > 0 ? 1 : 0;
  const tabs = (state?.tabs ?? NO_TAB).slice(skipped);
  const on = (state?.shown ?? 0) - skipped;
  const show = (index: number) =>
    void window.applycalm.showTab(index + skipped).then(onAnswer, onTrouble);
  return (
    <Tabs
      tabs={tabs.map(({ title, address }) => ({
        name: title === "" ? t("browser.newTab") : title,
        host: address,
        path: "",
      }))}
      shown={on}
      canClose={(index) => index + skipped > 0 || firstHasPage(state)}
      whyOpen={(index) => {
        const why = closing.keptBy(tabs[index]?.id ?? 0);
        return why && whyOf(t, why, control);
      }}
      onShow={show}
      whyNoNew={state?.full ? fullWords(t) : undefined}
      onNew={closing.open}
      onClose={(index) => {
        const tab = tabs[index];
        if (tab !== undefined) closing.close(tab);
      }}
    />
  );
}

/** The question before a started form goes with its page, or why the page is still there. */
export function ClosingRow({
  closing,
  control,
  application,
}: ClosingProps & { readonly application: string | undefined }) {
  const { t } = useTranslation();
  const { asks, trouble, answer, again, dismiss } = closing;
  if (asks)
    return (
      <ConfirmDialog
        open
        onOpenChange={(open) => {
          if (!open) answer(false);
        }}
        title={t("browser.closeTitle")}
        confirm={t("browser.closeYes")}
        cancel={t("commands.cancel")}
        onConfirm={() => answer(true)}
      >
        <p>{t("browser.closeLoses")}</p>
        {application === undefined ? null : <p>{t("browser.closeKeeps")}</p>}
      </ConfirmDialog>
    );
  if (trouble === undefined) return null;
  return (
    <PaneNotice
      part="close-trouble"
      words={whyOf(t, trouble, control)}
      again={trouble === "failed" || trouble === "noTab" ? again : undefined}
      onDismiss={dismiss}
    />
  );
}
