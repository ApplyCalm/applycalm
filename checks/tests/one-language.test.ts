import { expect, test } from "bun:test";
import { findHookFaults, findLanguageFaults } from "../one-language.ts";

test("TypeScript, config and Markdown files pass", () => {
  const files = ["checks/main.ts", "package.json", "README.md", "apps/desktop/src/App.tsx"];
  expect(findLanguageFaults(files, [])).toEqual([]);
});

test.each(["scripts/build.js", "tools/report.py", "release.sh", "vite.config.mjs", "View.jsx"])(
  "%s is a fault",
  (file) => {
    expect(findLanguageFaults([file], []).map((finding) => finding.file)).toEqual([file]);
  },
);

test("a file on the skip list passes", () => {
  expect(findLanguageFaults(["vendor/acp/index.js"], ["vendor/"])).toEqual([]);
});

test("a hook with one command passes", () => {
  expect(findHookFaults(".githooks/pre-commit", "#!/bin/sh\nexec bun run check\n")).toEqual([]);
});

test("a hook with logic of its own is a fault", () => {
  const hook = '#!/bin/sh\nif [ -n "$CI" ]; then exit 0; fi\nexec bun run check\n';
  expect(findHookFaults(".githooks/pre-commit", hook)).toHaveLength(1);
});
