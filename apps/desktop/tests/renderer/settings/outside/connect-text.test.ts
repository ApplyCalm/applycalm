// The one text that connects an agent outside ApplyCalm, in both languages (ARCHITECTURE §3.7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { createInstance } from "i18next";
import ar from "../../../../locales/ar/app.json" with { type: "json" };
import en from "../../../../locales/en/app.json" with { type: "json" };
import { connectText } from "../../../../src/renderer/settings/outside/connect-text.ts";

// Made-up data only (AGENTS.md, rule 8).
const KEY = `${"Maya".repeat(10)}M-_`;
const VIEW = { state: "on", address: "http://127.0.0.1:24817/mcp", key: KEY } as const;
const Servers = Schema.Struct({
  mcpServers: Schema.Struct({
    applycalm: Schema.Struct({
      type: Schema.String,
      url: Schema.String,
      headers: Schema.Struct({ Authorization: Schema.String }),
    }),
  }),
});
const readServers = Schema.decodeUnknownSync(Schema.fromJsonString(Servers));

for (const [language, app] of Object.entries({ en, ar }))
  void test(`the text holds what each agent needs, in ${language}`, async () => {
    const i18n = createInstance();
    await i18n.init({ lng: language, resources: { [language]: { translation: app } } });
    const text = connectText(i18n.t, VIEW);
    assert.ok(
      text.includes(
        `claude mcp add --transport http --scope user applycalm ${VIEW.address} --header "Authorization: Bearer ${KEY}"`,
      ),
    );
    assert.ok(
      text.includes(
        `[mcp_servers.applycalm]\nurl = "${VIEW.address}"\nhttp_headers = { Authorization = "Bearer ${KEY}" }`,
      ),
    );
    const json = /^\{\n[\s\S]*?^\}$/m.exec(text)?.[0] ?? "";
    assert.deepEqual(readServers(json).mcpServers.applycalm, {
      type: "http",
      url: VIEW.address,
      headers: { Authorization: `Bearer ${KEY}` },
    });
    for (const tool of ["ac_application_propose", "ac_application_state"])
      assert.ok(text.includes(tool), tool);
    assert.doesNotMatch(text, /settings\.outside|\{\{/);
  });
