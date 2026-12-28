// The CV is saved, and the agent can look at it for what is missing. Nothing goes to it before the
// person presses Ask me.
import { Button, Icon } from "@applycalm/ui";
import {
  Check,
  CircleAlert,
  FileSearch,
  LoaderCircle,
  MessageCircleQuestion,
  Square,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { BuildStep } from "../../shared/cv-build.ts";
import { defaultAgent } from "../../shared/fallback.ts";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import { Notice, ProviderQuestion, RunRefused } from "../cv-import/RunNotice.tsx";
import { type SettingsState, showsAnew } from "../use-settings.ts";
import type { BuildSteps } from "./use-build.ts";
import { useRunning } from "./use-running.ts";
import { WhoGets } from "./WhoGets.tsx";

type Offer = Extract<BuildStep, { readonly kind: "offer" }>;

interface OfferStepProps {
  readonly state: SettingsState;
  readonly step: Offer;
  readonly steps: BuildSteps;
}

const reported = (work: Promise<void>) => {
  work.catch((error: unknown) => window.reportError(error));
};
const confirm = () => reported(window.applycalm.confirmCvBuild());
const stop = () => reported(window.applycalm.stopCvBuild());

interface EndedProps {
  readonly step: Offer;
  readonly again: () => void;
  readonly off: boolean;
}

/** How the last look for questions ended, with what to do about it. */
function Ended({ step: { ended, ran }, again, off }: EndedProps) {
  const { t } = useTranslation();
  if (ended === undefined) return null;
  if (ended.kind === "provider")
    return (
      <ProviderQuestion
        title={t("cvBuild.offer.providerTitle")}
        provider={ended.provider}
        eachTime={ended.eachTime}
        confirm={confirm}
        off={off}
      />
    );
  const { reason } = ended.kind === "refused" ? ended : {};
  if (ended.kind === "refused" && reason !== undefined && reason !== "provider") {
    const { resetsAt, step } = ended;
    const words = {
      again: t("cvBuild.offer.again"),
      usageLimit: t("cvBuild.offer.usageLimit"),
      usageLimitAt: (when: string) => t("cvBuild.offer.usageLimitAt", { when }),
      stopped: t("cvBuild.offer.stopped"),
      kept: t("cvBuild.offer.kept"),
    };
    const refused = {
      reason,
      ...(resetsAt === undefined ? {} : { resetsAt: new Date(resetsAt) }),
      ...(step === undefined ? {} : { stoppedAt: step }),
    };
    return <RunRefused refused={refused} words={words} {...ran} {...{ again, off }} />;
  }
  const words = {
    nothing: t("cvBuild.offer.nothing"),
    agentChanged: t("cvBuild.offer.changed"),
    failed: t("cvBuild.failed"),
    refused: t("cvBuild.failed"),
  };
  return (
    <Notice
      icon={ended.kind === "nothing" ? FileSearch : CircleAlert}
      iconClass="text-attention"
      title={words[ended.kind]}
    >
      {null}
    </Notice>
  );
}

/** Whether what is said of the last look has the button that looks again. */
const hasOwnPress = ({ ended }: Offer): boolean =>
  ended?.kind === "provider" || ended?.kind === "refused";

export function OfferStep({ state, step, steps }: OfferStepProps) {
  const { t } = useTranslation();
  const pick = useImportPick(state);
  const { run } = steps;
  const off = pick.saving || steps.busy;
  // The turn goes on after the press, and the page hears of each step of it.
  const asks = async () => {
    if (!(await window.applycalm.askCvBuild(defaultAgent(state.settings)))) await showsAnew(state);
  };
  const ask = () => reported(asks());
  return (
    <section aria-labelledby="build-offer" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 id="build-offer" className="flex items-center gap-2 text-heading font-medium">
          <Icon icon={Check} className="text-success" />
          {t("cvBuild.offer.title")}
        </h2>
        <p className="text-body text-pretty">{t("cvBuild.offer.text")}</p>
      </div>
      <Ended {...{ step, off }} again={ask} />
      <WhoGets {...{ state, pick }} failed={step.ended !== undefined} />
      <div className="flex flex-wrap gap-2">
        {hasOwnPress(step) ? null : (
          <Button kind="main" icon={MessageCircleQuestion} disabled={off} onClick={ask}>
            {step.ended === undefined ? t("cvBuild.offer.ask") : t("cvBuild.offer.again")}
          </Button>
        )}
        <Button disabled={off} onClick={() => void run(() => window.applycalm.finishCvBuild())}>
          {t("cvBuild.offer.finish")}
        </Button>
      </div>
    </section>
  );
}

/** The agent reads the saved CV for what is missing. */
export function AskingStep({ since }: { readonly since: Date }) {
  const { t } = useTranslation();
  const time = useRunning(since);
  return (
    <section aria-labelledby="build-asking" className="flex items-start gap-3">
      <Icon
        icon={LoaderCircle}
        className="mt-1 animate-spin text-link motion-reduce:animate-none"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="build-asking" role="status" className="text-heading font-medium">
          {t("cvBuild.asking.title")}
        </h2>
        <p className="text-small text-ink-muted tabular-nums">
          {t("cvBuild.asking.since", { time })}
        </p>
      </div>
      <Button icon={Square} onClick={stop}>
        {t("cvBuild.asking.stop")}
      </Button>
    </section>
  );
}
