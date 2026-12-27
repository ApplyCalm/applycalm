# Progress

## Now

Put the person's own CVs on the phone, with its card of a stopped run (`feat/phone-cvs`). The repair of the commit check, which reads every folder that a link leads to (`fix/check-real-paths`), goes up with it.

Eight pieces are built side by side since the owner asked for it on 2026-12-27, each on a branch of its own: Next 881 (sidebar), 882 (one model choice), 885 (a CV import stays), 887 (a button for every stop), 884 (Find jobs, and the guard's "Next page" for it), 922 (the release run and slow tests), and the person's own CVs on the phone with 889. They merge one after another.

Finish the [roadmap](./docs/ROADMAP.md). Until the app is built, the agent merges every pull request, including those under rule 31.

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

## Next

The numbered items are in [next.md](./docs/log/next.md), which is frozen. Add a new one at its end. Next 1 needs the owner.

## Questions

See [answers](./docs/log/owner-answers.md) unless a line names another place.

3. Register `applycalm.app` and `applycalm.dev` when the site exists. The owner reserves `applycalm` on npm now (2026-11-30).

Questions 1, 2, 4 to 67, 69 to 78, 83 to 87, 90 to 105, 107 and 119 are answered.

68. On 2026-12-08 the owner said to go on without them, using the recommendation, T3 Code and what works with the app. The owner can change [Claude's choices](./docs/log/owner-answers.md).

## Log

- 2026-12-27 The council's second round on the person's CVs on the phone: Enter in a CV's form on the computer never saves over a change from the phone, a CV removed on the phone meanwhile keeps what was typed, and the phone names the person's own file before a removal also while the computer can't read it. Save CV on the phone goes to the field that stops it, and says when employers get ApplyCalm's PDF from then on.
- 2026-12-27 The council on the person's CVs on the phone: a CV's form on the computer saves nothing over a change from the phone until the person says so, a removal the computer refused names the file that is there now, and no view of a CV mixes the pages of two versions. The phone's Classic template can be chosen, too.
- 2026-12-27 The phone's card of a stopped run says what to do next: a button for the sheet that takes a job link, when a usage limit resets, or where on the computer to sign in.
- 2026-12-27 The phone has the person's CVs: a tab with each one and its first page, its pages, a form that changes it, the choice of the file employers get, and its removal after a question. Nothing goes over a change made on the computer that the phone has not shown, and the form keeps what the person typed beside it.
- 2026-12-27 The commit check finds the tests linked to a change also in a second folder reached by a link, as a temporary folder on macOS is. Its own test failed on such a folder and stopped commits that had nothing to do with it. The test needs no special rights on Windows.
- 2026-12-27 Two tests of what a read remembers now fail when it keeps two, three or five texts, or ignores the buttons that open a list, as the council's second round on [#535](https://github.com/ApplyCalm/applycalm/pull/535) asked. A second test of OpenCode no longer waits on a folder watch.
- 2026-12-27 The council on [#535](https://github.com/ApplyCalm/applycalm/pull/535) found that the text of a page, with what the person typed, stayed in the app's memory after the read. It is forgotten as soon as the read or the act is over.
- 2026-12-27 A read of a page no longer works out the same text up to twelve times, which had made it about 50% slower since 2026-12-24. Three runs of phone-turns failed on this Mac as its jobs ran on the four small cores, and pass on all cores.
- 2026-12-27 The tests that wait for a file made by a stand-in program look for it again and again. A watch of a folder may miss it on a Mac, which stopped commits in opencode.test.ts.
- 2026-12-27 A page opened from the site card closes with a deleted application, but not an address typed over it nor a copy's page with the same form, never shows in a new one, and the full line says that closing such a page makes room.
- 2026-12-27 A commit runs only the tests linked to what changed, 78 of 962 for a small change, also those that read a changed file or its folder by path or whose code starts it, and AGENTS.md says the same for work by hand and for sub-agents. GitHub still runs them all on each pull request. The owner ordered it. The run that changes the guard's code to see whether its tests notice (`checks/mutate-guard.ts`) works again.
- 2026-12-27 While its application is in work, what the person typed on the page they opened from the site card is still there when they come back from another application or their profile, and no other application's turn takes its tabs.
- 2026-12-27 The test of forms that send something as they are typed in runs in three parts. As one it had grown past its limit of 120 seconds with a phone watching, which stopped the release run of 2026-12-26. No form was sent.
- 2026-12-27 The test of a modern application form, ats-fill, runs in four parts, as one took longer than its 120 seconds on GitHub's Mac.
- 2026-12-27 The guard has a mode for a turn that looks for jobs: the agent may show more of the list, by a control such as Load more or Next page, and take no other act. What such a press sends waits for the person. Nothing starts this mode yet.
- 2026-12-27 The council on [#532](https://github.com/ApplyCalm/applycalm/pull/532) found that a page the person had turned down could still move its application to Applied. It can't now, and a page that was open already or that opens again in another browser profile counts like a new one.
- 2026-12-27 An application the person sends on the page they opened from the site card moves to Applied by itself, and an application out of work asks about its site no more.
- 2026-12-27 The council's second round on [#531](https://github.com/ApplyCalm/applycalm/pull/531): the phone asks about a site only when the whole address matches, a late picture of the page before keeps its own address, and no button takes the place of another under a second tap.
- 2026-12-27 The council on [#531](https://github.com/ApplyCalm/applycalm/pull/531) found that the phone could ask about a site under the picture of another page. It asks only under the very page the card names now, and a tap meant for the page presses no answer.
- 2026-12-27 The phone's live page gives the page its room: one slim line while it is not connected, the company in its title, the site on one line, and only buttons that can do something. The site card is answered there too.
- 2026-12-27 The council's second round on [#530](https://github.com/ApplyCalm/applycalm/pull/530): a page the person looks at keeps its tabs from another application's turn, does not open once they answered, is found again after a restart, and Hand back on the phone lets go of it alone.
- 2026-12-27 The button that opens the page stands beside the address on the site card, as its own row pushed the answer out of sight under a very long address. GitHub's macOS run found it.
- 2026-12-27 The council on [#530](https://github.com/ApplyCalm/applycalm/pull/530) found that the page opened from the site card hid the form being filled, closed under a phone's hand and could be on the person's own network, and that a failed Save of an import lost what the person changed. All are fixed, and a phone says when there is no CV.
- 2026-12-27 The site card opens the page it asks about, on the computer and from the phone, and three more messages have the button for the step they name. A page opened that way, or from another one, shows on the phone also while the computer is on another screen.
- 2026-12-27 The tax number "ПИБ" as on an ID stays the person's with any mark in or after it too, as in "ПИБ:" and "П-И-Б" ([#529](https://github.com/ApplyCalm/applycalm/pull/529)).
- 2026-12-27 The council's second round on [#529](https://github.com/ApplyCalm/applycalm/pull/529) found that "ПИБ (as on ID card)", a Serbian tax number, went to the agent as a Ukrainian full name, and that "Iзберете година" hid the birth date over it from the guard. Both are the person's now, and a button named "Дали" is no step.
- 2026-12-27 The guard's lists read "и" and "і" as one letter, after the council on [#529](https://github.com/ApplyCalm/applycalm/pull/529) found private fields that reading a field twice still gave the agent, and ordinary ones that it took away.
- 2026-12-27 The guard reads a Latin "i" in a Cyrillic word of a field as "и" as well as "і", and leaves the field to the person if either reading is private. Merged the second audit of the tests in #528: 1,098 of 10,259 tests are gone, and each screen is still looked at in English and Arabic.
- 2026-12-27 Put back the test on #528 of Submit pressed just before Save and exit on a slow page, which must ask the person if it was sent. The council's third reviewer found that no other test held it.
- 2026-12-27 The council's second round on #528 found about 30 screens whose Arabic look no test met any more. Their tests run in both languages again, and the sign-out of a Codex account below a linked data folder is tested again.
- 2026-12-27 Put back 16 of the tests cut, as the council on [#528](https://github.com/ApplyCalm/applycalm/pull/528) found that no other test held what they check: 684 end-to-end and 446 unit tests are gone in all.
- 2026-12-27 Cut the tests that repeat another, as the owner asked: 694 fewer end-to-end tests and 452 fewer unit tests. Each behaviour runs in one language, and each screen is still checked once in English and once in Arabic. The test of a crashed page looks for its own line alone now.
- 2026-12-27 The tests of how each language says "as on the ID" run in three times as many parts, as two of them took more than five seconds on GitHub with coverage.
- 2026-12-27 The rule of a name as on an ID asks whether a label is private only once the label has its shape, so a long page is read as fast as before the rule. A label with very many marks at its end no longer slows it.
- 2026-12-27 Noted two smaller findings of the council on #526 under Next: the wrapped controls of the Codex sign-in, and a clip on a scaled part.
- 2026-12-27 The tests of the button Tailor and fill bring it into view as the keyboard does again, and allow half a pixel for the rounding of a scroll.
- 2026-12-27 The check of the words on a screen counts them only as far as a part's clip lets them show, as the feed clips itself under Scroll to end. It used to report words that nobody sees.
- 2026-12-27 Four end-to-end files pass on main again. A wide choice in Settings wraps before it takes its words' room, which also mends two rows on the list of `pseudo-known.ts`. The test of a message that was not sent no longer waits 30 seconds for a lock.
- 2026-12-27 The shared-folder test looks for the new title of an account's page too.
- 2026-12-27 Took the 27 pictures of the provider accounts again on the combined build.
- 2026-12-27 Two end-to-end tests wait for the state they count: off-web for the turn an answer starts, provider-retry for Settings to be gone.
- 2026-12-27 Five end-to-end tests go by the new names of a provider's accounts: the page of one is titled "Codex · Work", and a model's row in the agent menu shows its account.
- 2026-12-27 Tailored with two models on added accounts and on models the person typed: each version starts with the models of its own account, and the card names them as the person did.
- 2026-12-26 A list with no name after a birth date asks its own question over a line of dashes, a place such as "Washington, D.C." or a Ukrainian apostrophe too, and where its first option says "your country" in one word, as Arabic does. A month with Arabic vowel marks and a date in Chinese words keep it with the person. A name "as on" any document of the lists goes to the agent.
