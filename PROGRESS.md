# Progress

## Now

Give the phone's live page its room, as the owner asked on 2026-12-27 (`feat/live-page-room`): one slim line while it is not connected, the company in the title, the site on one line, no button that can't do anything, and the site card's answers under the page.

Then come Next 910, 881 with 902, 882 and 884, then the person's own CVs on the phone, whose computer half waits on `feat/phone-my-cvs`.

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
- 2026-12-26 Each of the four new rules for a field's own words opens only what it knows in full. A name "as on" a document needs a document's whole name and nothing beside it, a list after a birth date needs a known question and no option that may be a date, and a Latin "i" reads the same in every word around a field.
- 2026-12-26 A yes to a helper also ends when its tool's folder or program path changes, and ApplyCalm compares it again just before the text goes. A Codex account added with empty fields still follows Codex's own.
- 2026-12-26 A search or a helper that waits in line keeps the account it started with. The page of an added account names it, the last step of Add provider shows the folder first and the rest under Advanced, and a custom model can be removed from its row.
