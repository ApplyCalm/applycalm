// The person's own page beside the steps that read it (ARCHITECTURE §7, step 1). ApplyCalm reads what
// is on show at each press of the one button here, and presses nothing in the page.
import { Button, CutText, Icon, IconButton, SidebarButton } from "@applycalm/ui";
import {
  Check,
  CircleAlert,
  ExternalLink,
  FileSearch,
  Globe,
  LoaderCircle,
  WandSparkles,
  X,
} from "lucide-react";
import { type ReactNode, use, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PagePart, PartRead, ReadPart } from "../../shared/cv-build.ts";
import type { TabState } from "../../shared/browser.ts";
import { useImportPick } from "../cv-import/ImportAgent.tsx";
import { FindHereContext } from "../find/find-here.ts";
import { CoveredContext } from "../frame/covered.ts";
import { type SettingsState, showsAnew } from "../use-settings.ts";
import { AgentPane } from "../workspace/AgentPane.tsx";
import { LiveBrowserPane, useTabState } from "../workspace/LiveBrowser.tsx";
import { canSavePage } from "../workspace/save-page.ts";
import { tabWithPage } from "../workspace/tab-with-page.ts";
import { ImportOpen } from "./ImportOpen.tsx";
import { OwnPageCard } from "./OwnPageCard.tsx";
import { AnotherWay, StartOver } from "./StartOver.tsx";
import type { BuildSteps } from "./use-build.ts";
import { useGoesTo } from "./use-goes-to.ts";
import { useSend } from "./use-send.ts";
import { WhoGets } from "./WhoGets.tsx";

type Refused = Extract<PartRead, { readonly kind: "refused" }>["why"];

interface RefusedLineProps {
  readonly why: WhyNone;
  /** It answers a press, so it is read aloud as it comes. */
  readonly pressed: boolean;
}

type WhyNone = Refused | "loading" | "notOpened";

/** Why the browser has no page to read before the press. */
const whyNone = (tab: TabState | undefined): WhyNone => {
  if (tab?.failed !== undefined || tab?.crashed) return "notOpened";
  return tab?.loading ? "loading" : "noPage";
};

function RefusedLine({ why, pressed }: RefusedLineProps) {
  const { t } = useTranslation();
  const words: Record<WhyNone, string> = {
    loading: t("cvBuild.page.loading"),
    notOpened: t("cvBuild.page.notOpened"),
    noPage: t("cvBuild.page.refused.noPage"),
    private: t("cvBuild.page.refused.private"),
    keptOff: t("cvBuild.page.refused.keptOff"),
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

/** The person's own profile there once they signed in, as LinkedIn sends it on by itself. */
const LINKEDIN = "https://www.linkedin.com/in/me/";

/** The first step: LinkedIn at a press, as most people's work is there, or any other page. */
function OpenPage() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const open = () => {
    window.applycalm.openPage(LINKEDIN).then(
      (opened) => setFailed(!opened),
      (error: unknown) => {
        window.reportError(error);
        setFailed(true);
      },
    );
  };
  return (
    <div className="flex flex-col items-start gap-2">
      <p>{t("cvBuild.page.open")}</p>
      <Button size="small" icon={ExternalLink} onClick={open}>
        {t("cvBuild.page.linkedIn")}
      </Button>
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("cvBuild.page.notOpened")}
        </p>
      ) : null}
      <p>{t("cvBuild.page.other")}</p>
    </div>
  );
}

/** What a press came to, which goes once the browser shows another page. */
function useReading({ state, steps }: Pick<PageStepProps, "state" | "steps">, page: string) {
  const [came, setCame] = useState<{ readonly of: string; readonly result: PartRead }>();
  const [reading, setReading] = useState(false);
  const { run } = steps;
  const { saveWith } = state;
  const read = useCallback(
    (agreed: ReadPart["agreed"]) => {
      setCame(undefined);
      setReading(true);
      void run(async () => {
        const result = await window.applycalm.readCvPage({ agreed });
        setCame({ of: page, result });
        if (result.kind === "refused" && result.why === "agentChanged")
          await showsAnew({ saveWith });
      }).finally(() => setReading(false));
    },
    [run, page, saveWith],
  );
  const result = came?.of === page ? came.result : undefined;
  return {
    reading,
    asks: result?.kind === "ask" ? result : undefined,
    refused: result?.kind === "refused" ? result.why : undefined,
    again: result?.kind === "read" && result.again ? page : undefined,
    read,
    notNow: () => setCame(undefined),
  };
}

