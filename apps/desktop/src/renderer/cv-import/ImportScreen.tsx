import { useContext, useMemo } from "react";
import type { Saved } from "../../shared/import-review.ts";
import { keepAdded } from "../cvs/last-added.ts";
import { PageAddressContext } from "../frame/page-address.ts";
import { ImportPage, type ImportPageProps } from "./ImportPage.tsx";
import { savedTo, waitingIn } from "./import-route.ts";
import { useImport } from "./use-import.ts";

interface ImportScreenProps extends Pick<ImportPageProps, "route" | "state" | "around"> {
  /** Where the person goes once the entries are saved, as in the set-up. */
  readonly onSaved?: () => void;
}

/** CV import on the main process's files, run and save (ARCHITECTURE §7, step 1). */
export function ImportScreen({ route, state, around, onSaved }: ImportScreenProps) {
  const address = useContext(PageAddressContext);
  const saved = (result: Saved) => {
    keepAdded(result);
    // A Save that ends after the person left the page takes them nowhere.
    if (address.current() !== `#${route}`) return;
    if (onSaved === undefined) address.go(savedTo(result));
    else onSaved();
  };
  const from = useMemo(() => waitingIn(route), [route]);
  const { view, late, actions } = useImport({ from, state, saved });
  return <ImportPage {...{ route, view, late, actions, state, around }} />;
}
