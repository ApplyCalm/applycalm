import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { type AddStage, type AddStep, shut } from "./add-account-step.ts";
import { AddAccountDialog } from "./AddAccountDialog.tsx";
import { codexPageProps } from "./codex-page.ts";
import { StatusRow } from "./CodexDetail.tsx";
import type { ProvidersSectionProps } from "./ProvidersSection.tsx";

interface AddDialogProps {
  readonly section: ProvidersSectionProps;
  readonly onStartAdd: () => void;
  /** The heading of the account's page, which the dialog gives the focus as it closes. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly stage: AddStage;
  readonly step: AddStep;
  readonly setStage: (next: (current: AddStage) => AddStage) => void;
}

/**
 * Add account's dialog, over whichever Codex page shows, as T3 Code's over its settings. Once the
 * account is added the page shows it behind the dialog, and the dialog shows its sign-in.
 */
export function AddDialog({
  section,
  onStartAdd,
  headingRef,
  stage,
  step,
  setStage,
}: AddDialogProps) {
  const { t } = useTranslation();
  const { accounts, actions } = section;
  const { added } = stage;
  // Until the saved settings list the account, it is known by its id alone.
  const account =
    added === undefined
      ? undefined
      : (accounts.list.find((each) => each.id === added) ?? { id: added, name: "" });
  const page = account === undefined ? undefined : codexPageProps(section, account, t, onStartAdd);
  // A sign-in the person cancels ends the dialog, as T3 Code's `onSignInCancelled` does.
  const onCancelSignIn = () => {
    page?.actions.onCancelSignIn();
    setStage(shut);
  };
  return (
    <AddAccountDialog
      key={stage.round}
      open={step === "name" || step === "setup"}
      added={added !== undefined}
      name={account?.name ?? ""}
      onAdd={actions.onAddAccount}
      onAdded={(id) => setStage((current) => ({ ...current, added: id }))}
      onBrowseHome={actions.onBrowseHome}
      onClose={() => setStage(shut)}
      setup={
        page === undefined ? null : (
          <StatusRow props={{ ...page, actions: { ...page.actions, onCancelSignIn } }} />
        )
      }
      focusAfter={headingRef}
    />
  );
}
