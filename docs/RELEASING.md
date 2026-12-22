# Releasing ApplyCalm

This page is for the owner. It covers what to buy, which secrets to set and how to make a release.

ApplyCalm can be released today without any account. The installers are then unsigned, and macOS and Windows warn people before they open them. The Mac and Windows builds are signed as soon as their secrets are set.

## What a release holds

| File                                         | For                                            |
| :------------------------------------------- | :--------------------------------------------- |
| `ApplyCalm-<version>-mac-arm64.dmg`          | A Mac with Apple silicon, macOS 13 or later    |
| `ApplyCalm-<version>-mac-x64.dmg`            | A Mac with an Intel processor                  |
| The two `.zip` files for Mac                 | The same apps, without a disk image            |
| `ApplyCalm-<version>-windows-x64.exe`        | Windows 10 or later                            |
| `ApplyCalm-<version>-linux-amd64.deb`        | Debian and Ubuntu                              |
| `…-linux-x86_64.AppImage`                    | Other Linux systems                            |
| `SHA256SUMS.txt`                             | Checking a download                            |
| The sources of heic-to, libheif and libde265 | The licence of the photo decoder asks for them |

The app has no updater. People download each new version themselves.

## Make a release

1. Set the new version in `apps/desktop/package.json` through a pull request and merge it.
2. Tag that commit on `main` with `v` and the version, such as `v0.1.0`, and push the tag.
3. Wait for the **Release** workflow. It builds the installers, starts each one on its own system and makes a draft release. It stops when the tag and the version differ.
4. Open the draft under **Releases** on GitHub. Read the notes, download the installer for your own computer and try it.
5. Press **Publish release**. Nobody else sees the draft before that.

Keep the three source archives on every release for as long as its installers are there.

To try the workflow without a release, open **Actions**, choose **Release** and press **Run workflow**. The installers are then under that run's artifacts for seven days. GitHub offers the button once the workflow is on `main`.

## Set the secrets

Open the repository's **Settings**, then **Environments**, and create one named `release`. Under **Deployment branches and tags**, allow `main` and tags that match `v*`, so no other branch can use the secrets. Then add the secrets below to that environment.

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

A signed build uses Apple's hardened runtime with one exception, which lets Chromium compile JavaScript. Apple then checks the app, and the build fails unless `codesign`, `stapler` and `spctl` accept the result.

### Windows

The build signs with Microsoft's [Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart), as T3 Code does.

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

## Sign-ins in the built-in browser

| Build                  | How the browser's cookies are kept                         |
| :--------------------- | :--------------------------------------------------------- |
| Unsigned Mac, or Linux | Readable by any program that runs as the person, as before |
| Signed Mac             | Encrypted with a key in the person's keychain              |
| Windows                | Encrypted with a key tied to the person's Windows account  |

An unsigned Mac app stays unencrypted on purpose. macOS knows such an app by its exact bytes, so every update would ask for the keychain password. A test on 2026-12-22 showed that Chromium deletes the encrypted sign-ins when it cannot read the key.

The first signed Mac release keeps the sign-ins people already have. After that, never publish an unsigned Mac build again. The same test showed that opening one deletes every sign-in in the built-in browser.

## Build on your own computer

`bun run desktop:build --mac` makes the Mac installers in `apps/desktop/dist/pack-mac`. Use `--win` for Windows and `--linux` for Linux. The secrets work as environment variables here too. Sign Windows builds on Windows, as Microsoft's signing tool runs there.
