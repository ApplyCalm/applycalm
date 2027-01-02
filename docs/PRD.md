# Product Requirements: ApplyCalm

**Version:** 0.2 (pre-build spec)
**Status:** Draft
**Product type:** Open-source desktop app (macOS, Windows, Linux), with a phone companion in a later phase

---

## 1. Problem and vision

### The problem

1. **Form fatigue.** Every employer's application system asks for the same work history, education and screening answers again.
2. **Tailoring takes time.** Adjusting a CV for each role helps, and doing it by hand for many roles is exhausting.
3. **The tools leave most people out.**
   - Paid auto-appliers charge monthly fees to people between jobs, keep personal data on their servers, and send unreviewed applications in bulk.
   - The open-source tools need a terminal, Python or Node, and config files. Most job seekers cannot use them.

### The vision

ApplyCalm is a free, open-source desktop app that turns a job application into a short review: the agent prepares everything in a browser you can see, and you check it and press Submit.

ApplyCalm has no AI of its own. It connects the user's chosen AI harness to a set of job-application tools, the way T3 Code connects a coding harness to a workspace.

### What ApplyCalm is not trying to prove

Sending more applications does not get more interviews. The published data we found points the other way, so ApplyCalm optimises for the quality of each application and the time it saves, never for volume.

---

## 2. Who it is for

**The goal is everyone.** The gap in this market is the person who cannot use a terminal.

**Developers come first.** They are the author's own field, they already have a harness installed, and they will tolerate and report rough edges. The interface still uses no developer concepts from the first version, so the later step to everyone is a matter of install and onboarding, not a redesign.

### First users: developers ("Alex")

- Software engineer or technical job seeker.
- Already uses Codex or Claude Code and is signed in.
- Applies mostly to tech companies, which mostly use Greenhouse, Lever and Ashby.
- Wants to use the subscription they already pay for, see exactly what the agent does, and fix or add playbooks.

### Destination users: everyone ("Maya")

- Marketing manager, nurse, accountant, designer, recent graduate.
- Uses a browser and ordinary apps. Never opens a terminal.
- May have a ChatGPT or Claude subscription, or no AI subscription at all.
- Meets a wider and harder set of application systems (Workday, iCIMS and others) and many jobs that exist only on a job board.
- Needs: install by clicking Next, sign in with an account she already has or start free, see and control everything the agent does.

---

## 3. Product principles

1. **The user presses Submit.** The agent cannot submit an application. Enforced in code and covered by a release test, never by prompt alone.
2. **Quality over volume.** Every application is reviewed and sent by the user. The agent prepares two at once, or one to five as the user chooses in Settings. The owner chose this on 2026-12-30, in place of one at a time.
3. **Grounded and checked.** Tailored CV lines and answers must cite the user's profile. Citation shows where a line came from; it does not prove the rewrite is faithful, so the user's review of the diff is the real check. Unknown facts cause a pause and a question.
4. **Stored locally, and honest about what leaves.** All data lives in a folder on the user's machine. Text needed for a task is sent to the AI provider the user chose, and the app says this plainly before the first run. For Codex it also says that a personal ChatGPT plan (Free, Plus or Pro) may train on what is sent unless the person turns that off, and links to ChatGPT's data controls (owner, 2026-12-01). ApplyCalm needs no server. An optional one of its own passes notifications to a phone, connects a phone from another network and takes counts of use, each only once the person turns it on (owner, 2026-12-31).
5. **ApplyCalm supports two kinds of AI credentials.** Codex keeps a ChatGPT token or an OpenAI API key on the person’s computer (Question 71). Accounts that use the same Codex folder share its sign-in. Changing it affects every app using that folder. ApplyCalm does not pay for usage or resell it.
6. **Go easy on the sites it visits.** No CAPTCHA solving, no stealth plugin, no fingerprint spoofing, one agent on a website at a time, no background crawling.
7. **No developer concepts on screen.** No terminal panes, config files or harness jargon in the main interface.
8. **Arabic and English from the first version.** The interface is fully translated and works right to left as well as left to right. More languages are added as plain files. The interface language is separate from the language an application is written in: a user can run ApplyCalm in Arabic and apply in English, or the reverse (see [ARCHITECTURE §12](./ARCHITECTURE.md)). The agent fills a form in any language, from any country (owner, 2026-12-23).

---

## 4. User journeys

### Journey A: First run

