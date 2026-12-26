import { Button, DraftField } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { choicesOf } from "../../shared/choices.ts";
import { type CollectorAnswer, traceAddress, type TracesBridge } from "../../shared/traces.ts";
import { useLocale } from "../i18n.ts";
import type { SettingsState } from "../use-settings.ts";
import { SaveFailed } from "./GeneralSettings.tsx";
import { SettingsRow } from "./providers/SettingsRow.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

const OFF = "disabled:bg-sunken disabled:text-ink-muted";

export interface TraceSettingsProps {
  readonly state: SettingsState;
  /** Whether the page shows, as only then a saved address is tested by itself. */
  readonly visible: boolean;
  readonly testCollector: TracesBridge["testCollector"];
}

/** A test of `address`, until its answer comes. `failed` is the app's own trouble. */
interface Tested {
  readonly address: string;
  readonly answer?: CollectorAnswer | "failed";
}

interface Said {
  readonly dot: string;
  readonly words: string;
}

function answerSaid(t: TFunction, answer: CollectorAnswer | "failed", locale: string): Said {
  if (answer === "failed") return { dot: "bg-danger", words: t("settings.traces.testFailed") };
  if (answer.kind === "connected") {
    const ms = new Intl.NumberFormat(locale).format(answer.ms);
    return { dot: "bg-success", words: t("settings.traces.connected", { ms }) };
  }
  // A status is a code, which every language writes as the protocol does.
  if (answer.kind === "rejected")
    return { dot: "bg-danger", words: t("settings.traces.rejected", { status: answer.status }) };
  if (answer.kind === "webPage") return { dot: "bg-danger", words: t("settings.traces.webPage") };
  const words =
    answer.kind === "timedOut" ? t("settings.traces.timedOut") : t("settings.traces.unreachable");
  return { dot: "bg-danger", words };
}

function saidOf(t: TFunction, typed: string, tested: Tested | undefined, locale: string): Said {
  if (typed === "") return { dot: "bg-line-strong", words: t("settings.traces.none") };
  if (tested?.address !== typed)
    return { dot: "bg-line-strong", words: t("settings.traces.notTested") };
  return tested.answer === undefined
    ? { dot: "bg-attention-icon", words: t("settings.traces.testing") }
    : answerSaid(t, tested.answer, locale);
}

/** Tests addresses, of which the last one asked about counts. */
function useTest({ visible, testCollector }: TraceSettingsProps, saved: string) {
  const [tested, setTested] = useState<Tested>();
  const [wasVisible, setWasVisible] = useState(visible);
  // The page tests again each time it shows, so what it said last time no longer holds.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    setTested(undefined);
  }
  const latest = useRef<Tested>(undefined);
  const ask = async (asked: Tested) => {
    latest.current = asked;
    const answer = await testCollector(asked.address).catch((error: unknown) => {
      // The person sees that the test itself failed. The cause goes to the developer console.
      console.error(error);
      return "failed" as const;
    });
    if (latest.current === asked) setTested({ ...asked, answer });
  };
  const askSaved = useEffectEvent(() => {
    if (saved !== "") void ask({ address: saved });
  });
  useEffect(() => {
    if (visible) askSaved();
  }, [visible]);
  return {
    // The saved address is under test from the page's first sight, before any answer.
    tested: tested ?? (visible && saved !== "" ? { address: saved } : undefined),
    test: (address: string) => {
      const asked = { address };
      setTested(asked);
      return ask(asked);
    },
  };
}

/** The address as typed, with what each button does with it. */
function useAddress(props: TraceSettingsProps) {
  const { state } = props;
  const saved = choicesOf(state.settings).traceAddress;
  const [draft, setDraft] = useState<string>();
  const [fault, setFault] = useState(false);
  const { tested, test } = useTest(props, saved);
  const presses = useRef(0);
  const text = draft ?? saved;
  const typed = text.trim();
  const usable = () => {
    const address = traceAddress(typed);
    setFault(address === undefined);
    return address;
  };
  return {
    saved,
    text,
    typed,
    tested,
    fault,
    changed: typed !== saved,
    type: (next: string) => {
      setDraft(next);
      setFault(false);
    },
    test: () => {
      const address = usable();
      if (address === undefined) return;
      presses.current += 1;
      void test(address);
    },
    discard: () => {
      setDraft(undefined);
      setFault(false);
    },
    save: async () => {
      if (typed === saved) return;
      if (typed !== "" && usable() === undefined) return;
      presses.current += 1;
      const press = presses.current;
      const kept = await state.saveWith(() =>
        window.applycalm.changeSettings({ traceAddress: typed }),
      );
      if (!kept) return;
      setDraft((now) => (now?.trim() === typed ? undefined : now));
      // A Test or a Save pressed since then is the one that counts.
      if (typed !== "" && press === presses.current) void test(typed);
    },
  };
}

function About() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <p>{t("settings.traces.about")}</p>
      <p>{t("settings.traces.holds")}</p>
      <p>{t("settings.traces.never")}</p>
      <p>{t("settings.traces.where")}</p>
    </div>
  );
}

/** Where the traces go now, whatever is typed and not saved yet. */
function Going({ saved }: { readonly saved: string }) {
  const { t } = useTranslation();
  return (
    <p role="status" className="flex min-w-0 flex-1 basis-60 flex-wrap gap-x-1 text-small text-ink">
      <span>{saved === "" ? t("settings.traces.off") : t("settings.traces.on")}</span>
      {saved !== "" && (
        <bdi dir="ltr" className="break-all">
          {saved}
        </bdi>
      )}
    </p>
  );
}

/**
 * The address of a developer's own collector, as T3 Code's trace export. What a trace holds and
 * where it goes stands above the field, before there is an address.
 */
export function TraceSettings(props: TraceSettingsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const address = useAddress(props);
  const testing = useRef<HTMLButtonElement>(null);
  const said = saidOf(t, address.typed, address.tested, locale);
  // Save and Discard go off once pressed, and would take the keyboard's place with them.
  const after = (then: () => unknown) => () => {
    testing.current?.focus();
    void then();
  };
  return (
    <SettingsSection
      title={t("settings.traces.section")}
      part="traces"
      after={<SaveFailed state={props.state} />}
    >
      <SettingsRow heading="h3" title={t("settings.traces.label")} description={<About />}>
        <DraftField
          label={t("settings.traces.address")}
          value={address.text}
          onType={address.type}
          onCommit={() => Promise.resolve(true)}
          onEnter={() => void address.save()}
          placeholder={t("settings.traces.example")}
          error={address.fault ? t("settings.traces.fault") : undefined}
          maxLength={2000}
          beside={
            <Button ref={testing} onClick={address.test}>
              {t("settings.traces.test")}
            </Button>
          }
        />
        <p role="status" className="flex items-center gap-2 text-small text-ink-muted">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${said.dot}`} />
          {said.words}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Going saved={address.saved} />
          <div className="flex gap-2">
            <Button disabled={!address.changed} className={OFF} onClick={after(address.discard)}>
              {t("settings.traces.discard")}
            </Button>
            <Button kind="main" disabled={!address.changed} onClick={after(address.save)}>
              {t("settings.traces.save")}
            </Button>
          </div>
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}
