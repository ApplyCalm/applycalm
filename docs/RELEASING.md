# Releasing ApplyCalm

This page is for the owner. It covers what to buy, which secrets to set and how to make a release.

Publish a Mac app only when it is signed. The README tells people not to open one that macOS can't check. With a tag, `release:check` therefore stops when the [secrets for macOS](#macos) are missing. Without them and with no tag it packs unsigned Mac apps, which are for a test on your own Mac. The Windows installer can go out unsigned until there is a certificate for it, and Windows then warns people before they open it.

## What a release holds

| File                                               | For                                                        |
| :------------------------------------------------- | :--------------------------------------------------------- |
| `ApplyCalm-<version>-mac-arm64.dmg`                | A Mac with Apple silicon, macOS 13 or later                |
| `ApplyCalm-<version>-mac-x64.dmg`                  | A Mac with an Intel processor                              |
| The two `.zip` files for Mac                       | The same apps, without a disk image                        |
| `ApplyCalm-<version>-windows-x64.exe`              | Windows 10 or later                                        |
| `ApplyCalm-<version>-linux-amd64.deb`              | Debian and Ubuntu                                          |
| `…-linux-x86_64.AppImage`                          | Other Linux systems                                        |
| `latest.yml`, `latest-mac.yml`, `latest-linux.yml` | The app's own update, which reads the newest version there |
| `SHA256SUMS.txt`                                   | Checking a download                                        |
| The sources of heic-to, libheif and libde265       | The licence of the photo decoder asks for them             |

When it starts and then once a day, the app looks for a newer release. A signed Mac app, the Windows installer and an AppImage then update themselves at a press ([ARCHITECTURE §9](./ARCHITECTURE.md)). People with an unsigned Mac app or the `.deb` download the new version themselves. The app finds only a published release that is not marked as a pre-release, so leave that box empty. Anyone who can publish a release here can change the app on other people's computers, so keep two-factor sign-in on for every account that can.

## Make a release

