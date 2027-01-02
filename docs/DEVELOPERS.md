# ApplyCalm for developers

ApplyCalm works the way [T3 Code](https://github.com/pingdotgg/t3code) works for coding. It has no AI of its own. It connects a set of job-application tools, including a built-in browser, your profile and your CV, to an AI harness you choose, such as Codex or Claude Code.

ApplyCalm starts Codex through Codex's own app server, Pi through its native RPC interface, Claude Code and Grok Build through the JSON lines they print, and OpenCode, Antigravity and Kiro through the Agent Client Protocol, which Grok Build speaks too with a person's own setup. By default, ApplyCalm switches off the harness's own shell, file and network tools and exposes only ApplyCalm's MCP tools. An advanced setting lets a user run Codex, Claude Code, OpenCode, Antigravity, Grok Build, Kiro or Pi with their own tools and skills. OpenCode then asks before it acts only where its settings hold a rule such as `"permissions": [{ "action": "*", "resource": "*", "effect": "ask" }]`, which asks for everything. Launch arguments and variables typed under Settings → Providers reach the harness as typed, and win over ApplyCalm's lockdown. Both are off until the user sets them, and with either one the submission guarantee covers ApplyCalm's browser only.

Not all of this is built yet. The Codex client, its lockdown and ApplyCalm's MCP tool server are in `packages/harness-bridge`, with the tools for the profile, CV import, the job and its route, the CVs, the browser, questions to the person, the handoff and playbooks. The clients for Claude Code, Antigravity, Grok Build and Kiro are in its `src/cli` folder. The Agent Client Protocol client runs OpenCode with a direct API connection. The free catalog is available for inspection while hosted runs remain on hold. The [roadmap](./ROADMAP.md) lists what is still to come.

For Pi, add `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `MISTRAL_API_KEY` under Variables in Settings → Providers → Pi, or set it in the environment that launches ApplyCalm. With a variable typed in Settings, a phone can look at the page but can’t touch it while Pi works. ApplyCalm reserves these variables for Pi. A custom Codex setup that needs one of them must use another variable. Saved Codex sign-ins still work. A Dock launch may not see terminal variables. Restart ApplyCalm after changing a key there. Select a model under Settings → Providers → Pi. If the model supports reasoning, choose a level there for CV imports and new applications. The Workspace picker can override the model and level for one application. “Default” lets Pi choose. A build from before the reasoning picker cannot read a job that ended with `piEffort`. Restore a backup from before the update if you downgrade. Pi can import CVs and work from job links. Company and role search requires a different agent. A model in Pi’s local catalog can still require account access.

To check Pi 1.12.0 without an account, run [the offline probe](../packages/harness-bridge/scripts/probe-pi.ts) on Electron’s Node with the absolute path to Pi as its first argument. To test the packaged extension, pass the build’s `prompt.js` as the second argument. It uses a scripted model and local HTTP tools. It tests CV import, the job record, refusal of built-in tools, cancellation and cleanup. Reopen a pre-Pi workspace backup if you downgrade, as described below for OpenCode. Earlier builds don’t understand Pi picks and run events.

Claude Code, Antigravity, Grok Build and Kiro run with the tool you installed and the sign-in you made in it. The agent menu lists each one it finds with the models its tool offers. Choose **Sign in** in Settings, in the agent menu or in the set-up. ApplyCalm starts the tool’s own sign-in, and its page opens in your browser. **Sign out** in Settings signs the tool out for every app on the computer. Only Claude Code can search for a job by company and role. The other three take job links. A build from before these providers cannot read a run or a pick that names one.

A model of these tools that takes reasoning levels shows them in the same places as Codex’s and Pi’s: under Settings → Providers, in the Workspace picker and in a job search’s own pick. ApplyCalm offers only the levels the tool itself lists for that model. Claude Code and Grok Build list them when ApplyCalm reads their models. Antigravity and Kiro list them as options of a session, as OpenCode does for its direct models. “Default” sends no level and leaves the choice to the tool. When a tool no longer lists the saved level, the run stops before the agent gets its task, and the message says how to pick another. A build from before these levels cannot read a run that ended this way (`cliEffort` or `openCodeEffort`). Restore a backup from before the update if you downgrade.

OpenCode keeps its own API keys. Connect OpenAI, Anthropic or Mistral with `opencode acp --login`, then return to Direct API providers in Settings to see OpenCode’s models. Use one API key per provider so the model identifies a single account. Open the Agent menu in the Workspace to pick a direct model for one application. The list refreshes when you return from OpenCode. Direct runs use OpenCode’s local database. Sessions can remain there after a crash or a failed deletion.

In **Ask before each step**, each thing the agent does in the page waits for your yes. Pick it in the message box for one application, or under Settings → General for all of them. A build from before this mode cannot read a run in which the agent asked this way (`steps`). Restore a backup from before the update if you downgrade.

A run that ends at the usage limit of an AI account says so (`usageLimit`), with the time the limit resets where the tool gave it. A build from before this cannot read such a run. Restore a backup from before the update if you downgrade.

An application whose Codex account was removed from ApplyCalm runs on no other one. Its run ends as `accountRemoved`, and you pick another agent. A build from before this cannot read such a run. Restore a backup from before the update if you downgrade.

Under Settings → Providers, each of the seven providers has a **Program path** with **Browse**, **Launch arguments** and **Variables**. Four of them also have a field for the tool's folder: `CODEX_HOME` for Codex, `CLAUDE_CONFIG_DIR` for Claude Code, `GROK_HOME` for Grok Build and `XDG_DATA_HOME` for OpenCode. A field saves when you leave it or press Enter, and an empty one goes back to the default. Arguments are split as a shell splits them. They are added when the tool starts work, and for Codex at its sign-in and sign-out too, as they can say where it keeps its account. No other tool gets them there, and no tool gets them when ApplyCalm asks for its version. Variables, the path and the folder count for every start. A turn takes all of these once as it begins, so a change you save meanwhile counts from the next turn. The computer's own environment stays under them. A locked variable's value goes to `provider-secrets.json`, encrypted with Electron's `safeStorage`. A saved home folder doesn't move the Codex accounts you added, as each has its own. Pi can take its key from a variable here, too, and then gets every key you type here at each start. ApplyCalm keeps for itself only what the connection needs ([ARCHITECTURE §3.3](./ARCHITECTURE.md)). A build from before these fields ignores them, and drops them when it next saves its settings.

ApplyCalm counts what each tool says it used, for the Usage page in Settings. A build from before this page cannot open a data folder that a newer build has opened. Restore a backup from before the update if you downgrade.

**Add provider**, at the top of Settings → Providers, adds another account of any of the seven, with its own name, color, path, folder, launch arguments and variables. Use a separate folder for a separate sign-in. Antigravity and Kiro keep one sign-in for the computer, so their accounts share it unless a variable you type moves it. A Codex account you add uses the fields of your main Codex until you type its own. Removing an account leaves the tool's folder as it is.

Under **Custom models** on a provider's page, add a model your tool can run but doesn't list. It then shows in the agent menu. For Pi and OpenCode start it with the service, such as `openai/my-model`. The tool decides whether it runs the model.

A build from before these accounts and models runs an application that names an added account on the provider's own one, and drops the added accounts and models when it next saves its settings. Restore a backup from before the update if you downgrade.

Under Settings → Providers, each provider has **Add to menu** or **Remove from menu**. Codex, Claude Code, Antigravity, Grok Build and Kiro start in the menu. Add Pi or OpenCode’s Direct API providers yourself. Their models and favorites stay in the Workspace menu when you change the default. This leaves CV imports and new applications on your current default. **Remove from menu** keeps saved favorites and leaves the provider available where it’s the default or already in use.

Codex supports two kinds of credentials. You can sign in with ChatGPT or enter an OpenAI API key in Settings under Providers → Codex. Codex keeps the ChatGPT token or API key on your computer in the selected account’s Codex home. Connecting a key can replace the sign-in for that home, including one used by the Codex CLI. ApplyCalm passes the key to Codex over standard input and saves no copy in Settings. OpenAI bills key usage at API rates. ApplyCalm never resells usage.

## The command line tool

ApplyCalm ships `applycalm-cli`, a small script that runs commands with the app you installed. Nothing puts it on your path. To do that yourself, link to it from a folder that is on your path:

```sh
# macOS
ln -s /Applications/ApplyCalm.app/Contents/Resources/bin/applycalm-cli ~/.local/bin/
# Debian and Ubuntu, from the .deb package
ln -s /opt/ApplyCalm/resources/bin/applycalm-cli ~/.local/bin/
```

On Windows, add `%LOCALAPPDATA%\Programs\applycalm\resources\bin` to your Path. With the AppImage there is no folder to link to, so put `-- command` after the file's name instead, as in `./ApplyCalm.AppImage -- command list`.

| Command                              | What it does                                                                                                                                                    |
| :----------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `applycalm-cli list [--json]`        | Lists your applications with their number, status and what each needs from you                                                                                  |
| `applycalm-cli show NUMBER [--json]` | Shows one application and what happened on it last                                                                                                              |
| `applycalm-cli start LINK [--wait]`  | Puts a job link in the box of a new application, and opens the app if it is closed. You press Send there. With `-` in place of the link it reads standard input |
| `applycalm-cli send NUMBER TEXT`     | Sends a message to an application's agent, as the message box does. The app has to be open. With `-` in place of the text it reads standard input               |

Only one `start --wait` can wait for a given link in the same data folder. A second one exits with code 4 before it sends the link to the app. Wait for the first command to finish, or press Ctrl+C in its terminal. You can still wait for a different link or use `start` without `--wait`. If the tool cannot remove its temporary file, it warns you on standard error and keeps the exit code for the application.

`start --wait` ends when the application needs you, is ready, failed or was stopped. The exit code says which. The wait goes on while the application stands in the waiting line. When the agent stops and nothing says what comes next, the wait ends after ten quiet seconds with code 2. If the app closes while the agent works, you have a minute to open it again. The app then goes on with the work and the wait does too. After that minute it ends with code 2.

`send` says that the message arrived once the app has saved it. If the app has not taken it within 20 seconds, or puts a restored backup in place as it starts, the message is dropped. `send` then says that it did not arrive and ends with code 4.

| Code | Meaning                                                                          |
| :--- | :------------------------------------------------------------------------------- |
| 0    | Done. After `--wait`: ready for you to review and submit, or you already sent it |
| 1    | The agent stopped before it finished                                             |
| 2    | The application needs you in the app                                             |
| 3    | The work on the application was stopped                                          |
| 4    | The command could not be carried out                                             |

The tool cannot submit, confirm a site, answer a question or change a setting. It speaks the app's language. `--json` gives `{"version": 1, "applications": […]}` or `{"version": 1, "application": {…}}`, and the version changes when a field changes its name or meaning.

On macOS and Linux, put quotes around a link, since the shell reads `&` and `?` itself. In a script, pass text from another program on standard input and never as an argument.

On Windows, `start` and `send` take a link or a text on standard input only, and refuse one as an argument. The command prompt and PowerShell both act on `&`, `|`, `<`, `>`, `^`, `%` and `"` in an argument of `applycalm-cli`, and quotes or a `^` before the character do not always stop them. A link with `&` in it can then be cut there, and what follows runs as a command of its own before `applycalm-cli` starts. So never put a link or a text from somewhere else in the command itself. In PowerShell, put the link in single quotes and pass it on:

```powershell
'https://jobs.example.com/12?id=1&src=2' | applycalm-cli start -
'Lead with the map work.' | applycalm-cli send 1 -
```

To give a file instead, save it as UTF-8 text. This works in the command prompt and in PowerShell:

```bat
cmd /c "applycalm-cli start - < link.txt"
cmd /c "applycalm-cli send 1 - < message.txt"
```

On Windows, what the tool prints starts with an empty line, which Electron writes before the app can. A reader of JSON skips it.

Use a file or PowerShell 7 for a message in another language. Windows PowerShell 5.1 passes letters outside English on as `?`, and `send` refuses a message in which two or more question marks stand where a word starts, such as `??` or `??Next`. That holds for a file too, as lost letters look the same there. Put question marks of your own right after a word, such as `Next??`.

`start` tells you that it gave the link to the app. If another link already waits there, that one keeps its place and the app does not use yours. When a newer version of ApplyCalm saved your applications, `start` refuses and opens nothing, as this version could not open them.

## Traces

To see which steps of ApplyCalm were slow or failed, run an OpenTelemetry collector that takes OTLP over HTTP with JSON, such as Jaeger. Type its address for traces under **Settings**, then **Advanced**, for example `http://localhost:4318/v1/traces`. Press **Test**, then **Save**. Steps arrive about every five seconds, and the last few seconds before a quit do not. A trace holds names of steps, times, counts and kinds of errors, and no text of yours or of a page ([PRIVACY](./PRIVACY.md#traces-for-developers)).

## Going back to a build without OpenCode

Before trying a build with OpenCode, quit ApplyCalm and back up the entire ApplyCalm data folder to a private location. It contains the workspace, application files and account data. Keep the backup together so the database and files match.

An older build cannot read a run that ended with an OpenCode-specific error. It also cannot honor an application's saved OpenCode choice. To keep working on those applications, reopen the folder with a build that supports OpenCode. Switching the default to Codex does not rewrite past runs.

A build from before “Leave blank” can show an optional demographic question again after you left it blank. If you answer it there, a newer build uses that later answer. Keep using the newer build for those applications, or restore a backup from before the update.

A build from before “Edit from here” cannot open a data folder that a newer build has opened. Restore a backup from before the update.

A build from before mentions cannot read a message that mentions another application or an entry of the profile. Open that folder with a build that knows them, or restore a backup from before the update.

A build from before forks cannot read a workspace once a later one has opened it, and it would not know that two applications are for one job. Restore a backup from before the update if you downgrade.

A build from before Outside agents does not know that an agent outside ApplyCalm suggested a job. In an application added that way it shows the job's words as a message of yours, and gives them to the agent as one. Open that folder with a build that has Outside agents under Settings, or restore a backup from before the update.

If you must run the older build, quit ApplyCalm, move the entire newer data folder aside and restore a copy of the pre-upgrade backup in its place. Work saved since that backup stays in the newer folder. To resume it, quit the old build, set its folder aside and put the newer folder back before launching the compatible build. Never combine the databases or edit individual events. OpenCode keeps its own database separately.

## AI access

| You have                                     | What ApplyCalm does                                                                                                                              |
| :------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| A harness already installed                  | Detects it and uses it                                                                                                                           |
| An OpenAI API key                            | Lets you sign in to the selected Codex account in Settings                                                                                       |
| A Claude or ChatGPT subscription, no harness | Installs the vendor's official harness, unmodified, and starts the vendor's own sign-in, in the set-up a new data folder opens on or in Settings |

Each vendor sets its own rules for apps that drive its harness. ApplyCalm enables a harness only after its terms have been checked. See [ARCHITECTURE §3.5](./ARCHITECTURE.md).

## Documentation

| Document                                          | Purpose                                                                        |
| :------------------------------------------------ | :----------------------------------------------------------------------------- |
| [Product requirements](./PRD.md)                  | Users, journeys, screens, safety rules, non-goals                              |
| [Architecture](./ARCHITECTURE.md)                 | Harness bridge, tool contract, browser engine, action guard, data model        |
| [T3 Code feature map](./T3_FEATURES.md)           | Every T3 Code feature, and whether ApplyCalm copies, adapts or skips it        |
| [Playbooks spec](./ATS_PLAYBOOKS.md)              | How Markdown playbooks guide the agent through each application system         |
| [Greenhouse playbook](../playbooks/greenhouse.md) | First playbook, checked on copies of ten public forms                          |
| [Engineering](./ENGINEERING.md)                   | Bun and Effect toolchain, test-first rule, end-to-end tests, AI council review |
| [Roadmap](./ROADMAP.md)                           | Phases, exit tests, open decisions                                             |
| [Design](./DESIGN.md)                             | How screens are designed, checked and approved before they are built           |
| [Releasing](./RELEASING.md)                       | Certificates, secrets and the steps of a release                               |
| [Your data](./PRIVACY.md)                         | What ApplyCalm keeps, what leaves the computer and how to delete it            |
| [Managed policy](./MANAGED_POLICY.md)             | How an organisation sets up ApplyCalm for the people it serves                 |
| [Contributing](../CONTRIBUTING.md)                | How to help with code and playbooks                                            |
| [Checks](./CHECKS.md)                             | Every rule agents work under, and the command that enforces it                 |

## Distributing the photo decoder

The desktop app uses `heic-to` 1.6.7 under the [GNU LGPL version 3](https://www.gnu.org/licenses/lgpl-3.0.html) or later. Its CSP decoder includes libheif 1.23.7 and libde265 1.0.16. [The Vite build](../apps/desktop/vite.config.ts) replaces the worker's library path and bundles the decoder as a local worker. ApplyCalm's MIT licence covers ApplyCalm's own code.

Every packed app has a `legal` folder in its resources. It holds the notice for the decoder, the GNU GPL and LGPL texts, ApplyCalm's own licence and the licences of the bundled packages. [notices.ts](../apps/desktop/scripts/notices.ts) writes it and stops the build when a package has no licence text. The [decoder's notice](../apps/desktop/packaging/photo-decoder.txt) names the change to the worker, says where the source is and explains how to build ApplyCalm with a changed decoder, as LGPL §4 asks.

Each release also carries the source of the three libraries. [decoder-sources.ts](../apps/desktop/scripts/decoder-sources.ts) downloads the archives and checks them against the checksums it lists. When you update `heic-to`, update that list and the notice. A test fails while they name other versions than the app bundles.

## Building the phone app

`apps/mobile` is the phone app. It uses no Expo account and no Expo service. Its native projects are generated from `app.config.ts` and stay out of git, so change the config and write them again. For an iOS simulator you need Xcode and CocoaPods:

```sh
cd apps/mobile
export EXPO_NO_TELEMETRY=1 COCOAPODS_DISABLE_STATS=true
bunx expo prebuild --no-install
(cd ios && pod install)
xcodebuild -workspace ios/ApplyCalm.xcworkspace -scheme ApplyCalm -configuration Release -sdk iphonesimulator -derivedDataPath dist/derived
```

The app is then `dist/derived/Build/Products/Release-iphonesimulator/ApplyCalm.app`. A Release build holds its own JavaScript, so nothing else has to run. For Android you need the Android SDK and JDK 17. Run `./gradlew :app:assembleRelease` in `android`.

The iPhone's lock screen is drawn by a second program inside the app, `ExpoWidgetsTarget`, which `expo-widgets` writes from `app.config.ts`. It shares an app group with the app. T3 Code leaves its own out of a build signed with a free Apple account, and nobody has tried ApplyCalm's with one. If Xcode refuses to sign it, take the `expo-widgets` line out of `app.config.ts` for that build, and don't commit that. The rest of the app needs neither.

Notifications while the app is closed need ApplyCalm's own server ([ARCHITECTURE §8](./ARCHITECTURE.md)), which is optional and in no released build yet. So does a phone on another network without Tailscale. The server's code is in a private repository, and nothing here needs it. A build without its address offers neither. These variables give a build the address, with `https` or on your own network:

| Variable                       | Read by                                     | What it is                                                                                                                                                                       |
| :----------------------------- | :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APPLYCALM_SERVER`             | `bun run desktop:build` and `desktop:dev`   | The server's address for the desktop app                                                                                                                                         |
| `EXPO_PUBLIC_APPLYCALM_SERVER` | `expo prebuild`, `xcodebuild` and `gradlew` | The server's address for the phone app. With it the iPhone app asks Apple for push notifications, which a free Apple account cannot sign                                         |
| `EXPO_PUBLIC_APPLYCALM_PUSH`   | `expo prebuild` and `xcodebuild`            | `production` for a build that goes to the App Store or TestFlight. Without it the app gets its address from Apple's test service                                                 |
| `APPLYCALM_GOOGLE_SERVICES`    | `expo prebuild` for Android                 | The path of the `google-services.json` that Firebase gives for `com.applycalm.mobile`. An Android build with the server's address needs it. Keep the file out of this repository |

To try it, open the desktop app on the same computer, turn on **Phone access** in Settings, under Phones and computers, and paste the text of **Copy code** in the phone app. `bun run test` runs the phone app's unit tests with the others.

## Repository layout

```text
applycalm/
├── apps/
│   ├── desktop/              # Electron app: UI and built-in browser
│   └── mobile/               # Phone app (Expo), in development
├── packages/
│   ├── core/                 # Schemas, SQLite storage, workspace files, state machines
│   ├── harness-bridge/       # Codex client, ACP client, one profile per AI harness, ApplyCalm's MCP tool server
│   ├── browser-engine/       # Embedded browser, CDP relay, tab ownership, action guard
│   ├── resume-engine/        # CV import, tailoring diff, a CV's pages as HTML
│   ├── server-contract/      # The calls of ApplyCalm's own server, which a person may turn on
│   └── ui/                   # Shared React components
├── playbooks/                # One Markdown file per application system
├── server/                   # That server, a private submodule. The folder stays empty without access to it
└── docs/                     # Tests are in each package's tests folder, and the end-to-end ones in apps/desktop/tests/e2e
```

ApplyCalm's own server is optional and its code is private, so you need nothing of it. Its folder has a submodule that Git leaves empty, also with `--recurse-submodules`. With access, run `git submodule update --init --checkout server` and read its README. In a worktree, clone the repository into `server` instead, and move that clone out before you remove the worktree, as Git refuses to remove one that has a submodule in it.
