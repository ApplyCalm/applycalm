import { useContext, useEffect, useRef } from "react";
import type { SaveResult } from "../../shared/import-review.ts";
import { keepAdded } from "../cvs/last-added.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { ImportPage, type ImportPageProps } from "./ImportPage.tsx";
import { savedTo, waitingIn } from "./import-route.ts";
import { useImport } from "./use-import.ts";

interface ImportScreenProps extends Pick<ImportPageProps, "route" | "state" | "around"> {
  /** Where the person goes once the entries are saved, as in the set-up. */
  readonly onSaved?: () => void;
}

/** Whether the page is still open, for a step that ends after the person left it. */
function useOpen(): { readonly current: boolean } {
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  return open;
}

/** CV import on the main process's files, run and save (ARCHITECTURE §7, step 1). */
export function ImportScreen({ route, state, around, onSaved }: ImportScreenProps) {
  const address = useContext(PageAddressContext);
  const open = useOpen();
  const saved = (result: Extract<SaveResult, { kind: "saved" }>) => {
    keepAdded(result);
    // A Save that ends after the person left the page takes them nowhere.
    if (!open.current || address.current() !== `#${route}`) return;
    if (onSaved === undefined) address.go(savedTo(result));
    else onSaved();
  };
  const { view, actions } = useImport({ application: waitingIn(route), state, saved });
  return <ImportPage {...{ route, view, actions, state, around }} />;
}