1. **Welcome.** One screen saying what ApplyCalm does and what data goes where.
2. **Connect your AI.** ApplyCalm checks which harnesses are installed and signed in, then shows plain cards:
   - **Use what you have.** Shown when a signed-in harness is detected. One click.
   - **I have ChatGPT** / **I have Claude.** ApplyCalm installs the harness, unmodified, then opens the vendor's own sign-in. For ChatGPT that is OpenAI's Sign in with ChatGPT.
   - **Start free.** Ask the person to choose between **OpenCode** with a free model and **Google Antigravity** with Gemini. Explain which account each option needs and what usage limits apply before the person chooses.
   - An "Other agents" link for any other supported harness.

   A card appears only for a harness whose vendor terms have been checked and allow it (see [ARCHITECTURE §3.5](./ARCHITECTURE.md)).

3. **Add your CVs.** Drop one or more PDF or DOCX files. The agent extracts each into editable cards (contact, work history, education, skills, links) and merges an entry that two files share. The user corrects and confirms. Each file is kept as one of the user's CVs, built on the one profile: a name, a title, a summary, a language, and the profile entries it shows, in its order. The owner chose several CVs from the first version on 2026-12-01. A user with no file to add presses **Build it with the agent**, as the owner asked on 2026-12-27. They open a page about themselves in ApplyCalm's browser, such as their LinkedIn, sign in, and say on a card that the page is theirs. Or they answer four questions. ApplyCalm reads that page at their press, and what the agent finds goes through the same check. Then the agent asks what is missing, one question at a time, each with **Skip**. The CVs page, an empty My profile and an application with no CV offer the same.
4. **Preferences.** Interface language (Arabic or English, preselected from the system), target roles, locations or remote, work authorization, salary range (optional).
5. **Workspace.** Ready to add a job.

Everyone with a new data folder sees all five steps, with the signed-in harness chosen. Each step can be skipped, and Settings opens them again. A person who already has a workspace never sees them. Until OpenCode confirms its free models can be used, **Start free** offers Gemini through Antigravity and says why OpenCode's are not there. Step 4 asks for all of them, as the profile keeps target roles, places and salary since My profile has job preferences.

### Journey B: The core loop

1. **Add a job.** Either:
   - paste a job link, or several, each on its own line, which start as one application each, or
   - type a company and role, or
   - while browsing any site in ApplyCalm's browser, press **Save this job** in ApplyCalm's own toolbar.
2. **Find the way to apply.** The agent looks for the employer's own application page. The result is one of five:
   - **Employer's site** (the normal case): continue with step 3.
   - **Job board's form**: the board takes the application itself, and the agent found no page of the employer. Continue with step 3, as Journey C1 says.
   - **Job board only**: the user applies by hand (Journey C1).
   - **Government job portal**: the user fills it by hand (Journey C1). The agent finds one as it finds an employer's site or a board's form.
   - **Email**: go to Journey C2.
