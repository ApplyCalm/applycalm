// What Settings asks of the Codex accounts the person added (ARCHITECTURE §3.4).
import type {
  AccountStays,
  CodexAccountAdd,
  CodexAccountAdded,
  CodexAccountColour,
  CodexAccountDetails,
  CodexAccountRef,
  CodexAccountRemove,
  CodexAccountRename,
  Settings,
} from "./settings.ts";

export interface AccountCalls {
  /** Adds a Codex account by name, with a home ApplyCalm makes or one the person names. */
  readonly addCodexAccount: (request: CodexAccountAdd) => Promise<CodexAccountAdded>;
  readonly renameCodexAccount: (request: CodexAccountRename) => Promise<Settings>;
  /** Gives an account, or the person's own Codex, a colour the agent's pickers show. */
  readonly colourCodexAccount: (request: CodexAccountColour) => Promise<Settings>;
  /** Lets the next checks of an account ask Codex for its email and plan, or stops them. */
  readonly showCodexDetails: (request: CodexAccountDetails) => Promise<Settings>;
  /** Removes an account, and the home and sign-in ApplyCalm made for it, or says why it stays. */
  readonly removeCodexAccount: (request: CodexAccountRemove) => Promise<Settings | AccountStays>;
  /** Makes runs use `account`, or the person's own Codex when null. */
  readonly chooseCodexAccount: (account: CodexAccountRef) => Promise<Settings>;
}
