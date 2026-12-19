import assert from "node:assert/strict";
import { test } from "node:test";
import { checkedSignIn } from "../../src/main/codex-settings.ts";
import { codexSessions } from "../../src/main/codex-sessions.ts";

for (const stage of ["folder", "startup", "request", "verification"] as const) {
  void test(`a key sign-in error during ${stage} reports whether Codex could have saved the key`, async () => {
    const result = await checkedSignIn({
      sessions: codexSessions(),
      method: "apiKey",
      env: async () => {
        if (stage === "folder") throw new Error("Folder unavailable");
        return { CODEX_HOME: "/made-up" };
      },
      changed: () => assert.fail("The folder did not change"),
      signIn: async (_env, onRequest) => {
        if (stage === "startup") throw new Error("Cannot create runs folder");
        onRequest();
        if (stage === "request") throw new Error("Lost reply");
        return "signedIn";
      },
      overview: () => Promise.reject(new Error("Account unavailable")),
    });
    const sent = stage === "request" || stage === "verification";
    assert.deepEqual(result, sent ? { kind: "failed", keyMayBill: true } : { kind: "failed" });
  });
}
