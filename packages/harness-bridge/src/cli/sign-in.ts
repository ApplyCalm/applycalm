// How a person signs in to each vendor's own command line tool, and out of it. ApplyCalm starts the
// tool and reads the link and the code it prints. The sign-in itself stays between the two of them.
import { cliEnv, type CliProvider } from "./provider.ts";

/** The ways Claude Code signs a person in beside its own first choice, a Claude subscription. */
export const signInMethods = ["console", "sso"] as const;
export type SignInMethod = (typeof signInMethods)[number];

interface SignInCommands {
  readonly signIn: readonly string[];
  readonly signOut: readonly string[];
  /** The sites the vendor signs people in on. A link to any other site is not offered. */
  readonly sites: readonly string[];
  /** Variables beside the usual few that say where the tool keeps its sign-in. */
  readonly keeps: readonly string[];
}

// Each command is in the tool's own help. Grok Build's device sign-in is the one it documents for a
// start without a terminal, and Kiro's page offers every way it signs a person in.
const COMMANDS: Record<CliProvider, SignInCommands> = {
  claude: {
    signIn: ["auth", "login"],
    signOut: ["auth", "logout"],
    sites: ["claude.ai", "claude.com", "anthropic.com"],
    keeps: ["CLAUDE_CONFIG_DIR"],
  },
  antigravity: {
    signIn: ["login"],
    signOut: ["logout"],
    sites: ["accounts.google.com", "antigravity.google"],
    keeps: [],
  },
  grok: {
    signIn: ["login", "--device-auth"],
    signOut: ["logout"],
    sites: ["x.ai", "grok.com"],
    keeps: ["GROK_HOME"],
  },
  kiro: { signIn: ["login"], signOut: ["logout"], sites: ["kiro.dev", "awsapps.com"], keeps: [] },
};

export const signInArgs = (provider: CliProvider, method?: SignInMethod): readonly string[] => [
  ...COMMANDS[provider].signIn,
  ...(provider === "claude" && method ? [`--${method}`] : []),
];

export const signOutArgs = (provider: CliProvider): readonly string[] => COMMANDS[provider].signOut;

// A tool on Linux finds the person's browser through these.
const DESKTOP = [
  "DISPLAY",
  "WAYLAND_DISPLAY",
  "XAUTHORITY",
  "XDG_RUNTIME_DIR",
  "XDG_CURRENT_DESKTOP",
  "XDG_DATA_DIRS",
  "DBUS_SESSION_BUS_ADDRESS",
];

export const signInEnv = (provider: CliProvider, env: Readonly<Record<string, string>>) =>
  cliEnv(env, [...COMMANDS[provider].keeps, ...DESKTOP]);

const MOST_LINK = 16_384;

// What a sentence puts after a link.
const AFTER_LINK = `.,;:!?)>]"'`;

/** `link` without the marks a sentence puts after it, read once from its end. */
function withoutMarks(link: string): string {
  let end = link.length;
  while (end > 0 && AFTER_LINK.includes(link.charAt(end - 1))) end -= 1;
  return link.slice(0, end);
}

/** The first link in `text` to a page the vendor signs people in on. */
export function signInLink(provider: CliProvider, text: string): string | undefined {
  return [...text.matchAll(/https:\/\/\S+/gu)]
    .map(([link]) => withoutMarks(link))
    .find((link) => link.length <= MOST_LINK && onVendorSite(provider, link));
}

function onVendorSite(provider: CliProvider, link: string) {
  const url = URL.parse(link);
  if (!url || url.username || url.password || url.port) return false;
  return COMMANDS[provider].sites.some(
    (site) => url.hostname === site || url.hostname.endsWith(`.${site}`),
  );
}

/** The code the tool asks the person to type on the page, on the line after the words for it. */
export function signInCode(text: string): string | undefined {
  return /\b[Cc]ode\b[^\n:]*:\s*([A-Z0-9]{2,12}(?:-[A-Z0-9]{2,12}){0,3})\s*\n/u.exec(text)?.[1];
}
