// The tabs of the live browser, and what the X of the first one says and asks (DESIGN.md).
import { ConfirmDialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { TabState } from "../../shared/browser.ts";
import type { Control } from "./browser-control.ts";
import { Tabs } from "./BrowserPane.tsx";
import type { NotClosed, PageClosing } from "./page-closing.ts";
import { PaneNotice } from "./PaneNotice.tsx";

interface ClosingProps {
  readonly closing: PageClosing;
  /** What the toolbar offers there: Take control while the agent fills the page. */
  readonly control: Control | undefined;
}

/** Why the page stays, and what ends that. */
function whyOf(t: TFunction, why: NotClosed, control: Control | undefined): string {
  const fills = control !== undefined && "turnId" in control;
  return {
    working: fills ? t("browser.closeFilling") : t("browser.closeWorking"),
    held: t("browser.closeHeld"),
    sending: t("browser.closeSending"),
    failed: t("browser.closeFailed"),
  }[why];
}

interface LiveTabsProps extends ClosingProps {
  readonly state: TabState | undefined;
  readonly onTrouble: () => void;
}

/**
 * The tabs: the agent's first, then those its pages opened (ARCHITECTURE §4.5). Once the person
 * closed the first one's page, that tab shows only while it is the one on show.
 */
export function LiveTabs({ state, onTrouble, closing, control }: LiveTabsProps) {
  const { t } = useTranslation();
  const skipped = state?.emptied === true && state.shown > 0 ? 1 : 0;
  const shown = (state?.tabs ?? [{ title: "", address: "" }]).slice(skipped);
  const isFirst = (index: number) => index + skipped === 0;
  return (
    <Tabs
      tabs={shown.map(({ title, address }) => ({
        name: title === "" ? t("browser.newTab") : title,
        host: address,
        path: "",
      }))}
      shown={(state?.shown ?? 0) - skipped}
      off
      canClose={(index) => !isFirst(index) || closing.hasPage}
      whyOpen={(index) =>
        isFirst(index) && closing.hasPage && closing.kept !== undefined
          ? whyOf(t, closing.kept, control)
          : undefined
      }
      onShow={(index) => {
        void window.applycalm.showTab(index + skipped).catch(onTrouble);
      }}
      onClose={(index) => {
        if (isFirst(index)) return closing.close();
        // A tab that closes by itself meanwhile moves the ones after it, so its page names it.
        const id = state?.tabs[index + skipped]?.id;
        if (id !== undefined) void window.applycalm.closeTab(id).catch(onTrouble);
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
  const { asks, trouble, answer, dismiss } = closing;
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
  return <PaneNotice part="close-trouble" words={whyOf(t, trouble, control)} onDismiss={dismiss} />;
}
