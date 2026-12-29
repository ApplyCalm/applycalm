import type { ProviderId } from "../shared/providers.ts";
import { isAbsoluteOn, type SearchRoots } from "./provider-find.ts";

const SYSTEM_DIRS = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"];
const TOOL_PATHS = new Set([
  "PATH",
  "HOME",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "ASDF_DATA_DIR",
  "VOLTA_HOME",
  "XDG_DATA_HOME",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "MISE_CONFIG_DIR",
  "MISE_DATA_DIR",
  "USERPROFILE",
  "SYSTEMROOT",
  "APPDATA",
  "LOCALAPPDATA",
  "PATHEXT",
  "COMSPEC",
  "WINDIR",
  "HOMEDRIVE",
  "HOMEPATH",
  "PROGRAMDATA",
  "PROGRAMFILES",
]);

const INSTALL_SETTINGS = new Set([
  "SHELL",
  "ZDOTDIR",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "CURL_CA_BUNDLE",
  "CURL_HOME",
  "NIX_SSL_CERT_FILE",
  "NODE_EXTRA_CA_CERTS",
  // Where pnpm and Bun keep what they install for the whole computer.
  "PNPM_HOME",
  "BUN_INSTALL",
]);
const WINDOWS_SETTINGS = new Set([
  "OS",
  "PROCESSOR_ARCHITECTURE",
  "PROCESSOR_ARCHITEW6432",
  "SYSTEMDRIVE",
  "PROGRAMFILES(X86)",
]);

function toolSetting(name: string, windows: boolean) {
  return TOOL_PATHS.has(name) || (windows && WINDOWS_SETTINGS.has(name));
}

export function toolPaths(env: Readonly<Record<string, string>>, platform: NodeJS.Platform) {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => toolSetting(name.toUpperCase(), platform === "win32")),
  );
}

function providerFolder(id: ProviderId, name: string) {
  if (id === "codex") return name === "CODEX_HOME";
  if (id === "claude") return name === "CLAUDE_CONFIG_DIR";
  return id === "grok" && (name === "GROK_HOME" || name === "CURSOR_CONFIG_DIR");
}

// OpenCode uses the public registry when the configured mirror is absent or invalid.
function safeRegistry(value: string) {
  if (!value) return true;
  if (!/^https?:\/\/[^/]/u.test(value) || /[\\\s@?#]/u.test(value)) return false;
  return URL.parse(value) !== null;
}

// curl also accepts a bare host and port. Never pass proxy credentials to a vendor
// or silently switch to a direct download when the proxy cannot be shared.
function safeProxy(name: string, value: string) {
  if (!value) return true;
  if (name.toUpperCase() === "NO_PROXY") return /^[a-z0-9_.,:*[\] \t/;<>%-]+$/iu.test(value);
  return /^(?:(?:https?|socks(?:4a?|5h?)?):\/\/)?(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::[0-9]+)?\/?$/iu.test(
    value,
  );
}

// A custom Codex credential can have any name. Only pass settings needed for setup.
export function scriptEnv(
  id: ProviderId,
  roots: SearchRoots,
  env: Readonly<Record<string, string>>,
): Record<string, string> | undefined {
  const windows = roots.platform === "win32";
  const paths: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    const name = windows ? key.toUpperCase() : key;
    if (/^(?:https?|all|no)_proxy$/iu.test(name)) {
      if (!safeProxy(name, value)) return undefined;
      paths[name] = value;
    } else if (
      id === "opencode" &&
      (name === "NPM_CONFIG_REGISTRY" || name === "npm_config_registry")
    ) {
      if (!safeRegistry(value)) return undefined;
      paths[name] = value;
    } else if (toolSetting(name, windows) || INSTALL_SETTINGS.has(name)) {
      paths[name] = value;
    } else if (providerFolder(id, name) && isAbsoluteOn(roots.platform, value)) {
      if (windows && !/^(?:[a-z]:|[\\/]{2})/iu.test(value)) continue;
      paths[name] = value;
    }
  }
  if (windows) {
    // The vendor's script installs where findTool looks afterwards, in a test's own folder too.
    const local = roots.localAppData === undefined ? {} : { LOCALAPPDATA: roots.localAppData };
    return { ...paths, ...local, USERPROFILE: roots.home, PATH: roots.pathDirs.join(";") };
  }
  const dirs = [...roots.pathDirs, ...SYSTEM_DIRS.filter((dir) => !roots.pathDirs.includes(dir))];
  return { ...paths, HOME: roots.home, PATH: dirs.join(":") };
}
