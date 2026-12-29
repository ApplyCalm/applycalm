// The sign-in of a provider's own tool, as Settings, the agent menu, a run's notice and the first run
// show it: what to do now, and the buttons for it.
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { TFunction } from "i18next";
import { Check, Copy, ExternalLink, LogIn } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { useFrameData } from "../../frame/frame-data.ts";
import { isolated } from "../../format.ts";
import { latestMoves } from "../../latest.ts";
import { type ProviderSignInView, type SignInEnd, useProviderSignIn } from "./provider-sign-in.ts";
import { providerName } from "./provider-words.ts";
import { useKeptFocus } from "./use-kept-focus.ts";

function endWords(t: TFunction, end: SignInEnd, name: string): string {
  const words: Record<SignInEnd, string> = {
    signedIn: t("settings.providers.tool.signedInDone", { name }),
    unconfirmed: t("settings.providers.tool.unconfirmed", { name }),
    cancelled: t("settings.providers.signInCancelled"),
    expired: t("settings.providers.tool.expired"),
    failed: t("settings.providers.tool.failed", { name }),
    missing: t("settings.providers.cli.missing", { name }),
    busy: t("settings.providers.tool.busy", { name }),
    signOutFailed: t("settings.providers.signOutFailed"),
  };
  return words[end];
}

const QUIET_ENDS: ReadonlySet<SignInEnd> = new Set(["signedIn", "cancelled"]);

/** How the last sign-in or sign-out ended, for a reader too. */
export function SignInEndLine({ end, name }: { readonly end: SignInEnd; readonly name: string }) {
  const { t } = useTranslation();
  const quiet = QUIET_ENDS.has(end);
  return (
    <p role={quiet ? "status" : "alert"} className={quiet ? "text-ink-muted" : "text-danger"}>
      {endWords(t, end, name)}
    </p>
  );
}

function LinkLine({ link }: { readonly link: "copied" | "notCopied" | "notOpened" }) {
  const { t } = useTranslation();
  const words = {
    copied: t("settings.providers.signInLinkCopied"),
    notCopied: t("settings.providers.signInLinkNotCopied"),
    notOpened: t("settings.providers.signInPageNotOpened"),
  };
  return link === "copied" ? (
    <p role="status">{words[link]}</p>
  ) : (
    <p role="alert" className="text-danger">
      {words[link]}
    </p>
  );
}

/** The code the person types on the vendor's page. */
function PageCode({ code }: { readonly code: string }) {
  const { t } = useTranslation();
  const [came, setCame] = useState<"copied" | "failed">();
  const copied = came === "copied";
  const [moves] = useState(latestMoves);
  const copy = () => {
    const leads = moves.begin();
    const tell = (end: "copied" | "failed") => (leads() ? setCame(end) : undefined);
    void window.applycalm.copyText(code).then(
      () => tell("copied"),
      () => tell("failed"),
    );
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>{t("settings.providers.tool.code")}</span>
      <bdi dir="ltr" className="text-heading font-medium text-ink select-all">
        {code}
      </bdi>
      <IconButton
        icon={copied ? Check : Copy}
        name={copied ? t("pack.copied") : t("settings.providers.tool.copyCode")}
        onClick={copy}
      />
      {came === "failed" ? (
        <p role="alert" className="basis-full text-danger">
          {t("settings.outside.copyFailed")}
        </p>
      ) : null}
    </div>
  );
}

interface WordsProps {
  readonly provider: CliProvider;
  readonly view: ProviderSignInView;
  /** The words around this block already say that the tool is signed out. */
  readonly told?: boolean;
}

/** What the person does now, or how the last try ended. */
export function SignInWords({ provider, view: { state }, told = false }: WordsProps) {
  const { t } = useTranslation();
  const name = providerName(t, provider);
  if (state.kind === "starting")
    return <p role="status">{t("settings.providers.tool.starting", { name })}</p>;
  if (state.kind === "stopping")
    return <p role="status">{t("settings.providers.signInCancelling")}</p>;
  if (state.kind === "signingOut") return <p role="status">{t("settings.providers.signingOut")}</p>;
  if (state.kind === "idle")
    return state.end && state.end !== "signedIn" ? (
      <SignInEndLine end={state.end} name={name} />
    ) : told ? null : (
      <p>{t("settings.providers.tool.signedOut", { name })}</p>
    );
  const { site, code } = state.page;
  return (
    <>
      <p role="status">
        {site === null
          ? t("settings.providers.tool.starting", { name })
          : t("settings.providers.tool.waiting", { site: isolated(site) })}
      </p>
      {code === null ? null : <PageCode key={code} code={code} />}
      {state.link ? <LinkLine link={state.link} /> : null}
    </>
  );
}

