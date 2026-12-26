// The bytes of a trace, as the OpenTelemetry protocol writes them in JSON.
import assert from "node:assert/strict";
import { test } from "node:test";
import { errorKindOf, exportOf, pageStep } from "../../src/main/trace-spans.ts";

const ABOUT = { version: "1.2.3", system: "darwin" } as const;
const text = (key: string, stringValue: string) => ({ key, value: { stringValue } });

const SENT = {
  resourceSpans: [
    {
      resource: {
        attributes: [
          text("service.name", "applycalm"),
          text("service.version", "1.2.3"),
          text("os.type", "darwin"),
        ],
      },
      scopeSpans: [
        {
          scope: { name: "applycalm" },
          spans: [
            {
              traceId: "0af7651916cd43dd8448eb211c80319c",
              spanId: "b7ad6b7169203331",
              name: "agent.turn",
              kind: 1,
              startTimeUnixNano: "1798200000000000000",
              endTimeUnixNano: "1798200001250500000",
              attributes: [
                text("applycalm.provider", "codex"),
                text("applycalm.outcome", "failed"),
                text("error.type", "usageLimit"),
                { key: "applycalm.calls", value: { intValue: "2" } },
              ],
              events: [
                {
                  timeUnixNano: "1798200000400000000",
                  name: "tool.readProfile",
                  attributes: [text("applycalm.outcome", "done")],
                },
              ],
              droppedEventsCount: 3,
              status: { code: 2 },
            },
            {
              traceId: "0af7651916cd43dd8448eb211c80319c",
              spanId: "00f067aa0ba902b7",
              parentSpanId: "b7ad6b7169203331",
              name: "tool.openPage",
              kind: 1,
              startTimeUnixNano: "1798200000100000000",
              endTimeUnixNano: "1798200000300000000",
              attributes: [text("applycalm.outcome", "done")],
              status: { code: 1 },
            },
          ],
        },
      ],
    },
  ],
};

void test("a step goes with its name, times, counts and kind of error, and nothing else", () => {
  const sent = exportOf(ABOUT, [
    {
      trace: "0af7651916cd43dd8448eb211c80319c",
      id: "b7ad6b7169203331",
      name: "agent.turn",
      startMs: 1_798_200_000_000,
      endMs: 1_798_200_001_250.5,
      facts: { provider: "codex", outcome: "failed", error: "usageLimit", calls: 2 },
      failed: true,
      notes: [{ name: "tool.readProfile", atMs: 1_798_200_000_400, facts: { outcome: "done" } }],
      notesLeftOut: 3,
    },
    {
      trace: "0af7651916cd43dd8448eb211c80319c",
      id: "00f067aa0ba902b7",
      parent: "b7ad6b7169203331",
      name: "tool.openPage",
      startMs: 1_798_200_000_100,
      endMs: 1_798_200_000_300,
      facts: { outcome: "done" },
      failed: false,
    },
  ]);
  assert.deepEqual(JSON.parse(sent), SENT);
});

void test("an error goes as its kind, one of a fixed list, whatever its own words say", () => {
  const full = Object.assign(new Error("No room for Nadia Farouk"), { code: "ENOSPC" });
  assert.equal(errorKindOf(full), "ENOSPC");
  assert.equal(errorKindOf(new TypeError("Nadia Farouk is not a function")), "TypeError");
  for (const other of [
    Object.assign(new Error("Nadia Farouk"), { code: "NADIA_FAROUK", name: "Nadia" }),
    { _tag: "NadiaFarouk" },
    "Nadia Farouk",
    undefined,
  ])
    assert.equal(errorKindOf(other), "other");
});

void test("a request of the page goes by its channel, and by no name of another form", () => {
  assert.equal(pageStep("job:start"), "page.job:start");
  assert.equal(pageStep("settings:codex-sign-in-open"), "page.settings:codex-sign-in-open");
  for (const odd of ["https://acme.example/jobs/12", "job:12", "Nadia Farouk", ""])
    assert.equal(pageStep(odd), "page.other");
});
