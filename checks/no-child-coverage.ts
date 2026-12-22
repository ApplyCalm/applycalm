// checks/coverage.ts loads this before each test file of Node's runner. A program a test starts and
// kills would inherit the coverage folder and can leave half a report there, which fails the run.
// Node read the folder's name before this runs, so the test file still writes its own report.
if (process.env["NODE_TEST_CONTEXT"] !== undefined)
  Reflect.deleteProperty(process.env, "NODE_V8_COVERAGE");
