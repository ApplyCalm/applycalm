# Progress

## Now

Finish the [roadmap](./docs/ROADMAP.md) (the owner, 2026-12-22). Until the app is built the agent merges everything, rule 31 too. In work: `looks`, `providers`, `phone-applications`, `usage-page`, `two-models`, `traces`, `steady-tests` and `guard-three-rules`. The roadmap says under each open item what is missing. Next action: merge each as it finishes, then start the next set in `dist/finish/STATE.md`.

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

- 2026-12-26 The Usage page asks before a shorter time deletes counts. It says “No API key used” where “None” read as free, gives a model's cost with the tokens it covers, draws a bar only for a number it knows, and marks a limit that is reached or may run out with an icon.
- 2026-12-26 Settings has a Usage page: tokens, cost and limits of each AI, for 24 hours to 90 days, by provider, model, application, account and day. The person can set the price of a model they pay for by the token, choose how long the counts are kept and delete them.
- 2026-12-26 Counts a person deleted stay deleted, also while a turn is at work. The app keeps only what a tool said, never a 0 in its place, and a run it closed on lasts until the last thing saved of it.
- 2026-12-26 What the agents are told was checked for stale and contradicting lines. A playbook no longer hands the tab over for a question a card can ask, Greenhouse's no longer says that every button is refused, and a helper that checks something is asked for every problem it finds. AGENTS.md, the README and DEVELOPERS.md say what is there now.
- 2026-12-26 ApplyCalm's tools keep an agent's connection open between two calls. A call that came after a long step could fail before. A stop still closes the connection at once, and so does a request without the turn's key.
- 2026-12-25 Each AI tool's client hands on what the tool itself says a turn used: tokens by kind and model, Kiro's credits, and a cost only where the tool names one. Nothing is reckoned or guessed. The first step of the Usage page.
- 2026-12-25 The app counts what each AI tool says it used as the agent works, a helper, a side chat and a CV import among them. No screen shows it yet.
- 2026-12-25 The workspace keeps what each turn of an AI used, as numbers alone, for 92 days or as long as the person says. A deleted application's counts stay without saying whose they were.
- 2026-12-25 A phone lists a job an outside agent suggested once you added it on the computer, and never shows its card. A test holds that.
- 2026-12-25 A job an outside agent suggests stays apart from the copies you keep for the same job. It starts and sends none of them, and the agent hears nothing of them.
- 2026-12-25 A suggestion's number from ApplyCalm to an outside agent stays with one posting. An answer, an Off or a key that couldn't be saved or deleted says so in Settings or on the card, also when two fail at once.
- 2026-12-25 When another program holds the address of outside agents, Settings says to use another one if you don't know that program, because it may have your agents' key.
- 2026-12-25 The key of outside agents is hidden until you press Show, and the text for an agent can be read before it is copied. Each trouble has its own button to try again. A suggested job stays in view while you search the sidebar, and the line after your answer says whether the job was added.
- 2026-12-25 The first review of outside agents is worked in. Revoke deletes the old key before it makes a new one, another address has a new key and leaves one server, and a yes is kept before the job is added. The text to copy names the server `applycalm-jobs`, so Codex still runs inside ApplyCalm.
- 2026-12-25 An agent you use outside ApplyCalm can suggest a job, once you turn that on in Settings under Outside agents. The job waits in the sidebar and on its card for your yes, and Revoke cuts off every agent.
- 2026-12-25 An agent outside the app gets two tools of its own, to suggest a job and to read how that suggestion stands. Nothing in the app starts them yet.
- 2026-12-25 A stop of an agent's tools, also a helper's or the side chat's, now waits for their store to open and then closes it. A store that cannot open is told in the error log. One that hangs holds a stop for 8 seconds, and can still make its file after that.
- 2026-12-25 The client the tests and the scripted agent call the tools with opens a connection for each request, so a long lookup no longer fails the next call.
- 2026-12-25 The end-to-end test of held forms could hang because it asked a frame's page for its title while the frame moved to its next page. That cause is gone, and a run that still hangs names the waits it knows of.
- 2026-12-25 Settings has Background activity: Balanced, Performance or Battery saver say when the daily check of saved jobs waits, and Details holds each rule. Opening an application, the agent, reminders, phones and followed employers never wait.
- 2026-12-25 Settings has Background activity: Balanced, Performance or Battery saver say how often ApplyCalm checks whether jobs are still open and what that waits for, and "Change the rules" holds each rule. Opening an application, the agent, reminders, phones and followed employers never wait.
- 2026-12-25 The points of the phone design's second review are fixed: the page lifts for the field that is typed in as it grows and as the person goes from one field to another, and an application the person sends by email or by hand shows no steps.
- 2026-12-25 The points of the phone design's first review are fixed: the large title, the keyboard, sheets over Android's own bar, words that start at their language's side, and what a finished form says about sending.
- 2026-12-25 The computer tells the phone whether a form, an email or a CV with answers stands ready, and which step an application is at. Until then the phone offered Review and submit where no form was filled in.
- 2026-12-25 The phone app has its new design: tabs for Needs you and Settings, the phone's own font, a card for each thing to do, and four steps on an application. It covers every screen in English and Arabic, light and dark. The pages for Applications, CVs and a new application come next.
- 2026-12-25 A page that keeps each answer once its field is left, as Ashby's forms do, no longer stops the agent at the next tick, choice, button or file. The agent leaves the field first in a step of its own, and a request that carries the whole form still waits for the person.
- 2026-12-25 The end-to-end tests of the phone's waiting line wait until the agent has its task and has read the job. A made-up form names the one address it can send to, as CodeQL asked.
- 2026-12-25 A notification tells when a refused button left a form with the person. Start now keeps a snooze or a settle that came first, and what a removed phone had pressed waits for the person's own Continue. The phone leads on only from an application that is done and at rest (council on `phone-line`, round 2). Start now and Continue on a phone open no form for an application whose copy was sent, as at the computer, and one in the line still gives that notice.
- 2026-12-25 A phone app that cannot read what a newer computer says asks for an update and stops calling. The line about typed letters that may be missing stays after a lost connection, also when the person put the phone away meanwhile.
- 2026-12-25 On the phone's waiting line, a move that found its place gone says so, the menu of a row that left closes for good, and the words over Continue hold for a line with newer entries too. A refused press no longer reads as lost once the connection ends.