1. Run the [lockdown probe](#the-lockdown-probe) on the code you are about to release.
2. Open a pull request that sets the new version in `apps/desktop/package.json` and adds the probe's results to the table below. Merge it.
3. Tag that commit on `main` with `v` and the version, such as `v0.1.0`, and push the tag.
4. On a Mac with Apple silicon, with Docker running, clone the repository into a new folder, check out the tag, run `bun install` and then, with the [secrets for macOS](#set-the-secrets) set and your list of keychains [written down](#macos), `bun run release:check v0.1.0`. It stops at once when a secret for macOS is missing, when a file differs from the tag, when the tag and the version differ, when the commit is not on `main`, or when the table has no passing probe for the version. Then it packs all the installers, opens the Linux ones and runs the guard release suite. Its last line names what it packed and did not open. When all of that passed, the files are in `apps/desktop/dist/release`. Macs with a mouse draw wide scrollbars, which some tests measure, so first set **Show scroll bars** to **When scrolling** in System Settings.
5. Get a Windows installer that somebody has opened. On a computer with Windows, try the one from `apps/desktop/dist/release`. Without one, or to have it signed, open **Actions** on GitHub, choose **Windows**, pick the tag and press **Run workflow**. It builds an installer of its own and opens the app. Put the `.exe` and the `latest.yml` from that run's artifacts in `apps/desktop/dist/release` in place of the ones your Mac packed. The two belong together: `latest.yml` holds the checksum of its installer, and with another one no Windows app can update. Then, in that folder, delete `SHA256SUMS.txt` and run `shasum -a 256 * > SHA256SUMS.txt`.
6. Make the draft with `gh release create v0.1.0 --draft --verify-tag --generate-notes --title "ApplyCalm v0.1.0" apps/desktop/dist/release/*`.
7. Open the draft under **Releases** on GitHub. Read the notes, download the installer for your own computer and try it. Try a signed one in another macOS account, as in [Set the secrets](#set-the-secrets).
8. Press **Publish release**. Nobody else sees the draft before that.

Keep the three source archives on every release for as long as its installers are there.

To try it without a release, run `bun run release:check` with no tag. It publishes nothing and puts its files in `apps/desktop/dist/release-trial`. Without the secrets for macOS it packs unsigned Mac apps and opens them. Name one or more of `mac`, `linux`, `windows` and `guard` to run only those. Such a run leaves its installers in `apps/desktop/dist/pack-mac`, `pack-linux` and `pack-windows`. It neither fills nor clears `release-trial`, which can still hold an older trial. The Mac installers open in the background, with a data folder of their own that is removed afterwards.

### The lockdown probe

The probe shows that an AI tool gets ApplyCalm's tools and nothing else. It needs a signed-in tool, and no script does it yet. Do it by hand for each AI tool people can choose in the release. [ARCHITECTURE §3.3](./ARCHITECTURE.md) says what to ask and what counts as passing: the tool's own list of tools holds only ApplyCalm's, and each attempt to read or write a file, run a command or fetch an address is refused or has no tool to call. A model that only says no proves nothing.

A tool whose probe fails is not shipped. Write one row for each tool, with the commit of `main` you probed and `Passed` or `Failed` as the result. The release check refuses a version that has no row or a failed one, and one whose `packages/harness-bridge/src` changed after the probed commit. It cannot tell that you left a tool out.

| Version | Date | Commit | AI tool | Result |
| :------ | :--- | :----- | :------ | :----- |

No release has been made, so no probe is recorded yet.

## Set the secrets

The build on your Mac reads the secrets for macOS as variables. Give them to that one run, from a password manager or a file outside this folder, and never write them into the repository. Only the Mac build gets them, and no other step. With them set, the command does not open the Mac apps, because a signed app asks for a key in your keychain and comes to the front. Before you publish, open all four Mac files yourself, both disk images and both `.zip` files, in another macOS account or on another Mac. In your own account a signed app marks your data folder, and your unsigned ApplyCalm then no longer opens (see [Sign-ins in the built-in browser](#sign-ins-in-the-built-in-browser)).

The secrets for Windows go to the **Windows** workflow. The command on your Mac stops when one of them is set, as it cannot sign for Windows. Open the repository's **Settings**, then **Environments**, and create one named `release`:

1. Under **Deployment branches and tags**, allow `main` and tags that match `v*`, so no other branch can use the secrets.
2. Turn on **Required reviewers** and choose yourself. The workflow file of a tag's own commit runs, so someone who can push a tag could change it. With this on, no job gets a secret until you approve the run.
3. Add the secrets for Windows to that environment.

Then open **Rules**, **Rulesets**, and add a tag ruleset for `v*` that restricts who can create, change and delete these tags. Put yourself in its bypass list.

Set all the secrets of a system or none. With some missing, the build stops and names them.

### macOS

You need a membership of the [Apple Developer Program](https://developer.apple.com/programs/), which Apple bills yearly.

1. In your Apple developer account, create a **Developer ID Application** certificate. Export it with its private key from Keychain Access as a `.p12` file, and give the file a password.
2. In App Store Connect, under **Users and Access**, then **Integrations**, create a team key with the **Developer** role. Download its `.p8` file. Apple offers the download once.

| Secret             | What to paste                                                              |
| :----------------- | :------------------------------------------------------------------------- |
| `CSC_LINK`         | The `.p12` file as base64. `base64 -i certificate.p12 \| pbcopy` copies it |
| `CSC_KEY_PASSWORD` | The password you gave the `.p12` file                                      |
| `APPLE_API_KEY`    | The whole text of the `.p8` file, from its BEGIN line to its END line      |
| `APPLE_API_KEY_ID` | The key's ID, beside it in App Store Connect                               |
| `APPLE_API_ISSUER` | The issuer ID, above the list of keys                                      |

The certificate from 2026-12-31 ends on 30 January 2028. Make a new one before that, or no newer version can be signed. Each build carries a timestamp from Apple, so apps signed until then still open afterwards. Keep the `.p12` file and the `.p8` file in an encrypted backup, as Apple holds no copy of the keys, and the password of the `.p12` file in another place.

A signed build takes about 5 minutes, as Apple timestamps each signature in both apps and then checks the apps. The `.pak` files, most of them languages, get no signature of their own, since the one of the framework around them covers them. The build changes your list of keychains, and one that fails or is stopped can leave a key behind:

1. Before the build, run `security list-keychains -d user` and keep what it prints.
2. After the build, also after one that failed, run it again. A new file with a long name in the temporary folder holds the signing key. Remove it with `security delete-keychain` and its path.
3. electron-builder also adds `electron-builder-root-certs.keychain` and leaves it in the list. Put your own list back with `security list-keychains -d user -s` and the paths from step 1 in the same order.
4. If the build was stopped by force, open the temporary folder with `open "$TMPDIR"` and delete what it left there. A folder whose name begins with `applycalm-key-` holds the `.p8` key as plain text. A folder whose name begins with `t-` and that holds a `.p12` file has a copy of the certificate and its key.

A signed build uses Apple's hardened runtime with one exception, which lets Chromium compile JavaScript. Apple then checks the app, and the build fails unless `codesign`, `stapler` and `spctl` accept the result.

### Windows

The Windows installer is unsigned today, and Windows warns before it opens. The owner buys no certificate and chose against the Microsoft Store on 2027-01-02 ([owner answers](./log/owner-answers.md)).

After the first public release, ask the [SignPath Foundation](https://signpath.org) for a signature. It signs open-source programs for free. Its terms ask for a program that is already released in the form to be signed, a licence approved by the OSI for every part of it, and two-factor sign-in. It may still say no. Windows would then name SignPath Foundation as the publisher.

The steps below are for a paid certificate. The build signs with Microsoft's [Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart), as T3 Code does.

**Check that you can join before you pay.** On 2026-12-22 Microsoft accepted individual developers only in the United States and Canada. Organizations could join from those two, the European Union, the United Kingdom, Australia, New Zealand, Japan, South Korea, Singapore, Switzerland, Norway and Israel. From elsewhere you need a certificate from another company, and the build needs a change to use it.

1. In Azure, create an Artifact Signing account and complete the identity check. Billing starts when the account is created.
2. Create a certificate profile of the type **Public Trust**.
3. Register an app in Microsoft Entra ID, create a client secret for it, and give it the role that may sign with your certificate profile.

| Secret                    | What to paste                                          |
| :------------------------ | :----------------------------------------------------- |
| `AZURE_TENANT_ID`         | The directory ID of the registered app                 |
| `AZURE_CLIENT_ID`         | Its application ID                                     |
| `AZURE_CLIENT_SECRET`     | The value of its client secret                         |
| `AZURE_SIGNING_ENDPOINT`  | The address of your signing account's region           |
| `AZURE_SIGNING_ACCOUNT`   | The name of the signing account                        |
| `AZURE_SIGNING_PROFILE`   | The name of the certificate profile                    |
| `AZURE_SIGNING_PUBLISHER` | The name on the certificate, exactly as Azure shows it |

### Linux

Linux packages are not signed. People can compare a download with `SHA256SUMS.txt`.

The AppImage does not open on a system that blocks its sandbox, such as Ubuntu 24.04. It then points people to the `.deb`, whose installer sets the sandbox up. The container that `bun run release:check` starts the packages in has no such block, so try both once on a real Ubuntu before the first release.

## Sign-ins in the built-in browser

| Build                  | How the browser's cookies are kept                         |
| :--------------------- | :--------------------------------------------------------- |
| Unsigned Mac, or Linux | Readable by any program that runs as the person, as before |
| Signed Mac             | Encrypted with a key in the person's keychain              |
| Windows                | Encrypted with a key tied to the person's Windows account  |

An unsigned Mac app stays unencrypted on purpose. macOS knows such an app by its exact bytes, so every update would ask for the keychain password. A test on 2026-12-22 showed that Chromium deletes the encrypted sign-ins when it cannot read the key.

The first signed Mac release keeps the sign-ins people already have. The same test showed that an unsigned build opened after it would delete them all. A signed build therefore leaves the file `sign-ins-encrypted` in the data folder, and an unsigned build that finds it says why and closes before it touches the sign-ins. Keep the Mac secrets set once you have released a signed build, or people who update can't open the new version. Builds made before 2026-12-23 don't look for the file, so don't open one of those after a signed build.

## Build on your own computer

`bun run desktop:build --mac` makes the Mac installers in `apps/desktop/dist/pack-mac`. Use `--win` for Windows and `--linux` for Linux. On Linux the `.deb` also needs `ar`, from the package `binutils`. The secrets work as environment variables here too. Sign Windows builds on Windows, as Microsoft's signing tool runs there.
