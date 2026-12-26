import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Button, Dialog } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import { ADD_STEPS, type AddProviderStep } from "./add-provider.ts";
import { NameStep, Pane, ProviderStep, Refusal, StepList, ToolStep } from "./AddProviderSteps.tsx";
import { type AddProviderForm, type AddProviderProps, useAddProvider } from "./use-add-provider.ts";

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

type Panes = Partial<Record<AddProviderStep, HTMLElement>>;

// A TextField's input has no type of its own, which a browser takes for text.
const FIRST = "[role=radio][aria-checked=true], input[type=text], input:not([type])";

/** Where the person starts in a step: the card in use, or the first field. */
const firstIn = (pane: HTMLElement | undefined) => pane?.querySelector<HTMLElement>(FIRST) ?? null;

/** The field that holds a text nobody could save, or a variable that still waits for its value. */
function unfinishedIn(pane: HTMLElement | undefined): HTMLElement | undefined {
  const wrong = pane?.querySelector<HTMLElement>("input[aria-invalid=true]");
  const waiting = pane?.querySelector("[data-unsaved]")?.querySelectorAll("input") ?? [];
  return wrong ?? [...waiting].at(-1);
}

/** The steps' fields, with the focus on the first one of each step the person goes to. */
function usePanes(step: AddProviderStep) {
  const panes = useRef<Panes>({});
  const first = useRef<HTMLElement>(null);
  const shown = useRef(step);
  const hold = useCallback(
    (at: AddProviderStep) => (node: HTMLElement | null) => {
      if (node === null) return;
      panes.current[at] = node;
      if (at === "provider") first.current = firstIn(node);
    },
    [],
  );
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    firstIn(panes.current[step])?.focus();
  }, [step]);
  const unfinished = () => unfinishedIn(panes.current.tool);
  return { hold, first, unfinished };
}

interface FootProps {
  readonly form: AddProviderForm;
  readonly onClose: () => void;
  readonly onAdd: () => void;
}

function Foot({ form, onClose, onAdd }: FootProps) {
  const { t } = useTranslation();
  const { draft, adding, goTo } = form;
  const at = ADD_STEPS.indexOf(draft.step);
  const before = ADD_STEPS[at - 1];
  const next = ADD_STEPS[at + 1];
  const signsIn = draft.provider === "codex" && !draft.tools.codex?.home;
  const last = signsIn ? t("settings.providers.continueAdd") : t("settings.providers.addProvider");
  return (
    <>
      <Button
        disabled={adding}
        className={OFF}
        onClick={() => (before === undefined ? onClose() : goTo(before))}
      >
        {before === undefined
          ? t("settings.providers.cancelAdd")
          : t("settings.providers.wizard.back")}
      </Button>
      <Button
        kind="main"
        disabled={adding}
        onClick={() => (next === undefined ? onAdd() : goTo(next))}
      >
        {next === undefined
          ? adding
            ? t("settings.providers.addingAccount")
            : last
          : t("settings.providers.wizard.next")}
      </Button>
    </>
  );
}

interface AddProviderDialogProps extends AddProviderProps {
  readonly open: boolean;
  readonly onClose: () => void;
  /** What takes the focus once it closes, when that is not the button that opened it. */
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** Add provider, in T3 Code's steps: which one, what to call it, and how its tool starts. */
export function AddProviderDialog({ open, onClose, focusAfter, ...props }: AddProviderDialogProps) {
  const { t } = useTranslation();
  const form = useAddProvider(props);
  const { step, provider } = form.draft;
  const { hold, first, unfinished } = usePanes(step);
  // Each provider's step opens as it does by itself, whatever the person did in another's.
  const [pressed, setPressed] = useState<{ provider: ProviderId; open: boolean }>();
  const setAdvanced = (now: boolean) => setPressed({ provider, open: now });
  const advanced = pressed?.provider === provider ? pressed.open : undefined;
  const onAdd = () => {
    const field = unfinished();
    if (field === undefined) return void form.add();
    // Such a field can stand in a closed Advanced, where nothing takes the focus.
    flushSync(() => setAdvanced(true));
    return field.focus();
  };
  return (
    <Dialog
      open={open}
      // While the account is added, Escape and a press outside wait, as Cancel does.
      onClose={() => (form.adding ? undefined : onClose())}
      title={t("settings.providers.addProvider")}
      description={t("settings.providers.wizard.what")}
      footer={<Foot form={form} onClose={onClose} onAdd={onAdd} />}
      focusFirst={first}
      focusAfter={focusAfter}
    >
      <StepList step={step} disabled={form.adding} onStep={form.goTo} />
      <Pane shown={step === "provider"} paneRef={hold("provider")}>
        <ProviderStep form={form} />
      </Pane>
      <Pane shown={step === "name"} paneRef={hold("name")}>
        <NameStep form={form} />
      </Pane>
      <Pane shown={step === "tool"} paneRef={hold("tool")}>
        <ToolStep form={form} advanced={advanced} onAdvanced={setAdvanced} />
        <Refusal problem={form.problem} />
      </Pane>
    </Dialog>
  );
}
