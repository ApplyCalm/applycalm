// The tool settings of a person who typed nothing, or what `settings` says they typed, with the
// locked values of `secrets`, none unless a test gives some.
import { ownTools } from "../../src/main/own-tools.ts";
import {
  type SecretValues,
  SecretUnreadable,
  type ToolSecrets,
} from "../../src/main/tool-secrets.ts";
import type { Settings } from "../../src/shared/settings.ts";

const NOTHING_TYPED: Settings = { language: "en", appearance: "system" };
type Kept = SecretValues & Pick<ToolSecrets, "now">;
const none: SecretValues = {
  of: () => ({}),
  open: (_provider, name) => {
    throw new SecretUnreadable(name);
  },
};
const NONE: Kept = { ...none, now: () => none };

export const toolsOf = (
  env: Readonly<Record<string, string>>,
  settings = () => NOTHING_TYPED,
  secrets: Kept = NONE,
) => ownTools({ env, settings, secrets });
