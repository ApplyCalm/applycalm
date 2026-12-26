// Test in Settings: one empty trace to the address, and what the collector said to it.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { testCollector } from "../../src/main/trace-post.ts";
import { startCollector } from "../collector.ts";

const LIMIT = { timeout: 20_000 };

void test(
  "Test sends a trace with nothing in it, and says how long the answer took",
  LIMIT,
  async () => {
    const { address, received, close } = await startCollector();
    after(close);
    const answer = await testCollector(address);
    assert.equal(answer.kind, "connected");
    assert.ok(answer.kind === "connected" && answer.ms >= 1 && Number.isInteger(answer.ms));
    assert.deepEqual(
      received.map(({ method, body }) => [method, body]),
      [["POST", '{"resourceSpans":[]}']],
    );
  },
);

void test(
  "Test tells a web page sent with status 200 from an answer with no body",
  LIMIT,
  async () => {
    for (const type of ["text/html", "Text/HTML; charset=utf-8"]) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
      const page = await startCollector((response) =>
        response.writeHead(200, { "content-type": type }).end("<h1>Orchard Lane</h1>"),
      );
      after(page.close);
      // oxlint-disable-next-line eslint/no-await-in-loop -- one address after another
      assert.deepEqual(await testCollector(page.address), { kind: "webPage" });
    }
    const plain = await startCollector((response) => response.writeHead(204).end());
    after(plain.close);
    assert.equal((await testCollector(plain.address)).kind, "connected");
  },
);

void test(
  "Test says that a collector refused, moved, stayed silent or was not there",
  LIMIT,
  async () => {
    const other = await startCollector();
    after(other.close);
    for (const status of [307, 404, 500]) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
      const says = await startCollector((response) =>
        response.writeHead(status, { location: other.address }).end(),
      );
      after(says.close);
      // oxlint-disable-next-line eslint/no-await-in-loop -- one collector after another
      assert.deepEqual(await testCollector(says.address), { kind: "rejected", status });
    }
    assert.deepEqual(other.received, []);
    const silent = await startCollector(() => {});
    after(silent.close);
    assert.deepEqual(await testCollector(silent.address, 20), { kind: "timedOut" });
    const gone = await startCollector();
    await gone.close();
    assert.deepEqual(await testCollector(gone.address), { kind: "unreachable" });
  },
);
