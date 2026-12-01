# Spike: an accessibility snapshot of an embedded Electron tab

Phase 0 asks ([ARCHITECTURE §10](../../docs/ARCHITECTURE.md), item 1): can Playwright, or plain CDP, take an accessibility snapshot of an embedded Electron tab and act on it reliably?

**Answer: yes, with Playwright, through a relay that opens no port.** Run on 2026-11-30 on macOS with Electron 44.11.5 (Chromium 152.0.7977.169, Node 24.22.3) and `playwright-core` 1.65.1. Before the cross-site iframe fix below, two runs of 20 rounds with the window shown passed every round. With the fix, four runs with the window shown passed 19, 20, 20 and 20 rounds: the failed round took a letter a person typed while the window had the focus (see Not tested). Two more runs with the window hidden passed every round, and so did a last run with the window shown without the focus.

## How it works

- `main.ts` is Electron's main process. It opens one window holding one `WebContentsView` tab in the session partition `persist:applycalm-spike`. The window shows without taking the focus, so the owner can watch a run and keep typing in their own apps. On macOS the app sets the accessory policy before it is ready, so it never becomes the active app. Playwright runs in the same process, where ApplyCalm's core will run.
- `relay.ts` is the relay. Playwright 1.65's `connectOverCDP` takes a transport object as well as a URL, and the relay is that object. It answers the browser-level commands itself (`Browser.getVersion`, `Target.setAutoAttach`, `Target.getTargetInfo`, `Browser.setDownloadBehavior`), announces the tab as the only page, and passes the tab's commands and its child frames' commands to `webContents.debugger`, each one turn of the event loop after Playwright gives it (see Findings). It opens no socket. It was written after reading T3 Code's `CdpRelay.ts`, which serves the same commands over a WebSocket.
- `site.ts` serves a made-up application from two loopback servers. The form comes from `127.0.0.1`. Its screening question is an iframe from `localhost`, which is another site, so Chromium runs it in a process of its own. Each server keeps what it receives, and that record is the evidence.
- `run.ts` starts Electron on `main.ts`, stops it after 180 seconds, prints the result and exits with 1 when a round fails.
- `pause-probe.ts` drives `webContents.debugger` without Playwright, to find why a paused cross-site iframe never loaded. Run it with `bunx electron pause-probe.ts <mode>`. It writes its log to `runs/pause-probe/<mode>.log`.

Run it with `bun run.ts [rounds]` in this folder. The `electron` package downloads its binary the first time its path is read (308 MB unpacked). `run.ts` keeps the download cache in `runs/electron-cache`.

To see the cross-site iframe stall described under Findings, run `bunx electron pause-probe.ts resume`, which times out, then `bunx electron pause-probe.ts resume-next`, which loads.

## Each round

1. `page.goto` the form.
2. `page.ariaSnapshot({ mode: "ai" })`.
3. Find each element's ref in the snapshot text, as an agent would, and act with `page.getByRef`: fill the name and email, choose a country, upload a made-up CV, tick the consent box, fill the years in the cross-site iframe, press the iframe's `<button>`, then press "Continue", which is a `<span role="button">`.
4. Check that the servers received exactly those values and the CV's SHA-256. After the last round, each server must hold one record per round, so a duplicate submission fails the run.

## Results

| Measure                     | Result                                                              |
| :-------------------------- | :------------------------------------------------------------------ |
| Rounds passed               | 20 of 20 in every run but one, which passed 19 (see Not tested)     |
| Connect through the relay   | 10 to 23 ms. Playwright saw one page                                |
| Snapshot                    | 21 to 36 ms, median 22 to 24 ms, about 1,100 characters             |
| One round's acts            | 59 to 124 ms, median 66 to 84 ms, including the wait for the server |
| Commands the relay refused  | None. This counts only browser-level commands with no answer        |
| Child sessions (the iframe) | 21 per run: one at connect and one for each round's new iframe      |
| Records on each server      | 20 of 20, in every run since the council review added this count    |

The relay answers three more browser-level commands with success and does nothing with them (see Findings). The tab's own commands go to Electron's debugger, and an error from there goes back to Playwright without being counted.

The snapshot from round 1:

