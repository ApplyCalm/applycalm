// The tool settings of a person who typed nothing, or what `settings` says they typed. No value is
// kept as a secret here.
import { ownTools } from "../../src/main/own-tools.ts";
import { SecretUnreadable } from "../../src/main/tool-secrets.ts";
import type { Settings } from "../../src/shared/settings.ts";

const NOTHING_TYPED: Settings = { language: "en", appearance: "system" };

export const toolsOf = (env: Readonly<Record<string, string>>, settings = () => NOTHING_TYPED) =>
  ownTools({
    env,
    settings,
    secrets: {
      of: () => ({}),
      open: (_provider, name) => {
        throw new SecretUnreadable(name);
      },
    },
  });
