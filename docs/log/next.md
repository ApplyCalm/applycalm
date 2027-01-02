# Next

The open items of [PROGRESS.md](../../PROGRESS.md), by the numbers its text, the code and the pull requests use. The list is frozen ([AGENTS.md](../../AGENTS.md)). Take an item when a roadmap phase needs it or when it risks an unwanted submission, data loss or a privacy leak. Mark a finished one "Done." and keep its number.

1. [Phase 0](../ROADMAP.md) needs the owner’s written answers on employer SSO, the real Greenhouse submit request and Codex's cheapest model filling a real form.
2. Done.
3. Done.
4. Add the OpenSSF Scorecard workflow once the repository has a release to score.
5. Remove audit exceptions as electron-builder upgrades (Q103). GHSA-g3hv-75wg-m249 needs minimatch 11.0.1, GHSA-c859-jr93-m5j4 minimatch 11.0.8, GHSA-c6wh-w8c3-cv3g glob 15.0.0 and GHSA-rfgr-cjwv-66j6 semver 7.8.6. Retire GHSA-rwwr-mcmf-whxp when plist changes.
6. Done.
7. Done.
8. For Phase 2 Codex sign-in, use T3 Code’s `CodexChatGptAuth.ts` and `Drivers/CodexHomeLayout.ts`. Settle eligibility, token storage, Codex home and button branding with the owner ([roadmap](../ROADMAP.md)).
9. A person's build accepts `--remote-debugging-port`, as the owner chose on 2026-12-01, so a local program could drive its pages. Look at it again before the guard ships.
10. Done.
11. Done.
12. When the browser is built, keep only the open application's tabs alive, and add a check that fails when the app's idle memory footprint grows past a budget. Ask the owner for the number ([ARCHITECTURE §1](../ARCHITECTURE.md)).
13. Done.
14. Done.
15. Remove the `tar` override from `package.json` once `app-builder-lib` and `node-gyp` accept `tar` 8, in a commit of its own, so it does not hold them back.
16. Handle `will-prevent-unload` in the browser tab with a Leave or Stay prompt, drawn first. Today a form whose `beforeunload` cancels keeps the tab on its page.
17. Show a failed save of the language or appearance in the frame, not only on Settings.
18. Keep a workspace folder the app cannot make within My profile: today `openProfileStore` makes it at start, and its failure stops the whole app.
19. Done.
20. Approve the lower half of the import review, which runs past the window: the measured pass keeps a picture of the first screen only, so the new-job mark, the "Only in" source and the new skills have no approved picture.
21. Make Next 49's path happen on cue in a test. A new turn stops the one at work, so the person's start must land after the first turn ended and before its fit turn is queued, which the fake's cue cannot time.
22. Draw what Try again does when Codex stopped the tailoring turn after its call, as Next 47 asks for the fit card: today it starts nothing (`tailor.e2e.ts`).
23. Done.
24. Done.
25. Draw Approve CV while the PDF is saved, and ask the owner: both buttons are off then, and no picture shows it. Two Approve CV calls at once could leave the loser's `resume.json` (review of PR 95).
26. Read career-ops (MIT, `career-ops-hq/career-ops`): its CV template, its PDF script and its 1-to-5 scoring of a job. Write what fits ApplyCalm into the specs, crediting it, and copy code only with its MIT notice, as the owner chose on 2026-12-02.
27. Done.
28. Ask the owner whether the logical-layout check may pass Word's `w:pgMar`, which has only `w:left` and `w:right` (rule 20). Until then the DOCX has Word's default margins, not the PDF's.
29. Find a check for a conflict a rebase settles wrongly, as rule 22 asks: it happened twice on 2026-12-02.
30. Record a probe on a person's own setup apart from the locked turn.
31. Draw, and ask the owner about, what Claude built on 2026-12-02 with no approved picture: the import review's Save on an entry whose name was cleared, which opens it with the name's error, and the row with no name after Done; the CVs page's read failure and its sheet's failure line; My profile's line when a removal fails; the live Applications page's read failure, and its row "New application" for a job not read yet.
32. Keep references to a Next item right when the formatter renumbers this list.
33. Done.
34. Done.
35. Done.
36. Done.
37. Done.
38. Done.
39. Done.
40. Done.
41. Done.
42. Done.
43. Done.
44. Test the path of `job-run.ts` no test runs: a turn whose start fails, which ends its run. A failing step needs a stand-in for the tab or the disk, which rule 19 does not allow.
45. Show a failed call of the live Workspace, such as reading the run or sending an answer, drawn first: today it reaches no one.
46. Done.
47. Draw what Try again does while a fit card waits after its turn ended early: today it starts nothing.
48. Done.
49. Done. A fit turn that did not start ends with a button that goes on with the work (`CONTINUES` in `live-end.ts`). No test makes it happen (Next 21).
50. Done.
51. Draw what a form ready to submit shows when its agent attached no CV, and ask the owner: the ready card says "CV attached", so today the feed shows only the agent's words (Questions 14).
52. Done.
53. Make `navigateTab` answer `download` for a file opened from a loaded page, not `failed: ERR_FAILED`. Electron stops loading 1 to 8 ms before `will-download`, and nothing before the stop tells a file from a 204, so Claude left it (Questions 22). Its test waits on it.
54. Find why `fit-card`'s "a yes while the first turn still works" once saw no site event in 30 s.
55. Done.
56. Done.
57. Done.
58. Done with 4.2.1.
59. Find why one measured pass on 2026-12-03 saw every picture differ over its whole frame, its comparison test too, when the next two runs found only the pictures that wait for the owner. On 2026-12-07, with a second display attached, the comparison's test reported 49453 pixels on `main` and a branch alike; every picture differed on the branch, and on `main` both passes ran out of time.
60. Let the frame watch hear a frame's load that ends uncommitted while the frame stays, such as a 204 answer or a download. Electron tells of none, so on a page that never ends loading it holds a read to its limit.
61. Done.
62. Done.
63. Done.
64. Check the guard's lesser findings from councils on 113, 114 and 119 (§4.4).
65. Draw the feed when the guard gives the tab and the agent never calls `ac_handoff`, where only the browser bar says so.
66. Done.
67. Done.
68. Done.
69. Mend, drawn first, what the measured pass's own measures found at the e2e waits on 2026-12-04: the feed's address cut at its beginning, a host and port read as a number in the machine's form, and axe on the CV import's switch and My profile's list.
70. Give the seven tests that assert Unix folder modes a Windows form before CI runs on Windows, which does not keep them: six in `codex-accounts.test.ts` and one in `codex-provider.test.ts`.
71. Done.
72. If the owner wants checks across Codex versions: verify the `sandbox` and `approvalPolicy` that `thread/start` returns, or make `lockedCatalog` an allow-list.
73. Done.
74. Done.
75. On Windows, a Codex that npm installed as a script does not start. Start it through Node, as `piInstallation` does for Pi.
76. Done with 164.
77. Say on an account's page when Settings' model, reasoning or speed is not in that account's catalog, as its runs drop it.
78. Keep in `agentUsed` the effort and speed Codex says a turn used, not what the pick asked, so a config's Fast and a picked Standard differ (council and CodeRabbit on 151).
79. Done.
80. Map a Codex reply to `client.request` or an event `runTurn` cannot read to a reason, as #152 does for the catalog.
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
94. Done.
95. Write the made-up programs that tests now write as shell scripts in TypeScript, as `closes-input.ts` (168).
96. Done.
97. Done.
98. Done.
99. Done.
100. Done.
101. Done.
102. Done.
103. Done.
104. Look at the box of a failed start in Arabic on each system, which no test shows since a box takes the focus. If a folder's line reads from the wrong end, mark each path as left to right.
105. Start the message box's empty hint at the start edge in Arabic. The field reads its direction from what is typed, so while it is empty the Arabic hint sits at the left, the far edge (seen in the pictures of `message-box-note`; older than it).
106. Measure text under a see-through layer. axe answers `bgOverlap` for text with any part above it in its stack, even one that hides nothing, and the measured pass leaves every `bgOverlap` out (probed 2026-12-07). The council of `message-box-note` named three layouts the app lacks where the pass weighs a shown empty field itself: a field cut by a scrolling parent under a menu, a field taking no clicks above a menu, and a see-through menu. The pass sees no mask, nor a painted part behind a field that is not its ancestor.
107. On the review page, show a picture whose size is not its approved one's. The page lays both at one width, so `What changed` can be black while the line above it names the two sizes.
108. Done.
109. Decide whether typing waits for the fill step. An act reads the confirmed sites each time, so a turn still at work when the person confirms the site can type there before the CV is chosen.
110. Done.
111. Done.
112. Done.
113. Done.
114. Done on main 56455c16. See Next 261 for the write lock.
115. Done.
116. Done.
117. Done. A quit on a Mac ends at most twelve seconds after Electron's `quit`, also on a busy one. Chromium waited, with no limit, for small files of its own that macOS gives no time to write while other programs keep the processor busy ([electron#55647](https://github.com/electron/electron/issues/55647)). The app now saves the sites' cookies and page storage before it leaves (`sites-saved.ts`), and a watch then ends that wait (`quit-limit.ts`). An IndexedDB has the twelve seconds and no save of its own. After a save that failed or took longer than five seconds there is no limit. `quit-limit.e2e.ts` and `quit-slow-save.e2e.ts` bring both about on purpose. Take the watch out once Electron ends by itself there.
118. Isolate the name in the edit links' accessible names, which join it bare (`Profile.tsx`, `Sections.tsx`), and keep a name that itself holds Unicode's isolate or override marks from closing the isolate early (`isolated` in `format.ts`) (council of `dialog-names`; both older than it).
119. Done. The confirmation holds the provider's address and a changed ChatGPT address, on every thread.
120. Done. Each setting named here is off, emptied or shown harmless in Codex's source, and the record scripts read headers too.
121. Change the words of `ac_browser_navigate`, which call the job link "the job link the person gave", to "the application's job link", now that a search can have found it, as the owner chose on 2026-12-08. A change to a tool definition, so its own task (rule 28).
122. Fold a run's line when its run ends, as the owner chose on 2026-12-08. A line the page drew while its run was live stays open today, and the same run is folded when the page draws it later. Test first, and `job-words.e2e.ts` then clicks the search's line without reading whether it is open.
123. PR 313 fixed Stop and takeover during saves. Check Stop after a search, job or fit ends but before the page refreshes.
124. Restore Try again after a quit (Question 56). A search can keep its link but lose the next turn or the stop note if the app exits between writes or the second write fails (PR 313). Only a message restarts it.
125. Tell a message as new when it was kept between the moment a turn read the messages and the moment its run started. The turn after counts it as read, though no turn was told it as new. Older than `job-from-words` (its council).
126. Ask the owner whether My profile folds a row with many lines. An entry an import wrote holds up to 30, and its row then runs past the window (picture `profile-entry/en-profile.png` of Next 88).
127. Done.
128. Ask the owner how a skills field keeps a skill with a comma once another skill is edited. Left as shown the skills stay whole. When one is edited, added or removed, the field is split on commas again, in the entry's form and the job's (council of Next 88).
129. Draw the CV import's review as My profile draws an entry. Its lines run together in one paragraph, a skill with a comma shows as two chips, and an edit of the name or the text alone saves it as two (`FoundRow.tsx`, `cv-import/live.ts`; council of Next 88, older than it).
130. Fix what the security scan of 2026-12-08 found, before Next 121 and in the order the owner chose (Questions 59). The list is kept in private, outside this repository. Each fix to the guard, a tool definition, the lockdown, an Electron security setting or a check is a task of its own that the owner reads.
131. Break a word that is longer than its row on My profile, such as a long address, which today runs past the row's edge.
132. Done.
133. Done.
134. Done.
135. Done.
136. Done.
137. Done.
138. Done on main at 9142e4d4. See [Phase 1](../t3/README.md#phase-1-sorted).
139. Ask the owner for a phase for the 598 rows of docs/t3 marked `Build` that are not built, and a yes or no for the 211 marked `Ask`, an area at a time as its turn comes.
140. Done.
141. In the mirror measure (`measure.ts`, a judge path), pair the parts of one name by their order, so that a name's second part meets its second in Arabic, and read a part's edges in the page's direction, not its own.
142. While the agent reads, Playwright tells each page no reduced motion, forced colours or contrast preference, over the person's settings. Send those empty too, or connect with Playwright's `noDefaults`, which also ends the focus emulation the agent's typing may need.
143. End a hung tab host's run at one limit in `tab-host-run.ts`: each test of its file waits out its own, twelve times 120 s for `tab-look`.
144. The first tab's page can close itself, and the browser stays empty until a restart. An address typed as the tab on show closes opens in the first tab, not taken by the person (`tab.ts`; council on `tab-default-look`).
145. The sidebar shown over the panes is no dialog, so find opens behind it.
146. Done with 163.
147. Done.
148. Ask the owner whether the agent may put an attached file into a form's upload field (rule 28).
149. Done.
150. Done.
151. Ask the owner what taking a site's yes back in Settings does to an application past its fit. Today no turn stops and none asks for the site again, so the fill ends at `site_not_confirmed` and no picture is kept or sent.
152. Done.
153. Ask the owner whether a picture may go with no words, as in T3 Code.
154. Ask the owner whether the design review may let pictures stand inside the box, as T3 Code's do.
155. Done.
156. Log the page's failed promises: they reach its console alone.
157. Keep step details and job search links only. Open links in separate ApplyCalm tabs.
158. Start the time on a run's line at its column's start, as every other line's. A button centres it.
159. Done.
160. Done. The picker uses `wordOf` for reasoning and speed.
161. Done.
162. Done.
163. Done.
164. Investigate timeouts under load in Codex overview (20 s) and launch (10 s) on 2026-12-17. PRs 292 and 297 hit the OpenCode sign-in limit at 10 s. PR 297 now loads the session fixture only for ACP.
165. Done with 221.
166. Keep Providers whole when a saved Codex path or model changes. It loses a sign-in begun outside Settings. After a reset that failed to save, emptying Codex's settings moves the focus to its heading.
167. Hold Codex's Sign in while another account signs in, as Change account is, and start a sign-in only once the one it ended has stopped. Refuse an added account's folder that is the person's own Codex home. Show install results on added accounts and refresh their checks after installation.
168. Done.
169. Done (Question 68).
170. Done.
171. Done.
172. Done.
173. Done.
174. Done.
175. Done.
176. Done.
177. Find why `held.e2e.ts` hung 120 s on its first test on 2026-12-10 (`person-fields`). One cause of a hang there was found and fixed on 2026-12-25: a run asked a frame's page for its title while the frame moved to its next page. Nothing shows that it was the one of 2026-12-10, so take this up only if the hang is seen again.
178. Done.
179. Keep the guard's readings of a group between calls, to read a long question faster (rule 28; `ask-sensitive`).
180. Done.
181. Done.
182. Mark in a read each page and frame on a site not confirmed, and refuse in `ac_ask_user` a question for a field there, as its words then say (rule 28; `site-origin`).
183. Done.
184. End a move to a part of the same page, such as `#benefits`, when the tab gets there, not at its time limit.
185. Catch the last step a read's time limit leaves running, and give no tree from a read whose page's document changed meanwhile (`public-only`).
186. Have a fill turn whose read gives nothing twice tell the person and end, rather than open the job link and leave the form it filled (rule 28).
187. Let a posting's answer that comes after the person archived its application change nothing (`posting-public`).
188. Done.
189. Bound the tabs' state a page can make the app send: cut each address and title to what the app's page shows, and merge the states of in-page moves and of titles over a short time (`page-titles`).
190. Done.
191. Let `checks/main.ts` and `checks/run-commit.ts` set the exit code as the runner does, the leaf test scripts print a start error, and the runner keep a task's error output off its other output's last line (the runner's councils).
192. Count a download's copy still to come against the disk's room, read `owed` with the disk, keep a Cancel pressed while a named Codex folder is checked, and tell a download's outcome to its own run.
193. Check that the packed app loads the question reader's worker from `app.asar`, which a probe showed once by hand (the worker's council).
194. Show Try again on a run an error of the app's own ended, as a question read the worker could not finish does (the worker's second council).
195. Done.
196. Let Hand back go on from a later step of the confirmed form at another address.
197. 125, raised again by the worker's third council.
198. End only the stopped read in the question reader's queue: today the worker ends, and every other read starts again on a new one (rule 28; PR 196).
199. Hold the question reader in the tests of a changed answer by a wait in the worker, not by a read's time: shipped code (rule 28), as rule 19 gives the reader no stand-in (PR 196).
200. Done.
201. Give the act the refs the read keeps as the person's, cleared when the document goes, and read a field's name again before a write, so a password the person shows as text or a label renamed after the read takes no typing (rule 28).
202. Fail the act, not the call, when a frame goes away while `controlOf` reads it (rule 28).
203. Test the guard's judge of IANA's registries apart from this computer's interfaces, so the public-address tests pass on a computer with an interface on a public network (rule 28).
204. Done with 163.
205. Check that the versions in `docs/decisions/0001-stack.md` match `bun.lock`.
206. Give Settings T3 Code's search, restore of the defaults and reset of one row, and draw dialogs over a faded, blurred app (Question 81).
207. Place the browser's view again when the page reloads (PR 202).
208. Done. Settings keeps sign-in and install progress.
209. Done. Let mod+B and mod+N work while the tab's page has the focus.
210. 105, for the search field's placeholder too.
211. Keep Settings inert behind a nested dialog. Try لا on a closed picker on a real Arabic keyboard. Escape now releases the page before the next frame.
212. Done.
213. Let a turn revise a kept pack or draft; say that a message to a ready form waits on Hand back; keep no pack or draft with no file (PR 211).
214. Let the design review see what a scroller clips, and keep `setPageSize` past a screenshot; wrap long words in agent messages (PRs 222, 223).
215. Done.
216. Done.
217. Done.
218. Done.
219. Done.
220. Done.
221. Done.
222. Show the provider's logo on the agent picker's button, as T3 Code; a vendor's mark there is the one exception to rule 25 (Question 70).
223. Done.
224. Done.
225. Done.
226. Keep the refs found the person's when another application's turn reads the same page (`act-found-fields`).
227. Done.
228. Done.
229. Refuse an act on a field the page moves under a group of a field only the person fills after the read (PR 228 council; rule 28).
230. Refuse an arrow key on a radio whose group holds one of a field only the person fills (PR 228 council; rule 28).
231. Tell apart questions in the same words, as two roles' Start date.
232. Fix the guard's `handoff` comment (rule 28). The other half, a read that waits for a frame's frames, is done.
233. Read the shapes ARCHITECTURE §4.4 gives as limits of Next 233, as "ВІС" and "1.No." (rule 28).
234. Read a name past 900 characters, an input with no ref named a button and groups around a frame; cap the placeholder read; show a list's choice in a chosen row with no ref (PR 230; rule 28).

The stack holds 235 to 246.