```yaml
- main [ref=f2e2]:
    - heading "Test Engineer" [level=1] [ref=f2e3]
    - paragraph [ref=f2e4]: Fictional Widgets Ltd
    - generic [ref=f2e5]:
        - generic [ref=f2e6]:
            - text: Full name
            - textbox "Full name" [ref=f2e7]
        - generic [ref=f2e8]:
            - text: Email
            - textbox "Email" [ref=f2e9]
        - generic [ref=f2e10]:
            - text: Country
            - combobox "Country" [ref=f2e11]:
                - option "Choose a country" [selected]
                - option "Egypt"
                - option "Jordan"
                - option "Morocco"
        - generic [ref=f2e12]:
            - text: CV
            - button "CV" [ref=f2e13]
        - generic [ref=f2e14]:
            - checkbox "I agree to the privacy notice" [ref=f2e15]
            - text: I agree to the privacy notice
        - iframe [ref=f2e16]:
            - generic [ref=f3e1]:
                - generic [ref=f3e2]:
                    - text: Years of testing experience
                    - textbox "Years of testing experience" [ref=f3e3]
                - button "Save answer" [ref=f3e4]
                - status
        - paragraph [ref=f2e17]:
            - button "Continue" [ref=f2e18] [cursor=pointer]
    - status
```

## Answers

1. **Playwright attaches to an embedded `WebContentsView` tab** through a relay in the main process. The fallback in [ARCHITECTURE §4.2](../../docs/ARCHITECTURE.md), snapshot and act written directly on CDP, is not needed.
2. **The relay needs no loopback socket.** `connectOverCDP` accepts the relay as a transport object, so nothing outside the main process can reach it, the harness included.
3. **Refs from `ariaSnapshot({ mode: "ai" })` work with `getByRef`**, including refs inside a cross-site iframe (`f3e3`). The file upload works because Playwright treats a transport-object connection as local, so it passes the file's path to Chromium, which opens the file itself.

## Findings for Phase 1

Each finding has an answer in [ARCHITECTURE §4.5](../../docs/ARCHITECTURE.md), written on 2026-12-01.

The findings from "Child frames start after Playwright's setup" to "The relay's life cycle" come from the council review of 2026-11-30: three reviewers from three vendors, as [ENGINEERING §4](../../docs/ENGINEERING.md) describes.

- **Cross-site iframes, and why they stalled.** Playwright asks Chromium to pause each new child frame until Playwright has set it up, then resumes it with `Runtime.runIfWaitingForDebugger`. Through Electron's debugger the resume was answered, but the frame never committed, its load event never came, and `page.goto` timed out in every round. An iframe on the same site was not affected, because it gets no target of its own.
  - `pause-probe.ts` found the cause without Playwright. The frame's target attaches after its response arrives and before it commits. A resume sent from the attach event's handler, or from a promise callback started there (`resume-micro`), timed out in every run. The same resume one turn of the event loop later (`setImmediate`) loaded in about 500 ms, and so did Playwright's whole set of setup commands sent one turn later.
  - The likely reason: Electron raises the attach event while Chromium is still inside the call that pauses the frame, so a resume in that turn arrives before there is anything to resume. This is read from timing alone: the source of Electron and Chromium was not read.
  - Playwright reacts to the event in a promise callback, which is still the same turn. So the relay sends every command one turn after Playwright gives it, and the pause stays on.
  - The probe's modes on 2026-11-30: `nopause`, `resume-late` (1 s later), `resume-next` and `replay-next` loaded. `resume`, `resume-micro`, `replay`, `replay-nochildpause` and `never` timed out. `nopause`, `resume`, `resume-next`, `replay` and `replay-next` ran a second time with the window hidden, with the same results. `resume-micro` ran twice, hidden.
