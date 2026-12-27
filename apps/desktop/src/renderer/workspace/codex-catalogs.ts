import { use, useEffect, useRef, useState } from "react";
import { andCustomCodex } from "../custom-models.ts";
import { knownCodex, useKnownProviders } from "../known-providers.ts";
import { MenuModelsContext } from "../menu-models.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { listsModels, modelsStatus } from "./agent-pick.ts";
import type { Source } from "./picker-models.ts";
import { keyOf, setupOf } from "./sources.ts";

export type Catalogs = Readonly<Record<string, CodexView>>;

export interface AccountStatus {
  readonly codex: CodexView | undefined;
  readonly firstRead: boolean;
  /** Whether any of the models shown are the last check's, while a new one runs. */
  readonly checking: boolean;
  readonly homeChanged: boolean;
  readonly accountFolderChanged: boolean;
  readonly folderUnusable: boolean;
  /** The account the person added whose folder changed, or null when none of those did. */
  readonly changedAccount: string | null;
  /** Whether a check failed for a reason Codex's own folder doesn't explain. */
  readonly failed: boolean;
  /** Whether Codex isn't on this computer, which another read may find. */
  readonly missing: boolean;
  readonly retry: (() => void) | undefined;
}

/** A list from the last check stands until this visit's own answers. The person's models join both. */
function useViews(catalogs: Catalogs, sources: readonly Source[]) {
  const known = useKnownProviders();
  const { customOf } = use(MenuModelsContext);
  const listOf = (id: string): CodexView | undefined => {
    const view = catalogs[id];
    if (view !== undefined && view !== "loading") return view;
    const last = knownCodex(known, setupOf(id));
    return last !== undefined && listsModels(last) ? last : view;
  };
  const viewOf = (id: string): CodexView | undefined => {
    const view = listOf(id);
    if (view === undefined || typeof view === "string") return view;
    return andCustomCodex(view, customOf(keyOf(id)));
  };
  const shown = sources.flatMap(({ id }) => {
    const view = viewOf(id);
    return view === undefined ? [] : [[id, view] as const];
  });
  return { viewOf, shown: { ...catalogs, ...Object.fromEntries(shown) } };
}

/** What is wrong with the folders of `accounts`, and which added one has the change. */
function foldersOf(accounts: readonly Source[], viewOf: (id: string) => CodexView | undefined) {
  const at = (status: ReturnType<typeof modelsStatus>) =>
    accounts.find(({ id }) => modelsStatus(viewOf(id) ?? "loading") === status);
  const [home, folder] = [at("homeChanged"), at("accountFolderChanged")];
  const changed = home ?? folder;
  return {
    homeChanged: home !== undefined,
    accountFolderChanged: folder !== undefined,
    folderUnusable: at("folderUnusable") !== undefined,
    changedAccount: changed === undefined ? null : setupOf(changed.id),
  };
}

/** Whether Try again can bring another answer than `view`. */
const readsAgain = (view: CodexView | undefined): boolean =>
  ["failed", "folderUnusable", "missing"].includes(modelsStatus(view ?? "loading") ?? "");

/** Read only accounts the person uses, browses or has starred. Retry empty checks on reopening. */
export function useCatalogs(
  read: (account: string | null) => Promise<CodexView>,
  sources: readonly Source[],
  open: boolean,
) {
  const [catalogs, setCatalogs] = useState<Catalogs>({});
  const { viewOf, shown } = useViews(catalogs, sources);
  const asked = useRef(new Set<string>());
  const ids = sources
    .filter((source) => source.kind === "model")
    .map(({ id }) => id)
    .join("\n");
  useEffect(() => {
    if (!open) {
      for (const [id, view] of Object.entries(catalogs))
        if (view !== "loading" && !listsModels(view)) asked.current.delete(id);
      return;
    }
    if (!ids) return;
    const readOne = async (id: string) => {
      if (asked.current.has(id)) return;
      asked.current.add(id);
      if (catalogs[id] && catalogs[id] !== "loading")
        setCatalogs((current) => ({ ...current, [id]: "loading" }));
      const account = setupOf(id);
      const view = await read(account);
      // Only named accounts can be removed and added again. Retry the default folder in place.
      const retry = account === null && typeof view !== "string" && view.state === "homeChanged";
      setCatalogs((current) => ({ ...current, [id]: retry ? "failed" : view }));
    };
    for (const id of ids.split("\n")) void readOne(id);
  }, [ids, open, read, catalogs]);
  const statusOf = (visible: readonly Source[]): AccountStatus => {
    const accounts = visible.filter(({ kind }) => kind === "model");
    const readings = accounts.map(({ id }) => viewOf(id) ?? "loading");
    // Try again reads a folder the person may since have mended, as well as a failed check.
    const failed = accounts.filter(({ id }) => readsAgain(viewOf(id)));
    const codex = readings.includes("loading")
      ? ("loading" as const)
      : readings.find((reading) => modelsStatus(reading) !== undefined);
    const retry = () => {
      for (const { id } of failed) asked.current.delete(id);
      setCatalogs((current) => ({
        ...current,
        ...Object.fromEntries(failed.map(({ id }) => [id, "loading" as const])),
      }));
    };
    return {
      codex,
      firstRead: accounts.some(({ id }) => viewOf(id) === undefined),
      checking: accounts.some(({ id }) => (catalogs[id] ?? "loading") === "loading"),
      ...foldersOf(accounts, viewOf),
      failed: readings.some((view) => modelsStatus(view) === "failed"),
      missing: readings.some((view) => modelsStatus(view) === "missing"),
      retry: failed.length ? retry : undefined,
    };
  };
  return { catalogs: shown, statusOf };
}
