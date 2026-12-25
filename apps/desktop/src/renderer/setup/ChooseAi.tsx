import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS } from "@applycalm/ui";
import { useFrameData } from "../frame/frame-data.ts";
import { SaveFailed } from "../settings/GeneralSettings.tsx";
import { useCliModels } from "../settings/providers/cli-models.ts";
import { useLiveProviders } from "../settings/providers/LiveProviders.tsx";
import { providerName } from "../settings/providers/provider-words.ts";
import { isSettings } from "../settings/sections.ts";
import type { SettingsState } from "../use-settings.ts";
import {
  AI_TOOLS,
  type AiState,
  type AiTool,
  chosenAgent,
  cliChoice,
  cliState,
  codexInUse,
  codexState,
  OFFERED,
  toolsHere,
} from "./ai-tools.ts";
import { StepActions, StepHeading } from "./Step.tsx";
import { ToolCard } from "./ToolCard.tsx";
import { CliSetup, CodexSetup } from "./ToolSetup.tsx";

const isCli = (tool: AiTool): tool is CliProvider => tool !== "codex";

/** Each AI program's state and install, and the model each would run. */
function useTools(state: SettingsState) {
  const checks = useLiveProviders({
    state,
    visible: true,
    selected: "codex",
    selectedAccount: undefined,
  });
  // The first program found opens by itself, so this step waits for a check made now.
  const live = { ...checks, last: undefined };
  const readOf = (tool: AiTool) => live.installations?.(tool)?.read ?? live.read;
  const codex = codexInUse(live);
  const here = toolsHere(readOf, codex.view);
  // A program the person installs in its card stays in that card.
  const [first, keepFirst] = useState<readonly AiTool[]>();
  if (first === undefined && here !== undefined) keepFirst(here);
  const { generation } = checks;
  const { viewOf, waiting, retry } = useCliModels((here ?? []).filter(isCli), true, {
    generation,
    live: true,
  });
  const [models, pickModel] = useState<Partial<Record<CliProvider, string>>>({});
  const { cliModel } = state.settings;
  const modelOf = (tool: CliProvider) => {
    const view = viewOf(tool);
    const listed = view === "loading" ? [] : view.models;
    const wanted = models[tool] ?? cliModel;
    return (listed.find(({ id }) => id === wanted) ?? listed[0])?.id;
  };
  return {
    live,
    here: first,
    lookAgain: () => {
      keepFirst(undefined);
      live.actions.onRefresh();
    },
    stateOf: (tool: AiTool): AiState =>
      tool === "codex" ? codexState(codex.view) : cliState(readOf(tool), tool, viewOf(tool)),
    modelOf,
    /** The account the Codex card shows and signs in, which is the one its button saves. */
    codexAccount: codex.account?.id ?? null,
    setupOf: (tool: AiTool): ReactNode =>
      tool === "codex" ? (
        <CodexSetup live={live} />
      ) : (
        <CliSetup
          live={live}
          tool={tool}
          view={viewOf(tool)}
          waiting={waiting(tool)}
          retry={() => retry(tool)}
          model={modelOf(tool)}
          onModel={(model) => pickModel((all) => ({ ...all, [tool]: model }))}
        />
      ),
  };
}

