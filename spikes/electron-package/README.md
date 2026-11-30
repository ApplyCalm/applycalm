# Spike: install, bundle and package a minimal Electron app with Bun

Phase 0 asks ([roadmap](../../docs/ROADMAP.md)): can Bun install, bundle and package a minimal Electron app, and which steps still need Node?

**Answer: every step ran on Bun, and none needed Node, for an unsigned macOS app.** Run on 2026-11-30 on macOS (Apple silicon) with Bun 1.4.5, Electron 44.11.5 and `electron-builder` 26.18.0. With a `PATH` that held `bun` and the system folders only, where `command -v node` found nothing, the build and the packaged app both worked, starting from a deleted Electron binary. Signing, notarization, an installer file, Windows and Linux were not tried.

## How it works

- `src/main.ts` is the main process. It opens one window without taking the focus, answers one IPC call, writes what it saw to `result.json` and quits. `src/preload.ts` exposes two named calls to the page through `contextBridge`. `src/renderer.ts` calls one, shows the answer and reports it with the other. `src/index.html` allows scripts from the app only.
- `build.ts` reads Electron's path so its binary is in place, bundles the three parts with `Bun.build`, and packages them with `electron-builder`'s `build()` into an unpacked app in `runs/dist`. It gives the app the bundle ID `com.applycalm.spike.package` and sets `LSUIElement`, so the app has no Dock icon. That alone does not stop the app from becoming the active one: a click on its window, or a call from its own code, can still do that. `src/main.ts` shows the window with `showInactive()`, so starting the app leaves the focus where it was.
- `run.ts` starts the packaged app, waits for it to quit, and prints its result with three keys read from its `Info.plist`.

Run `bun build.ts`, then `bun run.ts`, in this folder.

## Each step

| Step                       | Runs on                                                  | Time                                 |
| :------------------------- | :------------------------------------------------------- | :----------------------------------- |
| Install the packages       | `bun install`                                            | 7 s for the repository, 239 packages |
| Put Electron's binary back | `electron`'s `install.js`, started by Bun, so run by Bun | 0.9 to 1.7 s, from the zip cache     |
| Bundle main, preload, page | `Bun.build`                                              | 6 to 9 ms                            |
| Package into an `.app`     | `electron-builder`'s `build()`, called from Bun          | 0.4 to 1.1 s                         |
| Run the app                | The app's own Electron, with Node 24.22.3 inside         | 2.8 s from launch to exit            |

The main file is an ES module inside `app.asar`. The preload is bundled as CommonJS. An ES module preload in a sandboxed window was not tried. The page script is one plain bundle, loaded under a policy that allows scripts from the app only.

## Results

| Measure           | Result                                                                                                      |
| :---------------- | :---------------------------------------------------------------------------------------------------------- |
| The page's answer | "hello, from Electron 44.11.5", through `contextBridge` and `ipcMain.handle`                                |
| `app.isPackaged`  | `true`, with the code read from `Contents/Resources/app.asar`                                               |
| Bundle ID         | `com.applycalm.spike.package`                                                                               |
| Dock and focus    | The app read `UIElement` from its first sample. The owner's app stayed in front: 43 of 43                   |
| Size              | 289 MB for the `.app`. `app.asar` is 8 KB                                                                   |
| Settings file     | `~/Library/Preferences/com.applycalm.spike.package.plist`, 92 bytes. Electron's shared file was not touched |

## Findings for Phase 1

- **`bun install` can drop Electron's binary.** Adding `electron-builder` relinked `electron` in Bun's package store and deleted the binary the snapshot spike had downloaded. The next read of Electron's path unpacks it again from the zip cache. `build.ts` reads the path first, and `electronDist` then points `electron-builder` at that binary, so nothing is downloaded twice.
- **Bundle everything.** With Bun, `electron-builder` cannot ask the package manager for the dependency tree ("bun does not support any CLI for dependency tree extraction") and walks the folders instead. A fully bundled app has no `node_modules` to collect, so that step does nothing. A native module would need `@electron/rebuild`, which was not tried. `node:sqlite` needs none ([ARCHITECTURE §11](../../docs/ARCHITECTURE.md)).
- **A bundle ID of its own** moves the app's macOS settings into a file named after it, and the stock binary's shared `com.github.Electron.plist` is left alone. That file is still outside the project folder, as an installed app's settings are.
- **`LSUIElement` is for test builds only.** It keeps a test run out of the Dock from the first moment, which `app.setActivationPolicy` cannot do for the stock binary. The shipped app needs its Dock icon, so the release build must not set it.
- **`electron-builder` 26 always allows arbitrary loads.** It sets `NSAppTransportSecurity.NSAllowsArbitraryLoads` to `true` after it applies `mac.extendInfo` (`app-builder-lib/out/electron/electronMac.js`, line 240), so the spike could not turn it off. The documentation for version 27 says `extendInfo` can. `run.ts` only prints the value, so the release build needs a check that fails while it is `true`.
- **`app.getName()` is the `package.json` name**, `applycalm-package-spike`, not the product name in the `Info.plist`. The app's `package.json` needs its `productName` too.
- **An unsigned build may not open on a tester's Mac.** Electron's binary carries an ad hoc signature from its linker. After packaging, `codesign -v` fails ("code has no resources but signature indicates they must be present"), and the app still ran here, where it was built. A copy downloaded from the internet is quarantined, and Gatekeeper blocks an app that is not signed with a Developer ID and notarized. macOS offers "Open Anyway" in Privacy & Security settings for such an app, and Apple warns that it carries risk. Neither the quarantined copy nor that path was tried, so whether this app opens with a broken signature is unknown. The unsigned developer builds of Phase 2 need that test before their instructions are written. Signing needs a Developer ID, and notarization an Apple developer account.
- **One warning at launch.** Electron printed "sandbox_extension_issue_file failed ... Helper.app/Contents/Resources: 1 (Operation not permitted)" and the app worked. The cause was not looked into.

## Not tested

- A DMG or zip installer, signing, notarization and `electron-updater`.
- Windows and Linux.
- A native module.
- A copy downloaded and quarantined, as a tester's would be.
- Two runs at once. Each run of `run.ts` empties and reuses `runs/launch`, so overlapping runs would mix their results. A packaging test in Phase 1 needs a folder for each run.
