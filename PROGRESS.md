# Progress

## Now

Phase 1 has started (owner, 2026-12-01). Three Phase 0 items wait for the owner (Next 1); the others are answered in the [roadmap](./docs/ROADMAP.md) and `spikes/`. The owner's choices are in the specs, `approved-dependencies.txt` and DESIGN.md; the measured pass fails on a picture unlike those in `docs/design/approved/`. Claude Code here lacks `pstack:unslop`; an agent in it follows `.agents/skills/pstack-unslop/SKILL.md`.

What `main` holds is in `docs/log/`.

Claude's choices and the owner's answers since 2026-12-02 are in [owner-answers](./docs/log/owner-answers.md); a later choice goes under Questions. [owner-read](./docs/log/owner-read.md) lists what the owner reads line by line (rule 28) and the pictures that wait.

Now, each in its own PR: the later commits of `person-fields` (5 of 5) and `ask-sensitive`, on `person-words`; those of `person-values` with `act-found-fields`, `drawn-check` and `label-control` (reusing Next 178 to 182); and those of `site-origin`. The 96 Phase 1 rows owed of the T3 Code scan ([docs/t3](./docs/t3/README.md); Questions 63, 64), then the security findings, come before Next 121, promises first (130).

## Next

1. Finish the other Phase 0 items that have no written answer yet, because the Phase 0 exit test needs one for each ([roadmap](./docs/ROADMAP.md)). Each of these needs the owner: a single sign-on on an employer site, the request that submits a real Greenhouse application, and Codex's cheapest model filling a real form.
2. When Phase 1 packages the desktop app, give it the bundle ID `com.applycalm.desktop` and apply the findings in [spikes/electron-package](./spikes/electron-package/README.md).
3. Phase 1 step 1 starts with the design ([DESIGN.md](./docs/DESIGN.md)), then the checks marked "with the first app code" in [CHECKS.md](./docs/CHECKS.md). The design also chooses the logo's colours, with the app's light and dark palette, as the owner chose on 2026-11-30.
4. Add the OpenSSF Scorecard workflow once the repository has a release to score.
5. In the audit step in `.github/workflows/security.yml`, remove `--ignore=GHSA-g3hv-75wg-m249` once `electron-builder` depends on `minimatch` 11.0.1 or later, `--ignore=GHSA-c859-jr93-m5j4` once it depends on 11.0.8 or later, and `--ignore=GHSA-c6wh-w8c3-cv3g` once it depends on `glob` 15.0.0 or later.
6. Done.
7. Before Phase 2 adds Claude Code, settle a clash in the specs: [ARCHITECTURE §3.4](./docs/ARCHITECTURE.md) says ApplyCalm's server must carry no secret on Claude Code's command line, and §3.6 now gives the server a token.
8. When Phase 2 builds the Codex sign-in, start from T3 Code's managed Codex (`apps/server/src/provider/CodexChatGptAuth.ts` and `Drivers/CodexHomeLayout.ts` in T3 Code), and settle the open decision "Sign in with ChatGPT details" in the [roadmap](./docs/ROADMAP.md) with the owner: whether ApplyCalm qualifies, where the token is kept, which Codex home gets it, and the button's branding.
9. Before the browser or the guard ships, look again at two settings of a person's build: it accepts `--remote-debugging-port`, as the owner chose on 2026-12-01, so a local program could drive its pages, and the `enableCookieEncryption` fuse is off, so the browser's sign-ins would be stored as plain text.
10. Before the first message with a plural, teach the message check plural keys: each language's own categories from `Intl.PluralRules`, such as `jobs_one` and `jobs_other` in English and six forms in Arabic. Today the check refuses them.
11. Done.
12. When the browser is built, keep only the open application's tabs alive, and add a check that fails when the app's idle memory footprint grows past a budget. Ask the owner for the number ([ARCHITECTURE §1](./docs/ARCHITECTURE.md)).
13. Done.
14. Done.
15. Remove the `tar` override from `package.json` once `app-builder-lib` and `node-gyp` accept `tar` 8, in a commit of its own, so it does not hold them back.
16. Handle `will-prevent-unload` in the browser tab with a Leave or Stay prompt, drawn first. Today a form whose `beforeunload` cancels keeps the tab on its page.
17. Show a failed save of the language or appearance in the frame, not only on Settings. CodeRabbit found it on pull request 30.
18. Keep a workspace folder the app cannot make within My profile: today `openProfileStore` makes it at start, and its failure stops the whole app. CodeRabbit found it on pull request 37.
19. Done.
20. Approve the lower half of the import review, which runs past the window: the measured pass keeps a picture of the first screen only, so the new-job mark, the "Only in" source and the new skills have no approved picture.
21. Make Next 49's path happen on cue in a test. A new turn stops the one at work, so the person's start must land after the first turn ended and before its fit turn is queued, which the fake's cue cannot time.
22. Draw what Try again does when Codex stopped the tailoring turn after its call, as Next 47 asks for the fit card: today it starts nothing (`tailor.e2e.ts`).
23. Add layer 3's network hold to the browser tools, in child tabs too, once a playbook records a submitting request. The hold changes the guard, so it is its own task (rule 28). With it, a Submit the hold sees moves the application to Applied (PRD, Journey B step 9).
24. Done.
25. Draw Approve CV while the PDF is saved, and ask the owner: both buttons are off then, and no picture shows it. Two Approve CV calls at once could leave the loser's `resume.json` (review of pull request 95).
26. Read career-ops (MIT, `career-ops-hq/career-ops`): its CV template, its PDF script and its 1-to-5 scoring of a job. Write what fits ApplyCalm into the specs, crediting it, and copy code only with its MIT notice, as the owner chose on 2026-12-02.
27. Done.
28. Ask the owner whether the logical-layout check may let Word's page margins through in the DOCX writer: `w:pgMar` has only `w:left` and `w:right`, which the check refuses, so the DOCX uses Word's default margins and not the PDF's. Changing the check needs the owner's yes (rule 20).
29. Find a check for a conflict a rebase settles wrongly, as rule 22 asks: it happened twice on 2026-12-02, once keeping both sides of PROGRESS.md (item 24) and once dropping dev mode's lines from `main.ts`.
30. Record a probe on a person's own setup apart from the locked turn.
31. Draw, and ask the owner about, what Claude built on 2026-12-02 with no approved picture: the import review's Save on an entry whose name was cleared, which opens it with the name's error, and the row with no name after Done; the CVs page's read failure and its sheet's failure line; My profile's line when a removal fails; the live Applications page's read failure, and its row "New application" for a job not read yet.
32. Keep references to a Next item right when the formatter renumbers this list. Removing item 21 on 2026-12-02 left three references stale with every check green.
33. Done.
34. Done.
35. Done.
36. Done.
37. Done.
38. Done.
39. Done.
40. Let the person confirm the host of a form framed from another host, such as a Greenhouse form inside an employer's page. The site card confirms the route's host only, as the owner chose on 2026-12-02, so the guard hands such a form to the person when the agent tries to type.
41. Done.
42. Done.
43. Done.
44. Test the path of `job-run.ts` no test runs: a turn whose start fails, which ends its run. A failing step needs a stand-in for the tab or the disk, which rule 19 does not allow.
45. Show a failed call of the live Workspace, such as reading the run or sending an answer, drawn first: today it reaches no one.
46. Done.
47. Draw what Try again does while a fit card waits after its turn ended early: today it starts nothing.
48. Done.
49. Draw what an application shows when ApplyCalm's own fit turn did not start, because the person started another application's turn as its first turn ended: today it offers nothing to start it (CodeRabbit, pull request 74). No test makes it happen (Next 21).
50. Done.
51. Draw what a form ready to submit shows when its agent attached no CV, and ask the owner: the ready card says "CV attached", so today the feed shows only the agent's words (Questions 14).
52. Done.
53. Make `navigateTab` answer `download` for a file opened from a loaded page, not `failed: ERR_FAILED`. Electron stops loading 1 to 8 ms before `will-download`, and nothing before the stop tells a file from a 204, so Claude left it (Questions 22). Its test waits on it.
54. Find why `fit-card`'s "a yes while the first turn still works" once saw no site event in 30 s.
55. Have the posting watch read a playbook's `posting_closed` once one records it from a real closed posting. Until then a site that answers a closed posting with a page or a redirect counts as open (Questions 24).
56. Done.
57. Done.
58. Move `effect`, `@effect/sql-sqlite-node` and `@effect/platform-node` to 4.2.0 on or after 2026-12-05, when the three-day rule of `bunfig.toml` lets it in, as the owner chose on 2026-12-02.
59. Find why one measured pass on 2026-12-03 saw every picture differ over its whole frame, its comparison test too, when the next two runs found only the pictures that wait for the owner. On 2026-12-07, with a second display attached, the comparison's test reported 49453 pixels on `main` and a branch alike; every picture differed on the branch, and on `main` both passes ran out of time.
60. Let the frame watch hear a frame's load that ends uncommitted while the frame stays, such as a 204 answer or a download. Electron tells of none, so on a page that never ends loading it holds a read to its limit.
61. Done.
62. Let an act change nothing when its turn ends during Playwright's own wait, up to `ACT_MS` (112).
63. Done.
64. Check the guard's lesser findings from councils on 113, 114 and 119 (§4.4).
65. Draw the feed when the guard gives the tab and the agent never calls `ac_handoff`, where only the browser bar says so.
66. Done.
67. Done.
68. Done.
69. Mend, drawn first, what the measured pass's own measures found at the e2e waits on 2026-12-04: the feed's address cut at its beginning, a host and port read as a number in the machine's form, and axe on the CV import's switch and My profile's list.
70. Give the tests of folder modes a Windows form before CI runs on Windows: they assert Unix modes, which Windows does not keep (council on 123).
71. Done.
72. If the owner wants checks across Codex versions (council on 149): verify the `sandbox` and `approvalPolicy` that `thread/start` returns, or make `lockedCatalog` an allow-list.
73. Run Claude Code, OpenCode and Pi, each with its client, lockdown and sign-in check in its own pull request (rule 28), from T3 Code's driver. Antigravity, Grok Build and Kiro run nothing until their vendor can switch built-in tools off (ARCHITECTURE §3.2).
74. Show the Codex account's email and plan in Settings, read live from `account/read` and kept out of diagnostics, as T3 Code does.
75. For Windows builds (council on 150): a `.cmd` through `cmd.exe /d /s /c`, PowerShell by full path, Codex's own install folder, a saved Codex path as `.exe` only, and the Install test off `%LOCALAPPDATA%`.
76. Find why `probeCodexOverview`'s test (`codex-settings.test.ts`) twice passed 20 s under `bun run check` on 2026-12-06, though it takes 300 ms alone.
77. Say on an account's page when Settings' model, reasoning or speed is not in that account's catalog, as its runs drop it (council on `t3-provider-parity`).
78. Keep in `agentUsed` the effort and speed Codex says a turn used, not what the pick asked, so a config's Fast and a picked Standard differ (council and CodeRabbit on 151).
79. Done.
80. Map a Codex reply to `client.request` or an event `runTurn` cannot read to a reason, as #152 does for the catalog (council on 152).
81. Show the agent's words when a CV import ends with no proposal, as 2 of 21 did on 2026-12-07 (151).
82. Done.
83. Fix the eight findings #153's council made outside it (Dismissed in its text). The tool's words among them are rule 28.
84. Done.
85. Done.
86. Done.
87. Let Settings' `codex --version` (`readVersionLine`) stop with its probe; it has only Node's timer (157).
88. Done.
89. Done.
90. Remove the CV import's run folder when its tools fail to start or stop; a test needs a stand-in (rule 19).
91. Done.
92. Done.
93. Done.
94. Let a quit wait for what follows a turn (`job-next.ts`) and for work the window starts as it waits (quit-stop's council).
95. Write the made-up programs that tests now write as shell scripts in TypeScript, as `closes-input.ts` (168).
96. Done.
97. Done.
98. Done.
99. Done.
100. Done.
101. Done.
102. Done.
103. Close what the council of `bar-takes-tab` found where the tab changes hands, each older than the browser bar, in files the owner reads (rule 28). A take between a fill turn's first drive and its start leaves the turn at work with every tool refused; a move before the drive is taken back by the agent. A read or load of the agent's under way as the person moves the tab follows their page: the read adds its link hosts to the named hosts and can answer the agent before the tools close, and the load holds their first press and stops their page at its limit. An act let in before the take still runs after it.
104. Look at the box of a failed start in Arabic on each system, which no test shows since a box takes the focus. If a folder's line reads from the wrong end, mark each path as left to right (council of `data-folder-says-why`).
105. Start the message box's empty hint at the start edge in Arabic. The field reads its direction from what is typed, so while it is empty the Arabic hint sits at the left, the far edge (seen in the pictures of `message-box-note`; older than it).
106. Measure text under a see-through layer. axe answers `bgOverlap` for text with any part above it in its stack, even one that hides nothing, and the measured pass leaves every `bgOverlap` out (probed 2026-12-07). The council of `message-box-note` named three layouts the app lacks where the pass weighs a shown empty field itself: a field cut by a scrolling parent under a menu, a field taking no clicks above a menu, and a see-through menu. The pass sees no mask, nor a painted part behind a field that is not its ancestor.
107. On the review page, show a picture whose size is not its approved one's. The page lays both at one width, so `What changed` can be black while the line above it names the two sizes (council of `review-page`).
108. When a tested playbook reaches an act's context, judge a click in a frame by the frame's own site. `decideClick` judges a button in another site's frame by the page's playbook, which is harmless while every playbook is a draft (council of `no-site-block`).
109. Decide whether typing waits for the fill step. An act reads the confirmed sites each time, so a turn still at work when the person confirms the site can type there before the CV is chosen (council of `no-site-block`; older than it).
110. Add `skills_json` to `cvs` with the screen that lets a person order a CV's skills (owner, 2026-12-08).
111. Done.
112. Done.
113. Done.
114. Read a tailoring's CV and its entries in one transaction. `tailoringOf` reads them in separate queries, so an entry kept out between the two could send its lines to the agent once (council of `cv-kept-out`).
115. Done.
116. Say what an import does with a line that holds a line break. It saves the line as one, and the entry's form splits it in two on the next save of any line, which drops the waiting changes below it (council of `tailor-bound`).
117. Find why whole e2e runs end tests with "The app was still running 10 s after SIGTERM", in the files that end first, where every file that failed passes alone: 0 to 45 tests a run on 2026-12-08 and 09 at loads of 57 to 90, and a sample showed one such app's main thread idle.
118. Isolate the name in the edit links' accessible names, which join it bare (`Profile.tsx`, `Sections.tsx`), and keep a name that itself holds Unicode's isolate or override marks from closing the isolate early (`isolated` in `format.ts`) (council of `dialog-names`; both older than it).
119. Hold a provider's address in the confirmation ApplyCalm asks for, on every locked thread. Today the check reads `model_provider` and `openai_base_url` alone: a `[model_providers.<name>]` whose `base_url` changes keeps its name and so its confirmation, and `chatgpt_base_url` and a changed `[model_providers.openai]` are not read at all. Read Codex's source for each first. A lockdown change, and its own task (rule 28; council of `search-turn`).
120. Read Codex's source for the settings of a person's `config.toml` that the lockdown neither sets nor plants a canary for, and set or plant each one that can carry the person's text or reach another service: `personality`, `project_doc_fallback_filenames` in the Codex home, `features.remote_control`, `experimental_thread_store_endpoint`, `responses_api_metadata`, `features.network_proxy` and `otel.headers_helper`. Have the record scripts read each request's headers, not only its body (rule 28; council of `search-turn`).
121. Change the words of `ac_browser_navigate`, which call the job link "the job link the person gave", to "the application's job link", now that a search can have found it, as the owner chose on 2026-12-08. A change to a tool definition, so its own task (rule 28).
122. Fold a run's line when its run ends, as the owner chose on 2026-12-08. A line the page drew while its run was live stays open today, and the same run is folded when the page draws it later. Test first, and `job-words.e2e.ts` then clicks the search's line without reading whether it is open.
123. Count a Stop pressed while a turn's end is being kept. The turn's work is done by then, so its run ends well and the next turn still runs, though Stop showed. Older than `job-from-words`, whose search turn keeps its link then. A test needs a way to hold a turn's end.
124. Show a note with Try again on an application a quit cut off, as the owner chose on 2026-12-08 (Question 56). After a quit between a search that kept its link and the turn that reads the posting, the application shows the words and the search's line, with no note or Try again, and only a message starts the reading turn (council of `job-from-words`).
125. Tell a message as new when it was kept between the moment a turn read the messages and the moment its run started. The turn after counts it as read, though no turn was told it as new. Older than `job-from-words` (its council).
126. Ask the owner whether My profile folds a row with many lines. An entry an import wrote holds up to 30, and its row then runs past the window (picture `profile-entry/en-profile.png` of Next 88).
127. Keep a long line out of the printed CV's way. Its schema (`shared/cv-sheet.ts`) refuses a line over 2,000 characters and a job that prints over 1,000 lines, and the CVs page then reads no CV at all. The entry's form took such a line before Next 88, and the job's form since 159. Bound a line in both forms and in their IPC schema, or let the list show the CVs it can read (council of Next 88).
128. Ask the owner how a skills field keeps a skill with a comma once another skill is edited. Left as shown the skills stay whole. When one is edited, added or removed, the field is split on commas again, in the entry's form and the job's (council of Next 88).
129. Draw the CV import's review as My profile draws an entry. Its lines run together in one paragraph, a skill with a comma shows as two chips, and an edit of the name or the text alone saves it as two (`FoundRow.tsx`, `cv-import/live.ts`; council of Next 88, older than it).
130. Fix what the security scan of 2026-12-08 found, before Next 121 and in the order the owner chose (Questions 59). The list is kept in private, outside this repository. Each fix to the guard, a tool definition, the lockdown, an Electron security setting or a check is a task of its own that the owner reads.
131. Break a word that is longer than its row on My profile, such as a long address, which today runs past the row's edge (council of Next 88, older than it).
132. Done.
133. Done.
134. Done.
135. Done.
136. Done.
137. Done.
138. Build the rows of [docs/t3](./docs/t3/README.md) that carry Phase 1 and are owed, 96 of them (its README, "Phase 1, sorted"), in the order the owner chooses, with find's four entries in a thread menu and the command palette.
139. Ask the owner for a phase for the 598 rows of docs/t3 marked `Build` that are not built, and a yes or no for the 211 marked `Ask`, an area at a time as its turn comes.
140. Done.
141. In the mirror measure (`measure.ts`, a judge path), pair the parts of one name by their order, so that a name's second part meets its second in Arabic, and read a part's edges in the page's direction, not its own (council of `mirror-edge`).
142. While the agent reads, Playwright tells each page no reduced motion, forced colours or contrast preference, over the person's settings. Send those empty too, or connect with Playwright's `noDefaults`, which also ends the focus emulation the agent's typing may need (council of `relay-scheme`).
143. End a hung tab host's run at one limit in `tab-host-run.ts`: each test of its file waits out its own, twelve times 120 s for `tab-look` (council on `tab-look`).
144. The first tab's page can close itself, and the browser stays empty until a restart. An address typed as the tab on show closes opens in the first tab, not taken by the person (`tab.ts`; council on `tab-default-look`).
145. The sidebar shown over the panes is no dialog, so find opens behind it (council on `t3-find`).
146. The same as 163.
147. Read an attached PDF or Word file as its text (Questions 68).
148. Ask the owner whether the agent may put an attached file into a form's upload field (rule 28).
149. Say before a turn that the model picked takes no picture: Codex's catalog lists each model's input kinds.
150. Ask the owner whether a picture loses what its camera wrote in it, such as the place, before the provider gets it.
151. Ask the owner what taking a site's yes back in Settings does to an application past its fit. Today no turn stops and none asks for the site again, so the fill ends at `site_not_confirmed` and no picture is kept or sent (council on `t3-attach-deliver`).
152. Open a picture large on a press and fold a long row into "+3", as T3 Code does.
153. Ask the owner whether a picture may go with no words, as in T3 Code.
154. Ask the owner whether the design review may let pictures stand inside the box, as T3 Code's do.
155. Ask the owner for `heic-to`, T3 Code's package for a HEIC photo, and make a large photo smaller.
156. Log the page's failed promises: they reach its console alone (council on 134).
157. Ask the owner whether a run keeps what a tool gave back, for an open step to show as T3 Code's does: a new place for what the agent read (rule 28).
158. Start the time on a run's line at its column's start, as every other line's. A button centres it.
159. Measure a step again when its detail comes after it is drawn. `useCut` measures on draw or open, so a step for filled fields that gets its first field's name later is no button until its run is folded and opened. Found by reading (council on 135); no test shows it yet.
160. Read the trait pickers' words through `wordOf`, as the feed's line does: an id of Codex's such as `constructor` reads what every object answers to (`TraitPickers.tsx`, from before 135).
161. Say "You stopped" once: a stopped run's line and the note after it both say it.
162. Find whether a press that opens a run's fold in a feed on its end takes the pressed line out of view, as a long message's button did before the follower's `keep` (135).
163. Find why a tab set to Dark was told light and then dark in three runs of `job-run.e2e.ts` on 2026-12-09, alone and among other files, and not in six more, where `docs/t3/README.md` says no page hears the reader's scheme. The relay is the owner's to read (ARCHITECTURE §4.5).
164. Find why `probeCodexOverview reports missing…` (`codex-settings.test.ts`, 20 s) ran out in the commit hook four times at loads of 7 to 65, and once at 4 with `codexHarness launches the probe…` (`harness.test.ts`, 10 s). Both stand-ins start through `#!/usr/bin/env bun`. Each passed alone in under 3 s and in the checks around it.
165. Keep a short account's name whole on the feed's line for a change of agent: at 360 px in Arabic "Work" reads "Wo…", which saves no room (135).
166. Keep Providers whole when a saved Codex path or model changes: rebuilt, it loses another provider's install and a sign-in begun outside Settings. After a reset that failed to save, emptying Codex's settings moves the focus to its heading.
167. Hold Codex's Sign in while another account signs in, as Change account is, and start a sign-in only once the one it ended has stopped. Refuse an added account's folder that is the person's own Codex home. Show install words on an added account's page.
168. End a Windows install's every program on Cancel: `child.kill()` ends PowerShell alone.
169. Done (Question 68).
170. Fade the Working on list's edge as T3 Code's `scrollFade` does, as its scrollbar is hidden (138).
171. Say so when the message box cannot read a dropped picture, as one moved after its drop: today it shows no word, and the pictures after it in that drop are not added (council of `t3-sidebar-drop`, older than 138).
172. Done.
173. Done.
174. Done.
175. Done.
176. Done.
177. Find why `held.e2e.ts` hung 120 s on its first test once on 2026-12-10 and then passed (`person-fields`).
178. Done.
179. Keep the guard's readings of a group between calls, to read a long question faster (rule 28; `ask-sensitive`).
180. Done.
181. Route a fill's first turn to a form framed from another site, not the outer page, and let an about:blank or srcdoc frame of a confirmed page take typing (rule 28; `site-origin`).
182. Mark in a read each frame on a site not confirmed, and refuse in `ac_ask_user` a question for a field there (rule 28; `site-origin`).
183. Keep the person's tab when they answer a card after a handover (`site-origin`).
184. End a move to a part of the same page, such as `#benefits`, when the tab gets there, not at its time limit.
185. Catch the last step a read's time limit leaves running, and give no tree from a read whose page's document changed meanwhile (`public-only`).
186. Have a fill turn whose read gives nothing twice tell the person and end, rather than open the job link and leave the form it filled (rule 28).
187. Let a posting's answer that comes after the person archived its application change nothing (`posting-public`).
188. Close a tab by its page, not by its place in the list, so a tab dropped between the person's press and the close leaves its neighbour open (`page-titles`).
189. Bound the tabs' state a page can make the app send: cut each address and title to what the app's page shows, and merge the states of in-page moves and of titles over a short time (`page-titles`).
190. Let Find pass over a match in the part of a site card's address that its box hides, as CodeRabbit found on PR 195 (`fill-stays-on-site`).
191. Let `checks/main.ts` and `checks/run-commit.ts` set the exit code as the runner does, the leaf test scripts print a start error, and the runner keep a task's error output off its other output's last line (the runner's councils).
192. Count a download's copy still to come against the disk's room, read `owed` with the disk, keep a Cancel pressed while a named Codex folder is checked, keep a staged download over a quit, and tell its outcome to its own run (CodeRabbit on PR 195).
193. Check that the packed app loads the question reader's worker from `app.asar`, which a probe showed once by hand (the worker's council).
194. Show Try again on a run an error of the app's own ended, as a question read the worker could not finish does (the worker's second council).
195. Bind a site card's Yes or No to the ask it showed (rule 28; CodeRabbit on PR 195).
196. Let Hand back go on from a later step of the confirmed form at another address (CodeRabbit on PR 195).
197. 125, raised again by the worker's third council.
198. End only the stopped read in the question reader's queue: today the worker ends, and every other read starts again on a new one (rule 28; PR 196).
199. Hold the question reader in the tests of a changed answer by a wait in the worker, not by a read's time: shipped code (rule 28), as rule 19 gives the reader no stand-in (PR 196).
200. Done.
201. Give the act the refs the read keeps as the person's, cleared when the document goes, and read a field's name again before a write, so a password the person shows as text or a label renamed after the read takes no typing (rule 28; CodeRabbit on PR 196).
202. Fail the act, not the call, when a frame goes away while `controlOf` reads it (rule 28; CodeRabbit on PR 196).
203. Test the guard's judge of IANA's registries apart from this computer's interfaces, so the public-address tests pass on a computer with an interface on a public network (rule 28; CodeRabbit on PR 197).
204. Find why a page under a Dark look once heard light before dark, in a full e2e run at a load near 70 (`job-run`, Electron 45.6.1).
205. Check that the versions in `docs/decisions/0001-stack.md` match `bun.lock` (CodeRabbit on PR 176).
206. Give Settings T3 Code's search, restore of the defaults and reset of one row, and draw dialogs over a faded, blurred app (Question 81).
207. Place the browser's view again when the page reloads (PR 202).
208. Keep a running sign-in or install shown when Settings opens again (PR 202).
209. Let mod+B and mod+N work while the tab's page has the focus.
210. 105, for the search field's placeholder too.
211. Keep Settings inert behind a Dialog nested in it; try لا on a closed picker on a real Arabic keyboard; find why Escape in a list's first frame left the page inert, frames held (PR 206).
212. Send Review the form's press once: a held Enter repeats it into the form (rule 28; PR 209).
213. Let a turn revise a kept pack or draft; say that a message to a ready form waits on Hand back; keep no pack or draft with no file (PR 211).
214. Let the design review see what a scroller clips, and keep `setPageSize` past a screenshot; wrap long words in agent messages (PRs 222, 223).