function Parts({
  parts,
  again,
  busy,
  drop,
}: {
  readonly parts: readonly PagePart[];
  readonly again: string | undefined;
  /** Another step is under way, which a press would be lost in. */
  readonly busy: boolean;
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
                {again === address ? (
                  <span role="status" className="flex items-center gap-1.5 text-small">
                    <Icon icon={Check} className="text-success" />
                    {t("cvBuild.page.again")}
                  </span>
                ) : null}
                {cut ? <span className="text-small">{t("cvBuild.page.cut")}</span> : null}
              </div>
              <IconButton
                icon={X}
                name={t("cvBuild.page.drop", { title: name })}
                disabled={busy}
                onClick={() => drop(id)}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface HeaderProps {
  readonly onAsks: (asks: boolean) => void;
  /** Whether a page was read, which a new start would lose. */
  readonly holds: boolean;
}

function Header({ onAsks, holds }: HeaderProps) {
  const { t } = useTranslation();
  return (
    <header className="flex min-h-8 shrink-0 items-center gap-2 px-4 pt-3">
      <SidebarButton />
      <p className="me-auto text-small text-ink-muted">{t("cvBuild.title")}</p>
      {holds ? <StartOver onAsks={onAsks} /> : <AnotherWay />}
    </header>
  );
}

interface PageStepProps {
  readonly state: SettingsState;
  readonly parts: readonly PagePart[];
  readonly steps: BuildSteps;
  readonly trouble: ReactNode;
}

interface SendPartsProps extends Omit<PageStepProps, "trouble"> {
  /** The address of a part that was read once more just now. */
  readonly again: string | undefined;
}

/** The parts read, and the one press that sends them to the agent. */
function SendParts({ state, parts, steps, again }: SendPartsProps) {
  const { t } = useTranslation();
  const pick = useImportPick(state);
  const goesTo = useGoesTo(state.settings);
  const { send, held } = useSend(state, steps);
  return (
    <>
      <Parts
        parts={parts}
        again={again}
        busy={steps.busy}
        drop={(id) => void steps.run(() => window.applycalm.dropCvPage(id))}
      />
      <p className="text-small text-pretty text-ink-muted">{t("cvBuild.page.more")}</p>
      <WhoGets {...{ state, pick }} first />
      {held ? <ImportOpen /> : null}
      <div className="flex flex-col items-start gap-2">
        <Button kind="main" icon={WandSparkles} disabled={steps.busy || pick.saving} onClick={send}>
          {t("cvBuild.page.continue")}
        </Button>
        <p className="text-small text-pretty text-ink-muted">
          {parts.some(({ sent }) => sent) ? goesTo : [t("cvBuild.page.kept"), goesTo].join(" ")}
        </p>
      </div>
    </>
  );
}

interface ReadPressProps {
  readonly tab: TabState | undefined;
  readonly reading: boolean;
  readonly refused: Refused | undefined;
  /** No page was read yet, so this is the main action. */
  readonly main: boolean;
  readonly busy: boolean;
  readonly read: () => void;
}

/** The one press that has the page on show read, and why it can't or did not. */
function ReadPress({ tab, reading, refused, main, busy, read }: ReadPressProps) {
  const { t } = useTranslation();
  // A picture that never answers keeps a page loading for good, with the person's work on show.
  const loading = tab?.loading === true;
  const ready = tab !== undefined && canSavePage({ ...tab, loading: false });
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        kind={main ? "main" : "quiet"}
        {...(reading ? {} : { icon: FileSearch })}
        data-part="read-page"
        disabled={busy || !ready}
        onClick={read}
      >
        {reading ? (
          <Icon icon={LoaderCircle} className="animate-spin motion-reduce:animate-none" />
        ) : null}
        {reading ? t("cvBuild.page.reading") : t("cvBuild.page.press")}
      </Button>
      {refused === undefined && ready && !loading ? null : (
        <RefusedLine why={refused ?? whyNone(tab)} pressed={refused !== undefined} />
      )}
    </div>
  );
}

export function PageStep({ state, parts, steps, trouble }: PageStepProps) {
  const { t } = useTranslation();
  // The browser says itself when it does not answer.
  const tab = tabWithPage(useTabState(window.reportError));
  const { reading, asks, refused, again, read, notNow } = useReading(
    { state, steps },
    tab?.address ?? "",
  );
  useEffect(() => {
    document.querySelector<HTMLElement>("[data-part=browser] [data-part=address]")?.focus();
  }, []);
  // The browser's native view would paint over the pane's own dialog.
  const [covers, setCovers] = useState(false);
  const covered = use(CoveredContext);
  return (
    <>
      <AgentPane>
        {asks === undefined ? (
          <>
            <Header onAsks={setCovers} holds={parts.length > 0} />
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
              <h2 className="text-heading font-medium">{t("cvBuild.page.title")}</h2>
              <ol className="flex list-decimal flex-col gap-3 ps-6 text-body marker:text-ink-muted">
                <li className="ps-1">
                  <OpenPage />
                </li>
                <li className="ps-1">{t("cvBuild.page.read")}</li>
              </ol>
              <ReadPress
                {...{ reading, refused, tab }}
                main={parts.length === 0}
                busy={steps.busy}
                read={() => read(null)}
              />
              {trouble}
              {parts.length === 0 ? null : <SendParts {...{ state, parts, steps, again }} />}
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
