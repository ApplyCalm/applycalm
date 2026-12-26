import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ProviderId } from "../../../shared/providers.ts";
import type { SetupAdd } from "../../../shared/setup-calls.ts";
import type { AddOutcome, AddProblem } from "./add-problem.ts";
import {
  type AddProviderStep,
  atStep,
  fieldsOf,
  newDraft,
  onProvider,
  type ProviderDraft,
  setupToAdd,
  withFields,
  withLook,
} from "./add-provider.ts";
import type { ToolSetups } from "./use-tool-setup.ts";

export interface AddProviderProps {
  /** The page's fields, which say what this computer can keep and open its file picker. */
  readonly setups: ToolSetups;
  readonly onAdd: (add: SetupAdd) => Promise<AddOutcome>;
  /** Hears of the added account, whose sign-in in a folder ApplyCalm made comes next. */
  readonly onAdded: (id: string, signsIn: boolean) => void;
}

type Edit = (change: (draft: ProviderDraft) => ProviderDraft) => void;

/** The rows' own way to save, which keeps what is typed in the draft until the account is added. */
function useDraftSetups(draft: ProviderDraft, edit: Edit, page: ToolSetups): ToolSetups {
  const { provider } = draft;
  const { check: checkSaved, browse } = page;
  const change = useCallback<ToolSetups["change"]>(
    ({ setup: _new, ...given }) => {
      edit((now) => withFields(now, given));
      return Promise.resolve("saved");
    },
    [edit],
  );
  // Nothing is saved yet that a check could find wrong. Whether a value can be encrypted counts.
  const check = useCallback<ToolSetups["check"]>(async () => {
    const { encrypts } = await checkSaved(provider);
    return { encrypts, unreadable: [] };
  }, [checkSaved, provider]);
  const fields = useMemo(() => fieldsOf(draft, provider), [draft, provider]);
  return { of: () => fields, change, check, browse, waits: true };
}

/** What the person gives in the steps of Add provider, and the account's making. */
export function useAddProvider({ setups, onAdd, onAdded }: AddProviderProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => newDraft(t("settings.providers.accountNameDefault")));
  const [problem, setProblem] = useState<AddProblem>();
  const [adding, setAdding] = useState(false);
  // Read by the press on Add, which can follow a field's last change at once.
  const latest = useRef(draft);
  const edit = useCallback<Edit>((change) => {
    latest.current = change(latest.current);
    setDraft(latest.current);
    setProblem(undefined);
  }, []);
  const add = async () => {
    setAdding(true);
    setProblem(undefined);
    const asked = setupToAdd(latest.current);
    const { provider, home } = asked.tool;
    try {
      const outcome = await onAdd(asked);
      if (typeof outcome === "string") setProblem(outcome);
      else onAdded(outcome.added, provider === "codex" && home === undefined);
    } catch (error: unknown) {
      // The person sees that no account was added. The cause goes to the developer console.
      console.error(error);
      setProblem("failed");
    } finally {
      setAdding(false);
    }
  };
  return {
    draft,
    problem,
    adding,
    add,
    setups: useDraftSetups(draft, edit, setups),
    pickProvider: (provider: ProviderId) => edit((now) => onProvider(now, provider)),
    look: (look: Parameters<typeof withLook>[1]) => edit((now) => withLook(now, look)),
    goTo: (step: AddProviderStep) => edit((now) => atStep(now, step)),
  };
}

export type AddProviderForm = ReturnType<typeof useAddProvider>;
