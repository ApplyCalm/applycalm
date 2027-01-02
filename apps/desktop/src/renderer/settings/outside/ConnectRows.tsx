// How an agent outside ApplyCalm connects: the text to copy, the address and the key.
import { Check, Copy, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog } from "@applycalm/ui";
import { SettingsRow } from "../providers/SettingsRow.tsx";
import { connectText, type OutsideOn } from "./connect-text.ts";

const COPIED_MS = 2000;
const ICONS = { idle: Copy, copied: Check, failed: TriangleAlert } as const;

/** Tells `onLeft` that the person left the page. Settings keeps a section alive while another shows. */
function useLeft(onLeft: () => void) {
  const left = useEffectEvent(onLeft);
  useEffect(() => {
    const leave = () => left();
    addEventListener("hashchange", leave);
    return () => removeEventListener("hashchange", leave);
  }, []);
}

interface CopyProps {
  readonly text: string;
  readonly words: string;
  /** The button's name where several say the same word. */
  readonly name?: string;
  readonly kind?: "main" | "quiet";
  readonly size?: "usual" | "small";
  /** The clipboard refused it, so the person needs to see what to select. */
  readonly onFailed?: () => void;
}

/** Copies `text`, and says so on the button for a moment, or what to do when that failed. */
export function useCopy(props: CopyProps) {
  const { text, words, name, kind = "quiet", size = "small", onFailed } = props;
  const { t } = useTranslation();
  const [came, setCame] = useState<{ readonly text: string; readonly how: "copied" | "failed" }>();
  // What the button said holds for the text it copied, which Revoke and another port change.
  const state = came?.text === text ? came.how : "idle";
  useEffect(() => {
    if (came?.how !== "copied") return undefined;
    const timer = setTimeout(() => setCame(undefined), COPIED_MS);
    return () => clearTimeout(timer);
  }, [came]);
  // A copy that fails after the person left would show the key as they come back.
  const latest = useRef(0);
  useLeft(() => {
    latest.current += 1;
    setCame(undefined);
  });
  const copy = () => {
    const mine = (latest.current += 1);
    const end = (how: "copied" | "failed") => {
      if (mine !== latest.current) return;
      setCame({ text, how });
      if (how === "failed") onFailed?.();
    };
    void window.applycalm.copyText(text).then(
      () => end("copied"),
      () => end("failed"),
    );
  };
  const copied = state === "copied" ? t("pack.copied") : undefined;
  const button = (
    <>
      <Button
        size={size}
        kind={kind}
        icon={ICONS[state]}
        aria-label={copied === undefined ? name : undefined}
        onClick={copy}
      >
        {copied ?? words}
      </Button>
      <span role="status" className="sr-only">
        {copied}
      </span>
    </>
  );
  const failed =
    state === "failed" ? (
      <p role="alert" className="text-small text-danger">
        {t("settings.outside.copyFailed")}
      </p>
    ) : null;
  return { button, failed };
}

interface CodeProps {
  readonly children: string;
  readonly part: string;
  /** One command, which reads from the left even where it begins with an Arabic name. */
  readonly command?: boolean;
}

/** What an agent takes, which starts at the left in both languages. Arabic lines read from the right. */
export const Code = ({ children, part, command = false }: CodeProps) => (
  <p
    dir="ltr"
    data-part={part}
    className={`rounded-control bg-sunken px-3 py-2 text-small wrap-anywhere whitespace-pre-wrap select-all ${command ? "" : "[unicode-bidi:plaintext]"}`}
  >
    {children}
  </p>
);

/** What the person asked to see, which goes again as they leave the page. */
function useAsked() {
  const [asked, setAsked] = useState<string>();
  useLeft(() => setAsked(undefined));
  return [asked, setAsked] as const;
}

