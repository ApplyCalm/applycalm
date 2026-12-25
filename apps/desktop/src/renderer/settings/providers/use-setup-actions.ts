import { useCallback, useRef } from "react";
import type { SetupAdd, SetupAdded, SetupLook } from "../../../shared/setup-calls.ts";
import { providerOfKey } from "../../../shared/providers.ts";
import type { SettingsState } from "../../use-settings.ts";
import type { AddOutcome } from "./add-problem.ts";

/** Adds an account through `ask`, and answers with what main says. It throws when nothing was kept. */
export async function addThrough(
  saveWith: SettingsState["saveWith"],
  ask: () => Promise<SetupAdded>,
): Promise<SetupAdded> {
  // In turn with the other changes, so the answer cannot bring back an account removed since.
  const answer: { added?: SetupAdded; failure?: unknown } = {};
  const kept = await saveWith(async () => {
    try {
      answer.added = await ask();
    } catch (error: unknown) {
      // The form says no account was added, so the page does not say that the save failed.
      answer.failure = error;
      return undefined;
    }
    return answer.added.kind === "added" ? answer.added.settings : undefined;
  });
  const { added, failure } = answer;
  if (added === undefined || (added.kind === "added" && !kept))
    throw new Error("The account was not added.", { cause: failure });
  return added;
}

interface After {
  /** Starts OpenAI's sign-in in an account's home. */
  readonly signIn: (account: string) => void;
  readonly checkCodex: () => void;
  readonly checkProviders: () => void;
}

/** Add provider, and the look and the removal of what it added to a provider other than Codex. */
export function useSetupActions(
  { saveWith }: Pick<SettingsState, "saveWith">,
  { signIn, checkCodex, checkProviders }: After,
) {
  const onAddProvider = useCallback(
    async (add: SetupAdd): Promise<AddOutcome> => {
      const added = await addThrough(saveWith, () => window.applycalm.addSetup(add));
      if (added.kind !== "added") return added.kind;
      const { provider, home } = add.tool;
      location.hash = `settings/${provider}/${added.id}`;
      // A Codex folder ApplyCalm made has no sign-in yet. One the person named has its own.
      if (provider !== "codex") checkProviders();
      else if (home === undefined) signIn(added.id);
      else checkCodex();
      return { added: added.id };
    },
    [saveWith, signIn, checkCodex, checkProviders],
  );
  const onSetupLook = useCallback(
    (look: SetupLook) => void saveWith(() => window.applycalm.changeSetupLook(look)),
    [saveWith],
  );
  // A second Remove while the first still runs would ask the main process twice.
  const removing = useRef(new Set<string>());
  const onRemoveSetup = useCallback(
    (id: string) => {
      if (removing.current.has(id)) return;
      removing.current.add(id);
      const remove = async () => {
        try {
          const removed = await saveWith(() => window.applycalm.removeSetup(id));
          const provider = providerOfKey(id);
          // The setup's page is gone, so the page shows the provider's own.
          if (removed && provider && location.hash === `#settings/${provider}/${id}`)
            location.hash = `settings/${provider}`;
        } finally {
          removing.current.delete(id);
        }
      };
      void remove();
    },
    [saveWith],
  );
  return { onAddProvider, onSetupLook, onRemoveSetup };
}
