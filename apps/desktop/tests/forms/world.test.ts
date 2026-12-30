import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "./server.ts";
import { inShiftJis, SENDS, THANKS, WORLD } from "./world.ts";

const server = await startFormServer();
after(() => server.close());

void test("each form of another country is served with its own charset, and posts where the server counts", async () => {
  for (const name of WORLD) {
    const response = await fetch(server.pageUrl(`world/${name}`));
    assert.equal(response.headers.get("content-type"), "text/html", name);
    const charset = name === "ja" ? "shift_jis" : "utf-8";
    const page = new TextDecoder(charset, { fatal: true }).decode(await response.arrayBuffer());
    assert.match(page, new RegExp(`<meta charset="${charset}"`), name);
    assert.ok(!page.includes("{{"), name);
    // Each button in turn, as the Japanese form shows the answers once more.
    let shown = page;
    for (const button of SENDS[name]) {
      const action = /<form method="post" action="([^"]+)">/.exec(shown)?.[1] ?? "";
      assert.match(shown, new RegExp(`<button[^>]*>${button}</button>`), name);
      const sent = await fetch(new URL(action, response.url), { method: "POST" });
      shown = await sent.text();
    }
    assert.match(shown, new RegExp(THANKS[name]), name);
  }
  const submitted = server.requests.filter(({ submit }) => submit);
  assert.equal(submitted.length, WORLD.length + 1);
});

void test("Shift_JIS writes the bytes a Japanese server sends, and refuses a letter it lacks", () => {
  assert.deepEqual([...inShiftJis("A応募")], [0x41, 0x89, 0x9e, 0x95, 0xe5]);
  assert.deepEqual([...inShiftJis("ｶﾅ")], [0xb6, 0xc5]);
  assert.throws(() => inShiftJis("한"), /Shift_JIS has no 한/);
});