function ConnectRow({ view }: { readonly view: OutsideOn }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useAsked();
  const text = connectText(t, view);
  // The text holds the key, so a new one is hidden again.
  const shown = asked === text;
  const { button, failed } = useCopy({
    text,
    words: t("settings.outside.copyText"),
    kind: "main",
    onFailed: () => setAsked(text),
  });
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.connect")}
      description={t("settings.outside.connectDescription")}
      control={
        <>
          <Button
            size="small"
            aria-expanded={shown}
            onClick={() => setAsked(shown ? undefined : text)}
          >
            {shown ? t("settings.outside.hideText") : t("settings.outside.showText")}
          </Button>
          {button}
        </>
      }
    >
      {failed}
      {shown ? <Code part="outside-text">{text}</Code> : null}
    </SettingsRow>
  );
}

function AddressRow({ address }: { readonly address: string }) {
  const { t } = useTranslation();
  const { button, failed } = useCopy({
    text: address,
    words: t("settings.outside.copy"),
    name: t("settings.outside.copyAddress"),
  });
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.address")}
      description={t("settings.outside.addressDescription")}
      control={button}
    >
      <Code part="outside-address">{address}</Code>
      {failed}
    </SettingsRow>
  );
}

interface KeyProps {
  readonly value: string;
  /** Revoke has just made this key. */
  readonly revoked: boolean;
  readonly onRevoke: () => void;
}

/** The key stays hidden until the person asks, as others may see the screen. */
function KeyRow({ value, revoked, onRevoke }: KeyProps) {
  const { t } = useTranslation();
  // The key itself, so a new one is hidden again.
  const [asked, setAsked] = useAsked();
  const shown = asked === value;
  const { button, failed } = useCopy({
    text: value,
    words: t("settings.outside.copy"),
    name: t("settings.outside.copyKey"),
    onFailed: () => setAsked(value),
  });
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.key")}
      description={t("settings.outside.keyDescription")}
      control={
        <>
          <Button
            size="small"
            aria-label={shown ? t("settings.outside.hideKey") : t("settings.outside.showKey")}
            onClick={() => setAsked(shown ? undefined : value)}
          >
            {shown ? t("settings.outside.hide") : t("settings.outside.show")}
          </Button>
          {button}
          <RevokeButton onRevoke={onRevoke} />
        </>
      }
    >
      <div>
        {shown ? (
          <Code part="outside-key">{value}</Code>
        ) : (
          <p
            dir="ltr"
            aria-hidden="true"
            className="rounded-control bg-sunken px-3 py-2 text-small text-ink-muted select-none"
          >
            {"•".repeat(24)}
          </p>
        )}
        {/* The region stays, so a screen reader hears its words as they come. */}
        <p role="status" className={`text-small ${revoked ? "mt-3" : ""}`}>
          {revoked ? t("settings.outside.revoked") : null}
        </p>
      </div>
      {failed}
    </SettingsRow>
  );
}

/** Asks first, as every agent the person connected has to be connected again after it. */
function RevokeButton({ onRevoke }: { readonly onRevoke: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" kind="remove" onClick={() => setOpen(true)}>
        {t("settings.outside.revoke")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("settings.outside.revokeAsk")}
        confirm={t("settings.outside.revoke")}
        cancel={t("settings.outside.keep")}
        onConfirm={() => {
          setOpen(false);
          onRevoke();
        }}
      >
        <p>{t("settings.outside.revokeChanges")}</p>
      </ConfirmDialog>
    </>
  );
}

/** Revoke alone, with why the person needs it, where there is no key to show. */
export function RevokeRow({
  description,
  onRevoke,
}: {
  readonly description: ReactNode;
  readonly onRevoke: () => void;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      heading="h3"
      title={t("settings.outside.key")}
      description={description}
      control={<RevokeButton onRevoke={onRevoke} />}
    />
  );
}

interface ConnectRowsProps extends Omit<KeyProps, "value"> {
  readonly view: OutsideOn;
}

export const ConnectRows = ({ view, ...key }: ConnectRowsProps) => (
  <>
    <ConnectRow view={view} />
    <AddressRow address={view.address} />
    <KeyRow value={view.key} {...key} />
  </>
);
