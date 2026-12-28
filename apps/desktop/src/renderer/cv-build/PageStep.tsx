// The person's own page beside the steps that read it (ARCHITECTURE §7, step 1). ApplyCalm reads what
// is on show at each press of the one button here, and presses nothing in the page.
import { Button, CutText, Icon, IconButton, SidebarButton } from "@applycalm/ui";
import { CircleAlert, FileSearch, Globe, LoaderCircle, WandSparkles, X } from "lucide-react";
import { type ReactNode, use, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PagePart, PartRead, ReadPart } from "../../shared/cv-build.ts";
import { defaultAgent } from "../../shared/fallback.ts";
import { ImportAgent, useImportPick } from "../cv-import/ImportAgent.tsx";
import { FindHereContext } from "../find/find-here.ts";
import { CoveredContext } from "../frame/covered.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import type { SettingsState } from "../use-settings.ts";
import { AgentPane } from "../workspace/AgentPane.tsx";
import { LiveBrowserPane, useTabState } from "../workspace/LiveBrowser.tsx";
import { canSavePage } from "../workspace/save-page.ts";
import { tabWithPage } from "../workspace/tab-with-page.ts";
import { OwnPageCard } from "./OwnPageCard.tsx";
import { StartOver } from "./StartOver.tsx";
import type { BuildSteps } from "./use-build.ts";
import { useGoesTo } from "./use-goes-to.ts";

type Refused = Extract<PartRead, { readonly kind: "refused" }>["why"];

interface RefusedLineProps {
  readonly why: Refused;
  /** It answers a press, so it is read aloud as it comes. */
  readonly pressed: boolean;
}

function RefusedLine({ why, pressed }: RefusedLineProps) {
  const { t } = useTranslation();
  const words: Record<Refused, string> = {
    noPage: t("cvBuild.page.refused.noPage"),
    private: t("cvBuild.page.refused.private"),
    signIn: t("cvBuild.page.refused.signIn"),
    agentAtWork: t("cvBuild.page.refused.agentAtWork"),
    unreadable: t("cvBuild.page.refused.unreadable"),
    full: t("cvBuild.page.refused.full"),
    agentChanged: t("cvBuild.page.refused.agentChanged"),
  };
  return (
    <p role={pressed ? "alert" : undefined} className="flex items-start gap-2 text-small">
      {pressed ? <Icon icon={CircleAlert} className="mt-0.5 text-attention" /> : null}
      <span className="min-w-0 flex-1 text-pretty">{words[why]}</span>
    </p>
  );
}

/** What a press came to, which goes once the browser shows another page. */
function useReading(steps: BuildSteps, page: string) {
  const [came, setCame] = useState<{ readonly of: string; readonly result: PartRead }>();
  const [reading, setReading] = useState(false);
  const { run } = steps;
  const read = useCallback(
    (agreed: ReadPart["agreed"]) => {
      setCame(undefined);
      setReading(true);
      void run(async () => {
        const result = await window.applycalm.readCvPage({ agreed });
        setCame({ of: page, result });
      }).finally(() => setReading(false));
    },
    [run, page],
  );
  const result = came?.of === page ? came.result : undefined;
  return {
    reading,
    asks: result?.kind === "ask" ? result : undefined,
    refused: result?.kind === "refused" ? result.why : undefined,
    read,
    notNow: () => setCame(undefined),
  };
}

