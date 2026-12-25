// The one text that connects an agent outside ApplyCalm, in both languages (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkServers } from "@applycalm/harness-bridge/codex/lockdown";
import { Effect, Schema } from "effect";
import { createInstance } from "i18next";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import { connectText } from "../../../../src/renderer/settings/outside/connect-text.ts";

// Made-up data only (AGENTS.md, rule 8).
const KEY = `${"Maya".repeat(10)}M-_`;
const VIEW = { state: "on", address: "http://127.0.0.1:24817/mcp", key: KEY } as const;
const Servers = Schema.Struct({
  mcpServers: Schema.Record(
    Schema.String,
    Schema.Struct({
      type: Schema.String,
      url: Schema.String,
      headers: Schema.Struct({ Authorization: Schema.String }),
    }),
  ),
});
const readServers = Schema.decodeUnknownSync(Schema.fromJsonString(Servers));

/** The names an agent lists ApplyCalm under once it has followed `text`. */
const namesIn = (text: string) => {
  const names = [/--scope user (\S+) /, /\[mcp_servers\.(.+)\]/, /(?:named|باسم) ([\w-]+)/];
  const [json = ""] = /^\{\n[\s\S]*?^\}$/m.exec(text) ?? [];
  return [
    ...names.map((name) => name.exec(text)?.[1]),
    ...Object.keys(readServers(json).mcpServers),
  ].map((name) => name ?? "none");
};

for (const [language, app] of Object.entries({ en, ar }))
  void test(`the text holds what each agent needs, in ${language}`, async () => {
    const i18n = createInstance();
    await i18n.init({ lng: language, resources: { [language]: { translation: app } } });
    const text = connectText(i18n.t, VIEW);
    const [name = "none", ...others] = namesIn(text);
    assert.deepEqual(others, [name, name, name]);
    assert.match(name, /^[\w-]+$/, "Codex reads it without quotes");
    const provider = { name: null, address: null };
    const setup = { servers: [name], skills: [], metadata: [], tables: {}, provider };
    // Codex reads the same file for ApplyCalm's own runs, which stop at a server of their name.
    await Effect.runPromise(checkServers(setup));
    assert.ok(
      text.includes(
        `claude mcp add --transport http --scope user ${name} ${VIEW.address} --header "Authorization: Bearer ${KEY}"`,
      ),
    );
    assert.ok(
      text.includes(
        `[mcp_servers.${name}]\nurl = "${VIEW.address}"\nhttp_headers = { Authorization = "Bearer ${KEY}" }`,
      ),
    );
    const json = /^\{\n[\s\S]*?^\}$/m.exec(text)?.[0] ?? "";
    assert.deepEqual(readServers(json).mcpServers[name], {
      type: "http",
      url: VIEW.address,
      headers: { Authorization: `Bearer ${KEY}` },
    });
    for (const tool of ["ac_application_propose", "ac_application_state"])
      assert.ok(text.includes(tool), tool);
    assert.doesNotMatch(text, /settings\.outside|\{\{/);
    // Beside Arabic letters a path and a bracket are drawn the wrong way round.
    const lines = text.split("\n");
    const path = lines.findIndex((line) => line.includes("~/.codex/config.toml"));
    if (language === "ar")
      assert.deepEqual(lines.slice(path, path + 2), ["~/.codex/config.toml", ""]);
  });
