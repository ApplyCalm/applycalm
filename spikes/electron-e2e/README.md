# Spike: drive the packaged app with Playwright in one end-to-end test

Phase 0 asks ([roadmap](../../docs/ROADMAP.md)): can Playwright drive the built app for end-to-end tests?

**Answer: yes, on macOS, through Chromium's DevTools port, as T3 Code's smoke test does.** Run on 2026-12-01 on macOS (Apple silicon) with Bun 1.4.5, Electron 45.4.1 (Node 24.22.3 inside), `electron-builder` 26.18.0 and `playwright-core` 1.65.1. One `node:test` file starts the packaged app, attaches Playwright, types into a field, sends it with Enter and with a click, and reads the main process's answer on the page. It passed 10 times out of 10 under each of three runners, and the app never came to the front in any sample. The owner chose Electron's Node as the runner for end-to-end tests.

## How it works

- `src/main.ts` opens one sandboxed window with `show: false` and shows it with `showInactive()`, after `app.setActivationPolicy("accessory")`. It answers one IPC call, `spike:echo`, with the text and Electron's version. `src/preload.ts` exposes that call to the page through `contextBridge`. `src/renderer.ts` sends the form's field to it and puts the answer in a `role="status"` paragraph. `src/index.html` allows scripts from the app only.
- `build.ts` bundles the three parts with `Bun.build` and packages them with `electron-builder` into an unpacked app in `runs/dist`. It turns off the fuses a shipped build turns off: `runAsNode`, `enableNodeOptionsEnvironmentVariable` and `enableNodeCliInspectArguments`. It sets `LSUIElement`, so the test build has no Dock icon.
- `app-test.ts` starts the packaged app with `--remote-debugging-port=0`, reads `DevTools listening on ws://…` from its standard error, and attaches with `chromium.connectOverCDP`. It waits until the page at `index.html` has loaded, so `renderer.js` has added its submit listener before anything is typed. It finds the field by its label and the button by its role and name, as a person would. A second test sends 101 characters, which the main process refuses, and reads the refusal on the page. Every 100 ms it asks `lsappinfo` which app is in front, and fails if the spike's bundle ID ever is. The app gets only `PATH`, `HOME` and the folder for its data.

Run `bun build.ts` in this folder, then the test under Electron's Node:

```sh
ELECTRON_RUN_AS_NODE=1 "$(bun -e 'console.log(require("electron"))')" --test app-test.ts
```

`bun test ./app-test.ts` and `node --test app-test.ts` run the same file. The file is named `app-test.ts`, not `*.test.ts`, so the root `bun test` leaves it out.

## Results

| Measure               | Result                                                                                                                                                                                    |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First run, no handler | Before the page had its form handler, all three runners failed for the expected reason: no answer on the page within 30 s                                                                 |
| Electron's Node       | 10 out of 10, then 5 out of 5 and 3 out of 3 after two rounds of code changes. With the second test, 3 out of 3. About 0.8 s for the file, and 2.6 s on the first run after a fresh build |
| Bun                   | 10 out of 10, then 5 out of 5 and 3 out of 3. With the second test, 3 out of 3. About 0.8 s                                                                                               |
| Node                  | 10 out of 10, then 5 out of 5 and 3 out of 3. With the second test, 3 out of 3. About 3 s                                                                                                 |
| No Node installed     | Electron's Node and Bun both passed with `bun` and the system folders alone on the `PATH`                                                                                                 |
| Focus                 | The spike's app was never in front in any sample. No app process was left running after a run                                                                                             |
| Fuses                 | Given `--inspect=0`, the packaged app printed no "Debugger listening" in 8 s. The stock Electron binary printed `Debugger listening on ws://127.0.0.1:<port>`                             |
| Signature             | `codesign -v` passed on the packaged app. `resetAdHocDarwinSignature` signs it again after the fuses rewrite the binary                                                                   |
| Size                  | 252 MB for the `.app`                                                                                                                                                                     |

## Findings for Phase 1

- **The runner is Electron's Node.** The owner chose it on 2026-12-01: the same Node as the shipped main process and the integration tests, with no Node to install. End-to-end tests need `playwright-core` and `node:test`, not Playwright's own test runner.
- **Comparing screenshots needs another package.** Playwright's `toHaveScreenshot` comes with `@playwright/test`, and `playwright-core` 1.65.1 exports no comparison. The screenshots in both directions that [ENGINEERING §2.3](../../docs/ENGINEERING.md) asks for need that package or another one, which the owner approves first.
- **No Electron fuse turns the DevTools port off.** Electron's fuse documentation lists nine fuses, as many as the Electron 45 binary holds, and none is about `--remote-debugging-port`. A release build therefore accepts it, and whoever starts the app with it gets an unauthenticated DevTools port on 127.0.0.1. This test reached the app's window through it; embedded tabs were not tried. The owner chose on 2026-12-01 to accept it, as T3 Code does.
- **A test run still differs from a release.** The test build sets `LSUIElement`, which keeps it out of the Dock, and the release must not ([package spike](../electron-package/README.md)). `src/main.ts` also sets the accessory policy and shows its window inactive, which the shipped app will not do for a person. How a release build stays out of the owner's focus under test is open for Phase 1.
- **Bun's `node:test` limits each test and hook to 5 s.** Node's sets no limit. `app-test.ts` gives each hook and the test 120 s, and each wait for the app 30 s.
- **Wait for the page's own script before typing.** The form is in the page before its script, so a field can take typing before the submit listener exists, and Enter would then reload the page. CodeRabbit found this by reading the code. It never failed a run here, and the test now waits for the page's `load` first.
- **Bun's `before` takes its options second.** `before(fn, options)` works under all three runners. `before(options, fn)` ran nothing under Bun, and the test failed on an empty `page`.
- **The focus check works on macOS only.** It reads `lsappinfo`. Windows and Linux need their own.

## Not tested

- Playwright's `_electron.launch`. `playwright-core` 1.65.1 starts the app with `--inspect=0`, which the release fuses turn off, so it would need a build without them.
- An embedded `WebContentsView` tab as a page of its own over this connection, and the relay from the [snapshot spike](../electron-snapshot/README.md) in the same run.
- The focus check failing. Seeing it fail would take the owner's focus, so it was never seen red.
- Screenshots, Arabic and right to left.
- Windows, Linux and CI.
- A signed and notarized build.
- Two runs at once. Each run empties and reuses `runs/launch`.
