# ApplyCalm

ApplyCalm is a free, open-source desktop app that helps you apply for jobs using an AI agent you already have.

Applying for jobs means typing the same work history, education and screening answers into every employer's form, then adjusting your CV by hand for each role. Paid auto-appliers charge monthly fees to people between jobs, store personal data on their own servers, and send unreviewed applications in bulk. Existing open-source tools require a terminal and config files, which leaves most job seekers out.

ApplyCalm prepares each application in a browser you watch, so it becomes a short review before you press Submit. It works on two applications at once unless you choose another number, from one to five.

## How applying works

1. You pick a job by pasting a link, typing a company and role, or saving a posting while browsing in ApplyCalm.
2. The agent looks for the employer's own application page. Before typing any personal data, ApplyCalm shows the site address and asks you to confirm that it is the real employer.
3. Next, the agent picks the CV from your profile that fits the job best, and you can choose another. It proposes edits, shows them before and after, and lets you turn each change on or off before building the PDF.
4. Inside ApplyCalm's built-in browser, the agent fills the form while you watch, and you can take control of the tab at any time. When your profile and saved answers do not cover a question, the agent pauses with a draft and remembers your answer if you save it.
5. Before submitting, the agent stops so you can read the form and press Submit yourself. It also hands the tab to you at logins, verification codes, CAPTCHAs, and sensitive fields such as a government ID number, date of birth, bank details or a password.

If a job exists only on a job board, ApplyCalm asks whether to fill the board's own form, such as LinkedIn's Easy Apply. You sign in there yourself, and you press the button that sends it. Some job boards do not allow automated tools and may limit your account, and the question says so. If you say no, ApplyCalm prepares a tailored CV and drafted answers so you can apply by hand. For employers who ask for email, ApplyCalm drafts the message in your mail app with the CV ready to attach.

## Promises

- You press Submit. The agent has no way to submit an application. ApplyCalm enforces this in code, in layers, and tests it. An advanced setting lets you run your AI with its own tools and skills, and Settings lets you add launch arguments and variables for it. Both are off until you use them, and with either one this promise covers ApplyCalm's browser only.
- Your data stays on your computer. ApplyCalm stores your profile, CVs, saved answers, logins and history in a folder on your computer. It asks for no account and needs no server of ours. An optional one passes notifications to your phone while the phone app is closed, connects the phone or another computer of yours from other networks and takes anonymous counts of use. Each is off until you turn it on, and no released build uses it yet. When the agent works on an application, the text it needs goes to the AI provider you chose, and ApplyCalm explains this before the first run.
- Every tailored line comes from your real experience. Each proposed CV edit points to an entry in your profile, and you review every change. When the agent does not know a fact, it pauses and asks you.
- ApplyCalm goes easy on the sites it visits. The agent never solves CAPTCHAs, and ApplyCalm uses no stealth plugin and no fingerprint spoofing. It prepares only the applications you start, a few at once, with one agent on a website at a time. It runs no background crawling.
- The app works in Arabic and English from the first version. Every screen works right to left and left to right. The interface language is separate from the application language, so you can use ApplyCalm in Arabic and apply in English, or the reverse.

## Who it is for

ApplyCalm is for anyone looking for a job, including people who never use a terminal. The first releases are for developers, who already have an AI agent installed and can report rough edges. The first pages install and sign in to an AI for people who have none, and the release for everyone follows once developers prove the core loop in real use.

## Status

ApplyCalm is in development and has no release yet. You can paste a job link, watch the form fill, answer questions and stop before Submit. No phase has passed its exit test yet. The [roadmap](./docs/ROADMAP.md) shows what is done and what comes next. There are no release dates. Each phase ends when its exit test passes.

The website `applycalm.com` is registered, with no site yet.

### Installing the first builds

There is nothing to download yet. The first builds will appear under this repository's **Releases**. The Mac app is signed and checked by Apple. ApplyCalm has no certificate for Windows yet, so Windows warns you before it opens. Install it only from that page.

**macOS 13 or later.** Take the `arm64` disk image for a Mac with Apple silicon, or `x64` for one with an Intel processor.

1. Open the disk image and drag ApplyCalm to Applications.
2. Open ApplyCalm. macOS asks whether to open an app from the internet. Press **Open**.

If macOS says that it could not check the app or that the app is damaged, don't open it. Delete it and download it again from **Releases**. If the message comes back, leave the app closed and open an issue here.

**Windows 10 or later.** Run the `.exe` file. If a blue window says Windows protected your PC, press **More info**, then **Run anyway**. The installer needs no administrator.

**Debian and Ubuntu.** In the folder of the download, run `sudo apt install ./ApplyCalm-<version>-linux-amd64.deb`. Choose this package over the AppImage where you can, as it also sets up the sandbox.

**Other Linux systems.** Make the AppImage executable with `chmod +x`, then open it. Some systems, such as Ubuntu 24.04, block the sandbox that keeps web pages apart from your files. The AppImage then says so and closes. On Debian and Ubuntu, use the `.deb` instead. The **Open in ApplyCalm** bookmark works with the AppImage only after a tool such as AppImageLauncher adds the app to your menu.

**Later versions.** When it starts and then once a day, ApplyCalm looks for a newer version, and a line in the sidebar tells you when one is out. In Settings, under About, you download and install it with a press. A Mac app that is not signed and the `.deb` package open the download page instead, and you install the new version over the old one.

`SHA256SUMS.txt` on the same page lists each file's checksum. [PRIVACY.md](./docs/PRIVACY.md) says what ApplyCalm keeps on your computer and how to delete it.

## For developers

To help with code or playbooks, start with [CONTRIBUTING.md](./CONTRIBUTING.md). Architecture notes, how ApplyCalm connects to AI agents, the repository layout and the full list of specs are in [docs/DEVELOPERS.md](./docs/DEVELOPERS.md) and the [docs](./docs/) folder.

## License

MIT. See [LICENSE](./LICENSE).
