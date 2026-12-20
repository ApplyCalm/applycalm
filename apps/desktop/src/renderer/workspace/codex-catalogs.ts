import { useEffect, useRef, useState } from "react";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { listsModels, modelsStatus } from "./agent-pick.ts";
import type { Source } from "./picker-models.ts";

export const accountOf = (source: string) => (source === "codex" ? null : source);

export type Catalogs = Readonly<Record<string, CodexView>>;

export interface AccountStatus {
  readonly codex: CodexView | undefined;
  readonly firstRead: boolean;
  readonly homeChanged: boolean;
  readonly accountFolderChanged: boolean;
  readonly folderUnusable: boolean;
  /** Whether a check failed for a reason Codex's own folder doesn't explain. */
  readonly failed: boolean;
  readonly retry: (() => void) | undefined;
}

/** Read only accounts the person uses, browses or has starred. Retry empty checks on reopening. */
export function useCatalogs(
  read: (account: string | null) => Promise<CodexView>,
  sources: readonly Source[],
  open: boolean,
) {
  const [catalogs, setCatalogs] = useState<Catalogs>({});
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
      const account = accountOf(id);
      const view = await read(account);
      // Only named accounts can be removed and added again. Retry the default folder in place.
      const retry = account === null && typeof view !== "string" && view.state === "homeChanged";
      setCatalogs((current) => ({ ...current, [id]: retry ? "failed" : view }));
    };
    for (const id of ids.split("\n")) void readOne(id);
  }, [ids, open, read, catalogs]);
  const statusOf = (visible: readonly Source[]): AccountStatus => {
    const accounts = visible.filter(({ kind }) => kind === "model");
    const readings = accounts.map(({ id }) => catalogs[id] ?? "loading");
    // Try again reads a folder the person may since have mended, as well as a failed check.
    const failed = accounts.filter(({ id }) =>
      ["failed", "folderUnusable"].includes(modelsStatus(catalogs[id] ?? "loading") ?? ""),
    );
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
      firstRead: accounts.some(({ id }) => catalogs[id] === undefined),
      homeChanged: readings.some((view) => modelsStatus(view) === "homeChanged"),
      accountFolderChanged: readings.some((view) => modelsStatus(view) === "accountFolderChanged"),
      folderUnusable: readings.some((view) => modelsStatus(view) === "folderUnusable"),
      failed: readings.some((view) => modelsStatus(view) === "failed"),
      retry: failed.length ? retry : undefined,
    };
  };
  return { catalogs, statusOf };
}
