// The sign-ins and sign-outs of the providers whose own tool ApplyCalm runs. The window owns them, so
// one goes on when Settings, the agent menu or the first run closes, and each shows the same one.
import { type CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type { SignInMethod } from "@applycalm/harness-bridge/cli/sign-in";
import { useMemo, useSyncExternalStore } from "react";
import type {
  ProviderSignInPage,
  ProviderSignInResult,
  ProviderSignOutResult,
} from "../../../shared/providers.ts";

type LinkNotice = "copied" | "notCopied" | "notOpened";
/** How the last sign-in or sign-out ended, until the next one starts. */
export type SignInEnd = ProviderSignInResult | "busy" | "signOutFailed";

export type SignInState =
  | { readonly kind: "idle"; readonly end?: SignInEnd }
  | { readonly kind: "starting" }
  | { readonly kind: "waiting"; readonly page: ProviderSignInPage; readonly link?: LinkNotice }
  | { readonly kind: "stopping" }
  | { readonly kind: "signingOut" };

const TRY_AGAIN: ReadonlySet<SignInEnd | undefined> = new Set(["unconfirmed", "failed", "expired"]);

/** Whether a sign-in goes on, or ended in a way that another try may fix. */
export const asksSignIn = (state: SignInState): boolean =>
  state.kind !== "idle" || TRY_AGAIN.has(state.end);

const IDLE: SignInState = { kind: "idle" };
const states = new Map<CliProvider, SignInState>();
const listeners = new Set<() => void>();
let ended = 0;
let hearing = false;

const stateOf = (provider: CliProvider) => states.get(provider) ?? IDLE;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function set(provider: CliProvider, state: SignInState) {
  states.set(provider, state);
  if (state.kind === "idle") ended += 1;
  for (const listener of listeners) listener();
}

/** A page told late, after a Cancel, must not bring the sign-in back. */
function hear(page: ProviderSignInPage) {
  const { kind } = stateOf(page.provider);
  if (kind !== "starting" && kind !== "waiting") return;
  set(page.provider, {
    kind: "waiting",
    page,
    ...(page.opened === false ? { link: "notOpened" } : {}),
  });
}

async function signIn(provider: CliProvider, method?: SignInMethod) {
  const before = stateOf(provider);
  if (before.kind !== "idle") return;
  if (!hearing) window.applycalm.onProviderSignInPage(hear);
  hearing = true;
  set(provider, { kind: "starting" });
  const end = await window.applycalm
    .signInProvider(method ? { provider, method } : { provider })
    .catch((): ProviderSignInResult => "failed");
  // A cancelled retry leaves the tool as it was, so the person can still sign in again.
  const again = end === "cancelled" && asksSignIn(before);
  set(provider, again ? before : { kind: "idle", end });
}

function cancel(provider: CliProvider) {
  set(provider, { kind: "stopping" });
  void window.applycalm.cancelProviderSignIn(provider);
}

async function withLink(provider: CliProvider, act: "open" | "copy") {
  const { openProviderSignIn, copyProviderSignInLink } = window.applycalm;
  const failed = act === "open" ? "notOpened" : "notCopied";
  const asked = act === "open" ? openProviderSignIn(provider) : copyProviderSignInLink(provider);
  const result = await asked.catch(() => failed);
  const now = stateOf(provider);
  if (now.kind !== "waiting" || result === "ended") return;
  // Whether the page opened outlives the line about the link, which a copy replaces.
  const opened = result === "opened" ? true : result === "notOpened" ? false : now.page.opened;
  const page = { ...now.page, opened };
  set(
    provider,
    result === "opened" ? { kind: "waiting", page } : { kind: "waiting", page, link: result },
  );
}

async function signOut(provider: CliProvider) {
  if (stateOf(provider).kind !== "idle") return;
  set(provider, { kind: "signingOut" });
  const result = await window.applycalm
    .signOutProvider(provider)
    .catch((): ProviderSignOutResult => "failed");
  if (result === "signedOut") set(provider, IDLE);
  else set(provider, { kind: "idle", end: result === "busy" ? "busy" : "signOutFailed" });
}

/** The provider's sign-in as it stands, and what the person can do with it. */
export function useProviderSignIn(provider: CliProvider) {
  const state = useSyncExternalStore(subscribe, () => stateOf(provider));
  return useMemo(
    () => ({
      state,
      signIn: (method?: SignInMethod) => void signIn(provider, method),
      cancel: () => cancel(provider),
      openPage: () => void withLink(provider, "open"),
      copyLink: () => void withLink(provider, "copy"),
      signOut: () => void signOut(provider),
    }),
    [state, provider],
  );
}
export type ProviderSignInView = ReturnType<typeof useProviderSignIn>;

/** Counts the sign-ins and sign-outs that ended, after each of which the models may be others. */
export const useSignInsEnded = () => useSyncExternalStore(subscribe, () => ended);
