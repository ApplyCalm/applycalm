import { deepEqual, equal, throws } from "node:assert/strict";
import { test } from "node:test";
import type { Settings } from "../../src/shared/settings.ts";
import { ownTools } from "../../src/main/own-tools.ts";
import { SecretUnreadable } from "../../src/main/tool-secrets.ts";

const env = { PATH: "/bin", HOME: "/people/dana", CODEX_HOME: "/shell/codex" };
const values = {
  of: () => ({ TOKEN: "sealed" }),
  open: (_provider: string, name: string) => {
    if (name === "GONE") throw new SecretUnreadable(name);
    return `opened ${name}`;
  },
};
const secrets = { ...values, now: () => values };
const toolsWith = (
  tools: Settings["tools"],
  codexPath?: string,
  platform: NodeJS.Platform = "darwin",
) =>
  ownTools({
    env,
    platform,
    settings: () => ({
      language: "en",
      appearance: "system",
      ...(tools === undefined ? {} : { tools }),
      ...(codexPath === undefined ? {} : { codexPath }),
    }),
    secrets,
  });

void test("with nothing typed, each tool gets what the computer has", () => {
  const tools = toolsWith(undefined);
  equal(tools.path("claude"), null);
  equal(tools.path("codex"), null);
  equal(tools.home("codex"), undefined);
  deepEqual(tools.placed("claude"), env);
  deepEqual(tools.codexEnv(), env);
  deepEqual(tools.typed("pi"), { args: [], variables: {} });
  equal(tools.anyTyped("pi"), false);
});

void test("the models a person typed are the tool's own, and count as nothing typed for its start", () => {
  const tools = toolsWith({ grok: { models: [{ id: "grok/made-up", name: "Mine" }] } });
  deepEqual(tools.customModels("grok"), ["grok/made-up"]);
  deepEqual(tools.customModels("claude"), []);
  equal(tools.anyTyped("grok"), false);
  equal(tools.mark("grok"), "");
});

void test("a path is each provider's own, with Codex's in its old place", () => {
  const tools = toolsWith({ claude: { path: "/own/claude" } }, "/own/codex");
  equal(tools.path("claude"), "/own/claude");
  equal(tools.path("codex"), "/own/codex");
  equal(tools.path("grok"), null);
});

void test("arguments split as a shell's, and variables come with the opened secrets", () => {
  const tools = toolsWith({
    grok: {
      args: `--note "two words" -v`,
      variables: [
        { name: "TOKEN", sensitive: true },
        { name: "PATH", sensitive: false, value: "/mine" },
      ],
    },
  });
  deepEqual(tools.typed("grok"), {
    args: ["--note", "two words", "-v"],
    variables: { TOKEN: "opened TOKEN", PATH: "/mine" },
  });
  equal(tools.anyTyped("grok"), true);
  equal(tools.placed("grok")["PATH"], "/mine");
  equal(tools.placed("grok")["TOKEN"], undefined);
});

void test("the home field wins over a variable of the same name", () => {
  const variables = [{ name: "CLAUDE_CONFIG_DIR", sensitive: false, value: "/variable" }];
  const both = toolsWith({ claude: { home: "/field", variables } });
  equal(both.placed("claude")["CLAUDE_CONFIG_DIR"], "/field");
  deepEqual(both.typed("claude").variables, {});
  const alone = toolsWith({ claude: { variables } });
  equal(alone.placed("claude")["CLAUDE_CONFIG_DIR"], "/variable");
  deepEqual(alone.typed("claude").variables, { CLAUDE_CONFIG_DIR: "/variable" });
});

void test("the field for the folder wins over the variable in any spelling on Windows", () => {
  const variables = [
    { name: "claude_config_dir", sensitive: false, value: "/variable" },
    { name: "UserProfile", sensitive: true },
  ];
  const windows = toolsWith({ claude: { home: "/field", variables } }, undefined, "win32");
  deepEqual(windows.typed("claude").variables, { UserProfile: "opened UserProfile" });
  equal(windows.placed("claude")["CLAUDE_CONFIG_DIR"], "/field");
  equal(windows.placed("claude")["USERPROFILE"], "opened UserProfile");
  const linux = toolsWith({ claude: { home: "/field", variables } }, undefined, "linux");
  equal(linux.typed("claude").variables["claude_config_dir"], "/variable");
  equal(linux.placed("claude")["UserProfile"], undefined);
});

void test("Codex's environment holds its folder and its variables, secrets too", () => {
  const tools = toolsWith({
    codex: { home: "/work", variables: [{ name: "OPENAI_API_KEY", sensitive: true }] },
  });
  deepEqual(tools.codexEnv(), {
    ...env,
    CODEX_HOME: "/work",
    OPENAI_API_KEY: "opened OPENAI_API_KEY",
  });
});

void test("the mark of a start changes with the folder and the path too, and is none for nothing", () => {
  const marks = [
    {},
    { home: "/work" },
    { path: "/own/claude" },
    { args: "--a" },
    { args: "--a", home: "/work" },
    { args: "--a", home: "/other" },
  ].map((claude) => toolsWith({ claude }).startMark("claude"));
  equal(marks[0], "");
  equal(new Set(marks).size, marks.length);
});

void test("a home alone gives the tool nothing typed", () => {
  equal(toolsWith({ codex: { home: "/work" } }).anyTyped("codex"), false);
});

void test("a secret that cannot be read stops a start, and no look at where the tool is", () => {
  const tools = toolsWith({ kiro: { variables: [{ name: "GONE", sensitive: true }] } });
  throws(() => tools.typed("kiro"), SecretUnreadable);
  deepEqual(tools.placed("kiro"), env);
  equal(tools.anyTyped("kiro"), true);
});