function Parts({
  parts,
  drop,
}: {
  readonly parts: readonly PagePart[];
  readonly drop: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="parts-read" className="flex flex-col gap-2">
      <h3 id="parts-read" className="text-body font-medium">
        {t("cvBuild.page.parts")}
      </h3>
      <ul className="flex flex-col divide-y divide-line rounded-card border border-line bg-raised">
        {parts.map(({ id, title, address, cut }) => {
          const name = title === "" ? address : title;
          return (
            <li key={id} className="flex items-start gap-3 py-2 ps-3 pe-2">
              <Icon icon={Globe} className="mt-1 text-link" />
              <div className="flex min-w-0 flex-1 flex-col">
                <CutText text={name} className="text-body" />
                <span dir="ltr" className="truncate text-small text-ink-muted" title={address}>
                  {address}
                </span>
                {cut ? <span className="text-small">{t("cvBuild.page.cut")}</span> : null}
              </div>
              <IconButton
                icon={X}
                name={t("cvBuild.page.drop", { title: name })}
                onClick={() => drop(id)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Header({ onAsks }: { readonly onAsks: (asks: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <header className="flex min-h-8 shrink-0 items-center gap-2 px-4 pt-3">
      <SidebarButton />
      <p className="me-auto text-small text-ink-muted">{t("cvBuild.title")}</p>
      <StartOver onAsks={onAsks} />
    </header>
  );
}

interface PageStepProps {
  readonly state: SettingsState;
  readonly parts: readonly PagePart[];
  readonly steps: BuildSteps;
  readonly trouble: ReactNode;
}

/** The parts read, and the one press that sends them to the agent. */
function SendParts({ state, parts, steps }: Omit<PageStepProps, "trouble">) {
  const { t } = useTranslation();
  const address = use(PageAddressContext);
  const pick = useImportPick(state);
  const goesTo = useGoesTo(state.settings);
  const send = () =>
    void steps.run(async () => {
      if (await window.applycalm.sendCvBuild(defaultAgent(state.settings)))
        address.go("#cv/import/build");
    });
  return (
    <>
      <Parts parts={parts} drop={(id) => void steps.run(() => window.applycalm.dropCvPage(id))} />
      <p className="text-small text-pretty text-ink-muted">{t("cvBuild.page.more")}</p>
      <ImportAgent
        state={state}
        onPick={pick.onPick}
        name={t("cvBuild.agent")}
        applies={t("cvBuild.agentApplies")}
      />
      <div className="flex flex-col items-start gap-2">
        <Button kind="main" icon={WandSparkles} disabled={steps.busy || pick.saving} onClick={send}>
          {t("cvBuild.page.continue")}
        </Button>
        <p className="text-small text-pretty text-ink-muted">
          {[t("cvBuild.page.kept"), goesTo].join(" ")}
        </p>
      </div>
    </>
  );
}

export function PageStep({ state, parts, steps, trouble }: PageStepProps) {
  const { t } = useTranslation();
  // The browser says itself when it does not answer.
  const tab = tabWithPage(useTabState(window.reportError));
  const { reading, asks, refused, read, notNow } = useReading(steps, tab?.address ?? "");
  useEffect(() => {
    document.querySelector<HTMLElement>("[data-part=browser] [data-part=address]")?.focus();
  }, []);
  const ready = canSavePage(tab);
  // The browser's native view would paint over the pane's own dialog.
  const [covers, setCovers] = useState(false);
  const covered = use(CoveredContext);
  return (
    <>
      <AgentPane>
        {asks === undefined ? (
          <>
            <Header onAsks={setCovers} />
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
              <h2 className="text-heading font-medium">{t("cvBuild.page.title")}</h2>
              <ol className="flex list-decimal flex-col gap-3 ps-6 text-body marker:text-ink-muted">
                <li className="ps-1">{t("cvBuild.page.open")}</li>
                <li className="ps-1">{t("cvBuild.page.read")}</li>
              </ol>
              <div className="flex flex-col items-start gap-2">
                <Button
                  kind={parts.length === 0 ? "main" : "quiet"}
                  icon={reading ? LoaderCircle : FileSearch}
                  data-part="read-page"
                  disabled={steps.busy || !ready}
                  onClick={() => read(null)}
                >
                  {reading ? t("cvBuild.page.reading") : t("cvBuild.page.press")}
                </Button>
                {refused === undefined && ready ? null : (
                  <RefusedLine why={refused ?? "noPage"} pressed={refused !== undefined} />
                )}
              </div>
              {trouble}
              {parts.length === 0 ? null : <SendParts {...{ state, parts, steps }} />}
            </div>
          </>
        ) : (
          <OwnPageCard
            key={asks.address}
            asks={asks}
            agent={state.settings}
            onYes={(to) => read({ address: asks.address, to })}
            onNo={notNow}
          />
        )}
      </AgentPane>
      {/* No list of jobs is read here, so the browser's own button for that stays away. */}
      <FindHereContext value={undefined}>
        <CoveredContext value={covered || covers}>
          <LiveBrowserPane settings={state.settings} list="new" />
        </CoveredContext>
      </FindHereContext>
    </>
  );
}
