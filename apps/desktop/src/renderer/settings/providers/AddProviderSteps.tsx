import { Collapsible } from "@base-ui/react/collapsible";
import type { TFunction } from "i18next";
import { Check, ChevronRight } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceCards, FOCUS, Icon, TextField } from "@applycalm/ui";
import { HOME_VARIABLES } from "../../../shared/tool-setup.ts";
import { PROVIDER_IDS, type ProviderId } from "../../../shared/providers.ts";
import { useLocale } from "../../i18n.ts";
import { ColourRow } from "./AccountLookRows.tsx";
import { ADD_STEPS, type AddProviderStep, isUnnamed, lookOf } from "./add-provider.ts";
import type { AddProviderForm } from "./use-add-provider.ts";
import { type AddProblem, problemWords } from "./add-problem.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import { FolderRow, PathField, ToolSetupRows } from "./ToolSetupRows.tsx";
import { keyOfSetup } from "./use-tool-setup.ts";

const stepWords = (t: TFunction): Readonly<Record<AddProviderStep, string>> => ({
  provider: t("settings.providers.wizard.provider"),
  name: t("settings.providers.wizard.name"),
  tool: t("settings.providers.wizard.tool"),
});

interface StepListProps {
  readonly step: AddProviderStep;
  readonly disabled: boolean;
  readonly onStep: (step: AddProviderStep) => void;
}

/** The steps by number, each one a press away, as at the head of T3 Code's wizard. */
export function StepList({ step, disabled, onStep }: StepListProps) {
  const { t } = useTranslation();
  const words = stepWords(t);
  const at = ADD_STEPS.indexOf(step);
  return (
    <ol
      aria-label={t("settings.providers.wizard.steps")}
      className="flex flex-wrap items-center gap-2 border-b border-line pb-3"
    >
      {ADD_STEPS.map((each, index) => (
        <li key={each}>
          <button
            type="button"
            aria-current={each === step ? "step" : undefined}
            disabled={disabled}
            onClick={() => onStep(each)}
            className="flex h-8 cursor-pointer items-center gap-2 rounded-control px-3 text-small font-medium text-ink-muted outline-link hover:bg-lit focus-visible:outline-2 disabled:cursor-default aria-[current=step]:bg-lit aria-[current=step]:text-ink"
          >
            {index < at ? <Icon icon={Check} /> : <span className="tabular-nums">{index + 1}</span>}
            {words[each]}
          </button>
        </li>
      ))}
    </ol>
  );
}

interface PaneProps {
  readonly shown: boolean;
  readonly paneRef: (node: HTMLElement | null) => void;
  readonly children: ReactNode;
}

/** A step's fields. They stay in the page while another step shows, with what is typed in them. */
export function Pane({ shown, paneRef, children }: PaneProps) {
  return (
    <div ref={paneRef} hidden={!shown} className="flex flex-col gap-3 not-[[hidden]]:min-h-72">
      {children}
    </div>
  );
}

interface StepProps {
  readonly form: AddProviderForm;
}

export function ProviderStep({ form }: StepProps) {
  const { t } = useTranslation();
  return (
    <ChoiceCards<ProviderId>
      label={t("settings.providers.wizard.provider")}
      choices={PROVIDER_IDS.map((value) => ({ value, label: providerName(t, value) }))}
      value={form.draft.provider}
      onChange={form.pickProvider}
    />
  );
}

/** What tells the account from the provider's others. Enter goes on, as in T3 Code. */
export function NameStep({ form }: StepProps) {
  const { t } = useTranslation();
  const { draft, look, goTo } = form;
  const { name, colour } = lookOf(draft);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    goTo("tool");
  };
  return (
    <>
      <form onSubmit={onSubmit} className="border-b border-line pb-3">
        <TextField
          key={draft.provider}
          label={t("settings.providers.accountNameLabel")}
          description={t("settings.providers.accountNameHelp")}
          defaultValue={name}
          name="provider-new-name"
          maxLength={60}
          error={
            draft.tried && isUnnamed(draft) ? t("settings.providers.wizard.nameMissing") : undefined
          }
          onChange={(next) => look({ name: next })}
        />
      </form>
      {/* The dialog gives the space that a row brings along on a page. */}
      <div className="*:p-0">
        <ColourRow
          look={colour === null ? undefined : { colour }}
          onColour={(next) => look({ colour: next })}
          disabled={false}
        />
      </div>
    </>
  );
}

/** Which sign-in the account takes, as two in one folder are the same account to their tool. */
function signInWords(t: TFunction, id: ProviderId): string {
  const name = providerName(t, id);
  if (id === "codex") return t("settings.providers.accountHomeHelp");
  if (id === "pi") return t("settings.providers.wizard.ownKey", { name });
  return id === "antigravity" || id === "kiro"
    ? t("settings.providers.wizard.sameSignIn", { name })
    : t("settings.providers.wizard.ownFolder", { name });
}

interface ToolStepProps extends StepProps {
  /** Whether the person opened or closed Advanced, or undefined until they press it. */
  readonly advanced: boolean | undefined;
  readonly onAdvanced: (open: boolean) => void;
}

/**
 * The folder that holds the account's sign-in, and under Advanced where its tool is and what it
 * starts with. Every field may stay empty. A tool with no folder field shows the rest at once.
 */
export function ToolStep({ form, advanced, onAdvanced }: ToolStepProps) {
  const { t } = useTranslation();
  const id = form.draft.provider;
  const hasFolder = HOME_VARIABLES[id] !== undefined;
  // The fields say what they say of an added account, which has no id of its own yet.
  const own = { id, account: `${id}-new`, setups: form.setups, disabled: form.adding };
  const key = keyOfSetup(own);
  return (
    <>
      {hasFolder ? (
        <div className="*:px-0" key={`${key} folder`}>
          <FolderRow {...own} help={signInWords(t, id)} />
        </div>
      ) : (
        <p className="text-small text-ink-muted">{signInWords(t, id)}</p>
      )}
      <Collapsible.Root
        key={key}
        open={advanced ?? !hasFolder}
        onOpenChange={onAdvanced}
        className="border-t border-line pt-2"
      >
        <Collapsible.Trigger
          className={`group flex h-8 cursor-pointer items-center gap-2 rounded-control pe-2 text-body font-medium text-ink hover:bg-lit ${FOCUS}`}
        >
          <Icon
            icon={ChevronRight}
            pointing
            className="text-ink-muted group-data-panel-open:rotate-90 rtl:group-data-panel-open:-rotate-90"
          />
          {t("settings.providers.wizard.advanced")}
        </Collapsible.Trigger>
        {/* Closed, it keeps what is typed in it. */}
        <Collapsible.Panel keepMounted className="flex flex-col divide-y divide-line *:px-0">
          <SettingsRow title={t("settings.providers.locationRow")} part="location">
            <PathField {...own} />
          </SettingsRow>
          <ToolSetupRows {...own} />
        </Collapsible.Panel>
      </Collapsible.Root>
    </>
  );
}

/** What stopped the account from being added, brought into view under a long form. */
export function Refusal({ problem }: { readonly problem: AddProblem | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  return problem === undefined ? null : (
    <p role="alert" ref={showWarning} className="text-small text-danger">
      {problemWords(t, problem, locale)}
    </p>
  );
}

function showWarning(node: HTMLParagraphElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}
