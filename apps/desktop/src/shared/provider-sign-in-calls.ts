// The page's calls for the sign-in and sign-out of a provider's own tool, each setup by its key.
import type {
  ProviderSignIn,
  ProviderSignInPage,
  ProviderSignInResult,
  ProviderSignOutResult,
  ToolKey,
} from "./providers.ts";
import type { CodexSignInLinkResult } from "./settings-info.ts";

export interface ProviderSignInCalls {
  /** Runs the vendor's own sign-in for a provider, and answers once the tool has the account. */
  readonly signInProvider: (request: ProviderSignIn) => Promise<ProviderSignInResult>;
  /** Ends the running sign-in of the setup of `key`, which then answers cancelled. Nothing when none runs. */
  readonly cancelProviderSignIn: (key: ToolKey) => Promise<void>;
  /** Hears where a running sign-in stands: the site it opened and the code to type there. */
  readonly onProviderSignInPage: (listener: (page: ProviderSignInPage) => void) => () => void;
  readonly openProviderSignIn: (key: ToolKey) => Promise<CodexSignInLinkResult>;
  readonly copyProviderSignInLink: (key: ToolKey) => Promise<CodexSignInLinkResult>;
  /** Runs the vendor's own sign-out, which waits for no work: a working tool answers busy. */
  readonly signOutProvider: (key: ToolKey) => Promise<ProviderSignOutResult>;
}