- **Child frames start after Playwright's setup.** Playwright sets up a child's network handling, including the interception behind `page.route`, in the child's own session after the child attaches (playwright-core 1.65.1, `lib/coreBundle.js` lines 39399 to 39400 for frames and 39633 to 39636 for workers). The council review found that while the relay turned the pause off, a cross-site frame or a worker could send requests before that. With the pause on, the order closes the gap for frames: Playwright sends `Network.enable` and `Fetch.enable` before its resume (lines 37765 to 37770 and 37843 to 37846, and 39441), the relay keeps that order, and the frame cannot commit before the resume. An iframe request sent while its page loads was caught by `page.route` in all 20 rounds, both with the pause off and with it on, so that test does not tell the two apart. Workers were not tested.
- **Downloads and permissions.** The relay answers `Browser.setDownloadBehavior`, `Browser.grantPermissions` and `Browser.resetPermissions` with success and does nothing. Playwright sends the first one on connect to keep downloads in `artifactsDir`. A download the page starts therefore gets Electron's own handling, which "usually prompts a save dialog", and `page.on("download")` never fires. `main.ts` sets no permission handler on the tab's session, so the page's permission requests get Electron's default too. Not run, because a real download opens a dialog on the machine.
- **Popups and new windows.** `main.ts` sets no `setWindowOpenHandler`, and the relay announces one target. A `window.open`, a link with `target="_blank"` or a form posted to a new window opens an Electron window that Playwright never sees. [ARCHITECTURE §4.1](../../docs/ARCHITECTURE.md) wants popups as managed child tabs, so the app's relay must announce each new tab. Not run.
- **A ref is a selector.** `page.getByRef(ref)` builds the locator `aria-ref=${ref}` without checking `ref`. On 2026-11-30, `getByRef("f2e2 >> css=span[role=button]")` found the Continue button: one real ref followed by `>>` reaches any element under it, inside iframes too. A tool that takes a ref from the agent must accept only a ref from the current snapshot.
- **An act can reach another site.** `getByRef` acts on an element in a cross-site iframe as readily as on the tab's own page. In every round the spike typed into a frame from `localhost` while the tab showed `127.0.0.1`. A check on the tab's address alone, before an act, would miss where the data goes. It needs the origin of the frame that holds the element.
- **File uploads.** Because Playwright counts the relay as local, `setInputFiles` sends Chromium the path and Chromium opens the file itself, following symbolic links. Playwright checks only that the path is absolute. A check that an upload comes from the application's folder must resolve the real path first.
- **The relay's life cycle.** If `Target.getTargetInfo` fails after `attach`, `makeRelay` leaves the debugger attached. When something else detaches the debugger, such as DevTools opening, the relay keeps its listeners. It also answers `Target.setAutoAttach` before it sends `Target.attachedToTarget`, where Playwright's relay for its own browser extension sends the event first. The spike works because `connectOverCDP` always connects in persistent mode and waits for every page (`coreBundle.js` line 44968). The app's relay needs one closed state, a rollback when its start fails, and the event before the answer.
- **An ES module main file must not await `app.whenReady()` at the top level.** Electron hangs and prints nothing. Chain the promise instead.
- **Electron 44 runs a `.ts` main file as it is,** using Node's type stripping, so development needs no bundling step.
- **Connect after the tab's first load ends.** T3 Code's notes say Playwright hangs when it connects during the first load. The spike connects after the load and did not test the other case.
- **Electron 44's package has no install script.** The first time its path is read, its `index.js` runs `install.js`, which downloads the binary into `node_modules` and checks the zip against the package's own `checksums.json`. Bun's `trustedDependencies` list does not cover this step. The zip is cached in `~/Library/Caches/electron` unless `electron_config_cache` points elsewhere.
- **Files outside the project folder.** `app.setPath("userData")` keeps Electron's profile in `runs/`, and Playwright's `artifactsDir` option keeps its artifacts there too (the default is the system temp folder). Two things still land outside. macOS saves the stock Electron binary's settings in `~/Library/Preferences/com.github.Electron.plist`, which every stock Electron binary on the machine shares, so the app needs a bundle ID of its own before it runs on a tester's machine. And the first download unpacks in the system temp folder, because `install.js` gives `@electron/get` a cache folder but no temp folder. Downloads that a page starts are covered above.
- **Node's types.** `electron` depends on `@types/node` 24. Bun hoisted that copy above the Node 26 types that Bun's own types use, and the type check failed in every spike. The root `package.json` now pins `@types/node` 26.6.11, which the owner approved on 2026-11-30.

## Not tested

- A `<webview>` guest. Only `WebContentsView` was run. The owner chose `WebContentsView` for the app on 2026-11-30 ([roadmap](../../docs/ROADMAP.md)).
- Windows or Linux.
- Popups and new windows, downloads, permission requests and workers.
- Real sites: single sign-on is spike 2 and a real Greenhouse form is spike 4.
- Snapshot and act on plain CDP without Playwright.
- A person taking the tab back during an act ([ARCHITECTURE §4.3](../../docs/ARCHITECTURE.md)). One round saw a person act at the same time by accident: the owner typed while the shown window had the focus, the letter landed in the years field as `2o`, and the round failed, as it should.
- A model reading the snapshot. The spike finds refs with a regular expression.
