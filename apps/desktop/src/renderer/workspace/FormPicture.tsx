// The ready card's picture of the form, as the app kept it when the agent handed the form over
// (PRD, Journey B step 8). The card names it once the app has kept it, a moment after the card
// first shows.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRunActions } from "./run-actions.ts";

/** Where the picture is kept: the fill run, and how many handoffs came before its own in the run. */
export interface FormPictureAt {
  readonly run: number;
  readonly handoff: number;
}

interface Shown {
  readonly key: string;
  readonly address: string;
}

/** The picture at `at` as an address the page draws, once the main process gave it. */
function useKept(at: FormPictureAt | undefined): string | undefined {
  const ask = useRunActions()?.formPicture;
  const [shown, setShown] = useState<Shown>();
  const run = at?.run;
  const handoff = at?.handoff;
  const key = `${run}-${handoff}`;
  useEffect(() => {
    if (ask === undefined || run === undefined || handoff === undefined) return undefined;
    let live = true;
    const read = async () => {
      const address = await ask(run, handoff);
      if (live && address !== null) setShown({ key, address });
    };
    void read();
    return () => {
      live = false;
    };
  }, [ask, run, handoff, key]);
  return shown?.key === key ? shown.address : undefined;
}

/**
 * The form as it was handed over, or nothing while the app has no picture of it. It keeps clear
 * of the card's folded corner, which is wider than the card's padding.
 */
export function FormPicture({ at }: { readonly at: FormPictureAt | undefined }) {
  const { t } = useTranslation();
  const address = useKept(at);
  if (address === undefined) return null;
  return (
    <img
      src={address}
      alt={t("ready.picture")}
      decoding="async"
      className="me-1 h-24 w-32 shrink-0 rounded-chip border border-line bg-paper object-cover object-top"
    />
  );
}
