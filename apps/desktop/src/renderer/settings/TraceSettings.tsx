import { Button, DraftField } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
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

/** The address as typed in `field`, with what each button does with it. */
function useAddress(props: TraceSettingsProps, field: RefObject<HTMLInputElement | null>) {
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
    // The keyboard goes to what has to be put right, also from a button.
    if (address === undefined) field.current?.focus();
    return address;
  };
  /** Whether what is typed can be saved. Nothing typed can, as it ends the traces. */
  const savable = () => {
    if (typed !== "") return usable() !== undefined;
    // A Test of the empty field may have found it no address.
    setFault(false);
    return true;
  };
  return {
    saved,
    text,
    typed,
    tested,
    fault,
    changed: typed !== saved,
    savable,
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
      if (typed === saved || !savable()) return;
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

interface GoingProps {
  readonly saved: string;
  /** What is typed differs from `saved`, which goes on until the person saves. */
  readonly unsaved?: boolean;
}

/** Where the traces go now, whatever is typed or tested. */
function Going({ saved, unsaved = false }: GoingProps) {
  const { t } = useTranslation();
  const off = unsaved ? t("settings.traces.unsavedOff") : t("settings.traces.off");
  const on = unsaved ? t("settings.traces.unsavedOn") : t("settings.traces.on");
  return (
    <span className="flex flex-wrap gap-x-1 text-ink">
      <span>{saved === "" ? off : on}</span>
      {saved !== "" && (
        <bdi dir="ltr" className="break-all">
          {saved}
        </bdi>
      )}
    </span>
  );
}

/** Whether traces are on, and before the field what they hold and what a Test sends. */
function About({ saved }: { readonly saved: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex max-w-xl flex-col gap-2">
      <p role="status">
        <Going saved={saved} />
      </p>
      <p>{t("settings.traces.about")}</p>
      <p>{t("settings.traces.holds")}</p>
      <p>{t("settings.traces.never")}</p>
      <p>{t("settings.traces.where")}</p>
      <p>{t("settings.traces.tests")}</p>
    </div>
  );
}

interface FootProps {
  readonly address: ReturnType<typeof useAddress>;
  readonly testing: RefObject<HTMLButtonElement | null>;
}

/** That what is typed is not saved, with Discard and Save. */
function Foot({ address, testing }: FootProps) {
  const { t } = useTranslation();
  // Save and Discard go off once pressed, and would take the keyboard's place with them.
  const after = (then: () => unknown) => {
    testing.current?.focus();
    void then();
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="status" className="min-w-0 flex-1 basis-60 text-small">
        {address.changed ? <Going saved={address.saved} unsaved /> : null}
      </p>
      <div className="flex gap-2">
        <Button disabled={!address.changed} className={OFF} onClick={() => after(address.discard)}>
          {t("settings.traces.discard")}
        </Button>
        <Button
          kind="main"
          disabled={!address.changed}
          onClick={() => {
            if (address.savable()) after(address.save);
          }}
        >
          {t("settings.traces.save")}
        </Button>
      </div>
    </div>
  );
}

/**
 * The address of a developer's own collector, as T3 Code's trace export. Above the field stand
 * whether traces are on, what they hold and what a Test sends, before there is an address.
 */
export function TraceSettings(props: TraceSettingsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const field = useRef<HTMLInputElement>(null);
  const testing = useRef<HTMLButtonElement>(null);
  const address = useAddress(props, field);
  const said = saidOf(t, address.typed, address.tested, locale);
  return (
    <SettingsSection
      title={t("settings.traces.section")}
      part="traces"
      after={<SaveFailed state={props.state} />}
    >
      <SettingsRow
        heading="h3"
        title={t("settings.traces.label")}
        description={<About saved={address.saved} />}
      >
        <DraftField
          ref={field}
          label={t("settings.traces.address")}
          value={address.text}
          onType={address.type}
          onCommit={() => Promise.resolve(true)}
          onEnter={() => void address.save()}
          placeholder={t("settings.traces.example")}
          error={address.fault ? t("settings.traces.fault") : undefined}
          alerts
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
        <Foot address={address} testing={testing} />
      </SettingsRow>
    </SettingsSection>
  );
}
