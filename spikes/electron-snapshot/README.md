# Spike: an accessibility snapshot of an embedded Electron tab

Phase 0 asks ([ARCHITECTURE §10](../../docs/ARCHITECTURE.md), item 1): can Playwright, or plain CDP, take an accessibility snapshot of an embedded Electron tab and act on it reliably?

**Answer: yes, with Playwright, through a relay that opens no port.** Run on 2026-11-30 on macOS with Electron 44.11.5 (Chromium 152.0.7977.169, Node 24.22.3) and `playwright-core` 1.65.1, with the window shown. Two runs of 20 rounds each: every round passed.

## How it works

- `main.ts` is Electron's main process. It opens one window holding one `WebContentsView` tab in the session partition `persist:applycalm-spike`. Playwright runs in the same process, where ApplyCalm's core will run.
- `relay.ts` is the relay. Playwright 1.65's `connectOverCDP` takes a transport object as well as a URL, and the relay is that object. It answers the browser-level commands itself (`Browser.getVersion`, `Target.setAutoAttach`, `Target.getTargetInfo`, `Browser.setDownloadBehavior`), announces the tab as the only page, and passes the tab's commands and its child frames' commands to `webContents.debugger`. It opens no socket. It was written after reading T3 Code's `CdpRelay.ts`, which serves the same commands over a WebSocket.
- `site.ts` serves a made-up application from two loopback servers. The form comes from `127.0.0.1`. Its screening question is an iframe from `localhost`, which is another site, so Chromium runs it in a process of its own. Each server keeps what it receives, and that record is the evidence.
- `run.ts` starts Electron on `main.ts`, stops it after 180 seconds, prints the result and exits with 1 when a round fails.

Run it with `bun run.ts [rounds]` in this folder. The `electron` package downloads its binary the first time its path is read (308 MB unpacked). `run.ts` keeps the download cache in `runs/electron-cache`.

## Each round

1. `page.goto` the form.
2. `page.ariaSnapshot({ mode: "ai" })`.
3. Find each element's ref in the snapshot text, as an agent would, and act with `page.getByRef`: fill the name and email, choose a country, upload a made-up CV, tick the consent box, fill the years in the cross-site iframe, press the iframe's `<button>`, then press "Continue", which is a `<span role="button">`.
4. Check that the servers received exactly those values and the CV's SHA-256.

## Results

| Measure                     | Result                                                              |
| :-------------------------- | :------------------------------------------------------------------ |
| Rounds passed               | 20 of 20, in both runs                                              |
| Connect through the relay   | 11 to 23 ms. Playwright saw one page                                |
| Snapshot                    | 21 to 36 ms, median 22 to 24 ms, about 1,100 characters             |
| One round's acts            | 59 to 124 ms, median 77 to 84 ms, including the wait for the server |
| Commands the relay refused  | None                                                                |
| Child sessions (the iframe) | 21 per run: one at connect and one for each round's new iframe      |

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
3. **Refs from `ariaSnapshot({ mode: "ai" })` work with `getByRef`**, including refs inside a cross-site iframe (`f3e3`). The file upload works because Playwright treats a transport-object connection as local, so it passes the file's path to Chromium.

## Findings for Phase 1

- **Cross-site iframes.** Playwright asks Chromium to pause each new child frame until Playwright has set it up. With that setting the iframe that each navigation creates attached paused, and Playwright resumed it. But its `Page.createIsolatedWorld` never answered and the page's load event never fired, so `page.goto` timed out in 2 rounds out of 2. With the iframe on the same site, both rounds passed. The relay now turns the pause off for child frames. The cost is that a cross-site frame's first scripts may run before Playwright watches the frame. The cause, in Electron's debugger or in Chromium, was not found.
- **An ES module main file must not await `app.whenReady()` at the top level.** Electron hangs and prints nothing. Chain the promise instead.
- **Electron 44 runs a `.ts` main file as it is,** using Node's type stripping, so development needs no bundling step.
- **Connect after the tab's first load ends.** T3 Code's notes say Playwright hangs when it connects during the first load. The spike connects after the load and did not test the other case.
- **Electron 44's package has no install script.** It downloads the binary into `node_modules` the first time its path is read, and caches the zip in `~/Library/Caches/electron` unless `electron_config_cache` points elsewhere.
- **Files outside the project folder.** `app.setPath("userData")` keeps Electron's profile in `runs/`, and Playwright's `artifactsDir` option keeps its artifacts there too (the default is the system temp folder). One file could not be kept in: macOS saves the stock Electron binary's settings in `~/Library/Preferences/com.github.Electron.plist`, which every stock Electron binary on the machine shares. The app needs a bundle ID of its own before it runs on a tester's machine.
- **Node's types.** `electron` depends on `@types/node` 24. Bun hoisted that copy above the Node 26 types that Bun's own types use, and the type check failed in every spike. The root `package.json` now pins `@types/node` 26.6.11, which the owner approved on 2026-11-30.

## Not tested

- A `<webview>` guest. Only `WebContentsView` was run. The owner chose `WebContentsView` for the app on 2026-11-30 ([roadmap](../../docs/ROADMAP.md)).
- A hidden window, and Windows or Linux.
- Real sites: single sign-on is spike 2 and a real Greenhouse form is spike 4.
- Snapshot and act on plain CDP without Playwright.
- A person taking the tab back during an act ([ARCHITECTURE §4.3](../../docs/ARCHITECTURE.md)).
- A model reading the snapshot. The spike finds refs with a regular expression.
