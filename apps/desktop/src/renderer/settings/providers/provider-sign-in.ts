// The sign-ins and sign-outs of the providers whose own tool ApplyCalm runs. The window owns them, so
// one goes on when Settings, the agent menu or the first run closes, and each shows the same one.
import { cliProviders } from "@applycalm/harness-bridge/cli/provider";
import type { SignInMethod } from "@applycalm/harness-bridge/cli/sign-in";
import { useMemo, useSyncExternalStore } from "react";
import {
  accountOfKey,
  providerOfKey,
  type ProviderSignInPage,
  type ProviderSignInResult,
  type ProviderSignOutResult,
  type ToolKey,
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
// Each by the key of its setup.
const states = new Map<ToolKey, SignInState>();
const listeners = new Set<() => void>();
let ended = 0;
let hearing = false;

const stateOf = (key: ToolKey) => states.get(key) ?? IDLE;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function set(key: ToolKey, state: SignInState) {
  states.set(key, state);
  if (state.kind === "idle") ended += 1;
  for (const listener of listeners) listener();
}

/** A page told late, after a Cancel, must not bring the sign-in back. */
function hear(page: ProviderSignInPage) {
  const key = page.account ?? page.provider;
  const { kind } = stateOf(key);
  if (kind !== "starting" && kind !== "waiting") return;
  set(key, {
    kind: "waiting",
    page,
    ...(page.opened === false ? { link: "notOpened" } : {}),
  });
}

async function signIn(key: ToolKey, method?: SignInMethod) {
  const before = stateOf(key);
  const provider = cliProviders.find((id) => id === providerOfKey(key));
  if (before.kind !== "idle" || provider === undefined) return;
  if (!hearing) window.applycalm.onProviderSignInPage(hear);
  hearing = true;
  set(key, { kind: "starting" });
  const account = accountOfKey(key);
  const end = await window.applycalm
    .signInProvider({ provider, ...(account ? { account } : {}), ...(method ? { method } : {}) })
    .catch((): ProviderSignInResult => "failed");
  // A cancelled retry leaves the tool as it was, so the person can still sign in again.
  const again = end === "cancelled" && asksSignIn(before);
  set(key, again ? before : { kind: "idle", end });
}

function cancel(key: ToolKey) {
  set(key, { kind: "stopping" });
  void window.applycalm.cancelProviderSignIn(key);
}

async function withLink(key: ToolKey, act: "open" | "copy") {
  const { openProviderSignIn, copyProviderSignInLink } = window.applycalm;
  const failed = act === "open" ? "notOpened" : "notCopied";
  const asked = act === "open" ? openProviderSignIn(key) : copyProviderSignInLink(key);
  const result = await asked.catch(() => failed);
  const now = stateOf(key);
  if (now.kind !== "waiting" || result === "ended") return;
  // Whether the page opened outlives the line about the link, which a copy replaces.
  const opened = result === "opened" ? true : result === "notOpened" ? false : now.page.opened;
  const page = { ...now.page, opened };
  set(
    key,
    result === "opened" ? { kind: "waiting", page } : { kind: "waiting", page, link: result },
  );
}

async function signOut(key: ToolKey) {
  if (stateOf(key).kind !== "idle") return;
  set(key, { kind: "signingOut" });
  const result = await window.applycalm
    .signOutProvider(key)
    .catch((): ProviderSignOutResult => "failed");
  if (result === "signedOut") set(key, IDLE);
  else set(key, { kind: "idle", end: result === "busy" ? "busy" : "signOutFailed" });
}

/** The sign-in of the setup of `key` as it stands, and what the person can do with it. */
export function useProviderSignIn(key: ToolKey) {
  const state = useSyncExternalStore(subscribe, () => stateOf(key));
  return useMemo(
    () => ({
      state,
      signIn: (method?: SignInMethod) => void signIn(key, method),
      cancel: () => cancel(key),
      openPage: () => void withLink(key, "open"),
      copyLink: () => void withLink(key, "copy"),
      signOut: () => void signOut(key),
    }),
    [state, key],
  );
}
export type ProviderSignInView = ReturnType<typeof useProviderSignIn>;

/** Counts the sign-ins and sign-outs that ended, after each of which the models may be others. */
export const useSignInsEnded = () => useSyncExternalStore(subscribe, () => ended);