/** A held button keeps the keyboard's place and looks held, as the page's others do. */
export const HELD =
  "aria-disabled:bg-sunken aria-disabled:text-ink-muted aria-disabled:hover:bg-lit";

interface ButtonsProps {
  readonly view: ProviderSignInView;
  /** The tool's account is being read anew, so Sign in waits for the answer. */
  readonly waiting?: boolean;
}

/** Sign in, or the running sign-in's page, its link and its Cancel. */
export function ToolSignInButtons({ view, waiting = false }: ButtonsProps) {
  const { t } = useTranslation();
  const { state } = view;
  if (state.kind === "idle")
    return (
      <Button
        size="small"
        kind="main"
        icon={LogIn}
        pointing
        aria-disabled={waiting}
        className={HELD}
        onClick={() => {
          if (!waiting) view.signIn();
        }}
      >
        {t("settings.providers.signIn")}
      </Button>
    );
  if (state.kind !== "starting" && state.kind !== "waiting") return null;
  return (
    <>
      {state.kind === "waiting" && state.page.site !== null ? (
        <>
          <Button size="small" icon={ExternalLink} onClick={view.openPage}>
            {t("settings.providers.openSignIn")}
          </Button>
          {/* The words above ask for a copy when the page did not open, so this one has words. */}
          {state.page.opened === false ? (
            <Button size="small" icon={Copy} onClick={view.copyLink}>
              {t("settings.providers.copySignInLink")}
            </Button>
          ) : (
            <IconButton
              icon={Copy}
              name={t("settings.providers.copySignInLink")}
              onClick={view.copyLink}
            />
          )}
        </>
      ) : null}
      {/* Cancel takes Sign in's place, so the second click of a double click lands on it. */}
      <Button size="small" onClick={(event) => event.detail < 2 && view.cancel()}>
        {t("settings.providers.cancelSignIn")}
      </Button>
    </>
  );
}

/** The whole sign-in in one block, where no row holds its parts. */
export function ToolSignIn({
  provider,
  account = null,
  told,
  waiting = false,
}: Pick<WordsProps, "provider" | "told"> &
  Pick<ButtonsProps, "waiting"> & {
    /** The setup the person added to it, or null for its own. */
    readonly account?: string | null | undefined;
  }) {
  const { t } = useTranslation();
  const view = useProviderSignIn(account ?? provider);
  const { words, part } = useKeptFocus();
  const { state } = view;
  // A sign-in from before this block showed does not make the tool signed in now.
  const [began, begin] = useState(false);
  if (!began && state.kind !== "idle") begin(true);
  const done = began && state.kind === "idle" && state.end === "signedIn";
  return (
    <div {...part} className="flex flex-col items-start gap-2" data-part="tool-sign-in">
      <div ref={words} tabIndex={-1} className="flex flex-col gap-1 text-small outline-none">
        {done ? (
          <SignInEndLine end="signedIn" name={providerName(t, provider)} />
        ) : (
          <SignInWords provider={provider} view={view} told={told ?? false} />
        )}
      </div>
      {done ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <ToolSignInButtons view={view} waiting={waiting} />
        </div>
      )}
    </div>
  );
}

/**
 * The way to the page of `account` in Settings, or of the person's own Codex, whose sign-in offers
 * ChatGPT and an API key.
 */
export function CodexSignInLink({ account }: { readonly account: string | undefined }) {
  const { t } = useTranslation();
  const { base } = useFrameData();
  return (
    <a
      href={`${base}settings/codex${account === undefined ? "" : `/${account}`}`}
      className={`inline-flex h-8 w-fit items-center gap-1.5 rounded-control border border-line-strong bg-raised px-2 text-small text-ink hover:bg-lit ${FOCUS}`}
    >
      <Icon icon={LogIn} pointing />
      {t("settings.providers.tool.openCodex")}
    </a>
  );
}