## Questions

Each waits for the owner. An answered one is in [owner-answers](./docs/log/owner-answers.md) unless its line names another place.

3. Register `applycalm.app` and `applycalm.dev` when the site exists. The owner reserves `applycalm` on npm now (2026-11-30).
4. How does a person with no AI account start? OpenCode's free models were the only free route ([roadmap](./docs/ROADMAP.md), open decisions). The answer is needed before Phase 3.

Questions 1, 2 and 5 to 67 are answered.

68. On 2026-12-08 the owner said to go on without them, deciding by the recommendation, T3 Code and what works with the app. Claude's choices since are in [owner-answers](./docs/log/owner-answers.md) for the owner to keep or change.
69. May the design review count a filled rule 1 px tall as ink (`design-facts.ts`, a judge path)? It skips every part under 2 px, so the divider for a change of agent stands 16 px in from each side, where T3 Code's rules run to the timeline's edges (Question 68). With the owner's yes, the review learns the 1 px rule in a commit of its own, and the divider gets T3 Code's rules back.
70. May the agent picker's button show the provider's logo, as T3 Code's? A vendor's mark is outside the one icon set (rule 25), so it shows none.
71. May a person sign Codex in with an API key from Settings, as T3 Code's "Sign-in method"? ApplyCalm would then keep a second credential.

72. Should **Run this AI with my own setup** leave a run's first turn locked, as it leaves a search turn? See `fit-after-site` in owner-answers.

73. While the agent fills, should a refused link off the confirmed hosts, such as a footer's privacy policy, let the fill go on? Today the agent hands the tab over, as the owner chose for Question 60.

74. Should the guard refuse a field with an odd character inside or between Latin words? See `person-fields` in owner-answers.

Questions 75 and 76 are asked on `ask-sensitive` and `site-origin`.

77. Should a page off the public web stop the agent by the tools rather than by words, and should a dead job link's host stop it at all? See `public-only`'s seventh council in owner-answers.
78. In which language does the agent write when the person wrote nothing, as in a first turn from a job link alone?

## Log

- 2026-12-15 `fit-after-site` replayed: a turn takes the tab or helpers, never both, each way tested (Question 72).