3. **Confirm the site.** For each application, ApplyCalm shows the address of the site it is about to fill, opens that page in ApplyCalm on a press, and asks the user to confirm it is the real employer. On a job board it asks whether to fill the form there, and at what looks like a government job portal it says that the user fills the form. When part of the form is in a frame from another site, as an employer's page that holds its application service's form, a second card asks before the agent fills that part. Personal data is typed only into a site confirmed for that application. When several applications ask, one page shows their addresses, the user ticks those they know and confirms them together, and an address that something speaks against needs its own yes.
4. **Fit summary.** A plain-English card: the CV that best matches the job, with the reasons (the requirements it covers and the job's language) and a way to pick another CV, then strengths that match, real gaps, and a **Tailor and fill** or **Skip** choice. The agent proposes the CV and the user confirms it, as the owner chose on 2026-12-01. A user who started the job from a list on Find jobs chose the CV there and is asked again only when that CV changed or is gone, or the full posting shows another gap.
5. **The chosen CV, tailored, with a visual diff.** Before and after, with each change switchable on or off. Approving builds the PDF.
6. **Guided filling.** The form fills in the built-in browser while the user watches. A status pill shows who is driving, with **Take control** always available. The user chooses how much the agent asks: **Fill and ask when unsure** is the default, and **Ask before each step** waits for a yes before each thing the agent types, chooses, attaches or presses in the page. The choice is in the message box for one application and in Settings for the rest. Neither lets the agent submit.
7. **Questions.** When the form asks something the profile and saved answers do not cover, the agent pauses and shows a question card with a suggested draft. The user answers once and can save the answer for future applications. When several applications wait with the same question, one page asks it once, names the employers whose forms ask it, and sends one answer to those the user leaves ticked. A question about the job, the employer, the right to work, a place, a date or who the user is belongs to its own form and is never joined, and neither is a cover letter or a reason written for one employer.
8. **Handoff.** The agent stops and hands the tab to the user when it meets a login, a verification code, a CAPTCHA, a sensitive field, or the end of the form. At the end it saves a summary and screenshot, marks the application **Ready to submit**, and the user reviews and presses Submit.
9. **Tracking.** After submission the application moves to **Applied**, with the CV that was sent and the CV it came from, the answers given and an archived copy of the job description. On any site, with or without a playbook, ApplyCalm follows the form the user sent and moves the application itself once the site's page says the application arrived ([ARCHITECTURE §4.7](./ARCHITECTURE.md)). The thread names the site and offers a way back to the status before. When the page does not make it plain, the application stays where it is and the thread offers **Mark as applied**, which the user can also press at any time. A **Move to** menu moves an application to any other status, such as Interview, Offer or Archived, or back to an earlier one. The owner chose every status on 2026-12-01, after seeing the design. The owner chose this on 2026-12-01.
10. **The posting.** ApplyCalm follows each job's posting, as T3 Code follows a pull request. It checks without the AI, when the user opens the application and once a day while ApplyCalm runs. The daily check waits or comes less often as the user chose under Background activity in Settings ([ARCHITECTURE §6.5](./ARCHITECTURE.md)). When the posting is removed or closes before the user applied, the application is marked **Posting closed**, its thread settles and the agent stops. After the user applied, the record notes the day the posting closed, and the status stays. The owner chose this on 2026-12-01.

### Journey C: Other ways to apply

**C1. The job exists only on a job board.** Many small employers post only on a board such as Indeed. When the board takes the application itself, as LinkedIn's Easy Apply and Indeed Apply do, ApplyCalm can fill that form:

1. When the board shows the job or its form only to someone signed in, the agent hands the tab over. The app names the site they sign in to. The user signs in and hands it back.
2. A card shows the board's address and asks whether to fill the form there. It asks the user to check that the address is the board they know, and says that some job boards, LinkedIn and Indeed among them, do not allow automated tools and may limit the account.
3. After a yes, the journey is Journey B from step 4. The user opens the form with the board's own button, such as Easy Apply, and hands the tab back. The agent fills each step and stops at the end. The user presses the button that sends.

After a no, ApplyCalm prepares a pack (tailored CV and drafted answers), and the user applies on the board by hand, in a tab where the agent is switched off. The owner chose the board's own form on 2026-12-22, in place of the choice of 2026-12-08 that the agent fills nothing there.

**A government job portal is always the user's to fill, for now.** Many countries' portals let people in only with a national digital identity or an identity number, which ApplyCalm never types. The agent reads the job, and a card says that this looks like such a portal and why the user fills it. **I'll apply myself** is the main button, and ApplyCalm then prepares the pack above. The owner chose this on 2026-12-25.

ApplyCalm can take an ordinary site for a portal. The card's second button, **Not a government portal**, is for that. The site is then confirmed as any employer's site is, and the agent fills the form as it does there. A job board stays a job board: its own card, with the warning about automated tools, comes next unless the user already said yes to it. Claude added this correction on 2026-12-25, as the owner wants every ordinary site filled.

- ApplyCalm keeps no list of portals or countries. The agent names what it saw: a national digital identity as the only way in, a national number wanted before the form shows, or the site's own word that it is the state's portal. The first two are enough alone. The third counts only on an address governments keep for themselves, such as one that ends in `gov` and a country's code.
- Such an address alone means nothing. The ordinary form of a public hospital, a university or a city is filled as any employer's form.
- When the agent meets the sign-in only while it fills, it hands the tab over and the same card comes up. By hand, the pack follows. When the user says that the site is no portal, they sign in and press Hand back, and the agent goes on. A later sign-in there is handed over as on any site, with no second card.
- On the computer, the answered card is a line. While the application is open and the agent is not at work, a button there changes the answer.
- By hand, questions the agent left from the form need no answer. They wait again if the user says that the site is no portal.

**C2. The employer asks for email.** ApplyCalm drafts the email and opens it in the user's own mail app, with the tailored CV shown in the file manager ready to attach. The user sends it. ApplyCalm does not connect to email accounts for sending.

### Journey D: Phone companion (later phase)

1. Pair the phone with the desktop by scanning a QR code.
2. The phone shows a **Needs you** list: CV to approve, question to answer, verification to complete, ready to submit.
3. Opening an item shows the live browser tab from the desktop. The user can take control, type, and press Submit.
4. The phone also lists every application, and starts a new one from a job link the user pastes there. The owner chose this on 2026-12-25.
5. The phone shows the user's CVs with their pages. The user can change one, give it a PDF or Word file from the phone, choose which file employers get and remove one there. Nothing is saved over a change on the desktop that the phone has not shown. The owner chose this on 2026-12-25 and the removal on 2026-12-27. The phone also makes a new CV from a PDF or Word file on it. The desktop's agent reads the file, after the phone has said who gets its text. The user then checks on the phone all that it found, and corrects it or leaves parts out. Nothing goes into My profile or the CVs before they press Save. The owner chose this on 2026-12-31.
6. The phone shows My profile. The user can read, add, change and remove their contact details, job preferences, jobs, entries, education and certifications there, with the same rule for a change on the desktop. A removal first names what goes and which CVs lose it. The owner chose this on 2026-12-26.
7. The phone shows the user's searches for jobs. The user can open one, see how each job fits, look at its address in the phone's browser, say no to a job, look again for new ones, and start up to ten applications with the same one yes as on the desktop. The first yes for a site's lists and every sign-in stay on the desktop. The owner chose this on 2026-12-27 and Claude chose the details on 2026-12-28.

---

## 5. Screens

| Screen            | Purpose                           | Key elements                                                                                                                                                                                                                                                                                                                                                                                              |
| :---------------- | :-------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Find jobs**     | Where a search begins             | What the person looks for, with their job preferences as chips. The AI finds pages with such jobs on the web. **Find jobs here** reads the list on the page in front of them. The jobs in three groups, each with what fits and what is missing, ticks, and one yes for up to ten that also chooses the CV                                                                                                |
| **Applications**  | Overview of the search            | List first, board view later. Statuses: Inbox, In progress, Needs you, Ready to submit, Applied, Interview, Offer, Archived                                                                                                                                                                                                                                                                               |
| **Workspace**     | Where an application is prepared  | Left: activity feed, fit card, CV diff, question cards. Right: built-in browser with address bar, tabs and the driving indicator                                                                                                                                                                                                                                                                          |
| **My profile**    | The verified source of truth      | Contact, links, work authorization, experience entries, education, certifications, skills. Each can be edited and removed                                                                                                                                                                                                                                                                                 |
| **CVs**           | The user's CVs and their template | Each CV with its name, language and last use. One opens with a picture of its printed page, as the owner chose on 2026-12-02, and the profile entries it shows, in order. The user picks its template from Classic, Compact and Modern                                                                                                                                                                    |
| **Saved answers** | Answers to recurring questions    | Searchable, editable, deletable                                                                                                                                                                                                                                                                                                                                                                           |
| **Settings**      | AI connection and data            | Which harness is connected and its sign-in state, install, sign in to, sign out of or switch harness, which providers the agent menu offers, the set-up again, when the agent asks you (**Ask before each step** or **Fill and ask when unsure**), the advanced switch **Run Codex with my own setup** and one for each other tool that has it, confirmed sites, export and backup, phone pairing (later) |

---

## 6. Safety rules

### 6.1 Submission

- The agent cannot submit. See [ARCHITECTURE §4](./ARCHITECTURE.md) for the layered guard.
- There is no setting that turns this off.

### 6.2 Job boards

ApplyCalm keeps no list of sites the agent stays off. The owner removed the list, which held LinkedIn and Indeed, on 2026-12-08. An organisation that sets up ApplyCalm for the people it serves can name such sites in a file on their computers ([MANAGED_POLICY](./MANAGED_POLICY.md)). The agent then opens, reads and fills nothing there, and the person still can. Everyone else has no list.

- A link on LinkedIn or Indeed is as a link on any job board. The agent opens and reads the posting, then looks for the employer's own page. No code names a board: the agent says which kind of page it found.
- The agent fills a board's own form only when it found no page of the employer and the user said yes to that board for this application (Journey C1, §6.4). The card they answer says that a board may limit the account of someone who uses automated tools.
- The user signs in to a board themselves, in ApplyCalm's tab. The agent is told to read only the posting and the form there, and no page of the user's account, messages or network. What it reads of a page goes to the user's AI provider, and a signed-in page can show the user's name.
- **A list of jobs.** The agent may read the list of results on a site where the user is signed in, as the owner chose on 2026-12-27. Four limits hold ([ARCHITECTURE §6.6](./ARCHITECTURE.md)):
  - Only when the user presses **Find jobs here**, **Read its jobs** on a page of the search below, or **Look again**, and only that page and what its own "Next page" or "Load more" shows after it. **Look again** opens and reads the pages the search was read from before, one after another, and never looks by itself. ApplyCalm presses those by itself, as the owner chose on 2026-12-27, and stops once the user uses the page.
  - Only after a card, shown once for each site, that says what is read, who gets it and that the site may limit the account.
  - At most 40 new jobs at a press, over all the pages it reads. ApplyCalm asks before it reads more.
  - Never a page of messages, of the user's network or of their account.
- **Pages with such jobs.** The user need not know a site. From what they look for, in their own words, the agent searches the web and gives at most six pages that list such jobs, of employers and boards alike, in any country and language. ApplyCalm's browser opens and reads none of them by itself. The AI's own search may open a site it chose, and that site can then see the words of the search ([ARCHITECTURE §3.3](./ARCHITECTURE.md)). The owner asked for this on 2026-12-27.
- The user presses the button that opens a board's form and the button that sends it.
- A government job portal is no job board here: the user fills it by hand (Journey C1).
- Otherwise the job gets a tailored CV and drafted answers, and the user applies by hand.

### 6.3 Honesty with sites

- No CAPTCHA solving, no stealth plugins, no fingerprint spoofing.
- The built-in browser gives Chrome's user agent, as T3 Code's does (owner, 2026-12-07).
- One agent on a website at a time, and five at work at most. No background crawling. A list of jobs is read only when the user presses for it (§6.2).
- For an employer the user follows, ApplyCalm asks for its public job list on Greenhouse, Lever or Ashby about once a day while the app runs, and reads no page ([ARCHITECTURE §6.4](./ARCHITECTURE.md)). When the user presses **Compare** and says whose, the AI compares the new jobs with their profile in a list on **Find jobs**, from what those public lists say ([ARCHITECTURE §6.6](./ARCHITECTURE.md)). The user starts each application.
- When a site shows an anti-bot challenge, the agent stops and hands over.

### 6.4 Personal data

- Personal data is typed only into a site the user has confirmed for that application.
- Sensitive fields always go to the user: government ID numbers, date of birth, bank details, passwords. They are never saved.
- The agent never guesses a demographic or equal opportunity answer. It uses a saved choice that fits the question and the form’s language. Otherwise it pauses and asks. On an optional question, **Leave blank** tells the agent to leave the field alone. The employer’s own “Prefer not to say” still counts as an answer.

### 6.5 Untrusted content

Job pages and search results can contain hidden instructions aimed at an AI agent. The harness therefore runs with its own shell, file and network tools switched off, and can reach only ApplyCalm's tools (see [ARCHITECTURE §3.3](./ARCHITECTURE.md)). This is the default. A user can switch it off for a harness in Settings, after a plain warning about what a job page could then reach.

### 6.6 AI credentials

ApplyCalm installs only official, unmodified harnesses. The user signs in through the vendor’s own flow. For Codex, Settings also accepts an OpenAI API key. Both the ChatGPT token and the key must stay under the person’s control on their computer. ApplyCalm gives them only to Codex ([ARCHITECTURE §3.4](./ARCHITECTURE.md)). Harnesses are named in plain text, without vendor logos.

---

## 7. Non-goals

- **Not a mass-apply tool.** No queue that applies unattended.
- **Not an auto-applier for job boards.** The agent fills a board's form for one application at a time, only after the user's yes, and the user presses the button that sends it (Journey C1).
- **Not a cloud service.** No ApplyCalm account, no telemetry of personal data, no paywall on the core app.
- **Not an AI provider.** ApplyCalm bundles no model, sells no usage and makes no direct calls to a model API.
- **Not a CAPTCHA bypass.**
- **Not a recruiter product.**

---

## 8. Success measures

- **No unapproved submissions.** A release test suite of recorded forms, including multi-step forms, non-English forms and unusual button labels, must show zero agent submissions. A release that fails this does not ship.
- **Real use.** The author applies to 10 real jobs through ApplyCalm before the developer release.
- **Time saved.** Measured on those real applications, as active minutes per application with and without ApplyCalm. ApplyCalm counts its own part on the user's computer and shows it on the application's record. No target is set until there is a baseline.
- **Unaided setup.** For the release for everyone: five non-technical people install ApplyCalm, connect an AI and prepare one application without help.
- **Playbook contributions.** An outside contributor can fix a form quirk with a Markdown-only change.
- **Both languages complete.** Every release has every screen translated and checked in Arabic and English, in both directions. A missing Arabic string fails the build.
