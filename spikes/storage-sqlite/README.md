# Spike: one storage test on Bun and inside Electron

Phase 0 asks ([ARCHITECTURE §10](../../docs/ARCHITECTURE.md), item 7): does the same storage test pass on Bun and inside Electron against `node:sqlite`, and which test runner works inside Electron?

**Answer: inside Electron, yes. On Bun on macOS, no.** Run on 2026-11-30 on macOS (Apple silicon) with Bun 1.4.5, Electron 44.11.5 (Node 24.22.3), `effect` 4.1.6 and `@effect/sql-sqlite-node` 4.1.6. One test file, written with `node:test`, passed all 6 tests on Electron's Node and in Electron's main process. Under `bun test`, the 5 tests that open a database failed, because the driver asks for extension loading and Bun's SQLite on macOS refuses it. Linux and Windows were not tried.

The owner chose on 2026-11-30, after this spike:

- Every test file imports `node:test`. Unit tests run with `bun test`. Integration tests run on Electron's Node with `ELECTRON_RUN_AS_NODE=1 electron --test`. No test-runner package is added.
- Storage tests run on Electron's Node only.

## How it works

- `storage.ts` is a small storage module: one migration that creates an `applications` table, an insert, and a list decoded with Effect Schema. It names no runtime. The layer opens one SQLite file with `SqliteClient.layer` and applies the migrations with `SqliteMigrator.layer`, as the driver's own `ai-docs` example does.
- `storage-test.ts` is the storage test. It imports `node:test` and `node:assert/strict`, never `bun:test`. Each test opens a real file in `runs/tmp` and closes it when the effect ends. The tests check that a row survives closing and reopening the file, that a migration runs once, that the inserted row disappears on rollback and stays gone after reopening, that the file is in WAL mode, and that Effect's `TestClock` moves an hour without waiting. One more test reads the SQLite version and prints it.
- `failing-test.ts` has two tests. Each runner must report that `passes` passed and that `fails on purpose` failed when it compared 1 with 2. The runner must exit with 1. A file that fails to load can give the same exit status.
- `control.ts` checks the results from the current child. It reads Bun’s test output and the test events from both Node runners. It never reads an earlier JSON report.
- `main.ts` is Electron's main process. It opens no window and sets the accessory policy before it is ready, so it never takes the focus. It runs one test file in its own process with `run()` from `node:test`, writes `runs/electron/<file>.json` and quits.
- `run.ts` runs both files under the three runners and prints one line for each run. It exits with 1 when a storage run fails or a runner gives an unexpected control result. On macOS it exits with 1 today, because the Bun storage run fails.

Run `bun run.ts` in this folder. The repository’s `bun run test` searches `apps`, `packages` and `checks`. Run `bun test ./tests/control.test.ts` here to check Bun’s control results separately.

## Results

| Runner                                                    | `storage-test.ts`                | `failing-test.ts` |
| :-------------------------------------------------------- | :------------------------------- | :---------------- |
| `bun test`                                                | exit 1: 1 of 6 passed, in 69 ms  | exit 1            |
| Electron's Node: `ELECTRON_RUN_AS_NODE=1 electron --test` | exit 0: 6 of 6 passed, in 229 ms | exit 1            |
| Electron's main process: `electron main.ts <file>`        | exit 0: 6 of 6 passed, in 293 ms | exit 1            |

The times are from one run, from start to exit, with Electron's start included. A second run gave 72, 498 and 376 ms.

| Measure                               | Bun 1.4.5 on macOS                 | Electron 44.11.5                           |
| :------------------------------------ | :--------------------------------- | :----------------------------------------- |
| `node:sqlite` loads                   | yes                                | yes, in both its Node and its main process |
| SQLite version                        | 3.54.0                             | 3.54.1                                     |
| The driver opens a file               | no: `ERR_LOAD_SQLITE_EXTENSION`    | yes                                        |
| `node:test` loads                     | yes, and `bun test` runs its tests | yes                                        |
| Effect's `TestClock` with `node:test` | yes                                | yes                                        |

## Findings for Phase 1

- **The driver cannot open a database under Bun on macOS.** `@effect/sql-sqlite-node` opens every file with `allowExtension: true` (`src/SqliteClient.ts`, line 156) and turns extension loading off again on line 162. Bun refuses the open with "the loaded SQLite library was built with SQLITE_OMIT_LOAD_EXTENSION", and its message points to a full SQLite from Homebrew as the fix, which rule 1 forbids. A plain `new DatabaseSync(file)` opens under Bun. So the code that reaches SQLite cannot run in a unit test on Bun on a Mac, and the owner chose to run storage tests on Electron's Node only.
- **`node:sqlite` works in Electron 44's main process.** The driver, the migrator and Effect's runtime ran there with no native module. WAL mode is on by default.
- **Raw rows have a null prototype.** A row from a plain `sql` query is an object with no prototype, so `assert.deepEqual` from `node:assert/strict` fails against an object literal. The test copies each row first. Rows decoded through Effect Schema compare as expected.
- **`run()` never ends in Electron's main process.** With `isolation: "none"`, it reported each test as it passed, then sent no summary and ended no stream. `forceExit: true` did not end it either, and the run was stopped after 40 seconds. The cause was not found. `main.ts` stops by itself once every top-level test it saw queued has passed or failed. That works only for a file that queues all its tests while it loads. That stop never reads a root hook's result, so each test in `storage-test.ts` removes its own folder in its own body, where a failed removal fails the test, as CodeRabbit asked. The default isolation, `"process"`, would start each file in a child process from `process.execPath`, which in the main process is Electron itself.
- **Integration tests run on Electron's Node from the command line.** `ELECTRON_RUN_AS_NODE=1 electron --test <files>` uses the stock binary in `node_modules`, the same Node and the same SQLite as the main process, and exits with 1 on a failure. There, `require("electron")` gives the npm package's path to the binary, not Electron's modules, so code that needs `app` or `webContents` cannot be tested this way. The shipped app can still turn the `RunAsNode` fuse off, because tests never run the packaged binary.
- **A top-level await of `app.whenReady()` never returned.** In an ES module entry file, `await app.whenReady()` at the top level hung the first probe, and the same call inside a function ran. `main.ts` calls it from a function.
- **Each top-level `test()` needs `void`.** `test()` from `node:test` returns a promise, and the linter's rule against floating promises flags every call. The test files write `void test(...)`, and the rule stays as it is.
- **The lint rules for rule 18 must know `node:test`.** A skipped or focused test is written `test.skip`, `test.only`, `{ skip: true }`, `{ only: true }` or `t.skip()` there. The rules listed in [CHECKS](../../docs/CHECKS.md) are not built yet.
- **Effect's test clock needs no Vitest helper.** `TestClock.layer()` from `effect/testing`, given to `Effect.provide`, moved an hour in under a second on both runtimes.

## Not tested

- Linux and Windows. Bun on Linux may load a SQLite that allows extensions, and then the Bun storage run would pass there.
- Coverage: `bun test --coverage` on `node:test` files, and Node's coverage under `electron --test`.
- `describe`, `mock` and the other `node:test` functions under `bun test`. Only `test` and `after` ran.
- A packaged app, with the code inside `app.asar` and the database in the user data folder.
- Two runs at once. They would share `runs/tmp` and `runs/electron`.
