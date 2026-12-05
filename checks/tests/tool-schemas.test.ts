import assert from "node:assert/strict";
import { test } from "node:test";
import { findToolSchemaFaults } from "../tool-schemas.ts";

void test("accepts ac_ tools with explicit Effect Schema, Tool.EmptyParams, and parens in descriptions", () => {
  const findings = findToolSchemaFaults([
    {
      path: "packages/harness-bridge/src/tools/sample.ts",
      text: `
        const SafeInput = Schema.Struct({ id: Schema.Int });
        const A = Tool.make("ac_sample_read", {
          description: "Read :) (and keep parameters: none in prose)",
          parameters: Tool.EmptyParams,
          success: Schema.Boolean,
        });
        const B = Tool.make("ac_sample_write", {
          description: "Write",
          parameters: SafeInput,
          success: Schema.Boolean,
        });
      `,
    },
  ]);
  assert.deepEqual(findings, []);
});

void test("refuses missing parameters, nested/const Schema.Unknown or Schema.Any, and dynamic names", () => {
  const findings = findToolSchemaFaults([
    {
      path: "packages/harness-bridge/src/tools/bad.ts",
      text: `
        const WeakConst = Schema.Struct({ payload: Schema.Unknown });
        const Missing = Tool.make("ac_missing_params", {
          description: "Mention parameters: none inside string",
          success: Schema.Boolean,
        });
        const Nested = Tool.make("ac_nested_weak", {
          description: "Nested",
          parameters: Schema.Struct({
            ok: Schema.String,
            bad: Schema.Any,
          }),
          success: Schema.Boolean,
        });
        const ViaConst = Tool.make("ac_const_weak", {
          description: "Via const",
          parameters: WeakConst,
          success: Schema.Boolean,
        });
        const Dynamic = Tool.make(toolName, {
          description: "Dynamic name",
          parameters: Tool.EmptyParams,
          success: Schema.Boolean,
        });
      `,
    },
  ]);
  assert.equal(findings.length, 4);
  assert.match(findings[0]?.message ?? "", /ac_missing_params/);
  assert.match(findings[1]?.message ?? "", /ac_nested_weak/);
  assert.match(findings[2]?.message ?? "", /ac_const_weak/);
  assert.match(findings[3]?.message ?? "", /<dynamic>/);
});