247. Done.
248. Measure long PDF reads on the main thread in CV import (PR 249).
249. Let people cancel the remaining files in a batch that has started (PR 261).
250. Review whether Add account should allow two names for the same Codex folder. They share credentials today (PR 244).
251. Show the catalog speed name on the picker button when it differs from the ID (PR 257).
252. Keep a long step in place when it opens (PR 253). Check the heading after a step without links.
253. Bring a message just sent into view after reading back (PR 253, `timeline.md` row 34).
254. Done.
255. Check folder link handling on Windows. On macOS, Electron omitted file and directory links through both the picker and drop (PR 272).
256. Explain a file collision after a crash. The owner chose to leave existing files untouched. If a crash left an attachment without its database row, another send can reuse the same name and fail until the file moves (PR 272).
257. Done.
258. Check whether pressing an open search result step after leaving it for the composer moves its label before the click lands. Focusing links already takes 44 px from the feed (PR 275).
259. Done.
260. Done.
261. Done.
262. Done.
263. Done.
264. Done.
265. Done.
266. Hide the Gaps heading when the fit card has no gaps to list (PR 284 screenshots).
267. Check how the person learns that filling failed to start after a successful CV save (Claude, reviewed-cv-approval).
268. Reject duplicate change numbers before printing a CV. Storage already refuses them before saving (Gemini, reviewed-cv-approval).
269. Done.
270. Check which colour a popup’s first script sees when Chromium opens it. Search results use a different path (Claude, Next 269).
271. Check how tabs report debugger attachment and colour command failures, including retries while a renderer is still down (Codex and Gemini, PR 289).
272. Check whether `sentInto` keeps references to closed tabs after cross-tab navigation (Gemini, PR 289).
273. Done.
274. Done.
275. Done.
276. Done.
277. Done.
278. Done.
279. Done.
280. Done.
281. Done.
282. Done.
283. Done.
284. Done.
285. Done.
286. Done.
287. Done.
288. Done.
289. Done.
290. Done.
291. Done.
292. Done.
293. Done.
294. Done.
295. Done.
296. Check queued actions after a failed Archive (Next 294).
297. Check failed form cancellation writes, unreadable form pictures, tab exceptions on review, malformed record links and job warnings under Settings (PR 309).
298. Done.
299. Done.
300. Check leftover runs, helper cleanup, lost errors on Hand back or close, answers before handoff or during a job switch and status after takeover without questions.
301. Check input during agent actions and while answering after a question, ready card or held form (owner.ts, rule 28).
302. Done.
303. Done.
304. Check OpenCode cleanup on Quit, managed installs and Settings defaults, and held forms if its turn fails to start (PR 357).
305. Done.
306. Done.
307. Check sharing text, disconnected favorites, focus after effort and sign-in recovery.
308. Check native focus, Quit, Codex on return and shared scan delays.
309. Check stuck probes, Windows profile search and cancellation, Codex/agy install paths, diagnostics, offline checks and warnings if Codex disappears after saving a key.
310. Done.
311. Done.
312. Done.
313. Done.
314. Done.
315. Done.
316. Done.
317. Done.
318. Done.
319. Done.
320. Done.
321. Done.
322. Done.
323. Done.
324. Done.
325. Done.
326. Done.
327. Done.
328. Done.
329. Done.
330. Done.
331. Done.
332. Done.
333. Done.
334. Done.
335. Done.
336. Done.
337. Done.
338. Done.
339. Done.
340. Done.
341. Done.
342. Done.
343. Done.
344. Done.
345. Done.
346. Done.
347. Done.
348. Done.
349. Key the fit card's lines by place, and give one in the other language its `lang` (PR 371).
350. Done.
351. Investigate the ten-second timeout in Pi's turn start test on PR 373.
352. Explain on the form card why Send it waits for a failed save (PR 373).
353. Order late holds and ends with feed messages (PR 373).
354. Done.
355. Done.
356. Lists whose options hold direction marks. PR 381. Check renderer cache deletion, tsconfig, timestamps and path limits, design changes during scroll and media updates, worker limits and paths, the saved-answer budget and Playwright clock rules. Align ENGINEERING with CI.
357. Add Greenhouse's EU hosts to its playbook once a copy of one is scored.
358. Find why Antigravity fills slowly: 14 minutes on one copy, Claude Code 2 on another.
359. Start the number shortcuts of the agent menu's All tab once every list is in.
360. Before a release, run the lockdown probe on signed-in Grok Build and Kiro. See where Kiro keeps sessions and if its engine ends when it is killed.
361. Done.
362. PR 394: a failed import names the sign-in of the provider now in Settings, Check again can show an older answer, the four new tools get no proxy variables, and Favorites shows no state of theirs.
363. PR 397: refuse a tick once its node serves another question, and press an answer its own label wraps. The first part is done: the guard reads the plain words over radio buttons, boxes and switches whose group has no name.
364. Done.
365. Find why a send to a closed input passed once in `codex/process.test.ts` (2026-12-22).
366. Site card: wrap the address between words.
367. Hidden controls: leave out robot traps out of view with `tabindex="-1"`, read a page with a very long label, judge a label past 900 letters, and tell a clipped label, a dialog inside a label and a scaled frame.
368. Drawn lists: know a pick a field shows only as a count, and never take the error "Required" for an option's short form. Hide the answer on a person's list button from the read, and let "Do you hold a passport number?" on one take Yes or No.
369. Ask the owner if the agent may pick in a list while its page has a socket open, which no hold covers.
370. End `pressAnswer` (`answer.ts`) when its press leads to a held page load.
371. Boxes: judge a hidden field's label too before a box's words reach the agent. A `page_box` refusal ends the press an OK renews.
372. Prepare the pack when a job board's form turns out not to be fillable, such as when its Apply button leads to another site. Today each Hand back starts the fill again, and only a no to the board leads to the pack (council on #407).
373. Dim the line that names the site to sign in to, and drop its words to press Hand back, once a later run exists, and add a made-up job board to the preview's confirmed sites (screen review of #407).
374. A job link's turn, first or resumed, reads the tab with no watch for the person's click or key, so it can move a page they started to use. Only a fill gives way (council on #407).
375. Read the host for the sign-in line after a page load in flight ends, as a redirect to a sign-in site can leave the line naming the host before it (council on #407).
376. Take no attachment while a job board's card is unanswered on a site the person said yes to as an employer's: `readyForCv` looks at the site, not at the open card (council on #407).
377. Done.
378. A job an earlier build recorded in a third language, such as German, goes out in English until the person picks German on the fit card, and has no control for it after that card (council on the application's language).
379. Two saved answers get the wrong language: an unchanged draft on an earlier build's English job is saved as unknown, and a signed amount such as ¥60,000 takes the form's language (council on the application's language).
380. In the dark look, an open list with a search box barely stands apart from a card behind it, as both use `raised` with a faint line between. Every list of its kind shares the edge, so change them together (screen check of the application's language).
381. Done.
382. Give longer words room at the places `apps/desktop/tests/e2e/pseudo-known.ts` lists, first the sidebar's rows, and take each mended line out. Each is a change to a screen, so a fresh reviewer compares its pictures.
383. Read a journey's languages from the loop around it alone. `checks/journeys.ts` can take a list of the same name in another test, every string of a list of pairs, or a loop without braces that ends early or late. `checks/messages.ts` takes `count` between commas in any call for `{ count }` (council on the CI gates).
384. Done.
385. Keep the brighter colours of an Ultra HDR photo. The app drops its gain map with the camera's notes, so the photo is saved as the plain JPEG in it (council on kept data).
386. Two rare ends of a lost power or a full disk. On a disk without links, a power cut as a copied download gets its name leaves an empty file of that name, and the next start keeps the download as "name (1)". When the disk is too full to note which workspace a restore sets aside, each start tries the restore again and the box says only that the app could not start (council on kept data).
387. My profile's contact form refuses a save with no field named when an import left a link over 200 characters, an email over 200 or more than 50 links, or when a typed fact is too long. The set-up no longer sends those (council on the first run).
388. Title the Codex card's row "Install Codex" before an install, as the other cards of the set-up do. It says "Status" and "Not found on this computer" there, as it uses the row of Settings (critique of the first run).

Other tasks hold 384 to 390.

391. Close the gap of `environments.toml` in the Codex home. Codex opens a websocket to each `url` entry when it starts, which no setting stops, and runs each `program` entry when a thread starts, which `environments: []` in `thread/start` should stop. Record that first, and say so to a person who has a `url` entry or start no thread. No path from there to the person's text was found in Codex 0.179.0 (rule 28; review of item 120).
392. Done. ApplyCalm asks about Amazon Bedrock before every run when it cannot tell the region Codex will use, and names no address.
393. Name the question in the person's yes to a Codex provider, for example by its run. Today the press names only the application. When the page cannot read a job again, an old card stays, and a late press on it counts as the yes to a newer question about another address (review of the provider question).
394. Keep a Hand back past the provider question when the app restarts, or when the person sends a message while the question shows. The turn after the yes is not told of it then, so the agent can hand over the same sign-in once more. The runs in the workspace can tell it (review of the provider question).
395. Done.

The numbers from 395 to 400 are left for other branches.

401. Keep a CV proposal from before migration `0023_cv_edits` from overriding later edits. A change of the summary or of the skill order that waited during the update has no words of what it replaces, so approving it can undo a summary or an order the person changed after the update. Changes proposed since then keep those words. No release holds such a proposal, so it can touch only a development workspace (council on the saved CVs).

The numbers from 402 to 410 are left for other branches.

411. A frame navigation by GET that names no frame leaves a note in `senders.ts`, as its request never reaches `senders.of`. The next form to that address is then nobody's and waits for Send it (council on `hold-gaps`).
412. Done. Send it sends an application that carries a file once, however often the page tried.
413. A page of scripts alone that shows its thank-you page before one of several requests ends still gets "No answer from the site" (`together` in `held.ts`).
414. A form sent in a code, a file or a stream after an upload is not known as the form (`carries` in `given.ts`). One sent by a script as the agent types is held once the form has every answer it marks as required (`whole-form.ts`). Once such a page's save waited for the person, its address is never taken for a save again, so each later answer in the whole form waits too (council on `typed-send`). A form that sends itself as the focus leaves a list the agent picked in is not held once the agent acts again. A form that marks none is held once every field the person sees has an answer. One that marks none and sends itself with a field left empty, one that asks for one thing alone, and one that sends itself before it is whole still go.
415. The first save of a whole form right after an upload waits for the person when the page never saved to that address before, and so does the first save of any answer right after a tick (`waits` in `agent-press.ts`).
416. After an upload, a form of another tab of the site that goes through its worker is compared with the fields of the page that has the file, so it goes. Holding every such send would stop the CV itself on a site whose worker passes its uploads on.
417. When the browser's own form is answered with 204, which leaves the page as it is, its line says that the whole group was sent, also when a script's draft beside it failed (`together` in `held.ts`, council on `hold-gaps`).
418. The notes `senders.ts` keeps of forms that name no frame can pile up, so several later forms to the same address wait for Send it though the person pressed Submit (council on `hold-gaps`, see 411).
419. The site gets a form twice when a script's copy of it is JSON and the form has a file, when the button is a submit input with a name and no value, when the copy puts answers inside others, when it goes to another address, or when the page's script named the button itself after a tick or a pick (`askOf` in `repeats.ts`). It also does when the person's own Submit names another button than the one the agent pressed, when their Submit sends the form without the button's name while one with it waits, or when they press Submit and then Send it before the page has sent its form. In every other case one Send it, or one Submit of theirs, sends the form once.
420. Find a notice a posting shows after a hidden item that no tag closes, as in `<ul><li hidden>Open<li>This job is no longer open</ul>`. `posting-words.ts` ends only a paragraph that way, so it skips the notice and the posting stays open (second council on moving to Applied).
421. A press on a button the app cannot read as one that sends gets no line when the page first posts a log entry that is answered with 403 or 404. That answer ends the watch without a word, and the real form, which leaves on the same press, starts none (`sendLeft` and `endAs` in `send-watch.ts`, last council on moving to Applied).
422. When the watch of a form ran out before the person pressed OK in the page's `confirm()`, their OK renews the press for the guard but not for the watch. The application then stays at work and only asks (`byPress` in `send-watch.ts`, last council on moving to Applied).
423. After a captcha in another frame, the line of a sent form names the captcha's site, or no line comes when only the form's site is confirmed (`countsIn` and `endAs` in `send-watch.ts`, last council on moving to Applied).
424. A comment on a proposed CV change is dropped without a word when the person edits the words that change replaces before they press Try again (`askForChanges` in `tailor-ask.ts`, `proposedBefore` in `job-tailor.ts`). Give the turn the comment with its line, or say on the card that it went.
425. Moving one switch of the CV changes card keeps only the changes the card shows as off, so a change hidden for now by an edit comes back on when it fits again (`LiveWorkspace.tsx`, `cv-keep.ts`).
426. Sending CV comments leaves a snoozed application snoozed, so a crash during that turn does not go on by itself (`askForChanges` in `tailor-ask.ts`).
427. Changing a job's skills on My profile leaves a removed skill in the kept skill order of a saved CV until that CV is saved again (`saveJobWork` in `profile-store.ts` never calls `dropGoneSkills`). The CV does not print it.
428. Deleting an application in the moment its due turn starts can show an error, as the request still reads the deleted application (`withGoing` in `job-going.ts`, `removeJob` in `job-remove.ts`).

The number 429 is left for another branch.

430. Tell the agent in the fill turn's words that an answer can come with files. The turn's data name each answer's files and give their text, and `job-task.ts` says so only of a message's files. A change to it is a task of its own (rule 28).
431. Tell the turn which file is whose when two of an application have one name. The turn's data name an answer's files and a message's files by name alone, so with two called `certificate.pdf` the agent may read the wrong one with an answer.
432. Show the files of each answer on an application's record. It lists the answers in words only.
433. Three small marks of the attachment previews (screen critique of 2026-12-23). A large picture is held to about 726 px with empty bands beside it. A light picture has no edge line on the light dialog. A PDF of one page shows its page arrows, dimmed.
434. Keep the newer of two answers to one question. An answer with files is saved for later once its files are read, so it can replace a newer answer given to the same question in another application (`job-answer.ts`, `questions.ts` in `packages/core`).

The numbers from 435 to 439 are left for other branches.

440. Stop a sign-out of Codex when neither save that takes back the yes to the email and plan went. Today it goes on, so an account signed in later in Codex itself shows its email and plan without a new yes (`signOutOf` in `codex-overview.ts`, council on the small views).
441. Offer Cancel sign-in while the yes to the email and plan is being taken back. The button comes only once that save ends (`use-codex-accounts.ts`, council on the small views).
442. Close find on page when a site shows another job by changing only the part of the address after `#`. A page also changes that part to scroll, so the two need telling apart (`page-find.ts`, council on the small views).

The numbers from 443 to 459 are left for other branches.

460. Done. On a site the person confirmed, the agent opens a closed part of a form by the button that is its heading, one part at a time. A button that is no heading stays the person's, as "Expand all sections" does, and what the page sends after the press waits for the person. Nobody has seen this on a real SuccessFactors form.
461. Say in the read that a button opens a list. The read shows `button "Country Canada Required"` on the made-up Workday form, though it has `aria-haspopup="listbox"`. The other half is done: a click on such a button is refused with words that name `select`, and the tab stays with the agent. The read would have to take it from `captionsOf` (`list-captions.ts`), which knows these buttons already.
462. Pick from a second list that no typed words reach. When a pick opens a second list, the agent now gets its options and picks one by typing it. A button's list and a field that searches the first level alone show only the first list again, so that field stays with the person ("How Did You Hear About Us?" on Workday can be one). It needs a way to name both levels in one `select`, which changes a tool definition.
463. Read a second list whole when it shares words with the first. An option such as "Other" that stands in both levels is left out of what the agent is told, and a first list too long to read names nothing of the second. The fix is in `openedSince` (`packages/browser-engine/src/combobox-probe.ts`).
464. Read a field's label again after a pick that opened a second list. The second read still uses the label from before the pick, so a field whose question changes with the pick is judged by its old words.
465. Judge a posting's redirect to a sign-in page. A system whose playbook has broad `url_patterns`, such as SuccessFactors, is followed to a sign-in page on its own site, and a 404 there closes the posting (`apps/desktop/src/main/posting-request.ts`).
466. A frame on another port of a host the person confirmed, or was asked about, gets no card, as `askFrame` in `frame-ask.ts` tells sites apart by host alone while the guard also reads the port. The part stays with the person (council on `framed-form`).
467. Find why `takes.e2e.ts` can fail on a busy Mac. Once in four runs on 2026-12-23, a list the agent was choosing in still changed just after its turn ended (`apps/desktop/tests/e2e/tab-takes.ts`, the case "end"). The three runs after it passed.

The numbers from 468 to 508 stand in other parts or are left for other branches.

509. Hold a Codex helper to the place the person agreed to as Codex itself starts. `mayReach` in `apps/desktop/src/main/helper-session.ts` reads the place just before, so settings that change from another place back to OpenAI in the moment between are not seen. The lockdown would need to be told the one place it may use, which is a task of its own (council on `helper-models`).
510. Name a helper's model as the list does. The feed's row, the application's record and “Agent changed” print the id, such as `opus`, where the “@” list says “Opus”. The names live only in the lists the providers give the message box, and an old model may have left them, so the name would have to be kept with the run (designer on `helper-models`).
511. Let a yes in a Codex helper's row reach the place it names. `mayReach` lets Codex start only at OpenAI or at the provider the person confirmed for the whole account. A helper allowed at another place sends nothing, and its row says that the AI was not ready. A provider without an address, such as Bedrock, always ends so. The row should ask only where a yes can work, or its yes should count for the lockdown, which is a task of its own (builder of `helper-models`).
512. Keep a queued message's words apart from a draft for a helper. When a turn reads the message while the person changes it, `handBack` in `apps/desktop/src/renderer/workspace/queued-edit.ts` puts the changed words after the draft in the box, which may name another model by then. Send would give both to that model (builder of `helper-models`).
513. Close what is left of a phone's Try again. A form held in the few seconds while the new turn's agent starts is still dropped, as on the desktop, and nothing is submitted. After a Stop while a fill was still starting, the phone's Try again is refused until someone presses it on the computer. When only another application changes, an open view on the phone can show or hide Try again wrongly until it reads again, though the check on the computer still decides. Nothing records a key, a click or a move from the browser bar in a tab whose turn has stopped, so the page that a phone's search finds can open over what the person typed there meanwhile. Nothing is submitted (council on `phone-calls`).
514. Finish the steps around a phone that is removed. A step the person takes on the computer while a turn from that phone works does not go on by itself, and Try again or Hand back shows. “Not this site” from a phone removed just before its turn can leave no button until a message or a restart. “Mark as applied” from one removed while the turn stops leaves the turn stopped and the status as it was. A turn of the phone that is cancelled as it takes over can also cancel a request of the desktop behind it (council on `phone-calls`).
515. Widen what a phone can read and send. Done: the list also has the applications at work that wait for nothing. A failed turn is not marked for the computer when the phone may not press its Try again. An application whose read failed once stays out of “Needs you” until it changes. Done: CV changes leave that list while the agent works on the comments. Of two moves at once the second answers false. A CV over about 3 MB is refused (council on `phone-calls`).
516. Keep the CV switches a phone moves before it sends a comment. The computer stores them only with the comments or the approval, so another device, or the phone's next read, shows them as they were. What a device shows is what it approves (council on `phone-calls`).
517. Run `noteNoCv` in `packages/core/src/fit.ts` in one transaction. It adds its event outside one, so an event another call adds at the same moment can be lost, as `noteNotStarted` could before `phone-calls`.
518. Name a plain button that shows a chosen value by its question when a person points at it. With no sign that it is a list, `packages/browser-engine/src/point-fields.ts` can't tell it from an ordinary button, so its text becomes the field's name (builder of `field-picker`).
519. End a stopped look for a pointed field at once. It can go on for up to about a second after the turn stops (builder of `field-picker`).
520. Keep the agent's references when the pointer reads the page. One can go stale now and then, and the agent then has to read the page again (builder of `field-picker`).
521. Keep a heading whole when it holds a value typed elsewhere on the form. The value is cut from it now, so the name of a pointed field can lose a word (builder of `field-picker`).
522. Leave a full date out of the heading kept with a pointed field. A page that prints a person's date as a heading has it kept in the message too, though the agent's own read of the page already shows it (council on `field-picker`).
523. Say that a pointed field is not certain when its name now matches only because a word typed elsewhere was cut from it. The agent is told to use the ref only where its own read shows that question (council on `field-picker`).
524. Tell a pointed field by the heading of its own section or frame. Any earlier heading counts now, so one that changes elsewhere on the page makes the field read as not found (council on `field-picker`).
525. Let a person point at one box of a group of checkboxes. The group is one question now, and their words say which box they mean (council on `field-picker`).
526. Tell two fields of one name apart in a draft by their heading. `fieldKey` in `apps/desktop/src/renderer/workspace/field-draft.ts` leaves the heading out, so on a form that changes steps without a new address, the second field reads as added already and isn't. Its chip then needs the heading too (council on `field-picker`).
527. Find a pointed field again after an answer that stands in its own question was chosen, such as "Yes" in "Do you have a licence? (Yes/No)". The answer is cut from the name, so the agent is told the field was not found and looks for the question itself (council on `field-picker`).
528. Keep from the page a key or click of the person's that matches the agent's own input at that very moment while they point. It counts for no form today, but the page still hears it (council on `field-picker`).
529. Show a site's address in its own letters beside its `xn--` form, so a person who confirms a Japanese or Hebrew site can read it. Keep the `xn--` form in view, as two alphabets can look the same (builder of `any-language-forms`).
530. Read "Start assessment", "Take the test" and the like as a further step on a page of thanks, in all 36 languages. Only a button that says it goes on to something counts today (builder of `any-language-forms`).
531. Treat a question in half-width kana or wide letters as the same question when it is asked and saved. `plainOf` in `packages/core/src/questions.ts` keeps the widths apart, while a fill and a lookup read them as one, so a person can be asked twice (council on `any-language-forms`).
532. Say that a yes was refused, and not allowed, in the feed when a file changes while the workspace writes the answer down. Codex hears no then, and the history says allowed (council on `own-setup-approvals`).
533. Bring the keyboard to a first question that takes typed words when the person presses **Go to question**. `focusAnswer` in `QuestionCard.tsx` looks for a choice and skips an input (council on `own-setup-approvals`).
534. Show a question of Codex whose one choice is longer than 4,000 characters. The whole request gets no card today, and Codex hears no (council on `own-setup-approvals`).
535. Refuse a form of an MCP server that lists its choices in both `enum` and `oneOf`. `elicitation.ts` reads one list, so a yes can send a value the other forbids. The server checks what it hears (council on `own-setup-approvals`).
536. Look up no path of a file change that leads to another computer through a mapped drive or a link on Windows. ApplyCalm signs in to that computer before the card opens, on a drive the person mapped (council on `own-setup-approvals`).
537. Close a request whose site check fails to read the workspace. `answered` in `job-approvals.ts` drops the request and throws, so it stays open in the workspace without a card, and later requests get no notification until the turn ends (council on `own-setup-approvals`).
538. Measure the box of a long command again after **Show more**. `ApprovalText.tsx` keeps its line about more text above when new text also lies below (council on `own-setup-approvals`).
539. Give no card to a file change that moves a link, or whose folder is a link that leads nowhere yet, so the card always names the real place. `at-work.ts` names the link in both cases (review of `own-setup-approvals`).
540. Done. On Android the phone app ends a connection that sends a frame over 65,535 bytes or a message in several frames.
541. Done. The notice of a lost connection stays while the list scrolls, the title bar has no hard edge, Settings names the computer, the first screen says where to get the desktop app, and a keyboard’s focus shade leaves a row with the focus.
542. Done. A phone whose app was stopped as it waited for Allow calls again with the same key, and is let in.
543. Done. The computer tells every connected phone its new addresses as they change.
544. Done. A list from before a lost connection stays marked as old until the new one arrives.
545. Done. The app switcher shows ApplyCalm's mark on an iPhone, and no picture of the app on Android. Android 12 and older then take no screenshot of the app either.
546. Done. Cancel on the phone just after Allow takes the phone off the computer's list too.
547. Let a phone open the person's own CV file before they approve it. It hears the file's name, and the PDF it can fetch is ApplyCalm's (`savedCvPdf` in `apps/desktop/src/main/phone-calls.ts`, builder of `original-cv`).
548. Done.
549. Look up only the file inputs' own buttons when the browser reads which file types a form takes. A page with hundreds of buttons that change while it is read can use up the ten seconds of a reading (`file-types.ts` in `packages/browser-engine/src`, council of `original-cv`).
550. Keep a private mark from a field that already stood beside the marked one. `followMarks` in `marks.ts` compares names with those fields too, so a postal "Code" becomes the person's once the verification "Code" goes (council of `any-language-guard`).
551. Done. "Expected monthly salary in NIS (numbers only)" is money where the whole label asks for such an amount. With any word more, as in "For salary payment, fill in NIS (numbers only)", it stays the person's, and so does "NIS (numbers only)".
552. Done. A bare “Pincode” stays the person's on every form on purpose, as it can also ask for a secret. Beside a word of an address, as in “City and pincode”, it is India's postal code and the agent may fill it (`other-meanings.test.ts`).
553. Give back an input whose page renamed it while it held a private value, once it is emptied and asks for something else, such as "City". `followElement` in `marks.ts` sets `told` to false at that first rename, so the input stays the person's (council of `any-language-guard`).
554. Done. A text box the page builds itself keeps its mark when its page renames it while it holds text, as an input does while it holds a value. A read marks one that holds text, also where Playwright leaves that text out of it or the box has no name of its own, and shows it as `[hidden]` (`text-box.ts`).
555. Check the value of a radio button or a box before a tick, as an option's value is checked (`guard/act.ts`). One whose hidden value is an IBAN is ticked today.
556. Done. An application leaves “Needs you” while it waits in the line, on the phone and in the desktop's notices.
557. Done. A removed phone's applications leave the line as the person removes it, with Try again on the computer.
558. Remove the feed's text for a Send it that waits for the agent at work (`feed.heldWaits`). A held form has a tab of its own now, so nothing shows it (builder of `waiting-line`).
559. Done. The first tab of an agent that begins before any browser pane was on show is 1024 by 768 points (`NO_PANE_YET` in `apps/desktop/src/main/browser.ts`).
560. Scroll to a field the person steps to while the agent acts in another application's tab. `stepBy` in `packages/browser-engine/src/point.ts` asks `agentActing`, which counts the acts in every tab, so a field out of sight is named and not shown until the next step. The count per page (`agentActsOn` in `presses.ts`) leaves out the page loads, so it can't take its place as it is (builder of `waiting-line`).
561. Done.
562. Done. A turn that ended with its next step not started counts as waiting for the person, on the phone and in the desktop's notices.
563. Check the keyboard focus of grouped rows in the phone app on Android (builder of `phone-answers`).
564. Remove the extra space above the button of a site card on Android when the warning over it is long (builder of `phone-answers`).
565. Find why the app can end with SIGSEGV as it closes after a site's page crashed. `page-crash.e2e.ts` met it in 2 of 15 runs on main's code and in 2 of 15 with the reader of the person's presses, on 2026-12-24. In one more run with the reader, on a busy Mac, the app did not close in time. A plain Electron run on 2026-12-22 crashed at the same place in Electron's own code.
566. Done. Settings says under Phone access, as it does under General, that closing the window quits ApplyCalm on a Linux desktop that can’t show its icon.
567. Done with Next 117. The wait for the network service, up to 10 s, was one half of the fault, and the other half had no limit. The first half stays, as the cookies need it, and the limit comes after it. After a save of the cookies and page storage that failed or took longer than five seconds there is no limit.
568. Let the person pinch to zoom the pages of a CV on the phone. The buttons and a double tap zoom them today (`screens/pages/Sheets.tsx`, builder of `phone-cvs`).
569. Done. While the agent works on the comments on a CV, neither the phone's list nor the desktop's notice asks to review its changes.
570. Let a CV entry that is longer than what is left of a page begin on it. The template moves it whole to the next page, so page 1 can stay almost empty (builder of `phone-cvs`).
571. Point the Back arrow of the iPhone app the right way as soon as the language changes. After a change from Arabic to English it points the wrong way until the app is opened again (`apps/mobile/src/native/direction.ts`, builder of `phone-cvs`).
572. Say on the phone that a job was skipped when the person skipped it on the computer. The phone then says only "Nothing here needs you" (`screens/Application.tsx`, builder of `phone-cvs`).
573. Shorten the hints under the choice of the CV's file, and find plainer Arabic for Tailor and fill, Skip and Kept, on the desktop and the phone together (builder of `phone-cvs`).
574. Wait for the page's fourth animation frame before a phone's input too. `drawn` in `packages/browser-engine/src/remote-frames.ts` waits for two, which can be one drawing too early, as the pictures showed (`drawings.ts`).
575. Ask a page whether it was parsed before the agent's reader tells it that it has the focus. Playwright tells it as it connects, and a page told so just as it was parsed may crash when the tab moves on, as it did for the pictures (`pictures.ts`).
576. Stop an act of the agent on a field that waits once its turn has ended. Playwright asks the page again and again whether the field is ready, and one such script that is already on its way still acts after the turn's end (`act.ts`). `takes.e2e.ts` failed twice on a busy Mac, each time on a choice in a list that came after the turn's end. This is the likely cause, read from the code and not proven.
577. Go from a quote in a sent message to the reply it comes from, as T3 Code's citation chip does. The quote is plain text today and does not know its reply.
578. Quote a helper's answer in the message box. Its row in the feed has no quote or copy button (`QuoteMessage.tsx` stands under the agent's own words).
579. Bring back the messages a person sent to a helper with Up too. The feed keeps them in the helpers' rows, so `use-recall.ts` never sees them.
580. Save a draft with its files. Drafts keep words and fields today, so a box with files says to remove them first.
581. Move a queued message to the drafts, as T3 Code does.
582. Decide whether the new application page shows the picker of Ask before each step too. An application starts with the choice of Settings, and the person can pick another one only once it is open (builder of `ask-each-step`).
583. Let a linked phone answer the card of Ask before each step. It hears that the application waits, but the yes is given on the computer (builder of `ask-each-step`).
584. Split `preload.ts`, `main.ts` and `shared/job.ts` before the next call or setting goes in. Each stands at the limit of 400 lines, so `run-settings.ts` and `askFields` hold what did not fit (builder of `ask-each-step`).
585. Keep the label of the option a list chose as the filled value. `keptOf` in `job-fill.ts` keeps the words the agent sent, which can be the page's own value, such as 1 for "0" (builder of `ask-each-step`).
586. Bring the chips back when Up brings back a message, and let an edit of a waiting message change its chips. Both change the words alone today.
587. At a usage limit the header says “In progress” when the limit is reached and “Needs you” once it has reset. Say “Needs you” from the end of the run, and “In progress” only while the application goes on by itself.
588. While an application waits for a usage limit to reset, show in the sidebar the time it will continue in place of its age.
589. Done. A government job portal is known by its signs, and the person fills it with a tailored CV and the answers. They can say that an ordinary site is no portal, and the agent then fills it as any site.
590. Tell the person in the application itself when a force stop failed. Programs of the agent may still run then. The page shows only the general notice of an error, and the log file names the cause (builder of `force-stop`).
591. Offer the 58 further languages, such as Tibetan, Swiss German and Kashmiri, on the desktop and the phone from one table of names. Both offer 150 today, as Electron has no name for the others.
592. Answer an act on a field of a frame that is gone with "unknown element", as for any field that is gone. The agent gets a general error today (builder of `ask-each-step`).
593. Tell two close presses apart in a frame without a reader. `pressesIn` in `press-said.ts` takes a press heard within 50 ms of a reading as its own. On a busy app a late press in such a frame can then take the button of the next press (5,663 of 799,086 made-up presses, 2026-12-24).
594. Leave text that only `opacity: 0` hides out of the name of a button. `words` in `said-page.ts` reads `innerText`, which holds such text, so a button that shows Save beside an unseen "Submit application" reads as one that sends.

## Job searches

470. Let the person drag a job search's folder to order it and drag an application's row onto a folder, as T3 Code's sidebar does. The menus do both now.
471. Offer "New application in" each job search in the command palette, as T3 Code's palette offers a new thread in each project.
472. Keep the agent of a job search from changing between the check and the start. A new application is checked against the agent the page showed, then copies the search's agent in a later step, and "Save this job" is not checked at all. A pick in that moment, by the same person, decides which provider gets the job's link (council on `saved-searches`).
473. Show Working on when one job search cannot be read, as after a restore of a damaged copy. `listSearches` then rejects and takes the whole list with it (`use-working-on.ts`).
474. Leave a new application's page alone when the answer to an earlier Send comes after the person opened another job search's page. The first job then opens over it (`new-start.ts`).
475. Show the job search picker on the Applications page before there is any application.
476. Drop the Applications page's job search once the person opens an application from another. The list then shows every application, but opening one of the first search's brings that filter back (`use-search-filter.ts`).
477. Give the focus back to the sidebar button after "Rename…" and "Agent for new applications…" in a narrow window, as "Remove…" does with `returnToRow`.
478. Tell Codex accounts apart in "Models in the agent menu". While an application runs on one account's own model, another account's own model reads "In use" and stays locked (`staysIn`). And when a provider lists a new model after the person moved a row, the focus goes back to the arrow they pressed last (`useMoves`).
479. Keep the site whole in the live browser's address too. At larger text in a narrow window a long site can end early in `LiveBrowser.tsx`. Only the preview Workspace draws the site and the path apart, and the layout test reads that one.
480. Done. The menu's shortcuts that change nothing in a page count as no press in it: copy, select all, the three of the zoom, full screen, minimize, hide and quit. So a form the page sends by itself after one waits for Send it, or is stopped where no line can show it. Undo, redo, cut and each paste can change a field, so they count as before, as does every key the menu doesn't take on that system, such as Ctrl+Q on Windows and the zoom keys of the number pad there and on Linux (`menuOnly` in `page-keys.ts`).
481. In an Arabic CV, a name of Arabic and Latin words whose hyphenated Latin word is longer than 20 letters prints that word after the Latin words that follow it. Keep the whole Latin run in one box (`wholeWords` in `print.ts`).
482. Give a message back its Edit and Remove when its run failed before the agent heard it. An agent of the Agent Client Protocol counts as started before its prompt goes out, a crash can come between `takeMessages` and the agent, and `0026_message_reads` gives an old failed start its messages. The next turn is still told each of them as new, as `toldMessages` does for a run that ended early (council on `steer-queue`).
483. Find out whether Antigravity reports its usage after each step or only after each reply (`byPrompt` in `acp/steer.ts`). If it is after each step, words sent between two steps count as read before a handoff they came after, and the fill they ask for is not made due (council on `steer-queue`).
484. Keep a tool's model when one of its reasoning levels has a name over 40 characters. `apps/desktop/src/shared/settings.ts` then drops the whole model, and OpenCode's whole list. Leave out the level alone.
485. Move the focus to the reasoning levels of a tool's model picked before its list was read. `AgentPicker.tsx` looks once, before the column is there, and the focus stays on the model.
486. Tell a screen reader that a CV template's card is being drawn again. Its picture keeps the old lines until the new ones come, and `aria-busy` stays false (`TemplatePicker.tsx`, council on `release-suite`).
487. Done. The owner chose neutral surfaces and a blue main button on 2026-12-25.
488. Check that a tool opened the model and the mode it was asked for before its reasoning level is set. Today `settled` in `acp/client.ts` sets the level first, so when a tool falls back to another model the person is told to pick another level, and the model was the fault (council on `effort-every-provider`).
489. Refuse an empty reasoning level in the settings file and in `settings:change`. `Effort` in `apps/desktop/src/shared/settings.ts` lets one through, and each run then stops while Settings shows Default. The app itself never saves one (council on `effort-every-provider`).
490. Keep a cleared message from later turns when the computer's clock goes back between an Antigravity reply and the `/clear`. `clearOf` in `packages/core/src/message-reads.ts` compares the two by time, and the message is told to the same agent once more (council on `slash-commands`).
491. Keep the Continue button an application shows after a restart when the person clears its words first. `/clear` goes through `ordered` (`apps/desktop/src/main/job-request-order.ts`), which counts the application as touched, so the button goes until the next restart or message (council on `slash-commands`).
492. Ask whether a pack or an email is due again after the person cleared a message a stopped turn had read. `postApproveDue` in `packages/core/src/fit.ts` still counts it, so Try again runs a turn with nothing new to answer. A fill stays due on purpose, as the stopped turn may have changed the form (council on `slash-commands`).
493. Done. Electron 45 tells of a notification that Linux could not show, so the reminder comes again at the next start. Seen on an XFCE desktop with no notification service.
494. Follow a change of the computer's time zone while the app is awake. The timer set for nine in the old zone stays until the next change, wake or start, and the main process may keep the old zone until it starts again (`follow-up-watch.ts`).
495. Keep the order of copies. "Copy text" of a sent document reads the file first, so a message or an ID copied meanwhile is overwritten when that read ends. `jobCopies` orders the document copies alone (council of `sidebar-conveniences`).
496. Leave the person where they went when they open another application and come back while "Send and go to next" still saves. `next-waiting.ts` looks at the address alone (council of `sidebar-conveniences`).
497. Say "Reading the list now" of an employer just followed. `keepAsked` puts the list's next turn a day off before the request goes out, so for up to 30 seconds `list-state.ts` can say that the list is read tomorrow. The words are right again once the answer comes.
498. Show that the other Start buttons on "Employers you follow" are off while one application starts, and put an employer whose list cannot be read higher on a long page.
499. Follow an employer on Greenhouse's EU boards. The page says today that it cannot. Look at a posting before Start, undo a Dismiss and a notification of new jobs are ideas for the same page.
500. Start a followed employer's job in one write with its application. Today `takeJob` in `packages/core/src/followed-employers.ts` marks the job as started first, so a crash in the moment between them leaves the job off the list with no application.
501. Read again whether an application's employer can be followed when its form's address is found. `EmployerLinks.tsx` looks only when the record opens or the followed list changes.
502. Tell the page when what a followed list answered could not be saved. `readDue` in `apps/desktop/src/main/job-scout.ts` then ends without `changed()`, and the list waits a day.
503. Decide whether a tab may take the keyboard when its page changes by itself. Electron gives a tab the keyboard as each page opens in the window the person is in (`focusOnNavigation`), so a redirect or the agent's next page can take an Enter meant for the message box. After a job's link the tabs give it back already (`main/job-links.ts`). Switched off, a sign-in window and an address the person typed need the keyboard given to them instead (`tab.ts`, review of `open-link`).
504. Hold the window back while one of the app's own file pickers is open, as a job's link already does for a site's box (`main/job-links.ts`). On Windows and Linux an Enter meant for the browser may answer the picker. Five calls in four files of `src/main` open one, and the message box's file fields open Chromium's own (review of `open-link`).
505. Keep `phone-access.key` from an AI that runs with the person's own setup. Such an AI can read every file of the person's, this key too, and could then answer a phone in the computer's name (`phone-key.ts`, builder of `phone-link`).
506. Say on the Phones page what to do when the list of phones cannot be read. The message says only that it failed (`LivePhones.tsx`, builder of `phone-link`).
507. Follow no employer without a name. `placeAt` takes a public list's address whose employer is blank or punctuation alone, such as `jobs.ashbyhq.com/%20` or `boards.greenhouse.io/---`, and keeps an empty name (council of `job-scout`).
508. Take the Greenhouse jobs whose address is the framed form (`embed/job_app?for=…&token=…`). `foundJob` turns every one of them away, so such an employer's list shows none (council of `job-scout`).

## Crash recovery

450. Done. A person whose workspace is damaged can start with an empty one. The damaged one moves whole to a folder with the date in its name, and a notice in the app says where it is until they dismiss it.
451. Keep what the person typed and had not sent when the app's window crashes. Drafts of messages and answers live in the page alone (`workspace/kept.ts`), so a crash loses them, and the notice says so. On 2027-01-02 the owner chose to keep them on disk, which the [answers](./owner-answers.md) tell in full.
452. Say so when a workspace's file is damaged where no start reads it. The app opens then and fails at the page that reads the damaged part. A full check at each start costs time that grows with the workspace.
453. Ask before a reload of a crashed page whose address holds the fields of a form. The reload asks the site for that address again, as any browser does, so a site that takes a form in its address hears it twice.
454. Tell a workspace whose record of its migrations is empty from one of a newer version. Its tables are whole, and the box of the failed start says that a newer version wrote it.
455. Keep the opener's five seconds of Send it when only its popup crashes. The two share the press that says where the page may go on sending, and `letGoEnds` in `agent-press.ts` clears it for both. The opener's next request then waits for the person, so nothing leaves too early.

## The live tab in the phone app

600. Say on the phone that a form arrived. The computer moves the application to Applied and stops naming its tab at once (`browserState` in `apps/desktop/src/main/phone-live.ts`), so the thank-you page is gone from the phone. The computer sends no status of an application, so the phone can only say that the page is no longer open there and that the computer shows whether the form arrived.

## The command line tool

660. Give `applycalm-cli start` the job search and a note. The box of a new application takes a link alone today, so a note waits until the application started and goes with `send`.
661. Add a button in Settings that links `applycalm-cli` into a folder of the person's path and says what it does. The person links it by hand today ([DEVELOPERS](../DEVELOPERS.md)).
662. Say in the notice of a waiting link that it can come from the command line tool too. It names the browser alone.
663. End `applycalm-cli start --wait` when the app was closed while the application stood in the waiting line. After the next start the line waits for the person's Go on, and the workspace does not say that the app started again, so the wait goes on until they press it.
664. End `applycalm-cli start --wait` after a crash of the app that nobody opens again. The workspace still says that the agent works until the next start, so the wait goes on.
665. Done. A second `applycalm-cli start --wait` for the same link in the same data folder exits with code 4 before it opens the app. Other links and starts without a wait still work.
666. Done. `applycalm-cli` ran from an installed package. On Windows it ran from the installed app: `list` and `--help` answered and ended with 0. On Linux it ran from the `.deb` on Debian 12 and 13 and Ubuntu 22.04, and from the AppImage on Fedora and Arch, also with no screen.

## Browser profiles

610. Done.
611. Name in the Remove dialog of a browser profile also the sites that kept something without a cookie.
612. Give the two questions of a change of browser profile an Arabic picture: the one about a page that answers a form, and the one that closes other tabs beside another application's page.
613. Done with 1413. The waits wait, and `shownWhen` refuses an async test by its type.

## The agent's thread tools

620. Show the card of a step before ApplyCalm moves the page. For a tick box or a file field, the preview scrolls the field into view before the person's yes, which the page can see (`turn-steps.ts`, `step-asks.ts`, `act.ts`, `covered.ts`). It happens in Ask before each step and after a look at other applications. The cause is in the guard, so it is a task of its own.
621. Keep a tool server from opening the workspace while another connection of the app is inside a transaction. If that one pauses, the app stands still for 5 s and the server answers no call. Reproduced in a test on 2026-12-25, not seen in the app.
622. Keep a waiting card's buttons in sight after quick window resizes. In a test of 40 quick resizes per language, the feed stopped about 160 px short in 16 of 40 in English and 12 of 40 in Arabic (`feed-follow.ts`).
623. Look at why the design check reads the letter edges of two wrapped texts in the step card as 1.6 px off one line.

## Typing into a page from the phone

640. Ask an Android keyboard to learn nothing from what the person types into a page. Android has a flag for it (`IME_FLAG_NO_PERSONALIZED_LEARNING`), and React Native gives no way to set it, so it needs a small native change. Until then the keyboard's own settings decide.
641. On an iPhone, put the Arabic hint of an empty field at the start of the line. Every field of the phone app has it at the end now.
642. Same as 571.
643. Move an application to Applied when the person sends a form with Enter inside a frame of another site. The form arrives, and the application stays where it was until the person says that they applied.
644. When the zoom button is pressed while the person types, show the start of what they typed. The zoom goes to the place they tapped, so in a wide field the first letters can be out of view. The phone needs to know where the field is and which way its text runs, so the computer has to send its box and its direction with the `field` message.
645. Try one bar at the top of the phone's live page in place of two, so that the page gets more room.
646. Ask a native reader of Arabic which word fits a form that ApplyCalm held, «احتجز» or «أوقف». The desktop and the phone should then use the same one.
647. Show the first picture on the phone of a tab that a site opens while the computer shows another screen, such as Settings. The phone goes to that tab and waits without end, until the person picks the tab again from the list. A tab that opens while the computer shows the application itself has its picture at once.

## The side chat

685. Show the side chat on a linked phone. It is on the computer only.
686. Say in the side chat and on a helper's card that the AI account has reached its usage limit, and when it resets. Both say only that the answer did not come.

## The applications on the phone

725. Same as 600.

## The score on saved forms

745. When two boxes wait for the same button, count only the one the form needs. A copy made before its page's language was passed on is served again, so delete it before you copy the form anew.

## Signing in to Codex with a key

705. Done. The field for the OpenAI API key could lose the keyboard to Add account's dialog a few milliseconds after it opened, so an Enter pressed at once did nothing. The field now takes the keyboard as it opens.
706. Done. `key-dialog.e2e.ts` waited for a message that stood for about 330 ms and missed it on a busy computer. The stand-in now holds its next read until the test has seen the message.

## What the providers said last

707. Ask Pi for its models again when the API keys it can use have changed since the last answer.
708. End a run whose agent no longer has the picked model with words that say to pick another one, as a dropped reasoning level does. Claude Code, Antigravity, Grok Build, Kiro, OpenCode and Pi only say that they couldn’t finish the step and to choose another agent. It needs a run-end reason of its own, which an older build can’t read, in both languages and on the phone.

## A tool that stops before its answer

786. Done. The output of an AI tool that exited without a result closes after two seconds, also while a program the tool left behind holds it or writes to it without a pause, and the turn ends once the app has read what came. What came by then is read whole and a result in it still counts, also with the person's own setup and where the tool left its input unread. While the app is busy a turn keeps 8 MB of the output, and past that the writer waits. So what is written past the 8 MB in those last two seconds may be lost (`turnOutput` in `lines.ts`). The test that could fail when a computer stalls has had a clock of its own since 2026-12-26.

## The fallback agent

670. Offer a fallback agent only while it can run. One that is signed out or was uninstalled is still offered, and its run then says so.
671. Tell a new application's page that is already open when another application reaches the limit. It names the fallback agent only once the person opens the page again.

The number 672 is not used.

673. Look for the end of a run among all its events wherever the last one is read, as `limit-ends.ts` does. A download that is kept after the end is the last event then, and `attention.ts`, `resume.ts`, `phone-job.ts` and `stage.ts` don't see the end.

The number 674 is not used.

The number 675 is not used.

676. Keep the pick and ask for the next turn in one call as the person presses "Continue with" an agent at a limit. The page does it in two, so a pick changed between them, or a second call that never comes, leaves the choice without the turn the button named.
677. Read the tab before the recipient as "Save this job" goes to a fallback agent. A page that moves on while the recipient is checked is saved in place of the one on screen.

## The recording of the agent's work

680. Show in the browser pane that the agent's work is being recorded.
681. Open a recorded picture at full size.
682. Resize the small view of the agent's tab from its edges and corners.

## Ordinary fields that stay with the person

787. Give the agent "Number (of years)" and "Date (available)" under an ID's heading. The guard passes over what stands in brackets, so it takes them for the ID's own number and date. Rules for it in every language were built and taken out again on 2027-01-02. Such labels are rare, and each loosening opened another edge: "Dan (DD)" and "An (AAAA)" lost a word that means "and" or "on" elsewhere, "sayı" is a number in Turkish, "Seria (lata)" is a series, and "Number (and years)" and "Document number (of years)" ask for the ID's number too (council of `fix/ordinary-words`).
788. End what a heading that names an ID keeps for the person where a fieldset about something else, as "Education", starts after the ID's fields.

## Government portals the person fills

789. Say something other than "Ready to submit" while the person still has a government portal's whole form to fill by hand.
790. Put an application's old pack out of the way once the person says that the site is no government portal.
791. Say "جهة العمل" for the employer in the Arabic CV card, as the rest of the app does. It says "صاحب العمل" now.
792. Let the person's own AI setup run again on a site they had confirmed as the employer's before the app took it for a portal.
793. Let a linked phone change what the person said about a portal, and name a portal in its header and list, which say "Confirm the site".
794. Show both buttons of a portal's card in the smallest window without scrolling, and give a portal its own icon in Applications.
795. Try the signs of a government portal with a real AI on made-up pages in several languages, and then on a real portal with the owner.

## Left by the reviews of 25 December

796. Tell the person when a pasted job link already belongs to another application.
797. Give a list button that showed an ID answer back to the agent once the page asks an ordinary question on it with an answer already picked, also where it showed something else for a moment before. It stays with the person now, unless it says to choose.

## The person's tab and other turns

798. Keep the tab of a portal the person fills by hand from the turns of other applications in the same browser profile, as one with a held form is kept.
799. Say that a form waits when the app quits in the instant between a phone's yes and the note that no turn may start.

## Portals and the waiting line

800. Say nothing of a waiting form while no CV is approved yet, where the person said that a site is no government portal and took the application out of the waiting line.
801. Show Hand back at once after a phone's yes on a form the person fills by hand, also while another application is at work. The yes waits in line now, and Hand back comes after it.

## Reads of a page

802. Read the page again, as after any other change, where it moves on in the middle of a read. The read ends in an error now, seen once on a copied form on a busy computer.
803. Forget the list buttons that left the page first, once more than 20 with an ID answer are away. The ones first seen go now.

## Forks of an application

The numbers from 648 to 684 and from 687 to 694 are left for other branches.

695. Let the phone show that an application is a fork, and let the person fork one or go on past the notice there. Today it sends them to the computer, and a tap on the live page from a phone shows no notice.
696. Mark forks in the sidebar's search results and in the rows of the waiting line.
697. Tell the person when they start a link that another application already has. Only forks know of each other today.
698. Count a form for the other copies of an application from the moment it leaves when the person sent it in the page and nothing held it. Today it counts once its page tells how it ended, or the app quits, so for those seconds another copy is not told of it. A form held for Send it counts from the start.
699. Keep the name of the button the agent pressed with the form the guard holds. After Send it the app can then tell a step, such as Save and continue, from an application, and need not ask the person or tell the other copies that it may have been sent. This changes the action guard's own code, so it is a task of its own.

## Agents outside the app

850. Keep a quiet connection of an outside agent open for longer than Node's five seconds, with a limit of its own. A call sent at the moment it closes can fail today. Nobody has seen it happen.
851. Give each kind of agent its own set-up steps in Settings, and show which agents connected last and when.
852. Check the host and compare the key in the tool server of a turn the same way as the server for outside agents does.
853. Add Outside agents in Settings to the measured pass, in a commit of its own, as that file is a check.
854. Ask before a press on a notification leaves an unsaved form of My profile. The reminders to follow up do the same today.

## The Usage page

855. Count the agent's time up to a normal quit. A turn at work when the person quits ends on the Usage page at the last thing saved of it, so its last seconds are missing.
856. Keep the line that a cost may be too low when a tool told only some of its cache counts. Today such a count reads as complete.

## Two models for one CV

857. Bring an approved copy whose profile was edited since back as it was approved. Today "Bring this CV back" and "Keep this version" make it anew against the profile as it is now.

## The feed

858. Bring a helper's own row into view when more unsent messages stand under it than the feed shows, and move the feed for a new message also when an older one is removed in the same update. Both take a rare moment, and nobody has seen either.

## Local checks

859. Check the largest worker count each tool accepts. Test the highest supported value of `APPLYCALM_CHECK_CORES` and the first one above it. A tool may have a lower limit than JavaScript's largest safe integer.

## Updates to copies of an application

860. Check whether a copy can miss a change when its page fails to refresh and a second read updates the record for all copies. Include reads that finish in reverse order. The workspace uses one SQLite connection, and nobody has seen this happen in the app.
861. Check whether a failed read can leave a retry scheduled after a newer read succeeds. Cover both a late failure and a successful retry that finishes while another retry waits. An extra retry could report a new error too soon.

## Traces for developers

863. Keep what a Test in Settings, Advanced found when the person opens another section and comes back, and a Test that still waits for its answer too. Today the typed address stays, the result goes, and a late answer can still change the page after the return. Test the order of an old answer and the new check of the saved address. Only the saved address may be tested by itself.
864. Take an answer with status 204 as a collector's, also when its header says `text/html`, since it has no body. Today it counts as a web page, and traces pause for a minute. Start with a test of such a 204. A web page with status 200 stays refused.
865. Keep the address of a collector on one line, so the address saved and the address used are the same. The address parser drops line breaks and tabs inside it.

## Reload application

866. Let a touch or a pen press the place where Reload application stood without a movement first. The place takes no press until the pointer moves off it or presses elsewhere, so a later tap on the same spot can stay ignored.
867. Test Enter on Reload application followed by a click on the reopened header's link. The test covers a click on the button followed by Enter on the link.

## Accounts of a provider

868. Send the account the page showed with Try again on a refused search. Today the search runs on the account that is the default at the press.
869. Remove the encrypted values of a deleted Codex account from the disk when the rewrite of their file fails and the app quits before the next save.
870. Take a removed custom model off the favourites after two quick removals too (`forget` in `CustomModelsRow.tsx`).
871. Keep Settings where the person scrolled it when the app opens another agent's page (`useInView` in `ProvidersPanel.tsx`).
872. Same as 1297.
873. Give the choices of "Read out by itself" a neater shape at 960 px. The third stands alone on a second line, with an empty space beside it (council on #526).

## The phone app

768. Close a sheet by a swipe down or a press on the shaded page over it.
769. Keep the search and the + of Applications in reach in a long list.
770. Tell a link from letters of another script that follow it with no space, as in a Japanese text. The phone's Paste takes them as part of the link today, since an address can hold them too.
771. Hide Android's tab bar while the keyboard is open. It stands over the keyboard today and takes a part of the list from a search.
772. Check a long list of applications after the connection breaks while the computer sends it. A change between batches can hide a row until the next refresh.
773. Check day headings after Android wakes and waiting times after the computer's clock changes. The phone can keep an old time until it connects again.
774. Check Paste with direction marks and with punctuation that belongs to the link. The phone's own Paste menu can give a different result.
775. Stop the pause of a report's text check when the person presses Open on GitHub. The two checks can overlap, and then the press says "Read the lines above first" a moment before those lines show. Start with a test in which the first check is slow.
776. Say nothing of a check in the background that fails after the person changed the report. Today its late failure can say that GitHub was not opened, though nobody pressed Open.
777. Find a company's short Arabic name in a report as a whole word only. Today it also matches inside a longer word, so the app warns too often.
778. Measure how long an Arabic report can be when GitHub asks the person to sign in first, as its sign-in page may encode the address again and lose the text. Copy report still holds all of it.
779. Count the switches of the first version in the check that a comparison of two CVs is still current. Today a change made on a phone while the comparison is open goes unnoticed when the person keeps that version.
780. Refuse a Codex reasoning level that the list of models no longer has when two models tailor a CV, as a model that left the list is refused.
781. Compare an approved CV with a plain copy of its application when the profile changed after the approval. Today the two count as alike, so no comparison is offered.
782. Count the saved switches before the card says that both models made the same version and offers to delete the copy, and check again as the copy is deleted. Today a copy with other changes switched off is offered too, and those choices go with it.

## Names and letters that stay with the person

810. Give the agent a name marked "(同身份证)" in Chinese. It counts as one "as on the ID" only with 一致, 相同 or 相符 after it now.
811. The letter "ə" is done with 1200. A list with no name after a birth date also stays with the person where a place in it holds a word that is a month in some language, as "Mar del Plata" and "Nam Định" do, or ends as a Chinese date does.
812. Take the question of a list with no name after a birth date from its first option in a `select` that shows several lines too. Only a list that shows one line does now.

## A name as on a card

862. Decide whether a name asked for as on a card of no kind, as in "Nom comme sur la carte", is the person's in every language. The guard's words name such a card in Arabic now.

## Settings and the check of a screen

874. Line up the controls of the Codex sign-in when they wrap in a narrow Settings (`SettingsRow.tsx`, council on #526).
875. Read a clip in pixels right on a part that is scaled too. The check of a screen takes the clip at full size there (`textRuns` in `page-facts.ts`, council on #526).

## Tests

876. Give the speed test "many marks inside a hint" (`packages/browser-engine/tests/answer-words.test.ts`) more room, or measure it another way. In a coverage run on GitHub it once took 71.1 ms of processor time where 68 was allowed (#528). Two tests of `elements-under.test.ts` there, on long pages of bare numbers and of one field, once took 1 and 3 percent more than their limit too (#656). Outside coverage, in the required check, the first one once took 51 times its fixed job where 45 is allowed (#673).
877. Test that a CV approval undoes its work when the record can't be written. The two tests named for it, in `cv-approval.test.ts` and `cv-approval-own.test.ts`, stop before anything is written (council on #528).
878. Make the `ac_qa_lookup` tests that read a slow question hold on a slow computer (`person-only.test.ts` and `person-reader.test.ts`). Two failed once on GitHub, and one on `main` before them, when the lookup passed the 5 s the app gives it. It takes about 1.1 s on the owner's computer.
879. Done. An option with a Latin "i" in a Cyrillic word, such as "Ваше мiсто", is read as in a field's words, in a list the page draws and in a list with no name after a birth date. One that is odd for another reason, such as "ВIС", stays the person's, and so does one that reads as private. "Надiслати" counts as a word that sends.
880. Done. When a provider's own tool fails, in an import or a run, the page says at which step it stopped, in words that hold nothing of the person's.
881. Done. The sidebar shows how many applications need the person, that the agent works, and that the AI for new applications is missing or signed out.
882. Done. The agent picked in the message box starts new applications and CV imports too, a new application's page has the agent menu, and Settings picks no agent any more.
883. Done, on the desktop. "Build it with the agent" makes a CV from a page the person opens and says is theirs, a file or their answers, through the import's review, and then asks what is missing. The task was: build the CV with the agent: it asks before it reads the person's own LinkedIn, puts what it finds through the import's review, and asks for the rest, as the owner asked on 2026-12-27.
884. Step 1 of 7 done, on the desktop: the page Find jobs, Find jobs here, the list beside the browser and one yes for up to ten jobs. Find jobs on any page, as the owner asked on 2026-12-27: the person opens a site with jobs, such as LinkedIn, and asks the agent to look there for what fits them. The agent asks what to filter by, reads the list in the tab the person watches, and shows the jobs with why each one fits. The ones the person ticks each become an application of that job search and go into the waiting line.

## The walk of 2026-12-27 through every screen

885. Done. A CV import goes on while the person is on another page and comes back as it is, with every change in its review. A quit asks before it loses one.
886. Done. The row of an application whose agent stopped says "Agent stopped" in the sidebar and the Applications list, under Needs you.
887. Done. An entry kept out of CVs has "Open My profile", and an end whose words ask for a new application has "Start a new application". The agent menu, the CV card and the import link to the page of Settings or My profile that their words name.
888. Done. Once its page closed with the app, the ready card says so, and that the site may have kept some of what was filled in. "Open the form's page" opens it with nothing filled in, and "Fill the form again" has the agent fill it and stop before Submit. Neither happens without a press, and no fill is offered once a form may have been sent.
889. Done. The phone's card of a stopped run has its next step: a button that opens the sheet for a job link, the time a usage limit resets, or where on the computer to sign in.
890. Done. The "+" beside the browser's tabs opens an empty tab of the person's own, by a press or `mod+T`, and "No page open" has a button for the job's page, or its form's once that is the next step (`EmptyPane.tsx`, `next-page.ts`).
891. Done. Try again stands beside each page or menu that could not be read (`ReadFailed.tsx`), and no such text asks for a restart. The two rows in the providers' settings (`LimitRow.tsx`, `ToolSetupRows.tsx`) still ask to open the page again.
892. Done. "The agent stopped before it finished" ends the feed after such a turn, with Continue.
893. Done. Once a form may have been sent, "Mark as applied" is the one main action, and the ready card is a quiet record titled "What was filled in".
894. Done on the computer: the line and the strip over the message box link to each application that holds a page. The phone's `LineCard.tsx` is left.
895. Let the person read a posting before Start in Employers, and open the posting from the record of an application (`EmployerJobs.tsx`, `Record.tsx`).
896. Done. A saved import opens the new CV with the way to a new application and to My profile, and an empty My profile offers Add CV.
897. Done. A pin, snooze, settle, move or follow-up day that can't be saved is named in a line over the page with Try again, from the record and from the row menu alike (`save-failure.ts`).
898. Take up the smaller flaws of that walk: Send off with no reason for an agent that can't search, no reason beside Phones when access is off, profile names that aren't links, lines in the feed with no button, and links written as text.
899. Say what a message sent at a ready form waits for. It stands in the queue with no reason now (B24 of that walk).
900. Done. The phone's live page has the room: one slim line while it is not connected, the company in its title, the site on one line, and only buttons that can do something.
901. Done. A CV added from an application leads back to it once saved, and the application says that there is a CV now.
902. Done. An application that waits for a CV says "Needs you" in its header, and its row says "Add a CV".
903. Done. The card is titled "What was filled in" once the application is sent, and has no button.
904. Say on the site card that many employers use an outside service for their forms, and what each answer leads to, on both apps. The owner approves the words.
905. Done. The phone's live page has the site card's two answers under a page of that site.
906. Leave no blank first tab beside a page opened in an application that had no tab yet (`asked-site-ipc.ts`, `openSearchLink`).
907. Keep a page opened from a site card on a phone that only looks at it, when the person at the computer goes to another application. It stays only while the phone holds it now (`closeOtherSources` in `child-tabs.ts`).
908. Keep "Needs you" after Hand back of the agent's own tab on the phone while the site card still waits (`handBack` in `fill.ts`).
909. Done on the computer: the record that Mark as applied opens says once where the application is and what comes next. The phone is left.
910. Done. A form the person sends on the page they opened from the site card counts for its application.
911. Name the field that is too long or has too many lines when Save of a CV import refuses it. The notice says to press Save again, which can't work then (`import-review.ts`, `ImportScreen.tsx`).
912. Check where a page from the site card or the search ends up when its address redirects, as the agent's own moves do. The first address alone is checked now (`openSource` in `tab.ts`).
913. Show the pages of an application that got the set of tabs of another one once more than five sets are open (`onShow` in `kept-tabs.ts`).
914. Try again when Open page is pressed and the tab it opened failed to load. It shows the failed tab now, whose Reload does it (`asked-site-ipc.ts`).
915. Show the number of tabs in the tabs' button of the phone's live page. Its three sheets read as layers of a map (`AddressBar.tsx`).
916. Leave the page more room at large text on the phone's live page, where the bar at the bottom takes over a third of the screen, and let the icons there grow as DESIGN.md says (`AskSite.tsx`, `IconButton.tsx`).
917. Say on the phone's live page whether Take control can stop the agent. While it only reads a job, the computer refuses the press, and the phone says to try again (`#free` in `phone-live.ts`).
918. Done. The runs were on the Mac's four small cores, where a hidden tab draws a tenth of the pictures. On all cores the ten runs pass. Find why three runs of `phone-turns.e2e.ts` fail on the Mac used here since after 2026-12-24: `takes` and `frame-sites` get few or no pictures of a hidden tab, and `typed-sends` hangs or differs. They fail with the code that passed that evening too (724aac008), on the same Electron.
919. Say "http" in the address bar of the phone's live page when a site has no encryption (`splitAddress` in `address.ts`).
920. Send the address of the page inside each picture of a tab, so that the phone never labels a first picture that is already old with the next address (`phone-seat.ts`, `live-tab.ts`).
921. Show a form that the opened page tries to send with no press of the person's. It is cancelled with no line now, as no application holds it (`heldFor` in `held-tabs.ts`).
922. Done. `ats-fill.e2e.ts` runs in four parts, each on a form of its own, with every act and every expected answer it had. A read of its page took about 50% longer than on 2026-12-24, mostly as it looked for the heading over an ID's fields up to twelve times. It now looks once for each text.
923. Done. The card becomes one line with no buttons once the posting closed.
924. Keep the mark of the site card's page on the agent's own tab through Archive and Undo, or a move back to work. A form sent there then asks with Mark as applied where the move could happen by itself (`returns` in `job-readers.ts`).
925. Have Open page pass over a tab of another application that shows the same address, such as its popup or a page a phone holds (`serveAskedSite` in `asked-site-ipc.ts`).
926. Let a "Not this site" pressed between the site's receipt and the kept move stop the move to Applied (`moves` in `sent-forms.ts`).
927. Show a form that an opened page sends more than five seconds after the press. It is cancelled with no line now, as with no press at all (Next 921, `heldFor` in `held-tabs.ts`).
928. Give the browser's tabs back to an application whose page they still show, when another one had them and left work without opening a page there. A page opened from its site card closes there as the person leaves, with what they typed (`persons` in `kept-tabs.ts` binds nothing then). Seen by reading only, and rare.
929. Start the next application in the line as the person goes from an opened page to the first tab beside it without closing it. That makes room too, and only a close wakes the line now (`told` in `tabs-told.ts`).
930. Show the page that Open page opens in tabs whose first page is still another application's. With six sets of tabs open, that one stays out of sight, so the press seems to do nothing (`persons` and `onShow` in `kept-tabs.ts`).
931. Let go of an opened page as the person answers "Not this site". It holds its place until they close it or the application leaves work (`keepsAsked` in `tab-owners.ts`).
932. Count only a press on the very page of the site card as use of it. A press on an earlier page of the same tab counts too, so the page can hold a place for nothing (`personUsed` in `tab-owners.ts`).
933. Close a popup of the agent's own tab as another application gets those tabs. It stays beside the other one's pages (`closeOtherSources` in `child-tabs.ts` closes only pages opened to look at).
934. Bind tabs of nobody's to the application the person opens a page in. Until then another application's turn can take them and close that page (`persons` in `kept-tabs.ts` binds only spare and new tabs).
935. Keep an address the person typed over an opened page as those tabs pass to another application. A delete leaves it, and the next application then closes it with the other opened pages (`closeOtherSources` in `child-tabs.ts`).
936. Go on to the other pages of a deleted application when emptying the first tab fails, and tell the person when one of its pages stays open. One failure ends the round now (`closePages` in `job-delete.ts`).
937. Close a page opened from the site card when its application is deleted while that page waits for its first load. The tab stays open now, as `ownPage` knows no page of it yet (`beforeFirstPage`).
938. Read more jobs of a list that loads them by POST. It stops at the first page, as the guard holds that request.
939. Done. Forget the agent's last read of a page as its turn ends and as the page is destroyed. The reader keeps that text, from before the private values are hidden, until the page loads another one or another reader opens (`state.seen` in `snapshot.ts`, `now` in `job-readers.ts`). It stays in memory alone. Test it with Hand back and with a form held for Send it.
940. Show a change of a CV made on the phone on the computer's CVs page while that window is in front. It shows once the window comes back to the front or the page is opened again.
941. Ask for Allow again when an update gives phones new rights, once ApplyCalm has a release. A phone allowed before now gets the calls on CVs without another question.
942. Done. The X on the first tab closes its page and leaves an empty tab, asks first once a form was started, and says on hover what to do while the agent works there or a form waits for Send it (`page-closing.ts`, `job-page-close.ts`).
943. Keep the phone's line that a CV changed on the computer through a lost connection. After a reconnect only the boxes named "On your computer now" are left (`CvPinned.tsx`, `follow` in `open-cv.ts`).
944. Ask nothing about unsaved changes on the phone while a CV's save is on its way. The way back asks to discard them then (`Leaving` in `CvEdit.tsx`).
945. Say on the phone why a Word file can't be shown beside the choice of the file employers get. "See your file" is left out there with no reason (`SentFile.tsx`).
946. Drop the small pictures of the phone's CVs tab as the connection comes back. One of a CV that changed meanwhile stays until the person leaves the tab (`cv-covers.ts`).
947. Show no clash on the phone for two orders of a CV's skills that print the same. The computer keeps an order only where it differs from the entries' (`merged` in `cv-draft.ts`).
948. Done. The phone's forms of a CV and of My profile have Use the computer's version when it changed on the computer, which asks before what the person typed goes (`Clash.tsx`).
949. Clear the sidebar's warning of a signed-out AI also when the person stopped a run in which the AI had answered. A tool that is signed out can write words too, so the run's words alone don't tell (`told-by-runs.ts`).
950. Say "Try again" on the phone once a CV was added to an application that waited for one. The phone still says that a CV is missing (`endedOf` in `phone-job.ts`).
951. Give the command line a word for an application that goes on by itself at its limit's reset. It says "Waits its turn" now, as its answer has no field for the time. Once such a wait lapsed, `start --wait` ends with the old failure, and has to say that the app asks before it goes on (`command/stage.ts`).
952. Count a failure as told at the start of the app while its application still waits for a limit's reset. When the person calls that wait off after a restart, a notification tells them of the old failure again (`oldNews` in `notices.ts`).
953. Done. Say on the "Site" chip of an application that the person took back their yes in Settings. It reads "Confirm site" then, and the row asks for the same (`live-portal.ts`, `attention.ts`).
954. Say on its row that an application waits for Continue after a turn that ended without asking anything. The feed and the phone say it, and the row shows its age alone (`live-stands.ts`, `nextStep` in core's `next-step.ts`).
955. Say the next step beside each name in the "no room" list, so the person knows which one to finish first (`RoomHolders.tsx`).
956. Shorten "Fill the form again" and "Open the form's page", so the two buttons share a row in a narrow pane (`ReadyActions.tsx`).
957. Say on the phone's page of an application that its form is to be filled again on the computer. The phone's lists say it, and the page itself only says to go on there (`waits.ts`, `head-line.ts`).

The numbers from 958 to 962 are left for other branches.

963. Give the first read after Hand back something to compare with. The turn before forgot its read (Next 939), so on a page that blocks its fields for a moment that read waits less for them (`lostRef` in `settled.ts`), and it can show filled values as hidden. The next read is right again.
964. Say that a saved pick was kept when only the reading of the settings after it fails. The menu says that it was not saved now (`keptPick` in `kept-pick.ts`).
965. Undo or tell of an application's new agent when the settings can't be written after it. The application has the pick then, and new applications keep the one before (`pickAgent` in `job-agent.ts`).
966. Keep the tab with the agent after Hand back when the page only connects again by itself. Each time it does, the tab goes back to the person, as it does for a request the page repeats.
967. Say on the phone's CV card why it asks again though the person chose a CV in Find jobs. The computer's card says that the CV is gone, that it changed or which wish has a gap (`AsksAgain` in `Cards.tsx`).
968. Tell of what a page sends between two acts of a turn that looks for jobs. Neither act does now. A press refused at the last look also counts to the turn's limit, though nothing was pressed (`show-more.ts`).
969. Keep the line of a held request when the page gives up a socket that was held with it. The line ends with the socket now (`held.ts`).
970. Count no list whose cards stand in a box of no height that cuts off what is in it, before a button that shows more jobs (`more-list.ts`).
971. Let a look for jobs go on by itself once its usage limit resets, as an application does. It says when the limit resets and waits for "Try again" (`find-flow.ts`, `LookNotice.tsx`).

The numbers from 972 to 979 are left for other branches.

980. Say on the application, too, which files gave no CV, when the Save of an import leads back to it. The review names them before Save, and only the note on the CVs page does after (`last-added.ts`).
981. Measure the import page also when its files were held back and when it can't be read (`cv/import/changed` and `cv/import/unread` in `measured-screens.ts`), which needs a commit of its own.
982. Ask before a quit also when a CV import holds only files or a failure. The files are quick to add again, but nothing says that they go (`loses` in `cv-import-kept.ts`).
983. Lead the person back to the CV import after "Keep ApplyCalm open" or "Keep my review", when another page was open as they quit.
984. Open the review of a CV import at its top after a long wait, whatever the page had scrolled to.
985. Say in the set-up that Skip leaves a CV import at work, and where the person finds it again.
986. Let a close of the window in the seconds while the app already quits do nothing. It hides the window or asks once more now (`window-close.ts`, `quit-ask.ts`).
987. Keep a still picture of the page behind the question "Close this page?", as More does, in place of the empty pane.
988. Done. The middle button of the mouse closes a browser tab, as in browsers, and is refused where its X is (`Tabs` in `BrowserPane.tsx`).
989. Show a sign on Try again over the page while a change is saved once more. It is off meanwhile, and a slow disk shows nothing (`SaveNotice.tsx`).
990. Let a web search for pages, and a look at a list, go on by themselves once a usage limit resets. Both wait for the person's press now, and the notice says so. An application has such a wait (`goOnAt` in `find-chosen.ts`), and a look has none (`find-flow.ts`).
991. Stop a public page from sending the tab on to an address in the person's own network, for every page the person or the agent opens. Today such a page may be asked for, though ApplyCalm never reads it or sends it to the AI (`will-redirect` in `tab.ts`).
992. Say in a list that the AI's no had no proof, and not that the posting doesn't say it. ApplyCalm counts a no as unknown when the row does not hold its words, so a job that shows its pay can say “Doesn't say” of the wish for one (`provenJobs` in `tools/find-jobs.ts`, `Facts` in `JobRows.tsx`).
993. Let Stop end a listed page also while its new tab sets up its colours. It takes effect only after that now, up to 30 seconds later (`openAddress`, `first-page.ts`).
994. Open the page of a list at the address a sign-in led to. “Open the page” goes to the address that was listed, where the site may ask to sign in once more (`page_url`, `find-sign-in.ts`).
995. Say why a change of an application could not be saved where the app knows it, as with a full disk or a status that changed meanwhile (`save-failure.ts`).
996. Let a screen reader hear "Saved" also while the sidebar offers an undo (`UndoVoice.tsx`).
997. Keep the first browser tab empty when an address typed there turns out a download. It counts as a tab with a page from then on (`tab.ts`).
998. Close an error page and a crashed page with no question. The form they stand in for is gone (`page-started.ts`).
999. Say so over the page when a status moved on the record can't be saved, as the other changes there do (`onMove` in `ApplicationsScreen.tsx`).
1000. Let the readers of other applications go on while a press for a list waits for its page. They wait up to six seconds now (`find-more.ts`, `job-readers.ts`).
1001. Count only the list's own “Show more” as a way on. One in a column of filters counts too now (`more-controls.ts`).
1002. Let “Read 40 more” go on after a Stop between opening the next page and noting it. It is refused now until the person presses “Open the page” (`find-reads.ts`).
1003. Keep “No new jobs” on show after the question about the AI's provider. The question takes its place now (`find-flow.ts`).
1004. Press a list's own way on without naming the page's parts anew for the reader of an application that stands on the same page (`pressesMore`, `find-more.ts`).
1005. Let Stop end a slow read of a list's page at once. It waits for that read now, up to 20 seconds (`readList`, `find-page.ts`).

The numbers from 1006 to 1009 are left for other branches.

1010. Done. A form begun in the browser of a new application keeps its tabs from another application's turn while it shows (`isFree` in `kept-tabs.ts`).
1011. Tell the agent why its link opened no tab when ten are open. The tabs the person opened with the plus count toward the ten, and the agent hears nothing of that (`isFull` in `tab-views.ts`, `opened` in `tab.ts`).
1012. Mark the agent's tab in the strip, so the person sees which one it works in without reading the driving mark (`Tabs` in `BrowserPane.tsx`).
1013. Show that a full strip of tabs goes on past its edge, with a fade or arrows (`Tabs` in `BrowserPane.tsx`).
1014. Keep room for the message under a button of an empty browser tab, so the button stays where it is as the message comes (`EmptyPane.tsx`).

The numbers from 1015 to 1039 are left for other branches.

1040. Let an untouched page close with no question after the agent pressed a link that led there. The mark of a started form can land on that page (`job-fill.ts`).
1041. Answer that the page moved when another address opens in the first tab while its X closes it. The answer is that it closed now (`job-page-close.ts`).
1042. Keep the focus on show after the Try again of a failed save. It can go to a row of the hidden sidebar and is lost there (`focus-after.ts`).
1043. Lead the Undo of a move that was tried again to the search of now. It keeps the search from before the first try (`move-items.ts`, `ApplicationsScreen.tsx`).
1044. Dim the X of a new application's page as its request starts. It does so only once it is pressed now (`page-closing.ts`, `on-their-way.ts`).
1045. Leave a fill in the waiting line when the close of the first tab fails. The line has lost it by then (`barMoved` in `job-page-close.ts`).
1046. Keep the newer Try again when the same change of one application runs twice at once. The older one's answer can take it away (`save-failure.ts`).
1047. Done. A test's folder in the computer's temp folder goes as the test ends (`tempFolder` in `apps/desktop/tests/temp-folder.ts`), and `checks/temp-folders.ts` refuses a test file that removes none.
1048. Done. A tab of the person's own whose first page did not open counts as a page, so another application's turn no longer closes it (`isBlank` in `tabs-told.ts`).
1049. Done. Hand back is in the toolbar when the agent's page crashed and then did not open again. It stood nowhere before (`hand-back-place.ts`).
1050. Done. A late answer about an address changes nothing in the tab the person went to since. It could take that tab's red line or typed text away before (`whileAt` in `address-draft.ts`).
1051. Done. A tab that opens by the plus or its key leaves the focus where the person went meanwhile (`open` in `page-closing.ts`).
1052. Done. A form the page sends to a new window with no press of the person's is held in a tab of its own also with ten tabs open, and its line offers Send it. That is the one tab past the ten. Nothing else opens there, and a second such form, sent while eleven are open, is stopped as before (`isFull` in `tab-views.ts`, `opened` in `tab.ts`).
1053. Take the answer of the address sent last when a person sends two in one tab before the first is answered (`send` in `LiveAddress.tsx`).
1054. Count a tab of the person's own that crashed before its first page showed as a page, so another application's turn doesn't close it (`isBlank` in `tabs-told.ts`).

The numbers from 1055 to 1059 are left for other branches.

1060. Follow a job board's redirect link to the employer when the page asks whether the job led there. Real boards link to a page of their own that sends on, so an employer's address stands among the doubtful ones now (`asked-link.ts`, `led-hosts.ts`). First of the lines up to 1066.
1061. Say how many pages away from the job's own link still counts as a page of the job. Any page the agent read counts now (`asked-link.ts`).
1062. Keep the hosts the job's pages led to over a restart. A card asked after it misses those read before (`led-hosts.ts`).
1063. Say at the row of an address that its page failed to load after it opened. Only the browser pane says so now (`use-opens.ts`).
1064. Line up the buttons of a doubtful address in Arabic with those of the other addresses, on one grid (`AddressRow.tsx`).
1065. Say the title of an application once on Your turn. A CV card and a ready card have it three times (`TurnJob.tsx`).
1066. Lead back to Your turn after a sign-in or another step in the application, and keep the ticks of the addresses when the person leaves the page (`TurnScreen.tsx`).

The numbers from 1067 to 1079 are left for other branches.

1080. Let the person correct the full name, the email and the summary in the review of a CV built with the agent. Its Save takes only the offered choices for a contact detail and the summary as the text says it (`cv-import-save.ts`), so they correct it on My profile and on the CV afterwards.
1081. Tell two people apart whose addresses share a part, as `/people/engineering/alice` and `/people/engineering/bob`. The yes to one page about the person holds for the other now, as `/in/rana/details/…` has to stay one person (`personIn` in `private-page.ts`).
1082. Done. A line that an import of files adds to a job kept out of CVs is kept in My profile alone. The review says so above the line, the new CV shows neither the job nor the line, and the file itself goes to no employer until the person chooses it (`saveEntries` in `cv-import-save.ts`).

The numbers from 1083 to 1099 are left for other branches.

1100. Done. Look again at a search: one press opens every page it was read from, reads each until it shows jobs from before, and says how many are new. A no is remembered, a job on two sites is one row, and a job with an application says so by any of its links (step 3 of Next 884).
1101. Give a job that joined a refused one of its own site a row of its own once the person takes the no back. It stays a second address of that row now (`twinOf` in `found-jobs.ts`).
1102. Say of a list on an address in the person's own network that Look again opens public sites only. It says to check the internet connection now (`offWeb` in `find-open.ts`).
1103. Keep the posting the person looks at on show when the next page of a look again is in another browser profile. The pane goes to the tabs of that profile now (`standsIn` in `find-tabs.ts`).
1104. Say on a page's row under Pages why the reading of its list stopped early, once a look again came to a later page. Only the last page's reason is told now (`PageRow.tsx`).

The numbers from 1105 to 1119 are left for other branches.

1120. Done. The desktop's forms of My profile and their Remove name the mark of what they were opened on, so one left open there saves nothing over a change from the phone (`profile-changes.ts`, `use-row-form.tsx`).
1121. Done. A job, a study or a certification whose form is saved keeps the month of each date whose year the person left as shown. A year they changed is saved as typed, and an end they took away or set to now is gone. A phone and another computer save through the same code (`keptDate` in `profile-view.ts`).
1122. Done. The phone's form of a CV keeps what the person typed when that CV is removed on the computer meanwhile (`open-cv.ts`).
1123. Read the phone's open CVs and forms with one shared class. `OpenCv` and `OpenForm` read, press and tell of a press in the same way (`open-cv.ts`, `open-form.ts`).
1124. Say on the desktop's forms of My profile, too, that a change ended the use of the person's own file for the CVs that print it. The answer to a save names them, and only the phone tells (`profile-changes.ts`).
1125. Name the CVs whose own file stopped going to employers also for a save or a removal whose answer was lost. The phone finds the change on the computer and says that it is saved, and no more (`#finish` in `open-form.ts`).

The numbers from 1126 to 1129 are left for other branches.

1130. Done. A page the person opened from a site card and typed in comes back with Undo of an archive, wherever they are by then. It closes a minute after the archive, or as another application gets its tabs once no other set is free (`undo-pages.ts`).
1131. Done. The windows that pages of an archived application's first tab opened close as another application gets the tabs, unless the person typed something there (`child-tabs.ts`).
1132. Done. The pages in the tabs an archived application's person opened with the plus close a minute after the archive, and so do the windows its pages opened. Undo within that minute brings them back (`undo-pages.ts`).
1133. Have the room of the line count only the tabs that can make way. It counts free ones with another page beside the first, which never do, so a seventh set can open and stay (`kept-tabs.ts`).
1134. Done. A save on one of the app's connections to its file no longer freezes the app for five seconds and fails while another connection saves. Every transaction runs from its start to its end with nothing let in between (`connection` in `storage.ts`).
1135. Have a check refuse a transaction that waits for a promise. Only a comment does now, and no code waits there today (`connection` in `storage.ts`). The callers that still keep their fiber from giving way around a transaction alone need that no more.
1136. Close a window that a page opened before its set of tabs had an application as the set passes on. It is of no application, so it never goes (`child-tabs.ts`).
1137. Bring a window with something typed, which stayed in another application's strip, back to its own application's with Undo. It is its own again then, but stands in that strip until the person closes it.
1138. Done. A tab from the plus with something typed in it stays while the person is at its application, also in Settings or My profile and with another tab in front. Another application that starts takes other tabs, and the tab closes once the person opens another application or deletes this one (`heldFor` in `undo-pages.ts`).
1139. Give a window opened from a site card's page after the archive a minute of its own, and look at each site card's page by itself. One the person used keeps every one of the set (`undo-pages.ts`).
1140. Don't count a list as seen while the dialog that starts its jobs lies over it, as a look may end meanwhile (`useSeesLook` in `visits.ts`, `LookPane.tsx`).
1141. Take the place of an application that names none from the newest list that has its address. It comes from the oldest now (`applied` in `found-jobs.ts`).

The numbers from 1142 to 1149 are left for other branches.

1150. Done. Your turn asks a question that several forms share once and uses one answer in those the person leaves ticked. Forms with one result share a line, and one that failed has its own Try again (`same-question.ts`, `Questions.tsx`).
1151. Ask the same question once on the phone too. It needs the read of the open questions in the phone's calls, a card with the employers' ticks, and the answer sent for each application (`phone-calls.ts`, `NeedsYou.tsx`).
1152. Let one answer with files go to several forms. Files stay on a form's own card now, as each application has its own limits and its own yes to a site (`shared-drafts.ts`).
1153. Keep one saved answer for a question that forms write with other marks, as "What is your notice period?" and the same with a star. Saved answers keeps two when the person saves both, as it compares the words with their marks (`saveAnswer` in `questions.ts`).
1154. Have the agent say when a field takes several choices. `ac_ask_user` gives no choices for one, so Your turn can't tell it from free text and joins it with a free text question of the same words. That changes a tool's definition, which the owner reads (`packages/harness-bridge/src/tools/`, `same-question.ts`).

The numbers from 1155 to 1159 are left for other branches.

1160. Done. The phone makes a new CV from a PDF or Word file on it: the computer's AI reads the file, and the person checks all it found on the phone before anything is saved ([ARCHITECTURE §8](../ARCHITECTURE.md), the owner's yes of 2026-12-31). No real phone has run it yet.
1161. Mark a CV in the phone's list while a file is on its way to it. Its own page and the page of each other CV say so now, and the list doesn't (`CvRow.tsx`, `FileWay` in `cv-file.ts`).
1162. Say that nobody knows whether a file from the phone arrived, where the phone could not make its hash and the last answer was lost. The phone then goes by the file's name and the change of the CV, which another file with that name fits too (`open-cv.ts`).
1163. Stop the copy that the phone's app makes on Android once it is over 10 MB. An app that gives no size, or too small a one, has the whole file copied before it is refused (`pick-file.ts`).

The numbers from 1164 to 1169 are left for other branches.

1170. Done. The new jobs of followed employers go through the list of Find jobs, at one press that asks whose to compare and says who gets them. A job has one standing there and on the employers' page, and a row can follow its employer, with an undo (`find-followed.ts`, `job-standing.ts`).
1171. Get what a job on Greenhouse says beside its title and place. Its public list gives those two alone, so the comparison knows less of it than of one on Lever or Ashby. The same list with `content=true` has the words, and is much longer (`job-systems.ts`).
1172. Put the press that compares new jobs on the page of followed employers too. It starts from Find jobs alone now (`EmployersScreen.tsx`).
1173. Name the new jobs in the dialog that compares them, by their titles under each employer. It gives their number alone (`FollowedDialog.tsx`).
1174. Leave out the empty browser beside a list that needs no address, as that of followed employers before a page was read into it (`ListScreen.tsx`).
1175. Give the button that follows an employer another icon than the one of a feed (`JobRows.tsx`).
1176. Close an employer's own posting on the page of followed employers when the person applied to it on a job site, also where no list has a row that joins the two. The name tells it in a list alone now (`job-standing.ts`).
1177. Give Greenhouse's form inside an employer's own page (`embed/job_app?for=…&token=…`) its place, so an application there counts for the job everywhere (`job-systems.ts`).
1178. Three small faults in the followed employers of Find jobs. The undo of one follow clears the line of another follow made while it ran (`JustFollowed.tsx`). A look again whose pages and employers both gave jobs says in one number how many are new, and names the employers' part nowhere (`LookedAgain.tsx`). The press that asks whose jobs to compare can be used while another press on the list is still being answered, and then does nothing (`FollowedAsk.tsx`).
1179. Two rare faults in the jobs of followed employers. A start of one job from the employers' page and from a list within the same moment can make two applications (`job-scout.ts`). A quoted value of a tag that holds the text `<script` hides the words of the posting after it (`posting-words.ts`).
1180. Done. Find jobs on the phone: an allowed phone shows each search with its jobs, looks again, says no to a job, opens its address in the phone's browser and starts up to ten jobs with the desktop's one yes (`phone-find.ts`, `apps/mobile/src/finds`).
1181. Keep which phone gave the yes to a job, so that a removed phone's application does not go on by itself after a usage limit once ApplyCalm was restarted. Only the running app knows it now (`find-chosen.ts`), as `chosen_jobs` has no such column.
1182. Let the phone change what a list is sorted by, answer its question on a fact and read up to 40 more. It shows the filters and sends the person to the computer now (`LookTop.tsx`).
1183. Confirm several employers' addresses with one yes on the phone, with the doubtful ones apart, as Your turn does on the desktop. The phone answers them one application at a time now.
1184. Send the employer's name of a found job along as its application starts. Ten jobs started at once are ten rows called "New application" until the agent has read each page. It is so on the desktop too (`find-chosen.ts`).
1185. Let the phone compare the new jobs of followed employers with the profile. It shows their list, says no and starts jobs there, and Look again reads that list's pages alone, while the press that asks whose jobs to compare is at the computer (`phone-find.ts`, `FollowedDialog.tsx`).
1186. Have the phone say only what its own press did once the answer to a start was lost. It counts each chosen job that has an application by then, also one started at the computer or on another phone meanwhile (`told.ts`). A dismissal whose job is no longer among the 300 the phone gets reads as one that did not arrive.
1187. Tell the page and stop a phone's look also when the connection of a phone breaks at the very moment the person removes it. The refusal then fails and the change is told to nobody, though the phone is removed (`phone-guests.ts`). The look ends at its next page.
1188. Say on a provider's own row in Settings that one of its accounts updates the same program (#652).
1189. Keep the agent picker open when a pick fails to save just after Done. The button then shows the agent from before and nothing says why (`PickerFoot.tsx`). Escape does the same, on `main` too.
1190. Say which model is Codex's own in the smallest window, where a row of the agent picker has no room for the note "default" (`AgentRow.tsx`). A screen reader hears it.
1191. Decide what a star on Codex's default model means once Codex has another default. A pick of that starred row follows Codex while the model is the default (`changeFor` in `picker-models.ts`). The star itself keeps the model's name (`starred-models.ts`), so later the same row picks the old model by its name.
1192. Leave the agent picker's list where the person scrolled it when the window is resized or a pick is refused. The list goes back to the picked row then (`usePickedInSight` in `AgentList.tsx`).
1193. Pick a day also in a calendar that opens only as its box or a button beside it is pressed, and in one the page draws inside the label of its box, as react-datepicker does in a label around it, whose words then read as the box's name. The agent leaves both to the person since 2026-12-29. One whose month changes by arrows alone is picked in since 2027-01-02, where the page's own words and marks prove the arrows. It leaves one that has another button than today, clear and close to the person, as jQuery UI's row with "Done", one whose arrows stand among its days, and one whose days stand in no seven columns. A picked day whose page goes to another address by itself is told as not kept, as `untilLeft` in `held-step.ts` ends before the day is read back. A page whose own click handler computes for more than five seconds before it sends outlasts the hold of a press. What a page sends more than a quarter of a second after a slow answer came meets only the looser hold of the step after it, in every pick of the agent.
1194. Close a calendar that stays open once its read-only date box is left again, as one does that closes only on a press outside it (`open-box.ts`). It can lie over a button the agent presses next, which then fails and goes to the person. A box that gives the focus away as it gets it, to its calendar or to nothing, is told to the agent as one a notice keeps the keyboard from, which could name the calendar. No saved form shows either yet. A page can also give its box the focus back as it is left, and the agent hears `read_only` all the same. A calendar that still stands open after the person picked their birth date in it may show the agent the year, the month and the marked day (`hideValues` in `values-page.ts`).
1195. Say what happened when a form that waits stopped the typing itself. The agent hears "The act is done" then, and "the answer you ticked or chose" (`PAGE_POSTED`, `POSTED_HANDED_OVER` and `NOT_KEPT` in `browser.ts`), though no text went in. They are words of a tool, so a task of their own.
1196. Done.
1197. Close a file chooser that comes late. A page that opens one up to five seconds after a press on Next, once ApplyCalm no longer listens for it, could still show the computer's file dialog. The comment on `withNoDialog` in `step.ts` is also wrong: Playwright tells the page nothing when nobody answers a chooser. `leaveClosed` keeps the choosers' handles too.
1198. Judge the text next to an upload button, as "Passport copy" in a paragraph above "Choose file". The guard reads the button's name, the names of the groups around it and the field's own words, but no plain text beside it.
1199. Start no hold on a tab the person has just taken. `heldChange` in `held-step.ts` starts the hold and reads the page before it looks at who has the tab, so a press of the person's in that moment leaves a hold of up to 15 seconds on their page. It holds only what carries the form, or what a pick may send.
1200. Done. The agent fills a form in Azerbaijani. The guard takes its letter "ə" for one like any other, this one alone, as the owner chose on 2027-01-02. A word of a private field or of a button in English or another language with an "ə" in it, as "Pəssport", "Səbmit" or "Enviər", stays odd (`guard/schwa.ts`).
1201. Look at the file once more just before it goes in. An upload by a button takes five seconds or more after its path was resolved, and a program that can write in the application's folder could swap the file for a link meanwhile. The locked agent has no such program.
1202. Read the agent's words for a name box as on an ID in more cases. A box as "Name laut Personalausweis", whose own words the guard does not take for private, is refused once the agent says "full name as on ID card". So is a name box with a label beside it once the agent says "name (as on ID card)". And a box whose label the read left out, as another field stands outside the block the box shares with a counter such as "0/30", is judged without that label. The first two leave the box with the person. A fourth: a box that its placeholder names goes to the agent in a group named "Issue date" or "Nomor Dokumen", as `mayAskAName` in `odd.ts` knows a number or a date only by a short name such as "Document number" or "Date".
1203. Tick a box that turns only when its drawn square is pressed, and not its words. It stays off, and the agent hears `answer_not_kept`. The council of 2027-01-02 took a second press on the square out again. Such a press needs the guard to judge it anew, a look at every choice the first press may have changed (a drawn one, one in another root, a list), and a test for a cover that lets the page's own press area through. The first half is done: of several boxes that a page draws in one block, each has the words of its own part, as with the Layui library.
1204. Done. A tick of a box with no label presses the words themselves where a star, a note in brackets, a message the page marks as one or an error on another line stands beside them. Where more words stand on the box's own line, nothing tells which of them the page listens on, so the press stays on the block around them.
1205. Judge what a style sheet writes on the label of a hidden box as words that may send, as "Submit " before "your details". The guard does so for the words beside a box with no label. For a label it looks only for the person's own fields there. What such a tick sends waits for the person, but not what a page says over a socket, and a tick by a label or an answer's button is not refused on a page that has one.
1206. Tell the agent what the browser suggests in a text field with a `<datalist>`, since a page may take only one of those texts. It hears only that the field takes any text. The suggestions need the checks a drawn list has: the private words on the list, odd characters, options that are off, and whose tab it is once they are read.
1207. Read what a `<select>` or a field with a `<datalist>` holds by the prototype, as `combobox-page.ts` does. `optionNamed` and `onlySuggests` in `options.ts` read `options`, `list` and `matches` as the page may forge them. The agent may type in such a field anyway, and the guard judges what it types.
1208. Leave a text field with a `<datalist>` to the checks of a drawn list also where only a part around it says that it has one, as `role="combobox"` with `aria-owns` does. `inList` tells it.
1209. Say that the tab is the person's when they take it while ApplyCalm looks at a list before it opens. The agent hears `only_suggests` or `no_such_option` then, and `persons_tab` only at its next act.
1210. Judge the native list of a label also where the drawn one stands in a shadow root inside that label. `retargetsOnPage` (`control.ts`) stops at the shadow root, so the native list's own marks, such as `autocomplete="bday-year"`, are not read there. It was so before pull request #578.
1211. Keep Cmd or Ctrl with Enter from sending a command that is half written, such as "/mo", while the "/" menu is open, as the "@" menu does (`holds` in `use-composer-menu.ts`, council on `/model`).
1212. Eight small points of the Word copy of a CV. An Arabic CV approved before an update of the app goes as a PDF when the update writes Word files another way, and **Show CV file** shows the PDF until a form holds the Word file (`word-copy.ts`, `cv-saved.ts`). A button whose field lists a kind ApplyCalm does not know, such as `application/vnd.apple.pages`, still gets a file it may not take (`file-types.ts`), and one that works only once takes no second file after a refusal (`file-button.ts`). The record offers no **Open the PDF** once a form holds the Word file (`Record.tsx`). A backup of an approved Arabic CV that lost its Word file is reported as whole while no form got it (`workspace-restore.ts`). A file attached to an earlier form still counts as the one a later form holds (`tracking.ts`). The brief for another agent and the pack for applying by hand name the PDF alone (`helpers.ts`, `job-pack.ts`).
1213. When a found job changes its title, take the addresses of other sites that were merged into it for the old title apart again. They stay with it now, so a job that another site still lists under the old title does not show. Seen by reading, not reproduced.
1214. Let the review of a CV built with the agent mend a job's start and end where the text writes them another way. It asks about an end nobody wrote, and shows the other dates without a way to change them.
1215. Let `/model` open its menu after words with a digit that are no amount. After "GPT-5", "5 years", "2027." or a job link with a digit in it the menu waits for `/mod`, so "/mo" and Enter sends the message. Three or more words between an amount and the slash, as in "6,000 SAR before tax /mo", still open it (`AMOUNT` in `slash-commands.ts`). The amount could have to be a word that begins with a digit or a sign of money.
1216. Take "C++17" in a CV's text as a proof of the skill "C++". It is left out and named as left out now.
1217. Tell a restarted app of an installer that still runs. Update of a provider's tool goes on when ApplyCalm quits, and the app that opens next knows nothing of it, so a second press or a turn could start beside it (`tool-installer.ts`, `tools-at-work.ts`). Reloading the window forgets a running update on the page the same way, though a press joins it. An update that did not start because the agent works with the tool could also open that application. Four small points of its page: a failed update keeps Try again after the person turns the check for newer versions off or uninstalls the tool, and the press then fails at once; a version newer than the offered one shows Update available until the check after it ends (`tool-updates.ts`); Check again in the row shows no sign while a check runs (`UpdateRow.tsx`); and a helper's 3 minutes run while it waits for an update (`locked-session.ts`). The council and the design review of the Update button found these.
1218. Type a number above 1e21 or below 1e-6 onto a slider, which the browser writes with a power of ten and the act then takes for another number, and hold `20.0` for the same answer as `20` once the person said no to it.
1219. Find out why the app sometimes shows no line, for 30 seconds, about a form that left a page slow to read. The test `"Save and exit" just after "Submit application", on a page slow to read` of `applied-forms` failed so in 1 run of 6 on a busy Mac, on `main` as well.
1220. Offer Update again when a provider's program is put back to an earlier version at the same path. It reads Updated until Settings closes (#652).
1221. Rare shapes of a drawn list the person fills still show or hide too much. An answer still shows where: only a button names it, as "Remove Cedar Trust" on a "×"; a picture in a button does; the chip is a button of HTML's own; the page announces an answer the person took out, as "option 1977, deselected."; the page draws it under its field in four words or more; it reads as a question under a group alone, as "Savings account" in "Bank details"; or a closed list box with no options tells it only by the name of a part. Hidden without need are: a prompt such as "Search..." that the page does not tie to the field, so an empty list can read as filled; a list with a button "Clear" and nothing chosen; and a message such as "Step 1 of 4" where the person picked the day "1". A short answer with a digit under a field the page marks as invalid, and an answer inside the part a page names as the field's description, may show too. From the council on lists with no name, what `askedOver` in `said-before.ts` still gets wrong: it takes a list whose input is a `textbox` or a `searchbox` as the agent's once the person picked; it takes a link that ends as a question after the answer, as "Can't find it?", for the list's own question; and it gives the person a list of the agent's whose own label has no mark, right under words such as "Your bank details stay with us." or under the label of the field before it, where a page draws that after the field. It also takes a button named by its answer, with words such as "Selected:" beside it, as the agent's; the drawn month after a day that a label ties to "Date of birth", once it shows a word such as "May"; and it gives the person a list with an unmarked label right after a birth date whose parts stand in no block of their own.
1222. Ask about a job of an imported file whose end is before its start, as the review of a CV built with the agent does. It is saved as the file has it now.
1223. Let a delete that waits for an export hold back less. The agent of the deleted application stops at once, but until the copy is done no waiting application starts, no download is kept and a first Quit waits. On a slow disk that may take minutes.
1224. Make the copy of an export whole in four rarer cases: a message with an attachment that is removed meanwhile, a CV approved meanwhile, a leftover such as `job.md.new` or `resume.….tmp` that goes into the copy, and a name in a draft that is marked as deleted although the copy still holds the application.
1225. After Submit, ask the person less often in three cases a receipt's page may show: Italian "Per problemi tecnici, contattaci", Chinese "遇到问题请联系我们", and a reference such as "Reference: 12/34" with nothing after it. Each reads as trouble or a step now, so the app asks whether the form arrived.
1226. Stop offering an entry to add in the phone's CV form once the CV holds 2,000, as the computer does now (`CvParts.tsx`). The save is refused there.
1227. Refuse, or split, a CV that grows past 2,000 entries when the answers to the agent's questions are joined to a page that is full already (`joinCv`).
1228. Keep the mark that a CV page was sent to the AI when that page is dropped, and set it only once the text goes: a question about which provider to use marks the page as sent before anything went.
1229. Three small points of followed employers. A follow right after a stop may ask for the list twice in a day, as the stop reads when it is due before it deletes the employer (`job-scout.ts`). A follow from an application's page is not among the presses a quit waits for (`under-way.ts`). The hourly rounds of kept postings and of the watched pages drop their failures (`main.ts`, `background.ts`).
1230. Let go of the page of a site card at a plain No to it alone, and when that page is taken off the list while its card waits. It stays held until another page opens or the app quits (`find-listed.ts`).
1231. Keep a download that came whole when the app cannot keep it, as on a full disk: `keep` in `downloads.ts` deletes it at the end, and it is the only copy. A `downloading` folder that is a link, or a plain file of that name, also stops `putBackKept` in core's `delete.ts`.
1232. Two small points of how turns end. `job-going.ts` keeps an application marked as going on when the first `changed` throws, and requests through `provider-answer.ts` and `job-resume.ts` do not say which requests are still waiting.
1233. Read the runs of an application once for Your turn. `asked-questions.ts` goes through them twice, which counts from some thousand applications on.
1234. Write the answers of an application to `answers.json` again after a write that failed. The file lacks the last answer until the next one goes in, though the database has it.
1235. Say on a problem the agent told of that the person opened its report on GitHub, so they don't post it twice (`ToolProblemLine.tsx`), and after Clear in that report that ApplyCalm's text comes back once it is opened again. Two such lines one after another could say once that nothing is needed. In the simple view of a run, such a line, a look at other applications or the agent's words also split the joined row of filled fields in two (`stepsOf` in `live-job.ts`).
1236. Part two phone numbers of an imported file as well. `cv-plain.ts` does it for pages and answers alone, and a short number after a slash still joins the one before it.
1237. Hold Save and Drop in the dialog of a model's price while a save runs, and say on the page when a save fails after its dialog closed. It is only in the console today. Words typed and undone during a save keep the dialog open.
1238. Bring an email or a link of an imported CV down to what its form takes. An import can keep one that is too long, which the person then has to shorten before any other change of the form is saved.
1239. Keep the model of a side chat's draft when the person types `/side` with a model of its own. The words of the draft stay, but its model goes.
1240. Say in the side chat and the model menus why a pick was not taken when only a speed was dropped. The words speak of the whole model today.
1241. On Find jobs: take the words "too long" away with Escape in the field of a chip, keep a tick that a no covered when the person ticks another job, and drop the ticks of a list whose application was deleted in the same session.
1242. Say on the phone how many jobs started over all presses, as the computer does, and close the tab of a later page of a list whose read could not be kept.
1243. On Find jobs: end the Undo of a no that failed twice, and say it when a save fails after its dialog has closed. Today the first stays ready to press and the second is told to nobody.
1244. Keep one press on "Find jobs here" from answering a later one, and mark a job as said no to only once that is saved.
1245. Tell the phone when Settings takes a site back. A phone with that application open keeps its step until it reads again.
1246. Keep why a turn stopped behind the lines of a held download and of a form that may have been sent, as it is kept behind a download, and take the step back when only the later of two confirmed sites is taken back.
1247. Name each of two failures at the end of a turn in a problem report, which now says AggregateError and gives no code, and read an aggregate that lists itself without end.
1248. Wait for the inner harness of a helper to exit before its end is told (`forced-end.ts`), and let go of what `limit-watch.ts` has seen and of a person's helpers that are all gone.
1249. Look at the files of a Codex approval once more after the yes was kept, as `packages/harness-bridge/src/codex/approvals.ts` does before it alone, and the same before `takeAgreed` in `step-asks.ts`. A no kept while the agent's wait ends is taken as unanswered by `step-asks.ts`.
1250. Keep a slow answer's line from taking the place of a newer one on Your turn, and handle a call that fails in `use-approval-answer.ts`.
1251. Look at `problemOf` in the import tool: it still puts the names of files and employers in quotes as they came, so a name with a quote in it reads as two.
1252. Say the same in the prompts of `cv-build-task.ts` as in the tool: they tell the AI to call it once, though a refused proposal is sent again.
1253. Show no success mark over a start that began no application (`finds.startedNone` on the phone), say on the desktop that a CV may have been added since, and show the numbers of a CV’s copies beside each other in the digits of the language.
1254. Give a long list of file names in an import a way to be read whole, name no file as the only one when just one was imported, and isolate the file's name in `import.fromFile`.
1255. Check what OpenCode's help says about a key against `packages/harness-bridge/src/opencode`, as Pi's was wrong.
1256. Say that Clear data or Remove ended a look for jobs. Both close the tab the look reads in, and it then says that the person went to another page. Clear data could refuse while a look reads in the profile, as it does for a turn (council on Next 610).
1257. Keep the X of a tab and a change of profile off a form that may still follow its file. Both ask `stillSending`, which misses what a page sends in the ten seconds after its last answer, where Clear data asks `mayDropForm` (council on Next 610).
1258. Name the sites that kept something without a cookie in the questions of Clear data and Remove, which read cookies alone (council on Next 610).
1259. Wake the line only once Clear data has ended. A page it closes frees its tabs, so a turn the person handed back can start in the profile, and Clear data then stops after some pages closed. It says why, and a second press works (`freed` in `job-page-close.ts`, council on Next 610).
1260. Let a late answer about a profile change nothing in its row in Settings. One that fails after a newer press shows its error there, and Clear data or Remove can open over the dialog of Rename (`tried` in `ProfileClear.tsx` and `BrowserProfiles.tsx`, council on Next 610).
1261. Say in the review that a year is too long when only spaces follow it, name no limit in the note of an entry that is not ticked, and bring the fault of a field in a closed row into view.
1262. Keep apart the drafts of two questions the agent asks in the same words while a CV is built, and take or refuse aloud a file dropped before the import is read.
1263. Show the first bullet of an ordinary achievement that equals its title in the review of a built CV, and key `CvToKeep` by more than a file's name.
1264. Let the review of an import correct a job's start as well, where the end is right and the start is wrong. It asks for the end alone.
1265. Show no year before the start in a job's heading while the person still types the end (`endIn` in `EntryDates.tsx`), and match no profile entry whose saved end is before its start to a longer one of a file.
1266. Free an import whose change fails at once: `edit(of)` in `cv-import-kept.ts` can throw before its `try`, and the import then counts as changing until the app quits.
1267. Drop the first watch of a tab whose list failed to open (`find-tabs.ts`), and let `pageOf` in `browser.ts` give no page that is destroyed.
1268. Tell equal lines apart in `WebPage.tsx` (paragraphs) and in the new skills of `ReviewFound.tsx`, which use their text alone as key.
1269. End the PDF.js worker of a page that gave no text in time (`pdf-find.ts`). It goes on after the search says that it failed.
1270. Say in the sidebar's person menu itself that a language or an appearance was not saved, and take the old error of a profile's name away as the person tries again.
1271. Keep My profile, and the CVs after a template was saved, on show when only the read after it fails, and handle a failure of `useForget` in `CustomModelsRow.tsx`.
1272. Close the last gaps of the helpers that end a started app in the end-to-end tests. `closed()` sends no SIGTERM when the browser cannot be closed, and does not wait after SIGKILL. `exitCodeOf` leaves its app to a test that ran past its time. `endAgain` stops at a lock whose program is gone. Some files wait for an event of the browser that nothing watches once the step before it fails.
1273. Give Export and Copy diagnostics each its own word of failure (`DataSettings.tsx`), and take the old error of Add account away as the person tries again.
1274. Done.
1275. Test the time of the Copy buttons under Outside agents (`ConnectRows.tsx`).
1276. Take a saved secret away from a variable whose row was renamed to a name that can't be saved (`leftRow` in `variable-rows.ts`).
1277. Done.
1278. Read the errors of Add account aloud as they appear (`AddAccountDialog.tsx`).
1279. Look at a setup of a tool that is taken away while its sign-in runs (`known-stamps.ts`), and at `forget` of `cli-catalog.ts`, which keeps a listed entry until the next read.
1280. Give the scrolling part of `FormPage.tsx` the `relative` that the set-up's got, as a hidden label of My profile's forms can reach past a short window and draw a second scrollbar.
1281. Done.
1282. Dropped on 2026-12-30: only made-up events gave an Enter with key code 229 and no `isComposing`, and no fault showed with a real input method.
1283. Done.
1284. Keep a pick and a reset of a search's agent in the order the person made them: the main process queues neither, so a slow pick can end after a later reset.
1285. Give a job that could not be saved a line of its own beside the page, with a Try again. It now takes the place of the whole page (`LiveBrowser.tsx`).
1286. Open the job of a start whose search is removed while it is on its way (`useStarter` in `NewWorkspace.tsx` leaves as its search changes).
1287. Test the phone's timer at midnight and the Yes that waits for the computer, once the phone's tests can draw a screen.
1288. Done. If a form may have gone through, Hand back asks “Did your application arrive?” before the agent fills again. The person can choose Continue filling, It arrived or Cancel.
1289. Done. The agent uses a matching saved answer for an optional demographic question or pauses and offers Leave blank on the desktop and phone. A refusal on the form counts as an answer.
1290. Add a check that refuses a message file which holds one key twice in a group. JSON keeps the last one, so a screen shows the wrong words (found on `settings.providers.updating`).
1291. Settings, General says at its end that a choice about follow-up reminders, settled applications, the language or the look was not saved, out of sight of the press. Say it under the row, as a goal for the week does.
1292. Keep the focus as the sidebar opens and closes without a resize: Escape, mod+B and the hide button of the sidebar over the panes leave it on nothing, and so does the button that shows the docked one. Settings closed after the window narrowed, and the person menu open while it widens, lose it too.
1293. In a list of Find jobs, Compare does nothing for a job saved before an organisation's settings file named its site, as none goes to the AI. Leave such jobs out of the count beside the button and say why on their rows.
1294. Release a page object that arrives after a phone request times out. In an open tab, retire the sender records for frames that have gone, once the app can tell a missing frame from an incomplete list. Keep the sender of a form still on its way.
1295. Own setup: show the folder on the card of a command that runs in the background or names sites, and say in Settings that no phone can touch a page while a switch is on. Try on the real Claude Code whether a yes to `ExitPlanMode` or `Workflow` lasts longer than the one request, as a skill's does.
1296. Many links at once, what is left: empty the whole waiting line with one press, shorten the addresses of waiting rows in their middle, and let the phone's sheet take several links. A quit in the second after Send, or a failed write of one line entry, leaves a job listed as an application but outside the waiting line.
1297. In Arabic, a long path of a file on an approval card stands 8 px off its line where it wraps (`LineText` in ApprovalText.tsx). `approvals.e2e.ts` finds it only in a checkout whose folder name has a certain length, such as 16 characters.
1298. Use complete script literals in `apps/desktop/tests/e2e/tab-left-frames.ts` for rule 15. The two titles are fixed test values, `Drawn` and `Board`. Keep the checks for a departed frame, a closed tab and a cancelled clear (#675).
1299. Done.
1300. After two failed reads of the workspace, applications held for a shared notification wait until the next notification asks again (`share` in `told-together.ts`). Ask again after a while without one (CodeRabbit on #679).
1301. Done. The waiting line rests while nobody is signed in to the AI account of the next application, and starts no run that only ends there. It says whose account it is, with a button to its page in Settings, and goes on by itself once a sign-in is confirmed, a check finds an account or a run works there. Setups on one sign-in share one answer.
1302. Follow up on the checks in #682. Keep translation calls between JSX apostrophes, after a comparison followed by a pattern and in division by a variable called `of`. Keep displayed labels that resemble attributes or comparisons, quoted scripts in optional and generic `evaluate` calls and semicolons in quoted CSS selectors. Distinguish type argument commas from separators in launch calls, binding defaults and declarations followed by `as` or `satisfies`. Keep filename dots, resolve internal `..` segments and reject malformed owner names. For computed model names see 1299. The mutation reader in this change already ignores the reported single-quoted comparison.
1303. Done.
1304. In `checks/coverage.ts`, keep a license comment in a file of types alone from lowering coverage when its LCOV record is empty. Keep counting missed executable lines. For the division case in 1302, check that `checks/mutate-guard.ts` finds the `2` in `of / 2 / 3` and still reads patterns in `for…of` loops (#683).
1305. In `apps/desktop/tests/e2e/shots-folder.test.ts`, check the actual `freshFolder("shots")` call in `measured.e2e.ts`. Its comment alone passes. Cover helpers that join `e2e` with `shots/pic.png` or use backticks, keep checking paths split across lines and allow a separate folder such as `shots-extra`.
1306. A page's script `fetch` or XHR is held beside the agent's press only in the pages that press reached as it was made (`agentPressed`). Hold it too in a tab that is reached only by a frame of one application system, or that comes to be reached while the press still runs (council on #686 and on the frames change).
1307. Done. Two companies under one end of a country, such as `one.co.uk` and `two.co.uk` or `one.com.sa` and `two.com.sa`, count as two websites. Before, the person had to press Submit again beside an agent on the other one, and with several at work the second one waited. The list of these ends is ApplyCalm's own, as the owner chose on 2027-01-02, and holds 13 words with the countries that use each (`guard/domain.ts`).
1308. `phone-windows.e2e.ts` fails on `main` too: a phone gets fewer pictures of a put-away tab a second than the test wants, or six wait for an answer where five may. Find which of the two is the app's.
1309. A run whose first page crashes on its way ends only after about 30 seconds. End it at once, as a crash later in the run does.
1310. Catch "A program that is not the agent's was among those to end" where `endLeft` is started (`agent-programs.ts`), and find how a foreign program joined the family. It showed once as an unhandled error, in `import-stays.e2e.ts`.
1311. Two applications can still try one AI account at its usage limit at the same time in two cases: the person changes an application's AI while it works, as the line reads the new one, and a Hand back, which does not ask whether another tries it. Each costs one run that ends at the limit (council on many at work).
1312. A turn whose own program before it ends slowly holds the start of every other one, as they start one after another (`starting` in `job-run.ts`). Let only turns of the same application wait for it.
1313. A Hand back that starts nothing, as when its site card is no longer the one on show, leaves the page noted as the application's to read, and a turn of it that fails to begin is not reported (`handedBackTurns` in `hand-back.ts`).
1314. Give `freshFolder` in `apps/desktop/tests/e2e/run-folders.ts` one nonempty folder name. Reject `.` and names with path separators. An empty name or `.` can leave an extra directory after cleanup. Cover the visual review folder and repeated Dev names in an isolated test, and keep the repeated-name unit case out of the shared test output.
1315. Prevent `desktop:dev` from starting Electron after a stop arrives during a rebuild (`apps/desktop/scripts/dev.ts`). Watch `apps/desktop/locales/` too. The main process imports the CV sheet and both languages’ messages from there.
1316. Keep the original `hdiutil detach` error in `apps/desktop/scripts/start-installer.ts` if removing the temporary folder fails as well. Both operations can fail while the image is still mounted.
1317. Done.
1318. A phone hears the whole list of tabs at each change of a title on any kept page (`phone-guests.ts`). Send only what changed.
1319. A page handed back whose application then waits in the line may close to make room, as `holdsPage` is false for it (`givesLater` in `hand-back.ts`). Keep it open until its turn.
1320. Clearing a browser profile closes its pages one by one, with up to 5 seconds for each (`clearedPages` in `job-page-close.ts`). Close them side by side.
1321. After the person sends an application, the line of a planned follow-up still names its day when reminders were turned off in between.
1322. The offer to follow an employer reads the followed ones again only as they change or as the line comes on show, and `followFrom` says nothing when the application has no employer.
1323. A tip to follow that shows nothing leaves an empty row in the feed, with a double gap (`FollowTip`).
1324. Report a child that a single end-to-end test leaves running in its own process group (`runFile` in `apps/desktop/scripts/e2e.ts`). The single-file run inherits the terminal streams, so it can return 0 with the child still running.
1325. One button that updates ApplyCalm and all the AI tools at once, as T3 Code's update pill does. Each has a button of its own today.
1326. Settings' About lacks T3 Code's “Copy version” and its Legal part, a privacy policy and the licences of the packages (`docs/t3/settings-providers.md` §18).
1327. An AppImage update that fails after electron-updater deleted the old file leaves no app to start again. The person then downloads it from the release's page. T3 Code has the same gap.
1328. ApplyCalm marks a page as one with a begun form (`page-started.ts`) after a mere scroll of the agent's, and only once the agent's first act there is over. A tab's X and a quit ask by that mark. Leave the scroll out, and mark as the act begins.
1329. The box before a restart for an update counts the pages that wait (`line.pages`), so it can miss a form the person began in a tab of their own. Count as the quit's box does (`formsBegun`).
1330. In `downloads.e2e.ts`, check that Electron received and cancelled the held download after its tab closed. If the reader disconnects during release, `letHeldGo` can return `true` even when the reader received no bytes.
1331. Check the `new-tab`, `run-fixes` and `open-page` markers in both languages. Their starts follow words of different widths. The measured pass already reports gaps of 3 to 10 pixels on the original screens.
1332. Check the longer translations in `pseudo.e2e.ts`. The Kestrel workspace pages report a clipped sidebar, and one case in `pseudo-known.ts` no longer fails.
1333. Let the journey check recognise the language in a settings object passed as `{ ...look, appearance: "light" }`. Check whether a later field replaces the language.
1334. In `checks/journeys.ts`, keep the language of a launch argument followed by `satisfies Settings`. A later index or operator can still change which value the app receives.
1335. Check a launch that passes a language and appearance pair as `[...look]`. The first item still gives the language when the pair comes from a loop over English and Arabic.
1336. A press on Quit while the first box about closing the window stands open asks about begun forms behind it. If the person then picks Close there, the window hides with that question on it, and Quit does nothing until Open on the icon shows it again (`window-close.ts`, `quit-ask.ts`).
1337. Same as 1391.
1338. The test "a key that makes every shared secret zero is refused" (`packages/core/tests/phone-link/noise.test.ts`) fails on a Node with OpenSSL 4.1, such as Homebrew's 26.15.1, also on main. OpenSSL gives that refusal another code there (`ERR_OSSL_FAILED_DURING_DERIVATION`), which `isZeroSecret` in `node-crypto.ts` does not know. The key is still refused, but as an unexpected error. The app runs on Electron's own library, so check which code it gives before the fix.
1339. Done. A quit stops every turn at once, and a turn's end waits up to two seconds until what the person just answered is kept: a no, and a yes with the job it adds, the message it sends or the copy it makes (`answersKept` in `job-approvals.ts`). A yes to a step that the stop meets starts nothing, and the agent hears no answer in its place.
1340. A phone shows a card on which the agent suggests an application, a message, a copy or a CV with the general words of a permission, as `phone-needs.ts` does not pass on that it is a suggestion (council on the copy tool).
1341. The test of Hand back after a completed HTTP 200 (`apps/desktop/tests/e2e/hand-back-sent.e2e.ts`) reads the feed and opens the question inside the app's ten-second wait for a receipt. When the test's process stalls that long, the receipt is kept first and the test fails, though the app is right. Holding the reply would turn it into the test of a send still on its way, so it needs a way to hold the receipt alone (CodeRabbit on #704).

1342. A sheet that is open while the person taps the iPhone's lock screen stays over the screen the tap opens, until they close it (`Sheet.tsx`). Closing it for them would lose what they typed there (council on the lock screen).
1343. An iPhone keeps the address a tap started the app with. A change to a language of the other direction restarts the app's code, which can then open the tapped application again (`use-lock-screen.ts`). Read, not seen (council on the lock screen).
1344. For an application that needs the person at their computer, the lock screen says what it needs but not "Only on your computer" (`use-lock-screen.ts`). The screen a tap opens says so (council on the lock screen).
1345. When a screen fails to send what the person typed there, a press on the card of a new need or a tap on the lock screen opens nothing, and that card stays up (`goes-over.ts`). It was so before the lock screen (council on the lock screen).
1346. A notification on the phone stays after the person answered at the computer, until they open the phone app. The computer could take it back through the server. Do the same for one whose application was closed or sent meanwhile.
1347. Two more things the computer notifies of do not reach a phone whose app is closed: a reminder to follow up on an application and a saved search that ended with new jobs (`telling.ts`). Add them once the first kind has been in use.
1348. When several applications begin to wait at once, the desktop's own notification says how many and names none. The phone gets one for each, by name. Name them on the desktop too.
1349. The words of a notification on the phone come from the computer and carry a straight apostrophe, where the phone app prints a curved one. On the lock screen both stand one above the other.
1350. Hand back can ask whether an application arrived just after the person signed in. I saw this on both the employer’s site and a separate sign-in site while the browser waited for a reply. The employer’s site can also leave a possible send in the feed. Tell a sign-in apart from a form that includes a password and actually applies for the job.
1351. Check two cases where Continue filling can leave an application waiting for the person again. A new tab opened with the plus changes the list of tabs even if the form stays put. After a restart, the app can take a new tab and then have to wait for another agent on the same site before it starts.
1352. Show when Hand back is waiting on the desktop, including when Cancel cannot act yet. Put the focus on Dismiss if the form changes while the question is open. In the keyboard test, focus went to a container instead of the button. To read the page behind the question, the person has to cancel and open it again.
1353. Check what the person sees if the page changes or Send it runs while Hand back reads the last form’s notes. A frame loading can interrupt an ordinary return. The phone can give up control and still say to hand back the tab. A question that appears after Send it can already be out of date.
1354. Two Your turn tests for rows that move under the pointer fail on main at 0d3a36333. At 1280 by 520, “You” extends 9 px beyond the sidebar before the tests press either row. The smallest app window is 960 by 640. Keep both moving-row cases when checking the layout (`your-turn-presses.e2e.ts`).
1355. Check the progress and queue assumptions of `your-turn-shared.e2e.ts` with the owner before changing the test. On main at 0d3a36333 the counter went from 0 of 3 to 2 of 3 in English and Arabic. The test expects to see 1. On the Leave blank branch, Try again saved “Two months” and both applications started. The test expects the second to wait, as it would with one agent. The default is now two.
1356. On the desktop, Scroll to end can cover the heading of the next question. In an Arabic window, English options also follow the interface direction, while the phone shows them in their own direction. Both appear in the pictures before and after Next 1289. Check the placement and reading order of these cards.
1357. When saving an answer fails on the desktop, the card keeps the draft and lets the person try again, but it gives no reason. Show what happened for a written answer, Yes or No and Leave blank. The failed save in `drafts-cards.e2e.ts` raises a page error. Also check Your turn if the answer was saved but the app could not read the application afterwards. The decision stays in Workspace history even when the notice is missing (#706).
1358. Check whether the person can tell that Leave blank discards a draft and its files and saves nothing, even with Save for later applications ticked. In a narrow desktop pane the tick sits just above the button. A brief note could explain which choices it applies to.
1359. Check `--wait` in the Arabic help on a terminal that lays out the line from right to left. It can show `wait--`. Keep the hyphens on the same side as in the usage line.
1360. Keep the exit code and the first error if the command line tool can neither remove its wait file nor write the warning to standard error. Check this with a redirected stream that closes during the wait.
1361. Check how the Phase 0 request log reports a read that stops early or contains malformed JSON. Today the program can end before it writes its report (`spikes/codex-lockdown/fake-responses.ts`).
1362. In the archived Phase 0 command `spikes/codex-lockdown/real-run.ts`, a process that exits after a turn starts can leave the command waiting for the 180-second limit. Check how to report the exit sooner while keeping the full limit for a live turn.
1363. In the archived `spikes/effect-harness` command, the tool can read the answer file before the writer finishes. Check that it only sees a complete answer. The command also records the tools the model was offered. Check whether it should fail when those differ from the two in the original report.
1364. In the archived `spikes/electron-e2e` test, report the start error when `lsappinfo` cannot run. Both Bun and Node can leave `stdout` undefined, so `trim()` hides the reason. Check how much of the app’s last error message survives when it exits before the pipe drains.

Number 1365 is left for another branch.

1366. Check how the archived `spikes/electron-snapshot` command closes the relay if Playwright connects but finds no page. The command exits without reaching `browser.close()` in that case. Also check what it reports if reading the page title or delivering a reply throws.
1367. Have the archived OpenCode client report a missing executable and a closed input pipe. Reject a new request when the child has already exited. It now waits for its timeout. In `spikes/opencode-lockdown/real-model.ts` that can add 15 seconds before cleanup finishes. If another process keeps the output pipe open, a late message can reach the log after the cleanup command has removed its folder.
1368. Look at the applications again as a snooze ends and as the computer wakes, so the lock screen of a closed phone app doesn't stay behind for up to 4 minutes (`phone-lock-screens.ts`, council on the lock screen).
1369. In the archived OpenCode commands, check what happens when a notification has no parameters or no update. The callbacks can throw before the model command writes its report. Keep the partial result and report the malformed notification.
1370. Check how to run the archived OpenCode command tests directly on Electron’s Node. Its default TypeScript reader rejects the client’s constructor parameter property. Passing `--experimental-transform-types` to the parent leaves the child without it. Building both files first works.
1371. In the archived SQLite runner, check whether the storage file ran all six tests when the child exits with 0. The separate failure control now checks both of its tests. Check what happens to the main process run when the parent already has `ELECTRON_RUN_AS_NODE=1`. Keep the direct Node run in that mode.
1372. Say each number back on every connection of a phone, not only through ApplyCalm's server (`phone-beat.ts`). Somebody who runs the Wi-Fi at a café can hold a press back on a connection over the same network too. An app from before the numbers answers none, so ask only one that does (council on the way through the server).
1373. Reach ApplyCalm's server from a network that lets nothing out but through its own proxy. The computer's line there (`meeting-line.ts`) opens a plain WebSocket, which knows no proxy, so such a computer is never reached from elsewhere.
1374. Keep what other phones registered when `phone-notices.json` can't be read for a moment. The next phone that registers then writes a file with itself alone, and the others get no notification until each opens its app again. `phone-meeting-file.ts` tells a damaged file from an unreadable one.
1375. Notice a dead connection to ApplyCalm's server although the computer's clock was set back. `look()` in `meeting-line.ts` goes by the wall clock alone, so it waits until that clock has caught up. `phone-beat.ts` goes by two clocks.
1376. Done. `checks/steady-tests.ts` refuses a clock that a test file holds for all its tests.
1377. Find a phone's words old after a sleep in which the computer's clock was set back by more than the sleep. The wall clock then says no time passed, and the steady one stands still in a sleep, so what a server held back could pass as new in `phone-beat.ts`. Node offers no clock that goes on through a sleep.
1378. In the archived SQLite runner, check a Bun error whose name is `Boom` or `DOMException` and whose message quotes all six lines of the expected assertion. A plain `Error` with the same message fails the control, but those two names let it pass.
1379. Find a limit for what ApplyCalm's own server may send to the phone app for Android, as Android has none of its own. `ShortFrameStream` in `native-code.ts` lets a connection pass that begins with a record of TLS, and inside TLS it can't read the frames. The app itself works with the server over TLS, as tried on a real phone on 2026-12-31.
1380. What the council's second round on the phone's way through ApplyCalm's server left, all rare. A phone that came through the server while it was at home stays there until that connection ends, and could move to the direct way. On Android, React Native keeps a small object for each socket that was closed before it opened, so a phone that is away for hours with its app in front holds many (`apps/mobile/src/link/call.ts`). The phone says that it can connect from anywhere once its safe holds a key, a moment before the computer waits with it. Two words of the computer that come at once, while the phone's safe refuses both, leave the first one's key in the phone's memory until the app starts again (`#keeps` in `phone-link.ts`).
1381. What the same round left in Settings. An Off that can't delete the keys shows as off afterwards and can't be pressed again, and the keys stay until the next On (`#leaveServer` in `phone-access.ts`). A phone removed during a read of Settings can make that read fail (`view` in the same file). When the computer can't write a key, the row says to open the app on the phone once at home, which does not help (`phone-meeting.ts`). In a build without the server's address the window's call for the switch still saves an On, though no screen shows that switch (`#useServer`).
1382. Keep the desktop wording tests in step with the page if the menu’s translation options change (audit M007-11). Nine files use `startMainI18n` because it loads English and Arabic without a window. When the page and menu share their options, keep a separate translator for each test file.
1383. Done. Each made-up computer has its own folder. Running `known-providers`, `setups-apart` and `told-by-runs` together on Bun now leaves the temporary directory empty (audit R047-26).
1384. In the tool tests, check why a call failed. The route and CV tests accept any missing result as a refusal, so an unrelated error can pass. Check the expected protocol or tool error, distinguish a run that has ended and keep the checks on saved data and events (audit R086-19 and R087-10).
1385. Check the remaining clocks in the profile and CV tests against the shared storage helper. Keep the profile’s first save at time zero and its later save at the suite’s own time (audit R080-37). The application lookup test sets three times on one open connection, so keep that clock local. Keep the tailoring request tests’ clock for failed writes. The shared failure helper uses the system clock.
1386. Make two existing core tests independent of the system running them. When the person confirms a site for one of two applications, check the route on both by ID. SQLite can return rows in either order (audit R081-27). In the download copy case, use the same platform mode check as for a hard link. A writable Windows copy reports 0666 (audit R078-41).
1387. Strengthen two desktop build tests. The Mac signature test accepts a missing `codesign` command as evidence of a bad signature. On Mac, require an actual rejection. The cache test replaces a file with different bytes, so that case alone cannot show that a move with identical bytes changes the file time. Check that case on a file system with enough time resolution, and keep the existing check for saving a change and putting the original bytes back.
1388. Done. A signed Mac build takes 5 minutes in place of 22, as the 223 `.pak` files of each app, 220 of them languages, get no signature of their own. Apple notarized both apps, and an app with a changed language file fails macOS's check.
1389. Done. `bun run release:check v<version>` stops before it packs anything when a secret for macOS is missing, and removes the installers an earlier run left for a release. A trial without a tag puts its files in `dist/release-trial`, so its unsigned Mac apps never lie where a release is published from.
1390. Remove the unused English tailoring examples in the CV edit and template tests (audit R029-19 and R030-03). Those tests tailor in Arabic. Keep the English import, validation and layout cases, the language switch during editing and the separate checks on the saved files. The CV removal test uses both languages.
1391. Give the program of the end-to-end script's own test (`apps/desktop/tests/scripts/e2e.test.ts`, "a file that ended well and left a program at work past its time fails") more than 500 ms. It failed once on 2026-12-31 while three heavy checks ran beside it, and passed five times out of five alone.
1392. Say «جهة العمل» in the Arabic note of Codex's own setup (`settings.advanced.onNote`), as the notes of Claude Code and OpenCode do. It says «جهة التوظيف» now.
1393. Tell a Kiro that can't be asked from one that is signed out. `whoami` without an account in its answer counts as signed out (`packages/harness-bridge/src/cli/acp.ts`), also when it crashed, so Settings says "Signed out" where nobody could find out.
1394. Offer Sign in on the page of Grok Build, Claude Code and Antigravity while their list of models fails. The Status row says that ApplyCalm couldn't check the sign-in, and only Check again helps there.
1395. Done. The end-to-end test "visiting Settings keeps unsupported Codex traits off the job button" looks for the model's name on the agent button, as the app shows it, and no more for its id.
1396. Report a refused read in `tab-own-form.ts` instead of looking for answers on an empty page. If a form test fails and closing the reader fails too, keep both errors. Before running several tests in one tab host, call `discard()` to close its child pages. On Electron 45.7.0 a child page was still open after the window closed. Each run has its own process today (audit R040-26).
1397. Tidy the own setup switches under Settings, Advanced, from the design review of Antigravity and Kiro. The sentence on what stays locked comes once for each tool, so say it once above the list. Show Locked or Own setup beside each tool's name. Give the button "Run Codex with my own setup" other words, as it reads as if it started Codex. Say in each warning that the phone can answer these requests, and that the promise about Submit then covers ApplyCalm's browser only. Shorten the long notes, and leave out words like "steering" and "MCP servers" where plain ones do. Keep the keyboard focus on the switch's row when the warning opens and closes. Give the older Arabic notes the words of the newer ones. With a `--gemini-dir` the person typed, Antigravity asks for each of ApplyCalm's own tools (council of the same change). Kiro sends a warning of its own with some commands (`trustClassifier`), which their cards could show.
1398. In the desktop tests, have `openAgain` reject an empty application ID before it leaves the workspace. Wait for a row on the Applications screen, then for the requested job’s feed. Today `main li` can match the previous job’s feed, and the second wait accepts any feed (audit M003-07 and R038-05).
1399. Take `oxlint-tsgolint` 7.1.2000 (Dependabot's #571). It finds 106 functions that return a value on some paths only, in the guard's files too, which 7.0.2009 let pass. Fix them by package, the guard in a change of its own, and take the update last.
1400. Let Antigravity's start with the person's own setup finish its files before a stop goes on, as Grok Build's does. A stop can now remove the run's folder while the start still writes there, and the folder stays until the app starts again (council of Grok Build's own setup).
1401. Read odd values of the folder of Grok Build. An empty or relative `GROK_HOME` or `HOME` gives a folder that starts from ApplyCalm's own, and on Windows `HOME` wins over `USERPROFILE`. A link that leads to itself among the settings of Grok Build or Antigravity ends the turn with "config", where the person could be told which file it is (same council).
1402. Tell a tab's connection of a child tab whose look-ups all failed (audit R069-19). The child works through a connection of its own, and nothing reads the tabs of the opener's connection today. Take it up when something reads `context.pages()` or listens for `page` there.
1403. Keep the token of ApplyCalm's server out of the variables of the other AI tools with the person's own setup, as Pi's start does with a file. On Linux a program's first variables stay in `/proc/<pid>/environ`, so a tool that reads files without asking can show them to the model. The token opens only the tools that the agent has anyway (council of Pi's own setup).
1404. Look at a file once more when an extension of the person's asks something after the yes to a change of it in Pi. Until that question has its answer, the person could save the file, and Pi's write would then go over it (same council).
1405. Take `bash` away where a person types `--no-tools --tools +bash,-bash` for Pi with their own setup. Pi adds and removes in order and ends without it, while `withOurs` in `pi/own-setup.ts` drops only the names with a minus. Each command still asks first (security note on #748).
1406. Split the words of "Allow this device?" and of "Your phones and computers" into short lines of what a phone or a computer can do and what it can't. Each is one long text in small grey letters now (design review of the other computer's applications).
1407. Give "Phone access" a name that fits computers too, such as "Phone and computer access", in both apps, the documents and the help (same review).
1408. Decide whether the sidebar's entry of the other computer shows a mark while that computer is away. It shows none now, which looks the same as nothing waiting (same review).
1409. An English question on a card stands at the right in Arabic while its answer starts at the left. All of the app's question cards do so (same review).
1410. Bring three things of the other computer's CV card to the phone. Its "Try again" after a stop drops a comment the person has not sent, as the new changes take its place. A CV they picked and then removed on the computer gives way to the proposed one without a word. The pages of an Arabic CV don't say that a form that takes Word files gets a Word file (council on the other computer's CV).
1411. Tell a phone and another computer when the saved CV behind a proposal is edited on the computer. Today their card and the pages of its file stay as they were until the next change, and approving is then refused with "changed" (council on the other computer's CV).
1412. Stop asking for the pages of a file whose count goes up and down. Only a broken or hostile computer answers so, and the pages then load again without end while the dialog is open (same review).
1413. Done. Ten end-to-end waits wait now. They gave Playwright's `waitForFunction` an async function, whose promise it takes as a yes at once. `shownWhen` refuses one by its type. In `phone-app` the old wait hid a wrong end: a form with one box never moves to Applied by itself (ARCHITECTURE §4.7), so the test waits for the site's thanks.
1414. Name the tab of a form that may have arrived (`maybeSent` of the job a phone gets). The line "The form was sent" with "press Hand back" now shows on each tab of that application the person holds, also on a site they only looked at, where Hand back asks nothing. It is so on the phone and on another computer (council on the live page of another computer).
1415. Close the phone's "Send it" sheet when the person loses the page, as the desktop does. It now opens again by itself once they take the page back (`Live.tsx`, council's second round on the live page of another computer).
1416. Settle what Enter does after a click whose answer never came. When the next page shows before that answer, Enter goes to the new page. After a click that missed on the page before, Enter and the arrows stay off on the next page until a click or Tab (`typing.ts`, same round).
1417. Hold what the person types right after Tab until the computer says whether the place takes text. It now leaves as soon as Tab went in, and letters typed at a button are lost with a line that says so (`typing.ts`, same round).
1418. Check a finger's double tap on OK of a page's message, on a computer with a touchscreen. One reviewer expects the second tap to reach the page under it. An end-to-end step with made-up touches did not show it (`use-pointer.ts`, same round).
1419. Don't say that nothing was saved when the answer to a profile change was lost and the same part changed on the computer before the phone came back. The phone can't tell then, and a CV may have switched to ApplyCalm's file (`open-form.ts`, council on the phone fixes of the code audit).
1420. Drop what a failed "Open the site" said once the card asks about another site, or another application is in front. VoiceOver now reads that line out (`OpenAskedSite.tsx`, same round).
1421. Find a place for every job of a corrected import when three or more entries share one employer, title and start, and some give only a year. The search can then say that a job was lost though each has a place. It says so each time the agent sends that import, and the one before stands (`import-lost.ts`, council on the browser and check fixes of the code audit).
1422. Let the design review notice a scroll of the whole page, and media rules in an imported style sheet. The app has neither today (`shown.ts`, same round).
1423. Find out what became of a profile save or removal whose answer was lost after the person left the form. The phone stops asking then, so nothing says that a CV may have switched to ApplyCalm's file (`open-form.ts`, council's second round on the phone fixes).
1424. Give the phone's line on CV files a way to the CVs when it shows over a CV's own form. It names the step there and has no button (`Profile.tsx`, `to-list.ts`, same round).
1425. Leave "Choose another CV" out of the line on a removed proposed CV once another is chosen, on the computer and the phone (`Cards.tsx`, `FitCard.tsx`, same round).
1426. Delete the copy an iPhone made of a picked CV when iOS closed the app during the read. Android's is deleted at the next start (`pick-file.ts`, same round).
1427. Let the coverage check know which reports each part has to bring. One that is lost on the way, beside others that came, is not missed (`coverage.ts`, council's second round on the browser and check fixes).
1428. Decide whether "72" is a quote of a page that says "€72,000". ARCHITECTURE §6.6 asks for whole numbers, and a test takes it (`listed-page.ts`, same round).
1429. Run every end-to-end file once before the first release. GitHub runs none, and `your-turn-shared` was out of date for two days before somebody ran it.
1430. Let the place read last win where two searches list one job. The list takes the one that was added last, also after the other was read again (`job-standing.ts`, council on the core fixes of the code audit).
1431. Done. A form that waited for Send it when the app stopped without a word has ended unsent once the app starts again (`endHeldForms` in `closed-pages.ts`). Its line says that it was not sent, the row asks the person to open the form's page, and a CV can go back there unless the form was begun in another way. One that Send it let go still says that its site gave no answer, and one that lost notes may name keeps its open note (`held-journal.ts`).
1432. Keep forms apart whose choices differ in their case alone, such as "1 mW" and "1 MW". One that lacks the chosen spelling gets the first that reads the same (`same-question.ts`, same round).
1433. Take a page off a search in one transaction. Two quick presses on Remove can count it twice, and the page then says "0 of 0" (`look-pages.ts`, same round).
1434. Give a finished download with a very long name a short one while it waits. Its file is not found again after a crash (`setWhole` in `downloads.ts`, same round).
1435. Keep the browser profile of the page with "Save this job". It is looked up once the save has its turn, so a profile changed meanwhile opens the new job under another sign-in (`save-tab-job.ts`, council on the desktop fixes of the code audit).
1436. Let only the last press on a site say what failed, in Find jobs and in My profile, as Settings does for browser profiles (`NewSteps.tsx`, `ProfileClear.tsx`, same round).
1437. Remove the files of a first approval that lost power before it was kept. Nothing attaches them, but the side chat can tell its agent of that CV as the approved one (`cv-recover.ts`, same round).
1438. Clear an import that this version can't read when the person presses Start again. It stays until the next import, and a newer version can bring it back beside another CV (`cv-build.ts`, council's second round on the desktop fixes).
1439. Bring back the older of two files that were set aside for one name. Both are there when a recovery failed and the next approval lost power too, and the order of the folder decides (`cv-recover.ts`, same round).
1440. Keep the keyboard where it was once "Try again" has read a recording. The button goes with its line, and the focus falls to the page (`Recording.tsx`, same round).
1441. Take away the message that there are too many wishes once the words fit again. It stays until the next press (`use-sought.ts`, CodeRabbit on the desktop fixes of the code audit).
1442. Bring the approved pictures of `measured` up to date. The pass is red on `main` on the owner's Mac: most screens differ from their picture or have none yet. Pictures of 2027-01-01 before and after a clean-up were the same, so it is no single change (the clean-up of the desktop's pages).
1443. Let `bun run check:changed` start `shared-files.test.ts` for each core file that the phone app uses. It starts for `phone-link` alone, while the test follows all of them since 2027-01-01 (`checks/check-changed.ts`, the clean-up of the packages).
1444. An email draft whose text holds half of a character pair, as an emoji cut in two leaves it, makes `mailtoUrl` throw, so the mail app does not open. Refuse such a text in the draft's schema, or repair it. The council found it on 2027-01-01 in the core clean-up.
1445. Done. The searches and the names of the applications' folders make lower case in one way on every system. On a computer set to Turkish, "API" became "apı" in a text with Arabic or any other letter outside Latin-1, and a search for "api" missed it.
1446. Done. The app counts right: a reload also has the waiting line look for the next application, and the test broke the table that both read. The test now breaks only the note of who has the tab, so one error is one.
1447. Done. The person's menu at the sidebar's foot stays in the window. It also stood 129 px below a window of 1280 x 800 with a long Settled list open, as that list never gave way. Settled and the waiting line now shrink first, each down to one row, then Working on. Where that is not enough, all between the search and the menu scrolls as one.
1448. Done. The fourteen end-to-end tests check what the app does today, each at a window a person can have and with the memory of a made-up computer where the number of open pages matters.
1449. Done. The box of the case `shut` takes presses again before each of Playwright's reads, so a page that is read twice gives the same answer.
1450. Done. A screen reader on the phone, and in ApplyCalm on another computer, hears every line of a CV in Arabic or another script PDF.js misreads, whatever its number of pages. The first page has them all in the CV's order, and each later page says so (`wordsOn` in `cv-page.ts`).
1451. Done. A CV whose language an AI gave by its name, such as "Arabic", "العربية" or "Chinese (Taiwan)", counts by the code of that language in the print, its headings, the file a form gets, its dates and the lists. A new import saves the code. One saved before keeps its word until the person picks a language, as the mark that sends their own file is made of it (`codeOfLanguage` in `languages.ts`).
1452. Keep the limit of open pages also in two rare cases. Tabs of another browser profile that wait for nobody but hold a second page count as room, though a turn can't take them or close them. And two turns that start together can end with two pages more than the computer keeps (`roomIn` in `kept-tabs.ts`, the council on the sidebar and the end-to-end tests).
1453. Let ApplyCalm's own server tell a phone from a computer that is one. Both send their version in the same header (`applycalm-version`), so the server can't ask the two apps for different oldest versions (`packages/server-contract`, the council on a second computer at the server, 2027-01-01).
1454. Let the sockets to ApplyCalm's own server follow the system's proxy, as the other calls to it do. Node's `ws` opens them directly on both computers, so behind a proxy neither reaches the server (`meeting-line.ts` and `other-computer.ts`, same council).
1455. Shorten the wait of what the person asks while a second computer changes back to the direct way. An address that takes the socket and never finishes holds it for up to five seconds (`way-back.ts`, the council on a second computer at the server, second round, 2027-01-01).
1456. Look for the direct way less often on a foreign network. A second computer tries the first one's addresses every three minutes for as long as it has it through the server (`pace.ts`, same round).
1457. Let two copies of `other-computer.json` rest. Two computers that hold one push each other out every second, as each finds the first one again at once (`phone-link.ts`, same round).
1458. Hold a new line to what the review of an import said of it. When a phone renames a job kept out of CVs while the review is open on the desktop, the save no longer finds that job, and the line that the review said stays out goes into CVs (`cv-import-save.ts`, Astra on the months and kept-out jobs).
1459. Keep a job that is out of CVs off the print also when an older project under it is for CVs. The print takes the job's heading from such a project (`cv-printable.ts`, same round).
1460. Let a person keep a whole job out of CVs, and show that one is. The form of a job has no tick for it, so the note in the review of an import names a choice nobody can find (Claude, same round).
1461. Say what becomes of a file whose only lines are on jobs kept out of CVs. It makes a CV with no entries (`cv-import-save.ts`, Claude, same round).
1462. Tell Kiro nothing where a stop meets a card at its turn's end that nobody answered. It hears "reject" today, and takes back every file it changed in that turn, with what the person wrote there since (`kiro-asks.ts`, Kiro with the person's own setup, found beside Next 1339).
1463. End a start that failed in time on a busy Mac too. It ends with a code of its own, and the limit of a quit leaves such an end alone (`quit-limit.ts`, the council on Next 117), so Chromium can hold it open as it did a quit.
1464. Check with each Electron upgrade that a clear of an unused origin's page storage still waits behind the flush before it. The save at a quit takes the end of that clear for the end of the flush, which tells none (`sites-saved.ts`).
1465. Open a closed part whose button is no heading, as older MUI, a link with the role `button` and Headless UI build it. Such a part stays the person's to open, as nothing proves what its button does.
1466. Know a menu that says nothing of it. A Bootstrap menu button alone in a heading sets no `aria-haspopup`, so it counts as the heading of a closed part and opens.
1467. Tell when a part was drawn anew and is still closed. A page that replaces the button as the agent presses it leaves the pressed one gone, so the part counts as opened.
1468. Don't count a field that a page moved out of sight by its place, as a trap for bots often is, as one the person is asked. A form that marks nothing as required and has such a field never counts as whole, so a script of its page can send it as the agent types (`fieldsOnPage` in `whole-form.ts`, the council on sending once).
1469. Tell a save from the form sent in a form that marks nothing as required and that its site filled before the agent came. Each save of all its answers waits for Send it now (`neededOnPage` in `whole-form.ts`, the second council on sending once). So does a form whose page saves it for the first time while another form there is whole. Taking the address of that save for one of saves would let the whole form out by it (CodeRabbit on #772).
1470. Read a form in the encoding of its page. On a page that is not in UTF-8, an Arabic answer in the browser's own form never equals the one in a script's copy, so one Send it sends both (`textOf` and `fieldOf` in `fields.ts`, the second council on sending once).
1471. Look at a tab on the phone from a Windows PC with a screen, once with ApplyCalm behind another window and once with the screen locked. Chromium's and Electron's source say that the pictures go on there as they do with the window closed (`drawings.ts`), and nobody has tried it (the Windows trial of 2027-01-02).
1472. Take what the Windows uninstaller leaves: 111 MB in `applycalm-updater` and the key `applycalm-job`. A few lines of an `installer.nsh` could remove both. The privacy page names them (same trial).
1473. Fit the smallest window on a small Windows screen. At 1920 by 1080 and 150 % it reaches about 28 points under the taskbar until it is maximised (same trial).
1474. Give a key from the phone to a frame inside a frame each time. It gets "not ready" now and then in a window that was never shown (`phone-press`, one case, same trial).
1475. Show a way back to Claude Code's sign-in page on Windows. Claude Code opens the page itself there, so a person who closed it can only cancel and sign in again (same trial).
1476. Run the five end-to-end files on Windows that lean on Unix file rights: `codex-home` 4 cases, `codex-remove` 2, `codex-sign-out` 1, `composer-folder` 1 and `default-folder-end` (same trial).
1477. Run the four end-to-end files on Windows whose stand-in is a shell script or that stop a program with a signal: `force-stop` 8 cases, `traces` 1, `settings-window` 1 and `page-crash` 1 (same trial).
1478. Give the test of the app's own update a Windows release. Its site has those of a Mac and Linux alone, so 4 cases of `app-update` fail there. The installed app did update (same trial).
1479. Wait on a slower PC for what these tests press: `photo-worker` 9 cases and `pdf-worker` 1 load 1,066 files at each start, `your-turn-edges` 1, `phone-cv-changes` 1 and `find-jobs` 1 look too soon, and `dev-page` 1 needs a wider screen than SSH has (same trial).
1480. Tell the outline of a field from the letters in the kept picture on Windows. Their edges are coloured there, and one case of `point-field` counts them (same trial).
1481. Run the unit tests on Windows that lean on Unix: 36 cases in 13 files of storage and core (rights, signals, pipes, a restore in a process that has the workspace open), 46 in 24 files of the harness package with 6 files that hang, 130 in 38 files on Bun, and one speed test of the guard, whose clock counts in steps of 15.6 ms there (same trial).
1482. Keep both errors when two copies of the app write one at the same moment on Windows. Each takes the end of the file before the other has written, as Windows empties no file that is open for adding. One error can then lie over the other (`writeAtEnd` in `error-log.ts`, the council on the Windows trial).
1483. Let a look-up of the answer just typed go at once also where another whole form of the page holds the same answer. It waits for Send it once, as the answers of both forms count together (`both` in `held-step.ts`, CodeRabbit on #772).
1484. Keep the job's link of a bookmark that started the app on a Mac over "Start empty" and a restore from the box of a failed start. macOS gives it by `open-url` (`job-links.ts`), and the app that starts again gets only the words of its own start (round 2 on fix/damaged-start).
1485. Say so when "Show folder" finds no folder, as the person deleted the damaged workspace while the app was open. The button does nothing then, and the notice and the row stay until the next start (same round).
1486. Same as 1297, found once more in a checkout whose folder is named `empty-start`.
1487. Hold the line when Pi's check finds no key at all. It then lists no model and names no company, so the line starts applications until the run of one ends there (round 2 on fix/line-signed-out).
1488. Say on the phone and on the other computer that an API key is missing where Pi or OpenCode needs one. Both say to sign in there, as they are told only that nobody is signed in (same round).
1489. Name the company in the notice of a missing key. When the keys of two companies are missing in one setup of Pi, two notices with the same words stand over the line (same round).
1490. Let the line go on once a key was saved in Settings though the person closed Settings at once. It goes on only at its next look then (same round).
1491. Lock a value on Linux without the app standing still. While the system asks for the key store's password, `safeStorage.encryptString` holds the main process: no page reacts, the agent waits and a quit waits too. A start of a tool with a locked value does the same. Electron calls these old and has `encryptStringAsync`, which holds nothing. But once the person cancels the box, `isAsyncEncryptionAvailable` still says yes, and the value is encrypted as "v10", with a key that is the same on every computer. So a move to it has to refuse a value that begins with "v10" on Linux (trial on Linux with Electron 45.7.0, 2027-01-02).
1492. Follow a change of the theme at once on a Linux desktop that tells of no appearance, such as XFCE. With Follow the system, an app that is open shows the theme from before the last change: it turns dark as the desktop turns light. The next start is right. Electron counts a new theme only once the choice changes, and a new choice at each of its own updates brings two more (same trial).
1493. Save an ordinary variable beside one that the system can't lock. Where a desktop refuses to encrypt, the whole change is refused, so the edit of the other variable is gone once Settings opens again. The main process has to save the rest in the same step and say which value it refused, only when the rest differs from what is saved. A second save out of the page is no way: it can land after a newer edit and undo it, and can put an added Codex account's own copy of a key into the settings (council on `linux-trial`).
1494. Close three more gaps around choices whose group has no name (`over-choices.ts`, `labelled-control.ts`, council and CodeRabbit on the drawn boxes). A U+FEFF inside a word of a question outside the block, as in "Date of b\uFEFFirth", parts that word, as Playwright's read turns it into a space, so the agent may tick the months under it. And a text on the same level between two choices, as "the first month" after "January", counts as a new question, so the months after it are the agent's. Last, a choice the page hides keeps its reference in the read when other words of its block turn private after the look-up (`theirsIn`). A press on it is judged anew, so this shows a reference that leads to nothing.
1495. Run the tests on Linux under X11 on a Wayland desktop too. `showInactive` and `setShape`, which keep a hidden run's window out of sight, are for X11, and Electron takes Wayland by itself there, so a developer may see the window in full. `--ozone-platform=x11` in `tests/e2e/unseen.ts`, and for the phone runs of `tab-host-run.ts`, would settle it (CodeRabbit on #776).
1496. Done. With ten tabs open, a press in a page that would open one more, as a link or a form to a new window does, says under the browser's bar that no more fit (`opensNone` in `tab-room.ts`, council on `small-waits`).
1497. Done. Copy, the zoom, hide and minimize are no use of a page: they leave the tab with the agent and begin no form (`noUse` in `page-keys.ts`). Select all still takes the tab, as it can choose every answer of a list.
1498. Close two small gaps the council found on `small-waits`. On a Mac with a layout such as Dvorak or French, Hide Others and the zoom are told by the key's place, so they can count as a press in the page. Every key counted so before 480. A form the page sends to its own site within five seconds of such a key goes without Send it, unless the agent acted since (`menuOnly` in `page-keys.ts`). And `runLines` ends the person's open questions at its tool's exit, but not for a tool that had exited before it began to listen (`asks.end()` in `lines.ts`, there before). The turn's own end still closes them.
1499. Keep a limit on one endless line of an AI tool too. The 8 MB that a turn keeps of its tool's output while the app is busy (786) don't count a line that has no end yet, as `linesOf` in `lines.ts` joins its parts. A program the tool left behind that wrote one such line took the app's memory from 130 MB to 1.9 GB in the two seconds before the turn ended. Before 786 it grew without an end. In the same file, a tool that exits before a busy app reads on can turn a failed write into "closed", where "transport" is right (`closedStep`).
1500. Keep the mark on a list the page draws when its page renames it while it shows an answer. `textsInBox` in `text-box.ts` counts the text of a list only where a person can write in it, so another one may count as empty, as the box of Next 554 did. This comes from reading the code, and no test shows it yet.
1501. Tell a hint from what the person wrote in a text box the page builds itself. A hint such as "Write here" that stands in the box as plain text on show counts as the person's, so a private box with one reads as `[hidden]` while it is empty and keeps its mark under a new name (`text-box.ts`).
1502. Ask the SignPath Foundation for a free signature once the first public release is out ([RELEASING](../RELEASING.md#windows)). Then have the Windows workflow send it the installer, sign each update the same way, and offer the app in winget.
1503. Keep the mark of a text box that a page builds itself, when the page renames it, also where the chosen tick box in it has no caption on show, such as one with an `aria-label` alone or a hidden label. `lookIn` in `text-box.ts` counts a chosen one only by its caption (security review of #780).
1504. Show the whole Paste button in "Start from a job link" on the phone while the keyboard is open. Its lower edge is cut off over the two buttons that stay in sight, and the sheet scrolls (first trial on a real iPhone, 2027-01-02).
1505. Let the keyboard's own key lead to the next field in the forms of My profile and of a CV on the phone. It closes the keyboard, which lies over Save, so each field takes a press more than it needs (the same trial).
1506. Find out why the phone once needed more than a minute to connect again after an unlock, through ApplyCalm's server. Nine fresh starts and three changes of the network that day took one to six seconds (the same trial).
1507. Say also for an application at an interview or an offer that the person applied. The computer names it applied to the phone only under Applied (`phone-job.ts`), and another computer's page then still shows that the agent stopped (`JobCards.tsx`, council on the iPhone trial's fixes).
1508. Tell a wait from work in the smallest view of the Dynamic Island, which an iPhone shows where a second app has a status there too (`AtWork.tsx`). It is the ApplyCalm mark in both (the same council).
1509. Done. The reading of a job list goes on when the person copies, zooms, hides or minimizes in its page (`tellsOf` in `find-hold.ts`, found beside 1497). Select all still ends it, as it gives the person the tab.
1510. Done. Copy and the zoom no longer end the wait for the site's thanks after the person sent a form (`watchSends` in `send-watch.ts`, council on 1497). A click in the page still ends it, also one that only marks the confirmation number, as a click can show an older application.
1511. Check on Windows whether Ctrl+M in a text field also sends the page's form, as Windows turns it into a carriage return. The form would wait for Send it, as no press counts for it (`MENU_ONLY` in `page-keys.ts`, the same council).
1512. Give the person the tab when they choose Paste, Cut, Undo or Redo in the menu bar with the mouse while the agent works in it. These act on the page with no key or click it hears, so the agent goes on, and its next read may hold what they pasted (`editMenu` in `menu.ts`, council on 1497, there before it).
1513. Know Tailscale on a Mac whose only address there is in 100.64.0.0/10, without one in Tailscale's IPv6 range. `phone-addresses.ts` then takes it for another VPN's, as a Mac names every VPN's interface `utun` and other VPNs use that range too. Settings says that Tailscale is not running (council on the guide to Tailscale).
1514. Forget a removed phone in `phone-tailscale.json` also where the file could not be read as it was removed. Once no phone is left, no look at Settings reads the file again (`#shownOf` in `phone-access.ts`), and `#readAgain` in `phone-tailscale.ts` counts the file as read before `#leaveOut` is through. Such a phone can't connect, and the file keeps only its address on Tailscale (council on the guide to Tailscale).
1515. Say "Add it again" of a phone that knows only the old port also where the port changed while the list of phones could not be read, or as a phone was being let in. Settings says "not yet" of it. The keys of ApplyCalm's own server that can't be read as the app starts with Phone access off are not read again until it is on (`phone-tailscale.ts`, `phone-access.ts`, the same council).
1516. Take "Add it again" from the old entry of a phone that was added again under another name. Only the name tells that both entries are one phone, so the person removes the old one by hand (the same council).
1517. Done. A quit keeps that a form on its way may have been sent, so the application asks after the next start and no second fill sends it again. Before, a quit within the seconds the site took to answer left no trace of it (`endSends` in `send-watch.ts`, council on 1510).
1518. Watch Electron's own app for the focus too in the nine test files that start it and look only for the packed app: `find-page`, `codex-remove-late`, `find-chosen`, `own-tab`, `background-activity`, `app-shortcuts`, `fill-person-kept`, `cv-build-keeps` and `read-problems` (`watchFront` in `app.ts`, the same council).
1519. Keep also a form that leaves while the quit saves the sites. The watches end before that save, which takes a moment while the window still takes presses, so a form sent then leaves no trace, and the application looks unsent at the next start (`quit-steps.ts`, council on 1513, there before it). The save of each end counts into the time after which a further Quit ends the app.
1520. Say also elsewhere that no more tabs fit (council and design reading on 1496). A press the person makes in a tab of their own while the agent acts on the same site opens nothing and nothing says so, as such a press counts for no form (`mayPost` in `presses.ts`). The same holds for the press that takes the tab from the agent. The phone and the agent hear nothing of it either. A second press while the row stands changes nothing on the screen, and one that comes while the app asks whether to close a tab is not told of after the answer. A tab that a press opened can bring the row back for that same press, and after the computer’s clock goes back a press is told of only once it catches up. To compare the press itself, which `carryPress` in `presses.ts` hands on, in place of its time would settle these two (`opensNone` in `tab-room.ts`, council). And the strip shows about five of ten tabs with no sign that it scrolls, so that no more fit can look untrue.
1521. Decide whether a typed answer should let a key go up in every box. Some older pages check or take a field only on `keyup`, with no calendar near it, and `fill` sends none. Since `fix/typed-dates` only a box whose month of days shows gets one (`typed-date.ts`). Look first whether a saved form needs it. A page can also send its form or search on that event, so each such key needs a hold of its own after the form was read again, as the one for a date has (`focusChange` in `held-step.ts`).
1522. Fill a date whose whole field is a button, as the date pickers of shadcn/ui and Mantine's `DatePickerInput` draw it, and react-datepicker with a button of the page's own. The agent's typing there is refused as `not_a_field` today. It needs a new kind of field in the guard, a way to read the day back from the button's words, and other words in the agent's tool, so it is a task of its own and the owner reads it. react-day-picker, which shadcn/ui builds on, had about 49 million downloads a week at the end of 2026.
1523. Tell the agent what to do when a calendar lies over the button it presses. A calendar that opened as the agent typed a date stays open. On a made-up form it covered “Next” with five of twelve date pickers: bootstrap-datepicker, daterangepicker, jQuery UI's, vanillajs-datepicker, and react-datepicker in a label. The press then fails after five seconds with `Timeout 5000ms exceeded.`, which names neither the calendar nor a way on (`failedAct` in `act.ts`). Escape in the date's box closes all five, and the agent may press it there itself. ApplyCalm doesn't press it by itself, as Escape can also close a card with the person's answers, or empty a search box (council on `fix/typed-dates`).
1524. Let a key go up also for a calendar that opens late, as after a timer or once a part of the page came, and for one that stands in another root than its box, as in a part with a shadow root of its own. ApplyCalm looks once, right after the typing, and only around the box (`typed-date.ts`, `numbersOnPage` in `calendar-page.ts`). A date typed there can still be lost, as before (the same council).
1525. Hold a form that its page completes by itself as the agent types, and sends at once or seconds later. Such a page hears an answer, gives the last one its form requires and sends the form, which gets through as the form still missed that answer when it was read (ARCHITECTURE §4.4, Limits of the hold). Only where a key goes up after a date is the form read again. For a form that leaves later, the same can be done after each typing: read the form again and hold what the page asked since (`since` in `agent-press.ts`). For one that leaves at once, an answer that the page itself can give, such as a day of the week beside a date, could count as no missing one (council on the typed dates).
1526. Count what a typed answer made its page ask also once the agent goes from that field to a tick, a pick or a file. `leaveLast` in `held-step.ts` starts a hold that forgets those requests, so a page that checks the last answer for longer than about eight seconds can send its form by itself after the next act (`stillRunning` in `agent-press.ts`, seen while fixing the typed dates, there before them).

The number 1527 is left for another branch.

1528. Judge the test `point-ends` by what it means and not by the clock. It gives a read 1.5 seconds (`LIMIT_MS` in `point-ends.e2e.ts`), so it fails on a busy Mac on `main` too, in two of six runs on 2027-01-02, and a real fault would look the same.
1529. Compare an address of numbers alone as a whole. `domainAt` in `guard/domain.ts` takes the last two parts of 192.168.1.5 for its company, so a site at 10.0.1.5 would count as the same one. Such an address is mostly one on a local network, but a public one, as 8.8.1.5, is cut the same way. An IPv6 address is cut at its first colon, so every one that starts with [2001 counts as the same (council on the country ends).
1530. Show in the computer's review of its own CV files all that its Save writes, as the review of a file from a phone does, and leave out a new job whose box is unticked. The owner decided this on 2027-01-02. The review hides four parts today. A contact fact with one value only, and the links, stand in My profile under Contact after the Save. The CV's summary stands on the CV's page, under Edit. The dates of a study, a certificate and any entry outside a job stand on that row of My profile. And a new job can't be left out: with its box unticked it is saved with its title and dates, and the person removes it in My profile. The code is there (`PHONE_FILE` in `cv-import-review.ts`, `WholeParts.tsx`). The review gets longer when several files are added at once. It gets a branch of its own after 1160, together with 1532.
1531. Tell the person when a contact detail they pick in the review of a CV's file turns off the files of their other CVs. Where the file has another email, phone number or place than My profile, the review offers both. Picking the file's changes My profile, so each other CV whose own file goes to employers sends ApplyCalm's file from then on, as its own file shows the old detail. Nothing says so before or after the Save, on the phone or on the computer. My profile does say it after a change there, with a button to each such CV (`stopped` in `profile/open-form.ts`). Found on `phone-new-cv`.
1532. Say truly on the computer which file employers get after a CV is added (council on 1160). The review (`cvsKeepFile`) and the CV's page (`keepsFile`) say that employers get the person's own file unless something is changed there. They get ApplyCalm's file too when My profile has a job or a contact detail in other words than the file. Goes with 1530.
1533. Tell the person on the phone when a correction goes because its field left the review (council on 1160). When the review is read again and a field they changed is no longer there, the change goes with it and nothing says so (`onto` in `jobs/new-cv-draft.ts`).
1534. Keep Needs you on the phone quiet while the computer opens the first file of a new CV (council on 1160). The row says for a moment that the file waits for the person, as the computer tells the phone only of another import, a file, a reading and a review (`CvImportTold` in `phone-link/cv-import.ts`, `told` in `phone-import.ts`). A kind of its own for opening would settle it.
1535. Put a year or a number next to its label in the Arabic phone app (design reading on 1160, there before it). In each field of every screen such a value stands at the far left while its label stands at the right, as the field takes its direction from what is typed (`writingDirection` in `parts/Field.tsx`).
1536. Let no phone's slow upload replace a newer file of another phone (council on 1160, there before it). The computer takes the last part as long as the import is free, and does not ask whether the file there came after the upload began (`givesOf` in `phone-import.ts`).
1537. Say nothing of a file on a phone that sent none (council on 1160). When another phone's file is turned away and the file before it stays, a phone that only looked says "Your computer does not have this file" over the file that is there (`isUnheard` in `jobs/new-cv.ts`).
1538. Say only on the busy screen that the computer goes on with a CV itself (council on 1160). When someone adds a file there while the phone shows the review, the phone also says that the last press did nothing, and nobody pressed (`isOther` in `jobs/new-cv.ts`).
1539. Tell the computer's page that a phone saved the CV when its own Save comes a moment later (council on 1160). Only a Save pressed while the phone's is under way gets that result. A later one gets `refused` (`save` in `cv-import-press.ts`).
1540. Forget the year on the phone once the person sets an entry to go on (council on 1160). Where the computer has it so too, the year stays as a change, and leaving asks about a change that no one can see (`changed` in `jobs/new-cv-draft.ts`).
1541. Take a saved file out of the import when another file was added during its Save (council on 1160, there before it). The import then keeps both files, so the saved one is read and offered once more (`saveOnce` in `cv-import-kept.ts`).

The numbers from 1542 to 1548 are left for another branch.

1549. Hold a word of the guard's with another mark on a letter. “Continue and sübmit”, “Next and şend”, “Passwörd” and “Secürity code” pass, as the guard keeps ç, ğ, ö, ş and ü for the languages that write them, and no table has those spellings. So it was before 1200. The step is the easier half: a name with an English step word and a word no table knows could be the person's, as it is now with an “ə”. Found by the council on 1200.