/** Settings opens over this page, where a program can be installed or signed out. */
function useBackFromSettings(run: () => void) {
  const back = useEffectEvent(run);
  useEffect(() => {
    const moved = ({ oldURL, newURL }: HashChangeEvent) => {
      const [before, after] = [oldURL, newURL].map((url) => isSettings(new URL(url).hash.slice(1)));
      if (before && !after) back();
    };
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, []);
}

function useOpenCard(state: SettingsState, tools: ReturnType<typeof useTools>) {
  const chosen = chosenAgent(state.settings);
  const [picked, pick] = useState<AiTool | "none">();
  // The first program found signed in opens, and stays open as others answer.
  const [ready, keepReady] = useState<AiTool>();
  const found = tools.here?.find((tool) => tools.stateOf(tool) === "ready");
  if (ready === undefined && found !== undefined) keepReady(found);
  const start = chosen === undefined ? ready : AI_TOOLS.find((tool) => tool === chosen);
  const open = picked ?? start;
  return {
    chosen,
    open: open === "none" ? undefined : open,
    press: (tool: AiTool) => pick(open === tool ? "none" : tool),
  };
}

const offers = (t: TFunction, tool: AiTool) => {
  if (tool === "codex") return { title: t("setup.ai.chatGpt"), text: t("setup.ai.chatGptText") };
  if (tool === "claude") return { title: t("setup.ai.claude"), text: t("setup.ai.claudeText") };
  return { title: t("setup.ai.free"), text: t("setup.ai.freeText") };
};

function hereText(t: TFunction, tool: AiTool): string {
  const words: Record<AiTool, string> = {
    codex: t("setup.ai.hereCodex"),
    claude: t("setup.ai.hereClaude"),
    antigravity: t("setup.ai.hereAntigravity"),
    grok: t("setup.ai.hereGrok"),
    kiro: t("setup.ai.hereKiro"),
  };
  return words[tool];
}

function Cards({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-body font-medium">{title}</h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );
}

interface ChooseAiProps {
  readonly state: SettingsState;
  readonly onNext: () => void;
}

/** The AI programs on this computer, then the ones a person can get (PRD, Journey A step 2). */
export function ChooseAi({ state, onNext }: ChooseAiProps) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  const tools = useTools(state);
  const { chosen, open, press } = useOpenCard(state, tools);
  useBackFromSettings(tools.lookAgain);
  const { here } = tools;
  const others = OFFERED.filter((tool) => here?.includes(tool) === false);
  const card = (tool: AiTool) => ({ tool, open: open === tool, onOpen: () => press(tool) });
  return (
    <>
      <StepHeading title={t("setup.ai.title")}>{t("setup.ai.intro")}</StepHeading>
      {here === undefined ? (
        <p role="status" className="text-small text-ink-muted">
          {t("setup.ai.looking")}
        </p>
      ) : null}
      {here === undefined || here.length === 0 ? null : (
        <Cards title={t("setup.ai.have")}>
          {here.map((tool) => (
            <ToolCard
              key={tool}
              {...card(tool)}
              title={providerName(t, tool)}
              text={hereText(t, tool)}
              state={tools.stateOf(tool)}
            >
              {tools.setupOf(tool)}
            </ToolCard>
          ))}
        </Cards>
      )}
      {others.length === 0 ? null : (
        <Cards title={here?.length === 0 ? t("setup.ai.start") : t("setup.ai.other")}>
          {others.map((tool) => (
            <ToolCard
              key={tool}
              {...card(tool)}
              {...offers(t, tool)}
              state={tools.stateOf(tool) === "ready" ? "ready" : undefined}
            >
              {tools.setupOf(tool)}
            </ToolCard>
          ))}
        </Cards>
      )}
      {here === undefined ? null : (
        <a
          href={`${base}settings`}
          className={`w-fit rounded-control text-small text-accent-ink underline underline-offset-2 ${FOCUS}`}
        >
          {t("setup.ai.more")}
        </a>
      )}
      <SaveFailed state={state} />
      <Next state={state} tools={tools} open={open} chosen={chosen} onNext={onNext} />
    </>
  );
}

interface NextProps extends ChooseAiProps {
  readonly tools: ReturnType<typeof useTools>;
  readonly open: AiTool | undefined;
  readonly chosen: ReturnType<typeof chosenAgent>;
}

/** Saves the open card's program as the agent once it is ready, and goes on. */
function Next({ state, tools, open, chosen, onNext }: NextProps) {
  const { t } = useTranslation();
  const ready = open !== undefined && tools.stateOf(open) === "ready";
  const save = async (tool: AiTool) => {
    const cliModel = isCli(tool) ? tools.modelOf(tool) : undefined;
    const kept = await state.saveWith(() =>
      cliModel === undefined
        ? window.applycalm.chooseCodexAccount(tools.codexAccount)
        : window.applycalm.changeSettings(cliChoice(state.settings, cliModel)),
    );
    if (kept) onNext();
  };
  if (ready)
    return (
      <StepActions onSkip={onNext}>
        <Button kind="main" icon={ArrowRight} pointing onClick={() => void save(open)}>
          {t("setup.ai.use", { name: providerName(t, open) })}
        </Button>
      </StepActions>
    );
  if (open !== undefined || chosen === undefined) return <StepActions onSkip={onNext} />;
  return (
    <StepActions>
      <Button kind="main" icon={ArrowRight} pointing onClick={onNext}>
        {t("setup.ai.keep", { name: providerName(t, chosen) })}
      </Button>
    </StepActions>
  );
}
