import assert from "node:assert/strict";
import { test } from "node:test";
import { scriptEnv } from "../../src/main/provider-install-env.ts";
import type { SearchRoots } from "../../src/main/provider-find.ts";

const roots: SearchRoots = {
  platform: "darwin",
  pathDirs: ["/tools"],
  home: "/sample",
  appDirs: [],
};

void test("Windows installers see the selected profile, architecture, paths and certificates", () => {
  const windows: SearchRoots = {
    ...roots,
    platform: "win32",
    home: "C:\\Sample",
    pathDirs: ["C:\\Apps", "C:\\Windows"],
  };
  const setup = scriptEnv("antigravity", windows, {
    UserProfile: "wrong",
    Path: "stale",
    Os: "Windows_NT",
    SystemRoot: "C:\\Windows",
    Processor_Architecture: "AMD64",
    PROCESSOR_ARCHITEW6432: "ARM64",
    Ssl_Cert_File: "trust.pem",
    LocalAppData: "apps",
    Https_Proxy: "http://proxy.invalid:80",
    Unrelated: "fixture",
  });
  assert.deepEqual(setup, {
    USERPROFILE: windows.home,
    PATH: "C:\\Apps;C:\\Windows",
    OS: "Windows_NT",
    SYSTEMROOT: "C:\\Windows",
    PROCESSOR_ARCHITECTURE: "AMD64",
    PROCESSOR_ARCHITEW6432: "ARM64",
    SSL_CERT_FILE: "trust.pem",
    LOCALAPPDATA: "apps",
    HTTPS_PROXY: "http://proxy.invalid:80",
  });
  assert.equal(scriptEnv("codex", windows, { Codex_Home: "\\account" })?.["CODEX_HOME"], undefined);
  assert.equal(
    scriptEnv("codex", windows, { Codex_Home: "D:\\account" })?.["CODEX_HOME"],
    "D:\\account",
  );
});

void test("installers keep proxy routing and shell settings without other vendors' folders", () => {
  const folders = {
    CODEX_HOME: "/sample/codex",
    CLAUDE_CONFIG_DIR: "/sample/claude",
    GROK_HOME: "/sample/grok",
    CURSOR_CONFIG_DIR: "/sample/cursor",
  };
  const shared = {
    https_proxy: "proxy.invalid:8080",
    ALL_PROXY: "socks5h://[::1]:1080",
    NO_PROXY: "localhost,10.0.0.0/8",
    ZDOTDIR: "/shell",
    CURL_HOME: "/sample/curl",
    NIX_SSL_CERT_FILE: "/sample/cert.pem",
    NODE_EXTRA_CA_CERTS: "bundle.pem",
    PNPM_HOME: "/sample/pnpm",
    BUN_INSTALL: "/sample/bun",
  };
  const env = { ...folders, ...shared, PRIVATE_VALUE: "fixture" };
  assert.equal(scriptEnv("codex", roots, { CODEX_HOME: "account" })?.["CODEX_HOME"], undefined);
  const expected = { ...shared, HOME: roots.home, PATH: "/tools:/usr/bin:/bin:/usr/sbin:/sbin" };
  assert.deepEqual(scriptEnv("opencode", roots, env), expected);
  assert.deepEqual(scriptEnv("claude", roots, env), {
    ...expected,
    CLAUDE_CONFIG_DIR: folders.CLAUDE_CONFIG_DIR,
  });
  assert.deepEqual(scriptEnv("codex", roots, env), { ...expected, CODEX_HOME: folders.CODEX_HOME });
  assert.deepEqual(scriptEnv("grok", roots, env), {
    ...expected,
    GROK_HOME: folders.GROK_HOME,
    CURSOR_CONFIG_DIR: folders.CURSOR_CONFIG_DIR,
  });
});

void test("installers keep desktop proxy settings and IPv4-mapped IPv6 addresses", () => {
  const routing = {
    all_proxy: "socks://proxy.invalid:1080/",
    NO_PROXY: "<local>;fe80::1%en0",
    https_proxy: "http://[::ffff:192.0.2.1]:8080",
  };
  assert.deepEqual(scriptEnv("claude", roots, routing), {
    ...routing,
    HOME: roots.home,
    PATH: "/tools:/usr/bin:/bin:/usr/sbin:/sbin",
  });
});

void test("only OpenCode receives its npm mirror and cannot fall back past a private one", () => {
  for (const key of ["NPM_CONFIG_REGISTRY", "npm_config_registry"]) {
    const mirror = "https://mirror.invalid/packages/";
    assert.equal(scriptEnv("opencode", roots, { [key]: mirror })?.[key], mirror);
    assert.equal(scriptEnv("claude", roots, { [key]: mirror })?.[key], undefined);
    for (const address of [
      "https://sample@mirror.invalid",
      mirror + "?private",
      mirror + "#private",
      "file:///sample",
    ]) {
      assert.equal(scriptEnv("opencode", roots, { [key]: address }), undefined);
    }
  }
});

void test("a proxy with credentials or a private URL never starts a direct download", () => {
  assert.equal(scriptEnv("claude", roots, { NO_PROXY: "localhost\nprivate" }), undefined);
  for (const value of [
    "https://sample@proxy.invalid",
    "user@proxy.invalid:3128",
    "https://proxy.invalid/path?data=sample",
  ]) {
    assert.equal(scriptEnv("claude", roots, { HTTPS_PROXY: value }), undefined);
  }
});
