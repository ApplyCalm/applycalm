// Each provider Settings lists: its tool's names, where its vendor puts it, its desktop app, its
// vendor's install script and guide. Codex, Claude Code and Antigravity's scripts are T3 Code's
// (packages/shared/src/vendorCliInstall.ts); OpenCode's and Grok Build's are from their own docs.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ProviderId } from "../shared/providers.ts";
import type { SearchRoots, ToolSpec } from "./provider-find.ts";

export interface InstallScript {
  readonly posix: string;
  /** Null when the vendor publishes no script for Windows. */
  readonly windows: string | null;
}

export interface ProviderEntry extends ToolSpec {
  readonly id: ProviderId;
  /** The vendor's own script, which installs the tool in the person's home without prompts. */
  readonly install: InstallScript | null;
  /** The vendor's install guide, for a person who installs the tool themselves. */
  readonly guide: string;
}

/** A path inside a desktop app bundle in each application folder. */
const inApps =
  (...parts: readonly string[]) =>
  (roots: SearchRoots): readonly string[] =>
    roots.appDirs.map((dir) => join(dir, ...parts));

const noDesktopCli = (): readonly string[] => [];

// A folder that is not there, is a file or cannot be read holds no tool ApplyCalm could run.
const UNREADABLE = ["ENOENT", "ENOTDIR", "EACCES", "EPERM"];

function subfolders(dir: string): readonly string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    if (error instanceof Error && "code" in error && UNREADABLE.includes(String(error.code))) {
      return [];
    }
    throw error;
  }
}

/** Claude.app's own Claude Code, at claude-code/<version>/<checksum>/claude.app, newest first. */
function claudeDesktopClis(roots: SearchRoots): readonly string[] {
  const kept = join(roots.home, "Library", "Application Support", "Claude", "claude-code");
  const newestFirst = subfolders(kept).toSorted((a, b) =>
    b.localeCompare(a, "en", { numeric: true }),
  );
  return newestFirst.flatMap((version) =>
    subfolders(join(kept, version)).map((sum) =>
      join(kept, version, sum, "claude.app", "Contents", "MacOS", "claude"),
    ),
  );
}

/**
 * ChatGPT's data controls, where a person on a personal plan turns off training on what Codex
 * sends (ARCHITECTURE §3.5, PRD principle 4).
 */
export const CODEX_DATA_CONTROLS =
  "https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt";

export const PROVIDERS: Readonly<Record<ProviderId, ProviderEntry>> = {
  // The Codex app became ChatGPT.app, which carries the codex CLI and its app server.
  codex: {
    id: "codex",
    binaries: ["codex"],
    vendorDirs: [".local/bin"],
    windowsDirs: ["Programs/OpenAI/Codex/bin"],
    desktopApps: ["ChatGPT.app", "Codex.app"],
    desktopClis: inApps("ChatGPT.app", "Contents", "Resources", "codex-cli", "bin", "codex"),
    // CODEX_NON_INTERACTIVE skips the script's "Start Codex now?" question.
    install: {
      posix: "curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh",
      windows: "$env:CODEX_NON_INTERACTIVE='1'; irm https://chatgpt.com/codex/install.ps1 | iex",
    },
    guide: "https://learn.chatgpt.com/docs/codex/cli",
  },
  // Claude.app downloads its own Claude Code. It shares ~/.claude with the CLI, but the app hands
  // it the sign-in itself, so that copy may still need `claude auth login`.
  claude: {
    id: "claude",
    binaries: ["claude"],
    vendorDirs: [".local/bin"],
    desktopApps: ["Claude.app"],
    desktopClis: claudeDesktopClis,
    install: {
      posix: "curl -fsSL https://claude.ai/install.sh | bash",
      windows: "irm https://claude.ai/install.ps1 | iex",
    },
    guide: "https://code.claude.com/docs/en/setup",
  },
  // The Antigravity IDE downloads agy to ~/.gemini/bin. The desktop app carries no agy.
  antigravity: {
    id: "antigravity",
    binaries: ["agy", "antigravity"],
    vendorDirs: [".local/bin", ".gemini/bin"],
    windowsDirs: ["agy/bin"],
    desktopApps: ["Antigravity.app", "Antigravity IDE.app"],
    desktopClis: noDesktopCli,
    install: {
      posix: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
      windows: "irm https://antigravity.google/cli/install.ps1 | iex",
    },
    guide: "https://antigravity.google/download/",
  },
  opencode: {
    id: "opencode",
    binaries: ["opencode"],
    vendorDirs: [".opencode/bin"],
    desktopApps: ["OpenCode.app"],
    desktopClis: inApps("OpenCode.app", "Contents", "Resources", "opencode-cli"),
    install: { posix: "curl -fsSL https://opencode.ai/v2/install | bash", windows: null },
    guide: "https://opencode.ai/docs",
  },
  // Cursor became Grok Build. Its script links grok and cursor-agent; Grok Build.app carries neither.
  grok: {
    id: "grok",
    binaries: ["grok", "cursor-agent"],
    vendorDirs: [".grok/bin", ".local/bin"],
    desktopApps: ["Grok Build.app", "Cursor.app"],
    desktopClis: noDesktopCli,
    install: {
      posix: "curl -fsSL https://x.ai/cli/unified/install.sh | bash",
      windows: "irm https://x.ai/cli/unified/install.ps1 | iex",
    },
    guide: "https://docs.grok.com/build/overview",
  },
  // Kiro's macOS script copies an app into /Applications and opens it, so the guide does instead.
  kiro: {
    id: "kiro",
    binaries: ["kiro-cli"],
    vendorDirs: [".local/bin"],
    desktopApps: ["Kiro CLI.app", "Kiro.app"],
    desktopClis: inApps("Kiro CLI.app", "Contents", "MacOS", "kiro-cli"),
    install: null,
    guide: "https://kiro.dev/downloads/",
  },
  // Pi's script needs Node and asks questions on a terminal, so the guide does instead.
  pi: {
    id: "pi",
    binaries: ["pi"],
    startsCommandFile: true,
    vendorDirs: [".pi/agent/bin", ".local/bin"],
    desktopApps: [],
    desktopClis: noDesktopCli,
    install: null,
    guide: "https://pi.dev",
  },
};
