import assert from "node:assert/strict";
import { test } from "node:test";
import { findToolSchemaFaults } from "../tool-schemas.ts";

void test("accepts ac_ tools with explicit Effect Schema or Tool.EmptyParams", () => {
  const findings = findToolSchemaFaults([
    {
      path: "packages/harness-bridge/src/tools/sample.ts",
      text: `
        const A = Tool.make("ac_sample_read", {
          description: "Read",
          parameters: Tool.EmptyParams,
          success: Schema.Boolean,
        });
        const B = Tool.make("ac_sample_write", {
          description: "Write",
          parameters: Schema.Struct({ id: Schema.Int }),
          success: Schema.Boolean,
        });
      `,
    },
  ]);
  assert.deepEqual(findings, []);
});

void test("refuses an ac_ tool missing parameters or using Schema.Unknown / Schema.Any", () => {
  const findings = findToolSchemaFaults([
    {
      path: "packages/harness-bridge/src/tools/bad.ts",
      text: `
        const Missing = Tool.make("ac_missing_params", {
          description: "No parameters field",
          success: Schema.Boolean,
        });
        const Unknown = Tool.make("ac_unknown_params", {
          description: "Unchecked input",
          parameters: Schema.Unknown,
          success: Schema.Boolean,
        });
        const AnyParam = Tool.make("ac_any_params", {
          description: "Any input",
          parameters: Schema.Any,
          success: Schema.Boolean,
        });
      `,
    },
  ]);
  assert.equal(findings.length, 3);
  assert.match(findings[0]?.message ?? "", /ac_missing_params/);
  assert.match(findings[1]?.message ?? "", /ac_unknown_params/);
  assert.match(findings[2]?.message ?? "", /ac_any_params/);
});
