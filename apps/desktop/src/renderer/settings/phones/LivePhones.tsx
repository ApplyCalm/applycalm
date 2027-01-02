import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PhonesView } from "../../../shared/phones.ts";
import { latestReads } from "../../latest.ts";
import { usePageShown } from "../../page-shown.ts";
import { ReadFailed } from "../../ReadFailed.tsx";
import { SettingsSection } from "../SettingsSection.tsx";
import { Phones } from "./Phones.tsx";

const readPhones = (): Promise<PhonesView | "failed"> =>
  window.applycalm.getPhones().catch(() => "failed" as const);

/** How soon a read that failed is tried again, while what was read before stays on show. */
const AGAIN_MS = 3000;

/** What the page knows: the phones as last read, or that none could be read yet. */
interface Known {
  readonly view: PhonesView | "failed" | undefined;
  /** The latest read failed, so `view` is of before it. */
  readonly old: boolean;
}

/** One read that fails takes nothing from the person, who may be in the middle of the guide. */
function after({ view }: Known, next: PhonesView | "failed"): Known {
  if (next !== "failed" || view === undefined) return { view: next, old: false };
  return { view, old: view !== "failed" };
}

/** The person closed the code or the question, so it goes also while no read can tell of that. */
const closed = ({ view, old }: Known): Known => ({
  view: view === undefined || view === "failed" ? view : { ...view, pairing: null },
  old,
});

/** Whether the code that lasts until `until` is too old, which it becomes while it shows. */
function useEnded(until: number | undefined): boolean {
  const [ended, setEnded] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (until === undefined) return undefined;
    // A long timer stands still while the computer sleeps, and the code's time goes on.
    const look = () => {
      if (Date.now() >= until) setEnded(until);
    };
    look();
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until !== undefined && ended === until;
}

/**
 * The person's phones, read again at each change the app tells of. With Phone access off it tells
 * of none, so they are read as the person comes back too, who may have turned Tailscale on.
 */
export function LivePhones({ visible }: { readonly visible: boolean }) {
  const { t } = useTranslation();
  const [{ view, old }, setKnown] = useState<Known>({ view: undefined, old: false });
  const again = useRef<() => Promise<void>>(undefined);
  const look = useCallback(async () => again.current?.(), []);
  const looksAgain = usePageShown() && visible && old;
  const pairing = view === undefined || view === "failed" ? null : view.pairing;
  const ended = useEnded(pairing?.state === "code" ? pairing.until : undefined);
  useEffect(() => {
    const reader = latestReads((next: PhonesView | "failed") =>
      setKnown((known) => after(known, next)),
    );
    const read = () => reader.read(readPhones);
    const load = () => void read();
    again.current = read;
    load();
    const stop = window.applycalm.onPhonesChanged(load);
    window.addEventListener("focus", load);
    return () => {
      window.removeEventListener("focus", load);
      stop();
      reader.stop();
    };
  }, []);
  useEffect(() => {
    if (!looksAgain) return undefined;
    const timer = setInterval(() => void look(), AGAIN_MS);
    return () => clearInterval(timer);
  }, [looksAgain, look]);
  // A code or a question nobody looks at any more is put away, and a phone that asks is refused.
  useEffect(() => (visible ? () => void window.applycalm.stopPairing() : undefined), [visible]);
  if (view === undefined) return null;
  if (view === "failed")
    return (
      <SettingsSection
        title={t("settings.phones.section")}
        description={t("settings.phones.sectionDescription")}
      >
        <ReadFailed
          small
          words={t("settings.phones.loadFailed")}
          again={look}
          className="px-4 py-3"
        />
      </SettingsSection>
    );
  const stopPairing = () => window.applycalm.stopPairing().then(() => setKnown(closed));
  const actions = { ...window.applycalm, stopPairing };
  return <Phones {...{ visible, view, old, actions, look }} codeEnded={ended} />;
}
