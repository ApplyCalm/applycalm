# Progress

## Now

Merge the second audit of the tests, which the owner asked for on 2026-12-26: each behaviour runs once, each screen once in English and once in Arabic. The three guard rules are on main since [#527](https://github.com/ApplyCalm/applycalm/pull/527), and no other branch waits.

Next, go on with the roadmap, starting with the person's own CVs on the phone.

Finish the [roadmap](./docs/ROADMAP.md). Until the app is built, the agent merges every pull request, including those under rule 31.

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

The [score](./docs/ENGINEERING.md) on twenty forms without a playbook is 257 of 263, as [ENGINEERING §2.4](./docs/ENGINEERING.md) says why.

See [owner answers](./docs/log/owner-answers.md), [owner review](./docs/log/owner-read.md) and [roadmap](./docs/ROADMAP.md).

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
- 2026-12-26 The end-to-end test of a Codex sign-in names the custom model's field among the six controls that can't change meanwhile.
- 2026-12-26 The last step of Add provider no longer says that a variable is saved when the person leaves its field, as nothing is saved before the account is added.
- 2026-12-26 The agent menu and its button call a model the person named by that name, for every provider and before the tool's own list is there.
- 2026-12-26 The page of a Codex account says so when nothing runs at the path set for Codex.
- 2026-12-26 In Arabic a custom model's ID starts under its name in Settings.
- 2026-12-26 A new version of one provider's tool no longer clears the last model list of another provider that runs through the same launcher file.
- 2026-12-26 The steps of Add provider fit in their dialog, with no sideways scrollbar and no colour cut off.
- 2026-12-26 New applications start with an account added to a provider, when Settings names it.
- 2026-12-26 Add provider starts its name step in the name field, and an added account's page takes the focus as the dialog closes.
- 2026-12-26 The documents describe several setups of a provider, Add provider and custom models.
- 2026-12-26 Settings has a row for custom models on the page of each provider and account, and the agent menu shows them.
- 2026-12-26 A provider keeps the models a person adds to it by name, and turns, helpers, mentions and the fallback model can run with them.
- 2026-12-26 A locked Codex can start a model the person added by name in Settings. Its entry in the locked catalog has the same tools switched off as a listed model's.
- 2026-12-26 A turn, a sign-in or a sign-out of an account that was removed as it started ends there and never uses the provider's own account.
