// The guide to Tailscale for a person who has never heard of it: three steps, of which the one they
// are at stands open until the app sees that it is done. ApplyCalm opens Tailscale's page and no
// more: it installs nothing, runs none of its commands and asks Tailscale nothing (ARCHITECTURE §8).
import { Button, Dialog, Icon } from "@applycalm/ui";
import { CircleCheck } from "lucide-react";
import { type ReactNode, type RefObject, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { count, isolated, listed } from "../../format.ts";
import { useLanguage, useLocale } from "../../i18n.ts";
import { usePageShown } from "../../page-shown.ts";
import type { PhonesView } from "../../../shared/phones.ts";
import { PhoneWays } from "./Away.tsx";
import {
  ComputerHelp,
  type HelpProps,
  HomeHelp,
  InTheWay,
  OffHelp,
  PhoneHelp,
  useOffWords,
} from "./TailscaleHelp.tsx";
import { Step } from "./TailscaleStep.tsx";
import {
  addedAgain,
  cameNames,
  GUIDE_STEPS,
  type GuideNow,
  guideNow,
  type GuideStep,
  keepsAddress,
  stopsNow,
} from "./tailscale-steps.ts";

/** How often the guide looks again while it is open, as nothing tells the app of Tailscale. */
const LOOK_MS = 3000;

/** How far the person is, or that they are through, which a screen reader hears as it changes. */
function Progress({ view, now }: Pick<HelpProps, "view"> & { readonly now: GuideNow }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const stops = stopsNow(view);
  const progress = t("settings.phones.guide.progress", {
    done: count(now.done.size, locale),
    all: count(GUIDE_STEPS.length, locale),
  });
  const offWords = useOffWords();
  const off = stops === "tailscaleOff" ? offWords : null;
  const phones = listed(cameNames(view.phones).map(isolated), useLanguage());
  return (
    <div role="status" className="text-small text-pretty empty:hidden">
      {now.current !== undefined ? <p className="font-medium">{progress}</p> : off}
      {now.current === undefined && stops === undefined ? (
        <div className="flex items-start gap-2">
          <Icon icon={CircleCheck} className="mt-0.5 text-success" />
          <p className="max-w-prose wrap-anywhere">
            {t("settings.phones.guide.allDone", { phones })}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Under the word that the person is through: what it takes, which phones still miss something, or
 * what is off or in the way now. */
function Through({ view, actions }: Pick<HelpProps, "view" | "actions">) {
  const { t } = useTranslation();
  const stops = stopsNow(view);
  const others = view.phones.filter(({ tailscale }) => tailscale !== "came");
  return (
    <div className="flex flex-col items-start gap-3 text-small text-pretty text-ink-muted [&_p]:max-w-prose">
      {stops === undefined ? (
        <>
          <p>{t("settings.phones.guide.awake")}</p>
          <PhoneWays phones={others} settled={addedAgain(view.phones)} />
        </>
      ) : null}
      {stops === "tailscaleOff" ? <OffHelp /> : null}
      {stops === undefined || stops === "tailscaleOff" ? null : (
        <InTheWay {...{ view, actions }} main />
      )}
    </div>
  );
}

/** What Tailscale is, in full for a person who has it still before them. */
function useAbout(view: PhonesView): string {
  const { t } = useTranslation();
  const isNew = guideNow(view).current === "computer" && !keepsAddress(view.phones);
  if (!isNew) return t("settings.phones.guide.aboutShort");
  return [t("settings.phones.guide.about"), t("settings.phones.guide.ticks")].join(" ");
}

interface TailscaleGuideProps extends Omit<HelpProps, "current"> {
  /** What stands over the steps while `view` may be old. */
  readonly old: ReactNode;
  /** Reads again what the steps know. */
  readonly look: () => Promise<void>;
  readonly focusAfter: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}

export function TailscaleGuide(props: TailscaleGuideProps) {
  const { view, look, actions } = props;
  const { t } = useTranslation();
  const about = useAbout(view);
  const shown = usePageShown();
  useEffect(() => {
    if (!shown) return undefined;
    const looks = () => void look();
    looks();
    const timer = setInterval(looks, LOOK_MS);
    return () => clearInterval(timer);
  }, [look, shown]);
  const now = guideNow(view);
  const through = now.current === undefined;
  const help = (step: GuideStep) => ({ view, actions, current: step === now.current });
  return (
    <Dialog
      open
      title={t("settings.phones.guide.title")}
      description={<span className="block max-w-prose text-pretty">{about}</span>}
      focusAfter={props.focusAfter}
      onClose={props.onClose}
      footer={<Button onClick={props.onClose}>{t("settings.phones.close")}</Button>}
    >
      {props.old}
      <Progress view={view} now={now} />
      {through ? <Through {...{ view, actions }} /> : null}
      <ol className={`flex flex-col gap-4 ${through ? "pt-2" : ""}`}>
        <Step step="computer" now={now} title={t("settings.phones.guide.computer.title")}>
          <ComputerHelp {...help("computer")} />
        </Step>
        <Step step="home" now={now} title={t("settings.phones.guide.home.title")}>
          <HomeHelp {...help("home")} />
        </Step>
        <Step step="phone" now={now} title={t("settings.phones.guide.phone.title")}>
          <PhoneHelp {...help("phone")} />
        </Step>
      </ol>
    </Dialog>
  );
}
