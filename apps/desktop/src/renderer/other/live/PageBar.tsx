// The bar of a page of the other computer: its tabs when there are several, the way the browser's
// own bar moves a page, where the page is, and who has it.
import { splitAddress } from "@applycalm/core/phone-side/live/address";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import type { LiveTab } from "@applycalm/core/phone-side/live/tabs";
import { Button, IconButton } from "@applycalm/ui";
import { ArrowLeft, ArrowRight, RotateCw } from "lucide-react";
import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Address, Tabs, TOOLBAR } from "../../workspace/BrowserPane.tsx";

interface PageBarProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** Whether the other computer hears this one, and no button's answer is still to come. */
  readonly ready: boolean;
  /** Whether ApplyCalm holds a form of the page, which then stands still and never ends loading. */
  readonly held: boolean;
  /** Whether another button is the main one. */
  readonly second: boolean;
  /** The button that changes who has the page. */
  readonly control: RefObject<HTMLButtonElement | null>;
  /** Runs as the person takes control, whose next press is meant for the page. */
  readonly onTake: () => void;
}

const placeOf = ({ title, address }: LiveTab) => {
  const { site, rest } = splitAddress(address);
  return { name: title === "" ? site : title, host: site, path: rest };
};

/** Back, Forward and Reload, which are the person's while they have the page. */
function Moves({ page, shown: { bar, yours }, ready, held }: PageBarProps) {
  const { t } = useTranslation();
  const can = ready && yours;
  return (
    <>
      <IconButton
        icon={ArrowLeft}
        pointing
        name={t("browser.back")}
        disabled={!can || bar?.canGoBack !== true}
        onClick={() => void page.goBack()}
      />
      <IconButton
        icon={ArrowRight}
        pointing
        name={t("browser.forward")}
        disabled={!can || bar?.canGoForward !== true}
        onClick={() => void page.goForward()}
      />
      <IconButton
        icon={RotateCw}
        name={t("browser.reload")}
        turning={bar?.loading === true && !held}
        disabled={!can || held || bar === undefined}
        onClick={() => void page.reload()}
      />
    </>
  );
}

/** Take control, or Hand back for the person who has it. Both stand in one place, so the second
 * press of a double one does nothing. */
function Control({ page, shown, ready, second, control, onTake }: PageBarProps) {
  const { t } = useTranslation();
  const { yours, locked, drawn } = shown;
  return (
    <Button
      ref={control}
      size="small"
      kind={yours || second ? "quiet" : "main"}
      disabled={!ready || (!yours && (locked !== null || drawn === undefined))}
      onClick={({ detail }) => {
        if (detail > 1) return;
        if (yours) void page.handBack();
        else {
          void page.takeControl();
          onTake();
        }
      }}
    >
      {yours ? t("browser.handBack") : t("browser.takeControl")}
    </Button>
  );
}

export function PageBar(props: PageBarProps) {
  const { page, shown } = props;
  const { tabs = [], tab } = shown;
  const at = tab && placeOf(tab);
  return (
    <>
      {tabs.length > 1 ? (
        <Tabs
          fixed
          tabs={tabs.map(placeOf)}
          shown={tabs.findIndex(({ id }) => id === tab?.id)}
          canClose={() => false}
          onShow={(index) => {
            const next = tabs[index];
            if (next !== undefined) page.choose(next.id);
          }}
        />
      ) : null}
      <div className={TOOLBAR}>
        <Moves {...props} />
        <Address tab={at ?? { host: "", path: "" }} />
        <Control {...props} />
      </div>
    </>
  );
}
